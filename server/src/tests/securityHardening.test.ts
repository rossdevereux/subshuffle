import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import express from 'express';
import { storage, StorageManager } from '../db/storage.js';
import apiRouter from '../routes/api.js';
import billingRouter, {
  setStripeClientForTesting,
  validateSafeRedirectUrl,
  syncBillingHistoryFromStripe,
  maskEmailForLog,
} from '../routes/billing.js';
import supportRouter, {
  MAX_SUMMARY_LENGTH,
  SUPPORT_RATE_LIMIT_MAX,
  resetSupportRateLimitForTesting,
  submitSupportTicket,
} from '../routes/support.js';
import { requireActiveSubscription } from '../middleware/requireActiveSubscription.js';
import { AuthenticatedRequest, optionalAuth } from '../middleware/auth.js';
import {
  isAllowedCorsOrigin,
  securityHeadersMiddleware,
  stripProdErrorDetailsMiddleware,
} from '../middleware/securityHeaders.js';
import { Team, Player, Fixture } from '../types.js';

describe('Security Hardening & Authorization Regression Suite (Issue #48)', () => {
  let server: http.Server;
  let baseUrl: string;

  const ownerA = 'sec_owner_a';
  const ownerAEmail = 'owner.a@security.local';
  const coachShared = 'sec_coach_shared';
  const coachSharedEmail = 'shared@security.local';
  const attackerB = 'sec_attacker_b';
  const attackerBEmail = 'attacker.b@security.local';

  const teamAId = 'sec_team_a';
  const playerAId = 'sec_player_a';
  const fixtureAId = 'sec_fixture_a';

  const teamA: Team = {
    id: teamAId,
    name: 'Rovers U10 Security',
    ownerId: ownerA,
    ownerEmail: ownerAEmail,
    sharedWith: [coachShared],
    settings: {
      pitchPlayerCount: 7,
      matchdaySquadCap: 10,
      subCount: 3,
      matchPeriodCount: 2,
      periodDurationMinutes: 25,
      targetGameTimePercent: 50,
      defaultFormation: '2-3-1',
    },
    createdAt: new Date().toISOString(),
  };

  const playerA: Player = {
    id: playerAId,
    teamId: teamAId,
    name: 'Billy Security',
    preferredPositions: ['Midfield'],
    unavailableDates: [],
    matchesPlayed: 1,
    totalMinutesPlayed: 25,
  };

  const fixtureA: Fixture = {
    id: fixtureAId,
    teamId: teamAId,
    opponent: 'United FC',
    venue: 'Home',
    date: '2026-12-12',
    status: 'Upcoming',
    matchSquad: {
      selectedPlayerIds: [playerAId],
      lineupsByPeriod: {
        1: { pitch: { GK: playerAId }, bench: [] },
      },
      playerPeriodPositions: {},
      plannedSubs: [],
    },
  };

  before(async () => {
    const app = express();
    app.use(
      express.json({
        verify: (req: any, _res, buf) => {
          req.rawBody = buf;
        },
      })
    );
    app.use('/api', apiRouter);
    app.use('/api/billing', billingRouter);
    app.use('/api/support', supportRouter);

    await storage.upsertAdminUser({
      uid: ownerA,
      email: ownerAEmail,
      role: 'owner',
      subscription: {
        status: 'active',
        tier: 'coach_monthly',
        trialStartedAt: new Date().toISOString(),
        trialEndsAt: new Date().toISOString(),
      },
    });
    await storage.upsertAdminUser({
      uid: coachShared,
      email: coachSharedEmail,
      role: 'coach',
      subscription: {
        status: 'active',
        tier: 'coach_monthly',
        trialStartedAt: new Date().toISOString(),
        trialEndsAt: new Date().toISOString(),
      },
    });
    await storage.upsertAdminUser({
      uid: attackerB,
      email: attackerBEmail,
      role: 'coach',
      subscription: {
        status: 'active',
        tier: 'coach_monthly',
        trialStartedAt: new Date().toISOString(),
        trialEndsAt: new Date().toISOString(),
      },
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await storage.saveTeam({ ...teamA, sharedWith: [coachShared] });
    await storage.savePlayer({ ...playerA });
    await storage.saveFixture({ ...fixtureA });
  });

  after(async () => {
    await storage.deleteFixture(fixtureAId);
    await storage.deletePlayer(playerAId);
    await storage.deleteTeam(teamAId);
    await storage.deleteAdminUser(ownerA);
    await storage.deleteAdminUser(coachShared);
    await storage.deleteAdminUser(attackerB);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('[C-1] optionalAuth ignores x-user-* spoofing, mock tokens, and unsigned JWTs in production', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      // 1. Header spoofing on unauthenticated GET /api/teams -> 401
      const headerSpoofRes = await fetch(`${baseUrl}/teams`, {
        headers: {
          'x-user-id': ownerA,
          'x-user-email': ownerAEmail,
          'x-user-role': 'owner',
        },
      });
      assert.equal(headerSpoofRes.status, 401);

      // 2. Mock token in production -> 401
      const mockTokenRes = await fetch(`${baseUrl}/teams`, {
        headers: {
          Authorization: 'Bearer mock-dev-token',
          'x-user-id': ownerA,
        },
      });
      assert.equal(mockTokenRes.status, 401);

      // 3. Unsigned forged base64 JWT in production -> 401
      const forgedPayload = Buffer.from(JSON.stringify({ sub: ownerA, email: ownerAEmail, role: 'owner' })).toString('base64');
      const forgedJwtRes = await fetch(`${baseUrl}/teams`, {
        headers: {
          Authorization: `Bearer hdr.${forgedPayload}.fakesig`,
        },
      });
      assert.equal(forgedJwtRes.status, 401);

      // 4. Public /changelog remains accessible when unauthenticated
      const changelogRes = await fetch(`${baseUrl}/changelog`);
      assert.equal(changelogRes.status, 200);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('[C-2] requireActiveSubscription blocks x-bypass-subscription and header claim spoofing in production', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';

    const expiredUid = 'sec_expired_coach';
    await storage.upsertAdminUser({
      uid: expiredUid,
      email: 'expired@security.local',
      role: 'coach',
      subscription: {
        status: 'expired',
        tier: 'free_trial',
        trialStartedAt: new Date(Date.now() - 40 * 86400000).toISOString(),
        trialEndsAt: new Date(Date.now() - 10 * 86400000).toISOString(),
      },
    });

    try {
      let nextCalled = false;
      let statusSent = 200;
      const mockReq = {
        headers: {
          'x-bypass-subscription': 'true',
          'x-subscription-status': 'active',
          'x-subscription-tier': 'free_for_life',
        },
        user: {
          uid: expiredUid,
          email: 'expired@security.local',
          role: 'coach',
        },
      } as unknown as AuthenticatedRequest;

      const mockRes: any = {
        status(code: number) {
          statusSent = code;
          return this;
        },
        json() {
          return this;
        },
      };

      await requireActiveSubscription(mockReq, mockRes, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, false);
      assert.equal(statusSent, 402);

      // Also verify optionalAuth attaches no user when unauthenticated
      let optNext = false;
      const optReq = {
        headers: { 'x-user-id': expiredUid, 'x-subscription-status': 'active' },
      } as unknown as AuthenticatedRequest;
      await optionalAuth(optReq, mockRes, () => {
        optNext = true;
      });
      assert.equal(optNext, true);
      assert.equal(optReq.user, undefined);
    } finally {
      process.env.NODE_ENV = prevEnv;
      await storage.deleteAdminUser(expiredUid);
    }
  });

  it('[C-3] blocks cross-tenant IDOR on every team, player, and fixture sub-route', async () => {
    const attackerHeaders = {
      'Content-Type': 'application/json',
      'x-user-id': attackerB,
      'x-user-email': attackerBEmail,
      'x-user-role': 'owner',
    };

    const checks: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'POST', path: `/teams/${teamAId}/formations`, body: { name: 'Bad', slots: [{ label: 'GK', role: 'Goalkeeper', x: 50, y: 90 }] } },
      { method: 'PUT', path: `/fixtures/${fixtureAId}/fixed-positions`, body: { fixedPlayerPositions: {} } },
      { method: 'PUT', path: `/fixtures/${fixtureAId}/captain`, body: { captainId: playerAId } },
      { method: 'PUT', path: `/fixtures/${fixtureAId}/player-of-the-match`, body: { playerOfTheMatchId: playerAId } },
      { method: 'PUT', path: `/fixtures/${fixtureAId}/squad`, body: fixtureA.matchSquad },
      { method: 'POST', path: `/fixtures/${fixtureAId}/auto-rotate`, body: {} },
      { method: 'GET', path: `/fixtures/${fixtureAId}/stats` },
      { method: 'PUT', path: `/fixtures/${fixtureAId}/post-match`, body: { trackingMode: 'equal' } },
      { method: 'GET', path: `/fixtures/${fixtureAId}/live-status` },
      { method: 'GET', path: `/fixtures/${fixtureAId}/suggested-subs` },
      { method: 'GET', path: `/fixtures/${fixtureAId}/export/whatsapp` },
      { method: 'POST', path: '/players', body: { name: 'Injected', teamId: teamAId } },
      { method: 'POST', path: '/fixtures', body: { opponent: 'Injected FC', date: '2026-12-20', teamId: teamAId } },
    ];

    for (const check of checks) {
      const res = await fetch(`${baseUrl}${check.path}`, {
        method: check.method,
        headers: attackerHeaders,
        ...(check.body !== undefined ? { body: JSON.stringify(check.body) } : {}),
      });
      assert.equal(res.status, 403, `Expected 403 for ${check.method} ${check.path}, got ${res.status}`);
    }

    // Bulk import item smuggling check (valid team owned by B? even with nonexistent/other teamId item)
    const teamB: Team = { ...teamA, id: 'sec_team_b', ownerId: attackerB, ownerEmail: attackerBEmail, sharedWith: [] };
    await storage.saveTeam(teamB);
    try {
      const bulkSmuggleRes = await fetch(`${baseUrl}/players/bulk`, {
        method: 'POST',
        headers: attackerHeaders,
        body: JSON.stringify({
          teamId: 'sec_team_b',
          players: [{ name: 'Cross-Tenant Smuggled Player', teamId: teamAId }],
        }),
      });
      assert.equal(bulkSmuggleRes.status, 403);
    } finally {
      await storage.deleteTeam('sec_team_b');
    }

    // Creation targeting nonexistent teamId returns 404
    const missingTeamPlayerRes = await fetch(`${baseUrl}/players`, {
      method: 'POST',
      headers: attackerHeaders,
      body: JSON.stringify({ name: 'Ghost Player', teamId: 'nonexistent_team_id_999' }),
    });
    assert.equal(missingTeamPlayerRes.status, 404);

    // Non-owner shared coach and dev-user-123 cannot delete team owned by ownerA
    const sharedDeleteRes = await fetch(`${baseUrl}/teams/${teamAId}`, {
      method: 'DELETE',
      headers: { 'x-user-id': coachShared, 'x-user-email': coachSharedEmail },
    });
    assert.equal(sharedDeleteRes.status, 403);

    const devBypassDeleteRes = await fetch(`${baseUrl}/teams/${teamAId}`, {
      method: 'DELETE',
      headers: { 'x-user-id': 'dev-user-123', 'x-user-email': 'other@therovers.local' },
    });
    assert.equal(devBypassDeleteRes.status, 403);
  });

  it('[C-4] firestore.rules locks down adminUsers/settings/payments and enforces verified email', () => {
    const rulesPath = path.resolve(process.cwd(), '..', 'firestore.rules');
    const resolved = fs.existsSync(rulesPath)
      ? rulesPath
      : path.resolve(process.cwd(), 'firestore.rules');
    const rules = fs.readFileSync(resolved, 'utf8');

    assert.match(rules, /email_verified == true/);
    assert.match(rules, /match \/adminUsers\/\{adminId\}[\s\S]*allow read, write: if false;/);
    assert.match(rules, /match \/settings\/\{settingId\}[\s\S]*allow write: if false;/);
    assert.match(rules, /match \/users\/\{userId\}\/\{document=\*\*\}[\s\S]*allow read, write: if false;/);
  });

  it('[H-1 & H-2] enforces Stripe webhook signature when configured and rejects untrusted redirect URLs', async () => {
    assert.equal(validateSafeRedirectUrl('https://subshuffle.com/lineup'), 'https://subshuffle.com/lineup');
    assert.equal(validateSafeRedirectUrl('https://evil.example.com/phish'), null);
    assert.equal(validateSafeRedirectUrl('javascript:alert(1)'), null);

    // 1. Checkout & portal reject open redirect origins
    const authHeaders = {
      'Content-Type': 'application/json',
      'x-user-id': ownerA,
      'x-user-email': ownerAEmail,
      Authorization: 'Bearer mock-dev-token',
    };

    const badCheckoutRes = await fetch(`${baseUrl}/billing/create-checkout-session`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        plan: 'coach_monthly',
        successUrl: 'https://evil.example.com/steal',
      }),
    });
    assert.equal(badCheckoutRes.status, 400);

    const badPortalRes = await fetch(`${baseUrl}/billing/create-portal-session`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        returnUrl: 'javascript:alert(document.cookie)',
      }),
    });
    assert.equal(badPortalRes.status, 400);

    // 2. Webhook refuses unsigned payload whenever STRIPE_WEBHOOK_SECRET is configured
    const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_strict';
    setStripeClientForTesting({ webhooks: { constructEvent: () => ({}) } } as any);
    try {
      const res = await fetch(`${baseUrl}/billing/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'evt_forged', type: 'checkout.session.completed', data: { object: {} } }),
      });
      assert.equal(res.status, 400);
    } finally {
      setStripeClientForTesting(undefined);
      if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
      else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
    }
  });

  it('[H-3 & H-4] blocks mass-assignment ownership/teamId tampering and javascript: mapsUrl XSS', async () => {
    const sharedHeaders = {
      'Content-Type': 'application/json',
      'x-user-id': coachShared,
      'x-user-email': coachSharedEmail,
    };

    // 1. Shared coach cannot hijack ownerId or sharedWith via PUT /api/teams/:id
    const teamPutRes = await fetch(`${baseUrl}/teams/${teamAId}`, {
      method: 'PUT',
      headers: sharedHeaders,
      body: JSON.stringify({
        name: 'Updated Name Only',
        ownerId: coachShared,
        ownerEmail: coachSharedEmail,
        sharedWith: [],
      }),
    });
    assert.equal(teamPutRes.status, 200);
    const updatedTeam = await teamPutRes.json();
    assert.equal(updatedTeam.name, 'Updated Name Only');
    assert.equal(updatedTeam.ownerId, ownerA);
    assert.equal(updatedTeam.ownerEmail, ownerAEmail);

    // 2. PUT /api/players/:id and /api/fixtures/:id cannot reassign teamId
    const playerPutRes = await fetch(`${baseUrl}/players/${playerAId}`, {
      method: 'PUT',
      headers: sharedHeaders,
      body: JSON.stringify({ name: 'Renamed Player', teamId: 'hijacked_team_id' }),
    });
    assert.equal(playerPutRes.status, 200);
    const updatedPlayer = await playerPutRes.json();
    assert.equal(updatedPlayer.teamId, teamAId);

    const fixturePutRes = await fetch(`${baseUrl}/fixtures/${fixtureAId}`, {
      method: 'PUT',
      headers: sharedHeaders,
      body: JSON.stringify({ opponent: 'New Opponent', teamId: 'hijacked_team_id' }),
    });
    assert.equal(fixturePutRes.status, 200);
    const updatedFixture = await fixturePutRes.json();
    assert.equal(updatedFixture.teamId, teamAId);

    // 3. Reject javascript: / data: mapsUrl on POST & PUT /api/fixtures
    const badMapsPost = await fetch(`${baseUrl}/fixtures`, {
      method: 'POST',
      headers: sharedHeaders,
      body: JSON.stringify({
        teamId: teamAId,
        opponent: 'XSS FC',
        date: '2026-12-21',
        mapsUrl: 'javascript:alert(1)',
      }),
    });
    assert.equal(badMapsPost.status, 400);

    const badMapsPut = await fetch(`${baseUrl}/fixtures/${fixtureAId}`, {
      method: 'PUT',
      headers: sharedHeaders,
      body: JSON.stringify({
        mapsUrl: 'data:text/html,<script>alert(1)</script>',
      }),
    });
    assert.equal(badMapsPut.status, 400);
  });

  it('[H-5] mobile deep-link handoff omits refreshToken on web client and enforces state nonce', () => {
    const repoRoot = fs.existsSync(path.resolve(process.cwd(), 'client'))
      ? process.cwd()
      : path.resolve(process.cwd(), '..');

    const rootLayoutSrc = fs.readFileSync(
      path.join(repoRoot, 'client', 'src', 'RootLayout.tsx'),
      'utf8'
    );
    assert.ok(!rootLayoutSrc.includes('refreshToken,'), 'RootLayout must not leak refreshToken in subshuffle://auth URL');
    assert.ok(rootLayoutSrc.includes('mobileAuthState'), 'RootLayout must preserve mobileAuthState handoff nonce');

    const mobileAuthSrc = fs.readFileSync(
      path.join(repoRoot, 'mobile', 'src', 'services', 'mobileAuthService.ts'),
      'utf8'
    );
    assert.ok(mobileAuthSrc.includes('isValidMobileAuthState'), 'mobileAuthService must validate state nonce');
    assert.ok(mobileAuthSrc.includes('__DEV__'), 'mobileAuthService must gate API key scraping behind __DEV__');
  });

  it('[M-1] enforces strict CORS origin allowlist, API security headers, and firebase.json CSP/HSTS', () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      assert.equal(isAllowedCorsOrigin('https://subshuffle.com'), true);
      assert.equal(isAllowedCorsOrigin('https://beta.subshuffle.com'), true);
      assert.equal(isAllowedCorsOrigin('https://evil.example.com'), false);
      assert.equal(isAllowedCorsOrigin('http://localhost:5173'), false);

      const headers: Record<string, string> = {};
      let nextCalled = false;
      securityHeadersMiddleware(
        {} as any,
        {
          setHeader: (k: string, v: string) => {
            headers[k] = v;
          },
        } as any,
        () => {
          nextCalled = true;
        }
      );
      assert.equal(nextCalled, true);
      assert.equal(headers['X-Content-Type-Options'], 'nosniff');
      assert.equal(headers['X-Frame-Options'], 'DENY');
      assert.ok(headers['Strict-Transport-Security']?.includes('max-age=31536000'));

      // Error detail stripping in production
      let sentBody: any = null;
      const mockRes: any = {
        statusCode: 500,
        json: (b: any) => {
          sentBody = b;
          return mockRes;
        },
      };
      stripProdErrorDetailsMiddleware({} as any, mockRes, () => {});
      mockRes.json({ error: 'Server failed', details: 'sensitive stack msg' });
      assert.deepEqual(sentBody, { error: 'Server failed' });
    } finally {
      process.env.NODE_ENV = prevEnv;
    }

    const repoRoot = fs.existsSync(path.resolve(process.cwd(), 'firebase.json'))
      ? process.cwd()
      : path.resolve(process.cwd(), '..');
    const firebaseJson = fs.readFileSync(path.join(repoRoot, 'firebase.json'), 'utf8');
    assert.match(firebaseJson, /"Content-Security-Policy"/);
    assert.match(firebaseJson, /"Strict-Transport-Security"/);
    assert.match(firebaseJson, /"Permissions-Policy"/);
  });

  it('[M-2] enforces support ticket size bounds, control-char stripping, and per-UID rate limits', async () => {
    const oversized = await submitSupportTicket(
      {
        category: 'bug',
        summary: 'x'.repeat(MAX_SUMMARY_LENGTH + 10),
        description: 'Valid description',
        telemetry: {
          userEmail: 'coach@security.local',
          userId: 'u_m2',
          currentPath: '/',
          viewport: '1280x800',
          userAgent: 'UA',
          appVersion: '1.13.3',
          onlineStatus: true,
          timestamp: new Date().toISOString(),
        },
      },
      { uid: 'u_m2', email: 'coach@security.local' }
    );
    assert.equal(oversized.status, 400);

    const stripped = await submitSupportTicket(
      {
        category: 'question',
        summary: 'Clean\x00\x07 Summary',
        description: 'Line\x00 body',
        telemetry: {
          userEmail: 'coach@security.local',
          userId: 'u_m2',
          currentPath: '/\x00path',
          viewport: '390x844',
          userAgent: 'UA',
          appVersion: '1.13.3',
          onlineStatus: true,
          timestamp: new Date().toISOString(),
        },
      },
      { uid: 'u_m2', email: 'coach@security.local' },
      { jiraUserEmail: '', jiraApiToken: '' }
    );
    assert.equal(stripped.status, 201);
    const adfText = JSON.stringify(stripped.body.adfPayload);
    assert.ok(!adfText.includes('\\u0000'));

    resetSupportRateLimitForTesting();
    try {
      for (let i = 0; i < SUPPORT_RATE_LIMIT_MAX; i++) {
        const res = await fetch(`${baseUrl}/support/ticket`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-user-id': 'rate_limit_coach',
            Authorization: 'Bearer mock-dev-token',
          },
          body: JSON.stringify({
            category: 'question',
            summary: `Rate check ${i}`,
            description: 'Testing rate limit boundary',
          }),
        });
        assert.equal(res.status, 201);
      }

      const blockedRes = await fetch(`${baseUrl}/support/ticket`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': 'rate_limit_coach',
          Authorization: 'Bearer mock-dev-token',
        },
        body: JSON.stringify({
          category: 'question',
          summary: 'Rate check over limit',
          description: 'Should trigger 429',
        }),
      });
      assert.equal(blockedRes.status, 429);
    } finally {
      resetSupportRateLimitForTesting();
    }
  });

  it('[M-3] deletes Firestore payments subcollection, cancels Stripe subscription on DELETE /account/me, and masks log emails', async () => {
    assert.equal(maskEmailForLog('coach.ross@subshuffle.com'), 'c***@subshuffle.com');
    assert.equal(maskEmailForLog(undefined), 'none');

    // 1. Mock Firestore subcollection purge in StorageManager.deleteUserAccount
    const subDocsDeleted: string[] = [];
    const mockFirestore: any = {
      collection: (name: string) => ({
        doc: (id: string) => ({
          set: async () => {},
          get: async () => ({ exists: false, data: () => undefined }),
          delete: async () => {},
          collection: (sub: string) =>
            name === 'users' && sub === 'payments'
              ? {
                  get: async () => ({
                    docs: [
                      {
                        id: 'in_subcol_1',
                        ref: {
                          delete: async () => {
                            subDocsDeleted.push(`${id}/in_subcol_1`);
                          },
                        },
                      },
                    ],
                  }),
                }
              : { get: async () => ({ docs: [] }) },
        }),
        where: () => ({ get: async () => ({ docs: [] }) }),
        get: async () => ({ empty: true, docs: [] }),
      }),
    };
    const mockStorage = new StorageManager(mockFirestore);
    await mockStorage.deleteUserAccount('gdpr_uid_1', 'gdpr1@security.local');
    assert.deepEqual(subDocsDeleted, ['gdpr_uid_1/in_subcol_1']);

    // 2. Active Stripe subscription cancellation during DELETE /api/account/me
    const cancelUid = 'gdpr_cancel_sub_uid';
    let canceledSubId: string | null = null;
    await storage.upsertAdminUser({
      uid: cancelUid,
      email: 'cancel.sub@security.local',
      role: 'coach',
      subscription: {
        status: 'active',
        tier: 'coach_monthly',
        stripeSubscriptionId: 'sub_cancel_on_delete_1',
        trialStartedAt: new Date().toISOString(),
        trialEndsAt: new Date().toISOString(),
      },
    });
    setStripeClientForTesting({
      subscriptions: {
        cancel: async (subId: string) => {
          canceledSubId = subId;
          return { id: subId, status: 'canceled' };
        },
      },
    } as any);
    try {
      const delRes = await fetch(`${baseUrl}/account/me`, {
        method: 'DELETE',
        headers: {
          'x-user-id': cancelUid,
          'x-user-email': 'cancel.sub@security.local',
          Authorization: 'Bearer mock-dev-token',
        },
      });
      assert.equal(delRes.status, 200);
      assert.equal(canceledSubId, 'sub_cancel_on_delete_1');
    } finally {
      setStripeClientForTesting(undefined);
      await storage.deleteAdminUser(cancelUid);
    }
  });

  it('[M-5 & L-1] generates cryptographic UUID entity IDs, requires emailVerified for Stripe email backfill, and excludes store.json from git/docker', async () => {
    // 1. UUID IDs on newly created team
    const createTeamRes = await fetch(`${baseUrl}/teams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-id': ownerA,
        'x-user-email': ownerAEmail,
        Authorization: 'Bearer mock-dev-token',
      },
      body: JSON.stringify({ name: 'UUID Security Team' }),
    });
    assert.equal(createTeamRes.status, 201);
    const createdTeam = await createTeamRes.json();
    assert.match(
      createdTeam.id,
      /^team_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    await storage.deleteTeam(createdTeam.id);

    // 2. syncBillingHistoryFromStripe skips email customer lookup when emailVerified is false
    let listCalled = false;
    await storage.upsertAdminUser({
      uid: 'unverified_uid_1',
      email: 'victim@security.local',
      role: 'coach',
      subscription: {
        status: 'trialing',
        tier: 'free_trial',
        trialStartedAt: new Date().toISOString(),
        trialEndsAt: new Date(Date.now() + 86400000).toISOString(),
      },
    });
    try {
      const payments = await syncBillingHistoryFromStripe({
        uid: 'unverified_uid_1',
        email: 'victim@security.local',
        emailVerified: false,
        stripeClient: {
          customers: {
            list: async () => {
              listCalled = true;
              return { data: [{ id: 'cus_victim' }] };
            },
          },
        } as any,
      });
      assert.equal(listCalled, false);
      assert.deepEqual(payments, []);
    } finally {
      await storage.deleteAdminUser('unverified_uid_1');
    }

    // 3. .gitignore & server/.dockerignore exclude runtime store.json
    const repoRoot = fs.existsSync(path.resolve(process.cwd(), '.gitignore'))
      ? process.cwd()
      : path.resolve(process.cwd(), '..');
    const gitignore = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
    const dockerignore = fs.readFileSync(path.join(repoRoot, 'server', '.dockerignore'), 'utf8');
    assert.match(gitignore, /server\/data\/store\.json/);
    assert.match(dockerignore, /^data$/m);
  });
});
