/**
 * A demo athlete with ten weeks of history, for driving the web app locally.
 *
 *   pnpm --filter @fittrackr/api exec tsx --env-file=../../.env.dev.local prisma/seed-demo.ts
 *
 * DEV ONLY. Refuses to run unless DATABASE_URL points at localhost, because it
 * deletes and recreates the demo user every time.
 *
 * Why this exists: nothing in this codebase had ever been driven in a browser
 * from the development machine, and two production outages came from that gap
 * (handoff #77, #95). An empty account can't show a layout problem — the Up
 * Next card, the week strip and volume-vs-target all render nothing without a
 * program, a goal and a few weeks of sets — so the seed builds the data the
 * screens are designed around.
 *
 * Sign in with the credentials below (test values for the local stack only).
 */
import { PrismaClient, type WorkoutType } from '@prisma/client';
import bcrypt from 'bcryptjs';

export const DEMO_EMAIL = 'demo@fittrackr.test';
export const DEMO_PASSWORD = 'demo-lifter-2026';

const prisma = new PrismaClient();

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '')) {
  console.error('seed-demo: DATABASE_URL is not localhost — refusing to run.');
  process.exit(1);
}

const LB = 0.45359237;

type Lift = { name: string; startLb: number; stepLb: number; reps: number; sets: number };

const DAYS: Record<'PUSH' | 'PULL' | 'LEGS' | 'UPPER', Lift[]> = {
  PUSH: [
    { name: 'Barbell Bench Press', startLb: 165, stepLb: 5, reps: 8, sets: 4 },
    { name: 'Barbell Shoulder Press', startLb: 95, stepLb: 2.5, reps: 8, sets: 3 },
    { name: 'Barbell Incline Bench Press', startLb: 135, stepLb: 5, reps: 10, sets: 3 },
    { name: 'Cable Lateral Raise', startLb: 15, stepLb: 0, reps: 15, sets: 3 },
    { name: 'Bench Dip', startLb: 0, stepLb: 0, reps: 12, sets: 3 },
  ],
  PULL: [
    { name: 'Bent Over Barbell Row', startLb: 135, stepLb: 5, reps: 8, sets: 4 },
    { name: 'Cable Face Pull', startLb: 40, stepLb: 2.5, reps: 15, sets: 3 },
    { name: 'Barbell Curl', startLb: 60, stepLb: 2.5, reps: 10, sets: 3 },
    { name: 'Cable Rear Delt Fly', startLb: 20, stepLb: 0, reps: 15, sets: 3 },
  ],
  LEGS: [
    { name: 'Back Squat', startLb: 205, stepLb: 5, reps: 6, sets: 4 },
    { name: 'Bulgarian Split Squat', startLb: 40, stepLb: 2.5, reps: 10, sets: 3 },
    { name: 'Barbell Hip Thrust', startLb: 185, stepLb: 10, reps: 10, sets: 3 },
    { name: 'Back Extensions', startLb: 0, stepLb: 0, reps: 15, sets: 3 },
  ],
  UPPER: [
    { name: 'Barbell Bench Press', startLb: 155, stepLb: 5, reps: 10, sets: 3 },
    { name: 'Bent Over Barbell Row', startLb: 125, stepLb: 5, reps: 10, sets: 3 },
    { name: 'Cable Crossover Fly', startLb: 25, stepLb: 0, reps: 15, sets: 3 },
    { name: 'Cable Bicep Curl', startLb: 30, stepLb: 2.5, reps: 12, sets: 3 },
  ],
};

/** Monday of the week containing `d`, at UTC midnight. */
function mondayOf(d: Date): Date {
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (m.getUTCDay() + 6) % 7; // 0 = Monday
  m.setUTCDate(m.getUTCDate() - dow);
  return m;
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + n);
  return r;
}

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (existing) await prisma.user.delete({ where: { id: existing.id } });

  const user = await prisma.user.create({
    data: {
      email: DEMO_EMAIL,
      passwordHash: await bcrypt.hash(DEMO_PASSWORD, 12),
      displayName: 'Demo',
      authProvider: 'LOCAL',
      isAdmin: (await prisma.user.count()) === 0,
      profile: {
        create: { heightCm: 180, weightKg: 84, age: 38, sex: 'MALE', goal: 'HYPERTROPHY', weeklyFrequency: 5 },
      },
      settings: { create: { preferredUnits: 'IMPERIAL', darkMode: true, timezone: 'America/Denver' } },
    },
  });

  const names = [...new Set(Object.values(DAYS).flat().map((l) => l.name))];
  const exercises = await prisma.exercise.findMany({ where: { name: { in: names } } });
  const byName = new Map(exercises.map((e) => [e.name, e]));
  const missing = names.filter((n) => !byName.has(n));
  if (missing.length) throw new Error(`Run the exercise seed first — missing: ${missing.join(', ')}`);

  // ── The program: started three weeks ago, so "today" falls in week 4 ──
  // "Today" in the demo athlete's own timezone, as a UTC-midnight date — the
  // same shape logDate is stored in. The machine's clock may already be on
  // tomorrow in UTC.
  const todayISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(new Date());
  const today = new Date(`${todayISO}T00:00:00Z`);
  const thisMonday = mondayOf(today);
  const programStart = addDays(thisMonday, -21);
  const split: Array<{ dow: number; type: keyof typeof DAYS; focus: string }> = [
    { dow: 1, type: 'PUSH', focus: 'Chest, Shoulders & Triceps' },
    { dow: 2, type: 'PULL', focus: 'Back & Biceps' },
    { dow: 3, type: 'LEGS', focus: 'Quads & Glutes' },
    { dow: 5, type: 'UPPER', focus: 'Upper Body Volume' },
    { dow: 6, type: 'PULL', focus: 'Back Thickness' },
  ];
  const programData = {
    notes: 'Five days a week, double progression: add reps to the top of the range, then add load.',
    weeks: Array.from({ length: 8 }, (_, w) => ({
      weekNumber: w + 1,
      ...(w === 3 ? { isDeload: true, loadMultiplier: 0.875, note: 'Deload — same movements, lighter, fewer sets.' } : {}),
      days: split.map((d) => ({
        dayOfWeek: d.dow,
        workoutType: d.type as WorkoutType,
        focus: d.focus,
        exercises: DAYS[d.type].map((l) => {
          const ex = byName.get(l.name)!;
          return {
            name: l.name,
            sets: w === 3 ? Math.max(2, l.sets - 1) : l.sets,
            reps: `${l.reps}-${l.reps + 2}`,
            rpe: w === 3 ? 6 : 8,
            primaryMuscle: ex.primaryMuscle,
            equipment: ex.equipment,
            category: ex.category,
          };
        }),
      })),
    })),
  };
  const program = await prisma.program.create({
    data: {
      userId: user.id,
      name: 'Hypertrophy Block — 8 Week',
      durationWeeks: 8,
      programData,
      aiModel: 'demo-seed',
      isActive: true,
      createdAt: addDays(programStart, -2),
    },
  });

  await prisma.trainingGoal.create({
    data: {
      userId: user.id,
      primaryGoal: 'HYPERTROPHY',
      weeklyFrequency: 5,
      volumeTargets: {
        weeklySetTargets: { CHEST: 12, BACK: 14, SHOULDERS: 10, QUADS: 10, GLUTES: 8, BICEPS: 8, TRICEPS: 8 },
      },
      reasoning: 'Demo targets.',
      inputSnapshot: {},
      aiModel: 'demo-seed',
      isActive: true,
    },
  });

  // ── History: six weeks before the program (an older 4-day split), then the
  //    program weeks up to yesterday. A gap week in the middle so the streak
  //    and the week strip have something other than a clean run to show. ──
  let made = 0;
  const historyStart = addDays(programStart, -42);
  for (let day = historyStart; day < today; day = addDays(day, 1)) {
    const dow = ((day.getUTCDay() + 6) % 7) + 1; // 1 = Mon
    const inProgram = day >= programStart;
    const weekIdx = Math.floor((day.getTime() - (inProgram ? programStart : historyStart).getTime()) / (7 * 86400000));
    if (!inProgram && weekIdx === 3) continue; // the missed week

    let type: keyof typeof DAYS | undefined;
    let programWeek: number | undefined;
    let programDay: number | undefined;
    if (inProgram) {
      const slot = split.find((s) => s.dow === dow);
      if (!slot) continue;
      // Skip one programmed Saturday so adherence isn't a perfect 100%.
      if (weekIdx === 1 && dow === 6) continue;
      type = slot.type;
      programWeek = weekIdx + 1;
      programDay = dow;
    } else {
      type = ({ 1: 'PUSH', 2: 'PULL', 4: 'LEGS', 6: 'UPPER' } as const)[dow as 1 | 2 | 4 | 6];
      if (!type) continue;
    }

    const progressionWeek = Math.floor((day.getTime() - historyStart.getTime()) / (7 * 86400000));
    const deload = inProgram && weekIdx === 3;
    const lifts = DAYS[type];
    const started = new Date(day);
    started.setUTCHours(13, 30);
    const durationMin = 50 + ((made * 7) % 25);

    const workout = await prisma.workout.create({
      data: {
        userId: user.id,
        name: type === 'UPPER' ? 'Upper' : type[0] + type.slice(1).toLowerCase(),
        logDate: day,
        workoutType: type as WorkoutType,
        durationMin,
        completedAt: new Date(started.getTime() + durationMin * 60000),
        exerciseOrder: lifts.map((l) => byName.get(l.name)!.id),
        ...(inProgram ? { programId: program.id, programWeek, programDay } : {}),
        createdAt: started,
      },
    });

    const sets = lifts.flatMap((l) => {
      const ex = byName.get(l.name)!;
      const lb = l.startLb + l.stepLb * Math.floor(progressionWeek / 2);
      const workLb = deload ? Math.round((lb * 0.875) / 5) * 5 : lb;
      const count = deload ? Math.max(2, l.sets - 1) : l.sets;
      return Array.from({ length: count }, (_, i) => ({
        workoutId: workout.id,
        exerciseId: ex.id,
        setNumber: i + 1,
        reps: Math.max(1, l.reps + (progressionWeek % 2) - (i === count - 1 ? 1 : 0)),
        weightKg: workLb > 0 ? Math.round(workLb * LB * 100) / 100 : null,
        rpe: deload ? 6 : 7.5 + (i === count - 1 ? 1 : 0),
        isCompleted: true,
      }));
    });
    await prisma.workoutSet.createMany({ data: sets });
    made++;
  }

  console.log(`Demo user ${DEMO_EMAIL}: ${made} workouts, program week 4 of 8 (deload).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
