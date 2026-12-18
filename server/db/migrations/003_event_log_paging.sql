CREATE INDEX IF NOT EXISTS event_logs_time_idx
  ON event_logs(timestamp_ms, event_id);
