-- Areas of life the person picked at sign-up ("What are your main goals right now?").
-- Used to personalize Home and the coach.
ALTER TABLE profiles ADD COLUMN focus_areas text[] NOT NULL DEFAULT '{}';
