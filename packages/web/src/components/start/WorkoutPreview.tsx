'use client';

import { useMemo, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CalendarPlus, Minus, Play, Plus, Repeat, X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { ExerciseSearchForm } from '@/components/exercise/ExerciseSearchForm';
import { AddExerciseSheet } from '@/components/workout/AddExerciseSheet';
import { useUnits } from '@/lib/use-units';
import { useFeedback } from '@/providers/FeedbackProvider';
import { displayWeight, weightUnit } from '@/lib/units';
import { addDays, parseDateLocal, todayString } from '@/lib/utils';
import { startedWorkoutUrl } from '@/lib/start-workout';
import { createFromDraft, draftKey, fetchStartingLoad, startingLoadKey, startingWeight, type Draft, type DraftExercise } from '@/lib/workout-draft';
import { MUSCLE_GROUP_LABELS, WORKOUT_TYPE_COLORS, WORKOUT_TYPE_LABELS, equipmentLabel } from '@fittrackr/shared';
import type { Exercise, MuscleGroup, TrainingGoal } from '@fittrackr/shared';

function shortDate(iso: string) {
  return parseDateLocal(iso.slice(0, 10)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * See the session before the clock starts (Round 2, F.1).
 *
 * What you are about to do (exercises, sets, time, muscles, equipment), the
 * load each exercise starts at with the last result beside it, and the week's
 * note. Adjust for today only — reorder, swap, remove, add, change set counts,
 * add warm-ups — then Start. "Not today" puts it on another day instead.
 * Nothing is written until one of those two.
 */
export function WorkoutPreview({ initial, onDone }: { initial: Draft; onDone: () => void }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [warmups, setWarmups] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notToday, setNotToday] = useState(false);
  const [otherDate, setOtherDate] = useState(addDays(todayString(), 1));
  const [swapKey, setSwapKey] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // Round 3, G.4: rows are read-only until Edit — the −/+, ↑↓, Swap and ×
  // controls on every row doubled the sheet and buried Start.
  const [editing, setEditing] = useState(false);
  const [allMuscles, setAllMuscles] = useState(false);
  const { units } = useUnits();
  const { toast } = useFeedback();
  const qc = useQueryClient();
  const today = todayString();
  const isToday = draft.logDate === today;

  // Resolve program exercises (names only) to library exercises: their
  // muscle, equipment and history. Copies already carry an id.
  const resolved = useQueries({
    queries: draft.exercises.map((ex) => ({
      queryKey: ['exercise-resolve', ex.exerciseId ?? ex.name.toLowerCase()],
      queryFn: async (): Promise<Exercise | null> => {
        if (ex.exerciseId) return (await apiFetch<{ data: Exercise }>(`/exercises/${ex.exerciseId}`)).data;
        const r = await apiFetch<{ data: Exercise[] }>(`/exercises?search=${encodeURIComponent(ex.name)}&limit=1`);
        return r.data[0] ?? null;
      },
      staleTime: 5 * 60_000,
    })),
  });
  // The same lookup Start uses to prefill the sets (Round 3, I.1), so the
  // load shown here is the load the workout starts at.
  const last = useQueries({
    queries: draft.exercises.map((ex, i) => {
      const id = ex.exerciseId ?? resolved[i]?.data?.id;
      return {
        queryKey: startingLoadKey(id, draft.logDate),
        queryFn: () => fetchStartingLoad(id!, draft.logDate),
        enabled: !!id,
        staleTime: 60_000,
      };
    }),
  });

  // Muscles still under this week's target, to highlight in the chips.
  const weekStart = addDays(today, -((new Date().getDay() + 6) % 7));
  const { data: volumeData } = useQuery({
    queryKey: ['workout-volume', weekStart, addDays(weekStart, 6)],
    queryFn: () =>
      apiFetch<{ data: { volumeByMuscle: Record<string, number> } }>(
        `/workouts/volume?from=${weekStart}&to=${addDays(weekStart, 6)}`,
      ),
  });
  const { data: goalData } = useQuery({
    queryKey: ['training-goal-active'],
    queryFn: () => apiFetch<{ data: TrainingGoal | null }>('/training-goals/active'),
  });
  const targets = ((goalData?.data?.volumeTargets as { weeklySetTargets?: Record<string, number> } | undefined)
    ?.weeklySetTargets ?? {}) as Record<string, number>;
  const volume = volumeData?.data?.volumeByMuscle ?? {};

  const rows = draft.exercises.map((ex, i) => {
    const lib = resolved[i]?.data ?? null;
    const load = last[i]?.data ?? null;
    const copiedTop = ex.detail
      ? Math.max(0, ...ex.detail.filter((s) => !s.isWarmup).map((s) => s.weightKg ?? 0)) || null
      : null;
    const target = ex.detail ? copiedTop : startingWeight(load, draft.loadMultiplier, units);
    const equipmentKind = lib?.equipment ?? ex.equipment;
    const isLoadable = equipmentKind !== 'BODYWEIGHT' && (lib?.category ?? ex.category) !== 'CARDIO';
    let lastLine: string | null = null;
    if (load?.last) {
      lastLine = `Last: ${load.last.weightKg != null ? `${displayWeight(load.last.weightKg, units)} × ` : ''}${load.last.reps ?? '—'} · ${shortDate(load.last.logDate)}`;
    } else if (!ex.detail && load?.suggestion) {
      // No history (Round 3, I.2): borrowed from the closest lift, and said so.
      const s = load.suggestion;
      lastLine = `Suggested from ${s.fromName} (${displayWeight(s.sourceWeightKg, units)} × ${s.sourceReps ?? '—'})`;
    } else if (!ex.detail && load?.source === 'none' && isLoadable) {
      lastLine = 'Set a starting weight';
    }
    return {
      ex,
      muscle: (lib?.primaryMuscle ?? ex.primaryMuscle) as MuscleGroup | undefined,
      equipment: equipmentKind,
      target,
      lastLine,
    };
  });

  const totalSets = draft.exercises.reduce((n, e) => n + e.sets, 0);
  const minutes = Math.max(15, Math.round((totalSets * 2.5 + (warmups ? 6 : 0)) / 5) * 5);
  const muscles = [...new Set(rows.map((r) => r.muscle).filter(Boolean))] as MuscleGroup[];
  const equipment = [...new Set(rows.map((r) => r.equipment).filter((e): e is string => !!e && e !== 'BODYWEIGHT'))];

  const update = (key: string, patch: Partial<DraftExercise>) =>
    setDraft((d) => ({ ...d, exercises: d.exercises.map((e) => (e.key === key ? { ...e, ...patch } : e)) }));
  const move = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const list = [...d.exercises];
      const j = i + dir;
      if (j < 0 || j >= list.length) return d;
      [list[i], list[j]] = [list[j], list[i]];
      return { ...d, exercises: list };
    });
  const remove = (key: string) => setDraft((d) => ({ ...d, exercises: d.exercises.filter((e) => e.key !== key) }));

  async function create(logDate: string, start: boolean) {
    setBusy(true);
    try {
      const id = await createFromDraft({ ...draft, logDate }, { units, warmups });
      void qc.invalidateQueries({ queryKey: ['workouts'] });
      if (start) {
        window.location.href = startedWorkoutUrl(id);
        return;
      }
      toast({
        message: `Added to ${parseDateLocal(logDate).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`,
        tone: 'success',
      });
      setBusy(false);
      onDone();
    } catch {
      setBusy(false);
      toast({ message: 'Could not create the workout. Try again.', tone: 'error' });
    }
  }

  const swapping = draft.exercises.find((e) => e.key === swapKey);

  return (
    <div className="space-y-4">
      {/* Header facts */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
          style={{ background: `${WORKOUT_TYPE_COLORS[draft.workoutType]}22`, color: WORKOUT_TYPE_COLORS[draft.workoutType] }}
        >
          {WORKOUT_TYPE_LABELS[draft.workoutType]}
        </span>
        {draft.context && <span className="text-gray-500 dark:text-gray-400">{draft.context}</span>}
        {!draft.context && draft.sourceLabel && <span className="text-gray-500 dark:text-gray-400">{draft.sourceLabel}</span>}
        {rows.length > 0 && (
          <button
            type="button"
            onClick={() => setEditing((e) => !e)}
            aria-pressed={editing}
            className="ml-auto rounded-full bg-black/5 px-3 py-1 text-xs font-semibold text-indigo-600 dark:bg-white/[0.07] dark:text-indigo-300"
          >
            {editing ? 'Done' : 'Edit'}
          </button>
        )}
      </div>

      {/* Stat row */}
      <div className="grid grid-cols-3 gap-2">
        {[
          [String(draft.exercises.length), draft.exercises.length === 1 ? 'exercise' : 'exercises'],
          [String(totalSets), totalSets === 1 ? 'working set' : 'working sets'],
          [`~${minutes}`, 'minutes'],
        ].map(([v, l]) => (
          <div key={l} className="surface rounded-2xl px-3 py-2.5">
            <p className="text-xl font-bold tabular-nums">{v}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{l}</p>
          </div>
        ))}
      </div>

      {muscles.length > 0 && (() => {
        // Sets this session puts on each muscle; most-worked first.
        const setsOn = new Map<MuscleGroup, number>();
        for (const r of rows) if (r.muscle) setsOn.set(r.muscle, (setsOn.get(r.muscle) ?? 0) + r.ex.sets);
        const ordered = [...muscles].sort((a, b) => (setsOn.get(b) ?? 0) - (setsOn.get(a) ?? 0));
        const shown = allMuscles ? ordered : ordered.slice(0, 3);
        return (
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Muscles</p>
            <div className="flex flex-wrap gap-1.5">
              {shown.map((m) => {
                const t = targets[m];
                const sets = setsOn.get(m) ?? 0;
                // "Under target" only where this session actually moves the
                // number (2+ sets) — said of every muscle, it meant nothing.
                const helps = t != null && t > 0 && (volume[m] ?? 0) < t && sets >= 2;
                return (
                  <span
                    key={m}
                    className={
                      helps
                        ? 'rounded-full bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-200'
                        : 'rounded-full bg-black/5 px-2.5 py-1 text-xs text-gray-600 dark:bg-white/[0.07] dark:text-gray-300'
                    }
                  >
                    {MUSCLE_GROUP_LABELS[m] ?? m}
                    {helps && ` · ${Math.round(volume[m] ?? 0)}/${t} this week`}
                  </span>
                );
              })}
              {!allMuscles && ordered.length > 3 && (
                <button type="button" onClick={() => setAllMuscles(true)}
                  className="rounded-full bg-black/5 px-2.5 py-1 text-xs font-semibold text-gray-600 dark:bg-white/[0.07] dark:text-gray-300">
                  +{ordered.length - 3}
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {equipment.length > 0 && (
        <p className="text-sm text-gray-600 dark:text-gray-300">
          <span className="font-semibold">Equipment:</span> {equipment.map((e) => equipmentLabel(e).toLowerCase()).join(', ')}
        </p>
      )}

      {draft.weekNote && (
        <p className="rounded-2xl bg-indigo-500/10 px-4 py-3 text-sm text-indigo-900 dark:text-indigo-100">{draft.weekNote}</p>
      )}

      {/* Exercises */}
      {rows.length > 0 ? (
        <ol className="surface divide-y divide-black/5 overflow-hidden rounded-2xl dark:divide-white/5">
          {rows.map(({ ex, target, lastLine }, i) => (
            <li key={ex.key} className="px-3 py-3">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-xs font-bold text-indigo-600 dark:text-indigo-300">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium leading-snug">{ex.name}</p>
                  <p className="text-sm text-gray-600 tabular-nums dark:text-gray-300">
                    {ex.sets} × {ex.reps || '—'}
                    {ex.rpe != null && ` · RPE ${ex.rpe}`}
                    {target != null && (
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {' '}· {displayWeight(target, units)} {weightUnit(units)}
                      </span>
                    )}
                  </p>
                  {lastLine && <p className="text-xs text-gray-500 dark:text-gray-400">{lastLine}</p>}
                </div>
                {editing && <div className="flex shrink-0 items-center">
                  <button type="button" aria-label={`Move ${ex.name} up`} disabled={i === 0} onClick={() => move(i, -1)}
                    className="rounded-full p-1.5 text-gray-400 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10">
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button type="button" aria-label={`Move ${ex.name} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}
                    className="rounded-full p-1.5 text-gray-400 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10">
                    <ArrowDown className="h-4 w-4" />
                  </button>
                </div>}
              </div>
              {editing && <div className="mt-2 flex items-center gap-1.5 pl-8">
                <div className="flex items-center rounded-full bg-black/5 dark:bg-white/[0.07]">
                  <button type="button" aria-label={`One set fewer of ${ex.name}`} disabled={ex.sets <= 1}
                    onClick={() => update(ex.key, { sets: ex.sets - 1 })} className="p-1.5 disabled:opacity-30">
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[3.5rem] text-center text-xs font-semibold tabular-nums">
                    {ex.sets} {ex.sets === 1 ? 'set' : 'sets'}
                  </span>
                  <button type="button" aria-label={`One more set of ${ex.name}`} disabled={ex.sets >= 12}
                    onClick={() => update(ex.key, { sets: ex.sets + 1 })} className="p-1.5 disabled:opacity-30">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button type="button" onClick={() => setSwapKey(ex.key)}
                  className="inline-flex items-center gap-1 rounded-full bg-black/5 px-2.5 py-1 text-xs font-semibold dark:bg-white/[0.07]">
                  <Repeat className="h-3.5 w-3.5" /> Swap
                </button>
                <button type="button" aria-label={`Remove ${ex.name}`} onClick={() => remove(ex.key)}
                  className="ml-auto rounded-full p-1.5 text-gray-400 hover:bg-rose-500/10 hover:text-rose-500">
                  <X className="h-4 w-4" />
                </button>
              </div>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="surface rounded-2xl px-4 py-6 text-center text-sm text-gray-500 dark:text-gray-400">
          No exercises yet — add some now, or start and add them as you go.
        </p>
      )}

      {editing && <button type="button" onClick={() => setAdding(true)}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-indigo-300/70 py-2.5 text-sm font-medium text-indigo-600 dark:border-indigo-500/30 dark:text-indigo-300">
        <Plus className="h-4 w-4" /> Add exercise
      </button>}

      <label className="flex items-center gap-3 rounded-2xl px-1 py-1 text-sm">
        <input type="checkbox" checked={warmups} onChange={(e) => setWarmups(e.target.checked)}
          className="h-5 w-5 rounded accent-indigo-500" />
        Add warm-up sets for compound lifts
        <span className="text-xs text-gray-500 dark:text-gray-400">(rounded to your plates)</span>
      </label>

      {/* Actions — pinned to the bottom of the sheet, in the thumb zone
          (Round 3, G.2/G.4): Start never sits after seven exercise cards. */}
      <div
        className="sticky -bottom-4 z-10 -mx-5 -mb-4 space-y-1 px-5 pt-3 pb-4"
        style={{ background: 'linear-gradient(to bottom, transparent, var(--glass-solid) 14px)' }}
      >
        <Button size="lg" className="w-full" onClick={() => create(draft.logDate, isToday)} isLoading={busy && !notToday}>
          {!busy && (isToday ? <Play className="h-4 w-4 fill-current" /> : <Plus className="h-4 w-4" />)}
          {isToday ? 'Start' : `Add to ${parseDateLocal(draft.logDate).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`}
        </Button>
        {isToday && !notToday && (
          <button type="button" onClick={() => setNotToday(true)}
            className="w-full py-2 text-sm font-semibold text-gray-500 dark:text-gray-400">
            Not today
          </button>
        )}
        {notToday && (
          <div className="surface space-y-3 rounded-2xl p-3">
            <p className="text-sm font-semibold">Move it to another day</p>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3].map((n) => {
                const d = addDays(today, n);
                return (
                  <button key={n} type="button" onClick={() => setOtherDate(d)} aria-pressed={otherDate === d}
                    className={otherDate === d
                      ? 'rounded-full bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white'
                      : 'rounded-full bg-black/5 px-3 py-1.5 text-xs font-semibold dark:bg-white/[0.07]'}>
                    {n === 1 ? 'Tomorrow' : parseDateLocal(d).toLocaleDateString('en-US', { weekday: 'short' })}
                  </button>
                );
              })}
              <input type="date" value={otherDate} min={addDays(today, 1)} onChange={(e) => e.target.value && setOtherDate(e.target.value)}
                aria-label="Pick a day" className="rounded-full bg-black/5 px-3 py-1 text-xs dark:bg-white/[0.07]" />
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" className="flex-1" onClick={() => setNotToday(false)}>Cancel</Button>
              <Button className="flex-1" onClick={() => create(otherDate, false)} isLoading={busy}>
                <CalendarPlus className="h-4 w-4" /> Move
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Swap: clears the program's cue — it described the old exercise. */}
      <Sheet open={swapping != null} onClose={() => setSwapKey(null)} title={`Swap ${swapping?.name ?? ''}`} detents={['fit', 'full']}>
        <ExerciseSearchForm
          alternativesFor={{ exerciseId: swapping?.exerciseId, primaryMuscle: swapping?.primaryMuscle, equipment: swapping?.equipment }}
          placeholder="Swap to…"
          onSelect={(e) => {
            if (swapping) {
              update(swapping.key, {
                name: e.name,
                exerciseId: e.id,
                notes: undefined,
                primaryMuscle: e.primaryMuscle,
                equipment: e.equipment,
                category: e.category,
                detail: swapping.detail?.map((s) => ({ ...s, weightKg: null })),
              });
            }
            setSwapKey(null);
          }}
        />
      </Sheet>

      <AddExerciseSheet
        open={adding}
        onClose={() => setAdding(false)}
        workoutType={draft.workoutType}
        excludeIds={draft.exercises.map((e) => e.exerciseId).filter((x): x is string => !!x)}
        onSelect={(e) => {
          setDraft((d) => ({
            ...d,
            exercises: [
              ...d.exercises,
              {
                key: draftKey(),
                name: e.name,
                exerciseId: e.id,
                sets: 3,
                reps: '8-12',
                primaryMuscle: e.primaryMuscle,
                equipment: e.equipment,
                category: e.category,
              },
            ],
          }));
          setAdding(false);
        }}
      />
    </div>
  );
}
