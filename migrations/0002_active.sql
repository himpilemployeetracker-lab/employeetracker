-- Adds account on/off switch for employees (run once on the existing cloud database)
ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
