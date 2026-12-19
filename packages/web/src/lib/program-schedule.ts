import type { Program, ProgramData } from '@fittrackr/shared';
import { parseDateLocal, todayString } from '@/lib/utils';

export type ProgramStatus = 'upcoming' | 'active' | 'completed';
export type ProgramDay = ProgramData['weeks'][number]['days'][number];
export type ProgramWeek = ProgramData['weeks'][number];

export interface ProgramSchedule {
  status: ProgramStatus;
  /** 1-based, clamped to the program's length. */
  currentWeek: number;
  week: ProgramWeek | undefined;
  /** Today's session in the current week, if the plan has one. */
  today: ProgramDay | undefined;
  /** 1 = Monday … 7 = Sunday, in the athlete's local calendar. */
  todayDow: number;
}

/**
 * Where an athlete is in a program, from its dates and their local today.
 *
 * The status comes from the calendar, not the `isActive` flag: a program can
 * be the selected one (isActive) and still be over. That is exactly the bug
 * the audit found — an 8-week block that ended in November still read
 * "Active" in December, and the program view opened on week 1.
 */
export function programSchedule(program: Program, today: string = todayString()): ProgramSchedule {
  const weeks = program.programData?.weeks ?? [];
  const t = parseDateLocal(today);
  const todayDow = ((t.getDay() + 6) % 7) + 1;
  if (!program.startDate) {
    // An API build that predates the dates: behave as before — week 1, active.
    const week = weeks[0];
    return { status: 'active', currentWeek: 1, week, today: week?.days.find((d) => d.dayOfWeek === todayDow), todayDow };
  }
  const start = parseDateLocal(program.startDate);
  // Both are local midnights, so across a DST change the gap is 23 or 25
  // hours: round, never floor (floor put the Monday after spring-forward in
  // the previous week).
  const daysIn = Math.round((t.getTime() - start.getTime()) / 86_400_000);
  const length = Math.max(1, program.durationWeeks || weeks.length || 1);

  let status: ProgramStatus = 'active';
  if (daysIn < 0) status = 'upcoming';
  else if (daysIn >= length * 7) status = 'completed';

  const currentWeek = Math.min(length, Math.max(1, Math.floor(daysIn / 7) + 1));
  const week = weeks.find((w) => w.weekNumber === currentWeek) ?? weeks[currentWeek - 1];
  const todaysDay = status === 'active' ? week?.days.find((d) => d.dayOfWeek === todayDow) : undefined;
  return { status, currentWeek, week, today: todaysDay, todayDow };
}

/** "~55 min" from the plan — sets × ~2.5 min each, rounded to 5. */
export function estimateMinutes(day: ProgramDay): number {
  const sets = day.exercises.reduce((n, e) => n + (e.sets || 0), 0);
  return Math.max(15, Math.round((sets * 2.5) / 5) * 5);
}
