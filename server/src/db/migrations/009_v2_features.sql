-- Elauxi 2.0

-- Habits: which weekdays they're due (0 = Sunday … 6 = Saturday) and an optional reminder time.
ALTER TABLE habits ADD COLUMN days smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}';
ALTER TABLE habits ADD COLUMN reminder_time text CHECK (reminder_time IS NULL OR reminder_time ~ '^[0-2][0-9]:[0-5][0-9]$');

-- Journal: entries can be edited for 24 hours after they're written.
ALTER TABLE journal_entries ADD COLUMN updated_at timestamptz;

-- Sleep: one row per night. `day` is the date you woke up.
CREATE TABLE sleep_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  day date NOT NULL,
  quality smallint CHECK (quality BETWEEN 1 AND 5),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at AND end_at - start_at <= interval '18 hours')
);
CREATE INDEX sleep_logs_user_idx ON sleep_logs (user_id, day DESC);

-- Focus sessions, for the weekly report.
CREATE TABLE focus_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  minutes int NOT NULL CHECK (minutes BETWEEN 1 AND 240),
  label text,
  day date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX focus_sessions_user_idx ON focus_sessions (user_id, day DESC);

-- Guided sessions with Lumi (Decisions and Future Me): questions, answers and the final result, encrypted.
CREATE TABLE guided_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('decision', 'future')),
  topic_enc text NOT NULL,
  data_enc text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guided_sessions_user_idx ON guided_sessions (user_id, kind, created_at DESC);

-- Smart planner: the latest weekly / monthly plan per person.
CREATE TABLE ai_plans (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period text NOT NULL CHECK (period IN ('week', 'month')),
  start_date date NOT NULL,
  data jsonb NOT NULL,
  applied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, period)
);

-- Coach: several conversations per person. Earlier messages move into one "Earlier chat".
CREATE TABLE ai_chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New chat',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_chats_user_idx ON ai_chats (user_id, updated_at DESC);
ALTER TABLE ai_messages ADD COLUMN chat_id uuid REFERENCES ai_chats(id) ON DELETE CASCADE;
INSERT INTO ai_chats (user_id, title, created_at, updated_at)
  SELECT user_id, 'Earlier chat', min(created_at), max(created_at) FROM ai_messages GROUP BY user_id;
UPDATE ai_messages m SET chat_id = c.id FROM ai_chats c WHERE c.user_id = m.user_id AND m.chat_id IS NULL;
CREATE INDEX ai_messages_chat_idx ON ai_messages (chat_id, id DESC);

-- Weekly report: when it was sent, so the scheduler sends it once.
ALTER TABLE ai_reviews ADD COLUMN stats jsonb;
ALTER TABLE ai_reviews ADD COLUMN notified_at timestamptz;
