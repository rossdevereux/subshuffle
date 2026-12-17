import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Rect, Circle, Line } from 'react-native-svg';
import {
  GoalScorer,
  SuggestedSubPlan,
  SubsPerWindowOption,
  getFixturePotmIds,
} from '@subshuffle/shared';
import { useMobileMatchday } from '../../src/context/MobileMatchdayContext';
import { MobileHeaderBar } from '../../src/components/MobileHeaderBar';

function formatStopwatch(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function TouchlineLiveMatchConsoleScreen() {
  const router = useRouter();
  const {
    activeTeam,
    activeFixture,
    players,
    activePeriod,
    setActivePeriod,
    setWholeMatchMode,
    activeFormation,
    isTimerRunning,
    elapsedSeconds,
    periodDurationSeconds,
    scheduledAlarmsCount,
    togglePeriodTimer,
    resetPeriodTimer,
    executePlannedSub,
    executeImmediateCustomSub,
    updateFixtureScore,
    setPlayerOfTheMatch,
    savePostMatchRecording,
    fetchSuggestedSubs,
    applySuggestedPlansToSchedule,
    triggerEarlyDeparture,
    shareFixtureToWhatsApp,
    exportFixturePdf,
    openWebPlanner,
    refreshAllData,
    loading,
    sunlightMode,
  } = useMobileMatchday();

  // Touchline Modals
  const [goalScorerModalOpen, setGoalScorerModalOpen] = useState(false);
  const [customLiveSubModalOpen, setCustomLiveSubModalOpen] = useState(false);
  const [liveSubOffId, setLiveSubOffId] = useState('');
  const [liveSubOnId, setLiveSubOnId] = useState('');

  // Early departure / Injury Call-Off Modal
  const [departureModalOpen, setDepartureModalOpen] = useState(false);
  const [departPlayerId, setDepartPlayerId] = useState<string>('');
  const [departReason, setDepartReason] = useState<'injured' | 'left_early' | 'unwell'>('injured');

  // Quick Sub Scheduler Fallback Modal
  const [subSchedulerOpen, setSubSchedulerOpen] = useState(false);
  const [subInterval, setSubInterval] = useState<number>(
    activeFixture.midPeriodSubIntervalMinutes ||
      activeTeam.settings.defaultSubIntervalMinutes ||
      10
  );
  const [subsPerWindow, setSubsPerWindow] = useState<SubsPerWindowOption>('auto');
  const [everyoneRestsOnce, setEveryoneRestsOnce] = useState<boolean>(true);
  const [suggestedPlans, setSuggestedPlans] = useState<SuggestedSubPlan[]>([]);
  const [loadingSubs, setLoadingSubs] = useState<boolean>(false);

  // Full-Time & POTM Modal
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [selectedPotmIds, setSelectedPotmIds] = useState<string[]>(() =>
    getFixturePotmIds(activeFixture)
  );

  // Collapsible Pitch Preview state
  const [showPitchPreview, setShowPitchPreview] = useState<boolean>(true);
  const [showWholeMatchSubList, setShowWholeMatchSubList] = useState<boolean>(false);

  const playerMap = new Map(players.map((p) => [p.id, p]));
  const periodCount =
    activeFixture.matchPeriodCount || activeTeam.settings.matchPeriodCount || 2;
  const isWholeMatchMode = periodCount === 1;
  const lineupsList = activeFixture.matchSquad?.lineupsByPeriod || [];
  const currentLineup =
    lineupsList.find((lp) => lp.period === activePeriod) || lineupsList[0];

  const allPlannedSubs = [...(activeFixture.matchSquad?.plannedInGameSubs || [])].sort(
    (a, b) =>
      (a.matchMinute || a.targetMinute) - (b.matchMinute || b.targetMinute) ||
      a.period - b.period ||
      a.targetMinute - b.targetMinute
  );
  const plannedSubsForPeriod =
    isWholeMatchMode || showWholeMatchSubList
      ? allPlannedSubs
      : allPlannedSubs.filter((s) => s.period === activePeriod);

  const fixedMap = {
    ...(activeFixture.fixedPlayerPositions || {}),
    ...(activeFixture.matchSquad?.fixedPlayerPositions || {}),
  };
  const selectedIds = activeFixture.matchSquad?.selectedPlayerIds || [];

  const homeScore = activeFixture.homeScore ?? 0;
  const awayScore = activeFixture.awayScore ?? 0;
  const ourSide: 'home' | 'away' = activeFixture.venue === 'Home' ? 'home' : 'away';

  const adjustScore = async (side: 'home' | 'away', delta: number) => {
    const nextHome = side === 'home' ? Math.max(0, homeScore + delta) : homeScore;
    const nextAway = side === 'away' ? Math.max(0, awayScore + delta) : awayScore;
    await updateFixtureScore(nextHome, nextAway, activeFixture.scorers, 'In Progress', true);
    if (delta > 0 && side === ourSide) {
      setGoalScorerModalOpen(true);
    }
  };

  const attributeGoalToPlayer = async (player: { id: string; name: string }) => {
    const curMin = Math.max(1, Math.floor(elapsedSeconds / 60));
    const newScorer: GoalScorer = {
      id: `sc_${Date.now()}`,
      playerId: player.id,
      playerName: player.name,
      minute: curMin,
      team: ourSide,
    };
    const nextScorers = [...(activeFixture.scorers || []), newScorer];
    await updateFixtureScore(homeScore, awayScore, nextScorers, 'In Progress', true);
    setGoalScorerModalOpen(false);
  };

  const openQuickSubScheduler = async () => {
    setSubSchedulerOpen(true);
    setLoadingSubs(true);
    try {
      const plans = await fetchSuggestedSubs(subInterval, subsPerWindow, everyoneRestsOnce);
      setSuggestedPlans(plans);
    } finally {
      setLoadingSubs(false);
    }
  };

  const recalculateSuggestedSubs = async (
    nextInterval: number,
    nextCount: SubsPerWindowOption,
    nextEveryone: boolean
  ) => {
    setSubInterval(nextInterval);
    setSubsPerWindow(nextCount);
    setEveryoneRestsOnce(nextEveryone);
    setLoadingSubs(true);
    try {
      const plans = await fetchSuggestedSubs(nextInterval, nextCount, nextEveryone);
      setSuggestedPlans(plans);
    } finally {
      setLoadingSubs(false);
    }
  };

  const handleFinishMatch = async () => {
    await updateFixtureScore(homeScore, awayScore, activeFixture.scorers, 'Completed', false);
    await setPlayerOfTheMatch(selectedPotmIds);
    await savePostMatchRecording({
      trackingMode: 'full_credit',
      actualMinutesByPlayer: {},
      recordedAt: new Date().toISOString(),
    });
    setCompleteModalOpen(false);
  };

  return (
    <ScrollView
      style={[styles.container, sunlightMode && styles.containerSunlight]}
      contentContainerStyle={styles.content}
    >
      <MobileHeaderBar />

      {/* Web Planner Handoff Banner */}
      <View style={[styles.webHandoffBanner, sunlightMode && styles.cardSunlight]}>
        <View style={styles.webHandoffTextCol}>
          <Text style={styles.webHandoffTitle}>
            Need to edit squad, formations, or auto-rotate?
          </Text>
          <Text style={styles.webHandoffSub}>
            Build your match plan on SubShuffle Web, then tap Sync.
          </Text>
        </View>
        <View style={styles.webHandoffActions}>
          <Pressable
            style={styles.webLaunchBtn}
            onPress={() => openWebPlanner()}
          >
            <Text style={styles.webLaunchBtnText}>🌐 Plan on Web</Text>
          </Pressable>
          <Pressable
            style={styles.webSyncBtn}
            disabled={loading}
            onPress={() => refreshAllData()}
          >
            <Text style={styles.webSyncBtnText}>
              {loading ? '...' : '↻ Sync Plan'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Whole Match Mode vs 2 Halves Toggle & Period Selector */}
      <View style={styles.modeToggleRow}>
        <Pressable
          style={[styles.modeTogglePill, isWholeMatchMode && styles.modeTogglePillActive]}
          onPress={async () => {
            if (!isWholeMatchMode) {
              await resetPeriodTimer();
              await setWholeMatchMode(true);
            }
          }}
        >
          <Text
            style={[
              styles.modeTogglePillText,
              isWholeMatchMode && styles.modeTogglePillTextActive,
            ]}
          >
            ⏱️ Whole Match (No Periods)
          </Text>
        </Pressable>
        <Pressable
          style={[styles.modeTogglePill, !isWholeMatchMode && styles.modeTogglePillActive]}
          onPress={async () => {
            if (isWholeMatchMode) {
              await resetPeriodTimer();
              await setWholeMatchMode(false);
            }
          }}
        >
          <Text
            style={[
              styles.modeTogglePillText,
              !isWholeMatchMode && styles.modeTogglePillTextActive,
            ]}
          >
            2 Halves
          </Text>
        </Pressable>
      </View>

      {isWholeMatchMode ? (
        <View style={styles.wholeMatchBadgeBanner}>
          <Text style={styles.wholeMatchBadgeText}>
            ⏱️ WHOLE MATCH CONTINUOUS PLAN • TARGET {Math.floor(periodDurationSeconds / 60)}:00
          </Text>
        </View>
      ) : (
        <View style={styles.periodRow}>
          {Array.from({ length: periodCount }, (_, i) => i + 1).map((p) => (
            <Pressable
              key={p}
              style={[styles.periodPill, activePeriod === p && styles.periodPillActive]}
              onPress={async () => {
                if (activePeriod !== p) {
                  await resetPeriodTimer();
                  setActivePeriod(p);
                }
              }}
            >
              <Text
                style={[
                  styles.periodPillText,
                  activePeriod === p && styles.periodPillTextActive,
                ]}
              >
                {periodCount === 2 ? (p === 1 ? '1st Half' : '2nd Half') : `Period ${p}`}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Hero Card: Pocket-Safe Period Clock & OS Background Alarms */}
      <View style={[styles.timerCard, sunlightMode && styles.cardSunlight]}>
        <Text style={styles.periodLabel}>
          {isWholeMatchMode
            ? `⏱️ WHOLE MATCH CONTINUOUS PLAN • TARGET ${Math.floor(
                periodDurationSeconds / 60
              )}:00`
            : `🔴 LIVE TOUCHLINE CLOCK • PERIOD ${activePeriod} (TARGET ${Math.floor(
                periodDurationSeconds / 60
              )}:00)`}
        </Text>
        <Text style={styles.stopwatchDigits}>{formatStopwatch(elapsedSeconds)}</Text>

        <View
          style={[
            styles.alarmStatusBanner,
            !isTimerRunning && styles.alarmStatusBannerIdle,
          ]}
        >
          <Text
            style={[
              styles.alarmStatusText,
              !isTimerRunning && styles.alarmStatusTextIdle,
            ]}
          >
            {isTimerRunning
              ? `🔔 ${scheduledAlarmsCount} OS Background Alarm(s) Armed (Pocket-Safe)`
              : '⏸️ Start clock to arm pocket-safe background substitution & whistle alarms'}
          </Text>
        </View>

        <View style={styles.timerControls}>
          <Pressable
            style={[styles.mainTimerBtn, isTimerRunning && styles.pauseTimerBtn]}
            onPress={togglePeriodTimer}
          >
            <Text style={styles.mainTimerBtnText}>
              {isTimerRunning ? '⏸️ Pause Clock' : '▶️ Start Period Clock'}
            </Text>
          </Pressable>
          <Pressable style={styles.resetBtn} onPress={resetPeriodTimer}>
            <Text style={styles.resetBtnText}>↺ Reset</Text>
          </Pressable>
        </View>
      </View>

      {/* Live Scoreboard Card */}
      <View style={[styles.scoreboardCard, sunlightMode && styles.cardSunlight]}>
        <View style={styles.scoreCol}>
          <Text style={styles.scoreTeamName} numberOfLines={1}>
            {activeFixture.venue === 'Home' ? activeTeam.name : activeFixture.opponent}
          </Text>
          <View style={styles.scoreControls}>
            <Pressable style={styles.scoreBtn} onPress={() => adjustScore('home', -1)}>
              <Text style={styles.scoreBtnText}>-</Text>
            </Pressable>
            <Text style={styles.scoreNumber}>{homeScore}</Text>
            <Pressable style={styles.scoreBtnAdd} onPress={() => adjustScore('home', 1)}>
              <Text style={styles.scoreBtnAddText}>+</Text>
            </Pressable>
          </View>
        </View>

        <Text style={styles.scoreVs}>:</Text>

        <View style={styles.scoreCol}>
          <Text style={styles.scoreTeamName} numberOfLines={1}>
            {activeFixture.venue === 'Away' ? activeTeam.name : activeFixture.opponent}
          </Text>
          <View style={styles.scoreControls}>
            <Pressable style={styles.scoreBtn} onPress={() => adjustScore('away', -1)}>
              <Text style={styles.scoreBtnText}>-</Text>
            </Pressable>
            <Text style={styles.scoreNumber}>{awayScore}</Text>
            <Pressable style={styles.scoreBtnAdd} onPress={() => adjustScore('away', 1)}>
              <Text style={styles.scoreBtnAddText}>+</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Scheduled Rolling Substitutions & In-Game Sub Controls */}
      <View style={[styles.subsCard, sunlightMode && styles.cardSunlight]}>
        <View style={styles.subsSectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              {isWholeMatchMode
                ? '⚡ Whole Match Continuous Sub Plan'
                : showWholeMatchSubList
                ? '⚡ Whole Match Sub List (All Periods)'
                : `⚡ Rolling Substitutions (Period ${activePeriod})`}
            </Text>
            <Text style={styles.sectionSubtitle}>
              {plannedSubsForPeriod.filter((s) => s.executed).length}/
              {plannedSubsForPeriod.length} executed
              {isWholeMatchMode ? ' across whole match' : ' in view'}
            </Text>
          </View>
          <View style={styles.subActionBtnsRow}>
            {!isWholeMatchMode && (
              <Pressable
                style={[
                  styles.injurySubBtn,
                  showWholeMatchSubList && {
                    backgroundColor: '#064e3b',
                    borderColor: '#10b981',
                  },
                ]}
                onPress={() => setShowWholeMatchSubList((prev) => !prev)}
              >
                <Text
                  style={[
                    styles.injurySubBtnText,
                    { color: showWholeMatchSubList ? '#a7f3d0' : '#38bdf8' },
                  ]}
                >
                  {showWholeMatchSubList ? '📋 Period Subs' : '⏱️ Whole Match Sub List'}
                </Text>
              </Pressable>
            )}
            <Pressable
              style={styles.addLiveSubBtn}
              onPress={() => {
                setLiveSubOffId('');
                setLiveSubOnId('');
                setCustomLiveSubModalOpen(true);
              }}
            >
              <Text style={styles.addLiveSubBtnText}>⚡ Sub Now (Custom)</Text>
            </Pressable>
            <Pressable
              style={styles.injurySubBtn}
              onPress={() => {
                setDepartPlayerId('');
                setDepartureModalOpen(true);
              }}
            >
              <Text style={styles.injurySubBtnText}>🚑 Injury / Call-Off</Text>
            </Pressable>
          </View>
        </View>

        {plannedSubsForPeriod.map((sub) => {
          const offPlayer = playerMap.get(sub.offPlayerId);
          const onPlayer = playerMap.get(sub.onPlayerId);
          const displayMinute =
            isWholeMatchMode || showWholeMatchSubList
              ? sub.matchMinute || sub.targetMinute
              : sub.targetMinute;
          const isDue =
            (sub.period === activePeriod || isWholeMatchMode) &&
            elapsedSeconds >= sub.targetMinute * 60 &&
            !sub.executed;

          return (
            <View
              key={sub.id}
              style={[
                styles.subItemCard,
                isDue && styles.subItemCardDue,
                sub.executed && styles.subItemCardDone,
              ]}
            >
              <View style={styles.subInfo}>
                <View style={[styles.subMinuteBadgeBox, isDue && styles.subMinuteBadgeBoxDue]}>
                  <Text style={[styles.subMinuteBadge, isDue && styles.subMinuteBadgeDue]}>
                    {displayMinute}&apos;
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.subOnText}>
                    🟢 ON: #{onPlayer?.squadNumber ?? '-'} {onPlayer?.name || sub.onPlayerId}
                  </Text>
                  <Text style={styles.subOffText}>
                    🔴 OFF: #{offPlayer?.squadNumber ?? '-'} {offPlayer?.name || sub.offPlayerId} (
                    {sub.position})
                    {!isWholeMatchMode && showWholeMatchSubList ? ` • P${sub.period}` : ''}
                  </Text>
                </View>
              </View>

              <Pressable
                disabled={sub.executed}
                onPress={() => executePlannedSub(sub)}
                style={[styles.execSubBtn, sub.executed && styles.execSubBtnDone]}
              >
                <Text
                  style={[
                    styles.execSubBtnText,
                    sub.executed && styles.execSubBtnTextDone,
                  ]}
                >
                  {sub.executed ? '✓ Done' : '⚡ Sub Now'}
                </Text>
              </Pressable>
            </View>
          );
        })}

        {plannedSubsForPeriod.length === 0 && (
          <View style={styles.emptySubsBox}>
            <Text style={styles.emptySubText}>
              No rolling substitutions scheduled for Period {activePeriod}.
            </Text>
            <View style={styles.emptySubActions}>
              <Pressable
                style={styles.emptySubWebBtn}
                onPress={() => openWebPlanner()}
              >
                <Text style={styles.emptySubWebBtnText}>🌐 Open Web Sub Scheduler</Text>
              </Pressable>
              <Pressable
                style={styles.emptySubQuickBtn}
                onPress={openQuickSubScheduler}
              >
                <Text style={styles.emptySubQuickBtnText}>⏱️ Quick Sub Scheduler</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      {/* Collapsible Read-Only Starting Lineup & Bench Preview */}
      <View style={[styles.previewCard, sunlightMode && styles.cardSunlight]}>
        <View style={styles.previewHeaderRow}>
          <View>
            <Text style={styles.sectionTitle}>
              📋 Period {activePeriod} Lineup & Bench Preview
            </Text>
            <Text style={styles.sectionSubtitle}>
              Formation: {activeFormation.name} • Read-only touchline reference
            </Text>
          </View>
          <Pressable
            style={styles.collapseBtn}
            onPress={() => setShowPitchPreview((prev) => !prev)}
          >
            <Text style={styles.collapseBtnText}>
              {showPitchPreview ? 'Hide Pitch ▲' : 'Show Pitch ▼'}
            </Text>
          </Pressable>
        </View>

        {showPitchPreview && (
          <View style={[styles.pitchWrapper, sunlightMode && styles.pitchWrapperSunlight]}>
            <Svg viewBox="0 0 100 130" style={styles.pitchSvg}>
              <Rect
                x="2"
                y="2"
                width="96"
                height="126"
                rx="4"
                fill={sunlightMode ? '#064e3b' : '#065f46'}
                stroke="#f8fafc"
                strokeWidth="1.2"
              />
              <Line x1="2" y1="65" x2="98" y2="65" stroke="#f8fafc" strokeWidth="0.9" />
              <Circle cx="50" cy="65" r="12" fill="none" stroke="#f8fafc" strokeWidth="0.9" />
              <Rect
                x="22"
                y="2"
                width="56"
                height="18"
                fill="none"
                stroke="#f8fafc"
                strokeWidth="0.9"
              />
              <Rect
                x="22"
                y="110"
                width="56"
                height="18"
                fill="none"
                stroke="#f8fafc"
                strokeWidth="0.9"
              />
            </Svg>

            {(() => {
              const formationPositions = activeFormation.positions || [];
              const onPitchList = currentLineup?.onPitch || [];
              const matchedPlayerIds = new Set<string>();
              const directAssignments = formationPositions.map((pos) => {
                const match = onPitchList.find(
                  (op) => op.position === pos.code && !matchedPlayerIds.has(op.playerId)
                );
                if (match?.playerId) {
                  matchedPlayerIds.add(match.playerId);
                }
                return match;
              });
              const remainingOnPitch = onPitchList.filter(
                (op) => op.playerId && !matchedPlayerIds.has(op.playerId)
              );
              let fallbackIdx = 0;

              return formationPositions.map((pos, idx) => {
                const assignment =
                  directAssignments[idx] ||
                  (fallbackIdx < remainingOnPitch.length
                    ? remainingOnPitch[fallbackIdx++]
                    : undefined);
                const player = assignment ? playerMap.get(assignment.playerId) : undefined;
                const isLocked =
                  assignment?.playerId && Boolean(fixedMap[assignment.playerId]);
                const isCaptain =
                  assignment?.playerId && activeFixture.captainId === assignment.playerId;

                return (
                  <View
                    key={pos.code}
                    style={[
                      styles.playerNode,
                      {
                        left: `${pos.x}%`,
                        top: `${pos.y}%`,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.positionBadge,
                        pos.code === 'GK' && styles.gkBadge,
                      ]}
                    >
                      <Text style={styles.positionBadgeText}>
                        {isLocked ? '🔒 ' : ''}
                        {pos.code}
                        {isCaptain ? ' ©' : ''}
                      </Text>
                    </View>
                    <Text style={styles.playerNodeName} numberOfLines={1}>
                      {player
                        ? `${player.squadNumber ? `#${player.squadNumber} ` : ''}${(
                            player.name || 'Player'
                          ).split(' ')[0]}`
                        : 'Empty'}
                    </Text>
                  </View>
                );
              });
            })()}
          </View>
        )}

        {/* Bench Pills (Read-Only Reference) */}
        <View style={styles.benchSection}>
          <Text style={styles.benchTitle}>
            Substitutes Bench (Period {activePeriod})
          </Text>
          <View style={styles.benchGrid}>
            {(currentLineup?.bench || []).map((benchId) => {
              const player = playerMap.get(benchId);
              return (
                <View key={benchId} style={styles.benchPill}>
                  <Text style={styles.benchSquadNum}>#{player?.squadNumber ?? '-'}</Text>
                  <Text style={styles.benchPlayerName}>{player?.name || benchId}</Text>
                </View>
              );
            })}
            {(currentLineup?.bench || []).length === 0 && (
              <Text style={styles.emptySubText}>
                No substitutes on bench for Period {activePeriod}.
              </Text>
            )}
          </View>
        </View>
      </View>

      {/* Post-Match & Sharing Actions */}
      <Pressable
        style={styles.completeMatchBtn}
        onPress={() => {
          setSelectedPotmIds(getFixturePotmIds(activeFixture));
          setCompleteModalOpen(true);
        }}
      >
        <Text style={styles.completeMatchBtnText}>
          🏁 Complete Match & Award Player(s) of the Match
        </Text>
      </Pressable>

      <View style={styles.exportRow}>
        <Pressable style={styles.whatsappBtn} onPress={shareFixtureToWhatsApp}>
          <Text style={styles.exportBtnText}>💬 Share to WhatsApp</Text>
        </Pressable>
        <Pressable style={styles.pdfBtn} onPress={exportFixturePdf}>
          <Text style={styles.exportBtnText}>📄 Export Match PDF</Text>
        </Pressable>
      </View>

      <Pressable
        style={styles.trainingPlanBtn}
        onPress={() => router.push('/training')}
      >
        <Text style={styles.trainingPlanBtnText}>
          📋 Pitchside Training Plan &amp; FA Session Checklist
        </Text>
      </Pressable>

      {/* MODAL 1: Live Ad-Hoc Custom Substitution */}
      <Modal visible={customLiveSubModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>⚡ Make Live Substitution Now</Text>
            <Text style={styles.subHint}>
              Select who comes OFF the pitch and who comes ON from the bench at minute{' '}
              {Math.max(1, Math.floor(elapsedSeconds / 60))}&apos;:
            </Text>

            <Text style={styles.modalSectionLabel}>Player Coming OFF (Pitch):</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginVertical: 6 }}
            >
              {(currentLineup?.onPitch || []).map((op) => {
                const p = playerMap.get(op.playerId);
                const isSelected = liveSubOffId === op.playerId;
                return (
                  <Pressable
                    key={op.playerId}
                    style={[
                      styles.playerChip,
                      isSelected && {
                        backgroundColor: '#ef4444',
                        borderColor: '#b91c1c',
                      },
                    ]}
                    onPress={() => setLiveSubOffId(op.playerId)}
                  >
                    <Text
                      style={[
                        styles.playerChipText,
                        isSelected && { color: '#ffffff' },
                      ]}
                    >
                      🔴 #{p?.squadNumber ?? '-'} {p?.name || op.playerId} ({op.position})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={styles.modalSectionLabel}>Player Coming ON (Bench):</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginVertical: 6 }}
            >
              {(currentLineup?.bench || []).map((bid) => {
                const p = playerMap.get(bid);
                const isSelected = liveSubOnId === bid;
                return (
                  <Pressable
                    key={bid}
                    style={[
                      styles.playerChip,
                      isSelected && {
                        backgroundColor: '#10b981',
                        borderColor: '#059669',
                      },
                    ]}
                    onPress={() => setLiveSubOnId(bid)}
                  >
                    <Text
                      style={[
                        styles.playerChipText,
                        isSelected && { color: '#ffffff' },
                      ]}
                    >
                      🟢 #{p?.squadNumber ?? '-'} {p?.name || bid}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              disabled={!liveSubOffId || !liveSubOnId}
              style={[
                styles.finishConfirmBtn,
                {
                  marginTop: 14,
                  backgroundColor:
                    !liveSubOffId || !liveSubOnId ? '#334155' : '#10b981',
                },
              ]}
              onPress={async () => {
                if (!liveSubOffId || !liveSubOnId) return;
                await executeImmediateCustomSub({
                  offPlayerId: liveSubOffId,
                  onPlayerId: liveSubOnId,
                  period: activePeriod,
                  minute: Math.max(1, Math.floor(elapsedSeconds / 60)),
                });
                setLiveSubOffId('');
                setLiveSubOnId('');
                setCustomLiveSubModalOpen(false);
              }}
            >
              <Text style={styles.finishConfirmText}>
                ⚡ Execute Substitution Immediately
              </Text>
            </Pressable>

            <Pressable
              style={styles.cancelBtn}
              onPress={() => setCustomLiveSubModalOpen(false)}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* MODAL 2: Early Departure / Injury Call-Off Rebalancer */}
      <Modal visible={departureModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>🚑 Early Departure / Injury Rebalancer</Text>
            <Text style={styles.subHint}>
              Select the player who left injured or called off in Period {activePeriod}.
              SubShuffle will automatically rebalance the remaining periods.
            </Text>

            <View style={[styles.pillGrid, { marginTop: 6 }]}>
              {(['injured', 'left_early', 'unwell'] as const).map((r) => (
                <Pressable
                  key={r}
                  style={[
                    styles.playerChip,
                    departReason === r && styles.playerChipSelected,
                  ]}
                  onPress={() => setDepartReason(r)}
                >
                  <Text style={styles.playerChipText}>
                    {r === 'injured'
                      ? '🩹 Injured'
                      : r === 'left_early'
                      ? '🚗 Left Early'
                      : '🤒 Unwell'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <ScrollView style={{ maxHeight: 240, marginVertical: 8 }}>
              {selectedIds.map((pid) => {
                const p = playerMap.get(pid);
                if (!p) return null;
                const active = departPlayerId === pid;
                return (
                  <Pressable
                    key={pid}
                    style={[
                      styles.departSelectRow,
                      active && styles.departSelectRowActive,
                    ]}
                    onPress={() => setDepartPlayerId(pid)}
                  >
                    <Text style={styles.departSelectName}>
                      #{p.squadNumber ?? '-'} {p.name}
                    </Text>
                    <Text style={styles.departSelectCheck}>
                      {active ? '🔴 Selected' : 'Select'}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              disabled={!departPlayerId}
              style={[
                styles.finishConfirmBtn,
                !departPlayerId && { backgroundColor: '#334155' },
              ]}
              onPress={async () => {
                if (!departPlayerId) return;
                await triggerEarlyDeparture(
                  departPlayerId,
                  activePeriod,
                  departReason,
                  undefined,
                  Math.max(1, Math.floor(elapsedSeconds / 60))
                );
                setDepartPlayerId('');
                setDepartureModalOpen(false);
              }}
            >
              <Text style={styles.finishConfirmText}>
                🚑 Remove Player & Rebalance Lineup
              </Text>
            </Pressable>

            <Pressable
              style={styles.cancelBtn}
              onPress={() => setDepartureModalOpen(false)}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* MODAL 3: Quick Sub Scheduler Fallback */}
      <Modal visible={subSchedulerOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>⏱️ Quick Touchline Sub Scheduler</Text>
            <ScrollView style={{ maxHeight: 380 }}>
              <Text style={styles.modalSectionLabel}>Sub Interval (Minutes)</Text>
              <View style={styles.pillGrid}>
                {[5, 8, 10, 12, 15].map((min) => (
                  <Pressable
                    key={min}
                    style={[
                      styles.playerChip,
                      subInterval === min && styles.playerChipSelected,
                    ]}
                    onPress={() =>
                      recalculateSuggestedSubs(min, subsPerWindow, everyoneRestsOnce)
                    }
                  >
                    <Text style={styles.playerChipText}>Every {min}m</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.modalSectionLabel}>Players Swapped per Window</Text>
              <View style={styles.pillGrid}>
                {(['auto', 1, 2, 3, 'all_bench'] as SubsPerWindowOption[]).map((opt) => (
                  <Pressable
                    key={String(opt)}
                    style={[
                      styles.playerChip,
                      subsPerWindow === opt && styles.playerChipSelected,
                    ]}
                    onPress={() =>
                      recalculateSuggestedSubs(subInterval, opt, everyoneRestsOnce)
                    }
                  >
                    <Text style={styles.playerChipText}>
                      {opt === 'auto'
                        ? 'Auto'
                        : opt === 'all_bench'
                        ? 'All Bench'
                        : `${opt} Sub${Number(opt) > 1 ? 's' : ''}`}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {loadingSubs ? (
                <Text style={styles.emptySubText}>
                  Calculating optimal rolling substitutions...
                </Text>
              ) : (
                suggestedPlans.map((plan, idx) => (
                  <View key={idx} style={styles.planWindowCard}>
                    <Text style={styles.planWindowHeader}>
                      Period {plan.period} • Minute {plan.periodMinute}&apos;
                    </Text>
                    {(plan.swaps || []).map((sw, sIdx) => (
                      <Text key={sIdx} style={styles.planSwapRow}>
                        🟢 ON: {sw.onPlayerName} ⇄ 🔴 OFF: {sw.offPlayerName} ({sw.position})
                      </Text>
                    ))}
                  </View>
                ))
              )}
            </ScrollView>

            <Pressable
              style={[styles.finishConfirmBtn, { marginTop: 10 }]}
              onPress={async () => {
                await applySuggestedPlansToSchedule(suggestedPlans);
                setSubSchedulerOpen(false);
              }}
            >
              <Text style={styles.finishConfirmText}>
                ✅ Apply Plan ({suggestedPlans.reduce((a, p) => a + (p.swaps || []).length, 0)} subs)
              </Text>
            </Pressable>
            <Pressable
              style={styles.cancelBtn}
              onPress={() => setSubSchedulerOpen(false)}
            >
              <Text style={styles.cancelBtnText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* MODAL 4: Goal Scorer Attribution */}
      <Modal visible={goalScorerModalOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>⚽ Who Scored the Goal?</Text>
            <View style={styles.pillGrid}>
              {players.map((p) => (
                <Pressable
                  key={p.id}
                  style={styles.playerChip}
                  onPress={() => attributeGoalToPlayer(p)}
                >
                  <Text style={styles.playerChipText}>
                    #{p.squadNumber ?? '-'} {p.name}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              style={styles.cancelBtn}
              onPress={() => setGoalScorerModalOpen(false)}
            >
              <Text style={styles.cancelBtnText}>Skip Scorer Attribution</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* MODAL 5: Complete Match & Award Joint POTM */}
      <Modal visible={completeModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              🏁 Full Time ({homeScore} - {awayScore}) — Award POTM
            </Text>
            <Text style={styles.subHint}>
              Select one or multiple joint Players of the Match:
            </Text>
            <View style={styles.pillGrid}>
              {players.map((p) => {
                const selected = selectedPotmIds.includes(p.id);
                return (
                  <Pressable
                    key={p.id}
                    style={[styles.playerChip, selected && styles.playerChipSelected]}
                    onPress={() =>
                      setSelectedPotmIds((prev) =>
                        prev.includes(p.id)
                          ? prev.filter((id) => id !== p.id)
                          : [...prev, p.id]
                      )
                    }
                  >
                    <Text style={styles.playerChipText}>
                      {selected ? '🏆 ' : ''}
                      {p.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable style={styles.finishConfirmBtn} onPress={handleFinishMatch}>
              <Text style={styles.finishConfirmText}>
                ✅ Save Final Result, POTM & Player Minutes
              </Text>
            </Pressable>
            <Pressable
              style={styles.cancelBtn}
              onPress={() => setCompleteModalOpen(false)}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
  },
  containerSunlight: {
    backgroundColor: '#000000',
  },
  content: {
    padding: 12,
    paddingTop: 46,
    paddingBottom: 36,
  },
  cardSunlight: {
    backgroundColor: '#020617',
    borderColor: '#f8fafc',
  },
  webHandoffBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0f172a',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 12,
    gap: 10,
  },
  webHandoffTextCol: {
    flex: 1,
  },
  webHandoffTitle: {
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: '800',
  },
  webHandoffSub: {
    color: '#94a3b8',
    fontSize: 11,
    marginTop: 2,
  },
  webHandoffActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  webLaunchBtn: {
    backgroundColor: '#0284c7',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
  },
  webLaunchBtnText: {
    color: '#f8fafc',
    fontSize: 11,
    fontWeight: '900',
  },
  webSyncBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#334155',
  },
  webSyncBtnText: {
    color: '#38bdf8',
    fontSize: 11,
    fontWeight: '800',
  },
  modeToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  modeTogglePill: {
    flex: 1,
    backgroundColor: '#0f172a',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e293b',
  },
  modeTogglePillActive: {
    backgroundColor: '#0284c7',
    borderColor: '#38bdf8',
  },
  modeTogglePillText: {
    color: '#94a3b8',
    fontWeight: '700',
    fontSize: 12,
  },
  modeTogglePillTextActive: {
    color: '#f8fafc',
    fontWeight: '900',
  },
  wholeMatchBadgeBanner: {
    backgroundColor: '#064e3b',
    borderColor: '#10b981',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  wholeMatchBadgeText: {
    color: '#a7f3d0',
    fontWeight: '900',
    fontSize: 12,
    letterSpacing: 0.5,
  },
  periodRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  periodPill: {
    flex: 1,
    backgroundColor: '#0f172a',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e293b',
  },
  periodPillActive: {
    backgroundColor: '#064e3b',
    borderColor: '#10b981',
  },
  periodPillText: {
    color: '#94a3b8',
    fontWeight: '700',
    fontSize: 12,
  },
  periodPillTextActive: {
    color: '#10b981',
    fontWeight: '900',
  },
  timerCard: {
    backgroundColor: '#0f172a',
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#1e293b',
    marginBottom: 12,
  },
  periodLabel: {
    color: '#38bdf8',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  stopwatchDigits: {
    color: '#f8fafc',
    fontSize: 58,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginVertical: 4,
  },
  alarmStatusBanner: {
    backgroundColor: '#064e3b',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    marginBottom: 12,
  },
  alarmStatusBannerIdle: {
    backgroundColor: '#1e293b',
  },
  alarmStatusText: {
    color: '#a7f3d0',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  alarmStatusTextIdle: {
    color: '#94a3b8',
  },
  timerControls: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  mainTimerBtn: {
    flex: 1,
    backgroundColor: '#10b981',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  pauseTimerBtn: {
    backgroundColor: '#f59e0b',
  },
  mainTimerBtnText: {
    color: '#022c22',
    fontWeight: '900',
    fontSize: 15,
  },
  resetBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 18,
    justifyContent: 'center',
    borderRadius: 12,
  },
  resetBtnText: {
    color: '#cbd5e1',
    fontWeight: '800',
  },
  scoreboardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0f172a',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 12,
  },
  scoreCol: {
    flex: 1,
    alignItems: 'center',
  },
  scoreTeamName: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 6,
  },
  scoreControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scoreBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: '#1e293b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreBtnText: {
    color: '#cbd5e1',
    fontSize: 18,
    fontWeight: '900',
  },
  scoreBtnAdd: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreBtnAddText: {
    color: '#022c22',
    fontSize: 18,
    fontWeight: '900',
  },
  scoreNumber: {
    color: '#f8fafc',
    fontSize: 28,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  scoreVs: {
    color: '#64748b',
    fontSize: 24,
    fontWeight: '900',
    paddingHorizontal: 8,
  },
  subsCard: {
    backgroundColor: '#0f172a',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 12,
  },
  subsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '900',
  },
  sectionSubtitle: {
    color: '#94a3b8',
    fontSize: 11,
    marginTop: 2,
  },
  subActionBtnsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  addLiveSubBtn: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
  },
  addLiveSubBtnText: {
    color: '#ffffff',
    fontWeight: '900',
    fontSize: 11,
  },
  injurySubBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#334155',
  },
  injurySubBtnText: {
    color: '#fca5a5',
    fontWeight: '800',
    fontSize: 11,
  },
  subItemCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#020617',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#1e293b',
    marginBottom: 8,
    gap: 10,
  },
  subItemCardDue: {
    borderColor: '#f59e0b',
    backgroundColor: '#451a03',
  },
  subItemCardDone: {
    opacity: 0.55,
  },
  subInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  subMinuteBadgeBox: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  subMinuteBadgeBoxDue: {
    backgroundColor: '#78350f',
    borderColor: '#fbbf24',
  },
  subMinuteBadge: {
    color: '#38bdf8',
    fontSize: 15,
    fontWeight: '900',
  },
  subMinuteBadgeDue: {
    color: '#fde68a',
  },
  subOnText: {
    color: '#4ade80',
    fontWeight: '800',
    fontSize: 13,
  },
  subOffText: {
    color: '#f87171',
    fontWeight: '700',
    fontSize: 12,
    marginTop: 2,
  },
  execSubBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  execSubBtnDone: {
    backgroundColor: '#334155',
  },
  execSubBtnText: {
    color: '#022c22',
    fontWeight: '900',
    fontSize: 12,
  },
  execSubBtnTextDone: {
    color: '#cbd5e1',
  },
  emptySubsBox: {
    backgroundColor: '#020617',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1e293b',
  },
  emptySubText: {
    color: '#94a3b8',
    fontSize: 12,
    fontStyle: 'italic',
  },
  emptySubActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  emptySubWebBtn: {
    backgroundColor: '#0284c7',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 9,
  },
  emptySubWebBtnText: {
    color: '#f8fafc',
    fontWeight: '900',
    fontSize: 12,
  },
  emptySubQuickBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#334155',
  },
  emptySubQuickBtnText: {
    color: '#e2e8f0',
    fontWeight: '800',
    fontSize: 12,
  },
  previewCard: {
    backgroundColor: '#0f172a',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 12,
  },
  previewHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  collapseBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  collapseBtnText: {
    color: '#38bdf8',
    fontSize: 11,
    fontWeight: '800',
  },
  pitchWrapper: {
    width: '100%',
    aspectRatio: 100 / 130,
    backgroundColor: '#065f46',
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: '#10b981',
  },
  pitchWrapperSunlight: {
    backgroundColor: '#064e3b',
    borderColor: '#ffffff',
  },
  pitchSvg: {
    width: '100%',
    height: '100%',
  },
  playerNode: {
    position: 'absolute',
    transform: [{ translateX: -36 }, { translateY: -22 }],
    width: 72,
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#334155',
  },
  positionBadge: {
    backgroundColor: '#0284c7',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    marginBottom: 2,
  },
  gkBadge: {
    backgroundColor: '#d97706',
  },
  positionBadgeText: {
    color: '#f8fafc',
    fontSize: 9,
    fontWeight: '900',
  },
  playerNodeName: {
    color: '#f8fafc',
    fontSize: 10,
    fontWeight: '800',
  },
  benchSection: {
    marginTop: 2,
  },
  benchTitle: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
  },
  benchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  benchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#020617',
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 6,
  },
  benchSquadNum: {
    color: '#38bdf8',
    fontWeight: '900',
    fontSize: 12,
  },
  benchPlayerName: {
    color: '#f8fafc',
    fontWeight: '700',
    fontSize: 12,
  },
  completeMatchBtn: {
    backgroundColor: '#0284c7',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  completeMatchBtnText: {
    color: '#f8fafc',
    fontWeight: '900',
    fontSize: 14,
  },
  exportRow: {
    flexDirection: 'row',
    gap: 8,
  },
  whatsappBtn: {
    flex: 1,
    backgroundColor: '#059669',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  pdfBtn: {
    flex: 1,
    backgroundColor: '#1e293b',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  trainingPlanBtn: {
    marginTop: 10,
    backgroundColor: '#f59e0b',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  trainingPlanBtnText: {
    color: '#0f172a',
    fontWeight: '900',
    fontSize: 13,
  },
  exportBtnText: {
    color: '#f8fafc',
    fontWeight: '900',
    fontSize: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.88)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#0f172a',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  modalTitle: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 6,
  },
  modalSectionLabel: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 10,
    marginBottom: 4,
  },
  subHint: {
    color: '#94a3b8',
    fontSize: 12,
    marginBottom: 8,
  },
  pillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  playerChip: {
    backgroundColor: '#020617',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#334155',
    marginRight: 6,
  },
  playerChipSelected: {
    backgroundColor: '#064e3b',
    borderColor: '#10b981',
  },
  playerChipText: {
    color: '#f8fafc',
    fontSize: 12,
    fontWeight: '800',
  },
  departSelectRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#020617',
    padding: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 6,
  },
  departSelectRowActive: {
    borderColor: '#ef4444',
    backgroundColor: '#450a0a',
  },
  departSelectName: {
    color: '#f8fafc',
    fontSize: 13,
    fontWeight: '800',
  },
  departSelectCheck: {
    color: '#fca5a5',
    fontSize: 12,
    fontWeight: '800',
  },
  planWindowCard: {
    backgroundColor: '#020617',
    padding: 10,
    borderRadius: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#1e293b',
  },
  planWindowHeader: {
    color: '#f8fafc',
    fontSize: 12,
    fontWeight: '900',
    marginBottom: 4,
  },
  planSwapRow: {
    color: '#cbd5e1',
    fontSize: 12,
    marginTop: 2,
  },
  finishConfirmBtn: {
    backgroundColor: '#10b981',
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 8,
  },
  finishConfirmText: {
    color: '#022c22',
    fontWeight: '900',
    fontSize: 13,
  },
  cancelBtn: {
    backgroundColor: '#1e293b',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#cbd5e1',
    fontWeight: '800',
    fontSize: 13,
  },
});
