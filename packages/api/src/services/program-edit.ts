import { normaliseName } from './program-expand.js';

/**
 * Edits to a generated program, as data.
 *
 * Programs were immutable once generated: there was no PATCH at all, so
 * swapping a cable fly for a pec deck meant regenerating the whole block and
 * losing every other thing the model got right.
 *
 * The vocabulary is deliberately small and deliberately DECLARATIVE. Two
 * callers share it — a human pressing "switch" in the program view, and (next)
 * the AI being asked "swap the cable fly for the pec deck in every week". The
 * model never rewrites `programData` itself; it emits these, which are applied
 * by code that can be tested, bounded and shown as a preview before anything
 * is saved. A model handed the whole JSON would return a whole JSON, and any
 * silent corruption in the other seven weeks would be invisible.
 *
 * `weeks` omitted means EVERY week, which is the common case — "for each week"
 * is how people describe a program change.
 */
export type ProgramEdit =
  | {
      op: 'replaceExercise';
      /** Matched against the template name, forgiving case and spacing. */
      from: string;
      to: {
        name: string;
        primaryMuscle?: string;
        equipment?: string;
        category?: string;
      };
      weeks?: number[];
    }
  | {
      op: 'setExerciseFields';
      name: string;
      sets?: number;
      reps?: string;
      rpe?: number;
      /** An empty string removes the cue. */
      notes?: string;
      /** Only this training day (1 = Mon); omitted = every day it is on. */
      dayOfWeek?: number;
      weeks?: number[];
    }
  | { op: 'removeExercise'; name: string; weeks?: number[] }
  | {
      op: 'setDay';
      dayOfWeek: number;
      exercises: Array<{
        name: string;
        sets: number;
        reps: string;
        rpe?: number;
        notes?: string;
        primaryMuscle?: string;
        equipment?: string;
        category?: string;
      }>;
      weeks?: number[];
    }
  | { op: 'setWeekNote'; weekNumber: number; note: string }
  | {
      /**
       * Move one planned session to another day (Round 4, L.2 — the calendar's
       * drag and "Move to…"). `week` is the program week number, `dayOfWeek`
       * 1 = Mon. Weeks may differ (Saturday of week 3 → Monday of week 4). A
       * target day that already has a session SWAPS with it rather than being
       * overwritten — two sessions on one day is not something the plan can
       * hold, and silently dropping one would lose a session.
       */
      op: 'moveDay';
      from: { week: number; dayOfWeek: number };
      to: { week: number; dayOfWeek: number };
    };

export interface AppliedEdit {
  op: ProgramEdit['op'];
  /** How many exercise entries (or weeks, for a note) the edit touched. */
  matched: number;
  /** Set when an edit matched nothing, so the caller can say so rather than reporting success. */
  warning?: string;
}

export interface ProgramEditResult {
  data: any;
  applied: AppliedEdit[];
}

/** Does this edit apply to the given week? */
function inScope(weeks: number[] | undefined, weekNumber: number): boolean {
  if (!Array.isArray(weeks) || weeks.length === 0) return true;
  return weeks.includes(weekNumber);
}

/**
 * Apply edits to a `ProgramData`, returning a NEW object.
 *
 * Pure and non-mutating: the caller holds the original until the result is
 * saved, so a half-applied edit cannot be what gets written. Unknown ops and
 * edits that match nothing are reported rather than thrown — one bad
 * instruction in a batch should not discard the good ones, and the caller
 * surfaces the warnings.
 */
export function applyProgramEdits(programData: any, edits: ProgramEdit[]): ProgramEditResult {
  const weeks: any[] = Array.isArray(programData?.weeks) ? programData.weeks : [];
  // Structured clone of just what we rewrite. JSON round-trip is safe here:
  // ProgramData is plain JSON by construction, straight out of the model.
  let next: any = { ...programData, weeks: JSON.parse(JSON.stringify(weeks)) };
  const applied: AppliedEdit[] = [];

  for (const edit of edits) {
    let matched = 0;

    switch (edit.op) {
      case 'replaceExercise': {
        const from = normaliseName(edit.from);
        for (const week of next.weeks) {
          if (!inScope(edit.weeks, Number(week?.weekNumber))) continue;
          for (const day of week?.days ?? []) {
            for (const ex of day?.exercises ?? []) {
              if (normaliseName(ex?.name) !== from) continue;
              ex.name = edit.to.name;
              // The old cue belongs to the old exercise ("pause at the
              // chest" is nonsense on a pec deck) — Round 2, F.2.
              delete ex.notes;
              // Only overwrite the classification fields the caller supplied.
              // A swap that named no muscle should not blank the old one and
              // drop the exercise out of the volume rings.
              if (edit.to.primaryMuscle) ex.primaryMuscle = edit.to.primaryMuscle;
              if (edit.to.equipment) ex.equipment = edit.to.equipment;
              if (edit.to.category) ex.category = edit.to.category;
              matched++;
            }
          }
        }
        break;
      }

      case 'setExerciseFields': {
        const name = normaliseName(edit.name);
        for (const week of next.weeks) {
          if (!inScope(edit.weeks, Number(week?.weekNumber))) continue;
          for (const day of week?.days ?? []) {
            if (edit.dayOfWeek != null && Number(day?.dayOfWeek) !== Number(edit.dayOfWeek)) continue;
            for (const ex of day?.exercises ?? []) {
              if (normaliseName(ex?.name) !== name) continue;
              if (edit.sets !== undefined) ex.sets = Math.max(1, Math.trunc(edit.sets));
              if (edit.reps !== undefined) ex.reps = String(edit.reps);
              // Same ceiling the expander enforces, so an edit cannot route
              // around the rule that a program never sits at RPE 10.
              if (edit.rpe !== undefined) ex.rpe = Math.max(1, Math.min(10, edit.rpe));
              // A cue cleared in the logger is a cue removed, not an empty
              // string the program view would render as a blank line.
              if (edit.notes !== undefined) {
                if (edit.notes.trim()) ex.notes = edit.notes.trim();
                else delete ex.notes;
              }
              matched++;
            }
          }
        }
        break;
      }

      case 'removeExercise': {
        const name = normaliseName(edit.name);
        for (const week of next.weeks) {
          if (!inScope(edit.weeks, Number(week?.weekNumber))) continue;
          for (const day of week?.days ?? []) {
            if (!Array.isArray(day?.exercises)) continue;
            const before = day.exercises.length;
            day.exercises = day.exercises.filter((ex: any) => normaliseName(ex?.name) !== name);
            matched += before - day.exercises.length;
          }
        }
        break;
      }

      case 'setDay': {
        for (const week of next.weeks) {
          if (!inScope(edit.weeks, Number(week?.weekNumber))) continue;
          const day = (week?.days ?? []).find((d: any) => Number(d?.dayOfWeek) === Number(edit.dayOfWeek));
          if (!day) continue;
          day.exercises = edit.exercises.map((ex) => ({
            ...ex,
            sets: Math.max(1, Math.trunc(ex.sets)),
            reps: String(ex.reps),
            ...(ex.rpe !== undefined ? { rpe: Math.max(1, Math.min(10, ex.rpe)) } : {}),
          }));
          matched++;
        }
        break;
      }

      case 'setWeekNote': {
        for (const week of next.weeks) {
          if (Number(week?.weekNumber) !== Number(edit.weekNumber)) continue;
          week.note = edit.note;
          matched++;
        }
        break;
      }

      case 'moveDay': {
        const findWeek = (n: number) => next.weeks.find((w: any) => Number(w?.weekNumber) === Number(n));
        const src = findWeek(edit.from?.week);
        const dst = findWeek(edit.to?.week);
        const fromDow = Number(edit.from?.dayOfWeek);
        const toDow = Number(edit.to?.dayOfWeek);
        const validDow = (d: number) => Number.isInteger(d) && d >= 1 && d <= 7;
        const srcDay = src ? (src.days ?? []).find((d: any) => Number(d?.dayOfWeek) === fromDow) : undefined;
        let warning: string | undefined;
        if (!src || !dst) warning = 'No such week in this program.';
        else if (!validDow(fromDow) || !validDow(toDow)) warning = 'Day must be 1 (Mon) to 7 (Sun).';
        else if (!srcDay) warning = 'No session on that day to move.';
        else if (src === dst && fromDow === toDow) warning = 'Already on that day.';
        if (warning) {
          applied.push({ op: edit.op, matched: 0, warning });
          continue;
        }
        if (!Array.isArray(dst.days)) dst.days = [];
        const dstDay = dst.days.find((d: any) => Number(d?.dayOfWeek) === toDow);
        // Take both out first, then put each where the other was, so a swap
        // within one week and across two weeks are the same code.
        src.days = src.days.filter((d: any) => d !== srcDay);
        if (dstDay) dst.days = dst.days.filter((d: any) => d !== dstDay);
        srcDay.dayOfWeek = toDow;
        dst.days.push(srcDay);
        matched = 1;
        if (dstDay) {
          dstDay.dayOfWeek = fromDow;
          src.days.push(dstDay);
          matched = 2;
        }
        // Days are kept in weekday order; the program view and the AI prompt
        // both read them top to bottom.
        for (const w of src === dst ? [src] : [src, dst]) {
          w.days.sort((a: any, b: any) => Number(a?.dayOfWeek) - Number(b?.dayOfWeek));
        }
        break;
      }

      default: {
        applied.push({
          op: (edit as any)?.op ?? ('unknown' as any),
          matched: 0,
          warning: `Unknown operation "${(edit as any)?.op}" — ignored.`,
        });
        continue;
      }
    }

    applied.push({
      op: edit.op,
      matched,
      // A swap that matched nothing is the interesting failure: a misspelt
      // name reports success and changes nothing, and the athlete finds out
      // weeks later at the rack.
      ...(matched === 0 ? { warning: 'Matched no exercises — check the name.' } : {}),
    });
  }

  return { data: next, applied };
}
