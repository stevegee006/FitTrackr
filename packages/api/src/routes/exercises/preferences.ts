import type { FastifyInstance } from 'fastify';
import { aiChatCompletion } from '../../services/ai-provider.service.js';
import { pickRelatedLift, type LiftCandidate } from '../../services/related-lift.js';

interface WorkoutSetSummary {
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  rpe: number | null;
  isWarmup: boolean;
}

interface WorkoutWithSets {
  id: string;
  logDate: Date;
  sets: WorkoutSetSummary[];
}

export default async function exercisePreferenceRoutes(fastify: FastifyInstance) {
  // GET /exercises/:exerciseId/preference
  fastify.get('/exercises/:exerciseId/preference', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { exerciseId } = req.params as any;
      const userId = req.user.sub;

      const pref = await fastify.prisma.exercisePreference.findUnique({
        where: { userId_exerciseId: { userId, exerciseId } },
        select: {
          repRangeMin: true, repRangeMax: true, targetSets: true, isCardio: true,
          tracksDistance: true,
          restSeconds: true, notes: true,
        },
      });

      // The exercise's own category is the fallback when the user has never
      // toggled the mode by hand.
      const exercise = await fastify.prisma.exercise.findUnique({
        where: { id: exerciseId },
        select: { category: true },
      });

      return {
        data: {
          repRangeMin: pref?.repRangeMin ?? null,
          repRangeMax: pref?.repRangeMax ?? null,
          targetSets: pref?.targetSets ?? null,
          isCardio: pref?.isCardio ?? null,
          tracksDistance: pref?.tracksDistance ?? null,
          // The rest duration this exercise settled on last time. Null means
          // the client should use its own global fallback.
          restSeconds: pref?.restSeconds ?? null,
          // A cue that follows the exercise from session to session — seat
          // height, grip, a niggle to watch. The column has existed since
          // migration 0002 and was never wired to anything.
          notes: pref?.notes ?? null,
          categoryIsCardio: exercise?.category === 'CARDIO',
        },
      };
    },
  });

  // PATCH /exercises/:exerciseId/preference
  fastify.patch('/exercises/:exerciseId/preference', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { exerciseId } = req.params as any;
      const userId = req.user.sub;
      const body = req.body as {
        repRangeMin?: number | null;
        repRangeMax?: number | null;
        targetSets?: number | null;
        isCardio?: boolean | null;
        tracksDistance?: boolean | null;
        restSeconds?: number | null;
        notes?: string | null;
      };

      // Map explicitly rather than spreading the request body into Prisma —
      // the previous `update: body` would write any column a caller named.
      const fields = {
        ...(body.repRangeMin !== undefined && { repRangeMin: body.repRangeMin }),
        ...(body.repRangeMax !== undefined && { repRangeMax: body.repRangeMax }),
        ...(body.targetSets !== undefined && { targetSets: body.targetSets }),
        ...(body.isCardio !== undefined && { isCardio: body.isCardio }),
        ...(body.tracksDistance !== undefined && { tracksDistance: body.tracksDistance }),
        // Clamped to the range the timer itself allows: 5s is its floor, and an
        // hour is well past any real rest. Null clears the preference.
        ...(body.restSeconds !== undefined && {
          restSeconds: Number.isFinite(Number(body.restSeconds))
            ? Math.min(Math.max(Math.round(Number(body.restSeconds)), 5), 3600)
            : null,
        }),
        // Bounded, and an empty string clears the note rather than storing "".
        ...(body.notes !== undefined && {
          notes: typeof body.notes === 'string' && body.notes.trim()
            ? body.notes.trim().slice(0, 2000)
            : null,
        }),
      };

      const result = await fastify.prisma.exercisePreference.upsert({
        where: { userId_exerciseId: { userId, exerciseId } },
        update: fields,
        create: { userId, exerciseId, ...fields },
      });

      return { data: result };
    },
  });

  // GET /exercises/:exerciseId/last-set
  fastify.get('/exercises/:exerciseId/last-set', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { exerciseId } = req.params as any;
      const { excludeWorkoutId } = req.query as any;
      const userId = req.user.sub;

      const whereClause: Record<string, any> = {
        exerciseId,
        isWarmup: false,
        workout: { userId },
      };

      if (excludeWorkoutId) {
        whereClause.workoutId = { not: excludeWorkoutId };
      }

      const set = await fastify.prisma.workoutSet.findFirst({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        select: { weightKg: true, reps: true, rpe: true },
      });

      return { data: set ?? null };
    },
  });

  // GET /exercises/:exerciseId/last-session
  // The whole set list from the most recent session containing this exercise,
  // so adding it to a workout can reproduce that session rather than dropping
  // in a single blank set.
  fastify.get('/exercises/:exerciseId/last-session', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { exerciseId } = req.params as any;
      const { excludeWorkoutId } = req.query as any;
      const userId = req.user.sub;

      const { performed, before } = req.query as { performed?: string; before?: string };

      const where: Record<string, any> = { userId, sets: { some: { exerciseId, isWarmup: false } } };
      if (excludeWorkoutId) where.id = { not: excludeWorkoutId };

      // ?performed=1 — the starting load for a new session (Round 3, I.1).
      // The preview and the workout it creates used to read two different
      // sources (this endpoint, and /last-set ordered by row creation), and a
      // Bulgarian split squat previewed at 50 lb started at 65 from September.
      // Both now ask this: the most recent session ON OR BEFORE `before`
      // that was actually done — finished, or with this exercise ticked —
      // and only the ticked sets of it. A planned future session, or one
      // still open with nothing ticked, is a plan, not history.
      if (performed === '1') {
        if (before && /^\d{4}-\d{2}-\d{2}$/.test(before)) where.logDate = { lte: new Date(before + 'T00:00:00Z') };
        const recent = await fastify.prisma.workout.findMany({
          where,
          orderBy: [{ logDate: 'desc' }, { createdAt: 'desc' }],
          take: 12,
          select: {
            logDate: true,
            completedAt: true,
            sets: {
              where: { exerciseId, isWarmup: false },
              orderBy: { setNumber: 'asc' },
              select: {
                setNumber: true, reps: true, weightKg: true, rpe: true,
                durationSec: true, distanceM: true, isCompleted: true,
              },
            },
          },
        });
        for (const w of recent) {
          const ticked = w.sets.filter((s) => s.isCompleted);
          if (ticked.length > 0) return { data: { logDate: w.logDate, sets: ticked } };
          // Finished with nothing ticked: a session logged before ticking
          // existed (or by someone who never ticks). Generous, as elsewhere.
          if (w.completedAt != null && w.sets.length > 0) return { data: { logDate: w.logDate, sets: w.sets } };
        }
        // Nothing finished or ticked — fall back to the most recent session
        // from an EARLIER day with real weights in it (Round 4, M: a Bulgarian
        // split squat logged at 50 lb on Nov 14 by import, never ticked, gave
        // "Set a starting weight"). A day before `before` is history whether
        // or not it was ticked; same-day and later unticked sessions are still
        // plans and stay out.
        const cutoff = before && /^\d{4}-\d{2}-\d{2}$/.test(before) ? before : new Date().toISOString().slice(0, 10);
        for (const w of recent) {
          if (w.logDate.toISOString().slice(0, 10) >= cutoff) continue;
          const weighted = w.sets.filter((s) => (s.weightKg ?? 0) > 0 || (s.reps ?? 0) > 0);
          if (weighted.length > 0) return { data: { logDate: w.logDate, sets: weighted } };
        }
        return { data: null };
      }

      const workout = await fastify.prisma.workout.findFirst({
        where,
        orderBy: { logDate: 'desc' },
        select: {
          logDate: true,
          sets: {
            where: { exerciseId, isWarmup: false },
            orderBy: { setNumber: 'asc' },
            select: {
              setNumber: true, reps: true, weightKg: true, rpe: true,
              durationSec: true, distanceM: true,
            },
          },
        },
      });

      if (!workout || workout.sets.length === 0) return { data: null };
      return { data: { logDate: workout.logDate, sets: workout.sets } };
    },
  });

  // GET /exercises/:exerciseId/suggested-load
  // A starting weight for a lift with no history, borrowed from the closest
  // lift that has some — RDL or trap bar for a first conventional deadlift
  // (Round 3, I.2). null when nothing is close enough; the client then says
  // "Set a starting weight" rather than guessing.
  fastify.get('/exercises/:exerciseId/suggested-load', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { exerciseId } = req.params as { exerciseId: string };
      const userId = req.user.sub;

      const target = await fastify.prisma.exercise.findFirst({
        where: { id: exerciseId, OR: [{ createdByUserId: userId }, { createdByUserId: null }] },
        select: { id: true, name: true, primaryMuscle: true, equipment: true },
      });
      if (!target) return { data: null };

      // Every loaded working set in the last year, newest first; the first
      // workout seen per exercise is its most recent, and its heaviest set is
      // the top set. Bounded so a long history stays cheap.
      const since = new Date(Date.now() - 365 * 86_400_000);
      const sets = await fastify.prisma.workoutSet.findMany({
        where: {
          isWarmup: false,
          weightKg: { gt: 0 },
          exerciseId: { not: exerciseId },
          workout: { userId, logDate: { gte: since, lte: new Date() } },
          // Performed: ticked, or in a finished session.
          OR: [{ isCompleted: true }, { workout: { completedAt: { not: null } } }],
        },
        orderBy: [{ workout: { logDate: 'desc' } }, { setNumber: 'asc' }],
        take: 3000,
        select: {
          exerciseId: true, workoutId: true, weightKg: true, reps: true,
          workout: { select: { logDate: true } },
          exercise: { select: { id: true, name: true, primaryMuscle: true, equipment: true } },
        },
      });

      const byExercise = new Map<string, LiftCandidate & { workoutId: string }>();
      for (const s of sets) {
        const seen = byExercise.get(s.exerciseId);
        if (!seen) {
          byExercise.set(s.exerciseId, {
            id: s.exercise.id,
            name: s.exercise.name,
            primaryMuscle: s.exercise.primaryMuscle,
            equipment: s.exercise.equipment,
            weightKg: s.weightKg ?? 0,
            reps: s.reps,
            logDate: s.workout.logDate.toISOString().slice(0, 10),
            workoutId: s.workoutId,
          });
        } else if (seen.workoutId === s.workoutId && (s.weightKg ?? 0) > seen.weightKg) {
          seen.weightKg = s.weightKg ?? 0;
          seen.reps = s.reps;
        }
      }

      return { data: pickRelatedLift(target, [...byExercise.values()]) };
    },
  });

  // GET /exercises/:exerciseId/history
  fastify.get('/exercises/:exerciseId/history', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { exerciseId } = req.params as any;
      const { limit: limitParam, excludeWorkoutId } = req.query as any;
      const userId = req.user.sub;

      const limit = Math.min(parseInt(limitParam ?? '8', 10) || 8, 20);

      const historyWhere: Record<string, any> = { userId, sets: { some: { exerciseId } } };
      if (excludeWorkoutId) historyWhere.id = { not: excludeWorkoutId };

      const workouts = await fastify.prisma.workout.findMany({
        where: historyWhere,
        orderBy: { logDate: 'desc' },
        take: limit,
        select: {
          id: true,
          logDate: true,
          exerciseNotes: true,
          sets: {
            where: { exerciseId },
            orderBy: { setNumber: 'asc' },
            select: {
              setNumber: true,
              reps: true,
              weightKg: true,
              rpe: true,
              isWarmup: true,
            },
          },
        },
      });

      // The program cue that was in effect for each session (Round 3, H.2).
      return {
        data: workouts.map((w) => {
          const cue = (w.exerciseNotes as Record<string, unknown> | null)?.[exerciseId];
          return { date: w.logDate, sets: w.sets, cue: typeof cue === 'string' ? cue : null };
        }),
      };
    },
  });

  // POST /exercises/:exerciseId/ai-suggest
  fastify.post('/exercises/:exerciseId/ai-suggest', {
    preHandler: [fastify.authenticate],
    handler: async (req, reply) => {
      const { exerciseId } = req.params as any;
      const { excludeWorkoutId: excludeId } = req.query as any;
      const userId = req.user.sub;

      // The last 8 sessions, excluding the current workout. Eight, matching
      // the session review's per-lift history, so the in-session suggestion
      // and the post-session coach reason from the same window.
      const aiWhere: Record<string, any> = { userId, sets: { some: { exerciseId } } };
      if (excludeId) aiWhere.id = { not: excludeId };

      const workouts = await fastify.prisma.workout.findMany({
        where: aiWhere,
        orderBy: { logDate: 'desc' },
        take: 8,
        select: {
          id: true,
          logDate: true,
          sets: {
            where: { exerciseId },
            orderBy: { setNumber: 'asc' },
            select: {
              setNumber: true,
              reps: true,
              weightKg: true,
              rpe: true,
              isWarmup: true,
            },
          },
        },
      });

      const history = (workouts as WorkoutWithSets[]).map((w) => ({ date: w.logDate, sets: w.sets }));

      // Fetch user's preference for this exercise
      const pref = await fastify.prisma.exercisePreference.findUnique({
        where: { userId_exerciseId: { userId, exerciseId } },
        select: { repRangeMin: true, repRangeMax: true, targetSets: true },
      });

      // Muscles as well as the name: what else has already hit this muscle
      // TODAY changes the answer, and that is computed below.
      const exercise = await fastify.prisma.exercise.findUnique({
        where: { id: exerciseId },
        select: { name: true, primaryMuscle: true, secondaryMuscles: true },
      });

      const exerciseName = exercise?.name ?? 'Unknown exercise';
      const repRangeMin = pref?.repRangeMin ?? null;
      const repRangeMax = pref?.repRangeMax ?? null;
      const targetSets = pref?.targetSets ?? null;

      // Fetch user's preferred units so the AI can speak in the right unit
      const settings = await fastify.prisma.userSettings.findUnique({
        where: { userId },
        select: { preferredUnits: true },
      });
      const isImperial = settings?.preferredUnits === 'IMPERIAL';
      const unitLabel = isImperial ? 'lbs' : 'kg';
      const toDisplay = (kg: number) =>
        isImperial ? Math.round(kg * 2.20462 * 10) / 10 : kg;

      const systemPrompt = `You are an expert strength and conditioning coach. Analyze the athlete's workout history and provide specific, actionable progressive overload advice. You MUST respond with ONLY a valid JSON object containing ALL of these fields:
{
  "strategy": one of "increase_weight" | "increase_reps" | "increase_sets" | "maintain" | "deload",
  "suggestion": "2-3 sentences of specific coaching advice explaining what to do next session and why",
  "targetWeight${isImperial ? 'Lbs' : 'Kg'}": number or null,
  "targetRepsRange": "e.g. '5' or '8-10'" or null,
  "targetSets": number or null
}
The "suggestion" field MUST be a non-empty string with specific advice. Do not leave it empty.

Apply DOUBLE PROGRESSION. These rules are not optional:
- Reps climb within the target range at a fixed load. Once the athlete hits the
  TOP of the range on all working sets, ADD WEIGHT and reset reps to the BOTTOM
  of the range.
- Reps AT OR ABOVE the top of the range mean the load is TOO LIGHT. That is
  "increase_weight". Exceeding the rep range is a success, never a problem, and
  never a reason to deload or to reduce weight.
- Reps inside the range but below the top: "increase_reps" at the same load.
- SETS matter as much as reps. If the athlete is below their target set count,
  the first progression is "increase_sets" — get the volume back at the current
  load before adding weight. Adding load while short on sets trades volume for
  intensity without saying so.
- If set count FELL since the previous session, say so plainly even when reps
  rose: fewer sets at more reps can be less total work, not more.
- targetSets is the number of working sets to aim for next session. Repeat the
  athlete's configured target when they are already meeting it.
- "deload" is ONLY for genuine stalling or regression — performance declining
  across multiple sessions, or failing to reach the BOTTOM of the range at the
  current load. Never deload an athlete who is meeting or beating the range.
- "maintain" when the load changed very recently and needs another exposure.
- Weight jumps should be realistic: ${isImperial ? '5–10 lbs for compounds, 2.5–5 lbs for isolation' : '2.5–5 kg for compounds, 1–2.5 kg for isolation'}.
- targetWeight must never be BELOW the athlete's current working weight unless
  the strategy is genuinely "deload".
- targetRepsRange should normally stay inside the athlete's configured range.
- ORDER WITHIN THE SESSION matters. When the SESSION CONTEXT below says the
  muscle has already been worked today, the athlete is pre-fatigued and will
  fall short of what the history implies — that is expected, not a stall, and
  never grounds for a deload. When it says the muscle is FRESH, this is the
  session's first exposure and the strongest one: do not shade the target down
  for fatigue that has not happened.
- BODYWEIGHT exercises (pull-ups, chin-ups, dips, push-ups) log reps with no
  weight, shown as "N reps (bodyweight)". They are NOT missing data. Progress
  them by reps first; once the top of the range is beaten, advise added
  external load (weight belt, dumbbell between the feet) or a harder variation.
  targetWeight must be null for these unless the athlete already uses added
  load.`;

      const historyLines = history
        .map((session: { date: Date; sets: WorkoutSetSummary[] }) => {
          // Bodyweight work (pull-ups, dips, push-ups) has no weightKg. Filtering
          // on weight dropped every set, so the model was told "(no working
          // sets)" and had nothing to reason about.
          const workingSets = session.sets
            .filter((s: WorkoutSetSummary) => !s.isWarmup && (s.weightKg != null || (s.reps ?? 0) > 0))
            .map((s: WorkoutSetSummary) =>
              s.weightKg != null
                ? `${s.reps ?? '?'}×${toDisplay(s.weightKg)}${unitLabel}`
                : `${s.reps ?? '?'} reps (bodyweight)`,
            )
            .join(', ');
          // The count is stated, not left to be counted off the list. Sets are
          // a progression lever in their own right and a light-tier model
          // reading "12x65lbs, 12x65lbs, 12x65lbs" reasons about the reps and
          // ignores that there were three of them.
          const setCount = session.sets.filter(
            (s: WorkoutSetSummary) => !s.isWarmup && (s.weightKg != null || (s.reps ?? 0) > 0),
          ).length;
          const prefix = setCount > 0 ? `${setCount} working ${setCount === 1 ? 'set' : 'sets'} — ` : '';
          return `${session.date.toISOString().split('T')[0]}: ${prefix}${workingSets || '(no working sets)'}`;
        })
        .join('\n');

      const rangeStr = repRangeMin != null && repRangeMax != null
        ? `${repRangeMin}–${repRangeMax} reps`
        : repRangeMin != null ? `${repRangeMin}+ reps` : 'not set';

      // Read the most recent session against the rep range HERE rather than
      // leaving the model to infer the relationship. It previously read
      // "10 reps against a 6-8 target" as drifting off-plan and recommended a
      // deload, when exceeding the range means the load is too light.
      // Same rule as the history lines: a bodyweight set still counts.
      const lastWorking = (history[0]?.sets ?? []).filter(
        (s: WorkoutSetSummary) => !s.isWarmup && (s.reps ?? 0) > 0,
      );
      let rangeSignal = '';
      let setSignal = '';
      if (lastWorking.length > 0) {
        const reps = lastWorking.map((s: WorkoutSetSummary) => s.reps!);
        const minReps = Math.min(...reps);
        const maxReps = Math.max(...reps);
        const loaded = lastWorking.filter((s: WorkoutSetSummary) => s.weightKg != null);
        const topWeight = loaded.length
          ? Math.max(...loaded.map((s: WorkoutSetSummary) => toDisplay(s.weightKg!)))
          : null;
        const repsPart = minReps === maxReps ? `${minReps}` : `${minReps}–${maxReps}`;
        // Bodyweight exercises progress by reps (or added load), not by moving
        // a barbell number, so don't invent a weight to talk about.
        const at = topWeight != null
          ? `${repsPart} reps at ${topWeight}${unitLabel}`
          : `${repsPart} reps at bodyweight`;

        // ── Sets, analysed the same way reps are ──────────────────────────
        // Reps were computed here and sets were not, so a session that fell
        // from 4 sets to 3 read as pure rep progress and the advice was "add
        // weight" — while total volume had actually dropped. Sets are a
        // progression lever, and the same principle applies as for the rep
        // range (#61): when a decision is a rule, compute it, don't ask a
        // light-tier model to derive it from a list.
        const setCount = lastWorking.length;
        const prevWorking = (history[1]?.sets ?? []).filter(
          (s: WorkoutSetSummary) => !s.isWarmup && (s.reps ?? 0) > 0,
        );
        const prevSetCount = prevWorking.length;

        const setParts: string[] = [
          `${setCount} working ${setCount === 1 ? 'set' : 'sets'} in the most recent session${
            targetSets != null ? `, against a target of ${targetSets}` : ''
          }.`,
        ];
        if (targetSets != null && setCount < targetSets) {
          setParts.push(
            `That is BELOW target, so the first lever is getting back to ${targetSets} sets at the current load. Say this explicitly before recommending more weight.`,
          );
        } else if (targetSets != null && setCount > targetSets) {
          setParts.push(`That is ABOVE target — a good moment to convert the extra volume into load.`);
        }
        if (prevSetCount > 0 && setCount < prevSetCount) {
          setParts.push(
            `Set count DROPPED from ${prevSetCount} to ${setCount} since the session before, so total volume may have fallen even though reps rose. Mention it.`,
          );
        } else if (prevSetCount > 0 && setCount > prevSetCount) {
          setParts.push(`Set count ROSE from ${prevSetCount} to ${setCount}, which is progress in itself.`);
        }
        setSignal = `SETS: ${setParts.join(' ')}`;

        if (repRangeMax != null && minReps >= repRangeMax) {
          rangeSignal = topWeight != null
            ? `ANALYSIS: every working set in the most recent session hit ${at} — at or ABOVE the top of the ${rangeStr} target. The load is too light. Strategy must be "increase_weight": add load and reset reps to the bottom of the range. Do NOT deload and do NOT reduce the weight.`
            : `ANALYSIS: every working set in the most recent session hit ${at} — at or ABOVE the top of the ${rangeStr} target, unweighted. This is a BODYWEIGHT exercise, so progress by adding external load (weight belt, dumbbell between the feet) and resetting reps to the bottom of the range, or by advancing to a harder variation. Strategy "increase_weight". Do NOT deload.`;
        } else if (repRangeMin != null && maxReps < repRangeMin) {
          rangeSignal = `ANALYSIS: the most recent session topped out at ${at} — BELOW the bottom of the ${rangeStr} target, so the load may be too heavy. Hold the weight, or deload only if this has persisted across several sessions.`;
        } else if (repRangeMax != null) {
          rangeSignal = `ANALYSIS: the most recent session was ${at}, inside the ${rangeStr} target but not yet at the top on every set. Strategy should normally be "increase_reps" at the same load.`;
        }
      }

      /*
       What else has already hit this muscle in TODAY's session.

       The advice was previously history-only, so it recommended the same load
       for a hammer curl whether it opened the session or followed four sets of
       dumbbell curls. Those are not the same lift on the same day, and the
       athlete knows it even when the model does not.

       Computed here rather than described to the model, for the same reason
       the rep-range and set analysis are (#61): when a decision follows a
       rule, apply the rule and hand over the conclusion.

       Only COMPLETED working sets count — a plan for later in the session is
       not fatigue that has happened yet, which is the same rule the rings and
       the streak use.
      */
      let fatigueSignal = '';
      if (excludeId && exercise?.primaryMuscle) {
        const target = exercise.primaryMuscle;
        const todaySets = await fastify.prisma.workoutSet.findMany({
          where: {
            workoutId: excludeId,
            isWarmup: false,
            isCompleted: true,
            exerciseId: { not: exerciseId },
            workout: { userId },
          },
          select: {
            exercise: { select: { name: true, primaryMuscle: true, secondaryMuscles: true } },
          },
        });

        // Direct work outweighs indirect: three sets of dumbbell curls fatigue
        // a bicep far more than three sets of rows that merely involve it.
        const direct = new Map<string, number>();
        const indirect = new Map<string, number>();
        for (const s of todaySets) {
          const ex = s.exercise;
          if (!ex) continue;
          if (ex.primaryMuscle === target) {
            direct.set(ex.name, (direct.get(ex.name) ?? 0) + 1);
          } else if ((ex.secondaryMuscles ?? []).includes(target)) {
            indirect.set(ex.name, (indirect.get(ex.name) ?? 0) + 1);
          }
        }

        const fmt = (m: Map<string, number>) =>
          [...m.entries()].map(([n, c]) => `${n} (${c} ${c === 1 ? 'set' : 'sets'})`).join(', ');
        const muscleLabel = String(target).toLowerCase().replace(/_/g, ' ');

        if (direct.size > 0) {
          const totalSets = [...direct.values()].reduce((a, b) => a + b, 0);
          fatigueSignal =
            `SESSION CONTEXT: earlier in TODAY's session the athlete already completed ${totalSets} direct working ${totalSets === 1 ? 'set' : 'sets'} for ${muscleLabel} — ${fmt(direct)}. ` +
            `The muscle is PRE-FATIGUED, so expect fewer reps at a given load than the history above suggests. ` +
            `Do not read a shortfall against the rep range as a stall or a reason to deload; hold the load, or target the lower end of the range, and say that the earlier work is why.` +
            (indirect.size > 0 ? ` Indirect work too: ${fmt(indirect)}.` : '');
        } else if (indirect.size > 0) {
          fatigueSignal =
            `SESSION CONTEXT: no direct ${muscleLabel} work yet today, but ${fmt(indirect)} involved it indirectly. Mild pre-fatigue at most.`;
        } else {
          fatigueSignal =
            `SESSION CONTEXT: this is the FIRST ${muscleLabel} movement of today's session — the muscle is fresh. ` +
            `A fresh muscle is the right moment to attempt the heavier end of the progression; do not hedge on the assumption of accumulated fatigue.`;
        }
      }

      const userPrompt = `Exercise: ${exerciseName}
Target rep range: ${rangeStr}
Target sets per session: ${targetSets ?? 'not set'}
Units: ${unitLabel}

Recent history (most recent first):
${historyLines || 'No history yet.'}
${rangeSignal ? `\n${rangeSignal}` : ''}${setSignal ? `\n${setSignal}` : ''}${fatigueSignal ? `\n${fatigueSignal}` : ''}

Base the advice on the rep analysis, the set analysis AND the session context above. Provide the JSON response now.`;

      try {
        const result = await aiChatCompletion(fastify, userId, systemPrompt, userPrompt, {
          tier: 'light',
          maxTokens: 600,
        });

        const parsed = JSON.parse(result.content);
        const validStrategies = ['increase_weight', 'increase_reps', 'increase_sets', 'maintain', 'deload'];
        const rawStrategy = String(parsed.strategy ?? '').toLowerCase().replace(/[\s-]+/g, '_');

        // Handle both targetWeightLbs and targetWeightKg field names from the AI
        const rawTargetWeight = parsed.targetWeightLbs ?? parsed.targetWeightKg ?? null;
        const targetWeightKg = rawTargetWeight != null
          ? (isImperial ? rawTargetWeight / 2.20462 : rawTargetWeight)
          : null;

        const suggestion = (parsed.suggestion && String(parsed.suggestion).trim())
          || 'No specific suggestion generated — try refreshing.';

        return {
          data: {
            strategy: validStrategies.includes(rawStrategy) ? rawStrategy : 'maintain',
            suggestion,
            targetWeightKg: targetWeightKg != null ? Math.round(targetWeightKg * 100) / 100 : null,
            targetRepsRange: parsed.targetRepsRange ?? null,
            // Bounded like every other model-supplied number.
            targetSets: Number.isFinite(Number(parsed.targetSets))
              ? Math.min(Math.max(Math.round(Number(parsed.targetSets)), 1), 10)
              : null,
          },
        };
      } catch (err: any) {
        return reply.code(503).send({
          error: {
            code: 'AI_UNAVAILABLE',
            message: 'Configure an AI provider in Settings to use this feature.',
          },
        });
      }
    },
  });
}
