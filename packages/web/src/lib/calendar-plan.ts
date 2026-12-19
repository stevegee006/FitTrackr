import type { Program, Workout, WorkoutType } from '@fittrackr/shared';
import { addDays, formatDate, parseDateLocal } from '@/lib/utils';
import type { ProgramDay } from '@/lib/program-schedule';

/**
 * The Schedule calendar's model (Round 4, L): what was planned and what was
 * logged on each day, in one place, so the Plan calendar, the agenda, the day
 * sheet and Today's calendar sheet cannot disagree about a day.
 *
 * Pure apart from the types; no fetching here.
 */

/**
 * The first day the program could have been trained: the chosen start date,
 * or — for programs made before start dates existed — the day it was
 * created. Days before it are blank, not "missed" (Round 3, I).
 */
export function programFirstDay(p: Pick<Program, 'startsOn' | 'createdAt'>): string {
  if (p.startsOn) return p.startsOn;
  return new Date(p.createdAt).toLocaleDateString('en-CA');
}

/** Short labels that fit a 1/7-width day cell (no "Uppe", "Lowe"). */
export const SHORT_TYPE: Record<string, string> = {
  PUSH: 'Push', PULL: 'Pull', LEGS: 'Legs', UPPER: 'Upper', LOWER: 'Lower',
  FULL_BODY: 'Full', CARDIO: 'Cardio', CUSTOM: 'Other',
};

export type CalendarFilter = 'all' | 'strength' | 'cardio' | 'logged';
export type LoggedKind = 'strength' | 'cardio' | 'none';

/**
 * What a logged row counts as on the calendar. Finished sessions carry the
 * server's `kind`; a session not yet done (written ahead, or started) has no
 * kind yet, so its type decides.
 */
export function loggedKind(w: Pick<Workout, 'kind' | 'completedAt' | 'workoutType'>): LoggedKind {
  if (w.completedAt && w.kind) return w.kind;
  return w.workoutType === 'CARDIO' ? 'cardio' : 'strength';
}

export type PlannedState = 'done' | 'missed' | 'today' | 'upcoming';

export interface PlannedSession {
  program: Program;
  /** The program's week number (1-based). */
  weekNumber: number;
  day: ProgramDay;
  date: string;
  state: PlannedState;
  /** A workout already written for it — started, or added ahead — still to finish. */
  pending?: Workout;
}

export interface CalendarDay {
  date: string;
  logged: Workout[];
  planned?: PlannedSession;
}

function dateOf(w: Pick<Workout, 'logDate'>) {
  return String(w.logDate).slice(0, 10);
}

function daysBetween(a: string, b: string) {
  // Local midnights: across a DST change the gap is 23 or 25 hours — round.
  return Math.round((parseDateLocal(b).getTime() - parseDateLocal(a).getTime()) / 86_400_000);
}

/** Monday of the week containing `date`. */
export function mondayOf(date: string): string {
  return addDays(date, -((parseDateLocal(date).getDay() + 6) % 7));
}

/** 1 = Monday … 7 = Sunday. */
export function dowOf(date: string): number {
  return ((parseDateLocal(date).getDay() + 6) % 7) + 1;
}

/** The program week a date falls in, or null outside the program. */
export function programWeekOf(program: Program, date: string): { weekNumber: number; week: Program['programData']['weeks'][number] } | null {
  if (!program.startDate) return null;
  if (date < programFirstDay(program)) return null;
  const weeks = program.programData?.weeks ?? [];
  const length = Math.max(1, program.durationWeeks || weeks.length || 1);
  const n = Math.floor(daysBetween(program.startDate, date) / 7) + 1;
  if (n < 1 || n > length) return null;
  const week = weeks.find((w) => w.weekNumber === n) ?? weeks[n - 1];
  if (!week) return null;
  return { weekNumber: week.weekNumber ?? n, week };
}

/** The calendar date of a program week's day. */
export function programDate(program: Program, weekNumber: number, dayOfWeek: number): string | null {
  if (!program.startDate) return null;
  // startDate is a Monday (derived on the server, #151).
  return addDays(mondayOf(program.startDate), (weekNumber - 1) * 7 + dayOfWeek - 1);
}

/** The planned session on a date, if the program has one there. */
export function plannedOn(program: Program, date: string): { weekNumber: number; day: ProgramDay } | null {
  const w = programWeekOf(program, date);
  if (!w) return null;
  const day = w.week.days.find((d) => d.dayOfWeek === dowOf(date));
  return day ? { weekNumber: w.weekNumber, day } : null;
}

/**
 * Every day from `from` to `to` (inclusive) with what was logged and what the
 * program planned. A planned day is DONE when a finished session is linked to
 * it, or — for sessions logged without the link — a finished session of the
 * same type is on that date (the rule Plan › Program has always used).
 */
export function buildCalendar(
  from: string,
  to: string,
  workouts: Workout[],
  program: Program | null,
  today: string,
): Map<string, CalendarDay> {
  const out = new Map<string, CalendarDay>();
  const byDate = new Map<string, Workout[]>();
  for (const w of workouts) {
    const d = dateOf(w);
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d)!.push(w);
  }
  const span = daysBetween(from, to);
  for (let i = 0; i <= span; i++) {
    const date = addDays(from, i);
    const logged = byDate.get(date) ?? [];
    const day: CalendarDay = { date, logged };
    const plan = program ? plannedOn(program, date) : null;
    if (program && plan) {
      const linked = (w: Workout) =>
        w.programId === program.id && w.programWeek === plan.weekNumber && w.programDay === plan.day.dayOfWeek;
      const sameDayType = (w: Workout) => dateOf(w) === date && w.workoutType === plan.day.workoutType;
      const done = workouts.some((w) => w.completedAt && (linked(w) || sameDayType(w)));
      const pending = done
        ? undefined
        : logged.find((w) => !w.completedAt && w.source !== 'HEALTHKIT' && (linked(w) || sameDayType(w)));
      day.planned = {
        program,
        weekNumber: plan.weekNumber,
        day: plan.day,
        date,
        pending,
        state: done ? 'done' : date === today ? 'today' : date < today ? 'missed' : 'upcoming',
      };
    }
    out.set(date, day);
  }
  return out;
}

/** Apply the filter: which logged rows show, and whether the planned one does. */
export function filterDay(day: CalendarDay, filter: CalendarFilter): { logged: Workout[]; planned?: PlannedSession } {
  const isCardioType = (t: WorkoutType) => t === 'CARDIO';
  switch (filter) {
    case 'logged':
      return { logged: day.logged };
    case 'strength':
      return {
        logged: day.logged.filter((w) => loggedKind(w) === 'strength'),
        planned: day.planned && !isCardioType(day.planned.day.workoutType) ? day.planned : undefined,
      };
    case 'cardio':
      return {
        logged: day.logged.filter((w) => loggedKind(w) === 'cardio'),
        planned: day.planned && isCardioType(day.planned.day.workoutType) ? day.planned : undefined,
      };
    default:
      return { logged: day.logged, planned: day.planned };
  }
}

/**
 * The cells of a period. Week: Monday–Sunday around `anchor`. Month: whole
 * Monday-first weeks covering `anchor`'s month, including the adjacent-month
 * days that fill the first and last rows. `new Date(y, m, 1 - pad + i)` rolls
 * over month and year on its own and is DST-safe — do NOT "simplify" to
 * adding 86 400 000 ms.
 */
export function periodCells(mode: 'week' | 'month', anchor: string): Array<{ date: string; day: number; inPeriod: boolean }> {
  if (mode === 'week') {
    const mon = mondayOf(anchor);
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(mon, i);
      return { date, day: parseDateLocal(date).getDate(), inPeriod: true };
    });
  }
  const a = parseDateLocal(anchor);
  const first = new Date(a.getFullYear(), a.getMonth(), 1);
  const pad = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
  const total = Math.ceil((pad + daysInMonth) / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const d = new Date(a.getFullYear(), a.getMonth(), 1 - pad + i);
    return { date: formatDate(d), day: d.getDate(), inPeriod: d.getMonth() === a.getMonth() };
  });
}

/** Move the anchor one period forward or back. */
export function shiftPeriod(mode: 'week' | 'month', anchor: string, delta: number): string {
  if (mode === 'week') return addDays(anchor, delta * 7);
  const a = parseDateLocal(anchor);
  return formatDate(new Date(a.getFullYear(), a.getMonth() + delta, 1));
}

/** "Dec 15 – 21" / "December 2026". */
export function periodLabel(mode: 'week' | 'month', anchor: string): string {
  if (mode === 'month') return parseDateLocal(anchor).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const mon = mondayOf(anchor);
  const sun = addDays(mon, 6);
  const a = parseDateLocal(mon);
  const b = parseDateLocal(sun);
  const left = a.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const right = a.getMonth() === b.getMonth() ? String(b.getDate()) : b.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${left} – ${right}`;
}

export function longDate(date: string): string {
  return parseDateLocal(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}
