'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { CalendarLegend, ScheduleGrid } from '@/components/plan/ScheduleGrid';
import { ScheduleAgenda } from '@/components/plan/ScheduleAgenda';
import { ScheduleDaySheet } from '@/components/plan/ScheduleDaySheet';
import { periodCells, periodLabel, shiftPeriod, type CalendarFilter } from '@/lib/calendar-plan';
import { useCalendarData, useMovePlanned } from '@/lib/use-calendar';
import { cn, todayString } from '@/lib/utils';

const FILTERS: Array<{ value: CalendarFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'strength', label: 'Strength' },
  { value: 'cardio', label: 'Cardio' },
  { value: 'logged', label: 'Logged' },
];

export type CalendarMode = 'week' | 'month';

/** Week · Month, a small pill toggle. */
export function ModeToggle({ mode, onChange }: { mode: CalendarMode; onChange: (m: CalendarMode) => void }) {
  return (
    <div role="tablist" aria-label="Calendar period" className="glass flex gap-1 rounded-full p-1">
      {(['week', 'month'] as const).map((m) => (
        <button
          key={m}
          role="tab"
          type="button"
          aria-selected={mode === m}
          onClick={() => onChange(m)}
          className={cn(
            'rounded-full px-3.5 py-1 text-sm font-semibold transition-colors',
            mode === m ? 'bg-white text-gray-900 shadow-sm dark:bg-white/15 dark:text-white' : 'text-gray-500 dark:text-gray-400',
          )}
        >
          {m === 'week' ? 'Week' : 'Month'}
        </button>
      ))}
    </div>
  );
}

/**
 * Plan › Schedule (Round 4, L) — Plan's default view.
 *
 * Planned and logged together: the active program's sessions as outlined
 * chips ("Push"), logged sessions as dots coloured by kind, today ringed,
 * missed planned days dimmed with a ×; a legend, a filter (All · Strength ·
 * Cardio · Logged — Today's "See all" opens Logged via `?show=logged`), and a
 * Week / Month toggle. Swipe the grid for the next / previous period; hold a
 * planned chip to drag it to another day. Under the grid, the agenda: the
 * next 7 days of the program with Start on today, or the selected day.
 *
 * A day tap selects the day (the agenda follows) and opens its sheet.
 */
export default function CalendarView() {
  const params = useSearchParams();
  const today = todayString();
  const [mode, setMode] = useState<CalendarMode>('month');
  const [anchor, setAnchor] = useState(today);
  const [filter, setFilterState] = useState<CalendarFilter>(params.get('show') === 'logged' ? 'logged' : 'all');
  const [selected, setSelected] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [openStep, setOpenStep] = useState<'main' | 'move'>('main');

  const cells = periodCells(mode, anchor);
  const from = cells[0].date;
  const to = cells[cells.length - 1].date;
  const { days, isLoading } = useCalendarData(from, to);
  // The open day may lie outside the grid (an agenda row in next month).
  const sheetData = useCalendarData(openDate ?? today, openDate ?? today);
  const move = useMovePlanned();

  const setFilter = (f: CalendarFilter) => {
    setFilterState(f);
    // Keep the URL honest without a navigation (a shared link opens the same view).
    const url = new URL(window.location.href);
    if (f === 'logged') url.searchParams.set('show', 'logged');
    else url.searchParams.delete('show');
    window.history.replaceState(window.history.state, '', url);
  };

  const openDay = (date: string, step: 'main' | 'move' = 'main') => {
    setSelected(date);
    setOpenStep(step);
    setOpenDate(date);
  };

  /** After a move or copy, the calendar follows the session to its new day. */
  const follow = (date: string) => {
    setAnchor(date);
    setSelected(date);
  };

  const label = periodLabel(mode, anchor);
  const atHome = cells.some((c) => c.date === today && c.inPeriod);
  const openDay_ = openDate ? days.get(openDate) ?? sheetData.days.get(openDate) ?? { date: openDate, logged: [] } : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <ModeToggle mode={mode} onChange={(m) => { setMode(m); setAnchor(selected ?? today); }} />
        {!atHome && (
          <button type="button" onClick={() => setAnchor(today)} className="glass rounded-full px-3.5 py-1.5 text-sm font-semibold">
            Today
          </button>
        )}
      </div>

      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <button aria-label={`Previous ${mode}`} type="button" onClick={() => setAnchor((a) => shiftPeriod(mode, a, -1))}
            className="rounded-full p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <p className="text-sm font-semibold" aria-live="polite">{label}</p>
          <button aria-label={`Next ${mode}`} type="button" onClick={() => setAnchor((a) => shiftPeriod(mode, a, 1))}
            className="rounded-full p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <ScheduleGrid
          mode={mode}
          anchor={anchor}
          days={days}
          filter={filter}
          today={today}
          selected={selected}
          loading={isLoading}
          onSelect={(d) => openDay(d)}
          onShift={(delta) => setAnchor((a) => shiftPeriod(mode, a, delta))}
          onMove={(p, d) => { void move(p, d).then((res) => res && follow(d)); }}
        />
        <CalendarLegend />
      </Card>

      <div role="radiogroup" aria-label="Show" className="flex gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="radio"
            aria-checked={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={cn(
              'rounded-full px-3 py-1.5 text-sm font-semibold transition-colors',
              filter === f.value ? 'bg-indigo-500 text-white' : 'bg-black/5 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <ScheduleAgenda
        selected={selected}
        filter={filter}
        period={{ from, to, label }}
        onOpenDay={openDay}
        onClearSelection={() => setSelected(null)}
        onFollow={follow}
      />

      <p className="text-center text-xs text-gray-500 dark:text-gray-400">Swipe the calendar for other {mode === 'week' ? 'weeks' : 'months'} · hold a planned session to move it</p>

      <ScheduleDaySheet day={openDay_} startAt={openStep} onClose={() => setOpenDate(null)} onFollow={follow} />
    </div>
  );
}
