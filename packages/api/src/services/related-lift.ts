/**
 * A starting load for a lift with no history, borrowed from the closest lift
 * that has some (Round 3, I.2).
 *
 * A program prescribed conventional deadlift to someone who had only ever
 * logged Romanian deadlifts and trap-bar pulls, and both the preview and the
 * logger showed no load at all. The athlete knows roughly what they can pull;
 * the app knew too and said nothing.
 *
 * Pure, so the matching can be tested without a database. The caller supplies
 * the lifts the athlete has actually performed, each with its most recent top
 * working set; this picks one or returns null. It is a SUGGESTION — the client
 * labels it "Suggested from Romanian Deadlift" — and it is conservative: the
 * borrowed weight is scaled down, never up, because a starting weight that is
 * too light costs a set and one that is too heavy costs a back.
 */

export interface LiftRef {
  id: string;
  name: string;
  primaryMuscle?: string | null;
  equipment?: string | null;
}

export interface LiftCandidate extends LiftRef {
  /** The most recent session's top working set. */
  weightKg: number;
  reps: number | null;
  logDate: string;
}

export interface RelatedLift {
  fromExerciseId: string;
  fromName: string;
  /** The candidate's own top set, for the label ("135 × 8"). */
  sourceWeightKg: number;
  sourceReps: number | null;
  logDate: string;
  /** What to start at: the source scaled by SUGGESTION_FACTOR. */
  weightKg: number;
}

/** Borrow conservatively: 90% of the related lift's top working weight. */
export const SUGGESTION_FACTOR = 0.9;

/**
 * Lifts whose loads are comparable even though the names share little. Each
 * entry is a set of name fragments; two lifts in the same family match.
 */
const FAMILIES: string[][] = [
  ['deadlift', 'rdl', 'romanian', 'trap bar', 'hex bar', 'stiff leg', 'stiff-leg', 'sldl', 'rack pull'],
  ['back squat', 'front squat', 'box squat', 'safety bar squat', 'ssb squat', 'pause squat', 'high bar', 'low bar'],
  ['bench press', 'close grip bench', 'close-grip bench', 'paused bench', 'floor press', 'larsen press'],
  ['overhead press', 'military press', 'shoulder press', 'push press', 'ohp'],
  ['barbell row', 'bent over row', 'bent-over row', 'pendlay row', 'yates row', 'seal row', 't-bar row', 't bar row'],
  ['hip thrust', 'glute bridge'],
];

/** Words that say how a lift is loaded, not what it is. */
const GENERIC = new Set([
  'barbell', 'dumbbell', 'dumbbells', 'db', 'bb', 'cable', 'machine', 'smith', 'kettlebell', 'kb',
  'seated', 'standing', 'lying', 'incline', 'decline', 'flat', 'single', 'one', 'arm', 'leg', 'single-arm',
  'single-leg', 'alternating', 'the', 'with', 'and', 'on', 'of', 'a', 'conventional', 'weighted', 'assisted',
  'grip', 'wide', 'narrow', 'close', 'neutral', 'reverse', 'press', 'raise', 'row', 'curl', 'extension',
]);

export function normalise(name: string): string {
  return name.toLowerCase().replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
}

function family(name: string): number {
  const n = normalise(name);
  return FAMILIES.findIndex((f) => f.some((frag) => n.includes(frag)));
}

function tokens(name: string): Set<string> {
  return new Set(
    normalise(name)
      .split(/[\s/,-]+/)
      .map((t) => t.replace(/s$/, ''))
      .filter((t) => t.length > 1 && !GENERIC.has(t)),
  );
}

/** How alike two lifts are; 0 means "do not borrow". */
export function relatedScore(target: LiftRef, cand: LiftRef): number {
  if (cand.id === target.id) return 0;
  const tf = family(target.name);
  const sameFamily = tf >= 0 && tf === family(cand.name);
  const tt = tokens(target.name);
  let shared = 0;
  for (const t of tokens(cand.name)) if (tt.has(t)) shared++;
  const sameEquipment = !!target.equipment && target.equipment === cand.equipment;
  const sameMuscle = !!target.primaryMuscle && target.primaryMuscle === cand.primaryMuscle;

  // A shared word alone is not enough: "Bulgarian split squat" and "back
  // squat" share "squat" and nothing about their loads. A family, or a shared
  // word on the same equipment AND muscle, is.
  if (!sameFamily && !(shared > 0 && sameEquipment && sameMuscle)) return 0;
  // Bodyweight and machine stacks do not translate to bars, and vice versa.
  if (!sameFamily && !sameEquipment) return 0;

  return (sameFamily ? 4 : 0) + shared * 2 + (sameEquipment ? 1 : 0) + (sameMuscle ? 1 : 0);
}

/**
 * The closest performed lift, or null. Ties go to the most recent session,
 * since it is the better guess at what the athlete can do now.
 */
export function pickRelatedLift(
  target: LiftRef,
  candidates: LiftCandidate[],
  roundTo: (kg: number) => number = (kg) => Math.round(kg * 2) / 2,
): RelatedLift | null {
  let best: { c: LiftCandidate; score: number } | null = null;
  for (const c of candidates) {
    if (!(c.weightKg > 0)) continue;
    const score = relatedScore(target, c);
    if (score <= 0) continue;
    if (!best || score > best.score || (score === best.score && c.logDate > best.c.logDate)) {
      best = { c, score };
    }
  }
  if (!best) return null;
  return {
    fromExerciseId: best.c.id,
    fromName: best.c.name,
    sourceWeightKg: best.c.weightKg,
    sourceReps: best.c.reps,
    logDate: best.c.logDate,
    weightKg: Math.max(0, roundTo(best.c.weightKg * SUGGESTION_FACTOR)),
  };
}
