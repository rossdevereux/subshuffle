export type PositionCategory = 'Goalkeeper' | 'Defence' | 'Midfield' | 'Attack';
export type BroadPosition = PositionCategory;

export type SpecificPosition =
  | 'Goalkeeper'
  | 'Right Back'
  | 'Left Back'
  | 'Centre Back'
  | 'Defensive Midfield'
  | 'Central Midfield'
  | 'Attacking Midfield'
  | 'Right Midfield'
  | 'Left Midfield'
  | 'Right Wing'
  | 'Left Wing'
  | 'Striker';

export type SubstitutionTimingMode = 'at_breaks' | 'in_game' | 'hybrid';
export type SubsPerWindowOption = 'auto' | 'all_bench' | number;

export interface FormationPosition {
  code: string;
  label: string;
  category: PositionCategory;
  x: number;
  y: number;
}

export interface Formation {
  id: string;
  name: string;
  pitchPlayerCount: number;
  teamSize?: number;
  isCustom?: boolean;
  positions: FormationPosition[];
  slots?: any[];
}

export interface TeamShareMember {
  email: string;
  userId?: string;
  role?: 'coach' | 'viewer';
  sharedAt?: string;
}

export interface TeamSettings {
  pitchPlayerCount: number;
  matchdaySquadCap: number;
  subCount: number;
  matchPeriodCount: number;
  periodDurationMinutes: number;
  targetGameTimePercent: number;
  defaultFormation: string;
  customFormations: Formation[];
  currentSeason: string;
  seasons: string[];
  defaultSubIntervalMinutes?: number;
  subTimingMode?: SubstitutionTimingMode;
  preserveLineupAcrossBreaks?: boolean;
  midPeriodSubIntervalMinutes?: number;
  enforceEveryoneRestsOnce?: boolean;
  kitPrimaryColor?: string;
  kitSecondaryColor?: string;
}

export interface Team {
  id: string;
  name: string;
  ageGroup: string;
  ownerId?: string;
  ownerEmail?: string;
  sharedWith?: Array<string | TeamShareMember>;
  settings: TeamSettings;
  createdAt: string;
  updatedAt?: string;
}

export interface Player {
  id: string;
  teamId: string;
  name: string;
  squadNumber?: number;
  preferredPositions: PositionCategory[];
  /**
   * Optional target percentage split across preferredPositions (0-100, summing to 100).
   * Example: { Defence: 80, Midfield: 20 }
   */
  positionPercentages?: Partial<Record<PositionCategory, number>>;
  specificPositions?: SpecificPosition[];
  isFixedPosition?: boolean;
  fixedPosition?: string;
  unavailableDates: string[];
  signOnDate?: string;
  leaveDate?: string;
  matchesPlayed: number;
  totalMinutesPlayed: number;
  captainCount?: number;
  playerOfTheMatchCount?: number;
}

export interface PitchAssignment {
  position: string;
  playerId: string;
}

export interface PeriodLineup {
  period: number;
  onPitch: PitchAssignment[];
  bench: string[];
  subs?: string[];
}

export interface PlannedInGameSub {
  id: string;
  period: number;
  targetMinute: number;
  matchMinute: number;
  offPlayerId: string;
  onPlayerId: string;
  playerOutId?: string;
  playerOutName?: string;
  playerInId?: string;
  playerInName?: string;
  position: string;
  reason?: string;
  executed?: boolean;
}

export interface LiveMatchPeriodTimer {
  period: number;
  elapsedSeconds: number;
  isRunning: boolean;
  startedAt?: number;
  completed?: boolean;
  stoppageSeconds?: number;
  buzzerAnchorSeconds?: number;
}

export interface InGameSubLog {
  id: string;
  period: number;
  minute: number;
  matchMinute?: number;
  time?: string;
  offPlayerId: string;
  offPlayerName?: string;
  onPlayerId: string;
  onPlayerName?: string;
  position?: string;
  text?: string;
  timestamp: string;
}

export interface LiveMatchState {
  currentPeriod: number;
  isRunning?: boolean;
  elapsedSeconds?: number;
  startedAt?: string | number;
  periodTimers?: LiveMatchPeriodTimer[];
  subLogs?: InGameSubLog[];
  subLog?: InGameSubLog[];
  subIntervalMinutes?: number;
  updatedAt?: string;
}

export interface MatchSquad {
  fixtureId?: string;
  selectedPlayerIds: string[];
  restedPlayerIds?: string[];
  lineupsByPeriod: PeriodLineup[];
  manualOverrides?: boolean;
  fixedPlayerPositions?: Record<string, string>;
  plannedInGameSubs?: PlannedInGameSub[];
  liveMatchState?: LiveMatchState;
}

export interface GoalScorer {
  id: string;
  playerId?: string;
  playerName?: string;
  minute?: number | string;
  isOwnGoal?: boolean;
  team: 'home' | 'away';
}

export interface EarlyDeparture {
  playerId: string;
  playerName: string;
  period: number;
  minute: number;
  matchMinute: number;
  reason: 'injured' | 'left_early' | 'unwell';
  replacedByPlayerId?: string;
  replacedByPlayerName?: string;
  departedAt: string;
  proRatedMinutes: number;
}

export interface PostMatchRecording {
  trackingMode: 'full_credit' | 'custom_minutes' | 'exact';
  actualMinutesByPlayer: Record<string, number>;
  playerMinutes?: Record<string, number>;
  recordedAt: string;
  improvementFocusAreas?: string[];
  customFocusAreas?: string[];
  notes?: string;
}

export interface SuggestedSubSwap {
  offPlayerId: string;
  offPlayerName: string;
  onPlayerId: string;
  onPlayerName: string;
  position: string;
  reason?: string;
}

export interface SuggestedSubPlan {
  period: number;
  minuteMark: number;
  periodMinute: number;
  swaps: SuggestedSubSwap[];
}

export interface MatchPlayerStats {
  playerId: string;
  playerName: string;
  squadNumber?: number;
  periodsOnPitch: number;
  periodsOnBench: number;
  totalMinutes: number;
  percentOfMatch: number;
  positionsPlayed: string[];
  meetsTarget: boolean;
}

export interface SeasonDashboardSummary {
  teamId: string;
  season: string;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  winRatePercent: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  topScorers: Array<{
    playerId: string;
    playerName: string;
    squadNumber?: number;
    goals: number;
  }>;
  potmLeaders: Array<{
    playerId: string;
    playerName: string;
    squadNumber?: number;
    awards: number;
  }>;
  recentFixtures: Array<{
    fixtureId: string;
    date: string;
    opponent: string;
    venue: 'Home' | 'Away';
    homeScore: number;
    awayScore: number;
    result: 'W' | 'D' | 'L';
  }>;
}

export interface Fixture {
  id: string;
  teamId: string;
  season?: string;
  date: string;
  kickOffTime?: string;
  meetTime?: string;
  groundAddress?: string;
  mapsUrl?: string;
  captainId?: string;
  playerOfTheMatchId?: string;
  playerOfTheMatchIds?: string[];
  opponent: string;
  venue: 'Home' | 'Away';
  status: 'Upcoming' | 'In Progress' | 'Completed' | 'Played' | 'Draft' | 'Cancelled' | 'Postponed';
  matchdaySquadCap?: number;
  pitchPlayerCount?: number;
  matchPeriodCount?: number;
  periodDurationMinutes?: number;
  formation?: string;
  fixedPlayerPositions?: Record<string, string>;
  subTimingMode?: SubstitutionTimingMode;
  preserveLineupAcrossBreaks?: boolean;
  midPeriodSubIntervalMinutes?: number;
  matchSquad?: MatchSquad;
  liveMatchState?: LiveMatchState;
  earlyDepartures?: EarlyDeparture[];
  postMatchRecording?: PostMatchRecording;
  homeScore?: number;
  awayScore?: number;
  scorers?: GoalScorer[];
  isLive?: boolean;
  version?: number;
  updatedAt?: string;
}

/**
 * Helper to return all Player of the Match IDs for a fixture (backward compatible with playerOfTheMatchId).
 */
export function getFixturePotmIds(fixture?: Partial<Fixture> | null): string[] {
  if (!fixture) return [];
  if (Array.isArray(fixture.playerOfTheMatchIds) && fixture.playerOfTheMatchIds.length > 0) {
    return Array.from(new Set(fixture.playerOfTheMatchIds.filter(Boolean)));
  }
  if (fixture.playerOfTheMatchId) {
    return [fixture.playerOfTheMatchId];
  }
  return [];
}

// ================= Training Session Designer Models =================

export type TrainingBlockPhase =
  | 'warmup'
  | 'technical'
  | 'conditioned_game'
  | 'free_play'
  | 'custom';

export type TrainingSessionStatus = 'Draft' | 'Planned' | 'Completed';

export interface TrainingSessionBlock {
  id: string;
  phase: TrainingBlockPhase;
  title: string;
  durationMinutes: number;
  focusAreaId?: string;
  coachingPoints?: string[];
  equipment?: string[];
  resourceUrl?: string;
  notes?: string;
}

export interface TrainingSession {
  id: string;
  teamId: string;
  season?: string;
  title: string;
  date?: string;
  durationMinutes: number;
  expectedPlayerCount?: number;
  focusAreaIds: string[];
  customFocusAreas?: string[];
  sourceFixtureIds?: string[];
  blocks: TrainingSessionBlock[];
  status: TrainingSessionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ImprovementTrendItem {
  focusAreaId: string;
  count: number;
  inLastMatch: boolean;
  fixtureIds: string[];
  lastTrainedAt?: string;
}

export interface MatchReflectionEntry {
  fixtureId: string;
  opponent: string;
  date: string;
  notes?: string;
  focusAreaIds: string[];
  customFocusAreas: string[];
}

export interface TeamImprovementTrends {
  fixtureCount: number;
  focusAreas: ImprovementTrendItem[];
  customFocusAreas: { tag: string; count: number; inLastMatch: boolean }[];
  matchReflections: MatchReflectionEntry[];
}
