// Derived from the Zod value arrays rather than written out again — these used
// to be hand-maintained literal unions, i.e. a second place to remember when
// adding a muscle group. Type-only imports, so nothing is pulled in at runtime.
import type {
  muscleGroupValues,
  equipmentValues,
  exerciseCategoryValues,
  exerciseSourceValues,
} from '../validation/exercise.schema.js';

export type ExerciseCategory = (typeof exerciseCategoryValues)[number];
export type MuscleGroup = (typeof muscleGroupValues)[number];
export type Equipment = (typeof equipmentValues)[number];
export type ExerciseSource = (typeof exerciseSourceValues)[number];
export type WorkoutType = 'PUSH' | 'PULL' | 'LEGS' | 'UPPER' | 'LOWER' | 'FULL_BODY' | 'CARDIO' | 'CUSTOM';
export type RecordType = 'MAX_WEIGHT' | 'MAX_REPS' | 'MAX_1RM' | 'MAX_VOLUME';
export type TrainingGoalType = 'STRENGTH' | 'HYPERTROPHY' | 'ENDURANCE' | 'WEIGHT_LOSS' | 'GENERAL_FITNESS';

export interface Exercise {
  id: string;
  name: string;
  category: ExerciseCategory;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  equipment: Equipment;
  instructions: string | null;
  videoUrl: string | null;
  imageUrl: string | null;
  source: ExerciseSource;
  isCustom: boolean;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutSet {
  id: string;
  workoutId: string;
  exerciseId: string;
  exercise?: Pick<Exercise, 'id' | 'name' | 'primaryMuscle' | 'equipment'>;
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  bodyweightKg: number | null;
  durationSec: number | null;
  distanceM: number | null;
  rpe: number | null;
  isWarmup: boolean;
  isCompleted: boolean;
  supersetGroupId?: string | null;
  notes: string | null;
  createdAt: string;
}

export type SessionKind = 'strength' | 'cardio' | 'none';

export interface Workout {
  id: string;
  userId: string;
  name: string | null;
  logDate: string;
  durationMin: number | null;
  /** Stamped by Finish Workout; null means the session is still open. */
  completedAt?: string | null;
  workoutType: WorkoutType;
  /**
   * MANUAL was logged in FitTrackr; HEALTHKIT was recorded elsewhere — the
   * watch's own Workout app, or another fitness app — and imported.
   */
  source?: 'MANUAL' | 'HEALTHKIT';
  /**
   * How the session counts (Round 2, D.2), set by the list endpoints:
   * `strength` has at least one performed working set and is not cardio;
   * `cardio` is a CARDIO session or an imported cardio workout; `none` is
   * neither (an unfinished plan, or an imported 0-set "Strength Training").
   * Training days count strength, plus cardio when the athlete opts in.
   */
  kind?: SessionKind;
  /** Cardio distance for imported sessions, which carry no sets to hang it on. */
  distanceM?: number | null;
  notes: string | null;
  /**
   * Per-exercise coaching notes for THIS session, keyed by exercise id.
   *
   * Written when a program day becomes a workout, so the program's own
   * guidance reaches the logger. Session-scoped on purpose: "build to 30-35
   * min by Week 5" is wrong once week 5 passes, which is why it does not live
   * on the global exercise preference.
   */
  exerciseNotes?: Record<string, string> | null;
  /**
   * What the program prescribed for each exercise in THIS session, keyed by
   * exercise id (Round 3, H.1). The rep range overrides the exercise's global
   * preference for this workout only; the RPE is the logger's prefill target.
   * The cue is `exerciseNotes`. Null on workouts not started from a program.
   */
  exercisePlan?: Record<string, ExercisePlanEntry> | null;
  /** The program week's note, shown as a banner at the top of the logger. */
  sessionNote?: string | null;
  exerciseOrder: string[];
  programId?: string | null;
  programWeek?: number | null;
  programDay?: number | null;
  sets?: WorkoutSet[];
  createdAt: string;
  updatedAt: string;
}

/** One exercise's prescription in a workout started from a program day. */
export interface ExercisePlanEntry {
  repMin?: number | null;
  repMax?: number | null;
  rpe?: number | null;
  /** The program's own name for it, so an edited cue can be saved back. */
  name?: string | null;
  /** How the starting weight was derived, when borrowed from another lift (Round 4, M). */
  loadNote?: string | null;
}

export interface WorkoutTemplate {
  id: string;
  userId: string;
  name: string;
  workoutType: WorkoutType;
  templateData: WorkoutTemplateData;
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutTemplateData {
  exercises: Array<{
    exerciseId: string;
    exerciseName: string;
    sets: number;
    reps?: number;
    weightKg?: number;
    notes?: string;
  }>;
}

export interface Program {
  id: string;
  userId: string;
  name: string;
  durationWeeks: number;
  programData: ProgramData;
  aiModel: string;
  isActive: boolean;
  createdAt: string;
  /**
   * Monday of the first week, and the last day of the final week (YYYY-MM-DD).
   * Derived on the server from the first session logged against the program
   * (see program-schedule.ts). Optional because older API builds omit them.
   */
  startDate?: string;
  endDate?: string;
  /** The day the athlete chose to start (YYYY-MM-DD); days before it are not "missed". */
  startsOn?: string | null;
  /** Finished sessions logged against the program — they stay in history if it is deleted. */
  loggedSessions?: number;
}

export interface ProgramData {
  weeks: Array<{
    weekNumber: number;
    /**
     * A planned back-off week. Carried so the UI can mark it and the athlete
     * is not left wondering why the numbers went down.
     */
    isDeload?: boolean;
    /**
     * Multiplier applied to the working weight carried over from history when
     * a session is started from this week — 0.875 for "drop ~12%".
     *
     * Here rather than in the exercise, because the program template holds no
     * weights at all: loads come from the athlete's own last set. A deload
     * that only cut sets and reps left the bar loaded the same, which is not a
     * deload.
     */
    loadMultiplier?: number;
    /** The model's own words for the week, shown above the day tabs. */
    note?: string;
    days: Array<{
      dayOfWeek: number; // 1=Mon … 7=Sun
      workoutType: WorkoutType;
      focus: string;
      exercises: Array<{
        name: string;
        sets: number;
        reps: string; // e.g. "8-10"
        rpe?: number;
        notes?: string;
        primaryMuscle?: string; // e.g. "CHEST"
        equipment?: string;     // e.g. "BARBELL"
        category?: string;      // e.g. "COMPOUND"
      }>;
    }>;
  }>;
  notes?: string;
}

export interface TrainingGoal {
  id: string;
  userId: string;
  primaryGoal: TrainingGoalType;
  weeklyFrequency: number;
  volumeTargets: VolumeTargets;
  reasoning: string;
  inputSnapshot: Record<string, unknown>;
  aiModel: string;
  isActive: boolean;
  createdAt: string;
}

export interface VolumeTargets {
  weeklySetTargets: Partial<Record<MuscleGroup, number>>;
  notes?: string;
}

export interface PersonalRecord {
  id: string;
  userId: string;
  exerciseId: string;
  exercise?: Pick<Exercise, 'id' | 'name'>;
  recordType: RecordType;
  value: number;
  setId: string | null;
  achievedAt: string;
  createdAt: string;
}

export interface WeeklyVolumeSummary {
  muscleGroup: MuscleGroup;
  totalSets: number;
  targetSets: number | null;
}

export interface WorkoutSummary {
  totalWorkouts: number;
  totalSets: number;
  totalVolumeKg: number;
  volumeByMuscle: Partial<Record<MuscleGroup, number>>;
}

export interface ParsedExercise {
  name: string;
  category: ExerciseCategory;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  equipment: Equipment;
  instructions: string | null;
}
