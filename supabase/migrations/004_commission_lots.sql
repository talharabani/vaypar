-- Migration 004: Commission Shop (Aarhat) Phase 2 — Products, Parties, Stock Lots, Adjustments
-- Additive and reversible; does not modify existing tables.

CREATE TABLE IF NOT EXISTS commission_parties (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  account_number TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  village TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'both', -- buyer, farmer, both
  opening_balance_paisa BIGINT NOT NULL DEFAULT 0,
  balance_paisa BIGINT NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS commission_products (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT DEFAULT 'Grain',
  default_grade_id TEXT DEFAULT '',
  default_grade_name TEXT DEFAULT 'A',
  rate_paisa BIGINT NOT NULL DEFAULT 0,
  rate_unit TEXT NOT NULL DEFAULT 'maund',
  min_stock_grams BIGINT NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS commission_lots (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  slip_number TEXT NOT NULL,
  lot_date TEXT NOT NULL,
  supplier_id TEXT DEFAULT '',
  supplier_name TEXT DEFAULT '',
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  grade_id TEXT DEFAULT '',
  grade_name TEXT NOT NULL,
  ownership TEXT NOT NULL DEFAULT 'commission', -- own | commission
  gross_grams BIGINT NOT NULL DEFAULT 0,
  bag_count INTEGER DEFAULT 0,
  bardana_deduction_grams BIGINT NOT NULL DEFAULT 0,
  katt_deduction_grams BIGINT NOT NULL DEFAULT 0,
  net_grams BIGINT NOT NULL DEFAULT 0,
  remaining_grams BIGINT NOT NULL DEFAULT 0,
  purchase_rate_paisa BIGINT NOT NULL DEFAULT 0,
  purchase_rate_unit TEXT NOT NULL DEFAULT 'maund',
  vehicle_number TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS commission_stock_adjustments (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  lot_id TEXT NOT NULL REFERENCES commission_lots(id) ON DELETE CASCADE,
  adjustment_type TEXT NOT NULL, -- shortage | wastage | adjustment
  grams_delta BIGINT NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE commission_parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_stock_adjustments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own commission_parties"
  ON commission_parties FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));

CREATE POLICY "Users manage own commission_products"
  ON commission_products FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));

CREATE POLICY "Users manage own commission_lots"
  ON commission_lots FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));

CREATE POLICY "Users manage own commission_stock_adjustments"
  ON commission_stock_adjustments FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));
