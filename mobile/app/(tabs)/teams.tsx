import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Modal,
  TextInput,
  Alert,
} from 'react-native';
import { useMobileMatchday } from '../../src/context/MobileMatchdayContext';
import { MobileHeaderBar } from '../../src/components/MobileHeaderBar';

export default function WebPlannerAndAccountScreen() {
  const {
    currentUser,
    teams,
    activeTeam,
    setActiveTeamId,
    openWebPlanner,
    refreshAllData,
    loading,
    submitSupportTicket,
    signOut,
    deleteAccount,
    sunlightMode,
  } = useMobileMatchday();

  // Support Ticket Modal
  const [supportOpen, setSupportOpen] = useState(false);
  const [ticketCat, setTicketCat] = useState<'bug' | 'feature' | 'question'>('bug');
  const [ticketSummary, setTicketSummary] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account & All Data?',
      'This will permanently delete your coach profile, all teams, players, fixtures, and lineups. This action is irreversible.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Permanently Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteAccount();
            } catch (err: any) {
              Alert.alert(
                'Error',
                err?.message || 'Could not delete account. Please try again.'
              );
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView
      style={[styles.container, sunlightMode && styles.containerSunlight]}
      contentContainerStyle={styles.content}
    >
      <MobileHeaderBar />

      {/* Section 1: Full Web Planner Launcher */}
      <View style={[styles.sectionCard, sunlightMode && styles.cardSunlight]}>
        <Text style={styles.sectionTitle}>🌐 SubShuffle Web Planner</Text>
        <Text style={styles.sectionSubText}>
          Full team administration, squad rosters, holiday calendars, custom formations,
          and season matrices are managed in the SubShuffle Web App. Any changes you make
          on the web sync directly to your touchline Live Match console.
        </Text>

        <Pressable
          style={styles.primaryWebBtn}
          onPress={() => openWebPlanner()}
        >
          <Text style={styles.primaryWebBtnText}>🌐 Open SubShuffle Web Planner</Text>
        </Pressable>

        <View style={styles.webQuickLinksList}>
          <Pressable
            style={styles.webQuickLinkBtn}
            onPress={() => openWebPlanner()}
          >
            <Text style={styles.webQuickLinkText}>📅 Manage Fixtures & Lineups on Web</Text>
            <Text style={styles.webQuickLinkArrow}>↗</Text>
          </Pressable>

          <Pressable
            style={styles.webQuickLinkBtn}
            onPress={() => openWebPlanner()}
          >
            <Text style={styles.webQuickLinkText}>👟 Manage Squad & Holidays on Web</Text>
            <Text style={styles.webQuickLinkArrow}>↗</Text>
          </Pressable>

          <Pressable
            style={styles.webQuickLinkBtn}
            onPress={() => openWebPlanner()}
          >
            <Text style={styles.webQuickLinkText}>📊 View Season Stats & Matrix on Web</Text>
            <Text style={styles.webQuickLinkArrow}>↗</Text>
          </Pressable>
        </View>
      </View>

      {/* Section 2: Switch Active Team */}
      <View style={[styles.sectionCard, sunlightMode && styles.cardSunlight]}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>⚽ Switch Active Team ({teams.length})</Text>
          <Pressable
            style={styles.syncTeamsBtn}
            disabled={loading}
            onPress={() => refreshAllData()}
          >
            <Text style={styles.syncTeamsBtnText}>
              {loading ? 'Syncing...' : '↻ Sync Teams from Web'}
            </Text>
          </Pressable>
        </View>

        {teams.map((t) => {
          const isCurrent = t.id === activeTeam.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setActiveTeamId(t.id)}
              style={[styles.teamRow, isCurrent && styles.teamRowActive]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.teamName}>
                  {t.name} ({t.ageGroup})
                </Text>
                <Text style={styles.teamSub}>
                  {t.settings.pitchPlayerCount}v{t.settings.pitchPlayerCount} •{' '}
                  {t.settings.matchPeriodCount}x{t.settings.periodDurationMinutes}m • Season{' '}
                  {t.settings.currentSeason || '2026/2027'}
                </Text>
              </View>
              {isCurrent ? (
                <View style={styles.activeTag}>
                  <Text style={styles.activeTagText}>ACTIVE</Text>
                </View>
              ) : (
                <View style={styles.switchBtn}>
                  <Text style={styles.switchBtnText}>Select</Text>
                </View>
              )}
            </Pressable>
          );
        })}

        {teams.length === 0 && (
          <Text style={styles.emptyTeamsText}>
            No teams found yet. Open the SubShuffle Web Planner to create your team, then
            tap "↻ Sync Teams from Web".
          </Text>
        )}
      </View>

      {/* Section 3: Support & Account */}
      <View style={[styles.sectionCard, sunlightMode && styles.cardSunlight]}>
        <Text style={styles.sectionTitle}>💬 Support & Account</Text>
        <Pressable style={styles.supportBtn} onPress={() => setSupportOpen(true)}>
          <Text style={styles.supportBtnText}>💬 Submit Help / Feedback Ticket</Text>
        </Pressable>
        <Pressable style={styles.signOutFullBtn} onPress={signOut}>
          <Text style={styles.signOutFullText}>
            {currentUser
              ? `Sign Out (${currentUser.email})`
              : 'Exit Demo Mode & Sign In to Your Account'}
          </Text>
        </Pressable>
        {currentUser ? (
          <Pressable style={styles.deleteAccountBtn} onPress={handleDeleteAccount}>
            <Text style={styles.deleteAccountText}>
              🗑️ Permanently Delete Account &amp; All Data
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Help & Support Ticket Modal */}
      <Modal visible={supportOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>💬 Help & Feedback</Text>
            <View style={styles.chipRow}>
              {(
                [
                  { id: 'bug', label: '🐛 Bug' },
                  { id: 'feature', label: '💡 Feature' },
                  { id: 'question', label: '❓ Question' },
                ] as const
              ).map((c) => (
                <Pressable
                  key={c.id}
                  style={[
                    styles.optionChip,
                    ticketCat === c.id && styles.optionChipActive,
                  ]}
                  onPress={() => setTicketCat(c.id)}
                >
                  <Text
                    style={[
                      styles.optionChipText,
                      ticketCat === c.id && styles.optionChipTextActive,
                    ]}
                  >
                    {c.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Summary</Text>
            <TextInput
              style={styles.input}
              placeholder="Short summary..."
              placeholderTextColor="#64748b"
              value={ticketSummary}
              onChangeText={setTicketSummary}
            />
            <Text style={styles.label}>Details</Text>
            <TextInput
              style={[styles.input, { height: 100, textAlignVertical: 'top' }]}
              multiline
              placeholder="How can we help?"
              placeholderTextColor="#64748b"
              value={ticketDesc}
              onChangeText={setTicketDesc}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Pressable
                style={styles.saveBtn}
                onPress={async () => {
                  if (!ticketSummary.trim()) return;
                  await submitSupportTicket(ticketCat, ticketSummary, ticketDesc);
                  setTicketSummary('');
                  setTicketDesc('');
                  setSupportOpen(false);
                }}
              >
                <Text style={styles.saveBtnText}>🚀 Submit Ticket</Text>
              </Pressable>
              <Pressable style={styles.cancelBtn} onPress={() => setSupportOpen(false)}>
                <Text style={styles.cancelBtnText}>Close</Text>
              </Pressable>
            </View>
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
    paddingBottom: 32,
  },
  cardSunlight: {
    backgroundColor: '#020617',
    borderColor: '#f8fafc',
  },
  sectionCard: {
    backgroundColor: '#0f172a',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 6,
  },
  sectionSubText: {
    color: '#94a3b8',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  primaryWebBtn: {
    backgroundColor: '#10b981',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  primaryWebBtnText: {
    color: '#022c22',
    fontWeight: '900',
    fontSize: 14,
  },
  webQuickLinksList: {
    gap: 8,
  },
  webQuickLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#020617',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1e293b',
  },
  webQuickLinkText: {
    color: '#e2e8f0',
    fontSize: 13,
    fontWeight: '800',
  },
  webQuickLinkArrow: {
    color: '#38bdf8',
    fontSize: 14,
    fontWeight: '900',
  },
  syncTeamsBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#334155',
  },
  syncTeamsBtnText: {
    color: '#38bdf8',
    fontWeight: '800',
    fontSize: 11,
  },
  teamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#020617',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 8,
    gap: 8,
  },
  teamRowActive: {
    borderColor: '#10b981',
    backgroundColor: '#064e3b',
  },
  teamName: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '800',
  },
  teamSub: {
    color: '#94a3b8',
    fontSize: 11,
    marginTop: 2,
  },
  activeTag: {
    backgroundColor: '#10b981',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  activeTagText: {
    color: '#022c22',
    fontSize: 10,
    fontWeight: '900',
  },
  switchBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  switchBtnText: {
    color: '#e2e8f0',
    fontSize: 11,
    fontWeight: '800',
  },
  emptyTeamsText: {
    color: '#94a3b8',
    fontSize: 12,
    fontStyle: 'italic',
  },
  label: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  optionChip: {
    backgroundColor: '#020617',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#334155',
  },
  optionChipActive: {
    backgroundColor: '#064e3b',
    borderColor: '#10b981',
  },
  optionChipText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '700',
  },
  optionChipTextActive: {
    color: '#10b981',
    fontWeight: '900',
  },
  input: {
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: '#f8fafc',
    fontSize: 13,
    marginBottom: 10,
  },
  supportBtn: {
    backgroundColor: '#1e293b',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 8,
  },
  supportBtnText: {
    color: '#38bdf8',
    fontWeight: '800',
    fontSize: 13,
  },
  signOutFullBtn: {
    backgroundColor: '#450a0a',
    borderWidth: 1,
    borderColor: '#ef4444',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  signOutFullText: {
    color: '#fca5a5',
    fontWeight: '800',
    fontSize: 13,
  },
  deleteAccountBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  deleteAccountText: {
    color: '#f87171',
    fontWeight: '700',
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
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 10,
  },
  saveBtn: {
    flex: 1,
    backgroundColor: '#10b981',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#022c22',
    fontWeight: '900',
    fontSize: 13,
  },
  cancelBtn: {
    flex: 0.7,
    backgroundColor: '#1e293b',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#e2e8f0',
    fontWeight: '800',
    fontSize: 13,
  },
});
