import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Pressable,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  GoalScorer,
  SuggestedSubPlan,
  SubsPerWindowOption,
  MATCH_FOCUS_AREAS,
  MATCH_FOCUS_AREA_CATEGORIES,
  getFixturePotmIds,
} from '@subshuffle/shared';
import { useMobileMatchday } from '../src/context/MobileMatchdayContext';

function formatStopwatch(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function LiveMatchScreen() {
  const router = useRouter();
  const {
    activeTeam,
    activeFixture,
    players,
    activePeriod,
    setActivePeriod,
    setWholeMatchMode,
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
    fetchSuggestedSubs,
    executePlannedSub,
    executeImmediateCustomSub,
    updateFixtureScore,
    setPlayerOfTheMatch,
    savePostMatchRecording,
  } = useMobileMatchday();

  const [goalScorerModalOpen, setGoalScorerModalOpen] = useState(false);
  const [customLiveSubModalOpen, setCustomLiveSubModalOpen] = useState(false);
  const [liveSubOffId, setLiveSubOffId] = useState('');
  const [liveSubOnId, setLiveSubOnId] = useState('');
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [selectedPotmIds, setSelectedPotmIds] = useState<string[]>(() =>
    getFixturePotmIds(activeFixture)
  );
  const [selectedFocusAreas, setSelectedFocusAreas] = useState<string[]>(
    () => activeFixture.postMatchRecording?.improvementFocusAreas || []
  );
  const [customFocusAreas, setCustomFocusAreas] = useState<string[]>(
    () => activeFixture.postMatchRecording?.customFocusAreas || []
  );
  const [customFocusInput, setCustomFocusInput] = useState<string>('');
  const [coachNotes, setCoachNotes] = useState<string>(
    () => activeFixture.postMatchRecording?.notes || ''
  );
  const [showWholeMatchSubList, setShowWholeMatchSubList] = useState<boolean>(false);
  const [scheduleConfigModalOpen, setScheduleConfigModalOpen] = useState<boolean>(false);
  const [configInterval, setConfigInterval] = useState<number>(subIntervalMinutes);
  const [configSubsPerWindow, setConfigSubsPerWindow] = useState<SubsPerWindowOption>('auto');
  const [configEnsureEveryone, setConfigEnsureEveryone] = useState<boolean>(false);
  const [configApplying, setConfigApplying] = useState<boolean>(false);

  const playerMap = new Map(players.map((p) => [p.id, p]));
  const periodCount =
    activeFixture.matchPeriodCount || activeTeam.settings.matchPeriodCount || 2;
  const isWholeMatchMode = periodCount === 1;
  const allPlannedSubs = [...(activeFixture.matchSquad?.plannedInGameSubs || [])].sort(
    (a, b) =>
      (a.matchMinute || a.targetMinute) - (b.matchMinute || b.targetMinute) ||
      a.period - b.period ||
      a.targetMinute - b.targetMinute
  );
  const plannedSubs =
    isWholeMatchMode || showWholeMatchSubList
      ? allPlannedSubs
      : allPlannedSubs.filter((s) => s.period === activePeriod);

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

  const handleFinishMatch = async () => {
    await updateFixtureScore(homeScore, awayScore, activeFixture.scorers, 'Completed', false);
    await setPlayerOfTheMatch(selectedPotmIds);
    const trimmedNotes = coachNotes.trim();
    await savePostMatchRecording({
      trackingMode: 'full_credit',
      actualMinutesByPlayer: {},
      recordedAt: new Date().toISOString(),
      ...(selectedFocusAreas.length > 0 ? { improvementFocusAreas: selectedFocusAreas } : {}),
      ...(customFocusAreas.length > 0 ? { customFocusAreas } : {}),
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    });
    setCompleteModalOpen(false);
    router.back();
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.liveTag}>🔴 LIVE TOUCHLINE CONSOLE</Text>
          <Text style={styles.matchupText}>
            {activeTeam.name} vs {activeFixture.opponent}
          </Text>
        </View>
        <Pressable style={styles.closeBtn} onPress={() => router.back()}>
          <Text style={styles.closeBtnText}>✕ Exit</Text>
        </Pressable>
      </View>

      {/* Live Scoreboard */}
      <View style={styles.scoreboardCard}>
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

      {/* Whole Match Mode vs 2 Halves Toggle & Period Switcher */}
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
                await resetPeriodTimer();
                setActivePeriod(p);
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

      {/* Pocket-Safe Stopwatch */}
      <View style={styles.timerCard}>
        <Text style={styles.periodLabel}>
          {isWholeMatchMode
            ? `⏱️ WHOLE MATCH CONTINUOUS PLAN • TARGET ${Math.floor(
                periodDurationSeconds / 60
              )}:00`
            : `PERIOD ${activePeriod} • TARGET ${Math.floor(periodDurationSeconds / 60)}:00`}
        </Text>
        <Text style={styles.stopwatchDigits}>{formatStopwatch(elapsedSeconds)}</Text>

        <View style={styles.alarmStatusBanner}>
          <Text style={styles.alarmStatusText}>
            {isTimerRunning
              ? `🔔 ${scheduledAlarmsCount} OS Background Alarm(s) Armed (Pocket-Safe)`
              : '⏸️ Start timer to arm background substitution & whistle alarms'}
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

      {/* Next Rotation Buzzer Card */}
      {(() => {
        const nextPendingSub = allPlannedSubs
          .filter((s) => (isWholeMatchMode || s.period === activePeriod) && !s.executed)
          .sort((a, b) => a.targetMinute - b.targetMinute)[0];
        const intervalSecs = Math.max(1, subIntervalMinutes) * 60;
        const safeAnchor = Math.min(elapsedSeconds, Math.max(0, buzzerAnchorSeconds));
        const elapsedSinceAnchor = Math.max(0, elapsedSeconds - safeAnchor);
        const intoInterval = elapsedSinceAnchor % intervalSecs;
        const intervalRemaining =
          elapsedSinceAnchor > 0 && intoInterval === 0 ? 0 : intervalSecs - intoInterval;
        const secondsRemaining = nextPendingSub
          ? Math.max(0, Math.round(nextPendingSub.targetMinute * 60) - elapsedSeconds)
          : intervalRemaining;

        return (
          <View style={styles.buzzerCard}>
            <View style={styles.buzzerHeader}>
              <Text style={styles.buzzerTitle}>🔔 NEXT ROTATION BUZZER</Text>
              <Text style={styles.buzzerMeta}>
                {nextPendingSub
                  ? `Next Window: ${Math.round(nextPendingSub.targetMinute)}'`
                  : `Every ${subIntervalMinutes}m`}
                {safeAnchor > 0 ? ` · Reset ${formatStopwatch(safeAnchor)}` : ''}
              </Text>
            </View>
            <Text style={styles.buzzerDigits}>{formatStopwatch(secondsRemaining)}</Text>
            <View style={styles.buzzerActions}>
              <Pressable style={styles.buzzerActionBtn} onPress={restartRotationBuzzer}>
                <Text style={styles.buzzerActionText}>↺ Restart Buzzer</Text>
              </Pressable>
              <Pressable
                style={[styles.buzzerActionBtn, styles.buzzerConfigBtn]}
                onPress={() => {
                  setConfigInterval(subIntervalMinutes);
                  setScheduleConfigModalOpen(true);
                }}
              >
                <Text style={styles.buzzerConfigText}>⚙️ Configure Schedule</Text>
              </Pressable>
            </View>
          </View>
        );
      })()}

      {/* Scheduled Rolling Substitutions */}
      <View style={styles.subsSection}>
        <View style={styles.subsSectionHeader}>
          <Text style={styles.sectionTitle}>
            {isWholeMatchMode
              ? 'Whole Match Continuous Sub Plan'
              : showWholeMatchSubList
              ? 'Whole Match Sub List (All Periods)'
              : `Substitutions (Period ${activePeriod})`}
          </Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {!isWholeMatchMode && (
              <Pressable
                style={[
                  styles.addLiveSubBtn,
                  {
                    backgroundColor: showWholeMatchSubList ? '#064e3b' : '#1e293b',
                  },
                ]}
                onPress={() => setShowWholeMatchSubList((prev) => !prev)}
              >
                <Text style={styles.addLiveSubBtnText}>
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
          </View>
        </View>

        {plannedSubs.map((sub) => {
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
                styles.subCard,
                isDue && styles.subCardDue,
                sub.executed && styles.subCardDone,
              ]}
            >
              <View style={styles.subInfo}>
                <Text style={styles.subMinuteBadge}>{displayMinute}&apos;</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.subOnText}>🟢 ON: {onPlayer?.name || sub.onPlayerId}</Text>
                  <Text style={styles.subOffText}>
                    🔴 OFF: {offPlayer?.name || sub.offPlayerId} ({sub.position})
                    {!isWholeMatchMode && showWholeMatchSubList ? ` • P${sub.period}` : ''}
                  </Text>
                </View>
              </View>

              <Pressable
                disabled={sub.executed}
                onPress={() => executePlannedSub(sub)}
                style={[styles.execSubBtn, sub.executed && styles.execSubBtnDone]}
              >
                <Text style={styles.execSubBtnText}>
                  {sub.executed ? '✓ Done' : '⚡ Sub Now'}
                </Text>
              </Pressable>
            </View>
          );
        })}

        {plannedSubs.length === 0 && (
          <Text style={styles.emptySubText}>
            No rolling subs scheduled for Period {activePeriod}. Use "⏱️ Sub Scheduler" on the Pitch
            tab to generate a plan.
          </Text>
        )}
      </View>

      {/* Complete Match Button */}
      <Pressable
        style={styles.completeMatchBtn}
        onPress={() => {
          setSelectedPotmIds(getFixturePotmIds(activeFixture));
          setSelectedFocusAreas(activeFixture.postMatchRecording?.improvementFocusAreas || []);
          setCustomFocusAreas(activeFixture.postMatchRecording?.customFocusAreas || []);
          setCustomFocusInput('');
          setCoachNotes(activeFixture.postMatchRecording?.notes || '');
          setCompleteModalOpen(true);
        }}
      >
        <Text style={styles.completeMatchBtnText}>
          🏁 Complete Match & Award Player(s) of the Match
        </Text>
      </Pressable>

      {/* Live Custom Substitution Modal */}
      <Modal visible={customLiveSubModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>⚡ Make Live Substitution Now</Text>
            <Text style={styles.subHint}>
              Select who comes OFF the pitch and who comes ON from the bench at minute {Math.max(1, Math.floor(elapsedSeconds / 60))}&apos;:
            </Text>

            <Text style={[styles.sectionTitle, { fontSize: 13, marginTop: 10, marginBottom: 4 }]}>
              Player Coming OFF (Pitch):
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 4 }}>
              {(() => {
                const currentLineup = (activeFixture.matchSquad?.lineupsByPeriod || []).find(
                  (lp) => lp.period === activePeriod
                );
                return (currentLineup?.onPitch || []).map((op) => {
                  const p = playerMap.get(op.playerId);
                  const isSelected = liveSubOffId === op.playerId;
                  return (
                    <Pressable
                      key={op.playerId}
                      style={[
                        styles.playerChip,
                        isSelected && { backgroundColor: '#ef4444', borderColor: '#b91c1c' },
                      ]}
                      onPress={() => setLiveSubOffId(op.playerId)}
                    >
                      <Text style={[styles.playerChipText, isSelected && { color: '#ffffff' }]}>
                        🔴 #{p?.squadNumber ?? '-'} {p?.name || op.playerId} ({op.position})
                      </Text>
                    </Pressable>
                  );
                });
              })()}
            </ScrollView>

            <Text style={[styles.sectionTitle, { fontSize: 13, marginTop: 10, marginBottom: 4 }]}>
              Player Coming ON (Bench):
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 4 }}>
              {(() => {
                const currentLineup = (activeFixture.matchSquad?.lineupsByPeriod || []).find(
                  (lp) => lp.period === activePeriod
                );
                return (currentLineup?.bench || []).map((bid) => {
                  const p = playerMap.get(bid);
                  const isSelected = liveSubOnId === bid;
                  return (
                    <Pressable
                      key={bid}
                      style={[
                        styles.playerChip,
                        isSelected && { backgroundColor: '#10b981', borderColor: '#059669' },
                      ]}
                      onPress={() => setLiveSubOnId(bid)}
                    >
                      <Text style={[styles.playerChipText, isSelected && { color: '#ffffff' }]}>
                        🟢 #{p?.squadNumber ?? '-'} {p?.name || bid}
                      </Text>
                    </Pressable>
                  );
                });
              })()}
            </ScrollView>

            <Pressable
              disabled={!liveSubOffId || !liveSubOnId}
              style={[
                styles.mainTimerBtn,
                { marginTop: 16, backgroundColor: !liveSubOffId || !liveSubOnId ? '#334155' : '#10b981' },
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
              <Text style={styles.mainTimerBtnText}>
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

      {/* Goal Scorer Attribution Modal */}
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

      {/* Complete Match, Joint POTM & Post-Match Focus Areas Modal */}
      <Modal visible={completeModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>
                🏁 Full Time ({homeScore} - {awayScore}) — Complete Match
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

              <Text style={[styles.sectionTitle, { fontSize: 13, marginTop: 6, marginBottom: 4 }]}>
                🎯 Areas of Improvement (Next Training Focus)
              </Text>
              <Text style={styles.subHint}>
                Tap areas to focus on at the next training session (private to coaches):
              </Text>
              {MATCH_FOCUS_AREA_CATEGORIES.map((category) => (
                <View key={category} style={{ marginBottom: 8 }}>
                  <Text style={styles.focusCategoryLabel}>{category}</Text>
                  <View style={styles.pillGrid}>
                    {MATCH_FOCUS_AREAS.filter((a) => a.category === category).map((area) => {
                      const isSelected = selectedFocusAreas.includes(area.id);
                      return (
                        <Pressable
                          key={area.id}
                          style={[
                            styles.playerChip,
                            { minHeight: 44, justifyContent: 'center' },
                            isSelected && styles.playerChipSelected,
                          ]}
                          onPress={() =>
                            setSelectedFocusAreas((prev) =>
                              prev.includes(area.id)
                                ? prev.filter((id) => id !== area.id)
                                : [...prev, area.id]
                            )
                          }
                        >
                          <Text style={styles.playerChipText}>
                            {isSelected ? '✓ ' : ''}
                            {area.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}

              {customFocusAreas.length > 0 && (
                <View style={styles.pillGrid}>
                  {customFocusAreas.map((tag) => (
                    <Pressable
                      key={tag}
                      style={[styles.playerChip, styles.playerChipSelected]}
                      onPress={() =>
                        setCustomFocusAreas((prev) => prev.filter((item) => item !== tag))
                      }
                    >
                      <Text style={styles.playerChipText}>{tag} ✕</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <View style={styles.customFocusRow}>
                <TextInput
                  style={styles.customFocusInput}
                  value={customFocusInput}
                  onChangeText={setCustomFocusInput}
                  maxLength={60}
                  placeholder="Custom focus (e.g. Back-post marking)"
                  placeholderTextColor="#64748b"
                />
                <Pressable
                  style={styles.customFocusAddBtn}
                  onPress={() => {
                    const cleaned = customFocusInput.trim().slice(0, 60).trim();
                    if (!cleaned || customFocusAreas.length >= 10) return;
                    if (!customFocusAreas.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
                      setCustomFocusAreas((prev) => [...prev, cleaned]);
                    }
                    setCustomFocusInput('');
                  }}
                >
                  <Text style={styles.customFocusAddText}>+ Add</Text>
                </Pressable>
              </View>

              <Text style={[styles.sectionTitle, { fontSize: 13, marginTop: 10, marginBottom: 4 }]}>
                📝 Coach Match Thoughts (Private)
              </Text>
              <TextInput
                style={styles.coachNotesInput}
                value={coachNotes}
                onChangeText={setCoachNotes}
                maxLength={2000}
                multiline
                numberOfLines={3}
                placeholder="e.g. Conceded from corners and rushed throw-ins under pressure..."
                placeholderTextColor="#64748b"
              />

              <Pressable style={styles.finishConfirmBtn} onPress={handleFinishMatch}>
                <Text style={styles.finishConfirmText}>
                  ✅ Save Result, Focus Areas &amp; Minutes
                </Text>
              </Pressable>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setCompleteModalOpen(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Inline Configure Sub Schedule Modal */}
      <Modal visible={scheduleConfigModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>⚙️ Configure Sub Schedule (Live)</Text>
            <Text style={styles.subHint}>
              Adjust the buzzer interval or regenerate remaining substitutions from minute{' '}
              {Math.floor(elapsedSeconds / 60)}&apos; without leaving Live Match.
            </Text>

            <Text style={[styles.sectionTitle, { fontSize: 13, marginTop: 6, marginBottom: 6 }]}>
              Rotation Interval:
            </Text>
            <View style={styles.pillGrid}>
              {[5, 8, 10, 12, 15].map((mins) => (
                <Pressable
                  key={mins}
                  style={[
                    styles.playerChip,
                    { minHeight: 44, justifyContent: 'center' },
                    configInterval === mins && styles.playerChipSelected,
                  ]}
                  onPress={() => setConfigInterval(mins)}
                >
                  <Text style={styles.playerChipText}>{mins}m</Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.sectionTitle, { fontSize: 13, marginTop: 4, marginBottom: 6 }]}>
              Subs Per Window:
            </Text>
            <View style={styles.pillGrid}>
              {(
                [
                  { value: 'auto', label: 'Auto' },
                  { value: 1, label: '1' },
                  { value: 2, label: '2' },
                  { value: 3, label: '3' },
                  { value: 'all_bench', label: 'All' },
                ] as { value: SubsPerWindowOption; label: string }[]
              ).map((opt) => (
                <Pressable
                  key={String(opt.value)}
                  style={[
                    styles.playerChip,
                    { minHeight: 44, justifyContent: 'center' },
                    configSubsPerWindow === opt.value && styles.playerChipSelected,
                  ]}
                  onPress={() => setConfigSubsPerWindow(opt.value)}
                >
                  <Text style={styles.playerChipText}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              style={[
                styles.playerChip,
                { marginBottom: 12, minHeight: 44, justifyContent: 'center' },
                configEnsureEveryone && styles.playerChipSelected,
              ]}
              onPress={() => setConfigEnsureEveryone((prev) => !prev)}
            >
              <Text style={styles.playerChipText}>
                {configEnsureEveryone ? '✅ ' : '⬜ '}Ensure everyone is a sub at least once
              </Text>
            </Pressable>

            <Pressable
              disabled={configApplying}
              style={[styles.finishConfirmBtn, { backgroundColor: '#f59e0b', minHeight: 44 }]}
              onPress={async () => {
                setConfigApplying(true);
                try {
                  await reconfigureLiveSubSchedule({ intervalMinutes: configInterval });
                  setScheduleConfigModalOpen(false);
                } finally {
                  setConfigApplying(false);
                }
              }}
            >
              <Text style={styles.finishConfirmText}>
                Save Interval Only ({configInterval}m)
              </Text>
            </Pressable>

            <Pressable
              disabled={configApplying}
              style={[styles.finishConfirmBtn, { minHeight: 44 }]}
              onPress={async () => {
                setConfigApplying(true);
                try {
                  const plans: SuggestedSubPlan[] = await fetchSuggestedSubs(
                    configInterval,
                    configSubsPerWindow,
                    configEnsureEveryone,
                    activePeriod,
                    Math.floor(elapsedSeconds / 60)
                  );
                  await reconfigureLiveSubSchedule({
                    intervalMinutes: configInterval,
                    plansToApply: plans,
                  });
                  setScheduleConfigModalOpen(false);
                } finally {
                  setConfigApplying(false);
                }
              }}
            >
              <Text style={styles.finishConfirmText}>
                {configApplying ? 'Regenerating...' : '🔄 Regenerate & Apply Plan'}
              </Text>
            </Pressable>

            <Pressable
              disabled={configApplying}
              style={[styles.cancelBtn, { marginBottom: 8, minHeight: 44, justifyContent: 'center' }]}
              onPress={async () => {
                setConfigApplying(true);
                try {
                  await reconfigureLiveSubSchedule({
                    intervalMinutes: configInterval,
                    clearRemainingSchedule: true,
                  });
                  setScheduleConfigModalOpen(false);
                } finally {
                  setConfigApplying(false);
                }
              }}
            >
              <Text style={[styles.cancelBtnText, { color: '#fda4af' }]}>
                Clear Schedule (Interval Only)
              </Text>
            </Pressable>

            <Pressable
              style={[styles.cancelBtn, { minHeight: 44, justifyContent: 'center' }]}
              onPress={() => setScheduleConfigModalOpen(false)}
            >
              <Text style={styles.cancelBtnText}>Close</Text>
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
  content: {
    padding: 16,
    paddingTop: 52,
    paddingBottom: 36,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  liveTag: {
    color: '#ef4444',
    fontWeight: '900',
    fontSize: 12,
    letterSpacing: 0.8,
  },
  matchupText: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  closeBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  closeBtnText: {
    color: '#f8fafc',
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
    gap: 10,
  },
  scoreBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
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
    width: 32,
    height: 32,
    borderRadius: 8,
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
  },
  scoreVs: {
    color: '#64748b',
    fontSize: 24,
    fontWeight: '900',
    paddingHorizontal: 8,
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
    paddingVertical: 9,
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
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#1e293b',
    marginBottom: 16,
  },
  periodLabel: {
    color: '#38bdf8',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  stopwatchDigits: {
    color: '#f8fafc',
    fontSize: 60,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginVertical: 6,
  },
  alarmStatusBanner: {
    backgroundColor: '#064e3b',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 14,
  },
  alarmStatusText: {
    color: '#a7f3d0',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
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
  buzzerCard: {
    backgroundColor: '#0f172a',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 18,
  },
  buzzerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  buzzerTitle: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  buzzerMeta: {
    color: '#cbd5e1',
    fontSize: 11,
    fontWeight: '700',
  },
  buzzerDigits: {
    color: '#fbbf24',
    fontSize: 38,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginBottom: 12,
  },
  buzzerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  buzzerActionBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: '#1e293b',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#f59e0b',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  buzzerActionText: {
    color: '#fcd34d',
    fontWeight: '800',
    fontSize: 12,
  },
  buzzerConfigBtn: {
    borderColor: '#38bdf8',
  },
  buzzerConfigText: {
    color: '#7dd3fc',
    fontWeight: '800',
    fontSize: 12,
  },
  subsSection: {
    marginTop: 4,
  },
  subsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  addLiveSubBtn: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  addLiveSubBtnText: {
    color: '#ffffff',
    fontWeight: '900',
    fontSize: 12,
  },
  sectionTitle: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 10,
  },
  subCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#0f172a',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#1e293b',
    marginBottom: 10,
  },
  subCardDue: {
    borderColor: '#f59e0b',
    backgroundColor: '#451a03',
  },
  subCardDone: {
    opacity: 0.55,
  },
  subInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginRight: 8,
  },
  subMinuteBadge: {
    color: '#38bdf8',
    fontSize: 18,
    fontWeight: '900',
  },
  subOnText: {
    color: '#4ade80',
    fontWeight: '800',
    fontSize: 14,
  },
  subOffText: {
    color: '#f87171',
    fontWeight: '700',
    fontSize: 13,
    marginTop: 2,
  },
  execSubBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: 14,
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
  emptySubText: {
    color: '#64748b',
    fontSize: 12,
    fontStyle: 'italic',
    marginBottom: 10,
  },
  completeMatchBtn: {
    backgroundColor: '#0284c7',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  completeMatchBtnText: {
    color: '#f8fafc',
    fontWeight: '900',
    fontSize: 14,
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
    marginBottom: 8,
  },
  subHint: {
    color: '#94a3b8',
    fontSize: 12,
    marginBottom: 10,
  },
  pillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  playerChip: {
    backgroundColor: '#020617',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#334155',
  },
  playerChipSelected: {
    backgroundColor: '#78350f',
    borderColor: '#fbbf24',
  },
  playerChipText: {
    color: '#f8fafc',
    fontSize: 12,
    fontWeight: '800',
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
    color: '#e2e8f0',
    fontWeight: '800',
    fontSize: 12,
  },
  focusCategoryLabel: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  customFocusRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  customFocusInput: {
    flex: 1,
    minHeight: 44,
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 10,
    color: '#f8fafc',
    fontSize: 12,
  },
  customFocusAddBtn: {
    minHeight: 44,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#f59e0b',
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  customFocusAddText: {
    color: '#fcd34d',
    fontWeight: '800',
    fontSize: 12,
  },
  coachNotesInput: {
    minHeight: 74,
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    padding: 10,
    color: '#f8fafc',
    fontSize: 12,
    textAlignVertical: 'top',
    marginBottom: 14,
  },
});
