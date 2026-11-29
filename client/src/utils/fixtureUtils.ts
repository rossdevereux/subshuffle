import { Fixture } from '../types';
import { getTodayDateString } from './dateUtils';

export interface SelectActiveFixtureOptions {
  todayStr?: string;
  preferredFixtureId?: string;
  allowExplicitSelection?: boolean;
}

function normalizeDateOnly(dateStr?: string): string {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const match = dateStr.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

/**
 * Returns true if a fixture's match date is strictly before today (YYYY-MM-DD).
 */
export function isPastFixtureDay(fixtureDate?: string, todayStr?: string): boolean {
  const normalized = normalizeDateOnly(fixtureDate);
  if (!normalized) return false;
  const today = normalizeDateOnly(todayStr) || getTodayDateString();
  return normalized < today;
}

/**
 * Auto-completes any past-day fixture (date < today) that is still 'Upcoming', 'In Progress', or live.
 */
export function autoCompletePastFixturesList(
  fixtures: Fixture[],
  todayStr?: string
): { fixtures: Fixture[]; changedFixtures: Fixture[] } {
  const today = normalizeDateOnly(todayStr) || getTodayDateString();
  const changedFixtures: Fixture[] = [];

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

    const updatedPeriodTimers = fixture.liveMatchState?.periodTimers
      ? Object.fromEntries(
          Object.entries(fixture.liveMatchState.periodTimers).map(([k, pt]) => [
            k,
            { ...pt, isRunning: false, startedAt: undefined },
          ])
        )
      : undefined;

    const updatedFixture: Fixture = {
      ...fixture,
      status: nextStatus,
      isLive: false,
      ...(fixture.liveMatchState
        ? {
            liveMatchState: {
              ...fixture.liveMatchState,
              isRunning: false,
              startedAt: undefined,
              ...(updatedPeriodTimers ? { periodTimers: updatedPeriodTimers } : {}),
            },
          }
        : {}),
    };

    changedFixtures.push(updatedFixture);
    return updatedFixture;
  });

  return { fixtures: updated, changedFixtures };
}

function compareFixturesAscending(a: Fixture, b: Fixture): number {
  const dateA = normalizeDateOnly(a.date) || '9999-12-31';
  const dateB = normalizeDateOnly(b.date) || '9999-12-31';
  if (dateA !== dateB) return dateA.localeCompare(dateB);

  const koA = (a.kickOffTime || '23:59').trim();
  const koB = (b.kickOffTime || '23:59').trim();
  if (koA !== koB) return koA.localeCompare(koB);

  return (a.id || '').localeCompare(b.id || '');
}

function compareFixturesDescending(a: Fixture, b: Fixture): number {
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
export function selectNearestActiveFixture(
  fixtures: Fixture[],
  options?: SelectActiveFixtureOptions
): Fixture | null {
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
