-- How lively an animated chat character is (Website chat › Chat avatar): 'lively' (activities with
-- sounds), 'quiet' (activities, no sounds) or 'calm' (just blinks and breathes).
ALTER TABLE "widget_settings" ADD COLUMN IF NOT EXISTS "avatar_motion" text NOT NULL DEFAULT 'lively';
