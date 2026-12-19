'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dumbbell } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { Sheet } from '@/components/ui/Sheet';
import { Spinner } from '@/components/ui/Spinner';
import { ExerciseSearchForm } from '@/components/exercise/ExerciseSearchForm';
import { MUSCLE_GROUP_COLORS, MUSCLE_GROUP_LABELS, WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Exercise, WorkoutType } from '@fittrackr/shared';

/**
 * The muscles a session type trains. Recent is filtered to these, so a Lower
 * day does not open on Bench Press and Hammer Curls (Round 3, I). Types not
 * listed (full body, cardio, custom) show everything.
 */
const TYPE_MUSCLES: Partial<Record<WorkoutType, string[]>> = {
  PUSH: ['CHEST', 'SHOULDERS', 'TRICEPS'],
  PULL: ['BACK', 'LATS', 'TRAPS', 'BICEPS', 'FOREARMS'],
  UPPER: ['CHEST', 'SHOULDERS', 'TRICEPS', 'BACK', 'LATS', 'TRAPS', 'BICEPS', 'FOREARMS'],
  LEGS: ['QUADS', 'HAMSTRINGS', 'GLUTES', 'ADDUCTORS', 'ABDUCTORS', 'CALVES'],
  LOWER: ['QUADS', 'HAMSTRINGS', 'GLUTES', 'ADDUCTORS', 'ABDUCTORS', 'CALVES'],
};

interface Props {
  open: boolean;
  onClose: () => void;
  onSelect: (exercise: Exercise) => void;
  workoutType?: WorkoutType;
  /** Already in the workout — left out of Recent and Suggested. */
  excludeIds?: string[];
  pending?: boolean;
  error?: string | null;
}

/**
 * Add Exercise (Round 2, B.2): a full sheet instead of an inline panel that
 * was empty until you typed. Before typing it offers what you most likely
 * want — exercises you did lately, and the ones you use most in this type of
 * workout — then search and muscle chips. "Create new" is a pushed step with a
 * back chevron rather than a second form below the first.
 */
export function AddExerciseSheet({ open, onClose, onSelect, workoutType, excludeIds = [], pending, error }: Props) {
  const [creating, setCreating] = useState(false);

  const { data } = useQuery({
    queryKey: ['exercises', 'recent', workoutType ?? null],
    queryFn: () =>
      apiFetch<{ data: { recent: Exercise[]; suggested: Exercise[] } }>(
        `/exercises/recent${workoutType ? `?workoutType=${workoutType}` : ''}`,
      ),
    enabled: open,
    staleTime: 60_000,
  });

  const skip = new Set(excludeIds);
  const suggested = (data?.data.suggested ?? []).filter((e) => !skip.has(e.id));
  const suggestedIds = new Set(suggested.map((e) => e.id));
  const muscles = workoutType ? TYPE_MUSCLES[workoutType] : undefined;
  const recent = (data?.data.recent ?? []).filter(
    (e) =>
      !skip.has(e.id) &&
      !suggestedIds.has(e.id) &&
      // Core work fits any day; everything else has to match the session.
      (!muscles || muscles.includes(e.primaryMuscle) || e.primaryMuscle === 'CORE' || e.primaryMuscle === 'OBLIQUES'),
  );

  const close = () => {
    setCreating(false);
    onClose();
  };

  const group = (label: string, list: Exercise[]) =>
    list.length > 0 && (
      <section>
        <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</h3>
        <div className="surface divide-y divide-black/5 overflow-hidden rounded-2xl dark:divide-white/5">
          {list.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => onSelect(ex)}
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: MUSCLE_GROUP_COLORS[ex.primaryMuscle] + '22' }}
              >
                <Dumbbell className="h-4 w-4" style={{ color: MUSCLE_GROUP_COLORS[ex.primaryMuscle] }} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{ex.name}</span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">{MUSCLE_GROUP_LABELS[ex.primaryMuscle]}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    );

  return (
    <Sheet
      open={open}
      onClose={close}
      title={creating ? 'New exercise' : 'Add exercise'}
      onBack={creating ? () => setCreating(false) : undefined}
      detents={['half', 'full']}
      initial={creating ? 'full' : undefined}
    >
      {pending ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500 dark:text-gray-400">
          <Spinner />
          Adding sets from last time…
        </div>
      ) : (
        <ExerciseSearchForm
          onSelect={(ex) => {
            setCreating(false);
            onSelect(ex);
          }}
          createOpen={creating}
          onCreateOpenChange={setCreating}
          idle={
            <div className="space-y-4 pt-1">
              {group(workoutType ? `Suggested for ${WORKOUT_TYPE_LABELS[workoutType]}` : 'Suggested', suggested)}
              {group('Recent', recent)}
            </div>
          }
        />
      )}
      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
    </Sheet>
  );
}
