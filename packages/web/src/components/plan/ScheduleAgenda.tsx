'use client';

import Link from 'next/link';
import { Check, ChevronRight, Play } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { WorkoutRow } from '@/components/workout/WorkoutRow';
import { useStartSheet } from '@/components/start/StartSheet';
import { PlannedCard } from '@/components/plan/ScheduleDaySheet';
import { KIND_DOT } from '@/components/plan/ScheduleGrid';
import { estimateMinutes } from '@/lib/program-schedule';
import { draftFromProgramDay } from '@/lib/workout-draft';
import { filterDay, loggedKind, longDate, SHORT_TYPE, type CalendarDay, type CalendarFilter } from '@/lib/calendar-plan';
import { useCalendarData } from '@/lib/use-calendar';
import { addDays, cn, parseDateLocal, todayString } from '@/lib/utils';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';

/**
 * Under the grid (Round 4, L.2): the selected day, or — by default — the
 * next 7 days of the program, with Start on today's row. With the Logged
 * filter it lists what was logged in the period on screen, newest first
 * (Today's "See all" lands here).
 */
export function ScheduleAgenda({
  selected,
  filter,
  period,
  onOpenDay,
  onClearSelection,
  onFollow,
}: {
  selected: string | null;
  filter: CalendarFilter;
  /** The grid's visible range, for the Logged list. */
  period: { from: string; to: string; label: string };
  onOpenDay: (date: string, step?: 'main' | 'move') => void;
  onClearSelection: () => void;
  onFollow?: (date: string) => void;
}) {
  if (selected) {
    return <SelectedDay date={selected} filter={filter} onOpenDay={onOpenDay} onClear={onClearSelection} onFollow={onFollow} />;
  }
  if (filter === 'logged') return <LoggedList period={period} onFollow={onFollow} />;
  return <NextSevenDays filter={filter} onOpenDay={onOpenDay} />;
}

function Heading({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between px-1">
      <h2 className="font-bold">{title}</h2>
      {action}
    </div>
  );
}

/** One day's sessions: the planned card and the logged rows. Also the body of Today's calendar sheet. */
export function SelectedDay({
  date,
  filter,
  onOpenDay,
  onClear,
  clearLabel,
  onFollow,
}: {
  date: string;
  filter: CalendarFilter;
  onOpenDay: (date: string, step?: 'main' | 'move') => void;
  onClear?: () => void;
  clearLabel?: string;
  onFollow?: (date: string) => void;
}) {
  const { days, isLoading } = useCalendarData(date, date);
  const day = days.get(date);
  const { logged, planned } = day ? filterDay(day, filter) : { logged: [], planned: undefined };
  return (
    <section>
      <Heading
        title={date === todayString() ? `Today · ${parseDateLocal(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : longDate(date)}
        action={
          onClear && (
            <button type="button" onClick={onClear} className="text-sm font-semibold text-indigo-600 dark:text-indigo-300">
              {clearLabel ?? (filter === 'logged' ? 'All logged' : 'Next 7 days')}
            </button>
          )
        }
      />
      {isLoading ? (
        <Skeleton className="h-16 rounded-2xl" />
      ) : (
        <div className="space-y-2">
          {planned && <PlannedCard p={planned} onMove={() => onOpenDay(date, 'move')} onViewPlan={() => onOpenDay(date)} />}
          {logged.map((w) => <WorkoutRow key={w.id} workout={w} onMoved={onFollow} />)}
          {!planned && logged.length === 0 && (
            <button
              type="button"
              onClick={() => onOpenDay(date)}
              className="w-full rounded-2xl px-3 py-4 text-center text-sm text-gray-500 dark:text-gray-400"
              style={{ background: 'var(--surface)' }}
            >
              {date < todayString() ? 'Nothing logged' : 'Nothing planned'} · <span className="font-semibold text-indigo-600 dark:text-indigo-300">Add</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function LoggedList({ period, onFollow }: { period: { from: string; to: string; label: string }; onFollow?: (date: string) => void }) {
  const { days, isLoading } = useCalendarData(period.from, period.to);
  const all = [...days.values()]
    .flatMap((d) => d.logged)
    .sort((a, b) => String(b.logDate).localeCompare(String(a.logDate)));
  return (
    <section>
      <Heading title={`Logged · ${period.label}`} action={<span className="text-sm text-gray-500 dark:text-gray-400">{isLoading ? '' : all.length}</span>} />
      {isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}</div>
      ) : all.length === 0 ? (
        <p className="rounded-2xl px-3 py-4 text-center text-sm text-gray-500 dark:text-gray-400" style={{ background: 'var(--surface)' }}>
          Nothing logged in this period.
        </p>
      ) : (
        <div className="space-y-2">
          {all.map((w) => <WorkoutRow key={w.id} workout={w} showDate onMoved={onFollow} />)}
        </div>
      )}
    </section>
  );
}

function NextSevenDays({ filter, onOpenDay }: { filter: CalendarFilter; onOpenDay: (date: string) => void }) {
  const today = todayString();
  const { days, program, isLoading } = useCalendarData(today, addDays(today, 6));
  const rows = [...days.values()];
  return (
    <section>
      <Heading title="Next 7 days" action={program ? <span className="truncate pl-3 text-sm text-gray-500 dark:text-gray-400">{program.name}</span> : undefined} />
      {isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-2xl" />)}</div>
      ) : (
        <>
          <ol className="overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/[0.07]" style={{ background: 'var(--surface)' }}>
            {rows.map((d, i) => (
              <AgendaRow key={d.date} day={d} filter={filter} first={i === 0} onOpen={() => onOpenDay(d.date)} />
            ))}
          </ol>
          {!program && (
            <p className="mt-2 px-1 text-sm text-gray-500 dark:text-gray-400">
              No program running.{' '}
              <Link href="/plan/program" className="font-semibold text-indigo-600 dark:text-indigo-300">Build one</Link> and its sessions show up here.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function AgendaRow({ day, filter, first, onOpen }: { day: CalendarDay; filter: CalendarFilter; first: boolean; onOpen: () => void }) {
  const { open: openStart, openPreview } = useStartSheet();
  const today = todayString();
  const isToday = day.date === today;
  const { logged, planned } = filterDay(day, filter);
  const d = parseDateLocal(day.date);
  const done = logged.filter((w) => w.completedAt);

  let title: string;
  let sub: string | null = null;
  if (planned) {
    title = planned.day.focus || WORKOUT_TYPE_LABELS[planned.day.workoutType];
    sub = `${SHORT_TYPE[planned.day.workoutType]} · ${planned.day.exercises.length} exercises · ~${estimateMinutes(planned.day)} min`;
  } else if (logged.length) {
    title = logged[0].name ?? WORKOUT_TYPE_LABELS[logged[0].workoutType];
    sub = logged.length > 1 ? `+ ${logged.length - 1} more` : null;
  } else {
    title = 'Rest';
  }

  // Start on today's row: the planned session (through the preview), a
  // session already written for today, or — no plan — the Start sheet.
  let start: React.ReactNode = null;
  if (isToday) {
    if (planned?.state === 'done' || (!planned && done.length > 0)) {
      start = <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-done"><Check className="h-3.5 w-3.5" /> Done</span>;
    } else if (planned?.pending) {
      start = (
        <Link href={`/workouts/${planned.pending.id}?start=1`}>
          <Button size="sm"><Play className="h-3.5 w-3.5 fill-current" /> Start</Button>
        </Link>
      );
    } else if (planned) {
      start = (
        <Button size="sm" onClick={() => openPreview(draftFromProgramDay(planned.program, planned.weekNumber, planned.day, today))}>
          <Play className="h-3.5 w-3.5 fill-current" /> Start
        </Button>
      );
    } else {
      start = <Button size="sm" variant="secondary" onClick={openStart}><Play className="h-3.5 w-3.5 fill-current" /> Start</Button>;
    }
  }

  return (
    <li className={cn('flex items-center gap-3 px-3 py-2.5', !first && 'border-t border-black/[0.05] dark:border-white/[0.06]', isToday && 'bg-indigo-500/[0.07]')}>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className={cn('flex w-10 shrink-0 flex-col items-center rounded-xl py-1', isToday && 'ring-2 ring-indigo-500')}>
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isToday ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
          <span className="text-sm font-bold leading-tight">{d.getDate()}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('flex items-center gap-1.5 truncate text-sm font-semibold', !planned && !logged.length && 'font-normal text-gray-500 dark:text-gray-400')}>
            {logged.slice(0, 3).map((w) => <span key={w.id} className={cn('h-1.5 w-1.5 shrink-0 rounded-full', KIND_DOT[loggedKind(w)])} />)}
            <span className="truncate">{title}</span>
          </span>
          {sub && <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{sub}</span>}
        </span>
        {!isToday && <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />}
      </button>
      {start}
    </li>
  );
}
