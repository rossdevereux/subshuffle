import { BroadPosition, Player } from '../types';

/**
 * Extracts 1-2 uppercase initials from a player's name.
 */
export function getPlayerInitials(name?: string): string {
  if (!name || !name.trim()) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Consistent sorting: players with squad numbers first (ascending), then alphabetically by name.
 */
export function sortPlayersByNumberAndName(a: Player, b: Player): number {
  if (a.squadNumber !== undefined && b.squadNumber !== undefined) {
    return a.squadNumber - b.squadNumber;
  }
  if (a.squadNumber !== undefined) return -1;
  if (b.squadNumber !== undefined) return 1;
  return a.name.localeCompare(b.name);
}

/**
 * Visual styling theme per broad position category.
 */
export interface PositionStyle {
  bg: string;
  border: string;
  text: string;
  shirt: string;
}

export const POSITION_CATEGORY_STYLES: Record<BroadPosition, PositionStyle> = {
  Goalkeeper: {
    bg: 'bg-amber-500/20',
    border: 'border-amber-500/50',
    text: 'text-amber-300',
    shirt: '#f59e0b',
  },
  Defence: {
    bg: 'bg-sky-500/20',
    border: 'border-sky-500/50',
    text: 'text-sky-300',
    shirt: '#0ea5e9',
  },
  Midfield: {
    bg: 'bg-indigo-500/20',
    border: 'border-indigo-500/50',
    text: 'text-indigo-300',
    shirt: '#6366f1',
  },
  Attack: {
    bg: 'bg-rose-500/20',
    border: 'border-rose-500/50',
    text: 'text-rose-300',
    shirt: '#f43f5e',
  },
};

export function getPositionCategoryStyle(category?: string): PositionStyle {
  if (category && category in POSITION_CATEGORY_STYLES) {
    return POSITION_CATEGORY_STYLES[category as BroadPosition];
  }
  return POSITION_CATEGORY_STYLES.Midfield;
}

export const DEFAULT_POSITION_SPLITS: Record<number, number[]> = {
  1: [100],
  2: [70, 30],
  3: [60, 25, 15],
  4: [50, 25, 15, 10],
};

const VALID_BROAD_POSITIONS: BroadPosition[] = ['Goalkeeper', 'Defence', 'Midfield', 'Attack'];

/**
 * Normalizes positional percentage splits so selected positions have integer values summing strictly to 100.
 */
export function normalizePositionPercentages(
  positions: BroadPosition[],
  raw?: Partial<Record<BroadPosition, number>>
): Partial<Record<BroadPosition, number>> {
  const unique = Array.from(new Set(positions));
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
}

/**
 * Rebalances remaining positions proportionally when one position's percentage changes, keeping total strictly 100.
 */
export function rebalancePositionPercentages(
  positions: BroadPosition[],
  current: Partial<Record<BroadPosition, number>>,
  changedPos: BroadPosition,
  newValue: number
): Partial<Record<BroadPosition, number>> {
  const unique = Array.from(new Set(positions));
  if (unique.length === 0) return {};
  if (unique.length === 1) return { [unique[0]]: 100 };

  const clamped = Math.max(0, Math.min(100, Math.round(newValue)));
  const others = unique.filter((p) => p !== changedPos);
  const remainingTarget = 100 - clamped;

  const result: Partial<Record<BroadPosition, number>> = { [changedPos]: clamped };
  if (others.length === 0) return { [changedPos]: 100 };

  if (remainingTarget === 0) {
    others.forEach((p) => {
      result[p] = 0;
    });
    return result;
  }

  const normalizedCurrent = normalizePositionPercentages(unique, current);
  const otherValues = others.map((p) => Math.max(0, normalizedCurrent[p] ?? 0));
  const otherSum = otherValues.reduce((acc, v) => acc + v, 0);

  if (otherSum <= 0) {
    const base = Math.floor(remainingTarget / others.length);
    let rem = remainingTarget - base * others.length;
    others.forEach((p) => {
      const extra = rem > 0 ? 1 : 0;
      if (rem > 0) rem -= 1;
      result[p] = base + extra;
    });
    return result;
  }

  const scaled = otherValues.map((v) => (v / otherSum) * remainingTarget);
  const floored = scaled.map((v) => Math.floor(v));
  const rem = remainingTarget - floored.reduce((acc, v) => acc + v, 0);

  const remainders = scaled
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < rem; i++) {
    floored[remainders[i % remainders.length].idx] += 1;
  }

  others.forEach((p, idx) => {
    result[p] = floored[idx];
  });
  return result;
}

/**
 * Stably sorts positions by descending percentage weight.
 */
export function sortPositionsByPercentage(
  positions: BroadPosition[],
  percentages?: Partial<Record<BroadPosition, number>>
): BroadPosition[] {
  const unique = Array.from(new Set(positions));
  if (!percentages || unique.length <= 1) return unique;
  return unique
    .map((pos, idx) => ({ pos, idx, pct: percentages[pos] ?? 0 }))
    .sort((a, b) => b.pct - a.pct || a.idx - b.idx)
    .map((item) => item.pos);
}

/**
 * Adds a position and scales existing percentages cleanly so the total sums to 100.
 */
export function addPositionWithPercentages(
  positions: BroadPosition[],
  current: Partial<Record<BroadPosition, number>>,
  addedPos: BroadPosition
): { positions: BroadPosition[]; percentages: Partial<Record<BroadPosition, number>> } {
  if (positions.includes(addedPos)) {
    return {
      positions,
      percentages: normalizePositionPercentages(positions, current),
    };
  }

  const nextPositions = [...positions, addedPos];
  const shareByCount: Record<number, number> = { 2: 30, 3: 15, 4: 10 };
  const addedShare = shareByCount[nextPositions.length] ?? Math.round(100 / nextPositions.length);
  const rebalanced = rebalancePositionPercentages(nextPositions, current, addedPos, addedShare);
  return {
    positions: sortPositionsByPercentage(nextPositions, rebalanced),
    percentages: rebalanced,
  };
}

/**
 * Removes a position and normalizes remaining percentages cleanly to 100.
 */
export function removePositionWithPercentages(
  positions: BroadPosition[],
  current: Partial<Record<BroadPosition, number>>,
  removedPos: BroadPosition
): { positions: BroadPosition[]; percentages: Partial<Record<BroadPosition, number>> } {
  const remaining = positions.filter((p) => p !== removedPos);
  if (remaining.length === 0) {
    return { positions, percentages: normalizePositionPercentages(positions, current) };
  }
  const normalized = normalizePositionPercentages(remaining, current);
  return {
    positions: sortPositionsByPercentage(remaining, normalized),
    percentages: normalized,
  };
}

/**
 * Formats position percentages for CSV export (semicolon-separated so CSV commas are never split).
 */
export function formatPositionPercentagesCsv(
  positions: BroadPosition[],
  percentages?: Partial<Record<BroadPosition, number>>
): string {
  if (!positions || positions.length === 0) return '';
  if (!percentages && positions.length <= 1) return '';
  const hasAnyPct =
    percentages &&
    positions.some((pos) => typeof percentages[pos] === 'number' && Number.isFinite(percentages[pos]!));
  if (!hasAnyPct && positions.length <= 1) return '';
  const normalized = normalizePositionPercentages(positions, percentages);
  return positions
    .filter((pos) => typeof normalized[pos] === 'number')
    .map((pos) => `${pos}:${normalized[pos]}`)
    .join(';');
}

/**
 * Parses position percentages from CSV formats like "Defence:80;Midfield:20", "Defence 80%;Midfield 20%", or "Defence=80|Midfield=20".
 */
export function parsePositionPercentagesCsv(
  raw: string,
  validPositions?: BroadPosition[]
): Partial<Record<BroadPosition, number>> | undefined {
  if (!raw || !raw.trim()) return undefined;
  const tokens = raw
    .split(/[;,|]/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return undefined;

  const allowed = validPositions && validPositions.length > 0 ? validPositions : VALID_BROAD_POSITIONS;
  const parsed: Partial<Record<BroadPosition, number>> = {};
  let foundAny = false;

  for (const token of tokens) {
    const match = token.match(/^([A-Za-z]+)\s*[:=\s]\s*(\d+(?:\.\d+)?)\s*%?$/);
    if (!match) continue;
    const rawPos = match[1].toLowerCase();
    const num = Number(match[2]);
    if (!Number.isFinite(num) || num < 0) continue;

    const matchedPos = allowed.find((b) => b.toLowerCase() === rawPos);
    if (matchedPos) {
      parsed[matchedPos] = num;
      foundAny = true;
    }
  }

  return foundAny ? parsed : undefined;
}
