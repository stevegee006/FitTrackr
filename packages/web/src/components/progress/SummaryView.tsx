'use client';

import { useState } from 'react';
import { todayString } from '@/lib/utils';
import { weekStart as mondayOf } from '@/lib/streak';
import { Sheet } from '@/components/ui/Sheet';
import { WeekCard } from './WeekCard';
import { RecapView } from './RecapView';
import { UnderTarget, AllMuscles } from './MuscleVolume';
import { Highlights, CoachCard } from './SummaryCards';
import { CoachReviewView } from './CoachReviewView';
import { ExerciseSheet } from './ExerciseSheet';

/**
 * Progress > Summary (Round 2, D.1) — replaces Overview, Recap, Awards and
 * Coach as tabs. Four cards, each a door to a sheet:
 *
 *   1. the week (swipe for earlier weeks) → full recap
 *   2. the muscles furthest under target → every muscle
 *   3. recent PRs → the exercise
 *   4. the coach's one-line takeaway → the full review
 */
export function SummaryView() {
  const [week, setWeek] = useState(() => mondayOf(todayString()));
  const [sheet, setSheet] = useState<'recap' | 'muscles' | 'coach' | null>(null);
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  const close = () => setSheet(null);

  return (
    <div className="space-y-4">
      <WeekCard week={week} onWeek={setWeek} onOpen={() => setSheet('recap')} />
      <UnderTarget onAll={() => setSheet('muscles')} />
      <Highlights onOpen={setExerciseId} />
      <CoachCard onOpen={() => setSheet('coach')} />

      <Sheet open={sheet === 'recap'} onClose={close} title="Weekly recap" detents={['full']}>
        {/* Keyed by week: the recap opens on the week the card shows. */}
        <RecapView key={week} initialWeek={week} showTitle={false} />
      </Sheet>
      <Sheet open={sheet === 'muscles'} onClose={close} title="All muscles" detents={['half', 'full']} initial="full">
        <AllMuscles />
      </Sheet>
      <Sheet open={sheet === 'coach'} onClose={close} title="Coach" detents={['full']}>
        <CoachReviewView autoGenerate={false} />
      </Sheet>
      <ExerciseSheet exerciseId={exerciseId} onClose={() => setExerciseId(null)} />
    </div>
  );
}
