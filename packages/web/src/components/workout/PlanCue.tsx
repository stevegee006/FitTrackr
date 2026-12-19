'use client';

import { useState } from 'react';

/**
 * The program's coaching cue for one exercise, under its name (Round 3, H.2).
 *
 * Italic and tagged "Plan" so it never reads as the athlete's own note (the
 * amber one, below the header). Two lines until tapped. Editable: the edit is
 * saved to this workout, and — when the exercise still matches a program
 * exercise — can be saved to the program for the remaining weeks (H.3).
 *
 * Every click stops propagation: the card header this sits in collapses the
 * exercise on click.
 */
export function PlanCue({
  cue,
  canSaveToProgram,
  onSave,
  disabled,
}: {
  cue: string;
  canSaveToProgram: boolean;
  /** Resolves when saved; an empty string clears the cue. */
  onSave: (text: string, toProgram: boolean) => Promise<void>;
  disabled?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(cue);
  const [busy, setBusy] = useState<null | 'workout' | 'program'>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (toProgram: boolean) => {
    setBusy(toProgram ? 'program' : 'workout');
    setError(null);
    try {
      await onSave(draft.trim(), toProgram);
      setEditing(false);
    } catch (e) {
      setError((e as Error)?.message || 'Could not save the cue.');
    } finally {
      setBusy(null);
    }
  };

  if (editing) {
    const changed = draft.trim() !== cue.trim();
    return (
      <div className="mt-1.5 space-y-2" onClick={(e) => e.stopPropagation()}>
        <textarea
          autoFocus
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={1000}
          aria-label="Program cue"
          className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm italic focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => save(false)}
            disabled={busy != null || !changed}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
          >
            {busy === 'workout' ? 'Saving…' : 'Save'}
          </button>
          {canSaveToProgram && (
            <button
              type="button"
              onClick={() => save(true)}
              disabled={busy != null || !changed}
              className="rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-semibold text-indigo-700 disabled:opacity-40 dark:border-indigo-800 dark:text-indigo-300"
            >
              {busy === 'program' ? 'Saving…' : 'Save to program'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setDraft(cue);
              setError(null);
            }}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-gray-600 dark:border-gray-600 dark:text-gray-300"
          >
            Cancel
          </button>
        </div>
        {canSaveToProgram && (
          <p className="text-xs text-gray-500 dark:text-gray-400">Save to program updates this day for the remaining weeks.</p>
        )}
        {error && <p className="text-xs text-red-500">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-1 flex items-start gap-1.5" onClick={(e) => e.stopPropagation()}>
      <span className="mt-px shrink-0 rounded bg-indigo-500/15 px-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
        Plan
      </span>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className={`w-full text-left text-xs italic text-gray-600 dark:text-gray-300 ${expanded ? 'whitespace-pre-wrap' : 'line-clamp-2'}`}
        >
          {cue}
        </button>
        {expanded && !disabled && (
          <button
            type="button"
            onClick={() => {
              setDraft(cue);
              setEditing(true);
            }}
            className="mt-0.5 text-xs font-medium text-indigo-600 dark:text-indigo-400"
          >
            Edit cue
          </button>
        )}
      </div>
    </div>
  );
}
