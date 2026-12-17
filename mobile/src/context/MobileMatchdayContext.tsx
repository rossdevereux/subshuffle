import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import * as Linking from 'expo-linking';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  Team,
  TeamSettings,
  Player,
  Fixture,
  Formation,
  MatchSquad,
  PlannedInGameSub,
  GoalScorer,
  PostMatchRecording,
  SuggestedSubPlan,
  SubsPerWindowOption,
  MatchPlayerStats,
  SeasonDashboardSummary,
  BUILT_IN_FORMATIONS,
  formatWhatsAppMatchSummary,
  getFixturePotmIds,
  autoCompletePastFixturesList,
  selectNearestActiveFixture,
  TrainingSession,
  TeamImprovementTrends,
} from '@subshuffle/shared';
import {
  triggerTouchlineHaptic,
  scheduleLiveMatchAlarms,
  cancelScheduledMatchAlarms,
} from '../services/matchNotificationService';
import {
  MobileAuthUser,
  loadPersistedPrefs,
  savePersistedPrefs,
  mobileSignInWithEmail,
  mobileRegisterWithEmail,
  mobileSendPasswordReset,
  ensureFreshIdToken,
  openGoogleBrowserSignIn,
  parseAndSaveAuthDeepLink,
  mobileSignInWithGoogleIdToken,
} from '../services/mobileAuthService';
import {
  signInWithNativeGoogle,
  signOutNativeGoogle,
  isNativeGoogleSignInAvailable,
} from '../services/nativeGoogleSignIn';
import {
  normalizeTeam,
  normalizePlayer,
  normalizeFixture,
  normalizeMatchSquad,
  normalizeDashboardSummary,
  normalizeSuggestedSubPlans,
  normalizeMatchPlayerStats,
} from '../services/mobileDataNormalizer';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://subshuffle-beta.web.app';
const WEB_PLANNER_URL = process.env.EXPO_PUBLIC_WEB_URL || API_BASE_URL;

const FALLBACK_TEAM: Team = {
  id: 'demo-team-1',
  name: 'The Rovers FC (Demo U10s)',
  ageGroup: 'U10',
  settings: {
    pitchPlayerCount: 7,
    matchdaySquadCap: 10,
    subCount: 3,
    matchPeriodCount: 2,
    periodDurationMinutes: 25,
    targetGameTimePercent: 50,
    defaultFormation: '2-3-1 (Standard)',
    customFormations: [],
    currentSeason: '2026/2027',
    seasons: ['2026/2027'],
    defaultSubIntervalMinutes: 10,
    subTimingMode: 'in_game',
    preserveLineupAcrossBreaks: true,
    midPeriodSubIntervalMinutes: 10,
  },
  createdAt: '2026-10-12T20:21:42.735Z',
};

const FALLBACK_PLAYERS: Player[] = [
  { id: 'p1', teamId: 'demo-team-1', name: 'Leo Davies', squadNumber: 1, preferredPositions: ['Goalkeeper'], unavailableDates: [], matchesPlayed: 8, totalMinutesPlayed: 320 },
  { id: 'p2', teamId: 'demo-team-1', name: 'Archie Smith', squadNumber: 2, preferredPositions: ['Defence'], unavailableDates: [], matchesPlayed: 8, totalMinutesPlayed: 300 },
  { id: 'p3', teamId: 'demo-team-1', name: 'Noah Taylor', squadNumber: 3, preferredPositions: ['Defence', 'Midfield'], unavailableDates: [], matchesPlayed: 7, totalMinutesPlayed: 265 },
  { id: 'p4', teamId: 'demo-team-1', name: 'Oliver Wilson', squadNumber: 4, preferredPositions: ['Midfield'], unavailableDates: [], matchesPlayed: 8, totalMinutesPlayed: 290 },
  { id: 'p5', teamId: 'demo-team-1', name: 'Charlie Evans', squadNumber: 6, preferredPositions: ['Midfield', 'Attack'], unavailableDates: [], matchesPlayed: 8, totalMinutesPlayed: 310 },
  { id: 'p6', teamId: 'demo-team-1', name: 'Jack Thomas', squadNumber: 8, preferredPositions: ['Midfield'], unavailableDates: [], matchesPlayed: 7, totalMinutesPlayed: 275 },
  { id: 'p7', teamId: 'demo-team-1', name: 'Harry Roberts', squadNumber: 9, preferredPositions: ['Attack'], unavailableDates: [], matchesPlayed: 8, totalMinutesPlayed: 305 },
  { id: 'p8', teamId: 'demo-team-1', name: 'George Walker', squadNumber: 10, preferredPositions: ['Attack', 'Midfield'], unavailableDates: [], matchesPlayed: 7, totalMinutesPlayed: 260 },
  { id: 'p9', teamId: 'demo-team-1', name: 'Alfie Wright', squadNumber: 11, preferredPositions: ['Defence', 'Midfield'], unavailableDates: [], matchesPlayed: 6, totalMinutesPlayed: 230 },
];

const FALLBACK_FIXTURE: Fixture = {
  id: 'demo-fix-1',
  teamId: 'demo-team-1',
  season: '2026/2027',
  date: '2026-11-14',
  kickOffTime: '10:00',
  meetTime: '09:30',
  opponent: 'Westgate Wanderers U10',
  venue: 'Home',
  status: 'Upcoming',
  formation: '2-3-1 (Standard)',
  homeScore: 2,
  awayScore: 1,
  playerOfTheMatchIds: ['p7', 'p1'],
  playerOfTheMatchId: 'p7',
  matchSquad: {
    selectedPlayerIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9'],
    fixedPlayerPositions: { p1: 'GK' },
    lineupsByPeriod: [
      {
        period: 1,
        onPitch: [
          { position: 'GK', playerId: 'p1' },
          { position: 'DEF_L', playerId: 'p2' },
          { position: 'DEF_R', playerId: 'p3' },
          { position: 'MID_L', playerId: 'p4' },
          { position: 'MID_C', playerId: 'p5' },
          { position: 'MID_R', playerId: 'p6' },
          { position: 'ATT', playerId: 'p7' },
        ],
        bench: ['p8', 'p9'],
        subs: ['p8', 'p9'],
      },
      {
        period: 2,
        onPitch: [
          { position: 'GK', playerId: 'p1' },
          { position: 'DEF_L', playerId: 'p2' },
          { position: 'DEF_R', playerId: 'p9' },
          { position: 'MID_L', playerId: 'p8' },
          { position: 'MID_C', playerId: 'p5' },
          { position: 'MID_R', playerId: 'p6' },
          { position: 'ATT', playerId: 'p7' },
        ],
        bench: ['p4', 'p3'],
        subs: ['p4', 'p3'],
      },
    ],
    plannedInGameSubs: [
      {
        id: 'sub-1',
        period: 1,
        targetMinute: 10,
        matchMinute: 10,
        offPlayerId: 'p4',
        onPlayerId: 'p8',
        playerOutId: 'p4',
        playerInId: 'p8',
        position: 'MID_L',
        executed: false,
      },
      {
        id: 'sub-2',
        period: 1,
        targetMinute: 10,
        matchMinute: 10,
        offPlayerId: 'p3',
        onPlayerId: 'p9',
        playerOutId: 'p3',
        playerInId: 'p9',
        position: 'DEF_R',
        executed: false,
      },
      {
        id: 'sub-3',
        period: 2,
        targetMinute: 10,
        matchMinute: 35,
        offPlayerId: 'p2',
        onPlayerId: 'p4',
        playerOutId: 'p2',
        playerInId: 'p4',
        position: 'DEF_L',
        executed: false,
      },
      {
        id: 'sub-4',
        period: 2,
        targetMinute: 10,
        matchMinute: 35,
        offPlayerId: 'p5',
        onPlayerId: 'p3',
        playerOutId: 'p5',
        playerInId: 'p3',
        position: 'MID_C',
        executed: false,
      },
    ],
  },
};

export interface SwapSource {
  type: 'pitch' | 'bench' | 'rested';
  playerId: string;
  position?: string;
}

interface MobileMatchdayContextType {
  // Auth & Workspace State
  apiBaseUrl: string;
  webPlannerUrl: string;
  openWebPlanner: (path?: string) => Promise<void>;
  currentUser: MobileAuthUser | null;
  authReady: boolean;
  isDemoMode: boolean;
  loading: boolean;
  syncMessage: string | null;
  errorMessage: string | null;
  clearMessages: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signInWithGoogleBrowser: () => Promise<void>;
  /** Native Android Google account picker (Credential Manager). */
  nativeGoogleSignInAvailable: boolean;
  signInWithGoogleNative: () => Promise<void>;
  completeDeepLinkSignIn: (params: {
    idToken: string;
    refreshToken?: string;
    uid?: string;
    email?: string;
    displayName?: string;
  }) => Promise<void>;
  enterDemoMode: () => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshAllData: () => Promise<void>;

  // Teams & Settings
  teams: Team[];
  activeTeam: Team;
  activeTeamId: string;
  setActiveTeamId: (teamId: string) => void;
  createTeam: (data: { name: string; ageGroup: string; pitchPlayerCount?: number }) => Promise<Team | null>;
  updateTeam: (team: Team) => Promise<void>;
  updateTeamSettings: (settings: TeamSettings) => Promise<void>;
  deleteTeam: (teamId: string) => Promise<void>;
  shareTeam: (email: string) => Promise<void>;
  unshareTeam: (emailOrId: string) => Promise<void>;
  addSeason: (seasonName: string) => Promise<void>;

  // Players & Squad
  players: Player[];
  createPlayer: (data: Partial<Player>) => Promise<Player | null>;
  bulkCreatePlayers: (playersData: Partial<Player>[]) => Promise<void>;
  updatePlayer: (player: Player) => Promise<void>;
  deletePlayer: (playerId: string) => Promise<void>;
  togglePlayerAvailability: (playerId: string, dateStr: string) => Promise<void>;

  // Fixtures & Match Preparation
  fixtures: Fixture[];
  activeFixture: Fixture;
  activeFixtureId: string;
  setActiveFixtureId: (fixtureId: string) => void;
  createFixture: (data: Partial<Fixture>) => Promise<Fixture | null>;
  updateFixture: (fixture: Fixture) => Promise<void>;
  deleteFixture: (fixtureId: string) => Promise<void>;
  setMatchCaptain: (captainId?: string) => Promise<void>;
  setPlayerOfTheMatch: (playerIds: string[], fixtureId?: string) => Promise<void>;
  toggleFixedPlayerPosition: (playerId: string, positionCode?: string) => Promise<void>;
  togglePlayerInMatchSquad: (playerId: string) => Promise<void>;
  updateMatchSquad: (matchSquad: MatchSquad) => Promise<void>;

  // Pitch, Formations & Substitutions Engine
  activePeriod: number;
  setActivePeriod: (period: number) => void;
  setWholeMatchMode: (enabled: boolean) => Promise<void>;
  availableFormations: Formation[];
  activeFormation: Formation;
  changeFormation: (formationName: string) => Promise<void>;
  selectedSwapSource: SwapSource | null;
  handleTapPlayerNode: (target: SwapSource) => Promise<void>;
  autoRotateLineup: (selectedPlayerIds?: string[]) => Promise<void>;
  resetMatchSheet: () => Promise<void>;
  fetchSuggestedSubs: (
    intervalMinutes: number,
    subsPerWindow: SubsPerWindowOption,
    ensureEveryoneSubbedOnce: boolean,
    fromPeriod?: number,
    fromMinute?: number
  ) => Promise<SuggestedSubPlan[]>;
  applySuggestedPlansToSchedule: (plans: SuggestedSubPlan[], fromPeriod?: number) => Promise<void>;
  addCustomScheduledSub: (sub: Omit<PlannedInGameSub, 'id'>) => Promise<void>;
  removeScheduledSub: (subId: string) => Promise<void>;
  triggerEarlyDeparture: (
    departedPlayerId: string,
    departurePeriod: number,
    reason: 'injured' | 'left_early' | 'unwell',
    replacementPlayerId?: string,
    minute?: number
  ) => Promise<void>;

  // Live Match & Post-Match Recording
  isTimerRunning: boolean;
  elapsedSeconds: number;
  periodDurationSeconds: number;
  scheduledAlarmsCount: number;
  subIntervalMinutes: number;
  buzzerAnchorSeconds: number;
  togglePeriodTimer: () => Promise<void>;
  resetPeriodTimer: () => Promise<void>;
  restartRotationBuzzer: () => Promise<void>;
  reconfigureLiveSubSchedule: (params: {
    intervalMinutes: number;
    plansToApply?: SuggestedSubPlan[];
    clearRemainingSchedule?: boolean;
  }) => Promise<void>;
  executePlannedSub: (sub: PlannedInGameSub) => Promise<void>;
  executeImmediateCustomSub: (params: {
    offPlayerId: string;
    onPlayerId: string;
    period?: number;
    minute?: number;
  }) => Promise<void>;
  updateFixtureScore: (
    homeScore: number,
    awayScore: number,
    scorers?: GoalScorer[],
    status?: Fixture['status'],
    isLive?: boolean,
    targetFixtureId?: string
  ) => Promise<void>;
  savePostMatchRecording: (recording: PostMatchRecording, targetFixtureId?: string) => Promise<void>;

  // Dashboard, Stats, Exports & Support
  dashboardSummary: SeasonDashboardSummary | null;
  matchStats: MatchPlayerStats[];
  trainingSessions: TrainingSession[];
  improvementTrends: TeamImprovementTrends | null;
  refreshTrainingSessions: (lookback?: '1' | '3' | '5' | 'all') => Promise<void>;
  shareFixtureToWhatsApp: () => Promise<void>;
  exportFixturePdf: () => Promise<void>;
  submitSupportTicket: (category: string, summary: string, description: string) => Promise<string>;
  sunlightMode: boolean;
  setSunlightMode: (enabled: boolean) => void;
}

const MobileMatchdayContext = createContext<MobileMatchdayContextType | null>(null);

export const MobileMatchdayProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<MobileAuthUser | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [teams, setTeams] = useState<Team[]>([FALLBACK_TEAM]);
  const [activeTeamId, setActiveTeamIdState] = useState<string>(FALLBACK_TEAM.id);
  const [players, setPlayers] = useState<Player[]>(FALLBACK_PLAYERS);
  const [fixtures, setFixtures] = useState<Fixture[]>([FALLBACK_FIXTURE]);
  const [activeFixtureId, setActiveFixtureIdState] = useState<string>(FALLBACK_FIXTURE.id);

  const [activePeriod, setActivePeriod] = useState<number>(1);
  const [selectedSwapSource, setSelectedSwapSource] = useState<SwapSource | null>(null);
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [scheduledAlarmsCount, setScheduledAlarmsCount] = useState<number>(0);
  const [buzzerAnchorSeconds, setBuzzerAnchorSeconds] = useState<number>(0);
  const [liveSubIntervalOverride, setLiveSubIntervalOverride] = useState<number | null>(null);
  const [sunlightMode, setSunlightModeState] = useState<boolean>(false);

  const [dashboardSummary, setDashboardSummary] = useState<SeasonDashboardSummary | null>(null);
  const [matchStats, setMatchStats] = useState<MatchPlayerStats[]>([]);
  const [trainingSessions, setTrainingSessions] = useState<TrainingSession[]>([]);
  const [improvementTrends, setImprovementTrends] = useState<TeamImprovementTrends | null>(null);

  const clearMessages = useCallback(() => {
    setSyncMessage(null);
    setErrorMessage(null);
  }, []);

  const flashSync = useCallback((msg: string) => {
    setSyncMessage(msg);
    setTimeout(() => {
      setSyncMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const activeTeam = useMemo(
    () => normalizeTeam(teams.find((t) => t.id === activeTeamId) || teams[0], FALLBACK_TEAM),
    [teams, activeTeamId]
  );

  const activeFixture = useMemo(
    () =>
      normalizeFixture(
        fixtures.find((f) => f.id === activeFixtureId) ||
          selectNearestActiveFixture(fixtures) ||
          FALLBACK_FIXTURE,
        activeTeam.id
      ),
    [fixtures, activeFixtureId, activeTeam.id]
  );

  const periodDurationSeconds =
    (activeFixture.periodDurationMinutes || activeTeam.settings.periodDurationMinutes || 25) * 60;

  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  const availableFormations = useMemo(() => {
    const inferredPitchCount =
      activeFixture.pitchPlayerCount ||
      activeFixture.matchSquad?.lineupsByPeriod?.[0]?.onPitch?.length ||
      activeTeam.settings.pitchPlayerCount ||
      7;
    const builtIn = BUILT_IN_FORMATIONS.filter(
      (f) => (f.pitchPlayerCount || f.teamSize) === inferredPitchCount
    );
    const custom = (activeTeam.settings.customFormations || []).filter(
      (f) => (f.pitchPlayerCount || f.teamSize) === inferredPitchCount
    );
    return [...builtIn, ...custom];
  }, [
    activeFixture.pitchPlayerCount,
    activeFixture.matchSquad?.lineupsByPeriod,
    activeTeam.settings.pitchPlayerCount,
    activeTeam.settings.customFormations,
  ]);

  const activeFormation = useMemo(() => {
    const inferredPitchCount =
      activeFixture.pitchPlayerCount ||
      activeFixture.matchSquad?.lineupsByPeriod?.[0]?.onPitch?.length ||
      activeTeam.settings.pitchPlayerCount ||
      7;
    const formationName = activeFixture.formation || activeTeam.settings.defaultFormation;
    return (
      availableFormations.find(
        (f) =>
          f.id === formationName ||
          f.name === formationName ||
          (formationName && f.name.toLowerCase().startsWith(formationName.toLowerCase()))
      ) ||
      BUILT_IN_FORMATIONS.find((f) => (f.pitchPlayerCount || f.teamSize) === inferredPitchCount) ||
      BUILT_IN_FORMATIONS[2]
    );
  }, [
    availableFormations,
    activeFixture.formation,
    activeFixture.pitchPlayerCount,
    activeFixture.matchSquad?.lineupsByPeriod,
    activeTeam.settings,
  ]);

  // Authenticated API helper with automatic token refresh
  const authFetch = useCallback(
    async (path: string, options: RequestInit = {}, overrideUser?: MobileAuthUser | null) => {
      const targetUser = overrideUser !== undefined ? overrideUser : currentUser;
      const freshUser = await ensureFreshIdToken(API_BASE_URL, targetUser);
      if (freshUser && freshUser.idToken !== currentUser?.idToken) {
        setCurrentUser(freshUser);
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string>),
      };
      if (freshUser?.idToken) {
        headers.Authorization = `Bearer ${freshUser.idToken}`;
      }

      return fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers,
      });
    },
    [currentUser]
  );

  // Fetch team-scoped players, fixtures, dashboard summary & stats
  const fetchTeamWorkspace = useCallback(
    async (team: Team, userObj?: MobileAuthUser | null, preferredFixtureId?: string) => {
      try {
        const [playersRes, fixturesRes, dashRes, trainRes] = await Promise.all([
          authFetch(`/api/players?teamId=${encodeURIComponent(team.id)}`, {}, userObj),
          authFetch(`/api/fixtures?teamId=${encodeURIComponent(team.id)}`, {}, userObj),
          authFetch(
            `/api/teams/${encodeURIComponent(team.id)}/dashboard-summary?season=${encodeURIComponent(
              team.settings.currentSeason || '2026/2027'
            )}`,
            {},
            userObj
          ),
          authFetch(
            `/api/teams/${encodeURIComponent(team.id)}/training-sessions?lookback=5`,
            {},
            userObj
          ).catch(() => null),
        ]);

        let normalizedPlayers: Player[] = [];
        let normalizedFixtures: Fixture[] = [];

        if (playersRes.ok) {
          const rawPlayers = await playersRes.json();
          normalizedPlayers = Array.isArray(rawPlayers)
            ? rawPlayers.map((p) => normalizePlayer(p, team.id))
            : [];
          setPlayers(normalizedPlayers);
        }

        if (fixturesRes.ok) {
          const rawFixtures = await fixturesRes.json();
          const loadedFixtures: Fixture[] = Array.isArray(rawFixtures)
            ? rawFixtures.map((f) => normalizeFixture(f, team.id))
            : [];
          const { fixtures: reconciledFixtures } = autoCompletePastFixturesList(loadedFixtures);
          const sortedFixtures = [...reconciledFixtures].sort((a, b) =>
            (a.date || '').localeCompare(b.date || '')
          );
          normalizedFixtures = sortedFixtures;
          setFixtures(sortedFixtures);

          const chosenFixture = selectNearestActiveFixture(sortedFixtures, {
            preferredFixtureId,
            allowExplicitSelection: false,
          });

          if (chosenFixture) {
            setActiveFixtureIdState(chosenFixture.id);
            await savePersistedPrefs({ activeTeamId: team.id, activeFixtureId: chosenFixture.id });
          }
        }

        if (dashRes.ok) {
          const rawDash = await dashRes.json();
          setDashboardSummary(
            normalizeDashboardSummary(rawDash, normalizedFixtures, normalizedPlayers)
          );
        } else {
          setDashboardSummary(
            normalizeDashboardSummary(null, normalizedFixtures, normalizedPlayers)
          );
        }

        if (trainRes && trainRes.ok) {
          const rawTrain = await trainRes.json();
          setTrainingSessions(Array.isArray(rawTrain.sessions) ? rawTrain.sessions : []);
          setImprovementTrends(rawTrain.trends || null);
        } else {
          setTrainingSessions([]);
          setImprovementTrends(null);
        }
      } catch (err: any) {
        setErrorMessage(err?.message || 'Failed to load team workspace');
      }
    },
    [authFetch]
  );

  const refreshTrainingSessions = useCallback(
    async (lookback: '1' | '3' | '5' | 'all' = '5') => {
      if (!activeTeam?.id || !currentUser) return;
      try {
        const res = await authFetch(
          `/api/teams/${encodeURIComponent(activeTeam.id)}/training-sessions?lookback=${encodeURIComponent(lookback)}`,
          {},
          currentUser
        );
        if (res.ok) {
          const data = await res.json();
          setTrainingSessions(Array.isArray(data.sessions) ? data.sessions : []);
          setImprovementTrends(data.trends || null);
        }
      } catch (_) {
        // Keep current cached state on network failure
      }
    },
    [activeTeam?.id, currentUser, authFetch]
  );

  // Refresh all teams + active workspace
  const refreshAllData = useCallback(
    async (overrideUser?: MobileAuthUser | null) => {
      const targetUser = overrideUser !== undefined ? overrideUser : currentUser;
      if (!targetUser) return;

      setLoading(true);
      setErrorMessage(null);
      try {
        const prefs = await loadPersistedPrefs();
        const res = await authFetch('/api/teams', {}, targetUser);
        if (!res.ok) {
          throw new Error(`Unable to load teams (HTTP ${res.status})`);
        }
        const rawTeams = await res.json();
        const fetchedTeams: Team[] = Array.isArray(rawTeams)
          ? rawTeams.map((t) => normalizeTeam(t, FALLBACK_TEAM))
          : [];
        if (fetchedTeams.length > 0) {
          setTeams(fetchedTeams);
          const chosenTeam =
            fetchedTeams.find((t) => t.id === prefs.activeTeamId) ||
            fetchedTeams.find((t) => t.id === activeTeamId) ||
            fetchedTeams[0];
          setActiveTeamIdState(chosenTeam.id);
          await fetchTeamWorkspace(chosenTeam, targetUser, prefs.activeFixtureId || activeFixtureId);
        } else {
          setTeams([]);
          setPlayers([]);
          setFixtures([]);
        }
      } catch (err: any) {
        setErrorMessage(err?.message || 'Error syncing with SubShuffle server');
      } finally {
        setLoading(false);
      }
    },
    [authFetch, currentUser, activeTeamId, activeFixtureId, fetchTeamWorkspace]
  );

  // Load persisted session and deep-link listeners on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      const prefs = await loadPersistedPrefs();
      if (!mounted) return;
      if (prefs.sunlightMode !== undefined) {
        setSunlightModeState(prefs.sunlightMode);
      }

      // Check initial deep link URL (from Google Browser OAuth handoff)
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) {
          const deepLinkUser = await parseAndSaveAuthDeepLink(initialUrl);
          if (deepLinkUser && mounted) {
            setCurrentUser(deepLinkUser);
            setIsDemoMode(false);
            setAuthReady(true);
            await refreshAllData(deepLinkUser);
            return;
          }
        }
      } catch {
        // Ignore initial URL error
      }

      if (prefs.user) {
        setCurrentUser(prefs.user);
        setIsDemoMode(false);
        setAuthReady(true);
        await refreshAllData(prefs.user);
      } else {
        setAuthReady(true);
      }
    })();

    const sub = Linking.addEventListener('url', async (event) => {
      const deepLinkUser = await parseAndSaveAuthDeepLink(event.url);
      if (deepLinkUser && mounted) {
        setCurrentUser(deepLinkUser);
        setIsDemoMode(false);
        flashSync(`Signed in as ${deepLinkUser.email}`);
        await refreshAllData(deepLinkUser);
      }
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  // Load match fairness stats whenever activeFixture changes
  useEffect(() => {
    let cancelled = false;
    if (!activeFixture?.id || !activeFixture.matchSquad) {
      setMatchStats([]);
      return;
    }

    // Calculate local stats immediately, then refine from server if authenticated
    const periodDur = activeFixture.periodDurationMinutes || activeTeam.settings.periodDurationMinutes || 25;
    const totalMatchMins =
      (activeFixture.matchPeriodCount || activeTeam.settings.matchPeriodCount || 2) * periodDur;
    const targetPct = activeTeam.settings.targetGameTimePercent || 50;

    const selectedIds = activeFixture.matchSquad.selectedPlayerIds || [];
    const localStats: MatchPlayerStats[] = selectedIds.map((pid) => {
      const p = playerMap.get(pid);
      let periodsOnPitch = 0;
      let periodsOnBench = 0;
      const posSet = new Set<string>();

      for (const lp of activeFixture.matchSquad?.lineupsByPeriod || []) {
        const pitchSlot = lp.onPitch.find((op) => op.playerId === pid);
        if (pitchSlot) {
          periodsOnPitch++;
          posSet.add(pitchSlot.position);
        } else if (lp.bench.includes(pid)) {
          periodsOnBench++;
        }
      }

      const customMin = activeFixture.postMatchRecording?.actualMinutesByPlayer?.[pid];
      const totalMinutes = customMin !== undefined ? customMin : periodsOnPitch * periodDur;
      const percentOfMatch = totalMatchMins > 0 ? Math.round((totalMinutes / totalMatchMins) * 100) : 0;

      return {
        playerId: pid,
        playerName: p?.name || 'Player',
        squadNumber: p?.squadNumber,
        periodsOnPitch,
        periodsOnBench,
        totalMinutes,
        percentOfMatch,
        positionsPlayed: Array.from(posSet),
        meetsTarget: percentOfMatch >= targetPct,
      };
    });
    setMatchStats(localStats);

    if (currentUser && !activeFixture.id.startsWith('demo-')) {
      (async () => {
        try {
          const res = await authFetch(`/api/fixtures/${encodeURIComponent(activeFixture.id)}/stats`);
          if (res.ok && !cancelled) {
            const data = await res.json();
            if (Array.isArray(data.stats)) {
              const periodCount =
                activeFixture.matchPeriodCount || activeTeam.settings.matchPeriodCount || 2;
              setMatchStats(
                normalizeMatchPlayerStats(data.stats, players, periodCount, targetPct)
              );
            }
          }
        } catch {
          // Keep local stats
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [activeFixture, activeTeam, playerMap, players, currentUser, authFetch]);

  // Tick live stopwatch and clamp at periodDurationSeconds
  useEffect(() => {
    if (!isTimerRunning) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => {
        if (prev + 1 >= periodDurationSeconds) {
          setIsTimerRunning(false);
          triggerTouchlineHaptic('whistle');
          return periodDurationSeconds;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isTimerRunning, periodDurationSeconds]);

  // ================= Auth Actions =================
  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const user = await mobileSignInWithEmail(API_BASE_URL, email, password);
        setCurrentUser(user);
        setIsDemoMode(false);
        flashSync(`Welcome back, ${user.displayName || user.email}!`);
        await refreshAllData(user);
      } catch (err: any) {
        setErrorMessage(err?.message || 'Sign in failed');
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [refreshAllData, flashSync]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const user = await mobileRegisterWithEmail(API_BASE_URL, email, password, displayName);
        setCurrentUser(user);
        setIsDemoMode(false);
        flashSync(`Account created for ${user.email}!`);
        await refreshAllData(user);
      } catch (err: any) {
        setErrorMessage(err?.message || 'Registration failed');
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [refreshAllData, flashSync]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        await mobileSendPasswordReset(API_BASE_URL, email);
        flashSync(`Password reset email sent to ${email.trim()}`);
      } catch (err: any) {
        setErrorMessage(err?.message || 'Could not send reset email');
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [flashSync]
  );

  const signInWithGoogleBrowser = useCallback(async () => {
    await openGoogleBrowserSignIn(API_BASE_URL);
  }, []);

  const nativeGoogleSignInAvailable = useMemo(() => isNativeGoogleSignInAvailable(), []);

  const signInWithGoogleNative = useCallback(async () => {
    setErrorMessage(null);
    const result = await signInWithNativeGoogle();
    if (result.status === 'cancelled') return;
    if (result.status === 'unavailable') {
      setErrorMessage(result.reason);
      throw new Error(result.reason);
    }
    setLoading(true);
    try {
      const user = await mobileSignInWithGoogleIdToken(API_BASE_URL, result.idToken);
      setCurrentUser(user);
      setIsDemoMode(false);
      flashSync(`Welcome, ${user.displayName || user.email}!`);
      await refreshAllData(user);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Google sign-in failed');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [refreshAllData, flashSync]);

  const completeDeepLinkSignIn = useCallback(
    async (params: {
      idToken: string;
      refreshToken?: string;
      uid?: string;
      email?: string;
      displayName?: string;
    }) => {
      if (!params.idToken) return;
      const user: MobileAuthUser = {
        uid: params.uid || 'user',
        email: params.email || '',
        displayName: params.displayName || undefined,
        idToken: params.idToken,
        refreshToken: params.refreshToken || '',
        expiresAt: Date.now() + 50 * 60 * 1000,
      };
      await savePersistedPrefs({ user });
      setCurrentUser(user);
      setIsDemoMode(false);
      setAuthReady(true);
      flashSync(`Signed in as ${user.displayName || user.email || 'Coach'}`);
      await refreshAllData(user);
    },
    [refreshAllData, flashSync]
  );

  const enterDemoMode = useCallback(() => {
    setTeams([FALLBACK_TEAM]);
    setActiveTeamIdState(FALLBACK_TEAM.id);
    setPlayers(FALLBACK_PLAYERS);
    setFixtures([FALLBACK_FIXTURE]);
    setActiveFixtureIdState(FALLBACK_FIXTURE.id);
    setIsDemoMode(true);
  }, []);

  const signOut = useCallback(async () => {
    await savePersistedPrefs({ user: null, activeTeamId: undefined, activeFixtureId: undefined });
    await signOutNativeGoogle();
    setCurrentUser(null);
    setIsDemoMode(false);
    setTeams([FALLBACK_TEAM]);
    setPlayers(FALLBACK_PLAYERS);
    setFixtures([FALLBACK_FIXTURE]);
  }, []);

  const deleteAccount = useCallback(async () => {
    if (!currentUser) return;
    const res = await authFetch('/api/account/me', { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to delete account');
    }
    await signOut();
    flashSync('Your account and all squad data have been permanently deleted.');
  }, [currentUser, authFetch, signOut, flashSync]);

  // ================= Team Actions =================
  const setActiveTeamId = useCallback(
    async (teamId: string) => {
      setActiveTeamIdState(teamId);
      const found = teams.find((t) => t.id === teamId);
      if (found && currentUser) {
        await savePersistedPrefs({ activeTeamId: teamId });
        await fetchTeamWorkspace(found, currentUser);
      }
    },
    [teams, currentUser, fetchTeamWorkspace]
  );

  const createTeam = useCallback(
    async (data: { name: string; ageGroup: string; pitchPlayerCount?: number }) => {
      const pitchCount = data.pitchPlayerCount || 7;
      const defaultForm =
        BUILT_IN_FORMATIONS.find((f) => f.pitchPlayerCount === pitchCount)?.name || '2-3-1';
      const payload: Partial<Team> = {
        name: data.name.trim(),
        ageGroup: data.ageGroup.trim() || 'U10',
        settings: {
          pitchPlayerCount: pitchCount,
          matchdaySquadCap: pitchCount + 3,
          subCount: 3,
          matchPeriodCount: 2,
          periodDurationMinutes: 25,
          targetGameTimePercent: 50,
          defaultFormation: defaultForm,
          customFormations: [],
          currentSeason: '2026/2027',
          seasons: ['2026/2027'],
          defaultSubIntervalMinutes: 10,
          subTimingMode: 'in_game',
          preserveLineupAcrossBreaks: true,
          midPeriodSubIntervalMinutes: 10,
        },
      };

      if (!currentUser) {
        const localTeam: Team = {
          ...(payload as Team),
          id: `team_${Date.now()}`,
          createdAt: new Date().toISOString(),
        };
        setTeams((prev) => [...prev, localTeam]);
        setActiveTeamIdState(localTeam.id);
        return localTeam;
      }

      const res = await authFetch('/api/teams', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to create team');
      }
      const created: Team = await res.json();
      setTeams((prev) => [...prev, created]);
      setActiveTeamIdState(created.id);
      setPlayers([]);
      setFixtures([]);
      flashSync(`Created team "${created.name}"`);
      return created;
    },
    [currentUser, authFetch, flashSync]
  );

  const updateTeam = useCallback(
    async (team: Team) => {
      setTeams((prev) => prev.map((t) => (t.id === team.id ? team : t)));
      if (!currentUser || team.id.startsWith('demo-')) return;
      const res = await authFetch(`/api/teams/${encodeURIComponent(team.id)}`, {
        method: 'PUT',
        body: JSON.stringify(team),
      });
      if (res.ok) {
        const saved: Team = await res.json();
        setTeams((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
        flashSync('Team settings saved');
      }
    },
    [currentUser, authFetch, flashSync]
  );

  const updateTeamSettings = useCallback(
    async (settings: TeamSettings) => {
      const updatedTeam: Team = {
        ...activeTeam,
        settings,
      };
      await updateTeam(updatedTeam);
    },
    [activeTeam, updateTeam]
  );

  const deleteTeam = useCallback(
    async (teamId: string) => {
      if (currentUser && !teamId.startsWith('demo-')) {
        const res = await authFetch(`/api/teams/${encodeURIComponent(teamId)}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Failed to delete team');
        }
      }
      const remaining = teams.filter((t) => t.id !== teamId);
      setTeams(remaining);
      if (remaining.length > 0) {
        await setActiveTeamId(remaining[0].id);
      }
      flashSync('Team deleted');
    },
    [currentUser, authFetch, teams, setActiveTeamId, flashSync]
  );

  const shareTeam = useCallback(
    async (email: string) => {
      if (!currentUser) throw new Error('Sign in to share teams with assistant coaches');
      const res = await authFetch(`/api/teams/${encodeURIComponent(activeTeam.id)}/share`, {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), role: 'coach' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to share team');
      }
      if (data.team) {
        setTeams((prev) => prev.map((t) => (t.id === data.team.id ? data.team : t)));
      }
      flashSync(`Shared team with ${email.trim()}`);
    },
    [currentUser, authFetch, activeTeam.id, flashSync]
  );

  const unshareTeam = useCallback(
    async (emailOrId: string) => {
      if (!currentUser) return;
      const res = await authFetch(
        `/api/teams/${encodeURIComponent(activeTeam.id)}/share/${encodeURIComponent(emailOrId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.team) {
        setTeams((prev) => prev.map((t) => (t.id === data.team.id ? data.team : t)));
        flashSync(`Removed ${emailOrId}`);
      }
    },
    [currentUser, authFetch, activeTeam.id, flashSync]
  );

  const addSeason = useCallback(
    async (seasonName: string) => {
      if (!seasonName.trim()) return;
      if (currentUser && !activeTeam.id.startsWith('demo-')) {
        const res = await authFetch(`/api/teams/${encodeURIComponent(activeTeam.id)}/seasons`, {
          method: 'POST',
          body: JSON.stringify({ season: seasonName.trim() }),
        });
        if (res.ok) {
          const updated: Team = await res.json();
          setTeams((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          flashSync(`Added season ${seasonName.trim()}`);
          return;
        }
      }
      const seasons = Array.from(new Set([...(activeTeam.settings.seasons || []), seasonName.trim()]));
      await updateTeamSettings({
        ...activeTeam.settings,
        seasons,
        currentSeason: seasonName.trim(),
      });
    },
    [currentUser, activeTeam, authFetch, updateTeamSettings, flashSync]
  );

  // ================= Player Actions =================
  const createPlayer = useCallback(
    async (data: Partial<Player>) => {
      const payload: Partial<Player> = {
        ...data,
        teamId: activeTeam.id,
        preferredPositions:
          data.preferredPositions && data.preferredPositions.length > 0
            ? data.preferredPositions
            : ['Midfield'],
        unavailableDates: data.unavailableDates || [],
      };

      if (!currentUser || activeTeam.id.startsWith('demo-')) {
        const localPlayer: Player = {
          id: `p_${Date.now()}`,
          teamId: activeTeam.id,
          name: (data.name || 'New Player').trim(),
          squadNumber: data.squadNumber,
          preferredPositions: payload.preferredPositions!,
          unavailableDates: [],
          matchesPlayed: 0,
          totalMinutesPlayed: 0,
        };
        setPlayers((prev) => [...prev, localPlayer]);
        return localPlayer;
      }

      const res = await authFetch('/api/players', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to add player');
      }
      const saved: Player = await res.json();
      setPlayers((prev) => [...prev, saved]);
      flashSync(`Added ${saved.name}`);
      return saved;
    },
    [activeTeam.id, currentUser, authFetch, flashSync]
  );

  const bulkCreatePlayers = useCallback(
    async (playersData: Partial<Player>[]) => {
      if (playersData.length === 0) return;
      if (!currentUser || activeTeam.id.startsWith('demo-')) {
        const created = playersData.map((p, idx) => ({
          id: `p_${Date.now()}_${idx}`,
          teamId: activeTeam.id,
          name: (p.name || 'Player').trim(),
          squadNumber: p.squadNumber,
          preferredPositions: p.preferredPositions || ['Midfield'],
          unavailableDates: [],
          matchesPlayed: 0,
          totalMinutesPlayed: 0,
        }));
        setPlayers((prev) => [...prev, ...created]);
        return;
      }

      const res = await authFetch('/api/players/bulk', {
        method: 'POST',
        body: JSON.stringify({ teamId: activeTeam.id, players: playersData }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Bulk import failed');
      }
      const saved: Player[] = await res.json();
      setPlayers((prev) => [...prev, ...saved]);
      flashSync(`Imported ${saved.length} players`);
    },
    [activeTeam.id, currentUser, authFetch, flashSync]
  );

  const updatePlayer = useCallback(
    async (player: Player) => {
      setPlayers((prev) => prev.map((p) => (p.id === player.id ? player : p)));
      if (!currentUser || player.id.startsWith('p') && activeTeam.id.startsWith('demo-')) return;
      const res = await authFetch(`/api/players/${encodeURIComponent(player.id)}`, {
        method: 'PUT',
        body: JSON.stringify(player),
      });
      if (res.ok) {
        const saved: Player = await res.json();
        setPlayers((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
        flashSync(`Updated ${saved.name}`);
      }
    },
    [currentUser, activeTeam.id, authFetch, flashSync]
  );

  const deletePlayer = useCallback(
    async (playerId: string) => {
      setPlayers((prev) => prev.filter((p) => p.id !== playerId));
      if (!currentUser || activeTeam.id.startsWith('demo-')) return;
      await authFetch(`/api/players/${encodeURIComponent(playerId)}`, { method: 'DELETE' });
      flashSync('Player removed');
    },
    [currentUser, activeTeam.id, authFetch, flashSync]
  );

  const togglePlayerAvailability = useCallback(
    async (playerId: string, dateStr: string) => {
      const target = players.find((p) => p.id === playerId);
      if (!target || !dateStr) return;
      const unavailable = target.unavailableDates || [];
      const nextDates = unavailable.includes(dateStr)
        ? unavailable.filter((d) => d !== dateStr)
        : [...unavailable, dateStr];
      await updatePlayer({
        ...target,
        unavailableDates: nextDates,
      });
    },
    [players, updatePlayer]
  );

  // ================= Fixture & Match Squad Actions =================
  const setActiveFixtureId = useCallback(
    async (fixtureId: string) => {
      setActiveFixtureIdState(fixtureId);
      setActivePeriod(1);
      setSelectedSwapSource(null);
      await savePersistedPrefs({ activeFixtureId: fixtureId });
    },
    []
  );

  const createFixture = useCallback(
    async (data: Partial<Fixture>) => {
      const payload: Partial<Fixture> = {
        ...data,
        teamId: activeTeam.id,
        season: data.season || activeTeam.settings.currentSeason || '2026/2027',
        venue: data.venue || 'Home',
        status: data.status || 'Upcoming',
        formation: data.formation || activeTeam.settings.defaultFormation || '2-3-1',
      };

      if (!currentUser || activeTeam.id.startsWith('demo-')) {
        const localFix: Fixture = {
          id: `fix_${Date.now()}`,
          teamId: activeTeam.id,
          opponent: (data.opponent || 'Opponent').trim(),
          date: data.date || new Date().toISOString().slice(0, 10),
          venue: payload.venue!,
          status: payload.status!,
          kickOffTime: data.kickOffTime || '10:00',
          meetTime: data.meetTime,
          formation: payload.formation,
        };
        setFixtures((prev) => [...prev, localFix]);
        setActiveFixtureIdState(localFix.id);
        return localFix;
      }

      const res = await authFetch('/api/fixtures', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to create fixture');
      }
      const saved: Fixture = await res.json();
      setFixtures((prev) => [...prev, saved]);
      setActiveFixtureIdState(saved.id);
      flashSync(`Created fixture vs ${saved.opponent}`);
      return saved;
    },
    [activeTeam, currentUser, authFetch, flashSync]
  );

  const updateFixture = useCallback(
    async (fixture: Fixture) => {
      const normalizedLocal = normalizeFixture(fixture, activeTeam.id);
      setFixtures((prev) => prev.map((f) => (f.id === fixture.id ? normalizedLocal : f)));
      if (!currentUser || fixture.id.startsWith('demo-')) return;
      const res = await authFetch(`/api/fixtures/${encodeURIComponent(fixture.id)}`, {
        method: 'PUT',
        body: JSON.stringify(normalizedLocal),
      });
      if (res.ok) {
        const saved: Fixture = await res.json();
        const normalizedSaved = normalizeFixture(saved, activeTeam.id);
        setFixtures((prev) => prev.map((f) => (f.id === normalizedSaved.id ? normalizedSaved : f)));
        flashSync('Fixture updated');
      }
    },
    [currentUser, activeTeam.id, authFetch, flashSync]
  );

  const deleteFixture = useCallback(
    async (fixtureId: string) => {
      const remaining = fixtures.filter((f) => f.id !== fixtureId);
      setFixtures(remaining);
      if (activeFixtureId === fixtureId) {
        const nextActive = selectNearestActiveFixture(remaining);
        if (nextActive) {
          setActiveFixtureIdState(nextActive.id);
        }
      }
      if (!currentUser || fixtureId.startsWith('demo-')) return;
      await authFetch(`/api/fixtures/${encodeURIComponent(fixtureId)}`, { method: 'DELETE' });
      flashSync('Fixture deleted');
    },
    [fixtures, activeFixtureId, currentUser, authFetch, flashSync]
  );

  const updateMatchSquad = useCallback(
    async (matchSquad: MatchSquad) => {
      const normalizedSquad = normalizeMatchSquad(matchSquad) || matchSquad;
      setFixtures((prev) =>
        prev.map((f) => (f.id === activeFixture.id ? { ...f, matchSquad: normalizedSquad } : f))
      );
      if (!currentUser || activeFixture.id.startsWith('demo-')) return;
      const res = await authFetch(
        `/api/fixtures/${encodeURIComponent(activeFixture.id)}/squad`,
        {
          method: 'PUT',
          body: JSON.stringify(normalizedSquad),
        }
      );
      if (res.ok) {
        const saved: Fixture = await res.json();
        const normalizedSaved = normalizeFixture(saved, activeTeam.id);
        setFixtures((prev) => prev.map((f) => (f.id === normalizedSaved.id ? normalizedSaved : f)));
      }
    },
    [activeFixture.id, activeTeam.id, currentUser, authFetch]
  );

  const setMatchCaptain = useCallback(
    async (captainId?: string) => {
      const nextCaptain = activeFixture.captainId === captainId ? undefined : captainId;
      setFixtures((prev) =>
        prev.map((f) => (f.id === activeFixture.id ? { ...f, captainId: nextCaptain } : f))
      );
      if (!currentUser || activeFixture.id.startsWith('demo-')) return;
      await authFetch(`/api/fixtures/${encodeURIComponent(activeFixture.id)}/captain`, {
        method: 'PUT',
        body: JSON.stringify({ captainId: nextCaptain }),
      });
      flashSync(nextCaptain ? 'Match captain assigned' : 'Match captain cleared');
    },
    [activeFixture, currentUser, authFetch, flashSync]
  );

  const setPlayerOfTheMatch = useCallback(
    async (playerIds: string[], targetFixtureId?: string) => {
      const fixId = targetFixtureId || activeFixture.id;
      const uniqueIds = Array.from(new Set(playerIds.filter(Boolean)));
      setFixtures((prev) =>
        prev.map((f) =>
          f.id === fixId
            ? {
                ...f,
                playerOfTheMatchIds: uniqueIds,
                playerOfTheMatchId: uniqueIds[0] || undefined,
              }
            : f
        )
      );
      if (!currentUser || fixId.startsWith('demo-')) return;
      const res = await authFetch(`/api/fixtures/${encodeURIComponent(fixId)}/player-of-the-match`, {
        method: 'PUT',
        body: JSON.stringify({
          playerOfTheMatchIds: uniqueIds,
          playerOfTheMatchId: uniqueIds[0] || undefined,
        }),
      });
      if (res.ok) {
        const saved: Fixture = await res.json();
        setFixtures((prev) => prev.map((f) => (f.id === saved.id ? saved : f)));
        flashSync('Player(s) of the Match saved');
      }
    },
    [activeFixture.id, currentUser, authFetch, flashSync]
  );

  const toggleFixedPlayerPosition = useCallback(
    async (playerId: string, positionCode?: string) => {
      const existingFixed = {
        ...(activeFixture.fixedPlayerPositions || {}),
        ...(activeFixture.matchSquad?.fixedPlayerPositions || {}),
      };
      if (existingFixed[playerId]) {
        delete existingFixed[playerId];
      } else {
        const currentPeriodLineup = activeFixture.matchSquad?.lineupsByPeriod.find(
          (l) => l.period === activePeriod
        );
        const onPitchSlot = currentPeriodLineup?.onPitch.find((op) => op.playerId === playerId);
        existingFixed[playerId] = positionCode || onPitchSlot?.position || 'GK';
      }

      setFixtures((prev) =>
        prev.map((f) =>
          f.id === activeFixture.id
            ? {
                ...f,
                fixedPlayerPositions: existingFixed,
                matchSquad: f.matchSquad
                  ? { ...f.matchSquad, fixedPlayerPositions: existingFixed }
                  : f.matchSquad,
              }
            : f
        )
      );

      if (!currentUser || activeFixture.id.startsWith('demo-')) return;
      await authFetch(`/api/fixtures/${encodeURIComponent(activeFixture.id)}/fixed-positions`, {
        method: 'PUT',
        body: JSON.stringify({ fixedPlayerPositions: existingFixed }),
      });
      flashSync(
        existingFixed[playerId]
          ? `Locked in ${existingFixed[playerId]} all match`
          : 'Position lock removed'
      );
    },
    [activeFixture, activePeriod, currentUser, authFetch, flashSync]
  );

  const togglePlayerInMatchSquad = useCallback(
    async (playerId: string) => {
      const currentSquad: MatchSquad = activeFixture.matchSquad || {
        selectedPlayerIds: players.map((p) => p.id),
        lineupsByPeriod: [],
      };
      const isSelected = currentSquad.selectedPlayerIds.includes(playerId);
      let nextSelected: string[];
      let nextLineups = currentSquad.lineupsByPeriod.map((lp) => ({
        ...lp,
        onPitch: [...lp.onPitch],
        bench: [...lp.bench],
      }));

      if (isSelected) {
        nextSelected = currentSquad.selectedPlayerIds.filter((id) => id !== playerId);
        nextLineups = nextLineups.map((lp) => ({
          ...lp,
          onPitch: lp.onPitch.filter((op) => op.playerId !== playerId),
          bench: lp.bench.filter((id) => id !== playerId),
        }));
      } else {
        nextSelected = [...currentSquad.selectedPlayerIds, playerId];
        nextLineups = nextLineups.map((lp) => ({
          ...lp,
          bench: lp.bench.includes(playerId) || lp.onPitch.some((op) => op.playerId === playerId)
            ? lp.bench
            : [...lp.bench, playerId],
        }));
      }

      await updateMatchSquad({
        ...currentSquad,
        selectedPlayerIds: nextSelected,
        lineupsByPeriod: nextLineups,
      });
    },
    [activeFixture.matchSquad, players, updateMatchSquad]
  );

  const changeFormation = useCallback(
    async (formationName: string) => {
      await updateFixture({
        ...activeFixture,
        formation: formationName,
      });
    },
    [activeFixture, updateFixture]
  );

  // Tap-to-swap pitch <-> pitch, pitch <-> bench, bench <-> rested
  const handleTapPlayerNode = useCallback(
    async (target: SwapSource) => {
      await triggerTouchlineHaptic('swap');
      if (!selectedSwapSource) {
        setSelectedSwapSource(target);
        return;
      }
      if (selectedSwapSource.playerId === target.playerId) {
        setSelectedSwapSource(null);
        return;
      }

      if (!activeFixture.matchSquad) {
        setSelectedSwapSource(null);
        return;
      }

      const updatedLineups = activeFixture.matchSquad.lineupsByPeriod.map((lp) => {
        if (lp.period !== activePeriod) return lp;
        const onPitch = lp.onPitch.map((op) => ({ ...op }));
        const bench = [...lp.bench];

        const srcPitchIdx = onPitch.findIndex((op) => op.playerId === selectedSwapSource.playerId);
        const tgtPitchIdx = onPitch.findIndex((op) => op.playerId === target.playerId);
        const srcBenchIdx = bench.indexOf(selectedSwapSource.playerId);
        const tgtBenchIdx = bench.indexOf(target.playerId);

        if (srcPitchIdx !== -1 && tgtPitchIdx !== -1) {
          const tempId = onPitch[srcPitchIdx].playerId;
          onPitch[srcPitchIdx].playerId = onPitch[tgtPitchIdx].playerId;
          onPitch[tgtPitchIdx].playerId = tempId;
        } else if (srcPitchIdx !== -1 && tgtBenchIdx !== -1) {
          const pitchPlayerId = onPitch[srcPitchIdx].playerId;
          onPitch[srcPitchIdx].playerId = bench[tgtBenchIdx];
          bench[tgtBenchIdx] = pitchPlayerId;
        } else if (srcBenchIdx !== -1 && tgtPitchIdx !== -1) {
          const benchPlayerId = bench[srcBenchIdx];
          bench[srcBenchIdx] = onPitch[tgtPitchIdx].playerId;
          onPitch[tgtPitchIdx].playerId = benchPlayerId;
        }

        return { ...lp, onPitch, bench };
      });

      setSelectedSwapSource(null);
      await updateMatchSquad({
        ...activeFixture.matchSquad,
        lineupsByPeriod: updatedLineups,
      });
    },
    [selectedSwapSource, activeFixture.matchSquad, activePeriod, updateMatchSquad]
  );

  // Server-backed Fair Rotation Engine (`POST /api/fixtures/:id/auto-rotate`)
  const autoRotateLineup = useCallback(
    async (selectedPlayerIds?: string[]) => {
      await triggerTouchlineHaptic('whistle');
      const idsToUse =
        selectedPlayerIds ||
        activeFixture.matchSquad?.selectedPlayerIds ||
        players
          .filter((p) => !(p.unavailableDates || []).includes(activeFixture.date))
          .map((p) => p.id);

      if (currentUser && !activeFixture.id.startsWith('demo-')) {
        setLoading(true);
        try {
          const res = await authFetch(
            `/api/fixtures/${encodeURIComponent(activeFixture.id)}/auto-rotate`,
            {
              method: 'POST',
              body: JSON.stringify({ selectedPlayerIds: idsToUse }),
            }
          );
          if (res.ok) {
            const data = await res.json();
            if (data.fixture) {
              const normalizedFix = normalizeFixture(data.fixture, activeTeam.id);
              setFixtures((prev) =>
                prev.map((f) => (f.id === normalizedFix.id ? normalizedFix : f))
              );
              flashSync('Fair rotation generated & saved');
              return;
            }
          }
        } catch (err: any) {
          setErrorMessage(err?.message || 'Error generating fair rotation');
        } finally {
          setLoading(false);
        }
      }

      // Offline / Demo fallback fair rotation
      const periodCount = activeFixture.matchPeriodCount || activeTeam.settings.matchPeriodCount || 2;
      const positions = activeFormation.positions;
      const fixedMap = activeFixture.fixedPlayerPositions || activeFixture.matchSquad?.fixedPlayerPositions || {};

      const lineupsByPeriod = Array.from({ length: periodCount }, (_, idx) => {
        const period = idx + 1;
        const rotatedIds = [...idsToUse.slice((idx * 2) % Math.max(1, idsToUse.length)), ...idsToUse.slice(0, (idx * 2) % Math.max(1, idsToUse.length))];
        const used = new Set<string>();
        const onPitch = positions.map((pos) => {
          const lockedPlayerId = Object.keys(fixedMap).find((pid) => fixedMap[pid] === pos.code && idsToUse.includes(pid));
          if (lockedPlayerId && !used.has(lockedPlayerId)) {
            used.add(lockedPlayerId);
            return { position: pos.code, playerId: lockedPlayerId };
          }
          const candidate = rotatedIds.find((pid) => !used.has(pid) && !fixedMap[pid]) || rotatedIds.find((pid) => !used.has(pid)) || '';
          used.add(candidate);
          return { position: pos.code, playerId: candidate };
        });
        const bench = idsToUse.filter((pid) => !used.has(pid));
        return { period, onPitch, bench };
      });

      await updateMatchSquad({
        selectedPlayerIds: idsToUse,
        fixedPlayerPositions: fixedMap,
        lineupsByPeriod,
        plannedInGameSubs: activeFixture.matchSquad?.plannedInGameSubs || [],
      });
      flashSync('Fair rotation generated');
    },
    [activeFixture, activeTeam, activeFormation, players, currentUser, authFetch, updateMatchSquad, flashSync]
  );

  const resetMatchSheet = useCallback(async () => {
    const emptySquad: MatchSquad = {
      selectedPlayerIds: activeFixture.matchSquad?.selectedPlayerIds || players.map((p) => p.id),
      lineupsByPeriod: [],
      plannedInGameSubs: [],
    };
    await updateMatchSquad(emptySquad);
    flashSync('Match sheet cleared');
  }, [activeFixture.matchSquad, players, updateMatchSquad, flashSync]);

  // Suggested Rolling Substitutions Engine (`GET /api/fixtures/:id/suggested-subs`)
  const fetchSuggestedSubs = useCallback(
    async (
      intervalMinutes: number,
      subsPerWindow: SubsPerWindowOption,
      ensureEveryoneSubbedOnce: boolean,
      fromPeriod?: number,
      fromMinute?: number
    ): Promise<SuggestedSubPlan[]> => {
      const periodDur =
        activeFixture.periodDurationMinutes || activeTeam.settings.periodDurationMinutes || 25;
      if (currentUser && !activeFixture.id.startsWith('demo-')) {
        let qs = `interval=${encodeURIComponent(
          String(intervalMinutes)
        )}&subsPerWindow=${encodeURIComponent(
          String(subsPerWindow)
        )}&ensureEveryoneSubbedOnce=${encodeURIComponent(String(ensureEveryoneSubbedOnce))}`;
        if (fromPeriod !== undefined) {
          qs += `&fromPeriod=${encodeURIComponent(String(fromPeriod))}`;
        }
        if (fromMinute !== undefined) {
          qs += `&fromMinute=${encodeURIComponent(String(fromMinute))}`;
        }
        const res = await authFetch(
          `/api/fixtures/${encodeURIComponent(activeFixture.id)}/suggested-subs?${qs}`
        );
        if (res.ok) {
          const data = await res.json();
          const normalized = normalizeSuggestedSubPlans(data?.plans, periodDur);
          if (normalized.length > 0) {
            return normalized;
          }
        }
      }

      // Local fallback suggested sub generator (with continuous lineup continuity across periods)
      const plans: SuggestedSubPlan[] = [];
      const lineups = activeFixture.matchSquad?.lineupsByPeriod || [];
      const startP = Math.max(1, fromPeriod ?? 1);
      const startMin = Math.max(0, Math.min(periodDur - 1, fromMinute ?? 0));
      const startLineup = lineups.find((l) => l.period === startP) || lineups[0];
      if (!startLineup) return plans;

      let currentOnPitch = startLineup.onPitch.map((op) => ({ ...op }));
      let benchQueue = [...startLineup.bench];
      const periodCount =
        activeFixture.matchPeriodCount ||
        activeTeam.settings.matchPeriodCount ||
        lineups.length ||
        2;

      for (let pIdx = 0; pIdx < periodCount; pIdx++) {
        const periodNum = pIdx + 1;
        if (periodNum < startP) continue;
        if (benchQueue.length === 0) continue;
        const firstMark = periodNum === startP ? startMin + intervalMinutes : intervalMinutes;
        for (let min = firstMark; min < periodDur; min += intervalMinutes) {
          const pitchOutfield = currentOnPitch.filter((op) => op.position !== 'GK');
          const count =
            subsPerWindow === 'all_bench'
              ? benchQueue.length
              : subsPerWindow === 'auto'
              ? Math.min(2, benchQueue.length)
              : Math.min(Number(subsPerWindow) || 1, benchQueue.length);
          const swaps = [];
          const nextBench = [...benchQueue];
          for (let i = 0; i < count; i++) {
            const onId = nextBench.shift();
            const offSlot = pitchOutfield[i];
            if (!onId || !offSlot) continue;
            swaps.push({
              offPlayerId: offSlot.playerId,
              offPlayerName: playerMap.get(offSlot.playerId)?.name || 'Player',
              onPlayerId: onId,
              onPlayerName: playerMap.get(onId)?.name || 'Player',
              position: offSlot.position,
              reason: 'Fair rolling rotation',
            });
            currentOnPitch = currentOnPitch.map((op) =>
              op.playerId === offSlot.playerId ? { ...op, playerId: onId } : op
            );
            nextBench.push(offSlot.playerId);
          }
          benchQueue = nextBench;
          if (swaps.length > 0) {
            plans.push({
              period: periodNum,
              minuteMark: (periodNum - 1) * periodDur + min,
              periodMinute: min,
              swaps,
            });
          }
        }
      }
      return plans;
    },
    [currentUser, activeFixture, activeTeam, authFetch, playerMap]
  );

  const applySuggestedPlansToSchedule = useCallback(
    async (plans: SuggestedSubPlan[], fromPeriod?: number) => {
      if (!activeFixture.matchSquad) return;
      const generatedSubs: PlannedInGameSub[] = [];
      for (const plan of plans) {
        for (let i = 0; i < plan.swaps.length; i++) {
          const s = plan.swaps[i];
          generatedSubs.push({
            id: `sub_${plan.period}_${plan.periodMinute}_${i}_${Date.now()}`,
            period: plan.period,
            targetMinute: plan.periodMinute,
            matchMinute: plan.minuteMark,
            offPlayerId: s.offPlayerId,
            onPlayerId: s.onPlayerId,
            playerOutId: s.offPlayerId,
            playerInId: s.onPlayerId,
            position: s.position,
            executed: false,
          });
        }
      }

      const preservedSubs =
        fromPeriod && fromPeriod > 1
          ? (activeFixture.matchSquad.plannedInGameSubs || []).filter(
              (s) => s.period < fromPeriod || s.executed
            )
          : (activeFixture.matchSquad.plannedInGameSubs || []).filter((s) => s.executed);

      const plannedInGameSubs = [...preservedSubs, ...generatedSubs].sort(
        (a, b) => a.period - b.period || a.targetMinute - b.targetMinute
      );

      // Simulate planned swaps chronologically across periods so each future period starts with
      // the exact lineup that finished the previous period (without overwriting live activePeriod lineup).
      const existingLineups = activeFixture.matchSquad.lineupsByPeriod || [];
      let updatedLineups = existingLineups;
      const anchorPeriod = fromPeriod || 1;
      if (existingLineups.length > 0) {
        const sortedLineups = [...existingLineups].sort((a, b) => a.period - b.period);
        const anchorLineup = sortedLineups.find((l) => l.period === anchorPeriod) || sortedLineups[0];
        let runningOnPitch = anchorLineup.onPitch.map((op) => ({ ...op }));
        let runningBench = [...anchorLineup.bench];

        updatedLineups = sortedLineups.map((lp) => {
          if (lp.period < anchorPeriod) {
            return lp;
          }
          const periodStartOnPitch =
            lp.period === anchorPeriod
              ? lp.onPitch.map((op) => ({ ...op }))
              : runningOnPitch.map((op) => ({ ...op }));
          const periodStartBench =
            lp.period === anchorPeriod ? [...lp.bench] : [...runningBench];

          runningOnPitch = periodStartOnPitch.map((op) => ({ ...op }));
          runningBench = [...periodStartBench];

          const periodPlans = plans
            .filter((p) => p.period === lp.period)
            .sort((a, b) => a.periodMinute - b.periodMinute);

          for (const plan of periodPlans) {
            for (const sw of plan.swaps) {
              runningOnPitch = runningOnPitch.map((op) =>
                op.playerId === sw.offPlayerId ? { ...op, playerId: sw.onPlayerId } : op
              );
              runningBench = runningBench.map((bid) =>
                bid === sw.onPlayerId ? sw.offPlayerId : bid
              );
            }
          }

          return {
            ...lp,
            onPitch: periodStartOnPitch,
            bench: periodStartBench,
            subs: periodStartBench,
          };
        });
      }

      await updateMatchSquad({
        ...activeFixture.matchSquad,
        lineupsByPeriod: updatedLineups,
        plannedInGameSubs,
      });
      flashSync(`Synced ${generatedSubs.length} scheduled subs to Live Match`);
    },
    [activeFixture.matchSquad, updateMatchSquad, flashSync]
  );

  const addCustomScheduledSub = useCallback(
    async (sub: Omit<PlannedInGameSub, 'id'>) => {
      if (!activeFixture.matchSquad) return;
      const newSub: PlannedInGameSub = {
        ...sub,
        id: `sub_custom_${Date.now()}`,
      };
      const nextSubs = [...(activeFixture.matchSquad.plannedInGameSubs || []), newSub].sort(
        (a, b) => a.period - b.period || a.targetMinute - b.targetMinute
      );
      await updateMatchSquad({
        ...activeFixture.matchSquad,
        plannedInGameSubs: nextSubs,
      });
      flashSync('Added scheduled substitution');
    },
    [activeFixture.matchSquad, updateMatchSquad, flashSync]
  );

  const removeScheduledSub = useCallback(
    async (subId: string) => {
      if (!activeFixture.matchSquad) return;
      const nextSubs = (activeFixture.matchSquad.plannedInGameSubs || []).filter(
        (s) => s.id !== subId
      );
      await updateMatchSquad({
        ...activeFixture.matchSquad,
        plannedInGameSubs: nextSubs,
      });
    },
    [activeFixture.matchSquad, updateMatchSquad]
  );

  const triggerEarlyDeparture = useCallback(
    async (
      departedPlayerId: string,
      departurePeriod: number,
      reason: 'injured' | 'left_early' | 'unwell',
      replacementPlayerId?: string,
      minute?: number
    ) => {
      if (currentUser && !activeFixture.id.startsWith('demo-')) {
        const res = await authFetch(
          `/api/fixtures/${encodeURIComponent(activeFixture.id)}/early-departure`,
          {
            method: 'POST',
            body: JSON.stringify({
              departedPlayerId,
              departurePeriod,
              reason,
              replacementPlayerId,
              minute: minute ?? Math.floor(elapsedSeconds / 60),
            }),
          }
        );
        if (res.ok) {
          const data = await res.json();
          if (data.fixture) {
            const normalizedFix = normalizeFixture(data.fixture, activeTeam.id);
            setFixtures((prev) =>
              prev.map((f) => (f.id === normalizedFix.id ? normalizedFix : f))
            );
            flashSync('Remaining periods rebalanced for early departure');
            return;
          }
        }
      }
      await togglePlayerInMatchSquad(departedPlayerId);
      flashSync('Player removed from remaining periods');
    },
    [currentUser, activeFixture.id, elapsedSeconds, authFetch, togglePlayerInMatchSquad, flashSync]
  );

  // ================= Live Match & Post-Match Actions =================
  const subIntervalMinutes =
    liveSubIntervalOverride ||
    activeFixture.liveMatchState?.subIntervalMinutes ||
    activeTeam.settings.defaultSubIntervalMinutes ||
    10;

  const togglePeriodTimer = useCallback(async () => {
    await triggerTouchlineHaptic('whistle');
    if (!isTimerRunning) {
      setIsTimerRunning(true);
      const plannedSubs = activeFixture.matchSquad?.plannedInGameSubs || [];
      const scheduledCount = await scheduleLiveMatchAlarms({
        fixture: activeFixture,
        activePeriod,
        currentElapsedSeconds: elapsedSeconds,
        periodDurationSeconds,
        plannedSubs,
        playerMap,
        subIntervalMinutes,
        buzzerAnchorSeconds,
      });
      setScheduledAlarmsCount(scheduledCount);
    } else {
      setIsTimerRunning(false);
      await cancelScheduledMatchAlarms();
      setScheduledAlarmsCount(0);
    }
  }, [
    isTimerRunning,
    activeFixture,
    activePeriod,
    periodDurationSeconds,
    elapsedSeconds,
    playerMap,
    subIntervalMinutes,
    buzzerAnchorSeconds,
  ]);

  const resetPeriodTimer = useCallback(async () => {
    setIsTimerRunning(false);
    setElapsedSeconds(0);
    setBuzzerAnchorSeconds(0);
    await cancelScheduledMatchAlarms();
    setScheduledAlarmsCount(0);
  }, []);

  const restartRotationBuzzer = useCallback(async () => {
    await triggerTouchlineHaptic('whistle');
    const anchorSec = elapsedSeconds;
    setBuzzerAnchorSeconds(anchorSec);

    let nextPlannedSubs = activeFixture.matchSquad?.plannedInGameSubs || [];
    const activeUnexecuted = nextPlannedSubs
      .filter((s) => s.period === activePeriod && !s.executed)
      .sort((a, b) => a.targetMinute - b.targetMinute);

    if (activeUnexecuted.length > 0 && activeFixture.matchSquad) {
      const periodDurMins = Math.max(1, Math.round(periodDurationSeconds / 60));
      const maxTargetMin = Math.max(1, periodDurMins - 0.5);
      const intervalSecs = subIntervalMinutes * 60;
      const newFirstMin = Math.min(
        maxTargetMin,
        Number(((anchorSec + intervalSecs) / 60).toFixed(2))
      );
      const deltaMin = newFirstMin - activeUnexecuted[0].targetMinute;

      nextPlannedSubs = nextPlannedSubs.map((s) => {
        if (s.period !== activePeriod || s.executed) return s;
        const shiftedMin = Math.max(
          1,
          Math.min(maxTargetMin, Number((s.targetMinute + deltaMin).toFixed(2)))
        );
        return {
          ...s,
          targetMinute: shiftedMin,
          matchMinute: Math.round((activePeriod - 1) * periodDurMins + shiftedMin),
        };
      });

      await updateMatchSquad({
        ...activeFixture.matchSquad,
        plannedInGameSubs: nextPlannedSubs,
      });
    }

    if (isTimerRunning) {
      const scheduledCount = await scheduleLiveMatchAlarms({
        fixture: activeFixture,
        activePeriod,
        currentElapsedSeconds: elapsedSeconds,
        periodDurationSeconds,
        plannedSubs: nextPlannedSubs,
        playerMap,
        subIntervalMinutes,
        buzzerAnchorSeconds: anchorSec,
      });
      setScheduledAlarmsCount(scheduledCount);
    }

    flashSync('Rotation buzzer restarted');
  }, [
    elapsedSeconds,
    activeFixture,
    activePeriod,
    periodDurationSeconds,
    subIntervalMinutes,
    isTimerRunning,
    playerMap,
    updateMatchSquad,
    flashSync,
  ]);

  const reconfigureLiveSubSchedule = useCallback(
    async ({
      intervalMinutes,
      plansToApply,
      clearRemainingSchedule,
    }: {
      intervalMinutes: number;
      plansToApply?: SuggestedSubPlan[];
      clearRemainingSchedule?: boolean;
    }) => {
      const clampedInterval = Math.max(3, Math.min(45, Math.round(intervalMinutes)));
      const anchorSec = elapsedSeconds;
      setLiveSubIntervalOverride(clampedInterval);
      setBuzzerAnchorSeconds(anchorSec);

      let latestPlannedSubs = activeFixture.matchSquad?.plannedInGameSubs || [];

      if (clearRemainingSchedule && activeFixture.matchSquad) {
        const preserved = latestPlannedSubs.filter(
          (s) => s.period < activePeriod || Boolean(s.executed)
        );
        latestPlannedSubs = preserved;
        await updateMatchSquad({
          ...activeFixture.matchSquad,
          plannedInGameSubs: preserved,
        });
      } else if (plansToApply && plansToApply.length > 0 && activeFixture.matchSquad) {
        await applySuggestedPlansToSchedule(plansToApply, activePeriod);
        latestPlannedSubs = plansToApply.flatMap((plan, pIdx) =>
          plan.swaps.map((sw, sIdx) => ({
            id: `sub_${plan.period}_${plan.periodMinute}_${pIdx}_${sIdx}`,
            period: plan.period,
            targetMinute: plan.periodMinute,
            matchMinute: plan.minuteMark,
            offPlayerId: sw.offPlayerId,
            onPlayerId: sw.onPlayerId,
            playerOutId: sw.offPlayerId,
            playerInId: sw.onPlayerId,
            position: sw.position,
            executed: false,
          }))
        );
      }

      if (isTimerRunning) {
        const scheduledCount = await scheduleLiveMatchAlarms({
          fixture: activeFixture,
          activePeriod,
          currentElapsedSeconds: elapsedSeconds,
          periodDurationSeconds,
          plannedSubs: latestPlannedSubs,
          playerMap,
          subIntervalMinutes: clampedInterval,
          buzzerAnchorSeconds: anchorSec,
        });
        setScheduledAlarmsCount(scheduledCount);
      }

      flashSync(`Sub schedule updated (${clampedInterval}m)`);
    },
    [
      elapsedSeconds,
      activeFixture,
      activePeriod,
      isTimerRunning,
      periodDurationSeconds,
      playerMap,
      updateMatchSquad,
      applySuggestedPlansToSchedule,
      flashSync,
    ]
  );

  const executePlannedSub = useCallback(
    async (sub: PlannedInGameSub) => {
      await triggerTouchlineHaptic('swap');
      if (!activeFixture.matchSquad) return;

      const preserveAcrossBreaks =
        activeTeam.settings.preserveLineupAcrossBreaks !== false ||
        (activeFixture.matchSquad.plannedInGameSubs || []).length > 0;

      let liveTargetOnPitch: { position: string; playerId: string }[] | null = null;
      let liveTargetBench: string[] | null = null;

      const sortedLineups = [...activeFixture.matchSquad.lineupsByPeriod].sort(
        (a, b) => a.period - b.period
      );

      const updatedLineups = sortedLineups.map((lp) => {
        if (lp.period < sub.period) return lp;
        if (lp.period === sub.period) {
          const onPitch = lp.onPitch.map((op) =>
            op.playerId === sub.offPlayerId ? { ...op, playerId: sub.onPlayerId } : op
          );
          const bench = lp.bench.map((bid) => (bid === sub.onPlayerId ? sub.offPlayerId : bid));
          liveTargetOnPitch = onPitch;
          liveTargetBench = bench;
          return { ...lp, onPitch, bench, subs: bench };
        }
        // Carry forward live pitch & bench state to subsequent periods so switching to 2nd Half
        // never resets or scrambles the players on the pitch.
        if (preserveAcrossBreaks && liveTargetOnPitch && liveTargetBench) {
          return {
            ...lp,
            onPitch: liveTargetOnPitch.map((op) => ({ ...op })),
            bench: [...liveTargetBench],
            subs: [...liveTargetBench],
          };
        }
        const onPitch = lp.onPitch.map((op) =>
          op.playerId === sub.offPlayerId ? { ...op, playerId: sub.onPlayerId } : op
        );
        const bench = lp.bench.map((bid) => (bid === sub.onPlayerId ? sub.offPlayerId : bid));
        return { ...lp, onPitch, bench, subs: bench };
      });

      const updatedSubs = (activeFixture.matchSquad.plannedInGameSubs || []).map((s) =>
        s.id === sub.id ? { ...s, executed: true } : s
      );
      await updateMatchSquad({
        ...activeFixture.matchSquad,
        lineupsByPeriod: updatedLineups,
        plannedInGameSubs: updatedSubs,
      });
      flashSync(
        `Sub executed: ${playerMap.get(sub.onPlayerId)?.name || 'ON'} ⇄ ${
          playerMap.get(sub.offPlayerId)?.name || 'OFF'
        }`
      );
    },
    [activeFixture.matchSquad, activeTeam.settings.preserveLineupAcrossBreaks, updateMatchSquad, playerMap, flashSync]
  );

  const executeImmediateCustomSub = useCallback(
    async ({
      offPlayerId,
      onPlayerId,
      period,
      minute,
    }: {
      offPlayerId: string;
      onPlayerId: string;
      period?: number;
      minute?: number;
    }) => {
      await triggerTouchlineHaptic('swap');
      if (!activeFixture.matchSquad) return;
      const targetPeriod = period ?? activePeriod;
      const periodDur =
        activeFixture.periodDurationMinutes || activeTeam.settings.periodDurationMinutes || 25;
      const calcMinute = minute ?? Math.max(1, Math.floor(elapsedSeconds / 60));
      const matchMin = (targetPeriod - 1) * periodDur + calcMinute;

      const preserveAcrossBreaks =
        activeTeam.settings.preserveLineupAcrossBreaks !== false ||
        (activeFixture.matchSquad.plannedInGameSubs || []).length > 0;

      let subPos = 'CM';
      let liveTargetOnPitch: { position: string; playerId: string }[] | null = null;
      let liveTargetBench: string[] | null = null;

      const sortedLineups = [...activeFixture.matchSquad.lineupsByPeriod].sort(
        (a, b) => a.period - b.period
      );

      const updatedLineups = sortedLineups.map((lp) => {
        if (lp.period < targetPeriod) return lp;
        if (lp.period === targetPeriod) {
          const onPitch = lp.onPitch.map((op) => {
            if (op.playerId === offPlayerId) {
              subPos = op.position;
              return { ...op, playerId: onPlayerId };
            }
            return op;
          });
          const bench = lp.bench.map((bid) => (bid === onPlayerId ? offPlayerId : bid));
          liveTargetOnPitch = onPitch;
          liveTargetBench = bench;
          return { ...lp, onPitch, bench, subs: bench };
        }
        if (preserveAcrossBreaks && liveTargetOnPitch && liveTargetBench) {
          return {
            ...lp,
            onPitch: liveTargetOnPitch.map((op) => ({ ...op })),
            bench: [...liveTargetBench],
            subs: [...liveTargetBench],
          };
        }
        const onPitch = lp.onPitch.map((op) =>
          op.playerId === offPlayerId ? { ...op, playerId: onPlayerId } : op
        );
        const bench = lp.bench.map((bid) => (bid === onPlayerId ? offPlayerId : bid));
        return { ...lp, onPitch, bench, subs: bench };
      });

      const newExecutedSub: PlannedInGameSub = {
        id: `sub_custom_now_${Date.now()}`,
        period: targetPeriod,
        targetMinute: calcMinute,
        matchMinute: matchMin,
        offPlayerId,
        onPlayerId,
        playerOutId: offPlayerId,
        playerInId: onPlayerId,
        position: subPos,
        executed: true,
      };

      const updatedSubs = [...(activeFixture.matchSquad.plannedInGameSubs || []), newExecutedSub];

      await updateMatchSquad({
        ...activeFixture.matchSquad,
        lineupsByPeriod: updatedLineups,
        plannedInGameSubs: updatedSubs,
      });

      flashSync(
        `Substituted: ${playerMap.get(onPlayerId)?.name || 'ON'} ⇄ ${
          playerMap.get(offPlayerId)?.name || 'OFF'
        } (${subPos})`
      );
    },
    [activeFixture, activePeriod, activeTeam, elapsedSeconds, updateMatchSquad, playerMap, flashSync]
  );

  const setWholeMatchMode = useCallback(
    async (enabled: boolean) => {
      await triggerTouchlineHaptic('whistle');
      const currentPeriods =
        activeFixture.matchPeriodCount || activeTeam.settings.matchPeriodCount || 2;
      const currentPeriodDur =
        activeFixture.periodDurationMinutes || activeTeam.settings.periodDurationMinutes || 25;
      const totalMatchMinutes = Math.max(10, currentPeriods * currentPeriodDur);

      const nextPeriodCount = enabled ? 1 : 2;
      const nextPeriodDur = enabled
        ? totalMatchMinutes
        : Math.max(5, Math.round(totalMatchMinutes / 2));

      let nextMatchSquad = activeFixture.matchSquad;
      if (nextMatchSquad) {
        const baseLineup = nextMatchSquad.lineupsByPeriod[0] || {
          period: 1,
          onPitch: [],
          bench: [],
          subs: [],
        };

        const nextLineups = enabled
          ? [
              {
                ...baseLineup,
                period: 1,
                onPitch: baseLineup.onPitch.map((op) => ({ ...op })),
                bench: [...baseLineup.bench],
                subs: [...baseLineup.bench],
              },
            ]
          : (() => {
              // Simulate any Period 1 planned subs so Period 2 starts with the exact post-Period-1 lineup
              let runningOnPitch = baseLineup.onPitch.map((op) => ({ ...op }));
              let runningBench = [...baseLineup.bench];
              const allSubs = [...(nextMatchSquad?.plannedInGameSubs || [])].sort(
                (a, b) => (a.matchMinute || a.targetMinute) - (b.matchMinute || b.targetMinute)
              );
              for (const s of allSubs) {
                const subMatchMin =
                  s.matchMinute || (s.period - 1) * currentPeriodDur + s.targetMinute;
                if (subMatchMin <= nextPeriodDur) {
                  runningOnPitch = runningOnPitch.map((op) =>
                    op.playerId === s.offPlayerId ? { ...op, playerId: s.onPlayerId } : op
                  );
                  runningBench = runningBench.map((bid) =>
                    bid === s.onPlayerId ? s.offPlayerId : bid
                  );
                }
              }
              return [
                {
                  ...baseLineup,
                  period: 1,
                  onPitch: baseLineup.onPitch.map((op) => ({ ...op })),
                  bench: [...baseLineup.bench],
                  subs: [...baseLineup.bench],
                },
                {
                  period: 2,
                  onPitch: runningOnPitch,
                  bench: runningBench,
                  subs: runningBench,
                },
              ];
            })();

        const nextSubs = (nextMatchSquad.plannedInGameSubs || []).map((s) => {
          const matchMin =
            typeof s.matchMinute === 'number' && s.matchMinute > 0
              ? s.matchMinute
              : (s.period - 1) * currentPeriodDur + s.targetMinute;
          if (enabled) {
            return {
              ...s,
              period: 1,
              targetMinute: matchMin,
              matchMinute: matchMin,
            };
          } else {
            const p = matchMin > nextPeriodDur ? 2 : 1;
            const targetMin = p === 2 ? Math.max(1, matchMin - nextPeriodDur) : matchMin;
            return {
              ...s,
              period: p,
              targetMinute: targetMin,
              matchMinute: matchMin,
            };
          }
        });

        nextMatchSquad = {
          ...nextMatchSquad,
          lineupsByPeriod: nextLineups,
          plannedInGameSubs: nextSubs,
        };
      }

      setActivePeriod(1);

      const updatedFixture: Fixture = {
        ...activeFixture,
        matchPeriodCount: nextPeriodCount,
        periodDurationMinutes: nextPeriodDur,
        matchSquad: nextMatchSquad,
      };
      await updateFixture(updatedFixture);

      await updateTeamSettings({
        ...activeTeam.settings,
        matchPeriodCount: nextPeriodCount,
        periodDurationMinutes: nextPeriodDur,
        preserveLineupAcrossBreaks: true,
      });

      flashSync(
        enabled
          ? `Whole Match continuous sub plan enabled (${nextPeriodDur} mins)`
          : `2 Halves mode enabled (2 × ${nextPeriodDur} mins)`
      );
    },
    [activeFixture, activeTeam, updateFixture, updateTeamSettings, flashSync]
  );

  const updateFixtureScore = useCallback(
    async (
      homeScore: number,
      awayScore: number,
      scorers?: GoalScorer[],
      status?: Fixture['status'],
      isLive?: boolean,
      targetFixtureId?: string
    ) => {
      const fixId = targetFixtureId || activeFixture.id;
      setFixtures((prev) =>
        prev.map((f) =>
          f.id === fixId
            ? {
                ...f,
                homeScore,
                awayScore,
                scorers: scorers ?? f.scorers,
                status: status ?? f.status,
                isLive: isLive ?? f.isLive,
              }
            : f
        )
      );

      if (!currentUser || fixId.startsWith('demo-')) return;
      const res = await authFetch(`/api/fixtures/${encodeURIComponent(fixId)}/score`, {
        method: 'PUT',
        body: JSON.stringify({ homeScore, awayScore, scorers, status, isLive }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.fixture) {
          const normalizedFix = normalizeFixture(data.fixture, activeTeam.id);
          setFixtures((prev) => prev.map((f) => (f.id === normalizedFix.id ? normalizedFix : f)));
        }
        if (Array.isArray(data.updatedPlayers)) {
          setPlayers(data.updatedPlayers.map((p: any) => normalizePlayer(p, activeTeam.id)));
        }
        flashSync('Match score & scorers saved');
      }
    },
    [activeFixture.id, activeTeam.id, currentUser, authFetch, flashSync]
  );

  const savePostMatchRecording = useCallback(
    async (recording: PostMatchRecording, targetFixtureId?: string) => {
      const fixId = targetFixtureId || activeFixture.id;
      const serverPayload: PostMatchRecording = {
        ...recording,
        trackingMode:
          recording.trackingMode === 'custom_minutes' ? 'exact' : recording.trackingMode,
        playerMinutes: recording.actualMinutesByPlayer || recording.playerMinutes,
        actualMinutesByPlayer: recording.actualMinutesByPlayer || recording.playerMinutes,
      };
      setFixtures((prev) =>
        prev.map((f) =>
          f.id === fixId ? { ...f, status: 'Completed', postMatchRecording: serverPayload } : f
        )
      );

      if (!currentUser || fixId.startsWith('demo-')) return;
      const res = await authFetch(`/api/fixtures/${encodeURIComponent(fixId)}/post-match`, {
        method: 'PUT',
        body: JSON.stringify(serverPayload),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.fixture) {
          const normalizedFix = normalizeFixture(data.fixture, activeTeam.id);
          setFixtures((prev) => prev.map((f) => (f.id === normalizedFix.id ? normalizedFix : f)));
        }
        if (Array.isArray(data.updatedPlayers)) {
          setPlayers(data.updatedPlayers.map((p: any) => normalizePlayer(p, activeTeam.id)));
        }
        flashSync('Match completed & player minutes recorded!');
      }
    },
    [activeFixture.id, activeTeam.id, currentUser, authFetch, flashSync]
  );

  // ================= Exports & Support =================
  const shareFixtureToWhatsApp = useCallback(async () => {
    const summaryText = formatWhatsAppMatchSummary(activeTeam, activeFixture, players);
    const whatsappUrl = `whatsapp://send?text=${encodeURIComponent(summaryText)}`;
    const canOpen = await Linking.canOpenURL(whatsappUrl);
    if (canOpen) {
      await Linking.openURL(whatsappUrl);
    } else {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(summaryText)}`);
    }
  }, [activeTeam, activeFixture, players]);

  const exportFixturePdf = useCallback(async () => {
    const potmNames = getFixturePotmIds(activeFixture)
      .map((id) => playerMap.get(id)?.name)
      .filter(Boolean)
      .join(', ');

    const periodsHtml = (activeFixture.matchSquad?.lineupsByPeriod || [])
      .map((lp) => {
        const rows = lp.onPitch
          .map(
            (op) =>
              `<tr><td style="padding:6px;border:1px solid #cbd5e1;font-weight:bold;">${
                op.position
              }</td><td style="padding:6px;border:1px solid #cbd5e1;">${
                playerMap.get(op.playerId)?.name || op.playerId
              }</td></tr>`
          )
          .join('');
        const benchNames = lp.bench
          .map((bid) => playerMap.get(bid)?.name || bid)
          .join(', ');
        return `
          <div style="margin-bottom:16px;">
            <h3 style="margin:0 0 8px 0;color:#0f172a;">Period ${lp.period}</h3>
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
              <thead><tr style="background:#f1f5f9;"><th style="padding:6px;border:1px solid #cbd5e1;text-align:left;">Pos</th><th style="padding:6px;border:1px solid #cbd5e1;text-align:left;">Player</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
            <p style="font-size:12px;color:#475569;margin-top:6px;"><strong>Bench:</strong> ${
              benchNames || 'None'
            }</p>
          </div>
        `;
      })
      .join('');

    const html = `
      <html>
        <body style="font-family:sans-serif;padding:24px;color:#0f172a;">
          <h1 style="margin:0 0 4px 0;">⚽ ${activeTeam.name} vs ${activeFixture.opponent}</h1>
          <p style="margin:0 0 16px 0;color:#475569;">Date: ${activeFixture.date} • Venue: ${
      activeFixture.venue
    } • Formation: ${activeFixture.formation || activeFormation.name}</p>
          ${
            potmNames
              ? `<p style="margin:0 0 16px 0;color:#b45309;"><strong>🏆 Player(s) of the Match:</strong> ${potmNames}</p>`
              : ''
          }
          ${periodsHtml}
        </body>
      </html>
    `;

    const { uri } = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Share Match Sheet PDF' });
    }
  }, [activeTeam, activeFixture, activeFormation, playerMap]);

  const submitSupportTicket = useCallback(
    async (category: string, summary: string, description: string): Promise<string> => {
      const res = await authFetch('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category,
          summary: summary.trim(),
          description: description.trim(),
          userEmail: currentUser?.email,
          userId: currentUser?.uid,
          diagnostics: {
            activeTeamId: activeTeam.id,
            activeFixtureId: activeFixture.id,
            appVersion: '1.12.4-mobile',
            platform: 'react-native-expo',
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit support ticket');
      }
      const key = data.ticketKey || data.key || 'OPS-SUBMITTED';
      flashSync(`Support ticket ${key} submitted!`);
      return key;
    },
    [authFetch, currentUser, activeTeam.id, activeFixture.id, flashSync]
  );

  const setSunlightMode = useCallback(async (enabled: boolean) => {
    setSunlightModeState(enabled);
    await savePersistedPrefs({ sunlightMode: enabled });
  }, []);

  const openWebPlanner = useCallback(async (path?: string) => {
    const cleanPath = path ? (path.startsWith('/') ? path : `/${path}`) : '';
    const targetUrl = `${WEB_PLANNER_URL.replace(/\/$/, '')}${cleanPath}`;
    try {
      await Linking.openURL(targetUrl);
    } catch {
      setErrorMessage(`Could not open browser for ${targetUrl}`);
    }
  }, []);

  return (
    <MobileMatchdayContext.Provider
      value={{
        apiBaseUrl: API_BASE_URL,
        webPlannerUrl: WEB_PLANNER_URL,
        openWebPlanner,
        currentUser,
        authReady,
        isDemoMode,
        loading,
        syncMessage,
        errorMessage,
        clearMessages,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        signInWithGoogleBrowser,
        nativeGoogleSignInAvailable,
        signInWithGoogleNative,
        completeDeepLinkSignIn,
        enterDemoMode,
        signOut,
        deleteAccount,
        refreshAllData: () => refreshAllData(),

        teams,
        activeTeam,
        activeTeamId,
        setActiveTeamId,
        createTeam,
        updateTeam,
        updateTeamSettings,
        deleteTeam,
        shareTeam,
        unshareTeam,
        addSeason,

        players,
        createPlayer,
        bulkCreatePlayers,
        updatePlayer,
        deletePlayer,
        togglePlayerAvailability,

        fixtures,
        activeFixture,
        activeFixtureId,
        setActiveFixtureId,
        createFixture,
        updateFixture,
        deleteFixture,
        setMatchCaptain,
        setPlayerOfTheMatch,
        toggleFixedPlayerPosition,
        togglePlayerInMatchSquad,
        updateMatchSquad,

        activePeriod,
        setActivePeriod,
        setWholeMatchMode,
        availableFormations,
        activeFormation,
        changeFormation,
        selectedSwapSource,
        handleTapPlayerNode,
        autoRotateLineup,
        resetMatchSheet,
        fetchSuggestedSubs,
        applySuggestedPlansToSchedule,
        addCustomScheduledSub,
        removeScheduledSub,
        triggerEarlyDeparture,

        isTimerRunning,
        elapsedSeconds,
        periodDurationSeconds,
        scheduledAlarmsCount,
        subIntervalMinutes,
        buzzerAnchorSeconds,
        togglePeriodTimer,
        resetPeriodTimer,
        restartRotationBuzzer,
        reconfigureLiveSubSchedule,
        executePlannedSub,
        executeImmediateCustomSub,
        updateFixtureScore,
        savePostMatchRecording,

        dashboardSummary,
        matchStats,
        trainingSessions,
        improvementTrends,
        refreshTrainingSessions,
        shareFixtureToWhatsApp,
        exportFixturePdf,
        submitSupportTicket,
        sunlightMode,
        setSunlightMode,
      }}
    >
      {children}
    </MobileMatchdayContext.Provider>
  );
};

export function useMobileMatchday(): MobileMatchdayContextType {
  const ctx = useContext(MobileMatchdayContext);
  if (!ctx) {
    throw new Error('useMobileMatchday must be used within a MobileMatchdayProvider');
  }
  return ctx;
}
