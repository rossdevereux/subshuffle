import { Router, Response } from 'express';
import Stripe from 'stripe';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth.js';
import { storage, StorageManager, calculatePaymentExpireDate } from '../db/storage.js';
import { setUserSubscriptionClaims, lookupAuthUserByEmail } from '../auth/claims.js';
import {
  UserSubscription,
  SubscriptionTier,
  SubscriptionStatus,
  PaymentRecord,
  AdminUser,
} from '../types.js';
import {
  isSubscriptionActive,
  getTrialDaysRemaining,
} from '../middleware/requireActiveSubscription.js';

const router = Router();

// Pricing catalog (Grassroots Pricing Spec - Infrastructure Recovery)
export const PRICING_PLANS = {
  coach_monthly: {
    id: 'coach_monthly',
    name: 'Coach Monthly',
    priceGbp: 1.50,
    unitAmount: 150,
    interval: 'month' as const,
    description: 'Covers grassroots server & infrastructure costs — automated rotations & live alerts',
  },
  coach_annual: {
    id: 'coach_annual',
    name: 'Coach Annual',
    priceGbp: 15.00,
    unitAmount: 1500,
    interval: 'year' as const,
    description: 'Only £1.25/mo (£15/yr) — covers all team fixtures, automated fair play & PDF sheets',
  },
};

// Lazily initialize and reuse Stripe client across warm container invocations
let cachedStripeClient: Stripe | null | undefined = undefined;
let stripeClientOverride: Stripe | null | undefined = undefined;

/**
 * Test-only hook to inject a mock Stripe client into billing route handlers.
 */
export function setStripeClientForTesting(client: Stripe | null | undefined): void {
  stripeClientOverride = client;
}

export function getStripeClient(): Stripe | null {
  if (stripeClientOverride !== undefined) {
    return stripeClientOverride;
  }

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeSecretKey) {
    if (cachedStripeClient === undefined) {
      console.log('💳 Stripe: No STRIPE_SECRET_KEY found. Running in offline/simulated mode.');
      cachedStripeClient = null;
    }
    return null;
  }

  if (!cachedStripeClient) {
    cachedStripeClient = new Stripe(stripeSecretKey, {
      apiVersion: '2024-12-18.acacia' as any,
      maxNetworkRetries: 2,
      timeout: 10_000,
    });
    console.log('💳 Stripe: Initialized lazy singleton client with API key.');
  }
  return cachedStripeClient;
}

function getWebhookSecret(): string | undefined {
  return process.env.STRIPE_WEBHOOK_SECRET?.trim() || undefined;
}

export const stripe = getStripeClient();

const TRUSTED_REDIRECT_HOSTS = new Set([
  'subshuffle.com',
  'www.subshuffle.com',
  'beta.subshuffle.com',
  'subshuffle-beta.web.app',
  'subshuffle-beta.firebaseapp.com',
  'team-organiser-prod.web.app',
  'team-organiser-prod.firebaseapp.com',
]);

/**
 * Validates that a client-supplied redirect URL (checkout/portal) uses https (or http on local dev)
 * and targets an allowlisted SubShuffle origin, preventing open redirects and javascript: URIs.
 */
export function validateSafeRedirectUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const extraHosts = (process.env.ALLOWED_REDIRECT_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const isLocalHost =
      process.env.NODE_ENV !== 'production' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

    if (isLocalHost && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
      return parsed.toString();
    }

    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === 'https:' &&
      (TRUSTED_REDIRECT_HOSTS.has(host) || extraHosts.includes(host))
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function resolveTrustedOrigin(headerOrigin: unknown): string {
  const validated = validateSafeRedirectUrl(headerOrigin);
  if (validated) {
    return new URL(validated).origin;
  }
  return process.env.NODE_ENV === 'production'
    ? 'https://subshuffle.com'
    : 'http://localhost:5173';
}

function normalizePaidPlanTier(rawPlan: unknown): SubscriptionTier {
  return rawPlan === 'coach_annual' ? 'coach_annual' : 'coach_monthly';
}

/**
 * Masks email addresses in stdout/stderr logs to minimize PII exposure.
 */
export function maskEmailForLog(email?: string): string {
  if (!email || typeof email !== 'string') return 'none';
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local[0]}***@${domain}`;
}

/**
 * Maps a Stripe subscription status string to internal SubscriptionStatus.
 */
export function mapStripeSubscriptionStatus(stripeStatus: string): SubscriptionStatus {
  if (stripeStatus === 'past_due') return 'past_due';
  if (stripeStatus === 'canceled' || stripeStatus === 'unpaid') return 'canceled';
  if (stripeStatus === 'incomplete_expired') return 'expired';
  if (stripeStatus === 'active' || stripeStatus === 'trialing') return 'active';
  return 'active';
}

/**
 * Extracts card brand and last4 digits from a Stripe Invoice or expanded Charge/PaymentMethod.
 */
export function extractInvoicePaymentMethod(invoice: any): { brand?: string; last4?: string } {
  const card =
    invoice?.payment_method_details?.card ||
    invoice?.charge?.payment_method_details?.card ||
    invoice?.default_payment_method?.card ||
    invoice?.payment_intent?.payment_method?.card ||
    invoice?.card ||
    null;

  return {
    brand: card?.brand ? String(card.brand).toLowerCase() : undefined,
    last4: card?.last4 ? String(card.last4) : undefined,
  };
}

/**
 * Extracts subscription ID across legacy (`invoice.subscription`) and newer Stripe API (`invoice.parent.subscription_details.subscription`) payloads.
 */
export function extractInvoiceSubscriptionId(invoice: any): string | undefined {
  if (typeof invoice?.subscription === 'string') return invoice.subscription;
  if (invoice?.subscription?.id) return invoice.subscription.id;
  const parentSub = invoice?.parent?.subscription_details?.subscription;
  if (typeof parentSub === 'string') return parentSub;
  if (parentSub?.id) return parentSub.id;
  return undefined;
}

/**
 * Extracts `uid` and `plan` metadata across invoice, subscription_details, parent.subscription_details, and line items.
 */
export function extractInvoiceMetadata(invoice: any): { uid?: string; plan?: SubscriptionTier } {
  const uid =
    invoice?.metadata?.uid ||
    invoice?.subscription_details?.metadata?.uid ||
    invoice?.parent?.subscription_details?.metadata?.uid ||
    invoice?.lines?.data?.[0]?.metadata?.uid ||
    invoice?.lines?.data?.[0]?.parent?.subscription_item_details?.metadata?.uid;

  const plan = (invoice?.metadata?.plan ||
    invoice?.subscription_details?.metadata?.plan ||
    invoice?.parent?.subscription_details?.metadata?.plan ||
    invoice?.lines?.data?.[0]?.metadata?.plan ||
    invoice?.lines?.data?.[0]?.parent?.subscription_item_details?.metadata?.plan) as
    | SubscriptionTier
    | undefined;

  return { uid, plan };
}

/**
 * Resolves the subscription tier description for an invoice payment record.
 */
function resolveInvoiceDefaultDescription(
  invoice: any,
  tierHint?: SubscriptionTier
): string {
  const { plan } = extractInvoiceMetadata(invoice);
  const resolvedTier = plan || tierHint;
  if (resolvedTier === 'coach_annual') return 'SubShuffle Coach Annual';
  const interval = invoice?.lines?.data?.[0]?.price?.recurring?.interval;
  if (interval === 'year') return 'SubShuffle Coach Annual';
  return 'SubShuffle Coach Monthly';
}

/**
 * Persists a paid or failed Stripe invoice into the user's `users/{uid}/payments/{invoiceId}` ledger.
 */
async function persistStripeInvoicePayment(
  storageInstance: StorageManager,
  params: {
    uid: string;
    customerEmail: string;
    invoice: any;
    paymentStatus: 'paid' | 'failed';
    tierHint?: SubscriptionTier;
    eventCreated?: number;
  }
): Promise<PaymentRecord> {
  const { uid, customerEmail, invoice, paymentStatus, tierHint, eventCreated } = params;
  const fallbackCreated = eventCreated ?? Math.floor(Date.now() / 1000);
  const timestampSec =
    paymentStatus === 'paid'
      ? invoice.status_transitions?.paid_at || invoice.created || fallbackCreated
      : invoice.created || fallbackCreated;
  const date = new Date(timestampSec * 1000);
  const expireDate = calculatePaymentExpireDate(date);
  const lineDesc = invoice.lines?.data?.[0]?.description;
  const defaultDesc = resolveInvoiceDefaultDescription(invoice, tierHint);

  const amount =
    paymentStatus === 'paid'
      ? typeof invoice.amount_paid === 'number'
        ? invoice.amount_paid
        : typeof invoice.total === 'number'
        ? invoice.total
        : 150
      : typeof invoice.amount_due === 'number'
      ? invoice.amount_due
      : typeof invoice.total === 'number'
      ? invoice.total
      : 150;

  return storageInstance.saveUserPayment(uid, {
    id: invoice.id || `in_${paymentStatus === 'failed' ? 'failed_' : ''}${fallbackCreated}`,
    userId: uid,
    customerEmail: (invoice.customer_email as string) || customerEmail,
    amountPaid: amount,
    currency: (invoice.currency || 'gbp').toLowerCase(),
    status: paymentStatus,
    description: lineDesc || invoice.description || defaultDesc,
    paidAt: date.toISOString(),
    hostedInvoiceUrl: invoice.hosted_invoice_url || undefined,
    invoicePdfUrl: invoice.invoice_pdf || undefined,
    paymentMethod: extractInvoicePaymentMethod(invoice),
    expireAt: expireDate.toISOString(),
  });
}

type AuthUserLookup = (
  email: string
) => Promise<{ uid: string; email?: string; displayName?: string } | null>;

/**
 * Resolves the target AdminUser for a Stripe webhook payload across metadata UID,
 * Stripe customer/subscription lookup, adminUsers email, and Firebase Auth email fallback.
 */
async function resolveUserForWebhook(
  storageInstance: StorageManager,
  opts: {
    customerId?: string;
    subscriptionId?: string;
    uid?: string;
    email?: string;
    stripeClient?: Stripe | null;
    authUserLookup?: AuthUserLookup;
    allowDevFallback?: boolean;
  }
): Promise<AdminUser | null> {
  let resolvedUid = opts.uid;
  let resolvedEmail = opts.email;
  let discoveredCustomerId = opts.customerId;

  const ensureRealEmail = async (user: AdminUser): Promise<AdminUser> => {
    if (resolvedEmail && (!user.email || user.email === 'user@therovers.local')) {
      return storageInstance.upsertAdminUser({ uid: user.uid, email: resolvedEmail });
    }
    return user;
  };

  if (resolvedUid) {
    const byUid = await storageInstance.getAdminUserByUid(resolvedUid);
    if (byUid) return ensureRealEmail(byUid);
  }

  if (discoveredCustomerId) {
    const byCustomer = await storageInstance.getAdminUserByStripeCustomerId(discoveredCustomerId);
    if (byCustomer) return ensureRealEmail(byCustomer);
  }

  // Enrich missing UID/customer/email from Stripe Subscription & Customer APIs
  if (opts.stripeClient && opts.subscriptionId && (!resolvedUid || !discoveredCustomerId)) {
    try {
      const subObj = await opts.stripeClient.subscriptions.retrieve(opts.subscriptionId);
      if (!resolvedUid && subObj?.metadata?.uid) {
        resolvedUid = subObj.metadata.uid;
      }
      if (!discoveredCustomerId) {
        discoveredCustomerId =
          typeof subObj?.customer === 'string' ? subObj.customer : subObj?.customer?.id;
      }
    } catch {
      // Continue fallback chain if Stripe subscription retrieve fails
    }
  }

  if (resolvedUid) {
    const byMetaUid = await storageInstance.getAdminUserByUid(resolvedUid);
    if (byMetaUid) return ensureRealEmail(byMetaUid);
  }

  if (opts.stripeClient && discoveredCustomerId && (!resolvedEmail || !resolvedUid)) {
    try {
      const custObj = await opts.stripeClient.customers.retrieve(discoveredCustomerId);
      if (custObj && !(custObj as any).deleted) {
        const activeCust = custObj as Stripe.Customer;
        if (!resolvedEmail && activeCust.email) {
          resolvedEmail = activeCust.email;
        }
        if (!resolvedUid && activeCust.metadata?.uid) {
          resolvedUid = activeCust.metadata.uid;
        }
      }
    } catch {
      // Continue fallback chain if Stripe customer retrieve fails
    }
  }

  if (resolvedUid) {
    // Explicit UID discovered from webhook or Stripe metadata before user record creation
    await storageInstance.getUserSubscription(resolvedUid, resolvedEmail);
    const provisioned = await storageInstance.getAdminUserByUid(resolvedUid);
    if (provisioned) return ensureRealEmail(provisioned);
  }

  if (resolvedEmail) {
    const byEmail = await storageInstance.getAdminUserByEmail(resolvedEmail);
    if (byEmail) return byEmail;

    const authLookup = opts.authUserLookup || lookupAuthUserByEmail;
    const authUser = await authLookup(resolvedEmail);
    if (authUser?.uid) {
      const existingSub = await storageInstance.getUserSubscription(
        authUser.uid,
        authUser.email || resolvedEmail
      );
      return storageInstance.upsertAdminUser({
        uid: authUser.uid,
        email: authUser.email || resolvedEmail,
        ...(authUser.displayName ? { displayName: authUser.displayName } : {}),
        role: 'coach',
        subscription: discoveredCustomerId
          ? {
              ...existingSub,
              stripeCustomerId: existingSub.stripeCustomerId || discoveredCustomerId,
            }
          : existingSub,
      });
    }
  }

  if (opts.allowDevFallback && process.env.NODE_ENV !== 'production') {
    const devUser = await storageInstance.getAdminUserByUid('dev-user-123');
    if (devUser) return devUser;
    const allUsers = await storageInstance.getAdminUsers();
    if (allUsers.length > 0) return allUsers[0];
  }

  return null;
}

export interface WebhookProcessOptions {
  storageInstance?: StorageManager;
  stripeClient?: Stripe | null;
  claimsUpdater?: (uid: string, sub: UserSubscription) => Promise<void>;
  authUserLookup?: AuthUserLookup;
  allowDevFallback?: boolean;
}

export interface WebhookProcessResult {
  received: boolean;
  duplicate?: boolean;
  reconciledFromStripe?: boolean;
  staleSkipped?: boolean;
  unresolvedUser?: boolean;
  paymentRecorded?: PaymentRecord;
}

/**
 * Core idempotent and timestamp-ordered Stripe webhook event processor.
 *
 * 1. Checks `stripe_events/{eventId}` for duplicate delivery protection.
 * 2. Compares `event.created` against `user.subscription.lastWebhookCreated`:
 *    - If `event.created < lastWebhookCreated`, skips applying the stale payload directly
 *      and reconciles authoritative status via `stripe.subscriptions.retrieve()`.
 * 3. Persists immutable payment audit records to `users/{uid}/payments/{invoiceId}`
 *    with a 24-month TTL (`expireAt`).
 */
export async function processStripeWebhookEvent(
  event: Stripe.Event,
  options: WebhookProcessOptions = {}
): Promise<WebhookProcessResult> {
  const storageInstance = options.storageInstance || storage;
  const stripeClient = options.stripeClient !== undefined ? options.stripeClient : getStripeClient();
  const updateSubscription =
    options.claimsUpdater ||
    (async (uid: string, sub: UserSubscription, email?: string) => {
      if (options.storageInstance && options.storageInstance !== storage) {
        await options.storageInstance.saveUserSubscription(uid, sub, email);
      } else {
        await setUserSubscriptionClaims(uid, sub);
      }
    });

  // 1. Idempotency Guard: Check if this exact Stripe event ID was already processed
  if (event.id) {
    const alreadyProcessed = await storageInstance.hasProcessedStripeEvent(event.id);
    if (alreadyProcessed) {
      console.log(`ℹ️ Stripe Webhook: Duplicate event ${event.id} (${event.type}) skipped.`);
      return { received: true, duplicate: true };
    }
  }

  const eventCreated =
    typeof event.created === 'number' ? event.created : Math.floor(Date.now() / 1000);

  let reconciledFromStripe = false;
  let staleSkipped = false;
  let unresolvedUser = false;
  let paymentRecorded: PaymentRecord | undefined;

  /**
   * Reconciles subscription state when an out-of-order (stale) event is detected.
   */
  const reconcileStaleSubscription = async (
    user: AdminUser,
    fallbackSubscriptionId?: string
  ): Promise<void> => {
    const existingSub = user.subscription || (await storageInstance.getUserSubscription(user.uid));
    const lastWebhookCreated = existingSub.lastWebhookCreated || 0;
    const subscriptionId = fallbackSubscriptionId || existingSub.stripeSubscriptionId;

    console.warn(
      `⚠️ Out-of-order Stripe event ${event.id} (${event.type}): event.created=${eventCreated} < lastWebhookCreated=${lastWebhookCreated} for UID ${user.uid}.`
    );

    if (stripeClient && subscriptionId) {
      const liveStripeSub = await stripeClient.subscriptions.retrieve(subscriptionId);
      const authoritativeStatus = mapStripeSubscriptionStatus(liveStripeSub.status);
      const rawPeriodEnd = (liveStripeSub as any).current_period_end;
      const periodEnd = rawPeriodEnd
        ? new Date(rawPeriodEnd * 1000).toISOString()
        : existingSub.currentPeriodEnd;

      const reconciledSub: UserSubscription = {
        ...existingSub,
        status: authoritativeStatus,
        stripeCustomerId:
          typeof liveStripeSub.customer === 'string'
            ? liveStripeSub.customer
            : existingSub.stripeCustomerId,
        stripeSubscriptionId: liveStripeSub.id,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: Boolean(liveStripeSub.cancel_at_period_end),
        lastWebhookCreated: Math.max(lastWebhookCreated, liveStripeSub.created || lastWebhookCreated),
      };

      await updateSubscription(user.uid, reconciledSub);
      reconciledFromStripe = true;
      console.log(
        `🔄 Reconciled ground-truth subscription from Stripe API for UID ${user.uid}: status=${authoritativeStatus}`
      );
    } else {
      staleSkipped = true;
    }
  };

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const uid = session.client_reference_id || (session.metadata?.uid as string);
      const plan = normalizePaidPlanTier(session.metadata?.plan);
      const sessionEmail =
        (session.customer_email || session.customer_details?.email || undefined) as
          | string
          | undefined;

      if (uid) {
        const existingSub = await storageInstance.getUserSubscription(uid, sessionEmail);
        const lastWebhookCreated = existingSub?.lastWebhookCreated || 0;

        if (lastWebhookCreated > 0 && eventCreated < lastWebhookCreated) {
          const user =
            (await storageInstance.getAdminUserByUid(uid)) ||
            ({
              uid,
              email: sessionEmail || '',
              role: 'coach',
              subscription: existingSub,
            } as AdminUser);
          await reconcileStaleSubscription(user, (session.subscription as string) || undefined);
        } else {
          const now = Date.now();
          const periodEnd = new Date(
            now + (plan === 'coach_annual' ? 365 : 30) * 24 * 60 * 60 * 1000
          ).toISOString();

          const updatedSub: UserSubscription = {
            ...existingSub,
            status: 'active',
            tier: plan,
            trialStartedAt: existingSub?.trialStartedAt || new Date().toISOString(),
            trialEndsAt: existingSub?.trialEndsAt || new Date().toISOString(),
            stripeCustomerId: (session.customer as string) || existingSub?.stripeCustomerId,
            stripeSubscriptionId: (session.subscription as string) || existingSub?.stripeSubscriptionId,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: false,
            lastWebhookCreated: eventCreated,
          };

          await updateSubscription(uid, updatedSub);
          console.log(`✅ Activated ${plan} subscription for UID: ${uid}`);
        }

        // Backfill initial Checkout invoice so out-of-order invoice webhooks never drop first payment
        const rawInvoice = session.invoice;
        if (rawInvoice) {
          try {
            let expandedInvoice: any = typeof rawInvoice === 'object' ? rawInvoice : null;
            if (typeof rawInvoice === 'string' && stripeClient?.invoices?.retrieve) {
              expandedInvoice = await stripeClient.invoices.retrieve(rawInvoice, {
                expand: ['payment_intent.payment_method', 'charge'],
              });
            }
            if (
              expandedInvoice &&
              (expandedInvoice.status === 'paid' || typeof expandedInvoice.amount_paid === 'number')
            ) {
              paymentRecorded = await persistStripeInvoicePayment(storageInstance, {
                uid,
                customerEmail: sessionEmail || 'coach@therovers.local',
                invoice: expandedInvoice,
                paymentStatus: 'paid',
                tierHint: plan,
                eventCreated,
              });
            }
          } catch (err) {
            console.warn(`Could not backfill checkout invoice for UID ${uid}:`, err);
          }
        }
      }
      break;
    }

    case 'customer.subscription.updated': {
      const stripeSub = event.data.object as Stripe.Subscription;
      const customerId =
        typeof stripeSub.customer === 'string' ? stripeSub.customer : stripeSub.customer?.id;
      const user = await resolveUserForWebhook(storageInstance, {
        customerId,
        subscriptionId: stripeSub.id,
        uid: stripeSub.metadata?.uid,
        stripeClient,
        authUserLookup: options.authUserLookup,
      });

      if (user) {
        const lastWebhookCreated = user.subscription?.lastWebhookCreated || 0;

        if (lastWebhookCreated > 0 && eventCreated < lastWebhookCreated) {
          await reconcileStaleSubscription(user, stripeSub.id);
        } else {
          const status = mapStripeSubscriptionStatus(stripeSub.status);
          const rawPeriodEnd = (stripeSub as any).current_period_end;
          const periodEnd = rawPeriodEnd
            ? new Date(rawPeriodEnd * 1000).toISOString()
            : user.subscription?.currentPeriodEnd;

          const updatedSub: UserSubscription = {
            ...(user.subscription || {
              trialStartedAt: new Date().toISOString(),
              trialEndsAt: new Date().toISOString(),
              tier: (stripeSub.metadata?.plan as SubscriptionTier) || 'coach_monthly',
            }),
            status,
            stripeCustomerId: customerId,
            stripeSubscriptionId: stripeSub.id,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: stripeSub.cancel_at_period_end,
            lastWebhookCreated: eventCreated,
          };

          await updateSubscription(user.uid, updatedSub);
          console.log(`✅ Synchronized subscription for UID ${user.uid}: status=${status}`);
        }
      }
      break;
    }

    case 'customer.subscription.deleted': {
      const stripeSub = event.data.object as Stripe.Subscription;
      const customerId =
        typeof stripeSub.customer === 'string' ? stripeSub.customer : stripeSub.customer?.id;
      const user = await resolveUserForWebhook(storageInstance, {
        customerId,
        subscriptionId: stripeSub.id,
        uid: stripeSub.metadata?.uid,
        stripeClient,
        authUserLookup: options.authUserLookup,
      });

      if (user) {
        const lastWebhookCreated = user.subscription?.lastWebhookCreated || 0;

        if (lastWebhookCreated > 0 && eventCreated < lastWebhookCreated) {
          await reconcileStaleSubscription(user, stripeSub.id);
        } else {
          const updatedSub: UserSubscription = {
            ...(user.subscription || {
              trialStartedAt: new Date().toISOString(),
              trialEndsAt: new Date().toISOString(),
              tier: (stripeSub.metadata?.plan as SubscriptionTier) || 'coach_monthly',
            }),
            status: 'expired',
            stripeCustomerId: customerId,
            stripeSubscriptionId: stripeSub.id,
            lastWebhookCreated: eventCreated,
          };

          await updateSubscription(user.uid, updatedSub);
          console.log(`❌ Subscription deleted/expired for UID: ${user.uid}`);
        }
      }
      break;
    }

    case 'invoice.payment_succeeded': {
      const invoice = event.data.object as Stripe.Invoice & Record<string, any>;
      const customerId =
        typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id;
      const subscriptionId =
        extractInvoiceSubscriptionId(invoice);
      const { uid: uidFromMeta, plan: planFromMeta } = extractInvoiceMetadata(invoice);

      const user = await resolveUserForWebhook(storageInstance, {
        customerId,
        subscriptionId,
        uid: uidFromMeta,
        email: (invoice.customer_email as string) || undefined,
        stripeClient,
        authUserLookup: options.authUserLookup,
        allowDevFallback: options.allowDevFallback,
      });

      if (!user) {
        unresolvedUser = true;
        console.error(
          `❌ Stripe Webhook invoice.payment_succeeded (${invoice.id || event.id}): Unable to resolve user (customer=${customerId || 'none'}, subscription=${subscriptionId || 'none'}, email=${maskEmailForLog(invoice.customer_email as string)}). Skipping stripe_events mark so Stripe retries.`
        );
        break;
      }

      const resolvedSubscriptionId = subscriptionId || user.subscription?.stripeSubscriptionId;
      const lastWebhookCreated = user.subscription?.lastWebhookCreated || 0;

      if (lastWebhookCreated > 0 && eventCreated < lastWebhookCreated) {
        await reconcileStaleSubscription(user, resolvedSubscriptionId);
      } else {
        const updatedSub: UserSubscription = {
          ...(user.subscription || {
            trialStartedAt: new Date().toISOString(),
            trialEndsAt: new Date().toISOString(),
            tier: planFromMeta || 'coach_monthly',
          }),
          status: 'active',
          tier: user.subscription?.tier === 'free_trial' && planFromMeta ? planFromMeta : user.subscription?.tier || planFromMeta || 'coach_monthly',
          stripeCustomerId: customerId || user.subscription?.stripeCustomerId,
          stripeSubscriptionId: resolvedSubscriptionId,
          lastWebhookCreated: eventCreated,
        };
        await updateSubscription(user.uid, updatedSub);
      }

      // Enrich payment method card brand/last4 if Stripe omitted expanded payment_intent on webhook
      let invoiceToRecord = invoice;
      if (!extractInvoicePaymentMethod(invoice).last4 && stripeClient?.invoices?.retrieve && invoice.id) {
        try {
          invoiceToRecord = (await stripeClient.invoices.retrieve(invoice.id, {
            expand: ['payment_intent.payment_method', 'charge'],
          })) as any;
        } catch {
          // Fall back cleanly to webhook payload
        }
      }

      paymentRecorded = await persistStripeInvoicePayment(storageInstance, {
        uid: user.uid,
        customerEmail: user.email,
        invoice: invoiceToRecord,
        paymentStatus: 'paid',
        tierHint: planFromMeta || user.subscription?.tier,
        eventCreated,
      });

      console.log(`🧾 Recorded payment ${paymentRecorded.id} for UID: ${user.uid}`);
      break;
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice & Record<string, any>;
      const customerId =
        typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id;
      const subscriptionId = extractInvoiceSubscriptionId(invoice);
      const { uid: uidFromMeta, plan: planFromMeta } = extractInvoiceMetadata(invoice);

      const user = await resolveUserForWebhook(storageInstance, {
        customerId,
        subscriptionId,
        uid: uidFromMeta,
        email: (invoice.customer_email as string) || undefined,
        stripeClient,
        authUserLookup: options.authUserLookup,
        allowDevFallback: options.allowDevFallback,
      });

      if (!user) {
        unresolvedUser = true;
        console.error(
          `❌ Stripe Webhook invoice.payment_failed (${invoice.id || event.id}): Unable to resolve user (customer=${customerId || 'none'}, subscription=${subscriptionId || 'none'}, email=${maskEmailForLog(invoice.customer_email as string)}). Skipping stripe_events mark so Stripe retries.`
        );
        break;
      }

      const resolvedSubscriptionId = subscriptionId || user.subscription?.stripeSubscriptionId;
      const lastWebhookCreated = user.subscription?.lastWebhookCreated || 0;

      if (lastWebhookCreated > 0 && eventCreated < lastWebhookCreated) {
        await reconcileStaleSubscription(user, resolvedSubscriptionId);
      } else if (user.subscription) {
        const updatedSub: UserSubscription = {
          ...user.subscription,
          status: 'past_due',
          lastWebhookCreated: eventCreated,
        };
        await updateSubscription(user.uid, updatedSub);
        console.warn(`⚠️ Payment failed: marked subscription past_due for UID: ${user.uid}`);
      }

      paymentRecorded = await persistStripeInvoicePayment(storageInstance, {
        uid: user.uid,
        customerEmail: user.email,
        invoice,
        paymentStatus: 'failed',
        tierHint: planFromMeta || user.subscription?.tier,
        eventCreated,
      });
      break;
    }

    default:
      // Ignore unhandled event types
      break;
  }

  // Record processed event ID for 30-day idempotency protection only when user resolution succeeded
  if (event.id && !unresolvedUser) {
    await storageInstance.recordProcessedStripeEvent(event.id, event.type);
  }

  return {
    received: !unresolvedUser,
    reconciledFromStripe: reconciledFromStripe || undefined,
    staleSkipped: staleSkipped || undefined,
    unresolvedUser: unresolvedUser || undefined,
    paymentRecorded,
  };
}

/**
 * GET /api/billing/subscription
 * Retrieves the current user's subscription, trial days remaining, and plan details.
 */
router.get('/subscription', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const sub = await storage.getUserSubscription(uid, req.user!.email);
    const daysRemaining = getTrialDaysRemaining(sub);
    const active = isSubscriptionActive(sub);

    return res.json({
      subscription: sub,
      trialDaysRemaining: daysRemaining,
      isSubscriptionActive: active,
      stripeConfigured: !!getStripeClient(),
      pricingPlans: PRICING_PLANS,
    });
  } catch (err: any) {
    console.error('Error fetching subscription:', err);
    return res.status(500).json({ error: 'Failed to retrieve subscription' });
  }
});

/**
 * Backfills historical invoices from Stripe into `users/{uid}/payments` when the local ledger
 * is empty or when `force` is requested.
 */
export async function syncBillingHistoryFromStripe(options: {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  storageInstance?: StorageManager;
  stripeClient?: Stripe | null;
  force?: boolean;
}): Promise<PaymentRecord[]> {
  const storageInstance = options.storageInstance || storage;
  const stripeClient =
    options.stripeClient !== undefined ? options.stripeClient : getStripeClient();
  const sub = await storageInstance.getUserSubscription(options.uid, options.email);
  let payments = await storageInstance.getUserPayments(options.uid, 24);

  if ((payments.length === 0 || options.force) && stripeClient) {
    let customerId = sub?.stripeCustomerId;

    if (!customerId && options.email && options.emailVerified !== false) {
      try {
        const customers = await stripeClient.customers.list({
          email: options.email,
          limit: 5,
        });
        const matched = customers.data.find((c) => !(c as any).deleted) || customers.data[0];
        if (matched?.id) {
          customerId = matched.id;
          await storageInstance.saveUserSubscription(
            options.uid,
            { stripeCustomerId: customerId },
            options.email
          );
        }
      } catch (err) {
        console.warn(`Stripe customer lookup fallback failed for UID ${options.uid}:`, err);
      }
    }

    if (customerId) {
      try {
        const invoices = await stripeClient.invoices.list({
          customer: customerId,
          limit: 24,
          expand: ['data.payment_intent.payment_method'],
        });

        for (const inv of invoices.data) {
          if (inv.status !== 'paid' && inv.status !== 'open' && inv.status !== 'uncollectible') {
            continue;
          }
          const paymentStatus = inv.status === 'paid' ? 'paid' : 'failed';
          await persistStripeInvoicePayment(storageInstance, {
            uid: options.uid,
            customerEmail:
              (inv.customer_email as string) || options.email || 'coach@therovers.local',
            invoice: inv,
            paymentStatus,
            tierHint: sub?.tier,
          });
        }
        payments = await storageInstance.getUserPayments(options.uid, 24);
      } catch (err) {
        console.warn(`Stripe invoice backfill failed for UID ${options.uid}:`, err);
      }
    }
  }

  return payments;
}

/**
 * GET /api/billing/history
 * Returns the authenticated user's payment and invoice history ordered by paidAt DESC (limit 24),
 * automatically backfilling historical Stripe invoices if the local ledger is empty or `?sync=true`.
 */
router.get('/history', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const forceSync = req.query.sync === 'true';
    const payments = await syncBillingHistoryFromStripe({
      uid,
      email: req.user!.email,
      emailVerified: req.user!.emailVerified,
      force: forceSync,
    });
    return res.json({ payments });
  } catch (err: any) {
    console.error('Error fetching billing history:', err);
    return res.status(500).json({ error: 'Failed to retrieve billing history' });
  }
});

/**
 * POST /api/billing/create-checkout-session
 * Creates a Stripe Checkout Session for Coach Monthly or Annual.
 */
router.post('/create-checkout-session', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email;
    const { plan = 'coach_monthly', successUrl, cancelUrl } = req.body;

    if (plan !== 'coach_monthly' && plan !== 'coach_annual') {
      return res.status(400).json({ error: 'Invalid plan selected. Choose coach_monthly or coach_annual.' });
    }

    const origin = resolveTrustedOrigin(req.headers.origin);
    let finalSuccessUrl = `${origin}/#billing-success?session_id={CHECKOUT_SESSION_ID}`;
    if (successUrl !== undefined) {
      const validated = validateSafeRedirectUrl(successUrl);
      if (!validated) {
        return res.status(400).json({ error: 'Invalid successUrl redirect origin.' });
      }
      finalSuccessUrl = validated;
    }

    let finalCancelUrl = `${origin}/#billing-canceled`;
    if (cancelUrl !== undefined) {
      const validated = validateSafeRedirectUrl(cancelUrl);
      if (!validated) {
        return res.status(400).json({ error: 'Invalid cancelUrl redirect origin.' });
      }
      finalCancelUrl = validated;
    }

    const planConfig = PRICING_PLANS[plan as keyof typeof PRICING_PLANS];
    const currentSub = await storage.getUserSubscription(uid, email);
    const stripeClient = getStripeClient();

    // Fallback in dev/test when Stripe is not configured
    if (!stripeClient) {
      const mockSessionId = `mock_session_${Date.now()}`;
      return res.json({
        url: successUrl ? `${finalSuccessUrl}?simulated=true&plan=${plan}` : `/#checkout-success?simulated=true&plan=${plan}`,
        sessionId: mockSessionId,
        simulated: true,
      });
    }

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: 'subscription',
      client_reference_id: uid,
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            product_data: {
              name: `SubShuffle: ${planConfig.name}`,
              description: planConfig.description,
            },
            unit_amount: planConfig.unitAmount,
            recurring: {
              interval: planConfig.interval,
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        uid,
        plan,
      },
      subscription_data: {
        metadata: {
          uid,
          plan,
        },
      },
      success_url: finalSuccessUrl,
      cancel_url: finalCancelUrl,
    };

    if (currentSub?.stripeCustomerId) {
      sessionParams.customer = currentSub.stripeCustomerId;
    } else if (email) {
      sessionParams.customer_email = email;
    }

    const session = await stripeClient.checkout.sessions.create(sessionParams);

    return res.json({
      url: session.url,
      sessionId: session.id,
    });
  } catch (err: any) {
    console.error('Error creating Stripe checkout session:', err);
    return res.status(500).json({ error: err.message || 'Failed to create checkout session' });
  }
});

/**
 * POST /api/billing/create-portal-session
 * Generates a Stripe Customer Portal link allowing coaches to manage payment methods,
 * download VAT receipts, and manage renewal.
 */
router.post('/create-portal-session', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const { returnUrl } = req.body;
    const currentSub = await storage.getUserSubscription(uid);
    const origin = resolveTrustedOrigin(req.headers.origin);
    let finalReturnUrl = `${origin}/lineup`;
    if (returnUrl !== undefined) {
      const validated = validateSafeRedirectUrl(returnUrl);
      if (!validated) {
        return res.status(400).json({ error: 'Invalid returnUrl redirect origin.' });
      }
      finalReturnUrl = validated;
    }
    const stripeClient = getStripeClient();

    if (!stripeClient || !currentSub?.stripeCustomerId) {
      return res.json({
        url: `${origin}/#billing-portal?simulated=true`,
        simulated: true,
      });
    }

    const portalSession = await stripeClient.billingPortal.sessions.create({
      customer: currentSub.stripeCustomerId,
      return_url: finalReturnUrl,
    });

    return res.json({
      url: portalSession.url,
    });
  } catch (err: any) {
    console.error('Error creating Stripe portal session:', err);
    return res.status(500).json({ error: err.message || 'Failed to create customer portal session' });
  }
});

/**
 * POST /api/billing/webhook
 * Handles incoming Stripe Webhook events with signature verification,
 * idempotency protection, out-of-order reconciliation, and payment ledger persistence.
 */
router.post('/webhook', async (req: AuthenticatedRequest, res: Response) => {
  let event: Stripe.Event;

  try {
    const sig = req.headers['stripe-signature'] as string;
    const stripeClient = getStripeClient();
    const webhookSecret = getWebhookSecret();

    if (process.env.NODE_ENV === 'production' || webhookSecret) {
      if (!stripeClient || !webhookSecret) {
        return res.status(503).json({ error: 'Stripe webhook verification is not configured' });
      }
      if (!sig) {
        return res.status(400).send('Webhook signature error: Missing stripe-signature header');
      }
      const rawBody = req.rawBody || (req.body instanceof Buffer ? req.body : Buffer.from(JSON.stringify(req.body)));
      event = stripeClient.webhooks.constructEvent(rawBody, sig, webhookSecret);
    } else {
      // In development / testing environments without live Stripe webhook secret
      event = req.body;
    }
  } catch (err: any) {
    console.error(`⚠️ Stripe Webhook signature verification failed:`, err.message);
    return res.status(400).send(`Webhook signature error: ${err.message}`);
  }

  try {
    const result = await processStripeWebhookEvent(event, {
      allowDevFallback: process.env.NODE_ENV !== 'production',
    });
    if (result.unresolvedUser) {
      return res.status(500).json({
        error: 'Unable to resolve target user for Stripe webhook event',
        unresolvedUser: true,
      });
    }
    return res.json(result);
  } catch (err: any) {
    console.error('Error processing Stripe webhook:', err);
    return res.status(500).json({ error: 'Failed to process webhook event' });
  }
});

/**
 * POST /api/billing/mock-activate
 * Development & Testing helper to simulate switching subscription states
 * (trialing, active, expired, past_due) without requiring live Stripe webhooks.
 */
if (process.env.NODE_ENV !== 'production') {
  router.post('/mock-activate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || 'coach@therovers.local';
      const {
        status = 'active',
        tier = 'coach_monthly',
        trialEndsAt,
        currentPeriodEnd,
        recordMockPayment = false,
      } = req.body;

      const sub: UserSubscription = {
        status,
        tier,
        trialStartedAt: new Date().toISOString(),
        trialEndsAt:
          trialEndsAt ||
          (status === 'trialing'
            ? new Date(Date.now() + 30 * 86400000).toISOString()
            : new Date().toISOString()),
        currentPeriodEnd:
          currentPeriodEnd ||
          (status === 'active'
            ? new Date(Date.now() + 30 * 86400000).toISOString()
            : undefined),
        stripeCustomerId: `cus_mock_${uid}`,
        stripeSubscriptionId: `sub_mock_${uid}`,
        lastWebhookCreated: Math.floor(Date.now() / 1000),
      };

      await setUserSubscriptionClaims(uid, sub);

      if (recordMockPayment) {
        const isAnnual = tier === 'coach_annual';
        await storage.saveUserPayment(uid, {
          id: `in_mock_${Date.now()}`,
          userId: uid,
          customerEmail: email,
          amountPaid: isAnnual ? 1500 : 150,
          currency: 'gbp',
          status: status === 'past_due' ? 'failed' : 'paid',
          description: isAnnual ? 'Coach Annual Plan' : 'Coach Monthly Plan',
          paidAt: new Date().toISOString(),
          hostedInvoiceUrl: `https://invoice.stripe.com/i/acct_mock/test_${uid}`,
          invoicePdfUrl: `https://pay.stripe.com/invoice/acct_mock/test_${uid}/pdf`,
          paymentMethod: {
            brand: 'visa',
            last4: '4242',
          },
        });
      }

      return res.json({ success: true, subscription: sub });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });
}

export default router;
