import { z } from 'zod';

export const generateProgramSchema = z.object({
  durationWeeks: z.number().int().min(2).max(24),
  workoutsPerWeek: z.number().int().min(2).max(7),
  primaryGoal: z.enum(['STRENGTH', 'HYPERTROPHY', 'ENDURANCE', 'WEIGHT_LOSS', 'GENERAL_FITNESS']),
  experienceLevel: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
  availableEquipment: z.array(z.enum(['BARBELL', 'DUMBBELL', 'CABLE', 'MACHINE', 'BODYWEIGHT', 'KETTLEBELL', 'BANDS', 'OTHER'])).default([]),
  /**
   * Free-text guidance folded into the model prompt.
   *
   * 1000 was too tight to be useful: a real 8-week brief naming each week's
   * session ran to ~3,800 characters and was rejected. 5000 is about 1,250
   * tokens of prompt, which is affordable, and the field is still bounded so
   * it cannot be used to stuff the context.
   */
  preferences: z.string().max(5000).optional(),
  /**
   * The day the block starts (YYYY-MM-DD, the athlete's local date): "today"
   * or "next Monday", asked on create (Round 2, F.2). Week 1 is the Monday
   * on or before it. Omitted = derived from the first logged session, as
   * before.
   */
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export type GenerateProgramInput = z.infer<typeof generateProgramSchema>;

/**
 * A declarative change to a generated program.
 *
 * Shared by the manual "switch exercise" control and (next) the AI asked to
 * modify a plan. The model emits these rather than rewriting `programData`,
 * so every change is bounded, previewable and applied by tested code — a
 * model handed the whole JSON returns a whole JSON, and silent damage to the
 * other seven weeks would be invisible.
 *
 * `weeks` omitted means every week, which is how people describe a program
 * change: "swap it for the pec deck".
 */
export const programEditSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('replaceExercise'),
    from: z.string().min(1).max(255),
    to: z.object({
      name: z.string().min(1).max(255),
      primaryMuscle: z.string().max(40).optional(),
      equipment: z.string().max(40).optional(),
      category: z.string().max(40).optional(),
    }),
    weeks: z.array(z.number().int().min(1).max(52)).max(52).optional(),
  }),
  z.object({
    op: z.literal('setExerciseFields'),
    name: z.string().min(1).max(255),
    sets: z.number().int().min(1).max(20).optional(),
    reps: z.string().max(40).optional(),
    rpe: z.number().min(1).max(10).optional(),
    notes: z.string().max(1000).optional(),
    /**
     * Only that training day (1 = Mon). "Save to program" from the logger
     * sends it, so a cue edited on Saturday's deadlift does not overwrite a
     * different cue on Wednesday's. Omitted = every day the exercise is on.
     */
    dayOfWeek: z.number().int().min(1).max(7).optional(),
    weeks: z.array(z.number().int().min(1).max(52)).max(52).optional(),
  }),
  z.object({
    op: z.literal('removeExercise'),
    name: z.string().min(1).max(255),
    weeks: z.array(z.number().int().min(1).max(52)).max(52).optional(),
  }),
  /**
   * Replace one training day's exercise list — manual editing of a program
   * day (sets, reps, RPE, order, add, remove). `weeks` omitted = that day in
   * every week; the editor sends [weekNumber] for "this week only".
   */
  z.object({
    op: z.literal('setDay'),
    dayOfWeek: z.number().int().min(1).max(7),
    exercises: z
      .array(
        z.object({
          name: z.string().min(1).max(255),
          sets: z.number().int().min(1).max(20),
          reps: z.string().min(1).max(40),
          rpe: z.number().min(1).max(10).optional(),
          notes: z.string().max(1000).optional(),
          primaryMuscle: z.string().max(40).optional(),
          equipment: z.string().max(40).optional(),
          category: z.string().max(40).optional(),
        }),
      )
      .max(30),
    weeks: z.array(z.number().int().min(1).max(52)).max(52).optional(),
  }),
  z.object({
    op: z.literal('setWeekNote'),
    weekNumber: z.number().int().min(1).max(52),
    note: z.string().max(2000),
  }),
  /**
   * Move one planned session to another day (Round 4, L.2: the calendar's
   * drag and "Move to…"). Weeks may differ; a target day that already has a
   * session swaps with it. Undo is by snapshot, like every program edit.
   */
  z.object({
    op: z.literal('moveDay'),
    from: z.object({ week: z.number().int().min(1).max(52), dayOfWeek: z.number().int().min(1).max(7) }),
    to: z.object({ week: z.number().int().min(1).max(52), dayOfWeek: z.number().int().min(1).max(7) }),
  }),
]);

/** Bounded so one request cannot rewrite a program beyond recognition. */
export const programEditsSchema = z.object({
  edits: z.array(programEditSchema).min(1).max(50),
});

export type ProgramEdit = z.infer<typeof programEditSchema>;

/** A plain-language instruction to change a program, e.g. "swap the cable fly for the pec deck". */
export const aiEditProgramSchema = z.object({
  instruction: z.string().min(3).max(1000),
});

/**
 * Rename, archive/activate, restart, or restore a program.
 *
 * `programData` is the Undo path (Round 2, F.2): the client keeps the program
 * as it was before an edit and puts it back. Loosely shaped on purpose — it is
 * the server's own earlier output coming back — but bounded.
 */
export const updateProgramSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  isActive: z.boolean().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  programData: z
    .object({ weeks: z.array(z.any()).max(52), notes: z.string().max(10000).optional() })
    .passthrough()
    .optional(),
});
export type UpdateProgramInput = z.infer<typeof updateProgramSchema>;
