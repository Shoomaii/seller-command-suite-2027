import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ingestLedgerCsv } from '../src/imports.mjs';
import { summarizeLedger } from '../src/engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = name => fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', name), 'utf8');

test('Etsy monthly statement uses the fees on the file and pulls sales tax out of the sale', () => {
  const parsed = ingestLedgerCsv(fixture('etsy-statement.csv'));
  assert.equal(parsed.error, null);
  assert.equal(parsed.format, 'etsy_statement');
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
