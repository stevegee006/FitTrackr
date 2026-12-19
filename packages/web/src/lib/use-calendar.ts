'use client';

import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { useProgramEdit } from '@/lib/use-program-edit';
import {
  buildCalendar,
  dowOf,
  plannedOn,
  programWeekOf,
  SHORT_TYPE,
  type CalendarDay,
  type PlannedSession,
} from '@/lib/calendar-plan';
import { parseDateLocal, todayString } from '@/lib/utils';
import type { Program, Workout } from '@fittrackr/shared';

/**
 * Logged sessions and the active program's plan for `from`–`to`, as one map
 * of days (Round 4, L). Keyed under 'workouts' and 'program-active', so a
 * delete-with-Undo, a move or a program edit anywhere lands here too.
 */
export function useCalendarData(from: string, to: string) {
  const today = todayString();
  const workouts = useQuery({
    queryKey: ['workouts', from, to],
    queryFn: () => apiFetch<{ data: Workout[] }>(`/workouts?from=${from}&to=${to}&limit=100`),
  });
  const program = useQuery({
    queryKey: ['program-active'],
    queryFn: () => apiFetch<{ data: Program | null }>('/programs/active'),
  });
  const p = program.data?.data ?? null;
  const days = useMemo(
    () => buildCalendar(from, to, workouts.data?.data ?? [], p, today),
    [from, to, workouts.data, p, today],
  );
  return { days, program: p, isLoading: workouts.isLoading || program.isLoading };
}

/** Can this planned session be moved to `date`? Only into the program, from today on, and never onto a day already done. */
export function canMoveTo(p: PlannedSession, date: string, target?: CalendarDay): boolean {
  if (date === p.date || date < todayString()) return false;
  if (!programWeekOf(p.program, date)) return false;
  if (target?.planned && (target.planned.state === 'done' || target.planned.pending)) return false;
  return true;
}

/** A session that is still only a plan can move; one done, or already written as a workout, cannot. */
export function isMovable(p: PlannedSession | undefined): p is PlannedSession {
  return !!p && p.state !== 'done' && !p.pending;
}

function short(date: string) {
  return parseDateLocal(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * Move a planned session to another date: the `moveDay` program edit, shown
 * at once (the cached program is rewritten before the request) and undone by
 * snapshot through `useProgramEdit` (#159). A day that already has a session
 * swaps with it.
 */
export function useMovePlanned() {
  const qc = useQueryClient();
  const edit = useProgramEdit();
  return useCallback(
    async (p: PlannedSession, to: string) => {
      const target = programWeekOf(p.program, to);
      if (!target) return null;
      const other = plannedOn(p.program, to);
      const op = {
        op: 'moveDay' as const,
        from: { week: p.weekNumber, dayOfWeek: p.day.dayOfWeek },
        to: { week: target.weekNumber, dayOfWeek: dowOf(to) },
      };
      // Optimistic: the chip lands where it was dropped instead of jumping
      // back for a round trip. The edit's own invalidation replaces this with
      // the server's copy either way.
      qc.setQueryData<{ data: Program | null }>(['program-active'], (old) =>
        old?.data?.id === p.program.id ? { data: { ...old.data, programData: moveDayLocal(old.data.programData, op) } } : old,
      );
      const name = SHORT_TYPE[p.day.workoutType] ?? 'Session';
      const message = other
        ? `${name} swapped with ${SHORT_TYPE[other.day.workoutType] ?? 'session'} · ${short(to)}`
        : `${name} moved to ${short(to)}`;
      const res = await edit(p.program, [op], message);
      if (!res) void qc.invalidateQueries({ queryKey: ['program-active'] });
      return res;
    },
    [qc, edit],
  );
}

/** The client's copy of the server's `moveDay` (api/src/services/program-edit.ts), for the optimistic update only. */
function moveDayLocal(
  data: Program['programData'],
  op: { from: { week: number; dayOfWeek: number }; to: { week: number; dayOfWeek: number } },
): Program['programData'] {
  const weeks = data.weeks.map((w) => ({ ...w, days: [...w.days] }));
  const src = weeks.find((w) => w.weekNumber === op.from.week);
  const dst = weeks.find((w) => w.weekNumber === op.to.week);
  const day = src?.days.find((d) => d.dayOfWeek === op.from.dayOfWeek);
  if (!src || !dst || !day) return data;
  const there = dst.days.find((d) => d.dayOfWeek === op.to.dayOfWeek);
  src.days = src.days.filter((d) => d !== day);
  if (there) dst.days = dst.days.filter((d) => d !== there);
  dst.days.push({ ...day, dayOfWeek: op.to.dayOfWeek });
  if (there) src.days.push({ ...there, dayOfWeek: op.from.dayOfWeek });
  for (const w of [src, dst]) w.days.sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  return { ...data, weeks };
}
