/**
 * When a program started, so the app can say which week you are in and when
 * it is over.
 *
 * Program has no start date column — it never needed one while the app only
 * listed programs. The redesign needs three things from it: open on the
 * CURRENT week rather than week 1, stop calling a program that ended a month
 * ago "Active", and put today's session on the Today screen.
 *
 * Derived rather than stored (no migration): the Monday of the week of the
 * first session actually logged against the program, falling back to the
 * week it was created in. The first logged session is the better anchor —
 * a program generated on a Thursday and begun the following Monday would be
 * a week out if dated from creation.
 *
 * Returned as plain YYYY-MM-DD dates. Which week is "now" is left to the
 * client, which knows the athlete's local today; the server does not.
 */

/** YYYY-MM-DD of the Monday on or before `d` (UTC calendar date). */
export function mondayOnOrBefore(d: Date): string {
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  m.setUTCDate(m.getUTCDate() - ((m.getUTCDay() + 6) % 7));
  return m.toISOString().slice(0, 10);
}

export function programDates(
  createdAt: Date,
  firstSessionDate: Date | null,
  durationWeeks: number,
): { startDate: string; endDate: string } {
  const startDate = mondayOnOrBefore(firstSessionDate ?? createdAt);
  const end = new Date(`${startDate}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + Math.max(1, durationWeeks) * 7 - 1);
  return { startDate, endDate: end.toISOString().slice(0, 10) };
}
