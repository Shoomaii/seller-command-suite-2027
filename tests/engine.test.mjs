import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderProfit,
  extractMonthKey,
  parseCsv,
  parseCsvWithMeta,
  summarizeLedger,
  toAccountantCsv,
  toCents,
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

  // Bugbot regression: Poshmark $0 sale with shipping collected must NOT charge $2.95 flat fee
  const poshZeroSale = calculateOrderProfit({ channel: 'Poshmark', salePrice: 0, shippingCollected: 7.97 });
  assert.equal(poshZeroSale.platformFeeCents, 0);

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

test('exports formula-injection-safe CSV while preserving numeric negative profits for Excel SUM()', () => {
  const summary = summarizeLedger([
    {
      date: '2027-03-01',
      channel: 'Whatnot',
      sku: 'W-1',
      item: '=SUM(A1:A5)',
      salePrice: 30,
      cogs: 8,
      shippingPaid: 4,
    },
    {
      date: '2027-03-02',
      channel: 'eBay',
      sku: 'E-2',
      item: 'Loss Leader\r=1+1',
      salePrice: 10,
      cogs: 25,
      shippingPaid: 5,
    },
  ]);
  const csv = toAccountantCsv(summary);
  assert.ok(csv.includes("'=SUM(A1:A5)"), 'CSV export must neutralize formula injection');
  // Embedded CR must be quoted inside RFC 4180 quotes
  assert.ok(csv.includes('"Loss Leader\r=1+1"'), 'Embedded CR must be quoted in CSV');
  // Negative Net Profit, Margin %, and ROI % must stay unprefixed numeric strings for Excel SUM()
  const lines = csv.trim().split('\n');
  assert.ok(!lines[2].includes("'-"), `Negative numeric fields must not be apostrophe-prefixed: ${lines[2]}`);
  assert.ok(lines[2].includes(',-21.76,'), `Expected exact numeric negative net profit in CSV: ${lines[2]}`);

  const md = toScheduleCRunbook(summary);
  assert.ok(md.includes('Schedule C / 1099-K'));
  assert.ok(md.includes('Whatnot'));
});

test('Bugbot regressions: header punctuation, unquoted inches, semicolon EU CSV, bad dates, non-finite qty, unclosed quotes', () => {
  // 1. Header punctuation: Sale Price ($) -> sale_price
  const hdrCsv = 'Date,Channel,Item,Sale Price ($),COGS ($)\n2027-04-01,Shopify,24" Monitor,199.99,90.00\n';
  const hdrRes = parseCsvWithMeta(hdrCsv);
  assert.equal(hdrRes.unclosedQuote, false);
  assert.equal(hdrRes.orders.length, 1);
  assert.equal(hdrRes.orders[0].item, '24" Monitor');
  assert.equal(toCents(hdrRes.orders[0].salePrice), 19999);

  // 2. Semicolon-delimited European CSV with decimal commas
  const euCsv = 'Date;Channel;Item;Sale Price;COGS\n01/15/2027;Etsy;Linen Scarf;"45,00";"1.250,50"\n';
  const euRes = parseCsvWithMeta(euCsv);
  assert.equal(euRes.delimiter, ';');
  assert.equal(euRes.orders.length, 1);
  assert.equal(toCents(euRes.orders[0].salePrice), 4500);
  assert.equal(toCents(euRes.orders[0].cogs), 125050);
  const euProfit = calculateOrderProfit(euRes.orders[0]);
  assert.equal(euProfit.month, '2027-01');

  // 3. Calendar date validation: reject impossible dates
  assert.equal(extractMonthKey('2027-99-99'), 'Undated');
  assert.equal(extractMonthKey('2027-02-30'), 'Undated');
  assert.equal(extractMonthKey('13/40/2027'), 'Undated');
  assert.equal(extractMonthKey('02/28/2027'), '2027-02');

  // 4. Infinite / extreme qty must never poison Etsy listing fees with Infinity/NaN
  const infQty = calculateOrderProfit({ channel: 'Etsy', salePrice: 50, qty: Infinity });
  assert.equal(infQty.qty, 1);
  assert.ok(Number.isFinite(infQty.platformFeeCents));
  assert.ok(Number.isFinite(infQty.netProfitCents));

  const hugeQty = calculateOrderProfit({ channel: 'Etsy', salePrice: 50, qty: 999999999 });
  assert.equal(hugeQty.qty, 1_000_000);

  // 5. Unclosed quote detection
  const broken = parseCsvWithMeta('Date,Channel,Item,Sale Price\n2027-01-01,Shopify,"Unclosed item,20.00\n');
  assert.equal(broken.unclosedQuote, true);

  // 6. Zero revenue/cost flags for N/A margin/ROI rendering
  const zeroRow = calculateOrderProfit({ channel: 'Shopify', salePrice: 0, cogs: 0 });
  assert.equal(zeroRow.hasMargin, false);
  assert.equal(zeroRow.hasRoi, false);
});

test('500-case randomized property fuzz + 10,000-row scale & conservation invariant check', () => {
  const channels = ['Shopify', 'Shopify Grow', 'Etsy', 'Etsy Offsite', 'eBay', 'Amazon', 'Whatnot', 'Poshmark', 'Stripe'];
  let seed = 20271128;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  for (let trial = 0; trial < 500; trial += 1) {
    const n = 1 + Math.floor(rand() * 12);
    const batch = Array.from({ length: n }, (_, i) => ({
      date: rand() < 0.8 ? `2027-${String(1 + Math.floor(rand() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}` : 'bad-date',
      channel: channels[Math.floor(rand() * channels.length)],
      sku: `SKU-${trial}-${i}`,
      item: `Item ${i}`,
      qty: rand() < 0.05 ? Infinity : 1 + Math.floor(rand() * 5),
      salePrice: (rand() * 250).toFixed(2),
      shippingCollected: (rand() * 15).toFixed(2),
      cogs: (rand() * 100).toFixed(2),
      shippingPaid: (rand() * 18).toFixed(2),
      adSpend: (rand() * 20).toFixed(2),
      otherCosts: (rand() * 5).toFixed(2),
      status: rand() < 0.15 ? 'Refunded' : 'Completed',
    }));
    const summary = summarizeLedger(batch, { taxRatePct: rand() * 65 });
    assert.ok(Number.isSafeInteger(summary.totals.netProfitCents));
    const exact = summary.totals.netRevenueCents
      - summary.totals.cogsCents
      - summary.totals.platformFeeCents
      - summary.totals.shipPaidCents
      - summary.totals.adSpendCents
      - summary.totals.otherCostCents;
    assert.equal(summary.totals.netProfitCents, exact);
    assert.equal(summary.byChannel.reduce((a, c) => a + c.netProfitCents, 0), summary.totals.netProfitCents);
    assert.equal(summary.byMonth.reduce((a, m) => a + m.netProfitCents, 0), summary.totals.netProfitCents);
  }

  // 10,000-row scale check
  const t0 = performance.now();
  const large = Array.from({ length: 10000 }, (_, i) => ({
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
  const summary = summarizeLedger(large);
  const csv = toAccountantCsv(summary);
  const elapsedMs = performance.now() - t0;
  assert.equal(summary.totals.orderCount, 10000);
  assert.equal(summary.byMonth.length, 12);
  assert.ok(csv.length > 500000);
  assert.ok(elapsedMs < 3000, `10k-row summarize+CSV too slow: ${elapsedMs.toFixed(1)}ms`);
});
