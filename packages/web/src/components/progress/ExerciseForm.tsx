'use client';

import { useState } from 'react';
import {
  MUSCLE_GROUP_LABELS,
  ALL_MUSCLE_GROUPS,
  ALL_EQUIPMENT,
  EQUIPMENT_LABELS,
  ALL_EXERCISE_CATEGORIES,
  EXERCISE_CATEGORY_LABELS,
} from '@fittrackr/shared';
import type { MuscleGroup, ExerciseCategory, Equipment } from '@fittrackr/shared';
import { Button } from '@/components/ui/Button';

export interface ExerciseFormValues {
  name: string;
  category: ExerciseCategory;
  primaryMuscle: MuscleGroup;
  equipment: Equipment;
}

const fieldClass =
  'block w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-[15px] focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.06] dark:text-gray-100';

/**
 * Name, category, muscle and equipment — the fields a custom exercise has.
 * One form for New (Library) and Edit (the exercise sheet), so the two
 * cannot drift the way the hand-written enum lists once did.
 */
export function ExerciseForm({
  initial,
  submitLabel,
  pendingLabel,
  isPending,
  error,
  onSubmit,
}: {
  initial?: Partial<ExerciseFormValues>;
  submitLabel: string;
  pendingLabel: string;
  isPending: boolean;
  error?: unknown;
  onSubmit: (v: ExerciseFormValues) => void;
}) {
  const [form, setForm] = useState<ExerciseFormValues>({
    name: initial?.name ?? '',
    category: initial?.category ?? 'COMPOUND',
    primaryMuscle: initial?.primaryMuscle ?? 'CHEST',
    equipment: initial?.equipment ?? 'BARBELL',
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (form.name.trim()) onSubmit({ ...form, name: form.name.trim() });
      }}
    >
      <label className="block space-y-1.5">
        <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">Name</span>
        <input
          type="text"
          required
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="e.g. Barbell Back Squat"
          className={fieldClass}
        />
      </label>
      <label className="block space-y-1.5">
        <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">Category</span>
        <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as ExerciseCategory }))} className={fieldClass}>
          {ALL_EXERCISE_CATEGORIES.map((v) => <option key={v} value={v}>{EXERCISE_CATEGORY_LABELS[v]}</option>)}
        </select>
      </label>
      <label className="block space-y-1.5">
        <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">Primary muscle</span>
        <select value={form.primaryMuscle} onChange={(e) => setForm((f) => ({ ...f, primaryMuscle: e.target.value as MuscleGroup }))} className={fieldClass}>
          {ALL_MUSCLE_GROUPS.map((v) => <option key={v} value={v}>{MUSCLE_GROUP_LABELS[v]}</option>)}
        </select>
      </label>
      <label className="block space-y-1.5">
        <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">Equipment</span>
        <select value={form.equipment} onChange={(e) => setForm((f) => ({ ...f, equipment: e.target.value as Equipment }))} className={fieldClass}>
          {ALL_EQUIPMENT.map((v) => <option key={v} value={v}>{EQUIPMENT_LABELS[v]}</option>)}
        </select>
      </label>
      {error != null && (
        <p className="text-sm text-rose-500 dark:text-rose-400">
          {error instanceof Error ? error.message : 'Something went wrong. Please try again.'}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" isLoading={isPending} disabled={!form.name.trim()}>
        {isPending ? pendingLabel : submitLabel}
      </Button>
    </form>
  );
}
