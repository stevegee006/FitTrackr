/**
 * Tests for strength-vs-cardio classification and import dedupe (Round 2,
 * D.2). Run via `pnpm --filter @fittrackr/api test`.
 */
import {
  sessionKind, dedupeImported, isSameImportedSession, trainingDates, countsAsTrainingDay,
} from '../dist/services/session-kind.js';

let pass = 0;
const failures = [];
function eq(label, got, want) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else failures.push(`${label}\n    got  ${g}\n    want ${w}`);
}

const done = '2026-12-14T18:00:00.000Z';
const set = (isCompleted = true) => ({ reps: 8, weightKg: 60, isCompleted });

// ─── sessionKind ──────────────────────────────────────────────────────────────
eq('logged push with a ticked set is strength',
  sessionKind({ workoutType: 'PUSH', source: 'MANUAL', completedAt: done, sets: [set()] }), 'strength');
eq('legacy finished session with nothing ticked still counts (performed rule)',
  sessionKind({ workoutType: 'PUSH', source: 'MANUAL', completedAt: done, sets: [set(false)] }), 'strength');
eq('unfinished / planned session is neither',
  sessionKind({ workoutType: 'PUSH', source: 'MANUAL', completedAt: null, sets: [set(false)] }), 'none');
eq('finished but empty is neither',
  sessionKind({ workoutType: 'PUSH', source: 'MANUAL', completedAt: done, sets: [] }), 'none');
eq('logged CARDIO session is cardio',
  sessionKind({ workoutType: 'CARDIO', source: 'MANUAL', completedAt: done, sets: [set()] }), 'cardio');
eq('imported walk is cardio',
  sessionKind({ workoutType: 'CARDIO', source: 'HEALTHKIT', name: 'Outdoor Walk', completedAt: done, sets: [] }), 'cardio');
eq('imported 0-set Strength Training is neither',
  sessionKind({ workoutType: 'CARDIO', source: 'HEALTHKIT', name: 'Strength Training', completedAt: done, sets: [] }), 'none');
eq('imported Functional Strength is neither',
  sessionKind({ workoutType: 'CARDIO', source: 'HEALTHKIT', name: 'Functional Strength', completedAt: done }), 'none');

// ─── countsAsTrainingDay ─────────────────────────────────────────────────────
eq('strength counts', countsAsTrainingDay('strength', false), true);
eq('cardio does not count by default', countsAsTrainingDay('cardio', false), false);
eq('cardio counts when opted in', countsAsTrainingDay('cardio', true), true);
eq('none never counts', countsAsTrainingDay('none', true), false);

// ─── dedupe ──────────────────────────────────────────────────────────────────
const walk = (id, completedAt, durationMin = 27, extra = {}) => ({
  id, source: 'HEALTHKIT', workoutType: 'CARDIO', name: 'Outdoor Walk',
  logDate: new Date('2026-12-14T00:00:00Z'), durationMin, completedAt: new Date(completedAt), ...extra,
});
const a = walk('a', '2026-12-14T18:00:00Z');
const b = walk('b', '2026-12-14T18:01:30Z');
const c = walk('c', '2026-12-14T18:03:00Z');
const d = walk('d', '2026-12-14T18:00:00Z', 40);
eq('same walk 90s apart is a duplicate', isSameImportedSession(a, b), true);
eq('3 minutes apart is not', isSameImportedSession(a, c), false);
eq('different duration is not', isSameImportedSession(a, d), false);
eq('string vs Date compare',
  isSameImportedSession(a, { workoutType: 'CARDIO', name: 'Outdoor Walk', logDate: '2026-12-14', durationMin: 27, completedAt: '2026-12-14T18:00:30Z' }),
  true);
eq('dedupe keeps the first of each pair', dedupeImported([a, b, c, d]).map((w) => w.id), ['a', 'c', 'd']);
const manual = { id: 'm', source: 'MANUAL', workoutType: 'CARDIO', name: 'Outdoor Walk', logDate: a.logDate, durationMin: 27, completedAt: a.completedAt };
eq('manual sessions are never dropped', dedupeImported([a, manual]).map((w) => w.id), ['a', 'm']);

// ─── trainingDates ───────────────────────────────────────────────────────────
const week = [
  { workoutType: 'PUSH', source: 'MANUAL', logDate: '2026-12-14', completedAt: done, sets: [set()] },
  { workoutType: 'CARDIO', source: 'HEALTHKIT', name: 'Outdoor Walk', logDate: '2026-12-15', completedAt: done },
  { workoutType: 'CARDIO', source: 'HEALTHKIT', name: 'Strength Training', logDate: '2026-12-16', completedAt: done },
];
eq('strength only by default', [...trainingDates(week, false)], ['2026-12-14']);
eq('cardio days added when opted in', [...trainingDates(week, true)], ['2026-12-14', '2026-12-15']);

// ─── Report ───────────────────────────────────────────────────────────────────
if (failures.length) {
  console.error(`\n${failures.length} FAILED:\n`);
  for (const f of failures) console.error(`  ${f}\n`);
  console.error(`${pass} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`${pass} passed`);
