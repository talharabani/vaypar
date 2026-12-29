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
