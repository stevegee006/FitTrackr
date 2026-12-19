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
