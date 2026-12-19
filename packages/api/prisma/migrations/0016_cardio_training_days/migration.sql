-- Round 2, D.2: strength and cardio are counted separately.
--
-- Imported walks used to count as training days, so a lifter with two logged
-- sets read "5 of 5 days" for the week. Whether cardio counts toward the
-- weekly goal (and the streak built on it) is now the athlete's choice, and
-- off by default.
ALTER TABLE "user_settings" ADD COLUMN "cardio_counts_as_training" BOOLEAN NOT NULL DEFAULT false;
