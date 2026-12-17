export type MatchFocusAreaCategory =
  | 'Set Pieces'
  | 'In Possession'
  | 'Out of Possession'
  | 'Transitions & Mindset';

export interface MatchFocusArea {
  id: string;
  label: string;
  category: MatchFocusAreaCategory;
}

export const MATCH_FOCUS_AREA_CATEGORIES: MatchFocusAreaCategory[] = [
  'Set Pieces',
  'In Possession',
  'Out of Possession',
  'Transitions & Mindset',
];

export const MATCH_FOCUS_AREAS: MatchFocusArea[] = [
  // Set Pieces
  { id: 'throw_ins_kick_ins', label: 'Throw-ins / Kick-ins', category: 'Set Pieces' },
  { id: 'corners_attacking', label: 'Attacking Corners', category: 'Set Pieces' },
  { id: 'corners_defending', label: 'Defending Corners', category: 'Set Pieces' },
  { id: 'free_kicks', label: 'Free Kicks', category: 'Set Pieces' },
  { id: 'goal_kicks_build_up', label: 'Goal Kicks / Playing Out', category: 'Set Pieces' },

  // In Possession
  { id: 'passing_movement', label: 'Passing & Movement', category: 'In Possession' },
  { id: 'first_touch_control', label: 'First Touch & Control', category: 'In Possession' },
  { id: 'dribbling_1v1', label: 'Dribbling / 1v1s', category: 'In Possession' },
  { id: 'finishing_shooting', label: 'Finishing & Shooting', category: 'In Possession' },
  { id: 'width_creating_space', label: 'Width & Creating Space', category: 'In Possession' },

  // Out of Possession
  { id: 'defensive_shape', label: 'Defensive Shape & Positioning', category: 'Out of Possession' },
  { id: 'marking_tracking', label: 'Marking & Tracking Runners', category: 'Out of Possession' },
  { id: 'pressing_tackling', label: 'Pressing & Tackling', category: 'Out of Possession' },
  { id: 'goalkeeping_distribution', label: 'Goalkeeping / Distribution', category: 'Out of Possession' },

  // Transitions & Mindset
  {
    id: 'transition_attack_to_defence',
    label: 'Attack-to-Defence Transition',
    category: 'Transitions & Mindset',
  },
  {
    id: 'transition_defence_to_attack',
    label: 'Defence-to-Attack Transition',
    category: 'Transitions & Mindset',
  },
  { id: 'communication_teamwork', label: 'Communication & Teamwork', category: 'Transitions & Mindset' },
  { id: 'concentration_effort', label: 'Concentration & Effort', category: 'Transitions & Mindset' },
];

const FOCUS_AREA_MAP = new Map(MATCH_FOCUS_AREAS.map((area) => [area.id, area]));

/**
 * Resolves a canonical focus area ID to its coach-facing display label.
 */
export function getMatchFocusAreaLabel(id: string): string {
  return FOCUS_AREA_MAP.get(id)?.label || id;
}
