'use client';

import { useParams, useRouter } from 'next/navigation';
import { PageHeader } from '@/components/layout/PageHeader';
import { Sheet } from '@/components/ui/Sheet';
import {
  ExerciseDetail, ExerciseEdit, exerciseSubtitle, useExercise, useExerciseEditStep, useOwnsExercise,
} from '@/components/progress/ExerciseDetail';

/**
 * Deep link to one exercise. In the app an exercise opens as a sheet over the
 * list it came from (ExerciseSheet); this page is the same content for a
 * shared or bookmarked URL.
 */
export default function ExerciseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const e = useExercise(id).data?.data;
  const owns = useOwnsExercise(e);
  const { editing, startEdit, stopEdit } = useExerciseEditStep();

  return (
    <div className="space-y-5">
      <PageHeader title={e?.name ?? 'Exercise'} subtitle={exerciseSubtitle(e)} back="/exercises" />
      <ExerciseDetail id={id} onEdit={owns ? startEdit : undefined} onDeleted={() => router.replace('/exercises')} />
      <Sheet open={editing && !!e} onClose={stopEdit} title="Edit exercise" detents={['full']}>
        {e && <ExerciseEdit exercise={e} onDone={stopEdit} />}
      </Sheet>
    </div>
  );
}
