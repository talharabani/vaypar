import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  calculateGrossAmountPaisa,
  calculateSaleBreakdown,
  formatPaisa,
  formatWeight,
  fromGrams,
  toGrams,
  toPaisa,
} = require('../commissionMath.ts') as typeof import('../commissionMath');

test('Unit conversion: 12 maund 15 kg (40 kg/maund) = 495,000 g = 495 kg', () => {
  const grams = toGrams(12, 15, 40);
  assert.equal(grams, 495_000);

  const back = fromGrams(grams, 40);
  assert.equal(back.maunds, 12);
  assert.equal(back.kg, 15);
  assert.equal(back.totalKg, 495);

  assert.equal(formatWeight(grams, 40), '12m 15kg (495 kg)');
});

test('Acceptance: 12m 15kg at Rs 4,000/maund = Rs 49,500; 2% farmer commission = Rs 990; farmer net = Rs 48,510', () => {
  const weightGrams = toGrams(12, 15, 40);
  const ratePaisa = toPaisa(4000);

  const gross = calculateGrossAmountPaisa(weightGrams, ratePaisa, 'maund', 40);
  assert.equal(gross, toPaisa(49500));

  const breakdown = calculateSaleBreakdown({
    weightGrams,
    ratePaisa,
    rateUnit: 'maund',
    maundKg: 40,
    charges: [
      {
        id: 'chg_1',
        code: 'commission',
        name: 'Commission',
        calcMode: 'percent',
        rate: 200, // 2.00%
        payer: 'farmer',
      },
    ],
  });

  assert.equal(breakdown.grossAmountPaisa, toPaisa(49500));
  assert.equal(breakdown.farmerChargesPaisa, toPaisa(990));
  assert.equal(breakdown.farmerNetPaisa, toPaisa(48510));
  assert.equal(breakdown.buyerTotalPaisa, toPaisa(49500));
  assert.equal(formatPaisa(breakdown.farmerNetPaisa), 'Rs 48,510');
});

test('Partial payment: Rs 20,000 paid on Rs 49,500 sale leaves Rs 29,500 to receive', () => {
  const buyerTotal = toPaisa(49500);
  const paid = toPaisa(20000);
  const balance = buyerTotal - paid;
  assert.equal(balance, toPaisa(29500));
  assert.equal(formatPaisa(balance), 'Rs 29,500');
});

test('Charge allocation across buyer, farmer, and shop (percent, per_maund, fixed)', () => {
  const weightGrams = toGrams(10, 0, 40); // 400 kg = 10 maunds
  const ratePaisa = toPaisa(3000); // Rs 3,000/maund -> gross = Rs 30,000

  const breakdown = calculateSaleBreakdown({
    weightGrams,
    ratePaisa,
    rateUnit: 'maund',
    maundKg: 40,
    charges: [
      { id: 'c1', code: 'commission', name: 'Commission', calcMode: 'percent', rate: 250, payer: 'farmer' }, // 2.5% = 750
      { id: 'c2', code: 'palledari', name: 'Palledari', calcMode: 'per_maund', rate: toPaisa(20), payer: 'buyer' }, // 10*20 = 200
      { id: 'c3', code: 'market_fee', name: 'Market Fee', calcMode: 'fixed', rate: toPaisa(100), payer: 'shop' }, // 100
    ],
  });

  assert.equal(breakdown.grossAmountPaisa, toPaisa(30000));
  assert.equal(breakdown.farmerChargesPaisa, toPaisa(750));
  assert.equal(breakdown.buyerChargesPaisa, toPaisa(200));
  assert.equal(breakdown.shopChargesPaisa, toPaisa(100));
  assert.equal(breakdown.buyerTotalPaisa, toPaisa(30200));
  assert.equal(breakdown.farmerNetPaisa, toPaisa(29250));
});

test('Lot stock deduction and over-sell guard simulation', () => {
  let remainingGrams = toGrams(20, 0, 40); // 800 kg
  const saleGrams = toGrams(12, 15, 40); // 495 kg
  assert.ok(saleGrams <= remainingGrams);
  remainingGrams -= saleGrams;
  assert.equal(remainingGrams, toGrams(7, 25, 40)); // 305 kg left

  const invalidSaleGrams = toGrams(8, 0, 40); // 320 kg > 305 kg
  assert.ok(invalidSaleGrams > remainingGrams);
});

test('Ledger balance & reversal preserves audit trail and restores exact balance', () => {
  let balance = 0;
  const entries: Array<{ debit: number; credit: number; isReversal?: boolean }> = [];

  // Sale Rs 49,500 (debit) + Payment Rs 20,000 (credit) -> balance Rs 29,500
  entries.push({ debit: toPaisa(49500), credit: 0 });
  balance += toPaisa(49500);
  entries.push({ debit: 0, credit: toPaisa(20000) });
  balance -= toPaisa(20000);
  assert.equal(balance, toPaisa(29500));

  // Reverse the payment entry (swap debit & credit)
  const originalPayment = entries[1];
  entries.push({ debit: originalPayment.credit, credit: originalPayment.debit, isReversal: true });
  balance += originalPayment.credit - originalPayment.debit;
  assert.equal(balance, toPaisa(49500));
  assert.equal(entries.length, 3);
});

test('Customer receipt test case: Kaanta 24,200 - Bardana 736 - Mazdoori 293 = 23,171 kg (579 Man 11 Kg), Rate 2,400 => Rs 1,390,260 (+57,927 = 1,448,187)', () => {
  const { calculateDefaultBardanaGrams, calculateParchiBreakdown } = require('../commissionMath.ts') as typeof import('../commissionMath');

  // Auto bardana: 387 bags * 2.25 kg = 870.75 kg (870,750 g)
  assert.equal(calculateDefaultBardanaGrams(387, 2250), 870_750);

  // Customer's actual edited bardana = 736 kg
  const res = calculateParchiBreakdown({
    kaantaGrams: 24_200 * 1000,
    bardanaGrams: 736 * 1000,
    mazdooriGrams: 293 * 1000,
    kaatGrams: 0,
    ratePerManPaisa: toPaisa(2400),
    extraChargesPaisa: toPaisa(57927),
    maundKg: 40,
  });

  assert.equal(res.baqayaGrams, 23_171 * 1000);
  assert.equal(res.saafiMaunds, 579);
  assert.equal(res.saafiKg, 11);
  assert.equal(res.raqamPaisa, toPaisa(1_390_260));
  assert.equal(res.totalPaisa, toPaisa(1_448_187));
});

test('Example 2 (Paddy 1509): 180 jute bags => Bardana 405kg (plastic 225kg), Mazdoori default 90kg (editable 142kg) => Baqaya 11,203kg', () => {
  const {
    calculateDefaultBardanaGrams,
    calculateDefaultMazdooriGrams,
    calculateParchiBreakdown,
  } = require('../commissionMath.ts') as typeof import('../commissionMath');

  assert.equal(calculateDefaultBardanaGrams(180, 2250), 405_000);
  assert.equal(calculateDefaultBardanaGrams(180, 1250), 225_000);
  assert.equal(calculateDefaultMazdooriGrams(180, 500), 90_000);

  const res = calculateParchiBreakdown({
    kaantaGrams: 11_750 * 1000,
    bardanaGrams: 405 * 1000,
    mazdooriGrams: 142 * 1000,
    kaatGrams: 0,
    ratePerManPaisa: toPaisa(4149.335),
    extraChargesPaisa: -toPaisa(200),
    maundKg: 40,
  });

  assert.equal(res.baqayaGrams, 11_203 * 1000);
  assert.equal(res.saafiMaunds, 280);
  assert.equal(res.saafiKg, 3);
  assert.equal(res.totalPaisa, res.raqamPaisa - toPaisa(200));
});
