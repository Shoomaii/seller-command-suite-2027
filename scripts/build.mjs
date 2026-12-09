import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const rawEngineSource = fs.readFileSync(path.join(rootDir, 'src', 'engine.mjs'), 'utf8')
  .replace(/^export\s+/gm, '')
  .replace(/<\/script/gi, '<\\/script');

const proMarkerIdx = rawEngineSource.indexOf('// __PRO_EXPORTS_START__');
if (proMarkerIdx === -1) {
  throw new Error('Missing // __PRO_EXPORTS_START__ marker in src/engine.mjs');
}
const freeEngineSource = rawEngineSource.slice(0, proMarkerIdx).trim();

// The only checkout setting is checkoutUrl in suite.config.json.
// SUITE_CHECKOUT_URL overrides that file when the variable is set (including to an empty string).
// No personal address is baked in. An empty URL leaves a "Buy link coming soon" note instead of a dead button.
function loadCheckoutUrl() {
  const configPath = path.join(rootDir, 'suite.config.json');
  let fileUrl = '';
  if (fs.existsSync(configPath)) {
    let cfg;
    try {
      cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch (err) {
      throw new Error(`suite.config.json is not valid JSON: ${err.message}`);
    }
    if (cfg.checkoutUrl != null && typeof cfg.checkoutUrl !== 'string') {
      throw new Error('suite.config.json checkoutUrl must be a string');
    }
    fileUrl = String(cfg.checkoutUrl ?? '').trim();
  }
  const raw = (process.env.SUITE_CHECKOUT_URL !== undefined ? process.env.SUITE_CHECKOUT_URL : fileUrl).trim();
  if (/XXXX|\{\{|\}\}|YOUR_PAYHIP|YOUR_PRODUCT|YOUR_LIVE/i.test(raw)) {
    throw new Error(`Checkout URL still has a placeholder (${raw}). Paste the real Payhip product URL into suite.config.json checkoutUrl.`);
  }
  if (raw && !/^(?:https:\/\/|mailto:)[^\s"'<>]+$/i.test(raw)) {
    throw new Error(`Invalid checkout URL: ${raw}. Use an https:// or mailto: URL in suite.config.json checkoutUrl.`);
  }
  return raw;
}
const RAW_CHECKOUT_URL = loadCheckoutUrl();
const escAttr = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const CHECKOUT_URL = escAttr(RAW_CHECKOUT_URL);

function renderHtml({ isPro }) {
  const title = isPro
    ? '2027 Multi-Channel Seller Profit, Fee & 1099-K Tax Workbench (Offline Pro)'
    : '2027 Multi-Channel Seller Profit, Fee & 1099-K Tax Workbench — Free Preview';
  const engineCode = isPro ? rawEngineSource : freeEngineSource;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title}</title>
<style>
  :root {
    --bg: #f8fafc; --card: #ffffff; --ink: #0f172a; --muted: #475569;
    --line: #e2e8f0; --accent: #0f766e; --accent-dark: #115e59; --danger: #b91c1c;
    --ok: #15803d; --navy: #0b1221; --warn-bg: #fef3c7; --warn-ink: #92400e; --err-bg: #fee2e2;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--ink); line-height: 1.5; }
  header { background: var(--navy); color: #f8fafc; padding: 22px 20px; }
  .wrap { max-width: 1120px; margin: 0 auto; padding: 0 16px; }
  header h1 { margin: 0 0 6px; font-size: 22px; letter-spacing: -0.01em; }
  header p { margin: 0; color: #cbd5e1; font-size: 14px; }
  .badge { display: inline-block; background: #14b8a6; color: #042f2e; font-weight: 700; font-size: 11.5px; padding: 2px 8px; border-radius: 999px; margin-left: 8px; vertical-align: middle; }
  main { padding: 20px 0 48px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 18px; margin-bottom: 18px; }
  h2 { margin: 0 0 12px; font-size: 17px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
  label { display: block; font-size: 12.5px; font-weight: 600; color: var(--muted); margin-bottom: 4px; }
  input, select, textarea { width: 100%; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; font-family: inherit; }
  textarea { min-height: 120px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
  .btn-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; align-items: center; }
  .btn { cursor: pointer; border: 1px solid #cbd5e1; background: #fff; color: var(--ink); padding: 8px 14px; border-radius: 8px; font-weight: 600; font-size: 13.5px; text-decoration: none; display: inline-flex; align-items: center; }
  .btn-primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  .btn-primary:hover { background: var(--accent-dark); }
  .btn-upgrade { border-style: dashed; border-color: var(--accent); color: var(--accent-dark); background: #f0fdfa; }
  .btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); gap: 10px; margin: 14px 0; }
  .kpi { background: #f1f5f9; border-radius: 10px; padding: 12px; }
  .kpi .k { font-size: 12px; color: var(--muted); }
  .kpi .v { font-size: 20px; font-weight: 700; margin-top: 2px; }
  .pos { color: var(--ok); } .neg { color: var(--danger); }
  .alert { margin-top: 12px; padding: 10px 12px; border-radius: 8px; font-size: 13.5px; font-weight: 500; }
  .alert-error { background: var(--err-bg); color: var(--danger); border: 1px solid #fecaca; }
  .alert-warn { background: var(--warn-bg); color: var(--warn-ink); border: 1px solid #fde68a; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  th { background: #f8fafc; color: var(--muted); font-weight: 600; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  .banner { background: linear-gradient(135deg, #0b1221, #134e4a); color: #f8fafc; border-radius: 12px; padding: 18px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; margin-top: 16px; transition: box-shadow 0.2s ease; }
  .banner.highlight { box-shadow: 0 0 0 3px #14b8a6; }
  .banner p { margin: 4px 0 0; font-size: 13.5px; color: #cbd5e1; max-width: 680px; }
  .btn-light { background: #f8fafc; color: #0b1221; border-color: #f8fafc; }
  .muted { color: var(--muted); font-size: 13px; }
  .hidden { display: none; }
</style>
</head>
<body>
<header>
  <div class="wrap">
    <h1>2027 Multi-Channel Seller Profit, Fee &amp; 1099-K Tax Workbench <span class="badge">${isPro ? 'OFFLINE PRO' : 'FREE PREVIEW'}</span></h1>
    <p>100% browser-only P&amp;L, platform fee calculator (Shopify, Etsy, eBay, Amazon, Whatnot, Poshmark, Stripe), and Schedule C / 1099-K reconciler. Zero cloud uploads. Zero broken spreadsheet formulas.</p>
  </div>
</header>

<main class="wrap">
  <section class="card">
    <h2>1. Instant Single-Item Profit &amp; Margin Check</h2>
    <p class="muted">Platform fee figures are US estimates for bookkeeping. They are not a quote from the marketplace and not tax advice.</p>
    <div class="grid">
      <div><label for="sChannel">Channel</label><select id="sChannel"></select></div>
      <div><label for="sQty">Qty</label><input id="sQty" type="number" min="1" step="1" value="1"/></div>
      <div><label for="sPrice">Sale Price, all units ($)</label><input id="sPrice" type="number" min="0" step="0.01" value="39.00"/></div>
      <div><label for="sShipIn">Shipping Collected ($)</label><input id="sShipIn" type="number" min="0" step="0.01" value="6.00"/></div>
      <div><label for="sCogs">COGS, all units ($)</label><input id="sCogs" type="number" min="0" step="0.01" value="11.00"/></div>
      <div><label for="sShipOut">Shipping Label Paid ($)</label><input id="sShipOut" type="number" min="0" step="0.01" value="5.40"/></div>
      <div><label for="sAds">Ad / Promoted Spend ($)</label><input id="sAds" type="number" min="0" step="0.01" value="2.00"/></div>
    </div>
    <div class="kpis" id="singleKpis"></div>
  </section>

  <section class="card">
    <h2>2. Full-Year Sales Ledger &amp; 1099-K / Schedule C Reconciler</h2>
    <p class="muted">Drop or paste your multi-channel sales CSV (Shopify, Etsy, eBay, Amazon, Whatnot, Poshmark). Supports comma or semicolon CSVs and US/EU number formats. Columns: <code>Date, Channel, SKU, Item, Qty, Sale Price, Shipping Collected, COGS, Shipping Paid, Ad Spend, Status</code>. Money columns are totals for the row (all units), not per-unit prices. Add a <code>Platform Fee</code> column to use your real fees instead of the built-in estimates.</p>
    <div class="btn-row" style="margin-bottom:10px;">
      <input type="file" id="csvFile" accept=".csv,text/csv" style="max-width:280px;"/>
      <button type="button" class="btn" id="btnSample">Load 2027 Sample Orders</button>
      <label style="display:inline-flex;align-items:center;gap:6px;margin:0;">Est. Tax Rate % <input id="taxRate" type="number" min="0" max="60" value="25" style="width:74px;"/></label>
    </div>
    <textarea id="csvInput" placeholder="Paste CSV rows here or click Load 2027 Sample Orders..."></textarea>
    <div class="btn-row">
      <button type="button" class="btn btn-primary" id="btnRun">Calculate 2027 P&amp;L &amp; 1099-K Summary</button>
      <button type="button" class="btn ${isPro ? '' : 'btn-upgrade'}" id="btnExportCsv" ${isPro ? 'disabled' : ''}>${isPro ? 'Download Accountant Ledger CSV' : 'Unlock CSV Export (Pro Suite)'}</button>
      <button type="button" class="btn ${isPro ? '' : 'btn-upgrade'}" id="btnExportMd" ${isPro ? 'disabled' : ''}>${isPro ? 'Download Schedule C Runbook (.md)' : 'Unlock Tax Runbook (Pro Suite)'}</button>
    </div>
    <div id="batchError" class="alert alert-error hidden" role="alert"></div>
    <div id="batchWarn" class="alert alert-warn hidden" role="status"></div>
    <div id="staleBadge" class="alert alert-warn hidden" role="status">Inputs changed since your last calculation. Click <strong>Calculate 2027 P&amp;L &amp; 1099-K Summary</strong> to refresh results and re-enable exports.</div>

    <div id="resultsArea" class="hidden">
      <div id="previewNotice" class="muted" style="margin-top:10px;"></div>
      <div class="kpis" id="batchKpis"></div>
      <h3>Channel Breakdown</h3>
      <div class="table-wrap"><table id="channelTable"><thead><tr><th>Channel</th><th class="num">Orders</th><th class="num">Gross Sales</th><th class="num">Platform Fees</th><th class="num">COGS</th><th class="num">Net Profit</th></tr></thead><tbody></tbody></table></div>
      <h3 style="margin-top:18px;">Monthly P&amp;L</h3>
      <div class="table-wrap"><table id="monthTable"><thead><tr><th>Month</th><th class="num">Orders</th><th class="num">Gross Sales</th><th class="num">Total Expenses</th><th class="num">Net Profit</th></tr></thead><tbody></tbody></table></div>
      <h3 style="margin-top:18px;">Order Ledger</h3>
      <div class="table-wrap"><table id="ledgerTable"><thead><tr><th>Date</th><th>Channel</th><th>Item</th><th>Status</th><th class="num">Gross</th><th class="num">Fees</th><th class="num">COGS</th><th class="num">Net Profit</th><th class="num">Margin</th></tr></thead><tbody></tbody></table></div>
      <div class="btn-row hidden" id="pagerBar">
        <span class="muted" id="pagerInfo"></span>
        <button type="button" class="btn" id="btnMore">Show next 200 rows</button>
      </div>
    </div>

    ${isPro ? '' : `
    <div class="banner" id="suiteBanner">
      <div>
        <strong style="font-size:16px;">Get the Full 4-in-1 2027 E-Commerce &amp; Reseller Command Suite ($19 One-Time)</strong>
        <p>Unlocks unlimited CSV rows + 1-click Accountant CSV &amp; Schedule C Tax Runbook exports — PLUS 3 bonus offline apps: <strong>US Import Duty &amp; Landed Cost Estimator</strong>, <strong>Shopify Redirect Restore Planner</strong>, and <strong>Overdue-Invoice Chaser</strong> + starter CSV templates for Excel or Google Sheets. $19 once, no subscription.${RAW_CHECKOUT_URL ? '' : ' The $19 buy link is not on this page yet.'}</p>
      </div>
      ${RAW_CHECKOUT_URL
        ? `<a class="btn btn-light" id="btnBuySuite" href="${CHECKOUT_URL}" ${RAW_CHECKOUT_URL.startsWith('http') ? 'target="_blank" rel="noopener"' : ''}>Get 4-in-1 Suite ($19)</a>`
        : '<span class="btn btn-light" id="btnBuySuite" aria-disabled="true" style="opacity:.72;cursor:default;">Buy link coming soon</span>'}
    </div>
    `}
  </section>
</main>

<script>
const IS_PRO = ${isPro ? 'true' : 'false'};
const CHECKOUT_URL = ${JSON.stringify(RAW_CHECKOUT_URL)};
const FREE_ROW_LIMIT = 15;
${engineCode}

const SAMPLE_CSV = [
  'Date,Channel,SKU,Item,Qty,Sale Price,Shipping Collected,COGS,Shipping Paid,Ad Spend,Status',
  '2027-01-04,Shopify,SHP-01,Heavyweight Canvas Tote,1,44.00,6.00,12.50,5.20,3.50,Completed',
  '2027-01-09,Etsy,ETS-14,Hand-Poured Soy Candle,2,36.00,7.00,9.00,6.10,2.00,Completed',
  '2027-01-15,eBay,EBY-88,Vintage 90s Windbreaker,1,68.00,9.50,18.00,8.90,0.00,Completed',
  '2027-02-02,Amazon,AMZ-22,Insulated Tumbler 40oz,1,32.00,0.00,9.80,5.80,3.20,Completed',
  '2027-02-11,Whatnot,WHT-09,Graded Holo Card Lot,1,55.00,5.00,24.00,4.60,0.00,Completed',
  '2027-02-19,Poshmark,PSH-03,Leather Crossbody Bag,1,75.00,0.00,22.00,0.00,0.00,Completed',
  '2027-03-05,Etsy,ETS-19,Custom Pet Portrait Mug,1,29.00,5.50,7.20,4.90,1.50,Refunded',
  '2027-03-14,Shopify,SHP-07,Starter Bundle 3-Pack,1,89.00,0.00,26.00,7.40,8.00,Completed'
].join('\\n');

const escHtml = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

const sChannel = document.getElementById('sChannel');
Object.values(CHANNELS).forEach(ch => {
  const opt = document.createElement('option');
  opt.value = ch.id;
  opt.textContent = ch.label;
  sChannel.appendChild(opt);
});

function updateSingle() {
  const res = calculateOrderProfit({
    channel: sChannel.value,
    qty: document.getElementById('sQty').value,
    salePrice: document.getElementById('sPrice').value,
    shippingCollected: document.getElementById('sShipIn').value,
    cogs: document.getElementById('sCogs').value,
    shippingPaid: document.getElementById('sShipOut').value,
    adSpend: document.getElementById('sAds').value,
  });
  const cls = res.netProfitCents > 0 ? 'pos' : (res.netProfitCents < 0 ? 'neg' : '');
  document.getElementById('singleKpis').innerHTML = [
    ['Gross Collected', formatMoney(res.grossCollectedCents), ''],
    ['Platform & Pay Fees', formatMoney(res.platformFeeCents), ''],
    ['Net Profit', formatMoney(res.netProfitCents), cls],
    ['Net Margin', res.hasMargin ? (res.marginPct.toFixed(1) + '%') : 'N/A', res.hasMargin ? cls : ''],
    ['ROI on Spend', res.hasRoi ? (res.roiPct.toFixed(1) + '%') : 'N/A', res.hasRoi ? cls : ''],
  ].map(([k, v, c]) => '<div class="kpi"><div class="k">' + k + '</div><div class="v ' + c + '">' + v + '</div></div>').join('');
}
['sChannel','sQty','sPrice','sShipIn','sCogs','sShipOut','sAds'].forEach(id =>
  document.getElementById(id).addEventListener('input', updateSingle)
);
updateSingle();

let lastSummary = null;
let shownRows = 200;
let uploadSeq = 0;

const csvInputEl = document.getElementById('csvInput');
const taxRateEl = document.getElementById('taxRate');
const batchErrorEl = document.getElementById('batchError');
const staleBadgeEl = document.getElementById('staleBadge');
const resultsAreaEl = document.getElementById('resultsArea');
const btnExportCsvEl = document.getElementById('btnExportCsv');
const btnExportMdEl = document.getElementById('btnExportMd');

function showError(msg) {
  batchErrorEl.textContent = msg;
  batchErrorEl.classList.remove('hidden');
}

function clearError() {
  batchErrorEl.textContent = '';
  batchErrorEl.classList.add('hidden');
  const warnEl = document.getElementById('batchWarn');
  warnEl.textContent = '';
  warnEl.classList.add('hidden');
}

function showWarnings(list) {
  if (!list.length) return;
  const warnEl = document.getElementById('batchWarn');
  warnEl.innerHTML = list.map(escHtml).join('<br>');
  warnEl.classList.remove('hidden');
}

function invalidateResults() {
  lastSummary = null;
  if (IS_PRO) {
    btnExportCsvEl.disabled = true;
    btnExportMdEl.disabled = true;
  }
  if (!resultsAreaEl.classList.contains('hidden')) {
    staleBadgeEl.classList.remove('hidden');
  }
}

function downloadFile(name, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function renderLedgerRows() {
  if (!lastSummary) return;
  const rows = lastSummary.rows.slice(0, shownRows);
  document.querySelector('#ledgerTable tbody').innerHTML = rows.map(r => {
    const cls = r.netProfitCents > 0 ? 'pos' : (r.netProfitCents < 0 ? 'neg' : '');
    const marginCell = r.hasMargin ? (r.marginPct.toFixed(1) + '%') : 'N/A';
    return '<tr>'
      + '<td>' + escHtml(r.date) + '</td>'
      + '<td>' + escHtml(r.channel) + '</td>'
      + '<td>' + escHtml(r.item) + '</td>'
      + '<td>' + escHtml(r.status) + '</td>'
      + '<td class="num">' + formatMoney(r.grossCollectedCents) + '</td>'
      + '<td class="num">' + formatMoney(r.platformFeeCents) + '</td>'
      + '<td class="num">' + formatMoney(r.cogsCents) + '</td>'
      + '<td class="num ' + cls + '">' + formatMoney(r.netProfitCents) + '</td>'
      + '<td class="num ' + (r.hasMargin ? cls : '') + '">' + marginCell + '</td>'
      + '</tr>';
  }).join('');
  const pager = document.getElementById('pagerBar');
  if (lastSummary.rows.length > shownRows) {
    pager.classList.remove('hidden');
    document.getElementById('pagerInfo').textContent = 'Showing ' + shownRows + ' of ' + lastSummary.rows.length + ' orders';
  } else {
    pager.classList.add('hidden');
  }
}

function runBatch() {
  clearError();
  staleBadgeEl.classList.add('hidden');
  const parsed = parseCsvWithMeta(csvInputEl.value);
  if (parsed.unclosedQuote) {
    lastSummary = null;
    resultsAreaEl.classList.add('hidden');
    if (IS_PRO) { btnExportCsvEl.disabled = true; btnExportMdEl.disabled = true; }
    showError('CSV format error: detected an unclosed double-quote ("). Fix the unmatched quote and recalculate.');
    return;
  }
  if (parsed.dateConflict) {
    lastSummary = null;
    resultsAreaEl.classList.add('hidden');
    if (IS_PRO) { btnExportCsvEl.disabled = true; btnExportMdEl.disabled = true; }
    showError('Dates use both day/month (' + parsed.dateConflict[0] + ') and month/day (' + parsed.dateConflict[1] + ') order. Use one order, or YYYY-MM-DD, for every date.');
    return;
  }
  const rawOrders = parsed.orders;
  if (!rawOrders.length) {
    lastSummary = null;
    resultsAreaEl.classList.add('hidden');
    if (IS_PRO) { btnExportCsvEl.disabled = true; btnExportMdEl.disabled = true; }
    showError('No order rows found. Paste a CSV with a header row and at least one data row, or click "Load 2027 Sample Orders".');
    return;
  }
  const truncated = !IS_PRO && rawOrders.length > FREE_ROW_LIMIT;
  const activeOrders = truncated ? rawOrders.slice(0, FREE_ROW_LIMIT) : rawOrders;
  lastSummary = summarizeLedger(activeOrders, { taxRatePct: taxRateEl.value });
  shownRows = 200;
  showWarnings([
    ...(parsed.columnWarnings || []),
    ...(parsed.ambiguousDateExample ? ['Dates like ' + parsed.ambiguousDateExample + ' were read as month/day (US). If yours are day/month, switch to YYYY-MM-DD.'] : []),
    ...lastSummary.warnings,
  ]);

  resultsAreaEl.classList.remove('hidden');
  document.getElementById('previewNotice').textContent = truncated
    ? 'Free web preview calculated the first ' + FREE_ROW_LIMIT + ' of ' + rawOrders.length + ' orders. Get the Offline Pro Suite ($19) for unlimited rows & exports.'
    : 'Calculated ' + rawOrders.length + ' order(s) locally in your browser' + (parsed.delimiter === ';' ? ' (semicolon CSV detected).' : '.');

  const t = lastSummary.totals;
  const cls = t.netProfitCents > 0 ? 'pos' : (t.netProfitCents < 0 ? 'neg' : '');
  const hasOverallMargin = t.netRevenueCents > 0;
  document.getElementById('batchKpis').innerHTML = [
    ['1099-K Gross Payments', formatMoney(t.gross1099kCents), ''],
    ['Platform & Pay Fees', formatMoney(t.platformFeeCents), ''],
    ['Total COGS', formatMoney(t.cogsCents), ''],
    ['Net Business Profit', formatMoney(t.netProfitCents), cls],
    ['Overall Margin', hasOverallMargin ? (t.overallMarginPct.toFixed(1) + '%') : 'N/A', hasOverallMargin ? cls : ''],
    ['Est. Tax Set-Aside (' + t.taxRatePct + '%)', formatMoney(t.estimatedTaxSetAsideCents), ''],
  ].map(([k, v, c]) => '<div class="kpi"><div class="k">' + k + '</div><div class="v ' + c + '">' + v + '</div></div>').join('');

  document.querySelector('#channelTable tbody').innerHTML = lastSummary.byChannel.map(c =>
    '<tr><td>' + escHtml(c.label) + '</td><td class="num">' + c.orders + '</td><td class="num">' + formatMoney(c.grossCents) + '</td><td class="num">' + formatMoney(c.feesCents) + '</td><td class="num">' + formatMoney(c.cogsCents) + '</td><td class="num ' + (c.netProfitCents >= 0 ? 'pos' : 'neg') + '">' + formatMoney(c.netProfitCents) + '</td></tr>'
  ).join('');

  document.querySelector('#monthTable tbody').innerHTML = lastSummary.byMonth.map(m =>
    '<tr><td>' + escHtml(m.month) + '</td><td class="num">' + m.orders + '</td><td class="num">' + formatMoney(m.grossCents) + '</td><td class="num">' + formatMoney(m.expensesCents) + '</td><td class="num ' + (m.netProfitCents >= 0 ? 'pos' : 'neg') + '">' + formatMoney(m.netProfitCents) + '</td></tr>'
  ).join('');

  renderLedgerRows();
  if (IS_PRO) {
    btnExportCsvEl.disabled = false;
    btnExportMdEl.disabled = false;
  }
}

csvInputEl.addEventListener('input', () => { uploadSeq += 1; invalidateResults(); });
taxRateEl.addEventListener('input', invalidateResults);
taxRateEl.addEventListener('change', invalidateResults);

document.getElementById('btnSample').addEventListener('click', () => {
  uploadSeq += 1;
  csvInputEl.value = SAMPLE_CSV;
  runBatch();
});
document.getElementById('btnRun').addEventListener('click', runBatch);
document.getElementById('btnMore').addEventListener('click', () => { shownRows += 200; renderLedgerRows(); });

document.getElementById('csvFile').addEventListener('change', async e => {
  const input = e.target;
  const f = input.files?.[0];
  if (!f) return;
  const seq = ++uploadSeq;
  try {
    const text = await f.text();
    if (seq !== uploadSeq) return;
    csvInputEl.value = text;
    runBatch();
  } catch (err) {
    if (seq !== uploadSeq) return;
    lastSummary = null;
    resultsAreaEl.classList.add('hidden');
    if (IS_PRO) { btnExportCsvEl.disabled = true; btnExportMdEl.disabled = true; }
    showError('Could not read file: ' + (err?.message || 'unknown read error'));
  } finally {
    input.value = '';
  }
});

${isPro ? `
btnExportCsvEl.addEventListener('click', () => {
  if (lastSummary) downloadFile('2027-accountant-sales-ledger.csv', toAccountantCsv(lastSummary), 'text/csv;charset=utf-8');
});
btnExportMdEl.addEventListener('click', () => {
  if (lastSummary) downloadFile('2027-schedule-c-tax-runbook.md', toScheduleCRunbook(lastSummary), 'text/markdown;charset=utf-8');
});` : `
function scrollToUpgrade() {
  const banner = document.getElementById('suiteBanner');
  if (!banner) return;
  banner.scrollIntoView({ behavior: 'smooth', block: 'center' });
  banner.classList.add('highlight');
  setTimeout(() => banner.classList.remove('highlight'), 1400);
}
function goUpgrade() {
  if (!CHECKOUT_URL) { scrollToUpgrade(); return; }
  if (CHECKOUT_URL.startsWith('http')) window.open(CHECKOUT_URL, '_blank', 'noopener');
  else window.location.href = CHECKOUT_URL;
}
btnExportCsvEl.addEventListener('click', goUpgrade);
btnExportMdEl.addEventListener('click', goUpgrade);`}
</script>
</body>
</html>`;
}

fs.mkdirSync(path.join(rootDir, 'public'), { recursive: true });
fs.mkdirSync(path.join(rootDir, 'release'), { recursive: true });
fs.writeFileSync(path.join(rootDir, 'public', 'index.html'), renderHtml({ isPro: false }));
fs.writeFileSync(path.join(rootDir, 'release', '2027-seller-profit-tax-workbench.html'), renderHtml({ isPro: true }));
console.log('Built public/index.html and release/2027-seller-profit-tax-workbench.html');
