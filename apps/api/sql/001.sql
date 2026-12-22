CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  email text UNIQUE NOT NULL,
  display_name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  teams jsonb NOT NULL,
  state jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('scheduled', 'running', 'paused', 'completed')),
  sequence bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS deliveries (
  match_id uuid NOT NULL REFERENCES matches(id),
  sequence bigint NOT NULL,
  innings integer NOT NULL,
  over_number integer NOT NULL,
  event jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, sequence)
);

CREATE TABLE IF NOT EXISTS predictions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  match_id uuid NOT NULL REFERENCES matches(id),
  innings integer NOT NULL,
  over_number integer NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('low', 'medium', 'high')),
  actual_runs integer,
  points integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'scored', 'void')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, match_id, innings, over_number)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id),
  user_id uuid NOT NULL REFERENCES users(id),
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_match_time ON chat_messages(match_id, created_at DESC);

CREATE TABLE IF NOT EXISTS questions (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id),
  user_id uuid NOT NULL REFERENCES users(id),
  question text NOT NULL,
  answer text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
