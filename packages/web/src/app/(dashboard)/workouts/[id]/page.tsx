'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { useParams, useRouter } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { Sheet } from '@/components/ui/Sheet';
import { roundToLoadable } from '@/lib/units';
import { Spinner } from '@/components/ui/Spinner';
import { SetRow, SetRowHeader } from '@/components/workout/SetRow';
import type { RestContext } from '@/lib/rest';
import { useRestTimer } from '@/providers/RestTimerProvider';
import {
  syncWorkoutActivity, endWorkoutActivity, startWatchWorkout, stopWatchWorkout,
  syncWatchRest, setWatchPaused, onWatchPauseChanged, saveWorkoutToHealth, haptic } from '@/lib/native';
import { DurationEditModal, MAX_DURATION_MIN } from '@/components/workout/DurationEditModal';
import { markCelebrate } from '@/components/workout/CelebrationBurst';
import { ExerciseSearchForm } from '@/components/exercise/ExerciseSearchForm';
import { AddExerciseSheet } from '@/components/workout/AddExerciseSheet';
import { ProgressiveOverloadPanel } from '@/components/workout/ProgressiveOverloadPanel';
import { PlanCue } from '@/components/workout/PlanCue';
import { SessionNoteBanner } from '@/components/workout/SessionNoteBanner';
import { useProgramEdit } from '@/lib/use-program-edit';
import { WORKOUT_TYPE_LABELS, MUSCLE_GROUP_COLORS } from '@fittrackr/shared';
import type { Workout, WorkoutSet, Exercise, ExercisePlanEntry, Program } from '@fittrackr/shared';
import { useAuth } from '@/providers/AuthProvider';
import { useFeedback } from '@/providers/FeedbackProvider';
import { useDeleteWorkout } from '@/lib/use-delete-workout';
import { SwipeRow } from '@/components/ui/SwipeRow';
import { MenuRow } from '@/components/ui/MenuRow';
import { SwipeHint } from '@/components/workout/SwipeHint';
import { parseDateLocal, formatDuration, todayString } from '@/lib/utils';
import { ChevronLeft, ChevronDown, ChevronRight, Plus, Trash2, Timer, Sparkles, Check, Flame, Pause, Play, Flag, Link2, Unlink2, ArrowUp, ArrowDown,  BarChart3, StickyNote, Ruler, Repeat, MoreHorizontal, Clock, Type } from 'lucide-react';
import Link from 'next/link';

// ─── Delete confirmation modal ────────────────────────────────────────────────


/** One row in a ••• sheet. */
// ─── Superset badge colours (cycles through a palette) ────────────────────────

const SUPERSET_COLORS = [
  { border: '#f59e0b', badge: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300' },
  { border: '#8b5cf6', badge: 'bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300' },
  { border: '#ec4899', badge: 'bg-pink-100 dark:bg-pink-900/30 text-pink-700 dark:text-pink-300' },
  { border: '#14b8a6', badge: 'bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300' },
];

function supersetColor(groupId: string) {
  let hash = 0;
  for (const ch of groupId) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return SUPERSET_COLORS[Math.abs(hash) % SUPERSET_COLORS.length];
}

// ─── Watch reminder ───────────────────────────────────────────────────────────
// Gate the workout clock behind an acknowledgement so the watch and the clock
// start together. This is intentionally blocking: it fires once, before the
// clock runs, and never during set logging.

const WATCH_REMINDER_KEY = 'fittrackr_watch_reminder';

/**
 * Longest believable session. Used to reject corrupt persisted timer state:
 * an anchor of 0 makes `Date.now() - anchor` read as ~56 years, which then got
 * saved as the workout's duration.
 */
const MAX_WORKOUT_SECONDS = 24 * 60 * 60;

/**
 * Whether to show the "start your watch workout" toast. Once a day at most
 * (Round 4, M): on every start it sat over the third set row, and someone who
 * wears the watch knows by the second session.
 */
function watchReminderEnabled(): boolean {
  try {
    const v = localStorage.getItem(WATCH_REMINDER_KEY);
    if (v === 'off') return false;
    const today = todayString();
    if (v === today) return false;
    localStorage.setItem(WATCH_REMINDER_KEY, today);
    return true;
  } catch {
    return true;
  }
}


interface ExercisePref {
  repRangeMin: number | null;
  repRangeMax: number | null;
  targetSets: number | null;
  /** User's explicit choice; null means infer. */
  isCardio: boolean | null;
  /** Track a distance beside weight and reps — a sled, a carry. */
  tracksDistance?: boolean | null;
  /** The exercise's own category, used when isCardio is null. */
  categoryIsCardio?: boolean;
  /** A cue that follows the exercise session to session. */
  notes?: string | null;
  /** Remembered rest for this exercise; null uses the global fallback. */
  restSeconds?: number | null;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function WorkoutDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast, confirm, undoable } = useFeedback();
  const deleteWorkout = useDeleteWorkout();
  // Deletes waiting out their Undo window (Round 2, B.3): hidden at once,
  // removed on the server only when the toast closes without Undo.
  const [hiddenSetIds, setHiddenSetIds] = useState<ReadonlySet<string>>(new Set());
  const [hiddenExerciseIds, setHiddenExerciseIds] = useState<ReadonlySet<string>>(new Set());
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showExerciseSearch, setShowExerciseSearch] = useState(false);
  /**
   * The rest countdown lives in the layout, not here.
   *
   * It has to outlive this page: tapping away used to unmount the modal and
   * silently cancel the rest. `rest` is the same object the Live Activity and
   * the watch are fed below, so hoisting it changed where it is stored and
   * nothing about what is sent.
   */
  const { rest: restActivity, start: startRest, stop: stopRest, setSession } = useRestTimer();
  const [elapsed, setElapsed] = useState(0);
  const [clockRunning, setClockRunning] = useState(false);
  const [workoutStarted, setWorkoutStarted] = useState(false);
  const [showDurationEdit, setShowDurationEdit] = useState(false);
  const [addExerciseError, setAddExerciseError] = useState<string | null>(null);
  const [switchingExerciseId, setSwitchingExerciseId] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [exerciseActionError, setExerciseActionError] = useState<string | null>(null);
  // Removing every set of an exercise is not undoable, so it is confirmed —
  // an in-page bar rather than window.confirm, which on iOS steals focus and
  // has fired accidentally from a mis-tap on the collapsing header.
  /** Which exercise's ••• sheet is open. */
  const [exerciseMenuId, setExerciseMenuId] = useState<string | null>(null);
  const [showWorkoutMenu, setShowWorkoutMenu] = useState(false);
  const titlePress = useRef<number | undefined>(undefined);
  const [showRename, setShowRename] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  /** Unchecked working sets found at Finish; non-null opens the check sheet. */
  const [finishCheck, setFinishCheck] = useState<string[] | null>(null);
  const startAnchorRef = useRef<number>(0);
  /**
   * Latch: the session is over, so the Live Activity must NOT be recreated.
   *
   * Ending the activity is not enough on its own. `finishMutation` calls
   * `setClockRunning(false)`, and `clockRunning` is a dependency of the sync
   * effect below — so the effect re-ran immediately after the end and started
   * a fresh, paused activity, which then sat on the Lock Screen until it was
   * dismissed by hand. A ref rather than state on purpose: it must take effect
   * for the render that `setClockRunning` itself triggers, and a state update
   * would not have been applied yet.
   */
  const sessionOverRef = useRef(false);

  // ── Timer localStorage persistence ──────────────────────────────────────────
  // Key: fittrackr:timer:<workoutId>
  // Value: { anchor: number; isRunning: boolean; pausedElapsed: number }
  //   anchor = wall-clock origin such that elapsed = (Date.now() - anchor) / 1000
  const timerKey = `fittrackr:timer:${id}`;

  function saveTimerState(anchor: number, isRunning: boolean, pausedElapsed = 0) {
    try { localStorage.setItem(timerKey, JSON.stringify({ anchor, isRunning, pausedElapsed })); } catch { /* ignore */ }
  }
  function clearTimerState() {
    try { localStorage.removeItem(timerKey); } catch { /* ignore */ }
  }

  // Restore timer on mount. Every value out of localStorage is validated: a
  // missing or zero anchor previously produced a ~496627 hour clock, which then
  // got written to the workout's durationMin on Finish.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(timerKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { anchor?: number; isRunning?: boolean; pausedElapsed?: number };

      const anchor = Number(parsed.anchor);
      const pausedElapsed = Number(parsed.pausedElapsed);
      const sane = (n: number) => Number.isFinite(n) && n >= 0 && n <= MAX_WORKOUT_SECONDS;

      if (parsed.isRunning) {
        const fromAnchor = Number.isFinite(anchor) && anchor > 0
          ? Math.floor((Date.now() - anchor) / 1000)
          : NaN;
        if (!sane(fromAnchor)) { clearTimerState(); return; }
        startAnchorRef.current = anchor;
        setElapsed(fromAnchor);
        setClockRunning(true);
      } else {
        if (!sane(pausedElapsed)) { clearTimerState(); return; }
        startAnchorRef.current = Date.now() - pausedElapsed * 1000;
        setElapsed(pausedElapsed);
        setClockRunning(false);
      }
      setWorkoutStarted(true);
    } catch {
      clearTimerState();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
  const [editingRepRange, setEditingRepRange] = useState<Map<string, boolean>>(new Map());
  const [repRangeEdits, setRepRangeEdits] = useState<Record<string, { min: string; max: string }>>({});
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [showAiPanel, setShowAiPanel] = useState<string | null>(null);
  // Superset link mode: exerciseId that is currently waiting to be paired
  const [linkingExerciseId, setLinkingExerciseId] = useState<string | null>(null);
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set());
  const [userExpandedKeys, setUserExpandedKeys] = useState<Set<string>>(new Set());
  const [cardioExercises, setCardioExercises] = useState<Set<string>>(new Set());

  const { data, isLoading } = useQuery({
    queryKey: ['workout', id],
    queryFn: () => apiFetch<{ data: Workout & { sets: WorkoutSet[] } }>(`/workouts/${id}`),
  });

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: { preferredUnits: 'METRIC' | 'IMPERIAL' } }>('/users/me/settings'),
  });

  const exerciseIds = [...(data?.data?.sets ?? [])].map(s => s.exerciseId).filter((v, i, a) => a.indexOf(v) === i);

  const prefsQuery = useQuery({
    queryKey: ['exercise-prefs', exerciseIds],
    queryFn: async () => {
      const results = await Promise.all(
        exerciseIds.map(eid =>
          apiFetch<{ data: ExercisePref | null }>(
            `/exercises/${eid}/preference`
          ).then(r => [eid, r.data] as const)
        )
      );
      return Object.fromEntries(results) as Record<string, ExercisePref | null>;
    },
    enabled: exerciseIds.length > 0,
  });

  const rawWorkout = data?.data;
  const workout = useMemo(() => {
    if (!rawWorkout || (hiddenSetIds.size === 0 && hiddenExerciseIds.size === 0)) return rawWorkout;
    return {
      ...rawWorkout,
      sets: (rawWorkout.sets ?? []).filter((x) => !hiddenSetIds.has(x.id) && !hiddenExerciseIds.has(x.exerciseId)),
    };
  }, [rawWorkout, hiddenSetIds, hiddenExerciseIds]);
  // Set by Finish Workout (migration 0009). Workouts logged before that read as
  // open, so an old session still offers Start/Finish — finishing one stamps it.
  const isFinished = workout?.completedAt != null;
  /** Today's session gets Start; another day's is logged after the fact. */
  const isTodaySession = workout != null && String(workout.logDate).split('T')[0] === new Date().toLocaleDateString('en-CA');

  const addSetMutation = useMutation({
    mutationFn: async (exerciseId: string) => {
      const existingSets = workout?.sets?.filter((s) => s.exerciseId === exerciseId) ?? [];

      let weightKg: number | null = null;
      let reps: number | null = null;
      // The program's target RPE for this session, when it came from one
      // (Round 3, H.2). A felt RPE from the previous set is not copied.
      const rpe: number | null = workout?.exercisePlan?.[exerciseId]?.rpe ?? null;

      if (existingSets.length > 0) {
        const last = existingSets[existingSets.length - 1];
        weightKg = last.weightKg ?? null;
        reps = last.reps ?? null;
      } else {
        try {
          const lastSet = await apiFetch<{ data: { weightKg: number | null; reps: number | null; rpe: number | null } | null }>(
            `/exercises/${exerciseId}/last-set?excludeWorkoutId=${id}`
          );
          weightKg = lastSet.data?.weightKg ?? null;
          reps = lastSet.data?.reps ?? null;
        } catch { /* proceed with null */ }
      }

      return apiFetch(`/workouts/${id}/sets`, {
        method: 'POST',
        body: JSON.stringify({ exerciseId, setNumber: existingSets.length + 1, reps, weightKg, rpe, isWarmup: false }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workout', id] });
      setShowExerciseSearch(false);
      setSelectedExercise(null);
    },
  });

  /**
   * Adding an exercise reproduces the last session's working sets — the same
   * number of sets, with reps, weight, RPE and any time/distance carried over —
   * instead of dropping in a single blank set to fill in by hand.
   *
   * Falls back to the saved rep-range preference, then to one empty set.
   */
  const addExerciseMutation = useMutation({
    mutationFn: async (exerciseId: string) => {
      const existing = workout?.sets?.filter((s) => s.exerciseId === exerciseId) ?? [];
      // Already in this workout — just append one set, the old behaviour.
      if (existing.length > 0) {
        const last = existing[existing.length - 1];
        return apiFetch(`/workouts/${id}/sets`, {
          method: 'POST',
          body: JSON.stringify({
            exerciseId, setNumber: existing.length + 1,
            reps: last.reps ?? null, weightKg: last.weightKg ?? null, isWarmup: false,
          }),
        });
      }

      type PriorSet = {
        reps: number | null; weightKg: number | null; rpe: number | null;
        durationSec: number | null; distanceM: number | null;
      };

      let template: PriorSet[] = [];
      try {
        const res = await apiFetch<{ data: { sets: PriorSet[] } | null }>(
          `/exercises/${exerciseId}/last-session?excludeWorkoutId=${id}`,
        );
        template = res.data?.sets ?? [];
      } catch { /* no history — fall through */ }

      if (template.length === 0) {
        // No history: use the rep-range preference if one was set.
        let targetSets = 1;
        let reps: number | null = null;
        try {
          const pref = await apiFetch<{ data: { repRangeMin: number | null; targetSets: number | null } | null }>(
            `/exercises/${exerciseId}/preference`,
          );
          targetSets = Math.min(Math.max(pref.data?.targetSets ?? 1, 1), 10);
          reps = pref.data?.repRangeMin ?? null;
        } catch { /* defaults */ }
        template = Array.from({ length: targetSets }, () => ({
          reps, weightKg: null, rpe: null, durationSec: null, distanceM: null,
        }));
      }

      // Sequential so setNumber ordering is deterministic.
      for (let i = 0; i < template.length; i++) {
        const t = template[i];
        await apiFetch(`/workouts/${id}/sets`, {
          method: 'POST',
          body: JSON.stringify({
            exerciseId,
            setNumber: i + 1,
            reps: t.reps ?? null,
            weightKg: t.weightKg ?? null,
            rpe: t.rpe ?? null,
            durationSec: t.durationSec ?? null,
            distanceM: t.distanceM ?? null,
            isWarmup: false,
          }),
        });
      }
    },
    onSuccess: () => {
      setAddExerciseError(null);
      queryClient.invalidateQueries({ queryKey: ['workout', id] });
      setShowExerciseSearch(false);
      setSelectedExercise(null);
    },
    // Several sets are POSTed in sequence, so a failure can leave the exercise
    // partly added. Say so rather than closing the panel as if it worked.
    onError: (err: any) => {
      queryClient.invalidateQueries({ queryKey: ['workout', id] });
      setAddExerciseError(err?.message ?? 'Could not add the exercise. Check the sets below.');
    },
  });

  const addWarmupMutation = useMutation({
    mutationFn: async (exerciseId: string) => {
      const existingSets = workout?.sets?.filter((s) => s.exerciseId === exerciseId) ?? [];
      const workingSets = existingSets.filter((s) => !s.isWarmup);
      const workingWeight = workingSets.length > 0 ? workingSets[workingSets.length - 1].weightKg : null;
      const warmupWeight = workingWeight != null ? Math.round(workingWeight * 0.5 * 4) / 4 : null;
      return apiFetch(`/workouts/${id}/sets`, {
        method: 'POST',
        body: JSON.stringify({ exerciseId, setNumber: existingSets.length + 1, reps: null, weightKg: warmupWeight, isWarmup: true }),
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workout', id] }),
  });

  const WARMUP_LADDER = [
    { pct: 0.4, reps: 8 },
    { pct: 0.6, reps: 5 },
    { pct: 0.75, reps: 3 },
  ];

  const addWarmupLadderMutation = useMutation({
    mutationFn: async (exerciseId: string) => {
      const existingSets = workout?.sets?.filter((s) => s.exerciseId === exerciseId) ?? [];
      const workingSets = existingSets.filter((s) => !s.isWarmup);
      let workingWeightKg: number | null = workingSets.length > 0
        ? (workingSets[workingSets.length - 1].weightKg ?? null)
        : null;
      if (workingWeightKg === null) {
        try {
          const lastSet = await apiFetch<{ data: { weightKg: number | null } | null }>(
            `/exercises/${exerciseId}/last-set?excludeWorkoutId=${id}`
          );
          workingWeightKg = lastSet.data?.weightKg ?? null;
        } catch { /* proceed with null */ }
      }
      let setNumber = existingSets.length + 1;
      for (const step of WARMUP_LADDER) {
        const weightKg = workingWeightKg != null ? roundToLoadable(workingWeightKg * step.pct, units) : null;
        await apiFetch(`/workouts/${id}/sets`, {
          method: 'POST',
          body: JSON.stringify({ exerciseId, setNumber: setNumber++, reps: step.reps, weightKg, isWarmup: true }),
        });
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workout', id] }),
  });

  /** Delete with Undo, no confirm (B.3). Leaves for Today at once; the hook
   *  hides the workout from every list until the Undo window closes. */
  const handleDeleteWorkout = () => {
    if (!workout) return;
    deleteWorkout(workout);
    sessionOverRef.current = true;
    clearTimerState();
    // A deleted workout must not survive as a dock pill pointing at a 404.
    stopRest();
    setSession(null);
    void endWorkoutActivity();
    void stopWatchWorkout();
    router.replace('/dashboard');
  };

  /** Remove an exercise and its sets, with Undo. */
  const removeExercise = (exerciseId: string, name: string) => {
    setHiddenExerciseIds((prev) => new Set(prev).add(exerciseId));
    const unhide = () =>
      setHiddenExerciseIds((prev) => {
        const n = new Set(prev);
        n.delete(exerciseId);
        return n;
      });
    undoable({
      message: `${name} removed`,
      onCommit: () => deleteExerciseMutation.mutateAsync(exerciseId).finally(unhide),
      onUndo: unhide,
    });
  };

  /** Delete one set, with Undo — including the last set of an exercise, which
   *  takes the exercise with it (it exists only through its sets). */
  const removeSet = (setRow: WorkoutSet, exerciseName: string, isLast: boolean) => {
    setHiddenSetIds((prev) => new Set(prev).add(setRow.id));
    const unhide = () =>
      setHiddenSetIds((prev) => {
        const n = new Set(prev);
        n.delete(setRow.id);
        return n;
      });
    undoable({
      message: isLast ? `${exerciseName} removed (last set deleted)` : 'Set deleted',
      onCommit: () =>
        apiFetch(`/workouts/${id}/sets/${setRow.id}`, { method: 'DELETE' })
          .catch(() => toast({ message: 'Could not delete that set.', tone: 'error' }))
          .finally(() => {
            void queryClient.invalidateQueries({ queryKey: ['workout', id] }).then(unhide);
          }),
      onUndo: unhide,
    });
  };

  // MUST stay above the `if (isLoading) return` guards below — a hook declared
  // after an early return runs conditionally and throws React error #310
  // ("rendered more hooks than during the previous render").
  /**
   * Whether this exercise tracks a distance ALONGSIDE weight and reps.
   *
   * Deliberately not part of cardio mode: cardio replaces load and reps with
   * time and distance, while a sled or a farmers carry needs load, reps AND
   * distance. Treating the second as the first hid the weight entirely.
   */
  const tracksDistanceMutation = useMutation({
    mutationFn: ({ exerciseId, tracksDistance }: { exerciseId: string; tracksDistance: boolean }) =>
      apiFetch(`/exercises/${exerciseId}/preference`, {
        method: 'PATCH',
        body: JSON.stringify({ tracksDistance }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['exercise-prefs'] }),
  });

  /**
   * Point this workout's sets at a different exercise.
   *
   * A generated program prescribes "Seated Dumbbell Overhead Press" while four
   * years of history sit under "Dumbbell Shoulder Press". The only previous
   * route was deleting the exercise and re-adding the right one — which threw
   * away the prescribed sets, reps and RPE in order to correct the label on
   * them.
   */
  const switchExerciseMutation = useMutation({
    mutationFn: ({ fromExerciseId, toExerciseId }: { fromExerciseId: string; toExerciseId: string }) =>
      apiFetch(`/workouts/${id}/exercises/${fromExerciseId}`, {
        method: 'PATCH',
        body: JSON.stringify({ exerciseId: toExerciseId }),
      }),
    onSuccess: () => {
      setSwitchingExerciseId(null);
      setSwitchError(null);
      queryClient.invalidateQueries({ queryKey: ['workout', id] });
      queryClient.invalidateQueries({ queryKey: ['exercise-prefs'] });
      // The sets moved between exercises, so both exercises' bests changed.
      queryClient.invalidateQueries({ queryKey: ['personal-records'] });
    },
    onError: (err: any) => setSwitchError(err?.message || 'Could not switch the exercise.'),
  });

  const cardioModeMutation = useMutation({
    mutationFn: ({ exerciseId, isCardio }: { exerciseId: string; isCardio: boolean }) =>
      apiFetch(`/exercises/${exerciseId}/preference`, {
        method: 'PATCH',
        body: JSON.stringify({ isCardio }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['exercise-prefs'] }),
  });

  const finishMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/workouts/${id}/finish`, {
        method: 'POST',
        // Only send a duration this session's clock actually measured. Finish
        // is reachable on a workout whose clock never ran in this browser —
        // always sending `max(1, elapsed/60)` would replace a real duration
        // with 1 minute. Still clamped, because a corrupt clock must never be
        // written as the duration (see the timer validation above).
        body: JSON.stringify(
          workoutStarted && elapsed > 0
            ? {
                durationMin: Math.min(
                  MAX_DURATION_MIN,
                  Math.max(1, Math.round(Math.min(elapsed, MAX_WORKOUT_SECONDS) / 60)),
                ),
              }
            : {}
        ),
      }),
    onSuccess: () => {
      haptic('success');
      // Stop the ticker WITHOUT persisting — pauseClock() saves, so calling it
      // after clearTimerState() re-created the key it had just removed.
      // Before setClockRunning, which retriggers the sync effect.
      sessionOverRef.current = true;
      setClockRunning(false);
      clearTimerState();
      // And the dock: a finished session must not keep offering to be resumed
      // from every other screen. Any rest still counting goes with it.
      stopRest();
      setSession(null);
      // The session is over — the Live Activity goes with it. Left running it
      // would sit on the Lock Screen counting up from a finished workout.
      void endWorkoutActivity();
      // Clear the wrist countdown explicitly. `stopWatchWorkout` clears it as
      // a side effect of ending the session, but Finish is reachable on a
      // workout whose clock never ran — no session to end, and a countdown
      // from earlier still on screen.
      void syncWatchRest(null);
      // And the watch stops and SAVES: an HKWorkoutSession left running drains
      // the battery and is eventually killed by the system, recording nothing.
      void stopWatchWorkout();
      // If the watch did NOT record — asleep, off, flat, or `start` timed out —
      // write the session to Health from here so it exists in Fitness at all.
      // Only when this browser actually measured the session: Finish is
      // reachable on a workout whose clock never ran, and inventing a span for
      // one would put a fictional workout in Health.
      //
      // Unconditional otherwise: the native side asks HealthKit what is stored
      // and declines if the watch already wrote, which is the only reliable
      // form of the question. It POLLS for up to 20s before deciding, because
      // the wrist's save and its arrival in the phone's store are seconds
      // apart — checking once produced one session and two entries in Fitness.
      // Fire-and-forget for that reason: nothing here waits on it.
      if (workoutStarted && elapsed > 0) {
        const endedAt = Date.now();
        void saveWorkoutToHealth(endedAt - Math.min(elapsed, MAX_WORKOUT_SECONDS) * 1000, endedAt);
      }
      queryClient.invalidateQueries({ queryKey: ['workouts'] });
      queryClient.invalidateQueries({ queryKey: ['workout-volume'] });
      queryClient.invalidateQueries({ queryKey: ['personal-records'] });
      // Finishing lands on the recap rather than the list, with a celebration.
      markCelebrate(id);
      router.replace(`/workouts/${id}/summary`);
    },
  });

  // Finishing is not a one-way door: finish a session, notice a missed set,
  // reopen and add it. Deliberately does NOT clear the recorded duration —
  // reopening is not "unfinishing", and the stored time is still the truth
  // until Finish measures a new one.
  const reopenMutation = useMutation({
    mutationFn: () => apiFetch(`/workouts/${id}/reopen`, { method: 'POST' }),
    onSuccess: () => {
      // Reopening makes it a live session again, so the activity may return.
      sessionOverRef.current = false;
      queryClient.invalidateQueries({ queryKey: ['workout', id] });
      queryClient.invalidateQueries({ queryKey: ['workouts'] });
    },
  });

  const saveRepRangeMutation = useMutation({
    mutationFn: ({ exerciseId, repRangeMin, repRangeMax }: { exerciseId: string; repRangeMin: number | null; repRangeMax: number | null }) =>
      apiFetch(`/exercises/${exerciseId}/preference`, {
        method: 'PATCH',
        body: JSON.stringify({ repRangeMin, repRangeMax }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['exercise-prefs'] }),
  });

  // Stored on ExercisePreference, so it belongs to the exercise rather than to
  // this workout and shows up again next session.
  const saveNoteMutation = useMutation({
    mutationFn: ({ exerciseId, notes }: { exerciseId: string; notes: string | null }) =>
      apiFetch(`/exercises/${exerciseId}/preference`, {
        method: 'PATCH',
        body: JSON.stringify({ notes }),
      }),
    onSuccess: () => {
      setEditingNote(null);
      queryClient.invalidateQueries({ queryKey: ['exercise-prefs'] });
    },
  });

  // ── The program's plan for this session (Round 3, H) ──────────────────────
  // A workout started from a program day carries each exercise's rep range,
  // target RPE and cue. They belong to THIS workout: editing the range here
  // changes the workout's plan, never the exercise's global preference.
  const savePlanRangeMutation = useMutation({
    mutationFn: ({ exerciseId, repMin, repMax }: { exerciseId: string; repMin: number | null; repMax: number | null }) => {
      const plan = { ...(workout?.exercisePlan ?? {}) } as Record<string, ExercisePlanEntry>;
      plan[exerciseId] = { ...plan[exerciseId], repMin, repMax };
      return apiFetch(`/workouts/${id}`, { method: 'PATCH', body: JSON.stringify({ exercisePlan: plan }) });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workout', id] }),
  });

  const programEdit = useProgramEdit();
  /**
   * Save an edited cue to this workout and, if asked, to the program for the
   * remaining weeks of this training day (H.3). The workout write comes first:
   * a failed program write must not lose the edit the athlete just made.
   */
  const saveCue = async (exerciseId: string, text: string, toProgram: boolean) => {
    const notes = { ...(workout?.exerciseNotes ?? {}) } as Record<string, string>;
    if (text) notes[exerciseId] = text.slice(0, 1000);
    else delete notes[exerciseId];
    await apiFetch(`/workouts/${id}`, { method: 'PATCH', body: JSON.stringify({ exerciseNotes: notes }) });
    await queryClient.invalidateQueries({ queryKey: ['workout', id] });
    if (!toProgram) return;

    const planName = workout?.exercisePlan?.[exerciseId]?.name;
    if (!workout?.programId || !planName) return;
    const list = await apiFetch<{ data: Program[] }>('/programs');
    const program = list.data.find((p) => p.id === workout.programId);
    if (!program) throw new Error('That program no longer exists.');
    const from = workout.programWeek ?? 1;
    const weeks = Array.from({ length: Math.max(0, program.durationWeeks - from + 1) }, (_, i) => from + i);
    const res = await programEdit(
      program,
      [{
        op: 'setExerciseFields',
        name: planName,
        notes: text,
        ...(workout.programDay != null ? { dayOfWeek: workout.programDay } : {}),
        ...(weeks.length ? { weeks } : {}),
      }],
      weeks.length > 1 ? `Cue saved to weeks ${from}–${from + weeks.length - 1}` : 'Cue saved to the program',
    );
    if (!res) throw new Error('Saved to this workout, but not to the program.');
  };

  const createSupersetMutation = useMutation({
    mutationFn: (exerciseIds: string[]) =>
      apiFetch(`/workouts/${id}/superset`, { method: 'POST', body: JSON.stringify({ exerciseIds }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workout', id] });
      setLinkingExerciseId(null);
    },
  });

  const deleteSupersetMutation = useMutation({
    mutationFn: (groupId: string) =>
      apiFetch(`/workouts/${id}/superset/${groupId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workout', id] }),
  });

  const reorderMutation = useMutation({
    mutationFn: (exerciseOrder: string[]) =>
      apiFetch(`/workouts/${id}/exercise-order`, { method: 'PATCH', body: JSON.stringify({ exerciseOrder }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workout', id] }),
  });

  // One request for the whole exercise. Removing a mis-added exercise used to
  // mean tapping the trash on every set in turn, and the header only vanished
  // on the last one. The server also prunes `exerciseOrder` and dissolves a
  // superset group left with one member — see deleteWorkoutExercise.
  const deleteExerciseMutation = useMutation({
    mutationFn: (exerciseId: string) =>
      apiFetch(`/workouts/${id}/exercises/${exerciseId}`, { method: 'DELETE' }),
    onMutate: async (exerciseId: string) => {
      setExerciseActionError(null);
      await queryClient.cancelQueries({ queryKey: ['workout', id] });
      const previous = queryClient.getQueryData<{ data: Workout & { sets: WorkoutSet[] } }>(['workout', id]);

      queryClient.setQueryData<{ data: Workout & { sets: WorkoutSet[] } }>(['workout', id], (old) =>
        old
          ? {
              ...old,
              data: {
                ...old.data,
                sets: old.data.sets.filter((s) => s.exerciseId !== exerciseId),
                exerciseOrder: (old.data.exerciseOrder ?? []).filter((e) => e !== exerciseId),
              },
            }
          : old
      );

      return { previous };
    },
    onError: (err: any, _exerciseId, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(['workout', id], ctx.previous);
      setExerciseActionError(err?.message ?? 'Could not remove that exercise.');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['workout', id] });
      queryClient.invalidateQueries({ queryKey: ['personal-records'] });
    },
  });

  /**
   * Mirror the session into the iOS Live Activity. No-op on web and in the PWA.
   *
   * ONE effect owns the activity, and it is deliberately driven by state rather
   * than by calls scattered through the start/pause/finish handlers: the
   * activity then cannot drift out of step with what the page is showing,
   * because it is recomputed from the same values the page renders from.
   *
   * `elapsed` is NOT in the dependencies. It changes every second, and the
   * widget counts on its own from the anchor — re-syncing per tick would be
   * both pointless and a lot of bridge traffic. Only real changes go over:
   * pausing, resuming, a set being ticked, rest starting or ending.
   *
   * MUST stay above the `if (isLoading) return` guards below — a hook after an
   * early return runs conditionally and throws React error #310 (#77).
   */
  useEffect(() => {
    if (!workoutStarted || !workout) return;
    // Finished or deleted — see `sessionOverRef`.
    if (sessionOverRef.current) return;

    const working = (workout.sets ?? []).filter((x) => !x.isWarmup);
    void syncWorkoutActivity({
      workoutId: workout.id,
      workoutName: workout.name ?? WORKOUT_TYPE_LABELS[workout.workoutType] ?? 'Workout',
      startedAt: startAnchorRef.current,
      // The widget freezes its readout at this instant rather than the app
      // streaming a frozen value.
      pausedAt: clockRunning ? null : Date.now(),
      setsDone: working.filter((x) => x.isCompleted).length,
      setsTotal: working.length,
      rest: restActivity,
    });

    // The wrist countdown is NOT sent from here any more — RestTimerProvider
    // owns it, because this effect dies with the page and a rest outlives it.
    // Both read the same `rest` object, so they cannot disagree.

    // The pause, though, belongs to this page's clock. Without this the watch session ran on through a
    // pause — still counting, still sampling heart rate, still accruing
    // energy — so the workout HealthKit saved was longer and hotter than the
    // one that happened.
    void setWatchPaused(!clockRunning);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    workoutStarted, clockRunning, restActivity, workout?.id, workout?.name,
    workout?.workoutType, workout?.sets,
  ]);

  /**
   * Publish the session to the dock, so it shows on every other screen.
   *
   * Deliberately NOT cleared on unmount: leaving this page is the whole case
   * the dock exists for. It is cleared explicitly when the session ends —
   * finished or deleted — which is the only time it stops being true.
   *
   * `elapsed` is a dependency only for the paused reading. While the clock
   * runs the dock counts from the anchor itself, so the once-a-second churn
   * costs nothing: the effect re-runs but writes an equal object.
   */
  useEffect(() => {
    if (!workoutStarted || !workout || sessionOverRef.current) return;
    setSession({
      workoutId: workout.id,
      name: workout.name ?? WORKOUT_TYPE_LABELS[workout.workoutType] ?? 'Workout',
      anchor: startAnchorRef.current,
      running: clockRunning,
      pausedElapsed: elapsed,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutStarted, clockRunning, elapsed, workout?.id, workout?.name, workout?.workoutType]);

  // Tick when running
  useEffect(() => {
    if (!clockRunning) return;
    const tick = () => setElapsed(Math.floor((Date.now() - startAnchorRef.current) / 1000));
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [clockRunning]);

  const startClock = useCallback(() => {
    sessionOverRef.current = false;
    const anchor = Date.now();
    startAnchorRef.current = anchor;
    setElapsed(0);
    setClockRunning(true);
    setWorkoutStarted(true);
    saveTimerState(anchor, true);

    // Start the Apple Watch recording at the same moment. This is what the
    // "start your watch" reminder existed to prompt by hand — a session on the
    // wrist samples heart rate and earns real Move-ring credit, which a
    // phone-written workout cannot. No-op without a watch, and it cannot fail
    // in a way that affects the clock above.
    void startWatchWorkout(
      workout?.name ?? (workout ? WORKOUT_TYPE_LABELS[workout.workoutType] : null) ?? 'Workout',
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerKey, workout?.name, workout?.workoutType]);

  /**
   * Start Workout goes through the reminder when it's enabled, so the clock and
   * the watch start at the same moment. Only on a fresh start — resuming a
   * paused workout isn't "starting a workout".
   */
  const requestStart = useCallback(() => {
    // The reminder used to be a modal that stood between Start and the clock.
    // Now the clock starts at once and the reminder is a toast — nothing
    // blocks the set (redesign rule 2). startClock already starts the watch
    // app's own session when there is one; the toast is for a watch started
    // by hand.
    startClock();
    if (watchReminderEnabled()) {
      toast({
        message: 'Start your watch workout too',
        duration: 4000,
        action: {
          label: 'Don’t remind me',
          quiet: true,
          onClick: () => { try { localStorage.setItem(WATCH_REMINDER_KEY, 'off'); } catch { /* ignore */ } },
        },
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startClock]);

  /**
   * `?start=1` — arrived from Start on Today, the Start sheet or a draft, so
   * the clock starts on arrival rather than after a second "Start" tap. One
   * tap from a cold open to a running session is the redesign's first
   * acceptance check. The param is stripped so a reload doesn't restart.
   */
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current || !workout) return;
    if (new URLSearchParams(window.location.search).get('start') !== '1') return;
    autoStartedRef.current = true;
    router.replace(`/workouts/${id}`);
    if (!workoutStarted && !workout.completedAt) requestStart();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout?.id]);

  const renameMutation = useMutation({
    mutationFn: (name: string) =>
      apiFetch(`/workouts/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workout', id] });
      queryClient.invalidateQueries({ queryKey: ['workouts'] });
    },
    onError: () => toast({ message: 'Could not rename the workout.', tone: 'error' }),
  });

  /**
   * Finish, but never by silently dropping work. Unchecked sets used to vanish
   * from the totals with no prompt — the summary admitted it afterwards. Now
   * they get a choice first: mark done, discard, or keep logging.
   */
  const requestFinish = useCallback(() => {
    const unchecked = (workout?.sets ?? [])
      .filter((x) => !x.isWarmup && !x.isCompleted)
      .map((x) => x.id);
    if (unchecked.length > 0) setFinishCheck(unchecked);
    else finishMutation.mutate();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout?.sets]);

  const resolveUnchecked = useCallback(async (how: 'done' | 'discard') => {
    const ids = finishCheck ?? [];
    setFinishCheck(null);
    try {
      await Promise.all(ids.map((setId) =>
        how === 'done'
          ? apiFetch(`/workouts/${id}/sets/${setId}`, { method: 'PATCH', body: JSON.stringify({ isCompleted: true }) })
          : apiFetch(`/workouts/${id}/sets/${setId}`, { method: 'DELETE' }),
      ));
    } catch {
      toast({ message: 'Some sets could not be updated. Check them and finish again.', tone: 'error' });
      queryClient.invalidateQueries({ queryKey: ['workout', id] });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ['workout', id] });
    finishMutation.mutate();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishCheck, id]);

  const pauseClock = useCallback(() => {
    setClockRunning(false);
    const currentElapsed = Math.floor((Date.now() - startAnchorRef.current) / 1000);
    saveTimerState(startAnchorRef.current, false, currentElapsed);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerKey]);

  const resumeClock = useCallback(() => {
    const anchor = Date.now() - elapsed * 1000;
    startAnchorRef.current = anchor;
    setClockRunning(true);
    saveTimerState(anchor, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsed, timerKey]);

  // Kept current so the watch listener below can subscribe ONCE. Both change
  // identity often — `resumeClock` every second, since it closes over
  // `elapsed`.
  const pauseClockRef = useRef(pauseClock);
  pauseClockRef.current = pauseClock;
  const resumeClockRef = useRef(resumeClock);
  resumeClockRef.current = resumeClock;

  /**
   * Let the WATCH pause and resume the phone's clock.
   *
   * Pausing had been one-way. The wrist would stop its session — from our
   * button or from watchOS's own Smart Stack card — while the phone carried on
   * counting, and the phone's elapsed time is what Finish writes as the
   * workout's duration. So the number that mattered ignored the pause.
   *
   * The watch reports and this decides, keeping one owner of the clock. Safe
   * against a loop: the sync effect pushes pause state back to the watch, but
   * `setPaused` there is a no-op when the session is already in that state, so
   * nothing bounces.
   */
  useEffect(() => {
    if (!workoutStarted) return;
    let remove: (() => void) | null = null;
    let cancelled = false;

    void onWatchPauseChanged((paused) => {
      // Through refs, not the captured functions. `resumeClock` depends on
      // `elapsed`, which changes every second, so depending on it here
      // re-subscribed the native listener once a second — visible in the
      // Xcode log as an endless addListener/removeListener churn.
      if (paused) pauseClockRef.current();
      else resumeClockRef.current();
    }).then((fn) => {
      if (cancelled) fn?.();
      else remove = fn;
    });

    return () => { cancelled = true; remove?.(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutStarted]);

  // Cardio mode comes from the saved preference first, then the exercise's own
  // category, and only then from whether existing sets happen to carry
  // duration/distance. Re-runs when preferences arrive, so a remembered choice
  // applies to a brand-new exercise with no sets yet — previously the mode was
  // inferred from set shape alone and had to be re-toggled every session.
  useEffect(() => {
    const prefs = prefsQuery.data;
    setCardioExercises(prev => {
      const next = new Set(prev);
      for (const [eid, pref] of Object.entries(prefs ?? {})) {
        if (pref?.isCardio === true) next.add(eid);
        else if (pref?.isCardio === false) next.delete(eid);
        else if (pref?.categoryIsCardio) next.add(eid);
      }
      for (const s of workout?.sets ?? []) {
        const pref = prefs?.[s.exerciseId];
        // An explicit "no" wins over the shape of the data.
        if (pref?.isCardio === false) continue;
        // A LOADED set with a distance is a carry or a sled, not cardio —
        // sled pull at 325 lb for 20 m. Treating it as cardio swaps the weight
        // field for min/sec/miles and renders 20 m as "0.01 mi", losing the
        // load entirely. Only an unloaded duration or distance implies cardio.
        if (s.weightKg != null && s.weightKg > 0) continue;
        if (s.durationSec != null || s.distanceM != null) next.add(s.exerciseId);
      }
      return next;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout?.id, prefsQuery.data]);

  if (isLoading) return <div className="flex justify-center py-12"><Spinner /></div>;
  if (!workout) return null;

  const units = settingsData?.data?.preferredUnits ?? 'METRIC';

  const hours = Math.floor(elapsed / 3600);
  const mins = Math.floor((elapsed % 3600) / 60);
  const secs = elapsed % 60;
  const durationDisplay = hours > 0
    ? `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  // ─── Collapse helpers ────────────────────────────────────────────────────────
  function isSlotComplete(eids: string[]): boolean {
    const allSets = eids.flatMap(eid => byExercise.get(eid) ?? []);
    const workingSets = allSets.filter(s => !s.isWarmup);
    return workingSets.length > 0 && workingSets.every(s => s.isCompleted);
  }

  function isKeyCollapsed(key: string, eids: string[]): boolean {
    if (collapsedKeys.has(key)) return true;
    if (userExpandedKeys.has(key)) return false;
    return isSlotComplete(eids); // auto-collapse when all done
  }

  function toggleCollapse(key: string, eids: string[]) {
    const collapsed = isKeyCollapsed(key, eids);
    if (collapsed) {
      setUserExpandedKeys(prev => new Set([...prev, key]));
      setCollapsedKeys(prev => { const n = new Set(prev); n.delete(key); return n; });
    } else {
      setCollapsedKeys(prev => new Set([...prev, key]));
      setUserExpandedKeys(prev => { const n = new Set(prev); n.delete(key); return n; });
    }
  }

  /**
   * Hand the rest to the provider, along with this exercise's remembered
   * duration. Everything after this — the countdown, the alert, remembering a
   * changed duration — belongs to the provider.
   */
  function openRestTimer(context?: RestContext, exerciseId?: string) {
    startRest({
      context,
      exerciseId,
      seconds: exerciseId ? prefsQuery.data?.[exerciseId]?.restSeconds ?? null : null,
    });
  }

  /**
   * Rest starts after a ROUND, not after every set.
   *
   * In a superset/circuit you move straight to the next exercise in the group,
   * so firing the timer on each set was wrong — it fired mid-round. For a
   * grouped exercise the timer waits until every member's set at this round
   * number is complete. A member with no set at that round is skipped, so an
   * uneven group can't leave the timer permanently un-triggered.
   */
  function handleSetLogged(exerciseId: string, roundNumber: number) {
    // No rest before the session starts: a set ticked on a workout that was
    // never started is a correction to the log, not a set just lifted.
    if (!workoutStarted || isFinished) return;
    // Names the Live Activity. For a superset this is the exercise whose set
    // fired the callback — the last one of the round — which is the one the
    // athlete just put down.
    const working = (byExercise.get(exerciseId) ?? []).filter((x) => !x.isWarmup);
    const context: RestContext = {
      exerciseName: byExercise.get(exerciseId)?.[0]?.exercise?.name ?? 'Exercise',
      setNumber: roundNumber,
      totalSets: working.length,
    };

    const groupId = exerciseToGroup.get(exerciseId);
    if (!groupId) {
      openRestTimer(context, exerciseId);
      return;
    }

    const members = (supersetGroupMap.get(groupId) ?? []).filter((e) => byExercise.has(e));
    const roundComplete = members.every((eid) => {
      // The set that just fired this callback. Its PATCH is optimistic now, but
      // `mutate` applies that asynchronously and this runs in the same tick, so
      // the cached copy still reads incomplete either way — treat it as done.
      if (eid === exerciseId) return true;
      const working = (byExercise.get(eid) ?? []).filter((x) => !x.isWarmup);
      const peer = working[roundNumber - 1];
      return !peer || peer.isCompleted;
    });

    // The exercise that closed the round owns the rest: in a superset the wait
    // follows the whole round, and this is the movement it ended on.
    if (roundComplete) openRestTimer(context, exerciseId);
  }

  /**
   * Reorder one exercise INSIDE a superset, leaving the group's position in
   * the workout alone.
   *
   * The persisted order is a single flat array, so this writes the reordered
   * members back into the exact positions the members already occupy and
   * leaves every other entry untouched. That works whether or not the members
   * are contiguous in the array.
   */
  function moveInGroup(memberIds: string[], index: number, direction: -1 | 1, order: string[]) {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= memberIds.length) return;

    const reordered = [...memberIds];
    [reordered[index], reordered[newIndex]] = [reordered[newIndex], reordered[index]];

    const positions: number[] = [];
    order.forEach((eid, i) => { if (memberIds.includes(eid)) positions.push(i); });

    const next = [...order];
    positions.forEach((pos, i) => { next[pos] = reordered[i]; });
    reorderMutation.mutate(next);
  }

  function moveSlot(slotIndex: number, direction: -1 | 1, currentSlots: Slot[]) {
    const newIndex = slotIndex + direction;
    if (newIndex < 0 || newIndex >= currentSlots.length) return;
    const reordered = [...currentSlots];
    [reordered[slotIndex], reordered[newIndex]] = [reordered[newIndex], reordered[slotIndex]];
    const newOrder = reordered.flatMap(s => s.type === 'single' ? [s.exerciseId] : s.exerciseIds);
    reorderMutation.mutate(newOrder);
  }

  // ─── Group sets by exercise ──────────────────────────────────────────────────
  const byExercise = new Map<string, WorkoutSet[]>();
  for (const set of workout.sets ?? []) {
    if (!byExercise.has(set.exerciseId)) byExercise.set(set.exerciseId, []);
    byExercise.get(set.exerciseId)!.push(set);
  }
  for (const [key, sets] of byExercise) {
    byExercise.set(key, [...sets].sort((a, b) => {
      if (a.isWarmup && !b.isWarmup) return -1;
      if (!a.isWarmup && b.isWarmup) return 1;
      return a.setNumber - b.setNumber;
    }));
  }

  // ─── Build superset group maps ───────────────────────────────────────────────
  const supersetGroupMap = new Map<string, string[]>(); // groupId → ordered exerciseIds
  const exerciseToGroup = new Map<string, string>();    // exerciseId → groupId
  for (const set of workout.sets ?? []) {
    if (!set.supersetGroupId) continue;
    exerciseToGroup.set(set.exerciseId, set.supersetGroupId);
    const group = supersetGroupMap.get(set.supersetGroupId) ?? [];
    if (!group.includes(set.exerciseId)) group.push(set.exerciseId);
    supersetGroupMap.set(set.supersetGroupId, group);
  }

  // ─── Build ordered rendering slots ──────────────────────────────────────────
  type Slot = { type: 'single'; exerciseId: string } | { type: 'group'; groupId: string; exerciseIds: string[] };
  // Use server-persisted order when available, fall back to insertion order
  const savedOrder = workout.exerciseOrder ?? [];
  const exerciseOrder = savedOrder.length > 0
    ? [...savedOrder.filter(eid => byExercise.has(eid)), ...[...byExercise.keys()].filter(eid => !savedOrder.includes(eid))]
    : [...byExercise.keys()];
  const renderedEids = new Set<string>();
  const slots: Slot[] = [];
  for (const eid of exerciseOrder) {
    if (renderedEids.has(eid)) continue;
    const gid = exerciseToGroup.get(eid);
    if (gid) {
      // Members are ordered by their position in the persisted exerciseOrder,
      // not by the order their sets happen to come back in. Without this the
      // group's internal order is whatever the sets array dictates and cannot
      // be changed. Members need NOT be contiguous in the flat array — the
      // group renders at the first member's position either way.
      const groupEids = (supersetGroupMap.get(gid) ?? [eid])
        .filter(e => byExercise.has(e))
        .sort((a, b) => {
          const ia = exerciseOrder.indexOf(a);
          const ib = exerciseOrder.indexOf(b);
          return (ia === -1 ? Number.MAX_SAFE_INTEGER : ia) - (ib === -1 ? Number.MAX_SAFE_INTEGER : ib);
        });
      groupEids.forEach(e => renderedEids.add(e));
      slots.push({ type: 'group', groupId: gid, exerciseIds: groupEids });
    } else {
      renderedEids.add(eid);
      slots.push({ type: 'single', exerciseId: eid });
    }
  }

  // ─── Exercise card body renderer ─────────────────────────────────────────────
  function renderExerciseCard(exerciseId: string, isInGroup = false, collapseKey?: string, moveButtons?: React.ReactNode) {
    const sets = byExercise.get(exerciseId) ?? [];
    const exerciseName = sets[0]?.exercise?.name ?? 'Exercise';
    const primaryMuscle = sets[0]?.exercise?.primaryMuscle ?? 'FULL_BODY';
    const workingSets = sets.filter((s) => !s.isWarmup);
    const pref = prefsQuery.data?.[exerciseId];
    // Set when this session came from a program day. Distinct from the
    // exercise's own note, which is global and the athlete's.
    const programNote = workout?.exerciseNotes?.[exerciseId];
    // What the program prescribed for this exercise in this session (Round 3,
    // H.2). Its rep range overrides the exercise's own preference for this
    // workout only; the chip says which one it is showing.
    const plan = workout?.exercisePlan?.[exerciseId];
    const planHasRange = plan != null && (plan.repMin != null || plan.repMax != null);
    const range = planHasRange
      ? { min: plan!.repMin ?? plan!.repMax ?? null, max: plan!.repMax ?? plan!.repMin ?? null }
      : { min: pref?.repRangeMin ?? pref?.repRangeMax ?? null, max: pref?.repRangeMax ?? pref?.repRangeMin ?? null };
    const isEditingRange = editingRepRange.get(exerciseId) ?? false;
    /**
     * Whether a rep-range chip means anything here.
     *
     * Not in cardio mode, where the set is measured in minutes and miles and
     * "reps" is the wrong unit. Not when both ends are zero, which is what a
     * target the parser could not read used to leave behind — "0–0 reps" says
     * nothing and invites a tap to fix something that is not broken.
     */
    const showRepRange =
      !cardioExercises.has(exerciseId)
      && (range.min != null || range.max != null)
      && !((range.min ?? 0) === 0 && (range.max ?? 0) === 0);
    const groupId = exerciseToGroup.get(exerciseId);
    const isLinking = linkingExerciseId === exerciseId;
    const otherExerciseIds = exerciseOrder.filter(e => e !== exerciseId);
    const isCardio = cardioExercises.has(exerciseId);
    // Only meaningful in strength mode — cardio already has a distance field.
    const tracksDistance = !isCardio && pref?.tracksDistance === true;
    const collapsed = collapseKey ? isKeyCollapsed(collapseKey, [exerciseId]) : false;
    const workingSetsDone = sets.filter(s => !s.isWarmup && s.isCompleted).length;
    const workingSetsTotal = sets.filter(s => !s.isWarmup).length;

    const enterRepRangeEdit = () => {
      setRepRangeEdits(prev => ({
        ...prev,
        [exerciseId]: {
          min: range.min != null ? String(range.min) : '',
          max: range.max != null ? String(range.max) : '',
        },
      }));
      setEditingRepRange(prev => new Map(prev).set(exerciseId, true));
    };

    const cancelRepRangeEdit = () => {
      setEditingRepRange(prev => { const next = new Map(prev); next.delete(exerciseId); return next; });
    };

    const saveRepRange = () => {
      const edits = repRangeEdits[exerciseId];
      const repMin = edits?.min ? parseInt(edits.min, 10) : null;
      const repMax = edits?.max ? parseInt(edits.max, 10) : null;
      // A program session's range is this workout's; anything else is the
      // exercise's standing preference, as before.
      if (planHasRange) savePlanRangeMutation.mutate({ exerciseId, repMin, repMax });
      else saveRepRangeMutation.mutate({ exerciseId, repRangeMin: repMin, repRangeMax: repMax });
      cancelRepRangeEdit();
    };

    return (
      <div key={exerciseId} className={isInGroup ? 'border-b border-gray-100 dark:border-gray-800 last:border-b-0' : ''}>
        {/* Exercise header.

            TWO ROWS, not one. Everything used to sit on a single flex line —
            name, rep-range pill, AI, cardio, set count, delete, reorder — and
            on a phone a long name ("Cable Rope Hammer Curls") squeezed the lot:
            the name wrapped to four lines, the pill wrapped mid-word to
            "8-12 / reps", and the set count disappeared behind the trash. The
            name now owns its own row and the controls wrap freely below it. */}
        {/* Swipe left: Swap · Remove (Round 2, C). Both are also on the row —
            Swap as a chip, Remove in the ••• sheet. */}
        <SwipeRow
          disabled={isFinished}
          left={[
            { label: 'Swap', icon: <Repeat className="h-4 w-4" />, tone: 'accent', onClick: () => { setSwitchError(null); setSwitchingExerciseId(exerciseId); } },
            { label: 'Remove', icon: <Trash2 className="h-4 w-4" />, tone: 'destructive', onClick: () => removeExercise(exerciseId, exerciseName) },
          ]}
        >
        <div
          className={`px-3 py-2 border-b border-gray-100 dark:border-gray-800 ${collapseKey ? 'cursor-pointer' : ''}`}
          style={{ borderLeftColor: (MUSCLE_GROUP_COLORS as any)[primaryMuscle], borderLeftWidth: 3, background: 'var(--surface)' }}
          onClick={collapseKey ? () => toggleCollapse(collapseKey, [exerciseId]) : undefined}
        >
          <div className="flex items-center gap-2">
            {collapseKey && (
              collapsed
                ? <ChevronRight className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                : <ChevronDown className="h-3.5 w-3.5 text-gray-400 shrink-0" />
            )}

            <p className="text-sm font-semibold flex-1 min-w-0">{exerciseName}</p>

            {collapsed && (
              workingSetsDone === workingSetsTotal && workingSetsTotal > 0
                ? <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0"><Check className="h-3 w-3" />Done</span>
                : <span className="text-xs text-gray-400 shrink-0">{workingSetsDone}/{workingSetsTotal}</span>
            )}

            {/* Reorder stays on the title row: it is a vertical pair, so it
                costs no horizontal space the controls row needs. */}
            {!collapsed && moveButtons && (
              <div className="shrink-0" onClick={e => e.stopPropagation()}>{moveButtons}</div>
            )}
          </div>

          {/* The program's cue for this exercise (Round 3, H.2): under the
              name, tagged "Plan", two lines until tapped. Session-scoped — it
              is what the plan said for today, not the athlete's own note,
              which still shows (amber) below the header. */}
          {!collapsed && programNote && (
            <PlanCue
              cue={programNote}
              canSaveToProgram={!!workout?.programId && !!plan?.name}
              onSave={(text, toProgram) => saveCue(exerciseId, text, toProgram)}
            />
          )}

          {/* Where a borrowed starting weight came from (Round 4, M) — the
              preview said it; the workout should too, until a set is done. */}
          {!collapsed && plan?.loadNote && !workingSets.some((s) => s.isCompleted) && (
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Starting weight {plan.loadNote.replace(/^From /, 'from ')} · 90%
            </p>
          )}

          {!collapsed && (
            <div className="flex items-center gap-2 flex-wrap mt-1.5">
              {/* Rep range display / edit */}
              {isEditingRange ? (
                <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                  <input
                    type="number" min={1}
                    value={repRangeEdits[exerciseId]?.min ?? ''}
                    onChange={e => setRepRangeEdits(prev => ({ ...prev, [exerciseId]: { ...prev[exerciseId]!, min: e.target.value } }))}
                    className="w-14 text-xs text-center border border-gray-300 dark:border-gray-600 rounded px-1 py-1.5 bg-white dark:bg-gray-800"
                    placeholder="min"
                  />
                  <span className="text-xs text-gray-400">–</span>
                  <input
                    type="number" min={1}
                    value={repRangeEdits[exerciseId]?.max ?? ''}
                    onChange={e => setRepRangeEdits(prev => ({ ...prev, [exerciseId]: { ...prev[exerciseId]!, max: e.target.value } }))}
                    className="w-14 text-xs text-center border border-gray-300 dark:border-gray-600 rounded px-1 py-1.5 bg-white dark:bg-gray-800"
                    placeholder="max"
                  />
                  <button type="button" onClick={saveRepRange}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold">
                    Save
                  </button>
                  <button type="button" onClick={cancelRepRangeEdit}
                    className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-xs text-gray-600 dark:text-gray-300">
                    Cancel
                  </button>
                </div>
              ) : showRepRange ? (
                <button type="button" onClick={e => { e.stopPropagation(); enterRepRangeEdit(); }}
                  aria-label={planHasRange ? `Plan: ${range.min}–${range.max} reps${plan?.rpe != null ? ` at RPE ${plan.rpe}` : ''}. Edit for this workout` : undefined}
                  className="text-xs bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                  {range.min === range.max ? range.min : `${range.min}–${range.max}`} reps
                  {planHasRange && plan?.rpe != null && ` · RPE ${plan.rpe}`}
                </button>
              ) : (
                <button type="button" onClick={e => { e.stopPropagation(); enterRepRangeEdit(); }} className="text-xs text-gray-400 hover:text-indigo-500">
                  + range
                </button>
              )}

              {/* Three tools stay visible: rep range (above), History and
                  Swap. Everything else waits in the ••• sheet. There used to
                  be six unlabelled icons here, and the stopwatch — which read
                  as "rest timer" — silently turned a barbell lift into
                  min/sec/mi inputs. Icons also shifted position between modes;
                  these labels never move. */}
              <button type="button"
                onClick={e => { e.stopPropagation(); setShowAiPanel(showAiPanel === exerciseId ? null : exerciseId); }}
                aria-expanded={showAiPanel === exerciseId}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${showAiPanel === exerciseId ? 'bg-indigo-500 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/[0.07] dark:text-gray-200 dark:hover:bg-white/[0.12]'}`}>
                <Sparkles className="h-3 w-3" aria-hidden />
                History
              </button>
              <button type="button"
                onClick={e => {
                  e.stopPropagation();
                  setSwitchError(null);
                  setSwitchingExerciseId(switchingExerciseId === exerciseId ? null : exerciseId);
                }}
                aria-expanded={switchingExerciseId === exerciseId}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${switchingExerciseId === exerciseId ? 'bg-indigo-500 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/[0.07] dark:text-gray-200 dark:hover:bg-white/[0.12]'}`}>
                <Repeat className="h-3 w-3" aria-hidden />
                Swap
              </button>

              {isCardio && (
                <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-semibold text-sky-600 dark:text-sky-300">Cardio</span>
              )}
              {tracksDistance && !isCardio && (
                <span className="rounded-full bg-gray-500/15 px-2 py-0.5 text-xs font-semibold text-gray-600 dark:text-gray-300">+ distance</span>
              )}
              {pref?.notes && (
                <StickyNote className="h-3.5 w-3.5 text-warmup" aria-label="Has a note" />
              )}

              <span className="ml-auto text-xs text-gray-500">{workingSets.length} {workingSets.length === 1 ? 'set' : 'sets'}</span>
              <button type="button"
                onClick={e => { e.stopPropagation(); setExerciseMenuId(exerciseId); }}
                aria-label={`More options for ${exerciseName}`}
                className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-white/10 dark:hover:text-gray-100">
                <MoreHorizontal className="h-4 w-4" />
              </button>

              <Sheet open={exerciseMenuId === exerciseId} onClose={() => setExerciseMenuId(null)} title={exerciseName}>
                <div data-menu className="pb-2" onClick={e => e.stopPropagation()}>
                  <MenuRow
                    icon={<Timer className="h-4 w-4" />}
                    label={isCardio ? 'Switch to strength (weight × reps)' : 'Switch to cardio (time & distance)'}
                    onClick={async () => {
                      setExerciseMenuId(null);
                      const nowCardio = !isCardio;
                      const logged = sets.some((x) => x.isCompleted);
                      // The inputs change shape — weight and reps become min,
                      // sec and miles. The numbers are kept, but on an
                      // exercise with logged sets it LOOKS like they were
                      // wiped, so ask first.
                      if (logged) {
                        const ok = await confirm({
                          title: nowCardio ? 'Switch to cardio?' : 'Switch to strength?',
                          description: nowCardio
                            ? 'This exercise will be logged as time and distance. Your logged weight and reps are kept and come back if you switch again.'
                            : 'This exercise will be logged as weight and reps. Your logged times are kept and come back if you switch again.',
                          confirmLabel: 'Switch',
                        });
                        if (!ok) return;
                      }
                      setCardioExercises(prev => {
                        const n = new Set(prev);
                        if (nowCardio) n.add(exerciseId); else n.delete(exerciseId);
                        return n;
                      });
                      // Remembered per exercise, so a walk stays a walk next time.
                      cardioModeMutation.mutate({ exerciseId, isCardio: nowCardio });
                    }}
                  />
                  {!isCardio && (
                    <MenuRow
                      icon={<Ruler className="h-4 w-4" />}
                      label={tracksDistance ? 'Stop tracking distance' : 'Also track distance (sled, carry)'}
                      onClick={() => {
                        setExerciseMenuId(null);
                        tracksDistanceMutation.mutate({ exerciseId, tracksDistance: !tracksDistance });
                      }}
                    />
                  )}
                  {groupId ? (
                    <MenuRow
                      icon={<Unlink2 className="h-4 w-4" />}
                      label="Unlink superset"
                      onClick={() => { setExerciseMenuId(null); deleteSupersetMutation.mutate(groupId); }}
                    />
                  ) : otherExerciseIds.length > 0 && (
                    <MenuRow
                      icon={<Link2 className="h-4 w-4" />}
                      label="Superset with…"
                      onClick={() => { setExerciseMenuId(null); setLinkingExerciseId(exerciseId); }}
                    />
                  )}
                  <MenuRow
                    icon={<StickyNote className="h-4 w-4" />}
                    label={pref?.notes ? 'Edit note' : 'Add a note'}
                    onClick={() => {
                      setExerciseMenuId(null);
                      setNoteDraft(pref?.notes ?? '');
                      setEditingNote(exerciseId);
                    }}
                  />
                  <MenuRow
                    icon={<Trash2 className="h-4 w-4" />}
                    label="Remove exercise"
                    destructive
                    onClick={() => { setExerciseMenuId(null); removeExercise(exerciseId, exerciseName); }}
                  />
                </div>
              </Sheet>
            </div>
          )}


          {/* Swap (Round 2, B.2): a half sheet, with Cancel, instead of an
              inline panel that pushed the sets down. */}
          <Sheet
            open={switchingExerciseId === exerciseId}
            onClose={() => setSwitchingExerciseId(null)}
            title={`Swap ${exerciseName}`}
            description={`Moves its ${sets.length} ${sets.length === 1 ? 'set' : 'sets'} to another exercise. Reps, loads, RPE and order are kept.`}
            detents={['half', 'full']}
            footer={
              <button type="button" onClick={() => setSwitchingExerciseId(null)}
                className="w-full rounded-2xl py-3 text-sm font-semibold text-gray-600 hover:bg-black/5 dark:text-gray-300 dark:hover:bg-white/[0.06]">
                Cancel
              </button>
            }
          >
            {switchExerciseMutation.isPending ? (
              <div className="flex items-center gap-2 py-3 text-sm text-gray-500"><Spinner /> Switching…</div>
            ) : (
              <ExerciseSearchForm
                alternativesFor={{ exerciseId, primaryMuscle: sets[0]?.exercise?.primaryMuscle, equipment: sets[0]?.exercise?.equipment }}
                placeholder="Swap to…"
                onSelect={(ex) => switchExerciseMutation.mutate({
                  fromExerciseId: exerciseId,
                  toExerciseId: ex.id,
                })}
              />
            )}
            {switchError && <p className="mt-2 text-xs text-red-500">{switchError}</p>}
          </Sheet>
        </div>
        </SwipeRow>

        {/* The note itself. Shown, not hidden behind the icon: a cue you have to
            go looking for is a cue you will not read mid-set. */}
        {!collapsed && editingNote !== exerciseId && pref?.notes && (
          <button type="button"
            onClick={e => {
              e.stopPropagation();
              setNoteDraft(pref.notes ?? '');
              setEditingNote(exerciseId);
            }}
            className="w-full text-left px-3 py-1.5 border-b border-gray-100 dark:border-gray-800 bg-amber-50/60 dark:bg-amber-950/20">
            <p className="text-xs text-amber-900 dark:text-amber-200 whitespace-pre-wrap">{pref.notes}</p>
          </button>
        )}

        {!collapsed && editingNote === exerciseId && (
          <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800 space-y-2"
            onClick={e => e.stopPropagation()}>
            <textarea
              autoFocus
              rows={3}
              value={noteDraft}
              onChange={e => setNoteDraft(e.target.value)}
              maxLength={2000}
              placeholder="Seat height, grip, a cue to remember…"
              className="w-full text-sm rounded-lg border border-gray-300 dark:border-gray-600 px-2 py-1.5 bg-white dark:bg-gray-800 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
            <div className="flex items-center gap-2">
              <button type="button"
                onClick={() => saveNoteMutation.mutate({ exerciseId, notes: noteDraft })}
                disabled={saveNoteMutation.isPending}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-40">
                Save
              </button>
              <button type="button"
                onClick={() => setEditingNote(null)}
                className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-xs text-gray-600 dark:text-gray-300">
                Cancel
              </button>
              {/* Clearing is saving an empty string; the API maps that to NULL. */}
              {pref?.notes && (
                <button type="button"
                  onClick={() => saveNoteMutation.mutate({ exerciseId, notes: null })}
                  disabled={saveNoteMutation.isPending}
                  className="ml-auto px-3 py-1.5 rounded-lg text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 disabled:opacity-40">
                  Delete
                </button>
              )}
            </div>
          </div>
        )}


        {!collapsed && (
          <>
            {/* Sets */}
            <div className="px-3 py-1 divide-y divide-gray-50 dark:divide-gray-800">
              {sets.length > 0 && <SetRowHeader units={units} isCardio={isCardio} tracksDistance={tracksDistance} />}
              {(() => {
                let workingCount = 0;
                return sets.map((set) => {
                  if (!set.isWarmup) workingCount++;
                  // Snapshot: `workingCount` keeps incrementing, so a closure
                  // reading it later would see the final total, not this row's.
                  const roundNumber = workingCount;
                  return (
                    <SetRow key={set.id} set={set} workoutId={id} setIndex={roundNumber} units={units}
                      onDeleted={() => queryClient.invalidateQueries({ queryKey: ['workout', id] })}
                      onRequestDelete={() => removeSet(set, exerciseName, sets.length === 1)}
                      onSetLogged={() => handleSetLogged(set.exerciseId, roundNumber)}
                      isCardio={isCardio}
                      tracksDistance={tracksDistance}
                      isBarbell={sets[0]?.exercise?.equipment === 'BARBELL'}
                    />
                  );
                });
              })()}
            </div>

            {/* Actions */}
            <div className="px-3 pb-2 flex items-center gap-4 flex-wrap">
              <button type="button" onClick={() => addSetMutation.mutate(exerciseId)}
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 font-medium flex items-center gap-1">
                <Plus className="h-3 w-3" /> Add set
              </button>
              <button type="button" onClick={() => addWarmupMutation.mutate(exerciseId)}
                className="text-xs text-amber-600 dark:text-amber-400 hover:text-amber-800 font-medium flex items-center gap-1">
                <Plus className="h-3 w-3" /> Add warmup
              </button>
              <button type="button" onClick={() => addWarmupLadderMutation.mutate(exerciseId)}
                disabled={addWarmupLadderMutation.isPending}
                className="text-xs text-amber-600 dark:text-amber-400 hover:text-amber-800 font-medium flex items-center gap-1 disabled:opacity-40">
                <Flame className="h-3 w-3" /> Warmup ladder
              </button>

            </div>

            {/* Superset picker — opened from the ••• menu (Round 2: the
                inline Superset link moved there). */}
            <Sheet
              open={isLinking}
              onClose={() => setLinkingExerciseId(null)}
              title={`Superset ${exerciseName} with…`}
              description="Alternate sets between the two. Rest starts after each round, not each set."
            >
              <div className="space-y-1 pb-2">
                {otherExerciseIds.map((tid) => {
                  const tSets = byExercise.get(tid) ?? [];
                  const tName = tSets[0]?.exercise?.name ?? 'Exercise';
                  return (
                    <MenuRow
                      key={tid}
                      icon={<Link2 className="h-4 w-4" />}
                      label={tName}
                      onClick={() => createSupersetMutation.mutate([exerciseId, tid])}
                    />
                  );
                })}
              </div>
            </Sheet>

            {/* History + Suggest next step (Round 2, B.2): a half sheet. */}
            <Sheet
              open={showAiPanel === exerciseId}
              onClose={() => setShowAiPanel(null)}
              title={exerciseName}
              description={
                range.min != null && range.max != null
                  ? `History · ${range.min}–${range.max} reps target${planHasRange ? ' (plan)' : ''}`
                  : 'History'
              }
              detents={['fit', 'full']}
            >
              <ProgressiveOverloadPanel
                bare
                exerciseId={exerciseId}
                exerciseName={exerciseName}
                workoutId={id}
                units={units}
                repRangeMin={range.min}
                repRangeMax={range.max}
                planCue={programNote ?? null}
                onClose={() => setShowAiPanel(null)}
              />
            </Sheet>
          </>
        )}
      </div>
    );
  }

  return (
    <>
      {/* Duration editor — also the escape hatch for a corrupt saved clock */}
      {showDurationEdit && (
        <DurationEditModal
          workoutId={id}
          currentMin={workout?.durationMin ?? (elapsed > 0 ? Math.round(elapsed / 60) : null)}
          onClose={() => setShowDurationEdit(false)}
          onSaved={(min) => {
            // Re-anchor the local clock to the corrected value so the pill and
            // the stored duration agree.
            const secs = min * 60;
            startAnchorRef.current = Date.now() - secs * 1000;
            setElapsed(secs);
            setClockRunning(false);
            setWorkoutStarted(true);
            saveTimerState(startAnchorRef.current, false, secs);
          }}
        />
      )}

      {/* The rest countdown is rendered by SessionDock in the layout, so that
          navigating away leaves it running. Opened via `openRestTimer`. */}


      <div className="space-y-4">
        {/* Header: title, the clock as a glass pill, and one ••• menu.
            It used to be five icons: a pencil that edited the DURATION (not
            the name), a stopwatch that started a rest on a workout that had
            not begun, a trash can one tap from losing the session, and the
            summary. Rename, duration, rest and delete now live in •••. */}
        <div className="flex items-start gap-2">
          <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/dashboard'))}
            aria-label="Back"
            className="glass -ml-1 mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            {/* Long-press the title for the workout menu (Round 3, G.2) —
                the ••• top-right is the hardest reach on a phone. */}
            <h1
              className="line-clamp-2 select-none text-2xl font-extrabold leading-tight tracking-tight"
              style={{ WebkitTouchCallout: 'none' }}
              onContextMenu={(e) => { e.preventDefault(); setShowWorkoutMenu(true); }}
              onPointerDown={() => {
                titlePress.current = window.setTimeout(() => { haptic('medium'); setShowWorkoutMenu(true); }, 500);
              }}
              onPointerUp={() => window.clearTimeout(titlePress.current)}
              onPointerLeave={() => window.clearTimeout(titlePress.current)}
              onPointerCancel={() => window.clearTimeout(titlePress.current)}
            >
              {workout.name ?? WORKOUT_TYPE_LABELS[workout.workoutType]}
            </h1>
            <p className="truncate text-sm text-gray-500 dark:text-gray-400">
              {(() => {
                const d = String(workout.logDate).split('T')[0];
                const isToday = d === new Date().toLocaleDateString('en-CA');
                const allWorking = (workout.sets ?? []).filter((x) => !x.isWarmup);
                const doneCount = allWorking.filter((x) => x.isCompleted).length;
                const dateLabel = isToday
                  ? 'Today'
                  : parseDateLocal(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
                return allWorking.length > 0
                  ? `${dateLabel} · ${doneCount} of ${allWorking.length} ${allWorking.length === 1 ? 'set' : 'sets'}`
                  : dateLabel;
              })()}
            </p>
          </div>
          {isFinished ? (
            <span className="mt-1.5 inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-done">
              <Check className="h-3.5 w-3.5" />
              {formatDuration(workout.durationMin) ?? 'Done'}
            </span>
          ) : workoutStarted ? (
            <button
              type="button"
              onClick={clockRunning ? pauseClock : resumeClock}
              aria-label={clockRunning ? 'Pause the workout clock' : 'Resume the workout clock'}
              className="glass mt-1 inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-bold tabular-nums"
            >
              {clockRunning
                ? <span className="h-2 w-2 rounded-full bg-done" aria-hidden />
                : <Pause className="h-3.5 w-3.5 text-warmup" aria-hidden />}
              {durationDisplay}
            </button>
          ) : null}
          <button type="button" onClick={() => setShowWorkoutMenu(true)}
            aria-label="Workout options"
            className="glass mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>

        <Sheet open={showWorkoutMenu} onClose={() => setShowWorkoutMenu(false)} title="Workout">
          <div data-menu className="pb-2">
            <MenuRow icon={<Type className="h-4 w-4" />} label="Rename"
              onClick={() => { setShowWorkoutMenu(false); setRenameDraft(workout.name ?? ''); setShowRename(true); }} />
            <MenuRow icon={<Clock className="h-4 w-4" />} label="Edit duration"
              onClick={() => { setShowWorkoutMenu(false); setShowDurationEdit(true); }} />
            {/* A rest only makes sense once the session is running. */}
            {workoutStarted && !isFinished && (
              <MenuRow icon={<Timer className="h-4 w-4" />} label="Start a rest timer"
                onClick={() => { setShowWorkoutMenu(false); openRestTimer(); }} />
            )}
            {workout.completedAt && (
              <MenuRow icon={<BarChart3 className="h-4 w-4" />} label="Summary"
                onClick={() => { setShowWorkoutMenu(false); router.push(`/workouts/${id}/summary`); }} />
            )}
            <MenuRow icon={<Trash2 className="h-4 w-4" />} label="Delete workout" destructive
              onClick={() => { setShowWorkoutMenu(false); handleDeleteWorkout(); }} />
          </div>
        </Sheet>

        <Sheet open={showRename} onClose={() => setShowRename(false)} title="Rename workout">
          <form
            className="space-y-3 pb-2"
            onSubmit={(e) => {
              e.preventDefault();
              const name = renameDraft.trim();
              setShowRename(false);
              if (name && name !== workout.name) renameMutation.mutate(name);
            }}
          >
            <input
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              maxLength={255}
              aria-label="Workout name"
              className="block w-full rounded-[14px] border border-gray-300 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-gray-800"
            />
            <button type="submit" className="w-full rounded-2xl bg-gradient-to-b from-indigo-400 to-indigo-600 py-3 font-semibold text-white accent-glow">
              Save
            </button>
          </form>
        </Sheet>

        {/* Before the start: one primary action. Start and Finish used to
            sit on screen together before anything had happened. */}
        {!isFinished && !workoutStarted && (
          <button type="button" onClick={requestStart}
            className="w-full flex items-center justify-center gap-2.5 py-4 rounded-2xl bg-gradient-to-b from-indigo-400 to-indigo-600 accent-glow active:scale-[0.98] text-white font-bold text-base transition-transform">
            <Play className="h-5 w-5 fill-white" />
            Start workout
          </button>
        )}

        {/* Finished banner. The sets stay editable — the pencil and the set
            rows are the repair path for a wrong number, and PRs recompute on
            edit — so this states the status and offers the way out rather
            than locking the page. */}
        {isFinished && (
          <div className="flex items-center gap-2 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50">
            <Check className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <p className="text-sm text-emerald-800 dark:text-emerald-200 flex-1 min-w-0">
              Workout finished
              {workout.completedAt
                ? ` ${new Date(workout.completedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
                : ''}
            </p>
            <button type="button" onClick={() => reopenMutation.mutate()}
              disabled={reopenMutation.isPending}
              className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/40 disabled:opacity-40 shrink-0">
              Reopen
            </button>
          </div>
        )}

        {/* The program week's note (Round 3, H.2): full until the first set
            is ticked, then one line. */}
        {workout.sessionNote && (
          <SessionNoteBanner
            workoutId={id}
            note={workout.sessionNote}
            programWeek={workout.programWeek}
            collapsed={(workout.sets ?? []).some((x) => x.isCompleted)}
          />
        )}

        {/* The exercise is removed from the cache optimistically, so a failure
            puts it back — without this the row would reappear unexplained. */}
        {exerciseActionError && (
          <p className="text-xs text-red-500 px-1">{exerciseActionError}</p>
        )}

        {/* Exercise slots */}
        {slots.length === 0 ? (
          <Card className="py-8 text-center">
            <p className="font-semibold text-gray-700 dark:text-gray-200">No exercises yet</p>
            <p className="text-sm text-gray-500 mt-1">Add your first exercise below</p>
          </Card>
        ) : (
          <div className="space-y-3">
            {!isFinished && <SwipeHint />}
            {slots.map((slot, slotIdx) => {
              // Shared move buttons
              const MoveButtons = () => (
                <div className="flex flex-col" onClick={e => e.stopPropagation()}>
                  <button aria-label="Move up" type="button" disabled={slotIdx === 0 || reorderMutation.isPending}
                    onClick={() => moveSlot(slotIdx, -1, slots)}
                    className="p-0.5 text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400 disabled:opacity-0 transition-colors">
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button aria-label="Move down" type="button" disabled={slotIdx === slots.length - 1 || reorderMutation.isPending}
                    onClick={() => moveSlot(slotIdx, 1, slots)}
                    className="p-0.5 text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400 disabled:opacity-0 transition-colors">
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </div>
              );

              if (slot.type === 'single') {
                return (
                  <Card key={slot.exerciseId} className="p-0 overflow-hidden">
                    {renderExerciseCard(slot.exerciseId, false, slot.exerciseId, <MoveButtons />)}
                  </Card>
                );
              }

              // Superset / circuit group
              const color = supersetColor(slot.groupId);
              const label = slot.exerciseIds.length > 2 ? 'Circuit' : 'Superset';
              const groupKey = slot.groupId;
              const groupCollapsed = isKeyCollapsed(groupKey, slot.exerciseIds);
              const groupComplete = isSlotComplete(slot.exerciseIds);
              return (
                <div key={slot.groupId} className="rounded-2xl overflow-hidden border-2"
                  style={{ borderColor: color.border }}>
                  {/* Group header */}
                  <div
                    className="flex items-center gap-2 px-3 py-1.5 cursor-pointer"
                    style={{ backgroundColor: color.border + '18' }}
                    onClick={() => toggleCollapse(groupKey, slot.exerciseIds)}
                  >
                    {groupCollapsed
                      ? <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: color.border }} />
                      : <ChevronDown className="h-3.5 w-3.5 shrink-0" style={{ color: color.border }} />
                    }
                    <Link2 className="h-3 w-3" style={{ color: color.border }} />
                    <span className={`text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${color.badge}`}>
                      {label}
                    </span>
                    {groupCollapsed ? (
                      groupComplete
                        ? <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1 ml-auto mr-1"><Check className="h-3 w-3" />Done</span>
                        : <span className="text-xs text-gray-500 dark:text-gray-400 ml-auto mr-1">{slot.exerciseIds.length} {slot.exerciseIds.length === 1 ? 'exercise' : 'exercises'}</span>
                    ) : (
                      <span className="text-xs text-gray-500 dark:text-gray-400 ml-auto mr-1">
                        {slot.exerciseIds.length} {slot.exerciseIds.length === 1 ? 'exercise' : 'exercises'} · alternate with no rest
                      </span>
                    )}
                    <MoveButtons />
                  </div>
                  {/* Exercises within group */}
                  {groupCollapsed ? (
                    <div className="bg-white dark:bg-gray-900 px-3 py-2">
                      <p className="text-xs text-gray-500">
                        {slot.exerciseIds.map(eid => (byExercise.get(eid)?.[0]?.exercise?.name ?? 'Exercise')).join(' → ')}
                      </p>
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800">
                      {slot.exerciseIds.map((eid, memberIdx) => renderExerciseCard(
                        eid,
                        true,
                        undefined,
                        // Same control as reordering the slots themselves, but
                        // scoped to the group — a superset's order is the order
                        // you actually alternate in.
                        <div className="flex flex-col" onClick={e => e.stopPropagation()}>
                          <button type="button"
                            disabled={memberIdx === 0 || reorderMutation.isPending}
                            onClick={() => moveInGroup(slot.exerciseIds, memberIdx, -1, exerciseOrder)}
                            className="p-0.5 text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400 disabled:opacity-0 transition-colors"
                            title="Move up in the superset" aria-label="Move up in the superset">
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button type="button"
                            disabled={memberIdx === slot.exerciseIds.length - 1 || reorderMutation.isPending}
                            onClick={() => moveInGroup(slot.exerciseIds, memberIdx, 1, exerciseOrder)}
                            className="p-0.5 text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400 disabled:opacity-0 transition-colors"
                            title="Move down in the superset" aria-label="Move down in the superset">
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>,
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Add exercise — a sheet now (Round 2, B.2), not an inline panel. */}
        {!isFinished && (
          <button type="button" onClick={() => setShowExerciseSearch(true)}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl border-2 border-dashed border-indigo-300/70 dark:border-indigo-500/30 text-indigo-600 dark:text-indigo-300 hover:border-indigo-500 transition-colors">
            <Plus className="h-4 w-4" />
            <span className="text-sm font-medium">Add exercise</span>
          </button>
        )}
        <AddExerciseSheet
          open={showExerciseSearch}
          onClose={() => setShowExerciseSearch(false)}
          workoutType={workout.workoutType}
          excludeIds={exerciseIds}
          pending={addExerciseMutation.isPending}
          error={addExerciseError}
          onSelect={(ex) => {
            setAddExerciseError(null);
            setSelectedExercise(ex);
            addExerciseMutation.mutate(ex.id);
          }}
        />

        {/* Bottom bar */}
        <div className="flex items-center justify-end gap-2 pt-2 pb-4">
          <Sheet
            open={finishCheck != null}
            onClose={() => setFinishCheck(null)}
            title={`${finishCheck?.length ?? 0} ${finishCheck?.length === 1 ? 'set is' : 'sets are'} not checked`}
            description="Unchecked sets aren’t counted. What should happen to them?"
          >
            <div className="flex flex-col gap-2 pb-2 pt-1">
              <button type="button" onClick={() => resolveUnchecked('done')}
                className="w-full rounded-2xl bg-gradient-to-b from-indigo-400 to-indigo-600 py-3.5 font-bold text-white accent-glow">
                Mark them done
              </button>
              <button type="button" onClick={() => resolveUnchecked('discard')}
                className="glass w-full rounded-2xl py-3.5 font-semibold text-rose-600 dark:text-alert">
                Discard them
              </button>
              <button type="button" onClick={() => setFinishCheck(null)}
                className="w-full rounded-2xl py-3.5 font-semibold text-gray-600 dark:text-gray-300">
                Keep logging
              </button>
            </div>
          </Sheet>
          {isFinished && (
            <Link href={`/workouts/${id}/summary`}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-sm font-semibold transition-[transform,opacity] shadow-lg shadow-indigo-500/20">
              <BarChart3 className="h-4 w-4" />
              View Summary
            </Link>
          )}
        </div>

        {/* Focus-mode dock (Round 2, A.4). The tab bar is hidden while this
            session is on screen; this is the one bottom layer, and the rest
            bar replaces it while resting. Hidden before Start on today's
            session — the Start button in the header is the one action then. A
            session on another day was never "started" here and is marked done
            directly. */}
        {!isFinished && (workoutStarted || !isTodaySession) && createPortal(
          <div
            className="ft-chrome pointer-events-none fixed inset-x-0 px-3"
            style={{ bottom: 'var(--dock-bottom)', transform: 'translateZ(0)', zIndex: 'var(--z-chrome)' }}
          >
            <div data-focus-dock className="glass-chrome pointer-events-auto mx-auto flex max-w-lg items-center gap-1 rounded-full p-1.5" style={{ height: 'var(--focus-dock-h, var(--dock-h))' }}>
              <button
                type="button"
                onClick={() => setShowWorkoutMenu(true)}
                aria-label="Workout options"
                className="flex aspect-square h-full items-center justify-center rounded-full text-gray-600 hover:bg-black/5 dark:text-gray-300 dark:hover:bg-white/10"
              >
                <MoreHorizontal className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setShowExerciseSearch(true)}
                className="flex h-full items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-gray-700 hover:bg-black/5 dark:text-gray-200 dark:hover:bg-white/10"
              >
                <Plus className="h-4 w-4" /> Exercise
              </button>
              <button
                type="button"
                onClick={requestFinish}
                disabled={finishMutation.isPending}
                className="ml-auto flex h-full items-center gap-2 rounded-full bg-gradient-to-b from-indigo-400 to-indigo-600 px-5 text-sm font-bold text-white accent-glow transition-transform active:scale-[0.98] disabled:opacity-40"
              >
                <Flag className="h-4 w-4" />
                {workoutStarted ? <span className="tabular-nums">Finish · {durationDisplay}</span> : 'Mark as done'}
              </button>
            </div>
          </div>,
          document.body,
        )}
      </div>
    </>
  );
}
