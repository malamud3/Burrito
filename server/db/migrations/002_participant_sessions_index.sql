CREATE INDEX IF NOT EXISTS participant_sessions_code_idx
  ON participant_sessions(participant_code, assessment_only, created_at DESC);
