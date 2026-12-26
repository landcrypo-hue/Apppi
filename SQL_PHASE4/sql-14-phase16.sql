-- Phase 16 : loyers des locaux de la residence
ALTER TABLE units ADD COLUMN rent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE syndic_incomes ADD COLUMN period TEXT;
CREATE INDEX IF NOT EXISTS idx_incomes_unit_period ON syndic_incomes (unit_id, period);
