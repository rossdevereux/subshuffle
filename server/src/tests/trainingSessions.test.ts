import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import express from 'express';
import { storage } from '../db/storage.js';
import apiRouter from '../routes/api.js';
import { computeTeamImprovementTrends } from '../utils/trainingSessions.js';
import { Fixture, Team, TrainingSession } from '../types.js';

describe('Training Session Designer & Improvement Trends Suite (Issue #53)', () => {
  let server: http.Server;
  let baseUrl: string;

  const ownerA = 'train_owner_a';
  const ownerAEmail = 'owner.a@training.local';
  const attackerB = 'train_attacker_b';
  const attackerBEmail = 'attacker.b@training.local';
  const teamId = 'team_training_test_1';

  const testTeam: Team = {
    id: teamId,
    name: 'Meadowbrook U11 Training',
    ageGroup: 'U11',
    ownerId: ownerA,
    ownerEmail: ownerAEmail,
    sharedWith: [],
    settings: {
      pitchPlayerCount: 9,
      matchdaySquadCap: 12,
      subCount: 3,
      matchPeriodCount: 2,
      periodDurationMinutes: 30,
      targetGameTimePercent: 50,
      defaultFormation: '3-3-2',
      customFormations: [],
    },
    createdAt: new Date().toISOString(),
  };

  before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api', apiRouter);

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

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
      uid: attackerB,
      email: attackerBEmail,
      role: 'owner',
      subscription: {
        status: 'active',
        tier: 'coach_monthly',
        trialStartedAt: new Date().toISOString(),
        trialEndsAt: new Date().toISOString(),
      },
    });
  });

  after(async () => {
    await storage.deleteTeam(teamId);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(async () => {
    await storage.saveTeam(testTeam);
    const existingSessions = await storage.getTrainingSessions(teamId);
    for (const s of existingSessions) {
      await storage.deleteTrainingSession(s.id);
    }

    const fixOld: Fixture = {
      id: 'fix_train_old',
      teamId,
      date: '2026-11-01',
      opponent: 'Old Town U11',
      venue: 'Home',
      status: 'Completed',
      postMatchRecording: {
        trackingMode: 'full_credit',
        playerMinutes: {},
        improvementFocusAreas: ['throw_ins_kick_ins', 'passing_movement'],
        customFocusAreas: ['Switching play'],
        notes: 'Rushed several touchline restarts.',
      },
    };
    const fixMid: Fixture = {
      id: 'fix_train_mid',
      teamId,
      date: '2026-11-08',
      opponent: 'Harbour Youth',
      venue: 'Away',
      status: 'Completed',
      postMatchRecording: {
        trackingMode: 'full_credit',
        playerMinutes: {},
        improvementFocusAreas: ['corners_defending', 'throw_ins_kick_ins'],
        customFocusAreas: ['Back-post marking'],
        notes: 'Conceded from back-post corner delivery.',
      },
    };
    const fixLast: Fixture = {
      id: 'fix_train_last',
      teamId,
      date: '2026-11-15',
      opponent: 'Valley Rockets',
      venue: 'Home',
      status: 'Played',
      postMatchRecording: {
        trackingMode: 'full_credit',
        playerMinutes: {},
        improvementFocusAreas: ['throw_ins_kick_ins', 'corners_defending'],
        customFocusAreas: ['Back-post marking'],
        notes: 'Throw-ins improved late in half 2, still exposed at corners.',
      },
    };

    await storage.saveFixture(fixOld);
    await storage.saveFixture(fixMid);
    await storage.saveFixture(fixLast);
  });

  it('creates, lists with trends, updates, and deletes training sessions via API', async () => {
    const ownerHeaders = {
      'Content-Type': 'application/json',
      'x-user-id': ownerA,
      'x-user-email': ownerAEmail,
    };

    // POST new training session
    const createRes = await fetch(`${baseUrl}/api/teams/${teamId}/training-sessions`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Set Pieces & Touchline Restarts',
        date: '2026-11-18',
        durationMinutes: 60,
        expectedPlayerCount: 11,
        focusAreaIds: ['throw_ins_kick_ins', 'corners_defending'],
        customFocusAreas: ['Back-post marking'],
        status: 'Planned',
        blocks: [
          {
            id: 'blk_1',
            phase: 'technical',
            title: '3-Option Throw-In Box',
            durationMinutes: 20,
            focusAreaId: 'throw_ins_kick_ins',
            coachingPoints: ['Offer short and down-the-line options'],
            equipment: ['Cones', 'Footballs'],
            resourceUrl: 'https://learn.englandfootball.com/sessions',
            notes: 'Keep restarts under 5 seconds.',
          },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const created: TrainingSession = await createRes.json();
    assert.equal(created.teamId, teamId);
    assert.equal(created.title, 'Set Pieces & Touchline Restarts');
    assert.equal(created.status, 'Planned');
    assert.equal(created.blocks[0].resourceUrl, 'https://learn.englandfootball.com/sessions');

    // GET sessions & trends
    const listRes = await fetch(`${baseUrl}/api/teams/${teamId}/training-sessions?lookback=all`, {
      headers: ownerHeaders,
    });
    assert.equal(listRes.status, 200);
    const listBody: any = await listRes.json();
    assert.equal(listBody.sessions.length, 1);
    assert.equal(listBody.trends.fixtureCount, 3);
    assert.equal(listBody.trends.focusAreas[0].focusAreaId, 'throw_ins_kick_ins');
    assert.equal(listBody.trends.focusAreas[0].count, 3);
    assert.equal(listBody.trends.focusAreas[0].inLastMatch, true);
    assert.equal(listBody.trends.focusAreas[0].lastTrainedAt, undefined);

    // PUT update to Completed -> lastTrainedAt updates in trends
    const putRes = await fetch(`${baseUrl}/api/training-sessions/${created.id}`, {
      method: 'PUT',
      headers: ownerHeaders,
      body: JSON.stringify({
        status: 'Completed',
        title: 'Completed Set Piece Session',
      }),
    });
    assert.equal(putRes.status, 200);
    const updated: TrainingSession = await putRes.json();
    assert.equal(updated.status, 'Completed');
    assert.equal(updated.title, 'Completed Set Piece Session');

    const afterCompleteRes = await fetch(
      `${baseUrl}/api/teams/${teamId}/training-sessions?lookback=1`,
      { headers: ownerHeaders }
    );
    const afterCompleteBody: any = await afterCompleteRes.json();
    assert.equal(afterCompleteBody.trends.fixtureCount, 1);
    assert.equal(afterCompleteBody.trends.focusAreas[0].lastTrainedAt, '2026-11-18');

    // DELETE session
    const delRes = await fetch(`${baseUrl}/api/training-sessions/${created.id}`, {
      method: 'DELETE',
      headers: ownerHeaders,
    });
    assert.equal(delRes.status, 200);

    const afterDeleteRes = await fetch(`${baseUrl}/api/teams/${teamId}/training-sessions`, {
      headers: ownerHeaders,
    });
    const afterDeleteBody: any = await afterDeleteRes.json();
    assert.equal(afterDeleteBody.sessions.length, 0);
  });

  it('computes improvement trends accurately across lookback windows', async () => {
    const fixtures = await storage.getFixtures(teamId);
    const sessions: TrainingSession[] = [
      {
        id: 'sess_done_1',
        teamId,
        title: 'Corner Defence Practice',
        date: '2026-11-12',
        durationMinutes: 60,
        focusAreaIds: ['corners_defending'],
        blocks: [],
        status: 'Completed',
        createdAt: '2026-11-12T18:00:00.000Z',
        updatedAt: '2026-11-12T19:00:00.000Z',
      },
    ];

    const lastMatchOnly = computeTeamImprovementTrends(fixtures, sessions, '1');
    assert.equal(lastMatchOnly.fixtureCount, 1);
    assert.equal(lastMatchOnly.matchReflections[0].opponent, 'Valley Rockets');

    const fullSeason = computeTeamImprovementTrends(fixtures, sessions, 'all');
    assert.equal(fullSeason.fixtureCount, 3);
    assert.equal(fullSeason.focusAreas[0].focusAreaId, 'throw_ins_kick_ins');
    assert.equal(fullSeason.focusAreas[0].count, 3);
    const corners = fullSeason.focusAreas.find((f) => f.focusAreaId === 'corners_defending');
    assert.equal(corners?.count, 2);
    assert.equal(corners?.lastTrainedAt, '2026-11-12');
  });

  it('rejects non-HTTPS resourceUrl values with HTTP 400', async () => {
    const ownerHeaders = {
      'Content-Type': 'application/json',
      'x-user-id': ownerA,
      'x-user-email': ownerAEmail,
    };

    for (const badUrl of ['http://learn.englandfootball.com/sessions', 'javascript:alert(1)']) {
      const res = await fetch(`${baseUrl}/api/teams/${teamId}/training-sessions`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({
          title: 'Invalid Link Session',
          durationMinutes: 60,
          focusAreaIds: ['throw_ins_kick_ins'],
          blocks: [
            {
              id: 'b1',
              phase: 'technical',
              title: 'Drill with bad link',
              durationMinutes: 15,
              resourceUrl: badUrl,
            },
          ],
        }),
      });
      assert.equal(res.status, 400, `Expected 400 for resourceUrl=${badUrl}`);
    }
  });

  it('blocks cross-tenant IDOR access across GET, POST, PUT, DELETE (HTTP 403)', async () => {
    const ownerHeaders = {
      'Content-Type': 'application/json',
      'x-user-id': ownerA,
      'x-user-email': ownerAEmail,
    };
    const attackerHeaders = {
      'Content-Type': 'application/json',
      'x-user-id': attackerB,
      'x-user-email': attackerBEmail,
    };

    const seedRes = await fetch(`${baseUrl}/api/teams/${teamId}/training-sessions`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Owner Private Plan',
        durationMinutes: 60,
        focusAreaIds: ['passing_movement'],
        blocks: [{ id: 'b1', phase: 'warmup', title: 'Rondo', durationMinutes: 15 }],
      }),
    });
    assert.equal(seedRes.status, 201);
    const seeded: TrainingSession = await seedRes.json();

    const getRes = await fetch(`${baseUrl}/api/teams/${teamId}/training-sessions`, {
      headers: attackerHeaders,
    });
    assert.equal(getRes.status, 403);

    const postRes = await fetch(`${baseUrl}/api/teams/${teamId}/training-sessions`, {
      method: 'POST',
      headers: attackerHeaders,
      body: JSON.stringify({
        title: 'Injected Plan',
        durationMinutes: 60,
        focusAreaIds: ['passing_movement'],
        blocks: [],
      }),
    });
    assert.equal(postRes.status, 403);

    const putRes = await fetch(`${baseUrl}/api/training-sessions/${seeded.id}`, {
      method: 'PUT',
      headers: attackerHeaders,
      body: JSON.stringify({ title: 'Tampered' }),
    });
    assert.equal(putRes.status, 403);

    const delRes = await fetch(`${baseUrl}/api/training-sessions/${seeded.id}`, {
      method: 'DELETE',
      headers: attackerHeaders,
    });
    assert.equal(delRes.status, 403);
  });

  it('cascades training session cleanup on deleteTeam and deleteUserAccount', async () => {
    const cascadeTeamId = 'team_cascade_train_1';
    const cascadeOwner = 'cascade_owner_train';
    await storage.saveTeam({
      ...testTeam,
      id: cascadeTeamId,
      ownerId: cascadeOwner,
      ownerEmail: 'cascade@training.local',
    });

    await storage.saveTrainingSession({
      id: 'sess_cascade_1',
      teamId: cascadeTeamId,
      title: 'Team Delete Session',
      durationMinutes: 60,
      focusAreaIds: ['free_kicks'],
      blocks: [],
      status: 'Planned',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    assert.equal((await storage.getTrainingSessions(cascadeTeamId)).length, 1);

    await storage.deleteTeam(cascadeTeamId);
    assert.equal((await storage.getTrainingSessions(cascadeTeamId)).length, 0);

    // Verify account deletion removes owned team training sessions
    const acctTeamId = 'team_cascade_acct_1';
    await storage.saveTeam({
      ...testTeam,
      id: acctTeamId,
      ownerId: cascadeOwner,
      ownerEmail: 'cascade@training.local',
    });
    await storage.saveTrainingSession({
      id: 'sess_cascade_2',
      teamId: acctTeamId,
      title: 'Account Delete Session',
      durationMinutes: 60,
      focusAreaIds: ['free_kicks'],
      blocks: [],
      status: 'Planned',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await storage.deleteUserAccount(cascadeOwner);
    assert.equal((await storage.getTrainingSessions(acctTeamId)).length, 0);
  });
});
