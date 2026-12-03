/**
 * Deterministic 2027 Multi-Channel Reseller & E-Commerce Profit, Fee & 1099-K Tax Engine.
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
    label: 'Etsy + 15% Offsite Ads (fee capped at $100/order)',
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
    label: 'Poshmark ($2.95 under $15 / 20% over $15)',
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
  let cleaned = String(val).trim().replace(/^\((.*)\)$/, '-$1').replace(/[$€£\s]/g, '');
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

export function normalizeChannel(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (CHANNELS[s]) return s;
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

export function calculateOrderProfit(order) {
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
  const refunded = /^(refund|cancel|void|return)/i.test(String(order.status || ''));

  const grossCollectedCents = saleCents + shipCollectedCents;
  let platformFeeCents = 0;

  if (order.customFeeOverride !== undefined && order.customFeeOverride !== null && order.customFeeOverride !== '') {
    platformFeeCents = Math.max(0, toCents(order.customFeeOverride));
  } else if (!refunded && grossCollectedCents > 0) {
    if (spec.poshmarkRule) {
      platformFeeCents = saleCents > 0 ? (saleCents < 1500 ? 295 : Math.round(saleCents * 0.20)) : 0;
    } else if (channelId === 'ebay') {
      // eBay "most categories": 13.6% of the total sale up to $7,500, 2.35% above; $0.30 per order at $10 or less, else $0.40.
      platformFeeCents = Math.round(Math.min(grossCollectedCents, 750000) * 0.136 + Math.max(0, grossCollectedCents - 750000) * 0.0235)
        + (grossCollectedCents <= 1000 ? 30 : 40);
    } else if (channelId === 'whatnot') {
      // Whatnot: 8% commission on the item price only (not shipping) + 2.9% + $0.30 processing on the whole order.
      platformFeeCents = Math.round(saleCents * 0.08) + Math.round(grossCollectedCents * 0.029) + 30;
    } else if (channelId === 'amazon_fbm') {
      // Amazon referral fee: 15% (most categories) of the total price incl. shipping, with a $0.30 minimum per item.
      platformFeeCents = Math.max(30 * qty, Math.round(grossCollectedCents * spec.pctRate));
    } else if (channelId === 'etsy_offsite_15') {
      // Etsy standard fees + 15% Offsite Ads fee, which Etsy caps at $100 per order.
      platformFeeCents = Math.round(grossCollectedCents * 0.095) + spec.fixedCents + (spec.listingCents * qty)
        + Math.min(10000, Math.round(grossCollectedCents * 0.15));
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
    channelLabel: spec.label,
    sku: String(order.sku || '').trim(),
    item: String(order.item || '').trim() || 'Untitled Item',
    qty,
    status: refunded ? 'Refunded' : 'Completed',
    grossCollectedCents,
    saleCents,
    shipCollectedCents,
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
    } else if (ch === '"' && field === '') {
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
    salePrice: ['sale_price', 'price', 'item_price', 'gross_sale', 'subtotal', 'order_value', 'item_total', 'items_total', 'sold_for'],
    shippingCollected: ['shipping_collected', 'buyer_shipping', 'shipping_charged', 'shipping_and_handling', 'shipping'],
    cogs: ['cogs', 'item_cost', 'cost', 'cost_of_goods'],
    shippingPaid: ['shipping_paid', 'label_cost', 'shipping_cost', 'postage'],
    adSpend: ['ad_spend', 'ads', 'promoted_fee', 'marketing'],
    otherCosts: ['other_costs', 'supplies', 'packaging', 'other_expense'],
    customFeeOverride: ['platform_fee', 'fee_override', 'fees'],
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
  if (!headerFor('channel') && !headerFor('customFeeOverride')) {
    columnWarnings.push('No Channel column, so every order was charged Direct / Stripe fees (2.9% + $0.30). Add a Channel column (for example etsy, ebay, whatnot) or a Platform Fee column.');
  }

  const orders = rows.slice(1).map((cols, idx) => {
    const map = {};
    headers.forEach((h, idx) => { map[h] = (cols[idx] || '').trim(); });
    return {
      rowNumber: idx + 2,
      date: pick(map, KEYS.date),
      channel: pick(map, KEYS.channel),
      sku: pick(map, KEYS.sku),
      item: pick(map, KEYS.item),
      qty: pick(map, KEYS.qty) || '1',
      salePrice: pick(map, KEYS.salePrice),
      shippingCollected: pick(map, KEYS.shippingCollected),
      cogs: pick(map, KEYS.cogs),
      shippingPaid: pick(map, KEYS.shippingPaid),
      adSpend: pick(map, KEYS.adSpend),
      otherCosts: pick(map, KEYS.otherCosts),
      customFeeOverride: pick(map, KEYS.customFeeOverride),
      status: pick(map, KEYS.status),
    };
  });
  // dd/mm/yyyy vs mm/dd/yyyy is decided once per file, then dates are rewritten as YYYY-MM-DD.
  const dateOrder = detectSlashDateOrder(orders.map(o => o.date));
  if (!dateOrder.conflict) {
    for (const o of orders) o.date = normalizeSlashDate(o.date, dateOrder.dayFirst);
  }
  return {
    orders,
    delimiter: delim,
    unclosedQuote,
    columnWarnings,
    dateConflict: dateOrder.conflict,
    ambiguousDateExample: dateOrder.conflict ? null : dateOrder.ambiguous,
  };
}

const SLASH_DATE_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(\s.*)?$/;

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
  const year = Number(m[3]);
  if (!isValidYmd(year, month, day)) return value;
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseCsv(text) {
  return parseCsvWithMeta(text).orders;
}

export function summarizeLedger(orders, { taxRatePct = 25 } = {}) {
  const rows = orders.map(calculateOrderProfit);
  const totals = {
    orderCount: rows.length,
    completedCount: 0,
    refundedCount: 0,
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
  const moneyFields = [['salePrice', 'Sale Price'], ['shippingCollected', 'Shipping Collected'], ['cogs', 'COGS'], ['shippingPaid', 'Shipping Paid'], ['adSpend', 'Ad Spend'], ['otherCosts', 'Other Costs'], ['customFeeOverride', 'Platform Fee']];
  const badMoney = [];
  const unknownChannels = new Map();
  orders.forEach((o, i) => {
    const where = o.rowNumber ? `line ${o.rowNumber}` : `row ${i + 1}`;
    for (const [key, label] of moneyFields) {
      if (!Number.isFinite(parseMoneyCents(o[key]))) badMoney.push(`${where} ${label} "${o[key]}"`);
    }
    if (!isKnownChannel(o.channel)) {
      const name = String(o.channel).trim();
      unknownChannels.set(name, (unknownChannels.get(name) || 0) + 1);
    }
  });
  const warnings = [];
  if (badMoney.length) {
    warnings.push(`${badMoney.length} money value${badMoney.length === 1 ? '' : 's'} could not be read and counted as $0.00: ${badMoney.slice(0, 5).join('; ')}${badMoney.length > 5 ? '; ...' : ''}.`);
  }
  if (unknownChannels.size) {
    warnings.push(`Channel${unknownChannels.size === 1 ? '' : 's'} ${[...unknownChannels.entries()].map(([n, c]) => `"${n}" (${c})`).join(', ')} ${unknownChannels.size === 1 ? 'has' : 'have'} no fee table, so ${unknownChannels.size === 1 ? 'it was' : 'they were'} charged Direct / Stripe fees (2.9% + $0.30). Add a Platform Fee column with the real fee to override.`);
  }

  for (const r of rows) {
    totals.gross1099kCents += r.grossCollectedCents;
    if (r.status === 'Refunded') {
      totals.refundedCount += 1;
    } else {
      totals.completedCount += 1;
      totals.netRevenueCents += r.grossCollectedCents;
    }
    totals.cogsCents += r.cogsCents;
    totals.platformFeeCents += r.platformFeeCents;
    totals.shipPaidCents += r.shipPaidCents;
    totals.adSpendCents += r.adSpendCents;
    totals.otherCostCents += r.otherCostCents;
    totals.netProfitCents += r.netProfitCents;

    if (!byChannel[r.channel]) {
      byChannel[r.channel] = {
        channel: r.channel,
        label: r.channelLabel,
        orders: 0,
        grossCents: 0,
        feesCents: 0,
        cogsCents: 0,
        netProfitCents: 0,
      };
    }
    const ch = byChannel[r.channel];
    ch.orders += 1;
    ch.grossCents += r.status === 'Refunded' ? 0 : r.grossCollectedCents;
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
    'Platform & Payment Fees', 'Shipping Paid', 'Ad Spend', 'Other Costs',
    'Net Profit', 'Margin %', 'ROI %',
  ];
  const lines = [header.join(',')];
  for (const r of summary.rows) {
    lines.push([
      r.date, r.month, r.channel, r.sku, r.item, r.qty, r.status,
      (r.saleCents / 100).toFixed(2),
      (r.shipCollectedCents / 100).toFixed(2),
      (r.grossCollectedCents / 100).toFixed(2),
      (r.cogsCents / 100).toFixed(2),
      (r.platformFeeCents / 100).toFixed(2),
      (r.shipPaidCents / 100).toFixed(2),
      (r.adSpendCents / 100).toFixed(2),
      (r.otherCostCents / 100).toFixed(2),
      (r.netProfitCents / 100).toFixed(2),
      r.marginPct.toFixed(2),
      r.roiPct.toFixed(2),
    ].map(esc).join(','));
  }
  return lines.join('\n') + '\n';
}

export function toScheduleCRunbook(summary) {
  const t = summary.totals;
  const lines = [
    '# 2027 E-Commerce & Reseller Schedule C / 1099-K Tax Prep Summary',
    '',
    '> Reference bookkeeping worksheet generated locally in your browser. Confirm final tax filings with a CPA.',
    '',
    '## Core P&L & 1099-K Reconciliation',
    `- **Orders Processed:** ${t.orderCount} (${t.completedCount} completed, ${t.refundedCount} refunded)`,
    `- **Gross Payments (1099-K Box 1a Reference):** ${formatMoney(t.gross1099kCents)}`,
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
      `| ${c.label} | ${c.orders} | ${formatMoney(c.grossCents)} | ${formatMoney(c.feesCents)} | ${formatMoney(c.cogsCents)} | ${formatMoney(c.netProfitCents)} |`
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
