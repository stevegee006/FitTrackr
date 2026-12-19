-- Round 4, Phase K: background, accent, glass, motion and mode, per user.
--
-- { "bg": "aurora", "accent": "indigo", "glass": "frosted", "motion": "off",
--   "mode": "system" } (validated by `appearanceSchema` in shared). NULL until
-- the athlete first opens Appearance; the old `dark_mode` column stays for
-- clients that still send it.
ALTER TABLE "user_settings" ADD COLUMN "appearance" JSONB;
