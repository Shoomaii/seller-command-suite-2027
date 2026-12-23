/**
 * Marketplace report importers.
 * Etsy column names are the commonly reported English monthly-statement layout.
 * Etsy does not publish a column spec. The import is beta until a real export confirms it.
 * eBay CSV header names come from eBay Community posts that paste a transaction-report
 * export. eBay's help page describes the report but does not publish those column names.
 * Whatnot names follow the Seller Weekly Orders Report metric list and the
 * developer financial-report columns. A raw seller CSV has not been checked in.
 */
import { SALE_PRICE_HEADERS, parseCsvWithMeta, parseMoneyCents } from './engine.mjs';

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

export function headerKey(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function toIsoDate(raw) {
  const s = String(raw || '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const long = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(s);
  if (long && MONTHS[long[1].toLowerCase()]) {
    return `${long[3]}-${String(MONTHS[long[1].toLowerCase()]).padStart(2, '0')}-${String(long[2]).padStart(2, '0')}`;
  }
  const dmy = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(s);
  if (dmy && MONTHS[dmy[2].toLowerCase()]) {
    return `${dmy[3]}-${String(MONTHS[dmy[2].toLowerCase()]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`;
  }
  const ebay = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})/.exec(s);
  if (ebay && MONTHS[ebay[2].toLowerCase()]) {
    return `${ebay[3]}-${String(MONTHS[ebay[2].toLowerCase()]).padStart(2, '0')}-${String(ebay[1]).padStart(2, '0')}`;
  }
  return s;
}

// Explicit zero is a value. Only a blank or placeholder permits a fallback.
function firstValue(...cells) {
  return cells.find(cell => !isBlankCell(cell));
}

function blankMoney(value) {
  if (isBlankCell(value)) return 0;
  const cents = parseMoneyCents(String(value).trim());
  return Number.isFinite(cents) ? cents : NaN;
}

function looksLikeMarketplaceHeader(keys) {
  const has = k => keys.includes(k);
  if (has('transaction_type')) return 'whatnot';
  if (has('item_subtotal') || has('final_value_fee_fixed') || has('final_value_fee_variable')) return 'ebay';
  if (has('type') && has('amount') && (has('fees_taxes') || has('fees_and_taxes') || has('title'))) return 'etsy';
  return null;
}

function readGrid(clean) {
  // Split into physical rows first so each row keeps its line number in the file.
  const physical = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else { field += ch; if (ch === '\n') line += 1; }
    } else if (ch === '"' && field.trim() === '') { field = ''; inQuotes = true; }
    else if (ch === ',' || ch === ';') { row.push({ text: field, sep: ch }); field = ''; }
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push({ text: field, sep: '' });
      physical.push({ line: rowLine, cells: row });
      row = [];
      field = '';
      line += 1;
      rowLine = line;
    } else field += ch;
  }
  row.push({ text: field, sep: '' });
  physical.push({ line: rowLine, cells: row });
  const unclosedQuote = inQuotes;

  // Keep physical line numbers for warnings after skipping blank lines and notes.
  const nonEmpty = physical.filter(r => r.cells.some(c => c.text.trim() !== ''));
  if (!nonEmpty.length) return { headers: [], records: [], unclosedQuote, preambleLines: 0 };
  const split = (r, delim) => {
    const out = [];
    let cur = '';
    for (const c of r.cells) {
      cur += c.text;
      if (c.sep && c.sep !== delim) cur += c.sep;
      else if (c.sep) { out.push(cur); cur = ''; }
    }
    out.push(cur);
    return out;
  };
  // Notes may contain punctuation unrelated to the CSV format. Choose the
  // separator together with the header, before looking at any money values.
  let headerPos = 0;
  let delimiter = ',';
  header: for (const [index, row] of nonEmpty.entries()) {
    for (const sep of [',', ';']) {
      if (!row.cells.some(c => c.sep === sep)) continue;
      const keys = split(row, sep).map(headerKey);
      if (looksLikeMarketplaceHeader(keys)) {
        headerPos = index;
        delimiter = sep;
        break header;
      }
      // A valid ledger may contain marketplace column names as product data.
      if (index === 0 && keys.some(key => SALE_PRICE_HEADERS.includes(key))) break header;
    }
  }
  const preambleLines = headerPos > 0 ? nonEmpty[headerPos].line - 1 : 0;
  const rows = nonEmpty.slice(headerPos).map(r => ({ line: r.line, cols: split(r, delimiter) }));
  const headers = rows[0].cols.map(headerKey);
  const records = rows.slice(1).map(r => {
    const rec = { _line: r.line };
    headers.forEach((h, idx) => { if (h) rec[h] = (r.cols[idx] || '').trim(); });
    return rec;
  });
  return { headers, records, unclosedQuote, preambleLines, delimiter };
}

function has(headers, key) {
  return headers.includes(key);
}

function missingMessage(kind, headers, required) {
  const found = headers.filter(Boolean).join(', ') || '(none)';
  const need = required.join(', ');
  return `${kind} is missing required columns (${need}). Columns in this file: ${found}.`;
}

function etsyOrderKey(rec) {
  const blob = `${rec.title || ''} ${rec.info || ''}`;
  const match = /order\s*#\s*(\d+)/i.exec(blob);
  return match ? match[1] : '';
}

function parseEtsyStatement(grid) {
  const { headers, records } = grid;
  const feeKey = ['fees_taxes', 'fees_and_taxes', 'fees'].find(k => has(headers, k));
  if (!has(headers, 'type') || !has(headers, 'amount') || !feeKey) {
    return { error: missingMessage('This looks like an Etsy monthly statement', headers, ['Type', 'Amount', 'Fees & Taxes']) };
  }
  const groups = new Map();
  records.forEach((rec, idx) => {
    const type = String(rec.type || '').trim().toLowerCase();
    if (!type || type === 'deposit') return;
    const key = etsyOrderKey(rec) || `row-${idx + 2}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...rec, _type: type, _line: idx + 2 });
  });
  const orders = [];
  const warnings = [
    'Etsy import is beta, unverified format. Confirm it against a real monthly-statement download before you rely on it.',
    'Etsy statement Amount includes item, shipping, and any sales tax. Sales-tax rows are pulled out. Shipping the buyer paid stays inside the sale amount. Fees are the statement\'s own charges, not an estimate.',
  ];
  for (const [key, lines] of groups) {
    let sale = 0;
    let tax = 0;
    let fees = 0;
    let refund = 0;
    let label = 0;
    let offsite = false;
    let title = '';
    let date = '';
    let bad = false;
    for (const line of lines) {
      const amount = blankMoney(line.amount);
      const fee = blankMoney(line[feeKey]);
      if (!Number.isFinite(amount) || !Number.isFinite(fee)) bad = true;
      if (!date && line.date) date = toIsoDate(line.date);
      if (!title && line.title) title = line.title;
      const blob = `${line.title || ''} ${line.info || ''}`.toLowerCase();
      if (blob.includes('offsite')) offsite = true;
      if (line._type === 'sale') sale += Number.isFinite(amount) ? amount : 0;
      else if (line._type === 'refund') refund += Math.abs(Number.isFinite(amount) ? amount : 0);
      else if (line._type === 'tax' && blob.includes('sales tax')) tax += Math.abs(Number.isFinite(amount) ? amount : 0);
      else if (line._type === 'shipping') label += Math.abs(Number.isFinite(amount) ? amount : 0) + Math.abs(Math.min(0, Number.isFinite(fee) ? fee : 0));
      // A refund row's positive Fees & Taxes is the fee Etsy credited back.
      if (line._type === 'fee' || line._type === 'marketing' || line._type === 'vat' || line._type === 'sale' || line._type === 'refund') {
        if (Number.isFinite(fee)) fees += -fee;
      }
    }
    if (bad) warnings.push(`Order ${key} has a money value that could not be read.`);
    const item = title.replace(/^payment for order #\d+\s*/i, '').trim() || `Etsy order ${key}`;
    if (sale > 0) {
      const taxPart = Math.min(tax, sale);
      orders.push({
        date, channel: offsite ? 'Etsy Offsite' : 'Etsy', item, qty: 1,
        salePrice: (sale - taxPart) / 100, shippingCollected: 0, salesTax: taxPart / 100,
        customFeeOverride: Math.max(0, fees) / 100, shippingPaid: label / 100,
        status: 'Completed', sku: key.startsWith('row-') ? '' : key,
        orderId: key.startsWith('row-') ? '' : key, offsiteAds: offsite, feeSource: 'import',
      });
    } else if (fees > 0 || label > 0) {
      orders.push({
        date, channel: 'Etsy', item: item || 'Etsy fee', qty: 1,
        salePrice: 0, customFeeOverride: Math.max(0, fees) / 100, shippingPaid: label / 100,
        status: 'Completed', feeSource: 'import', orderId: key.startsWith('row-') ? '' : key,
      });
    }
    if (refund > 0) {
      orders.push({
        date, channel: 'Etsy', item: `Refund ${key}`, qty: 1,
        salePrice: refund / 100, status: 'Refunded', sku: key.startsWith('row-') ? '' : key,
        orderId: key.startsWith('row-') ? '' : key, feeSource: 'import',
      });
    }
  }
  if (!orders.length) return { error: 'No Etsy sale, fee, or refund rows were found in this statement.' };
  return { format: 'etsy_statement', orders, warnings, error: null, formatLabel: 'Etsy monthly statement (beta, unverified format)' };
}

function sumKeys(rec, keys) {
  let total = 0;
  let saw = false;
  for (const key of keys) {
    if (rec[key] == null || rec[key] === '') continue;
    const cents = blankMoney(rec[key]);
    if (!Number.isFinite(cents)) return NaN;
    total += Math.abs(cents);
    saw = true;
  }
  return saw ? total : 0;
}

function isEbayItemContinuation(type) {
  return type === '' || type === '--' || type === '-' || type === '—' || type === 'n/a';
}

function cleanEbayOrderNo(value) {
  const s = String(value || '').trim();
  return isEbayItemContinuation(s.toLowerCase()) ? '' : s;
}

// Payout, hold and transfer rows move money that the order rows already count.
function isEbayMoneyMovement(type) {
  return /^(payout|hold|on hold|transfer|reserve)\b/.test(type);
}

function moneyLabel(cents) {
  const sign = cents < 0 ? '-' : '';
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

function isBlankCell(value) {
  const v = String(value ?? '').trim();
  return v === '' || v === '--' || v === '-' || v === '—';
}

function parseEbayTransactions(grid) {
  const { headers, records } = grid;
  const feeKeys = ['final_value_fee_fixed', 'final_value_fee_variable', 'international_fee', 'below_standard_performance_fee', 'very_high_item_not_as_described_fee', 'regulatory_operating_fee', 'deposit_processing_fee'];
  const presentFees = feeKeys.filter(k => has(headers, k));
  if (!has(headers, 'item_subtotal') || !presentFees.length) {
    return { error: missingMessage('This looks like an eBay transaction report', headers, ['Item subtotal', 'Final value fee - fixed', 'Final value fee - variable']) + ' In Seller Hub go to Payments, Reports, Transaction report, Customize column settings, and include the final value fee columns.' };
  }
  const orders = [];
  const accountExpenses = [];
  const warnings = ['eBay collected tax is left out of profit. It is tax eBay remits. Seller collected tax is tracked as sales tax. Fees are the report\'s own final value fee columns, not an estimate. Column names are the ones sellers paste in eBay Community posts; eBay\'s help page does not publish the CSV headers.'];
  if (grid.preambleLines) warnings.push(`${grid.preambleLines} note lines above the header were skipped.`);
  const byOrder = new Map();
  const salesByOrder = new Map();
  let lastOrder = null;
  const pendingCosts = [];

  // An adjustment can precede its sale. Resolve only unambiguous pairs from the report.
  const aliases = new Map();
  const primaryIds = new Set();
  let saleCount = 0;
  for (const rec of records) {
    const primary = cleanEbayOrderNo(rec.order_number);
    const legacy = cleanEbayOrderNo(rec.legacy_order_id);
    if (primary) primaryIds.add(primary);
    if (!primary || !legacy || isEbayMoneyMovement(String(rec.type || '').trim().toLowerCase())) continue;
    aliases.set(legacy, aliases.has(legacy) && aliases.get(legacy) !== primary ? null : primary);
  }

  records.forEach((rec, idx) => {
    const line = rec._line || idx + 2;
    const rawType = String(rec.type ?? '').trim();
    const type = rawType.toLowerCase();
    const primary = cleanEbayOrderNo(rec.order_number);
    const legacy = cleanEbayOrderNo(rec.legacy_order_id);
    const ambiguous = !primary && !!legacy && (aliases.get(legacy) === null ||
      (primaryIds.has(legacy) && aliases.get(legacy) !== legacy));
    if (ambiguous) warnings.push(`Line ${line}: ambiguous legacy order ID ${legacy}. Check this row separately.`);
    const orderNo = primary || (ambiguous ? '' : aliases.get(legacy) || legacy);
    const sale = blankMoney(rec.item_subtotal);
    const ship = blankMoney(firstValue(rec.shipping_and_handling, rec.postage_and_packaging));
    const sellerTax = blankMoney(rec.seller_collected_tax);
    const fees = sumKeys(rec, presentFees);
    if (![sale, ship, sellerTax, fees].every(Number.isFinite)) {
      warnings.push(`Line ${line} (${rawType || 'blank type'}) was skipped: a money value could not be read.`);
      return;
    }

    // Multi-item layout: item rows can repeat Type "Order" but carry no Net or Gross of their own.
    const repeatedOrderItemRow = type === 'order' && orderNo && byOrder.has(orderNo)
      && (has(headers, 'net_amount') || has(headers, 'gross_transaction_amount'))
      && (!has(headers, 'net_amount') || isBlankCell(rec.net_amount))
      && (!has(headers, 'gross_transaction_amount') || isBlankCell(rec.gross_transaction_amount))
      && (!isBlankCell(rec.item_title) || Math.abs(sale) > 0);

    if (isEbayItemContinuation(type) || repeatedOrderItemRow) {
      const target = orderNo ? byOrder.get(orderNo) : (ambiguous ? null : lastOrder);
      if (!target || (orderNo && target.orderId && target.orderId !== orderNo)) {
        warnings.push(`Line ${line} (item row, type "${rawType || '--'}") was skipped: no order row above it to attach the item to.`);
        return;
      }
      target._saleCents += Math.abs(sale);
      if (rec.item_title && !isBlankCell(rec.item_title) && (target.item === 'eBay order' || isBlankCell(target.item))) target.item = rec.item_title;
      else if (rec.item_title && !isBlankCell(rec.item_title) && !target.item.includes(rec.item_title)) target.item = `${target.item}; ${rec.item_title}`;
      if (!target.sku && rec.custom_label) target.sku = rec.custom_label;
      const qty = Number(rec.quantity);
      if (Number.isFinite(qty) && qty > 0) target._qty += qty;
      // Item rows of a multi-item order can each carry their own shipping and fees.
      target._shipCents += Math.abs(ship);
      target._feeCents += Math.abs(fees);
      target._taxCents += Math.abs(sellerTax);
      return;
    }

    if (type === 'order' || type === 'refund' || type.startsWith('claim')) {
      const isClaim = type.startsWith('claim');
      let refundCents = Math.abs(sale) + Math.abs(ship);
      if (type !== 'order') {
        const grossRaw = blankMoney(rec.gross_transaction_amount);
        const netRaw = blankMoney(rec.net_amount);
        if (!Number.isFinite(grossRaw) || !Number.isFinite(netRaw)) {
          warnings.push(`Line ${line} (${rawType || 'blank type'}) was skipped: a money value could not be read.`);
          return;
        }
        // A claim or refund that gives money back to the seller is a credit, not a refund.
        if (grossRaw > 0 || netRaw > 0) {
          warnings.push(`Line ${line} (${rawType}) is a credit of ${moneyLabel(grossRaw || netRaw)} back to you, not a refund. It was not counted.`);
          return;
        }
        // Some rows carry the amount only in Gross or Net, with "--" in the item columns.
        if (!refundCents) refundCents = Math.abs(grossRaw) || Math.abs(netRaw);
        if (!refundCents) {
          warnings.push(`Line ${line} (${rawType}) has no amount, so it was not counted.`);
          return;
        }
      }
      const order = {
        date: toIsoDate(firstValue(rec.transaction_creation_date, rec.date)),
        channel: 'eBay',
        item: rec.item_title || 'eBay order',
        sku: rec.custom_label || '',
        orderId: orderNo,
        _qty: Math.abs(sale) > 0 && Number(rec.quantity) > 0 ? Number(rec.quantity) : 0,
        _saleCents: type === 'order' ? Math.abs(sale) : refundCents - Math.abs(ship),
        _shipCents: Math.abs(ship),
        _taxCents: Math.abs(sellerTax),
        _feeCents: type === 'refund' || isClaim ? 0 : Math.abs(fees),
        _shipPaidCents: 0,
        status: type === 'refund' || isClaim ? 'Refunded' : 'Completed',
        feeSource: 'import',
      };
      orders.push(order);
      if (orderNo && type === 'order') { byOrder.set(orderNo, order); salesByOrder.set(orderNo, order); }
      if (type === 'order') {
        lastOrder = order;
        saleCount++;
      }
      return;
    }

    const cost = Math.abs(ship) || Math.abs(fees) || Math.abs(blankMoney(rec.net_amount)) || Math.abs(blankMoney(rec.gross_transaction_amount));
    if (isEbayMoneyMovement(type)) {
      warnings.push(`Line ${line} (${rawType}) is money moving in or out of your eBay balance, not a cost${cost ? ` (${moneyLabel(cost)} on the row)` : ''}. It was not counted.`);
      return;
    }
    const isCharge = /^charge\b/.test(type);
    const isShippingRow = /ship|label|postage/.test(type);
    // A Charge is money eBay took from the seller's payment method, and a fee row with no
    // order number belongs to the account, not to whichever order happens to be above it.
    if (isCharge || (!isShippingRow && !orderNo)) {
      if (cost) {
        const title = String(rec.item_title || '').trim();
        accountExpenses.push({
          date: toIsoDate(firstValue(rec.transaction_creation_date, rec.date)),
          channel: 'eBay',
          item: `eBay account expense: ${title && !isEbayItemContinuation(title.toLowerCase()) ? title : rawType}`,
          sku: '',
          orderId: '',
          qty: 1,
          salePrice: 0,
          shippingCollected: 0,
          salesTax: 0,
          customFeeOverride: cost / 100,
          shippingPaid: 0,
          status: 'Completed',
          feeSource: 'import',
        });
        warnings.push(`Line ${line} (${rawType}) ${isCharge ? 'is an account-level charge' : 'is not tied to an order'}. ${moneyLabel(cost)} was counted as a separate account expense, not an order fee.`);
      } else {
        warnings.push(`Line ${line} (${rawType}) was skipped. It is not an order or an item row.`);
      }
      return;
    }
    pendingCosts.push({ line, rawType, orderNo, cost, isShippingRow, ambiguous, date: firstValue(rec.transaction_creation_date, rec.date) });
  });

  // Linked after every row is read, because reports are often newest first, so a label or
  // fee can appear above its order, and a claim row can sit between them.
  for (const { line, rawType, orderNo, cost, isShippingRow, ambiguous, date } of pendingCosts) {
    const target = orderNo ? (salesByOrder.get(orderNo) || byOrder.get(orderNo)) : (saleCount === 1 && !ambiguous ? lastOrder : null);
    const kind = isShippingRow ? 'shipping you paid' : 'a fee';
    // Keep missing or ambiguous links separate. Only infer unnumbered postage for a single sale.
    if (!target && cost && (orderNo || saleCount > 1 || ambiguous)) {
      const reason = orderNo ? `for order ${orderNo} (order not in this file)` : 'without a unique order';
      accountExpenses.push({
        date: toIsoDate(date),
        channel: 'eBay',
        item: `eBay ${rawType} ${reason}`,
        sku: '',
        orderId: '',
        qty: 1,
        salePrice: 0,
        shippingCollected: 0,
        salesTax: 0,
        customFeeOverride: kind.startsWith('shipping') ? 0 : cost / 100,
        shippingPaid: kind.startsWith('shipping') ? cost / 100 : 0,
        status: 'Completed',
        feeSource: 'import',
      });
      const detail = orderNo ? `belongs to order ${orderNo}, which is not in this file` : 'has no unique order';
      warnings.push(`Line ${line} (${rawType}) ${detail}. ${moneyLabel(cost)} was counted as ${kind} on its own row.`);
      continue;
    }
    if (target && cost) {
      if (kind.startsWith('shipping')) target._shipPaidCents += cost;
      else target._feeCents += cost;
      warnings.push(`Line ${line} (${rawType}) was not an item sale. ${moneyLabel(cost)} was counted as ${kind}.`);
    } else {
      warnings.push(`Line ${line} (${rawType || 'blank type'}) was skipped${cost ? ` (${moneyLabel(cost)} on the row)` : ''}. It is not an order or an item row.`);
    }
  }

  const built = orders.filter(order => order._saleCents || order._feeCents || order._shipCents || order._shipPaidCents || order.status === 'Refunded').map(order => ({
    date: order.date,
    channel: 'eBay',
    item: order.item,
    sku: isBlankCell(order.sku) ? '' : order.sku,
    orderId: order.orderId,
    qty: order._qty || 1,
    salePrice: order._saleCents / 100,
    shippingCollected: order._shipCents / 100,
    salesTax: order._taxCents / 100,
    customFeeOverride: order._feeCents / 100,
    shippingPaid: order._shipPaidCents / 100,
    status: order.status,
    feeSource: 'import',
  }));
  built.push(...accountExpenses);
  if (!built.length) return { error: 'No eBay order rows were found. Export the Transaction report with Type and Item subtotal included.', warnings };
  return { format: 'ebay_transactions', orders: built, warnings, error: null, formatLabel: 'eBay transaction report' };
}

function dollarsToCents(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function paymentCents(row) {
  return dollarsToCents(row.salePrice) + dollarsToCents(row.shippingCollected);
}

// Reserve refunds with an unambiguous SKU first. For order-level amounts
// only the total is known, so apportion the remaining cents and flag it.
function refundShares(sales, refunds, total, original, warnings, id) {
  if (total >= original) return sales.map(paymentCents);
  if (sales.length === 1) return [total];
  const shares = new Map();
  const bySku = new Map();
  for (const sale of sales) {
    const sku = String(sale.sku || '').trim();
    if (!isBlankCell(sku)) bySku.set(sku, bySku.has(sku) ? null : sale);
  }
  let unassigned = total;
  for (const refund of refunds) {
    const sale = bySku.get(String(refund.sku || '').trim());
    if (!sale) continue;
    const used = shares.get(sale) || 0;
    const take = Math.min(paymentCents(sale) - used, paymentCents(refund));
    shares.set(sale, used + take);
    unassigned -= take;
  }
  if (unassigned) {
    warnings.push(`Order ${id}: ${moneyLabel(unassigned)} could not be tied to a single item. Check the proportional refund allocation before using item profits.`);
    const balance = original - total + unassigned;
    let cumulative = 0;
    let allocated = 0;
    // Round cumulative shares so the last cent is neither lost nor duplicated.
    const sorted = sales.slice().sort((a, b) =>
      String(a.sku).localeCompare(String(b.sku)) || paymentCents(a) - paymentCents(b));
    for (const sale of sorted) {
      const used = shares.get(sale) || 0;
      cumulative += paymentCents(sale) - used;
      const target = Math.round(unassigned * cumulative / balance);
      shares.set(sale, used + (target - allocated));
      allocated = target;
    }
  }
  return sales.map(sale => shares.get(sale) || 0);
}

/** A refund with the same order id as a sale is applied to that sale once. */
export function netImportedRefunds(orders) {
  const groups = new Map();
  const loose = [];
  for (const order of orders) {
    const id = String(order.orderId || '').trim();
    if (isBlankCell(id)) { loose.push(order); continue; }
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(order);
  }
  const out = [...loose];
  const warnings = [];
  for (const [id, group] of groups) {
    const sales = group.filter(order => order.status !== 'Refunded');
    const refunds = group.filter(order => order.status === 'Refunded');
    if (!sales.length || !refunds.length) {
      out.push(...group);
      continue;
    }
    out.push(...sales);
    const refundCents = refunds.reduce((sum, row) => sum + paymentCents(row), 0);
    const original = sales.reduce((sum, row) => sum + paymentCents(row), 0);
    const shares = refundShares(sales, refunds, refundCents, original, warnings, id);
    sales.forEach((sale, index) => {
      const amount = shares[index];
      if (!amount) return;
      if (amount === paymentCents(sale)) {
        sale.status = 'Refunded';
        return;
      }
      const saleCents = dollarsToCents(sale.salePrice);
      const fromSale = Math.min(saleCents, amount);
      sale.salePrice = (saleCents - fromSale) / 100;
      sale.shippingCollected = (dollarsToCents(sale.shippingCollected) - (amount - fromSale)) / 100;
      sale.reportedRefundCents = (sale.reportedRefundCents || 0) + amount;
    });
    if (refundCents >= original) {
      warnings.push(`Order ${id}: a refund of ${moneyLabel(refundCents)} was netted against the ${moneyLabel(original)} sale, so that payment is counted once.`);
      if (refundCents > original) {
        warnings.push(`Order ${id}: the refund was ${moneyLabel(refundCents - original)} larger than the sale in this file. Only the sale amount was netted.`);
      }
    } else {
      warnings.push(`Order ${id}: a partial refund of ${moneyLabel(refundCents)} was netted against the sale. The 1099-K estimate still includes the original payment once.`);
    }
  }
  return { orders: out, warnings };
}

function parseWhatnotOrders(grid) {
  const { headers, records } = grid;
  if (!has(headers, 'transaction_type')) {
    return { error: missingMessage('This looks like a Whatnot orders report', headers, ['Transaction Type']) };
  }
  if (!has(headers, 'commission_fee') && !has(headers, 'payment_processing_fee') && !has(headers, 'post_coupon_price') && !has(headers, 'buyer_paid')) {
    return { error: missingMessage('This looks like a Whatnot orders report', headers, ['Transaction Type', 'Post Coupon Price or Buyer Paid', 'Commission Fee', 'Payment Processing Fee']) };
  }
  const orders = [];
  const warnings = ['Whatnot fees are the Commission Fee and Payment Processing Fee on the report. Buyer Paid minus Post Coupon Price is stored as shipping collected, and that remainder also includes any buyer-paid tax the report does not split out.'];
  function readable(rec, ...values) {
    if (values.every(Number.isFinite)) return true;
    warnings.push(`Line ${rec._line} (Whatnot ${rec.transaction_type}) had an unreadable money value and was skipped.`);
    return false;
  }
  records.forEach(rec => {
    const type = String(rec.transaction_type || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    const date = toIsoDate(firstValue(rec.order_placed_at_utc, rec.transaction_completed_at_utc, rec.date));
    if (type === 'order earnings' || type === 'order_earnings') {
      const priceCell = isBlankCell(rec.post_coupon_price) ? rec.original_item_price : rec.post_coupon_price;
      const price = blankMoney(priceCell);
      const buyer = blankMoney(rec.buyer_paid);
      const commission = blankMoney(rec.commission_fee);
      const processing = blankMoney(rec.payment_processing_fee);
      const feeTax = blankMoney(rec.tax_on_commission) + blankMoney(rec.tax_on_payment_processing_fee);
      const shipPaid = blankMoney(rec.shipping_fee);
      const cogs = blankMoney(rec.cost_of_goods);
      if (!readable(rec, price, buyer, commission, processing, feeTax, shipPaid, cogs)) return;
      const sale = isBlankCell(priceCell) ? Math.max(0, buyer) : price;
      orders.push({
        date, channel: 'Whatnot', item: rec.listing_title || 'Whatnot order', sku: rec.sku || '',
        orderId: String(rec.order_id || '').trim(),
        qty: rec.quantity_sold || '1', salePrice: sale / 100,
        shippingCollected: Math.max(0, buyer - sale) / 100,
        customFeeOverride: Math.max(0, commission + processing + feeTax) / 100,
        shippingPaid: Math.abs(shipPaid) / 100, cogs: Math.abs(cogs) / 100, status: 'Completed',
        feeSource: 'import',
      });
    } else if (type === 'order refund' || type === 'order_refund') {
      const amount = blankMoney(firstValue(rec.transaction_amount, rec.buyer_paid, rec.post_coupon_price));
      if (!readable(rec, amount) || amount === 0) return;
      orders.push({
        date, channel: 'Whatnot', item: rec.listing_title || 'Whatnot refund', sku: rec.sku || '',
        orderId: String(rec.order_id || '').trim(),
        salePrice: Math.abs(amount) / 100, status: 'Refunded', feeSource: 'import',
      });
    } else if (type === 'tips' || type === 'tip') {
      const amount = blankMoney(firstValue(rec.transaction_amount, rec.buyer_paid));
      if (!readable(rec, amount) || amount === 0) return;
      orders.push({ date, channel: 'Whatnot', item: 'Tip', salePrice: Math.abs(amount) / 100, customFeeOverride: 0, status: 'Completed', feeSource: 'import' });
    } else if (type === 'shipping charge' || type === 'shipping_charge') {
      const amount = blankMoney(firstValue(rec.transaction_amount, rec.shipping_fee));
      if (!readable(rec, amount) || amount === 0) return;
      orders.push({
        date, channel: 'Whatnot', item: 'Shipping charge', salePrice: 0,
        shippingPaid: Math.abs(amount) / 100, customFeeOverride: 0, status: 'Completed', feeSource: 'import',
      });
    } else if (type) {
      warnings.push(`A Whatnot row of type "${rec.transaction_type}" was skipped. It is not an order, refund, tip, or shipping charge.`);
    }
  });
  if (!orders.length) return { error: 'No usable Whatnot order, refund, tip, or shipping rows were found.', warnings };
  return { format: 'whatnot_orders', orders, warnings, error: null, formatLabel: 'Whatnot weekly orders report' };
}

/** A workbook or PDF read as text is binary noise. Say so instead of reporting $0 rows. */
export function binaryFileError(text) {
  const head = String(text || '').slice(0, 4096);
  if (/^%PDF-/.test(head)) return 'This file is a PDF, not a CSV. Download the report as CSV from the marketplace, or copy the rows into a spreadsheet and save it as CSV.';
  const replacement = (head.match(/\uFFFD/g) || []).length;
  if (/^PK\u0003\u0004/.test(head) || head.includes('\u0000') || replacement > 8) {
    return 'This file is a spreadsheet workbook (such as .xlsx or .numbers), not a CSV. In Excel, Numbers or Google Sheets, save or download it as CSV, then load that file.';
  }
  return null;
}

export function ingestLedgerCsv(text) {
  const binary = binaryFileError(text);
  if (binary) return { format: null, orders: [], warnings: [], error: binary, columnWarnings: [] };
  const grid = readGrid(String(text || '').replace(/^\uFEFF/, ''));
  if (grid.unclosedQuote) {
    return { format: null, orders: [], warnings: [], error: 'CSV format error: detected an unclosed double-quote (").', columnWarnings: [] };
  }
  const headers = grid.headers;
  let parsed = null;
  if (has(headers, 'transaction_type') && (has(headers, 'commission_fee') || has(headers, 'payment_processing_fee') || has(headers, 'post_coupon_price') || has(headers, 'buyer_paid') || has(headers, 'listing_title'))) {
    parsed = parseWhatnotOrders(grid);
  } else if (has(headers, 'item_subtotal') || (has(headers, 'final_value_fee_fixed') || has(headers, 'final_value_fee_variable'))) {
    parsed = parseEbayTransactions(grid);
  } else if (has(headers, 'type') && has(headers, 'amount') && (has(headers, 'fees_taxes') || has(headers, 'fees_and_taxes') || has(headers, 'title'))) {
    parsed = parseEtsyStatement(grid);
  }
  if (parsed) {
    const netted = netImportedRefunds(parsed.orders || []);
    const warnings = [...(parsed.warnings || []), ...netted.warnings];
    return {
      ...parsed,
      orders: netted.orders,
      warnings,
      columnWarnings: warnings,
      delimiter: grid.delimiter,
      dateConflict: null,
      unclosedQuote: false,
    };
  }
  const generic = parseCsvWithMeta(text);
  return { ...generic, format: 'generic', formatLabel: 'Sales ledger', error: generic.error ?? null };
}
