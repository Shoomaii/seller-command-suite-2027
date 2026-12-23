/**
 * Deterministic 2027 seller profit and fee engine.
 * Fee tables are US estimates. A Platform Fee column, or an imported marketplace report, replaces them.
 * Uses integer-cent arithmetic throughout to prevent floating-point drift in P&L reconciliation.
 */

export const CHANNELS = {
  shopify_basic: {
    id: 'shopify_basic',
    label: 'Shopify (Basic — 2.9% + $0.30)',
    pctRate: 0.029,
    fixedCents: 30,
    listingCents: 0,
    feeAppliesToShipping: true,
  },
  shopify_grow: {
    id: 'shopify_grow',
    label: 'Shopify (Grow — 2.7% + $0.30)',
    pctRate: 0.027,
    fixedCents: 30,
    listingCents: 0,
    feeAppliesToShipping: true,
  },
  etsy: {
    id: 'etsy',
    label: 'Etsy (6.5% tx + 3% + $0.25 pay + $0.20 listing)',
    pctRate: 0.095,
    fixedCents: 25,
    listingCents: 20,
    feeAppliesToShipping: true,
  },
  etsy_offsite_15: {
    id: 'etsy_offsite_15',
    label: 'Etsy + Offsite Ads (12% or 15%, cap $100)',
    pctRate: 0.245,
    fixedCents: 25,
    listingCents: 20,
    feeAppliesToShipping: true,
  },
  ebay: {
    id: 'ebay',
    label: 'eBay (13.6% FVF + $0.40; $0.30 if order ≤ $10)',
    pctRate: 0.136,
    fixedCents: 40,
    listingCents: 0,
    feeAppliesToShipping: true,
  },
  amazon_fbm: {
    id: 'amazon_fbm',
    label: 'Amazon FBM (15% referral, $0.30 min)',
    pctRate: 0.15,
    fixedCents: 0,
    listingCents: 0,
    feeAppliesToShipping: true,
  },
  whatnot: {
    id: 'whatnot',
    label: 'Whatnot (8% of item + 2.9% + $0.30 of order)',
    pctRate: 0.109,
    fixedCents: 30,
    listingCents: 0,
    feeAppliesToShipping: true,
  },
  poshmark: {
    id: 'poshmark',
    label: 'Poshmark ($2.95 under $15 / 20% at $15+)',
    pctRate: 0.20,
    fixedCents: 0,
    listingCents: 0,
    feeAppliesToShipping: false,
    poshmarkRule: true,
  },
  stripe_direct: {
    id: 'stripe_direct',
    label: 'Direct / Stripe / PayPal (2.9% + $0.30)',
    pctRate: 0.029,
    fixedCents: 30,
    listingCents: 0,
    feeAppliesToShipping: true,
  },
};

/** Like toCents, but returns NaN (instead of 0) for a non-empty value that isn't a number. */
export function parseMoneyCents(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return NaN;
    return Math.round(val * 100);
  }
  // Currency codes and symbols are labels, not part of the amount: "USD 12.00", "12.00 CAD", "US$12", "C$12".
  let cleaned = String(val).trim()
    .replace(/^\((.*)\)$/, '-$1')
    .replace(/\u2212/g, '-')
    .replace(/^([+-]?)\s*(?:[A-Z]{3}|[A-Z]{1,2}\$)\s*(?=[\d.,(+-]|\$)/, '$1')
    .replace(/(?<=[\d.)])\s*[A-Z]{3}$/, '')
    .replace(/[$€£¥\s\u00a0]/g, '');
  if (/^-?\(.*\)$/.test(cleaned)) cleaned = '-' + cleaned.replace(/^-?\((.*)\)$/, '$1');
  if (!cleaned) return 0;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    if (/^-?\d+,\d{1,2}$/.test(cleaned)) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) : NaN;
}

/** Undo the apostrophe that the accountant CSV puts before a value starting with = + - or @. */
export function unguardCell(value) {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

export function toCents(val) {
  const cents = parseMoneyCents(val);
  return Number.isFinite(cents) ? cents : 0;
}

export function formatMoney(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const DIRECT_CHANNEL_NAMES = new Set(['', 'stripe', 'paypal', 'direct', 'website', 'own_site', 'square', 'cash', 'venmo', 'in_person']);

/** True when a channel name maps to a known fee table rather than silently falling back to Direct / Stripe. */
export function isKnownChannel(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return normalizeChannel(raw) !== 'stripe_direct' || DIRECT_CHANNEL_NAMES.has(s) || s.includes('stripe') || s.includes('paypal');
}

/** The seller's own name for a platform with no fee table (Mercari, Depop, a craft fair), or '' for a known one. */
export function otherPlatformName(raw) {
  const name = String(raw ?? '').trim();
  return name && !isKnownChannel(name) ? name : '';
}

export function normalizeChannel(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (Object.hasOwn(CHANNELS, s)) return s;
  if (s.includes('etsy') && s.includes('offsite')) return 'etsy_offsite_15';
  if (s.includes('etsy')) return 'etsy';
  if (s.includes('ebay')) return 'ebay';
  if (s.includes('amazon')) return 'amazon_fbm';
  if (s.includes('whatnot')) return 'whatnot';
  if (s.includes('posh')) return 'poshmark';
  if (s.includes('shopify') && s.includes('grow')) return 'shopify_grow';
  if (s.includes('shopify')) return 'shopify_basic';
  return 'stripe_direct';
}

function isValidYmd(year, month, day) {
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function extractMonthKey(dateRaw) {
  const s = String(dateRaw || '').trim();
  if (!s) return 'Undated';
  const isoFull = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(s);
  if (isoFull) {
    const [, y, m, d] = isoFull;
    return isValidYmd(Number(y), Number(m), Number(d)) ? `${y}-${m}` : 'Undated';
  }
  const isoMonth = /^(\d{4})-(\d{2})$/.exec(s);
  if (isoMonth) {
    const y = Number(isoMonth[1]);
    const m = Number(isoMonth[2]);
    return (y >= 1970 && y <= 2100 && m >= 1 && m <= 12) ? `${isoMonth[1]}-${isoMonth[2]}` : 'Undated';
  }
  const usFull = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s.*)?$/.exec(s);
  if (usFull) {
    const m = Number(usFull[1]);
    const d = Number(usFull[2]);
    const y = Number(usFull[3]);
    return isValidYmd(y, m, d) ? `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}` : 'Undated';
  }
  return 'Undated';
}

/** US Whatnot commission by tier and category, in effect 2026-09-21. Processing is separate (2.9% + $0.30). */
export const WHATNOT_US_RATES = {
  standard: { sports: 0.08, tcg: 0.08, fashion: 0.08, collectibles: 0.08, coins: 0.04, other: 0.08 },
  tier1: { sports: 0.0775, tcg: 0.0775, fashion: 0.07, collectibles: 0.0725, coins: 0.039, other: 0.07 },
  tier2: { sports: 0.075, tcg: 0.075, fashion: 0.065, collectibles: 0.065, coins: 0.038, other: 0.065 },
  tier3: { sports: 0.0725, tcg: 0.0725, fashion: 0.055, collectibles: 0.06, coins: 0.037, other: 0.055 },
  tier4: { sports: 0.07, tcg: 0.07, fashion: 0.05, collectibles: 0.05, coins: 0.036, other: 0.04 },
  tier5: { sports: 0.0675, tcg: 0.0675, fashion: 0.045, collectibles: 0.05, coins: 0.0355, other: 0.04 },
  tier6: { sports: 0.065, tcg: 0.065, fashion: 0.045, collectibles: 0.05, coins: 0.035, other: 0.04 },
};

export const WHATNOT_TIER_LABELS = [
  ['standard', 'Standard ($0–$14,999 / 4 weeks)'],
  ['tier1', 'Tier 1 ($15,000–$34,999)'],
  ['tier2', 'Tier 2 ($35,000–$49,999)'],
  ['tier3', 'Tier 3 ($50,000–$99,999)'],
  ['tier4', 'Tier 4 ($100,000–$249,999)'],
  ['tier5', 'Tier 5 ($250,000–$499,999)'],
  ['tier6', 'Tier 6 ($500,000+)'],
];

export const WHATNOT_CATEGORY_LABELS = [
  ['other', 'Other (default 8%)'],
  ['sports', 'Sports'],
  ['tcg', 'TCG'],
  ['fashion', 'Fashion'],
  ['collectibles', 'Other collectibles'],
  ['coins', 'Coins'],
];

export const DEFAULT_FEE_SETTINGS = {
  whatnotTier: 'standard',
  whatnotCategory: 'other',
  ebayCategory: 'most',
  ebayStore: 'none',
  etsyOffsite: 'off',
};

export function normalizeFeeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const tier = Object.hasOwn(WHATNOT_US_RATES, src.whatnotTier) ? src.whatnotTier : 'standard';
  const category = Object.hasOwn(WHATNOT_US_RATES[tier], src.whatnotCategory) ? src.whatnotCategory : 'other';
  const ebayCategory = ['most', 'books', 'cards', 'coins', 'jewelry'].includes(src.ebayCategory) ? src.ebayCategory : 'most';
  const ebayStore = src.ebayStore === 'starter' || src.ebayStore === 'basic' ? src.ebayStore : 'none';
  const etsyOffsite = src.etsyOffsite === '12' || src.etsyOffsite === '15' ? src.etsyOffsite : 'off';
  return { whatnotTier: tier, whatnotCategory: category, ebayCategory, ebayStore, etsyOffsite };
}

function marginalFee(amount, pct, cap, overPct) {
  return Math.round(Math.min(amount, cap) * pct + Math.max(0, amount - cap) * overPct);
}

function pctLabel(rate) {
  const n = Math.round(rate * 10000) / 100;
  return `${n}%`;
}

const WHATNOT_TIER_SHORT = {
  standard: 'Standard', tier1: 'Tier 1', tier2: 'Tier 2', tier3: 'Tier 3', tier4: 'Tier 4', tier5: 'Tier 5', tier6: 'Tier 6',
};

/** Result-table label. Imported rows stay neutral so a file fee is not described as a rate. */
export function describeChannel(channelId, feeSettings, order = {}) {
  const settings = normalizeFeeSettings(feeSettings);
  const spec = CHANNELS[channelId] || CHANNELS.stripe_direct;
  const other = channelId === 'stripe_direct' ? otherPlatformName(order.channel) : '';
  if (other) {
    const fileFee = order.feeSource === 'import' || (order.customFeeOverride != null && order.customFeeOverride !== '');
    return fileFee ? `${other} (fees from the file)` : `${other} (no fee table, 2.9% + $0.30 used)`;
  }
  if (order.feeSource === 'import') {
    if (channelId === 'etsy_offsite_15' || order.offsiteAds === true) return 'Etsy (Offsite Ads, fees from the file)';
    if (channelId === 'etsy') return 'Etsy (fees from the file)';
    if (channelId === 'ebay') return 'eBay (fees from the file)';
    if (channelId === 'whatnot') return 'Whatnot (fees from the file)';
    const plain = spec.label.split('(')[0].trim();
    return plain;
  }
  if (channelId === 'whatnot') {
    const rate = WHATNOT_US_RATES[settings.whatnotTier][settings.whatnotCategory];
    return `Whatnot ${WHATNOT_TIER_SHORT[settings.whatnotTier]} / ${settings.whatnotCategory} (${pctLabel(rate)} of item + 2.9% + $0.30)`;
  }
  if (channelId === 'ebay') {
    const text = {
      most: settings.ebayStore === 'basic' ? 'most categories, full store, 12.7% up to $2,500' : 'most categories, 13.6% up to $7,500',
      books: settings.ebayStore === 'basic' ? 'books, movies and music, full store, 15.3% up to $2,500' : 'books, movies and music, 15.3% up to $7,500',
      cards: settings.ebayStore === 'basic' ? 'trading cards, full store, 12.35% up to $2,500' : 'trading cards, 13.25% up to $7,500',
      coins: settings.ebayStore === 'basic' ? 'coins except bullion, full store, 9% up to $4,000' : 'coins except bullion, 13.25% up to $7,500',
      jewelry: settings.ebayStore === 'basic' ? 'jewelry, full store, 13% up to $5,000' : 'jewelry, 15% up to $5,000',
    }[settings.ebayCategory];
    return `eBay (${text})`;
  }
  if (channelId === 'etsy' || channelId === 'etsy_offsite_15') {
    const attributed = channelId === 'etsy_offsite_15' || order.offsiteAds === true;
    if (!attributed) return 'Etsy (6.5% + 3% + $0.25 + $0.20 listing)';
    const rate = settings.etsyOffsite === '12' ? '12%' : '15%';
    return `Etsy + Offsite Ads (${rate}, cap $100, ad-attributed orders only)`;
  }
  return spec.label;
}

function ebayFeeCents(amount, settings) {
  const storeBasic = settings.ebayStore === 'basic';
  const perOrder = amount <= 1000 ? 30 : 40;
  const cat = settings.ebayCategory;
  if (cat === 'jewelry') {
    const cut = 500000;
    const under = storeBasic ? 0.13 : 0.15;
    const over = storeBasic ? 0.07 : 0.09;
    return Math.round(amount * (amount > cut ? over : under)) + perOrder;
  }
  if (cat === 'books') {
    return marginalFee(amount, 0.153, storeBasic ? 250000 : 750000, 0.0235) + perOrder;
  }
  if (cat === 'cards') {
    return marginalFee(amount, storeBasic ? 0.1235 : 0.1325, storeBasic ? 250000 : 750000, 0.0235) + perOrder;
  }
  if (cat === 'coins') {
    if (storeBasic) return marginalFee(amount, 0.09, 400000, 0.0235) + perOrder;
    return marginalFee(amount, 0.1325, 750000, 0.0235) + perOrder;
  }
  const pct = storeBasic ? 0.127 : 0.136;
  const cap = storeBasic ? 250000 : 750000;
  return marginalFee(amount, pct, cap, 0.0235) + perOrder;
}

function etsyFeeCents({ saleCents, shipCents, taxCents, qty, offsiteRate }) {
  const merchandise = saleCents + shipCents;
  const transaction = Math.round(merchandise * 0.065);
  const processing = Math.round((merchandise + taxCents) * 0.03) + 25;
  const listing = 20 * qty;
  const offsite = offsiteRate > 0 ? Math.min(10000, Math.round(merchandise * offsiteRate)) : 0;
  return transaction + processing + listing + offsite;
}

export function calculateOrderProfit(order, feeSettings) {
  const settings = normalizeFeeSettings(feeSettings);
  const channelId = normalizeChannel(order.channel);
  const spec = CHANNELS[channelId];
  const rawQty = (order.qty === '' || order.qty === null || order.qty === undefined) ? 1 : Number(order.qty);
  const qty = Number.isFinite(rawQty) ? Math.min(1_000_000, Math.max(1, Math.round(rawQty))) : 1;
  const saleCents = Math.max(0, toCents(order.salePrice));
  const shipCollectedCents = Math.max(0, toCents(order.shippingCollected));
  const cogsCents = Math.max(0, toCents(order.cogs));
  const shipPaidCents = Math.max(0, toCents(order.shippingPaid));
  const adSpendCents = Math.max(0, toCents(order.adSpend));
  const otherCostCents = Math.max(0, toCents(order.otherCosts));
  const salesTaxCents = Math.max(0, toCents(order.salesTax));
  const refunded = /^(refund|cancel|void|return)/i.test(String(order.status || ''));

  const grossCollectedCents = saleCents + shipCollectedCents;
  let platformFeeCents = 0;
  // Offsite Ads apply only to orders marked as ad-attributed, not to every Etsy sale.
  const adAttributed = channelId === 'etsy_offsite_15' || order.offsiteAds === true;
  let offsiteRate = 0;
  if (adAttributed && (channelId === 'etsy' || channelId === 'etsy_offsite_15')) {
    offsiteRate = settings.etsyOffsite === '12' ? 0.12 : 0.15;
  }

  if (order.customFeeOverride !== undefined && order.customFeeOverride !== null && order.customFeeOverride !== '') {
    platformFeeCents = Math.max(0, toCents(order.customFeeOverride));
  } else if (!refunded && (grossCollectedCents > 0 || salesTaxCents > 0)) {
    if (spec.poshmarkRule) {
      platformFeeCents = saleCents > 0 ? (saleCents < 1500 ? 295 : Math.round(saleCents * 0.20)) : 0;
    } else if (channelId === 'ebay') {
      // Fee base includes sales tax, matching eBay's "total amount of the sale".
      platformFeeCents = ebayFeeCents(grossCollectedCents + salesTaxCents, settings);
    } else if (channelId === 'whatnot') {
      const commission = WHATNOT_US_RATES[settings.whatnotTier][settings.whatnotCategory];
      const processBase = grossCollectedCents + salesTaxCents;
      platformFeeCents = Math.round(saleCents * commission) + Math.round(processBase * 0.029) + 30;
    } else if (channelId === 'amazon_fbm') {
      // Amazon referral fee: 15% (most categories) of the item price incl. shipping, not sales tax. $0.30 minimum per item.
      platformFeeCents = Math.max(30 * qty, Math.round(grossCollectedCents * spec.pctRate));
    } else if (channelId === 'etsy' || channelId === 'etsy_offsite_15') {
      platformFeeCents = etsyFeeCents({ saleCents, shipCents: shipCollectedCents, taxCents: salesTaxCents, qty, offsiteRate });
    } else if (channelId === 'shopify_basic' || channelId === 'shopify_grow' || channelId === 'stripe_direct') {
      const feeBase = grossCollectedCents + salesTaxCents;
      platformFeeCents = Math.round(feeBase * spec.pctRate) + spec.fixedCents;
    } else {
      const feeBase = spec.feeAppliesToShipping ? grossCollectedCents : saleCents;
      platformFeeCents = Math.round(feeBase * spec.pctRate) + spec.fixedCents + (spec.listingCents * qty);
    }
  }

  // For refunded orders, gross revenue is excluded from net sales while shipping/ad spend remain expenses unless zeroed
  const netRevenueCents = refunded ? 0 : grossCollectedCents;
  const totalExpensesCents = (refunded ? 0 : cogsCents) + platformFeeCents + shipPaidCents + adSpendCents + otherCostCents;
  const netProfitCents = netRevenueCents - totalExpensesCents;
  const hasMargin = netRevenueCents > 0;
  const marginPct = hasMargin ? Number(((netProfitCents / netRevenueCents) * 100).toFixed(2)) : 0;
  const roiBase = cogsCents + shipPaidCents + adSpendCents + otherCostCents;
  const hasRoi = !refunded && roiBase > 0;
  const roiPct = hasRoi ? Number(((netProfitCents / roiBase) * 100).toFixed(2)) : 0;

  const dateStr = String(order.date || '').trim();
  const monthKey = extractMonthKey(dateStr);

  return {
    date: dateStr || 'Undated',
    month: monthKey,
    channel: channelId,
    channelLabel: describeChannel(channelId, settings, order),
    channelName: String(order.channel ?? '').trim(),
    // Each platform the seller names gets its own 1099-K line, even without a fee table.
    channelKey: channelId === 'stripe_direct' && otherPlatformName(order.channel)
      ? `other:${otherPlatformName(order.channel).toLowerCase()}`
      : channelId,
    reportedRefundCents: Math.max(0, Math.round(Number(order.reportedRefundCents ?? toCents(order.linkedRefund)) || 0)),
    sku: String(order.sku || '').trim(),
    item: String(order.item || '').trim() || 'Untitled Item',
    qty,
    status: refunded ? 'Refunded' : 'Completed',
    grossCollectedCents,
    saleCents,
    shipCollectedCents,
    salesTaxCents,
    cogsCents: refunded ? 0 : cogsCents,
    platformFeeCents,
    shipPaidCents,
    adSpendCents,
    otherCostCents,
    netProfitCents,
    marginPct,
    roiPct,
    hasMargin,
    hasRoi,
  };
}

function detectCsvDelimiter(text) {
  const firstLine = (text.split(/\r\n|\r|\n/).find(l => l.trim() !== '') || '');
  let inQ = false;
  let commas = 0;
  let semis = 0;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch === ',') commas += 1;
    else if (!inQ && ch === ';') semis += 1;
  }
  return (semis > 0 && commas === 0) ? ';' : ',';
}

// Row totals come before per-unit prices, because ledger money columns are totals for the row
// (Etsy's sold-order-items export has both a unit Price and an Item Total).
export const SALE_PRICE_HEADERS = ['sale_price', 'item_total', 'items_total', 'gross_sale', 'subtotal', 'order_value', 'sold_for', 'price', 'item_price'];

export function parseCsvWithMeta(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const delim = detectCsvDelimiter(clean);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.trim() === '') {
      // A quoted field may follow the spaces some tools write after a comma.
      field = '';
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some(c => c.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some(c => c.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  const unclosedQuote = inQuotes;
  row.push(field);
  if (row.some(c => c.trim() !== '')) rows.push(row);
  if (rows.length < 2) {
    return { orders: [], delimiter: delim, unclosedQuote };
  }

  const headers = rows[0].map(h =>
    h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  );
  const pick = (obj, keys) => {
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== '') return obj[k];
    }
    return '';
  };

  const KEYS = {
    date: ['date', 'order_date', 'sale_date', 'sold_date', 'created_at', 'paid_at'],
    channel: ['channel', 'platform', 'marketplace', 'store'],
    sku: ['sku', 'item_id', 'listing_id'],
    item: ['item', 'title', 'product', 'product_name', 'description', 'item_title', 'lineitem_name'],
    qty: ['qty', 'quantity', 'units', 'number_of_items'],
    // Etsy's sold-orders export calls the item total "Order Value"; Shopify's orders export calls it "Subtotal".
    salePrice: SALE_PRICE_HEADERS,
    shippingCollected: ['shipping_collected', 'buyer_shipping', 'shipping_charged', 'shipping_and_handling', 'shipping'],
    cogs: ['cogs', 'item_cost', 'cost', 'cost_of_goods'],
    shippingPaid: ['shipping_paid', 'label_cost', 'shipping_cost', 'postage'],
    adSpend: ['ad_spend', 'ads', 'promoted_fee', 'marketing'],
    otherCosts: ['other_costs', 'supplies', 'packaging', 'other_expense'],
    salesTax: ['sales_tax', 'seller_collected_tax', 'tax_collected', 'buyer_paid_tax', 'taxes', 'order_sales_tax'],
    customFeeOverride: ['platform_fee', 'fee_override', 'fees', 'platform_payment_fees'],
    linkedRefund: ['linked_refund_already_netted'],
    status: ['status', 'order_status', 'financial_status'],
  };
  const headerFor = field => {
    const key = KEYS[field].find(k => headers.includes(k));
    return key === undefined ? null : { key, original: String(rows[0][headers.indexOf(key)] ?? '').trim() };
  };
  // A missing column must never read as a quiet $0 or as the wrong fee table, so say what was (and wasn't) found.
  const columnWarnings = [];
  const saleCol = headerFor('salePrice');
  if (!saleCol) {
    columnWarnings.push('No sale price column found (looked for Sale Price, Price, Subtotal, Order Value, Item Total, Sold For), so every order counts as $0. Rename the column with what buyers paid for the items to "Sale Price".');
  } else if (saleCol.key !== 'sale_price') {
    columnWarnings.push(`Sale Price was read from the "${saleCol.original}" column.`);
  }
  const shipCol = headerFor('shippingCollected');
  if (shipCol && shipCol.key !== 'shipping_collected') {
    columnWarnings.push(`Shipping the buyer paid was read from the "${shipCol.original}" column.`);
  }
  // Store exports carry no Channel column, but the layout says which store they came from.
  const hasHeader = key => headers.includes(key);
  const shopifyLayout = hasHeader('lineitem_name')
    || (hasHeader('financial_status') && hasHeader('name') && hasHeader('subtotal'));
  let defaultChannel = '';
  if (!headerFor('channel')) {
    if (shopifyLayout) defaultChannel = 'Shopify';
    else if (hasHeader('sale_date') && (hasHeader('order_value') || hasHeader('item_total'))) defaultChannel = 'Etsy';
  }
  if (defaultChannel) {
    columnWarnings.push(`This looks like ${defaultChannel === 'Etsy' ? 'an' : 'a'} ${defaultChannel} orders export, so ${defaultChannel} fee estimates were used. Add a Channel or Platform Fee column to change that.`);
  } else if (!headerFor('channel') && !headerFor('customFeeOverride')) {
    columnWarnings.push('No Channel column, so every order was charged Direct / Stripe fees (2.9% + $0.30). Add a Channel column (for example etsy, ebay, whatnot) or a Platform Fee column.');
  }

  // Shopify writes one row per line item. Rows after the first repeat the order Name with blank order totals.
  const shopifyOrders = shopifyLayout && hasHeader('name') && hasHeader('subtotal');
  const orders = rows.slice(1).map((cols, idx) => {
    const map = {};
    headers.forEach((h, idx) => {
      if (h && map[h] === undefined) map[h] = unguardCell((cols[idx] || '').trim());
    });
    const customFeeOverride = pick(map, KEYS.customFeeOverride);
    return {
      rowNumber: idx + 2,
      date: pick(map, KEYS.date),
      channel: pick(map, KEYS.channel) || (shopifyOrders ? 'Shopify' : defaultChannel),
      ...(shopifyOrders ? { orderName: map.name, financial: map.financial_status, refund: map.refunded_amount } : {}),
      sku: pick(map, KEYS.sku),
      item: pick(map, KEYS.item),
      qty: pick(map, KEYS.qty) || '1',
      salePrice: pick(map, KEYS.salePrice),
      shippingCollected: pick(map, KEYS.shippingCollected),
      cogs: pick(map, KEYS.cogs),
      shippingPaid: pick(map, KEYS.shippingPaid),
      adSpend: pick(map, KEYS.adSpend),
      otherCosts: pick(map, KEYS.otherCosts),
      customFeeOverride,
      feeSource: customFeeOverride !== '' ? 'import' : undefined,
      linkedRefund: pick(map, KEYS.linkedRefund),
      salesTax: pick(map, KEYS.salesTax),
      status: pick(map, KEYS.status),
    };
  });
  if (shopifyOrders) {
    // Identify the payment by its totals even after the seller sorts the lines.
    const payments = new Set();
    const kept = [];
    let foldedLines = 0;
    let uncollected = 0;
    const stop = (o, reason) => ({
      orders: [], delimiter: delim, unclosedQuote, columnWarnings,
      error: `Shopify line ${o.rowNumber}: ${reason}`,
    });
    for (const o of orders) {
      if (!o.orderName || o.salePrice === '') continue;
      if (payments.has(o.orderName)) return stop(o, 'Repeated order totals. Keep one total per order.');
      payments.add(o.orderName);
    }
    for (const o of orders) {
      const { orderName, financial, refund, ...order } = o;
      const state = String(financial || order.status).toLowerCase().replace(/[ -]+/g, '_');
      if (order.salePrice === '') {
        if (!payments.has(orderName)) return stop(o, 'Missing order subtotal. Include the order totals row.');
        const amounts = [order.shippingCollected, order.salesTax, order.cogs, order.shippingPaid,
          order.adSpend, order.otherCosts, order.customFeeOverride, order.linkedRefund, refund];
        if (amounts.some(v => parseMoneyCents(v) !== 0)) {
          return stop(o, 'Extra line item carries amounts. Consolidate costs and totals on the order row.');
        }
        foldedLines++;
        continue;
      }
      if (state.startsWith('partial') || (state !== 'refunded' && parseMoneyCents(refund) !== 0)) {
        return stop(o, 'Partial payment or refund. Reconcile the collected amount, tax and fees in a manual ledger before importing.');
      }
      if (['unpaid', 'pending', 'authorized', 'expired', 'voided'].includes(state)) {
        uncollected++;
        continue;
      }
      if (hasHeader('financial_status') && !['paid', 'refunded'].includes(state)) {
        return stop(o, 'Confirm the financial status before counting this order as a payment.');
      }
      if (financial) order.status = financial;
      kept.push(order);
    }
    if (uncollected) {
      const note = `${uncollected} uncollected Shopify order${uncollected === 1 ? '' : 's'} excluded, including any costs. Check payment status and record incurred costs separately.`;
      if (!kept.length) return { orders: [], delimiter: delim, unclosedQuote, columnWarnings, error: note };
      columnWarnings.push(note);
    }
    orders.length = 0;
    for (const o of kept) orders.push(o);
    if (foldedLines) columnWarnings.push(`${foldedLines} extra line-item row${foldedLines === 1 ? ' was' : 's were'} folded into ${foldedLines === 1 ? 'its' : 'their'} Shopify order using the order totals.`);
  }
  // dd/mm/yyyy vs mm/dd/yyyy is decided once per file, then dates are rewritten as YYYY-MM-DD.
  const dateOrder = detectSlashDateOrder(orders.map(o => o.date));
  if (!dateOrder.conflict) {
    for (const o of orders) o.date = normalizeSlashDate(o.date, dateOrder.dayFirst);
  }
  for (const o of orders) o.date = normalizeNamedDate(o.date);
  return {
    orders,
    delimiter: delim,
    unclosedQuote,
    columnWarnings,
    dateConflict: dateOrder.conflict,
    ambiguousDateExample: dateOrder.conflict ? null : dateOrder.ambiguous,
  };
}

const SLASH_DATE_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(\s.*)?$/;

const MONTH_NAMES = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function fullYear(text) {
  return text.length === 2 ? 2000 + Number(text) : Number(text);
}

function ymd(year, month, day) {
  return isValidYmd(year, month, day)
    ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    : null;
}

/** Spelled-out and slash-year dates that spreadsheets write: "Jan 4, 2027", "4 January 2027", "04-Jan-27", "2027/01/04". */
export function normalizeNamedDate(value) {
  const s = String(value || '').trim();
  let m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3])) || s;
  m = /^(?:[A-Za-z]+,?\s+)?([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:[T\s,].*)?$/.exec(s);
  if (m && MONTH_NAMES[m[1].toLowerCase()]) return ymd(Number(m[3]), MONTH_NAMES[m[1].toLowerCase()], Number(m[2])) || s;
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]+)\.?[\s-]+(\d{4}|\d{2})(?:[T\s,].*)?$/.exec(s);
  if (m && MONTH_NAMES[m[2].toLowerCase()]) return ymd(fullYear(m[3]), MONTH_NAMES[m[2].toLowerCase()], Number(m[1])) || s;
  return s;
}

export function detectSlashDateOrder(values) {
  let dayFirst = null;
  let monthFirst = null;
  let ambiguous = null;
  for (const v of values) {
    const m = SLASH_DATE_RE.exec(String(v || '').trim());
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) dayFirst ??= m[0];
    else if (b > 12 && a <= 12) monthFirst ??= m[0];
    else if (a <= 12 && b <= 12 && a !== b) ambiguous ??= m[0];
  }
  if (dayFirst && monthFirst) return { dayFirst: false, conflict: [dayFirst, monthFirst], ambiguous: null };
  return { dayFirst: Boolean(dayFirst), conflict: null, ambiguous: dayFirst || monthFirst ? null : ambiguous };
}

function normalizeSlashDate(value, dayFirst) {
  const m = SLASH_DATE_RE.exec(String(value || '').trim());
  if (!m) return value;
  const month = Number(dayFirst ? m[2] : m[1]);
  const day = Number(dayFirst ? m[1] : m[2]);
  return ymd(fullYear(m[3]), month, day) || value;
}

export function parseCsv(text) {
  return parseCsvWithMeta(text).orders;
}

function isRealDate(value) {
  const text = String(value ?? '').trim();
  return text !== '' && text.toLowerCase() !== 'undated';
}

export function summarizeLedger(orders, { taxRatePct = 25, feeSettings } = {}) {
  const settings = normalizeFeeSettings(feeSettings);
  const rows = orders.map(order => calculateOrderProfit(order, settings));
  const totals = {
    orderCount: rows.length,
    completedCount: 0,
    refundedCount: 0,
    refundedGrossCents: 0,
    salesTaxCents: 0,
    gross1099kCents: 0,
    netRevenueCents: 0,
    cogsCents: 0,
    platformFeeCents: 0,
    shipPaidCents: 0,
    adSpendCents: 0,
    otherCostCents: 0,
    netProfitCents: 0,
  };
  const byChannel = {};
  const byMonth = {};

  // Values that would otherwise turn into $0.00 or a wrong fee table without anyone noticing.
  const moneyFields = [['salePrice', 'Sale Price'], ['shippingCollected', 'Shipping Collected'], ['cogs', 'COGS'], ['shippingPaid', 'Shipping Paid'], ['adSpend', 'Ad Spend'], ['otherCosts', 'Other Costs'], ['salesTax', 'Sales Tax'], ['customFeeOverride', 'Platform Fee'], ['linkedRefund', 'Linked Refund Already Netted']];
  const badMoney = [];
  const negativeMoney = [];
  const badDates = [];
  let undatedCount = 0;
  const unknownChannels = new Map();
  const anyDated = orders.some(o => isRealDate(o.date));
  orders.forEach((o, i) => {
    const where = o.rowNumber ? `line ${o.rowNumber}` : `row ${i + 1}`;
    for (const [key, label] of moneyFields) {
      const cents = parseMoneyCents(o[key]);
      if (!Number.isFinite(cents)) badMoney.push(`${where} ${label} "${o[key]}"`);
      else if (cents < 0) negativeMoney.push(`${where} ${label} ${o[key]}`);
    }
    const dateText = String(o.date ?? '').trim();
    if (isRealDate(dateText) && extractMonthKey(dateText) === 'Undated') badDates.push(`${where} "${dateText}"`);
    else if (anyDated && !isRealDate(dateText)) undatedCount += 1;
    if (!isKnownChannel(o.channel) && (o.customFeeOverride == null || o.customFeeOverride === '')) {
      const name = String(o.channel).trim();
      unknownChannels.set(name, (unknownChannels.get(name) || 0) + 1);
    }
  });
  const warnings = [];
  if (badMoney.length) {
    warnings.push(`${badMoney.length} money value${badMoney.length === 1 ? '' : 's'} could not be read and counted as $0.00: ${badMoney.slice(0, 5).join('; ')}${badMoney.length > 5 ? '; ...' : ''}.`);
  }
  if (negativeMoney.length) {
    const refundHint = negativeMoney.some(text => / (Sale Price|Shipping Collected) /.test(text))
      ? ' For a refund, keep the sale amount positive and set Status to Refunded on that sale.'
      : ' Enter costs as positive numbers.';
    warnings.push(`${negativeMoney.length} negative amount${negativeMoney.length === 1 ? ' was' : 's were'} counted as $0.00: ${negativeMoney.slice(0, 5).join('; ')}${negativeMoney.length > 5 ? '; ...' : ''}.${refundHint}`);
  }
  if (badDates.length) {
    warnings.push(`${badDates.length} date${badDates.length === 1 ? '' : 's'} could not be read, so ${badDates.length === 1 ? 'that row is' : 'those rows are'} listed as Undated: ${badDates.slice(0, 5).join('; ')}${badDates.length > 5 ? '; ...' : ''}. Use YYYY-MM-DD.`);
  }
  if (undatedCount) {
    warnings.push(`${undatedCount} row${undatedCount === 1 ? ' has' : 's have'} no date and ${undatedCount === 1 ? 'is' : 'are'} listed as Undated in the monthly P&L.`);
  }
  if (unknownChannels.size) {
    warnings.push(`Channel${unknownChannels.size === 1 ? '' : 's'} ${[...unknownChannels.entries()].map(([n, c]) => `"${n}" (${c})`).join(', ')} ${unknownChannels.size === 1 ? 'has' : 'have'} no fee table, so ${unknownChannels.size === 1 ? 'it was' : 'they were'} charged Direct / Stripe fees (2.9% + $0.30). Add a Platform Fee column with the real fee to override.`);
  }

  for (const r of rows) {
    totals.salesTaxCents += r.salesTaxCents;
    const linkedRefund = r.reportedRefundCents || 0;
    if (r.status === 'Refunded') {
      totals.refundedCount += 1;
      totals.refundedGrossCents += r.grossCollectedCents;
    } else {
      totals.completedCount += 1;
      totals.netRevenueCents += r.grossCollectedCents;
      totals.gross1099kCents += r.grossCollectedCents;
      totals.refundedGrossCents += linkedRefund;
    }
    totals.cogsCents += r.cogsCents;
    totals.platformFeeCents += r.platformFeeCents;
    totals.shipPaidCents += r.shipPaidCents;
    totals.adSpendCents += r.adSpendCents;
    totals.otherCostCents += r.otherCostCents;
    totals.netProfitCents += r.netProfitCents;

    if (!byChannel[r.channelKey]) {
      byChannel[r.channelKey] = {
        channel: r.channel,
        label: r.channelLabel,
        orders: 0,
        grossCents: 0,
        completedGrossCents: 0,
        refundedGrossCents: 0,
        salesTaxCents: 0,
        shippingCollectedCents: 0,
        feesCents: 0,
        cogsCents: 0,
        netProfitCents: 0,
      };
    }
    const ch = byChannel[r.channelKey];
    ch.orders += 1;
    ch.grossCents += r.status === 'Refunded' ? 0 : r.grossCollectedCents;
    ch.completedGrossCents += r.status === 'Refunded' ? 0 : r.grossCollectedCents;
    ch.refundedGrossCents += (r.status === 'Refunded' ? r.grossCollectedCents : 0) + (r.reportedRefundCents || 0);
    ch.salesTaxCents += r.salesTaxCents;
    ch.shippingCollectedCents += r.status === 'Refunded' ? 0 : r.shipCollectedCents;
    ch.feesCents += r.platformFeeCents;
    ch.cogsCents += r.cogsCents;
    ch.netProfitCents += r.netProfitCents;

    if (!byMonth[r.month]) {
      byMonth[r.month] = {
        month: r.month,
        orders: 0,
        grossCents: 0,
        expensesCents: 0,
        netProfitCents: 0,
      };
    }
    const mo = byMonth[r.month];
    mo.orders += 1;
    mo.grossCents += r.status === 'Refunded' ? 0 : r.grossCollectedCents;
    mo.expensesCents += r.cogsCents + r.platformFeeCents + r.shipPaidCents + r.adSpendCents + r.otherCostCents;
    mo.netProfitCents += r.netProfitCents;
  }

  const parsedTax = Number(taxRatePct);
  const clampedTax = Number.isFinite(parsedTax) ? Math.max(0, Math.min(60, parsedTax)) : 0;
  const estimatedTaxSetAsideCents = totals.netProfitCents > 0
    ? Math.round(totals.netProfitCents * (clampedTax / 100))
    : 0;
  const overallMarginPct = totals.netRevenueCents > 0
    ? Number(((totals.netProfitCents / totals.netRevenueCents) * 100).toFixed(2))
    : 0;

  return {
    rows,
    totals: {
      ...totals,
      overallMarginPct,
      taxRatePct: clampedTax,
      estimatedTaxSetAsideCents,
      afterTaxProfitCents: totals.netProfitCents - estimatedTaxSetAsideCents,
    },
    byChannel: Object.values(byChannel).sort((a, b) => b.grossCents - a.grossCents),
    byMonth: Object.values(byMonth).sort((a, b) => a.month.localeCompare(b.month)),
    warnings,
  };
}

export const IRS_1099K_NOTE = 'For 2026, a payment app or online marketplace (a third party settlement organization) must file Form 1099-K only when gross payments exceed $20,000 and the number of transactions exceeds 200. Payment-card payments have no minimum. A platform may still send a form below the federal threshold, and some states use a lower one. This panel is an estimate, not a tax form. Source: IRS Instructions for Form 1099-K (revised December 2026) and IRS Form 1099-K FAQs updated October 23, 2025.';

/** Completed payments versus a platform-style 1099-K gross, with the gap spelled out. */
export function reconcile1099k(summary) {
  const channels = summary.byChannel.map(c => {
    const completedGross = c.completedGrossCents || 0;
    const refundedGross = c.refundedGrossCents || 0;
    const tax = c.salesTaxCents || 0;
    const shipping = c.shippingCollectedCents || 0;
    const fees = c.feesCents || 0;
    // IRS box 1a is the gross payment amount without subtracting refunds, fees, or shipping.
    const estimatedBox1aCents = completedGross + tax + refundedGross;
    const gaps = [];
    if (refundedGross) gaps.push(`Refunds of ${formatMoney(refundedGross)} are left out of Completed payments. A 1099-K box 1a is gross without regard to refunds, so this estimate adds them back.`);
    if (fees) gaps.push(`Fees of ${formatMoney(fees)} are not subtracted on a 1099-K. Treat them as a Schedule C expense.`);
    if (shipping) gaps.push(`Shipping the buyer paid (${formatMoney(shipping)}) is inside the payment.`);
    if (tax) gaps.push(`Sales tax of ${formatMoney(tax)} may be inside the payment the platform reports. It is not profit when you remit it.`);
    if (!gaps.length) gaps.push('No refunds, sales tax, or fees were in this channel, so completed payments and the box 1a estimate match.');
    return {
      channel: c.channel,
      label: c.label,
      orders: c.orders,
      completedGrossCents: completedGross,
      refundedGrossCents: refundedGross,
      salesTaxCents: tax,
      shippingCollectedCents: shipping,
      feesCents: fees,
      estimatedBox1aCents,
      ledgerNetCents: c.netProfitCents,
      gapCents: estimatedBox1aCents - c.netProfitCents,
      overFederalThreshold: estimatedBox1aCents > 2_000_000 && c.orders > 200,
      gaps,
    };
  });
  const totals = channels.reduce((acc, c) => {
    acc.completedGrossCents += c.completedGrossCents;
    acc.refundedGrossCents += c.refundedGrossCents;
    acc.salesTaxCents += c.salesTaxCents;
    acc.feesCents += c.feesCents;
    acc.estimatedBox1aCents += c.estimatedBox1aCents;
    acc.orders += c.orders;
    return acc;
  }, { completedGrossCents: 0, refundedGrossCents: 0, salesTaxCents: 0, feesCents: 0, estimatedBox1aCents: 0, orders: 0 });
  totals.overFederalThreshold = totals.estimatedBox1aCents > 2_000_000 && totals.orders > 200;
  return {
    channels,
    totals,
    thresholdCents: 2_000_000,
    thresholdTransactions: 200,
    note: IRS_1099K_NOTE,
  };
}

// __PRO_EXPORTS_START__
export function toAccountantCsv(summary) {
  const esc = v => {
    const s = String(v ?? '');
    const isPlainNumeric = /^-?\d+(?:\.\d+)?$/.test(s);
    const safe = (!isPlainNumeric && /^[\s\x00-\x1f\u200b-\u200f\ufeff]*[=+\-@]/.test(s))
      ? `'${s}`
      : s;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = [
    'Date', 'Month', 'Channel', 'SKU', 'Item', 'Qty', 'Status',
    'Sale Price', 'Shipping Collected', 'Gross Collected', 'COGS',
    'Platform & Payment Fees', 'Shipping Paid', 'Ad Spend', 'Other Costs', 'Sales Tax',
    'Net Profit', 'Margin %', 'ROI %', 'Linked Refund Already Netted',
  ];
  const lines = [header.join(',')];
  for (const r of summary.rows) {
    lines.push([
      r.date, r.month, r.channelName || 'Direct', r.sku, r.item, r.qty, r.status,
      (r.saleCents / 100).toFixed(2),
      (r.shipCollectedCents / 100).toFixed(2),
      (r.grossCollectedCents / 100).toFixed(2),
      (r.cogsCents / 100).toFixed(2),
      (r.platformFeeCents / 100).toFixed(2),
      (r.shipPaidCents / 100).toFixed(2),
      (r.adSpendCents / 100).toFixed(2),
      (r.otherCostCents / 100).toFixed(2),
      (r.salesTaxCents / 100).toFixed(2),
      (r.netProfitCents / 100).toFixed(2),
      r.marginPct.toFixed(2),
      r.roiPct.toFixed(2),
      ((r.reportedRefundCents || 0) / 100).toFixed(2),
    ].map(esc).join(','));
  }
  return lines.join('\n') + '\n';
}

export function toScheduleCRunbook(summary) {
  const t = summary.totals;
  const lines = [
    '# 2027 Seller Profit & Fee Workbench — Schedule C helper',
    '',
    '> Bookkeeping estimate generated in your browser. It is not a Form 1099-K and not tax advice. Confirm filings with a CPA.',
    '',
    '## Core P&L and 1099-K estimate',
    `- **Orders Processed:** ${t.orderCount} (${t.completedCount} completed, ${t.refundedCount} refunded)`,
    `- **Completed payments (refunds excluded):** ${formatMoney(t.gross1099kCents)}`,
    `- **Refunded payments excluded above:** ${formatMoney(t.refundedGrossCents || 0)}`,
    `- **Sales tax tracked (not treated as profit):** ${formatMoney(t.salesTaxCents || 0)}`,
    `- **Net Sales Revenue (Excl. Refunds):** ${formatMoney(t.netRevenueCents)}`,
    `- **Cost of Goods Sold (Schedule C Part III):** ${formatMoney(t.cogsCents)}`,
    `- **Platform & Payment Processing Fees:** ${formatMoney(t.platformFeeCents)}`,
    `- **Shipping Labels Paid:** ${formatMoney(t.shipPaidCents)}`,
    `- **Advertising / Promoted Listings:** ${formatMoney(t.adSpendCents)}`,
    `- **Packaging & Other Supplies:** ${formatMoney(t.otherCostCents)}`,
    `- **Net Taxable Business Profit:** ${formatMoney(t.netProfitCents)} (${t.overallMarginPct}% net margin)`,
    `- **Estimated Quarterly Tax Set-Aside (${t.taxRatePct}%):** ${formatMoney(t.estimatedTaxSetAsideCents)}`,
    '',
    '## Channel Breakdown',
    '| Channel | Orders | Gross Revenue | Platform Fees | COGS | Net Profit |',
    '|---|---:|---:|---:|---:|---:|',
    ...summary.byChannel.map(c =>
      `| ${String(c.label).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ')} | ${c.orders} | ${formatMoney(c.grossCents)} | ${formatMoney(c.feesCents)} | ${formatMoney(c.cogsCents)} | ${formatMoney(c.netProfitCents)} |`
    ),
    '',
    '## Monthly P&L',
    '| Month | Orders | Gross Revenue | Total Expenses | Net Profit |',
    '|---|---:|---:|---:|---:|',
    ...summary.byMonth.map(m =>
      `| ${m.month} | ${m.orders} | ${formatMoney(m.grossCents)} | ${formatMoney(m.expensesCents)} | ${formatMoney(m.netProfitCents)} |`
    ),
    '',
  ];
  return lines.join('\n');
}
