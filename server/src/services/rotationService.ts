import {
  Player,
  TeamSettings,
  Fixture,
  MatchSquad,
  PeriodLineup,
  MatchPlayerStats,
  BroadPosition,
  PostMatchRecording,
  SuggestedSubPlan,
  SuggestedSubWindow,
  SingleSubChange,
  EarlyDeparture,
  PlannedInGameSub,
  SubstitutionTimingMode,
  SubsPerWindowOption,
  SuggestedSubsOptions,
  LiveMatchState,
  LiveMatchPeriodTimer,
} from '../types.js';
import { findFormation } from '../db/formations.js';

/**
 * Maps pitch position code to BroadPosition category
 */
export const positionToBroad = (pos: string): BroadPosition => {
  const p = pos.toUpperCase();
  if (p.startsWith('GK') || p.includes('GOAL') || p.includes('KEEPER')) return 'Goalkeeper';
  if (p.startsWith('DEF') || p.includes('BACK') || p.includes('SWEEPER') || p === 'CB' || p === 'LB' || p === 'RB') return 'Defence';
  if (p.startsWith('MID') || p.startsWith('DM') || p.startsWith('AM') || p.includes('WING') || p === 'CM' || p === 'LM' || p === 'RM' || p === 'CAM' || p === 'CDM') return 'Midfield';
  return 'Attack';
};

export const DEFAULT_POSITION_SPLITS: Record<number, number[]> = {
  1: [100],
  2: [70, 30],
  3: [60, 25, 15],
  4: [50, 25, 15, 10],
};

/**
 * Returns true if the player has at least one explicit positive percentage configured
 * for a position in their preferredPositions list.
 */
export const hasExplicitPositionPercentages = (player: Player): boolean => {
  if (!player.positionPercentages) return false;
  return player.preferredPositions.some((pos) => {
    const val = player.positionPercentages?.[pos];
    return typeof val === 'number' && Number.isFinite(val) && val > 0;
  });
};

/**
 * Normalizes a player's positional percentage split across their preferredPositions
 * so that all selected positions have integer percentages summing strictly to 100.
 */
export const normalizePositionPercentages = (
  preferredPositions: BroadPosition[],
  raw?: Partial<Record<BroadPosition, number>>
): Partial<Record<BroadPosition, number>> => {
  const unique = Array.from(new Set(preferredPositions));
  if (unique.length === 0) return {};
  if (unique.length === 1) {
    return { [unique[0]]: 100 };
  }

  const rawValues = unique.map((pos) => {
    const val = raw?.[pos];
    return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
  });
  const rawSum = rawValues.reduce((acc, v) => acc + v, 0);

  if (!raw || rawSum <= 0) {
    const defaults = DEFAULT_POSITION_SPLITS[unique.length];
    const result: Partial<Record<BroadPosition, number>> = {};
    if (defaults && defaults.length === unique.length) {
      unique.forEach((pos, idx) => {
        result[pos] = defaults[idx];
      });
    } else {
      const base = Math.floor(100 / unique.length);
      let remainder = 100 - base * unique.length;
      unique.forEach((pos) => {
        const extra = remainder > 0 ? 1 : 0;
        if (remainder > 0) remainder -= 1;
        result[pos] = base + extra;
      });
    }
    return result;
  }

  const allIntegers = rawValues.every((v) => Number.isInteger(v));
  if (allIntegers && rawSum === 100) {
    const result: Partial<Record<BroadPosition, number>> = {};
    unique.forEach((pos, idx) => {
      result[pos] = rawValues[idx];
    });
    return result;
  }

  // Largest-remainder integer scaling to sum strictly to 100
  const scaled = rawValues.map((v) => (v / rawSum) * 100);
  const floored = scaled.map((v) => Math.floor(v));
  let remainder = 100 - floored.reduce((acc, v) => acc + v, 0);

  const remainders = scaled
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < remainder; i++) {
    floored[remainders[i % remainders.length].idx] += 1;
  }

  const result: Partial<Record<BroadPosition, number>> = {};
  unique.forEach((pos, idx) => {
    result[pos] = floored[idx];
  });
  return result;
};

/**
 * Stably sorts preferredPositions by descending percentage weight.
 */
export const sortPreferredPositionsByPercentages = (
  preferredPositions: BroadPosition[],
  percentages?: Partial<Record<BroadPosition, number>>
): BroadPosition[] => {
  const unique = Array.from(new Set(preferredPositions));
  if (!percentages || unique.length <= 1) return unique;
  return unique
    .map((pos, idx) => ({ pos, idx, pct: percentages[pos] ?? 0 }))
    .sort((a, b) => b.pct - a.pct || a.idx - b.idx)
    .map((item) => item.pos);
};

const readPositionMinutes = (
  minutesMap: Map<BroadPosition, number> | Partial<Record<BroadPosition, number>> | undefined,
  broad: BroadPosition
): { total: number; inBroad: number } => {
  if (!minutesMap) return { total: 0, inBroad: 0 };
  if (minutesMap instanceof Map) {
    let total = 0;
    minutesMap.forEach((v) => {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) total += v;
    });
    const inBroad = minutesMap.get(broad) || 0;
    return { total, inBroad: Number.isFinite(inBroad) ? inBroad : 0 };
  }
  let total = 0;
  for (const val of Object.values(minutesMap)) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) total += val;
  }
  const rawBroad = minutesMap[broad] ?? 0;
  return { total, inBroad: typeof rawBroad === 'number' && Number.isFinite(rawBroad) ? rawBroad : 0 };
};

/**
 * Calculates a preference compatibility score for placing a player into a broad category / slot code.
 * Higher score = stronger preference.
 * When `positionPercentages` or `matchPositionMinutesSoFar` is present, dynamically balances
 * slot preference so a player's accumulated match minutes converge toward their target positional split.
 * - Incompatible (not in preferredPositions): 0
 * - Specific tactical role match bonus (e.g. 'Centre Back' matches 'CB'): +10
 */
export const getPositionPreferenceScore = (
  player: Player,
  slotCategory: BroadPosition | string,
  slotCode?: string,
  matchPositionMinutesSoFar?: Map<BroadPosition, number> | Partial<Record<BroadPosition, number>>,
  nextStintMinutes: number = 10
): number => {
  const broad = typeof slotCategory === 'string' ? positionToBroad(slotCategory) : slotCategory;
  const prefIndex = player.preferredPositions.indexOf(broad as BroadPosition);

  // If broad is Goalkeeper but player doesn't have Goalkeeper in preferredPositions
  if (broad === 'Goalkeeper' && prefIndex === -1) {
    return 0;
  }

  // If player ONLY plays Goalkeeper and slot is outfield
  if (player.preferredPositions.length === 1 && player.preferredPositions[0] === 'Goalkeeper' && broad !== 'Goalkeeper') {
    return 0;
  }

  if (prefIndex === -1) {
    // Check specific positions if any mention the category
    if (player.specificPositions && player.specificPositions.some((sp) => sp.toLowerCase().includes(broad.toLowerCase()))) {
      return 15;
    }
    return 0;
  }

  const { total: totalMins, inBroad: minsInBroad } = readPositionMinutes(matchPositionMinutesSoFar, broad);
  const explicitPct = hasExplicitPositionPercentages(player);

  let score = 0;
  if (!explicitPct && totalMins <= 0) {
    // Legacy base score based on preference rank (preserves exact rank scoring when no percentages/minutes exist)
    if (prefIndex === 0) score = 100;      // Primary (1st preference)
    else if (prefIndex === 1) score = 60; // Secondary (2nd preference)
    else if (prefIndex === 2) score = 30; // 3rd preference
    else score = 15;                       // 4th+ preference
  } else {
    const effectiveMap = normalizePositionPercentages(player.preferredPositions, player.positionPercentages);
    const targetPct = effectiveMap[broad] ?? 0;

    if (targetPct <= 0) {
      score = 5;
    } else {
      const stint = nextStintMinutes > 0 ? nextStintMinutes : 10;
      const projectedTotal = totalMins + stint;
      const targetShare = targetPct / 100;
      const neededMins = targetShare * projectedTotal - minsInBroad;
      const neededRatio = neededMins / stint;
      const tieBreak =
        player.preferredPositions.length > 1
          ? (player.preferredPositions.length - prefIndex) * 0.25
          : 0;
      score = Math.max(5, Math.min(180, Math.round((20 + neededRatio * 80 + tieBreak) * 10) / 10));
    }
  }

  // Specific tactical position role bonus (e.g. "Centre Back" matches "CB", "DEF_C", "CD")
  if (slotCode && player.specificPositions && player.specificPositions.length > 0) {
    const codeUpper = slotCode.toUpperCase();
    const matchesSpecific = player.specificPositions.some((role) => {
      const r = role.toLowerCase();
      if ((codeUpper.includes('CB') || codeUpper.includes('DEF_C')) && (r.includes('centre') || r.includes('center'))) return true;
      if ((codeUpper.includes('LB') || codeUpper.includes('DEF_L')) && r.includes('left')) return true;
      if ((codeUpper.includes('RB') || codeUpper.includes('DEF_R')) && r.includes('right')) return true;
      if ((codeUpper.includes('CM') || codeUpper.includes('MID_C')) && (r.includes('central') || r.includes('centre') || r.includes('center'))) return true;
      if ((codeUpper.includes('LW') || codeUpper.includes('MID_L') || codeUpper.includes('ATT_L')) && (r.includes('left') || r.includes('wing'))) return true;
      if ((codeUpper.includes('RW') || codeUpper.includes('MID_R') || codeUpper.includes('ATT_R')) && (r.includes('right') || r.includes('wing'))) return true;
      if ((codeUpper.includes('ST') || codeUpper.includes('ATT') || codeUpper.includes('CF')) && (r.includes('striker') || r.includes('forward') || r.includes('attack'))) return true;
      if (codeUpper.startsWith('GK') && r.includes('goal')) return true;
      return false;
    });
    if (matchesSpecific) {
      score += 10;
    }
  }

  return score;
};

/**
 * Solves Maximum Weight Bipartite Matching using the Kuhn-Munkres (Hungarian) algorithm.
 * Guarantees globally optimal assignment maximizing total player preference satisfaction.
 *
 * @param weights NxM matrix where weights[i][j] is the utility/preference of assigning player i to slot j.
 * @returns Array where index i is the assigned slot j for player i (or -1 if unmatched).
 */
export const maxWeightBipartiteMatching = (weights: number[][]): number[] => {
  const n = weights.length;
  if (n === 0) return [];
  const m = weights[0].length;
  if (m === 0) return new Array(n).fill(-1);

  // Pad to square matrix of size max(n, m)
  const size = Math.max(n, m);
  const matrix: number[][] = Array.from({ length: size }, () => new Array(size).fill(0));

  let maxVal = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      matrix[i][j] = weights[i][j];
      if (weights[i][j] > maxVal) maxVal = weights[i][j];
    }
  }

  // Convert maximization to minimization: cost = maxVal - weight
  const cost: number[][] = Array.from({ length: size }, (_, i) =>
    Array.from({ length: size }, (_, j) => maxVal - matrix[i][j])
  );

  const u = new Array(size + 1).fill(0);
  const v = new Array(size + 1).fill(0);
  const p = new Array(size + 1).fill(0);
  const way = new Array(size + 1).fill(0);

  for (let i = 1; i <= size; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(size + 1).fill(Infinity);
    const used = new Array(size + 1).fill(false);

    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;

      for (let j = 1; j <= size; j++) {
        if (!used[j]) {
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }

      for (let j = 0; j <= size; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const result = new Array(n).fill(-1);
  for (let j = 1; j <= size; j++) {
    const playerIdx = p[j] - 1;
    const slotIdx = j - 1;
    if (playerIdx >= 0 && playerIdx < n && slotIdx < m) {
      result[playerIdx] = slotIdx;
    }
  }

  return result;
};

/**
 * Checks whether a player is eligible to participate in a fixture on a given date.
 * Takes into account:
 * 1. Optional sign-on date (player registered)
 * 2. Optional leave date (player transferred/left)
 * 3. Unavailable dates (holidays, illness, vacation)
 */
export const isPlayerEligibleForFixture = (
  player: Player,
  fixtureDate: string
): { eligible: boolean; reason?: string } => {
  if (player.signOnDate && fixtureDate < player.signOnDate) {
    return { eligible: false, reason: `Not yet signed on (Signed: ${player.signOnDate})` };
  }
  if (player.leaveDate && fixtureDate > player.leaveDate) {
    return { eligible: false, reason: `Left the squad on ${player.leaveDate}` };
  }
  if (player.unavailableDates && player.unavailableDates.includes(fixtureDate)) {
    return { eligible: false, reason: `On holiday / unavailable on ${fixtureDate}` };
  }
  return { eligible: true };
};

/**
 * Filters out any stale or invalid planned in-game substitutions where either player:
 * - Is in restedPlayerIds or departedPlayerIds
 * - Is not in selectedPlayerIds
 * - Is missing from the period's active lineup (onPitch + subs), or where both players are simultaneously onPitch or simultaneously on subs
 */
export const filterActivePlannedInGameSubs = (
  matchSquad?: MatchSquad | null,
  departedPlayerIds?: Set<string>
): PlannedInGameSub[] => {
  if (!matchSquad || !matchSquad.plannedInGameSubs || matchSquad.plannedInGameSubs.length === 0) {
    return [];
  }

  const restedSet = new Set(matchSquad.restedPlayerIds || []);
  const selectedSet = new Set(matchSquad.selectedPlayerIds || []);

  // 1. Basic membership & eligibility filter
  const baseValid = matchSquad.plannedInGameSubs.filter((s) => {
    if (!s.playerOutId || !s.playerInId || s.playerOutId === s.playerInId) return false;
    if (restedSet.has(s.playerOutId) || restedSet.has(s.playerInId)) return false;
    if (departedPlayerIds && (departedPlayerIds.has(s.playerOutId) || departedPlayerIds.has(s.playerInId))) {
      return false;
    }
    if (selectedSet.size > 0 && (!selectedSet.has(s.playerOutId) || !selectedSet.has(s.playerInId))) {
      return false;
    }

    const lineup = matchSquad.lineupsByPeriod?.find((l) => l.period === s.period);
    if (lineup) {
      const pitchSet = new Set(lineup.onPitch.map((op) => op.playerId));
      const benchSet = new Set(lineup.subs);
      const outInLineup = pitchSet.has(s.playerOutId) || benchSet.has(s.playerOutId);
      const inInLineup = pitchSet.has(s.playerInId) || benchSet.has(s.playerInId);
      if (!outInLineup || !inInLineup) {
        return false;
      }
    }

    return true;
  });

  // 2. Simulate each period's windows chronologically so multi-window schedules
  // (where a player subbed off at window 1 comes back on at window 2, or vice versa)
  // are validated accurately while rejecting stale subs where both players start on the same side.
  const acceptedSubs = new Set<PlannedInGameSub>();
  const periods = Array.from(new Set(baseValid.map((s) => s.period)));

  for (const period of periods) {
    const periodSubs = baseValid
      .filter((s) => s.period === period)
      .sort((a, b) => a.targetMinute - b.targetMinute);

    const lineup = matchSquad.lineupsByPeriod?.find((l) => l.period === period);
    if (!lineup) {
      periodSubs.forEach((s) => acceptedSubs.add(s));
      continue;
    }

    const simPitch = new Set(lineup.onPitch.map((op) => op.playerId));
    const simBench = new Set(lineup.subs);

    for (const s of periodSubs) {
      const isPreSubState = simPitch.has(s.playerOutId) && simBench.has(s.playerInId);
      const isExecutedPostSubState = simBench.has(s.playerOutId) && simPitch.has(s.playerInId);

      if (isPreSubState) {
        acceptedSubs.add(s);
        simPitch.delete(s.playerOutId);
        simBench.add(s.playerOutId);
        simBench.delete(s.playerInId);
        simPitch.add(s.playerInId);
      } else if (isExecutedPostSubState) {
        acceptedSubs.add(s);
      }
    }
  }

  return baseValid.filter((s) => acceptedSubs.has(s));
};

/**
 * Calculates fair play statistics for a match squad, taking into account
 * any post-match recordings (full participation credit vs exact minutes).
 */
export const calculateMatchStats = (
  matchSquad: MatchSquad,
  players: Player[],
  settings: TeamSettings,
  postMatchRecording?: PostMatchRecording,
  fixture?: Fixture
): MatchPlayerStats[] => {
  const periodCount = fixture?.matchPeriodCount || settings.matchPeriodCount || 2;
  const duration = fixture?.periodDurationMinutes || settings.periodDurationMinutes || 25;
  const totalMatchMinutes = periodCount * duration;
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const restedSet = new Set(matchSquad.restedPlayerIds || []);
  const departedSet = new Set((fixture?.earlyDepartures || []).map((d) => d.playerId));
  const activePlannedSubs = filterActivePlannedInGameSubs(matchSquad);

  const activeSelectedIds = matchSquad.selectedPlayerIds.filter((id) => !restedSet.has(id));

  const stats: MatchPlayerStats[] = activeSelectedIds.map((playerId) => {
    const player = playerMap.get(playerId) || {
      id: playerId,
      teamId: fixture?.teamId || '',
      name: 'Unknown Player',
      preferredPositions: ['Midfield'],
      unavailableDates: [],
      matchesPlayed: 0,
      totalMinutesPlayed: 0,
    };

    const periodsPlayed: number[] = [];
    let playedAsGoalkeeper = false;
    const positionsPlayed: string[] = [];
    let calculatedMinutes = 0;

    const hasPlannedSubs = activePlannedSubs.length > 0;

    if (hasPlannedSubs && !departedSet.has(playerId)) {
      for (let p = 1; p <= periodCount; p++) {
        const lineup = matchSquad.lineupsByPeriod.find((l) => l.period === p);
        const pitchEntry = lineup?.onPitch.find((item) => item.playerId === playerId);
        const playerPeriodSubs = activePlannedSubs
          .filter((s) => s.period === p && (s.playerOutId === playerId || s.playerInId === playerId))
          .sort((a, b) => a.targetMinute - b.targetMinute);

        if (playerPeriodSubs.length > 0) {
          // Determine whether player started the period on the pitch from their first scheduled event
          const firstEvent = playerPeriodSubs[0];
          let isOnPitch = firstEvent.playerOutId === playerId;
          let lastMinute = 0;

          if (isOnPitch) {
            if (!periodsPlayed.includes(p)) periodsPlayed.push(p);
            const startPos = pitchEntry?.position || firstEvent.position;
            if (startPos && !positionsPlayed.includes(startPos)) {
              positionsPlayed.push(startPos);
              if (startPos === 'GK') playedAsGoalkeeper = true;
            }
          }

          for (const sub of playerPeriodSubs) {
            const clampedMinute = Math.max(lastMinute, Math.min(duration, sub.targetMinute));
            if (sub.playerOutId === playerId && isOnPitch) {
              calculatedMinutes += clampedMinute - lastMinute;
              isOnPitch = false;
              lastMinute = clampedMinute;
            } else if (sub.playerInId === playerId && !isOnPitch) {
              lastMinute = clampedMinute;
              isOnPitch = true;
              if (!periodsPlayed.includes(p)) periodsPlayed.push(p);
              if (sub.position && !positionsPlayed.includes(sub.position)) {
                positionsPlayed.push(sub.position);
                if (sub.position === 'GK') playedAsGoalkeeper = true;
              }
            }
          }

          if (isOnPitch) {
            calculatedMinutes += Math.max(0, duration - lastMinute);
          }
        } else if (pitchEntry) {
          if (!periodsPlayed.includes(p)) periodsPlayed.push(p);
          if (!positionsPlayed.includes(pitchEntry.position)) {
            positionsPlayed.push(pitchEntry.position);
            if (pitchEntry.position === 'GK') playedAsGoalkeeper = true;
          }
          calculatedMinutes += duration;
        }
      }
    } else {
      matchSquad.lineupsByPeriod.forEach((lineup) => {
        const pitchEntry = lineup.onPitch.find((item) => item.playerId === playerId);
        if (pitchEntry) {
          periodsPlayed.push(lineup.period);
          positionsPlayed.push(pitchEntry.position);
          if (pitchEntry.position === 'GK') {
            playedAsGoalkeeper = true;
          }
        }
      });
      calculatedMinutes = periodsPlayed.length * duration;
    }

    let minutesPlayed = calculatedMinutes;
    let isPostMatchRecorded = false;

    // Check early departures to freeze departed player's logged minutes
    const departure = fixture?.earlyDepartures?.find((d) => d.playerId === playerId);
    if (departure) {
      minutesPlayed = departure.proRatedMinutes;
    } else if (fixture?.creditedMinutes && typeof fixture.creditedMinutes[playerId] === 'number') {
      minutesPlayed = fixture.creditedMinutes[playerId];
    }

    // Handle post-match recordings
    if (postMatchRecording) {
      isPostMatchRecorded = true;
      if (postMatchRecording.trackingMode === 'full_credit') {
        // Coach opted for full credit / 100% equal participation without exact minute tracking
        // (If player departed early, keep their frozen minutes rather than full credit)
        minutesPlayed = departure ? departure.proRatedMinutes : totalMatchMinutes;
      } else if (postMatchRecording.trackingMode === 'exact') {
        if (postMatchRecording.playerMinutes && typeof postMatchRecording.playerMinutes[playerId] === 'number') {
          minutesPlayed = postMatchRecording.playerMinutes[playerId];
        }
      }
    }

    const gameTimePercent =
      totalMatchMinutes > 0 ? Math.round((minutesPlayed / totalMatchMinutes) * 100) : 0;
    const meetsTarget = gameTimePercent >= (settings.targetGameTimePercent || 50);

    return {
      playerId,
      player,
      periodsPlayed,
      minutesPlayed,
      gameTimePercent,
      playedAsGoalkeeper,
      positionsPlayed,
      meetsTarget,
      isPostMatchRecorded,
    };
  });

  return stats;
};

/**
 * Resolves map of playerId -> position code for players who are locked/fixed in position for all periods of a fixture.
 * Supports:
 * 1. Fixture-level position locks (e.g. { "p1": "GK" })
 * 2. Fixture-level unlock overrides (e.g. { "p1": "UNLOCKED" } or "NONE" to unlock globally fixed players on this specific fixture)
 * 3. MatchSquad-level position locks & unlock overrides
 * 4. Global player profile fallback (player.isFixedPosition) when not overridden on the fixture
 */
export const getFixedPositionsMap = (
  fixture: Fixture,
  players: Player[]
): Map<string, string> => {
  const map = new Map<string, string>();
  const explicitlyUnlocked = new Set<string>();

  const isUnlockedVal = (val: string): boolean => {
    const u = val.toUpperCase().trim();
    return u === 'UNLOCKED' || u === 'NONE' || u === 'ROTATE' || u === 'OFF' || u === 'FALSE';
  };

  // 1. Check fixture.fixedPlayerPositions
  if (fixture.fixedPlayerPositions) {
    Object.entries(fixture.fixedPlayerPositions).forEach(([playerId, pos]) => {
      if (pos && typeof pos === 'string') {
        const trimmed = pos.trim();
        if (isUnlockedVal(trimmed)) {
          explicitlyUnlocked.add(playerId);
        } else {
          map.set(playerId, trimmed);
        }
      }
    });
  }

  // 2. Check fixture.matchSquad?.fixedPlayerPositions
  if (fixture.matchSquad?.fixedPlayerPositions) {
    Object.entries(fixture.matchSquad.fixedPlayerPositions).forEach(([playerId, pos]) => {
      if (pos && typeof pos === 'string') {
        const trimmed = pos.trim();
        if (isUnlockedVal(trimmed)) {
          explicitlyUnlocked.add(playerId);
        } else if (!explicitlyUnlocked.has(playerId) && !map.has(playerId)) {
          map.set(playerId, trimmed);
        }
      }
    });
  }

  // 3. Check persistent player settings (player.isFixedPosition), unless explicitly unlocked on this fixture
  players.forEach((p) => {
    if (p.isFixedPosition && !map.has(p.id) && !explicitlyUnlocked.has(p.id)) {
      const pos =
        p.fixedPosition?.trim() ||
        (p.preferredPositions.includes('Goalkeeper') ? 'GK' : undefined) ||
        (p.preferredPositions[0] ? (p.preferredPositions[0] === 'Goalkeeper' ? 'GK' : p.preferredPositions[0]) : 'GK');
      map.set(p.id, pos);
    }
  });

  return map;
};

/**
 * Smart Squad Selection: selects matchday squad (e.g. 10 players) and rested players (e.g. 3)
 * prioritising lowest historical matches/minutes, guaranteeing fixed players are selected,
 * and respecting eligibility dates.
 */
export const selectMatchdaySquad = (
  players: Player[],
  fixtureDate: string,
  squadCap: number = 10,
  fixedPlayerIds: string[] = []
): { selectedIds: string[]; restedIds: string[]; unavailableIds: string[] } => {
  const available: Player[] = [];
  const unavailableIds: string[] = [];

  players.forEach((p) => {
    const check = isPlayerEligibleForFixture(p, fixtureDate);
    if (!check.eligible) {
      unavailableIds.push(p.id);
    } else {
      available.push(p);
    }
  });

  // Sort available players: lower matches played -> higher priority
  available.sort((a, b) => {
    if (a.matchesPlayed !== b.matchesPlayed) {
      return a.matchesPlayed - b.matchesPlayed;
    }
    return a.totalMinutesPlayed - b.totalMinutesPlayed;
  });

  const selected: Player[] = [];

  // Guarantee all available fixed players are selected first
  const fixedPlayers = available.filter((p) => fixedPlayerIds.includes(p.id));
  for (const fp of fixedPlayers) {
    if (selected.length < squadCap && !selected.some((s) => s.id === fp.id)) {
      selected.push(fp);
    }
  }

  // Ensure at least one goalkeeper candidate is included if available
  const gkCandidates = available.filter((p) => p.preferredPositions.includes('Goalkeeper'));
  if (gkCandidates.length > 0 && !selected.some((p) => p.preferredPositions.includes('Goalkeeper'))) {
    if (selected.length < squadCap) {
      selected.push(gkCandidates[0]);
    }
  }

  // Fill remaining slots up to squadCap
  for (const p of available) {
    if (selected.length >= squadCap) break;
    if (!selected.some((item) => item.id === p.id)) {
      selected.push(p);
    }
  }

  const selectedIds = selected.map((p) => p.id);
  const restedIds = available.filter((p) => !selectedIds.includes(p.id)).map((p) => p.id);

  return { selectedIds, restedIds, unavailableIds };
};

/**
 * Youth Football Fair Rotation Generator
 * Supports 2 Halves or N periods, any team size (5s, 7s, 9s, 11s),
 * guarantees fixed players stay in their assigned positions all match,
 * avoids consecutive benching, and matches preferred positions.
 */
export const generateFairRotation = (
  fixture: Fixture,
  players: Player[],
  settings: TeamSettings,
  existingSelectedIds?: string[]
): MatchSquad => {
  const pitchCount = fixture.pitchPlayerCount || settings.pitchPlayerCount || 7;
  const periodCount = fixture.matchPeriodCount || settings.matchPeriodCount || 2; // Default 2 Halves
  const squadCap = fixture.matchdaySquadCap || settings.matchdaySquadCap || 10;

  // Retrieve formation slots based on pitchPlayerCount and formation name
  const formation = findFormation(
    fixture.formation || settings.defaultFormation || '2-3-1',
    pitchCount,
    settings.customFormations || []
  );

  // Identify players fixed in position all match
  const fixedMap = getFixedPositionsMap(fixture, players);
  const fixedPlayerIds = Array.from(fixedMap.keys());

  // 1. Determine selected matchday squad
  let selectedIds: string[];
  let restedIds: string[];

  if (existingSelectedIds && existingSelectedIds.length > 0) {
    // Filter out players who are not eligible on this fixture's date
    const validSelected = existingSelectedIds.filter((id) => {
      const pl = players.find((p) => p.id === id);
      return pl && isPlayerEligibleForFixture(pl, fixture.date).eligible;
    });

    // Ensure eligible fixed players are retained or included in matchday squad
    fixedPlayerIds.forEach((id) => {
      const pl = players.find((p) => p.id === id);
      if (pl && isPlayerEligibleForFixture(pl, fixture.date).eligible && !validSelected.includes(id)) {
        if (validSelected.length < squadCap) {
          validSelected.push(id);
        }
      }
    });

    // If removing ineligible players leaves fewer players than pitchCount, re-select
    if (validSelected.length < Math.min(pitchCount, players.length)) {
      const selection = selectMatchdaySquad(players, fixture.date, squadCap, fixedPlayerIds);
      selectedIds = selection.selectedIds;
      restedIds = selection.restedIds;
    } else {
      selectedIds = validSelected;
      restedIds = players.filter((p) => !selectedIds.includes(p.id)).map((p) => p.id);
    }
  } else {
    const selection = selectMatchdaySquad(players, fixture.date, squadCap, fixedPlayerIds);
    selectedIds = selection.selectedIds;
    restedIds = selection.restedIds;
  }

  const selectedPlayers = selectedIds
    .map((id) => players.find((p) => p.id === id))
    .filter((p): p is Player => Boolean(p));

  const fixedPlayersInSquad = selectedPlayers.filter((p) => fixedMap.has(p.id));
  const nonFixedPlayers = selectedPlayers.filter((p) => !fixedMap.has(p.id));

  const periodsPlayedMap = new Map<string, number>();
  selectedPlayers.forEach((p) => periodsPlayedMap.set(p.id, 0));

  // Compute fair target periods for non-fixed players
  const fixedSlotsPerPeriod = fixedPlayersInSquad.length;
  const remainingPitchSlotsPerPeriod = Math.max(0, pitchCount - fixedSlotsPerPeriod);
  const totalRemainingSlots = remainingPitchSlotsPerPeriod * periodCount;
  const targetPeriodsMap = new Map<string, number>();

  if (nonFixedPlayers.length > 0) {
    const basePeriodsPerPlayer = Math.floor(totalRemainingSlots / nonFixedPlayers.length);
    const extraPeriodsCount = totalRemainingSlots % nonFixedPlayers.length;

    // Prioritize players with fewer historical minutes for extra periods
    const nonFixedByHistoricalNeed = [...nonFixedPlayers].sort(
      (a, b) => a.totalMinutesPlayed - b.totalMinutesPlayed
    );

    nonFixedByHistoricalNeed.forEach((p, idx) => {
      const target = idx < extraPeriodsCount ? basePeriodsPerPlayer + 1 : basePeriodsPerPlayer;
      targetPeriodsMap.set(p.id, Math.max(1, target));
    });
  }

  // Fixed players target is all periods
  fixedPlayersInSquad.forEach((p) => {
    targetPeriodsMap.set(p.id, periodCount);
  });

  let previousBenchIds: string[] = [];
  const lineupsByPeriod: PeriodLineup[] = [];
  const periodDuration = fixture.periodDurationMinutes || settings.periodDurationMinutes || 25;
  const playerPositionMinutes = new Map<string, Map<BroadPosition, number>>();

  const recordPeriodAssignments = (
    assignments: { playerId: string; position: string }[],
    mins: number
  ) => {
    if (mins <= 0) return;
    assignments.forEach((a) => {
      const broad = positionToBroad(a.position);
      let posMap = playerPositionMinutes.get(a.playerId);
      if (!posMap) {
        posMap = new Map<BroadPosition, number>();
        playerPositionMinutes.set(a.playerId, posMap);
      }
      posMap.set(broad, (posMap.get(broad) || 0) + mins);
    });
  };

  const subTimingMode: SubstitutionTimingMode =
    fixture.subTimingMode || settings.subTimingMode || 'at_breaks';
  const shouldPreserveLineup =
    fixture.preserveLineupAcrossBreaks ??
    settings.preserveLineupAcrossBreaks ??
    (subTimingMode === 'in_game_rolling');

  for (let period = 1; period <= periodCount; period++) {
    // If lineup preservation across breaks is active and this is period 2+, carry forward previous period's lineup
    if (shouldPreserveLineup && period > 1 && lineupsByPeriod.length > 0) {
      const prevLineup = lineupsByPeriod[period - 2];
      const onPitchAssignments = prevLineup.onPitch.map((op) => ({ ...op }));
      const benchPlayerIds = [...prevLineup.subs];
      onPitchAssignments.forEach((op) => {
        periodsPlayedMap.set(op.playerId, (periodsPlayedMap.get(op.playerId) || 0) + 1);
      });

      recordPeriodAssignments(onPitchAssignments, periodDuration);
      lineupsByPeriod.push({
        period,
        onPitch: onPitchAssignments,
        subs: benchPlayerIds,
      });
      continue;
    }

    const onPitchAssignments: { playerId: string; position: string }[] = [];
    const assignedSlotCodes = new Set<string>();

    // A. Place fixed players in their assigned positions
    fixedPlayersInSquad.forEach((fixedPlayer) => {
      const wantedPos = fixedMap.get(fixedPlayer.id)!;
      // Find matching formation slot
      let matchedSlot = formation.slots.find(
        (s) => !assignedSlotCodes.has(s.code) && s.code.toUpperCase() === wantedPos.toUpperCase()
      );
      if (!matchedSlot) {
        matchedSlot = formation.slots.find(
          (s) => !assignedSlotCodes.has(s.code) && s.category === positionToBroad(wantedPos)
        );
      }
      if (!matchedSlot) {
        matchedSlot = formation.slots.find((s) => !assignedSlotCodes.has(s.code));
      }

      if (matchedSlot) {
        assignedSlotCodes.add(matchedSlot.code);
        onPitchAssignments.push({
          playerId: fixedPlayer.id,
          position: matchedSlot.code,
        });
        periodsPlayedMap.set(fixedPlayer.id, (periodsPlayedMap.get(fixedPlayer.id) || 0) + 1);
      }
    });

    // B. Check if Goalkeeper position is already occupied by a fixed player
    const hasFixedGk = onPitchAssignments.some(
      (item) => positionToBroad(item.position) === 'Goalkeeper'
    );

    if (!hasFixedGk) {
      // Determine GK for this period from non-fixed players
      const nonFixedGkList = nonFixedPlayers.filter((p) =>
        p.preferredPositions.includes('Goalkeeper')
      );

      let periodGk: Player | undefined;
      if (nonFixedGkList.length === 1) {
        periodGk = nonFixedGkList[0];
      } else if (nonFixedGkList.length > 1) {
        // Rotate between multiple non-fixed goalkeepers
        periodGk = nonFixedGkList[(period - 1) % nonFixedGkList.length];
      } else if (nonFixedPlayers.length > 0 && formation.slots.some((s) => s.category === 'Goalkeeper')) {
        // Fallback to first non-fixed player if no specialist GK
        periodGk = nonFixedPlayers[0];
      }

      if (periodGk && !onPitchAssignments.some((a) => a.playerId === periodGk!.id)) {
        const gkSlot =
          formation.slots.find(
            (s) => !assignedSlotCodes.has(s.code) && s.category === 'Goalkeeper'
          ) || formation.slots.find((s) => !assignedSlotCodes.has(s.code));

        if (gkSlot) {
          assignedSlotCodes.add(gkSlot.code);
          onPitchAssignments.push({
            playerId: periodGk.id,
            position: gkSlot.code,
          });
          periodsPlayedMap.set(periodGk.id, (periodsPlayedMap.get(periodGk.id) || 0) + 1);
        }
      }
    }

    // C. Non-fixed outfield rotation
    const unassignedFormationSlots = formation.slots.filter(
      (s) => !assignedSlotCodes.has(s.code)
    );
    const slotsNeeded = unassignedFormationSlots.length;

    const availableCandidates = nonFixedPlayers.filter(
      (p) => !onPitchAssignments.some((a) => a.playerId === p.id)
    );

    // Sort candidates:
    // 1. Players benched in previous period (avoid consecutive benching)
    // 2. Players furthest behind their target periods for the match
    // 3. Lowest historical minutes played
    availableCandidates.sort((a, b) => {
      const aWasBenched = previousBenchIds.includes(a.id) ? 1 : 0;
      const bWasBenched = previousBenchIds.includes(b.id) ? 1 : 0;
      if (aWasBenched !== bWasBenched) {
        return bWasBenched - aWasBenched; // benched previously gets priority
      }

      const aDeficit = (targetPeriodsMap.get(a.id) || 1) - (periodsPlayedMap.get(a.id) || 0);
      const bDeficit = (targetPeriodsMap.get(b.id) || 1) - (periodsPlayedMap.get(b.id) || 0);
      if (aDeficit !== bDeficit) {
        return bDeficit - aDeficit; // larger deficit gets priority
      }

      return a.totalMinutesPlayed - b.totalMinutesPlayed;
    });

    const selectedOutfield = availableCandidates.slice(0, slotsNeeded);
    const benchPlayers = availableCandidates.slice(slotsNeeded);
    previousBenchIds = benchPlayers.map((p) => p.id);

    selectedOutfield.forEach((p) => {
      periodsPlayedMap.set(p.id, (periodsPlayedMap.get(p.id) || 0) + 1);
    });

    // Solve Maximum Weight Bipartite Matching for selectedOutfield against unassignedFormationSlots
    const weights: number[][] = selectedOutfield.map((player) =>
      unassignedFormationSlots.map((slot) =>
        getPositionPreferenceScore(
          player,
          slot.category,
          slot.code,
          playerPositionMinutes.get(player.id),
          periodDuration
        )
      )
    );

    const slotAssignments = maxWeightBipartiteMatching(weights);
    const assignedIndices = new Set<number>();
    const unassignedPlayers: Player[] = [];

    selectedOutfield.forEach((player, pIdx) => {
      const slotIdx = slotAssignments[pIdx];
      if (
        slotIdx !== undefined &&
        slotIdx >= 0 &&
        slotIdx < unassignedFormationSlots.length &&
        !assignedIndices.has(slotIdx)
      ) {
        assignedIndices.add(slotIdx);
        onPitchAssignments.push({
          playerId: player.id,
          position: unassignedFormationSlots[slotIdx].code,
        });
      } else {
        unassignedPlayers.push(player);
      }
    });

    // Fill any remaining unassigned slots
    unassignedFormationSlots.forEach((slot, sIdx) => {
      if (!assignedIndices.has(sIdx) && unassignedPlayers.length > 0) {
        const fallback = unassignedPlayers.shift()!;
        onPitchAssignments.push({
          playerId: fallback.id,
          position: slot.code,
        });
      }
    });

    recordPeriodAssignments(onPitchAssignments, periodDuration);

    lineupsByPeriod.push({
      period,
      onPitch: onPitchAssignments,
      subs: benchPlayers.map((p) => p.id),
    });
  }

  // Generate scheduled in-game rolling substitutions when continuity, in-game rolling, or 1-period whole match mode is active
  const plannedInGameSubs: PlannedInGameSub[] =
    shouldPreserveLineup ||
    subTimingMode === 'in_game_rolling' ||
    (periodCount === 1 && selectedPlayers.length > pitchCount)
      ? buildPlannedInGameSubs(
          lineupsByPeriod,
          selectedPlayers,
          players,
          fixture,
          settings,
          fixedMap,
          restedIds
        )
      : [];

  const fixedPositionsRecord: Record<string, string> = {};
  if (fixture.fixedPlayerPositions) {
    Object.entries(fixture.fixedPlayerPositions).forEach(([id, val]) => {
      fixedPositionsRecord[id] = val;
    });
  }
  fixedMap.forEach((pos, id) => {
    fixedPositionsRecord[id] = pos;
  });

  return {
    fixtureId: fixture.id,
    selectedPlayerIds: selectedIds,
    restedPlayerIds: restedIds,
    lineupsByPeriod,
    manualOverrides: false,
    fixedPlayerPositions:
      Object.keys(fixedPositionsRecord).length > 0 ? fixedPositionsRecord : undefined,
    plannedInGameSubs: plannedInGameSubs.length > 0 ? plannedInGameSubs : undefined,
  };
};

/**
 * Builds scheduled in-game rolling substitutions for the given period lineups and active players,
 * strictly excluding rested and departed players.
 */
export const buildPlannedInGameSubs = (
  lineupsByPeriod: PeriodLineup[],
  selectedPlayers: Player[],
  players: Player[],
  fixture: Fixture,
  settings: TeamSettings,
  fixedMap: Map<string, string>,
  restedPlayerIds: string[] = [],
  departedPlayerIds: Set<string> = new Set()
): PlannedInGameSub[] => {
  const periodCount = fixture.matchPeriodCount || settings.matchPeriodCount || 2;
  const duration = fixture.periodDurationMinutes || settings.periodDurationMinutes || 25;
  const defaultInterval =
    periodCount === 1 ? Math.max(5, Math.round((duration / 4) * 2) / 2) : duration / 2;
  const targetInterval =
    fixture.midPeriodSubIntervalMinutes ??
    settings.midPeriodSubIntervalMinutes ??
    defaultInterval;

  const restedSet = new Set(restedPlayerIds);
  const activeSelectedPlayers = selectedPlayers.filter(
    (p) => !restedSet.has(p.id) && !departedPlayerIds.has(p.id)
  );
  const activeSelectedSet = new Set(activeSelectedPlayers.map((p) => p.id));

  const subbedOffCounts = new Map<string, number>();
  activeSelectedPlayers.forEach((p) => subbedOffCounts.set(p.id, 0));
  const playerPositionMinutes = new Map<string, Map<BroadPosition, number>>();
  const addPitchMinutes = (onPitch: { playerId: string; position: string }[], mins: number) => {
    if (mins <= 0) return;
    onPitch.forEach((op) => {
      const broad = positionToBroad(op.position);
      let posMap = playerPositionMinutes.get(op.playerId);
      if (!posMap) {
        posMap = new Map<BroadPosition, number>();
        playerPositionMinutes.set(op.playerId, posMap);
      }
      posMap.set(broad, (posMap.get(broad) || 0) + mins);
    });
  };

  const playerMap = new Map<string, Player>(players.map((p) => [p.id, p]));
  const plannedInGameSubs: PlannedInGameSub[] = [];

  for (let period = 1; period <= periodCount; period++) {
    const lineup = lineupsByPeriod.find((l) => l.period === period);
    if (!lineup) continue;

    const simBenchIds = lineup.subs.filter(
      (id) => activeSelectedSet.has(id) && !restedSet.has(id) && !departedPlayerIds.has(id)
    );
    const simOnPitch = lineup.onPitch.map((op) => ({ ...op }));

    if (simBenchIds.length === 0) {
      addPitchMinutes(simOnPitch, duration);
      continue;
    }

    const windowMinutes: number[] = [];
    if (periodCount === 1) {
      const safeStep = Math.max(3, targetInterval);
      for (let m = safeStep; m < duration; m += safeStep) {
        windowMinutes.push(m);
      }
      if (windowMinutes.length === 0) {
        windowMinutes.push(duration / 2);
      }
    } else {
      windowMinutes.push(targetInterval);
    }

    let lastTickMinute = 0;

    for (let winIdx = 0; winIdx < windowMinutes.length; winIdx++) {
      const winMinute = windowMinutes[winIdx];
      const elapsed = Math.max(0, winMinute - lastTickMinute);
      addPitchMinutes(simOnPitch, elapsed);
      lastTickMinute = winMinute;

      const nextBoundary = winIdx + 1 < windowMinutes.length ? windowMinutes[winIdx + 1] : duration;
      const nextStintDuration = Math.max(1, nextBoundary - winMinute);

      const availableOutfield = simOnPitch.filter(
        (op) =>
          activeSelectedSet.has(op.playerId) &&
          !restedSet.has(op.playerId) &&
          !departedPlayerIds.has(op.playerId) &&
          !fixedMap.has(op.playerId)
      );

      if (availableOutfield.length === 0 || simBenchIds.length === 0) continue;

      const getPlayerMatchMinutes = (playerId: string): number => {
        const posMap = playerPositionMinutes.get(playerId);
        if (!posMap) return 0;
        let sum = 0;
        posMap.forEach((v) => {
          sum += v;
        });
        return Math.round(sum * 10) / 10;
      };

      // Sort outfield candidates to sub off:
      // 1. Goalkeepers are last priority to sub off
      // 2. Highest accumulated match minutes so far (ensures starters rotate off before fresh subs)
      // 3. Players subbed off fewest times this match
      // 4. Historical minutes tie-breaker
      availableOutfield.sort((a, b) => {
        const aIsGk = positionToBroad(a.position) === 'Goalkeeper' ? 1 : 0;
        const bIsGk = positionToBroad(b.position) === 'Goalkeeper' ? 1 : 0;
        if (aIsGk !== bIsGk) return aIsGk - bIsGk;

        const aMins = getPlayerMatchMinutes(a.playerId);
        const bMins = getPlayerMatchMinutes(b.playerId);
        if (aMins !== bMins) return bMins - aMins;

        const aCount = subbedOffCounts.get(a.playerId) || 0;
        const bCount = subbedOffCounts.get(b.playerId) || 0;
        if (aCount !== bCount) return aCount - bCount;

        const aPl = playerMap.get(a.playerId);
        const bPl = playerMap.get(b.playerId);
        return (bPl?.totalMinutesPlayed || 0) - (aPl?.totalMinutesPlayed || 0);
      });

      const subsToRotateCount = Math.min(simBenchIds.length, availableOutfield.length);
      const cutoffSlot = availableOutfield[subsToRotateCount - 1];
      const cutoffIsGk = positionToBroad(cutoffSlot.position) === 'Goalkeeper';
      const cutoffMins = getPlayerMatchMinutes(cutoffSlot.playerId);

      // Include all candidates strictly ahead of or tied at the cutoff minutes tier so bipartite
      // matching can satisfy positional percentage splits without unfair pitch-time skew
      const candidateOutfield = availableOutfield.filter((op) => {
        const isGk = positionToBroad(op.position) === 'Goalkeeper';
        const mins = getPlayerMatchMinutes(op.playerId);
        if (!isGk && cutoffIsGk) return true;
        if (isGk && !cutoffIsGk) return false;
        return mins >= cutoffMins;
      });

      const chosenSubs = simBenchIds
        .slice(0, subsToRotateCount)
        .map((id) => playerMap.get(id))
        .filter((p): p is Player => Boolean(p));

      const weights: number[][] = chosenSubs.map((subPl) =>
        candidateOutfield.map((outfieldSlot) => {
          const prefScore = getPositionPreferenceScore(
            subPl,
            positionToBroad(outfieldSlot.position),
            outfieldSlot.position,
            playerPositionMinutes.get(subPl.id),
            nextStintDuration
          );
          const isGk = positionToBroad(outfieldSlot.position) === 'Goalkeeper';
          const mins = getPlayerMatchMinutes(outfieldSlot.playerId);
          const isMandatory = (!isGk && cutoffIsGk) || (isGk === cutoffIsGk && mins > cutoffMins);
          const mandatoryBonus = isMandatory ? 10000 : 0;
          const subOffTieBreak = Math.max(0, 5 - (subbedOffCounts.get(outfieldSlot.playerId) || 0));
          const histTieBreak = Math.min(
            5,
            (playerMap.get(outfieldSlot.playerId)?.totalMinutesPlayed || 0) / 1000
          );
          return mandatoryBonus + prefScore + subOffTieBreak + histTieBreak;
        })
      );

      const assignments = maxWeightBipartiteMatching(weights);
      const assignedOutfieldIndices = new Set<number>();
      const unassignedSubs: Player[] = [];
      const windowPairs: { outSlot: { playerId: string; position: string }; subPl: Player }[] = [];

      chosenSubs.forEach((subPl, subIdx) => {
        const slotIdx = assignments[subIdx];
        if (
          slotIdx !== undefined &&
          slotIdx >= 0 &&
          slotIdx < candidateOutfield.length &&
          !assignedOutfieldIndices.has(slotIdx)
        ) {
          assignedOutfieldIndices.add(slotIdx);
          windowPairs.push({ outSlot: candidateOutfield[slotIdx], subPl });
        } else {
          unassignedSubs.push(subPl);
        }
      });

      candidateOutfield.forEach((outSlot, slotIdx) => {
        if (!assignedOutfieldIndices.has(slotIdx) && unassignedSubs.length > 0) {
          const subPl = unassignedSubs.shift()!;
          windowPairs.push({ outSlot, subPl });
        }
      });

      for (const { outSlot, subPl } of windowPairs) {
        const outPl = playerMap.get(outSlot.playerId);
        plannedInGameSubs.push({
          period,
          targetMinute: winMinute,
          matchMinute: (period - 1) * duration + Math.round(winMinute),
          playerOutId: outSlot.playerId,
          playerOutName: outPl?.name,
          playerInId: subPl.id,
          playerInName: subPl.name,
          position: outSlot.position,
          reason:
            periodCount === 1
              ? 'Continuous whole-match rolling substitution'
              : 'Mid-period rolling substitution',
        });
        subbedOffCounts.set(outSlot.playerId, (subbedOffCounts.get(outSlot.playerId) || 0) + 1);

        // Advance simulated pitch/bench state for multi-window periods (e.g. 1-period whole match)
        const pIdx = simOnPitch.findIndex((op) => op.playerId === outSlot.playerId);
        const bIdx = simBenchIds.findIndex((id) => id === subPl.id);
        if (pIdx !== -1 && bIdx !== -1) {
          simOnPitch[pIdx] = { playerId: subPl.id, position: outSlot.position };
          simBenchIds.splice(bIdx, 1);
          simBenchIds.push(outSlot.playerId);
        }
      }
    }

    const remainingMins = Math.max(0, duration - lastTickMinute);
    addPitchMinutes(simOnPitch, remainingMins);
  }

  return plannedInGameSubs;
};

/**
 * Reconciles `plannedInGameSubs` when a MatchSquad is updated (e.g. resting a player,
 * replacing a player, adding a player, or swapping pitch/bench positions) so that
 * rested or deselected players never appear in Scheduled Mid-Game Rolling Substitutions.
 */
export const reconcileMatchSquadPlannedSubs = (
  fixture: Fixture,
  matchSquad: MatchSquad,
  players: Player[],
  settings: TeamSettings
): MatchSquad => {
  const periodCount = fixture.matchPeriodCount || settings.matchPeriodCount || 2;
  const subTimingMode: SubstitutionTimingMode =
    fixture.subTimingMode || settings.subTimingMode || 'at_breaks';
  const shouldPreserveLineup =
    fixture.preserveLineupAcrossBreaks ??
    settings.preserveLineupAcrossBreaks ??
    (subTimingMode === 'in_game_rolling' || periodCount === 1);

  const hasExistingPlannedSubs = Boolean(
    matchSquad.plannedInGameSubs && matchSquad.plannedInGameSubs.length > 0
  );

  if (!shouldPreserveLineup && subTimingMode !== 'in_game_rolling' && !hasExistingPlannedSubs) {
    return matchSquad;
  }

  const restedSet = new Set(matchSquad.restedPlayerIds || []);
  const departedSet = new Set((fixture.earlyDepartures || []).map((d) => d.playerId));
  const activeSelectedIds = (matchSquad.selectedPlayerIds || []).filter(
    (id) => !restedSet.has(id) && !departedSet.has(id)
  );
  const selectedPlayers = activeSelectedIds
    .map((id) => players.find((p) => p.id === id))
    .filter((p): p is Player => Boolean(p));

  const fixedMap = getFixedPositionsMap(
    { ...fixture, matchSquad },
    players
  );

  // Filter existing planned subs to those that are still strictly valid
  const validExisting = filterActivePlannedInGameSubs(matchSquad, departedSet);

  // Check if every period's active bench subs are already validly covered by validExisting
  const allPeriodsSynced = (matchSquad.lineupsByPeriod || []).every((lineup) => {
    const activeBenchIds = lineup.subs.filter(
      (id) => !restedSet.has(id) && !departedSet.has(id) && activeSelectedIds.includes(id)
    );
    const periodSubs = validExisting.filter((s) => s.period === lineup.period);
    if (activeBenchIds.length === 0) return periodSubs.length === 0;
    if (periodSubs.length === 0) return false;
    const scheduledInIds = new Set(periodSubs.map((s) => s.playerInId));
    const onPitchIds = new Set(lineup.onPitch.map((op) => op.playerId));
    return activeBenchIds.every((id) => scheduledInIds.has(id) || onPitchIds.has(id));
  });

  if (
    hasExistingPlannedSubs &&
    validExisting.length === matchSquad.plannedInGameSubs!.length &&
    (matchSquad.manualOverrides || allPeriodsSynced)
  ) {
    return {
      ...matchSquad,
      plannedInGameSubs: validExisting.length > 0 ? validExisting : undefined,
    };
  }

  // Otherwise regenerate fresh planned in-game subs for periods that need reconciliation,
  // while preserving any period that has already had live substitutions executed in subLog.
  const regeneratedAll = buildPlannedInGameSubs(
    matchSquad.lineupsByPeriod || [],
    selectedPlayers,
    players,
    fixture,
    settings,
    fixedMap,
    matchSquad.restedPlayerIds || [],
    departedSet
  );

  const executedPeriods = new Set(
    (fixture.liveMatchState?.subLog || []).map((log) => log.period)
  );

  const finalPlannedSubs: PlannedInGameSub[] = [];

  for (let p = 1; p <= periodCount; p++) {
    if (executedPeriods.has(p)) {
      finalPlannedSubs.push(...validExisting.filter((s) => s.period === p));
    } else {
      finalPlannedSubs.push(...regeneratedAll.filter((s) => s.period === p));
    }
  }

  return {
    ...matchSquad,
    plannedInGameSubs: finalPlannedSubs.length > 0 ? finalPlannedSubs : undefined,
  };
};

/**
 * Dynamic Sub Rebalancer for mid-match injuries and early departures.
 *
 * 1. Takes the fixture's existing MatchSquad and updates departurePeriod:
 *    - If departed player is onPitch, replaces them with replacementPlayerId (if provided).
 *    - Removes departed player from onPitch and active bench.
 * 2. Locks departed player out of all subsequent periods (period > departurePeriod).
 * 3. Re-distributes remaining pitch time across active players in future periods:
 *    - Prioritises players with lowest pitch time / periods played up to that point.
 *    - Avoids consecutive bench stints.
 *    - Maintains FA 50%+ target minutes rule for healthy players where mathematically possible.
 *    - Optimal position placement using Kuhn-Munkres Hungarian matching.
 *
 * @param fixture Current fixture state
 * @param players All squad players
 * @param settings Team settings
 * @param departedPlayerId ID of the player departing mid-match
 * @param departurePeriod 1-indexed period in which departure occurred
 * @param replacementPlayerId Optional ID of bench substitute stepping up onto pitch immediately
 */
export const rebalanceRemainingPeriods = (
  fixture: Fixture,
  players: Player[],
  settings: TeamSettings,
  departedPlayerId: string,
  departurePeriod: number,
  replacementPlayerId?: string
): MatchSquad => {
  if (!fixture.matchSquad) {
    throw new Error('Cannot rebalance a fixture without an existing match squad');
  }

  const pitchCount = fixture.pitchPlayerCount || settings.pitchPlayerCount || 7;
  const periodCount = fixture.matchPeriodCount || settings.matchPeriodCount || 2;
  const formation = findFormation(
    fixture.formation || settings.defaultFormation || '2-3-1',
    pitchCount,
    settings.customFormations || []
  );

  const fixedMap = getFixedPositionsMap(fixture, players);
  const playerMap = new Map(players.map((p) => [p.id, p]));

  // All previously departed player IDs plus this new departedPlayerId
  const allDepartedIds = new Set<string>(
    (fixture.earlyDepartures || []).map((d) => d.playerId).concat(departedPlayerId)
  );

  // Active squad players (excluding departed players)
  const activeSquadIds = fixture.matchSquad.selectedPlayerIds.filter(
    (id) => !allDepartedIds.has(id)
  );
  const activePlayers = activeSquadIds
    .map((id) => playerMap.get(id))
    .filter((p): p is Player => Boolean(p));

  const existingLineups = fixture.matchSquad.lineupsByPeriod;
  const newLineups: PeriodLineup[] = [];

  // 1. Periods before departurePeriod remain completely untouched
  for (let p = 1; p < departurePeriod; p++) {
    const existing = existingLineups.find((l) => l.period === p);
    if (existing) {
      newLineups.push({
        period: p,
        onPitch: [...existing.onPitch],
        subs: [...existing.subs],
      });
    }
  }

  // 2. Handle departurePeriod
  const currentLineup = existingLineups.find((l) => l.period === departurePeriod);
  if (currentLineup) {
    const isDepartedOnPitch = currentLineup.onPitch.some((op) => op.playerId === departedPlayerId);
    let updatedOnPitch = [...currentLineup.onPitch];
    let updatedSubs = currentLineup.subs.filter(
      (subId) => subId !== departedPlayerId && !allDepartedIds.has(subId)
    );

    if (isDepartedOnPitch) {
      const departedIdx = updatedOnPitch.findIndex((op) => op.playerId === departedPlayerId);
      const slotPos = updatedOnPitch[departedIdx].position;

      if (replacementPlayerId && updatedSubs.includes(replacementPlayerId)) {
        // Place replacement on pitch in departed player's position slot
        updatedOnPitch[departedIdx] = {
          playerId: replacementPlayerId,
          position: slotPos,
        };
        // Remove replacement from bench
        updatedSubs = updatedSubs.filter((id) => id !== replacementPlayerId);
      } else {
        // Remove departed player without replacement (play with 1 fewer)
        updatedOnPitch.splice(departedIdx, 1);
      }
    }

    newLineups.push({
      period: departurePeriod,
      onPitch: updatedOnPitch,
      subs: updatedSubs,
    });
  }

  // Track periods played so far across periods 1..departurePeriod for all active players
  const periodDuration = fixture.periodDurationMinutes || settings.periodDurationMinutes || 25;
  const periodsPlayedMap = new Map<string, number>();
  activePlayers.forEach((p) => periodsPlayedMap.set(p.id, 0));
  const playerPositionMinutes = new Map<string, Map<BroadPosition, number>>();

  const recordRebalanceAssignments = (
    entries: { playerId: string; position: string }[],
    mins: number
  ) => {
    if (mins <= 0) return;
    entries.forEach((entry) => {
      const broad = positionToBroad(entry.position);
      let posMap = playerPositionMinutes.get(entry.playerId);
      if (!posMap) {
        posMap = new Map<BroadPosition, number>();
        playerPositionMinutes.set(entry.playerId, posMap);
      }
      posMap.set(broad, (posMap.get(broad) || 0) + mins);
    });
  };

  newLineups.forEach((lineup) => {
    lineup.onPitch.forEach((entry) => {
      if (periodsPlayedMap.has(entry.playerId)) {
        periodsPlayedMap.set(entry.playerId, (periodsPlayedMap.get(entry.playerId) || 0) + 1);
      }
    });
    recordRebalanceAssignments(lineup.onPitch, periodDuration);
  });

  // Track previous period bench IDs to prevent back-to-back benching
  let previousBenchIds: string[] = newLineups[newLineups.length - 1]?.subs || [];

  // 3. Rebalance remaining periods: departurePeriod + 1 to periodCount
  for (let period = departurePeriod + 1; period <= periodCount; period++) {
    const onPitchAssignments: { playerId: string; position: string }[] = [];
    const assignedSlotCodes = new Set<string>();

    // A. Fixed players still active
    const fixedActivePlayers = activePlayers.filter((p) => fixedMap.has(p.id));
    fixedActivePlayers.forEach((fixedPlayer) => {
      const wantedPos = fixedMap.get(fixedPlayer.id)!;
      let matchedSlot = formation.slots.find(
        (s) => !assignedSlotCodes.has(s.code) && s.code.toUpperCase() === wantedPos.toUpperCase()
      );
      if (!matchedSlot) {
        matchedSlot = formation.slots.find(
          (s) => !assignedSlotCodes.has(s.code) && s.category === positionToBroad(wantedPos)
        );
      }
      if (!matchedSlot) {
        matchedSlot = formation.slots.find((s) => !assignedSlotCodes.has(s.code));
      }

      if (matchedSlot) {
        assignedSlotCodes.add(matchedSlot.code);
        onPitchAssignments.push({
          playerId: fixedPlayer.id,
          position: matchedSlot.code,
        });
      }
    });

    // B. Goalkeeper assignment (if not occupied by fixed player)
    const hasFixedGk = onPitchAssignments.some(
      (item) => positionToBroad(item.position) === 'Goalkeeper'
    );

    const nonFixedActive = activePlayers.filter((p) => !fixedMap.has(p.id));

    if (!hasFixedGk) {
      const nonFixedGkList = nonFixedActive.filter((p) =>
        p.preferredPositions.includes('Goalkeeper')
      );

      let periodGk: Player | undefined;
      if (nonFixedGkList.length === 1) {
        periodGk = nonFixedGkList[0];
      } else if (nonFixedGkList.length > 1) {
        // Rotate between multiple GKs, prioritizing whoever played fewer periods
        periodGk = [...nonFixedGkList].sort((a, b) => {
          const aCount = periodsPlayedMap.get(a.id) || 0;
          const bCount = periodsPlayedMap.get(b.id) || 0;
          return aCount - bCount;
        })[0];
      } else if (nonFixedActive.length > 0 && formation.slots.some((s) => s.category === 'Goalkeeper')) {
        // Sort nonFixed by lowest periods played
        periodGk = [...nonFixedActive].sort(
          (a, b) => (periodsPlayedMap.get(a.id) || 0) - (periodsPlayedMap.get(b.id) || 0)
        )[0];
      }

      if (periodGk && !onPitchAssignments.some((a) => a.playerId === periodGk!.id)) {
        const gkSlot =
          formation.slots.find(
            (s) => !assignedSlotCodes.has(s.code) && s.category === 'Goalkeeper'
          ) || formation.slots.find((s) => !assignedSlotCodes.has(s.code));

        if (gkSlot) {
          assignedSlotCodes.add(gkSlot.code);
          onPitchAssignments.push({
            playerId: periodGk.id,
            position: gkSlot.code,
          });
        }
      }
    }

    // C. Non-fixed outfield rotation
    const unassignedFormationSlots = formation.slots.filter(
      (s) => !assignedSlotCodes.has(s.code)
    );
    // Number of available pitch slots (capped by remaining available players)
    const availableCandidates = nonFixedActive.filter(
      (p) => !onPitchAssignments.some((a) => a.playerId === p.id)
    );
    const slotsNeeded = Math.min(unassignedFormationSlots.length, availableCandidates.length);

    // Dynamic Sub Rebalancer Priority Sorting:
    // 1. Players benched in previous period (avoid consecutive bench stints)
    // 2. Players with fewest periods played so far (CRITICAL: lifts players with lowest pitch time to protect FA 50%+)
    // 3. Tie-breaker: lowest historical season minutes played
    availableCandidates.sort((a, b) => {
      const aWasBenched = previousBenchIds.includes(a.id) ? 1 : 0;
      const bWasBenched = previousBenchIds.includes(b.id) ? 1 : 0;
      if (aWasBenched !== bWasBenched) {
        return bWasBenched - aWasBenched; // benched previously gets priority
      }

      const aPlayed = periodsPlayedMap.get(a.id) || 0;
      const bPlayed = periodsPlayedMap.get(b.id) || 0;
      if (aPlayed !== bPlayed) {
        return aPlayed - bPlayed; // lower pitch time gets priority!
      }

      return a.totalMinutesPlayed - b.totalMinutesPlayed;
    });

    const selectedOutfield = availableCandidates.slice(0, slotsNeeded);
    const benchPlayers = availableCandidates.slice(slotsNeeded);
    previousBenchIds = benchPlayers.map((p) => p.id);

    // Solve Maximum Weight Bipartite Matching for tactical position happiness
    const targetSlots = unassignedFormationSlots.slice(0, slotsNeeded);
    const weights: number[][] = selectedOutfield.map((player) =>
      targetSlots.map((slot) =>
        getPositionPreferenceScore(
          player,
          slot.category,
          slot.code,
          playerPositionMinutes.get(player.id),
          periodDuration
        )
      )
    );

    const slotAssignments = maxWeightBipartiteMatching(weights);
    const assignedIndices = new Set<number>();
    const unassignedPlayers: Player[] = [];

    selectedOutfield.forEach((player, pIdx) => {
      const slotIdx = slotAssignments[pIdx];
      if (
        slotIdx !== undefined &&
        slotIdx >= 0 &&
        slotIdx < slotsNeeded &&
        !assignedIndices.has(slotIdx)
      ) {
        assignedIndices.add(slotIdx);
        onPitchAssignments.push({
          playerId: player.id,
          position: targetSlots[slotIdx].code,
        });
      } else {
        unassignedPlayers.push(player);
      }
    });

    targetSlots.forEach((slot, sIdx) => {
      if (!assignedIndices.has(sIdx) && unassignedPlayers.length > 0) {
        const player = unassignedPlayers.shift()!;
        assignedIndices.add(sIdx);
        onPitchAssignments.push({
          playerId: player.id,
          position: slot.code,
        });
      }
    });

    // Update periods played counter
    onPitchAssignments.forEach((item) => {
      periodsPlayedMap.set(item.playerId, (periodsPlayedMap.get(item.playerId) || 0) + 1);
    });
    recordRebalanceAssignments(onPitchAssignments, periodDuration);

    newLineups.push({
      period,
      onPitch: onPitchAssignments,
      subs: benchPlayers.map((p) => p.id),
    });
  }

  // Reconcile plannedInGameSubs so departed or rested players are never kept in scheduled rolling subs
  let updatedPlannedSubs = fixture.matchSquad.plannedInGameSubs;
  if (updatedPlannedSubs && updatedPlannedSubs.length > 0) {
    const priorSubs = filterActivePlannedInGameSubs(fixture.matchSquad).filter(
      (s) => s.period < departurePeriod && !allDepartedIds.has(s.playerOutId) && !allDepartedIds.has(s.playerInId)
    );
    const regeneratedSubs = buildPlannedInGameSubs(
      newLineups,
      activePlayers,
      players,
      fixture,
      settings,
      fixedMap,
      fixture.matchSquad.restedPlayerIds || [],
      allDepartedIds
    ).filter((s) => s.period >= departurePeriod);
    const combined = [...priorSubs, ...regeneratedSubs];
    updatedPlannedSubs = combined.length > 0 ? combined : undefined;
  }

  return {
    ...fixture.matchSquad,
    manualOverrides: true,
    lineupsByPeriod: newLineups,
    plannedInGameSubs: updatedPlannedSubs,
  };
};

/**
 * Generates Sideline Suggested Substitutions based on configurable interval (e.g. every 10 mins).
 * Returns multiple strategic options taking into account players' positional preferences.
 */
export interface InMatchTracker {
  playerId: string;
  player: Player;
  minutesThisMatch: number;
  timesSubbedOn: number;
  timesSubbedOff?: number;
  hasPlayedThisMatch: boolean;
  hasBeenSubThisMatch?: boolean;
  isOnPitch: boolean;
  currentPosition?: string;
  stintMinutes: number;
  minutesByPosition?: Partial<Record<BroadPosition, number>>;
}

export interface OutgoingPitchMatch {
  outgoing: InMatchTracker;
  targetPos: string;
  targetCategory: BroadPosition;
  preferenceRank: number; // 0 = primary, 1 = 2nd, 2 = 3rd, etc., -1 = unranked fallback
}

/**
 * Finds the best on-pitch outfield player to rotate off for an incoming bench player,
 * evaluating the incoming player's positional preferences & target percentage splits
 * (with dynamic deficit boost when in-match positional minutes are supplied),
 * while never rotating off players who are locked/fixed in position all match.
 * When `ensureEveryoneSubbedOnce` is true, strictly prioritises on-pitch players who have NOT
 * spent any time on the bench yet this match (`!t.hasBeenSubThisMatch`) before rotating anyone off twice.
 */
export const findBestOutgoingPitchPlayer = (
  incomingPlayer: Player,
  onPitchOutfield: InMatchTracker[],
  fixedPlayerIds: Set<string> = new Set(),
  ensureEveryoneSubbedOnce: boolean = false,
  incomingPositionMinutes?: Map<BroadPosition, number> | Partial<Record<BroadPosition, number>>,
  nextStintMinutes: number = 10
): OutgoingPitchMatch | null => {
  const baseAvailableOutfield = onPitchOutfield.filter((t) => !fixedPlayerIds.has(t.playerId));
  if (baseAvailableOutfield.length === 0) return null;

  const unbenchedOutfield = ensureEveryoneSubbedOnce
    ? baseAvailableOutfield.filter((t) => !t.hasBeenSubThisMatch)
    : [];
  const availableOutfield =
    unbenchedOutfield.length > 0 ? unbenchedOutfield : baseAvailableOutfield;

  const sortOutgoingCandidates = (a: InMatchTracker, b: InMatchTracker): number => {
    const aOff = a.timesSubbedOff ?? 0;
    const bOff = b.timesSubbedOff ?? 0;
    if (ensureEveryoneSubbedOnce && aOff !== bOff) {
      return aOff - bOff;
    }
    if (a.minutesThisMatch !== b.minutesThisMatch) {
      return b.minutesThisMatch - a.minutesThisMatch;
    }
    if ((a.player.totalMinutesPlayed || 0) !== (b.player.totalMinutesPlayed || 0)) {
      return (b.player.totalMinutesPlayed || 0) - (a.player.totalMinutesPlayed || 0);
    }
    return b.stintMinutes - a.stintMinutes;
  };

  // 1. Order preferred outfield positions dynamically using positionPercentages & in-match positional minutes
  const rankedBroadPositions = incomingPlayer.preferredPositions
    .map((broad, rank) => ({
      broad,
      rank,
      score:
        broad === 'Goalkeeper'
          ? -1
          : getPositionPreferenceScore(
              incomingPlayer,
              broad,
              undefined,
              incomingPositionMinutes,
              nextStintMinutes
            ),
    }))
    .filter((item) => item.broad !== 'Goalkeeper')
    .sort((a, b) => b.score - a.score || a.rank - b.rank);

  for (const { broad: preferredBroad, rank } of rankedBroadPositions) {
    // Find on-pitch players whose current position matches this preference
    const candidates = availableOutfield.filter((t) =>
      positionToBroad(t.currentPosition || '') === preferredBroad
    );

    if (candidates.length > 0) {
      candidates.sort(sortOutgoingCandidates);

      const chosen = candidates[0];
      const targetPos = chosen.currentPosition || 'MID';
      return {
        outgoing: chosen,
        targetPos,
        targetCategory: preferredBroad,
        preferenceRank: rank,
      };
    }
  }

  // 2. If incoming player has specificPositions, check if any match
  if (incomingPlayer.specificPositions && incomingPlayer.specificPositions.length > 0) {
    for (const spec of incomingPlayer.specificPositions) {
      const specBroad = positionToBroad(spec);
      if (specBroad === 'Goalkeeper') continue;

      const candidates = availableOutfield.filter((t) =>
        positionToBroad(t.currentPosition || '') === specBroad
      );
      if (candidates.length > 0) {
        candidates.sort(sortOutgoingCandidates);
        const chosen = candidates[0];
        return {
          outgoing: chosen,
          targetPos: chosen.currentPosition || 'MID',
          targetCategory: specBroad,
          preferenceRank: 99,
        };
      }
    }
  }

  // 3. Pure goalkeeper check: pure GK should NEVER sub into outfield
  const isPureGk =
    incomingPlayer.preferredPositions.length === 1 &&
    incomingPlayer.preferredPositions[0] === 'Goalkeeper';
  if (isPureGk) {
    return null;
  }

  // 4. Fallback: only if incoming player can play outfield positions
  const sorted = [...availableOutfield].sort(sortOutgoingCandidates);
  const chosen = sorted[0];
  const targetPos = chosen.currentPosition || 'MID';
  return {
    outgoing: chosen,
    targetPos,
    targetCategory: positionToBroad(targetPos),
    preferenceRank: -1,
  };
};

/**
 * Generates Sideline Suggested Substitutions based on configurable interval (e.g. every 10 mins).
 * Returns multiple strategic options taking into account:
 * 1. Spreading out in-game pitch minutes fairly across all squad members
 * 2. Strictly prioritising players who have NOT been subbed on yet in the game
 * 3. Optional `subsPerWindow` ('auto' | 'all_bench' | number) and `ensureEveryoneSubbedOnce` rules
 * 4. Balancing historical season minutes for tie-breaking
 * 5. Aligning with player preferred and specific positions
 */
export const generateSuggestedSubstitutions = (
  fixture: Fixture,
  players: Player[],
  settings: TeamSettings,
  intervalMinutes: number = 10,
  options?: SuggestedSubsOptions
): SuggestedSubPlan[] => {
  const periodCount = fixture.matchPeriodCount || settings.matchPeriodCount || 2;
  const duration = fixture.periodDurationMinutes || settings.periodDurationMinutes || 25;
  const squad = fixture.matchSquad;
  const playerMap = new Map(players.map((p) => [p.id, p]));

  if (!squad || !squad.lineupsByPeriod || squad.lineupsByPeriod.length === 0) {
    return [];
  }

  // Identify players fixed in position all match who should not be subbed off
  const fixedMap = getFixedPositionsMap(fixture, players);
  const fixedPlayerIds = new Set(fixedMap.keys());

  const safeInterval = Math.max(3, Math.min(45, intervalMinutes));
  const subsPerWindowOpt: SubsPerWindowOption = options?.subsPerWindow ?? 'auto';
  const ensureEveryoneSubbedOnce = Boolean(options?.ensureEveryoneSubbedOnce);
  const startPeriod = Math.max(1, Math.floor(options?.fromPeriod ?? 1));
  const startMinuteInPeriod = Math.max(0, Math.min(duration - 1, Math.floor(options?.fromMinute ?? 0)));

  const startLineup =
    squad.lineupsByPeriod.find((l) => l.period === startPeriod) || squad.lineupsByPeriod[0];

  const getPeriodSubMinutes = (period: number): number[] => {
    if (period < startPeriod) return [];
    const marks: number[] = [];
    const firstMark = period === startPeriod ? startMinuteInPeriod + safeInterval : safeInterval;
    for (let m = firstMark; m < duration; m += safeInterval) {
      marks.push(m);
    }
    return marks;
  };

  // Calculate total windows per period & across the remaining match
  const windowsPerPeriodCount = (() => {
    let count = 0;
    for (let m = safeInterval; m < duration; m += safeInterval) {
      count += 1;
    }
    return Math.max(1, count);
  })();
  const totalMatchWindows = Math.max(
    1,
    squad.lineupsByPeriod.reduce((sum, l) => sum + getPeriodSubMinutes(l.period).length, 0)
  );

  // Helper to initialise a clean match tracking state for all squad players from startLineup
  const restedSet = new Set(squad.restedPlayerIds || []);
  const departedSet = new Set((fixture.earlyDepartures || []).map((d) => d.playerId));
  const initSquadTracker = (): Map<string, InMatchTracker> => {
    const tracker = new Map<string, InMatchTracker>();
    squad.selectedPlayerIds.forEach((id) => {
      if (restedSet.has(id) || departedSet.has(id)) return;
      const pl = playerMap.get(id) || {
        id,
        teamId: fixture?.teamId || '',
        name: 'Player',
        preferredPositions: ['Midfield'],
        unavailableDates: [],
        matchesPlayed: 0,
        totalMinutesPlayed: 0,
      };
      tracker.set(id, {
        playerId: id,
        player: pl,
        minutesThisMatch: 0,
        timesSubbedOn: 0,
        timesSubbedOff: 0,
        hasPlayedThisMatch: false,
        hasBeenSubThisMatch: false,
        isOnPitch: false,
        stintMinutes: 0,
        minutesByPosition: {},
      });
    });

    // Seed initial positions once from startLineup (Period 1 kick-off or active live period).
    // Subsequent periods carry forward the live pitch/bench state from earlier substitutions.
    const initialLineup = startLineup;
    if (initialLineup) {
      initialLineup.onPitch.forEach((entry) => {
        const t = tracker.get(entry.playerId);
        if (t) {
          t.isOnPitch = true;
          t.currentPosition = entry.position;
          t.hasPlayedThisMatch = true;
          t.hasBeenSubThisMatch = false;
          t.stintMinutes = 0;
        }
      });

      initialLineup.subs.forEach((subId) => {
        const t = tracker.get(subId);
        if (t) {
          t.isOnPitch = false;
          t.currentPosition = undefined;
          t.hasPlayedThisMatch = false;
          t.hasBeenSubThisMatch = true;
          t.stintMinutes = 0;
        }
      });
    }

    return tracker;
  };

  // Count how many rotatable outfield starters begin in startLineup
  const initialRotatableStartersCount = (() => {
    const initialLineup = startLineup;
    if (!initialLineup) return 0;
    return initialLineup.onPitch.filter(
      (entry) =>
        !restedSet.has(entry.playerId) &&
        !departedSet.has(entry.playerId) &&
        !fixedPlayerIds.has(entry.playerId) &&
        entry.position !== 'GK'
    ).length;
  })();

  const resolveWindowSubCount = (
    benchCount: number,
    outfieldCount: number,
    windowsInPeriod: number,
    isSingleRollingStrategy: boolean = false
  ): number => {
    const maxPossible = Math.min(benchCount, outfieldCount);
    if (maxPossible <= 0) return 0;

    if (subsPerWindowOpt === 'all_bench') {
      return maxPossible;
    }
    if (typeof subsPerWindowOpt === 'number' && subsPerWindowOpt >= 1) {
      return Math.min(maxPossible, Math.floor(subsPerWindowOpt));
    }

    // 'auto' mode
    const minNeededForEveryoneOnce = ensureEveryoneSubbedOnce
      ? Math.ceil(initialRotatableStartersCount / totalMatchWindows)
      : 1;

    if (isSingleRollingStrategy) {
      return Math.min(maxPossible, Math.max(1, minNeededForEveryoneOnce));
    }

    const baseAuto = Math.max(1, Math.floor(benchCount / Math.max(1, windowsInPeriod)) || 1);
    return Math.min(maxPossible, Math.max(baseAuto, minNeededForEveryoneOnce));
  };

  const advanceTrackerMinutes = (trackerMap: Map<string, InMatchTracker>, elapsed: number) => {
    if (elapsed <= 0) return;
    trackerMap.forEach((t) => {
      if (t.isOnPitch) {
        t.minutesThisMatch += elapsed;
        t.stintMinutes += elapsed;
        if (t.currentPosition) {
          const broad = positionToBroad(t.currentPosition);
          if (!t.minutesByPosition) t.minutesByPosition = {};
          t.minutesByPosition[broad] = (t.minutesByPosition[broad] || 0) + elapsed;
        }
      }
    });
  };

  // =========================================================================
  // Strategy 1: Maximum Fair Play & Unused Subs Priority
  // =========================================================================
  const fairPlayWindows: SuggestedSubWindow[] = [];
  const tracker1 = initSquadTracker();

  for (let pIdx = 0; pIdx < squad.lineupsByPeriod.length; pIdx++) {
    const lineup = squad.lineupsByPeriod[pIdx];
    const period = lineup.period;
    if (period < startPeriod) continue;
    const periodStartMinute = (period - 1) * duration;

    // Sub interval marks within the period (e.g., at 10m, 20m, or offset from live startMinuteInPeriod)
    const subMinutes = getPeriodSubMinutes(period);

    let lastTickMinute = period === startPeriod ? startMinuteInPeriod : 0;

    subMinutes.forEach((minuteOffset) => {
      const matchClockMinute = periodStartMinute + minuteOffset;
      const elapsedSinceLastTick = minuteOffset - lastTickMinute;
      lastTickMinute = minuteOffset;

      // Advance minutes for all players currently on pitch
      advanceTrackerMinutes(tracker1, elapsedSinceLastTick);

      // Find current bench and outfield pitch players (excluding fixed players from rotation off)
      const benchCandidates: InMatchTracker[] = [];
      const onPitchOutfield: InMatchTracker[] = [];

      tracker1.forEach((t) => {
        if (!t.isOnPitch) {
          if (!fixedPlayerIds.has(t.playerId)) {
            benchCandidates.push(t);
          }
        } else if (t.currentPosition !== 'GK' && !fixedPlayerIds.has(t.playerId)) {
          onPitchOutfield.push(t);
        }
      });

      if (benchCandidates.length === 0 || onPitchOutfield.length === 0) return;

      // Sort bench candidates:
      // 1. Unused players who haven't played AT ALL yet
      // 2. Lowest in-game minutes so far (ensures starters subbed off early rotate back on fairly)
      // 3. Players subbed on fewer times
      // 4. Lowest historical season minutes
      benchCandidates.sort((a, b) => {
        if (a.hasPlayedThisMatch !== b.hasPlayedThisMatch) {
          return a.hasPlayedThisMatch ? 1 : -1;
        }
        if (a.minutesThisMatch !== b.minutesThisMatch) {
          return a.minutesThisMatch - b.minutesThisMatch;
        }
        if (a.timesSubbedOn !== b.timesSubbedOn) {
          return a.timesSubbedOn - b.timesSubbedOn;
        }
        return (a.player.totalMinutesPlayed || 0) - (b.player.totalMinutesPlayed || 0);
      });

      const subChanges: SingleSubChange[] = [];
      const numToSub = resolveWindowSubCount(
        benchCandidates.length,
        onPitchOutfield.length,
        subMinutes.length,
        false
      );

      for (let s = 0; s < numToSub; s++) {
        const incoming = benchCandidates[s];
        if (!incoming) break;

        // Skip pure goalkeepers from outfield rotations
        if (incoming.player.preferredPositions.length === 1 && incoming.player.preferredPositions[0] === 'Goalkeeper') {
          continue;
        }

        // Find best outgoing player among onPitchOutfield matching incoming's preference order & percentage split
        const matchResult = findBestOutgoingPitchPlayer(
          incoming.player,
          onPitchOutfield,
          fixedPlayerIds,
          ensureEveryoneSubbedOnce,
          incoming.minutesByPosition,
          safeInterval
        );
        if (!matchResult) continue;

        const { outgoing, targetPos, targetCategory, preferenceRank } = matchResult;
        const wasFirstRest = ensureEveryoneSubbedOnce && !outgoing.hasBeenSubThisMatch;

        // Remove from available lists for this window
        const outgoingIdx = onPitchOutfield.findIndex((item) => item.playerId === outgoing.playerId);
        if (outgoingIdx !== -1) onPitchOutfield.splice(outgoingIdx, 1);

        const rankLabel =
          preferenceRank === 0
            ? 'Primary preference'
            : preferenceRank === 1
            ? '2nd preference'
            : preferenceRank === 2
            ? '3rd preference'
            : preferenceRank > 0
            ? `${preferenceRank + 1}th preference`
            : 'Tactical rotation';

        const pctSuffix = hasExplicitPositionPercentages(incoming.player)
          ? ` — target ${normalizePositionPercentages(incoming.player.preferredPositions, incoming.player.positionPercentages)[targetCategory] ?? 0}% ${targetCategory}`
          : '';

        let reason = '';
        if (!incoming.hasPlayedThisMatch) {
          reason = `Unused sub: ${incoming.player.name} rotated into ${targetCategory} (${rankLabel}${pctSuffix})`;
        } else if (wasFirstRest) {
          reason = `Everyone rests once: ${outgoing.player.name} (${outgoing.minutesThisMatch}m played) takes 1st bench stint for ${incoming.player.name} into ${targetCategory}${pctSuffix}`;
        } else if (outgoing.minutesThisMatch > incoming.minutesThisMatch) {
          reason = `Game time balance: ${outgoing.player.name} (${outgoing.minutesThisMatch}m played) rotated for ${incoming.player.name} into ${targetCategory} (${rankLabel}${pctSuffix})`;
        } else {
          reason = `Fresh legs rotation: ${incoming.player.name} rotated into ${targetCategory} (${rankLabel}${pctSuffix})`;
        }

        subChanges.push({
          offPlayerId: outgoing.playerId,
          offPlayerName: outgoing.player.name,
          onPlayerId: incoming.playerId,
          onPlayerName: incoming.player.name,
          position: targetPos,
          positionCategory: targetCategory,
          reason,
        });

        // Update tracking state
        outgoing.isOnPitch = false;
        outgoing.currentPosition = undefined;
        outgoing.stintMinutes = 0;
        outgoing.hasBeenSubThisMatch = true;
        outgoing.timesSubbedOff = (outgoing.timesSubbedOff ?? 0) + 1;

        incoming.isOnPitch = true;
        incoming.currentPosition = targetPos;
        incoming.hasPlayedThisMatch = true;
        incoming.timesSubbedOn += 1;
        incoming.stintMinutes = 0;
      }

      if (subChanges.length > 0) {
        fairPlayWindows.push({
          minute: matchClockMinute,
          period,
          subChanges,
          description: `Rotate fresh legs (${safeInterval}m interval mark)`,
        });
      }
    });

    // Advance remaining minutes in the period
    const remainingPeriodMinutes = duration - lastTickMinute;
    advanceTrackerMinutes(tracker1, remainingPeriodMinutes);
  }

  // =========================================================================
  // Strategy 2: Positional Match & Tactical Shape Preservation
  // =========================================================================
  const positionalWindows: SuggestedSubWindow[] = [];
  const tracker2 = initSquadTracker();

  for (let pIdx = 0; pIdx < squad.lineupsByPeriod.length; pIdx++) {
    const lineup = squad.lineupsByPeriod[pIdx];
    const period = lineup.period;
    if (period < startPeriod) continue;
    const periodStartMinute = (period - 1) * duration;

    const subMinutes = getPeriodSubMinutes(period);

    let lastTickMinute = period === startPeriod ? startMinuteInPeriod : 0;

    subMinutes.forEach((minuteOffset) => {
      const matchClockMinute = periodStartMinute + minuteOffset;
      const elapsedSinceLastTick = minuteOffset - lastTickMinute;
      lastTickMinute = minuteOffset;

      // Advance minutes for all players currently on pitch
      advanceTrackerMinutes(tracker2, elapsedSinceLastTick);

      const subChanges: SingleSubChange[] = [];

      const bench = Array.from(tracker2.values()).filter(
        (t) => !t.isOnPitch && !fixedPlayerIds.has(t.playerId)
      );
      const onPitch = Array.from(tracker2.values()).filter(
        (t) => t.isOnPitch && t.currentPosition !== 'GK' && !fixedPlayerIds.has(t.playerId)
      );

      if (bench.length === 0 || onPitch.length === 0) return;

      // Prioritise bench players by unplayed first, then lowest match minutes, then fewest timesSubbedOn
      bench.sort((a, b) => {
        if (a.hasPlayedThisMatch !== b.hasPlayedThisMatch) return a.hasPlayedThisMatch ? 1 : -1;
        if (a.minutesThisMatch !== b.minutesThisMatch) return a.minutesThisMatch - b.minutesThisMatch;
        if (a.timesSubbedOn !== b.timesSubbedOn) return a.timesSubbedOn - b.timesSubbedOn;
        return (a.player.totalMinutesPlayed || 0) - (b.player.totalMinutesPlayed || 0);
      });

      const maxSwaps = resolveWindowSubCount(
        bench.length,
        onPitch.length,
        subMinutes.length,
        false
      );

      for (const inc of bench) {
        if (subChanges.length >= maxSwaps) break;
        if (subChanges.some((c) => c.onPlayerId === inc.playerId)) continue;
        // Skip pure goalkeepers from outfield rotations
        if (inc.player.preferredPositions.length === 1 && inc.player.preferredPositions[0] === 'Goalkeeper') continue;

        const remainingOnPitch = onPitch.filter(
          (out) => out.isOnPitch && !subChanges.some((c) => c.offPlayerId === out.playerId)
        );
        const unbenchedPool = ensureEveryoneSubbedOnce
          ? remainingOnPitch.filter((out) => !out.hasBeenSubThisMatch)
          : [];
        const candidatePool = unbenchedPool.length > 0 ? unbenchedPool : remainingOnPitch;

        let matched = false;
        // Order preferences dynamically using positionPercentages & accumulated positional minutes
        const dynamicPrefs = inc.player.preferredPositions
          .map((broad, rank) => ({
            broad,
            rank,
            score:
              broad === 'Goalkeeper'
                ? -1
                : getPositionPreferenceScore(
                    inc.player,
                    broad,
                    undefined,
                    inc.minutesByPosition,
                    safeInterval
                  ),
          }))
          .filter((item) => item.broad !== 'Goalkeeper')
          .sort((a, b) => b.score - a.score || a.rank - b.rank);

        for (const { broad, rank } of dynamicPrefs) {
          const matchingOutfield = candidatePool.filter(
            (out) => positionToBroad(out.currentPosition || '') === broad
          );

          if (matchingOutfield.length > 0) {
            matchingOutfield.sort((a, b) => {
              const aOff = a.timesSubbedOff ?? 0;
              const bOff = b.timesSubbedOff ?? 0;
              if (ensureEveryoneSubbedOnce && aOff !== bOff) {
                return aOff - bOff;
              }
              if (b.minutesThisMatch !== a.minutesThisMatch) return b.minutesThisMatch - a.minutesThisMatch;
              return b.stintMinutes - a.stintMinutes;
            });
            const out = matchingOutfield[0];
            const pos = out.currentPosition || 'MID';

            const rankDesc = rank === 0 ? 'Primary' : rank === 1 ? '2nd preference' : `${rank + 1}th preference`;

            subChanges.push({
              offPlayerId: out.playerId,
              offPlayerName: out.player.name,
              onPlayerId: inc.playerId,
              onPlayerName: inc.player.name,
              position: pos,
              positionCategory: broad,
              reason: `Like-for-like ${broad} rotation (${rankDesc}, ${out.minutesThisMatch}m played)`,
            });

            out.isOnPitch = false;
            out.currentPosition = undefined;
            out.stintMinutes = 0;
            out.hasBeenSubThisMatch = true;
            out.timesSubbedOff = (out.timesSubbedOff ?? 0) + 1;

            inc.isOnPitch = true;
            inc.currentPosition = pos;
            inc.hasPlayedThisMatch = true;
            inc.timesSubbedOn += 1;
            inc.stintMinutes = 0;
            matched = true;
            break;
          }
        }

        // If ensureEveryoneSubbedOnce is active and no exact broad category matched in unbenchedPool,
        // fallback to rotating the unbenched starter so everyone still gets their rest stint.
        if (!matched && ensureEveryoneSubbedOnce && candidatePool.length > 0) {
          const fallbackMatch = findBestOutgoingPitchPlayer(
            inc.player,
            candidatePool,
            fixedPlayerIds,
            true,
            inc.minutesByPosition,
            safeInterval
          );
          if (fallbackMatch) {
            const { outgoing: out, targetPos, targetCategory } = fallbackMatch;
            subChanges.push({
              offPlayerId: out.playerId,
              offPlayerName: out.player.name,
              onPlayerId: inc.playerId,
              onPlayerName: inc.player.name,
              position: targetPos,
              positionCategory: targetCategory,
              reason: `Everyone rests once: ${out.player.name} (${out.minutesThisMatch}m played) rotated for ${inc.player.name} (${targetCategory})`,
            });

            out.isOnPitch = false;
            out.currentPosition = undefined;
            out.stintMinutes = 0;
            out.hasBeenSubThisMatch = true;
            out.timesSubbedOff = (out.timesSubbedOff ?? 0) + 1;

            inc.isOnPitch = true;
            inc.currentPosition = targetPos;
            inc.hasPlayedThisMatch = true;
            inc.timesSubbedOn += 1;
            inc.stintMinutes = 0;
          }
        }
      }

      if (subChanges.length > 0) {
        positionalWindows.push({
          minute: matchClockMinute,
          period,
          subChanges,
          description: `Like-for-like positional rotation at ${matchClockMinute}'`,
        });
      }
    });

    // Advance remaining minutes in the period
    const remainingPeriodMinutes = duration - lastTickMinute;
    advanceTrackerMinutes(tracker2, remainingPeriodMinutes);
  }

  // =========================================================================
  // Strategy 3: Smooth Rolling Sub (1 swap per window by default, or subsPerWindow)
  // =========================================================================
  const rollingWindows: SuggestedSubWindow[] = [];
  const tracker3 = initSquadTracker();

  for (let pIdx = 0; pIdx < squad.lineupsByPeriod.length; pIdx++) {
    const lineup = squad.lineupsByPeriod[pIdx];
    const period = lineup.period;
    if (period < startPeriod) continue;
    const periodStartMinute = (period - 1) * duration;
    const subMinutes = getPeriodSubMinutes(period);

    let lastTickMinute = period === startPeriod ? startMinuteInPeriod : 0;

    for (const m of subMinutes) {
      const matchClockMinute = periodStartMinute + m;
      const elapsedSinceLastTick = m - lastTickMinute;
      lastTickMinute = m;

      // Advance minutes for all players currently on pitch
      advanceTrackerMinutes(tracker3, elapsedSinceLastTick);

      const initialBench = Array.from(tracker3.values()).filter(
        (t) => !t.isOnPitch && !fixedPlayerIds.has(t.playerId)
      );
      const initialOnPitch = Array.from(tracker3.values()).filter(
        (t) => t.isOnPitch && t.currentPosition !== 'GK' && !fixedPlayerIds.has(t.playerId)
      );

      if (initialBench.length === 0 || initialOnPitch.length === 0) break;

      const windowSubCount = resolveWindowSubCount(
        initialBench.length,
        initialOnPitch.length,
        windowsPerPeriodCount,
        true
      );

      const windowChanges: SingleSubChange[] = [];

      for (let swapIdx = 0; swapIdx < windowSubCount; swapIdx++) {
        const bench = Array.from(tracker3.values()).filter(
          (t) =>
            !t.isOnPitch &&
            !fixedPlayerIds.has(t.playerId) &&
            !windowChanges.some((c) => c.onPlayerId === t.playerId || c.offPlayerId === t.playerId)
        );
        const onPitch = Array.from(tracker3.values()).filter(
          (t) =>
            t.isOnPitch &&
            t.currentPosition !== 'GK' &&
            !fixedPlayerIds.has(t.playerId) &&
            !windowChanges.some((c) => c.offPlayerId === t.playerId || c.onPlayerId === t.playerId)
        );

        if (bench.length === 0 || onPitch.length === 0) break;

        bench.sort((a, b) => {
          if (a.hasPlayedThisMatch !== b.hasPlayedThisMatch) return a.hasPlayedThisMatch ? 1 : -1;
          if (a.minutesThisMatch !== b.minutesThisMatch) return a.minutesThisMatch - b.minutesThisMatch;
          if (a.timesSubbedOn !== b.timesSubbedOn) return a.timesSubbedOn - b.timesSubbedOn;
          return (a.player.totalMinutesPlayed || 0) - (b.player.totalMinutesPlayed || 0);
        });

        let bestPair: {
          inc: InMatchTracker;
          outgoingMatch: OutgoingPitchMatch;
          score: number;
        } | null = null;

        for (const inc of bench) {
          if (inc.player.preferredPositions.length === 1 && inc.player.preferredPositions[0] === 'Goalkeeper') continue;
          const match = findBestOutgoingPitchPlayer(
            inc.player,
            onPitch,
            fixedPlayerIds,
            ensureEveryoneSubbedOnce,
            inc.minutesByPosition,
            safeInterval
          );
          if (!match) continue;

          // Prioritize unplayed bench players, positional percentage/deficit fit, and minutes difference
          let score = (match.outgoing.minutesThisMatch - inc.minutesThisMatch) * 10;
          if (!inc.hasPlayedThisMatch) score += 500;
          if (ensureEveryoneSubbedOnce && !match.outgoing.hasBeenSubThisMatch) score += 400;
          score +=
            getPositionPreferenceScore(
              inc.player,
              match.targetCategory,
              match.targetPos,
              inc.minutesByPosition,
              safeInterval
            ) * 3;

          if (!bestPair || score > (bestPair as { score: number }).score) {
            bestPair = { inc, outgoingMatch: match, score };
          }
        }

        if (!bestPair) break;

        const { inc, outgoingMatch } = bestPair;
        const { outgoing: out, targetPos, targetCategory, preferenceRank } = outgoingMatch;

        const rankLabel =
          preferenceRank === 0
            ? 'Primary preference'
            : preferenceRank === 1
            ? '2nd preference'
            : preferenceRank === 2
            ? '3rd preference'
            : preferenceRank > 0
            ? `${preferenceRank + 1}th preference`
            : 'Tactical rotation';

        windowChanges.push({
          offPlayerId: out.playerId,
          offPlayerName: out.player.name,
          onPlayerId: inc.playerId,
          onPlayerName: inc.player.name,
          position: targetPos,
          positionCategory: targetCategory,
          reason: !inc.hasPlayedThisMatch
            ? `Unused sub priority: ${inc.player.name} rotated into ${targetCategory} (${rankLabel})`
            : `Rolling rotation: ${out.player.name} (${out.minutesThisMatch}m played) rested for ${inc.player.name} into ${targetCategory} (${rankLabel})`,
        });

        out.isOnPitch = false;
        out.currentPosition = undefined;
        out.stintMinutes = 0;
        out.hasBeenSubThisMatch = true;
        out.timesSubbedOff = (out.timesSubbedOff ?? 0) + 1;

        inc.isOnPitch = true;
        inc.currentPosition = targetPos;
        inc.hasPlayedThisMatch = true;
        inc.timesSubbedOn += 1;
        inc.stintMinutes = 0;
      }

      if (windowChanges.length > 0) {
        rollingWindows.push({
          minute: matchClockMinute,
          period,
          subChanges: windowChanges,
          description:
            windowChanges.length === 1
              ? `Single rolling sub at ${matchClockMinute}'`
              : `${windowChanges.length} rolling subs at ${matchClockMinute}'`,
        });
      }
    }

    // Advance remaining minutes in the period
    const remainingPeriodMinutes = duration - lastTickMinute;
    advanceTrackerMinutes(tracker3, remainingPeriodMinutes);
  }

  return [
    {
      intervalMinutes: safeInterval,
      strategyName: `Equal Game Time & Unused Subs (Every ${safeInterval}m)`,
      strategyDescription: `Prioritises unused substitutes, balances in-game and historical season minutes, and maintains positional balance.`,
      windows: fairPlayWindows,
    },
    {
      intervalMinutes: safeInterval,
      strategyName: `Positional Match (Every ${safeInterval}m)`,
      strategyDescription: `Swaps substitutes into their preferred position categories (Defence for Defence, Midfield for Midfield) ensuring balanced roles.`,
      windows: positionalWindows,
    },
    {
      intervalMinutes: safeInterval,
      strategyName: `Rolling Single Sub (Every ${safeInterval}m)`,
      strategyDescription: `Smoothly rotates one substitute at a time to maintain match continuity and team cohesion on the pitch.`,
      windows: rollingWindows,
    },
  ];
};

/**
 * Formats matchday squad into WhatsApp-ready team sheet
 */
export const generateWhatsAppAnnouncement = (
  fixture: Fixture,
  players: Player[],
  settings: TeamSettings
): string => {
  const squad = fixture.matchSquad;
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const fixedMap = getFixedPositionsMap(fixture, players);

  const dateObj = new Date(fixture.date);
  const formattedDate = dateObj.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const periodCount = fixture.matchPeriodCount || settings.matchPeriodCount || 2;
  const duration = fixture.periodDurationMinutes || settings.periodDurationMinutes || 25;
  const pitchCount = fixture.pitchPlayerCount || settings.pitchPlayerCount || 7;

  const periodLabel =
    periodCount === 1
      ? `Whole Match (${duration} mins continuous)`
      : periodCount === 2
      ? `2 Halves × ${duration} mins`
      : `${periodCount} Periods × ${duration} mins`;

  const sortFn = (a: Player, b: Player) => {
    const numA = a.squadNumber ?? 9999;
    const numB = b.squadNumber ?? 9999;
    if (numA !== numB) return numA - numB;
    return a.name.localeCompare(b.name);
  };

  const selectedNames = (squad?.selectedPlayerIds || [])
    .map((id) => playerMap.get(id))
    .filter((p): p is Player => Boolean(p))
    .sort(sortFn)
    .map((p) => {
      const numStr = p.squadNumber ? `#${p.squadNumber} ` : '';
      const posStr = p.preferredPositions.length > 0 ? ` (${p.preferredPositions[0]})` : '';
      const fixedStr = fixedMap.has(p.id) ? ` 🔒 [Fixed ${fixedMap.get(p.id)}]` : '';
      return `• ${numStr}${p.name}${posStr}${fixedStr}`;
    })
    .join('\n');

  const restedNames = (squad?.restedPlayerIds || [])
    .map((id) => playerMap.get(id))
    .filter((p): p is Player => Boolean(p))
    .sort(sortFn)
    .map((p) => `• ${p.squadNumber ? `#${p.squadNumber} ` : ''}${p.name}`)
    .join('\n');

  const captainPlayer = fixture.captainId ? playerMap.get(fixture.captainId) : null;
  const captainText = captainPlayer
    ? `\n©️ *Matchday Captain:* ${captainPlayer.squadNumber ? `#${captainPlayer.squadNumber} ` : ''}${captainPlayer.name}`
    : '';

  const timeText = fixture.meetTime
    ? `⏰ *Meet Time:* ${fixture.meetTime} (Kick-off: ${fixture.kickOffTime || 'TBC'})`
    : `⏰ *Kick-off:* ${fixture.kickOffTime || 'TBC'}`;

  const groundText = fixture.groundAddress ? `\n🏟️ *Ground Address:* ${fixture.groundAddress}` : '';
  const mapsText = fixture.mapsUrl ? `\n🗺️ *Google Maps Link:* ${fixture.mapsUrl}` : '';

  const isRolling =
    periodCount === 1 ||
    fixture.subTimingMode === 'in_game_rolling' ||
    fixture.preserveLineupAcrossBreaks ||
    settings.subTimingMode === 'in_game_rolling' ||
    settings.preserveLineupAcrossBreaks;

  const activePlannedSubs = filterActivePlannedInGameSubs(squad);

  const plannedSubsText =
    isRolling && activePlannedSubs.length > 0
      ? `\n⏱️ *PLANNED IN-GAME ROLLING SUBS*\n` +
        activePlannedSubs
          .map((s) =>
            periodCount === 1
              ? `• Min ${s.matchMinute}' (~${s.targetMinute}m): ${s.playerInName || 'Sub'} ➔ ${s.playerOutName || 'Player'} (${s.position})`
              : `• Half ${s.period} (~${s.targetMinute}m / Min ${s.matchMinute}): ${s.playerInName || 'Sub'} ➔ ${s.playerOutName || 'Player'} (${s.position})`
          )
          .join('\n') +
        '\n'
      : '';

  return `⚽ *SUBSHUFFLE MATCHDAY ANNOUNCEMENT* ⚽

🆚 *Opponent:* ${fixture.opponent}
📅 *Date:* ${formattedDate}
${timeText}
📍 *Venue:* ${fixture.venue}${groundText}${mapsText}${captainText}
⏱ *Format:* ${pitchCount}-a-side (${periodLabel})

📋 *MATCHDAY SQUAD (${squad?.selectedPlayerIds.length || 0})*
${selectedNames || 'Squad not finalised yet'}
${plannedSubsText}
🔄 *RESTED / ROTATION ROSTER (${squad?.restedPlayerIds.length || 0})*
${restedNames || 'None'}

⚖️ *FAIR PLAY PROMISE:* Every selected player is scheduled for balanced playing time (~${settings.targetGameTimePercent}%+ target).

⚠️ *REMINDERS:*
• Shin pads & water bottles are mandatory
• ${fixture.meetTime ? `Arrive promptly by ${fixture.meetTime}` : 'Arrive 30 minutes before kick-off'}
• Please confirm availability in the group chat!

_Generated by SubShuffle_`;
};

/**
 * Clamps and auto-stops any period timers in `LiveMatchState` that have reached or exceeded
 * their configured period duration (plus optional stoppage time), preventing runaway clocks
 * if a coach leaves a period timer running in the background.
 */
export const clampLiveMatchStateTimers = (
  liveMatchState: LiveMatchState,
  periodDurationMinutes: number = 25,
  nowMs: number = Date.now()
): { state: LiveMatchState; didAutoStop: boolean } => {
  const effectiveDurationMins =
    liveMatchState.periodDurationMinutes || periodDurationMinutes || 25;
  const baseDurationSec = Math.max(60, effectiveDurationMins * 60);
  let didAutoStop = false;

  const clampTimer = (timer: LiveMatchPeriodTimer): LiveMatchPeriodTimer => {
    const maxSec = baseDurationSec + (timer.stoppageSeconds || 0);
    const normalizedAnchor =
      typeof timer.buzzerAnchorSeconds === 'number' && Number.isFinite(timer.buzzerAnchorSeconds)
        ? Math.max(0, Math.min(maxSec, Math.floor(timer.buzzerAnchorSeconds)))
        : undefined;
    const withAnchor = (t: LiveMatchPeriodTimer): LiveMatchPeriodTimer =>
      normalizedAnchor !== undefined ? { ...t, buzzerAnchorSeconds: normalizedAnchor } : t;

    if (timer.isRunning && timer.startedAt) {
      const startedMs = new Date(timer.startedAt).getTime();
      const additional = Number.isFinite(startedMs)
        ? Math.max(0, Math.floor((nowMs - startedMs) / 1000))
        : 0;
      const totalElapsed = (timer.elapsedSeconds || 0) + additional;
      if (totalElapsed >= maxSec) {
        didAutoStop = true;
        return withAnchor({
          ...timer,
          isRunning: false,
          startedAt: undefined,
          elapsedSeconds: maxSec,
        });
      }
      return withAnchor(timer);
    }

    if ((timer.elapsedSeconds || 0) > maxSec) {
      didAutoStop = true;
      return withAnchor({
        ...timer,
        isRunning: false,
        startedAt: undefined,
        elapsedSeconds: maxSec,
      });
    }

    return withAnchor(timer);
  };

  const currentPeriod = liveMatchState.currentPeriod || 1;
  const updatedPeriodTimers: Record<number, LiveMatchPeriodTimer> = {};
  if (liveMatchState.periodTimers) {
    Object.entries(liveMatchState.periodTimers).forEach(([pKey, pTimer]) => {
      updatedPeriodTimers[Number(pKey)] = clampTimer(pTimer);
    });
  }

  const activeTimerSource: LiveMatchPeriodTimer = updatedPeriodTimers[currentPeriod] || clampTimer({
    elapsedSeconds: liveMatchState.elapsedSeconds || 0,
    isRunning: Boolean(liveMatchState.isRunning),
    startedAt: liveMatchState.startedAt,
  });

  updatedPeriodTimers[currentPeriod] = activeTimerSource;

  const sanitizedSubInterval =
    typeof liveMatchState.subIntervalMinutes === 'number' &&
    Number.isFinite(liveMatchState.subIntervalMinutes)
      ? Math.max(3, Math.min(45, Math.round(liveMatchState.subIntervalMinutes)))
      : undefined;

  const clampedState: LiveMatchState = {
    ...liveMatchState,
    isRunning: activeTimerSource.isRunning,
    startedAt: activeTimerSource.startedAt,
    elapsedSeconds: activeTimerSource.elapsedSeconds,
    periodTimers: updatedPeriodTimers,
    ...(sanitizedSubInterval !== undefined ? { subIntervalMinutes: sanitizedSubInterval } : {}),
  };

  return { state: clampedState, didAutoStop };
};

function normalizeDateOnly(dateStr?: string): string {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const match = dateStr.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

export const getServerTodayDateString = (now: Date = new Date()): string =>
  now.toISOString().split('T')[0];

/**
 * Returns true if the fixture's match date is strictly before today (YYYY-MM-DD).
 */
export const isPastFixtureDay = (fixtureDate?: string, todayStr?: string): boolean => {
  const normalized = normalizeDateOnly(fixtureDate);
  if (!normalized) return false;
  const today = normalizeDateOnly(todayStr) || getServerTodayDateString();
  return normalized < today;
};

/**
 * Stops all running timers in a LiveMatchState while preserving accumulated elapsed seconds.
 */
export const stopFixtureLiveTimers = (
  liveMatchState?: LiveMatchState
): LiveMatchState | undefined => {
  if (!liveMatchState) return undefined;

  let updatedTimers: Record<number, LiveMatchPeriodTimer> | undefined = liveMatchState.periodTimers;
  if (liveMatchState.periodTimers) {
    updatedTimers = {};
    Object.entries(liveMatchState.periodTimers).forEach(([k, timer]) => {
      updatedTimers![Number(k)] = {
        ...timer,
        isRunning: false,
        startedAt: undefined,
      };
    });
  }

  return {
    ...liveMatchState,
    isRunning: false,
    startedAt: undefined,
    ...(updatedTimers ? { periodTimers: updatedTimers } : {}),
  };
};

/**
 * Auto-completes a fixture whose match day has passed (`fixture.date < today`) if it was
 * left in `'Upcoming'`, `'In Progress'`, or `isLive: true`.
 */
export const autoCompletePastFixture = (
  fixture: Fixture,
  todayStr?: string
): { fixture: Fixture; didChange: boolean } => {
  if (!isPastFixtureDay(fixture.date, todayStr)) {
    return { fixture, didChange: false };
  }

  const shouldAutoComplete =
    fixture.status === 'Upcoming' ||
    fixture.status === 'In Progress' ||
    fixture.isLive === true;

  if (!shouldAutoComplete) {
    return { fixture, didChange: false };
  }

  const nextStatus: Fixture['status'] =
    fixture.status === 'Upcoming' || fixture.status === 'In Progress'
      ? 'Completed'
      : fixture.status;

  const updated: Fixture = {
    ...fixture,
    status: nextStatus,
    isLive: false,
    ...(fixture.liveMatchState
      ? { liveMatchState: stopFixtureLiveTimers(fixture.liveMatchState) }
      : {}),
  };

  return { fixture: updated, didChange: true };
};

/**
 * Selects the default active fixture deterministically:
 * 1. Explicit selection when `allowExplicitSelection` is true
 * 2. Active live / in-progress fixture on today or future date
 * 3. Chronologically nearest upcoming fixture (date >= today, earliest date + kickOffTime)
 * 4. Chronologically nearest draft fixture (date >= today)
 * 5. Fallback to the most recent past fixture
 */
export const selectNearestActiveFixture = (
  fixtures: Fixture[],
  options?: {
    todayStr?: string;
    preferredFixtureId?: string;
    allowExplicitSelection?: boolean;
  }
): Fixture | null => {
  if (!fixtures || fixtures.length === 0) return null;

  const today = normalizeDateOnly(options?.todayStr) || getServerTodayDateString();
  const preferred = options?.preferredFixtureId
    ? fixtures.find((f) => f.id === options.preferredFixtureId)
    : undefined;

  if (preferred && options?.allowExplicitSelection) {
    return preferred;
  }

  const compareAsc = (a: Fixture, b: Fixture): number => {
    const dA = normalizeDateOnly(a.date) || '9999-12-31';
    const dB = normalizeDateOnly(b.date) || '9999-12-31';
    if (dA !== dB) return dA.localeCompare(dB);
    const kA = (a.kickOffTime || '23:59').trim();
    const kB = (b.kickOffTime || '23:59').trim();
    if (kA !== kB) return kA.localeCompare(kB);
    return (a.id || '').localeCompare(b.id || '');
  };

  const compareDesc = (a: Fixture, b: Fixture): number => {
    const dA = normalizeDateOnly(a.date) || '';
    const dB = normalizeDateOnly(b.date) || '';
    if (dA !== dB) return dB.localeCompare(dA);
    const kA = (a.kickOffTime || '00:00').trim();
    const kB = (b.kickOffTime || '00:00').trim();
    if (kA !== kB) return kB.localeCompare(kA);
    return (a.id || '').localeCompare(b.id || '');
  };

  const nonPast = fixtures.filter((f) => !isPastFixtureDay(f.date, today));

  const liveMatches = nonPast
    .filter((f) => f.status === 'In Progress' || f.isLive === true)
    .sort(compareAsc);
  if (liveMatches.length > 0) {
    if (preferred && liveMatches.some((f) => f.id === preferred.id)) {
      return preferred;
    }
    return liveMatches[0];
  }

  const upcomingMatches = nonPast.filter((f) => f.status === 'Upcoming').sort(compareAsc);
  if (upcomingMatches.length > 0) {
    return upcomingMatches[0];
  }

  const draftMatches = nonPast.filter((f) => f.status === 'Draft').sort(compareAsc);
  if (draftMatches.length > 0) {
    return draftMatches[0];
  }

  if (preferred) {
    return preferred;
  }

  return [...fixtures].sort(compareDesc)[0] || null;
};
