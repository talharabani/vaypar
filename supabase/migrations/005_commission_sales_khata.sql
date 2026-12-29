-- Migration 005: Commission Shop (Aarhat) Phases 3 & 4 — Sales, Charges, Payments, Khata Ledger
-- Additive and reversible; does not modify existing tables.

CREATE TABLE IF NOT EXISTS commission_sales (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  slip_number TEXT NOT NULL,
  settlement_slip_number TEXT DEFAULT '',
  sale_date TEXT NOT NULL,
  lot_id TEXT NOT NULL,
  lot_slip_number TEXT NOT NULL,
  ownership TEXT NOT NULL,
  buyer_id TEXT NOT NULL,
  buyer_name TEXT NOT NULL,
  farmer_id TEXT DEFAULT '',
  farmer_name TEXT DEFAULT '',
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  grade_name TEXT NOT NULL,
  weight_grams BIGINT NOT NULL,
  maund_kg_snapshot INTEGER NOT NULL,
  rate_paisa BIGINT NOT NULL,
  rate_unit TEXT NOT NULL,
  gross_amount_paisa BIGINT NOT NULL,
  buyer_charges_paisa BIGINT NOT NULL DEFAULT 0,
  farmer_charges_paisa BIGINT NOT NULL DEFAULT 0,
  shop_charges_paisa BIGINT NOT NULL DEFAULT 0,
  buyer_total_paisa BIGINT NOT NULL,
  farmer_net_paisa BIGINT NOT NULL DEFAULT 0,
  commission_income_paisa BIGINT NOT NULL DEFAULT 0,
  paid_amount_paisa BIGINT NOT NULL DEFAULT 0,
  balance_paisa BIGINT NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  notes TEXT DEFAULT '',
  reversed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS commission_sale_charges (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  sale_id TEXT NOT NULL REFERENCES commission_sales(id) ON DELETE CASCADE,
  charge_type_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  name_ur TEXT DEFAULT '',
  calc_mode TEXT NOT NULL,
  rate INTEGER NOT NULL,
  payer TEXT NOT NULL,
  amount_paisa BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS commission_payments (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  slip_number TEXT NOT NULL,
  payment_date TEXT NOT NULL,
  party_id TEXT NOT NULL,
  party_name TEXT NOT NULL,
  direction TEXT NOT NULL, -- received | paid | advance_peshgi
  amount_paisa BIGINT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  reference_no TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  reversed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS commission_ledger_entries (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL,
  entry_number TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  entry_type TEXT NOT NULL, -- opening | sale | settlement | payment | advance | manual | reversal
  reference_id TEXT DEFAULT '',
  slip_number TEXT DEFAULT '',
  description TEXT NOT NULL,
  product_name TEXT DEFAULT '',
  grade_name TEXT DEFAULT '',
  weight_grams BIGINT NOT NULL DEFAULT 0,
  maund_kg_snapshot INTEGER NOT NULL DEFAULT 40,
  rate_paisa BIGINT NOT NULL DEFAULT 0,
  rate_unit TEXT DEFAULT 'maund',
  debit_paisa BIGINT NOT NULL DEFAULT 0,
  credit_paisa BIGINT NOT NULL DEFAULT 0,
  running_balance_paisa BIGINT NOT NULL DEFAULT 0,
  is_reversal BOOLEAN NOT NULL DEFAULT FALSE,
  reversed_entry_id TEXT DEFAULT '',
  reversal_reason TEXT DEFAULT '',
  reversed_by TEXT DEFAULT '',
  reversed_at TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE commission_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_sale_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_ledger_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own commission_sales"
  ON commission_sales FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));

CREATE POLICY "Users manage own commission_sale_charges"
  ON commission_sale_charges FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));

CREATE POLICY "Users manage own commission_payments"
  ON commission_payments FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));

CREATE POLICY "Users manage own commission_ledger_entries"
  ON commission_ledger_entries FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));
