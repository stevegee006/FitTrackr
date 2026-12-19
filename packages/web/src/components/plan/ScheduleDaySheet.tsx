'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRightLeft, Check, ChevronRight, ListChecks, Play, Plus } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { WorkoutRow } from '@/components/workout/WorkoutRow';
import { WorkoutTypeIcon } from '@/components/workout/WorkoutTypeIcon';
import { useStartSheet } from '@/components/start/StartSheet';
import { ProgramDaySheet } from '@/components/plan/ProgramDaySheet';
import { estimateMinutes } from '@/lib/program-schedule';
import { draftFromProgramDay } from '@/lib/workout-draft';
import { longDate, SHORT_TYPE, type CalendarDay, type PlannedSession } from '@/lib/calendar-plan';
import { canMoveTo, isMovable, useCalendarData, useMovePlanned } from '@/lib/use-calendar';
import { addDays, cn, parseDateLocal, todayString } from '@/lib/utils';
import { WORKOUT_TYPE_COLORS, WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { WorkoutType } from '@fittrackr/shared';

const TYPES: WorkoutType[] = ['PUSH', 'PULL', 'LEGS', 'FULL_BODY', 'UPPER', 'LOWER', 'CARDIO', 'CUSTOM'];

const STATE_TEXT = { done: 'Done', missed: 'Missed', today: 'Today', upcoming: 'Planned' } as const;
const STATE_CLS = {
  done: 'bg-emerald-500/15 text-emerald-700 dark:text-done',
  missed: 'bg-rose-500/10 text-rose-600 dark:text-rose-300',
  today: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  upcoming: 'bg-black/5 text-gray-600 dark:bg-white/[0.07] dark:text-gray-300',
} as const;

/**
 * The program's session on a day, with what you can do with it: Start
 * (today), Log it (a missed day — added on that date), Preview (a later day),
 * Move to…, and View plan (the program day sheet: swap, edit).
 */
export function PlannedCard({
  p,
  onMove,
  onViewPlan,
  onStarted,
}: {
  p: PlannedSession;
  onMove?: () => void;
  onViewPlan?: () => void;
  /** Called before a start / preview opens, e.g. to close the sheet it sits in. */
  onStarted?: () => void;
}) {
  const { openPreview } = useStartSheet();
  const color = WORKOUT_TYPE_COLORS[p.day.workoutType];
  const n = p.day.exercises.length;
  const preview = () => {
    onStarted?.();
    openPreview(draftFromProgramDay(p.program, p.weekNumber, p.day, p.date));
  };
  const week = p.program.programData.weeks.find((w) => w.weekNumber === p.weekNumber);

  return (
    <div className="rounded-2xl border border-dashed border-indigo-400/60 p-3 dark:border-indigo-300/40">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: `${color}22` }}>
          <WorkoutTypeIcon type={p.day.workoutType} className="h-4 w-4" style={{ color }} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-semibold">{p.day.focus || WORKOUT_TYPE_LABELS[p.day.workoutType]}</p>
            <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold', STATE_CLS[p.state])}>
              {p.pending ? 'Added' : STATE_TEXT[p.state]}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {SHORT_TYPE[p.day.workoutType]} · Week {p.weekNumber}{week?.isDeload ? ' · Deload' : ''} · {n} {n === 1 ? 'exercise' : 'exercises'} · ~{estimateMinutes(p.day)} min
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {p.state !== 'done' && (
          p.pending ? (
            <Link href={`/workouts/${p.pending.id}${p.state === 'today' ? '?start=1' : ''}`} onClick={onStarted} className="flex-1">
              <Button size="sm" className="w-full"><Play className="h-3.5 w-3.5 fill-current" /> {p.state === 'today' ? 'Start' : 'Open'}</Button>
            </Link>
          ) : (
            <Button size="sm" className="flex-1 whitespace-nowrap" onClick={preview}>
              {p.state === 'missed' ? <><ListChecks className="h-3.5 w-3.5" /> Log it</> : <><Play className="h-3.5 w-3.5 fill-current" /> {p.state === 'today' ? 'Start' : 'Preview'}</>}
            </Button>
          )
        )}
        {onMove && isMovable(p) && (
          <Button size="sm" variant="secondary" className="flex-1 whitespace-nowrap" onClick={onMove}>
            Move to…
          </Button>
        )}
        {onViewPlan && (
          <Button size="sm" variant="secondary" className="flex-1 whitespace-nowrap" onClick={onViewPlan}>
            {p.state === 'done' ? <Check className="h-3.5 w-3.5" /> : null} View plan
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * One day of the Schedule (Round 4, L.2), in a sheet: the planned session,
 * what was logged (swipe a row for Copy · Move · Delete), and Start (today) /
 * Log past workout / Plan a workout. "Move to…" re-plans the program's
 * session on another day, with Undo.
 */
export function ScheduleDaySheet({
  day,
  startAt = 'main',
  onClose,
  onFollow,
}: {
  day: CalendarDay | null;
  /** Open straight on "Move to…" (the agenda's button). */
  startAt?: 'main' | 'move';
  onClose: () => void;
  /** After a move or a copy: the date the session went to. */
  onFollow?: (date: string) => void;
}) {
  const router = useRouter();
  const { open: openStart } = useStartSheet();
  const [step, setStep] = useState<'main' | 'add' | 'move'>('main');
  const [viewPlan, setViewPlan] = useState(false);
  const today = todayString();
  const openDate = day?.date ?? null;
  useEffect(() => {
    if (openDate) setStep(startAt);
  }, [openDate, startAt]);

  const close = () => {
    setStep('main');
    setViewPlan(false);
    onClose();
  };

  const date = day?.date ?? today;
  const planned = day?.planned;
  // Unfinished first: on a day with three finished sessions the one still
  // waiting is the only actionable one.
  const logged = [...(day?.logged ?? [])].sort((a, b) => (a.completedAt ? 1 : 0) - (b.completedAt ? 1 : 0));
  const isPast = date < today;
  const isToday = date === today;

  return (
    <>
      <Sheet
        open={day != null}
        onClose={close}
        title={step === 'add' ? (isPast ? 'Log past workout' : 'Plan a workout') : step === 'move' ? 'Move to…' : longDate(date)}
        description={step === 'main' ? (isToday ? 'Today' : undefined) : step === 'move' && planned ? `${SHORT_TYPE[planned.day.workoutType]} · ${longDate(date)}` : longDate(date)}
        onBack={step !== 'main' ? () => setStep('main') : undefined}
        detents={['fit', 'full']}
      >
        {step === 'add' ? (
          <div className="grid grid-cols-4 gap-2 pb-2">
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                // A preview of the latest real session of that type, placed
                // on this day. Nothing is saved until "Add" / "Start".
                onClick={() => router.push(`/workouts/new?type=${t}&date=${date}`)}
                className="flex flex-col items-center gap-1.5 rounded-2xl bg-black/[0.04] p-2.5 dark:bg-white/[0.05]"
              >
                <WorkoutTypeIcon type={t} className="h-5 w-5" style={{ color: WORKOUT_TYPE_COLORS[t] }} />
                <span className="text-center text-xs font-medium leading-tight">{WORKOUT_TYPE_LABELS[t]}</span>
              </button>
            ))}
          </div>
        ) : step === 'move' && planned ? (
          <MovePicker
            p={planned}
            onPicked={(to) => {
              close();
              onFollow?.(to);
            }}
          />
        ) : (
          <div className="space-y-2 pb-2">
            {planned && (
              <PlannedCard
                p={planned}
                onMove={() => setStep('move')}
                onViewPlan={() => setViewPlan(true)}
                onStarted={close}
              />
            )}
            {logged.map((w) => <WorkoutRow key={w.id} workout={w} onMoved={onFollow} />)}
            {!planned && logged.length === 0 && (
              <p className="py-3 text-center text-sm text-gray-500 dark:text-gray-400">
                {isPast ? 'Nothing logged.' : 'Nothing planned.'}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                if (isToday) {
                  close();
                  openStart();
                } else setStep('add');
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-black/15 py-3 text-sm font-semibold text-indigo-600 dark:border-white/15 dark:text-indigo-300"
            >
              <Plus className="h-4 w-4" />
              {isToday ? (planned && planned.state !== 'done' ? 'Start something else' : 'Start a workout') : isPast ? 'Log past workout' : 'Plan a workout'}
            </button>
          </div>
        )}
      </Sheet>
      {viewPlan && planned && (
        <ProgramDaySheet
          program={planned.program}
          weekNumber={planned.weekNumber}
          dayOfWeek={planned.day.dayOfWeek}
          date={planned.date}
          onClose={() => setViewPlan(false)}
        />
      )}
    </>
  );
}

/** The next three weeks of the program, from today: tap a day to move the session there. */
function MovePicker({ p, onPicked }: { p: PlannedSession; onPicked: (date: string) => void }) {
  const today = todayString();
  const to = addDays(today, 20);
  const { days, isLoading } = useCalendarData(today, to);
  const move = useMovePlanned();
  const [busy, setBusy] = useState(false);

  const options = [...days.values()].filter((d) => canMoveTo(p, d.date, d));

  if (isLoading) return <p className="py-6 text-center text-sm text-gray-500">Loading…</p>;
  if (options.length === 0) {
    return <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">No days left in this program to move it to.</p>;
  }
  return (
    <ul className="space-y-1.5 pb-2" aria-busy={busy}>
      {options.map((d) => {
        const other = d.planned;
        return (
          <li key={d.date}>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const res = await move(p, d.date);
                setBusy(false);
                if (res) onPicked(d.date);
              }}
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left disabled:opacity-50"
              style={{ background: 'var(--surface)' }}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  {d.date === today ? 'Today' : d.date === addDays(today, 1) ? 'Tomorrow' : parseDateLocal(d.date).toLocaleDateString('en-US', { weekday: 'long' })}
                  <span className="ml-1.5 font-normal text-gray-500 dark:text-gray-400">
                    {parseDateLocal(d.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                </span>
                <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                  {other ? `${SHORT_TYPE[other.day.workoutType]} is planned — they swap` : 'Rest day'}
                </span>
              </span>
              {other ? <ArrowRightLeft className="h-4 w-4 shrink-0 text-gray-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
