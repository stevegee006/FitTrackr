'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { CalendarLegend, ScheduleGrid } from '@/components/plan/ScheduleGrid';
import { SelectedDay } from '@/components/plan/ScheduleAgenda';
import { ScheduleDaySheet } from '@/components/plan/ScheduleDaySheet';
import { ModeToggle, type CalendarMode } from '@/components/plan/CalendarView';
import { periodCells, periodLabel, shiftPeriod } from '@/lib/calendar-plan';
import { useCalendarData, useMovePlanned } from '@/lib/use-calendar';
import { todayString } from '@/lib/utils';

/**
 * The calendar, one tap from Today (Round 4, L.1): the week strip opens this
 * sheet at half height on the strip's week; drag it up (or tap Month) for the
 * month. Under the grid, the selected day (today to begin with) — its
 * planned session with Start, what was logged, Move to… — and a link to the
 * full Schedule in Plan.
 *
 * The period follows the sheet's height: `half` is the week, `full` the
 * month. The Sheet reports its detent only as `data-detent` on its panel, so
 * the body watches that attribute; the toggle moves the sheet through
 * `initial`, which a Sheet honours on change.
 */
export function CalendarSheet({ open, anchor: initialAnchor, onClose }: { open: boolean; anchor: string; onClose: () => void }) {
  const [want, setWant] = useState<'half' | 'full'>('half');
  // Every open starts at the week.
  useEffect(() => {
    if (open) setWant('half');
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title="Schedule" detents={['half', 'full']} initial={want}>
      {open && <CalendarSheetBody anchor0={initialAnchor} mode={want === 'full' ? 'month' : 'week'} onDetent={setWant} onNavigate={onClose} />}
    </Sheet>
  );
}

function CalendarSheetBody({
  anchor0,
  mode,
  onDetent,
  onNavigate,
}: {
  anchor0: string;
  mode: CalendarMode;
  onDetent: (d: 'half' | 'full') => void;
  onNavigate: () => void;
}) {
  const today = todayString();
  const ref = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState(anchor0);
  const [selected, setSelected] = useState<string>(() => {
    // Today when the strip's week is this week; else that week's Monday.
    const cells = periodCells('week', anchor0);
    return cells.some((c) => c.date === today) ? today : cells[0].date;
  });
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [openStep, setOpenStep] = useState<'main' | 'move'>('main');

  // Mirror the sheet's height into the period: dragged up → month.
  useEffect(() => {
    const panel = ref.current?.closest<HTMLElement>('[data-sheet-panel]');
    if (!panel) return;
    const read = () => {
      const d = panel.dataset.detent;
      if (d === 'half' || d === 'full') onDetent(d);
    };
    const mo = new MutationObserver(read);
    mo.observe(panel, { attributes: true, attributeFilter: ['data-detent'] });
    return () => mo.disconnect();
  }, [onDetent]);

  const cells = periodCells(mode, anchor);
  const { days, isLoading } = useCalendarData(cells[0].date, cells[cells.length - 1].date);
  const sheetData = useCalendarData(openDate ?? today, openDate ?? today);
  const move = useMovePlanned();

  const openDay = (date: string, step: 'main' | 'move' = 'main') => {
    setSelected(date);
    setOpenStep(step);
    setOpenDate(date);
  };
  const follow = (date: string) => {
    setAnchor(date);
    setSelected(date);
  };

  return (
    <div ref={ref} className="space-y-3 pb-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center">
          <button aria-label={`Previous ${mode}`} type="button" onClick={() => setAnchor((a) => shiftPeriod(mode, a, -1))}
            className="rounded-full p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <p className="min-w-[7.5rem] text-center text-sm font-semibold" aria-live="polite">{periodLabel(mode, anchor)}</p>
          <button aria-label={`Next ${mode}`} type="button" onClick={() => setAnchor((a) => shiftPeriod(mode, a, 1))}
            className="rounded-full p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <ModeToggle mode={mode} onChange={(m) => { setAnchor(selected); onDetent(m === 'month' ? 'full' : 'half'); }} />
      </div>

      <div>
        <ScheduleGrid
          mode={mode}
          anchor={anchor}
          days={days}
          filter="all"
          today={today}
          selected={selected}
          loading={isLoading}
          // In the sheet, a tap shows the day below the grid; its actions
          // open the day sheet on top.
          onSelect={setSelected}
          onShift={(delta) => setAnchor((a) => shiftPeriod(mode, a, delta))}
          onMove={(p, d) => { void move(p, d).then((res) => res && follow(d)); }}
        />
        <CalendarLegend />
      </div>

      <SelectedDay date={selected} filter="all" onOpenDay={openDay} onFollow={follow} />

      <Link href="/plan" onClick={onNavigate} className="flex items-center justify-center gap-1 py-2 text-sm font-semibold text-indigo-600 dark:text-indigo-300">
        Open Schedule <ChevronRight className="h-4 w-4" />
      </Link>

      <ScheduleDaySheet
        day={openDate ? days.get(openDate) ?? sheetData.days.get(openDate) ?? { date: openDate, logged: [] } : null}
        startAt={openStep}
        onClose={() => setOpenDate(null)}
        onFollow={follow}
      />
    </div>
  );
}
