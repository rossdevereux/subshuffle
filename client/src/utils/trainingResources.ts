import { TrainingSession, TrainingSessionBlock } from '../types';
import { getMatchFocusAreaLabel } from './matchFocusAreas';

export const ENGLAND_FOOTBALL_SESSIONS_URL = 'https://learn.englandfootball.com/sessions';

export interface TrainingFocusResource {
  focusAreaId: string;
  faTopicFilter: string;
  searchKeywords: string;
  starterDrillTitle: string;
  starterDrillNotes: string;
  conditionedGameRule: string;
  coachingPoints: string[];
  stepProgression: string;
  equipment: string[];
}

export function getFaAgePhaseHint(ageGroup?: string): string {
  const match = String(ageGroup || '').match(/\d+/);
  const age = match ? parseInt(match[0], 10) : NaN;
  if (Number.isFinite(age)) {
    if (age <= 11) return 'Foundation / Play Phase (5–11)';
    if (age <= 16) return 'Youth Development Phase (12–16)';
    return 'Senior / Open Age';
  }
  return 'Youth / Grassroots';
}

export function suggestGroupFormat(expectedPlayerCount?: number): string {
  if (!expectedPlayerCount || !Number.isFinite(expectedPlayerCount) || expectedPlayerCount < 4) {
    return 'Small-sided pairs/trios';
  }
  const n = Math.round(expectedPlayerCount);
  if (n <= 7) return `Single small-sided game (${Math.floor(n / 2)}v${Math.ceil(n / 2)})`;
  if (n <= 10) return `2 stations (${Math.floor(n / 2)} players each) or ${Math.floor(n / 2)}v${Math.ceil(n / 2)}`;
  if (n <= 14) return `2 pitches of 3v3 / 4v4 (${Math.floor(n / 2)} per pitch)`;
  return `3 small-sided grids or 2 pitches (${Math.floor(n / 2)}v${Math.ceil(n / 2)})`;
}

export const TRAINING_FOCUS_RESOURCES: Record<string, TrainingFocusResource> = {
  throw_ins_kick_ins: {
    focusAreaId: 'throw_ins_kick_ins',
    faTopicFilter: 'Attacking skills / Set pieces & restarts',
    searchKeywords: 'throw-in kick-in movement create space support',
    starterDrillTitle: '3-Option Restart Boxes (Throw-Ins & Kick-Ins)',
    starterDrillNotes:
      'Set up two 15×15m side-channel boxes. The thrower/kicker has 5 seconds to find a teammate checking short, spinning down the line, or switching inside.',
    conditionedGameRule:
      'Every restart from the touchline must be taken within 5 seconds; keeping possession for 3 passes after a restart earns 1 bonus goal.',
    coachingPoints: [
      'Offer two clear angles immediately: one short feet option, one space option down the line.',
      'Check away to create space before spinning back to receive.',
      'Take restarts quickly before the opposition sets their mark.',
    ],
    stepProgression: 'Add a passive then active defender inside the box; reduce time to 3 seconds.',
    equipment: ['Cones', 'Bibs (2 colours)', 'Footballs (4+)'],
  },
  corners_attacking: {
    focusAreaId: 'corners_attacking',
    faTopicFilter: 'Attacking skills / Finishing & set pieces',
    searchKeywords: 'attacking corners delivery movement runs box',
    starterDrillTitle: 'Timed Runs & Attacking Corner Delivery',
    starterDrillNotes:
      'Rotate corner takers on both sides with attackers timing staggered runs into near-post, central, and back-post zones.',
    conditionedGameRule:
      'Award corners in the small-sided game for any shot deflected behind or wide; goals directly from corners count double.',
    coachingPoints: [
      'Start runs late from outside the 6-yard clutter so you arrive moving onto the ball.',
      'Attack three distinct zones: near post, penalty spot, and back post.',
      'Assign one player on the edge of the box to recycle clearances.',
    ],
    stepProgression: 'Start unopposed for timing, then add 2–3 active defenders + GK.',
    equipment: ['Full/mini goal', 'Cones', 'Bibs', 'Footballs (6+)'],
  },
  corners_defending: {
    focusAreaId: 'corners_defending',
    faTopicFilter: 'Defending skills / Set pieces & marking',
    searchKeywords: 'defending corners marking clearing danger zone',
    starterDrillTitle: 'Goal-Side Marking & First-Contact Corner Defence',
    starterDrillNotes:
      'Defenders start goal-side of attackers in pairs plus 1 zonal near-post protector; clear or play out safely past the halfway cone line.',
    conditionedGameRule:
      'In the conditioned game, defending team scores 1 point whenever they clear a corner and connect 2 passes out of their half.',
    coachingPoints: [
      'Stay goal-side and ball-side so you can see both your runner and the corner taker.',
      'Attack the ball at its highest point — clear high and wide, not back into the middle.',
      'Nominate a vocal organiser before every corner is struck.',
    ],
    stepProgression: 'Vary in-swinging, out-swinging, and short-corner routines.',
    equipment: ['Goal', 'Cones', 'Bibs', 'Footballs (6+)'],
  },
  free_kicks: {
    focusAreaId: 'free_kicks',
    faTopicFilter: 'Attacking & defending set pieces',
    searchKeywords: 'free kicks wall setup set piece routines',
    starterDrillTitle: 'Free Kick Decision & Wall Setup Circuit',
    starterDrillNotes:
      'Alternate attacking free-kick options (quick pass, lofted chip, direct shot) against an organised 2–3 player wall.',
    conditionedGameRule:
      'Every foul awards a quick-decision free kick; attackers get 5 seconds to choose pass or shot.',
    coachingPoints: [
      'GK sets the near-post line of the wall swiftly; teammates pick up runners.',
      'Scan early for a quick pass before the opposition organises.',
    ],
    stepProgression: 'Change angles (central vs wide) and add live counter-attack transition on saves.',
    equipment: ['Goal', 'Cones / Mannequins', 'Bibs', 'Footballs'],
  },
  goal_kicks_build_up: {
    focusAreaId: 'goal_kicks_build_up',
    faTopicFilter: 'Playing out from the back / Possession',
    searchKeywords: 'playing out from the back goal kicks build up',
    starterDrillTitle: 'Split Defenders & Build Out Through Thirds',
    starterDrillNotes:
      'GK restarts to wide defenders inside a safe zone before breaking a midfield press into two mini target goals.',
    conditionedGameRule:
      'Goals built from a goal kick without kicking long out of play earn 2 points.',
    coachingPoints: [
      'Defenders split wide and deep early to open passing lanes from the GK.',
      'Receive on the back foot so you can see up the pitch.',
      'Keep a central pivot available as a bounce option.',
    ],
    stepProgression: 'Progress from 1 pressing striker to 2 pressing attackers.',
    equipment: ['2 Mini goals', '1 Main goal', 'Cones', 'Bibs', 'Footballs'],
  },
  passing_movement: {
    focusAreaId: 'passing_movement',
    faTopicFilter: 'Passing & receiving / Possession',
    searchKeywords: 'passing and moving combinations support angles',
    starterDrillTitle: 'Pass, Follow & Third-Man Triangles',
    starterDrillNotes:
      'Players work in 3v1 / 4v2 rondos and triangle grids where every pass is followed by an immediate angle change.',
    conditionedGameRule:
      'Minimum 4 consecutive passes before scoring, or 1 bonus point for a give-and-go wall pass.',
    coachingPoints: [
      'Pass to the back foot with crisp weight so the receiver plays forward on touch two.',
      'Move immediately after passing to create a new triangle.',
    ],
    stepProgression: 'Limit touches (3-touch then 2-touch) or shrink grid width.',
    equipment: ['Cones', 'Bibs', 'Footballs (4+)'],
  },
  first_touch_control: {
    focusAreaId: 'first_touch_control',
    faTopicFilter: 'Ball mastery / Receiving under pressure',
    searchKeywords: 'first touch receiving turning away from pressure',
    starterDrillTitle: 'Scan, Receive & Escape the Gate',
    starterDrillNotes:
      'Players check their shoulder before the ball arrives, take a directional first touch through an open cone gate, and accelerate.',
    conditionedGameRule:
      'Players must control the ball cleanly inside their body space; scoring within 3 touches earns a bonus point.',
    coachingPoints: [
      'Check over your shoulder before the pass arrives.',
      'Cushion the ball into space away from the nearest defender.',
    ],
    stepProgression: 'Add a shadowing defender calling out gate colours just before arrival.',
    equipment: ['Cones (2 colours)', 'Bibs', 'Footballs'],
  },
  dribbling_1v1: {
    focusAreaId: 'dribbling_1v1',
    faTopicFilter: '1v1 attacking / Ball mastery',
    searchKeywords: '1v1 dribbling feints disguises beating a defender',
    starterDrillTitle: '1v1 Twin-Gate Attacking Channel',
    starterDrillNotes:
      'Attackers drive at a defender and use a change of pace or shoulder drop to dribble through either of two wide scoring gates.',
    conditionedGameRule:
      'Beating a defender 1v1 in the middle third before scoring counts as 2 goals.',
    coachingPoints: [
      'Keep the ball close at small-step speed, then accelerate out of your skill move.',
      'Attack the defender’s front foot to unbalance them.',
    ],
    stepProgression: 'Add a recovery defender from behind to encourage quick decisions.',
    equipment: ['Cones', 'Bibs', 'Footballs'],
  },
  finishing_shooting: {
    focusAreaId: 'finishing_shooting',
    faTopicFilter: 'Finishing & shooting',
    searchKeywords: 'finishing shooting striking the ball composure',
    starterDrillTitle: 'Quick-Combination & First-Time Finishing Wave',
    starterDrillNotes:
      'Fast-paced waves combining a set-back pass or wide cut-back with a composed finish into the corners.',
    conditionedGameRule:
      'First-time finishes or shots hitting the side-netting count double in the conditioned game.',
    coachingPoints: [
      'Pick a corner early before planting your standing foot.',
      'Keep head steady and follow through low across the GK.',
      'Follow every shot in for rebounds.',
    ],
    stepProgression: 'Add a recovery defender closing down from an angle.',
    equipment: ['Goals', 'Cones', 'Bibs', 'Footballs (8+)'],
  },
  width_creating_space: {
    focusAreaId: 'width_creating_space',
    faTopicFilter: 'Attacking principles / Width & depth',
    searchKeywords: 'creating space width switching play',
    starterDrillTitle: '3-Lane Switch & Wide Wingers Game',
    starterDrillNotes:
      'Divide the pitch into left, central, and right channels; award bonus points for switching from one wide lane to the other.',
    conditionedGameRule:
      'Must use at least one wide channel before scoring; wingers cannot be tackled in the outer 3m channel for 2 seconds.',
    coachingPoints: [
      'When we win the ball, stretch the pitch immediately to the touchlines.',
      'Look to switch away from crowded central areas.',
    ],
    stepProgression: 'Remove wide-zone protection so wingers combine under live pressure.',
    equipment: ['Flat marker discs', 'Bibs', '2 Goals', 'Footballs'],
  },
  defensive_shape: {
    focusAreaId: 'defensive_shape',
    faTopicFilter: 'Defending principles / Compactness',
    searchKeywords: 'defensive shape compactness press cover balance',
    starterDrillTitle: 'Slide, Screen & Stay Compact (3v3 / 4v4)',
    starterDrillNotes:
      'Defending unit moves together across three vertical lanes to block central split passes and force play wide.',
    conditionedGameRule:
      'Preventing the attacking team from playing through the central gate earns 1 defensive point.',
    coachingPoints: [
      'Closest player presses; teammates tuck in to cover the space behind.',
      'Shift together as the ball travels — stay compact horizontally and vertically.',
    ],
    stepProgression: 'Add wide neutral players to test quick lateral shifting.',
    equipment: ['Cones', 'Bibs', 'Mini goals', 'Footballs'],
  },
  marking_tracking: {
    focusAreaId: 'marking_tracking',
    faTopicFilter: 'Defending / 1v1 marking & tracking runners',
    searchKeywords: 'tracking runners goal side marking defending',
    starterDrillTitle: 'Goal-Side Shadow & Runner Tracking',
    starterDrillNotes:
      'Attacking midfielders make blind-side runs past defenders; defenders must communicate handovers and track all the way.',
    conditionedGameRule:
      'A goal scored by an untracked runner counts double; clean interception earns a point.',
    coachingPoints: [
      'See both the ball and your player with an open body shape.',
      'Follow runners all the way into the box — don’t ball-watch.',
    ],
    stepProgression: 'Add overlapping full-backs so defenders practise passing runners on.',
    equipment: ['Cones', 'Bibs', 'Goals', 'Footballs'],
  },
  pressing_tackling: {
    focusAreaId: 'pressing_tackling',
    faTopicFilter: 'Defending skills / Pressing & winning the ball',
    searchKeywords: 'pressing tackling winning the ball back triggers',
    starterDrillTitle: 'Trigger Press & Safe Channel Tackling',
    starterDrillNotes:
      'On a heavy touch or backward pass trigger, nearest defender closes fast while slowing down on arrival to win the ball cleanly.',
    conditionedGameRule:
      'Winning the ball in the opposition half and scoring within 6 seconds counts as 2 goals.',
    coachingPoints: [
      'Sprint as the ball travels, then shorten your steps and get side-on before tackling.',
      'Angle your press to show the attacker toward the touchline.',
    ],
    stepProgression: 'Move from 2v2 channels into a full small-sided game.',
    equipment: ['Cones', 'Bibs', 'Mini goals', 'Footballs'],
  },
  goalkeeping_distribution: {
    focusAreaId: 'goalkeeping_distribution',
    faTopicFilter: 'Goalkeeping / Distribution & decision making',
    searchKeywords: 'goalkeeper distribution rolling throwing passing out',
    starterDrillTitle: 'GK Save, Scan & Target Distribution',
    starterDrillNotes:
      'After making a save or collecting a cross, GK quickly scans three target gates (left roll, right throw, central pass).',
    conditionedGameRule:
      'Every time the GK distributes accurately into a wide gate to start an attack, the team starts with an extra attacker for 5 seconds.',
    coachingPoints: [
      'Catch/save first, then lift your head within 2 seconds to spot space.',
      'Communicate early with defenders who are splitting wide.',
    ],
    stepProgression: 'Add a forward closing down the nearest target gate.',
    equipment: ['Goal', 'Cones', 'Bibs', 'Footballs'],
  },
  transition_attack_to_defence: {
    focusAreaId: 'transition_attack_to_defence',
    faTopicFilter: 'Transitions / Attack to defence',
    searchKeywords: 'transition attack to defence counter press reaction',
    starterDrillTitle: '5-Second Counter-Press & Recovery Sprint',
    starterDrillNotes:
      'In a 2-zone pitch, as soon as possession is lost, nearest 2 players press the ball for 5 seconds while others sprint goal-side.',
    conditionedGameRule:
      'Winning the ball back within 5 seconds of losing it earns 1 point; conceding before recovering costs double.',
    coachingPoints: [
      'Instant reaction on turnover — no switching off when a pass is intercepted.',
      'Closest player delays the ball; furthest players recover centrally.',
    ],
    stepProgression: 'Add an extra transition ball served by the coach immediately on turnovers.',
    equipment: ['Cones', 'Bibs', '2 Goals', 'Footballs (6+)'],
  },
  transition_defence_to_attack: {
    focusAreaId: 'transition_defence_to_attack',
    faTopicFilter: 'Transitions / Defence to attack',
    searchKeywords: 'transition defence to attack counter attack speed',
    starterDrillTitle: 'Win It, Play Forward Early Counter-Attack',
    starterDrillNotes:
      'Defenders win the ball in a 3v3 box and immediately look for a forward pass or support sprint to attack two mini goals in under 6 seconds.',
    conditionedGameRule:
      'Scoring within 6 seconds of winning possession earns 2 goals.',
    coachingPoints: [
      'First look forward after winning the ball — can we break lines or play into space?',
      'Two runners sprint ahead of the ball to offer wide support.',
    ],
    stepProgression: 'Add recovering defenders chasing back to create realistic urgency.',
    equipment: ['Cones', 'Bibs', 'Goals', 'Footballs'],
  },
  communication_teamwork: {
    focusAreaId: 'communication_teamwork',
    faTopicFilter: 'Teamwork & social / Communication on pitch',
    searchKeywords: 'communication teamwork scanning information calling',
    starterDrillTitle: 'Information-Sharing Rondo & Name-Call Game',
    starterDrillNotes:
      'Players practise giving clear, helpful cues ("man on", "turn", "time", "switch") before the ball arrives.',
    conditionedGameRule:
      'Players must call the receiver’s name or give a clear instruction ("time" / "man on") before passing.',
    coachingPoints: [
      'Give early, specific help ("turn", "set back", "left") rather than just shouting for the ball.',
      'Keep tone positive and encouraging across teammates.',
    ],
    stepProgression: 'Run a 1-minute silent round, then bring voices back to feel the difference.',
    equipment: ['Cones', 'Bibs', 'Footballs'],
  },
  concentration_effort: {
    focusAreaId: 'concentration_effort',
    faTopicFilter: 'Psychological / Focus & match readiness',
    searchKeywords: 'concentration reaction sharpness focus end of game',
    starterDrillTitle: 'High-Focus Chaos Rounds & Late-Goal Scenario',
    starterDrillNotes:
      'Short 3-minute high-intensity blocks with instant coach ball-feeds on restarts so players stay switched on between phases.',
    conditionedGameRule:
      'Play 3-minute mini-matches starting at 1–1 where every restart is live immediately ("next ball in!").',
    coachingPoints: [
      'Switch back on immediately after every whistle, restart, or goal.',
      'Keep high work-rate for the full 3-minute block, then reset together.',
    ],
    stepProgression: 'Vary starting scores and time left in the final 3-minute scenario.',
    equipment: ['Cones', 'Bibs', '2 Goals', 'Footballs (8+)'],
  },
};

export function getTrainingFocusResource(focusAreaId: string): TrainingFocusResource {
  return (
    TRAINING_FOCUS_RESOURCES[focusAreaId] || {
      focusAreaId,
      faTopicFilter: 'Grassroots match practice',
      searchKeywords: getMatchFocusAreaLabel(focusAreaId).toLowerCase(),
      starterDrillTitle: `${getMatchFocusAreaLabel(focusAreaId)} Practice`,
      starterDrillNotes: `Focused practice addressing ${getMatchFocusAreaLabel(focusAreaId)} under realistic match pressure.`,
      conditionedGameRule: `Reward teams in the conditioned game for demonstrating ${getMatchFocusAreaLabel(focusAreaId)}.`,
      coachingPoints: ['Encourage bright scanning and early decisions.', 'Keep everyone active with minimal queues.'],
      stepProgression: 'Adjust pitch size and defender pressure using STEP principles.',
      equipment: ['Cones', 'Bibs', 'Footballs'],
    }
  );
}

export function generateStarterTrainingBlocks(params: {
  focusAreaIds: string[];
  customFocusAreas?: string[];
  durationMinutes: number;
  expectedPlayerCount?: number;
  ageGroup?: string;
}): TrainingSessionBlock[] {
  const total = Math.max(20, Math.min(180, Math.round(params.durationMinutes || 60)));
  const primaryId = params.focusAreaIds[0] || 'passing_movement';
  const secondaryId = params.focusAreaIds[1] || primaryId;
  const primaryRes = getTrainingFocusResource(primaryId);
  const secondaryRes = getTrainingFocusResource(secondaryId);
  const primaryLabel = getMatchFocusAreaLabel(primaryId);
  const ageHint = getFaAgePhaseHint(params.ageGroup);
  const groupHint = suggestGroupFormat(params.expectedPlayerCount);
  const customSuffix =
    params.customFocusAreas && params.customFocusAreas.length > 0
      ? ` Custom focus: ${params.customFocusAreas.join(', ')}.`
      : '';

  const warmupMin = Math.max(5, Math.round(total * 0.17));
  const techMin = Math.max(10, Math.round(total * 0.25));
  const gameMin = Math.max(10, Math.round(total * 0.33));
  const freeMin = Math.max(5, total - warmupMin - techMin - gameMin);

  const sharedEquipment = Array.from(
    new Set([...primaryRes.equipment, ...secondaryRes.equipment])
  );

  return [
    {
      id: 'blk_warmup',
      phase: 'warmup',
      title: `Arrival Ball-Mastery & ${primaryLabel} Warm-Up`,
      durationMinutes: warmupMin,
      focusAreaId: primaryId,
      coachingPoints: [
        'Every player on a ball or active within 30 seconds of arriving.',
        `Age-appropriate tempo (${ageHint}) — build into match-speed movements.`,
      ],
      equipment: ['Cones', 'Footballs'],
      notes: `Organise into ${groupHint}.${customSuffix}`,
    },
    {
      id: 'blk_technical',
      phase: 'technical',
      title: primaryRes.starterDrillTitle,
      durationMinutes: techMin,
      focusAreaId: primaryId,
      coachingPoints: primaryRes.coachingPoints,
      equipment: primaryRes.equipment,
      resourceUrl: ENGLAND_FOOTBALL_SESSIONS_URL,
      notes: `${primaryRes.starterDrillNotes} Progression: ${primaryRes.stepProgression}`,
    },
    {
      id: 'blk_conditioned',
      phase: 'conditioned_game',
      title: `Conditioned Match Game (${getMatchFocusAreaLabel(secondaryId)})`,
      durationMinutes: gameMin,
      focusAreaId: secondaryId,
      coachingPoints: secondaryRes.coachingPoints,
      equipment: sharedEquipment,
      resourceUrl: ENGLAND_FOOTBALL_SESSIONS_URL,
      notes: `${secondaryRes.conditionedGameRule} Group format: ${groupHint}.`,
    },
    {
      id: 'blk_freeplay',
      phase: 'free_play',
      title: 'Free Play Small-Sided Matches & Debrief',
      durationMinutes: freeMin,
      coachingPoints: [
        'Remove conditions so players express what they practised freely.',
        '2-minute huddle at the end: ask players what worked well today.',
      ],
      equipment: ['Mini goals', 'Bibs', 'Footballs'],
      notes: 'Let the game be the teacher; celebrate effort and smart decisions.',
    },
  ];
}

export function formatTrainingSessionForCoaches(
  session: TrainingSession,
  teamName?: string
): string {
  const lines: string[] = [];
  lines.push(`📋 *${session.title}*${teamName ? ` — ${teamName}` : ''}`);
  if (session.date) {
    lines.push(`📅 ${session.date} • ⏱️ ${session.durationMinutes} mins`);
  } else {
    lines.push(`⏱️ Duration: ${session.durationMinutes} mins`);
  }
  if (session.expectedPlayerCount) {
    lines.push(`👥 Expected Players: ${session.expectedPlayerCount} (${suggestGroupFormat(session.expectedPlayerCount)})`);
  }
  const focusLabels = [
    ...(session.focusAreaIds || []).map(getMatchFocusAreaLabel),
    ...(session.customFocusAreas || []),
  ];
  if (focusLabels.length > 0) {
    lines.push(`🎯 Focus Areas: ${focusLabels.join(', ')}`);
  }
  lines.push('');
  session.blocks.forEach((b, idx) => {
    lines.push(`${idx + 1}. *${b.title}* (${b.durationMinutes}m)`);
    if (b.coachingPoints && b.coachingPoints.length > 0) {
      b.coachingPoints.forEach((cp) => lines.push(`   • ${cp}`));
    }
    if (b.notes) {
      lines.push(`   _${b.notes}_`);
    }
    if (b.resourceUrl) {
      lines.push(`   🔗 ${b.resourceUrl}`);
    }
  });
  lines.push('');
  lines.push(`🌐 FA Learning Library: ${ENGLAND_FOOTBALL_SESSIONS_URL}`);
  return lines.join('\n');
}
