import { getDB } from './sqlite';
import { calculateSaleBreakdown, MANDI_COMMODITY_TEMPLATES, toPaisa } from './commissionMath';
import type { BagType, ChargeCalcMode, ChargeInput, ChargePayer, RateUnit, TrackingMode } from './commissionMath';

export type PartyRole = 'buyer' | 'farmer' | 'aarhti' | 'both';
export type LotOwnership = 'own' | 'commission';
export type StockAdjustmentType = 'shortage' | 'wastage' | 'adjustment';
export type CommissionPaymentMethod = 'cash' | 'bank' | 'cheque' | 'mobile_wallet';
export type PaymentDirection = 'received' | 'paid' | 'advance_peshgi';
export type LedgerEntryType = 'opening' | 'sale' | 'settlement' | 'payment' | 'advance' | 'manual' | 'reversal';

export interface CommissionParty {
  id: string;
  businessId: string;
  accountNumber: string;
  name: string;
  phone: string;
  village: string;
  role: PartyRole;
  /** Positive = to receive (lena), Negative = to pay (dena) */
  openingBalancePaisa: number;
  balancePaisa: number;
  notes: string;
  dueDate?: string;
  active: number;
  lastUpdated: string;
}

export interface CommissionProduct {
  id: string;
  businessId: string;
  name: string;
  category: string;
  defaultGradeId: string;
  defaultGradeName: string;
  trackingMode: TrackingMode;
  ratePaisa: number;
  rateUnit: RateUnit;
  minStockGrams: number;
  notes: string;
  dueDate?: string;
  active: number;
  lastUpdated: string;
}

export interface CommissionLot {
  id: string;
  businessId: string;
  slipNumber: string;
  hawalaNumber?: string;
  lotDate: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  gradeId: string;
  gradeName: string;
  ownership: LotOwnership;
  trackingMode: TrackingMode;
  grossGrams: number;
  bagCount: number;
  bagType?: BagType;
  bardanaDeductionGrams: number;
  mazdooriDeductionGrams?: number;
  kattDeductionGrams: number;
  netGrams: number;
  remainingGrams: number;
  purchaseRatePaisa: number;
  purchaseRateUnit: RateUnit;
  vehicleNumber: string;
  notes: string;
  createdAt: string;
  lastUpdated: string;
}

export interface CommissionStockAdjustment {
  id: string;
  businessId: string;
  lotId: string;
  adjustmentType: StockAdjustmentType;
  gramsDelta: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface ProductGradeStockSummary {
  productId: string;
  productName: string;
  gradeName: string;
  totalRemainingGrams: number;
  minStockGrams: number;
  lotCount: number;
  isLowStock: boolean;
}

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
  bardanaGramsPerBag: number;
  plasticBardanaGramsPerBag: number;
  mazdooriGramsPerBag: number;
  nextHawalaNumber: number;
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
let tablesInitPromise: Promise<void> | null = null;
const defaultsPromises = new Map<string, Promise<void>>();

export async function initCommissionTables(): Promise<void> {
  if (tablesInitialized) return;
  if (tablesInitPromise) return tablesInitPromise;
  tablesInitPromise = (async () => {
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
      bardanaGramsPerBag INTEGER NOT NULL DEFAULT 2250,
      plasticBardanaGramsPerBag INTEGER NOT NULL DEFAULT 1250,
      mazdooriGramsPerBag INTEGER NOT NULL DEFAULT 500,
      nextHawalaNumber INTEGER NOT NULL DEFAULT 1,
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

    CREATE TABLE IF NOT EXISTS commission_parties (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      accountNumber TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      village TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'both',
      openingBalancePaisa INTEGER NOT NULL DEFAULT 0,
      balancePaisa INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      dueDate TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      lastUpdated TEXT
    );

    CREATE TABLE IF NOT EXISTS commission_products (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT DEFAULT 'Grain',
      defaultGradeId TEXT DEFAULT '',
      defaultGradeName TEXT DEFAULT 'A',
      trackingMode TEXT NOT NULL DEFAULT 'weight',
      ratePaisa INTEGER NOT NULL DEFAULT 0,
      rateUnit TEXT NOT NULL DEFAULT 'maund',
      minStockGrams INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      dueDate TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      lastUpdated TEXT
    );

    CREATE TABLE IF NOT EXISTS commission_lots (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      slipNumber TEXT NOT NULL,
      lotDate TEXT NOT NULL,
      supplierId TEXT DEFAULT '',
      supplierName TEXT DEFAULT '',
      productId TEXT NOT NULL,
      productName TEXT NOT NULL,
      gradeId TEXT DEFAULT '',
      gradeName TEXT NOT NULL,
      ownership TEXT NOT NULL DEFAULT 'commission',
      trackingMode TEXT NOT NULL DEFAULT 'weight',
      grossGrams INTEGER NOT NULL DEFAULT 0,
      bagCount INTEGER DEFAULT 0,
      bardanaDeductionGrams INTEGER NOT NULL DEFAULT 0,
      kattDeductionGrams INTEGER NOT NULL DEFAULT 0,
      netGrams INTEGER NOT NULL DEFAULT 0,
      remainingGrams INTEGER NOT NULL DEFAULT 0,
      purchaseRatePaisa INTEGER NOT NULL DEFAULT 0,
      purchaseRateUnit TEXT NOT NULL DEFAULT 'maund',
      vehicleNumber TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      createdAt TEXT,
      lastUpdated TEXT
    );

    CREATE TABLE IF NOT EXISTS commission_stock_adjustments (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      lotId TEXT NOT NULL,
      adjustmentType TEXT NOT NULL,
      gramsDelta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      createdBy TEXT DEFAULT '',
      createdAt TEXT
    );

    CREATE TABLE IF NOT EXISTS commission_sales (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      slipNumber TEXT NOT NULL,
      settlementSlipNumber TEXT DEFAULT '',
      saleDate TEXT NOT NULL,
      lotId TEXT NOT NULL,
      lotSlipNumber TEXT NOT NULL,
      ownership TEXT NOT NULL,
      buyerId TEXT NOT NULL,
      buyerName TEXT NOT NULL,
      farmerId TEXT DEFAULT '',
      farmerName TEXT DEFAULT '',
      productId TEXT NOT NULL,
      productName TEXT NOT NULL,
      gradeName TEXT NOT NULL,
      weightGrams INTEGER NOT NULL,
      maundKgSnapshot INTEGER NOT NULL,
      ratePaisa INTEGER NOT NULL,
      rateUnit TEXT NOT NULL,
      grossAmountPaisa INTEGER NOT NULL,
      buyerChargesPaisa INTEGER NOT NULL DEFAULT 0,
      farmerChargesPaisa INTEGER NOT NULL DEFAULT 0,
      shopChargesPaisa INTEGER NOT NULL DEFAULT 0,
      buyerTotalPaisa INTEGER NOT NULL,
      farmerNetPaisa INTEGER NOT NULL DEFAULT 0,
      commissionIncomePaisa INTEGER NOT NULL DEFAULT 0,
      paidAmountPaisa INTEGER NOT NULL DEFAULT 0,
      balancePaisa INTEGER NOT NULL DEFAULT 0,
      paymentMethod TEXT NOT NULL DEFAULT 'cash',
      notes TEXT DEFAULT '',
      reversed INTEGER NOT NULL DEFAULT 0,
      createdBy TEXT DEFAULT '',
      createdAt TEXT,
      lastUpdated TEXT
    );

    CREATE TABLE IF NOT EXISTS commission_sale_charges (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      saleId TEXT NOT NULL,
      chargeTypeId TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      nameUr TEXT DEFAULT '',
      calcMode TEXT NOT NULL,
      rate INTEGER NOT NULL,
      payer TEXT NOT NULL,
      amountPaisa INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS commission_payments (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      slipNumber TEXT NOT NULL,
      paymentDate TEXT NOT NULL,
      partyId TEXT NOT NULL,
      partyName TEXT NOT NULL,
      direction TEXT NOT NULL,
      amountPaisa INTEGER NOT NULL,
      paymentMethod TEXT NOT NULL DEFAULT 'cash',
      referenceNo TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      reversed INTEGER NOT NULL DEFAULT 0,
      createdBy TEXT DEFAULT '',
      createdAt TEXT
    );

    CREATE TABLE IF NOT EXISTS commission_ledger_entries (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      partyId TEXT NOT NULL,
      entryNumber TEXT NOT NULL,
      entryDate TEXT NOT NULL,
      entryType TEXT NOT NULL,
      referenceId TEXT DEFAULT '',
      slipNumber TEXT DEFAULT '',
      description TEXT NOT NULL,
      productName TEXT DEFAULT '',
      gradeName TEXT DEFAULT '',
      weightGrams INTEGER NOT NULL DEFAULT 0,
      maundKgSnapshot INTEGER NOT NULL DEFAULT 40,
      ratePaisa INTEGER NOT NULL DEFAULT 0,
      rateUnit TEXT DEFAULT 'maund',
      debitPaisa INTEGER NOT NULL DEFAULT 0,
      creditPaisa INTEGER NOT NULL DEFAULT 0,
      runningBalancePaisa INTEGER NOT NULL DEFAULT 0,
      isReversal INTEGER NOT NULL DEFAULT 0,
      reversedEntryId TEXT DEFAULT '',
      reversalReason TEXT DEFAULT '',
      reversedBy TEXT DEFAULT '',
      reversedAt TEXT DEFAULT '',
      createdBy TEXT DEFAULT '',
      createdAt TEXT
    );
    CREATE TABLE IF NOT EXISTS commission_bank_transactions (
      id TEXT PRIMARY KEY,
      businessId TEXT NOT NULL,
      txDate TEXT NOT NULL,
      direction TEXT NOT NULL,
      channel TEXT NOT NULL,
      amountPaisa INTEGER NOT NULL,
      description TEXT DEFAULT '',
      referenceNo TEXT DEFAULT '',
      createdBy TEXT DEFAULT '',
      createdAt TEXT
    );
  `);
  try {
    const setCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(commission_settings)');
    if (!setCols.some((c) => c.name === 'bardanaGramsPerBag')) {
      await db.execAsync('ALTER TABLE commission_settings ADD COLUMN bardanaGramsPerBag INTEGER NOT NULL DEFAULT 2250;');
    }
    if (!setCols.some((c) => c.name === 'plasticBardanaGramsPerBag')) {
      await db.execAsync('ALTER TABLE commission_settings ADD COLUMN plasticBardanaGramsPerBag INTEGER NOT NULL DEFAULT 1250;');
    }
    if (!setCols.some((c) => c.name === 'mazdooriGramsPerBag')) {
      await db.execAsync('ALTER TABLE commission_settings ADD COLUMN mazdooriGramsPerBag INTEGER NOT NULL DEFAULT 500;');
    }
    if (!setCols.some((c) => c.name === 'nextHawalaNumber')) {
      await db.execAsync('ALTER TABLE commission_settings ADD COLUMN nextHawalaNumber INTEGER NOT NULL DEFAULT 1;');
    }
    const prodCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(commission_products)');
    if (!prodCols.some((c) => c.name === 'trackingMode')) {
      await db.execAsync("ALTER TABLE commission_products ADD COLUMN trackingMode TEXT NOT NULL DEFAULT 'weight';");
    }
    const lotCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(commission_lots)');
    if (!lotCols.some((c) => c.name === 'trackingMode')) {
      await db.execAsync("ALTER TABLE commission_lots ADD COLUMN trackingMode TEXT NOT NULL DEFAULT 'weight';");
    }
    if (!lotCols.some((c) => c.name === 'hawalaNumber')) {
      await db.execAsync("ALTER TABLE commission_lots ADD COLUMN hawalaNumber TEXT DEFAULT '';");
    }
    if (!lotCols.some((c) => c.name === 'mazdooriDeductionGrams')) {
      await db.execAsync('ALTER TABLE commission_lots ADD COLUMN mazdooriDeductionGrams INTEGER NOT NULL DEFAULT 0;');
    }
    if (!lotCols.some((c) => c.name === 'bagType')) {
      await db.execAsync("ALTER TABLE commission_lots ADD COLUMN bagType TEXT NOT NULL DEFAULT 'jute';");
    }
    const saleCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(commission_sales)');
    const saleAddCols: Array<[string, string]> = [
      ['hawalaNumber', "TEXT DEFAULT ''"],
      ['buyerPhone', "TEXT DEFAULT ''"],
      ['bagCount', 'INTEGER DEFAULT 0'],
      ['bagType', "TEXT NOT NULL DEFAULT 'jute'"],
      ['kaantaGrams', 'INTEGER DEFAULT 0'],
      ['bardanaGrams', 'INTEGER DEFAULT 0'],
      ['mazdooriGrams', 'INTEGER DEFAULT 0'],
      ['kaatGrams', 'INTEGER DEFAULT 0'],
      ['extraChargeLabel', "TEXT DEFAULT ''"],
      ['extraChargePaisa', 'INTEGER DEFAULT 0'],
    ];
    for (const [col, def] of saleAddCols) {
      if (!saleCols.some((c) => c.name === col)) {
        await db.execAsync(`ALTER TABLE commission_sales ADD COLUMN ${col} ${def};`);
      }
    }
    const partyCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(commission_parties)');
    if (!partyCols.some((c) => c.name === 'dueDate')) {
      await db.execAsync("ALTER TABLE commission_parties ADD COLUMN dueDate TEXT DEFAULT '';");
    }
  } catch (e) {
    console.warn('[CommissionDb] ALTER guard:', e);
  }
  tablesInitialized = true;
  })().finally(() => {
    tablesInitPromise = null;
  });
  return tablesInitPromise;
}

export async function ensureCommissionDefaults(businessId: string): Promise<void> {
  const existing = defaultsPromises.get(businessId);
  if (existing) return existing;
  const task = (async () => {
    await initCommissionTables();
    await restoreCommissionFromWebIfEmpty(businessId);
    const db = await getDB();
    const now = new Date().toISOString();

    const existingSettings = await db.getFirstAsync<{ businessId: string }>(
      'SELECT businessId FROM commission_settings WHERE businessId = ?',
      [businessId]
    );

    if (!existingSettings) {
      await db.runAsync(
        `INSERT OR IGNORE INTO commission_settings (
          businessId, maundKg, language, slipHeader, slipFooter, slipLogoUri,
          stockInPrefix, salePrefix, paymentPrefix, settlementPrefix,
          nextStockInNumber, nextSaleNumber, nextPaymentNumber, nextSettlementNumber,
          bardanaGramsPerBag, plasticBardanaGramsPerBag, mazdooriGramsPerBag, nextHawalaNumber, roundingRule, lastUpdated
        ) VALUES (?, 40, 'en', '', '', '', 'IN-', 'SL-', 'PM-', 'ST-', 1, 1, 1, 1, 2250, 1250, 500, 1, 'half_up_paisa', ?)`,
        [businessId, now]
      );
    }

  // Ensure the 7 required commodities (Maize 2 types, Paddy 4 varieties, Wheat) exist separately.
  // Map any legacy generic "Makai" to "Peeli Makai", and any generic "Dhaan" / "Dhaan/Munji" to "Munji / Dhaan 1509".
  const existingProds = await db.getAllAsync<{ id: string; name: string }>(
    'SELECT id, name FROM commission_products WHERE businessId = ?',
    [businessId]
  );
  const hasPeeli = existingProds.some((p) => p.name.toLowerCase() === 'peeli makai');
  if (!hasPeeli) {
    const legacyMakai = existingProds.find(
      (p) => p.name.toLowerCase() === 'makai' || p.name.toLowerCase().includes('maize (makai')
    );
    if (legacyMakai) {
      await db.runAsync('UPDATE commission_products SET name = ?, lastUpdated = ? WHERE id = ? AND businessId = ?', ['Peeli Makai', now, legacyMakai.id, businessId]);
      await db.runAsync('UPDATE commission_lots SET productName = ? WHERE productId = ? AND businessId = ?', ['Peeli Makai', legacyMakai.id, businessId]);
      await db.runAsync('UPDATE commission_sales SET productName = ? WHERE productId = ? AND businessId = ?', ['Peeli Makai', legacyMakai.id, businessId]);
    }
  }
  const has1509 = existingProds.some((p) => p.name.toLowerCase() === 'munji / dhaan 1509');
  if (!has1509) {
    const legacyDhaan = existingProds.find(
      (p) => p.name.toLowerCase() === 'dhaan' || p.name.toLowerCase() === 'dhaan/munji' || p.name.toLowerCase() === 'munji'
    );
    if (legacyDhaan) {
      await db.runAsync('UPDATE commission_products SET name = ?, lastUpdated = ? WHERE id = ? AND businessId = ?', ['Munji / Dhaan 1509', now, legacyDhaan.id, businessId]);
      await db.runAsync('UPDATE commission_lots SET productName = ? WHERE productId = ? AND businessId = ?', ['Munji / Dhaan 1509', legacyDhaan.id, businessId]);
      await db.runAsync('UPDATE commission_sales SET productName = ? WHERE productId = ? AND businessId = ?', ['Munji / Dhaan 1509', legacyDhaan.id, businessId]);
    }
  }
  const requiredCommodities: Array<[string, number]> = [
    ['Peeli Makai', 240000],
    ['Wax Makai', 260000],
    ['Munji / Dhaan 1509', 415000],
    ['Munji / Dhaan Eri-6 (IRRI-6)', 340000],
    ['Munji / Dhaan Supri Desi', 380000],
    ['Munji / Dhaan Supri Hybrid', 360000],
    ['Gandum', 390000],
  ];
  const afterProds = await db.getAllAsync<{ name: string }>(
    'SELECT name FROM commission_products WHERE businessId = ?',
    [businessId]
  );
  const nameSet = new Set(afterProds.map((p) => p.name.toLowerCase()));
  for (const [cName, cRatePaisa] of requiredCommodities) {
    if (!nameSet.has(cName.toLowerCase())) {
      await db.runAsync(
        `INSERT INTO commission_products (
          id, businessId, name, category, defaultGradeId, defaultGradeName,
          trackingMode, ratePaisa, rateUnit, minStockGrams, notes, active, lastUpdated
        ) VALUES (?, ?, ?, 'Grain', '', 'A', 'weight', ?, 'maund', 0, '', 1, ?)`,
        [uid('cprd'), businessId, cName, cRatePaisa, now]
      );
    }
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
  })().finally(() => {
    defaultsPromises.delete(businessId);
  });
  defaultsPromises.set(businessId, task);
  return task;
}

// ─── Web localStorage Backup & Restore (survives F5 even if wa-sqlite resets) ─
const WEB_BACKUP_PREFIX = 'vaypar_comm_v1_';

async function snapshotCommissionToWeb(businessId: string): Promise<void> {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const db = await getDB();
    const [settings, parties, products, lots, sales, payments, ledger, bankTxs] = await Promise.all([
      db.getFirstAsync('SELECT * FROM commission_settings WHERE businessId = ?', [businessId]),
      db.getAllAsync('SELECT * FROM commission_parties WHERE businessId = ?', [businessId]),
      db.getAllAsync('SELECT * FROM commission_products WHERE businessId = ?', [businessId]),
      db.getAllAsync('SELECT * FROM commission_lots WHERE businessId = ?', [businessId]),
      db.getAllAsync('SELECT * FROM commission_sales WHERE businessId = ?', [businessId]),
      db.getAllAsync('SELECT * FROM commission_payments WHERE businessId = ?', [businessId]),
      db.getAllAsync('SELECT * FROM commission_ledger_entries WHERE businessId = ?', [businessId]),
      db.getAllAsync('SELECT * FROM commission_bank_transactions WHERE businessId = ?', [businessId]),
    ]);
    window.localStorage.setItem(
      `${WEB_BACKUP_PREFIX}${businessId}`,
      JSON.stringify({ settings, parties, products, lots, sales, payments, ledger, bankTxs })
    );
  } catch (e) {
    console.warn('[CommissionDb] Web snapshot warning:', e);
  }
}

async function restoreCommissionFromWebIfEmpty(businessId: string): Promise<void> {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(`${WEB_BACKUP_PREFIX}${businessId}`);
    if (!raw) return;
    const db = await getDB();
    const [lotRow, partyRow] = await Promise.all([
      db.getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM commission_lots WHERE businessId = ?', [businessId]),
      db.getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM commission_parties WHERE businessId = ?', [businessId]),
    ]);
    if ((lotRow?.c ?? 0) > 0 || (partyRow?.c ?? 0) > 0) return;

    const data = JSON.parse(raw);
    if (data.settings) {
      const s = data.settings;
      await db.runAsync(
        `INSERT OR REPLACE INTO commission_settings (
          businessId, maundKg, language, slipHeader, slipFooter, slipLogoUri,
          stockInPrefix, salePrefix, paymentPrefix, settlementPrefix,
          nextStockInNumber, nextSaleNumber, nextPaymentNumber, nextSettlementNumber,
          bardanaGramsPerBag, plasticBardanaGramsPerBag, mazdooriGramsPerBag, nextHawalaNumber, roundingRule, lastUpdated
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          s.businessId, s.maundKg ?? 40, s.language ?? 'en', s.slipHeader ?? '', s.slipFooter ?? '', s.slipLogoUri ?? '',
          s.stockInPrefix ?? 'IN-', s.salePrefix ?? 'SL-', s.paymentPrefix ?? 'PM-', s.settlementPrefix ?? 'ST-',
          s.nextStockInNumber ?? 1, s.nextSaleNumber ?? 1, s.nextPaymentNumber ?? 1, s.nextSettlementNumber ?? 1,
          s.bardanaGramsPerBag ?? 2250, s.plasticBardanaGramsPerBag ?? 1250, s.mazdooriGramsPerBag ?? 500, s.nextHawalaNumber ?? 1,
          s.roundingRule ?? 'half_up_paisa', s.lastUpdated ?? new Date().toISOString(),
        ]
      );
    }
    for (const p of data.parties || []) {
      await db.runAsync(
        `INSERT OR IGNORE INTO commission_parties (
          id, businessId, accountNumber, name, phone, village, role, openingBalancePaisa, balancePaisa, notes, dueDate, active, lastUpdated
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [p.id, p.businessId, p.accountNumber, p.name, p.phone ?? '', p.village ?? '', p.role ?? 'both', p.openingBalancePaisa ?? 0, p.balancePaisa ?? 0, p.notes ?? '', p.dueDate ?? '', p.active ?? 1, p.lastUpdated ?? '']
      );
    }
    for (const pr of data.products || []) {
      await db.runAsync(
        `INSERT OR IGNORE INTO commission_products (
          id, businessId, name, category, defaultGradeId, defaultGradeName, trackingMode, ratePaisa, rateUnit, minStockGrams, notes, active, lastUpdated
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [pr.id, pr.businessId, pr.name, pr.category ?? 'Grain', pr.defaultGradeId ?? '', pr.defaultGradeName ?? 'A', pr.trackingMode ?? 'weight', pr.ratePaisa ?? 0, pr.rateUnit ?? 'maund', pr.minStockGrams ?? 0, pr.notes ?? '', pr.active ?? 1, pr.lastUpdated ?? '']
      );
    }
    for (const l of data.lots || []) {
      await db.runAsync(
        `INSERT OR IGNORE INTO commission_lots (
          id, businessId, slipNumber, lotDate, supplierId, supplierName, productId, productName, gradeId, gradeName, ownership, trackingMode,
          grossGrams, bagCount, bardanaDeductionGrams, kattDeductionGrams, mazdooriDeductionGrams, bagType, netGrams, remainingGrams,
          purchaseRatePaisa, purchaseRateUnit, vehicleNumber, notes, createdAt, lastUpdated
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          l.id, l.businessId, l.slipNumber, l.lotDate, l.supplierId ?? '', l.supplierName ?? '', l.productId, l.productName,
          l.gradeId ?? '', l.gradeName ?? 'A', l.ownership ?? 'own', l.trackingMode ?? 'weight',
          l.grossGrams, l.bagCount ?? 0, l.bardanaDeductionGrams ?? 0, l.kattDeductionGrams ?? 0, l.mazdooriDeductionGrams ?? 0,
          l.bagType ?? 'jute', l.netGrams, l.remainingGrams, l.purchaseRatePaisa ?? 0, l.purchaseRateUnit ?? 'maund',
          l.vehicleNumber ?? '', l.notes ?? '', l.createdAt, l.lastUpdated,
        ]
      );
    }
    for (const sl of data.sales || []) {
      await db.runAsync(
        `INSERT OR IGNORE INTO commission_sales (
          id, businessId, slipNumber, hawalaNumber, settlementSlipNumber, saleDate, lotId, lotSlipNumber, ownership,
          buyerId, buyerName, buyerPhone, farmerId, farmerName, productId, productName, gradeName,
          weightGrams, maundKgSnapshot, ratePaisa, rateUnit, grossAmountPaisa,
          buyerChargesPaisa, farmerChargesPaisa, shopChargesPaisa, buyerTotalPaisa, farmerNetPaisa,
          commissionIncomePaisa, paidAmountPaisa, balancePaisa, paymentMethod, notes,
          bagCount, bagType, kaantaGrams, bardanaGrams, mazdooriGrams, kaatGrams, extraChargeLabel, extraChargePaisa,
          reversed, createdBy, createdAt, lastUpdated
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sl.id, sl.businessId, sl.slipNumber, sl.hawalaNumber ?? '', sl.settlementSlipNumber ?? '', sl.saleDate, sl.lotId, sl.lotSlipNumber ?? '', sl.ownership ?? 'own',
          sl.buyerId ?? '', sl.buyerName, sl.buyerPhone ?? '', sl.farmerId ?? '', sl.farmerName ?? '', sl.productId ?? '', sl.productName, sl.gradeName ?? 'A',
          sl.weightGrams, sl.maundKgSnapshot ?? 40, sl.ratePaisa, sl.rateUnit ?? 'maund', sl.grossAmountPaisa,
          sl.buyerChargesPaisa ?? 0, sl.farmerChargesPaisa ?? 0, sl.shopChargesPaisa ?? 0, sl.buyerTotalPaisa, sl.farmerNetPaisa ?? 0,
          sl.commissionIncomePaisa ?? 0, sl.paidAmountPaisa ?? 0, sl.balancePaisa ?? 0, sl.paymentMethod ?? 'cash', sl.notes ?? '',
          sl.bagCount ?? 0, sl.bagType ?? 'jute', sl.kaantaGrams ?? 0, sl.bardanaGrams ?? 0, sl.mazdooriGrams ?? 0, sl.kaatGrams ?? 0, sl.extraChargeLabel ?? '', sl.extraChargePaisa ?? 0,
          sl.reversed ?? 0, sl.createdBy ?? '', sl.createdAt, sl.lastUpdated ?? sl.createdAt,
        ]
      );
    }
    for (const pm of data.payments || []) {
      await db.runAsync(
        `INSERT OR IGNORE INTO commission_payments (
          id, businessId, slipNumber, paymentDate, partyId, partyName, direction, amountPaisa, paymentMethod, referenceNo, notes, reversed, createdBy, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [pm.id, pm.businessId, pm.slipNumber, pm.paymentDate, pm.partyId, pm.partyName, pm.direction, pm.amountPaisa, pm.paymentMethod, pm.referenceNo ?? '', pm.notes ?? '', pm.reversed ?? 0, pm.createdBy ?? '', pm.createdAt]
      );
    }
    for (const le of data.ledger || []) {
      await db.runAsync(
        `INSERT OR IGNORE INTO commission_ledger_entries (
          id, businessId, partyId, entryNumber, entryDate, entryType, referenceId, slipNumber, description,
          productName, gradeName, weightGrams, maundKgSnapshot, ratePaisa, rateUnit, debitPaisa, creditPaisa,
          runningBalancePaisa, isReversal, reversedEntryId, reversalReason, reversedBy, reversedAt, createdBy, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          le.id, le.businessId, le.partyId, le.entryNumber, le.entryDate, le.entryType, le.referenceId ?? '', le.slipNumber ?? '',
          le.description, le.productName ?? '', le.gradeName ?? '', le.weightGrams ?? 0, le.maundKgSnapshot ?? 40,
          le.ratePaisa ?? 0, le.rateUnit ?? 'maund', le.debitPaisa ?? 0, le.creditPaisa ?? 0, le.runningBalancePaisa ?? 0,
          le.isReversal ?? 0, le.reversedEntryId ?? '', le.reversalReason ?? '', le.reversedBy ?? '', le.reversedAt ?? '', le.createdBy ?? '', le.createdAt,
        ]
      );
    }
    for (const bt of data.bankTxs || []) {
      await db.runAsync(
        `INSERT OR IGNORE INTO commission_bank_transactions (
          id, businessId, txDate, direction, channel, amountPaisa, description, referenceNo, createdBy, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [bt.id, bt.businessId, bt.txDate, bt.direction, bt.channel, bt.amountPaisa, bt.description ?? '', bt.referenceNo ?? '', bt.createdBy ?? '', bt.createdAt]
      );
    }
  } catch (e) {
    console.warn('[CommissionDb] Web restore warning:', e);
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
    bardanaGramsPerBag: Math.max(0, Math.round(updates.bardanaGramsPerBag ?? current.bardanaGramsPerBag ?? 2250)),
    plasticBardanaGramsPerBag: Math.max(0, Math.round(updates.plasticBardanaGramsPerBag ?? current.plasticBardanaGramsPerBag ?? 1250)),
    mazdooriGramsPerBag: Math.max(0, Math.round(updates.mazdooriGramsPerBag ?? current.mazdooriGramsPerBag ?? 500)),
    nextHawalaNumber: Math.max(1, Math.round(updates.nextHawalaNumber ?? current.nextHawalaNumber ?? 1)),
    lastUpdated: now,
  };

  await db.runAsync(
    `UPDATE commission_settings SET
      maundKg = ?, language = ?, slipHeader = ?, slipFooter = ?, slipLogoUri = ?,
      stockInPrefix = ?, salePrefix = ?, paymentPrefix = ?, settlementPrefix = ?,
      nextStockInNumber = ?, nextSaleNumber = ?, nextPaymentNumber = ?, nextSettlementNumber = ?,
      bardanaGramsPerBag = ?, plasticBardanaGramsPerBag = ?, mazdooriGramsPerBag = ?, nextHawalaNumber = ?, roundingRule = ?, lastUpdated = ?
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
      merged.bardanaGramsPerBag,
      merged.plasticBardanaGramsPerBag,
      merged.mazdooriGramsPerBag,
      merged.nextHawalaNumber,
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

// ─── Parties CRUD (Buyers / Farmers / Both) ──────────────────────────────────

export async function getParties(businessId: string, roleFilter?: PartyRole): Promise<CommissionParty[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  if (roleFilter === 'buyer') {
    return db.getAllAsync<CommissionParty>(
      `SELECT * FROM commission_parties WHERE businessId = ? AND active = 1 AND role IN ('buyer', 'both') ORDER BY lastUpdated DESC, id DESC`,
      [businessId]
    );
  }
  if (roleFilter === 'farmer') {
    return db.getAllAsync<CommissionParty>(
      `SELECT * FROM commission_parties WHERE businessId = ? AND active = 1 AND role IN ('farmer', 'both') ORDER BY lastUpdated DESC, id DESC`,
      [businessId]
    );
  }
  if (roleFilter === 'aarhti') {
    return db.getAllAsync<CommissionParty>(
      `SELECT * FROM commission_parties WHERE businessId = ? AND active = 1 AND role IN ('aarhti', 'both') ORDER BY lastUpdated DESC, id DESC`,
      [businessId]
    );
  }
  return db.getAllAsync<CommissionParty>(
    `SELECT * FROM commission_parties WHERE businessId = ? AND active = 1 ORDER BY lastUpdated DESC, id DESC`,
    [businessId]
  );
}

export async function searchParties(businessId: string, query: string): Promise<CommissionParty[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const q = `%${query.trim()}%`;
  return db.getAllAsync<CommissionParty>(
    `SELECT * FROM commission_parties
     WHERE businessId = ? AND active = 1
       AND (name LIKE ? OR phone LIKE ? OR accountNumber LIKE ? OR village LIKE ?)
     ORDER BY lastUpdated DESC, id DESC`,
    [businessId, q, q, q, q]
  );
}

export async function setPartyDueDate(
  businessId: string,
  partyId: string,
  dueDate: string
): Promise<void> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  await db.runAsync(
    'UPDATE commission_parties SET dueDate = ?, lastUpdated = ? WHERE id = ? AND businessId = ?',
    [dueDate.trim(), new Date().toISOString(), partyId, businessId]
  );
  await snapshotCommissionToWeb(businessId);
}

export async function getPartyById(businessId: string, partyId: string): Promise<CommissionParty | null> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  return (
    (await db.getFirstAsync<CommissionParty>(
      'SELECT * FROM commission_parties WHERE id = ? AND businessId = ?',
      [partyId, businessId]
    )) ?? null
  );
}

export async function upsertParty(
  businessId: string,
  party: {
    id?: string;
    accountNumber?: string;
    name: string;
    phone?: string;
    village?: string;
    role: PartyRole;
    openingBalancePaisa?: number;
    notes?: string;
  }
): Promise<CommissionParty> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const now = new Date().toISOString();
  const isNew = !party.id;
  const id = party.id || uid('pty');

  if (isNew) {
    const countRow = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM commission_parties WHERE businessId = ?',
      [businessId]
    );
    const nextNum = (countRow?.count ?? 0) + 1;
    const accountNumber = (party.accountNumber || `AC-${String(nextNum).padStart(4, '0')}`).trim();
    const opening = Math.round(party.openingBalancePaisa ?? 0);

    await db.runAsync(
      `INSERT INTO commission_parties (
        id, businessId, accountNumber, name, phone, village, role,
        openingBalancePaisa, balancePaisa, notes, active, lastUpdated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        businessId,
        accountNumber,
        party.name.trim(),
        (party.phone ?? '').trim(),
        (party.village ?? '').trim(),
        party.role,
        opening,
        0,
        (party.notes ?? '').trim(),
        now,
      ]
    );

    if (opening !== 0) {
      await postLedgerEntry(businessId, {
        partyId: id,
        entryDate: now.split('T')[0],
        entryType: 'opening',
        description: 'Opening Balance',
        debitPaisa: opening > 0 ? opening : 0,
        creditPaisa: opening < 0 ? Math.abs(opening) : 0,
        createdBy: 'system',
      });
    }

    return {
      id,
      businessId,
      accountNumber,
      name: party.name.trim(),
      phone: (party.phone ?? '').trim(),
      village: (party.village ?? '').trim(),
      role: party.role,
      openingBalancePaisa: opening,
      balancePaisa: opening,
      notes: (party.notes ?? '').trim(),
      active: 1,
      lastUpdated: now,
    };
  }

  const existing = await getPartyById(businessId, id);
  if (!existing) throw new Error('Party not found');

  await db.runAsync(
    `UPDATE commission_parties SET
      name = ?, phone = ?, village = ?, role = ?, notes = ?, lastUpdated = ?
     WHERE id = ? AND businessId = ?`,
    [
      party.name.trim(),
      (party.phone ?? '').trim(),
      (party.village ?? '').trim(),
      party.role,
      (party.notes ?? '').trim(),
      now,
      id,
      businessId,
    ]
  );

  return {
    ...existing,
    name: party.name.trim(),
    phone: (party.phone ?? '').trim(),
    village: (party.village ?? '').trim(),
    role: party.role,
    notes: (party.notes ?? '').trim(),
    lastUpdated: now,
  };
}

// ─── Products CRUD (Weight-tracked) ──────────────────────────────────────────

export async function getCommissionProducts(businessId: string, activeOnly = true): Promise<CommissionProduct[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const sql = activeOnly
    ? 'SELECT * FROM commission_products WHERE businessId = ? AND active = 1 ORDER BY name ASC'
    : 'SELECT * FROM commission_products WHERE businessId = ? ORDER BY name ASC';
  return db.getAllAsync<CommissionProduct>(sql, [businessId]);
}

export async function upsertCommissionProduct(
  businessId: string,
  product: {
    id?: string;
    name: string;
    category?: string;
    defaultGradeId?: string;
    defaultGradeName?: string;
    trackingMode?: TrackingMode;
    ratePaisa: number;
    rateUnit: RateUnit;
    minStockGrams?: number;
    notes?: string;
    active?: number;
  }
): Promise<CommissionProduct> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const now = new Date().toISOString();
  let id = product.id;
  if (!id) {
    const existingByName = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM commission_products WHERE businessId = ? AND LOWER(name) = LOWER(?) AND active = 1',
      [businessId, product.name.trim()]
    );
    id = existingByName?.id || uid('cprd');
  }
  const category = (product.category || 'Grain').trim();
  const defaultGradeId = product.defaultGradeId || '';
  const defaultGradeName = (product.defaultGradeName || 'A').trim();
  const trackingMode: TrackingMode = product.trackingMode || (product.rateUnit === 'unit' ? 'quantity' : 'weight');
  const ratePaisa = Math.max(0, Math.round(product.ratePaisa));
  const minStockGrams = Math.max(0, Math.round(product.minStockGrams ?? 0));
  const active = product.active ?? 1;

  await db.runAsync(
    `INSERT INTO commission_products (
      id, businessId, name, category, defaultGradeId, defaultGradeName,
      trackingMode, ratePaisa, rateUnit, minStockGrams, notes, active, lastUpdated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      category = excluded.category,
      defaultGradeId = excluded.defaultGradeId,
      defaultGradeName = excluded.defaultGradeName,
      trackingMode = excluded.trackingMode,
      ratePaisa = excluded.ratePaisa,
      rateUnit = excluded.rateUnit,
      minStockGrams = excluded.minStockGrams,
      notes = excluded.notes,
      active = excluded.active,
      lastUpdated = excluded.lastUpdated`,
    [
      id,
      businessId,
      product.name.trim(),
      category,
      defaultGradeId,
      defaultGradeName,
      trackingMode,
      ratePaisa,
      product.rateUnit,
      minStockGrams,
      (product.notes ?? '').trim(),
      active,
      now,
    ]
  );

  return {
    id,
    businessId,
    name: product.name.trim(),
    category,
    defaultGradeId,
    defaultGradeName,
    trackingMode,
    ratePaisa,
    rateUnit: product.rateUnit,
    minStockGrams,
    notes: (product.notes ?? '').trim(),
    active,
    lastUpdated: now,
  };
}

export async function seedStandardMandiProducts(businessId: string): Promise<number> {
  const existing = await getCommissionProducts(businessId, false);
  const existingNames = new Set(existing.map((p) => p.name.toLowerCase()));
  let added = 0;
  for (const tpl of MANDI_COMMODITY_TEMPLATES) {
    if (existingNames.has(tpl.name.toLowerCase())) continue;
    await upsertCommissionProduct(businessId, {
      name: tpl.name,
      category: tpl.category,
      defaultGradeName: 'A',
      trackingMode: tpl.trackingMode,
      ratePaisa: toPaisa(tpl.defaultRatePkr),
      rateUnit: tpl.rateUnit,
      minStockGrams: 0,
    });
    added += 1;
  }
  return added;
}

// ─── Stock Lots (Stock-In) & Adjustments ─────────────────────────────────────

export async function getLots(
  businessId: string,
  filters?: { productId?: string; gradeName?: string; ownership?: LotOwnership; inStockOnly?: boolean }
): Promise<CommissionLot[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const clauses = ['businessId = ?'];
  const args: any[] = [businessId];

  if (filters?.productId) {
    clauses.push('productId = ?');
    args.push(filters.productId);
  }
  if (filters?.gradeName) {
    clauses.push('gradeName = ?');
    args.push(filters.gradeName);
  }
  if (filters?.ownership) {
    clauses.push('ownership = ?');
    args.push(filters.ownership);
  }
  if (filters?.inStockOnly) {
    clauses.push('remainingGrams > 0');
  }

  return db.getAllAsync<CommissionLot>(
    `SELECT * FROM commission_lots WHERE ${clauses.join(' AND ')} ORDER BY lotDate DESC, createdAt DESC`,
    args
  );
}

export async function createLot(
  businessId: string,
  input: {
    lotDate: string;
    supplierId?: string;
    supplierName?: string;
    productId: string;
    productName: string;
    gradeId?: string;
    gradeName: string;
    ownership: LotOwnership;
    trackingMode?: TrackingMode;
    grossGrams: number;
    bagCount?: number;
    bardanaDeductionGrams?: number;
    kattDeductionGrams?: number;
    purchaseRatePaisa?: number;
    purchaseRateUnit?: RateUnit;
    vehicleNumber?: string;
    notes?: string;
  }
): Promise<CommissionLot> {
  const settings = await getCommissionSettings(businessId);
  const db = await getDB();
  const now = new Date().toISOString();

  const grossGrams = Math.max(0, Math.round(input.grossGrams));
  const bardanaDeductionGrams = Math.max(0, Math.round(input.bardanaDeductionGrams ?? 0));
  const kattDeductionGrams = Math.max(0, Math.round(input.kattDeductionGrams ?? 0));
  const netGrams = grossGrams - bardanaDeductionGrams - kattDeductionGrams;

  if (grossGrams <= 0) {
    throw new Error('Gross weight must be greater than 0.');
  }
  if (netGrams <= 0) {
    throw new Error('Net weight after deductions must be greater than 0.');
  }

  const slipSeq = settings.nextStockInNumber;
  const slipNumber = `${settings.stockInPrefix}${String(slipSeq).padStart(4, '0')}`;
  const id = uid('lot');

  await db.runAsync(
    `INSERT INTO commission_lots (
      id, businessId, slipNumber, lotDate, supplierId, supplierName,
      productId, productName, gradeId, gradeName, ownership, trackingMode,
      grossGrams, bagCount, bardanaDeductionGrams, kattDeductionGrams,
      netGrams, remainingGrams, purchaseRatePaisa, purchaseRateUnit,
      vehicleNumber, notes, createdAt, lastUpdated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      businessId,
      slipNumber,
      input.lotDate,
      input.supplierId ?? '',
      (input.supplierName ?? '').trim(),
      input.productId,
      input.productName,
      input.gradeId ?? '',
      input.gradeName,
      input.ownership,
      input.trackingMode || 'weight',
      grossGrams,
      Math.max(0, Math.round(input.bagCount ?? 0)),
      bardanaDeductionGrams,
      kattDeductionGrams,
      netGrams,
      netGrams,
      Math.max(0, Math.round(input.purchaseRatePaisa ?? 0)),
      input.purchaseRateUnit ?? 'maund',
      (input.vehicleNumber ?? '').trim(),
      (input.notes ?? '').trim(),
      now,
      now,
    ]
  );

  await db.runAsync(
    'UPDATE commission_settings SET nextStockInNumber = ?, lastUpdated = ? WHERE businessId = ?',
    [slipSeq + 1, now, businessId]
  );
  await snapshotCommissionToWeb(businessId);

  return {
    id,
    businessId,
    slipNumber,
    lotDate: input.lotDate,
    supplierId: input.supplierId ?? '',
    supplierName: (input.supplierName ?? '').trim(),
    productId: input.productId,
    productName: input.productName,
    gradeId: input.gradeId ?? '',
    gradeName: input.gradeName,
    ownership: input.ownership,
    trackingMode: input.trackingMode || 'weight',
    grossGrams,
    bagCount: Math.max(0, Math.round(input.bagCount ?? 0)),
    bardanaDeductionGrams,
    kattDeductionGrams,
    netGrams,
    remainingGrams: netGrams,
    purchaseRatePaisa: Math.max(0, Math.round(input.purchaseRatePaisa ?? 0)),
    purchaseRateUnit: input.purchaseRateUnit ?? 'maund',
    vehicleNumber: (input.vehicleNumber ?? '').trim(),
    notes: (input.notes ?? '').trim(),
    createdAt: now,
    lastUpdated: now,
  };
}

export async function updateLot(
  businessId: string,
  lotId: string,
  updates: {
    productName?: string;
    gradeName?: string;
    bagCount?: number;
    purchaseRatePaisa?: number;
    vehicleNumber?: string;
    notes?: string;
    minStockGrams?: number;
  }
): Promise<CommissionLot> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const lot = await db.getFirstAsync<CommissionLot>(
    'SELECT * FROM commission_lots WHERE id = ? AND businessId = ?',
    [lotId, businessId]
  );
  if (!lot) throw new Error('Stock lot not found.');

  const nextProductName = updates.productName?.trim() || lot.productName;
  const nextGradeName = updates.gradeName?.trim() || lot.gradeName;
  const nextBagCount = updates.bagCount !== undefined ? Math.max(0, Math.round(updates.bagCount)) : lot.bagCount;
  const nextRatePaisa = updates.purchaseRatePaisa !== undefined ? Math.max(0, Math.round(updates.purchaseRatePaisa)) : lot.purchaseRatePaisa;
  const nextVehicle = updates.vehicleNumber !== undefined ? updates.vehicleNumber.trim() : lot.vehicleNumber;
  const nextNotes = updates.notes !== undefined ? updates.notes.trim() : lot.notes;
  const now = new Date().toISOString();

  await db.runAsync(
    `UPDATE commission_lots
     SET productName = ?, gradeName = ?, bagCount = ?, purchaseRatePaisa = ?, vehicleNumber = ?, notes = ?, lastUpdated = ?
     WHERE id = ? AND businessId = ?`,
    [nextProductName, nextGradeName, nextBagCount, nextRatePaisa, nextVehicle, nextNotes, now, lotId, businessId]
  );

  if (updates.minStockGrams !== undefined && lot.productId) {
    await db.runAsync(
      'UPDATE commission_products SET minStockGrams = ?, lastUpdated = ? WHERE id = ? AND businessId = ?',
      [Math.max(0, Math.round(updates.minStockGrams)), now, lot.productId, businessId]
    );
  }

  await snapshotCommissionToWeb(businessId);
  return {
    ...lot,
    productName: nextProductName,
    gradeName: nextGradeName,
    bagCount: nextBagCount,
    purchaseRatePaisa: nextRatePaisa,
    vehicleNumber: nextVehicle,
    notes: nextNotes,
    lastUpdated: now,
  };
}

export async function recordLotAdjustment(
  businessId: string,
  input: {
    lotId: string;
    adjustmentType: StockAdjustmentType;
    gramsDelta: number;
    reason: string;
    createdBy?: string;
  }
): Promise<CommissionLot> {
  await ensureCommissionDefaults(businessId);
  if (!input.reason.trim()) {
    throw new Error('Adjustment reason is required.');
  }
  const db = await getDB();
  const lot = await db.getFirstAsync<CommissionLot>(
    'SELECT * FROM commission_lots WHERE id = ? AND businessId = ?',
    [input.lotId, businessId]
  );
  if (!lot) throw new Error('Stock lot not found.');

  const delta = Math.round(input.gramsDelta);
  const nextRemaining = lot.remainingGrams + delta;
  if (nextRemaining < 0) {
    throw new Error('Adjustment cannot reduce remaining stock below 0.');
  }

  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO commission_stock_adjustments (id, businessId, lotId, adjustmentType, gramsDelta, reason, createdBy, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uid('adj'), businessId, input.lotId, input.adjustmentType, delta, input.reason.trim(), input.createdBy ?? '', now]
  );

  await db.runAsync(
    'UPDATE commission_lots SET remainingGrams = ?, lastUpdated = ? WHERE id = ? AND businessId = ?',
    [nextRemaining, now, input.lotId, businessId]
  );
  await snapshotCommissionToWeb(businessId);

  return { ...lot, remainingGrams: nextRemaining, lastUpdated: now };
}

export async function getLotAdjustments(businessId: string, lotId: string): Promise<CommissionStockAdjustment[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  return db.getAllAsync<CommissionStockAdjustment>(
    'SELECT * FROM commission_stock_adjustments WHERE businessId = ? AND lotId = ? ORDER BY createdAt DESC',
    [businessId, lotId]
  );
}

export async function getStockSummaryByProductGrade(businessId: string): Promise<ProductGradeStockSummary[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const products = await getCommissionProducts(businessId, true);
  const lots = await getLots(businessId, { inStockOnly: true });

  const minMap = new Map<string, number>();
  for (const p of products) {
    minMap.set(p.id, p.minStockGrams);
  }

  const grouped = new Map<string, ProductGradeStockSummary>();
  for (const lot of lots) {
    const key = `${lot.productId}::${lot.gradeName}`;
    const existing = grouped.get(key);
    const minStockGrams = minMap.get(lot.productId) ?? 0;
    if (existing) {
      existing.totalRemainingGrams += lot.remainingGrams;
      existing.lotCount += 1;
      existing.isLowStock = minStockGrams > 0 && existing.totalRemainingGrams <= minStockGrams;
    } else {
      grouped.set(key, {
        productId: lot.productId,
        productName: lot.productName,
        gradeName: lot.gradeName,
        totalRemainingGrams: lot.remainingGrams,
        minStockGrams,
        lotCount: 1,
        isLowStock: minStockGrams > 0 && lot.remainingGrams <= minStockGrams,
      });
    }
  }

  return Array.from(grouped.values()).sort((a, b) => a.productName.localeCompare(b.productName));
}

// ─── Phase 3 & 4 Interfaces ──────────────────────────────────────────────────

export interface CommissionSale {
  id: string;
  businessId: string;
  slipNumber: string;
  hawalaNumber?: string;
  settlementSlipNumber: string;
  saleDate: string;
  lotId: string;
  lotSlipNumber: string;
  ownership: LotOwnership;
  buyerId: string;
  buyerName: string;
  buyerPhone?: string;
  bagCount?: number;
  bagType?: BagType;
  kaantaGrams?: number;
  bardanaGrams?: number;
  mazdooriGrams?: number;
  kaatGrams?: number;
  extraChargeLabel?: string;
  extraChargePaisa?: number;
  farmerId: string;
  farmerName: string;
  productId: string;
  productName: string;
  gradeName: string;
  weightGrams: number;
  maundKgSnapshot: number;
  ratePaisa: number;
  rateUnit: RateUnit;
  grossAmountPaisa: number;
  buyerChargesPaisa: number;
  farmerChargesPaisa: number;
  shopChargesPaisa: number;
  buyerTotalPaisa: number;
  farmerNetPaisa: number;
  commissionIncomePaisa: number;
  paidAmountPaisa: number;
  balancePaisa: number;
  paymentMethod: CommissionPaymentMethod;
  notes: string;
  reversed: number;
  createdBy: string;
  createdAt: string;
  lastUpdated: string;
}

export interface CommissionSaleCharge {
  id: string;
  businessId: string;
  saleId: string;
  chargeTypeId: string;
  code: string;
  name: string;
  nameUr: string;
  calcMode: ChargeCalcMode;
  rate: number;
  payer: ChargePayer;
  amountPaisa: number;
}

export interface CommissionPayment {
  id: string;
  businessId: string;
  slipNumber: string;
  paymentDate: string;
  partyId: string;
  partyName: string;
  direction: PaymentDirection;
  amountPaisa: number;
  paymentMethod: CommissionPaymentMethod;
  referenceNo: string;
  notes: string;
  reversed: number;
  createdBy: string;
  createdAt: string;
}

export interface CommissionLedgerEntry {
  id: string;
  businessId: string;
  partyId: string;
  entryNumber: string;
  entryDate: string;
  entryType: LedgerEntryType;
  referenceId: string;
  slipNumber: string;
  description: string;
  productName: string;
  gradeName: string;
  weightGrams: number;
  maundKgSnapshot: number;
  ratePaisa: number;
  rateUnit: RateUnit;
  debitPaisa: number;
  creditPaisa: number;
  runningBalancePaisa: number;
  isReversal: number;
  reversedEntryId: string;
  reversalReason: string;
  reversedBy: string;
  reversedAt: string;
  createdBy: string;
  createdAt: string;
}

// ─── Khata Ledger Posting (Immutable) ────────────────────────────────────────

async function postLedgerEntry(
  businessId: string,
  input: {
    partyId: string;
    entryDate: string;
    entryType: LedgerEntryType;
    referenceId?: string;
    slipNumber?: string;
    description: string;
    productName?: string;
    gradeName?: string;
    weightGrams?: number;
    maundKgSnapshot?: number;
    ratePaisa?: number;
    rateUnit?: RateUnit;
    debitPaisa: number;
    creditPaisa: number;
    isReversal?: number;
    reversedEntryId?: string;
    reversalReason?: string;
    createdBy?: string;
  }
): Promise<CommissionLedgerEntry> {
  const db = await getDB();
  const party = await db.getFirstAsync<CommissionParty>(
    'SELECT * FROM commission_parties WHERE id = ? AND businessId = ?',
    [input.partyId, businessId]
  );
  if (!party) throw new Error('Party not found for ledger posting.');

  const countRow = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM commission_ledger_entries WHERE businessId = ?',
    [businessId]
  );
  const entryNumber = `KH-${String((countRow?.count ?? 0) + 1).padStart(5, '0')}`;

  const debitPaisa = Math.max(0, Math.round(input.debitPaisa));
  const creditPaisa = Math.max(0, Math.round(input.creditPaisa));
  const nextBalance = party.balancePaisa + debitPaisa - creditPaisa;
  const now = new Date().toISOString();
  const id = uid('led');

  await db.runAsync(
    `INSERT INTO commission_ledger_entries (
      id, businessId, partyId, entryNumber, entryDate, entryType, referenceId, slipNumber,
      description, productName, gradeName, weightGrams, maundKgSnapshot, ratePaisa, rateUnit,
      debitPaisa, creditPaisa, runningBalancePaisa, isReversal, reversedEntryId, reversalReason,
      reversedBy, reversedAt, createdBy, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?)`,
    [
      id,
      businessId,
      input.partyId,
      entryNumber,
      input.entryDate,
      input.entryType,
      input.referenceId ?? '',
      input.slipNumber ?? '',
      input.description,
      input.productName ?? '',
      input.gradeName ?? '',
      Math.round(input.weightGrams ?? 0),
      Math.round(input.maundKgSnapshot ?? 40),
      Math.round(input.ratePaisa ?? 0),
      input.rateUnit ?? 'maund',
      debitPaisa,
      creditPaisa,
      nextBalance,
      input.isReversal ?? 0,
      input.reversedEntryId ?? '',
      input.reversalReason ?? '',
      input.createdBy ?? '',
      now,
    ]
  );

  await db.runAsync(
    'UPDATE commission_parties SET balancePaisa = ?, lastUpdated = ? WHERE id = ? AND businessId = ?',
    [nextBalance, now, input.partyId, businessId]
  );
  await snapshotCommissionToWeb(businessId);

  return {
    id,
    businessId,
    partyId: input.partyId,
    entryNumber,
    entryDate: input.entryDate,
    entryType: input.entryType,
    referenceId: input.referenceId ?? '',
    slipNumber: input.slipNumber ?? '',
    description: input.description,
    productName: input.productName ?? '',
    gradeName: input.gradeName ?? '',
    weightGrams: Math.round(input.weightGrams ?? 0),
    maundKgSnapshot: Math.round(input.maundKgSnapshot ?? 40),
    ratePaisa: Math.round(input.ratePaisa ?? 0),
    rateUnit: input.rateUnit ?? 'maund',
    debitPaisa,
    creditPaisa,
    runningBalancePaisa: nextBalance,
    isReversal: input.isReversal ?? 0,
    reversedEntryId: input.reversedEntryId ?? '',
    reversalReason: input.reversalReason ?? '',
    reversedBy: '',
    reversedAt: '',
    createdBy: input.createdBy ?? '',
    createdAt: now,
  };
}

// ─── Sales CRUD ──────────────────────────────────────────────────────────────

export async function createSale(
  businessId: string,
  input: {
    saleDate: string;
    hawalaNumber?: string;
    lotId: string;
    buyerId: string;
    weightGrams: number;
    bagCount?: number;
    bagType?: BagType;
    kaantaGrams?: number;
    bardanaGrams?: number;
    mazdooriGrams?: number;
    kaatGrams?: number;
    extraChargeLabel?: string;
    extraChargePaisa?: number;
    ratePaisa: number;
    rateUnit: RateUnit;
    charges: ChargeInput[];
    paidAmountPaisa: number;
    paymentMethod: CommissionPaymentMethod;
    notes?: string;
    createdBy?: string;
  }
): Promise<{ sale: CommissionSale; charges: CommissionSaleCharge[] }> {
  const settings = await getCommissionSettings(businessId);
  const db = await getDB();

  const lot = await db.getFirstAsync<CommissionLot>(
    'SELECT * FROM commission_lots WHERE id = ? AND businessId = ?',
    [input.lotId, businessId]
  );
  if (!lot) throw new Error('Selected stock lot not found.');

  const weightGrams = Math.round(input.weightGrams);
  if (weightGrams <= 0) throw new Error('Sale weight must be greater than 0.');
  if (weightGrams > lot.remainingGrams) {
    throw new Error('Cannot sell more than available lot weight.');
  }

  const buyer = await getPartyById(businessId, input.buyerId);
  if (!buyer) throw new Error('Selected buyer not found.');

  const breakdown = calculateSaleBreakdown({
    weightGrams,
    ratePaisa: Math.round(input.ratePaisa),
    rateUnit: input.rateUnit,
    maundKg: settings.maundKg,
    charges: input.charges,
  });

  const paidAmountPaisa = Math.max(0, Math.round(input.paidAmountPaisa));
  const extraChargePaisa = Math.round(input.extraChargePaisa ?? 0);
  const buyerTotalWithExtra = breakdown.buyerTotalPaisa + extraChargePaisa;
  const balancePaisa = buyerTotalWithExtra - paidAmountPaisa;
  const isConsignment = lot.ownership === 'commission';
  const farmerNetPaisa = isConsignment ? breakdown.farmerNetPaisa : 0;
  const commissionIncomePaisa = breakdown.charges
    .filter((c) => c.code === 'commission')
    .reduce((sum, c) => sum + c.amountPaisa, 0);

  const saleSeq = settings.nextSaleNumber;
  const slipNumber = `${settings.salePrefix}${String(saleSeq).padStart(4, '0')}`;
  const hawalaSeq = settings.nextHawalaNumber || 1;
  const hawalaNumber = (input.hawalaNumber || String(hawalaSeq)).trim();
  const settlementSeq = settings.nextSettlementNumber;
  const settlementSlipNumber = isConsignment
    ? `${settings.settlementPrefix}${String(settlementSeq).padStart(4, '0')}`
    : '';
  const soldBags = Math.max(0, Math.round(input.bagCount ?? 0));

  const now = new Date().toISOString();
  const saleId = uid('sal');

  // 1. Deduct stock from lot (kg and bags)
  await db.runAsync(
    'UPDATE commission_lots SET remainingGrams = ?, bagCount = MAX(0, bagCount - ?), lastUpdated = ? WHERE id = ? AND businessId = ?',
    [lot.remainingGrams - weightGrams, soldBags, now, lot.id, businessId]
  );

  // 2. Save sale
  await db.runAsync(
    `INSERT INTO commission_sales (
      id, businessId, slipNumber, hawalaNumber, settlementSlipNumber, saleDate, lotId, lotSlipNumber, ownership,
      buyerId, buyerName, buyerPhone, farmerId, farmerName, productId, productName, gradeName,
      weightGrams, maundKgSnapshot, ratePaisa, rateUnit, grossAmountPaisa,
      buyerChargesPaisa, farmerChargesPaisa, shopChargesPaisa, buyerTotalPaisa, farmerNetPaisa,
      commissionIncomePaisa, paidAmountPaisa, balancePaisa, paymentMethod, notes,
      bagCount, bagType, kaantaGrams, bardanaGrams, mazdooriGrams, kaatGrams, extraChargeLabel, extraChargePaisa,
      reversed, createdBy, createdAt, lastUpdated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [
      saleId,
      businessId,
      slipNumber,
      hawalaNumber,
      settlementSlipNumber,
      input.saleDate,
      lot.id,
      lot.slipNumber,
      lot.ownership,
      buyer.id,
      buyer.name,
      buyer.phone || '',
      lot.supplierId,
      lot.supplierName,
      lot.productId,
      lot.productName,
      lot.gradeName,
      weightGrams,
      settings.maundKg,
      Math.round(input.ratePaisa),
      input.rateUnit,
      breakdown.grossAmountPaisa,
      breakdown.buyerChargesPaisa,
      breakdown.farmerChargesPaisa,
      breakdown.shopChargesPaisa,
      buyerTotalWithExtra,
      farmerNetPaisa,
      commissionIncomePaisa,
      paidAmountPaisa,
      balancePaisa,
      input.paymentMethod,
      (input.notes ?? '').trim(),
      soldBags,
      input.bagType || 'jute',
      Math.max(0, Math.round(input.kaantaGrams ?? weightGrams)),
      Math.max(0, Math.round(input.bardanaGrams ?? 0)),
      Math.max(0, Math.round(input.mazdooriGrams ?? 0)),
      Math.max(0, Math.round(input.kaatGrams ?? 0)),
      (input.extraChargeLabel ?? '').trim(),
      extraChargePaisa,
      input.createdBy ?? '',
      now,
      now,
    ]
  );

  // 3. Save charge lines
  const savedCharges: CommissionSaleCharge[] = [];
  for (const ch of breakdown.charges) {
    const chId = uid('sch');
    await db.runAsync(
      `INSERT INTO commission_sale_charges (
        id, businessId, saleId, chargeTypeId, code, name, nameUr, calcMode, rate, payer, amountPaisa
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        chId,
        businessId,
        saleId,
        ch.id,
        ch.code,
        ch.name,
        ch.nameUr ?? '',
        ch.calcMode,
        ch.rate,
        ch.payer,
        ch.amountPaisa,
      ]
    );
    savedCharges.push({
      id: chId,
      businessId,
      saleId,
      chargeTypeId: ch.id,
      code: ch.code,
      name: ch.name,
      nameUr: ch.nameUr ?? '',
      calcMode: ch.calcMode,
      rate: ch.rate,
      payer: ch.payer,
      amountPaisa: ch.amountPaisa,
    });
  }

  // 4. Auto-post to Buyer Khata
  await postLedgerEntry(businessId, {
    partyId: buyer.id,
    entryDate: input.saleDate,
    entryType: 'sale',
    referenceId: saleId,
    slipNumber,
    description: `Sale ${slipNumber} — ${lot.productName} (${lot.gradeName})`,
    productName: lot.productName,
    gradeName: lot.gradeName,
    weightGrams,
    maundKgSnapshot: settings.maundKg,
    ratePaisa: Math.round(input.ratePaisa),
    rateUnit: input.rateUnit,
    debitPaisa: buyerTotalWithExtra,
    creditPaisa: 0,
    createdBy: input.createdBy,
  });

  if (paidAmountPaisa > 0) {
    await postLedgerEntry(businessId, {
      partyId: buyer.id,
      entryDate: input.saleDate,
      entryType: 'payment',
      referenceId: saleId,
      slipNumber,
      description: `Payment received on ${slipNumber} (${input.paymentMethod})`,
      productName: lot.productName,
      gradeName: lot.gradeName,
      debitPaisa: 0,
      creditPaisa: paidAmountPaisa,
      createdBy: input.createdBy,
    });
  }

  // 5. Auto-post to Farmer Khata (if consignment)
  if (isConsignment && lot.supplierId) {
    await postLedgerEntry(businessId, {
      partyId: lot.supplierId,
      entryDate: input.saleDate,
      entryType: 'settlement',
      referenceId: saleId,
      slipNumber: settlementSlipNumber,
      description: `Lot ${lot.slipNumber} sale (${settlementSlipNumber}) — Net after charges`,
      productName: lot.productName,
      gradeName: lot.gradeName,
      weightGrams,
      maundKgSnapshot: settings.maundKg,
      ratePaisa: Math.round(input.ratePaisa),
      rateUnit: input.rateUnit,
      debitPaisa: 0,
      creditPaisa: farmerNetPaisa,
      createdBy: input.createdBy,
    });
  }

  // 6. Increment slip sequence numbers
  await db.runAsync(
    `UPDATE commission_settings SET
      nextSaleNumber = ?,
      nextSettlementNumber = ?,
      nextHawalaNumber = ?,
      lastUpdated = ?
     WHERE businessId = ?`,
    [saleSeq + 1, isConsignment ? settlementSeq + 1 : settlementSeq, hawalaSeq + 1, now, businessId]
  );
  await snapshotCommissionToWeb(businessId);

  const sale: CommissionSale = {
    id: saleId,
    businessId,
    slipNumber,
    hawalaNumber,
    settlementSlipNumber,
    saleDate: input.saleDate,
    lotId: lot.id,
    lotSlipNumber: lot.slipNumber,
    ownership: lot.ownership,
    buyerId: buyer.id,
    buyerName: buyer.name,
    buyerPhone: buyer.phone || '',
    bagCount: soldBags,
    bagType: input.bagType || 'jute',
    kaantaGrams: Math.max(0, Math.round(input.kaantaGrams ?? weightGrams)),
    bardanaGrams: Math.max(0, Math.round(input.bardanaGrams ?? 0)),
    mazdooriGrams: Math.max(0, Math.round(input.mazdooriGrams ?? 0)),
    kaatGrams: Math.max(0, Math.round(input.kaatGrams ?? 0)),
    extraChargeLabel: (input.extraChargeLabel ?? '').trim(),
    extraChargePaisa,
    farmerId: lot.supplierId,
    farmerName: lot.supplierName,
    productId: lot.productId,
    productName: lot.productName,
    gradeName: lot.gradeName,
    weightGrams,
    maundKgSnapshot: settings.maundKg,
    ratePaisa: Math.round(input.ratePaisa),
    rateUnit: input.rateUnit,
    grossAmountPaisa: breakdown.grossAmountPaisa,
    buyerChargesPaisa: breakdown.buyerChargesPaisa,
    farmerChargesPaisa: breakdown.farmerChargesPaisa,
    shopChargesPaisa: breakdown.shopChargesPaisa,
    buyerTotalPaisa: buyerTotalWithExtra,
    farmerNetPaisa,
    commissionIncomePaisa,
    paidAmountPaisa,
    balancePaisa,
    paymentMethod: input.paymentMethod,
    notes: (input.notes ?? '').trim(),
    reversed: 0,
    createdBy: input.createdBy ?? '',
    createdAt: now,
    lastUpdated: now,
  };

  return { sale, charges: savedCharges };
}

export async function getSales(businessId: string, limit = 100): Promise<CommissionSale[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  return db.getAllAsync<CommissionSale>(
    'SELECT * FROM commission_sales WHERE businessId = ? ORDER BY saleDate DESC, createdAt DESC LIMIT ?',
    [businessId, limit]
  );
}

export async function getSaleCharges(businessId: string, saleId: string): Promise<CommissionSaleCharge[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  return db.getAllAsync<CommissionSaleCharge>(
    'SELECT * FROM commission_sale_charges WHERE businessId = ? AND saleId = ?',
    [businessId, saleId]
  );
}

// ─── Payments & Advances (Peshgi) ────────────────────────────────────────────

export async function recordPayment(
  businessId: string,
  input: {
    paymentDate: string;
    partyId: string;
    direction: PaymentDirection;
    amountPaisa: number;
    paymentMethod: CommissionPaymentMethod;
    referenceNo?: string;
    notes?: string;
    createdBy?: string;
  }
): Promise<CommissionPayment> {
  const settings = await getCommissionSettings(businessId);
  const party = await getPartyById(businessId, input.partyId);
  if (!party) throw new Error('Party not found.');

  const amountPaisa = Math.round(input.amountPaisa);
  if (amountPaisa <= 0) throw new Error('Payment amount must be greater than 0.');

  const db = await getDB();
  const seq = settings.nextPaymentNumber;
  const slipNumber = `${settings.paymentPrefix}${String(seq).padStart(4, '0')}`;
  const id = uid('pmt');
  const now = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO commission_payments (
      id, businessId, slipNumber, paymentDate, partyId, partyName, direction,
      amountPaisa, paymentMethod, referenceNo, notes, reversed, createdBy, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [
      id,
      businessId,
      slipNumber,
      input.paymentDate,
      party.id,
      party.name,
      input.direction,
      amountPaisa,
      input.paymentMethod,
      (input.referenceNo ?? '').trim(),
      (input.notes ?? '').trim(),
      input.createdBy ?? '',
      now,
    ]
  );

  // Received from party => Credit (reduces lena)
  // Paid / Advance (Peshgi) to party => Debit (reduces dena / increases lena)
  const isReceived = input.direction === 'received';
  const entryType: LedgerEntryType = input.direction === 'advance_peshgi' ? 'advance' : 'payment';
  const descPrefix =
    input.direction === 'received'
      ? `Payment received (${input.paymentMethod})`
      : input.direction === 'advance_peshgi'
        ? `Advance / Peshgi paid (${input.paymentMethod})`
        : `Payment paid (${input.paymentMethod})`;

  await postLedgerEntry(businessId, {
    partyId: party.id,
    entryDate: input.paymentDate,
    entryType,
    referenceId: id,
    slipNumber,
    description: `${descPrefix}${input.notes ? ` — ${input.notes.trim()}` : ''}`,
    debitPaisa: isReceived ? 0 : amountPaisa,
    creditPaisa: isReceived ? amountPaisa : 0,
    createdBy: input.createdBy,
  });

  await db.runAsync(
    'UPDATE commission_settings SET nextPaymentNumber = ?, lastUpdated = ? WHERE businessId = ?',
    [seq + 1, now, businessId]
  );

  return {
    id,
    businessId,
    slipNumber,
    paymentDate: input.paymentDate,
    partyId: party.id,
    partyName: party.name,
    direction: input.direction,
    amountPaisa,
    paymentMethod: input.paymentMethod,
    referenceNo: (input.referenceNo ?? '').trim(),
    notes: (input.notes ?? '').trim(),
    reversed: 0,
    createdBy: input.createdBy ?? '',
    createdAt: now,
  };
}

export async function getPayments(businessId: string, limit = 100): Promise<CommissionPayment[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  return db.getAllAsync<CommissionPayment>(
    'SELECT * FROM commission_payments WHERE businessId = ? ORDER BY paymentDate DESC, createdAt DESC LIMIT ?',
    [businessId, limit]
  );
}

// ─── Khata Ledger Queries, Manual Entries & Reversals ────────────────────────

export async function getLedgerEntries(
  businessId: string,
  filters?: {
    partyId?: string;
    fromDate?: string;
    toDate?: string;
    productName?: string;
    gradeName?: string;
    entryType?: LedgerEntryType;
  }
): Promise<CommissionLedgerEntry[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  const clauses = ['businessId = ?'];
  const args: any[] = [businessId];

  if (filters?.partyId) {
    clauses.push('partyId = ?');
    args.push(filters.partyId);
  }
  if (filters?.fromDate) {
    clauses.push('entryDate >= ?');
    args.push(filters.fromDate);
  }
  if (filters?.toDate) {
    clauses.push('entryDate <= ?');
    args.push(filters.toDate);
  }
  if (filters?.productName) {
    clauses.push('productName = ?');
    args.push(filters.productName);
  }
  if (filters?.gradeName) {
    clauses.push('gradeName = ?');
    args.push(filters.gradeName);
  }
  if (filters?.entryType) {
    clauses.push('entryType = ?');
    args.push(filters.entryType);
  }

  return db.getAllAsync<CommissionLedgerEntry>(
    `SELECT * FROM commission_ledger_entries WHERE ${clauses.join(' AND ')} ORDER BY entryDate ASC, createdAt ASC`,
    args
  );
}

export async function addManualLedgerEntry(
  businessId: string,
  input: {
    partyId: string;
    entryDate: string;
    type: 'debit' | 'credit';
    amountPaisa: number;
    description: string;
    productName?: string;
    gradeName?: string;
    weightGrams?: number;
    ratePaisa?: number;
    rateUnit?: RateUnit;
    maundKgSnapshot?: number;
    slipNumber?: string;
    createdBy?: string;
  }
): Promise<CommissionLedgerEntry> {
  if (!input.description.trim()) throw new Error('Description is required.');
  const amt = Math.round(input.amountPaisa);
  if (amt <= 0) throw new Error('Amount must be greater than 0.');

  return postLedgerEntry(businessId, {
    partyId: input.partyId,
    entryDate: input.entryDate,
    entryType: 'manual',
    slipNumber: input.slipNumber,
    description: input.description.trim(),
    productName: input.productName,
    gradeName: input.gradeName,
    weightGrams: input.weightGrams,
    ratePaisa: input.ratePaisa,
    rateUnit: input.rateUnit,
    maundKgSnapshot: input.maundKgSnapshot,
    debitPaisa: input.type === 'debit' ? amt : 0,
    creditPaisa: input.type === 'credit' ? amt : 0,
    createdBy: input.createdBy,
  });
}

export async function reverseLedgerEntry(
  businessId: string,
  input: { entryId: string; reason: string; reversedBy: string }
): Promise<CommissionLedgerEntry> {
  await ensureCommissionDefaults(businessId);
  if (!input.reason.trim()) throw new Error('Reversal reason is required.');

  const db = await getDB();
  const original = await db.getFirstAsync<CommissionLedgerEntry>(
    'SELECT * FROM commission_ledger_entries WHERE id = ? AND businessId = ?',
    [input.entryId, businessId]
  );
  if (!original) throw new Error('Ledger entry not found.');
  if (original.isReversal === 1) throw new Error('Cannot reverse a reversal entry.');
  if (original.reversedAt) throw new Error('Entry has already been reversed.');

  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE commission_ledger_entries
     SET reversedBy = ?, reversedAt = ?, reversalReason = ?
     WHERE id = ? AND businessId = ?`,
    [input.reversedBy, now, input.reason.trim(), original.id, businessId]
  );

  return postLedgerEntry(businessId, {
    partyId: original.partyId,
    entryDate: now.split('T')[0],
    entryType: 'reversal',
    referenceId: original.id,
    slipNumber: original.slipNumber,
    description: `REVERSAL of ${original.entryNumber}: ${input.reason.trim()}`,
    productName: original.productName,
    gradeName: original.gradeName,
    debitPaisa: original.creditPaisa,
    creditPaisa: original.debitPaisa,
    isReversal: 1,
    reversedEntryId: original.id,
    reversalReason: input.reason.trim(),
    createdBy: input.reversedBy,
  });
}

/**
 * Posts a POS (/bills) credit sale slip into the Commission Shop Khata.
 * Finds or creates the party by phone/name in commission_parties and appends a debit entry.
 */
export async function recordPosCreditSaleToKhata(
  businessId: string,
  input: {
    customerName: string;
    customerPhone?: string;
    invoiceId: string;
    amountPaisa: number;
    itemsSummary: string;
    createdBy?: string;
  }
): Promise<void> {
  await ensureCommissionDefaults(businessId);
  const amountPaisa = Math.round(input.amountPaisa);
  if (amountPaisa <= 0) return;

  const db = await getDB();
  const cleanName = input.customerName.trim() || 'Walk-in Customer';
  const cleanPhone = (input.customerPhone || '').trim();

  let party: CommissionParty | null = null;
  if (cleanPhone) {
    party =
      (await db.getFirstAsync<CommissionParty>(
        'SELECT * FROM commission_parties WHERE businessId = ? AND phone = ? AND active = 1',
        [businessId, cleanPhone]
      )) ?? null;
  }
  if (!party) {
    party =
      (await db.getFirstAsync<CommissionParty>(
        'SELECT * FROM commission_parties WHERE businessId = ? AND LOWER(name) = LOWER(?) AND active = 1',
        [businessId, cleanName]
      )) ?? null;
  }
  if (!party) {
    party = await upsertParty(businessId, {
      name: cleanName,
      phone: cleanPhone,
      role: 'buyer',
      openingBalancePaisa: 0,
    });
  }

  const slipNo = input.invoiceId.replace(/^inv_/i, 'INV-').toUpperCase();
  await postLedgerEntry(businessId, {
    partyId: party.id,
    entryDate: new Date().toISOString().split('T')[0],
    entryType: 'sale',
    referenceId: input.invoiceId,
    slipNumber: slipNo,
    description: `Credit Slip ${slipNo} — ${input.itemsSummary}`,
    debitPaisa: amountPaisa,
    creditPaisa: 0,
    createdBy: input.createdBy || 'pos',
  });
}

// ─── Bank & Cash Tracking (Section 6) + Weekly Totals (Section 8) ───────────

export type BankChannel = 'cash' | 'bank' | 'jazzcash_easypaisa' | 'cheque';

export interface CommissionBankTransaction {
  id: string;
  businessId: string;
  txDate: string;
  direction: 'in' | 'out';
  channel: BankChannel;
  amountPaisa: number;
  description: string;
  referenceNo: string;
  createdBy: string;
  createdAt: string;
}

export interface CashAndBankSummary {
  cashBalancePaisa: number;
  bankBalancePaisa: number;
}

export interface WeeklyPeriodTotals {
  moneyInPaisa: number;
  moneyOutPaisa: number;
  purchasesPaisa: number;
  salesPaisa: number;
}

export interface WeeklyTotalsReport {
  currentWeek: WeeklyPeriodTotals;
  previousWeek: WeeklyPeriodTotals;
}

export async function recordBankTransaction(
  businessId: string,
  input: {
    txDate: string;
    direction: 'in' | 'out';
    channel: BankChannel;
    amountPaisa: number;
    description?: string;
    referenceNo?: string;
    createdBy?: string;
  }
): Promise<CommissionBankTransaction> {
  await ensureCommissionDefaults(businessId);
  const amountPaisa = Math.round(input.amountPaisa);
  if (amountPaisa <= 0) throw new Error('Amount must be greater than 0.');
  const db = await getDB();
  const id = uid('bnk');
  const now = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO commission_bank_transactions (
      id, businessId, txDate, direction, channel, amountPaisa, description, referenceNo, createdBy, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      businessId,
      input.txDate,
      input.direction,
      input.channel,
      amountPaisa,
      (input.description ?? '').trim(),
      (input.referenceNo ?? '').trim(),
      input.createdBy ?? '',
      now,
    ]
  );

  return {
    id,
    businessId,
    txDate: input.txDate,
    direction: input.direction,
    channel: input.channel,
    amountPaisa,
    description: (input.description ?? '').trim(),
    referenceNo: (input.referenceNo ?? '').trim(),
    createdBy: input.createdBy ?? '',
    createdAt: now,
  };
}

export async function getBankTransactions(businessId: string, limit = 100): Promise<CommissionBankTransaction[]> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();
  return db.getAllAsync<CommissionBankTransaction>(
    'SELECT * FROM commission_bank_transactions WHERE businessId = ? ORDER BY txDate DESC, createdAt DESC LIMIT ?',
    [businessId, limit]
  );
}

export async function getCashAndBankSummary(businessId: string): Promise<CashAndBankSummary> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();

  const sales = await db.getAllAsync<{ paidAmountPaisa: number; paymentMethod: string }>(
    'SELECT paidAmountPaisa, paymentMethod FROM commission_sales WHERE businessId = ? AND reversed = 0',
    [businessId]
  );
  const payments = await db.getAllAsync<{ amountPaisa: number; direction: string; paymentMethod: string }>(
    'SELECT amountPaisa, direction, paymentMethod FROM commission_payments WHERE businessId = ? AND reversed = 0',
    [businessId]
  );
  const bankTxs = await db.getAllAsync<{ amountPaisa: number; direction: string; channel: string }>(
    'SELECT amountPaisa, direction, channel FROM commission_bank_transactions WHERE businessId = ?',
    [businessId]
  );

  let cashBalancePaisa = 0;
  let bankBalancePaisa = 0;

  for (const s of sales) {
    if (s.paidAmountPaisa <= 0) continue;
    if (s.paymentMethod === 'cash') cashBalancePaisa += s.paidAmountPaisa;
    else bankBalancePaisa += s.paidAmountPaisa;
  }

  for (const p of payments) {
    const sign = p.direction === 'received' ? 1 : -1;
    if (p.paymentMethod === 'cash') cashBalancePaisa += sign * p.amountPaisa;
    else bankBalancePaisa += sign * p.amountPaisa;
  }

  for (const b of bankTxs) {
    const sign = b.direction === 'in' ? 1 : -1;
    if (b.channel === 'cash') cashBalancePaisa += sign * b.amountPaisa;
    else bankBalancePaisa += sign * b.amountPaisa;
  }

  return { cashBalancePaisa, bankBalancePaisa };
}

export async function getWeeklyTotals(businessId: string): Promise<WeeklyTotalsReport> {
  await ensureCommissionDefaults(businessId);
  const db = await getDB();

  const today = new Date();
  const fmt = (d: Date) => d.toISOString().split('T')[0];

  const currStart = new Date(today);
  currStart.setDate(today.getDate() - 6);
  const prevEnd = new Date(today);
  prevEnd.setDate(today.getDate() - 7);
  const prevStart = new Date(today);
  prevStart.setDate(today.getDate() - 13);

  const cStart = fmt(currStart);
  const cEnd = fmt(today);
  const pStart = fmt(prevStart);
  const pEnd = fmt(prevEnd);

  const sales = await db.getAllAsync<{ saleDate: string; buyerTotalPaisa: number; paidAmountPaisa: number; farmerNetPaisa: number }>(
    'SELECT saleDate, buyerTotalPaisa, paidAmountPaisa, farmerNetPaisa FROM commission_sales WHERE businessId = ? AND reversed = 0 AND saleDate >= ?',
    [businessId, pStart]
  );
  const payments = await db.getAllAsync<{ paymentDate: string; direction: string; amountPaisa: number }>(
    'SELECT paymentDate, direction, amountPaisa FROM commission_payments WHERE businessId = ? AND reversed = 0 AND paymentDate >= ?',
    [businessId, pStart]
  );
  const lots = await db.getAllAsync<{ lotDate: string; netGrams: number; purchaseRatePaisa: number; purchaseRateUnit: string; ownership: string }>(
    'SELECT lotDate, netGrams, purchaseRatePaisa, purchaseRateUnit, ownership FROM commission_lots WHERE businessId = ? AND lotDate >= ?',
    [businessId, pStart]
  );
  const bankTxs = await db.getAllAsync<{ txDate: string; direction: string; amountPaisa: number }>(
    'SELECT txDate, direction, amountPaisa FROM commission_bank_transactions WHERE businessId = ? AND txDate >= ?',
    [businessId, pStart]
  );

  const empty = (): WeeklyPeriodTotals => ({ moneyInPaisa: 0, moneyOutPaisa: 0, purchasesPaisa: 0, salesPaisa: 0 });
  const currentWeek = empty();
  const previousWeek = empty();

  const pick = (dt: string): WeeklyPeriodTotals | null => {
    if (dt >= cStart && dt <= cEnd) return currentWeek;
    if (dt >= pStart && dt <= pEnd) return previousWeek;
    return null;
  };

  for (const s of sales) {
    const t = pick(s.saleDate);
    if (!t) continue;
    t.salesPaisa += s.buyerTotalPaisa;
    t.moneyInPaisa += s.paidAmountPaisa;
    t.purchasesPaisa += s.farmerNetPaisa;
  }

  for (const p of payments) {
    const t = pick(p.paymentDate);
    if (!t) continue;
    if (p.direction === 'received') t.moneyInPaisa += p.amountPaisa;
    else t.moneyOutPaisa += p.amountPaisa;
  }

  for (const b of bankTxs) {
    const t = pick(b.txDate);
    if (!t) continue;
    if (b.direction === 'in') t.moneyInPaisa += b.amountPaisa;
    else t.moneyOutPaisa += b.amountPaisa;
  }

  for (const l of lots) {
    if (l.ownership !== 'own' || l.purchaseRatePaisa <= 0) continue;
    const t = pick(l.lotDate);
    if (!t) continue;
    const denom = l.purchaseRateUnit === 'kg' ? 1000 : 40000;
    t.purchasesPaisa += Math.round((l.netGrams * l.purchaseRatePaisa) / denom);
  }

  return { currentWeek, previousWeek };
}
