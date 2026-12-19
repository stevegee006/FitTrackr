'use client';

import { useCallback } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { useFeedback } from '@/providers/FeedbackProvider';
import type { Program, ProgramEdit } from '@fittrackr/shared';

/**
 * Everything that shows a program, so a change lands everywhere at once —
 * Today's Up Next read a stale plan after a swap (Round 2, F.2).
 */
export function invalidatePrograms(qc: QueryClient) {
  for (const k of ['programs', 'program-active', 'program-summary']) void qc.invalidateQueries({ queryKey: [k] });
}

interface EditResult {
  applied: Array<{ matched: number; warning?: string }>;
}

/**
 * Apply edits to a program, then offer Undo.
 *
 * The edit is saved at once (a swap is not destructive enough to hold for
 * six seconds, and the day sheet should show the result), and Undo puts the
 * plan back exactly as it was — the whole `programData` snapshot, not a
 * reverse edit, so swapping X → Y and back cannot merge with a Y that was
 * already there.
 */
export function useProgramEdit() {
  const qc = useQueryClient();
  const { toast } = useFeedback();

  return useCallback(
    async (program: Program, edits: ProgramEdit[], message: string): Promise<EditResult | null> => {
      const before = program.programData;
      let res: { data: EditResult };
      try {
        res = await apiFetch<{ data: EditResult }>(`/programs/${program.id}/edits`, {
          method: 'PATCH',
          body: JSON.stringify({ edits }),
        });
      } catch (e) {
        toast({ message: (e as Error)?.message || 'Could not change the program.', tone: 'error' });
        return null;
      }
      invalidatePrograms(qc);
      const matched = res.data.applied.reduce((n, a) => n + a.matched, 0);
      if (matched === 0) {
        toast({ message: res.data.applied[0]?.warning ?? 'Nothing matched — nothing changed.', tone: 'info' });
        return res.data;
      }
      toast({
        message,
        tone: 'success',
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: () => {
            void apiFetch(`/programs/${program.id}`, { method: 'PATCH', body: JSON.stringify({ programData: before }) })
              .then(() => {
                invalidatePrograms(qc);
                toast('Change undone');
              })
              .catch(() => toast({ message: 'Could not undo.', tone: 'error' }));
          },
        },
      });
      return res.data;
    },
    [qc, toast],
  );
}
