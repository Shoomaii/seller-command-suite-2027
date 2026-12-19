import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ingestLedgerCsv } from '../src/imports.mjs';
import { reconcile1099k, summarizeLedger } from '../src/engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = name => fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', name), 'utf8');

test('Etsy monthly statement uses the fees on the file and pulls sales tax out of the sale', () => {
  const parsed = ingestLedgerCsv(fixture('etsy-statement.csv'));
  assert.equal(parsed.error, null);
  assert.equal(parsed.format, 'etsy_statement');
  assert.match(parsed.formatLabel, /beta, unverified format/);
  const sale = parsed.orders.find(order => order.sku === '1001' && order.status === 'Completed');
  assert.equal(sale.salePrice, 36.5);
  assert.equal(sale.salesTax, 2.5);
  assert.equal(sale.customFeeOverride, 4.16);
  assert.equal(sale.date, '2026-09-03');
  const refund = parsed.orders.find(order => order.status === 'Refunded');
  assert.equal(refund.salePrice, 20);
  const summary = summarizeLedger(parsed.orders);
  assert.equal(summary.totals.gross1099kCents, 3650);
  assert.equal(summary.totals.platformFeeCents, 416);
});

test('eBay transaction report uses final value fee columns and ignores eBay-collected tax', () => {
  const parsed = ingestLedgerCsv(fixture('ebay-transactions.csv'));
  assert.equal(parsed.error, null);
  assert.equal(parsed.format, 'ebay_transactions');
  const sale = parsed.orders[0];
  assert.equal(sale.salePrice, 100);
  assert.equal(sale.shippingCollected, 10);
  assert.equal(sale.salesTax, 0);
  assert.equal(sale.customFeeOverride, 15.36);
  assert.equal(sale.date, '2026-07-06');
  assert.equal(parsed.orders[1].status, 'Refunded');
  assert.equal(parsed.orders[1].salePrice, 20);
  const missing = ingestLedgerCsv(fixture('ebay-missing-fees.csv'));
  assert.match(missing.error, /Final value fee/);
  assert.equal(missing.orders.length, 0);
});

test('Whatnot weekly orders report uses commission and processing columns', () => {
  const parsed = ingestLedgerCsv(fixture('whatnot-orders.csv'));
  assert.equal(parsed.error, null);
  assert.equal(parsed.format, 'whatnot_orders');
  const sale = parsed.orders[0];
  assert.equal(sale.salePrice, 50);
  assert.equal(sale.shippingCollected, 10);
  assert.equal(sale.customFeeOverride, 6.04);
  assert.equal(sale.shippingPaid, 4);
  assert.equal(sale.cogs, 20);
  assert.equal(sale.date, '2026-09-22');
  assert.equal(parsed.orders.find(order => order.status === 'Refunded').salePrice, 15);
  const tip = parsed.orders.find(order => order.item === 'Tip');
  assert.equal(tip.customFeeOverride, 0);
  assert.equal(summarizeLedger([tip]).totals.platformFeeCents, 0);
});

test('a normal ledger is not mistaken for a marketplace report', () => {
  const parsed = ingestLedgerCsv('Date,Channel,Sale Price\n2027-01-01,Etsy,10\n');
  assert.equal(parsed.format, 'generic');
  assert.equal(parsed.orders.length, 1);
  assert.equal(parsed.orders[0].salePrice, '10');
});

test('a refund of the same eBay order is netted once, so box 1a is $116.20', () => {
  const parsed = ingestLedgerCsv(fixture('ebay-same-order-refund.csv'));
  assert.equal(parsed.error, null);
  assert.equal(parsed.orders.length, 2);
  const jacket = parsed.orders.find(order => order.orderId === '55-100');
  assert.equal(jacket.status, 'Refunded');
  assert.equal(jacket.salePrice, 60);
  assert.equal(jacket.shippingCollected, 8);
  const summary = summarizeLedger(parsed.orders);
  assert.equal(summary.totals.gross1099kCents, 4500);
  assert.equal(summary.totals.netProfitCents, 2885);
  const jacketRow = summary.rows.find(row => row.item === 'Jacket');
  assert.equal(jacketRow.netProfitCents, -965);
  assert.equal(reconcile1099k(summary).totals.estimatedBox1aCents, 11620);
});

test('eBay multi-item orders keep the item rows, and other rows are warned about', () => {
  const parsed = ingestLedgerCsv(fixture('ebay-multi-item.csv'));
  assert.equal(parsed.error, null);
  assert.equal(parsed.orders.length, 1);
  assert.equal(parsed.orders[0].salePrice, 100);
  assert.equal(parsed.orders[0].customFeeOverride, 14.4);
  assert.equal(parsed.orders[0].shippingPaid, 4.5);
  assert.equal(summarizeLedger(parsed.orders).totals.gross1099kCents, 10000);
  const notes = parsed.warnings.join('\n');
  assert.match(notes, /Line 5 \(Shipping label\)/);
  assert.match(notes, /Line 6 \(Other fee\)/);
});

test('a partial Whatnot refund is netted against its order and box 1a counts the original once', () => {
  const full = 'Transaction Type,Order ID,Order Placed At UTC,Listing Title,Buyer Paid,Post Coupon Price,Commission Fee,Payment Processing Fee,Transaction Amount\n'
    + 'Order Earnings,W-9,2026-10-01 00:00:00,Lot,60.00,50.00,4.00,2.04,53.96\n'
    + 'Order Refund,W-9,2026-10-02 00:00:00,Lot,,,,, -12.00\n';
  const parsed = ingestLedgerCsv(full);
  assert.equal(parsed.orders.filter(order => order.status === 'Refunded').length, 0);
  const sale = parsed.orders[0];
  assert.equal(sale.salePrice + sale.shippingCollected, 48);
  const summary = summarizeLedger(parsed.orders);
  assert.equal(summary.totals.gross1099kCents, 4800);
  assert.equal(reconcile1099k(summary).totals.estimatedBox1aCents, 6000);
});

test('listing copy marks Etsy import as beta and does not say a 1099-K comes only above the threshold', () => {
  const listing = fs.readFileSync(path.join(ROOT, 'LISTINGS_ETSY_GUMROAD_PAYHIP.md'), 'utf8');
  assert.match(listing, /beta, unverified format/);
  assert.match(listing, /Payment-card payments have no minimum/);
  assert.doesNotMatch(listing, /only above/);
  const source = fs.readFileSync(path.join(ROOT, 'src', 'imports.mjs'), 'utf8');
  assert.match(source, /eBay Community posts/);
  assert.doesNotMatch(source, /eBay's transaction-report field list/);
});

test('npm run package builds a workbench-only zip with no sibling tools', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'package_suite.mjs')], {
    cwd: ROOT,
    env: { ...process.env, SUITE_CHECKOUT_URL: '' },
  });
  const listing = execFileSync('python3', ['-c', `
import zipfile
zf = zipfile.ZipFile(${JSON.stringify(path.join(ROOT, 'release', '2027-seller-profit-fee-workbench.zip'))})
print('\\n'.join(sorted(zf.namelist())))
`], { encoding: 'utf8' });
  const names = listing.trim().split('\n');
  assert.deepEqual(names, [
    '2027-seller-profit-fee-workbench.html',
    'LICENSE.txt',
    'README.txt',
    'START-HERE.html',
    'templates/2027-reseller-sales-template.csv',
  ]);
  assert.equal(names.some(name => /duty|shopify-redirect|invoice/i.test(name)), false);
});

const EBAY_HEAD = 'Transaction creation date,Type,Order number,Item title,Quantity,Item subtotal,Shipping and handling,Seller collected tax,Final Value Fee - fixed,Final Value Fee - variable,Gross transaction amount,Net amount';
const ebayCsv = (...rows) => [EBAY_HEAD, ...rows].join('\n') + '\n';
const ORDER_100 = '"Oct 12, 2026",Order,11-9,A,1,100.00,0.00,0.00,0.40,13.60,100.00,86.00';
const ORDER_40 = '"Oct 12, 2026",Order,11-4,A,1,40.00,0.00,0.00,0.40,5.40,40.00,34.20';

test('eBay Hold and Payout rows are not counted as fees', () => {
  const parsed = ingestLedgerCsv(ebayCsv(
    ORDER_100,
    '"Oct 13, 2026",Hold,11-9,--,--,--,--,--,--,--,--,-86.00',
    '"Oct 15, 2026",Payout,--,--,--,--,--,--,--,--,--,-86.00',
  ));
  assert.equal(parsed.error, null);
  assert.equal(parsed.orders.length, 1);
  assert.equal(parsed.orders[0].customFeeOverride, 14);
  const summary = summarizeLedger(parsed.orders);
  assert.equal(summary.totals.platformFeeCents, 1400);
  assert.equal(summary.totals.netProfitCents, 8600);
  assert.equal(summary.totals.gross1099kCents, 10000);
  const notes = parsed.warnings.join('\n');
  assert.match(notes, /Line 3 \(Hold\).*not counted/);
  assert.match(notes, /Line 4 \(Payout\).*not counted/);
});

test('eBay On hold is not a fee, and a subscription Charge is a separate account expense', () => {
  const parsed = ingestLedgerCsv(ebayCsv(
    ORDER_100,
    '"Oct 13, 2026",On hold,11-9,--,--,--,--,--,--,-86.00',
    '"Oct 15, 2026",Charge,--,Subscription,--,--,--,--,--,-27.95',
  ));
  assert.equal(parsed.error, null);
  const sale = parsed.orders.find(order => order.orderId === '11-9');
  assert.equal(sale.customFeeOverride, 14);
  const expense = parsed.orders.find(order => /account expense/.test(order.item));
  assert.ok(expense, 'subscription charge is its own row');
  assert.match(expense.item, /Subscription/);
  assert.equal(expense.salePrice, 0);
  assert.equal(expense.customFeeOverride, 27.95);
  const summary = summarizeLedger(parsed.orders);
  assert.equal(summary.rows.find(row => row.item === 'A').platformFeeCents, 1400);
  assert.equal(summary.totals.platformFeeCents, 4195);
  assert.equal(summary.totals.gross1099kCents, 10000);
  assert.match(parsed.warnings.join('\n'), /Line 3 \(On hold\).*not counted/);
  assert.match(parsed.warnings.join('\n'), /Line 4 \(Charge\) is an account-level charge.*separate account expense/);
});

test('an eBay fee row with no order number is an account expense, while order-linked label and fee rows stay on the order', () => {
  const parsed = ingestLedgerCsv(ebayCsv(
    ORDER_40,
    '"Oct 12, 2026",Shipping label,--,USPS,--,-4.50,--,--,--,--,--,-4.50',
    '"Oct 13, 2026",Other fee,11-4,Promoted listing,--,--,--,--,--,--,--,-2.00',
    '"Oct 25, 2026",Other fee,--,Store subscription,--,--,--,--,--,--,--,-27.95',
  ));
  const sale = parsed.orders.find(order => order.orderId === '11-4');
  assert.equal(sale.shippingPaid, 4.5);
  assert.equal(sale.customFeeOverride, 7.8);
  const expense = parsed.orders.find(order => /account expense/.test(order.item));
  assert.equal(expense.customFeeOverride, 27.95);
});

test('an eBay Claim is netted against its order like a refund and does not raise box 1a', () => {
  const parsed = ingestLedgerCsv(ebayCsv(
    ORDER_40,
    '"Oct 20, 2026",Claim,11-4,A,1,-40.00,0.00,0.00,0.00,0.00,-40.00,-40.00',
  ));
  assert.equal(parsed.error, null);
  assert.equal(parsed.orders.length, 1);
  assert.equal(parsed.orders[0].status, 'Refunded');
  const summary = summarizeLedger(parsed.orders);
  assert.equal(summary.totals.gross1099kCents, 0);
  assert.equal(reconcile1099k(summary).totals.estimatedBox1aCents, 4000);
  assert.match(parsed.warnings.join('\n'), /Order 11-4: a refund of \$40\.00 was netted/);
});

test('a partial eBay Claim, or a Claim with the amount only in Net, is netted too', () => {
  const partial = ingestLedgerCsv(ebayCsv(
    ORDER_40,
    '"Oct 20, 2026",Claim,11-4,A,1,-15.00,0.00,0.00,0.00,0.00,-15.00,-15.00',
  ));
  let summary = summarizeLedger(partial.orders);
  assert.equal(summary.totals.gross1099kCents, 2500);
  assert.equal(reconcile1099k(summary).totals.estimatedBox1aCents, 4000);

  const netOnly = ingestLedgerCsv(ebayCsv(
    ORDER_40,
    '"Oct 20, 2026",Claim,11-4,A,1,--,--,--,--,--,-40.00,-40.00',
  ));
  summary = summarizeLedger(netOnly.orders);
  assert.equal(summary.totals.gross1099kCents, 0);
  assert.equal(reconcile1099k(summary).totals.estimatedBox1aCents, 4000);

  const credit = ingestLedgerCsv(ebayCsv(
    ORDER_40,
    '"Oct 20, 2026",Claim,11-4,A,1,--,--,--,--,--,--,40.00',
  ));
  summary = summarizeLedger(credit.orders);
  assert.equal(summary.totals.gross1099kCents, 4000);
  assert.match(credit.warnings.join('\n'), /Line 3 \(Claim\) is a credit/);
});

test('eBay import warnings survive when the file has no order rows', () => {
  const parsed = ingestLedgerCsv(ebayCsv(
    '"Oct 12, 2026",Payout,--,--,--,--,--,--,--,--,--,-86.00',
    '"Oct 13, 2026",Hold,11-9,--,--,--,--,--,--,--,-86.00',
    '"Oct 14, 2026",Shipping label,--,USPS,--,-7.10,--,--,--,--,--,-7.10',
  ));
  assert.match(parsed.error, /No eBay order rows/);
  assert.equal(parsed.orders.length, 0);
  const notes = (parsed.columnWarnings || []).join('\n');
  assert.match(notes, /Line 2 \(Payout\).*not counted/);
  assert.match(notes, /Line 3 \(Hold\).*not counted/);
  assert.match(notes, /Line 4 \(Shipping label\) was skipped/);
  const build = fs.readFileSync(path.join(ROOT, 'scripts', 'build.mjs'), 'utf8');
  assert.match(build, /showError\(parsed\.error\);\n\s+showWarnings\(parsed\.columnWarnings \|\| \[\]\);/);
});

test('the intro paragraph marks the Etsy statement import as beta', () => {
  for (const file of ['scripts/build.mjs', 'public/index.html']) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.match(text, /drop an Etsy monthly statement \(beta, unverified format\)/);
  }
});

test('an eBay label or fee for an order that is not in the file keeps its cost on its own row', () => {
  const parsed = ingestLedgerCsv(ebayCsv(
    ORDER_40,
    '"Oct 13, 2026",Other fee,11-77,Promoted listing,--,--,--,--,--,--,--,-2.00',
    '"Oct 13, 2026",Shipping label,11-77,USPS,--,-4.50,--,--,--,--,--,-4.50',
  ));
  const sale = parsed.orders.find(order => order.orderId === '11-4');
  assert.equal(sale.customFeeOverride, 5.8);
  assert.equal(sale.shippingPaid, 0);
  const summary = summarizeLedger(parsed.orders);
  assert.equal(summary.totals.platformFeeCents, 780);
  assert.equal(summary.totals.shipPaidCents, 450);
  assert.equal(summary.totals.netProfitCents, 2770);
  assert.match(parsed.warnings.join('\n'), /order 11-77, which is not in this file/);
});

test('a real-layout eBay report with note lines above the header is read as an eBay report', () => {
  const parsed = ingestLedgerCsv(fixture('ebay-booksready-sample.csv'));
  assert.equal(parsed.error, null);
  assert.equal(parsed.format, 'ebay_transactions');
  assert.equal(parsed.orders.some(order => !order.item), false, 'no blank rows');
  const summary = summarizeLedger(parsed.orders);
  // Gross sales 28 + 1,200 + 83.66 + 84.15 = 1,395.81, minus the $15 claim on the vase.
  assert.equal(summary.totals.gross1099kCents, 138081);
  // Fees: final value 180.68 + international 5.40 + regulatory 0.60 + separate fee rows 9.05 + label 8.25.
  assert.equal(summary.totals.platformFeeCents + summary.totals.shipPaidCents, 20398);
  const multi = parsed.orders.find(order => order.orderId === '02-00002-00002');
  assert.equal(Math.round((multi.salePrice + multi.shippingCollected) * 100), 8366);
  assert.equal(multi.customFeeOverride, 12.96, 'item-row fees 8.86 plus the $4.10 promoted fee listed above the order');
  const vase = parsed.orders.find(order => order.orderId === '01-00001-00001');
  assert.equal(vase.shippingPaid, 8.25, 'label listed above its order, after a claim row for the same order');
  assert.match(parsed.warnings.join('\n'), /11 note lines above the header/);
});

test('Etsy and Whatnot reports with note lines above the header are still detected', () => {
  for (const [name, format] of [['etsy-statement', 'etsy_statement'], ['whatnot-orders', 'whatnot_orders']]) {
    const plain = ingestLedgerCsv(fixture(`${name}.csv`));
    const withNotes = ingestLedgerCsv(`"Notes"\n"Exported on Oct 1"\n\n${fixture(`${name}.csv`)}`);
    assert.equal(withNotes.format, format);
    assert.deepEqual(summarizeLedger(withNotes.orders).totals, summarizeLedger(plain.orders).totals);
  }
});

function legacyReport(...lines) {
  return ingestLedgerCsv([
    'Type,Order number,Legacy order ID,Item subtotal,Final Value Fee - fixed,Net amount',
    ...lines,
  ].join('\n'));
}

test('eBay placeholders preserve the legacy link and a partial refund counts the original once', () => {
  for (const blank of ['--', '-', '—', 'N/A', '']) {
    const parsed = legacyReport(
      `Refund,${blank},L1,-12,0,-12`,
      `Order,${blank},L1,40,2,38`,
    );
    const summary = summarizeLedger(parsed.orders);
    assert.equal(summary.totals.gross1099kCents, 2800);
    assert.equal(reconcile1099k(summary).totals.estimatedBox1aCents, 4000);
    assert.equal(summary.totals.netProfitCents, 2600);
    assert.deepEqual(parsed.orders.map(o => o.orderId), ['L1']);
  }
});

test('eBay claims, labels and fees with only a legacy ID follow the identified sale in either order', () => {
  const rows = ['Claim,--,L1,-40,0,-40', 'Shipping label,--,L1,--,--,-4.5',
    'Other fee,--,L1,--,--,-1', 'Order,A,L1,40,2,38', 'Order,B,L2,20,1,19'];
  for (const input of [rows, [...rows].reverse()]) {
    const { orders } = legacyReport(...input);
    assert.equal(orders.length, 2);
    const a = orders.find(o => o.orderId === 'A');
    const b = orders.find(o => o.orderId === 'B');
    assert.deepEqual([a.status, a.shippingPaid, a.customFeeOverride], ['Refunded', 4.5, 3]);
    assert.deepEqual([b.status, b.shippingPaid, b.customFeeOverride], ['Completed', 0, 1]);
  }
});

test('eBay ambiguous legacy links and unnumbered postage do not charge an arbitrary sale', () => {
  const { orders, warnings } = legacyReport('Order,A,L1,40,2,38', 'Order,B,L1,20,1,19',
    'Shipping label,--,L1,--,--,-3', 'Shipping label,--,--,--,--,-4');
  assert.deepEqual(orders.filter(o => o.orderId).map(o => o.shippingPaid), [0, 0]);
  assert.equal(orders.reduce((sum, o) => sum + o.shippingPaid, 0), 7);
  assert.match(warnings.join(' '), /ambiguous/i);
});

test('Whatnot refunds follow the matching SKU even when other lines come first', () => {
  const header = 'Transaction Type,Order ID,SKU,Buyer Paid,Post Coupon Price,Transaction Amount';
  const a = 'Order Earnings,W1,A,10,10,';
  const b = 'Order Earnings,W1,B,30,28,';
  const r = 'Order Refund,W1,B,,,-25';
  for (const rows of [[a, b, r], [r, b, a], [b, r, a]]) {
    const parsed = ingestLedgerCsv([header, ...rows].join('\n'));
    const totals = reconcile1099k(summarizeLedger(parsed.orders)).totals;
    assert.equal(totals.completedGrossCents, 1500);
    assert.equal(totals.refundedGrossCents, 2500);
    assert.equal(totals.estimatedBox1aCents, 4000);
    const bySku = Object.fromEntries(parsed.orders.map(x => [x.sku, x]));
    assert.equal(bySku.A.salePrice, 10);
    assert.equal(bySku.B.salePrice, 3);
    assert.equal(bySku.B.shippingCollected, 2);
  }
});

test('Repeated and order-wide refunds conserve cents across all sales, including shipping', () => {
  const base = 'Transaction Type,Order ID,SKU,Buyer Paid,Post Coupon Price,Transaction Amount\n'
    + 'Order Earnings,W1,A,10,10,\nOrder Earnings,W1,B,30,28,\n';
  for (const [sku, value, remaining] of [['', '24.99', 1501], ['B', '35.00', 500], ['', '40.00', 0], ['', '42.00', 0]]) {
    const parsed = ingestLedgerCsv(base + 'Order Refund,W1,' + sku + ',,,-20\nOrder Refund,W1,' + sku + ',,,-' + (Number(value) - 20).toFixed(2));
    const totals = reconcile1099k(summarizeLedger(parsed.orders)).totals;
    assert.equal(totals.completedGrossCents, remaining);
    assert.equal(totals.refundedGrossCents, 4000 - remaining);
    assert.equal(totals.estimatedBox1aCents, 4000);
    assert.equal(parsed.warnings.some(w => /larger than/.test(w)), value === '42.00');
    if (remaining) assert.ok(parsed.warnings.some(w => /allocat/i.test(w)));
  }
});

test('Whatnot placeholder order IDs do not link unrelated transactions', () => {
  for (const id of ['--', '-', '—', '']) {
    const parsed = ingestLedgerCsv('Transaction Type,Order ID,SKU,Buyer Paid,Post Coupon Price,Transaction Amount\n'
      + `Order Earnings,${id},A,10,10,\nOrder Refund,${id},B,,,-5`);
    assert.deepEqual(parsed.orders.map(x => [x.sku, x.salePrice]), [['A', 10], ['B', 5]]);
  }
});

test('Duplicate SKUs use a flagged proportional split and distinct SKU credits take priority', () => {
  const header = 'Transaction Type,Order ID,SKU,Buyer Paid,Post Coupon Price,Transaction Amount';
  const lines = ['Order Earnings,W,X,10,10,', 'Order Earnings,W,X,30,30,', 'Order Earnings,W,Y,20,20,'];
  const refunds = ['Order Refund,W,X,,,-20', 'Order Refund,W,Y,,,-20'];
  for (const rows of [[...lines, ...refunds], [...refunds, ...lines].reverse(), [...refunds, ...lines]]) {
    const parsed = ingestLedgerCsv([header, ...rows].join('\n'));
    assert.ok(parsed.warnings.some(w => /allocat/i.test(w)));
    assert.deepEqual(parsed.orders.filter(x => x.status === 'Completed').map(x => x.salePrice).sort((a, b) => a - b), [5, 15]);
    assert.equal(parsed.orders.find(x => x.sku === 'Y').status, 'Refunded');
  }
});

test('marketplace headers determine the separator even when notes use other punctuation', () => {
  for (const [file, format] of [
    ['ebay-transactions', 'ebay_transactions'],
    ['etsy-statement', 'etsy_statement'],
    ['whatnot-orders', 'whatnot_orders'],
  ]) {
    const csv = fixture(file + '.csv');
    const expected = ingestLedgerCsv(csv).orders;
    for (const delimiter of [',', ';']) {
      const note = delimiter === ',' ? 'Export; check totals' : 'December 1, 2026';
      // Leave the comma inside the quoted Etsy date alone.
      const report = csv.replace(/"[^"]*"|,/g, token => token === ',' ? delimiter : token);
      const result = ingestLedgerCsv(note + '\r\n\r\n' + report);
      assert.equal(result.format, format);
      assert.deepEqual(result.orders, expected);
      assert.equal(result.delimiter, delimiter);
    }
  }
});

test('eBay decimal commas and the line number survive a dated preamble', () => {
  const parsed = ingestLedgerCsv('Generated December 1, 2026\nType;Order number;Item subtotal;Final value fee - fixed\nOrder;E1;10,00;0,40\nPayout;E2;10,00;0');
  assert.equal(parsed.orders.length, 1);
  assert.equal(parsed.orders[0].salePrice, 10);
  assert.equal(parsed.orders[0].customFeeOverride, 0.40);
  assert.match(parsed.warnings.join(' '), /Line 4 .Payout/);
  assert.equal(parsed.delimiter, ';');
});

test('an item or SKU that names an export column cannot replace the ledger header', () => {
  for (const price of ['Sale Price', 'Subtotal', 'Sold For']) {
    const parsed = ingestLedgerCsv('Date,Channel,Item,SKU,' + price +
      '\n2026-01-01,Etsy,Pin,A,5\n2026-01-02,Etsy,Item subtotal,Type,6');
    assert.equal(parsed.format, 'generic');
    assert.deepEqual(parsed.orders.map(o => Number(o.salePrice)), [5, 6]);
  }
});

test('Whatnot preserves fully discounted items and distinguishes missing item prices', () => {
  const parsed = ingestLedgerCsv('Transaction Type,Post Coupon Price,Original Item Price,Buyer Paid\n' +
    'Order Earnings,0.00,15,5\nOrder Earnings,--,15,20\nOrder Earnings,,,7');
  assert.deepEqual(parsed.orders.map(o => [o.salePrice, o.shippingCollected]), [[0, 5], [15, 5], [7, 0]]);
});

test('Whatnot flags unreadable fee taxes instead of losing the other tax silently', () => {
  const parsed = ingestLedgerCsv('Transaction Type,Buyer Paid,Commission Fee,Tax on Commission,Tax on Payment Processing Fee\n' +
    'Order Earnings,20,2,0.50,invalid\nOrder Earnings,25,2,invalid,0.10\nOrder Earnings,10,1,0.20,0.05');
  assert.deepEqual(parsed.orders.map(o => o.customFeeOverride), [1.25]);
  assert.match(parsed.warnings.join(' '), /Line 2 .*skipped/);
  assert.match(parsed.warnings.join(' '), /Line 3 .*skipped/);
});

test('Whatnot reports each unreadable adjustment even if no orders remain', () => {
  const header = 'Transaction Type,Buyer Paid,Transaction Amount,Tax on Commission\n';
  const rows = 'Order Refund,,oops,\nTips,,oops,\nShipping Charge,,oops,\nOrder Earnings,20,,oops';
  for (const valid of ['', '\nOrder Earnings,10,,0']) {
    const parsed = ingestLedgerCsv(header + rows + valid);
    assert.equal(parsed.orders.length, valid ? 1 : 0);
    assert.equal(Boolean(parsed.error), !valid);
    for (const line of [2, 3, 4, 5]) {
      assert.ok(parsed.columnWarnings.some(w => w.includes('Line ' + line + ' ') && w.includes('skipped')));
    }
  }
});
