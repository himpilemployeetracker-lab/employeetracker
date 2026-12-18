-- Payroll deductions and payday settings (run once on the cloud database)
ALTER TABLE settings ADD COLUMN payroll TEXT;
