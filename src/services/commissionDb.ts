import { getDB } from './sqlite';
import type { ChargeCalcMode, ChargePayer } from './commissionMath';

export interface CommissionSettings {
  businessId: string;
  maundKg: number;
  language: 'en' | 'ur' | 'bilingual';
  slipHeader: string;
  slipFooter: string;
  slipLogoUri: string;
  stockInPrefix: string;
  salePrefix: string;
  paymentPrefix: string;
  settlementPrefix: string;
  nextStockInNumber: number;
  nextSaleNumber: number;
  nextPaymentNumber: number;
  nextSettlementNumber: number;
  roundingRule: string;
  lastUpdated: string;
}

export interface CommissionGrade {
  id: string;
  businessId: string;
  name: string;
  sortOrder: number;
  active: number;
  lastUpdated: string;
}

export interface CommissionChargeType {
  id: string;
  businessId: string;
  code: string;
  name: string;
  nameUr: string;
  calcMode: ChargeCalcMode;
  /** Basis points for 'percent' (e.g. 200 = 2.00%); integer paisa for 'per_maund' or 'fixed' */
  defaultRate: number;
  defaultPayer: ChargePayer;
  active: number;
  sortOrder: number;
  lastUpdated: string;
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).substring(2, 10)}${Date.now().toString(36)}`;
}

let tablesInitialized = false;

export async function initCommissionTables(): Promise<void> {
  if (tablesInitialized) return;
  const db = await getDB();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS commission_settings (
      businessId TEXT PRIMARY KEY,
      maundKg INTEGER NOT NULL DEFAULT 40,
      language TEXT NOT NULL DEFAULT 'en',
      slipHeader TEXT DEFAULT '',
      slipFooter TEXT DEFAULT '',
      slipLogoUri TEXT DEFAULT '',
      stockInPrefix TEXT NOT NULL DEFAULT 'IN-',
      salePrefix TEXT NOT NULL DEFAULT 'SL-',
      paymentPrefix TEXT NOT NULL DEFAULT 'PM-',
      settlementPrefix TEXT NOT NULL DEFAULT 'ST-',
      nextStockInNumber INTEGER NOT NULL DEFAULT 1,
      nextSaleNumber INTEGER NOT NULL DEFAULT 1,
      nextPaymentNumber INTEGER NOT NULL DEFAULT 1,
      nextSettlementNumber INTEGER NOT NULL DEFAULT 1,
      roundingRule TEXT NOT NULL DEFAULT 'half_up_paisa',
      lastUpdated TEXT
    );

    CREATE TABLE IF NOT EXISTS commission_grades (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      name TEXT NOT NULL,
      sortOrder INTEGER DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      lastUpdated TEXT
    );

    CREATE TABLE IF NOT EXISTS commission_charge_types (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      nameUr TEXT DEFAULT '',
      calcMode TEXT NOT NULL DEFAULT 'fixed',
      defaultRate INTEGER NOT NULL DEFAULT 0,
      defaultPayer TEXT NOT NULL DEFAULT 'farmer',
      active INTEGER NOT NULL DEFAULT 1,
      sortOrder INTEGER DEFAULT 0,
      lastUpdated TEXT
    );
  `);
  tablesInitialized = true;
}

export async function ensureCommissionDefaults(businessId: string): Promise<void> {
  await initCommissionTables();
  const db = await getDB();
  const now = new Date().toISOString();

  const existingSettings = await db.getFirstAsync<{ businessId: string }>(
    'SELECT businessId FROM commission_settings WHERE businessId = ?',
    [businessId]
  );

  if (!existingSettings) {
    await db.runAsync(
      `INSERT INTO commission_settings (
        businessId, maundKg, language, slipHeader, slipFooter, slipLogoUri,
        stockInPrefix, salePrefix, paymentPrefix, settlementPrefix,
        nextStockInNumber, nextSaleNumber, nextPaymentNumber, nextSettlementNumber,
        roundingRule, lastUpdated
      ) VALUES (?, 40, 'en', '', '', '', 'IN-', 'SL-', 'PM-', 'ST-', 1, 1, 1, 1, 'half_up_paisa', ?)`,
      [businessId, now]
    );
  }

  const gradeCount = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM commission_grades WHERE businessId = ?',
    [businessId]
  );

  if (!gradeCount || gradeCount.count === 0) {
    const defaultGrades = ['A', 'B', 'C'];
    for (let i = 0; i < defaultGrades.length; i++) {
      await db.runAsync(
        `INSERT INTO commission_grades (id, businessId, name, sortOrder, active, lastUpdated)
         VALUES (?, ?, ?, ?, 1, ?)`,
        [uid('grd'), businessId, defaultGrades[i], i, now]
      );
    }
  }

  const chargeCount = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM commission_charge_types WHERE businessId = ?',
    [businessId]
  );

  if (!chargeCount || chargeCount.count === 0) {
    const defaults: Array<{
      code: string;
      name: string;
      nameUr: string;
      calcMode: ChargeCalcMode;
      defaultRate: number;
      defaultPayer: ChargePayer;
    }> = [
      { code: 'commission', name: 'Commission (Aarhat)', nameUr: 'آڑھت / کمیشن', calcMode: 'percent', defaultRate: 200, defaultPayer: 'farmer' },
      { code: 'palledari', name: 'Labour (Palledari)', nameUr: 'پلے داری', calcMode: 'per_maund', defaultRate: 0, defaultPayer: 'buyer' },
      { code: 'tulai', name: 'Weighing (Tulai)', nameUr: 'تلائی', calcMode: 'fixed', defaultRate: 0, defaultPayer: 'farmer' },
      { code: 'bardana', name: 'Bags (Bardana)', nameUr: 'باردانہ', calcMode: 'fixed', defaultRate: 0, defaultPayer: 'buyer' },
      { code: 'kiraya', name: 'Transport (Kiraya)', nameUr: 'کرایہ', calcMode: 'fixed', defaultRate: 0, defaultPayer: 'farmer' },
      { code: 'market_fee', name: 'Market Fee', nameUr: 'مارکیٹ فیس', calcMode: 'fixed', defaultRate: 0, defaultPayer: 'farmer' },
    ];

    for (let i = 0; i < defaults.length; i++) {
      const d = defaults[i];
      await db.runAsync(
        `INSERT INTO commission_charge_types (
          id, businessId, code, name, nameUr, calcMode, defaultRate, defaultPayer, active, sortOrder, lastUpdated
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [uid('chg'), businessId, d.code, d.name, d.nameUr, d.calcMode, d.defaultRate, d.defaultPayer, i, now]
      );
    }
  }
}

// ─── Settings CRUD ───────────────────────────────────────────────────────────

export async function getCommissionSettings(businessId: string): Promise<CommissionSettings> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const row = await db.getFirstAsync<CommissionSettings>(
    'SELECT * FROM commission_settings WHERE businessId = ?',
    [businessId]
  );
  return row!;
}

export async function saveCommissionSettings(
  businessId: string,
  updates: Partial<Omit<CommissionSettings, 'businessId'>>
): Promise<CommissionSettings> {
  const current = await getCommissionSettings(businessId);
  const db = await getDB();
  const now = new Date().toISOString();
  const merged: CommissionSettings = {
    ...current,
    ...updates,
    businessId,
    maundKg: Math.max(1, Math.round(updates.maundKg ?? current.maundKg)),
    lastUpdated: now,
  };

  await db.runAsync(
    `UPDATE commission_settings SET
      maundKg = ?, language = ?, slipHeader = ?, slipFooter = ?, slipLogoUri = ?,
      stockInPrefix = ?, salePrefix = ?, paymentPrefix = ?, settlementPrefix = ?,
      nextStockInNumber = ?, nextSaleNumber = ?, nextPaymentNumber = ?, nextSettlementNumber = ?,
      roundingRule = ?, lastUpdated = ?
     WHERE businessId = ?`,
    [
      merged.maundKg,
      merged.language,
      merged.slipHeader,
      merged.slipFooter,
      merged.slipLogoUri,
      merged.stockInPrefix,
      merged.salePrefix,
      merged.paymentPrefix,
      merged.settlementPrefix,
      merged.nextStockInNumber,
      merged.nextSaleNumber,
      merged.nextPaymentNumber,
      merged.nextSettlementNumber,
      merged.roundingRule,
      merged.lastUpdated,
      businessId,
    ]
  );
  return merged;
}

// ─── Grades CRUD ─────────────────────────────────────────────────────────────

export async function getGrades(businessId: string, activeOnly = false): Promise<CommissionGrade[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const sql = activeOnly
    ? 'SELECT * FROM commission_grades WHERE businessId = ? AND active = 1 ORDER BY sortOrder ASC, name ASC'
    : 'SELECT * FROM commission_grades WHERE businessId = ? ORDER BY sortOrder ASC, name ASC';
  return db.getAllAsync<CommissionGrade>(sql, [businessId]);
}

export async function upsertGrade(
  businessId: string,
  grade: { id?: string; name: string; active?: number; sortOrder?: number }
): Promise<CommissionGrade> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const now = new Date().toISOString();
  const id = grade.id || uid('grd');
  const active = grade.active ?? 1;
  const sortOrder = grade.sortOrder ?? 99;

  await db.runAsync(
    `INSERT INTO commission_grades (id, businessId, name, sortOrder, active, lastUpdated)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       sortOrder = excluded.sortOrder,
       active = excluded.active,
       lastUpdated = excluded.lastUpdated`,
    [id, businessId, grade.name.trim(), sortOrder, active, now]
  );

  return { id, businessId, name: grade.name.trim(), sortOrder, active, lastUpdated: now };
}

export async function toggleGradeActive(businessId: string, id: string, active: boolean): Promise<void> {
  const db = await getDB();
  await db.runAsync(
    'UPDATE commission_grades SET active = ?, lastUpdated = ? WHERE id = ? AND businessId = ?',
    [active ? 1 : 0, new Date().toISOString(), id, businessId]
  );
}

// ─── Charge Types CRUD ───────────────────────────────────────────────────────

export async function getChargeTypes(businessId: string, activeOnly = false): Promise<CommissionChargeType[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const sql = activeOnly
    ? 'SELECT * FROM commission_charge_types WHERE businessId = ? AND active = 1 ORDER BY sortOrder ASC, name ASC'
    : 'SELECT * FROM commission_charge_types WHERE businessId = ? ORDER BY sortOrder ASC, name ASC';
  return db.getAllAsync<CommissionChargeType>(sql, [businessId]);
}

export async function upsertChargeType(
  businessId: string,
  charge: {
    id?: string;
    code?: string;
    name: string;
    nameUr?: string;
    calcMode: ChargeCalcMode;
    defaultRate: number;
    defaultPayer: ChargePayer;
    active?: number;
    sortOrder?: number;
  }
): Promise<CommissionChargeType> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const now = new Date().toISOString();
  const id = charge.id || uid('chg');
  const code = charge.code || `custom_${id.slice(-6)}`;
  const active = charge.active ?? 1;
  const sortOrder = charge.sortOrder ?? 99;

  await db.runAsync(
    `INSERT INTO commission_charge_types (
      id, businessId, code, name, nameUr, calcMode, defaultRate, defaultPayer, active, sortOrder, lastUpdated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      nameUr = excluded.nameUr,
      calcMode = excluded.calcMode,
      defaultRate = excluded.defaultRate,
      defaultPayer = excluded.defaultPayer,
      active = excluded.active,
      sortOrder = excluded.sortOrder,
      lastUpdated = excluded.lastUpdated`,
    [
      id,
      businessId,
      code,
      charge.name.trim(),
      (charge.nameUr ?? '').trim(),
      charge.calcMode,
      Math.max(0, Math.round(charge.defaultRate)),
      charge.defaultPayer,
      active,
      sortOrder,
      now,
    ]
  );

  return {
    id,
    businessId,
    code,
    name: charge.name.trim(),
    nameUr: (charge.nameUr ?? '').trim(),
    calcMode: charge.calcMode,
    defaultRate: Math.max(0, Math.round(charge.defaultRate)),
    defaultPayer: charge.defaultPayer,
    active,
    sortOrder,
    lastUpdated: now,
  };
}

export async function toggleChargeTypeActive(businessId: string, id: string, active: boolean): Promise<void> {
  const db = await getDB();
  await db.runAsync(
    'UPDATE commission_charge_types SET active = ?, lastUpdated = ? WHERE id = ? AND businessId = ?',
    [active ? 1 : 0, new Date().toISOString(), id, businessId]
  );
}
