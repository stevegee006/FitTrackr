/**
 * Tests for program start/end dates — what decides "week N of 8" and whether
 * a program still counts as running.
 */
import { programDates, mondayOnOrBefore } from '../dist/services/program-schedule.js';

let pass = 0;
const failures = [];
function eq(label, got, want) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else failures.push(`${label}\n    got  ${g}\n    want ${w}`);
}
const d = (s) => new Date(`${s}T00:00:00Z`);

eq('Monday maps to itself', mondayOnOrBefore(d('2026-10-12')), '2026-10-12');
eq('Sunday maps back six days', mondayOnOrBefore(d('2026-10-18')), '2026-10-12');
eq('Thursday maps to its Monday', mondayOnOrBefore(d('2026-10-15')), '2026-10-12');
eq('across a month boundary', mondayOnOrBefore(d('2026-11-01')), '2026-10-26');

// The audit's program: first session Mon 12 Oct, eight weeks.
eq('8 weeks from first session', programDates(d('2026-10-09'), d('2026-10-12'), 8),
  { startDate: '2026-10-12', endDate: '2026-12-06' });
// Generated Thursday, first session the next Monday: anchored on the session.
eq('first session beats createdAt', programDates(d('2026-10-08'), d('2026-10-12'), 4).startDate, '2026-10-12');
// Never started: the week it was created.
eq('no sessions falls back to createdAt', programDates(d('2026-10-15'), null, 4),
  { startDate: '2026-10-12', endDate: '2026-11-08' });
// A zero-week program would end before it starts.
eq('durationWeeks floors at 1', programDates(d('2026-10-12'), null, 0).endDate, '2026-10-18');

if (failures.length) {
  console.error(`program-schedule: ${failures.length} FAILED, ${pass} passed\n  ` + failures.join('\n  '));
  process.exit(1);
}
console.log(`program-schedule: ${pass} passed`);
