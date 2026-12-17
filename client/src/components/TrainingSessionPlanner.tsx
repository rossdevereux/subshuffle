import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Clock,
  Copy,
  ExternalLink,
  Layers,
  Lock,
  MessageSquare,
  Plus,
  Printer,
  Save,
  Sparkles,
  Target,
  Trash2,
  Users,
  Wand2,
} from 'lucide-react';
import { useMatchday } from '../context/MatchdayContext';
import {
  TrainingBlockPhase,
  TrainingSession,
  TrainingSessionBlock,
  TrainingSessionStatus,
} from '../types';
import {
  MATCH_FOCUS_AREAS,
  MATCH_FOCUS_AREA_CATEGORIES,
  getMatchFocusAreaLabel,
} from '../utils/matchFocusAreas';
import {
  ENGLAND_FOOTBALL_SESSIONS_URL,
  formatTrainingSessionForCoaches,
  generateStarterTrainingBlocks,
  getFaAgePhaseHint,
  getTrainingFocusResource,
  suggestGroupFormat,
} from '../utils/trainingResources';

type LookbackWindow = '1' | '3' | '5' | 'all';

const PHASE_LABELS: Record<TrainingBlockPhase, string> = {
  warmup: '1. Arrival / Warm-Up',
  technical: '2. Technical / Skill Practice',
  conditioned_game: '3. Conditioned Game',
  free_play: '4. Free Play & Debrief',
  custom: 'Custom Drill / Block',
};

const LOOKBACK_OPTIONS: { id: LookbackWindow; label: string }[] = [
  { id: '1', label: 'Last Match' },
  { id: '3', label: 'Last 3' },
  { id: '5', label: 'Last 5' },
  { id: 'all', label: 'Full Season' },
];

const QUICK_DURATIONS = [45, 60, 75, 90];

function isValidHttpsUrl(url?: string): boolean {
  if (!url || !url.trim()) return true;
  return /^https:\/\/.+/i.test(url.trim());
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export const TrainingSessionPlanner: React.FC = () => {
  const {
    currentUser,
    activeTeam,
    activeTeamId,
    players,
    isViewer,
    trainingSessions,
    improvementTrends,
    trainingLoading,
    loadTrainingSessionsAndTrends,
    createTrainingSession,
    updateTrainingSession,
    deleteTrainingSession,
  } = useMatchday();

  const [lookback, setLookback] = useState<LookbackWindow>('5');
  const canEdit = !currentUser || !isViewer;
  const [showReflections, setShowReflections] = useState<boolean>(true);
  const [showFocusPicker, setShowFocusPicker] = useState<boolean>(false);

  // Builder form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState<string>('');
  const [date, setDate] = useState<string>(getTodayIso);
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [expectedPlayerCount, setExpectedPlayerCount] = useState<number>(
    Math.max(players.length || 10, 6)
  );
  const [status, setStatus] = useState<TrainingSessionStatus>('Planned');
  const [selectedFocusIds, setSelectedFocusIds] = useState<string[]>([]);
  const [customFocusAreas, setCustomFocusAreas] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState<string>('');
  const [sourceFixtureIds, setSourceFixtureIds] = useState<string[]>([]);
  const [blocks, setBlocks] = useState<TrainingSessionBlock[]>([]);

  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hasSeededInitialFocus, setHasSeededInitialFocus] = useState<boolean>(false);

  useEffect(() => {
    setHasSeededInitialFocus(false);
    setEditingId(null);
    setTitle('');
    setBlocks([]);
    setSelectedFocusIds([]);
    setCustomFocusAreas([]);
    setSourceFixtureIds([]);
  }, [activeTeamId]);

  useEffect(() => {
    if (activeTeamId) {
      loadTrainingSessionsAndTrends(lookback);
    }
  }, [activeTeamId, lookback, loadTrainingSessionsAndTrends]);

  // Seed default focus areas from the team's top improvement trends when first loaded
  useEffect(() => {
    if (hasSeededInitialFocus || editingId) return;
    if (improvementTrends.focusAreas.length > 0 || improvementTrends.customFocusAreas.length > 0) {
      const topIds = improvementTrends.focusAreas.slice(0, 3).map((item) => item.focusAreaId);
      const topCustom = improvementTrends.customFocusAreas.slice(0, 3).map((item) => item.tag);
      const relatedFixtureIds = Array.from(
        new Set(improvementTrends.focusAreas.slice(0, 3).flatMap((item) => item.fixtureIds))
      );
      setSelectedFocusIds(topIds);
      setCustomFocusAreas(topCustom);
      setSourceFixtureIds(relatedFixtureIds);
      if (topIds.length > 0 && !title) {
        setTitle(`Training: ${getMatchFocusAreaLabel(topIds[0])}`);
      }
      if (blocks.length === 0 && (topIds.length > 0 || topCustom.length > 0)) {
        setBlocks(
          generateStarterTrainingBlocks({
            focusAreaIds: topIds,
            customFocusAreas: topCustom,
            durationMinutes,
            expectedPlayerCount,
            ageGroup: activeTeam?.ageGroup,
          })
        );
      }
      setHasSeededInitialFocus(true);
    }
  }, [
    improvementTrends,
    hasSeededInitialFocus,
    editingId,
    title,
    blocks.length,
    durationMinutes,
    expectedPlayerCount,
    activeTeam?.ageGroup,
  ]);

  const faAgePhase = useMemo(() => getFaAgePhaseHint(activeTeam?.ageGroup), [activeTeam?.ageGroup]);
  const groupHint = useMemo(() => suggestGroupFormat(expectedPlayerCount), [expectedPlayerCount]);

  const activeFocusResources = useMemo(() => {
    const ids =
      selectedFocusIds.length > 0
        ? selectedFocusIds
        : improvementTrends.focusAreas.slice(0, 3).map((f) => f.focusAreaId);
    const unique = Array.from(new Set(ids));
    return unique.map((id) => ({
      id,
      label: getMatchFocusAreaLabel(id),
      resource: getTrainingFocusResource(id),
    }));
  }, [selectedFocusIds, improvementTrends.focusAreas]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const toggleFocusId = (focusId: string) => {
    setSelectedFocusIds((prev) =>
      prev.includes(focusId) ? prev.filter((id) => id !== focusId) : [...prev, focusId]
    );
  };

  const addCustomTag = () => {
    const trimmed = customTagInput.trim();
    if (!trimmed) return;
    if (!customFocusAreas.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      setCustomFocusAreas((prev) => [...prev, trimmed]);
    }
    setCustomTagInput('');
  };

  const handleGenerateStarter = () => {
    const focusIds =
      selectedFocusIds.length > 0
        ? selectedFocusIds
        : improvementTrends.focusAreas.slice(0, 3).map((f) => f.focusAreaId);
    if (selectedFocusIds.length === 0 && focusIds.length > 0) {
      setSelectedFocusIds(focusIds);
    }
    const generated = generateStarterTrainingBlocks({
      focusAreaIds: focusIds,
      customFocusAreas,
      durationMinutes,
      expectedPlayerCount,
      ageGroup: activeTeam?.ageGroup,
    });
    setBlocks(generated);
    if (!title.trim()) {
      const leadLabel =
        focusIds.length > 0
          ? getMatchFocusAreaLabel(focusIds[0])
          : customFocusAreas[0] || 'Matchday Preparation';
      setTitle(`Training: ${leadLabel}`);
    }
    showToast('success', 'Starter 4-part FA session generated — customise timings, drills & FA links below.');
  };

  const handleUpdateBlock = (index: number, patch: Partial<TrainingSessionBlock>) => {
    setBlocks((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  };

  const handleAddBlock = () => {
    setBlocks((prev) => [
      ...prev,
      {
        id: `blk_${Date.now()}_${prev.length}`,
        phase: 'custom',
        title: 'Additional Practice Block',
        durationMinutes: 15,
        focusAreaId: selectedFocusIds[0],
        coachingPoints: ['Keep ball moving and encourage communication'],
        equipment: ['Cones', 'Footballs'],
        notes: '',
        resourceUrl: '',
      },
    ]);
  };

  const handleRemoveBlock = (index: number) => {
    setBlocks((prev) => prev.filter((_, i) => i !== index));
  };

  const resetBuilder = () => {
    setEditingId(null);
    setTitle('');
    setDate(getTodayIso());
    setDurationMinutes(60);
    setExpectedPlayerCount(Math.max(players.length || 10, 6));
    setStatus('Planned');
    setBlocks([]);
    setCustomFocusAreas([]);
    setSelectedFocusIds([]);
    setSourceFixtureIds([]);
  };

  const loadSessionIntoBuilder = (session: TrainingSession, asDuplicate = false) => {
    setEditingId(asDuplicate ? null : session.id);
    setTitle(asDuplicate ? `${session.title} (Copy)` : session.title);
    setDate(asDuplicate ? getTodayIso() : session.date || getTodayIso());
    setDurationMinutes(session.durationMinutes || 60);
    setExpectedPlayerCount(session.expectedPlayerCount || Math.max(players.length || 10, 6));
    setStatus(asDuplicate ? 'Planned' : session.status);
    setSelectedFocusIds(session.focusAreaIds || []);
    setCustomFocusAreas(session.customFocusAreas || []);
    setSourceFixtureIds(session.sourceFixtureIds || []);
    setBlocks(session.blocks ? session.blocks.map((b) => ({ ...b })) : []);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (overrideStatus?: TrainingSessionStatus) => {
    if (!title.trim()) {
      showToast('error', 'Please enter a session title before saving.');
      return;
    }
    if (blocks.length === 0) {
      showToast('error', 'Add at least one practice block (or click Generate Starter Session).');
      return;
    }
    const invalidBlock = blocks.find((b) => !isValidHttpsUrl(b.resourceUrl));
    if (invalidBlock) {
      showToast(
        'error',
        `Resource URL for "${invalidBlock.title}" must start with https:// (for example ${ENGLAND_FOOTBALL_SESSIONS_URL}).`
      );
      return;
    }

    const nextStatus = overrideStatus || status;
    const payload: Partial<TrainingSession> = {
      title: title.trim(),
      date: date || undefined,
      durationMinutes: Number(durationMinutes) || 60,
      expectedPlayerCount: expectedPlayerCount ? Number(expectedPlayerCount) : undefined,
      focusAreaIds: selectedFocusIds,
      customFocusAreas,
      sourceFixtureIds,
      blocks: blocks.map((b) => ({
        ...b,
        resourceUrl: b.resourceUrl?.trim() || undefined,
        notes: b.notes?.trim() || undefined,
      })),
      status: nextStatus,
    };

    try {
      setSaving(true);
      let saved: TrainingSession | null = null;
      if (editingId) {
        saved = await updateTrainingSession(editingId, payload);
      } else {
        saved = await createTrainingSession(payload);
      }
      if (saved) {
        setEditingId(saved.id);
        setStatus(saved.status);
        await loadTrainingSessionsAndTrends(lookback);
        showToast(
          'success',
          nextStatus === 'Completed'
            ? 'Training session marked Completed — trend coverage updated.'
            : 'Training session saved.'
        );
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to save training session.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch (_) {
      showToast('error', 'Clipboard access is unavailable in this browser context.');
    }
  };

  const handleCopyCoachSheet = async () => {
    const previewSession: TrainingSession = {
      id: editingId || 'preview',
      teamId: activeTeamId,
      title: title.trim() || 'Training Session Plan',
      date,
      durationMinutes,
      expectedPlayerCount,
      focusAreaIds: selectedFocusIds,
      customFocusAreas,
      sourceFixtureIds,
      blocks,
      status,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const formatted = formatTrainingSessionForCoaches(previewSession, activeTeam?.name);
    await handleCopyText('coach_sheet', formatted);
    showToast('success', 'Coach training sheet copied to clipboard (private to coaching staff).');
  };

  const handleDelete = async (sessionId: string) => {
    const ok = await deleteTrainingSession(sessionId);
    if (ok) {
      if (editingId === sessionId) {
        resetBuilder();
      }
      await loadTrainingSessionsAndTrends(lookback);
      showToast('success', 'Training session deleted.');
    } else {
      showToast('error', 'Failed to delete training session.');
    }
  };

  const handleMarkSavedCompleted = async (session: TrainingSession) => {
    try {
      const updated = await updateTrainingSession(session.id, { status: 'Completed' });
      if (updated) {
        if (editingId === session.id) setStatus('Completed');
        await loadTrainingSessionsAndTrends(lookback);
        showToast('success', `"${session.title}" marked Completed.`);
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update session status.');
    }
  };

  return (
    <div className="space-y-6 pb-12" data-testid="training-session-planner">
      {/* Header Banner */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30">
                <Target className="w-5 h-5 text-amber-400" />
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Training Session Designer
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                <Lock className="w-3 h-3 text-emerald-400" />
                Coach-Only Private
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 mt-1.5 max-w-3xl">
              Turn post-match areas of improvement &amp; match reflections across recent games into an FA 4-part training plan, complete with England Football Learning session links.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <a
              href={ENGLAND_FOOTBALL_SESSIONS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 text-xs font-semibold transition"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>England Football Sessions</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            {canEdit && (
              <button
                type="button"
                onClick={resetBuilder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Session</span>
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-4 px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Post-Match Improvement Trends & FA Learning Library */}
        <div className="xl:col-span-5 space-y-6">
          {/* Improvement Trends Card */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>Post-Match Improvement Priorities</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Aggregated across {improvementTrends.fixtureCount} recorded{' '}
                  {improvementTrends.fixtureCount === 1 ? 'match' : 'matches'} — tap a topic to include in your session.
                </p>
              </div>
            </div>

            {/* Lookback Window Filter */}
            <div className="flex items-center gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-slate-800">
              {LOOKBACK_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLookback(opt.id)}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    lookback === opt.id
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {trainingLoading ? (
              <div className="text-xs text-slate-400 py-6 text-center">Loading match trends...</div>
            ) : improvementTrends.focusAreas.length === 0 &&
              improvementTrends.customFocusAreas.length === 0 ? (
              <div className="bg-slate-950/60 border border-dashed border-slate-700 rounded-xl p-4 text-xs text-slate-400 space-y-1.5">
                <p className="font-semibold text-slate-200">No post-match focus areas logged yet</p>
                <p>
                  After your next game, open <strong>Fixtures &amp; Results → Post-Match</strong> to log areas for improvement (e.g. Throw-ins, Defending Corners, Passing) and private coach notes. You can still build a session manually or pick any FA topic on the right.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {improvementTrends.focusAreas.map((item) => {
                  const isSelected = selectedFocusIds.includes(item.focusAreaId);
                  return (
                    <button
                      key={item.focusAreaId}
                      type="button"
                      onClick={() => toggleFocusId(item.focusAreaId)}
                      className={`w-full text-left p-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-amber-500/15 border-amber-500/50 text-white'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold">
                            {getMatchFocusAreaLabel(item.focusAreaId)}
                          </span>
                          {item.inLastMatch && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-bold">
                              Last Match
                            </span>
                          )}
                          {item.lastTrainedAt && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-medium">
                              Last trained {item.lastTrainedAt.slice(0, 10)}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Flagged in {item.count} {item.count === 1 ? 'game' : 'games'}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold shrink-0 ${
                          isSelected
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {isSelected ? 'Selected' : '+ Add'}
                      </span>
                    </button>
                  );
                })}

                {improvementTrends.customFocusAreas.length > 0 && (
                  <div className="pt-1 flex flex-wrap gap-1.5">
                    {improvementTrends.customFocusAreas.map((custom) => {
                      const active = customFocusAreas.some(
                        (t) => t.toLowerCase() === custom.tag.toLowerCase()
                      );
                      return (
                        <button
                          key={custom.tag}
                          type="button"
                          onClick={() =>
                            setCustomFocusAreas((prev) =>
                              active
                                ? prev.filter((t) => t.toLowerCase() !== custom.tag.toLowerCase())
                                : [...prev, custom.tag]
                            )
                          }
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                            active
                              ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                              : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          #{custom.tag} ({custom.count})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Coach Match Reflections */}
            {improvementTrends.matchReflections.length > 0 && (
              <div className="border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setShowReflections((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-indigo-400" />
                    Recent Coach Match Thoughts ({improvementTrends.matchReflections.length})
                  </span>
                  {showReflections ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {showReflections && (
                  <div className="mt-2.5 space-y-2 max-h-60 overflow-y-auto pr-1">
                    {improvementTrends.matchReflections.map((entry) => (
                      <div
                        key={entry.fixtureId}
                        className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-200">vs {entry.opponent}</span>
                          <span className="text-slate-500">{entry.date}</span>
                        </div>
                        {entry.notes && (
                          <p className="text-slate-300 text-[11px] leading-relaxed italic">
                            &ldquo;{entry.notes}&rdquo;
                          </p>
                        )}
                        {(entry.focusAreaIds.length > 0 || entry.customFocusAreas.length > 0) && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {entry.focusAreaIds.map((id) => (
                              <span
                                key={id}
                                className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]"
                              >
                                {getMatchFocusAreaLabel(id)}
                              </span>
                            ))}
                            {entry.customFocusAreas.map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px]"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* England Football Learning Integration Card */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-sky-400" />
                  <span>England Football Learning Resources</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Recommended FA filter:{' '}
                  <span className="text-sky-300 font-semibold">{faAgePhase}</span>
                </p>
              </div>
              <a
                href={ENGLAND_FOOTBALL_SESSIONS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold transition"
              >
                <span>Open FA Library</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {activeFocusResources.length === 0 ? (
              <p className="text-xs text-slate-400">
                Select focus areas above to get tailored England Football topic filters and quick search keywords.
              </p>
            ) : (
              <div className="space-y-2.5">
                {activeFocusResources.map(({ id, label, resource }) => (
                  <div
                    key={id}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-300">{label}</span>
                      <a
                        href={ENGLAND_FOOTBALL_SESSIONS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300"
                      >
                        <span>Find FA Video</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      FA Category: <span className="text-slate-200">{resource.faTopicFilter}</span>
                    </p>
                    <div className="flex items-center justify-between gap-2 bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-800">
                      <code className="text-[11px] text-slate-300 truncate">
                        {resource.searchKeywords}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopyText(`kw_${id}`, resource.searchKeywords)}
                        className="shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                      >
                        {copiedId === `kw_${id}` ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy Terms</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: FA 4-Part Training Session Builder & Saved Plans */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-lg space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-400" />
                  <span>{editingId ? 'Edit Training Session' : 'Build FA 4-Part Training Session'}</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Organised around the FA 4-part practice framework (Warm-Up, Technical, Conditioned Game, Free Play).
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleGenerateStarter}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 transition cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Generate Starter Session</span>
                </button>
              )}
            </div>

            {/* Session Metadata Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label
                  htmlFor="training-session-title"
                  className="block text-[11px] font-semibold text-slate-300 mb-1"
                >
                  Session Title
                </label>
                <input
                  id="training-session-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={!canEdit}
                  placeholder="e.g. Set Pieces & Touchline Restarts"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label
                  htmlFor="training-session-date"
                  className="block text-[11px] font-semibold text-slate-300 mb-1"
                >
                  Session Date
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="training-session-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    disabled={!canEdit}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="training-session-status"
                  className="block text-[11px] font-semibold text-slate-300 mb-1"
                >
                  Status
                </label>
                <select
                  id="training-session-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TrainingSessionStatus)}
                  disabled={!canEdit}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="Draft">Draft</option>
                  <option value="Planned">Planned</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="training-session-duration"
                  className="block text-[11px] font-semibold text-slate-300 mb-1"
                >
                  Duration (minutes)
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-1">
                    {QUICK_DURATIONS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => setDurationMinutes(mins)}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                          durationMinutes === mins
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                            : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'
                        }`}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                  <input
                    id="training-session-duration"
                    type="number"
                    min={10}
                    max={240}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                    disabled={!canEdit}
                    className="w-20 px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="training-session-players"
                  className="block text-[11px] font-semibold text-slate-300 mb-1"
                >
                  Expected Players
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Users className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="training-session-players"
                      type="number"
                      min={1}
                      max={60}
                      value={expectedPlayerCount}
                      onChange={(e) => setExpectedPlayerCount(Number(e.target.value) || 8)}
                      disabled={!canEdit}
                      className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">{groupHint}</p>
              </div>
            </div>

            {/* Focus Area Picker */}
            <div className="space-y-2 border-t border-slate-800 pt-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-200">
                  Selected Focus Areas ({selectedFocusIds.length + customFocusAreas.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowFocusPicker((v) => !v)}
                  className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
                >
                  {showFocusPicker ? 'Hide All Topics' : 'Browse All 18 Topics'}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {selectedFocusIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => toggleFocusId(id)}
                    className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <span>{getMatchFocusAreaLabel(id)}</span>
                    <span className="text-amber-400">×</span>
                  </button>
                ))}
                {customFocusAreas.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    disabled={!canEdit}
                    onClick={() =>
                      setCustomFocusAreas((prev) => prev.filter((item) => item !== tag))
                    }
                    className="px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <span>#{tag}</span>
                    <span className="text-indigo-400">×</span>
                  </button>
                ))}
              </div>

              {showFocusPicker && (
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  {MATCH_FOCUS_AREA_CATEGORIES.map((category) => (
                    <div key={category} className="space-y-1.5">
                      <p className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                        {category}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {MATCH_FOCUS_AREAS.filter((a) => a.category === category).map((area) => {
                          const active = selectedFocusIds.includes(area.id);
                          return (
                            <button
                              key={area.id}
                              type="button"
                              disabled={!canEdit}
                              onClick={() => toggleFocusId(area.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition ${
                                active
                                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                              }`}
                            >
                              {area.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {canEdit && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={customTagInput}
                        onChange={(e) => setCustomTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomTag();
                          }
                        }}
                        placeholder="Add custom focus area (e.g. Back-post defending)"
                        className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500"
                      />
                      <button
                        type="button"
                        onClick={addCustomTag}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Session Blocks */}
            <div className="space-y-3 border-t border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Practice Blocks ({blocks.length})
                </h3>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleAddBlock}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Block</span>
                  </button>
                )}
              </div>

              {blocks.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-950/60 border border-dashed border-slate-700 text-center space-y-2">
                  <p className="text-xs text-slate-300 font-semibold">
                    No blocks added yet
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Click <strong>Generate Starter Session</strong> above to auto-build a 4-part FA practice tailored to your match focus areas, or add blocks manually.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {blocks.map((block, index) => {
                    const urlOk = isValidHttpsUrl(block.resourceUrl);
                    return (
                      <div
                        key={block.id || index}
                        data-testid={`training-block-${index}`}
                        className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <select
                            aria-label={`Block ${index + 1} phase`}
                            value={block.phase}
                            onChange={(e) =>
                              handleUpdateBlock(index, {
                                phase: e.target.value as TrainingBlockPhase,
                              })
                            }
                            disabled={!canEdit}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-semibold text-amber-300"
                          >
                            {Object.entries(PHASE_LABELS).map(([val, lbl]) => (
                              <option key={val} value={val}>
                                {lbl}
                              </option>
                            ))}
                          </select>

                          <input
                            aria-label={`Block ${index + 1} title`}
                            type="text"
                            value={block.title}
                            onChange={(e) => handleUpdateBlock(index, { title: e.target.value })}
                            disabled={!canEdit}
                            placeholder="Practice block title"
                            className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-white"
                          />

                          <div className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <input
                              aria-label={`Block ${index + 1} duration`}
                              type="number"
                              min={1}
                              max={120}
                              value={block.durationMinutes}
                              onChange={(e) =>
                                handleUpdateBlock(index, {
                                  durationMinutes: Number(e.target.value) || 10,
                                })
                              }
                              disabled={!canEdit}
                              className="w-16 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white text-center"
                            />
                            <span className="text-[11px] text-slate-400">m</span>
                            {canEdit && (
                              <button
                                type="button"
                                aria-label={`Remove block ${index + 1}`}
                                onClick={() => handleRemoveBlock(index)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                              Coaching Points (one per line)
                            </label>
                            <textarea
                              rows={3}
                              value={(block.coachingPoints || []).join('\n')}
                              onChange={(e) =>
                                handleUpdateBlock(index, {
                                  coachingPoints: e.target.value
                                    .split('\n')
                                    .map((line) => line.trim())
                                    .filter(Boolean),
                                })
                              }
                              disabled={!canEdit}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200 focus:outline-none focus:border-amber-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                              Practice Notes &amp; Progressions
                            </label>
                            <textarea
                              rows={3}
                              value={block.notes || ''}
                              onChange={(e) => handleUpdateBlock(index, { notes: e.target.value })}
                              disabled={!canEdit}
                              placeholder="Pitch setup, constraints, scoring bonuses..."
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200 focus:outline-none focus:border-amber-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                              Equipment (comma separated)
                            </label>
                            <input
                              type="text"
                              value={(block.equipment || []).join(', ')}
                              onChange={(e) =>
                                handleUpdateBlock(index, {
                                  equipment: e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              disabled={!canEdit}
                              placeholder="Cones, Bibs, Footballs"
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                              FA Learning / Video URL (https://)
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="url"
                                aria-label={`Block ${index + 1} resource URL`}
                                value={block.resourceUrl || ''}
                                onChange={(e) =>
                                  handleUpdateBlock(index, { resourceUrl: e.target.value })
                                }
                                disabled={!canEdit}
                                placeholder={ENGLAND_FOOTBALL_SESSIONS_URL}
                                className={`flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border text-[11px] text-slate-200 ${
                                  urlOk ? 'border-slate-700' : 'border-rose-500'
                                }`}
                              />
                              {block.resourceUrl && urlOk && (
                                <a
                                  href={block.resourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300"
                                  title="Open drill resource in new tab"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                            {!urlOk && (
                              <p className="text-[10px] text-rose-400 mt-1">
                                URL must start with https://
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-800 pt-4">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleCopyCoachSheet}
                  disabled={blocks.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-semibold cursor-pointer transition"
                >
                  <ClipboardCopy className="w-3.5 h-3.5 text-sky-400" />
                  <span>Copy Coach Sheet</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={blocks.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-semibold cursor-pointer transition print:hidden"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-300" />
                  <span>Print</span>
                </button>
              </div>

              {canEdit && (
                <div className="flex items-center gap-2 flex-wrap">
                  {status !== 'Completed' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave('Completed')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold cursor-pointer transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Completed</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold shadow-lg shadow-emerald-500/20 cursor-pointer transition"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving...' : editingId ? 'Update Session' : 'Save Session'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Saved Training Sessions History */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                Saved Training Sessions ({trainingSessions.length})
              </h2>
            </div>

            {trainingSessions.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">
                No training sessions saved yet for {activeTeam?.name || 'this team'}.
              </p>
            ) : (
              <div className="space-y-2.5">
                {trainingSessions.map((session) => (
                  <div
                    key={session.id}
                    data-testid={`saved-training-session-${session.id}`}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-white">{session.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            session.status === 'Completed'
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : session.status === 'Planned'
                                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                        >
                          {session.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-400 flex-wrap">
                        {session.date && <span>📅 {session.date}</span>}
                        <span>⏱️ {session.durationMinutes} mins</span>
                        <span>📋 {session.blocks?.length || 0} blocks</span>
                      </div>
                      {(session.focusAreaIds?.length > 0 || (session.customFocusAreas?.length || 0) > 0) && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {(session.focusAreaIds || []).map((id) => (
                            <span
                              key={id}
                              className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]"
                            >
                              {getMatchFocusAreaLabel(id)}
                            </span>
                          ))}
                          {(session.customFocusAreas || []).map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => loadSessionIntoBuilder(session, false)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
                      >
                        {canEdit ? 'Edit' : 'View'}
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => loadSessionIntoBuilder(session, true)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
                          >
                            Duplicate
                          </button>
                          {session.status !== 'Completed' && (
                            <button
                              type="button"
                              onClick={() => handleMarkSavedCompleted(session)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold cursor-pointer"
                            >
                              Complete
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(session.id)}
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                            title="Delete training session"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
