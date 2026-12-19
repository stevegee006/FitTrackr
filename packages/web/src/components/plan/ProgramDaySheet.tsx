'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Minus, Pencil, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { ExerciseSearchForm } from '@/components/exercise/ExerciseSearchForm';
import { AddExerciseSheet } from '@/components/workout/AddExerciseSheet';
import { useStartSheet } from '@/components/start/StartSheet';
import { parseProgramTarget } from '@/lib/program-target';
import { useProgramEdit } from '@/lib/use-program-edit';
import { draftFromProgramDay } from '@/lib/workout-draft';
import { todayString } from '@/lib/utils';
import { WORKOUT_TYPE_COLORS, WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Program, ProgramData } from '@fittrackr/shared';

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

type Day = ProgramData['weeks'][number]['days'][number];
type Ex = Day['exercises'][number];

/**
 * One program day in a half sheet (Round 2, F.2): what it prescribes, Start
 * (through the preview), swap an exercise everywhere it appears, and a manual
 * editor for sets / reps / RPE / order / add / remove — this week or every
 * week. Every change shows "… · Undo".
 */
export function ProgramDaySheet({
  program,
  weekNumber,
  dayOfWeek,
  date,
  onClose,
}: {
  program: Program;
  weekNumber: number;
  dayOfWeek: number;
  /** The calendar date of this day in this week (YYYY-MM-DD). */
  date: string;
  onClose: () => void;
}) {
  const { openPreview } = useStartSheet();
  const edit = useProgramEdit();
  const pd = program.programData as ProgramData;
  const week = pd.weeks.find((w) => w.weekNumber === weekNumber);
  const day = week?.days.find((d) => d.dayOfWeek === dayOfWeek);
  const weeksTotal = pd.weeks.length;

  const [swapping, setSwapping] = useState<string | null>(null);
  const [editing, setEditing] = useState<Ex[] | null>(null);
  const [scopeAll, setScopeAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!day || !week) return null;
  const today = todayString();
  const isPast = date < today;

  async function swap(from: string, to: { name: string; primaryMuscle?: string | null; equipment?: string | null; category?: string | null }) {
    setBusy(true);
    await edit(
      program,
      [{
        op: 'replaceExercise',
        from,
        to: {
          name: to.name,
          primaryMuscle: to.primaryMuscle ?? undefined,
          equipment: to.equipment ?? undefined,
          category: to.category ?? undefined,
        },
      }],
      `${from} → ${to.name} in all ${weeksTotal} weeks`,
    );
    setBusy(false);
    setSwapping(null);
  }

  async function saveEdits() {
    if (!editing) return;
    setBusy(true);
    const res = await edit(
      program,
      [{
        op: 'setDay',
        dayOfWeek,
        exercises: editing.map((e) => ({
          name: e.name,
          sets: e.sets,
          reps: String(e.reps),
          ...(e.rpe != null ? { rpe: e.rpe } : {}),
          ...(e.notes ? { notes: e.notes } : {}),
          ...(e.primaryMuscle ? { primaryMuscle: e.primaryMuscle } : {}),
          ...(e.equipment ? { equipment: e.equipment } : {}),
          ...(e.category ? { category: e.category } : {}),
        })),
        ...(scopeAll ? {} : { weeks: [weekNumber] }),
      }],
      scopeAll ? `${DAY_NAMES[dayOfWeek - 1]} updated in all ${weeksTotal} weeks` : `${DAY_NAMES[dayOfWeek - 1]}, week ${weekNumber} updated`,
    );
    setBusy(false);
    if (res) setEditing(null);
  }

  const patch = (i: number, p: Partial<Ex>) => setEditing((list) => list && list.map((e, j) => (j === i ? { ...e, ...p } : e)));
  const move = (i: number, d: -1 | 1) =>
    setEditing((list) => {
      if (!list) return list;
      const j = i + d;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const color = WORKOUT_TYPE_COLORS[day.workoutType];
  const title = `${DAY_NAMES[dayOfWeek - 1]} · Week ${weekNumber}${week.isDeload ? ' · Deload' : ''}`;

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={editing ? `Edit ${DAY_NAMES[dayOfWeek - 1]}` : title}
        description={editing ? undefined : day.focus}
        onBack={editing ? () => setEditing(null) : undefined}
        detents={['half', 'full']}
        initial={editing ? 'full' : 'half'}
        footer={
          editing ? (
            <div className="space-y-2">
              <div role="radiogroup" aria-label="Apply to" className="grid grid-cols-2 gap-1 rounded-full bg-black/5 p-1 dark:bg-white/[0.06]">
                {[false, true].map((all) => (
                  <button
                    key={String(all)}
                    type="button"
                    role="radio"
                    aria-checked={scopeAll === all}
                    onClick={() => setScopeAll(all)}
                    className={scopeAll === all ? 'rounded-full bg-indigo-500 py-1.5 text-sm font-semibold text-white' : 'rounded-full py-1.5 text-sm font-semibold text-gray-600 dark:text-gray-300'}
                  >
                    {all ? `All ${weeksTotal} weeks` : `Week ${weekNumber} only`}
                  </button>
                ))}
              </div>
              <Button size="lg" className="w-full" isLoading={busy} onClick={saveEdits} disabled={editing.length === 0}>
                Save
              </Button>
            </div>
          ) : (
            <Button
              size="lg"
              className="w-full"
              onClick={() => {
                onClose();
                openPreview(draftFromProgramDay(program, weekNumber, day, date < today ? today : date));
              }}
            >
              <Play className="h-4 w-4 fill-current" />
              {date === today || isPast ? 'Start' : 'Preview'}
            </Button>
          )
        }
      >
        {editing ? (
          <div className="space-y-2 pb-2">
            {editing.map((e, i) => (
              <div key={`${e.name}-${i}`} className="rounded-2xl p-3" style={{ background: 'var(--surface)' }}>
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 text-sm font-semibold">{e.name}</p>
                  <button type="button" aria-label={`Move ${e.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="rounded-full p-1.5 text-gray-500 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" aria-label={`Move ${e.name} down`} disabled={i === editing.length - 1} onClick={() => move(i, 1)} className="rounded-full p-1.5 text-gray-500 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" aria-label={`Remove ${e.name}`} onClick={() => setEditing((l) => l && l.filter((_, j) => j !== i))} className="rounded-full p-1.5 text-rose-500"><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <div>
                    <span className="mb-1 block text-xs text-gray-500">Sets</span>
                    <div className="flex items-center justify-between rounded-full bg-black/5 px-1 dark:bg-white/[0.06]">
                      <button type="button" aria-label="Fewer sets" onClick={() => patch(i, { sets: Math.max(1, e.sets - 1) })} className="p-1.5"><Minus className="h-3.5 w-3.5" /></button>
                      <span className="text-sm font-semibold tabular-nums">{e.sets}</span>
                      <button type="button" aria-label="More sets" onClick={() => patch(i, { sets: Math.min(20, e.sets + 1) })} className="p-1.5"><Plus className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  <label>
                    <span className="mb-1 block text-xs text-gray-500">Reps</span>
                    <input value={String(e.reps)} onChange={(ev) => patch(i, { reps: ev.target.value.slice(0, 40) })} className="w-full rounded-full bg-black/5 px-3 py-1.5 text-center text-sm font-semibold dark:bg-white/[0.06]" />
                  </label>
                  <label>
                    <span className="mb-1 block text-xs text-gray-500">RPE</span>
                    <input inputMode="decimal" value={e.rpe ?? ''} placeholder="—"
                      onChange={(ev) => {
                        const v = parseFloat(ev.target.value);
                        patch(i, { rpe: Number.isFinite(v) ? Math.max(1, Math.min(10, v)) : undefined });
                      }}
                      className="w-full rounded-full bg-black/5 px-3 py-1.5 text-center text-sm font-semibold dark:bg-white/[0.06]" />
                  </label>
                </div>
              </div>
            ))}
            <button type="button" onClick={() => setAdding(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-black/15 py-3 text-sm font-semibold text-indigo-600 dark:border-white/15 dark:text-indigo-300">
              <Plus className="h-4 w-4" /> Add exercise
            </button>
          </div>
        ) : (
          <div className="space-y-3 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: `${color}22`, color }}>
                {WORKOUT_TYPE_LABELS[day.workoutType]}
              </span>
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {day.exercises.length} {day.exercises.length === 1 ? 'exercise' : 'exercises'}
              </span>
              <button type="button" onClick={() => { setEditing(day.exercises.map((e) => ({ ...e }))); setScopeAll(false); }} className="ml-auto inline-flex items-center gap-1 rounded-full bg-black/5 px-3 py-1 text-xs font-semibold dark:bg-white/[0.07]">
                <Pencil className="h-3 w-3" /> Edit day
              </button>
            </div>
            {week.note && <p className="text-xs italic text-gray-500 dark:text-gray-400">{week.note}</p>}
            <ol className="space-y-1.5">
              {day.exercises.map((ex, i) => (
                <li key={i} className="rounded-2xl px-3 py-2.5" style={{ background: 'var(--surface)' }}>
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-xs font-bold text-indigo-600 dark:text-indigo-300">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-tight">{ex.name}</p>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                        {ex.sets} × {parseProgramTarget(ex.reps).label}
                        {ex.rpe ? ` · RPE ${ex.rpe}` : ''}
                      </p>
                      {ex.notes && <p className="mt-0.5 text-xs italic text-gray-500">{ex.notes}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSwapping(ex.name)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-500/10 dark:text-indigo-300"
                      aria-label={`Swap ${ex.name} in every week`}
                    >
                      <Repeat className="h-3.5 w-3.5" /> Swap
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </Sheet>

      <Sheet
        open={swapping != null}
        onClose={() => setSwapping(null)}
        title={`Swap ${swapping ?? ''}`}
        description={`Replaces it in all ${weeksTotal} weeks. The old cue is cleared.`}
        detents={['fit', 'full']}
      >
        {busy ? (
          <p className="py-6 text-center text-sm text-gray-500">Updating…</p>
        ) : (
          swapping && (
            <ExerciseSearchForm
              placeholder="Replace with…"
              alternativesFor={(() => {
                const ex = day?.exercises.find((e) => e.name === swapping);
                return { primaryMuscle: ex?.primaryMuscle, equipment: ex?.equipment };
              })()}
              onSelect={(picked) => swap(swapping, picked)}
            />
          )
        )}
      </Sheet>

      <AddExerciseSheet
        open={adding}
        onClose={() => setAdding(false)}
        workoutType={day.workoutType}
        onSelect={(ex) => {
          setEditing((l) => [
            ...(l ?? []),
            {
              name: ex.name,
              sets: 3,
              reps: '8-12',
              primaryMuscle: ex.primaryMuscle ?? undefined,
              equipment: ex.equipment ?? undefined,
              category: ex.category ?? undefined,
            } as Ex,
          ]);
          setAdding(false);
        }}
      />
    </>
  );
}
