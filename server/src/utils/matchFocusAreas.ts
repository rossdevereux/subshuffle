import { PostMatchRecording } from '../types.js';

export const VALID_MATCH_FOCUS_AREA_IDS = new Set<string>([
  'throw_ins_kick_ins',
  'corners_attacking',
  'corners_defending',
  'free_kicks',
  'goal_kicks_build_up',
  'passing_movement',
  'first_touch_control',
  'dribbling_1v1',
  'finishing_shooting',
  'width_creating_space',
  'defensive_shape',
  'marking_tracking',
  'pressing_tackling',
  'goalkeeping_distribution',
  'transition_attack_to_defence',
  'transition_defence_to_attack',
  'communication_teamwork',
  'concentration_effort',
]);

const MAX_IMPROVEMENT_FOCUS_AREAS = 20;
const MAX_CUSTOM_FOCUS_AREAS = 10;
const MAX_CUSTOM_FOCUS_AREA_LENGTH = 60;
const MAX_POST_MATCH_NOTES_LENGTH = 2000;

export function stripControlChars(value: string, preserveNewlines: boolean = false): string {
  if (preserveNewlines) {
    return value.replace(/[\x00-\x09\x0B\x0C\x0E-\x1F\x7F]/g, '');
  }
  return value.replace(/[\x00-\x1F\x7F]/g, '');
}

/**
 * Sanitizes and normalizes a `PostMatchRecording` payload before persistence,
 * keeping coach improvement focus areas, custom focus tags, and reflection notes bounded and safe.
 */
export function sanitizePostMatchRecording(recording: PostMatchRecording): PostMatchRecording {
  const sanitizedFocusAreas: string[] = [];
  if (Array.isArray(recording.improvementFocusAreas)) {
    const seen = new Set<string>();
    for (const rawId of recording.improvementFocusAreas) {
      if (typeof rawId !== 'string') continue;
      const cleaned = stripControlChars(rawId).trim();
      if (!VALID_MATCH_FOCUS_AREA_IDS.has(cleaned) || seen.has(cleaned)) continue;
      seen.add(cleaned);
      sanitizedFocusAreas.push(cleaned);
      if (sanitizedFocusAreas.length >= MAX_IMPROVEMENT_FOCUS_AREAS) break;
    }
  }

  const sanitizedCustomAreas: string[] = [];
  if (Array.isArray(recording.customFocusAreas)) {
    const seenLower = new Set<string>();
    for (const rawTag of recording.customFocusAreas) {
      if (typeof rawTag !== 'string') continue;
      const cleaned = stripControlChars(rawTag).trim().slice(0, MAX_CUSTOM_FOCUS_AREA_LENGTH).trim();
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      if (seenLower.has(lower)) continue;
      seenLower.add(lower);
      sanitizedCustomAreas.push(cleaned);
      if (sanitizedCustomAreas.length >= MAX_CUSTOM_FOCUS_AREAS) break;
    }
  }

  const sanitizedNotes =
    typeof recording.notes === 'string'
      ? stripControlChars(recording.notes, true).trim().slice(0, MAX_POST_MATCH_NOTES_LENGTH).trim()
      : '';

  const sanitizedMinutes: Record<string, number> = {};
  if (recording.playerMinutes && typeof recording.playerMinutes === 'object') {
    for (const [playerId, mins] of Object.entries(recording.playerMinutes)) {
      if (typeof mins === 'number' && Number.isFinite(mins)) {
        sanitizedMinutes[playerId] = Math.max(0, Math.round(mins));
      }
    }
  }

  const result: PostMatchRecording = {
    trackingMode: recording.trackingMode,
    playerMinutes: sanitizedMinutes,
    recordedAt: recording.recordedAt || new Date().toISOString(),
  };

  if (sanitizedFocusAreas.length > 0) {
    result.improvementFocusAreas = sanitizedFocusAreas;
  }
  if (sanitizedCustomAreas.length > 0) {
    result.customFocusAreas = sanitizedCustomAreas;
  }
  if (sanitizedNotes.length > 0) {
    result.notes = sanitizedNotes;
  }

  return result;
}
