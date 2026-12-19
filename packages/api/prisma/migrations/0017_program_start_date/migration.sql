-- The day a program starts, as the athlete chose it on create ("today" or
-- "next Monday") or on Restart. Programs had no start date: it was derived
-- from the first logged session, so a block generated on a Thursday showed
-- "Week 1" with nothing logged and no way to say "begin Monday".
--
-- NULL keeps the old derivation, which is every existing row.
ALTER TABLE "programs" ADD COLUMN "start_date" DATE;
