'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BarChart3, CalendarDays, Check, Clock, Copy as CopyIcon, Dumbbell, HeartPulse, MoreHorizontal, Route, Trash2 } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { SwipeRow, type SwipeAction } from '@/components/ui/SwipeRow';
import { apiFetch } from '@/lib/api-client';
import { copyWorkout } from '@/lib/start-workout';
import { setCountLabel } from '@/lib/units';
import { useUnits } from '@/lib/use-units';
import { useDeleteWorkout } from '@/lib/use-delete-workout';
import { addDays, formatDistance, formatDuration, parseDateLocal, todayString } from '@/lib/utils';
import { useFeedback } from '@/providers/FeedbackProvider';
import { WORKOUT_TYPE_COLORS, WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Workout } from '@fittrackr/shared';

const menuRow =
  'flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-[15px] font-medium hover:bg-black/5 dark:hover:bg-white/[0.06]';

function dateOnly(d: unknown) {
  return String(d).split('T')[0];
}

function niceDate(d: string) {
  return parseDateLocal(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * One workout in a list — Calendar day, Today's Recent, Recap sessions
 * (Round 2, C). Tap opens it; swipe left for Copy · Move · Delete; the •••
 * button is the tap equivalent of the swipe.
 *
 * Only a session still to be done can MOVE: a finished one is history and an
 * import is a recording. COPY works on finished ones ("do Monday again on
 * Thursday") but not on imports, which carry no plan.
 */
export function WorkoutRow({
  workout: w,
  onMoved,
  showDate = false,
}: {
  workout: Workout;
  /** Called with the new date after a move or copy, e.g. to follow it. */
  onMoved?: (date: string) => void;
  showDate?: boolean;
}) {
  const { units } = useUnits();
  const deleteWorkout = useDeleteWorkout();
  const [menu, setMenu] = useState(false);
  const [moving, setMoving] = useState<null | 'move' | 'copy'>(null);
  const name = w.name ?? WORKOUT_TYPE_LABELS[w.workoutType];
  const color = WORKOUT_TYPE_COLORS[w.workoutType] ?? '#6b7280';
  const imported = w.source === 'HEALTHKIT';
  const canMove = !w.completedAt && !imported;
  const canCopy = !imported;
  const setLabel = setCountLabel(w.sets as never, !!w.completedAt);
  const distance = formatDistance(w.distanceM, units);
  const duration = formatDuration(w.durationMin);

  const left: SwipeAction[] = [
    ...(canCopy ? [{ label: 'Copy', icon: <CopyIcon className="h-4 w-4" />, tone: 'neutral' as const, onClick: () => setMoving('copy') }] : []),
    ...(canMove ? [{ label: 'Move', icon: <CalendarDays className="h-4 w-4" />, tone: 'accent' as const, onClick: () => setMoving('move') }] : []),
    { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, tone: 'destructive' as const, onClick: () => deleteWorkout(w) },
  ];

  return (
    <>
      <SwipeRow left={left} className="rounded-2xl">
        <div className="relative flex items-stretch overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/[0.07]" style={{ background: 'var(--surface)' }}>
          <span aria-hidden className="w-1.5 shrink-0" style={{ backgroundColor: color }} />
          <Link href={`/workouts/${w.id}`} className="min-w-0 flex-1 px-3 py-2.5 pr-12">
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-semibold">{name}</p>
              {showDate && <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">{niceDate(dateOnly(w.logDate))}</span>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500 dark:text-gray-400">
              {imported && (
                <span className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400"><HeartPulse className="h-3 w-3" />Health</span>
              )}
              {setLabel && <span className="inline-flex items-center gap-1"><Dumbbell className="h-3 w-3" />{setLabel}</span>}
              {distance && <span className="inline-flex items-center gap-1"><Route className="h-3 w-3" />{distance}</span>}
              {duration && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{duration}</span>}
              {w.completedAt && (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400"><Check className="h-3 w-3" />Done</span>
              )}
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMenu(true)}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10"
            aria-label={`Options for ${name}`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      </SwipeRow>

      <Sheet open={menu} onClose={() => setMenu(false)} title={name} detents={['peek', 'half']}>
        <div className="space-y-1 pb-2">
          {w.completedAt && (
            <Link href={`/workouts/${w.id}/summary`} className={menuRow} onClick={() => setMenu(false)}>
              <BarChart3 className="h-4 w-4 text-gray-500" aria-hidden /> Summary
            </Link>
          )}
          {canMove && (
            <button type="button" className={menuRow} onClick={() => { setMenu(false); setMoving('move'); }}>
              <CalendarDays className="h-4 w-4 text-gray-500" aria-hidden /> Move to another day
            </button>
          )}
          {canCopy && (
            <button type="button" className={menuRow} onClick={() => { setMenu(false); setMoving('copy'); }}>
              <CopyIcon className="h-4 w-4 text-gray-500" aria-hidden /> Copy to another day
            </button>
          )}
          <button type="button" className={`${menuRow} text-rose-600 dark:text-alert`} onClick={() => { setMenu(false); deleteWorkout(w); }}>
            <Trash2 className="h-4 w-4" aria-hidden /> Delete
          </button>
        </div>
      </Sheet>

      {moving && (
        <MoveCopySheet
          workout={w}
          mode={moving}
          onClose={() => setMoving(null)}
          onDone={(d) => { setMoving(null); onMoved?.(d); }}
        />
      )}
    </>
  );
}

/** Move or copy one workout to another day. Copy is a plan: nothing ticked. */
export function MoveCopySheet({
  workout: w,
  mode,
  onClose,
  onDone,
}: {
  workout: Workout;
  mode: 'move' | 'copy';
  onClose: () => void;
  onDone: (date: string) => void;
}) {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const today = todayString();
  const current = dateOnly(w.logDate);
  const [date, setDate] = useState(mode === 'copy' ? addDays(current, 1) : current);
  const quick = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDays(today, 1) },
    { label: '−1 day', date: addDays(current, -1) },
    { label: '+1 day', date: addDays(current, 1) },
    { label: '+1 week', date: addDays(current, 7) },
  ];
  const run = useMutation({
    mutationFn: () =>
      mode === 'copy'
        ? copyWorkout(w.id, date)
        : apiFetch(`/workouts/${w.id}`, { method: 'PATCH', body: JSON.stringify({ logDate: date }) }),
    onSuccess: () => {
      for (const k of ['workouts', 'workouts-range', 'workout-volume']) void qc.invalidateQueries({ queryKey: [k] });
      toast({ message: `${mode === 'copy' ? 'Copied' : 'Moved'} to ${niceDate(date)}`, tone: 'success' });
      onDone(date);
    },
  });

  return (
    <Sheet
      open
      onClose={onClose}
      title={mode === 'copy' ? 'Copy to…' : 'Move to…'}
      description={w.name ?? WORKOUT_TYPE_LABELS[w.workoutType]}
      detents={['half']}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button
            className="flex-1"
            isLoading={run.isPending}
            disabled={!date || (mode === 'move' && date === current)}
            onClick={() => run.mutate()}
          >
            {mode === 'copy' ? 'Copy' : 'Move'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <div className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => setDate(q.date)}
              aria-pressed={date === q.date}
              className={date === q.date
                ? 'rounded-full bg-indigo-500 px-3 py-1.5 text-sm font-semibold text-white'
                : 'rounded-full bg-black/5 px-3 py-1.5 text-sm font-semibold dark:bg-white/[0.07]'}
            >
              {q.label}
            </button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="font-medium">{niceDate(date)}</span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)}
            className="rounded-full bg-black/5 px-3 py-1.5 text-sm dark:bg-white/[0.07]" />
        </label>
        {mode === 'copy' && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Copies the exercises, sets, loads and targets. Nothing is ticked — the copy is a plan.
          </p>
        )}
        {run.isError && <p className="text-sm text-rose-500">{(run.error as Error)?.message || `Could not ${mode} it.`}</p>}
      </div>
    </Sheet>
  );
}
