/**
 * Tests for the related-lift starting load (Round 3, I.2): a first
 * conventional deadlift borrows from the RDL, and a split squat does not
 * borrow from a back squat. Plain node script, run by
 * `pnpm --filter @fittrackr/api test`.
 */
import { pickRelatedLift, relatedScore, SUGGESTION_FACTOR } from '../dist/services/related-lift.js';

let pass = 0;
const failures = [];

function eq(label, got, want) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else failures.push(`${label}\n    got  ${g}\n    want ${w}`);
}

const lift = (id, name, equipment, primaryMuscle, weightKg = 0, logDate = '2026-12-01', reps = 8) =>
  ({ id, name, equipment, primaryMuscle, weightKg, logDate, reps });

const deadlift = lift('dl', 'Conventional Deadlift', 'BARBELL', 'HAMSTRINGS');

// The reported case: no deadlift history, an RDL and a trap-bar pull logged.
{
  const got = pickRelatedLift(deadlift, [
    lift('rdl', 'Romanian Deadlift', 'BARBELL', 'HAMSTRINGS', 100, '2026-12-10'),
    lift('bss', 'Bulgarian Split Squat', 'DUMBBELL', 'QUADS', 30, '2026-12-12'),
    lift('bench', 'Barbell Bench Press', 'BARBELL', 'CHEST', 90, '2026-12-14'),
  ]);
  eq('deadlift borrows from the RDL', got?.fromExerciseId, 'rdl');
  eq('scaled down, never up', got?.weightKg, 100 * SUGGESTION_FACTOR);
  eq('keeps the source set for the label', [got?.sourceWeightKg, got?.sourceReps], [100, 8]);
}
{
  const got = pickRelatedLift(deadlift, [
    lift('tb', 'Trap Bar Deadlift', 'OTHER', 'GLUTES', 140, '2026-11-01'),
  ]);
  eq('a trap bar pull counts as family despite other equipment', got?.fromExerciseId, 'tb');
}
{
  // Same score: the more recent session wins.
  const got = pickRelatedLift(deadlift, [
    lift('rdl1', 'Romanian Deadlift', 'BARBELL', 'HAMSTRINGS', 100, '2026-10-01'),
    lift('rdl2', 'Romanian Deadlift (paused)', 'BARBELL', 'HAMSTRINGS', 90, '2026-12-01'),
  ]);
  eq('tie goes to the most recent', got?.fromExerciseId, 'rdl2');
}

// Things that must NOT borrow.
{
  const bss = lift('bss', 'Bulgarian Split Squat', 'DUMBBELL', 'QUADS');
  eq('split squat does not borrow from a back squat',
    pickRelatedLift(bss, [lift('sq', 'Barbell Back Squat', 'BARBELL', 'QUADS', 120)]), null);
  eq('nothing related → null', pickRelatedLift(deadlift, [lift('curl', 'Hammer Curl', 'DUMBBELL', 'BICEPS', 20)]), null);
  eq('no candidates → null', pickRelatedLift(deadlift, []), null);
  eq('a bodyweight (0 kg) relative is skipped',
    pickRelatedLift(deadlift, [lift('rdl', 'Romanian Deadlift', 'BARBELL', 'HAMSTRINGS', 0)]), null);
  eq('never itself', relatedScore(deadlift, { ...deadlift }), 0);
}
{
  // A shared word on the same equipment and muscle is enough outside a family.
  const inc = lift('idb', 'Incline Dumbbell Fly', 'DUMBBELL', 'CHEST');
  const got = pickRelatedLift(inc, [lift('fly', 'Dumbbell Fly', 'DUMBBELL', 'CHEST', 14)]);
  eq('same word + equipment + muscle borrows', got?.fromExerciseId, 'fly');
  eq('but not across equipment',
    pickRelatedLift(inc, [lift('cfly', 'Cable Fly', 'CABLE', 'CHEST', 20)]), null);
}

if (failures.length) {
  console.error(`\n${failures.length} FAILED:\n`);
  for (const f of failures) console.error(`  ${f}\n`);
  console.error(`${pass} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`related-lift: ${pass} passed`);
