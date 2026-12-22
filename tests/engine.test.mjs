import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  calculateOrderProfit,
  extractMonthKey,
  parseCsv,
  parseCsvWithMeta,
  reconcile1099k,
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
  // Completed payments match the channel table: the refunded eBay order is excluded.
  assert.equal(summary.totals.gross1099kCents, 4700 + 2200);
  assert.equal(summary.totals.refundedGrossCents, 7300);
  assert.equal(summary.byChannel.reduce((a, c) => a + c.grossCents, 0), summary.totals.gross1099kCents);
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
  // eBay $10.00 order: 13.6% = $1.36 + $0.30 per-order fee (orders of $10 or less) => 10 - 25 - 5 - 1.66
  assert.ok(lines[2].includes(',-21.66,'), `Expected exact numeric negative net profit in CSV: ${lines[2]}`);

  const md = toScheduleCRunbook(summary);
  assert.ok(md.includes('1099-K estimate'));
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

test('fee rules match the platforms\' published US fees (checked 2026-12-03)', () => {
  // eBay: 13.6% of total incl. shipping; $0.30 per order at $10 or less, $0.40 above; 2.35% over $7,500
  assert.equal(calculateOrderProfit({ channel: 'eBay', salePrice: 8, shippingCollected: 2 }).platformFeeCents, 136 + 30);
  assert.equal(calculateOrderProfit({ channel: 'eBay', salePrice: 8, shippingCollected: 2.01 }).platformFeeCents, Math.round(1001 * 0.136) + 40);
  assert.equal(calculateOrderProfit({ channel: 'eBay', salePrice: 8000 }).platformFeeCents, Math.round(750000 * 0.136 + 50000 * 0.0235) + 40);
  // Whatnot: 8% of the item only, 2.9% + $0.30 of the whole order
  assert.equal(calculateOrderProfit({ channel: 'Whatnot', salePrice: 100, shippingCollected: 10 }).platformFeeCents, 800 + Math.round(11000 * 0.029) + 30);
  // Etsy Offsite Ads: 15% capped at $100 per order, on top of 6.5% + 3% + $0.25 + $0.20 listing
  assert.equal(calculateOrderProfit({ channel: 'Etsy Offsite', salePrice: 100 }).platformFeeCents, 950 + 25 + 20 + 1500);
  assert.equal(calculateOrderProfit({ channel: 'Etsy Offsite', salePrice: 1000 }).platformFeeCents, 9500 + 25 + 20 + 10000);
  // Poshmark: $2.95 under $15, 20% at $15 or more
  assert.equal(calculateOrderProfit({ channel: 'Poshmark', salePrice: 14.99 }).platformFeeCents, 295);
  assert.equal(calculateOrderProfit({ channel: 'Poshmark', salePrice: 15 }).platformFeeCents, 300);
  assert.equal(calculateOrderProfit({ channel: 'Poshmark', salePrice: 15 }).channelLabel, 'Poshmark ($2.95 under $15 / 20% at $15+)');
});

test('unreadable money and unknown channels are reported instead of silently becoming $0 or Stripe fees', () => {
  const parsed = parseCsvWithMeta('Date,Channel,Item,Sale Price,COGS\n2027-01-02,Mercari,Hat,about 1250,5\n2027-01-03,PayPal,Cap,20,abc\n2027-01-04,eBay,Pin,10,2\n');
  const summary = summarizeLedger(parsed.orders);
  assert.equal(summary.warnings.length, 2);
  assert.match(summary.warnings[0], /2 money values could not be read.*line 2 Sale Price.*line 3 COGS/);
  assert.match(summary.warnings[1], /"Mercari" \(1\).*Direct \/ Stripe/);
  assert.doesNotMatch(summary.warnings[1], /PayPal|eBay/);
  assert.deepEqual(summarizeLedger(parseCsv('Date,Channel,Sale Price\n2027-01-01,Etsy,10\n')).warnings, []);
});

test('day/month date order is detected per file and dates are normalized for the monthly P&L', () => {
  const dmy = parseCsvWithMeta('Date,Channel,Sale Price\n25/01/2027,Etsy,10\n05/02/2027,Etsy,10\n');
  assert.deepEqual(dmy.orders.map(o => o.date), ['2027-01-25', '2027-02-05']);
  assert.deepEqual(summarizeLedger(dmy.orders).byMonth.map(m => m.month), ['2027-01', '2027-02']);
  const mdy = parseCsvWithMeta('Date,Channel,Sale Price\n01/25/2027,Etsy,10\n05/02/2027,Etsy,10\n');
  assert.deepEqual(mdy.orders.map(o => o.date), ['2027-01-25', '2027-05-02']);
  assert.equal(parseCsvWithMeta('Date,Channel,Sale Price\n25/01/2027,Etsy,10\n01/25/2027,Etsy,10\n').dateConflict.length, 2);
  assert.equal(parseCsvWithMeta('Date,Channel,Sale Price\n05/02/2027,Etsy,10\n').ambiguousDateExample, '05/02/2027');
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('public/index.html is a fresh, repeatable build with no personal address baked in', () => {
  const env = { ...process.env };
  for (const key of ['SUITE_CHECKOUT_URL', 'SUPPORT_EMAIL']) delete env[key];
  const before = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  for (let run = 0; run < 2; run++) {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build.mjs')], { cwd: ROOT, env });
    assert.equal(fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8'), before, 'public/index.html is stale: run npm run build and commit it');
  }
  const pro = fs.readFileSync(path.join(ROOT, 'release', '2027-seller-profit-tax-workbench.html'), 'utf8');
  for (const html of [before, pro]) assert.doesNotMatch(html, /@gmail\.com|�/);
  assert.match(pro, /toAccountantCsv/);
  assert.doesNotMatch(before, /function toAccountantCsv/);
  // checkoutUrl in suite.config.json is set to the live Payhip product, so the page shows the buy link.
  const configuredCheckout = JSON.parse(fs.readFileSync(path.join(ROOT, 'suite.config.json'), 'utf8')).checkoutUrl || '';
  if (configuredCheckout) {
    assert.ok(before.includes(`href="${configuredCheckout}"`), 'free page links to the configured checkout');
    assert.doesNotMatch(before, /Buy link coming soon/);
  } else {
    assert.match(before, /Buy link coming soon/);
  }
  assert.match(before, /Get the Workbench \(\$9\)|Unlock save \(\$9\)/);
  assert.doesNotMatch(before, /4-in-1|Shopify Redirect|Invoice Chaser|\$19/);
  assert.match(before, /US estimates for bookkeeping/);
  assert.doesNotMatch(before, /payhip\.com\/b\/XXXX|Get 4-in-1 Suite \(\$19\)<\/a>/);
  assert.ok(before.includes(`const CHECKOUT_URL = ${JSON.stringify(configuredCheckout)}`), 'CHECKOUT_URL matches suite.config.json');

  const indexPath = path.join(ROOT, 'public', 'index.html');
  const buildScript = path.join(ROOT, 'scripts', 'build.mjs');
  try {
    execFileSync(process.execPath, [buildScript], {
      cwd: ROOT,
      env: { ...process.env, SUITE_CHECKOUT_URL: 'https://payhip.com/b/EXAMPLE' },
    });
    const withUrl = fs.readFileSync(indexPath, 'utf8');
    assert.match(withUrl, /href="https:\/\/payhip\.com\/b\/EXAMPLE"/);
    assert.match(withUrl, /const CHECKOUT_URL = "https:\/\/payhip\.com\/b\/EXAMPLE"/);
    assert.doesNotMatch(withUrl, /Buy link coming soon/);
    assert.throws(() => {
      execFileSync(process.execPath, [buildScript], {
        cwd: ROOT,
        stdio: 'pipe',
        env: { ...process.env, SUITE_CHECKOUT_URL: 'https://payhip.com/b/XXXX' },
      });
    });
  } finally {
    execFileSync(process.execPath, [buildScript], { cwd: ROOT, env });
  }
  assert.equal(fs.readFileSync(indexPath, 'utf8'), before);
});

test('completed payments exclude refunds, and the 1099-K estimate adds them back', () => {
  const summary = summarizeLedger([
    { channel: 'Etsy', salePrice: 100, status: 'Completed' },
    { channel: 'Etsy', salePrice: 50, status: 'Refunded' },
  ]);
  assert.equal(summary.totals.gross1099kCents, 10000);
  assert.equal(summary.totals.netRevenueCents, 10000);
  assert.equal(summary.totals.refundedGrossCents, 5000);
  assert.equal(summary.byChannel.reduce((sum, channel) => sum + channel.grossCents, 0), 10000);
  const recon = reconcile1099k(summary);
  assert.equal(recon.channels[0].estimatedBox1aCents, 15000);
  assert.match(recon.channels[0].gaps.join(' '), /Refunds of \$50\.00/);
  assert.match(recon.note, /\$20,000/);
  assert.equal(recon.thresholdTransactions, 200);
  assert.equal(recon.totals.overFederalThreshold, false);
});

test('fee settings cover Whatnot tiers, eBay category and store, Etsy Offsite 12%, and sales tax', () => {
  const whatnot = calculateOrderProfit(
    { channel: 'Whatnot', salePrice: 100 },
    { whatnotTier: 'tier1', whatnotCategory: 'fashion' },
  );
  assert.equal(whatnot.platformFeeCents, 700 + 290 + 30);

  assert.equal(
    calculateOrderProfit({ channel: 'eBay', salePrice: 100 }, { ebayCategory: 'books' }).platformFeeCents,
    1530 + 40,
  );
  assert.equal(
    calculateOrderProfit({ channel: 'eBay', salePrice: 100 }, { ebayStore: 'basic' }).platformFeeCents,
    1270 + 40,
  );
  assert.equal(
    calculateOrderProfit({ channel: 'eBay', salePrice: 100 }, { ebayCategory: 'jewelry' }).platformFeeCents,
    1500 + 40,
  );

  assert.equal(
    calculateOrderProfit({ channel: 'Etsy', salePrice: 100 }, { etsyOffsite: '12' }).platformFeeCents,
    650 + 300 + 25 + 20,
  );
  const offsite12 = calculateOrderProfit({ channel: 'Etsy Offsite', salePrice: 100 }, { etsyOffsite: '12' });
  assert.equal(offsite12.platformFeeCents, 650 + 300 + 25 + 20 + 1200);
  assert.match(offsite12.channelLabel, /12%/);
  assert.match(
    calculateOrderProfit({ channel: 'Whatnot', salePrice: 10 }, { whatnotTier: 'tier1', whatnotCategory: 'fashion' }).channelLabel,
    /7% of item/,
  );
  assert.match(
    calculateOrderProfit({ channel: 'eBay', salePrice: 10 }, { ebayStore: 'basic' }).channelLabel,
    /12\.7%/,
  );
  assert.equal(
    calculateOrderProfit({ channel: 'eBay', salePrice: 10, feeSource: 'import', customFeeOverride: 1 }).channelLabel,
    'eBay (fees from the file)',
  );

  const plain = calculateOrderProfit({ channel: 'Etsy', salePrice: 34, shippingCollected: 5 });
  const taxed = calculateOrderProfit({ channel: 'Etsy', salePrice: 34, shippingCollected: 5, salesTax: 2 });
  assert.equal(plain.platformFeeCents, 416);
  assert.ok(taxed.platformFeeCents > plain.platformFeeCents);
  assert.equal(taxed.salesTaxCents, 200);
  assert.equal(taxed.grossCollectedCents, plain.grossCollectedCents);
});

test('Amazon referral fee has a $0.30 minimum per item', () => {
  assert.equal(calculateOrderProfit({ channel: 'amazon', salePrice: '1.50' }).platformFeeCents, 30);
  assert.equal(calculateOrderProfit({ channel: 'amazon', salePrice: '3.00', qty: 2 }).platformFeeCents, 60);
  assert.equal(calculateOrderProfit({ channel: 'amazon', salePrice: '40', shippingCollected: '5' }).platformFeeCents, 675);
});

test('marketplace exports: known columns are mapped, missing price or channel columns are warned about', () => {
  const etsy = parseCsvWithMeta('Sale Date,Order ID,Number of Items,Order Value,Shipping,Sales Tax,Order Total,Status\n12/01/2026,1,1,25.00,5.00,2.10,32.10,Completed\n');
  assert.equal(etsy.orders[0].salePrice, '25.00');
  assert.equal(etsy.orders[0].shippingCollected, '5.00');
  assert.match(etsy.columnWarnings.join('\n'), /read from the "Order Value" column/);
  assert.match(etsy.columnWarnings.join('\n'), /looks like an Etsy orders export/);
  assert.equal(etsy.orders[0].channel, 'Etsy');
  const noPrice = parseCsvWithMeta('Date,Channel,Item,Amount\n2026-11-02,etsy,Jacket,50\n');
  assert.match(noPrice.columnWarnings.join('\n'), /No sale price column found/);
  const template = parseCsvWithMeta('Date,Channel,SKU,Item,Qty,Sale Price,Shipping Collected,COGS,Shipping Paid,Ad Spend,Status\n2026-11-02,etsy,A,Jacket,1,50,5,10,4,0,Completed\n');
  assert.deepEqual(template.columnWarnings, []);
});
