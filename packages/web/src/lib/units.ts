export type Units = 'METRIC' | 'IMPERIAL';

const LB_PER_KG = 2.20462;

/**
 * A weight for display: "185", "82.5", never "185.0".
 *
 * Kilograms convert to pounds with a long tail (84 kg → 185.188 lb), so the
 * value is rounded to a tenth and a trailing ".0" is dropped — the history
 * panel used to read "185.0 lbs".
 */
export function displayWeight(kg: number | null | undefined, units: Units): string {
  if (kg == null) return '';
  const v = units === 'IMPERIAL' ? kg * LB_PER_KG : kg;
  return String(Math.round(v * 10) / 10);
}

export function weightUnit(units: Units): string {
  return units === 'IMPERIAL' ? 'lb' : 'kg';
}

/**
 * The nearest weight you can actually load, in kg: 5 lb steps in pounds (a
 * pair of 2.5s), 2.5 kg in kilograms (a pair of 1.25s). The warm-up ladder
 * used to take 40/60/75% to a quarter kilo and show 73.9, 110.8, 138.9 lb.
 */
export function roundToLoadable(kg: number, units: Units): number {
  if (units === 'IMPERIAL') {
    const lb = Math.round((kg * LB_PER_KG) / 5) * 5;
    return Math.round((lb / LB_PER_KG) * 1000) / 1000;
  }
  return Math.round(kg / 2.5) * 2.5;
}

/**
 * How many sets a workout card shows. One rule everywhere (spec 7): working
 * sets that were CHECKED. The calendar used to count every working set and
 * the summary only checked ones, so the same session read "4 sets" on one
 * screen and "1 set" on the next. A session not yet done shows its plan.
 */
export function setCountLabel(
  sets: Array<{ isWarmup?: boolean; isCompleted?: boolean }> | undefined,
  finished: boolean,
): string | null {
  const working = (sets ?? []).filter((s) => !s.isWarmup);
  if (working.length === 0) return null;
  const done = working.filter((s) => s.isCompleted).length;
  if (finished || done === working.length) return `${done} ${done === 1 ? 'set' : 'sets'}`;
  if (done === 0) return `${working.length} planned`;
  return `${done} of ${working.length} sets`;
}
