'use client';

import { useEffect } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { ExerciseDetail, ExerciseEdit, exerciseSubtitle, useExercise, useExerciseEditStep, useOwnsExercise } from './ExerciseDetail';

/**
 * An exercise over the list it was opened from (Round 2, B.2). It used to be
 * a page, which lost the list's scroll position and lit the Plan tab when
 * opened from Progress. Edit is a pushed step inside the same sheet.
 */
export function ExerciseSheet({ exerciseId, onClose }: { exerciseId: string | null; onClose: () => void }) {
  const ex = useExercise(exerciseId);
  const e = ex.data?.data;
  const owns = useOwnsExercise(e);
  const { editing, startEdit, stopEdit } = useExerciseEditStep();

  // A different exercise always opens on its detail, not a stale edit step.
  useEffect(() => stopEdit(), [exerciseId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet
      open={exerciseId != null}
      onClose={onClose}
      detents={['full']}
      title={editing ? 'Edit exercise' : (e?.name ?? 'Exercise')}
      description={editing ? undefined : exerciseSubtitle(e)}
      ariaLabel="Exercise"
      onBack={editing ? stopEdit : undefined}
    >
      {exerciseId &&
        (editing && e ? (
          <ExerciseEdit exercise={e} onDone={stopEdit} />
        ) : (
          <ExerciseDetail id={exerciseId} onEdit={owns ? startEdit : undefined} onDeleted={onClose} />
        ))}
    </Sheet>
  );
}
