-- Company settings (single row)
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  clock_in_from TEXT NOT NULL,
  clock_in_until TEXT NOT NULL,
  shift_start TEXT NOT NULL,
  grace_minutes INTEGER NOT NULL,
  work_days TEXT NOT NULL,
  office_lat REAL,
  office_lng REAL,
  radius_meters INTEGER NOT NULL
);
INSERT OR IGNORE INTO settings
  (id, clock_in_from, clock_in_until, shift_start, grace_minutes, work_days, office_lat, office_lng, radius_meters)
  VALUES (1, '07:00', '10:00', '08:00', 10, '[1,2,3,4,5,6]', NULL, NULL, 50);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'employee')),
  rate REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  clock_in TEXT NOT NULL,
  clock_out TEXT,
  rate REAL NOT NULL,
  in_lat REAL, in_lng REAL, in_acc REAL,
  out_lat REAL, out_lng REAL, out_acc REAL,
  edited INTEGER NOT NULL DEFAULT 0,
  edited_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_records_user ON records(user_id, clock_in);
-- Database-level guarantee: one open shift per employee, even with double clicks
CREATE UNIQUE INDEX IF NOT EXISTS one_open_shift ON records(user_id) WHERE clock_out IS NULL;

-- Demo accounts (change these passwords after your first login setup)
INSERT OR IGNORE INTO users (id, name, email, password_hash, salt, role, rate) VALUES
  ('admin-1', 'Admin', 'admin@company.com', '9LaJLC5rmGjIJq+IBMyrX271wAjiEVRy6fAwHvP0ztM=', '95xxSuu1Px+lpG0MSoJ5pg==', 'admin', 0),
  ('emp-1', 'Juan Dela Cruz', 'juan@company.com', '5JHak+XT4Wcef/G+yvkFgeB+QGHN1HtFc6bV9XKxiV8=', 'Fxz48eLyYzEyMMBIhRUjCQ==', 'employee', 150),
  ('emp-2', 'Maria Santos', 'maria@company.com', 'zwPyTuc6Sz4UoFCTWI9fSFfg+dHvsJ1n6pPGPCXNehg=', 's+BrI8/zKVB9+TKFNN64jw==', 'employee', 175);
