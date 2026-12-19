'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { GitMerge, Pencil, Trash2 } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { ExerciseSearchForm } from '@/components/exercise/ExerciseSearchForm';
import { apiFetch } from '@/lib/api-client';
import { SkeletonList } from '@/components/ui/Spinner';
import { useUnits } from '@/lib/use-units';
import { displayWeight, weightUnit } from '@/lib/units';
import { parseDateLocal } from '@/lib/utils';
import { useAuth } from '@/providers/AuthProvider';
import { useFeedback } from '@/providers/FeedbackProvider';
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUP_COLORS, EQUIPMENT_LABELS } from '@fittrackr/shared';
import type { Exercise } from '@fittrackr/shared';
import { TrendLine } from './charts';
import { ExerciseForm } from './ExerciseForm';

interface HistorySet { setNumber: number; reps: number | null; weightKg: number | null; rpe: number | null; isWarmup: boolean }
interface HistorySession { date: string; sets: HistorySet[] }
interface PrRow { exerciseId: string; recordType: string; value: number; achievedAt: string }

const PR_LABEL: Record<string, string> = { MAX_WEIGHT: 'Heaviest', MAX_1RM: 'Est. 1RM', MAX_REPS: 'Most reps' };

export function useExercise(id: string | null) {
  return useQuery({
    queryKey: ['exercise', id],
    queryFn: () => apiFetch<{ data: Exercise }>(`/exercises/${id}`),
    enabled: !!id,
  });
}

/** "Chest · barbell" */
export function exerciseSubtitle(e: Exercise | undefined) {
  if (!e) return undefined;
  return `${MUSCLE_GROUP_LABELS[e.primaryMuscle]} · ${(EQUIPMENT_LABELS[e.equipment] ?? e.equipment).toLowerCase()}`;
}

/** Exercises the athlete made themselves are theirs to edit and delete. */
export function useOwnsExercise(e: Exercise | undefined) {
  const { user } = useAuth();
  return !!e && e.isCustom && !!user && e.createdByUserId === user.id;
}

function invalidateExercise(qc: QueryClient, id: string) {
  qc.invalidateQueries({ queryKey: ['exercise', id] });
  qc.invalidateQueries({ queryKey: ['exercises'] });
  qc.invalidateQueries({ queryKey: ['personal-records'] });
  qc.invalidateQueries({ queryKey: ['lift-trends'] });
}

/**
 * One exercise: records, the trend of the top set, and every recent session.
 * Shown in the exercise sheet over Lifts, the Library and Highlights, and as
 * the /exercises/[id] page for deep links — one component, so they match.
 */
export function ExerciseDetail({
  id,
  onEdit,
  onDeleted,
}: {
  id: string;
  /** Open the edit step. Omitted → the Edit button is hidden. */
  onEdit?: () => void;
  /** The exercise was deleted (Undo still pending) — close or navigate away. */
  onDeleted?: () => void;
}) {
  const { units } = useUnits();
  const u = weightUnit(units);
  const qc = useQueryClient();
  const { undoable, toast, confirm } = useFeedback();
  const [merging, setMerging] = useState(false);

  const ex = useExercise(id);
  const hist = useQuery({
    queryKey: ['exercise-history', id, 'detail'],
    queryFn: () => apiFetch<{ data: HistorySession[] }>(`/exercises/${id}/history?limit=20`),
  });
  const prs = useQuery({
    queryKey: ['personal-records'],
    queryFn: () => apiFetch<{ data: PrRow[] }>('/personal-records'),
  });

  const e = ex.data?.data;
  const owns = useOwnsExercise(e);
  const sessions = (hist.data?.data ?? []).map((s) => {
    const working = s.sets.filter((x) => !x.isWarmup);
    const top = working.reduce<HistorySet | null>(
      (best, x) => (best == null || (x.weightKg ?? 0) > (best.weightKg ?? 0) ? x : best),
      null,
    );
    return { date: String(s.date).slice(0, 10), working, top };
  });
  const mine = (prs.data?.data ?? []).filter((p) => p.exerciseId === id && PR_LABEL[p.recordType]);
  const color = e ? MUSCLE_GROUP_COLORS[e.primaryMuscle] : '#6e73f5';

  // Oldest → newest, sessions with a load only.
  const trend = [...sessions]
    .reverse()
    .filter((s) => s.top?.weightKg != null && s.top.weightKg > 0)
    .map((s) => ({ date: s.date, value: s.top!.weightKg! }));

  const remove = () => {
    if (!e) return;
    // Hide it from every cached library list at once; the DELETE waits for
    // the Undo window (the one delete pattern, B.3).
    const snapshot = qc.getQueriesData<{ data: Exercise[] }>({ queryKey: ['exercises'] });
    qc.setQueriesData<{ data: Exercise[]; meta?: unknown }>({ queryKey: ['exercises'] }, (old) =>
      old && Array.isArray(old.data) ? { ...old, data: old.data.filter((x) => x.id !== e.id) } : old,
    );
    onDeleted?.();
    undoable({
      message: `${e.name} deleted`,
      onCommit: async () => {
        try {
          await apiFetch(`/exercises/${e.id}`, { method: 'DELETE' });
        } catch (err) {
          for (const [key, data] of snapshot) qc.setQueryData(key, data);
          toast({ message: err instanceof Error ? err.message : 'Could not delete the exercise.', tone: 'error' });
        }
        invalidateExercise(qc, e.id);
      },
      onUndo: () => {
        for (const [key, data] of snapshot) qc.setQueryData(key, data);
      },
    });
  };

  /**
   * Fold this exercise into another (library duplicates, Round 2, E). Moves
   * YOUR sets, notes, preference and records; a custom exercise of yours that
   * ends up unused is deleted. Asks once — it cannot be undone.
   */
  const merge = async (target: { id: string; name: string }) => {
    if (!e || target.id === e.id) return;
    setMerging(false);
    const ok = await confirm({
      title: `Merge into ${target.name}?`,
      description: `Every set you logged as ${e.name} becomes ${target.name}, with its records and notes. This can’t be undone.`,
      confirmLabel: 'Merge',
    });
    if (!ok) return;
    try {
      const res = await apiFetch<{ data: { movedSets: number; sourceDeleted: boolean } }>(`/exercises/${e.id}/merge`, {
        method: 'POST',
        body: JSON.stringify({ intoId: target.id }),
      });
      invalidateExercise(qc, e.id);
      invalidateExercise(qc, target.id);
      qc.invalidateQueries({ queryKey: ['exercise-history'] });
      toast({ message: `Merged ${res.data.movedSets} ${res.data.movedSets === 1 ? 'set' : 'sets'} into ${target.name}`, tone: 'success' });
      if (res.data.sourceDeleted) onDeleted?.();
    } catch (err) {
      toast({ message: err instanceof Error ? err.message : 'Could not merge.', tone: 'error' });
    }
  };

  return (
    <div className="space-y-5">
      {mine.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {['MAX_WEIGHT', 'MAX_1RM', 'MAX_REPS'].map((t) => {
            const p = mine.find((x) => x.recordType === t);
            return (
              <div key={t} className="surface rounded-[18px] p-3">
                <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{PR_LABEL[t]}</p>
                <p className="mt-1 text-xl font-extrabold tabular-nums">
                  {p ? (t === 'MAX_REPS' ? Math.round(p.value) : displayWeight(p.value, units)) : '—'}
                  {p && <span className="ml-0.5 text-xs font-semibold text-gray-500">{t === 'MAX_REPS' ? 'reps' : u}</span>}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {trend.length >= 2 && (
        <section className="surface rounded-[20px] p-4">
          <h3 className="mb-3 text-sm font-semibold">Top set</h3>
          <TrendLine
            data={trend}
            color={color}
            format={(kg) => `${displayWeight(kg, units)}`}
            ariaLabel={`Top set weight in ${u} over the last ${trend.length} sessions`}
          />
        </section>
      )}

      <section className="space-y-1.5">
        <h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Sessions</h3>
        {hist.isLoading ? (
          <SkeletonList count={4} height={48} />
        ) : sessions.length === 0 ? (
          <p className="surface rounded-[20px] p-6 text-center text-sm text-gray-500 dark:text-gray-400">Not logged yet.</p>
        ) : (
          <div className="surface divide-y divide-black/5 overflow-hidden rounded-[20px] dark:divide-white/[0.06]">
            {sessions.map((s, i) => (
              <div key={`${s.date}-${i}`} className="flex items-baseline justify-between gap-3 px-4 py-3">
                <span className="shrink-0 text-sm text-gray-500 dark:text-gray-400">
                  {parseDateLocal(s.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
                <span className="text-right text-sm tabular-nums">
                  {s.working.length === 0
                    ? 'Warm-ups only'
                    : s.working
                        .map((x) => `${x.weightKg != null ? displayWeight(x.weightKg, units) : 'bw'}×${x.reps ?? '?'}`)
                        .join('  ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {owns && (
        <section className="space-y-2">
          <h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Your exercise</h3>
          <div className="surface divide-y divide-black/5 overflow-hidden rounded-[20px] dark:divide-white/[0.06]">
            {onEdit && (
              <button type="button" onClick={onEdit} className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
                <Pencil className="h-4 w-4 text-indigo-500" aria-hidden /> Edit
              </button>
            )}
            <button
              type="button"
              onClick={remove}
              disabled={hist.isLoading || sessions.length > 0}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] text-rose-600 hover:bg-black/[0.03] disabled:opacity-50 dark:text-rose-400 dark:hover:bg-white/[0.04]"
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Delete
            </button>
          </div>
          {sessions.length > 0 && (
            <p className="px-1 text-xs text-gray-500 dark:text-gray-400">
              Logged in {sessions.length === 20 ? '20+' : sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}, so it can&apos;t be
              deleted without losing that history. Merge it into another exercise instead.
            </p>
          )}
        </section>
      )}

      {sessions.length > 0 && (
        <button
          type="button"
          onClick={() => setMerging(true)}
          className="surface flex w-full items-center gap-3 rounded-[20px] px-4 py-3 text-left text-[15px] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
        >
          <GitMerge className="h-4 w-4 text-indigo-500" aria-hidden />
          <span className="min-w-0 flex-1">
            Merge into another exercise…
            <span className="block text-xs text-gray-500 dark:text-gray-400">For a duplicate — moves your history to the one you keep</span>
          </span>
        </button>
      )}

      <Sheet open={merging} onClose={() => setMerging(false)} title={`Merge ${e?.name ?? ''} into…`} detents={['full']}>
        {merging && (
          <ExerciseSearchForm
            placeholder="The exercise to keep…"
            onSelect={(picked) => void merge({ id: picked.id, name: picked.name })}
          />
        )}
      </Sheet>
    </div>
  );
}

/** Edit a custom exercise; a pushed step in the exercise sheet. */
export function ExerciseEdit({ exercise, onDone }: { exercise: Exercise; onDone: () => void }) {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const save = useMutation({
    mutationFn: (body: object) =>
      apiFetch<{ data: Exercise }>(`/exercises/${exercise.id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => {
      invalidateExercise(qc, exercise.id);
      toast({ message: 'Exercise saved', tone: 'success' });
      onDone();
    },
  });
  return (
    <ExerciseForm
      initial={exercise}
      submitLabel="Save"
      pendingLabel="Saving…"
      isPending={save.isPending}
      error={save.error}
      onSubmit={(v) => save.mutate(v)}
    />
  );
}

/** The edit step's state, shared by the sheet and the deep-link page. */
export function useExerciseEditStep() {
  const [editing, setEditing] = useState(false);
  return { editing, startEdit: () => setEditing(true), stopEdit: () => setEditing(false) };
}
