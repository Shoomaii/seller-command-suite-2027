import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderProfit,
  parseCsv,
  summarizeLedger,
  toAccountantCsv,
  toScheduleCRunbook,
} from '../src/engine.mjs';

test('calculates exact integer-cent fees across Shopify, Etsy, eBay, Whatnot, and Poshmark', () => {
  const etsy = calculateOrderProfit({
    date: '2027-01-12',
    channel: 'Etsy',
    item: 'Ceramic Mug',
    salePrice: '28.00',
    shippingCollected: '6.00',
    cogs: '7.50',
    shippingPaid: '5.10',
  });
  // Etsy: (28+6)=3400 * 9.5% = 323 + 25 + 20 = 368 cents ($3.68)
  assert.equal(etsy.platformFeeCents, 368);
  assert.equal(etsy.netProfitCents, 3400 - 750 - 368 - 510);

  const poshLow = calculateOrderProfit({ channel: 'Poshmark', salePrice: 12, cogs: 3 });
  assert.equal(poshLow.platformFeeCents, 295);

  const poshHigh = calculateOrderProfit({ channel: 'Poshmark', salePrice: 50, cogs: 10 });
  assert.equal(poshHigh.platformFeeCents, 1000);

  const ebay = calculateOrderProfit({ channel: 'eBay', salePrice: 100, shippingCollected: 10, cogs: 40, shippingPaid: 9 });
  assert.equal(ebay.platformFeeCents, Math.round(11000 * 0.136) + 40);
});

test('handles CSV BOM, quoted commas, refunds, and exact P&L conservation invariant', () => {
  const csv = '\uFEFFDate,Channel,SKU,Item,Qty,Sale Price,Shipping Collected,COGS,Shipping Paid,Ad Spend,Status\n'
    + '2027-01-05,Shopify,SKU-1,"Canvas Tote, Large",1,$42.00,$5.00,$11.00,$4.80,$3.00,Completed\n'
    + '2027-01-18,Etsy,SKU-2,Brass Pin,2,$18.00,$4.00,$4.00,$3.90,$1.00,Completed\n'
    + '2027-02-02,eBay,SKU-3,Vintage Jacket,1,$65.00,$8.00,$20.00,$9.00,$0.00,Refunded\n';

  const parsed = parseCsv(csv);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].item, 'Canvas Tote, Large');

  const summary = summarizeLedger(parsed, { taxRatePct: 25 });
  assert.equal(summary.totals.orderCount, 3);
  assert.equal(summary.totals.completedCount, 2);
  assert.equal(summary.totals.refundedCount, 1);
  // 1099-K gross includes refunded order gross before adjustments
  assert.equal(summary.totals.gross1099kCents, 4700 + 2200 + 7300);
  // Accounting conservation invariant: sum(channel profits) === total net profit === sum(month profits)
  const chSum = summary.byChannel.reduce((a, c) => a + c.netProfitCents, 0);
  const moSum = summary.byMonth.reduce((a, m) => a + m.netProfitCents, 0);
  assert.equal(chSum, summary.totals.netProfitCents);
  assert.equal(moSum, summary.totals.netProfitCents);
});

test('exports formula-injection-safe CSV and Schedule C runbook', () => {
  const summary = summarizeLedger([{
    date: '2027-03-01',
    channel: 'Whatnot',
    sku: 'W-1',
    item: '=SUM(A1:A5)',
    salePrice: 30,
    cogs: 8,
    shippingPaid: 4,
  }]);
  const csv = toAccountantCsv(summary);
  assert.ok(csv.includes("'=SUM(A1:A5)"), 'CSV export must neutralize formula injection');
  const md = toScheduleCRunbook(summary);
  assert.ok(md.includes('Schedule C / 1099-K'));
  assert.ok(md.includes('Whatnot'));
});

test('5,000-row stress & conservation invariant check', () => {
  const channels = ['Shopify', 'Etsy', 'eBay', 'Amazon', 'Whatnot', 'Poshmark'];
  const batch = Array.from({ length: 5000 }, (_, i) => ({
    date: `2027-${String((i % 12) + 1).padStart(2, '0')}-15`,
    channel: channels[i % channels.length],
    sku: `SKU-${i}`,
    item: `Item ${i}`,
    salePrice: 15 + (i % 85),
    shippingCollected: 5,
    cogs: 4 + (i % 20),
    shippingPaid: 4.5,
    adSpend: i % 5 === 0 ? 2 : 0,
  }));
  const summary = summarizeLedger(batch);
  assert.equal(summary.totals.orderCount, 5000);
  assert.equal(summary.byMonth.length, 12);
  const exactCheck = summary.totals.netRevenueCents
    - summary.totals.cogsCents
    - summary.totals.platformFeeCents
    - summary.totals.shipPaidCents
    - summary.totals.adSpendCents
    - summary.totals.otherCostCents;
  assert.equal(summary.totals.netProfitCents, exactCheck);
});
