/**
 * Pure integer arithmetic & unit conversion helpers for Commission Shop (Aarhat).
 *
 * - All weights are stored and calculated in integer grams (1 kg = 1,000 g).
 * - All money values are stored and calculated in integer paisa (1 PKR = 100 paisa).
 * - Percentage rates are stored in integer basis points (1% = 100 bps, 2.5% = 250 bps).
 * - Rounding rule: half-up to the nearest paisa (Math.round).
 */

export type RateUnit = 'maund' | 'kg' | 'ton' | 'unit';
export type TrackingMode = 'weight' | 'quantity';
export type ChargeCalcMode = 'percent' | 'per_maund' | 'fixed';
export type ChargePayer = 'buyer' | 'farmer' | 'shop';

export interface MandiCommodityTemplate {
  name: string;
  category: string;
  trackingMode: TrackingMode;
  rateUnit: RateUnit;
  defaultRatePkr: number;
}

export const MANDI_COMMODITY_TEMPLATES: MandiCommodityTemplate[] = [
  { name: 'Wheat (Gandum / گندم)', category: 'Grain', trackingMode: 'weight', rateUnit: 'maund', defaultRatePkr: 3900 },
  { name: 'Maize (Makai / مکئی)', category: 'Grain', trackingMode: 'weight', rateUnit: 'maund', defaultRatePkr: 2800 },
  { name: 'Basmati Paddy (Dhan / دھان)', category: 'Grain', trackingMode: 'weight', rateUnit: 'maund', defaultRatePkr: 4500 },
  { name: 'Cotton (Kapas / کپاس)', category: 'Cash Crop', trackingMode: 'weight', rateUnit: 'maund', defaultRatePkr: 8500 },
  { name: 'Mustard (Sarson / سرسوں)', category: 'Oilseed', trackingMode: 'weight', rateUnit: 'maund', defaultRatePkr: 6200 },
  { name: 'Gram (Chana / چنا)', category: 'Pulses', trackingMode: 'weight', rateUnit: 'maund', defaultRatePkr: 7200 },
  { name: 'Potato (Aloo / آلو)', category: 'Produce', trackingMode: 'weight', rateUnit: 'kg', defaultRatePkr: 80 },
  { name: 'Onion (Piyaz / پیاز)', category: 'Produce', trackingMode: 'weight', rateUnit: 'kg', defaultRatePkr: 110 },
  { name: 'Sugarcane (Ganna / گنا)', category: 'Cash Crop', trackingMode: 'weight', rateUnit: 'ton', defaultRatePkr: 10500 },
  { name: 'Urea Fertilizer (50kg Bag)', category: 'Agri Input', trackingMode: 'quantity', rateUnit: 'unit', defaultRatePkr: 4600 },
  { name: 'DAP Fertilizer (50kg Bag)', category: 'Agri Input', trackingMode: 'quantity', rateUnit: 'unit', defaultRatePkr: 12500 },
  { name: 'Hybrid Seed Pack', category: 'Agri Input', trackingMode: 'quantity', rateUnit: 'unit', defaultRatePkr: 3500 },
  { name: 'Jute Bardana (Empty Bag)', category: 'Packaging', trackingMode: 'quantity', rateUnit: 'unit', defaultRatePkr: 280 },
];

export interface ChargeInput {
  id: string;
  code: string;
  name: string;
  nameUr?: string;
  calcMode: ChargeCalcMode;
  /** Basis points when calcMode === 'percent'; paisa otherwise */
  rate: number;
  payer: ChargePayer;
}

export interface ComputedChargeLine extends ChargeInput {
  amountPaisa: number;
}

export interface SaleCalculationResult {
  grossAmountPaisa: number;
  charges: ComputedChargeLine[];
  buyerChargesPaisa: number;
  farmerChargesPaisa: number;
  shopChargesPaisa: number;
  buyerTotalPaisa: number;
  farmerNetPaisa: number;
}

export const ROUNDING_RULE_DOC =
  'Half-up rounding (Math.round) to the nearest paisa (1/100 PKR). Weights are exact integer grams.';

export function toPaisa(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}

export function paisaToRupees(paisa: number): number {
  return paisa / 100;
}

export function formatPaisa(paisa: number, showDecimals = false): string {
  const abs = Math.abs(paisa);
  const rupees = abs / 100;
  const formatted = showDecimals
    ? rupees.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : Math.round(rupees).toLocaleString('en-PK');
  return `${paisa < 0 ? '-' : ''}Rs ${formatted}`;
}

export function toGrams(maunds: number, kg: number, maundKg = 40): number {
  const safeMaundKg = maundKg > 0 ? maundKg : 40;
  const m = Number.isFinite(maunds) ? maunds : 0;
  const k = Number.isFinite(kg) ? kg : 0;
  return Math.round(m * safeMaundKg * 1000 + k * 1000);
}

export function fromGrams(grams: number, maundKg = 40): { maunds: number; kg: number; totalKg: number } {
  const safeMaundKg = maundKg > 0 ? maundKg : 40;
  const safeGrams = Math.max(0, Math.round(grams));
  const maundGrams = safeMaundKg * 1000;
  const maunds = Math.floor(safeGrams / maundGrams);
  const remGrams = safeGrams - maunds * maundGrams;
  const kg = Number((remGrams / 1000).toFixed(3));
  const totalKg = Number((safeGrams / 1000).toFixed(3));
  return { maunds, kg, totalKg };
}

export function formatWeight(grams: number, maundKg = 40, lang: 'en' | 'ur' | 'bilingual' = 'en'): string {
  const { maunds, kg, totalKg } = fromGrams(grams, maundKg);
  const kgLabel = kg % 1 === 0 ? kg.toFixed(0) : kg.toFixed(2).replace(/\.?0+$/, '');
  const totalKgLabel = totalKg % 1 === 0 ? totalKg.toFixed(0) : totalKg.toFixed(2).replace(/\.?0+$/, '');
  if (lang === 'ur') {
    return `${maunds} من ${kgLabel} کلو (${totalKgLabel} کلو)`;
  }
  return `${maunds}m ${kgLabel}kg (${totalKgLabel} kg)`;
}

export function calculateGrossAmountPaisa(
  weightGramsOrQty: number,
  ratePaisa: number,
  rateUnit: RateUnit,
  maundKg = 40
): number {
  if (weightGramsOrQty <= 0 || ratePaisa <= 0) return 0;
  if (rateUnit === 'unit') {
    // weightGramsOrQty represents integer unit count when trackingMode === 'quantity'
    return Math.round(weightGramsOrQty * ratePaisa);
  }
  if (rateUnit === 'kg') {
    return Math.round((weightGramsOrQty * ratePaisa) / 1000);
  }
  if (rateUnit === 'ton') {
    return Math.round((weightGramsOrQty * ratePaisa) / 1_000_000);
  }
  const safeMaundKg = maundKg > 0 ? maundKg : 40;
  return Math.round((weightGramsOrQty * ratePaisa) / (safeMaundKg * 1000));
}

export function calculateChargeAmountPaisa(
  grossAmountPaisa: number,
  weightGrams: number,
  calcMode: ChargeCalcMode,
  rate: number,
  maundKg = 40
): number {
  if (rate <= 0) return 0;
  if (calcMode === 'percent') {
    return Math.round((grossAmountPaisa * rate) / 10000);
  }
  if (calcMode === 'per_maund') {
    const safeMaundKg = maundKg > 0 ? maundKg : 40;
    return Math.round((weightGrams * rate) / (safeMaundKg * 1000));
  }
  return Math.round(rate);
}

export function calculateSaleBreakdown(params: {
  weightGrams: number;
  ratePaisa: number;
  rateUnit: RateUnit;
  maundKg: number;
  charges: ChargeInput[];
}): SaleCalculationResult {
  const grossAmountPaisa = calculateGrossAmountPaisa(
    params.weightGrams,
    params.ratePaisa,
    params.rateUnit,
    params.maundKg
  );

  let buyerChargesPaisa = 0;
  let farmerChargesPaisa = 0;
  let shopChargesPaisa = 0;

  const computed: ComputedChargeLine[] = params.charges.map((ch) => {
    const amountPaisa = calculateChargeAmountPaisa(
      grossAmountPaisa,
      params.weightGrams,
      ch.calcMode,
      ch.rate,
      params.maundKg
    );
    if (ch.payer === 'buyer') buyerChargesPaisa += amountPaisa;
    else if (ch.payer === 'farmer') farmerChargesPaisa += amountPaisa;
    else shopChargesPaisa += amountPaisa;

    return { ...ch, amountPaisa };
  });

  return {
    grossAmountPaisa,
    charges: computed,
    buyerChargesPaisa,
    farmerChargesPaisa,
    shopChargesPaisa,
    buyerTotalPaisa: grossAmountPaisa + buyerChargesPaisa,
    farmerNetPaisa: Math.max(0, grossAmountPaisa - farmerChargesPaisa),
  };
}

export interface ParchiCalculationInput {
  kaantaGrams: number;
  bardanaGrams: number;
  mazdooriGrams: number;
  kaatGrams: number;
  ratePerManPaisa: number;
  extraChargesPaisa?: number;
  maundKg?: number;
}

export interface ParchiCalculationResult {
  kaantaGrams: number;
  bardanaGrams: number;
  mazdooriGrams: number;
  kaatGrams: number;
  baqayaGrams: number;
  saafiMaunds: number;
  saafiKg: number;
  raqamPaisa: number;
  extraChargesPaisa: number;
  totalPaisa: number;
}

export type BagType = 'jute' | 'plastic';

export function calculateDefaultBardanaGrams(bags: number, bardanaGramsPerBag = 2250): number {
  if (!Number.isFinite(bags) || bags <= 0) return 0;
  return Math.round(bags * bardanaGramsPerBag);
}

export function calculateDefaultMazdooriGrams(bags: number, mazdooriGramsPerBag = 500): number {
  if (!Number.isFinite(bags) || bags <= 0) return 0;
  return Math.round(bags * mazdooriGramsPerBag);
}

export function calculateParchiBreakdown(input: ParchiCalculationInput): ParchiCalculationResult {
  const maundKg = input.maundKg && input.maundKg > 0 ? input.maundKg : 40;
  const kaantaGrams = Math.max(0, Math.round(input.kaantaGrams));
  const bardanaGrams = Math.max(0, Math.round(input.bardanaGrams));
  const mazdooriGrams = Math.max(0, Math.round(input.mazdooriGrams));
  const kaatGrams = Math.max(0, Math.round(input.kaatGrams));

  // Step 1: Kaanta Wazan - Bardana Kaat = remaining weight
  const remainingAfterBardana = Math.max(0, kaantaGrams - bardanaGrams);
  // Step 2 & 3: Baqaya Wazan = remaining - Mazdoori - Kaat
  const baqayaGrams = Math.max(0, remainingAfterBardana - mazdooriGrams - kaatGrams);
  const { maunds, kg } = fromGrams(baqayaGrams, maundKg);
  const raqamPaisa = calculateGrossAmountPaisa(baqayaGrams, Math.round(input.ratePerManPaisa), 'maund', maundKg);
  // Extra adjustment can be positive (+ commission/expenses) or negative (- deduction e.g. -200)
  const extraChargesPaisa = Math.round(input.extraChargesPaisa ?? 0);

  return {
    kaantaGrams,
    bardanaGrams,
    mazdooriGrams,
    kaatGrams,
    baqayaGrams,
    saafiMaunds: maunds,
    saafiKg: kg,
    raqamPaisa,
    extraChargesPaisa,
    totalPaisa: raqamPaisa + extraChargesPaisa,
  };
}
