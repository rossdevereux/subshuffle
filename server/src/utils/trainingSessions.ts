import crypto from 'node:crypto';
import {
  Fixture,
  ImprovementTrendItem,
  MatchReflectionEntry,
  TeamImprovementTrends,
  TrainingBlockPhase,
  TrainingSession,
  TrainingSessionBlock,
  TrainingSessionStatus,
} from '../types.js';
import { VALID_MATCH_FOCUS_AREA_IDS, stripControlChars } from './matchFocusAreas.js';

const VALID_BLOCK_PHASES = new Set<TrainingBlockPhase>([
  'warmup',
  'technical',
  'conditioned_game',
  'free_play',
  'custom',
]);

const VALID_SESSION_STATUSES = new Set<TrainingSessionStatus>([
  'Draft',
  'Planned',
  'Completed',
]);

const MAX_TITLE_LENGTH = 120;
const MAX_BLOCKS = 12;
const MAX_BLOCK_TITLE_LENGTH = 120;
const MAX_BLOCK_NOTES_LENGTH = 1000;
const MAX_COACHING_POINTS = 10;
const MAX_COACHING_POINT_LENGTH = 200;
const MAX_EQUIPMENT_ITEMS = 12;
const MAX_EQUIPMENT_LENGTH = 60;
const MAX_RESOURCE_URL_LENGTH = 500;
const MAX_CUSTOM_FOCUS_AREAS = 10;
const MAX_CUSTOM_FOCUS_LENGTH = 60;

/**
 * Validates that an optional external resource URL uses `https://` strictly.
 */
export function validateSafeResourceUrl(raw?: unknown): { valid: boolean; value?: string } {
  if (raw === undefined || raw === null) {
    return { valid: true, value: undefined };
  }
  if (typeof raw !== 'string') {
    return { valid: false };
  }
  const trimmed = stripControlChars(raw).trim();
  if (!trimmed) {
    return { valid: true, value: undefined };
  }
  if (trimmed.length > MAX_RESOURCE_URL_LENGTH) {
    return { valid: false };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false };
  }
}

export function sanitizeTrainingSessionPayload(
  body: any,
  teamId: string,
  existing?: TrainingSession
): { valid: true; session: TrainingSession } | { valid: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Training session payload is required.' };
  }

  const rawTitle = typeof body.title === 'string' ? stripControlChars(body.title).trim() : '';
  const title = rawTitle.slice(0, MAX_TITLE_LENGTH).trim();
  if (!title) {
    return { valid: false, error: 'Training session title is required.' };
  }

  const rawDuration =
    body.durationMinutes !== undefined ? Number(body.durationMinutes) : existing?.durationMinutes ?? 60;
  if (!Number.isFinite(rawDuration)) {
    return { valid: false, error: 'Invalid durationMinutes.' };
  }
  const durationMinutes = Math.max(15, Math.min(180, Math.round(rawDuration)));

  let expectedPlayerCount: number | undefined = existing?.expectedPlayerCount;
  if (body.expectedPlayerCount === null || body.expectedPlayerCount === '') {
    expectedPlayerCount = undefined;
  } else if (body.expectedPlayerCount !== undefined) {
    const parsedPlayers = Number(body.expectedPlayerCount);
    if (!Number.isFinite(parsedPlayers) || parsedPlayers < 2 || parsedPlayers > 40) {
      return { valid: false, error: 'expectedPlayerCount must be between 2 and 40.' };
    }
    expectedPlayerCount = Math.round(parsedPlayers);
  }

  let date: string | undefined = existing?.date;
  if (body.date === null || body.date === '') {
    date = undefined;
  } else if (typeof body.date === 'string') {
    const trimmedDate = body.date.trim();
    if (trimmedDate && !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
      return { valid: false, error: 'date must be formatted as YYYY-MM-DD.' };
    }
    date = trimmedDate || undefined;
  }

  const status: TrainingSessionStatus =
    typeof body.status === 'string' && VALID_SESSION_STATUSES.has(body.status as TrainingSessionStatus)
      ? (body.status as TrainingSessionStatus)
      : existing?.status || 'Draft';

  const focusAreaIds: string[] = [];
  if (Array.isArray(body.focusAreaIds)) {
    const seen = new Set<string>();
    for (const rawId of body.focusAreaIds) {
      if (typeof rawId !== 'string') continue;
      const cleaned = stripControlChars(rawId).trim();
      if (!VALID_MATCH_FOCUS_AREA_IDS.has(cleaned) || seen.has(cleaned)) continue;
      seen.add(cleaned);
      focusAreaIds.push(cleaned);
      if (focusAreaIds.length >= 10) break;
    }
  } else if (existing?.focusAreaIds && body.focusAreaIds === undefined) {
    focusAreaIds.push(...existing.focusAreaIds);
  }

  const customFocusAreas: string[] = [];
  if (Array.isArray(body.customFocusAreas)) {
    const seenLower = new Set<string>();
    for (const rawTag of body.customFocusAreas) {
      if (typeof rawTag !== 'string') continue;
      const cleaned = stripControlChars(rawTag).trim().slice(0, MAX_CUSTOM_FOCUS_LENGTH).trim();
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      if (seenLower.has(lower)) continue;
      seenLower.add(lower);
      customFocusAreas.push(cleaned);
      if (customFocusAreas.length >= MAX_CUSTOM_FOCUS_AREAS) break;
    }
  } else if (existing?.customFocusAreas && body.customFocusAreas === undefined) {
    customFocusAreas.push(...existing.customFocusAreas);
  }

  const sourceFixtureIds: string[] = [];
  if (Array.isArray(body.sourceFixtureIds)) {
    const seenFix = new Set<string>();
    for (const rawFid of body.sourceFixtureIds) {
      if (typeof rawFid !== 'string') continue;
      const cleaned = stripControlChars(rawFid).trim().slice(0, 100);
      if (!cleaned || seenFix.has(cleaned)) continue;
      seenFix.add(cleaned);
      sourceFixtureIds.push(cleaned);
      if (sourceFixtureIds.length >= 50) break;
    }
  } else if (existing?.sourceFixtureIds && body.sourceFixtureIds === undefined) {
    sourceFixtureIds.push(...existing.sourceFixtureIds);
  }

  const rawBlocks = Array.isArray(body.blocks) ? body.blocks : existing?.blocks || [];
  if (rawBlocks.length > MAX_BLOCKS) {
    return { valid: false, error: `A training session may have at most ${MAX_BLOCKS} blocks.` };
  }

  const blocks: TrainingSessionBlock[] = [];
  for (let idx = 0; idx < rawBlocks.length; idx++) {
    const blk = rawBlocks[idx];
    if (!blk || typeof blk !== 'object') continue;
    const phase: TrainingBlockPhase = VALID_BLOCK_PHASES.has(blk.phase)
      ? blk.phase
      : 'custom';
    const blkTitle =
      typeof blk.title === 'string'
        ? stripControlChars(blk.title).trim().slice(0, MAX_BLOCK_TITLE_LENGTH).trim()
        : '';
    if (!blkTitle) {
      return { valid: false, error: `Training block ${idx + 1} requires a title.` };
    }
    const blkDurRaw = Number(blk.durationMinutes ?? 10);
    const blkDur = Number.isFinite(blkDurRaw) ? Math.max(1, Math.min(120, Math.round(blkDurRaw))) : 10;

    const urlCheck = validateSafeResourceUrl(blk.resourceUrl);
    if (!urlCheck.valid) {
      return {
        valid: false,
        error: `Training block "${blkTitle}" has an invalid resourceUrl. Only https:// URLs are permitted.`,
      };
    }

    const focusAreaId =
      typeof blk.focusAreaId === 'string' && VALID_MATCH_FOCUS_AREA_IDS.has(blk.focusAreaId.trim())
        ? blk.focusAreaId.trim()
        : undefined;

    const coachingPoints = Array.isArray(blk.coachingPoints)
      ? blk.coachingPoints
          .filter((cp: unknown): cp is string => typeof cp === 'string')
          .map((cp: string) => stripControlChars(cp).trim().slice(0, MAX_COACHING_POINT_LENGTH).trim())
          .filter(Boolean)
          .slice(0, MAX_COACHING_POINTS)
      : undefined;

    const equipment = Array.isArray(blk.equipment)
      ? blk.equipment
          .filter((eq: unknown): eq is string => typeof eq === 'string')
          .map((eq: string) => stripControlChars(eq).trim().slice(0, MAX_EQUIPMENT_LENGTH).trim())
          .filter(Boolean)
          .slice(0, MAX_EQUIPMENT_ITEMS)
      : undefined;

    const notes =
      typeof blk.notes === 'string'
        ? stripControlChars(blk.notes, true).trim().slice(0, MAX_BLOCK_NOTES_LENGTH).trim() || undefined
        : undefined;

    const blockId =
      typeof blk.id === 'string' && blk.id.trim()
        ? stripControlChars(blk.id).trim().slice(0, 80)
        : `blk_${crypto.randomUUID().slice(0, 8)}`;

    blocks.push({
      id: blockId,
      phase,
      title: blkTitle,
      durationMinutes: blkDur,
      ...(focusAreaId ? { focusAreaId } : {}),
      ...(coachingPoints && coachingPoints.length > 0 ? { coachingPoints } : {}),
      ...(equipment && equipment.length > 0 ? { equipment } : {}),
      ...(urlCheck.value ? { resourceUrl: urlCheck.value } : {}),
      ...(notes ? { notes } : {}),
    });
  }

  const nowIso = new Date().toISOString();
  const season =
    typeof body.season === 'string' && body.season.trim()
      ? stripControlChars(body.season).trim().slice(0, 40)
      : existing?.season;

  const session: TrainingSession = {
    id: existing?.id || `trn_${crypto.randomUUID()}`,
    teamId,
    ...(season ? { season } : {}),
    title,
    ...(date ? { date } : {}),
    durationMinutes,
    ...(expectedPlayerCount !== undefined ? { expectedPlayerCount } : {}),
    focusAreaIds,
    ...(customFocusAreas.length > 0 ? { customFocusAreas } : {}),
    ...(sourceFixtureIds.length > 0 ? { sourceFixtureIds } : {}),
    blocks,
    status,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  return { valid: true, session };
}

/**
 * Aggregates post-match focus areas, custom tags, and private coach match reflections
 * across the most recent fixtures (lookback: 1, 3, 5, or 'all'), cross-referenced against
 * completed training sessions (`lastTrainedAt`).
 */
export function computeTeamImprovementTrends(
  fixtures: Fixture[],
  trainingSessions: TrainingSession[],
  lookback: number | 'all' = 5
): TeamImprovementTrends {
  const reflectedFixtures = [...fixtures]
    .filter((f) => {
      const rec = f.postMatchRecording;
      if (!rec) return false;
      const hasPreset = Array.isArray(rec.improvementFocusAreas) && rec.improvementFocusAreas.length > 0;
      const hasCustom = Array.isArray(rec.customFocusAreas) && rec.customFocusAreas.length > 0;
      const hasNotes = typeof rec.notes === 'string' && rec.notes.trim().length > 0;
      return hasPreset || hasCustom || hasNotes;
    })
    .sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      const recA = a.postMatchRecording?.recordedAt || '';
      const recB = b.postMatchRecording?.recordedAt || '';
      return recB.localeCompare(recA);
    });

  const scopedFixtures =
    lookback === 'all' ? reflectedFixtures : reflectedFixtures.slice(0, Math.max(1, lookback));

  // Build map of focusAreaId -> latest completed training session date/timestamp
  const lastTrainedMap = new Map<string, string>();
  for (const session of trainingSessions) {
    if (session.status !== 'Completed') continue;
    const trainedAt = session.date || session.updatedAt || session.createdAt;
    if (!trainedAt) continue;
    for (const areaId of session.focusAreaIds || []) {
      const prev = lastTrainedMap.get(areaId);
      if (!prev || trainedAt > prev) {
        lastTrainedMap.set(areaId, trainedAt);
      }
    }
  }

  const areaCounts = new Map<string, { count: number; inLastMatch: boolean; fixtureIds: string[] }>();
  const customCounts = new Map<string, { tag: string; count: number; inLastMatch: boolean }>();
  const matchReflections: MatchReflectionEntry[] = [];

  scopedFixtures.forEach((fix, idx) => {
    const isLastMatch = idx === 0;
    const rec = fix.postMatchRecording!;
    const presetIds = Array.isArray(rec.improvementFocusAreas) ? rec.improvementFocusAreas : [];
    const customTags = Array.isArray(rec.customFocusAreas) ? rec.customFocusAreas : [];
    const notes = typeof rec.notes === 'string' && rec.notes.trim() ? rec.notes.trim() : undefined;

    for (const areaId of presetIds) {
      const cur = areaCounts.get(areaId) || { count: 0, inLastMatch: false, fixtureIds: [] };
      cur.count += 1;
      if (isLastMatch) cur.inLastMatch = true;
      cur.fixtureIds.push(fix.id);
      areaCounts.set(areaId, cur);
    }

    for (const tag of customTags) {
      const key = tag.toLowerCase();
      const cur = customCounts.get(key) || { tag, count: 0, inLastMatch: false };
      cur.count += 1;
      if (isLastMatch) cur.inLastMatch = true;
      customCounts.set(key, cur);
    }

    matchReflections.push({
      fixtureId: fix.id,
      opponent: fix.opponent,
      date: fix.date,
      ...(notes ? { notes } : {}),
      focusAreaIds: presetIds,
      customFocusAreas: customTags,
    });
  });

  const focusAreas: ImprovementTrendItem[] = Array.from(areaCounts.entries())
    .map(([focusAreaId, info]) => {
      const lastTrainedAt = lastTrainedMap.get(focusAreaId);
      return {
        focusAreaId,
        count: info.count,
        inLastMatch: info.inLastMatch,
        fixtureIds: info.fixtureIds,
        ...(lastTrainedAt ? { lastTrainedAt } : {}),
      };
    })
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (a.inLastMatch !== b.inLastMatch) return a.inLastMatch ? -1 : 1;
      return a.focusAreaId.localeCompare(b.focusAreaId);
    });

  const customFocusAreas = Array.from(customCounts.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (a.inLastMatch !== b.inLastMatch) return a.inLastMatch ? -1 : 1;
    return a.tag.localeCompare(b.tag);
  });

  return {
    fixtureCount: scopedFixtures.length,
    focusAreas,
    customFocusAreas,
    matchReflections,
  };
}
