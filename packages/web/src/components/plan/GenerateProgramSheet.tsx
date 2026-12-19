'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { useProfileDefaults, defaultDays } from '@/lib/use-profile-defaults';
import { invalidatePrograms } from '@/lib/use-program-edit';
import { addDays, parseDateLocal, todayString } from '@/lib/utils';

/** Mirrors generateProgramSchema's cap. */
const PREFERENCES_MAX = 5000;

const GOALS: Record<string, string> = {
  STRENGTH: 'Build strength',
  HYPERTROPHY: 'Build muscle',
  ENDURANCE: 'Endurance',
  WEIGHT_LOSS: 'Lose weight',
  GENERAL_FITNESS: 'General fitness',
};
const LEVELS: Record<string, string> = { BEGINNER: 'Beginner', INTERMEDIATE: 'Intermediate', ADVANCED: 'Advanced' };
const DAY_ABBR = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The Monday after `date` (a Monday gives the one a week later). */
export function nextMonday(date: string) {
  const dow = (parseDateLocal(date).getDay() + 6) % 7; // 0 = Monday
  return addDays(date, 7 - dow);
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={active ? 'rounded-full bg-indigo-500 px-3 py-1.5 text-sm font-semibold text-white' : 'rounded-full bg-black/5 px-3 py-1.5 text-sm font-semibold dark:bg-white/[0.07]'}
    >
      {children}
    </button>
  );
}

/**
 * New program, as a full sheet (Round 2, B.2 / F.2). What the profile
 * already knows — goal, days, level — shows as chips with Edit, instead of
 * four selects asking again. Asks when to start: today, or next Monday.
 */
export function GenerateProgramSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const today = todayString();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    durationWeeks: 8,
    workoutsPerWeek: 4,
    primaryGoal: 'HYPERTROPHY',
    experienceLevel: 'INTERMEDIATE',
    preferences: '',
    preferredDays: [1, 2, 4, 5] as number[],
    start: 'monday' as 'today' | 'monday',
  });
  useProfileDefaults(({ goal, days }) =>
    setForm((f) => ({
      ...f,
      ...(goal && GOALS[goal] ? { primaryGoal: goal } : {}),
      ...(days ? { workoutsPerWeek: days, preferredDays: defaultDays(days) } : {}),
    })),
  );

  const gen = useMutation({
    mutationFn: () => {
      const dayNames = form.preferredDays.map((d) => DAY_ABBR[d - 1]).join(', ');
      const preferences = [form.preferences, `Preferred training days: ${dayNames}. Schedule all workouts on these days only.`]
        .filter(Boolean)
        .join(' ');
      return apiFetch('/programs/generate', {
        method: 'POST',
        body: JSON.stringify({
          durationWeeks: form.durationWeeks,
          workoutsPerWeek: form.workoutsPerWeek,
          primaryGoal: form.primaryGoal,
          experienceLevel: form.experienceLevel,
          availableEquipment: [],
          preferences,
          startDate: form.start === 'today' ? today : nextMonday(today),
        }),
      });
    },
    onSuccess: () => {
      invalidatePrograms(qc);
      onClose();
    },
  });

  const toggleDay = (d: number) =>
    setForm((f) => {
      const has = f.preferredDays.includes(d);
      const preferredDays = has ? f.preferredDays.filter((x) => x !== d) : [...f.preferredDays, d].sort();
      return { ...f, preferredDays, workoutsPerWeek: Math.max(2, Math.min(7, preferredDays.length)) };
    });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New program"
      detents={['full']}
      footer={
        <div className="space-y-2">
          {gen.isError && (
            <p className="text-sm text-rose-500">{(gen.error as Error)?.message || 'Could not build it. Check your AI key in Settings.'}</p>
          )}
          <Button size="lg" className="w-full" isLoading={gen.isPending} disabled={form.preferredDays.length < 2} onClick={() => gen.mutate()}>
            {!gen.isPending && <Sparkles className="h-4 w-4" />}
            {gen.isPending ? 'Building your program…' : 'Build program'}
          </Button>
        </div>
      }
    >
      <div className="space-y-5 pb-2">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-gray-500">From your profile</h3>
            <button type="button" onClick={() => setEditing((e) => !e)} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 dark:text-indigo-300">
              <Pencil className="h-3.5 w-3.5" /> {editing ? 'Done' : 'Edit'}
            </button>
          </div>
          {!editing ? (
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-indigo-500/15 px-3 py-1.5 text-sm font-semibold text-indigo-700 dark:text-indigo-300">{GOALS[form.primaryGoal]}</span>
              <span className="rounded-full bg-indigo-500/15 px-3 py-1.5 text-sm font-semibold text-indigo-700 dark:text-indigo-300">{form.workoutsPerWeek} days a week</span>
              <span className="rounded-full bg-indigo-500/15 px-3 py-1.5 text-sm font-semibold text-indigo-700 dark:text-indigo-300">{LEVELS[form.experienceLevel]}</span>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {Object.entries(GOALS).map(([k, v]) => (
                  <Chip key={k} active={form.primaryGoal === k} onClick={() => setForm((f) => ({ ...f, primaryGoal: k }))}>{v}</Chip>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(LEVELS).map(([k, v]) => (
                  <Chip key={k} active={form.experienceLevel === k} onClick={() => setForm((f) => ({ ...f, experienceLevel: k }))}>{v}</Chip>
                ))}
              </div>
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-gray-500">Training days</h3>
          <div className="grid grid-cols-7 gap-1">
            {DAY_ABBR.map((label, i) => {
              const d = i + 1;
              const on = form.preferredDays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleDay(d)}
                  aria-pressed={on}
                  className={on ? 'rounded-xl bg-indigo-500 py-2 text-xs font-semibold text-white' : 'rounded-xl bg-black/5 py-2 text-xs font-semibold text-gray-600 dark:bg-white/[0.06] dark:text-gray-300'}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-gray-500">Length</h3>
          <div className="flex flex-wrap gap-2">
            {[4, 6, 8, 10, 12].map((w) => (
              <Chip key={w} active={form.durationWeeks === w} onClick={() => setForm((f) => ({ ...f, durationWeeks: w }))}>{w} weeks</Chip>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-gray-500">Start</h3>
          <div className="flex flex-wrap gap-2">
            <Chip active={form.start === 'today'} onClick={() => setForm((f) => ({ ...f, start: 'today' }))}>Today</Chip>
            <Chip active={form.start === 'monday'} onClick={() => setForm((f) => ({ ...f, start: 'monday' }))}>
              Next Monday · {parseDateLocal(nextMonday(today)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
            </Chip>
          </div>
        </section>

        <label className="block">
          <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-gray-500">Anything else</span>
          <textarea
            value={form.preferences}
            onChange={(e) => setForm((f) => ({ ...f, preferences: e.target.value.slice(0, PREFERENCES_MAX) }))}
            placeholder="Injuries, equipment you don’t have, lifts you want in…"
            rows={3}
            maxLength={PREFERENCES_MAX}
            className="w-full resize-none rounded-2xl border border-black/10 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-white/[0.04]"
          />
          {form.preferences.length > PREFERENCES_MAX * 0.8 && (
            <span className="mt-0.5 block text-right text-xs text-gray-500">{form.preferences.length} / {PREFERENCES_MAX}</span>
          )}
        </label>
      </div>
    </Sheet>
  );
}
