'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useProfileDefaults } from '@/lib/use-profile-defaults';
import { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUP_COLORS, TRAINING_GOAL_LABELS } from '@fittrackr/shared';
import type { TrainingGoal, MuscleGroup } from '@fittrackr/shared';
import { Sparkles, Target, CheckCircle, RotateCcw, Archive, Trash2, Pencil } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { SwipeRow } from '@/components/ui/SwipeRow';
import { useFeedback } from '@/providers/FeedbackProvider';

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

export default function TrainingGoalsPage() {
  const queryClient = useQueryClient();
  const [showGenerator, setShowGenerator] = useState(false);
  const [editingForm, setEditingForm] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const { undoable, toast } = useFeedback();

  /** Delete, the one way: gone at once, Undo for 6 s, then the DELETE. */
  function remove(goal: TrainingGoal) {
    setHidden((h) => new Set(h).add(goal.id));
    undoable({
      message: `${TRAINING_GOAL_LABELS[goal.primaryGoal]} targets deleted`,
      onCommit: async () => {
        try {
          await apiFetch(`/training-goals/${goal.id}`, { method: 'DELETE' });
        } catch {
          toast({ message: 'Could not delete the targets.', tone: 'error' });
        }
        setHidden((h) => { const n = new Set(h); n.delete(goal.id); return n; });
        queryClient.invalidateQueries({ queryKey: ['training-goals'] });
        queryClient.invalidateQueries({ queryKey: ['training-goal-active'] });
      },
      onUndo: () => setHidden((h) => { const n = new Set(h); n.delete(goal.id); return n; }),
    });
  }
  const [form, setForm] = useState({
    primaryGoal: 'HYPERTROPHY',
    weeklyFrequency: 4,
    experienceLevel: 'INTERMEDIATE',
  });

  const fromProfile = useProfileDefaults(({ goal, days }) => setForm((f) => ({
    ...f,
    ...(goal && { primaryGoal: goal }),
    ...(days && { weeklyFrequency: days }),
  })));

  const { data, isLoading } = useQuery({
    queryKey: ['training-goals'],
    queryFn: () => apiFetch<{ data: TrainingGoal[] }>('/training-goals'),
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      apiFetch('/training-goals/generate', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['training-goals'] });
      // Generating makes the new goal active, so the dashboard rings and the
      // trends targets are stale the moment this returns.
      queryClient.invalidateQueries({ queryKey: ['training-goal-active'] });
      setShowGenerator(false);
    },
  });

  /**
   * Turn the targets on or off.
   *
   * No active goal is a legitimate state, not an empty one: targets that no
   * longer match how someone trains are worse than none, because every ring
   * on the dashboard then measures against a number nobody believes. The rings
   * fall back to unbounded totals, which is honest.
   */
  const setActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/training-goals/${id}/active`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['training-goals'] });
      // The dashboard rings and the coach both read the active goal.
      queryClient.invalidateQueries({ queryKey: ['training-goal-active'] });
      queryClient.invalidateQueries({ queryKey: ['workout-volume'] });
    },
  });

  const goals = (data?.data ?? []).filter((g) => !hidden.has(g.id));
  const active = goals.find((g) => g.isActive);
  const inactive = goals.filter((g) => !g.isActive);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500 dark:text-gray-400">Weekly sets per muscle group</p>
        {/* Tutorial target: the form it opens is rendered only after this is
            clicked, so a tour pointing at the form had nothing to highlight. */}
        <Button onClick={() => setShowGenerator(true)} className="gap-1.5" data-tutorial="training-goal-generator">
          <Sparkles className="h-4 w-4" />
          New targets
        </Button>
      </div>

      <Sheet
        open={showGenerator}
        onClose={() => setShowGenerator(false)}
        title="New weekly targets"
        detents={['half', 'full']}
        footer={
          <div className="space-y-2">
            {generateMutation.isError && (
              <p className="text-sm text-rose-500">Could not generate. Check your AI key in Settings.</p>
            )}
            <Button size="lg" className="w-full" isLoading={generateMutation.isPending} onClick={() => generateMutation.mutate()}>
              {!generateMutation.isPending && <Sparkles className="h-4 w-4" />}
              {generateMutation.isPending ? 'Generating…' : 'Generate targets'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 pb-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-gray-500">
              {fromProfile.goal || fromProfile.days ? 'From your profile' : 'About you'}
            </h3>
            <button type="button" onClick={() => setEditingForm((e) => !e)} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 dark:text-indigo-300">
              <Pencil className="h-3.5 w-3.5" /> {editingForm ? 'Done' : 'Edit'}
            </button>
          </div>
          {!editingForm ? (
            <div className="flex flex-wrap gap-2">
              {[TRAINING_GOAL_LABELS[form.primaryGoal as keyof typeof TRAINING_GOAL_LABELS] ?? form.primaryGoal, `${form.weeklyFrequency} days a week`, form.experienceLevel.charAt(0) + form.experienceLevel.slice(1).toLowerCase()].map((t) => (
                <span key={t} className="rounded-full bg-indigo-500/15 px-3 py-1.5 text-sm font-semibold text-indigo-700 dark:text-indigo-300">{t}</span>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {Object.entries(TRAINING_GOAL_LABELS).map(([k, v]) => (
                  <Chip key={k} active={form.primaryGoal === k} onClick={() => setForm((f) => ({ ...f, primaryGoal: k }))}>{v}</Chip>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {[2, 3, 4, 5, 6].map((d) => (
                  <Chip key={d} active={form.weeklyFrequency === d} onClick={() => setForm((f) => ({ ...f, weeklyFrequency: d }))}>{d} days</Chip>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {['BEGINNER', 'INTERMEDIATE', 'ADVANCED'].map((l) => (
                  <Chip key={l} active={form.experienceLevel === l} onClick={() => setForm((f) => ({ ...f, experienceLevel: l }))}>
                    {l.charAt(0) + l.slice(1).toLowerCase()}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          <p className="text-sm text-gray-500 dark:text-gray-400">Weekly working sets per muscle, set by the AI from your goal and schedule. Replaces your current targets.</p>
        </div>
      </Sheet>

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : active ? (
        <SwipeRow
          className="rounded-[22px]"
          left={[
            { label: 'Archive', icon: <Archive className="h-4 w-4" />, tone: 'neutral', onClick: () => setActiveMutation.mutate({ id: active.id, isActive: false }) },
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, tone: 'destructive', onClick: () => remove(active) },
          ]}
        >
        <Card className="space-y-4" style={{ background: 'var(--surface)' }}>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800/40 px-2 py-0.5 rounded-full font-medium">
              <CheckCircle className="h-3 w-3" /> Active
            </span>
            <span className="text-sm font-semibold">{TRAINING_GOAL_LABELS[active.primaryGoal]}</span>
            <span className="text-xs text-gray-500">· {active.weeklyFrequency}x/week</span>
            <button
              type="button"
              onClick={() => setActiveMutation.mutate({ id: active.id, isActive: false })}
              disabled={setActiveMutation.isPending}
              className="ml-auto inline-flex items-center gap-1 text-xs text-gray-500 hover:text-red-500 disabled:opacity-40 transition-colors"
            >
              <Archive className="h-3.5 w-3.5" />
              Archive
            </button>
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400 italic">{active.reasoning}</p>

          <div className="space-y-2">
            {Object.entries((active.volumeTargets as any)?.weeklySetTargets ?? {}).map(([muscle, target]) => {
              const m = muscle as MuscleGroup;
              return (
                <div key={muscle} className="flex items-center gap-3">
                  <div
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: MUSCLE_GROUP_COLORS[m] }}
                  />
                  <span className="text-sm w-28 shrink-0">{MUSCLE_GROUP_LABELS[m]}</span>
                  <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(((target as number) / 20) * 100, 100)}%`,
                        backgroundColor: MUSCLE_GROUP_COLORS[m],
                      }}
                    />
                  </div>
                  <span className="text-xs text-gray-500 shrink-0 w-16 text-right">{target as number} sets/wk</span>
                </div>
              );
            })}
          </div>
        </Card>
        </SwipeRow>
      ) : (
        <Card className="py-10 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800/50">
            <Target className="h-6 w-6 text-indigo-500" />
          </div>
          <p className="font-semibold text-gray-700 dark:text-gray-200">No volume targets yet</p>
          <p className="mt-1 text-sm text-gray-500">
            {inactive.length > 0
              ? 'Reactivate one below, or generate new targets'
              : 'Generate AI-powered weekly set targets'}
          </p>
        </Card>
      )}

      {/* Nothing is deleted on deactivate — a set of targets is the output of
          an AI call, and regenerating to get last month's back would be both
          slow and not guaranteed to reproduce them. */}
      {inactive.length > 0 && (
        <Card className="space-y-3">
          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Previous targets
          </p>
          {inactive.map((goal) => (
            <SwipeRow
              key={goal.id}
              className="rounded-xl"
              left={[
                { label: 'Activate', icon: <RotateCcw className="h-4 w-4" />, tone: 'accent', onClick: () => setActiveMutation.mutate({ id: goal.id, isActive: true }) },
                { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, tone: 'destructive', onClick: () => remove(goal) },
              ]}
            >
            <div className="flex items-center gap-3 py-1" style={{ background: 'var(--surface)' }}>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">
                  {TRAINING_GOAL_LABELS[goal.primaryGoal]}
                  <span className="ml-1.5 text-xs font-normal text-gray-500">
                    {goal.weeklyFrequency}x/week
                  </span>
                </p>
                <p className="text-xs text-gray-400">
                  {new Date(String(goal.createdAt)).toLocaleDateString(undefined, {
                    month: 'short', day: 'numeric', year: 'numeric',
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveMutation.mutate({ id: goal.id, isActive: true })}
                disabled={setActiveMutation.isPending}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-medium text-gray-600 dark:text-gray-300 hover:border-indigo-300 disabled:opacity-40 transition-colors shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Activate
              </button>
            </div>
            </SwipeRow>
          ))}
        </Card>
      )}
    </div>
  );
}
