import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  SafeAreaView,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import {
  ENGLAND_FOOTBALL_SESSIONS_URL,
  TrainingBlockPhase,
  getFaAgePhaseHint,
  getMatchFocusAreaLabel,
  suggestGroupFormat,
} from '@subshuffle/shared';
import { useMobileMatchday } from '../src/context/MobileMatchdayContext';

const PHASE_LABELS: Record<TrainingBlockPhase, string> = {
  warmup: '1. Warm-Up',
  technical: '2. Technical',
  conditioned_game: '3. Conditioned Game',
  free_play: '4. Free Play',
  custom: 'Custom Drill',
};

function isSafeHttpsUrl(url?: string): url is string {
  return Boolean(url && /^https:\/\/.+/i.test(url.trim()));
}

export default function PitchsideTrainingScreen() {
  const router = useRouter();
  const {
    activeTeam,
    trainingSessions,
    improvementTrends,
    refreshTrainingSessions,
  } = useMobileMatchday();

  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [checkedBlocks, setCheckedBlocks] = useState<Record<string, boolean>>({});

  useEffect(() => {
    refreshTrainingSessions('5');
  }, [refreshTrainingSessions]);

  const activeSession =
    trainingSessions.find((s) => s.id === selectedSessionId) || trainingSessions[0] || null;

  const toggleBlockDone = (blockId: string) => {
    setCheckedBlocks((prev) => ({ ...prev, [blockId]: !prev[blockId] }));
  };

  const openSafeUrl = async (url?: string) => {
    if (!isSafeHttpsUrl(url)) return;
    await Linking.openURL(url.trim());
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>📋 Pitchside Training Plan</Text>
          <Text style={styles.headerSubtitle}>
            {activeTeam.name} • {getFaAgePhaseHint(activeTeam.ageGroup)}
          </Text>
        </View>
        <Pressable style={styles.closeBtn} onPress={() => router.back()}>
          <Text style={styles.closeBtnText}>Close</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* England Football Sessions Quick Access */}
        <Pressable
          style={styles.faLibraryCard}
          onPress={() => openSafeUrl(ENGLAND_FOOTBALL_SESSIONS_URL)}
        >
          <View style={styles.faLibraryInfo}>
            <Text style={styles.faLibraryTitle}>🏴󠁧󠁢󠁥󠁮󠁧󠁿 England Football Learning Library</Text>
            <Text style={styles.faLibrarySubtitle}>
              Tap to open FA practice sessions &amp; instructional drill videos
            </Text>
          </View>
          <Text style={styles.faLibraryArrow}>Open ↗</Text>
        </Pressable>

        {/* Recent Match Improvement Areas & Reflections */}
        {improvementTrends &&
          (improvementTrends.focusAreas.length > 0 ||
            improvementTrends.matchReflections.length > 0) && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                Recent Match Focus Areas ({improvementTrends.fixtureCount} games)
              </Text>
              <View style={styles.chipsWrap}>
                {improvementTrends.focusAreas.slice(0, 6).map((item) => (
                  <View key={item.focusAreaId} style={styles.trendChip}>
                    <Text style={styles.trendChipText}>
                      {getMatchFocusAreaLabel(item.focusAreaId)} ({item.count})
                      {item.inLastMatch ? ' • Last Match' : ''}
                    </Text>
                  </View>
                ))}
              </View>

              {improvementTrends.matchReflections
                .filter((r) => Boolean(r.notes))
                .slice(0, 2)
                .map((r) => (
                  <View key={r.fixtureId} style={styles.reflectionBox}>
                    <Text style={styles.reflectionHeader}>
                      vs {r.opponent} ({r.date})
                    </Text>
                    <Text style={styles.reflectionBody}>&ldquo;{r.notes}&rdquo;</Text>
                  </View>
                ))}
            </View>
          )}

        {/* Active / Saved Session Selector & Checklist */}
        {trainingSessions.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyTitle}>No Saved Training Sessions Yet</Text>
            <Text style={styles.emptyBody}>
              Build your FA 4-part training session from recent post-match areas of improvement on the SubShuffle Web Planner, then pull it up here pitchside as a live checklist.
            </Text>
          </View>
        ) : (
          <View style={styles.sessionSection}>
            {trainingSessions.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.sessionSelectorRow}
              >
                {trainingSessions.map((s) => {
                  const isCurrent = activeSession?.id === s.id;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => setSelectedSessionId(s.id)}
                      style={[
                        styles.sessionPill,
                        isCurrent && styles.sessionPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.sessionPillText,
                          isCurrent && styles.sessionPillTextActive,
                        ]}
                      >
                        {s.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {activeSession && (
              <View style={styles.card}>
                <View style={styles.sessionHeaderRow}>
                  <Text style={styles.sessionTitle}>{activeSession.title}</Text>
                  <View style={styles.statusBadge}>
                    <Text style={styles.statusBadgeText}>{activeSession.status}</Text>
                  </View>
                </View>

                <Text style={styles.sessionMeta}>
                  {activeSession.date ? `📅 ${activeSession.date}  •  ` : ''}⏱️{' '}
                  {activeSession.durationMinutes} mins
                  {activeSession.expectedPlayerCount
                    ? `  •  👥 ${suggestGroupFormat(activeSession.expectedPlayerCount)}`
                    : ''}
                </Text>

                {activeSession.focusAreaIds.length > 0 && (
                  <View style={styles.chipsWrap}>
                    {activeSession.focusAreaIds.map((id) => (
                      <View key={id} style={styles.focusChip}>
                        <Text style={styles.focusChipText}>{getMatchFocusAreaLabel(id)}</Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.blocksList}>
                  {activeSession.blocks.map((block, idx) => {
                    const key = block.id || `${activeSession.id}-${idx}`;
                    const done = Boolean(checkedBlocks[key]);
                    const hasSafeUrl = isSafeHttpsUrl(block.resourceUrl);

                    return (
                      <View
                        key={key}
                        style={[styles.blockCard, done && styles.blockCardDone]}
                      >
                        <Pressable
                          style={styles.blockTopRow}
                          onPress={() => toggleBlockDone(key)}
                        >
                          <View style={[styles.checkbox, done && styles.checkboxChecked]}>
                            <Text style={styles.checkboxTick}>{done ? '✓' : ''}</Text>
                          </View>
                          <View style={styles.blockTitleWrap}>
                            <Text style={styles.blockPhase}>
                              {PHASE_LABELS[block.phase] || 'Drill'} • {block.durationMinutes}m
                            </Text>
                            <Text
                              style={[styles.blockTitle, done && styles.blockTitleDone]}
                            >
                              {block.title}
                            </Text>
                          </View>
                        </Pressable>

                        {block.notes ? (
                          <Text style={styles.blockNotes}>{block.notes}</Text>
                        ) : null}

                        {block.coachingPoints && block.coachingPoints.length > 0 && (
                          <View style={styles.pointsWrap}>
                            {block.coachingPoints.map((pt, pIdx) => (
                              <Text key={pIdx} style={styles.pointText}>
                                • {pt}
                              </Text>
                            ))}
                          </View>
                        )}

                        {block.equipment && block.equipment.length > 0 && (
                          <Text style={styles.equipmentText}>
                            🎒 Equipment: {block.equipment.join(', ')}
                          </Text>
                        )}

                        {hasSafeUrl && (
                          <Pressable
                            style={styles.drillLinkBtn}
                            onPress={() => openSafeUrl(block.resourceUrl)}
                          >
                            <Text style={styles.drillLinkBtnText}>
                              ▶ Open FA Drill / Video Resource ↗
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    );
                  })}
                </View>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    backgroundColor: '#0f172a',
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: 10,
  },
  headerTitle: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '900',
  },
  headerSubtitle: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  closeBtnText: {
    color: '#e2e8f0',
    fontWeight: '700',
    fontSize: 12,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 36,
  },
  faLibraryCard: {
    backgroundColor: '#0c4a6e',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#0284c7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  faLibraryInfo: {
    flex: 1,
    paddingRight: 10,
  },
  faLibraryTitle: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '800',
  },
  faLibrarySubtitle: {
    color: '#bae6fd',
    fontSize: 11,
    marginTop: 2,
  },
  faLibraryArrow: {
    color: '#ffffff',
    fontWeight: '900',
    fontSize: 13,
  },
  card: {
    backgroundColor: '#0f172a',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#1e293b',
    gap: 10,
  },
  sectionTitle: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '800',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  trendChip: {
    backgroundColor: '#451a03',
    borderWidth: 1,
    borderColor: '#d97706',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  trendChipText: {
    color: '#fde68a',
    fontSize: 11,
    fontWeight: '700',
  },
  reflectionBox: {
    backgroundColor: '#020617',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#1e293b',
  },
  reflectionHeader: {
    color: '#cbd5e1',
    fontSize: 11,
    fontWeight: '700',
  },
  reflectionBody: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 3,
    fontStyle: 'italic',
  },
  emptyTitle: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '800',
  },
  emptyBody: {
    color: '#94a3b8',
    fontSize: 13,
    lineHeight: 19,
  },
  sessionSection: {
    gap: 10,
  },
  sessionSelectorRow: {
    gap: 8,
  },
  sessionPill: {
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sessionPillActive: {
    backgroundColor: '#f59e0b',
    borderColor: '#f59e0b',
  },
  sessionPillText: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '700',
  },
  sessionPillTextActive: {
    color: '#0f172a',
  },
  sessionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sessionTitle: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '900',
    flex: 1,
  },
  statusBadge: {
    backgroundColor: '#1e293b',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  statusBadgeText: {
    color: '#34d399',
    fontSize: 11,
    fontWeight: '800',
  },
  sessionMeta: {
    color: '#94a3b8',
    fontSize: 12,
  },
  focusChip: {
    backgroundColor: '#1e293b',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  focusChipText: {
    color: '#fbbf24',
    fontSize: 11,
    fontWeight: '700',
  },
  blocksList: {
    gap: 10,
    marginTop: 4,
  },
  blockCard: {
    backgroundColor: '#020617',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1e293b',
    gap: 8,
  },
  blockCardDone: {
    borderColor: '#059669',
    backgroundColor: '#022c22',
  },
  blockTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#475569',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#10b981',
    borderColor: '#10b981',
  },
  checkboxTick: {
    color: '#020617',
    fontWeight: '900',
    fontSize: 14,
  },
  blockTitleWrap: {
    flex: 1,
  },
  blockPhase: {
    color: '#f59e0b',
    fontSize: 11,
    fontWeight: '800',
  },
  blockTitle: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 1,
  },
  blockTitleDone: {
    textDecorationLine: 'line-through',
    color: '#94a3b8',
  },
  blockNotes: {
    color: '#cbd5e1',
    fontSize: 12,
    lineHeight: 17,
  },
  pointsWrap: {
    gap: 3,
  },
  pointText: {
    color: '#94a3b8',
    fontSize: 12,
    lineHeight: 17,
  },
  equipmentText: {
    color: '#38bdf8',
    fontSize: 11,
    fontWeight: '700',
  },
  drillLinkBtn: {
    backgroundColor: '#0369a1',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
    marginTop: 2,
  },
  drillLinkBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
});
