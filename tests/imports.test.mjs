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
