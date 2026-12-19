'use client';

import { useState, useEffect } from 'react';
import { programSchedule } from '@/lib/program-schedule';
import { useProfileDefaults, defaultDays } from '@/lib/use-profile-defaults';
import { useUnits } from '@/lib/use-units';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { ExerciseSearchForm } from '@/components/exercise/ExerciseSearchForm';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Program, ProgramData, WorkoutType, Exercise } from '@fittrackr/shared';
import { Sparkles, Calendar, Trash2, CheckCircle, ChevronDown, ChevronUp, Play, BarChart3, Repeat, Check } from 'lucide-react';
import { todayString } from '@/lib/utils';
import { inferExerciseDetails } from '@/lib/infer-exercise';
import { parseProgramTarget } from '@/lib/program-target';
import { createFromPlan, startedWorkoutUrl, type PlanStart } from '@/lib/start-workout';

/** Mirrors generateProgramSchema's cap, so the limit is visible while typing. */
const PREFERENCES_MAX = 5000;

/** What the AI edit preview returns. Nothing here has been saved. */
interface AiEditPlan {
  summary: string;
  edits: Array<Record<string, any>>;
  preview: Array<{ op: string; matched: number; warning?: string }>;
  rejected?: string[];
  error?: string;
}

/** One edit, in words. The counts come from the server's dry run. */
function describeEdit(edit: Record<string, any>, matched: number): string {
  const scope = Array.isArray(edit.weeks) && edit.weeks.length
    ? `week${edit.weeks.length > 1 ? 's' : ''} ${edit.weeks.join(', ')}`
    : 'every week';
  switch (edit.op) {
    case 'replaceExercise':
      return `Replace ${edit.from} with ${edit.to?.name} in ${scope} — ${matched} entries`;
    case 'setExerciseFields': {
      const bits = ['sets', 'reps', 'rpe', 'notes']
        .filter((k) => edit[k] !== undefined)
        .map((k) => `${k} ${edit[k]}`)
        .join(', ');
      return `Set ${edit.name} to ${bits} in ${scope} — ${matched} entries`;
    }
    case 'removeExercise':
      return `Remove ${edit.name} from ${scope} — ${matched} entries`;
    case 'setWeekNote':
      return `Set the note on week ${edit.weekNumber}`;
    default:
      return `${edit.op} — ${matched} entries`;
  }
}


const GOAL_LABELS: Record<string, string> = {
  STRENGTH: 'Build Strength',
  HYPERTROPHY: 'Build Muscle',
  ENDURANCE: 'Endurance',
  WEIGHT_LOSS: 'Lose Weight',
  GENERAL_FITNESS: 'General Fitness',
};

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_SHORT = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function ProgramsPage() {
  const queryClient = useQueryClient();
  const today = todayString();

  const [showGenerator, setShowGenerator] = useState(false);
  /** Which exercise the swap picker is open for: { programId, name }. */
  const [swappingExercise, setSwappingExercise] = useState<{ programId: string; name: string } | null>(null);
  const [swapError, setSwapError] = useState<string | null>(null);
  /** The AI edit box, per program. */
  const [aiEditFor, setAiEditFor] = useState<string | null>(null);
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiPlan, setAiPlan] = useState<AiEditPlan | null>(null);
  const [form, setForm] = useState({
    durationWeeks: 8,
    workoutsPerWeek: 4,
    primaryGoal: 'HYPERTROPHY',
    experienceLevel: 'INTERMEDIATE',
    availableEquipment: [] as string[],
    preferences: '',
    preferredDays: [1, 3, 5, 6] as number[], // Mon, Wed, Fri, Sat by default
  });

  // Today's "Next block" lands here with ?next=<finished program id>: open the
  // generator straight away, prefilled from the profile. Read from location in
  // an effect rather than useSearchParams, which would need a Suspense wall.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('next')) setShowGenerator(true);
  }, []);

  const fromProfile = useProfileDefaults(({ goal, days }) => setForm((f) => ({
    ...f,
    ...(goal && { primaryGoal: goal }),
    ...(days && { workoutsPerWeek: days, preferredDays: defaultDays(days) }),
  })));

  // Expanded program state: which program is expanded, which week, which day
  const [expanded, setExpanded] = useState<{
    programId: string;
    weekIdx: number;
    dayOfWeek: number | null;
  } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['programs'],
    queryFn: () => apiFetch<{ data: Program[] }>('/programs'),
  });

  const generateMutation = useMutation({
    mutationFn: () => {
      const dayNames = form.preferredDays.map((d) => DAY_LABELS[d - 1]).join(', ');
      const fullPreferences = [
        form.preferences,
        `Preferred training days: ${dayNames}. Schedule all workouts on these days only.`,
      ].filter(Boolean).join(' ');
      return apiFetch('/programs/generate', {
        method: 'POST',
        body: JSON.stringify({ ...form, preferences: fullPreferences }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['programs'] });
      setShowGenerator(false);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/programs/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['programs'] }),
  });

  /**
   * Swap one exercise for another across the program.
   *
   * Scoped to EVERY week by default, because that is how the change is meant:
   * "use the pec deck instead" is a statement about the plan, not about one
   * Monday. The server applies it through a tested edit vocabulary rather than
   * rewriting the JSON, so a swap cannot quietly damage the other weeks.
   */
  /**
   * Ask the AI what to change — WITHOUT changing anything.
   *
   * Comes back as edit operations plus a count of what each would touch,
   * computed by the server running the real apply against a copy. The athlete
   * reads it and presses Apply, which posts those same operations to the edit
   * endpoint. A model that misunderstands costs a glance, not a program.
   */
  const aiEditMutation = useMutation({
    mutationFn: ({ programId, instruction }: { programId: string; instruction: string }) =>
      apiFetch<{ data: AiEditPlan }>(`/programs/${programId}/ai-edit`, {
        method: 'POST',
        body: JSON.stringify({ instruction }),
      }),
    onSuccess: (res) => setAiPlan(res.data),
    onError: (err: any) => setAiPlan({
      summary: '', edits: [], preview: [],
      error: err?.message || 'Could not reach the AI. Check your API key in Settings.',
    }),
  });

  /** Apply a previewed plan — the same endpoint the manual swap uses. */
  const applyAiEditMutation = useMutation({
    mutationFn: ({ programId, edits }: { programId: string; edits: unknown[] }) =>
      apiFetch(`/programs/${programId}/edits`, {
        method: 'PATCH',
        body: JSON.stringify({ edits }),
      }),
    onSuccess: () => {
      setAiPlan(null);
      setAiInstruction('');
      setAiEditFor(null);
      queryClient.invalidateQueries({ queryKey: ['programs'] });
    },
  });

  const editProgramMutation = useMutation({
    mutationFn: ({ programId, from, to }: {
      programId: string;
      from: string;
      to: { name: string; primaryMuscle?: string; equipment?: string; category?: string };
    }) =>
      apiFetch<{ data: { applied: Array<{ matched: number; warning?: string }> } }>(
        `/programs/${programId}/edits`,
        {
          method: 'PATCH',
          body: JSON.stringify({ edits: [{ op: 'replaceExercise', from, to }] }),
        },
      ),
    onSuccess: (res) => {
      const applied = res.data.applied?.[0];
      // A swap that matched nothing reports success and changes nothing, so
      // say so rather than closing as though it worked.
      setSwapError(applied && applied.matched === 0 ? (applied.warning ?? 'Nothing matched.') : null);
      if (!applied || applied.matched > 0) setSwappingExercise(null);
      queryClient.invalidateQueries({ queryKey: ['programs'] });
    },
    onError: (err: any) => setSwapError(err?.message || 'Could not change the program.'),
  });

  // The plan-to-workout build lives in lib/start-workout so the Today screen
  // and the Start sheet run exactly the same code.
  const { units } = useUnits();
  const startWorkoutMutation = useMutation({
    mutationFn: (plan: PlanStart) => createFromPlan({ ...plan, units }),
    onSuccess: (id) => {
      window.location.href = startedWorkoutUrl(id);
    },
  });

  const programs = data?.data ?? [];

  function toggleDay(programId: string, weekIdx: number, dayOfWeek: number) {
    if (expanded?.programId === programId && expanded.weekIdx === weekIdx && expanded.dayOfWeek === dayOfWeek) {
      setExpanded((e) => e ? { ...e, dayOfWeek: null } : null);
    } else {
      setExpanded({ programId, weekIdx, dayOfWeek });
    }
  }

  /**
   * The week to open on: this calendar week while the block is running, the
   * last week once it has finished. It always opened on week 1, so an athlete
   * in week 6 paged five times to find today.
   */
  function homeWeekIdx(programId: string): number {
    const prog = programs.find((x) => x.id === programId);
    if (!prog) return 0;
    const sched = programSchedule(prog);
    const n = (prog.programData as ProgramData).weeks?.length ?? 1;
    return Math.min(n - 1, Math.max(0, sched.currentWeek - 1));
  }

  function toggleProgram(programId: string) {
    if (expanded?.programId === programId) {
      setExpanded(null);
    } else {
      setExpanded({ programId, weekIdx: homeWeekIdx(programId), dayOfWeek: null });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500 dark:text-gray-400">Your training blocks</p>
        {/* Tutorial target: the form it opens is rendered only after this is
            clicked, so a tour pointing at the form had nothing to highlight. */}
        <Button onClick={() => setShowGenerator(true)} className="gap-1.5" data-tutorial="program-generator">
          <Sparkles className="h-4 w-4" />
          Generate
        </Button>
      </div>

      {showGenerator && (
        <Card className="space-y-4">
          <h2 className="font-semibold">Generate New Program</h2>
          {(fromProfile.goal || fromProfile.days) && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Goal and days come from your profile.{' '}
              <Link href="/profile" className="font-semibold text-indigo-600 dark:text-indigo-300">Edit</Link>
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Goal</label>
              <select
                value={form.primaryGoal}
                onChange={(e) => setForm((f) => ({ ...f, primaryGoal: e.target.value }))}
                className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
              >
                {Object.entries(GOAL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Experience</label>
              <select
                value={form.experienceLevel}
                onChange={(e) => setForm((f) => ({ ...f, experienceLevel: e.target.value }))}
                className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
              >
                <option value="BEGINNER">Beginner</option>
                <option value="INTERMEDIATE">Intermediate</option>
                <option value="ADVANCED">Advanced</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Duration</label>
              <select
                value={form.durationWeeks}
                onChange={(e) => setForm((f) => ({ ...f, durationWeeks: parseInt(e.target.value) }))}
                className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
              >
                {[4, 6, 8, 10, 12, 16].map((w) => <option key={w} value={w}>{w} weeks</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Days/week</label>
              <select
                value={form.workoutsPerWeek}
                onChange={(e) => setForm((f) => ({ ...f, workoutsPerWeek: parseInt(e.target.value) }))}
                className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
              >
                {[2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{d} days</option>)}
              </select>
            </div>
          </div>

          {/* Preferred training days */}
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-2">Preferred Training Days</label>
            <div className="flex gap-1.5">
              {DAY_SHORT.map((label, i) => {
                const dayNum = i + 1;
                const selected = form.preferredDays.includes(dayNum);
                return (
                  <button
                    key={dayNum}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        preferredDays: selected
                          ? f.preferredDays.filter((d) => d !== dayNum)
                          : [...f.preferredDays, dayNum].sort(),
                      }))
                    }
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <textarea
              value={form.preferences}
              onChange={(e) => setForm((f) => ({ ...f, preferences: e.target.value.slice(0, PREFERENCES_MAX) }))}
              placeholder="Any preferences or injuries to note? (optional)"
              rows={2}
              // Enforced here as well as on the server, so a brief that is too
              // long is visible while writing rather than rejected on submit.
              maxLength={PREFERENCES_MAX}
              className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm resize-none"
            />
            {/* Only once it is worth knowing about. A counter on an empty box
                is noise. */}
            {form.preferences.length > PREFERENCES_MAX * 0.8 && (
              <p className={`text-[11px] mt-0.5 text-right ${
                form.preferences.length >= PREFERENCES_MAX ? 'text-amber-600 dark:text-amber-400' : 'text-gray-400'
              }`}>
                {form.preferences.length} / {PREFERENCES_MAX}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending} className="flex-1 gap-2">
              {generateMutation.isPending ? <Spinner /> : <Sparkles className="h-4 w-4" />}
              {generateMutation.isPending ? 'Generating…' : 'Generate Program'}
            </Button>
            <Button variant="outline" onClick={() => setShowGenerator(false)}>Cancel</Button>
          </div>
          {generateMutation.isError && (
            <p className="text-sm text-red-500">
              {(generateMutation.error as Error)?.message || 'Failed to generate. Check your AI API key in Settings.'}
            </p>
          )}
        </Card>
      )}

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : programs.length === 0 ? (
        <Card className="py-10 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800/50">
            <Calendar className="h-6 w-6 text-indigo-500" />
          </div>
          <p className="font-semibold text-gray-700 dark:text-gray-200">No programs yet</p>
          <p className="mt-1 text-sm text-gray-500">Generate a personalized program with AI</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {programs.map((p) => {
            const pd = p.programData as ProgramData;
            const isExpanded = expanded?.programId === p.id;
            const sched = programSchedule(p);
            const weekIdx = expanded?.programId === p.id ? expanded.weekIdx : homeWeekIdx(p.id);
            const currentWeek = pd.weeks?.[weekIdx];
            const selectedDayOfWeek = expanded?.programId === p.id ? expanded.dayOfWeek : null;
            const selectedDay = selectedDayOfWeek != null
              ? currentWeek?.days?.find((d) => d.dayOfWeek === selectedDayOfWeek)
              : null;

            return (
              <Card key={p.id} className="p-0 overflow-hidden">
                {/* Header */}
                <div className="flex items-center gap-2 px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-sm">{p.name}</p>
                      {/* Status from the calendar, not the flag: an 8-week
                          block still read "Active" a month after it ended. */}
                      {p.isActive && sched.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-done bg-emerald-500/15 px-1.5 py-0.5 rounded-full font-semibold">
                          <CheckCircle className="h-2.5 w-2.5" /> Complete
                        </span>
                      ) : p.isActive && sched.status === 'upcoming' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] text-gray-600 dark:text-gray-300 bg-gray-500/15 px-1.5 py-0.5 rounded-full font-semibold">
                          Starts soon
                        </span>
                      ) : p.isActive ? (
                        <span className="inline-flex items-center gap-1 text-[10px] text-indigo-700 dark:text-indigo-300 bg-indigo-500/15 px-1.5 py-0.5 rounded-full font-semibold">
                          <CheckCircle className="h-2.5 w-2.5" /> Week {sched.currentWeek} of {p.durationWeeks}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">{p.durationWeeks} weeks</p>
                  </div>
                  <Link
                    href={`/programs/${p.id}/summary`}
                    className="p-1.5 text-gray-400 hover:text-indigo-500 transition-colors"
                    aria-label="Program summary"
                    title="Program summary"
                  >
                    <BarChart3 className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => toggleProgram(p.id)}
                    className="p-1.5 text-gray-400 hover:text-indigo-500 transition-colors"
                    aria-label={isExpanded ? 'Collapse' : 'Expand'}
                  >
                    {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  <button aria-label="Delete"
                    type="button"
                    onClick={() => { if (confirm('Delete this program?')) deleteMutation.mutate(p.id); }}
                    className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {/* Week selector sits ABOVE the day strip: you pick the week
                    first, then the day within it. */}
                {isExpanded && pd.weeks && pd.weeks.length > 1 && (
                  <div className="px-4 pb-2 flex gap-1.5 overflow-x-auto scrollbar-none">
                    {pd.weeks.map((w, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setExpanded((e) => e ? { ...e, weekIdx: i, dayOfWeek: null } : null)}
                        className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                          weekIdx === i
                            ? 'bg-indigo-600 text-white'
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                        }`}
                      >
                        Week {w.weekNumber}
                        {/* A deload is a planned back-off. Unmarked, a week
                            where every number drops reads as a mistake. */}
                        {w.isDeload && <span className="ml-1 opacity-70">↓</span>}
                      </button>
                    ))}
                  </div>
                )}

                {/* This week's intent, in the model's own words. It used to be
                    folded into the program-level notes blob, where guidance for
                    week 6 sat next to guidance for week 1 and applied to
                    neither. */}
                {(currentWeek?.note || currentWeek?.isDeload || currentWeek?.loadMultiplier) && (
                  <div className="px-4 pb-2 flex items-start gap-2">
                    {currentWeek?.isDeload && (
                      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                        Deload
                      </span>
                    )}
                    {currentWeek?.loadMultiplier != null && (
                      <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                        {Math.round(currentWeek.loadMultiplier * 100) - 100 > 0 ? '+' : ''}
                        {Math.round(currentWeek.loadMultiplier * 100) - 100}% load
                      </span>
                    )}
                    {currentWeek?.note && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 italic min-w-0">{currentWeek.note}</p>
                    )}
                  </div>
                )}

                {/* Ask the AI to change the plan. Preview first, always. */}
                <div className="px-4 pb-3">
                  {aiEditFor === p.id ? (
                    <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 p-3 space-y-2">
                      <textarea
                        value={aiInstruction}
                        onChange={(e) => setAiInstruction(e.target.value.slice(0, 1000))}
                        placeholder="e.g. swap the cable chest fly for the pec deck in every week"
                        rows={2}
                        maxLength={1000}
                        className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm resize-none"
                      />

                      {aiPlan?.error && <p className="text-xs text-red-500">{aiPlan.error}</p>}

                      {aiPlan && !aiPlan.error && (
                        <div className="space-y-1.5">
                          {aiPlan.summary && (
                            <p className="text-xs text-gray-600 dark:text-gray-300">{aiPlan.summary}</p>
                          )}
                          {aiPlan.edits.length === 0 ? (
                            <p className="text-xs text-amber-600 dark:text-amber-400">
                              Nothing to change — try naming the exercise exactly as it appears above.
                            </p>
                          ) : (
                            <ul className="text-xs space-y-1">
                              {aiPlan.edits.map((edit, i) => {
                                const matched = aiPlan.preview[i]?.matched ?? 0;
                                return (
                                  <li
                                    key={i}
                                    className={matched === 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-700 dark:text-gray-200'}
                                  >
                                    {matched === 0 ? '⚠ ' : '• '}
                                    {describeEdit(edit, matched)}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                          {/* Operations the model got wrong are shown rather than
                              dropped: "it ignored half of what I asked" is worth
                              knowing before pressing Apply. */}
                          {aiPlan.rejected && aiPlan.rejected.length > 0 && (
                            <p className="text-[11px] text-gray-400">
                              Discarded {aiPlan.rejected.length} malformed operation
                              {aiPlan.rejected.length > 1 ? 's' : ''}.
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex gap-2">
                        {aiPlan && !aiPlan.error && aiPlan.edits.some((_, i) => (aiPlan.preview[i]?.matched ?? 0) > 0) ? (
                          <Button
                            onClick={() => applyAiEditMutation.mutate({ programId: p.id, edits: aiPlan.edits })}
                            disabled={applyAiEditMutation.isPending}
                            className="flex-1 gap-2"
                          >
                            {applyAiEditMutation.isPending ? <Spinner /> : <Check className="h-4 w-4" />}
                            Apply
                          </Button>
                        ) : (
                          <Button
                            onClick={() => aiEditMutation.mutate({ programId: p.id, instruction: aiInstruction })}
                            disabled={aiEditMutation.isPending || aiInstruction.trim().length < 3}
                            className="flex-1 gap-2"
                          >
                            {aiEditMutation.isPending ? <Spinner /> : <Sparkles className="h-4 w-4" />}
                            {aiEditMutation.isPending ? 'Thinking…' : 'Preview change'}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          onClick={() => { setAiEditFor(null); setAiPlan(null); setAiInstruction(''); }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => { setAiEditFor(p.id); setAiPlan(null); }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Ask AI to change this plan
                    </button>
                  )}
                </div>

                {/* Day strip for the selected week (always visible) */}
                <div className="px-4 pb-3">
                  <div className="grid grid-cols-7 gap-1">
                    {DAY_SHORT.map((label, i) => {
                      const dayNum = i + 1;
                      const dayData = currentWeek?.days?.find((d) => d.dayOfWeek === dayNum);
                      const isSelected = isExpanded && selectedDayOfWeek === dayNum;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            if (!isExpanded) setExpanded({ programId: p.id, weekIdx, dayOfWeek: dayData ? dayNum : null });
                            else if (dayData) toggleDay(p.id, weekIdx, dayNum);
                          }}
                          disabled={!dayData}
                          className={`flex flex-col items-center gap-0.5 py-2 rounded-lg text-center transition-colors ${
                            isSelected
                              ? 'bg-indigo-600 text-white'
                              : dayData
                              ? 'bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-800/30 hover:border-indigo-400 cursor-pointer'
                              : 'bg-gray-50 dark:bg-gray-800/50 opacity-50'
                          }`}
                        >
                          <span className={`text-[9px] font-medium ${isSelected ? 'text-indigo-100' : 'text-gray-500'}`}>{label}</span>
                          {dayData && (
                            <span className={`text-[9px] font-bold leading-tight ${isSelected ? 'text-white' : 'text-indigo-600 dark:text-indigo-400'}`}>
                              {dayData.workoutType.slice(0, 3)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Expanded content */}
                {isExpanded && (
                  <div className="border-t border-gray-100 dark:border-gray-800">
                    {/* Day exercise detail */}
                    {selectedDay ? (
                      <div className="px-4 py-3 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold">
                              {DAY_LABELS[selectedDayOfWeek! - 1]} — {selectedDay.focus}
                            </p>
                            <p className="text-xs text-gray-500 mt-0.5">{WORKOUT_TYPE_LABELS[selectedDay.workoutType]}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => startWorkoutMutation.mutate({
                              workoutType: selectedDay.workoutType,
                              logDate: today,
                              exercises: selectedDay.exercises,
                              programId: p.id,
                              programWeek: currentWeek?.weekNumber ?? weekIdx + 1,
                              programDay: selectedDayOfWeek ?? undefined,
                              loadMultiplier: currentWeek?.loadMultiplier,
                            })}
                            disabled={startWorkoutMutation.isPending}
                            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors"
                          >
                            {startWorkoutMutation.isPending ? <Spinner /> : <Play className="h-3 w-3" />}
                            Start Workout
                          </button>
                        </div>

                        <div className="space-y-1">
                          {selectedDay.exercises.map((ex, i) => (
                            <div key={i} className="flex items-start gap-3 py-1.5 border-b border-gray-50 dark:border-gray-800 last:border-0">
                              <span className="shrink-0 w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold flex items-center justify-center mt-0.5">
                                {i + 1}
                              </span>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium leading-tight">{ex.name}</p>
                                <p className="text-xs text-gray-500 mt-0.5">
                                  {/* The target carries its own unit when it has
                                      one, so "reps" is never appended blindly —
                                      that is what produced "20 min reps". */}
                                  {ex.sets} sets × {parseProgramTarget(ex.reps).label}
                                  {ex.rpe ? ` · RPE ${ex.rpe}` : ''}
                                </p>
                                {ex.notes && (
                                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5 italic">{ex.notes}</p>
                                )}

                                {swappingExercise?.programId === p.id && swappingExercise.name === ex.name && (
                                  <div className="mt-2">
                                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-1.5">
                                      Replace <span className="font-medium">{ex.name}</span> in every week.
                                    </p>
                                    {editProgramMutation.isPending ? (
                                      <div className="flex items-center gap-2 py-2 text-sm text-gray-500"><Spinner /> Updating…</div>
                                    ) : (
                                      <ExerciseSearchForm
                                        placeholder="Replace with…"
                                        onSelect={(picked) => editProgramMutation.mutate({
                                          programId: p.id,
                                          from: ex.name,
                                          to: {
                                            name: picked.name,
                                            primaryMuscle: picked.primaryMuscle ?? undefined,
                                            equipment: picked.equipment ?? undefined,
                                            category: picked.category ?? undefined,
                                          },
                                        })}
                                      />
                                    )}
                                    {swapError && <p className="mt-2 text-xs text-red-500">{swapError}</p>}
                                  </div>
                                )}
                              </div>

                              {/* Swap this exercise everywhere it appears. */}
                              <button
                                type="button"
                                onClick={() => {
                                  setSwapError(null);
                                  setSwappingExercise(
                                    swappingExercise?.programId === p.id && swappingExercise.name === ex.name
                                      ? null
                                      : { programId: p.id, name: ex.name },
                                  );
                                }}
                                className="shrink-0 p-1 rounded-lg text-gray-400 hover:text-indigo-500 transition-colors"
                                title="Swap this exercise in every week"
                                aria-label={`Swap ${ex.name}`}
                              >
                                <Repeat className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>

                        {pd.notes && weekIdx === 0 && (
                          <p className="text-xs text-gray-400 dark:text-gray-500 italic pt-1">{pd.notes}</p>
                        )}
                      </div>
                    ) : (
                      <p className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400 text-center">
                        Tap a training day above to see exercises
                      </p>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
