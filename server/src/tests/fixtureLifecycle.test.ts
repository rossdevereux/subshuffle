import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import express from 'express';
import { storage } from '../db/storage.js';
import apiRouter from '../routes/api.js';
import {
  isPastFixtureDay,
  autoCompletePastFixture,
  selectNearestActiveFixture,
} from '../services/rotationService.js';
import {
  autoCompletePastFixturesList,
  selectNearestActiveFixture as selectSharedNearestActiveFixture,
  Fixture as SharedFixture,
} from '../../../packages/shared/src/index.js';
import { Fixture, Player, Team } from '../types.js';

describe('Fixture Auto-Completion & Nearest Active Fixture Selection (Issue #46)', () => {
  const today = '2026-11-29';

  describe('Pure Lifecycle & Selection Helpers', () => {
    it('auto-completes past-day Upcoming and In Progress fixtures and stops running timers', () => {
      const staleLive: Fixture = {
        id: 'fix-stale-live',
        teamId: 'team-1',
        date: '2026-11-22',
        kickOffTime: '10:00',
        opponent: 'Old Rangers',
        venue: 'Home',
        status: 'In Progress',
        isLive: true,
        liveMatchState: {
          isRunning: true,
          currentPeriod: 2,
          startedAt: '2026-11-22T10:30:00.000Z',
          elapsedSeconds: 900,
          periodTimers: {
            1: { isRunning: false, elapsedSeconds: 1500 },
            2: { isRunning: true, startedAt: '2026-11-22T10:30:00.000Z', elapsedSeconds: 900 },
          },
        },
      };

      const staleUpcoming: Fixture = {
        id: 'fix-stale-upcoming',
        teamId: 'team-1',
        date: '2026-11-28',
        kickOffTime: '09:30',
        opponent: 'Yesterday United',
        venue: 'Away',
        status: 'Upcoming',
      };

      const sameDayLive: Fixture = {
        id: 'fix-today-live',
        teamId: 'team-1',
        date: today,
        kickOffTime: '10:00',
        opponent: 'Today Rovers',
        venue: 'Home',
        status: 'In Progress',
        isLive: true,
        liveMatchState: {
          isRunning: true,
          currentPeriod: 1,
          startedAt: '2026-11-29T10:05:00.000Z',
          elapsedSeconds: 300,
        },
      };

      const sameDayUpcoming: Fixture = {
        id: 'fix-today-upcoming',
        teamId: 'team-1',
        date: today,
        kickOffTime: '14:00',
        opponent: 'Afternoon Athletic',
        venue: 'Away',
        status: 'Upcoming',
      };

      const draftPast: Fixture = {
        id: 'fix-past-draft',
        teamId: 'team-1',
        date: '2026-11-15',
        opponent: 'Unconfirmed FC',
        venue: 'Home',
        status: 'Draft',
      };

      assert.equal(isPastFixtureDay('2026-11-28', today), true);
      assert.equal(isPastFixtureDay(today, today), false);
      assert.equal(isPastFixtureDay('2026-12-06', today), false);

      const res1 = autoCompletePastFixture(staleLive, today);
      assert.equal(res1.didChange, true);
      assert.equal(res1.fixture.status, 'Completed');
      assert.equal(res1.fixture.isLive, false);
      assert.equal(res1.fixture.liveMatchState?.isRunning, false);
      assert.equal(res1.fixture.liveMatchState?.startedAt, undefined);
      assert.equal(res1.fixture.liveMatchState?.periodTimers?.[2]?.isRunning, false);
      assert.equal(res1.fixture.liveMatchState?.periodTimers?.[2]?.elapsedSeconds, 900);

      const res2 = autoCompletePastFixture(staleUpcoming, today);
      assert.equal(res2.didChange, true);
      assert.equal(res2.fixture.status, 'Completed');
      assert.equal(res2.fixture.isLive, false);

      const resTodayLive = autoCompletePastFixture(sameDayLive, today);
      assert.equal(resTodayLive.didChange, false);
      assert.equal(resTodayLive.fixture.status, 'In Progress');
      assert.equal(resTodayLive.fixture.isLive, true);

      const resTodayUpcoming = autoCompletePastFixture(sameDayUpcoming, today);
      assert.equal(resTodayUpcoming.didChange, false);
      assert.equal(resTodayUpcoming.fixture.status, 'Upcoming');

      const resDraft = autoCompletePastFixture(draftPast, today);
      assert.equal(resDraft.didChange, false);
      assert.equal(resDraft.fixture.status, 'Draft');
    });

    it('selects the nearest upcoming fixture even when list is sorted descending by date', () => {
      // Simulates storage.getFixtures() descending order (furthest future first)
      const descendingFixtures: Fixture[] = [
        {
          id: 'fix-far-future',
          teamId: 'team-1',
          date: '2026-12-20',
          kickOffTime: '10:00',
          opponent: 'Far Future FC',
          venue: 'Home',
          status: 'Upcoming',
        },
        {
          id: 'fix-mid-future',
          teamId: 'team-1',
          date: '2026-12-13',
          kickOffTime: '10:00',
          opponent: 'Mid Future FC',
          venue: 'Away',
          status: 'Upcoming',
        },
        {
          id: 'fix-nearest-afternoon',
          teamId: 'team-1',
          date: '2026-12-06',
          kickOffTime: '14:00',
          opponent: 'Sunday Afternoon FC',
          venue: 'Home',
          status: 'Upcoming',
        },
        {
          id: 'fix-nearest-morning',
          teamId: 'team-1',
          date: '2026-12-06',
          kickOffTime: '09:30',
          opponent: 'Sunday Morning FC',
          venue: 'Home',
          status: 'Upcoming',
        },
        {
          id: 'fix-yesterday-completed',
          teamId: 'team-1',
          date: '2026-11-28',
          kickOffTime: '10:00',
          opponent: 'Yesterday FC',
          venue: 'Away',
          status: 'Completed',
        },
      ];

      // Even with a stale preferredFixtureId from yesterday's completed match, should advance to nearest upcoming
      const chosenServer = selectNearestActiveFixture(descendingFixtures, {
        todayStr: today,
        preferredFixtureId: 'fix-yesterday-completed',
        allowExplicitSelection: false,
      });
      assert.equal(chosenServer?.id, 'fix-nearest-morning');

      // Shared mobile selector produces the exact same selection
      const sharedList: SharedFixture[] = descendingFixtures.map((f) => ({
        ...f,
        status: f.status,
      }));
      const chosenShared = selectSharedNearestActiveFixture(sharedList, {
        todayStr: today,
        preferredFixtureId: 'fix-yesterday-completed',
        allowExplicitSelection: false,
      });
      assert.equal(chosenShared?.id, 'fix-nearest-morning');

      // Explicit URL/UI selection overrides default when allowExplicitSelection is true
      const explicitChoice = selectNearestActiveFixture(descendingFixtures, {
        todayStr: today,
        preferredFixtureId: 'fix-yesterday-completed',
        allowExplicitSelection: true,
      });
      assert.equal(explicitChoice?.id, 'fix-yesterday-completed');
    });

    it('prioritizes today live match over future upcoming matches, and falls back to most recent past match when none upcoming', () => {
      const fixturesWithLiveToday: Fixture[] = [
        {
          id: 'fix-next-week',
          teamId: 'team-1',
          date: '2026-12-06',
          kickOffTime: '10:00',
          opponent: 'Next Week FC',
          venue: 'Home',
          status: 'Upcoming',
        },
        {
          id: 'fix-today-live',
          teamId: 'team-1',
          date: today,
          kickOffTime: '10:30',
          opponent: 'Live Today FC',
          venue: 'Home',
          status: 'In Progress',
          isLive: true,
        },
      ];

      assert.equal(
        selectNearestActiveFixture(fixturesWithLiveToday, { todayStr: today })?.id,
        'fix-today-live'
      );

      const onlyPast: Fixture[] = [
        {
          id: 'fix-old-1',
          teamId: 'team-1',
          date: '2026-10-10',
          opponent: 'Oldest FC',
          venue: 'Home',
          status: 'Completed',
        },
        {
          id: 'fix-old-2',
          teamId: 'team-1',
          date: '2026-11-22',
          opponent: 'Most Recent Past FC',
          venue: 'Away',
          status: 'Completed',
        },
      ];

      assert.equal(
        selectNearestActiveFixture(onlyPast, { todayStr: today })?.id,
        'fix-old-2'
      );

      // Shared list auto-complete works on client/mobile offline fixtures too
      const sharedPast: SharedFixture[] = [
        {
          id: 'fix-shared-past',
          teamId: 'team-1',
          date: '2026-11-20',
          opponent: 'Stale Mobile Game',
          venue: 'Home',
          status: 'In Progress',
          isLive: true,
        },
      ];
      const { fixtures: normalizedShared, changedFixtures } = autoCompletePastFixturesList(
        sharedPast,
        today
      );
      assert.equal(changedFixtures.length, 1);
      assert.equal(normalizedShared[0].status, 'Completed');
      assert.equal(normalizedShared[0].isLive, false);
    });
  });

  describe('Storage & GET /api/fixtures Integration', () => {
    let server: http.Server;
    let baseUrl: string;
    const teamId = 'team_lifecycle_46';
    const playerId = 'p_lifecycle_46';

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
      const team: Team = {
        id: teamId,
        name: 'Lifecycle Test FC',
        ageGroup: 'U10',
        ownerId: 'dev-user-123',
        sharedWith: [],
        settings: {
          pitchPlayerCount: 5,
          matchdaySquadCap: 7,
          subCount: 2,
          matchPeriodCount: 2,
          periodDurationMinutes: 20,
          targetGameTimePercent: 50,
          defaultFormation: '1-2-1',
        },
      };
      await storage.saveTeam(team);

      const player: Player = {
        id: playerId,
        teamId,
        name: 'Sam Tester',
        preferredPositions: ['Midfield'],
        unavailableDates: [],
        matchesPlayed: 0,
        totalMinutesPlayed: 0,
      };
      await storage.savePlayer(player);
    });

    it('auto-completes stale past fixtures on GET /api/fixtures and credits minutes idempotently', async () => {
      const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
      const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];

      await storage.saveFixture({
        id: 'fix_lc_past',
        teamId,
        date: yesterday,
        opponent: 'Stale Yesterday FC',
        venue: 'Home',
        status: 'In Progress',
        isLive: true,
        matchPeriodCount: 2,
        periodDurationMinutes: 20,
        liveMatchState: {
          isRunning: true,
          currentPeriod: 2,
          startedAt: new Date(Date.now() - 86400000).toISOString(),
          elapsedSeconds: 600,
        },
        matchSquad: {
          fixtureId: 'fix_lc_past',
          selectedPlayerIds: [playerId],
          restedPlayerIds: [],
          manualOverrides: false,
          lineupsByPeriod: [
            { period: 1, onPitch: [{ playerId, position: 'MID_C' }], subs: [] },
            { period: 2, onPitch: [{ playerId, position: 'MID_C' }], subs: [] },
          ],
        },
      });

      await storage.saveFixture({
        id: 'fix_lc_future',
        teamId,
        date: nextWeek,
        opponent: 'Upcoming Next Week FC',
        venue: 'Away',
        status: 'Upcoming',
      });

      const res1 = await fetch(`${baseUrl}/api/fixtures?teamId=${teamId}`);
      assert.equal(res1.status, 200);
      const list1 = (await res1.json()) as Fixture[];

      const pastAfter1 = list1.find((f) => f.id === 'fix_lc_past')!;
      const futureAfter1 = list1.find((f) => f.id === 'fix_lc_future')!;

      assert.equal(pastAfter1.status, 'Completed');
      assert.equal(pastAfter1.isLive, false);
      assert.equal(pastAfter1.liveMatchState?.isRunning, false);
      assert.equal(futureAfter1.status, 'Upcoming');

      const playerAfter1 = await storage.getPlayerById(playerId);
      assert.equal(playerAfter1?.matchesPlayed, 1);
      assert.equal(playerAfter1?.totalMinutesPlayed, 40);

      // Calling GET /api/fixtures again must be completely idempotent (no duplicate minutes)
      const res2 = await fetch(`${baseUrl}/api/fixtures?teamId=${teamId}`);
      assert.equal(res2.status, 200);
      const playerAfter2 = await storage.getPlayerById(playerId);
      assert.equal(playerAfter2?.matchesPlayed, 1);
      assert.equal(playerAfter2?.totalMinutesPlayed, 40);
    });
  });
});
