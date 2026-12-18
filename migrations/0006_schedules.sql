-- Admin-assigned schedule: which shift each employee works on which day (run once on the cloud database)
CREATE TABLE IF NOT EXISTS schedules (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_date TEXT NOT NULL,
  shift_type_id TEXT NOT NULL REFERENCES shift_types(id),
  start_time TEXT NOT NULL,
  end_time TEXT,
  UNIQUE (user_id, work_date)
);
CREATE INDEX IF NOT EXISTS idx_schedules_date ON schedules(work_date);
ALTER TABLE records ADD COLUMN scheduled_start TEXT;
