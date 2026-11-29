import { Fixture, LiveMatchPeriodTimer, LiveMatchState } from './types';

export interface SelectActiveFixtureOptions {
  todayStr?: string;
  preferredFixtureId?: string;
  allowExplicitSelection?: boolean;
}

/**
 * Returns today's ISO date string (YYYY-MM-DD).
 */
export function getTodayDateString(now: Date = new Date()): string {
  return now.toISOString().split('T')[0];
}

/**
 * Normalizes a date string to YYYY-MM-DD if valid, or returns empty string.
 */
function normalizeDateOnly(dateStr?: string): string {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const match = dateStr.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

/**
 * Returns true if the fixture's match date is strictly before today (YYYY-MM-DD).
 */
export function isPastFixtureDay(fixtureDate?: string, todayStr?: string): boolean {
  const normalized = normalizeDateOnly(fixtureDate);
  if (!normalized) return false;
  const today = normalizeDateOnly(todayStr) || getTodayDateString();
  return normalized < today;
}

/**
 * Stops all running timers in a LiveMatchState without altering accumulated elapsed seconds.
 */
export function stopLiveMatchTimers(liveMatchState?: LiveMatchState): LiveMatchState | undefined {
  if (!liveMatchState) return undefined;

  let periodTimers: LiveMatchPeriodTimer[] | undefined = liveMatchState.periodTimers;
  if (Array.isArray(liveMatchState.periodTimers)) {
    periodTimers = liveMatchState.periodTimers.map((pt) => ({
      ...pt,
      isRunning: false,
      startedAt: undefined,
    }));
  }

  return {
    ...liveMatchState,
    isRunning: false,
    startedAt: undefined,
    ...(periodTimers ? { periodTimers } : {}),
  };
}

/**
 * Marks any past-day fixture (date < today) that is still 'Upcoming', 'In Progress', or `isLive: true`
 * as 'Completed' with `isLive: false` and stopped timers.
 */
export function autoCompletePastFixturesList<T extends Fixture>(
  fixtures: T[],
  todayStr?: string
): { fixtures: T[]; changedFixtures: T[] } {
  const today = normalizeDateOnly(todayStr) || getTodayDateString();
  const changedFixtures: T[] = [];

  const updated = fixtures.map((fixture) => {
    if (!isPastFixtureDay(fixture.date, today)) {
      return fixture;
    }

    const shouldAutoComplete =
      fixture.status === 'Upcoming' ||
      fixture.status === 'In Progress' ||
      fixture.isLive === true;

    if (!shouldAutoComplete) {
      return fixture;
    }

    const nextStatus: Fixture['status'] =
      fixture.status === 'Upcoming' || fixture.status === 'In Progress'
        ? 'Completed'
        : fixture.status;

    const updatedFixture: T = {
      ...fixture,
      status: nextStatus,
      isLive: false,
      ...(fixture.liveMatchState
        ? { liveMatchState: stopLiveMatchTimers(fixture.liveMatchState) }
        : {}),
    };

    changedFixtures.push(updatedFixture);
    return updatedFixture;
  });

  return { fixtures: updated, changedFixtures };
}

function compareFixturesAscending(
  a: Pick<Fixture, 'id' | 'date' | 'kickOffTime'>,
  b: Pick<Fixture, 'id' | 'date' | 'kickOffTime'>
): number {
  const dateA = normalizeDateOnly(a.date) || '9999-12-31';
  const dateB = normalizeDateOnly(b.date) || '9999-12-31';
  if (dateA !== dateB) return dateA.localeCompare(dateB);

  const koA = (a.kickOffTime || '23:59').trim();
  const koB = (b.kickOffTime || '23:59').trim();
  if (koA !== koB) return koA.localeCompare(koB);

  return (a.id || '').localeCompare(b.id || '');
}

function compareFixturesDescending(
  a: Pick<Fixture, 'id' | 'date' | 'kickOffTime'>,
  b: Pick<Fixture, 'id' | 'date' | 'kickOffTime'>
): number {
  const dateA = normalizeDateOnly(a.date) || '';
  const dateB = normalizeDateOnly(b.date) || '';
  if (dateA !== dateB) return dateB.localeCompare(dateA);

  const koA = (a.kickOffTime || '00:00').trim();
  const koB = (b.kickOffTime || '00:00').trim();
  if (koA !== koB) return koB.localeCompare(koA);

  return (a.id || '').localeCompare(b.id || '');
}

/**
 * Selects the default active fixture deterministically:
 * 1. Explicit session/URL selection when `allowExplicitSelection` is true
 * 2. Active live / in-progress fixture on today or a future date
 * 3. Chronologically nearest upcoming fixture (date >= today, earliest date + kickOffTime)
 * 4. Chronologically nearest draft fixture (date >= today)
 * 5. Fallback to the most recent past fixture
 */
export function selectNearestActiveFixture<
  T extends Pick<Fixture, 'id' | 'date' | 'kickOffTime' | 'status' | 'isLive'>
>(fixtures: T[], options?: SelectActiveFixtureOptions): T | null {
  if (!fixtures || fixtures.length === 0) return null;

  const today = normalizeDateOnly(options?.todayStr) || getTodayDateString();
  const preferred = options?.preferredFixtureId
    ? fixtures.find((f) => f.id === options.preferredFixtureId)
    : undefined;

  if (preferred && options?.allowExplicitSelection) {
    return preferred;
  }

  const nonPast = fixtures.filter((f) => !isPastFixtureDay(f.date, today));

  const liveMatches = nonPast
    .filter((f) => f.status === 'In Progress' || f.isLive === true)
    .sort(compareFixturesAscending);
  if (liveMatches.length > 0) {
    if (preferred && liveMatches.some((f) => f.id === preferred.id)) {
      return preferred;
    }
    return liveMatches[0];
  }

  const upcomingMatches = nonPast
    .filter((f) => f.status === 'Upcoming')
    .sort(compareFixturesAscending);
  if (upcomingMatches.length > 0) {
    return upcomingMatches[0];
  }

  const draftMatches = nonPast
    .filter((f) => f.status === 'Draft')
    .sort(compareFixturesAscending);
  if (draftMatches.length > 0) {
    return draftMatches[0];
  }

  if (preferred) {
    return preferred;
  }

  return [...fixtures].sort(compareFixturesDescending)[0] || null;
}
