-- Shift types that employees choose at clock-in (run once on the existing cloud database)
CREATE TABLE IF NOT EXISTS shift_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  start_time TEXT NOT NULL,
  rate REAL NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
ALTER TABLE records ADD COLUMN shift_type_id TEXT;
INSERT OR IGNORE INTO shift_types (id, name, start_time, rate, active)
  VALUES ('regular', 'Regular day shift', '08:00', 150, 1);
