-- Migration 006: Wahgra Brothers Commission Shop — Hawala, Bardana, Mazdoori, Bank Transactions
-- Additive and reversible; does not drop or rename existing tables/columns.

ALTER TABLE commission_settings ADD COLUMN IF NOT EXISTS bardana_grams_per_bag INTEGER NOT NULL DEFAULT 2250;
ALTER TABLE commission_settings ADD COLUMN IF NOT EXISTS next_hawala_number INTEGER NOT NULL DEFAULT 1;

ALTER TABLE commission_lots ADD COLUMN IF NOT EXISTS hawala_number TEXT DEFAULT '';
ALTER TABLE commission_lots ADD COLUMN IF NOT EXISTS mazdoori_deduction_grams BIGINT NOT NULL DEFAULT 0;

ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS hawala_number TEXT DEFAULT '';
ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS buyer_phone TEXT DEFAULT '';
ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS bag_count INTEGER DEFAULT 0;
ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS kaanta_grams BIGINT DEFAULT 0;
ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS bardana_grams BIGINT DEFAULT 0;
ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS mazdoori_grams BIGINT DEFAULT 0;
ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS kaat_grams BIGINT DEFAULT 0;
ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS extra_charge_label TEXT DEFAULT '';
ALTER TABLE commission_sales ADD COLUMN IF NOT EXISTS extra_charge_paisa BIGINT DEFAULT 0;

CREATE TABLE IF NOT EXISTS commission_bank_transactions (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  tx_date TEXT NOT NULL,
  direction TEXT NOT NULL, -- in | out
  channel TEXT NOT NULL,   -- cash | bank | jazzcash_easypaisa | cheque
  amount_paisa BIGINT NOT NULL,
  description TEXT DEFAULT '',
  reference_no TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE commission_bank_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own commission_bank_transactions"
  ON commission_bank_transactions FOR ALL
  USING (business_id IN (SELECT business_id FROM profiles WHERE id = auth.uid()::TEXT));
