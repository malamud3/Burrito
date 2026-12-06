CREATE TABLE IF NOT EXISTS participant_sessions (
  session_id TEXT PRIMARY KEY,
  participant_code TEXT NOT NULL,
  activity_path TEXT NOT NULL DEFAULT 'renato',
  assessment_only BOOLEAN NOT NULL DEFAULT FALSE,
  state JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS event_logs (
  event_id TEXT PRIMARY KEY,
  session_id TEXT REFERENCES participant_sessions(session_id) ON DELETE SET NULL,
  timestamp_ms BIGINT NOT NULL,
  iso_time TEXT,
  action_type TEXT NOT NULL,
  skill TEXT,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS event_logs_session_time_idx
  ON event_logs(session_id, timestamp_ms, event_id);

CREATE INDEX IF NOT EXISTS event_logs_action_type_idx
  ON event_logs(action_type);

CREATE TABLE IF NOT EXISTS legacy_imports (
  import_id UUID PRIMARY KEY,
  imported_events INTEGER NOT NULL,
  imported_sessions INTEGER NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
