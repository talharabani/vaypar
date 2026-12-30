-- Migration 007: Wahgra Brothers — Plastic Bag Bardana, Mazdoori 0.5kg setting, Bag Type per entry
-- Additive and reversible; does not drop or rename existing tables/columns.

ALTER TABLE commission_settings ADD COLUMN IF NOT EXISTS plastic_bardana_grams_per_bag INTEGER NOT NULL DEFAULT 1250;
ALTER TABLE commission_settings ADD COLUMN IF NOT EXISTS mazdoori_grams_per_bag INTEGER NOT NULL DEFAULT 500;

ALTER TABLE commission_lots ADD COLUMN IF NOT EXISTS bag_type TEXT NOT NULL DEFAULT 'jute';
ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS bag_type TEXT NOT NULL DEFAULT 'jute';
