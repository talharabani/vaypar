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
import { MANDI_FIELD_IMG, MANDI_SACKS_IMG, MANDI_WHEAT_IMG } from './mandiSlipImages';

export interface ShopPrintInfo {
  businessName: string;
  ownerName?: string;
  phone?: string;
  address?: string;
  logoUri?: string;
  email?: string;
  openingHours?: string;
}

const ROMAN_TO_URDU_WORDS: Record<string, string> = {
  haji: 'حاجی',
  muhammad: 'محمد',
  mohammad: 'محمد',
  ali: 'علی',
  ahmad: 'احمد',
  ahmed: 'احمد',
  bilal: 'بلال',
  talha: 'طلحہ',
  ishaq: 'اسحاق',
  usman: 'عثمان',
  umar: 'عمر',
  hamza: 'حمزہ',
  fahad: 'فہد',
  waseem: 'وسیم',
  akram: 'اکرم',
  aslam: 'اسلم',
  arslan: 'ارسلان',
  chawal: 'چاول',
  basmati: 'باسمتی',
  gandum: 'گندم',
  wheat: 'گندم',
  kapas: 'کپاس',
  cotton: 'کپاس',
  makai: 'مکئی',
  maize: 'مکئی',
  dhaan: 'دھان',
  paddy: 'دھان',
  munji: 'منجی',
  chana: 'چنا',
  gram: 'چنا',
  sarson: 'سرسوں',
  jute: 'جُوٹ',
  plastic: 'پلاسٹک',
  direct: 'ڈائریکٹ',
  stock: 'اسٹاک',
  'own stock': 'ذاتی اسٹاک',
  my: 'مائی',
  business: 'بزنس',
  owner: 'اونر',
  commission: 'کمیشن',
  shop: 'شاپ',
  aarhat: 'آڑھت',
  traders: 'ٹریڈرز',
  enterprises: 'انٹرپرائزز',
  grain: 'گرین',
  mandi: 'منڈی',
  ghalla: 'غلہ',
  brothers: 'برادرز',
  sons: 'سنز',
  bismillah: 'بسم اللہ',
  madina: 'مدینہ',
  al: 'ال',
  agro: 'ایگرو',
  rice: 'رائس',
  mills: 'ملز',
  malik: 'ملک',
  choudhary: 'چوہدری',
  sardar: 'سردار',
  mian: 'میاں',
  sheikh: 'شیخ',
  khan: 'خان',
  rana: 'رانا',
  syed: 'سید',
  rabani: 'ربانی',
  hassan: 'حسن',
  hussain: 'حسین',
  imran: 'عمران',
  kamran: 'کامران',
  tariq: 'طارق',
  khalid: 'خالد',
  irfan: 'عرفان',
  salman: 'سلمان',
  farhan: 'فرحان',
  nasir: 'ناصر',
  zahid: 'زاہد',
  naveed: 'نوید',
  asif: 'آصف',
  shahid: 'شاہد',
  faisal: 'فیصل',
  waqas: 'وقاص',
  rizwan: 'رضوان',
  adnan: 'عدنان',
  javed: 'جاوید',
  iqbal: 'اقبال',
  zain: 'زین',
  saad: 'سعد',
  lahore: 'لاہور',
  karachi: 'کراچی',
  multan: 'ملتان',
  faisalabad: 'فیصل آباد',
  gujranwala: 'گوجرانوالہ',
  okara: 'اوکاڑہ',
  sahiwal: 'ساہیوال',
};

function transliterateWordToUrdu(word: string): string {
  const w = word.toLowerCase();
  if (ROMAN_TO_URDU_WORDS[w]) return ROMAN_TO_URDU_WORDS[w];
  if (!/^[a-z]+$/i.test(w)) return word;
  // Simple phonetic Roman-to-Urdu fallback for custom names
  return w
    .replace(/sh/g, 'ش')
    .replace(/ch/g, 'چ')
    .replace(/kh/g, 'خ')
    .replace(/gh/g, 'غ')
    .replace(/ph/g, 'ف')
    .replace(/th/g, 'تھ')
    .replace(/dh/g, 'دھ')
    .replace(/bh/g, 'بھ')
    .replace(/ee|ea|i$/g, 'ی')
    .replace(/oo|ou/g, 'و')
    .replace(/aa/g, 'ا')
    .replace(/a/g, 'ا')
    .replace(/b/g, 'ب')
    .replace(/c/g, 'ک')
    .replace(/d/g, 'د')
    .replace(/e/g, 'ے')
    .replace(/f/g, 'ف')
    .replace(/g/g, 'گ')
    .replace(/h/g, 'ہ')
    .replace(/i/g, 'ی')
    .replace(/j/g, 'ج')
    .replace(/k/g, 'ک')
    .replace(/l/g, 'ل')
    .replace(/m/g, 'م')
    .replace(/n/g, 'ن')
    .replace(/o/g, 'و')
    .replace(/p/g, 'پ')
    .replace(/q/g, 'ق')
    .replace(/r/g, 'ر')
    .replace(/s/g, 'س')
    .replace(/t/g, 'ت')
    .replace(/u/g, 'و')
    .replace(/v/g, 'و')
    .replace(/w/g, 'و')
    .replace(/x/g, 'کس')
    .replace(/y/g, 'ی')
    .replace(/z/g, 'ز');
}

export function romanToUrduForSlip(text?: string): string {
  const raw = (text || '').trim();
  if (!raw) return '-';
  // Already contains Arabic/Urdu script -> return as-is
  if (/[\u0600-\u06FF]/.test(raw)) return raw;
  const lower = raw.toLowerCase();
  if (ROMAN_TO_URDU_WORDS[lower]) return ROMAN_TO_URDU_WORDS[lower];
  return raw
    .split(/\s+/)
    .map((w) => transliterateWordToUrdu(w))
    .join(' ');
}

function generateUrduMandiTemplateHTML(params: {
  shop: ShopPrintInfo;
  settings: CommissionSettings;
  slipTitle: string;
  slipNumber: string;
  date: string;
  partyLabel: string;
  partyName: string;
  partyPhone?: string;
  jinsName: string;
  gradeName?: string;
  bagCount: number;
  bagType?: 'jute' | 'plastic';
  kaantaKg: number;
  bardanaKg: number;
  mazdooriKg: number;
  kaatKg: number;
  baqayaKg: number;
  saafiMaunds: number;
  saafiKg: number;
  ratePerManText: string;
  totalAmountText: string;
  paidLabel: string;
  paidAmountText: string;
  balanceLabel: string;
  balanceAmountText: string;
  extraRowsHtml?: string;
  vehicleNumber?: string;
  notes?: string;
}): string {
  const { shop, settings } = params;
  const bizTitle = escapeHtml(romanToUrduForSlip(shop.businessName || 'کمیشن شاپ'));
  const ownerTitle = escapeHtml(romanToUrduForSlip(shop.ownerName || shop.businessName || 'مالک'));
  const addr = escapeHtml(shop.address || settings.slipHeader || 'غلہ منڈی');
  const phone = escapeHtml(shop.phone || '');
  const logoSrc = shop.logoUri || settings.slipLogoUri || '';
  const openHrs = escapeHtml(shop.openingHours || '');
  const emailAddr = escapeHtml(shop.email || '');
  const partyUrdu = escapeHtml(romanToUrduForSlip(params.partyName));
  const jinsUrdu = escapeHtml(romanToUrduForSlip(params.jinsName));
  const bagTypeUrdu = params.bagType === 'plastic' ? 'پلاسٹک' : 'جُوٹ';

  return `<!DOCTYPE html>
<html lang="ur" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.slipTitle)} - ${escapeHtml(params.slipNumber)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap');
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      font-family: 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', Tahoma, sans-serif;
      margin: 0;
      padding: 6px 10px;
      background: #F3F4F6;
      color: #111827;
      direction: rtl;
    }
    .pad {
      max-width: 820px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 2px solid #166534;
      border-radius: 10px;
      overflow: hidden;
      position: relative;
      box-shadow: 0 4px 14px rgba(0,0,0,0.08);
    }
    .top-banner {
      position: relative;
      padding: 8px 16px 8px 16px;
      border-bottom: 2.5px solid #15803D;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      background: linear-gradient(135deg, #FFFFFF 55%, #F0FDF4 100%);
      overflow: hidden;
    }
    .corner-art {
      display: flex;
      align-items: center;
      gap: 8px;
      background: linear-gradient(135deg, #84CC16 0%, #16A34A 55%, #14532D 100%);
      padding: 8px 14px 10px 12px;
      border-bottom-right-radius: 44px;
      border-top-left-radius: 8px;
      box-shadow: 0 3px 10px rgba(21,128,61,0.24);
      border: 2px solid #DCFCE7;
    }
    .emblem {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: #FFFFFF;
      border: 2px solid #FEF08A;
      overflow: hidden;
      box-shadow: 0 2px 6px rgba(0,0,0,0.2);
      flex-shrink: 0;
    }
    .emblem img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .biz-block { flex: 1; text-align: right; }
    .biz-name {
      font-size: 20px;
      font-weight: 800;
      color: #B91C1C;
      line-height: 1.35;
      margin: 0;
    }
    .biz-sub {
      font-size: 11.5px;
      font-weight: 700;
      color: #166534;
      line-height: 1.4;
      margin-top: 1px;
    }
    .prop-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      font-size: 11.5px;
      line-height: 1.4;
      margin-top: 2px;
      color: #1F2937;
    }
    .address-pill {
      margin-top: 3px;
      background: #14532D;
      color: #FFFFFF;
      padding: 2px 12px;
      border-radius: 16px;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.4;
      display: inline-block;
    }
    .meta-bar {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px 12px;
      padding: 6px 16px;
      background: #F9FAFB;
      border-bottom: 1.5px solid #D1D5DB;
      font-size: 12px;
      line-height: 1.45;
    }
    .meta-item { display: flex; justify-content: space-between; gap: 6px; border-bottom: 1px dotted #9CA3AF; padding-bottom: 2px; }
    .meta-label { font-weight: 700; color: #374151; }
    .meta-val { font-weight: 800; color: #111827; }
    .watermark {
      position: absolute;
      top: 58%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 150px;
      height: 150px;
      border-radius: 50%;
      overflow: hidden;
      opacity: 0.055;
      pointer-events: none;
      user-select: none;
      border: 2px solid #166534;
    }
    .watermark img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      filter: grayscale(30%);
    }
    .content { padding: 8px 16px 10px 16px; position: relative; z-index: 1; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; line-height: 1.42; }
    th {
      background: #1F2937;
      color: #FFFFFF;
      padding: 5px 10px;
      text-align: right;
      font-weight: 700;
    }
    th.val-col { text-align: left; }
    td {
      border-bottom: 1px solid #E5E7EB;
      padding: 3.5px 10px;
      color: #111827;
    }
    tbody tr:nth-child(even) { background: #FAFAFA; }
    td.val-col {
      text-align: left;
      font-weight: 700;
      font-family: 'Inter', Tahoma, sans-serif;
      direction: ltr;
    }
    tr.highlight td { background: #ECFDF5; font-weight: 800; color: #065F46; }
    .total-strip {
      margin-top: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #FEF2F2;
      border: 2px solid #DC2626;
      border-radius: 8px;
      overflow: hidden;
    }
    .total-badge {
      background: #DC2626;
      color: #FFFFFF;
      padding: 6px 16px;
      font-size: 14px;
      font-weight: 800;
    }
    .total-val {
      padding: 6px 16px;
      font-size: 16px;
      font-weight: 900;
      color: #991B1B;
      font-family: 'Inter', Tahoma, sans-serif;
      direction: ltr;
    }
    .footer-note {
      margin-top: 6px;
      font-size: 10.5px;
      color: #6B7280;
      text-align: center;
      border-top: 1px dashed #D1D5DB;
      padding-top: 4px;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .pad { border: 1.5px solid #166534; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="pad">
    <div class="watermark"><img src="${MANDI_WHEAT_IMG}" alt="" /></div>
    <div class="top-banner">
      <div style="display:flex;align-items:center;gap:12px;flex:1;">
        ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" style="width:52px;height:52px;border-radius:10px;object-fit:cover;border:1.5px solid #166534;background:#fff;" />` : ''}
        <div class="biz-block">
          <h1 class="biz-name">${bizTitle}</h1>
          <div class="biz-sub">${escapeHtml(params.slipTitle)} · کمیشن شاپ / آڑھت</div>
          <div class="prop-row">
            <span><strong>پروپرائٹر:</strong> ${ownerTitle}</span>
            ${phone ? `<span><strong>فون:</strong> <span dir="ltr">${phone}</span></span>` : ''}
            ${openHrs ? `<span><strong>اوقات:</strong> <span dir="ltr">${openHrs}</span></span>` : ''}
          </div>
          <div class="address-pill">${addr}</div>
        </div>
      </div>
      <div class="corner-art" title="Commission Shop">
        <div class="emblem"><img src="${MANDI_WHEAT_IMG}" alt="Wheat" /></div>
        <div class="emblem"><img src="${MANDI_SACKS_IMG}" alt="Mandi" /></div>
        <div class="emblem"><img src="${MANDI_FIELD_IMG}" alt="Farm" /></div>
      </div>
    </div>

    <div class="meta-bar">
      <div class="meta-item"><span class="meta-label">سلپ نمبر:</span><span class="meta-val" dir="ltr">${escapeHtml(params.slipNumber)}</span></div>
      <div class="meta-item"><span class="meta-label">تاریخ:</span><span class="meta-val" dir="ltr">${escapeHtml(params.date)}</span></div>
      <div class="meta-item"><span class="meta-label">${escapeHtml(params.partyLabel)}:</span><span class="meta-val">${partyUrdu}</span></div>
      <div class="meta-item"><span class="meta-label">فون نمبر:</span><span class="meta-val" dir="ltr">${escapeHtml(params.partyPhone || '-')}</span></div>
      ${params.vehicleNumber ? `<div class="meta-item"><span class="meta-label">گاڑی نمبر:</span><span class="meta-val" dir="ltr">${escapeHtml(params.vehicleNumber)}</span></div>` : ''}
    </div>

    <div class="content">
      <table>
        <thead>
          <tr>
            <th>تفصیل مال و وزن</th>
            <th class="val-col">مقدار / رقم</th>
          </tr>
        </thead>
        <tbody>
          <tr><td><strong>جنس مال</strong></td><td class="val-col">${jinsUrdu}${params.gradeName ? ` (${escapeHtml(params.gradeName)})` : ''}</td></tr>
          <tr><td><strong>تعداد بوری</strong></td><td class="val-col">${params.bagCount} (${bagTypeUrdu})</td></tr>
          <tr><td><strong>کانٹا وزن</strong></td><td class="val-col">${params.kaantaKg.toLocaleString('en-PK')} کلو</td></tr>
          <tr><td><strong>باردانہ کاٹ</strong></td><td class="val-col">-${params.bardanaKg.toLocaleString('en-PK')} کلو</td></tr>
          <tr><td><strong>مزدوری</strong></td><td class="val-col">-${params.mazdooriKg.toLocaleString('en-PK')} کلو</td></tr>
          <tr><td><strong>کاٹ</strong></td><td class="val-col">-${params.kaatKg.toLocaleString('en-PK')} کلو</td></tr>
          <tr class="highlight"><td><strong>بقایا وزن</strong></td><td class="val-col">${params.baqayaKg.toLocaleString('en-PK')} کلو</td></tr>
          <tr class="highlight"><td><strong>صافی وزن</strong></td><td class="val-col">${params.saafiMaunds} من ${params.saafiKg} کلو</td></tr>
          <tr><td><strong>ریٹ (فی من)</strong></td><td class="val-col">${escapeHtml(params.ratePerManText)}</td></tr>
          <tr><td><strong>کل رقم</strong></td><td class="val-col">${escapeHtml(params.totalAmountText)}</td></tr>
          ${params.extraRowsHtml || ''}
          <tr><td><strong>${escapeHtml(params.paidLabel)}</strong></td><td class="val-col">${escapeHtml(params.paidAmountText)}</td></tr>
        </tbody>
      </table>

      <div class="total-strip">
        <div class="total-badge">${escapeHtml(params.balanceLabel)}</div>
        <div class="total-val">${escapeHtml(params.balanceAmountText)}</div>
      </div>

      ${params.notes ? `<div class="footer-note">${escapeHtml(params.notes)}</div>` : ''}
      <div class="footer-note">
        ${emailAddr ? `ای میل: <span dir="ltr">${emailAddr}</span> · ` : ''}${escapeHtml(settings.slipFooter || 'شکریہ — تیار کردہ ویپار')}
      </div>
    </div>
  </div>
</body>
</html>`;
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
  const buyerCharges = charges.filter((c) => c.payer === 'buyer' && c.amountPaisa > 0);
  const maundKg = sale.maundKgSnapshot || 40;
  const saafiMaunds = Math.floor(sale.weightGrams / (maundKg * 1000));
  const saafiKg = Number(((sale.weightGrams % (maundKg * 1000)) / 1000).toFixed(2));
  const extraRows = buyerCharges
    .map(
      (c) =>
        `<tr><td><strong>${escapeHtml(c.nameUr || c.name)}</strong></td><td class="val-col">+${formatPaisa(c.amountPaisa)}</td></tr>`
    )
    .join('');

  return generateUrduMandiTemplateHTML({
    shop,
    settings,
    slipTitle: 'فروخت پرچی',
    slipNumber: sale.hawalaNumber || sale.slipNumber,
    date: sale.saleDate,
    partyLabel: 'نام خریدار',
    partyName: sale.buyerName,
    partyPhone: sale.buyerPhone,
    jinsName: sale.productName,
    gradeName: sale.gradeName,
    bagCount: sale.bagCount || 0,
    bagType: sale.bagType === 'plastic' ? 'plastic' : 'jute',
    kaantaKg: (sale.kaantaGrams || sale.weightGrams) / 1000,
    bardanaKg: (sale.bardanaGrams || 0) / 1000,
    mazdooriKg: (sale.mazdooriGrams || 0) / 1000,
    kaatKg: (sale.kaatGrams || 0) / 1000,
    baqayaKg: sale.weightGrams / 1000,
    saafiMaunds,
    saafiKg,
    ratePerManText: formatPaisa(sale.ratePaisa),
    totalAmountText: formatPaisa(sale.buyerTotalPaisa),
    paidLabel: 'وصول شدہ رقم',
    paidAmountText: formatPaisa(sale.paidAmountPaisa),
    balanceLabel: 'ٹوٹل بقایا (لینا)',
    balanceAmountText: formatPaisa(sale.balancePaisa),
    extraRowsHtml: extraRows,
    notes: sale.notes,
  });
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
  payment: CommissionPayment,
  party?: CommissionParty,
  entries: CommissionLedgerEntry[] = []
): string {
  const dirLabel =
    payment.direction === 'received'
      ? 'نقد وصولی (Received)'
      : payment.direction === 'advance_peshgi'
        ? 'پیشگی / ایڈوانس (Peshgi)'
        : 'نقد ادائیگی (Paid)';
  const bizTitle = escapeHtml(shop.businessName || 'کمیشن شاپ');
  const ownerTitle = escapeHtml(romanToUrduForSlip(shop.ownerName || shop.businessName || 'مالک'));
  const addr = escapeHtml(shop.address || settings.slipHeader || 'غلہ منڈی');
  const phone = escapeHtml(shop.phone || '');
  const partyUrdu = escapeHtml(romanToUrduForSlip(payment.partyName));
  const methodUrdu =
    payment.paymentMethod === 'cash'
      ? 'نقد (Cash)'
      : payment.paymentMethod === 'bank'
        ? 'بینک (Bank)'
        : payment.paymentMethod === 'cheque'
          ? 'چیک (Cheque)'
          : 'ایزی پیسہ / جاز کیش';

  return `<!DOCTYPE html>
<html lang="ur" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(dirLabel)} - ${escapeHtml(payment.slipNumber)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap');
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', Tahoma, sans-serif; margin: 0; padding: 18px; background: #F3F4F6; color: #111827; direction: rtl; }
    .pad { max-width: 720px; margin: 0 auto; background: #FFFFFF; border: 2px solid #166534; border-radius: 10px; overflow: hidden; position: relative; box-shadow: 0 6px 20px rgba(0,0,0,0.08); }
    .top-banner { padding: 18px 22px 16px 22px; border-bottom: 3px solid #15803D; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; background: linear-gradient(135deg, #FFFFFF 55%, #F0FDF4 100%); overflow: hidden; }
    .corner-art { display: flex; align-items: center; gap: 10px; background: linear-gradient(135deg, #84CC16 0%, #16A34A 55%, #14532D 100%); padding: 12px 18px 16px 16px; border-bottom-right-radius: 60px; border-top-left-radius: 10px; box-shadow: 0 4px 14px rgba(21,128,61,0.28); border: 2px solid #DCFCE7; }
    .emblem { width: 52px; height: 52px; border-radius: 50%; background: #FFFFFF; border: 2.5px solid #FEF08A; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.22); flex-shrink: 0; }
    .emblem img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .biz-block { flex: 1; text-align: right; }
    .biz-name { font-size: 26px; font-weight: 800; color: #B91C1C; line-height: 1.65; margin: 0; }
    .biz-sub { font-size: 13.5px; font-weight: 700; color: #166534; line-height: 1.7; margin-top: 2px; }
    .prop-row { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12.5px; line-height: 1.7; margin-top: 4px; color: #1F2937; }
    .address-pill { margin-top: 8px; background: #14532D; color: #FFFFFF; padding: 5px 16px; border-radius: 20px; font-size: 12px; font-weight: 700; line-height: 1.6; display: inline-block; }
    .meta-bar { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 20px; padding: 12px 22px; background: #F9FAFB; border-bottom: 1.5px solid #D1D5DB; font-size: 13.5px; line-height: 1.7; }
    .meta-item { display: flex; justify-content: space-between; border-bottom: 1px dotted #9CA3AF; padding-bottom: 3px; }
    .meta-label { font-weight: 700; color: #374151; }
    .meta-val { font-weight: 800; color: #111827; }
    .content { padding: 16px 22px 20px 22px; }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; line-height: 1.75; }
    th { background: #1F2937; color: #FFFFFF; padding: 8px 12px; text-align: right; }
    th.val-col { text-align: left; }
    td { border-bottom: 1px solid #D1D5DB; padding: 8px 12px; }
    td.val-col { text-align: left; font-weight: 700; direction: ltr; }
    .total-strip { margin-top: 14px; display: flex; justify-content: space-between; align-items: center; background: #ECFDF5; border: 2px solid #166534; border-radius: 8px; overflow: hidden; }
    .total-badge { background: #166534; color: #FFFFFF; padding: 10px 20px; font-size: 15px; font-weight: 800; }
    .total-val { padding: 10px 20px; font-size: 19px; font-weight: 900; color: #14532D; direction: ltr; }
    .rem-strip { margin-top: 10px; display: flex; justify-content: space-between; align-items: center; background: ${party && party.balancePaisa < 0 ? '#FEF2F2' : '#F0FDF4'}; border: 2px solid ${party && party.balancePaisa < 0 ? '#DC2626' : '#15803D'}; border-radius: 8px; overflow: hidden; }
    .rem-badge { background: ${party && party.balancePaisa < 0 ? '#DC2626' : '#15803D'}; color: #FFFFFF; padding: 8px 18px; font-size: 14px; font-weight: 800; }
    .rem-val { padding: 8px 18px; font-size: 17px; font-weight: 900; color: ${party && party.balancePaisa < 0 ? '#991B1B' : '#14532D'}; direction: ltr; }
    .stmt-title { margin-top: 16px; margin-bottom: 6px; font-size: 14px; font-weight: 800; color: #14532D; }
    .footer-note { margin-top: 12px; font-size: 11.5px; color: #6B7280; text-align: center; border-top: 1px dashed #D1D5DB; padding-top: 8px; }
    @media print { body { background: #FFFFFF; padding: 0; } .pad { border: 1.5px solid #166534; box-shadow: none; } }
  </style>
</head>
<body>
  <div class="pad">
    <div class="top-banner">
      <div class="biz-block">
        <h1 class="biz-name">${bizTitle}</h1>
        <div class="biz-sub">${escapeHtml(dirLabel)} · کمیشن شاپ / آڑھت</div>
        <div class="prop-row">
          <span><strong>پروپرائٹر:</strong> ${ownerTitle}</span>
          ${phone ? `<span><strong>فون:</strong> <span dir="ltr">${phone}</span></span>` : ''}
        </div>
        <div class="address-pill">${addr}</div>
      </div>
      <div class="corner-art">
        <div class="emblem"><img src="${MANDI_WHEAT_IMG}" alt="Wheat" /></div>
        <div class="emblem"><img src="${MANDI_SACKS_IMG}" alt="Mandi" /></div>
        <div class="emblem"><img src="${MANDI_FIELD_IMG}" alt="Farm" /></div>
      </div>
    </div>
    <div class="meta-bar">
      <div class="meta-item"><span class="meta-label">سلپ نمبر:</span><span class="meta-val" dir="ltr">${escapeHtml(payment.slipNumber)}</span></div>
      <div class="meta-item"><span class="meta-label">تاریخ:</span><span class="meta-val" dir="ltr">${escapeHtml(payment.paymentDate)}</span></div>
      <div class="meta-item"><span class="meta-label">نام پارٹی:</span><span class="meta-val">${partyUrdu}</span></div>
      <div class="meta-item"><span class="meta-label">طریقہ ادائیگی:</span><span class="meta-val">${escapeHtml(methodUrdu)}</span></div>
    </div>
    <div class="content">
      <table>
        <thead><tr><th>تفصیل</th><th class="val-col">رقم / معلومات</th></tr></thead>
        <tbody>
          <tr><td>قسم ادائیگی</td><td class="val-col">${escapeHtml(dirLabel)}</td></tr>
          ${payment.notes ? `<tr><td>نوٹ / تفصیل</td><td class="val-col">${escapeHtml(payment.notes)}</td></tr>` : ''}
        </tbody>
      </table>
      <div class="total-strip">
        <div class="total-badge">${escapeHtml(dirLabel)}</div>
        <div class="total-val">${formatPaisa(payment.amountPaisa)}</div>
      </div>
      ${party ? `
      <div class="rem-strip">
        <div class="rem-badge">موجودہ باقی کھاتہ</div>
        <div class="rem-val">${formatPaisa(Math.abs(party.balancePaisa))} (${party.balancePaisa > 0 ? 'لینا' : party.balancePaisa < 0 ? 'دینا' : 'صاف'})</div>
      </div>` : ''}
      ${entries.length > 0 ? `
      <div class="stmt-title">کھاتہ اسٹیٹمنٹ (حالیہ تفصیل)</div>
      <table>
        <thead>
          <tr>
            <th>تاریخ</th>
            <th>تفصیل</th>
            <th class="val-col">نام (بل/دیے)</th>
            <th class="val-col">جمع (وصول)</th>
            <th class="val-col">بقایا</th>
          </tr>
        </thead>
        <tbody>
          ${entries.slice(-8).map((e) => `
            <tr>
              <td dir="ltr">${escapeHtml(e.entryDate)}</td>
              <td>${escapeHtml(e.productName ? romanToUrduForSlip(e.productName) : e.description)}</td>
              <td class="val-col" style="color:#B91C1C;">${e.debitPaisa > 0 ? formatPaisa(e.debitPaisa) : '-'}</td>
              <td class="val-col" style="color:#15803D;">${e.creditPaisa > 0 ? formatPaisa(e.creditPaisa) : '-'}</td>
              <td class="val-col">${formatPaisa(Math.abs(e.runningBalancePaisa))} ${e.runningBalancePaisa > 0 ? 'لینا' : e.runningBalancePaisa < 0 ? 'دینا' : ''}</td>
            </tr>`).join('')}
        </tbody>
      </table>` : ''}
      ${settings.slipFooter ? `<div class="footer-note">${escapeHtml(settings.slipFooter)}</div>` : ''}
    </div>
  </div>
</body>
</html>`;
}

export function generateKhataStatementHTML(
  shop: ShopPrintInfo,
  settings: CommissionSettings,
  party: CommissionParty,
  entries: CommissionLedgerEntry[],
  _forceUrdu = true
): string {
  const bizTitle = escapeHtml(shop.businessName || 'کمیشن شاپ');
  const ownerTitle = escapeHtml(romanToUrduForSlip(shop.ownerName || shop.businessName || 'مالک'));
  const addr = escapeHtml(shop.address || settings.slipHeader || 'غلہ منڈی');
  const phone = escapeHtml(shop.phone || '');
  const partyUrdu = escapeHtml(romanToUrduForSlip(party.name));
  const todayStr = new Date().toISOString().split('T')[0];

  let totalDebit = 0;
  let totalCredit = 0;
  for (const e of entries) {
    totalDebit += e.debitPaisa || 0;
    totalCredit += e.creditPaisa || 0;
  }

  const isLena = party.balancePaisa > 0;
  const isDena = party.balancePaisa < 0;
  const balLabel = isLena
    ? `${formatPaisa(party.balancePaisa)} (لینا / پیشگی)`
    : isDena
      ? `${formatPaisa(Math.abs(party.balancePaisa))} (دینا)`
      : '0 روپے (کھاتہ صاف)';

  const rows = entries
    .map((e) => {
      const rBal =
        e.runningBalancePaisa > 0
          ? `${formatPaisa(e.runningBalancePaisa)} لینا`
          : e.runningBalancePaisa < 0
            ? `${formatPaisa(Math.abs(e.runningBalancePaisa))} دینا`
            : '0';
      const itemInfo = e.productName
        ? `${romanToUrduForSlip(e.productName)} (${e.gradeName})${e.weightGrams > 0 ? ' · ' + formatWeight(e.weightGrams, e.maundKgSnapshot || settings.maundKg, 'ur') : ''}`
        : '-';
      return `
        <tr>
          <td dir="ltr">${escapeHtml(e.entryDate)}</td>
          <td dir="ltr">${escapeHtml(e.entryNumber)}</td>
          <td>${escapeHtml(e.description)}</td>
          <td>${escapeHtml(itemInfo)}</td>
          <td class="num" style="color:#B91C1C;">${e.debitPaisa > 0 ? formatPaisa(e.debitPaisa) : '-'}</td>
          <td class="num" style="color:#15803D;">${e.creditPaisa > 0 ? formatPaisa(e.creditPaisa) : '-'}</td>
          <td class="num"><strong>${escapeHtml(rBal)}</strong></td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="ur" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>کھاتہ پرچی - ${escapeHtml(party.name)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap');
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      font-family: 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', Tahoma, sans-serif;
      margin: 0;
      padding: 18px;
      background: #F3F4F6;
      color: #111827;
      direction: rtl;
    }
    .pad {
      max-width: 820px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 2px solid #166534;
      border-radius: 10px;
      overflow: hidden;
      position: relative;
      box-shadow: 0 6px 20px rgba(0,0,0,0.08);
    }
    .watermark {
      position: absolute;
      top: 58%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 200px;
      height: 200px;
      border-radius: 50%;
      overflow: hidden;
      opacity: 0.055;
      pointer-events: none;
      border: 3px solid #166534;
    }
    .watermark img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      filter: grayscale(30%);
    }
    .top-banner {
      padding: 18px 22px 16px 22px;
      border-bottom: 3px solid #15803D;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      background: linear-gradient(135deg, #FFFFFF 55%, #F0FDF4 100%);
      overflow: hidden;
    }
    .corner-art {
      display: flex;
      align-items: center;
      gap: 10px;
      background: linear-gradient(135deg, #84CC16 0%, #16A34A 55%, #14532D 100%);
      padding: 12px 18px 16px 16px;
      border-bottom-right-radius: 60px;
      border-top-left-radius: 10px;
      box-shadow: 0 4px 14px rgba(21,128,61,0.28);
      border: 2px solid #DCFCE7;
    }
    .emblem {
      width: 54px;
      height: 54px;
      border-radius: 50%;
      background: #FFFFFF;
      border: 2.5px solid #FEF08A;
      overflow: hidden;
      box-shadow: 0 2px 8px rgba(0,0,0,0.22);
      flex-shrink: 0;
    }
    .emblem img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .biz-block { flex: 1; text-align: right; }
    .biz-name { font-size: 27px; font-weight: 800; color: #B91C1C; line-height: 1.65; margin: 0; }
    .biz-sub { font-size: 13.5px; font-weight: 700; color: #166534; line-height: 1.7; margin-top: 2px; }
    .prop-row { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12.5px; line-height: 1.7; margin-top: 4px; color: #1F2937; }
    .address-pill { margin-top: 8px; background: #14532D; color: #FFFFFF; padding: 5px 16px; border-radius: 20px; font-size: 12px; font-weight: 700; line-height: 1.6; display: inline-block; }
    .meta-bar {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px 20px;
      padding: 12px 22px;
      background: #F9FAFB;
      border-bottom: 1.5px solid #D1D5DB;
      font-size: 13.5px;
      line-height: 1.7;
    }
    .meta-item { display: flex; justify-content: space-between; border-bottom: 1px dotted #9CA3AF; padding-bottom: 3px; }
    .meta-label { font-weight: 700; color: #374151; }
    .meta-val { font-weight: 800; color: #111827; }
    .content { padding: 16px 22px 20px 22px; position: relative; z-index: 1; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; line-height: 1.75; }
    th { background: #1F2937; color: #FFFFFF; padding: 9px 10px; text-align: right; font-weight: 700; }
    th.num { text-align: left; }
    td { border-bottom: 1px solid #E5E7EB; padding: 8px 10px; color: #111827; }
    tbody tr:nth-child(even) { background: #FAFAFA; }
    td.num { text-align: left; font-weight: 700; direction: ltr; font-family: 'Inter', Tahoma, sans-serif; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
      margin-top: 14px;
    }
    .sum-box {
      background: #F9FAFB;
      border: 1px solid #D1D5DB;
      border-radius: 8px;
      padding: 8px 14px;
      display: flex;
      justify-content: space-between;
      font-size: 13px;
      font-weight: 700;
    }
    .total-strip {
      margin-top: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: ${isLena ? '#ECFDF5' : '#FEF2F2'};
      border: 2px solid ${isLena ? '#166534' : '#DC2626'};
      border-radius: 8px;
      overflow: hidden;
    }
    .total-badge {
      background: ${isLena ? '#166534' : '#DC2626'};
      color: #FFFFFF;
      padding: 10px 20px;
      font-size: 16px;
      font-weight: 800;
    }
    .total-val {
      padding: 10px 20px;
      font-size: 18px;
      font-weight: 900;
      color: ${isLena ? '#14532D' : '#991B1B'};
      direction: ltr;
      font-family: 'Inter', Tahoma, sans-serif;
    }
    .footer-note { margin-top: 12px; font-size: 11.5px; color: #6B7280; text-align: center; border-top: 1px dashed #D1D5DB; padding-top: 8px; }
    @media print { body { background: #FFFFFF; padding: 0; } .pad { border: 1.5px solid #166534; box-shadow: none; } }
  </style>
</head>
<body>
  <div class="pad">
    <div class="watermark"><img src="${MANDI_WHEAT_IMG}" alt="" /></div>
    <div class="top-banner">
      <div class="biz-block">
        <h1 class="biz-name">${bizTitle}</h1>
        <div class="biz-sub">کھاتہ پرچی / اسٹیٹمنٹ · کمیشن شاپ / آڑھت</div>
        <div class="prop-row">
          <span><strong>پروپرائٹر:</strong> ${ownerTitle}</span>
          ${phone ? `<span><strong>فون:</strong> <span dir="ltr">${phone}</span></span>` : ''}
        </div>
        <div class="address-pill">${addr}</div>
      </div>
      <div class="corner-art">
        <div class="emblem"><img src="${MANDI_WHEAT_IMG}" alt="Wheat" /></div>
        <div class="emblem"><img src="${MANDI_SACKS_IMG}" alt="Mandi" /></div>
        <div class="emblem"><img src="${MANDI_FIELD_IMG}" alt="Farm" /></div>
      </div>
    </div>

    <div class="meta-bar">
      <div class="meta-item"><span class="meta-label">نام پارٹی:</span><span class="meta-val">${partyUrdu}</span></div>
      <div class="meta-item"><span class="meta-label">اکاؤنٹ نمبر:</span><span class="meta-val" dir="ltr">${escapeHtml(party.accountNumber)}</span></div>
      <div class="meta-item"><span class="meta-label">فون نمبر:</span><span class="meta-val" dir="ltr">${escapeHtml(party.phone || '-')}</span></div>
      <div class="meta-item"><span class="meta-label">تاریخ پرنٹ:</span><span class="meta-val" dir="ltr">${todayStr}</span></div>
    </div>

    <div class="content">
      <table>
        <thead>
          <tr>
            <th>تاریخ</th>
            <th>نمبر</th>
            <th>تفصیل</th>
            <th>جنس / وزن</th>
            <th class="num">نام (دیے)</th>
            <th class="num">جمع (وصول)</th>
            <th class="num">بقایا</th>
          </tr>
        </thead>
        <tbody>${rows || `<tr><td colspan="7" style="text-align:center;">کوئی اندراج نہیں</td></tr>`}</tbody>
      </table>

      <div class="summary-grid">
        <div class="sum-box"><span>کل نام (دیے گئے پیسے):</span><span dir="ltr" style="color:#B91C1C;">${formatPaisa(totalDebit)}</span></div>
        <div class="sum-box"><span>کل جمع (مال / وصولی):</span><span dir="ltr" style="color:#15803D;">${formatPaisa(totalCredit)}</span></div>
      </div>

      <div class="total-strip">
        <div class="total-badge">موجودہ صافی بیلنس</div>
        <div class="total-val">${escapeHtml(balLabel)}</div>
      </div>

      ${settings.slipFooter ? `<div class="footer-note">${escapeHtml(settings.slipFooter)}</div>` : ''}
    </div>
  </div>
</body>
</html>`;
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
    const printBar = `
      <style>@media print { .no-print-bar { display: none !important; } }</style>
      <div class="no-print-bar" style="max-width:760px;margin:0 auto 12px auto;display:flex;justify-content:flex-end;gap:8px;">
        <button onclick="window.print()" style="background:#15803D;color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;">
          🖨️ پرنٹ کریں / Print
        </button>
      </div>`;
    const printableHtml = html.includes('<body>')
      ? html.replace('<body>', `<body>${printBar}`)
      : `${printBar}${html}`;

    const win = window.open('', '_blank', 'width=920,height=740');
    if (win) {
      win.document.open();
      win.document.write(printableHtml);
      win.document.close();
      win.focus();
      const triggerPrint = () => {
        try {
          win.focus();
          win.print();
        } catch {}
      };
      if ((win.document as any).fonts?.ready) {
        Promise.race([
          (win.document as any).fonts.ready,
          new Promise((r) => setTimeout(r, 700)),
        ]).then(() => setTimeout(triggerPrint, 150));
      } else {
        setTimeout(triggerPrint, 500);
      }
      return;
    }

    // Fallback when browser blocks popups: print via hidden iframe
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const idoc = iframe.contentWindow?.document;
    if (idoc) {
      idoc.open();
      idoc.write(html);
      idoc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => {
            if (iframe.parentNode) document.body.removeChild(iframe);
          }, 1500);
        }
      }, 500);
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
  const maundKg = settings.maundKg || 40;
  const saafiMaunds = Math.floor(data.netGrams / (maundKg * 1000));
  const saafiKg = Number(((data.netGrams % (maundKg * 1000)) / 1000).toFixed(2));

  return generateUrduMandiTemplateHTML({
    shop,
    settings,
    slipTitle: 'خریداری / اسٹاک پرچی',
    slipNumber: data.slipNumber,
    date: data.lotDate,
    partyLabel: 'نام زمیندار',
    partyName: data.supplierName || 'ذاتی اسٹاک',
    partyPhone: data.supplierPhone,
    jinsName: data.productName,
    gradeName: data.gradeName,
    bagCount: data.bagCount || 0,
    bagType: data.bagType,
    kaantaKg: data.kaantaGrams / 1000,
    bardanaKg: data.bardanaGrams / 1000,
    mazdooriKg: data.mazdooriGrams / 1000,
    kaatKg: data.kaatGrams / 1000,
    baqayaKg: data.netGrams / 1000,
    saafiMaunds,
    saafiKg,
    ratePerManText: formatPaisa(data.ratePaisa),
    totalAmountText: formatPaisa(data.totalAmountPaisa),
    paidLabel: 'ابھی ادا شدہ رقم',
    paidAmountText: formatPaisa(data.paidNowPaisa),
    balanceLabel: 'ٹوٹل بقایا (دینا)',
    balanceAmountText: formatPaisa(Math.max(0, data.remainingDenaPaisa)),
    vehicleNumber: data.vehicleNumber,
    notes: data.notes,
  });
}

export function generatePosUrduMandiSlipHTML(
  shop: ShopPrintInfo,
  invoice: {
    id: string;
    createdAt: string;
    customerName?: string;
    customerPhone?: string;
    total: number;
    paymentMethod?: string;
    mandiDetails?: {
      serialNumber?: string;
      bags?: number;
      bagType?: 'jute' | 'plastic';
      kaantaKg?: number;
      bardanaKg?: number;
      mazdooriKg?: number;
      kaatKg?: number;
      baqayaKg?: number;
      saafiStr?: string;
      paidNow?: number;
      remainingToKhata?: number;
    };
  },
  items: Array<{ productName: string; price: number; quantity: number; total: number }>
): string {
  const m = invoice.mandiDetails || {};
  const d = new Date(invoice.createdAt);
  const dateStr = isNaN(d.getTime()) ? invoice.createdAt.split('T')[0] : d.toISOString().split('T')[0];
  const jinsSummary = items.map((it) => it.productName).join('، ') || 'مال';
  const avgRate = items[0]?.price || 0;
  const baqayaKg = m.baqayaKg ?? 0;
  const saafiMaunds = Math.floor(baqayaKg / 40);
  const saafiKg = Number((baqayaKg % 40).toFixed(2));
  const isCredit = invoice.paymentMethod === 'credit';
  const paidNum = m.paidNow !== undefined ? m.paidNow : isCredit ? 0 : invoice.total;
  const remNum = m.remainingToKhata !== undefined ? m.remainingToKhata : Math.max(0, invoice.total - paidNum);

  const dummySettings = {
    businessId: '',
    maundKg: 40,
    language: 'ur' as const,
    slipHeader: '',
    slipFooter: 'شکریہ — تیار کردہ ویپار',
    slipLogoUri: '',
    stockInPrefix: 'IN-',
    salePrefix: 'SL-',
    paymentPrefix: 'PM-',
    settlementPrefix: 'ST-',
    nextStockInNumber: 1,
    nextSaleNumber: 1,
    nextPaymentNumber: 1,
    nextSettlementNumber: 1,
    bardanaGramsPerBag: 2250,
    plasticBardanaGramsPerBag: 1250,
    mazdooriGramsPerBag: 500,
    nextHawalaNumber: 1,
    roundingRule: 'half_up_paisa' as const,
    lastUpdated: '',
  };

  return generateUrduMandiTemplateHTML({
    shop,
    settings: dummySettings,
    slipTitle: 'فروخت پرچی',
    slipNumber: m.serialNumber || invoice.id.replace(/^inv_/i, '').toUpperCase(),
    date: dateStr,
    partyLabel: 'نام کسٹمر',
    partyName: invoice.customerName || 'کیش کسٹمر',
    partyPhone: invoice.customerPhone,
    jinsName: jinsSummary,
    bagCount: m.bags || 0,
    bagType: m.bagType || 'jute',
    kaantaKg: m.kaantaKg || 0,
    bardanaKg: m.bardanaKg || 0,
    mazdooriKg: m.mazdooriKg || 0,
    kaatKg: m.kaatKg || 0,
    baqayaKg,
    saafiMaunds,
    saafiKg,
    ratePerManText: `Rs ${Math.round(avgRate).toLocaleString('en-PK')}`,
    totalAmountText: `Rs ${Math.round(invoice.total).toLocaleString('en-PK')}`,
    paidLabel: 'وصول شدہ رقم',
    paidAmountText: `Rs ${Math.round(paidNum).toLocaleString('en-PK')}`,
    balanceLabel: isCredit ? 'ٹوٹل بقایا (لینا / کھاتہ)' : 'ٹوٹل بل',
    balanceAmountText: `Rs ${Math.round(isCredit ? remNum : invoice.total).toLocaleString('en-PK')}`,
  });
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
