'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Sheet } from '@/components/ui/Sheet';
import { Spinner } from '@/components/ui/Spinner';
import { WorkoutRow } from '@/components/workout/WorkoutRow';
import { WorkoutTypeIcon } from '@/components/workout/WorkoutTypeIcon';
import { useStartSheet } from '@/components/start/StartSheet';
import { WORKOUT_TYPE_LABELS, WORKOUT_TYPE_COLORS } from '@fittrackr/shared';
import type { Workout, WorkoutType } from '@fittrackr/shared';
import { todayString, parseDateLocal, formatDate } from '@/lib/utils';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TYPES: WorkoutType[] = ['PUSH', 'PULL', 'LEGS', 'FULL_BODY', 'UPPER', 'LOWER', 'CARDIO', 'CUSTOM'];

function mondayIndex(date: Date) {
  return (date.getDay() + 6) % 7;
}

/**
 * The month (Round 2, E): a grid and nothing else. A day tap opens that day
 * in a half sheet — its workouts (tap to open, swipe left for Copy · Move ·
 * Delete) and "Add a workout". The quick-start grid, AI generate and Import
 * panels that used to sit under the month are gone: starting lives in the
 * Start sheet, which has all three.
 *
 * Swipe the grid left/right for the next/previous month.
 */
export default function CalendarView() {
  const router = useRouter();
  const { open: openStart } = useStartSheet();
  const today = todayString();
  const todayDate = parseDateLocal(today);

  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const first = new Date(todayDate.getFullYear(), todayDate.getMonth() + monthOffset, 1);
  const viewYear = first.getFullYear();
  const viewMonth = first.getMonth();
  // Whole Monday-first weeks, including the adjacent-month days that fill the
  // first and last rows. `new Date(y, m, 1 - pad + i)` rolls over month and
  // year boundaries on its own and is DST-safe. Do NOT "simplify" this to
  // adding 86400000ms: across a DST change that skips or repeats a day.
  const startPad = mondayIndex(first);
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const totalCells = Math.ceil((startPad + daysInMonth) / 7) * 7;
  const cells = Array.from({ length: totalCells }, (_, i) => {
    const d = new Date(viewYear, viewMonth, 1 - startPad + i);
    return { dateStr: formatDate(d), day: d.getDate(), inMonth: d.getMonth() === viewMonth };
  });
  // Fetch the whole visible GRID so the dimmed adjacent days show real dots.
  const firstDay = cells[0].dateStr;
  const lastDay = cells[cells.length - 1].dateStr;

  const { data, isLoading } = useQuery({
    queryKey: ['workouts', firstDay, lastDay],
    queryFn: () => apiFetch<{ data: Workout[] }>(`/workouts?from=${firstDay}&to=${lastDay}&limit=100`),
  });

  const byDate = new Map<string, Workout[]>();
  for (const w of data?.data ?? []) {
    const d = String(w.logDate).split('T')[0];
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d)!.push(w);
  }

  const monthLabel = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  // Unfinished first: on a day with three finished sessions the one still
  // waiting is the only actionable one.
  const dayWorkouts = selectedDate
    ? [...(byDate.get(selectedDate) ?? [])].sort((a, b) => (a.completedAt ? 1 : 0) - (b.completedAt ? 1 : 0))
    : [];
  const dayLabel = selectedDate
    ? parseDateLocal(selectedDate).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
    : '';

  function follow(date: string) {
    const t = parseDateLocal(date);
    setMonthOffset((t.getFullYear() - todayDate.getFullYear()) * 12 + (t.getMonth() - todayDate.getMonth()));
    setSelectedDate(date);
  }

  // Month swipe. Horizontal only, and only once the finger has clearly
  // chosen a direction, so a vertical page scroll is never hijacked.
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const [drag, setDrag] = useState(0);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (drag === 0 && Math.abs(dx) < 12) return;
    if (drag === 0 && Math.abs(dy) > Math.abs(dx)) {
      swipe.current = null;
      return;
    }
    setDrag(dx);
  };
  const onPointerEnd = () => {
    if (drag < -60) setMonthOffset((m) => m + 1);
    else if (drag > 60) setMonthOffset((m) => m - 1);
    swipe.current = null;
    setDrag(0);
  };

  return (
    <div className="space-y-4">
      <Card className="p-3">
        <div className="mb-3 flex items-center justify-between">
          <button aria-label="Previous month" type="button" onClick={() => setMonthOffset((m) => m - 1)}
            className="rounded-full p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setMonthOffset(0)} className="text-sm font-semibold" aria-label={`${monthLabel}. Back to this month`}>
            {monthLabel}
          </button>
          <button aria-label="Next month" type="button" onClick={() => setMonthOffset((m) => m + 1)}
            className="rounded-full p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="mb-1 grid grid-cols-7">
          {DAYS.map((d) => (
            <div key={d} className="py-1 text-center text-xs font-medium text-gray-500">{d}</div>
          ))}
        </div>
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : (
          <div
            data-no-pager
            className="grid grid-cols-7 gap-0.5"
            style={{ touchAction: 'pan-y', transform: drag ? `translateX(${drag * 0.4}px)` : undefined, transition: drag ? 'none' : 'transform 200ms ease' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
          >
            {cells.map(({ dateStr, day, inMonth }) => {
              const list = byDate.get(dateStr) ?? [];
              const isToday = dateStr === today;
              const isSelected = dateStr === selectedDate;
              // A hollow ring for a session not yet finished, so a planned
              // Thursday doesn't look like a Thursday that happened.
              const dots = list.length > 0 && (
                <div className="mt-1 flex flex-wrap justify-center gap-0.5 px-0.5">
                  {list.slice(0, 3).map((w) => {
                    const c = WORKOUT_TYPE_COLORS[w.workoutType] ?? '#6b7280';
                    return w.completedAt ? (
                      <div key={w.id} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: c }} />
                    ) : (
                      <div key={w.id} className="h-1.5 w-1.5 rounded-full border" style={{ borderColor: c, opacity: 0.75 }} />
                    );
                  })}
                </div>
              );
              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => { setAdding(false); setSelectedDate(dateStr); }}
                  aria-label={`${parseDateLocal(dateStr).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}: ${list.length ? `${list.length} workout${list.length === 1 ? '' : 's'}` : 'nothing'}`}
                  aria-current={isToday ? 'date' : undefined}
                  className={[
                    'relative flex h-12 flex-col items-center justify-start rounded-xl pt-1.5 transition-colors',
                    isSelected ? 'bg-indigo-500/20 ring-1 ring-indigo-400' : isToday ? 'bg-indigo-500 text-white' : 'hover:bg-black/5 dark:hover:bg-white/[0.06]',
                    !inMonth && !isToday ? 'opacity-35' : '',
                  ].join(' ')}
                >
                  <span className={`text-xs leading-none ${isToday ? 'font-bold' : ''}`}>{day}</span>
                  {dots}
                </button>
              );
            })}
          </div>
        )}
      </Card>
      <p className="text-center text-xs text-gray-500 dark:text-gray-400">Tap a day to see or plan it · swipe for other months</p>

      <Sheet
        open={selectedDate != null}
        onClose={() => setSelectedDate(null)}
        title={adding ? 'Add a workout' : dayLabel}
        description={adding ? dayLabel : selectedDate === today ? 'Today' : undefined}
        onBack={adding ? () => setAdding(false) : undefined}
        detents={['half', 'full']}
      >
        {adding && selectedDate ? (
          <div className="grid grid-cols-4 gap-2 pb-2">
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                // A preview of the latest real session of that type, placed
                // on this day. Nothing is saved until "Add" / "Start".
                onClick={() => router.push(`/workouts/new?type=${t}&date=${selectedDate}`)}
                className="flex flex-col items-center gap-1.5 rounded-2xl bg-black/[0.04] p-2.5 dark:bg-white/[0.05]"
              >
                <WorkoutTypeIcon type={t} className="h-5 w-5" style={{ color: WORKOUT_TYPE_COLORS[t] }} />
                <span className="text-center text-xs font-medium leading-tight">{WORKOUT_TYPE_LABELS[t]}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-2 pb-2">
            {dayWorkouts.length > 0 ? (
              dayWorkouts.map((w) => <WorkoutRow key={w.id} workout={w} onMoved={follow} />)
            ) : (
              <p className="py-4 text-center text-sm text-gray-500 dark:text-gray-400">
                {selectedDate && selectedDate > today ? 'Nothing planned.' : 'Nothing logged.'}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                if (selectedDate === today) {
                  setSelectedDate(null);
                  openStart();
                } else setAdding(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-black/15 py-3 text-sm font-semibold text-indigo-600 dark:border-white/15 dark:text-indigo-300"
            >
              <Plus className="h-4 w-4" /> {selectedDate === today ? 'Start a workout' : 'Add a workout'}
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
