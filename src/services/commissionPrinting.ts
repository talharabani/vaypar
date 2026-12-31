import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import * as XLSX from 'xlsx';
import { Alert, Linking, Platform } from 'react-native';
import type {
  CommissionLedgerEntry,
  CommissionParty,
  CommissionPayment,
  CommissionSale,
  CommissionSaleCharge,
  CommissionSettings,
} from './commissionDb';
import { formatPaisa, formatWeight } from './commissionMath';

export interface ShopPrintInfo {
  businessName: string;
  phone?: string;
  address?: string;
}

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function wrapHtmlDocument(title: string, bodyHtml: string, isRtl: boolean): string {
  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ur' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&family=Inter:wght@400;600;700;800&display=swap');
    * { box-sizing: border-box; }
    body {
      font-family: ${isRtl ? "'Noto Nastaliq Urdu', 'Segoe UI', Tahoma, sans-serif" : "'Inter', 'Segoe UI', Tahoma, sans-serif"};
      color: #111827;
      margin: 0;
      padding: 20px;
      background: #FFFFFF;
      direction: ${isRtl ? 'rtl' : 'ltr'};
    }
    .sheet { max-width: 780px; margin: 0 auto; border: 1px solid #D1D5DB; padding: 24px; border-radius: 8px; }
    .header { border-bottom: 2px solid #1A1A1A; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .shop-name { font-size: 20px; font-weight: 800; }
    .muted { font-size: 12px; color: #4B5563; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 6px; background: #1A1A1A; color: #C5A880; font-size: 11px; font-weight: 700; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 16px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 12px; }
    th, td { border: 1px solid #D1D5DB; padding: 8px; text-align: ${isRtl ? 'right' : 'left'}; }
    th { background: #F3F4F6; font-weight: 700; }
    .num { text-align: ${isRtl ? 'left' : 'right'}; font-variant-numeric: tabular-nums; }
    .totals { width: 100%; max-width: 340px; margin-${isRtl ? 'right' : 'left'}: auto; font-size: 13px; }
    .totals-row { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px dashed #E5E7EB; }
    .totals-row.grand { font-size: 15px; font-weight: 800; border-bottom: 2px solid #1A1A1A; padding: 8px 0; }
    .footer { margin-top: 20px; padding-top: 10px; border-top: 1px solid #E5E7EB; font-size: 11px; color: #6B7280; text-align: center; }
    @media print { body { padding: 0; } .sheet { border: none; } }
  </style>
</head>
<body>
  <div class="sheet">${bodyHtml}</div>
</body>
</html>`;
}

export function generateBuyerSaleSlipHTML(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  sale: CommissionSale,
  charges: CommissionSaleCharge[]
): string {
  const isRtl = settings.language === 'ur';
  const buyerCharges = charges.filter((c) => c.payer === 'buyer' && c.amountPaisa > 0);
  const saafi = {
    maunds: Math.floor(sale.weightGrams / ((sale.maundKgSnapshot || 40) * 1000)),
    kg: Number(((sale.weightGrams % ((sale.maundKgSnapshot || 40) * 1000)) / 1000).toFixed(2)),
  };
  const saafiStr = `${saafi.maunds} Man ${saafi.kg} Kg`;
  const kaantaKg = ((sale.kaantaGrams || sale.weightGrams) / 1000).toLocaleString('en-PK');
  const bardanaKg = ((sale.bardanaGrams || 0) / 1000).toLocaleString('en-PK');
  const mazdooriKg = ((sale.mazdooriGrams || 0) / 1000).toLocaleString('en-PK');
  const kaatKg = ((sale.kaatGrams || 0) / 1000).toLocaleString('en-PK');
  const baqayaKg = (sale.weightGrams / 1000).toLocaleString('en-PK');

  const chargeRows = buyerCharges
    .map(
      (c) => `
      <div class="totals-row">
        <span>${escapeHtml(isRtl && c.nameUr ? c.nameUr : c.name)}</span>
        <span>${formatPaisa(c.amountPaisa)}</span>
      </div>`
    )
    .join('');

  const body = `
    <div class="header">
      <div>
        <div class="shop-name">${escapeHtml(shop.businessName)}</div>
        ${settings.slipHeader ? `<div class="muted">${escapeHtml(settings.slipHeader)}</div>` : ''}
        ${shop.address ? `<div class="muted">${escapeHtml(shop.address)}</div>` : ''}
        ${shop.phone ? `<div class="muted">${escapeHtml(shop.phone)}</div>` : ''}
      </div>
      <div>
        <span class="badge">${isRtl ? 'پرچی' : 'SALE SLIP'}</span>
        <div style="font-weight:800;margin-top:6px;">${isRtl ? 'حوالہ نمبر:' : 'Hawala #:'} ${escapeHtml(sale.hawalaNumber || sale.slipNumber)}</div>
        <div class="muted">${isRtl ? 'تاریخ:' : 'Date:'} ${escapeHtml(sale.saleDate)}</div>
      </div>
    </div>

    <div class="meta">
      <div><strong>${isRtl ? 'محترم جناب:' : 'Customer:'}</strong> ${escapeHtml(sale.buyerName)}</div>
      <div><strong>${isRtl ? 'فون:' : 'Phone:'}</strong> ${escapeHtml(sale.buyerPhone || '-')}</div>
      <div><strong>${isRtl ? 'جنس مال:' : 'Jins Maal:'}</strong> ${escapeHtml(sale.productName)} (${escapeHtml(sale.gradeName)})</div>
      <div><strong>${isRtl ? 'تعداد بوری:' : 'Tadaad Bori:'}</strong> ${sale.bagCount || 0} (${sale.bagType === 'plastic' ? 'Plastic / Tora' : 'Jute Bori'})</div>
    </div>

    <table>
      <tbody>
        <tr><td>${isRtl ? 'کانٹا وزن (Kaanta)' : 'Kaanta Wazan'}</td><td class="num">${kaantaKg} kg</td></tr>
        <tr><td>${isRtl ? 'باردانہ کاٹ (Bardana)' : 'Bardana Kaat'}</td><td class="num">${bardanaKg} kg</td></tr>
        <tr><td>${isRtl ? 'مزدوری (Mazdoori)' : 'Mazdoori'}</td><td class="num">${mazdooriKg} kg</td></tr>
        <tr><td>${isRtl ? 'کاٹ (Kaat)' : 'Kaat'}</td><td class="num">${kaatKg} kg</td></tr>
        <tr><td><strong>${isRtl ? 'بقایا وزن (Baqaya)' : 'Baqaya Wazan'}</strong></td><td class="num"><strong>${baqayaKg} kg</strong></td></tr>
        <tr><td><strong>${isRtl ? 'صافی وزن (Saafi)' : 'Saafi Wazan'}</strong></td><td class="num"><strong>${saafiStr}</strong></td></tr>
        <tr><td>${isRtl ? 'ریٹ (فی من)' : 'Rate (per 40 kg Man)'}</td><td class="num">${formatPaisa(sale.ratePaisa)}</td></tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row"><span>${isRtl ? 'رقم (Raqam)' : 'Raqam'}</span><span>${formatPaisa(sale.grossAmountPaisa)}</span></div>
      ${chargeRows}
      ${(sale.extraChargePaisa || 0) !== 0 ? `<div class="totals-row"><span>${escapeHtml(sale.extraChargeLabel || 'Extra Adjustment')}</span><span>${(sale.extraChargePaisa || 0) < 0 ? `- ${formatPaisa(Math.abs(sale.extraChargePaisa || 0))}` : formatPaisa(sale.extraChargePaisa || 0)}</span></div>` : ''}
      <div class="totals-row grand"><span>${isRtl ? 'کل رقم' : 'Total'}</span><span>${formatPaisa(sale.buyerTotalPaisa)}</span></div>
      <div class="totals-row"><span>${isRtl ? 'وصول شدہ' : 'Paid'} (${escapeHtml(sale.paymentMethod)})</span><span>${formatPaisa(sale.paidAmountPaisa)}</span></div>
      <div class="totals-row"><strong>${isRtl ? 'بقایا (لینا)' : 'Remaining Balance'}</strong><strong>${formatPaisa(sale.balancePaisa)}</strong></div>
    </div>
    ${settings.slipFooter ? `<div class="footer">${escapeHtml(settings.slipFooter)}</div>` : ''}
  `;

  return wrapHtmlDocument(`Sale Slip ${sale.slipNumber}`, body, isRtl);
}

export function generateFarmerSettlementSlipHTML(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  sale: CommissionSale,
  charges: CommissionSaleCharge[]
): string {
  const isRtl = settings.language === 'ur';
  const farmerCharges = charges.filter((c) => c.payer === 'farmer' && c.amountPaisa > 0);
  const weightStr = formatWeight(sale.weightGrams, sale.maundKgSnapshot, settings.language);

  const chargeRows = farmerCharges
    .map(
      (c) => `
      <div class="totals-row">
        <span>${escapeHtml(isRtl && c.nameUr ? c.nameUr : c.name)}</span>
        <span>- ${formatPaisa(c.amountPaisa)}</span>
      </div>`
    )
    .join('');

  const body = `
    <div class="header">
      <div>
        <div class="shop-name">${escapeHtml(shop.businessName)}</div>
        ${settings.slipHeader ? `<div class="muted">${escapeHtml(settings.slipHeader)}</div>` : ''}
        ${shop.phone ? `<div class="muted">${escapeHtml(shop.phone)}</div>` : ''}
      </div>
      <div>
        <span class="badge">${isRtl ? 'زمیندار پٹی / حساب' : 'FARMER SETTLEMENT'}</span>
        <div style="font-weight:800;margin-top:6px;">#${escapeHtml(sale.settlementSlipNumber || sale.slipNumber)}</div>
        <div class="muted">${escapeHtml(sale.saleDate)}</div>
      </div>
    </div>

    <div class="meta">
      <div><strong>${isRtl ? 'زمیندار:' : 'Farmer / Supplier:'}</strong> ${escapeHtml(sale.farmerName)}</div>
      <div><strong>${isRtl ? 'لاٹ نمبر:' : 'Lot #:'}</strong> ${escapeHtml(sale.lotSlipNumber)}</div>
    </div>

    <table>
      <thead>
        <tr>
          <th>${isRtl ? 'جنس' : 'Product'}</th>
          <th>${isRtl ? 'گریڈ' : 'Grade'}</th>
          <th>${isRtl ? 'وزن' : 'Weight'}</th>
          <th class="num">${isRtl ? 'ریٹ' : 'Rate'}</th>
          <th class="num">${isRtl ? 'خام رقم' : 'Gross'}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(sale.productName)}</td>
          <td>${escapeHtml(sale.gradeName)}</td>
          <td>${escapeHtml(weightStr)}</td>
          <td class="num">${formatPaisa(sale.ratePaisa)} / ${sale.rateUnit}</td>
          <td class="num">${formatPaisa(sale.grossAmountPaisa)}</td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row"><span>${isRtl ? 'خام رقم' : 'Gross Sale'}</span><span>${formatPaisa(sale.grossAmountPaisa)}</span></div>
      ${chargeRows}
      <div class="totals-row grand"><span>${isRtl ? 'خالص رقم (جمع)' : 'Net Credited to Khata'}</span><span>${formatPaisa(sale.farmerNetPaisa)}</span></div>
    </div>
    ${settings.slipFooter ? `<div class="footer">${escapeHtml(settings.slipFooter)}</div>` : ''}
  `;

  return wrapHtmlDocument(`Settlement ${sale.settlementSlipNumber || sale.slipNumber}`, body, isRtl);
}

export function generatePaymentSlipHTML(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  payment: CommissionPayment
): string {
  const isRtl = settings.language === 'ur';
  const dirLabel =
    payment.direction === 'received'
      ? isRtl ? 'وصولی' : 'Payment Received'
      : payment.direction === 'advance_peshgi'
        ? isRtl ? 'پیشگی' : 'Advance (Peshgi)'
        : isRtl ? 'ادائیگی' : 'Payment Paid';

  const body = `
    <div class="header">
      <div>
        <div class="shop-name">${escapeHtml(shop.businessName)}</div>
        ${settings.slipHeader ? `<div class="muted">${escapeHtml(settings.slipHeader)}</div>` : ''}
      </div>
      <div>
        <span class="badge">${isRtl ? 'ادائیگی پرچی' : 'PAYMENT SLIP'}</span>
        <div style="font-weight:800;margin-top:6px;">#${escapeHtml(payment.slipNumber)}</div>
        <div class="muted">${escapeHtml(payment.paymentDate)}</div>
      </div>
    </div>
    <div class="meta">
      <div><strong>${isRtl ? 'پارٹی:' : 'Party:'}</strong> ${escapeHtml(payment.partyName)}</div>
      <div><strong>${isRtl ? 'طریقہ:' : 'Method:'}</strong> ${escapeHtml(payment.paymentMethod.toUpperCase())}</div>
    </div>
    <div class="totals">
      <div class="totals-row"><span>${escapeHtml(dirLabel)}</span><span>${formatPaisa(payment.amountPaisa)}</span></div>
      ${payment.notes ? `<div class="totals-row"><span>${isRtl ? 'تفصیل' : 'Notes'}</span><span>${escapeHtml(payment.notes)}</span></div>` : ''}
    </div>
  `;
  return wrapHtmlDocument(`Payment ${payment.slipNumber}`, body, isRtl);
}

export function generateKhataStatementHTML(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  party: CommissionParty,
  entries: CommissionLedgerEntry[]
): string {
  const isRtl = settings.language === 'ur';
  const balLabel =
    party.balancePaisa > 0
      ? `${formatPaisa(party.balancePaisa)} (${isRtl ? 'لینا' : 'To Receive / Lena'})`
      : party.balancePaisa < 0
        ? `${formatPaisa(Math.abs(party.balancePaisa))} (${isRtl ? 'دینا' : 'To Pay / Dena'})`
        : 'Rs 0 (Settled)';

  const rows = entries
    .map((e) => {
      const rBal =
        e.runningBalancePaisa > 0
          ? `${formatPaisa(e.runningBalancePaisa)} Lena`
          : e.runningBalancePaisa < 0
            ? `${formatPaisa(Math.abs(e.runningBalancePaisa))} Dena`
            : 'Rs 0';
      return `
        <tr>
          <td>${escapeHtml(e.entryDate)}</td>
          <td>${escapeHtml(e.entryNumber)}</td>
          <td>${escapeHtml(e.description)}</td>
          <td>${escapeHtml(e.productName ? `${e.productName} (${e.gradeName})` : '-')}</td>
          <td>${e.weightGrams > 0 ? escapeHtml(formatWeight(e.weightGrams, e.maundKgSnapshot, settings.language)) : '-'}</td>
          <td class="num">${e.debitPaisa > 0 ? formatPaisa(e.debitPaisa) : '-'}</td>
          <td class="num">${e.creditPaisa > 0 ? formatPaisa(e.creditPaisa) : '-'}</td>
          <td class="num"><strong>${rBal}</strong></td>
        </tr>`;
    })
    .join('');

  const body = `
    <div class="header">
      <div>
        <div class="shop-name">${escapeHtml(shop.businessName)}</div>
        ${settings.slipHeader ? `<div class="muted">${escapeHtml(settings.slipHeader)}</div>` : ''}
        ${shop.phone ? `<div class="muted">${escapeHtml(shop.phone)}</div>` : ''}
      </div>
      <div>
        <span class="badge">${isRtl ? 'کھاتہ اسٹیٹمنٹ' : 'KHATA STATEMENT'}</span>
        <div style="font-weight:800;margin-top:6px;">${escapeHtml(party.name)} (${escapeHtml(party.accountNumber)})</div>
        <div class="muted">${escapeHtml(party.phone)} ${party.village ? `· ${escapeHtml(party.village)}` : ''}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>${isRtl ? 'تاریخ' : 'Date'}</th>
          <th>${isRtl ? 'نمبر' : 'Entry #'}</th>
          <th>${isRtl ? 'تفصیل' : 'Description'}</th>
          <th>${isRtl ? 'جنس' : 'Item'}</th>
          <th>${isRtl ? 'وزن' : 'Weight'}</th>
          <th class="num">${isRtl ? 'نام (Debit)' : 'Debit (Naam)'}</th>
          <th class="num">${isRtl ? 'جمع (Credit)' : 'Credit (Jama)'}</th>
          <th class="num">${isRtl ? 'بقایا' : 'Balance'}</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="totals">
      <div class="totals-row grand">
        <span>${isRtl ? 'موجودہ بیلنس' : 'Current Balance'}</span>
        <span>${balLabel}</span>
      </div>
    </div>
  `;

  return wrapHtmlDocument(`Khata - ${party.name}`, body, isRtl);
}

export function generateAarhatThermalSlipText(
  shop: ShopPrintInfo,
  sale: CommissionSale,
  charges: CommissionSaleCharge[],
  copyType: 'buyer' | 'farmer'
): string {
  const lines: string[] = [];
  const relevantCharges = charges.filter((c) => c.payer === copyType && c.amountPaisa > 0);
  lines.push(shop.businessName.toUpperCase());
  if (shop.phone) lines.push(`Tel: ${shop.phone}`);
  lines.push('--------------------------------');
  lines.push(copyType === 'buyer' ? `HAWALA #: ${sale.hawalaNumber || sale.slipNumber}` : `SETTLEMENT: ${sale.settlementSlipNumber || sale.slipNumber}`);
  lines.push(`Date: ${sale.saleDate}`);
  lines.push(copyType === 'buyer' ? `Customer: ${sale.buyerName}` : `Farmer: ${sale.farmerName}`);
  if (copyType === 'buyer' && sale.buyerPhone) lines.push(`Phone: ${sale.buyerPhone}`);
  lines.push('--------------------------------');
  lines.push(`Jins: ${sale.productName} (${sale.gradeName})`);
  if (sale.bagCount) lines.push(`Bori: ${sale.bagCount} (${sale.bagType === 'plastic' ? 'Plastic' : 'Jute'})`);
  lines.push(`Kaanta:   ${((sale.kaantaGrams || sale.weightGrams) / 1000)} kg`);
  lines.push(`Bardana:  ${((sale.bardanaGrams || 0) / 1000)} kg`);
  lines.push(`Mazdoori: ${((sale.mazdooriGrams || 0) / 1000)} kg`);
  lines.push(`Kaat:     ${((sale.kaatGrams || 0) / 1000)} kg`);
  lines.push(`Baqaya:   ${(sale.weightGrams / 1000)} kg`);
  lines.push(`Saafi:    ${Math.floor(sale.weightGrams / ((sale.maundKgSnapshot || 40) * 1000))} Man ${Number(((sale.weightGrams % ((sale.maundKgSnapshot || 40) * 1000)) / 1000).toFixed(2))} Kg`);
  lines.push(`Rate/Man: ${formatPaisa(sale.ratePaisa)}`);
  lines.push(`Raqam:    ${formatPaisa(sale.grossAmountPaisa)}`);
  for (const ch of relevantCharges) {
    lines.push(`${ch.name}: ${copyType === 'farmer' ? '-' : '+'}${formatPaisa(ch.amountPaisa)}`);
  }
  if (copyType === 'buyer' && (sale.extraChargePaisa || 0) !== 0) {
    lines.push(`${sale.extraChargeLabel || 'Extra'}: ${(sale.extraChargePaisa || 0) < 0 ? '-' : '+'}${formatPaisa(Math.abs(sale.extraChargePaisa || 0))}`);
  }
  lines.push('--------------------------------');
  if (copyType === 'buyer') {
    lines.push(`TOTAL: ${formatPaisa(sale.buyerTotalPaisa)}`);
    lines.push(`PAID:  ${formatPaisa(sale.paidAmountPaisa)}`);
    lines.push(`BAL:   ${formatPaisa(sale.balancePaisa)}`);
  } else {
    lines.push(`NET CREDITED: ${formatPaisa(sale.farmerNetPaisa)}`);
  }
  lines.push('--------------------------------');
  return lines.join('\n');
}

export async function printA4Html(html: string): Promise<void> {
  if (Platform.OS === 'web') {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 300);
      return;
    }
  }
  await Print.printAsync({ html });
}

export async function printThermalText(text: string): Promise<void> {
  const html = `<html><body style="font-family:monospace;font-size:12px;width:58mm;margin:0;padding:8px;white-space:pre-wrap;">${escapeHtml(text)}</body></html>`;
  await printA4Html(html);
}

export function generateKhataThermalSlipHTML(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  party: CommissionParty,
  entries: CommissionLedgerEntry[]
): string {
  const isRtl = settings.language === 'ur';
  let totalDebit = 0;
  let totalCredit = 0;
  for (const e of entries) {
    totalDebit += e.debitPaisa || 0;
    totalCredit += e.creditPaisa || 0;
  }

  const balLabel =
    party.balancePaisa > 0
      ? `${formatPaisa(party.balancePaisa)} (${isRtl ? 'لینا' : 'LENA'})`
      : party.balancePaisa < 0
        ? `${formatPaisa(Math.abs(party.balancePaisa))} (${isRtl ? 'دینا' : 'DENA'})`
        : 'Rs 0 (SETTLED)';

  const rowsHtml = entries
    .map((e) => {
      const amtStr =
        e.debitPaisa > 0
          ? `Naam: ${formatPaisa(e.debitPaisa)}`
          : e.creditPaisa > 0
            ? `Jama: ${formatPaisa(e.creditPaisa)}`
            : 'Rs 0';
      const itemExtra =
        e.weightGrams > 0
          ? `<div style="font-size:10px;color:#333;">${escapeHtml(e.productName)} (${escapeHtml(e.gradeName)}) · ${escapeHtml(formatWeight(e.weightGrams, e.maundKgSnapshot || settings.maundKg, settings.language))}</div>`
          : '';
      const balStr =
        e.runningBalancePaisa > 0
          ? `${formatPaisa(e.runningBalancePaisa)} L`
          : e.runningBalancePaisa < 0
            ? `${formatPaisa(Math.abs(e.runningBalancePaisa))} D`
            : '0';
      return `
        <div style="border-bottom:1px dashed #999;padding:4px 0;">
          <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:700;">
            <span>${escapeHtml(e.entryDate)} · ${escapeHtml(e.entryNumber)}</span>
            <span>${amtStr}</span>
          </div>
          <div style="font-size:11px;margin-top:2px;">${escapeHtml(e.description)}</div>
          ${itemExtra}
          <div style="text-align:${isRtl ? 'left' : 'right'};font-size:10px;font-weight:700;">Bal: ${balStr}</div>
        </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ur' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>Khata Parchi - ${escapeHtml(party.name)}</title>
  <style>
    @page { margin: 2mm; size: 80mm auto; }
    body {
      font-family: ${isRtl ? "'Noto Nastaliq Urdu', Tahoma, sans-serif" : "'Courier New', monospace"};
      width: 72mm;
      margin: 0 auto;
      padding: 6px;
      color: #000;
      font-size: 11px;
      direction: ${isRtl ? 'rtl' : 'ltr'};
    }
    .center { text-align: center; }
    .bold { font-weight: 800; }
    .divider { border-top: 1px dashed #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
  </style>
</head>
<body>
  <div class="center">
    <div class="bold" style="font-size:15px;">${escapeHtml(shop.businessName)}</div>
    ${settings.slipHeader ? `<div style="font-size:10px;">${escapeHtml(settings.slipHeader)}</div>` : ''}
    ${shop.phone ? `<div style="font-size:10px;">Tel: ${escapeHtml(shop.phone)}</div>` : ''}
    <div class="bold" style="margin-top:4px;font-size:12px;">${isRtl ? 'کھاتہ پرچی' : 'KHATA PARCHI'}</div>
  </div>
  <div class="divider"></div>
  <div class="row"><span class="bold">${isRtl ? 'نام:' : 'Name:'}</span><span>${escapeHtml(party.name)}</span></div>
  <div class="row"><span>${isRtl ? 'اکاؤنٹ:' : 'Acct #:'}</span><span>${escapeHtml(party.accountNumber)}</span></div>
  ${party.phone ? `<div class="row"><span>${isRtl ? 'فون:' : 'Phone:'}</span><span>${escapeHtml(party.phone)}</span></div>` : ''}
  ${party.village ? `<div class="row"><span>${isRtl ? 'پتہ:' : 'Area:'}</span><span>${escapeHtml(party.village)}</span></div>` : ''}
  <div class="row"><span>${isRtl ? 'تاریخ:' : 'Printed:'}</span><span>${new Date().toLocaleDateString('en-PK')}</span></div>
  <div class="divider"></div>
  ${rowsHtml || `<div class="center" style="padding:8px 0;">No entries</div>`}
  <div class="divider"></div>
  <div class="row"><span>${isRtl ? 'کل نام (Debit):' : 'Total Naam:'}</span><span class="bold">${formatPaisa(totalDebit)}</span></div>
  <div class="row"><span>${isRtl ? 'کل جمع (Credit):' : 'Total Jama:'}</span><span class="bold">${formatPaisa(totalCredit)}</span></div>
  <div class="row" style="font-size:13px;margin-top:4px;border-top:1px solid #000;padding-top:4px;">
    <span class="bold">${isRtl ? 'موجودہ بیلنس:' : 'NET BALANCE:'}</span>
    <span class="bold">${balLabel}</span>
  </div>
  ${settings.slipFooter ? `<div class="center" style="margin-top:8px;font-size:10px;">${escapeHtml(settings.slipFooter)}</div>` : ''}
</body>
</html>`;
}

export async function printKhataThermalSlip(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  party: CommissionParty,
  entries: CommissionLedgerEntry[]
): Promise<void> {
  const html = generateKhataThermalSlipHTML(shop, settings, party, entries);
  if (Platform.OS === 'web') {
    const win = window.open('', '_blank', 'width=420,height=700');
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 300);
      return;
    }
  }
  await Print.printAsync({ html });
}

export function buildKhataWhatsAppMessage(
  shopName: string,
  party: CommissionParty,
  entries: CommissionLedgerEntry[]
): string {
  const balText =
    party.balancePaisa > 0
      ? `${formatPaisa(party.balancePaisa)} To Receive (Lena)`
      : party.balancePaisa < 0
        ? `${formatPaisa(Math.abs(party.balancePaisa))} To Pay (Dena)`
        : 'Rs 0 (Settled)';

  const recentLines = entries.slice(-10).map((e) => {
    const amt = e.debitPaisa > 0 ? `Naam ${formatPaisa(e.debitPaisa)}` : `Jama ${formatPaisa(e.creditPaisa)}`;
    return `• ${e.entryDate} | ${e.description} | ${amt}`;
  });

  return [
    `*${shopName}*`,
    `Khata Statement: *${party.name}* (${party.accountNumber})`,
    party.phone ? `Phone: ${party.phone}` : '',
    '',
    ...recentLines,
    '',
    `*Current Balance: ${balText}*`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function shareOrDownloadPdf(html: string, filename: string, whatsappPhone?: string, textSummary?: string): Promise<void> {
  if (Platform.OS === 'web') {
    // Download printable HTML/PDF view and optionally open WhatsApp with text
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    if (whatsappPhone !== undefined || textSummary) {
      const cleanPhone = (whatsappPhone || '').replace(/[^\d]/g, '');
      const msg = encodeURIComponent(textSummary || `Please find attached ${filename}`);
      const waUrl = cleanPhone ? `https://wa.me/${cleanPhone}?text=${msg}` : `https://wa.me/?text=${msg}`;
      Alert.alert('Downloaded', 'Statement downloaded. Opening WhatsApp — please attach the downloaded file.');
      window.open(waUrl, '_blank');
    }
    return;
  }

  const { uri } = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: filename });
  } else {
    Alert.alert('PDF Saved', `Saved to ${uri}`);
  }
}

export async function exportKhataToExcel(
  party: CommissionParty,
  entries: CommissionLedgerEntry[],
  maundKg: number
): Promise<void> {
  const rows = entries.map((e) => ({
    Date: e.entryDate,
    'Entry #': e.entryNumber,
    Type: e.entryType,
    Description: e.description,
    Product: e.productName,
    Grade: e.gradeName,
    Weight: e.weightGrams > 0 ? formatWeight(e.weightGrams, e.maundKgSnapshot || maundKg) : '',
    'Debit (Naam) PKR': e.debitPaisa / 100,
    'Credit (Jama) PKR': e.creditPaisa / 100,
    'Running Balance PKR': e.runningBalancePaisa / 100,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Khata');
  const fileName = `Khata_${party.name.replace(/\s+/g, '_')}.xlsx`;

  if (Platform.OS === 'web') {
    XLSX.writeFile(wb, fileName);
    return;
  }

  const base64 = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
  const docDir = (FileSystem as any).documentDirectory || '';
  const uri = `${docDir}${fileName}`;
  await (FileSystem as any).writeAsStringAsync(uri, base64, {
    encoding: (FileSystem as any).EncodingType?.Base64 || 'base64',
  });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri);
  }
}

export interface StockInPurchaseSlipData {
  slipNumber: string;
  lotDate: string;
  supplierName: string;
  supplierPhone?: string;
  productName: string;
  gradeName: string;
  bagCount: number;
  bagType?: 'jute' | 'plastic';
  kaantaGrams: number;
  bardanaGrams: number;
  mazdooriGrams: number;
  kaatGrams: number;
  netGrams: number;
  ratePaisa: number;
  totalAmountPaisa: number;
  paidNowPaisa: number;
  remainingDenaPaisa: number;
  vehicleNumber?: string;
  notes?: string;
}

export function generateStockInPurchaseSlipHTML(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  data: StockInPurchaseSlipData
): string {
  const isRtl = settings.language === 'ur';
  const maundKg = settings.maundKg || 40;
  const saafiMan = Math.floor(data.netGrams / (maundKg * 1000));
  const saafiKg = Number(((data.netGrams % (maundKg * 1000)) / 1000).toFixed(2));
  const saafiStr = `${saafiMan} Man ${saafiKg} Kg`;

  const body = `
    <div class="header">
      <div>
        <div class="shop-name">${escapeHtml(shop.businessName)}</div>
        ${settings.slipHeader ? `<div class="muted">${escapeHtml(settings.slipHeader)}</div>` : ''}
        ${shop.address ? `<div class="muted">${escapeHtml(shop.address)}</div>` : ''}
        ${shop.phone ? `<div class="muted">${escapeHtml(shop.phone)}</div>` : ''}
      </div>
      <div>
        <span class="badge">${isRtl ? 'خریداری / اسٹاک پرچی' : 'STOCK-IN / PURCHASE PARCHI'}</span>
        <div style="font-weight:800;margin-top:6px;">${isRtl ? 'سلپ نمبر:' : 'Slip #:'} ${escapeHtml(data.slipNumber)}</div>
        <div class="muted">${isRtl ? 'تاریخ:' : 'Date:'} ${escapeHtml(data.lotDate)}</div>
      </div>
    </div>

    <div class="meta">
      <div><strong>${isRtl ? 'زمیندار / سپلائر:' : 'Zamindar / Supplier:'}</strong> ${escapeHtml(data.supplierName || 'Self / Own Stock')}</div>
      <div><strong>${isRtl ? 'فون:' : 'Phone:'}</strong> ${escapeHtml(data.supplierPhone || '-')}</div>
      <div><strong>${isRtl ? 'جنس مال:' : 'Commodity:'}</strong> ${escapeHtml(data.productName)} (${escapeHtml(data.gradeName)})</div>
      <div><strong>${isRtl ? 'تعداد بوری:' : 'Bags:'}</strong> ${data.bagCount || 0} (${data.bagType === 'plastic' ? 'Plastic' : 'Jute'})</div>
      ${data.vehicleNumber ? `<div><strong>${isRtl ? 'گاڑی نمبر:' : 'Vehicle #:'}</strong> ${escapeHtml(data.vehicleNumber)}</div>` : ''}
    </div>

    <table>
      <thead>
        <tr>
          <th>${isRtl ? 'تفصیل وزن' : 'Weight Breakdown'}</th>
          <th class="num">${isRtl ? 'وزن (کلو)' : 'Weight (kg)'}</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>${isRtl ? 'کانٹا وزن' : 'Kaanta (Gross) Weight'}</td><td class="num">${(data.kaantaGrams / 1000).toLocaleString('en-PK')} kg</td></tr>
        <tr><td>${isRtl ? 'باردانہ کاٹ' : 'Bardana Deduction'}</td><td class="num">-${(data.bardanaGrams / 1000).toLocaleString('en-PK')} kg</td></tr>
        <tr><td>${isRtl ? 'مزدوری' : 'Mazdoori Deduction'}</td><td class="num">-${(data.mazdooriGrams / 1000).toLocaleString('en-PK')} kg</td></tr>
        <tr><td>${isRtl ? 'کاٹ / نمی' : 'Kaat / Moisture'}</td><td class="num">-${(data.kaatGrams / 1000).toLocaleString('en-PK')} kg</td></tr>
        <tr><td><strong>${isRtl ? 'بقایا / صافی وزن' : 'Net / Baqaya Weight'}</strong></td><td class="num"><strong>${(data.netGrams / 1000).toLocaleString('en-PK')} kg (${saafiStr})</strong></td></tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row"><span>${isRtl ? 'ریٹ فی من' : 'Rate per Maund'}</span><span>${formatPaisa(data.ratePaisa)}</span></div>
      <div class="totals-row"><span>${isRtl ? 'کل رقم' : 'Total Purchase Amount'}</span><span><strong>${formatPaisa(data.totalAmountPaisa)}</strong></span></div>
      <div class="totals-row"><span>${isRtl ? 'ابھی ادا کیا گیا' : 'Paid Now'}</span><span>${formatPaisa(data.paidNowPaisa)}</span></div>
      <div class="totals-row grand">
        <span>${isRtl ? 'بقایا دینا (Dena)' : 'Remaining Payable (Dena)'}</span>
        <span>${formatPaisa(Math.max(0, data.remainingDenaPaisa))}</span>
      </div>
    </div>
    ${data.notes ? `<div class="footer">${escapeHtml(data.notes)}</div>` : ''}
    ${settings.slipFooter ? `<div class="footer">${escapeHtml(settings.slipFooter)}</div>` : ''}
  `;

  return wrapHtmlDocument(`Stock-In ${data.slipNumber}`, body, isRtl);
}

export function generateStockInThermalSlipHTML(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  data: StockInPurchaseSlipData
): string {
  const isRtl = settings.language === 'ur';
  const maundKg = settings.maundKg || 40;
  const saafiMan = Math.floor(data.netGrams / (maundKg * 1000));
  const saafiKg = Number(((data.netGrams % (maundKg * 1000)) / 1000).toFixed(2));
  const saafiStr = `${saafiMan} Man ${saafiKg} Kg`;

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ur' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>Stock Parchi - ${escapeHtml(data.slipNumber)}</title>
  <style>
    @page { margin: 2mm; size: 80mm auto; }
    body {
      font-family: ${isRtl ? "'Noto Nastaliq Urdu', Tahoma, sans-serif" : "'Courier New', monospace"};
      width: 72mm;
      margin: 0 auto;
      padding: 6px;
      color: #000;
      font-size: 11px;
      direction: ${isRtl ? 'rtl' : 'ltr'};
    }
    .center { text-align: center; }
    .bold { font-weight: 800; }
    .divider { border-top: 1px dashed #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
  </style>
</head>
<body>
  <div class="center">
    <div class="bold" style="font-size:15px;">${escapeHtml(shop.businessName)}</div>
    ${settings.slipHeader ? `<div style="font-size:10px;">${escapeHtml(settings.slipHeader)}</div>` : ''}
    ${shop.phone ? `<div style="font-size:10px;">Tel: ${escapeHtml(shop.phone)}</div>` : ''}
    <div class="bold" style="margin-top:4px;font-size:12px;">${isRtl ? 'خریداری / اسٹاک پرچی' : 'STOCK-IN PARCHI'}</div>
  </div>
  <div class="divider"></div>
  <div class="row"><span class="bold">${isRtl ? 'سلپ:' : 'Slip #:'}</span><span>${escapeHtml(data.slipNumber)}</span></div>
  <div class="row"><span>${isRtl ? 'تاریخ:' : 'Date:'}</span><span>${escapeHtml(data.lotDate)}</span></div>
  <div class="row"><span class="bold">${isRtl ? 'زمیندار:' : 'Zamindar:'}</span><span>${escapeHtml(data.supplierName || 'Own Stock')}</span></div>
  ${data.supplierPhone ? `<div class="row"><span>${isRtl ? 'فون:' : 'Phone:'}</span><span>${escapeHtml(data.supplierPhone)}</span></div>` : ''}
  ${data.vehicleNumber ? `<div class="row"><span>${isRtl ? 'گاڑی:' : 'Vehicle:'}</span><span>${escapeHtml(data.vehicleNumber)}</span></div>` : ''}
  <div class="divider"></div>
  <div class="row"><span class="bold">${isRtl ? 'جنس:' : 'Jins:'}</span><span>${escapeHtml(data.productName)} (${escapeHtml(data.gradeName)})</span></div>
  ${data.bagCount ? `<div class="row"><span>${isRtl ? 'بوری:' : 'Bori:'}</span><span>${data.bagCount} (${data.bagType === 'plastic' ? 'Plastic' : 'Jute'})</span></div>` : ''}
  <div class="row"><span>${isRtl ? 'کانٹا وزن:' : 'Kaanta:'}</span><span>${(data.kaantaGrams / 1000).toLocaleString('en-PK')} kg</span></div>
  <div class="row"><span>${isRtl ? 'باردانہ:' : 'Bardana:'}</span><span>-${(data.bardanaGrams / 1000).toLocaleString('en-PK')} kg</span></div>
  <div class="row"><span>${isRtl ? 'مزدوری:' : 'Mazdoori:'}</span><span>-${(data.mazdooriGrams / 1000).toLocaleString('en-PK')} kg</span></div>
  <div class="row"><span>${isRtl ? 'کاٹ:' : 'Kaat:'}</span><span>-${(data.kaatGrams / 1000).toLocaleString('en-PK')} kg</span></div>
  <div class="row bold"><span>${isRtl ? 'بقایا وزن:' : 'Baqaya:'}</span><span>${(data.netGrams / 1000).toLocaleString('en-PK')} kg</span></div>
  <div class="row bold"><span>${isRtl ? 'صافی:' : 'Saafi:'}</span><span>${saafiStr}</span></div>
  <div class="divider"></div>
  <div class="row"><span>${isRtl ? 'ریٹ / من:' : 'Rate/Man:'}</span><span>${formatPaisa(data.ratePaisa)}</span></div>
  <div class="row bold"><span>${isRtl ? 'کل رقم:' : 'Total:'}</span><span>${formatPaisa(data.totalAmountPaisa)}</span></div>
  <div class="row"><span>${isRtl ? 'ادا شدہ:' : 'Paid Now:'}</span><span>${formatPaisa(data.paidNowPaisa)}</span></div>
  <div class="row bold" style="font-size:13px;border-top:1px solid #000;padding-top:4px;margin-top:4px;">
    <span>${isRtl ? 'بقایا دینا:' : 'REMAINING DENA:'}</span>
    <span>${formatPaisa(Math.max(0, data.remainingDenaPaisa))}</span>
  </div>
  ${settings.slipFooter ? `<div class="center" style="margin-top:8px;font-size:10px;">${escapeHtml(settings.slipFooter)}</div>` : ''}
</body>
</html>`;
}

export async function printStockInThermalSlip(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  data: StockInPurchaseSlipData
): Promise<void> {
  const html = generateStockInThermalSlipHTML(shop, settings, data);
  if (Platform.OS === 'web') {
    const win = window.open('', '_blank', 'width=420,height=700');
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 300);
      return;
    }
  }
  await Print.printAsync({ html });
}
