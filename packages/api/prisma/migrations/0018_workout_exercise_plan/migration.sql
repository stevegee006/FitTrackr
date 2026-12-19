-- What the program prescribed for THIS session (Round 3, H.1).
--
-- exercise_plan: keyed by exercise id, { repMin, repMax, rpe, name }. The rep
-- range overrides the exercise's global preference for this workout only; the
-- RPE is the target the logger prefills; name is the program's own spelling so
-- "Save to program" can find the exercise again. The cue stays in
-- exercise_notes (0013), which already was the program-cue map.
--
-- session_note: the program week's note, shown as a banner in the logger.
--
-- Both NULL on every existing row, which reads as "not from a program".
ALTER TABLE "workouts" ADD COLUMN "exercise_plan" JSONB;
ALTER TABLE "workouts" ADD COLUMN "session_note" TEXT;
