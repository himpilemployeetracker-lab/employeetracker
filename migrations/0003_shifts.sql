-- Shift notes and manual-shift flag (run once on the existing cloud database)
ALTER TABLE records ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE records ADD COLUMN manual INTEGER NOT NULL DEFAULT 0;
