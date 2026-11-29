import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from '@google-cloud/firestore';
import { StorageManager, calculatePaymentExpireDate } from '../db/storage.js';
import {
  processStripeWebhookEvent,
  syncBillingHistoryFromStripe,
} from '../routes/billing.js';

/**
 * In-memory Mock Firestore supporting subcollections (`users/{uid}/payments`)
 * and `stripe_events/{eventId}` for unit testing.
 */
class MockBillingFirestore {
  public collections: Map<string, Map<string, any>> = new Map();

  private getCollectionMap(name: string): Map<string, any> {
    if (!this.collections.has(name)) {
      this.collections.set(name, new Map());
    }
    return this.collections.get(name)!;
  }

  collection(name: string): any {
    const colMap = this.getCollectionMap(name);
    return {
      doc: (id: string) => ({
        id,
        collection: (subName: string) => this.collection(`${name}/${id}/${subName}`),
        set: async (data: any, options?: { merge?: boolean }) => {
          for (const [key, value] of Object.entries(data)) {
            if (value === undefined) {
              throw new Error(`Firestore Error: Cannot use "undefined" in field "${key}"`);
            }
          }
          if (options?.merge && colMap.has(id)) {
            colMap.set(id, { ...colMap.get(id), ...data });
          } else {
            colMap.set(id, { ...data });
          }
        },
        get: async () => {
          const data = colMap.get(id);
          return {
            id,
            exists: Boolean(data),
            data: () => (data ? { ...data } : undefined),
          };
        },
        delete: async () => {
          colMap.delete(id);
        },
      }),
      get: async () => {
        const docs = Array.from(colMap.entries()).map(([id, data]) => ({
          id,
          data: () => ({ ...data }),
        }));
        return {
          empty: docs.length === 0,
          docs,
        };
      },
    };
  }
}

describe('Resilient Stripe Webhooks, Payment Ledger & 24-Month TTL Suite (Issue #35)', () => {
  it('calculates expireAt exactly 24 months ahead of paidAt and stores a valid Firestore Timestamp', async () => {
    const mockFirestore = new MockBillingFirestore();
    const storage = new StorageManager(mockFirestore);

    const paidDate = new Date('2026-10-18T10:30:00.000Z');
    const expectedExpireDate = calculatePaymentExpireDate(paidDate);
    assert.strictEqual(expectedExpireDate.toISOString(), '2028-10-18T10:30:00.000Z');

    const saved = await storage.saveUserPayment('user_ttl_1', {
      id: 'in_test_ttl_1',
      customerEmail: 'coach@rovers.local',
      amountPaid: 1500,
      currency: 'gbp',
      status: 'paid',
      description: 'SubShuffle Coach Annual',
      paidAt: paidDate.toISOString(),
      hostedInvoiceUrl: 'https://invoice.stripe.com/i/test_1',
      invoicePdfUrl: 'https://pay.stripe.com/invoice/test_1/pdf',
      paymentMethod: {
        brand: 'visa',
        last4: '4242',
      },
    });

    assert.strictEqual(saved.expireAt, '2028-10-18T10:30:00.000Z');

    // Verify raw Firestore document stores a native Firestore Timestamp for TTL purging
    const rawDoc = await mockFirestore
      .collection('users')
      .doc('user_ttl_1')
      .collection('payments')
      .doc('in_test_ttl_1')
      .get();

    assert.strictEqual(rawDoc.exists, true);
    const rawData = rawDoc.data();
    assert.ok(
      rawData.expireAt instanceof Timestamp,
      'Expected expireAt in Firestore to be an instance of Firestore Timestamp'
    );
    assert.strictEqual(rawData.expireAt.toDate().toISOString(), '2028-10-18T10:30:00.000Z');
  });

  it('prevents duplicate webhook processing using stripe_events idempotency collection', async () => {
    const mockFirestore = new MockBillingFirestore();
    const storage = new StorageManager(mockFirestore);

    await storage.upsertAdminUser({
      uid: 'coach_idem_1',
      email: 'idem@rovers.local',
      role: 'coach',
      subscription: {
        status: 'trialing',
        tier: 'free_trial',
        trialStartedAt: '2026-10-01T00:00:00.000Z',
        trialEndsAt: '2026-10-31T00:00:00.000Z',
        stripeCustomerId: 'cus_idem_1',
        stripeSubscriptionId: 'sub_idem_1',
      },
    });

    const event: any = {
      id: 'evt_duplicate_test_1',
      type: 'invoice.payment_succeeded',
      created: 1760000000,
      data: {
        object: {
          id: 'in_idem_1',
          customer: 'cus_idem_1',
          subscription: 'sub_idem_1',
          amount_paid: 150,
          currency: 'gbp',
          customer_email: 'idem@rovers.local',
          hosted_invoice_url: 'https://invoice.stripe.com/i/in_idem_1',
          invoice_pdf: 'https://pay.stripe.com/invoice/in_idem_1/pdf',
          payment_method_details: {
            card: { brand: 'MasterCard', last4: '8888' },
          },
          lines: {
            data: [{ description: 'Coach Monthly Plan' }],
          },
        },
      },
    };

    // First delivery
    const firstResult = await processStripeWebhookEvent(event, {
      storageInstance: storage,
      stripeClient: null,
    });
    assert.strictEqual(firstResult.received, true);
    assert.strictEqual(firstResult.duplicate, undefined);
    assert.strictEqual(firstResult.paymentRecorded?.id, 'in_idem_1');
    assert.strictEqual(firstResult.paymentRecorded?.paymentMethod.brand, 'mastercard');
    assert.strictEqual(firstResult.paymentRecorded?.paymentMethod.last4, '8888');

    // Verify event ID stored in stripe_events with 30-day TTL Timestamp
    const eventDoc = await mockFirestore.collection('stripe_events').doc('evt_duplicate_test_1').get();
    assert.strictEqual(eventDoc.exists, true);
    assert.ok(eventDoc.data().expireAt instanceof Timestamp);

    // Second (duplicate) delivery
    const secondResult = await processStripeWebhookEvent(event, {
      storageInstance: storage,
      stripeClient: null,
    });
    assert.strictEqual(secondResult.received, true);
    assert.strictEqual(secondResult.duplicate, true);

    const payments = await storage.getUserPayments('coach_idem_1');
    assert.strictEqual(payments.length, 1);
  });

  it('detects out-of-order webhook delivery and reconciles ground truth via stripe.subscriptions.retrieve()', async () => {
    const mockFirestore = new MockBillingFirestore();
    const storage = new StorageManager(mockFirestore);

    await storage.upsertAdminUser({
      uid: 'coach_order_1',
      email: 'order@rovers.local',
      role: 'coach',
      subscription: {
        status: 'trialing',
        tier: 'free_trial',
        trialStartedAt: '2026-10-01T00:00:00.000Z',
        trialEndsAt: '2026-10-31T00:00:00.000Z',
        stripeCustomerId: 'cus_order_1',
        stripeSubscriptionId: 'sub_order_1',
      },
    });

    // 1. Newer event arrives FIRST (t = 2000): Subscription renewed & active
    const newerActiveEvent: any = {
      id: 'evt_newer_active_2000',
      type: 'customer.subscription.updated',
      created: 2000,
      data: {
        object: {
          id: 'sub_order_1',
          customer: 'cus_order_1',
          status: 'active',
          current_period_end: 3000,
          cancel_at_period_end: false,
        },
      },
    };

    await processStripeWebhookEvent(newerActiveEvent, {
      storageInstance: storage,
      stripeClient: null,
    });

    const subAfterNewer = await storage.getUserSubscription('coach_order_1');
    assert.strictEqual(subAfterNewer.status, 'active');
    assert.strictEqual(subAfterNewer.lastWebhookCreated, 2000);

    // 2. Older/stale event arrives LATER (t = 1500): Delayed cancellation or past_due webhook
    let retrieveCalledWithSubId: string | null = null;
    const mockStripeClient: any = {
      subscriptions: {
        retrieve: async (subId: string) => {
          retrieveCalledWithSubId = subId;
          return {
            id: subId,
            customer: 'cus_order_1',
            status: 'active', // Ground truth on Stripe is active!
            current_period_end: 3000,
            cancel_at_period_end: false,
            created: 2000,
          };
        },
      },
    };

    const staleCanceledEvent: any = {
      id: 'evt_stale_canceled_1500',
      type: 'customer.subscription.deleted',
      created: 1500, // Older than lastWebhookCreated (2000)
      data: {
        object: {
          id: 'sub_order_1',
          customer: 'cus_order_1',
          status: 'canceled',
        },
      },
    };

    const staleResult = await processStripeWebhookEvent(staleCanceledEvent, {
      storageInstance: storage,
      stripeClient: mockStripeClient,
    });

    // Verify fallback reconciliation called stripe.subscriptions.retrieve() and preserved 'active'
    assert.strictEqual(staleResult.reconciledFromStripe, true);
    assert.strictEqual(retrieveCalledWithSubId, 'sub_order_1');

    const subAfterStale = await storage.getUserSubscription('coach_order_1');
    assert.strictEqual(
      subAfterStale.status,
      'active',
      'Stale cancellation event must not downgrade active subscriber'
    );
    assert.strictEqual(subAfterStale.lastWebhookCreated, 2000);
  });

  it('orders user payment history by paidAt DESC and limits to 24 records', async () => {
    const mockFirestore = new MockBillingFirestore();
    const storage = new StorageManager(mockFirestore);

    await storage.saveUserPayment('coach_hist_1', {
      id: 'in_older',
      customerEmail: 'hist@rovers.local',
      amountPaid: 150,
      currency: 'gbp',
      status: 'paid',
      description: 'Coach Monthly (Sep)',
      paidAt: '2026-09-15T10:00:00.000Z',
      paymentMethod: { brand: 'visa', last4: '1111' },
    });

    await storage.saveUserPayment('coach_hist_1', {
      id: 'in_newer',
      customerEmail: 'hist@rovers.local',
      amountPaid: 1500,
      currency: 'gbp',
      status: 'paid',
      description: 'Coach Annual (Oct)',
      paidAt: '2026-10-15T10:00:00.000Z',
      paymentMethod: { brand: 'visa', last4: '4242' },
    });

    const history = await storage.getUserPayments('coach_hist_1', 24);
    assert.strictEqual(history.length, 2);
    assert.strictEqual(history[0].id, 'in_newer');
    assert.strictEqual(history[1].id, 'in_older');
  });

  it('resolves invoice.payment_succeeded via parent.subscription_details metadata & Stripe customer/auth fallback', async () => {
    const mockFirestore = new MockBillingFirestore();
    const storage = new StorageManager(mockFirestore);

    // Pre-existing user created via placeholder email without stripeCustomerId
    await storage.getUserSubscription('coach_nov24');

    const mockStripeClient: any = {
      subscriptions: {
        retrieve: async (subId: string) => ({
          id: subId,
          customer: 'cus_nov24',
          metadata: { uid: 'coach_nov24', plan: 'coach_monthly' },
        }),
      },
      customers: {
        retrieve: async (cusId: string) => ({
          id: cusId,
          email: 'ross@grassroots.local',
          metadata: {},
        }),
      },
      invoices: {
        retrieve: async (invoiceId: string) => ({
          id: invoiceId,
          customer: 'cus_nov24',
          subscription: 'sub_nov24',
          amount_paid: 150,
          currency: 'gbp',
          customer_email: 'ross@grassroots.local',
          hosted_invoice_url: 'https://invoice.stripe.com/i/in_nov24',
          invoice_pdf: 'https://pay.stripe.com/invoice/in_nov24/pdf',
          created: Math.floor(new Date('2026-11-24T09:15:00.000Z').getTime() / 1000),
          payment_intent: {
            payment_method: {
              card: { brand: 'visa', last4: '1234' },
            },
          },
          lines: { data: [{ description: 'SubShuffle Coach Monthly' }] },
        }),
      },
    };

    const event: any = {
      id: 'evt_nov24_parent_meta',
      type: 'invoice.payment_succeeded',
      created: Math.floor(new Date('2026-11-24T09:15:00.000Z').getTime() / 1000),
      data: {
        object: {
          id: 'in_nov24',
          customer: 'cus_nov24',
          customer_email: 'ross@grassroots.local',
          amount_paid: 150,
          currency: 'gbp',
          parent: {
            subscription_details: {
              subscription: 'sub_nov24',
              metadata: {
                uid: 'coach_nov24',
                plan: 'coach_monthly',
              },
            },
          },
          lines: { data: [{ description: 'SubShuffle Coach Monthly' }] },
        },
      },
    };

    const result = await processStripeWebhookEvent(event, {
      storageInstance: storage,
      stripeClient: mockStripeClient,
    });

    assert.strictEqual(result.received, true);
    assert.strictEqual(result.unresolvedUser, undefined);
    assert.strictEqual(result.paymentRecorded?.id, 'in_nov24');
    assert.strictEqual(result.paymentRecorded?.paymentMethod.brand, 'visa');
    assert.strictEqual(result.paymentRecorded?.paymentMethod.last4, '1234');

    const payments = await storage.getUserPayments('coach_nov24', 24);
    assert.strictEqual(payments.length, 1);
    assert.strictEqual(payments[0].id, 'in_nov24');

    // Placeholder email should also be healed to real customer email
    const updatedUser = await storage.getAdminUserByUid('coach_nov24');
    assert.strictEqual(updatedUser?.email, 'ross@grassroots.local');
  });

  it('does not mark unresolved invoice webhooks as processed so Stripe can retry', async () => {
    const mockFirestore = new MockBillingFirestore();
    const storage = new StorageManager(mockFirestore);

    const unresolvedEvent: any = {
      id: 'evt_unresolved_invoice_1',
      type: 'invoice.payment_succeeded',
      created: Math.floor(new Date('2026-11-24T09:15:00.000Z').getTime() / 1000),
      data: {
        object: {
          id: 'in_unresolved_1',
          customer: 'cus_missing_1',
          customer_email: 'nobody@grassroots.local',
          amount_paid: 150,
          currency: 'gbp',
        },
      },
    };

    const result = await processStripeWebhookEvent(unresolvedEvent, {
      storageInstance: storage,
      stripeClient: null,
      authUserLookup: async () => null,
    });

    assert.strictEqual(result.received, false);
    assert.strictEqual(result.unresolvedUser, true);

    const eventDoc = await mockFirestore
      .collection('stripe_events')
      .doc('evt_unresolved_invoice_1')
      .get();
    assert.strictEqual(eventDoc.exists, false);
  });

  it('backfills checkout.session.completed invoice and GET /history historical Stripe invoices', async () => {
    const mockFirestore = new MockBillingFirestore();
    const storage = new StorageManager(mockFirestore);

    await storage.upsertAdminUser({
      uid: 'coach_backfill_1',
      email: 'backfill@grassroots.local',
      role: 'coach',
    });

    const mockStripeClient: any = {
      customers: {
        list: async ({ email }: { email: string }) => ({
          data: email === 'backfill@grassroots.local' ? [{ id: 'cus_backfill_1' }] : [],
        }),
      },
      invoices: {
        retrieve: async (invoiceId: string) => ({
          id: invoiceId,
          customer: 'cus_backfill_1',
          subscription: 'sub_backfill_1',
          status: 'paid',
          amount_paid: 1500,
          currency: 'gbp',
          customer_email: 'backfill@grassroots.local',
          hosted_invoice_url: 'https://invoice.stripe.com/i/in_checkout_1',
          invoice_pdf: 'https://pay.stripe.com/invoice/in_checkout_1/pdf',
          created: Math.floor(new Date('2026-11-24T12:00:00.000Z').getTime() / 1000),
          payment_method_details: { card: { brand: 'visa', last4: '4242' } },
          lines: { data: [{ description: 'SubShuffle Coach Annual' }] },
        }),
        list: async ({ customer }: { customer: string }) => ({
          data:
            customer === 'cus_backfill_1'
              ? [
                  {
                    id: 'in_hist_nov24',
                    customer: 'cus_backfill_1',
                    status: 'paid',
                    amount_paid: 150,
                    currency: 'gbp',
                    customer_email: 'backfill@grassroots.local',
                    hosted_invoice_url: 'https://invoice.stripe.com/i/in_hist_nov24',
                    invoice_pdf: 'https://pay.stripe.com/invoice/in_hist_nov24/pdf',
                    status_transitions: {
                      paid_at: Math.floor(new Date('2026-11-24T08:00:00.000Z').getTime() / 1000),
                    },
                    payment_intent: {
                      payment_method: { card: { brand: 'mastercard', last4: '9999' } },
                    },
                    lines: { data: [{ description: 'SubShuffle Coach Monthly' }] },
                  },
                ]
              : [],
        }),
      },
    };

    // 1. Checkout session with session.invoice backfills the initial payment immediately
    const checkoutResult = await processStripeWebhookEvent(
      {
        id: 'evt_checkout_with_inv',
        type: 'checkout.session.completed',
        created: Math.floor(new Date('2026-11-25T10:00:00.000Z').getTime() / 1000),
        data: {
          object: {
            id: 'cs_backfill_1',
            client_reference_id: 'coach_backfill_1',
            customer: 'cus_backfill_1',
            subscription: 'sub_backfill_1',
            invoice: 'in_checkout_1',
            customer_email: 'backfill@grassroots.local',
            metadata: { uid: 'coach_backfill_1', plan: 'coach_annual' },
          },
        },
      } as any,
      {
        storageInstance: storage,
        stripeClient: mockStripeClient,
      }
    );

    assert.strictEqual(checkoutResult.paymentRecorded?.id, 'in_checkout_1');

    // 2. Force sync via syncBillingHistoryFromStripe discovers older Nov 24 Stripe invoice
    const syncedPayments = await syncBillingHistoryFromStripe({
      uid: 'coach_backfill_1',
      email: 'backfill@grassroots.local',
      storageInstance: storage,
      stripeClient: mockStripeClient,
      force: true,
    });

    assert.strictEqual(syncedPayments.length, 2);
    assert.strictEqual(syncedPayments[0].id, 'in_checkout_1');
    assert.strictEqual(syncedPayments[1].id, 'in_hist_nov24');
    assert.strictEqual(syncedPayments[1].paymentMethod.last4, '9999');
  });
});

