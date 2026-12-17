import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import express from 'express';
import { storage } from '../db/storage.js';
import apiRouter from '../routes/api.js';
import { Fixture, PostMatchRecording } from '../types.js';

describe('Post-Match Areas of Improvement & Coach Reflection Suite (Issue #51)', () => {
  let server: http.Server;
  let baseUrl: string;

  const testTeamId = 'team-1';
  const testFixtureId = 'fix_test_post_match_reflection_1';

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
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(async () => {
    const fixture: Fixture = {
      id: testFixtureId,
      teamId: testTeamId,
      season: '2026/2027',
      date: '2026-12-20',
      opponent: 'Cedar Park Youth',
      venue: 'Home',
      status: 'In Progress',
      matchPeriodCount: 2,
      periodDurationMinutes: 25,
      matchSquad: {
        fixtureId: testFixtureId,
        selectedPlayerIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'],
        restedPlayerIds: [],
        manualOverrides: false,
        lineupsByPeriod: [
          {
            period: 1,
            onPitch: [
              { playerId: 'p1', position: 'GK' },
              { playerId: 'p2', position: 'DEF' },
              { playerId: 'p3', position: 'DEF' },
              { playerId: 'p4', position: 'MID' },
              { playerId: 'p5', position: 'MID' },
              { playerId: 'p6', position: 'ATT' },
              { playerId: 'p7', position: 'ATT' },
            ],
            subs: ['p8'],
          },
          {
            period: 2,
            onPitch: [
              { playerId: 'p1', position: 'GK' },
              { playerId: 'p2', position: 'DEF' },
              { playerId: 'p3', position: 'DEF' },
              { playerId: 'p4', position: 'MID' },
              { playerId: 'p5', position: 'MID' },
              { playerId: 'p8', position: 'ATT' },
              { playerId: 'p7', position: 'ATT' },
            ],
            subs: ['p6'],
          },
        ],
      },
    };
    await storage.saveFixture(fixture);
  });

  it('persists improvementFocusAreas, customFocusAreas, and coach notes via PUT /post-match', async () => {
    const payload: PostMatchRecording = {
      trackingMode: 'full_credit',
      playerMinutes: { p1: 50, p2: 50 },
      improvementFocusAreas: ['throw_ins_kick_ins', 'corners_defending'],
      customFocusAreas: ['Back-post marking'],
      notes: 'Struggled defending corners in the first half and rushed throw-ins.',
    };

    const putRes = await fetch(`${baseUrl}/api/fixtures/${testFixtureId}/post-match`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(putRes.status, 200);
    const putBody: any = await putRes.json();
    assert.deepEqual(putBody.fixture.postMatchRecording.improvementFocusAreas, [
      'throw_ins_kick_ins',
      'corners_defending',
    ]);
    assert.deepEqual(putBody.fixture.postMatchRecording.customFocusAreas, ['Back-post marking']);
    assert.equal(
      putBody.fixture.postMatchRecording.notes,
      'Struggled defending corners in the first half and rushed throw-ins.'
    );

    const listRes = await fetch(`${baseUrl}/api/fixtures?teamId=${testTeamId}`);
    assert.equal(listRes.status, 200);
    const fixtures: Fixture[] = await listRes.json();
    const fetched = fixtures.find((f) => f.id === testFixtureId);
    assert.ok(fetched?.postMatchRecording);
    assert.deepEqual(fetched.postMatchRecording.improvementFocusAreas, [
      'throw_ins_kick_ins',
      'corners_defending',
    ]);
    assert.deepEqual(fetched.postMatchRecording.customFocusAreas, ['Back-post marking']);
  });

  it('sanitizes invalid focus IDs, deduplicates tags, strips control chars, and bounds lengths', async () => {
    const longTag = 'A'.repeat(95);
    const tooManyTags = Array.from({ length: 15 }, (_, i) => `Custom Tag ${i + 1}`);
    const longNotes = 'Line 1\nLine 2\x07 ' + 'X'.repeat(2500);

    const putRes = await fetch(`${baseUrl}/api/fixtures/${testFixtureId}/post-match`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingMode: 'exact',
        playerMinutes: { p1: 50 },
        improvementFocusAreas: [
          'throw_ins_kick_ins',
          'unknown_invalid_id',
          'throw_ins_kick_ins',
          'corners_attacking',
        ],
        customFocusAreas: ['  First\x00 Tag  ', 'first tag', longTag, ...tooManyTags],
        notes: longNotes,
      }),
    });
    assert.equal(putRes.status, 200);
    const body: any = await putRes.json();
    const rec: PostMatchRecording = body.fixture.postMatchRecording;

    assert.deepEqual(rec.improvementFocusAreas, ['throw_ins_kick_ins', 'corners_attacking']);
    assert.ok(rec.customFocusAreas);
    assert.equal(rec.customFocusAreas.length, 10);
    assert.equal(rec.customFocusAreas[0], 'First Tag');
    assert.equal(rec.customFocusAreas[1].length, 60);
    assert.ok(rec.notes);
    assert.equal(rec.notes.includes('\x07'), false);
    assert.ok(rec.notes.includes('\n'));
    assert.equal(rec.notes.length, 2000);
  });

  it('remains backward-compatible with legacy PostMatchRecording payloads without focus areas', async () => {
    const putRes = await fetch(`${baseUrl}/api/fixtures/${testFixtureId}/post-match`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingMode: 'full_credit',
        playerMinutes: { p1: 50 },
      }),
    });
    assert.equal(putRes.status, 200);
    const body: any = await putRes.json();
    assert.equal(body.fixture.status, 'Completed');
    assert.equal(body.fixture.postMatchRecording.improvementFocusAreas, undefined);
    assert.equal(body.fixture.postMatchRecording.customFocusAreas, undefined);
    assert.equal(body.fixture.postMatchRecording.notes, undefined);
  });

  it('excludes coach improvement focus areas and private notes from WhatsApp export', async () => {
    await fetch(`${baseUrl}/api/fixtures/${testFixtureId}/post-match`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingMode: 'full_credit',
        playerMinutes: { p1: 50 },
        improvementFocusAreas: ['throw_ins_kick_ins', 'corners_defending'],
        customFocusAreas: ['Secret Coach Drill Tag'],
        notes: 'PRIVATE_COACH_THOUGHT_DO_NOT_SHARE',
      }),
    });

    const waRes = await fetch(`${baseUrl}/api/fixtures/${testFixtureId}/export/whatsapp`);
    assert.equal(waRes.status, 200);
    const waBody: any = await waRes.json();
    const text = String(waBody.text || '');

    assert.equal(text.includes('PRIVATE_COACH_THOUGHT_DO_NOT_SHARE'), false);
    assert.equal(text.includes('Secret Coach Drill Tag'), false);
    assert.equal(text.includes('Defending Corners'), false);
    assert.equal(text.includes('Throw-ins / Kick-ins'), false);
  });
});
