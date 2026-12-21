import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { summarizeLedger, toAccountantCsv, reconcile1099k } from '../src/engine.mjs';
import { ingestLedgerCsv } from '../src/imports.mjs';

const reload = ledger => summarizeLedger(ingestLedgerCsv(toAccountantCsv(ledger)).orders);
test('CSV preserves a net sale, the original gross and the fee paid', () => {
  const before = summarizeLedger([{channel: 'ebay', salePrice: 12, reportedRefundCents: 800,
    customFeeOverride: 0.25, item: 'Card, "blue"', sku: '001'}]);
  const after = reload(before);
  assert.equal(after.totals.netProfitCents, 1175);
  assert.equal(reconcile1099k(after).totals.estimatedBox1aCents, 2000);
  assert.equal(after.rows[0].item, 'Card, "blue"');
  assert.equal(after.rows[0].sku, '001');
  assert.deepEqual(reload(after).totals, after.totals);
});
for (const name of readdirSync('tests/fixtures').filter(n => n.endsWith('.csv') && n !== 'ebay-missing-fees.csv')) {
  test('Accountant round trip for ' + name, () => {
    const parsed = ingestLedgerCsv(readFileSync('tests/fixtures/' + name, 'utf8'));
    assert.ok(parsed.orders?.length, parsed.error);
    const ledger = summarizeLedger(parsed.orders);
    const back = reload(ledger);
    assert.deepEqual(back.totals, ledger.totals);
    assert.deepEqual(reconcile1099k(back).totals, reconcile1099k(ledger).totals);
  });
}
test('Unknown store named Constructor uses warned direct fallback', () => {
  const ledger = summarizeLedger([{channel: 'Constructor', salePrice: 10}]);
  assert.equal(ledger.totals.netProfitCents, 941);
  assert.match(ledger.warnings.join(' '), /Constructor/);
});
test('Whatnot placeholders fall through for refunds, tips and shipping, explicit zero stays zero', () => {
  const parsed = ingestLedgerCsv(`Transaction Type,Transaction Amount,Buyer Paid,Post Coupon Price,Shipping Fee,Commission Fee
Order Refund,--,—,14,,
Tips,-,5,,,
Shipping Charge,—,,,-3,
Tips,0,20,,,`);
  assert.equal(parsed.orders.length, 3);
  const ledger = summarizeLedger(parsed.orders);
  assert.equal(ledger.totals.refundedGrossCents, 1400);
  assert.equal(ledger.totals.netProfitCents, 200);
});
test('A placeholder does not mask alternate shipping or the date of a marketplace payment', () => {
  const ebay = ingestLedgerCsv(`Transaction creation date,Date,Type,Item subtotal,Shipping and handling,Postage and packaging,Final value fee - fixed
--,2026-08-01,Order,7,--,2,0.25`);
  assert.equal(summarizeLedger(ebay.orders).totals.netProfitCents, 875);
  assert.equal(ebay.orders[0].date, '2026-08-01');
  const tip = ingestLedgerCsv(`Transaction Type,Order Placed At UTC,Transaction Completed At UTC,Buyer Paid
Tips,—,2026-09-01 04:00:00,5`);
  assert.equal(tip.orders[0].date, '2026-09-01');
});
test('A supplied zero fee is not described as a fallback charge', () => {
  const ledger = summarizeLedger(ingestLedgerCsv('Channel,Sale Price,Platform Fee\nCraft fair,10,0').orders);
  assert.equal(ledger.totals.netProfitCents, 1000);
  assert.doesNotMatch(ledger.warnings.join(' '), /charged Direct/);
});
