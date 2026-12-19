'use client';

import { useEffect, useState, useRef, type ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
// All four of these lists (labels, categories, the muscle dropdown and the
// filter chips) used to be local copies of the enums. They are shared now, so
// a muscle group added to the library appears here without a second edit.
import {
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUP_COLORS,
  ALL_MUSCLE_GROUPS,
  PRIMARY_MUSCLE_GROUPS,
  ALL_EQUIPMENT,
  EQUIPMENT_LABELS,
  ALL_EXERCISE_CATEGORIES,
  EXERCISE_CATEGORY_LABELS,
} from '@fittrackr/shared';
import type { Exercise, MuscleGroup } from '@fittrackr/shared';
import { Search, Dumbbell, ChevronRight, Plus, X, Check } from 'lucide-react';

interface ExerciseSearchFormProps {
  onSelect: (exercise: Exercise) => void;
  placeholder?: string;
  /** Shown before anything is typed or filtered (recents, suggestions). */
  idle?: ReactNode;
  /**
   * Controlled create step. When given, the form does not draw its own
   * "New Exercise" header — the host (a Sheet) shows it with a back chevron.
   */
  createOpen?: boolean;
  onCreateOpenChange?: (open: boolean) => void;
  /**
   * Search field at the BOTTOM, results stacking up from it — Spotlight style,
   * in the thumb zone (Round 3, G.2). Default on: every host is a sheet.
   */
  searchAtBottom?: boolean;
  /**
   * For Swap: before anything is typed, offer 4–6 alternatives for the same
   * muscle, same equipment first (Round 3, I). Used when `idle` is not given.
   */
  alternativesFor?: { exerciseId?: string; primaryMuscle?: string; equipment?: string };
}

/** Same muscle, same equipment first, never the exercise being replaced. */
function Alternatives({ forEx, onSelect }: { forEx: NonNullable<ExerciseSearchFormProps['alternativesFor']>; onSelect: (e: Exercise) => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ['exercises', 'alternatives', forEx.primaryMuscle],
    queryFn: () => apiFetch<{ data: Exercise[] }>(`/exercises?muscle=${forEx.primaryMuscle}&limit=30`),
    enabled: !!forEx.primaryMuscle,
    staleTime: 5 * 60_000,
  });
  if (!forEx.primaryMuscle) return null;
  const list = (data?.data ?? [])
    .filter((e) => e.id !== forEx.exerciseId)
    .sort((a, b) => Number(b.equipment === forEx.equipment) - Number(a.equipment === forEx.equipment))
    .slice(0, 6);
  if (isLoading) return <div className="flex justify-center py-4"><Spinner /></div>;
  if (list.length === 0) return null;
  return (
    <section>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        Alternatives · {MUSCLE_GROUP_LABELS[forEx.primaryMuscle as MuscleGroup] ?? forEx.primaryMuscle}
      </h3>
      <ResultList list={list} onSelect={onSelect} />
    </section>
  );
}

function ResultList({ list, onSelect, footer }: { list: Exercise[]; onSelect: (e: Exercise) => void; footer?: ReactNode }) {
  return (
    <div className="surface divide-y divide-black/5 overflow-hidden rounded-2xl dark:divide-white/5">
      {list.map((ex) => (
        <button
          key={ex.id}
          type="button"
          onClick={() => onSelect(ex)}
          className="flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
        >
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            style={{ backgroundColor: MUSCLE_GROUP_COLORS[ex.primaryMuscle] + '20' }}
          >
            <Dumbbell className="h-4 w-4" style={{ color: MUSCLE_GROUP_COLORS[ex.primaryMuscle] }} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium">{ex.name}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {MUSCLE_GROUP_LABELS[ex.primaryMuscle]} · {ex.equipment.toLowerCase().replace(/_/g, ' ')}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
        </button>
      ))}
      {footer}
    </div>
  );
}

interface CreateForm {
  name: string;
  primaryMuscle: MuscleGroup;
  equipment: string;
  category: string;
}

export function ExerciseSearchForm({
  onSelect,
  placeholder = 'Search exercises…',
  idle,
  createOpen,
  onCreateOpenChange,
  searchAtBottom = true,
  alternativesFor,
}: ExerciseSearchFormProps) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState('');
  const [ownCreate, setOwnCreate] = useState(false);
  const controlled = createOpen !== undefined;
  const showCreate = controlled ? createOpen : ownCreate;
  const setShowCreate = (v: boolean) => (controlled ? onCreateOpenChange?.(v) : setOwnCreate(v));
  const [createForm, setCreateForm] = useState<CreateForm>({
    name: '',
    primaryMuscle: 'CHEST',
    equipment: 'BARBELL',
    category: 'COMPOUND',
  });
  const inputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['exercises', query, muscleFilter],
    queryFn: () =>
      apiFetch<{ data: Exercise[]; meta: any }>(
        `/exercises?search=${encodeURIComponent(query)}&muscle=${muscleFilter}&limit=30`,
      ),
    enabled: query.length > 0 || !!muscleFilter,
    staleTime: 30_000,
  });

  const createMutation = useMutation({
    mutationFn: (body: CreateForm) =>
      apiFetch<{ data: Exercise }>('/exercises', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['exercises'] });
      setShowCreate(false);
      onSelect(res.data);
    },
  });

  const exercises = data?.data ?? [];
  const hasSearched = query.length > 0 || !!muscleFilter;
  const noResults = hasSearched && !isLoading && exercises.length === 0;

  function openCreate() {
    setCreateForm((f) => ({ ...f, name: query }));
    setShowCreate(true);
  }

  const rootRef = useRef<HTMLDivElement>(null);
  // Results stack up from the field: keep the newest view at the bottom.
  useEffect(() => {
    if (!searchAtBottom || !hasSearched) return;
    const body = rootRef.current?.closest('[data-sheet-body]');
    if (body) body.scrollTop = body.scrollHeight;
  }, [searchAtBottom, hasSearched, exercises.length]);

  const searchBox = (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <Input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        className="pl-9"
        // At the bottom it waits for a tap: focusing raises the keyboard and
        // grows the sheet, which should be the user's move (G.1).
        autoFocus={!searchAtBottom}
      />
    </div>
  );

  const chips = (
    <div className={searchAtBottom ? '-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none]' : 'flex flex-wrap gap-1.5'} data-no-sheet-drag={searchAtBottom || undefined}>
      {PRIMARY_MUSCLE_GROUPS.map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => setMuscleFilter(muscleFilter === m ? '' : m)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs transition-colors ${
            muscleFilter === m
              ? 'border-transparent text-white'
              : 'border-gray-200 text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:text-gray-300'
          }`}
          style={muscleFilter === m ? { backgroundColor: MUSCLE_GROUP_COLORS[m] } : {}}
        >
          {MUSCLE_GROUP_LABELS[m]}
        </button>
      ))}
    </div>
  );

  const createButton = (
    <button
      type="button"
      onClick={openCreate}
      className="flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-left text-indigo-600 transition-colors hover:bg-black/[0.03] dark:text-indigo-400 dark:hover:bg-white/[0.04]"
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/40">
        <Plus className="h-4 w-4" />
      </div>
      <span className="text-sm font-medium">Create new exercise…</span>
    </button>
  );

  const listPart = (
    <>
      {isLoading && (
        <div className="flex justify-center py-4">
          <Spinner />
        </div>
      )}
      {noResults && (
        <div className="space-y-2 py-4 text-center">
          <p className="text-sm text-gray-500">No exercises found for &quot;{query}&quot;</p>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-800 dark:text-indigo-400"
          >
            <Plus className="h-4 w-4" />
            Create &quot;{query}&quot;
          </button>
        </div>
      )}
      {exercises.length > 0 && <ResultList list={exercises} onSelect={onSelect} footer={createButton} />}
      {!hasSearched && (idle ?? (alternativesFor ? <Alternatives forEx={alternativesFor} onSelect={onSelect} /> : null))}
      {!hasSearched && (
        <button
          type="button"
          onClick={openCreate}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 py-2.5 text-sm font-medium text-indigo-600 transition-colors hover:bg-indigo-50 dark:border-indigo-700 dark:text-indigo-400 dark:hover:bg-indigo-950/20"
        >
          <Plus className="h-4 w-4" />
          Create new exercise
        </button>
      )}
    </>
  );

  const selectClass = 'w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';

  return (
    <div className={searchAtBottom && !showCreate ? 'flex min-h-full flex-col' : 'space-y-3'}>
      {!showCreate ? (
        searchAtBottom ? (
          <div ref={rootRef} className="flex flex-1 flex-col justify-end gap-3">
            {listPart}
            <div className="sticky bottom-0 z-10 -mx-5 space-y-2 px-5 pb-1 pt-2" style={{ background: 'linear-gradient(to bottom, transparent, var(--glass-solid) 10px)' }}>
              {chips}
              {searchBox}
            </div>
          </div>
        ) : (
          <>
            {searchBox}
            {chips}
            {listPart}
          </>
        )
      ) : (
        /* ── Create form ── */
        <div className="space-y-3">
          {!controlled && <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">New Exercise</p>
            <button aria-label="Close"
              type="button"
              onClick={() => setShowCreate(false)}
              className="p-1 text-gray-400 hover:text-gray-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>}

          <div>
            <label className="text-xs font-medium text-gray-500 dark:text-gray-400 block mb-1">Name</label>
            <Input
              autoFocus
              value={createForm.name}
              onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Incline Dumbbell Press"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400 block mb-1">Primary Muscle</label>
              <select
                value={createForm.primaryMuscle}
                onChange={(e) => setCreateForm((f) => ({ ...f, primaryMuscle: e.target.value as MuscleGroup }))}
                className={selectClass}
              >
                {ALL_MUSCLE_GROUPS.map((m) => (
                  <option key={m} value={m}>{MUSCLE_GROUP_LABELS[m]}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400 block mb-1">Equipment</label>
              <select
                value={createForm.equipment}
                onChange={(e) => setCreateForm((f) => ({ ...f, equipment: e.target.value }))}
                className={selectClass}
              >
                {ALL_EQUIPMENT.map((eq) => (
                  <option key={eq} value={eq}>{EQUIPMENT_LABELS[eq]}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-gray-500 dark:text-gray-400 block mb-1">Category</label>
            <div className="flex gap-1.5 flex-wrap">
              {ALL_EXERCISE_CATEGORIES.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCreateForm((f) => ({ ...f, category: k }))}
                  className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-colors ${
                    createForm.category === k
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-gray-400'
                  }`}
                >
                  {EXERCISE_CATEGORY_LABELS[k]}
                </button>
              ))}
            </div>
          </div>

          {createMutation.isError && (
            <p className="text-xs text-red-500">
              {(createMutation.error as Error)?.message || 'Failed to create exercise.'}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="flex-1 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => createMutation.mutate(createForm)}
              disabled={!createForm.name.trim() || createMutation.isPending}
              className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
            >
              {createMutation.isPending ? <Spinner /> : <Check className="h-4 w-4" />}
              {createMutation.isPending ? 'Creating…' : 'Create & Add'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
