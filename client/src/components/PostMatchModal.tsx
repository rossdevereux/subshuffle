import React, { useState, useEffect, useRef } from 'react';
import { useMatchday } from '../context/MatchdayContext';
import { Fixture, PostMatchRecording } from '../types';
import {
  Clock,
  CheckCircle2,
  X,
  Sliders,
  ShieldCheck,
  AlertCircle,
  Users,
  Award,
  Sparkles,
  Target,
  Plus,
} from 'lucide-react';
import {
  MATCH_FOCUS_AREAS,
  MATCH_FOCUS_AREA_CATEGORIES,
  getMatchFocusAreaLabel,
} from '../utils/matchFocusAreas';

interface PostMatchModalProps {
  fixture: Fixture | null;
  isOpen: boolean;
  onClose: () => void;
}

export const PostMatchModal: React.FC<PostMatchModalProps> = ({
  fixture,
  isOpen,
  onClose,
}) => {
  const { players, settings, savePostMatchRecording, setPlayerOfTheMatch } = useMatchday();

  const effectivePeriodCount = fixture?.matchPeriodCount || settings.matchPeriodCount || 2;
  const effectivePeriodDuration = fixture?.periodDurationMinutes || settings.periodDurationMinutes || 25;
  const totalMatchMinutes = effectivePeriodCount * effectivePeriodDuration;

  const [trackingMode, setTrackingMode] = useState<'exact' | 'full_credit'>('full_credit');
  const [playerMinutes, setPlayerMinutes] = useState<Record<string, number>>({});
  const [playerOfTheMatchIds, setPlayerOfTheMatchIds] = useState<string[]>([]);
  const [improvementFocusAreas, setImprovementFocusAreas] = useState<string[]>([]);
  const [customFocusAreas, setCustomFocusAreas] = useState<string[]>([]);
  const [customAreaInput, setCustomAreaInput] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const lastSyncKeyRef = useRef<string>('');
  const lastFixtureIdRef = useRef<string>('');
  const hasUserEditedRef = useRef<boolean>(false);

  // Reset edit guard whenever modal closes or fixture ID changes
  useEffect(() => {
    if (!isOpen) {
      lastSyncKeyRef.current = '';
      hasUserEditedRef.current = false;
    }
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Initialize from fixture existing postMatchRecording or default calculated minutes
  const syncKey = `${fixture?.id || ''}:${fixture?.postMatchRecording?.recordedAt || ''}`;
  useEffect(() => {
    if (!isOpen || !fixture || !fixture.matchSquad) return;
    if (lastSyncKeyRef.current === syncKey) return;
    if (hasUserEditedRef.current && lastFixtureIdRef.current === fixture.id) return;

    lastSyncKeyRef.current = syncKey;
    lastFixtureIdRef.current = fixture.id;

    const initialPotmIds =
      fixture.playerOfTheMatchIds && fixture.playerOfTheMatchIds.length > 0
        ? fixture.playerOfTheMatchIds
        : fixture.playerOfTheMatchId
        ? [fixture.playerOfTheMatchId]
        : [];
    setPlayerOfTheMatchIds(initialPotmIds);

    if (fixture.postMatchRecording) {
      setTrackingMode(fixture.postMatchRecording.trackingMode);
      setPlayerMinutes(fixture.postMatchRecording.playerMinutes || {});
      setImprovementFocusAreas(fixture.postMatchRecording.improvementFocusAreas || []);
      setCustomFocusAreas(fixture.postMatchRecording.customFocusAreas || []);
      setCustomAreaInput('');
      setNotes(fixture.postMatchRecording.notes || '');
    } else {
      // Default: full credit mode, with default minutes calculated from lineup
      setTrackingMode('full_credit');
      const initialMinutes: Record<string, number> = {};
      const duration = settings.periodDurationMinutes || 25;

      fixture.matchSquad.selectedPlayerIds.forEach((pId) => {
        let periodsPlayed = 0;
        fixture.matchSquad!.lineupsByPeriod.forEach((lineup) => {
          if (lineup.onPitch.some((op) => op.playerId === pId)) {
            periodsPlayed++;
          }
        });
        initialMinutes[pId] = periodsPlayed * duration;
      });

      setPlayerMinutes(initialMinutes);
      setImprovementFocusAreas([]);
      setCustomFocusAreas([]);
      setCustomAreaInput('');
      setNotes('');
    }
  }, [isOpen, syncKey, fixture, settings.periodDurationMinutes]);

  if (!isOpen || !fixture || !fixture.matchSquad) return null;

  const playerMap = new Map(players.map((p) => [p.id, p]));
  const selectedPlayers = fixture.matchSquad.selectedPlayerIds
    .map((id) => playerMap.get(id))
    .filter(Boolean);

  const handleMinuteChange = (playerId: string, mins: number) => {
    hasUserEditedRef.current = true;
    setPlayerMinutes((prev) => ({
      ...prev,
      [playerId]: Math.max(0, Math.min(totalMatchMinutes, mins)),
    }));
  };

  const toggleFocusArea = (areaId: string) => {
    hasUserEditedRef.current = true;
    setImprovementFocusAreas((prev) =>
      prev.includes(areaId) ? prev.filter((id) => id !== areaId) : [...prev, areaId]
    );
  };

  const handleAddCustomFocusArea = () => {
    const cleaned = customAreaInput.trim().slice(0, 60).trim();
    if (!cleaned) return;
    if (customFocusAreas.length >= 10) return;
    hasUserEditedRef.current = true;
    const exists = customFocusAreas.some((t) => t.toLowerCase() === cleaned.toLowerCase());
    if (!exists) {
      setCustomFocusAreas((prev) => [...prev, cleaned]);
    }
    setCustomAreaInput('');
  };

  const handleRemoveCustomFocusArea = (tag: string) => {
    hasUserEditedRef.current = true;
    setCustomFocusAreas((prev) => prev.filter((t) => t !== tag));
  };

  const totalFocusCount = improvementFocusAreas.length + customFocusAreas.length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const trimmedNotes = notes.trim();
      const recording: PostMatchRecording = {
        trackingMode,
        playerMinutes: trackingMode === 'full_credit'
          ? Object.fromEntries(fixture.matchSquad!.selectedPlayerIds.map((id) => [id, totalMatchMinutes]))
          : playerMinutes,
        recordedAt: new Date().toISOString(),
        ...(improvementFocusAreas.length > 0 ? { improvementFocusAreas } : {}),
        ...(customFocusAreas.length > 0 ? { customFocusAreas } : {}),
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      };

      await savePostMatchRecording(fixture.id, recording);
      await setPlayerOfTheMatch(fixture.id, playerOfTheMatchIds);
      onClose();
    } catch (err) {
      console.error('Failed to save post match recording:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-2xl rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl p-6 space-y-5 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>Post-Match Game Time & Sub Recording</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                  vs {fixture.opponent}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Match length: {totalMatchMinutes} mins ({effectivePeriodCount === 2 ? '2 halves' : `${effectivePeriodCount} periods`} × {effectivePeriodDuration}m)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSave} className="space-y-4 overflow-y-auto flex-1 pr-1 text-xs">
          {/* Tracking Mode Selection Toggle */}
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-white text-xs flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Matchday Game Time Tracking Mode</span>
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Choose how playing time is credited for this match.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {/* Option A: Full Credit 100% */}
              <div
                onClick={() => {
                  hasUserEditedRef.current = true;
                  setTrackingMode('full_credit');
                }}
                className={`p-3.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                  trackingMode === 'full_credit'
                    ? 'bg-emerald-950/30 border-emerald-500/60 ring-1 ring-emerald-500/30'
                    : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-xs flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Equal Participation (100% Credit)</span>
                  </span>
                  <input
                    type="radio"
                    name="trackingMode"
                    checked={trackingMode === 'full_credit'}
                    onChange={() => setTrackingMode('full_credit')}
                    className="accent-emerald-500"
                  />
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Turn off exact pitch timers. All {selectedPlayers.length} squad players who attended are credited with 100% equal matchday time.
                </p>
              </div>

              {/* Option B: Exact Pitch Minutes */}
              <div
                onClick={() => {
                  hasUserEditedRef.current = true;
                  setTrackingMode('exact');
                }}
                className={`p-3.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                  trackingMode === 'exact'
                    ? 'bg-sky-950/30 border-sky-500/60 ring-1 ring-sky-500/30'
                    : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-xs flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-sky-400" />
                    <span>Exact In-Game Minutes</span>
                  </span>
                  <input
                    type="radio"
                    name="trackingMode"
                    checked={trackingMode === 'exact'}
                    onChange={() => setTrackingMode('exact')}
                    className="accent-sky-500"
                  />
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Track or adjust precise minutes played per child (e.g. accounting for in-game injuries or rolling substitutes).
                </p>
              </div>
            </div>
          </div>

          {/* Exact Minutes Input List (when exact mode selected) */}
          {trackingMode === 'exact' && (
            <div className="space-y-2 p-4 rounded-2xl bg-slate-950/60 border border-slate-800">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
                <span className="font-bold text-white">Player Minutes Played ({selectedPlayers.length} players)</span>
                <span className="text-[11px] text-slate-400">Match duration: {totalMatchMinutes}m</span>
              </div>

              <div className="space-y-2 pt-1">
                {selectedPlayers.map((player) => {
                  if (!player) return null;
                  const mins = playerMinutes[player.id] ?? 0;
                  const percent = totalMatchMinutes > 0 ? Math.round((mins / totalMatchMinutes) * 100) : 0;
                  const meetsTarget = percent >= settings.targetGameTimePercent;

                  return (
                    <div
                      key={player.id}
                      className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800/80 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-[160px]">
                        <span className="w-6 h-6 rounded-md bg-slate-800 text-slate-300 font-bold flex items-center justify-center text-xs">
                          {player.squadNumber ? `#${player.squadNumber}` : '—'}
                        </span>
                        <div>
                          <span className="font-semibold text-white block">{player.name}</span>
                          <span className="text-[10px] text-slate-400">
                            {player.preferredPositions.join(', ')}
                          </span>
                        </div>
                      </div>

                      {/* Minute Input Slider & Field */}
                      <div className="flex items-center gap-3 flex-1 max-w-xs">
                        <input
                          type="range"
                          min="0"
                          max={totalMatchMinutes}
                          step="1"
                          value={mins}
                          onChange={(e) => handleMinuteChange(player.id, parseInt(e.target.value, 10))}
                          className="flex-1 accent-sky-500 cursor-pointer"
                        />
                        <div className="flex items-center gap-1 w-16 justify-end font-mono">
                          <input
                            type="number"
                            min="0"
                            max={totalMatchMinutes}
                            value={mins}
                            onChange={(e) => handleMinuteChange(player.id, parseInt(e.target.value, 10) || 0)}
                            className="w-12 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-right text-white font-bold focus:outline-none focus:border-sky-500"
                          />
                          <span className="text-[10px] text-slate-500">m</span>
                        </div>
                      </div>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          meetsTarget
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        }`}
                      >
                        {percent}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Player(s) of the Match / Sportsmanship Award Multi-Selector */}
          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-white font-bold text-xs flex items-center gap-1.5">
                <Award className="w-4 h-4 text-emerald-400" />
                <span>Player(s) of the Match / Sportsmanship Award (Select 1 or more)</span>
              </span>
              <div className="flex items-center gap-2">
                {playerOfTheMatchIds.length > 0 && (
                  <>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {playerOfTheMatchIds.length} Selected
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        hasUserEditedRef.current = true;
                        setPlayerOfTheMatchIds([]);
                      }}
                      className="text-[10px] font-semibold text-slate-400 hover:text-white underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Tap one or multiple players below to award sole or joint Player of the Match honors.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {selectedPlayers.map((p) => {
                if (!p) return null;
                const isSelected = playerOfTheMatchIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      hasUserEditedRef.current = true;
                      setPlayerOfTheMatchIds((prev) =>
                        prev.includes(p.id)
                          ? prev.filter((id) => id !== p.id)
                          : [...prev, p.id]
                      );
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50 ring-1 ring-emerald-500/30 shadow-sm'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <span>{isSelected ? '⭐' : '☆'}</span>
                    <span>
                      {p.squadNumber ? `#${p.squadNumber} ` : ''}
                      {p.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Areas of Improvement (Next Training Focus) */}
          <div
            data-testid="post-match-focus-areas"
            className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-white font-bold text-xs flex items-center gap-1.5">
                <Target className="w-4 h-4 text-amber-400" />
                <span>Areas of Improvement (Next Training Focus)</span>
              </span>
              <div className="flex items-center gap-2">
                {totalFocusCount > 0 && (
                  <>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      {totalFocusCount} Selected
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        hasUserEditedRef.current = true;
                        setImprovementFocusAreas([]);
                        setCustomFocusAreas([]);
                      }}
                      className="text-[10px] font-semibold text-slate-400 hover:text-white underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Select areas from today&apos;s match to work on in the next training session (private to coaches).
            </p>

            <div className="space-y-3">
              {MATCH_FOCUS_AREA_CATEGORIES.map((category) => {
                const categoryAreas = MATCH_FOCUS_AREAS.filter((a) => a.category === category);
                return (
                  <div key={category} className="space-y-1.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {category}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {categoryAreas.map((area) => {
                        const isSelected = improvementFocusAreas.includes(area.id);
                        return (
                          <button
                            key={area.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => toggleFocusArea(area.id)}
                            className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                              isSelected
                                ? 'bg-amber-500/20 text-amber-200 border-amber-500/50 ring-1 ring-amber-500/30 shadow-sm'
                                : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                            }`}
                          >
                            {area.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Custom Focus Area Tags */}
            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              {customFocusAreas.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {customFocusAreas.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-500/15 text-sky-200 border border-sky-500/30 text-xs font-semibold"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomFocusArea(tag)}
                        aria-label={`Remove custom focus area ${tag}`}
                        className="text-sky-300 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  id="custom-focus-area-input"
                  type="text"
                  maxLength={60}
                  value={customAreaInput}
                  onChange={(e) => setCustomAreaInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomFocusArea();
                    }
                  }}
                  placeholder="Add custom focus area (e.g. Back-post marking)..."
                  aria-label="Add custom focus area"
                  className="flex-1 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  disabled={!customAreaInput.trim() || customFocusAreas.length >= 10}
                  onClick={handleAddCustomFocusArea}
                  className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-amber-300 border border-slate-700 font-bold text-xs flex items-center gap-1 transition cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>

          {/* Coach Match Thoughts & Training Notes */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="post-match-coach-notes"
                className="block text-slate-300 font-semibold text-[11px]"
              >
                Coach Match Thoughts &amp; Training Notes (Optional)
              </label>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                Private to coaches
              </span>
            </div>
            <textarea
              id="post-match-coach-notes"
              value={notes}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setNotes(e.target.value);
              }}
              maxLength={2000}
              placeholder="e.g. Struggled defending corners and rushed throw-ins under pressure. Practice set-piece marking and throw-in support next training."
              rows={3}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-indigo-500 font-medium"
            />
          </div>

          {/* Modal Actions */}
          <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-850 text-slate-400 hover:text-white font-semibold transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-lg shadow-indigo-600/20 transition cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : 'Save Match Participation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
