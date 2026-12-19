'use client';

import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Camera, ImageIcon, Plus, Sparkles, X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { todayString } from '@/lib/utils';
import { draftKey, type Draft } from '@/lib/workout-draft';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { WorkoutType } from '@fittrackr/shared';

interface AiWorkout {
  name: string;
  workoutType: WorkoutType;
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
}

function toDraft(w: AiWorkout, logDate: string, generated: boolean): Draft {
  return {
    title: w.name,
    workoutType: w.workoutType,
    logDate,
    sourceLabel: generated ? 'AI generated' : 'Imported from a screenshot',
    planRepRanges: generated,
    exercises: w.exercises.map((e) => ({
      key: draftKey(),
      name: e.name,
      sets: e.sets,
      reps: String(e.reps ?? ''),
      rpe: e.rpe,
      notes: e.notes,
      primaryMuscle: e.primaryMuscle,
      equipment: e.equipment,
      category: e.category,
    })),
  };
}

const TYPES: Array<WorkoutType | ''> = ['', 'PUSH', 'PULL', 'LEGS', 'UPPER', 'LOWER', 'FULL_BODY', 'CUSTOM'];

/** AI generate, as a step inside the Start sheet. The result goes to the preview. */
export function AiGenerateStep({ onDraft }: { onDraft: (d: Draft) => void }) {
  const [workoutType, setWorkoutType] = useState<WorkoutType | ''>('');
  const [preferences, setPreferences] = useState('');
  const gen = useMutation({
    mutationFn: () =>
      apiFetch<{ data: AiWorkout }>('/workouts/ai-generate', {
        method: 'POST',
        body: JSON.stringify({ workoutType: workoutType || undefined, preferences: preferences || undefined }),
      }),
    onSuccess: (res) => onDraft(toDraft(res.data, todayString(), true)),
  });

  return (
    <div className="space-y-4 pb-2">
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Type</p>
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map((t) => (
            <button key={t || 'any'} type="button" onClick={() => setWorkoutType(t)} aria-pressed={workoutType === t}
              className={workoutType === t
                ? 'rounded-full bg-indigo-500 px-3 py-1.5 text-sm font-semibold text-white'
                : 'rounded-full bg-black/5 px-3 py-1.5 text-sm font-semibold dark:bg-white/[0.07]'}>
              {t === '' ? 'Any' : WORKOUT_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Anything to know?</span>
        <textarea value={preferences} onChange={(e) => setPreferences(e.target.value)} rows={3}
          placeholder="Focus on chest, no barbell today, 45 minutes…"
          className="w-full resize-none rounded-2xl border border-black/10 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.04]" />
      </label>
      {gen.isError && (
        <p className="text-sm text-rose-500">{(gen.error as Error)?.message || 'Generation failed. Check your AI key in Settings.'}</p>
      )}
      <Button size="lg" className="w-full" onClick={() => gen.mutate()} isLoading={gen.isPending}>
        {!gen.isPending && <Sparkles className="h-4 w-4" />}
        {gen.isPending ? 'Generating…' : 'Generate'}
      </Button>
    </div>
  );
}

/**
 * Shrink before upload: a phone screenshot is 1-3 MB and base64 adds a third,
 * which blew the API's body limit. 1536px long edge is what the vision model
 * reads anyway; JPEG 0.85 keeps digits legible. Falls back to the original.
 */
function downscaleImage(file: File): Promise<string> {
  const MAX_EDGE = 1536;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const original = reader.result as string;
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
          if (scale === 1 && original.length < 900_000) return resolve(original);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(original);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } catch {
          resolve(original);
        }
      };
      img.onerror = () => resolve(original);
      img.src = original;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

/**
 * Import from screenshots, as a step inside the Start sheet. An import is a
 * transcript of a session already done, so it asks which day it was and never
 * touches rep-range preferences (handoff: an imported back-off day used to
 * retarget the exercise).
 */
export function ImportStep({ onDraft }: { onDraft: (d: Draft) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [images, setImages] = useState<string[]>([]);
  const [date, setDate] = useState(todayString());
  const imp = useMutation({
    mutationFn: () =>
      apiFetch<{ data: AiWorkout }>('/workouts/ai-import', { method: 'POST', body: JSON.stringify({ images }) }),
    onSuccess: (res) => onDraft(toDraft(res.data, date, false)),
  });

  async function add(files: FileList | null) {
    if (!files) return;
    for (const f of Array.from(files)) {
      const b64 = await downscaleImage(f);
      if (b64) setImages((p) => [...p, b64]);
    }
  }

  return (
    <div className="space-y-4 pb-2">
      <input ref={fileRef} type="file" accept="image/*" multiple className="hidden"
        onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {images.map((img, i) => (
            <div key={i} className="relative aspect-video overflow-hidden rounded-xl border border-black/10 dark:border-white/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img} alt={`Screenshot ${i + 1}`} className="h-full w-full object-cover" />
              <button type="button" aria-label={`Remove screenshot ${i + 1}`} onClick={() => setImages((p) => p.filter((_, j) => j !== i))}
                className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white">
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={() => fileRef.current?.click()}
        className={images.length === 0
          ? 'flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-indigo-300/70 py-8 text-indigo-600 dark:border-indigo-500/30 dark:text-indigo-300'
          : 'flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-indigo-300/50 py-2.5 text-sm text-indigo-600 dark:border-indigo-500/20 dark:text-indigo-300'}>
        {images.length === 0 ? (
          <>
            <ImageIcon className="h-8 w-8" />
            <span className="text-sm font-medium">Choose screenshots</span>
            <span className="text-xs text-gray-500">Several at once is fine</span>
          </>
        ) : (
          <>
            <Plus className="h-4 w-4" /> Add more
          </>
        )}
      </button>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="font-medium">Day it was done</span>
        <input type="date" value={date} max={todayString()} onChange={(e) => e.target.value && setDate(e.target.value)}
          className="rounded-full bg-black/5 px-3 py-1.5 text-sm dark:bg-white/[0.07]" />
      </label>
      {imp.isError && (
        <p className="text-sm text-rose-500">{(imp.error as Error)?.message || 'Import failed. Check your AI key in Settings.'}</p>
      )}
      {images.length > 0 && (
        <Button size="lg" className="w-full" onClick={() => imp.mutate()} isLoading={imp.isPending}>
          {!imp.isPending && <Camera className="h-4 w-4" />}
          {imp.isPending ? 'Reading…' : `Read ${images.length === 1 ? 'screenshot' : `${images.length} screenshots`}`}
        </Button>
      )}
    </div>
  );
}
