'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { Sheet } from '@/components/ui/Sheet';
import { ExerciseForm, type ExerciseFormValues } from '@/components/progress/ExerciseForm';
import { ExerciseSheet } from '@/components/progress/ExerciseSheet';
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUP_COLORS, EQUIPMENT_LABELS } from '@fittrackr/shared';
import type { Exercise, MuscleGroup } from '@fittrackr/shared';
import { Search, Dumbbell, ChevronRight, Plus } from 'lucide-react';

/** New custom exercise, in a sheet (it was a centred `fixed inset-0` modal). */
function CreateExerciseSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (body: ExerciseFormValues) =>
      apiFetch<{ data: Exercise }>('/exercises', {
        method: 'POST',
        body: JSON.stringify({ ...body, secondaryMuscles: [], isCustom: true }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['exercises'] });
      onCreated(res.data.id);
    },
  });

  return (
    <Sheet open={open} onClose={onClose} title="New exercise" detents={['full']}>
      {/* Keyed so a reopened sheet starts blank. */}
      {open && (
        <ExerciseForm
          submitLabel="Create exercise"
          pendingLabel="Creating…"
          isPending={mutation.isPending}
          error={mutation.error}
          onSubmit={(v) => mutation.mutate(v)}
        />
      )}
    </Sheet>
  );
}

export default function ExercisesPage() {
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | ''>('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  // The exercise sheet opens over the list, so the scroll position survives.
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['exercises', query, muscleFilter],
    queryFn: () =>
      apiFetch<{ data: Exercise[]; meta: any }>(
        `/exercises?search=${encodeURIComponent(query)}&muscle=${muscleFilter}&limit=50`,
      ),
    staleTime: 30_000,
  });

  const exercises = data?.data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Exercise library"
        subtitle="Tap an exercise for its history and records"
        back="/plan"
        actions={
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 rounded-full bg-indigo-500 px-3.5 py-2 text-sm font-semibold text-white shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden />
            New
          </button>
        }
      />

      <CreateExerciseSheet
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreated={(id) => {
          setShowCreateModal(false);
          setOpenId(id);
        }}
      />
      <ExerciseSheet exerciseId={openId} onClose={() => setOpenId(null)} />

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <Input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search exercises…"
          className="pl-9"
        />
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {(['CHEST', 'BACK', 'SHOULDERS', 'BICEPS', 'TRICEPS', 'QUADS', 'HAMSTRINGS', 'GLUTES', 'CORE', 'CALVES'] as MuscleGroup[]).map(
          (m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMuscleFilter(muscleFilter === m ? '' : m)}
              aria-pressed={muscleFilter === m}
              className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                muscleFilter === m
                  ? 'text-white border-transparent'
                  : 'text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-gray-400'
              }`}
              style={muscleFilter === m ? { backgroundColor: MUSCLE_GROUP_COLORS[m] } : {}}
            >
              {MUSCLE_GROUP_LABELS[m]}
            </button>
          ),
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : (
        <div className="divide-y divide-gray-200/80 overflow-hidden rounded-[20px] border border-gray-200/70 bg-white dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-gray-900">
          {exercises.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-500">No exercises found.</div>
          ) : (
            exercises.map((ex) => (
              <button key={ex.id} type="button" onClick={() => setOpenId(ex.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
                <div
                  className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: MUSCLE_GROUP_COLORS[ex.primaryMuscle] + '20' }}
                >
                  <Dumbbell className="h-4 w-4" style={{ color: MUSCLE_GROUP_COLORS[ex.primaryMuscle] }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{ex.name}</p>
                  <p className="text-xs text-gray-500">
                    {MUSCLE_GROUP_LABELS[ex.primaryMuscle]}
                    {ex.secondaryMuscles?.length > 0 && ` · ${ex.secondaryMuscles.slice(0, 2).map((m) => MUSCLE_GROUP_LABELS[m as MuscleGroup]).join(', ')}`}
                  </p>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 shrink-0">
                  {(EQUIPMENT_LABELS[ex.equipment] ?? ex.equipment).toLowerCase()}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
              </button>
            ))
          )}
        </div>
      )}

      {data?.meta && (
        <p className="text-xs text-center text-gray-400">{data.meta.total} exercises in library</p>
      )}
    </div>
  );
}
