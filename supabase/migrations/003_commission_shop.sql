-- Migration 003: Commission Shop (Aarhat) Phase 1 — Settings, Grades, Charge Types
-- Additive and reversible; does not modify existing tables.

CREATE TABLE IF NOT EXISTS commission_settings (
  business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  maund_kg INTEGER NOT NULL DEFAULT 40,
  language TEXT NOT NULL DEFAULT 'en',
  slip_header TEXT DEFAULT '',
  slip_footer TEXT DEFAULT '',
  slip_logo_uri TEXT DEFAULT '',
  stock_in_prefix TEXT NOT NULL DEFAULT 'IN-',
  sale_prefix TEXT NOT NULL DEFAULT 'SL-',
  payment_prefix TEXT NOT NULL DEFAULT 'PM-',
  settlement_prefix TEXT NOT NULL DEFAULT 'ST-',
  next_stock_in_number INTEGER NOT NULL DEFAULT 1,
  next_sale_number INTEGER NOT NULL DEFAULT 1,
  next_payment_number INTEGER NOT NULL DEFAULT 1,
  next_settlement_number INTEGER NOT NULL DEFAULT 1,
  rounding_rule TEXT NOT NULL DEFAULT 'half_up_paisa',
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS commission_grades (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS commission_charge_types (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  name_ur TEXT DEFAULT '',
  calc_mode TEXT NOT NULL DEFAULT 'fixed',
  default_rate INTEGER NOT NULL DEFAULT 0,
  default_payer TEXT NOT NULL DEFAULT 'farmer',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER DEFAULT 0,
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE commission_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_charge_types ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own commission_settings"
  ON commission_settings FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));

CREATE POLICY "Users manage own commission_grades"
  ON commission_grades FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));

CREATE POLICY "Users manage own commission_charge_types"
  ON commission_charge_types FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));
