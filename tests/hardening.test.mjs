import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoneyCents, summarizeLedger, toAccountantCsv, normalizeNamedDate, reconcile1099k, toScheduleCRunbook } from '../src/engine.mjs';
import { ingestLedgerCsv } from '../src/imports.mjs';

const ledger = csv => {
  const parsed = ingestLedgerCsv(csv);
  return { parsed, summary: parsed.orders.length ? summarizeLedger(parsed.orders) : null };
};

test('currency codes and symbols around an amount are read, words are still flagged', () => {
  assert.equal(parseMoneyCents('USD 30.00'), 3000);
  assert.equal(parseMoneyCents('30.00 USD'), 3000);
  assert.equal(parseMoneyCents('US$12'), 1200);
  assert.equal(parseMoneyCents('C$1,234.50'), 123450);
  assert.equal(parseMoneyCents('EUR 1.234,56'), 123456);
  assert.equal(parseMoneyCents('USD (12.00)'), -1200);
  assert.equal(parseMoneyCents('\u22124.50'), -450);
  assert.equal(parseMoneyCents('¥500'), 50000);
  for (const word of ['TBD', 'abc', 'N/A', 'thirty']) assert.ok(Number.isNaN(parseMoneyCents(word)), word);
});

test('a quoted field after a space keeps its comma, in a ledger and in a marketplace report', () => {
  const { parsed } = ledger('Channel, Sale Price, Item\neBay, 30, "Hat, red"');
  assert.equal(parsed.orders[0].item, 'Hat, red');
  assert.equal(parsed.orders[0].salePrice, '30');
  const whatnot = ingestLedgerCsv('Transaction Type,Listing Title,Post Coupon Price,Buyer Paid,Commission Fee,Payment Processing Fee\nOrder Earnings, "Lot, 3 cards",10,12,0.80,0.65');
  assert.equal(whatnot.orders[0].item, 'Lot, 3 cards');
});

test('the first of two columns with the same name is used', () => {
  const { parsed } = ledger('Channel,Sale Price,Sale Price\neBay,30,40');
  assert.equal(parsed.orders[0].salePrice, '30');
});

test('text guarded against spreadsheet formulas comes back unchanged after a CSV round trip', () => {
  const { summary } = ledger('Channel,Sale Price,Item,SKU\neBay,30,=HYPERLINK("x"),+1\neBay,5,@home,-12');
  const back = ingestLedgerCsv(toAccountantCsv(summary)).orders;
  assert.deepEqual(back.map(o => [o.item, o.sku]), [['=HYPERLINK("x")', '+1'], ['@home', '-12']]);
  assert.match(toAccountantCsv(summary), /'=HYPERLINK/);
});

test('spelled-out, slash-year and two-digit-year dates land in the right month', () => {
  assert.equal(normalizeNamedDate('Jan 4, 2027'), '2027-01-04');
  assert.equal(normalizeNamedDate('Mon, Jan 4, 2027'), '2027-01-04');
  assert.equal(normalizeNamedDate('4 January 2027'), '2027-01-04');
  assert.equal(normalizeNamedDate('04-Jan-27'), '2027-01-04');
  assert.equal(normalizeNamedDate('Sept. 3 2027'), '2027-09-03');
  assert.equal(normalizeNamedDate('2027/01/04'), '2027-01-04');
  assert.equal(normalizeNamedDate('Feb 30, 2027'), 'Feb 30, 2027');
  const { summary } = ledger('Date,Channel,Sale Price\n"Jan 4, 2027",eBay,30\n1/14/27,eBay,30\n2027/02/01,eBay,30');
  assert.deepEqual(summary.byMonth.map(m => m.month), ['2027-01', '2027-02']);
  assert.deepEqual(summary.warnings, []);
});

test('unreadable and missing dates are reported instead of quietly becoming Undated', () => {
  const { summary } = ledger('Date,Channel,Sale Price\n2027-02-30,eBay,1\nyesterday,eBay,1\n,eBay,1\n2027-01-05,eBay,1');
  const text = summary.warnings.join(' ');
  assert.match(text, /2 dates could not be read.*"2027-02-30".*"yesterday"/);
  assert.match(text, /1 row has no date/);
  // An exported Undated row is not an unreadable date.
  const back = summarizeLedger(ingestLedgerCsv(toAccountantCsv(summarizeLedger(ingestLedgerCsv('Channel,Sale Price\neBay,1').orders))).orders);
  assert.deepEqual(back.warnings, []);
});

test('negative amounts are reported instead of quietly counting as $0', () => {
  const sale = ledger('Channel,Sale Price,Status\neBay,30,Completed\neBay,-30,Completed').summary;
  assert.match(sale.warnings.join(' '), /1 negative amount was counted as \$0\.00: line 3 Sale Price -30\. For a refund/);
  const cost = ledger('Channel,Sale Price,COGS\neBay,30,(5.00)').summary;
  assert.match(cost.warnings.join(' '), /line 2 COGS \(5\.00\)\. Enter costs as positive numbers/);
});

test('a spreadsheet workbook or PDF gets a save-as-CSV message, not $0 rows', () => {
  const xlsx = ingestLedgerCsv('PK\u0003\u0004\u0014\u0000\u0006\u0000binary stuff');
  assert.equal(xlsx.orders.length, 0);
  assert.match(xlsx.error, /spreadsheet workbook.*CSV/);
  assert.match(ingestLedgerCsv('%PDF-1.7\n...').error, /PDF/);
  assert.match(ingestLedgerCsv('\uFFFD'.repeat(20) + ',x\n1,2').error, /spreadsheet workbook/);
});

test('a Shopify orders export is charged Shopify fees, reads Taxes, and counts each order once', () => {
  const { parsed, summary } = ledger([
    'Name,Email,Financial Status,Created at,Subtotal,Shipping,Taxes,Total,Lineitem quantity,Lineitem name,Lineitem price',
    '#1001,a@b.c,paid,2027-01-04 10:00:00 -0800,40.00,5.00,3.20,48.20,1,Hat,40.00',
    '#1002,a@b.c,paid,2027-01-05 10:00:00 -0800,60.00,0,0,60.00,1,Shirt,20.00',
    '#1002,,,2027-01-05 10:00:00 -0800,,,,,2,Socks,20.00',
    '#1003,a@b.c,refunded,2027-01-06,10.00,0,0,10.00,1,Pin,10.00',
  ].join('\n'));
  assert.equal(parsed.orders.length, 3);
  assert.ok(parsed.orders.every(o => o.channel === 'Shopify'));
  assert.equal(parsed.orders[0].salesTax, '3.20');
  // Shopify Basic: 2.9% of (40 + 5 + 3.20) + $0.30 = $1.70; (60) = $2.04; the refund has no fee.
  assert.equal(summary.totals.platformFeeCents, 170 + 204);
  assert.equal(summary.totals.refundedCount, 1);
  const notes = parsed.columnWarnings.join(' ');
  assert.match(notes, /looks like a Shopify orders export/);
  assert.match(notes, /1 extra line-item row was folded/);
  assert.doesNotMatch(notes, /No Channel column/);
});

test('an Etsy sold-order-items export uses the row Item Total, not the unit Price', () => {
  const { parsed } = ledger('Sale Date,Item Name,Quantity,Price,Item Total,Order ID\n01/04/2027,Mug,2,15.00,30.00,9001');
  assert.equal(parsed.orders[0].salePrice, '30.00');
  assert.equal(parsed.orders[0].channel, 'Etsy');
  assert.equal(parsed.orders[0].date, '2027-01-04');
});

test('an Etsy refund row credits back the fee it returned', () => {
  const parsed = ingestLedgerCsv([
    'Date,Type,Title,Info,Currency,Amount,Fees & Taxes,Net',
    '"January 4, 2027",Sale,Payment for Order #1,,USD,$30.00,-$1.15,$28.85',
    '"January 4, 2027",Fee,Transaction fee: Mug,Order #1,USD,--,-$1.95,-$1.95',
    '"January 6, 2027",Refund,Refund for Order #1,,USD,-$10.00,$0.30,-$9.70',
  ].join('\n'));
  const summary = summarizeLedger(parsed.orders);
  assert.equal(summary.totals.platformFeeCents, 115 + 195 - 30);
  assert.equal(summary.totals.netProfitCents, 2000 - 280);
});

test('a platform with no fee table keeps its own name, 1099-K line and export channel', () => {
  const summary = summarizeLedger(ingestLedgerCsv('Channel,Sale Price,Platform Fee\nMercari,30,\nDepop,20,2\nmercari,10,\nPayPal,3,').orders);
  const lines = reconcile1099k(summary).channels.map(c => [c.label, c.completedGrossCents]);
  assert.deepEqual(lines, [
    ['Mercari (no fee table, 2.9% + $0.30 used)', 4000],
    ['Depop (fees from the file)', 2000],
    ['Direct / Stripe / PayPal (2.9% + $0.30)', 300],
  ]);
  const csv = toAccountantCsv(summary);
  assert.deepEqual(csv.trim().split('\n').slice(1).map(l => l.split(',')[2]), ['Mercari', 'Depop', 'mercari', 'PayPal']);
  const back = summarizeLedger(ingestLedgerCsv(csv).orders);
  assert.deepEqual(reconcile1099k(back).channels.map(c => c.completedGrossCents), [4000, 2000, 300]);
});

test('a platform name with a pipe does not break the Schedule C helper table', () => {
  const md = toScheduleCRunbook(summarizeLedger(ingestLedgerCsv('Channel,Sale Price\n"Fair | Booth 4",10').orders));
  assert.match(md, /\| Fair \\\| Booth 4 \(no fee table/);
});

const shopHeader = 'Name,Financial Status,Created at,Subtotal,Shipping,Taxes,Lineitem name,Refunded Amount,Channel,COGS';
const sale = '#42,paid,2027-01-01,40,5,3.20,Hat,0,Shopify,10';
const extra = '#42,,,,,,Scarf,,,';

test('Shopify line items never add a second payment when Channel is present or rows are sorted', () => {
  for (const lines of [[sale, extra], [extra, sale]]) {
    const { summary } = ledger([shopHeader, ...lines].join('\n'));
    assert.equal(summary.totals.orderCount, 1);
    assert.equal(summary.totals.netProfitCents, 4500 - 170 - 1000);
    assert.deepEqual(ledger(toAccountantCsv(summary)).summary.totals, summary.totals);
  }
});

test('Shopify uncollected orders do not inflate payments, expenses or fee estimates', () => {
  for (const state of ['authorized', 'pending', 'expired', 'voided', 'unpaid']) {
    const pending = sale.replace('#42,paid', '#43,' + state);
    const { parsed, summary } = ledger([shopHeader, sale, pending].join('\n'));
    assert.equal(summary.totals.orderCount, 1, state);
    assert.equal(summary.totals.netProfitCents, 3330);
    assert.match(parsed.columnWarnings.join(' '), /uncollected/i);
    assert.match(ingestLedgerCsv(shopHeader + '\n' + pending).error, /uncollected/i);
  }
});

test('Shopify ambiguous partial payments, extra costs and duplicate totals require reconciliation', () => {
  for (const lines of [[sale.replace('paid', 'partially_paid')], [sale.replace('paid', 'partially_refunded')],
    [sale.replace('Hat,0', 'Hat,5')], [sale, extra + '8'], [sale, sale], [extra], [sale.replace('paid', '')]]) {
    const parsed = ingestLedgerCsv([shopHeader, ...lines].join('\n'));
    assert.match(parsed.error, /Shopify.*line [23]/);
    assert.equal(parsed.orders.length, 0);
  }
});

test('manual ledgers with repeated names still keep independent transactions', () => {
  const {summary} = ledger('Name,Channel,Sale Price\nBuyer,Shopify,40\nBuyer,Shopify,30');
  assert.equal(summary.totals.orderCount, 2);
});
