import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
function loadModule(name) {
  return fs.readFileSync(path.join(rootDir, 'src', name), 'utf8')
    .replace(/^export\s+/gm, '')
    .replace(/^import\s+.*$/gm, '')
    .replace(/<\/script/gi, '<\\/script');
}
const engineSource = loadModule('engine.mjs');
const importSource = loadModule('imports.mjs');
const proMarkerIdx = engineSource.indexOf('// __PRO_EXPORTS_START__');
if (proMarkerIdx === -1) {
  throw new Error('Missing // __PRO_EXPORTS_START__ marker in src/engine.mjs');
}
const freeEngineSource = `${engineSource.slice(0, proMarkerIdx).trim()}\n${importSource}`;
const rawEngineSource = `${engineSource}\n${importSource}`;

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
    ? '2027 Seller Profit & Fee Workbench (Offline)'
    : '2027 Seller Profit & Fee Workbench — Free Preview';
  const engineCode = isPro ? rawEngineSource : freeEngineSource;
  const metaDescription = isPro
    ? ''
    : '\n<meta name="description" content="Free calculator for Etsy, eBay, Whatnot, Poshmark, Shopify, Amazon and Stripe sellers. Estimate platform fees, profit per sale and 1099-K totals in a browser."/>';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title}</title>${metaDescription}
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
    <h1>2027 Seller Profit &amp; Fee Workbench <span class="badge">${isPro ? 'OFFLINE' : 'FREE PREVIEW'}</span></h1>
    <p>Browser-only profit, platform fees, and a 1099-K estimate helper for Shopify, Etsy, eBay, Amazon, Whatnot, Poshmark, and Stripe. Nothing is uploaded. Fee figures are estimates unless you import a platform report.</p>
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
      <div><label for="sTax">Sales Tax Collected ($)</label><input id="sTax" type="number" min="0" step="0.01" value="0.00"/></div>
    </div>
    <details style="margin-top:12px;">
      <summary style="cursor:pointer;font-weight:600;">Fee settings (US estimates)</summary>
      <p class="muted">Whatnot tiers are the US card in effect since September 21, 2026. eBay rates follow the public final-value-fee tables. Etsy Offsite Ads are 15% until a shop has passed $10,000 in a 365-day period, then 12%, capped at $100, and only on orders attributed to those ads. A Platform Fee column or an imported report replaces these estimates.</p>
      <div class="grid">
        <div><label for="whatnotTier">Whatnot tier</label><select id="whatnotTier"></select></div>
        <div><label for="whatnotCategory">Whatnot category</label><select id="whatnotCategory"></select></div>
        <div><label for="ebayCategory">eBay category</label><select id="ebayCategory">
          <option value="most">Most categories (13.6% / 12.7% with a full store)</option>
          <option value="books">Books, movies, music (15.3%)</option>
          <option value="cards">Trading cards (13.25% / 12.35% with a full store)</option>
          <option value="coins">Coins, except bullion</option>
          <option value="jewelry">Jewelry (15%, or 13% with a full store)</option>
        </select></div>
        <div><label for="ebayStore">eBay store</label><select id="ebayStore">
          <option value="none">No store</option>
          <option value="starter">Starter (same final value fees as no store)</option>
          <option value="basic">Basic, Premium, Anchor, or Enterprise</option>
        </select></div>
        <div><label for="etsyOffsite">Etsy Offsite Ads</label><select id="etsyOffsite">
          <option value="off">Off</option>
          <option value="15">15% on ad-attributed orders (shop under $10k)</option>
          <option value="12">12% on ad-attributed orders (shop has passed $10k)</option>
        </select></div>
      </div>
    </details>
    <div class="kpis" id="singleKpis"></div>
  </section>

  <section class="card">
    <h2>2. Sales Ledger and 1099-K Estimate</h2>
    <p class="muted">Paste your own ledger, or drop an Etsy monthly statement (beta, unverified format), an eBay transaction report, or a Whatnot weekly orders report. On those reports the fees already charged are used instead of the estimates. Shopify and Etsy order exports also load, with estimated fees. Save spreadsheets as CSV first. Your own ledger columns: <code>Date, Channel, SKU, Item, Qty, Sale Price, Shipping Collected, Sales Tax, COGS, Shipping Paid, Ad Spend, Status</code>. Add <code>Platform Fee</code> when you know the exact fee. Money columns are totals for the row.</p>
    <div class="btn-row" style="margin-bottom:10px;">
      <input type="file" id="csvFile" accept=".csv,text/csv" style="max-width:280px;"/>
      <button type="button" class="btn" id="btnSample">Load 2027 Sample Orders</button>
      <label style="display:inline-flex;align-items:center;gap:6px;margin:0;">Est. Tax Rate % <input id="taxRate" type="number" min="0" max="60" value="25" style="width:74px;"/></label>
    </div>
    <textarea id="csvInput" placeholder="Paste rows, drop a CSV here or click Load 2027 Sample Orders..."></textarea>
    <div class="btn-row">
      <button type="button" class="btn btn-primary" id="btnRun">Calculate profit and 1099-K estimate</button>
      <button type="button" class="btn ${isPro ? '' : 'btn-upgrade'}" id="btnExportCsv" ${isPro ? 'disabled' : ''}>${isPro ? 'Download Accountant Ledger CSV' : 'Unlock CSV Export ($9)'}</button>
      <button type="button" class="btn ${isPro ? '' : 'btn-upgrade'}" id="btnExportMd" ${isPro ? 'disabled' : ''}>${isPro ? 'Download Schedule C helper (.md)' : 'Unlock Schedule C helper ($9)'}</button>
      <button type="button" class="btn ${isPro ? '' : 'btn-upgrade'}" id="btnSaveProject">${isPro ? 'Save project file' : 'Unlock save ($9)'}</button>
      ${isPro ? '<button type="button" class="btn" id="btnLoadProject">Load project file</button><input type="file" id="projectFile" accept="application/json,.json" hidden/>' : ''}
    </div>
    <div id="batchError" class="alert alert-error hidden" role="alert"></div>
${isPro ? '    <div id="storageWarning" class="alert alert-warn hidden" role="status">Browser save failed. Use Save project file before closing.</div>' : ''}
    <div id="batchWarn" class="alert alert-warn hidden" role="status"></div>
    <div id="staleBadge" class="alert alert-warn hidden" role="status">Inputs changed since your last calculation. Click <strong>Calculate profit and 1099-K estimate</strong> to refresh.</div>

    <div id="resultsArea" class="hidden">
      <div id="previewNotice" class="muted" style="margin-top:10px;"></div>
      <div class="kpis" id="batchKpis"></div>
      <div id="reconcileBox"></div>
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
        <strong style="font-size:16px;">Get the 2027 Seller Profit &amp; Fee Workbench ($9 once)</strong>
        <p>The free preview calculates one item with no limit and the first 15 ledger rows, including a peek at an imported Etsy, eBay, or Whatnot report. $9 once unlocks the full report, saves the ledger in this browser and in a project file, and downloads the accountant CSV and Schedule C helper.${RAW_CHECKOUT_URL ? '' : ' The $9 buy link is not on this page yet.'}</p>
      </div>
      ${RAW_CHECKOUT_URL
        ? `<a class="btn btn-light" id="btnBuySuite" href="${CHECKOUT_URL}" ${RAW_CHECKOUT_URL.startsWith('http') ? 'target="_blank" rel="noopener"' : ''}>Get the Workbench ($9)</a>`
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

function fillSelect(id, pairs) {
  const el = document.getElementById(id);
  pairs.forEach(([value, label]) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    el.appendChild(opt);
  });
}
fillSelect('whatnotTier', WHATNOT_TIER_LABELS);
fillSelect('whatnotCategory', WHATNOT_CATEGORY_LABELS);

function readFeeSettings() {
  return {
    whatnotTier: document.getElementById('whatnotTier').value,
    whatnotCategory: document.getElementById('whatnotCategory').value,
    ebayCategory: document.getElementById('ebayCategory').value,
    ebayStore: document.getElementById('ebayStore').value,
    etsyOffsite: document.getElementById('etsyOffsite').value,
  };
}
function refreshChannelOptionLabels() {
  const settings = readFeeSettings();
  for (const opt of sChannel.options) {
    opt.textContent = calculateOrderProfit({ channel: opt.value, salePrice: 1 }, settings).channelLabel;
  }
}

function applyFeeSettings(settings) {
  if (!settings) return;
  ['whatnotTier', 'whatnotCategory', 'ebayCategory', 'ebayStore', 'etsyOffsite'].forEach(id => {
    if (settings[id] != null) document.getElementById(id).value = settings[id];
  });
  refreshChannelOptionLabels();
}

function updateSingle() {
  const res = calculateOrderProfit({
    channel: sChannel.value,
    qty: document.getElementById('sQty').value,
    salePrice: document.getElementById('sPrice').value,
    shippingCollected: document.getElementById('sShipIn').value,
    cogs: document.getElementById('sCogs').value,
    shippingPaid: document.getElementById('sShipOut').value,
    adSpend: document.getElementById('sAds').value,
    salesTax: document.getElementById('sTax').value,
  }, readFeeSettings());
  const cls = res.netProfitCents > 0 ? 'pos' : (res.netProfitCents < 0 ? 'neg' : '');
  document.getElementById('singleKpis').innerHTML = [
    ['Gross Collected', formatMoney(res.grossCollectedCents), ''],
    ['Platform & Pay Fees', formatMoney(res.platformFeeCents), ''],
    ['Net Profit', formatMoney(res.netProfitCents), cls],
    ['Net Margin', res.hasMargin ? (res.marginPct.toFixed(1) + '%') : 'N/A', res.hasMargin ? cls : ''],
    ['ROI on Spend', res.hasRoi ? (res.roiPct.toFixed(1) + '%') : 'N/A', res.hasRoi ? cls : ''],
  ].map(([k, v, c]) => '<div class="kpi"><div class="k">' + k + '</div><div class="v ' + c + '">' + v + '</div></div>').join('');
}
['sChannel','sQty','sPrice','sShipIn','sCogs','sShipOut','sAds','sTax'].forEach(id =>
  document.getElementById(id).addEventListener('input', updateSingle)
);
['whatnotTier','whatnotCategory','ebayCategory','ebayStore','etsyOffsite'].forEach(id =>
  document.getElementById(id).addEventListener('change', () => { refreshChannelOptionLabels(); updateSingle(); invalidateResults(); })
);
refreshChannelOptionLabels();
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
  uploadSeq += 1;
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
      + '<td>' + escHtml(r.channelLabel || r.channel) + '</td>'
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

function runBatch(save = true) {
  uploadSeq += 1;
  clearError();
  staleBadgeEl.classList.add('hidden');
  const parsed = ingestLedgerCsv(csvInputEl.value);
  if (parsed.error && !parsed.orders?.length) {
    lastSummary = null;
    resultsAreaEl.classList.add('hidden');
    if (IS_PRO) { btnExportCsvEl.disabled = true; btnExportMdEl.disabled = true; }
    showError(parsed.error);
    showWarnings(parsed.columnWarnings || []);
    return;
  }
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
    showError(parsed.error || 'No order rows found. Paste a ledger, or drop an Etsy statement, eBay transaction report, or Whatnot orders report.');
    return;
  }
  const truncated = !IS_PRO && rawOrders.length > FREE_ROW_LIMIT;
  const activeOrders = truncated ? rawOrders.slice(0, FREE_ROW_LIMIT) : rawOrders;
  lastSummary = summarizeLedger(activeOrders, { taxRatePct: taxRateEl.value, feeSettings: readFeeSettings() });
  shownRows = 200;
  showWarnings([
    ...(parsed.columnWarnings || []),
    ...(parsed.ambiguousDateExample ? ['Dates like ' + parsed.ambiguousDateExample + ' were read as month/day (US). If yours are day/month, switch to YYYY-MM-DD.'] : []),
    ...lastSummary.warnings,
  ]);

  resultsAreaEl.classList.remove('hidden');
  const sourceName = parsed.formatLabel && parsed.format && parsed.format !== 'generic' ? parsed.formatLabel : 'your ledger';
  document.getElementById('previewNotice').textContent = truncated
    ? 'Free preview calculated the first ' + FREE_ROW_LIMIT + ' of ' + rawOrders.length + ' rows from ' + sourceName + '. The $9 workbench keeps the full report, saves it, and exports it.'
    : 'Calculated ' + rawOrders.length + ' row(s) from ' + sourceName + ' in this browser' + (parsed.delimiter === ';' ? ' (semicolon CSV).' : '.');

  const t = lastSummary.totals;
  const cls = t.netProfitCents > 0 ? 'pos' : (t.netProfitCents < 0 ? 'neg' : '');
  const hasOverallMargin = t.netRevenueCents > 0;
  document.getElementById('batchKpis').innerHTML = [
    ['Completed payments', formatMoney(t.gross1099kCents), ''],
    ['Platform & Pay Fees', formatMoney(t.platformFeeCents), ''],
    ['Total COGS', formatMoney(t.cogsCents), ''],
    ['Net Business Profit', formatMoney(t.netProfitCents), cls],
    ['Overall Margin', hasOverallMargin ? (t.overallMarginPct.toFixed(1) + '%') : 'N/A', hasOverallMargin ? cls : ''],
    ['Est. Tax Set-Aside (' + t.taxRatePct + '%)', formatMoney(t.estimatedTaxSetAsideCents), ''],
  ].map(([k, v, c]) => '<div class="kpi"><div class="k">' + k + '</div><div class="v ' + c + '">' + v + '</div></div>').join('');

  const recon = reconcile1099k(lastSummary);
  document.getElementById('reconcileBox').innerHTML = '<h3>1099-K estimate by platform</h3>'
    + '<p class="muted">' + escHtml(recon.note) + (recon.totals.overFederalThreshold ? ' This file is over the federal $20,000 and 200-transaction threshold.' : '') + '</p>'
    + '<div class="table-wrap"><table><thead><tr><th>Platform</th><th class="num">Completed payments</th><th class="num">Est. box 1a</th><th class="num">Gap vs profit</th><th>Why they differ</th></tr></thead><tbody>'
    + recon.channels.map(c => '<tr><td>' + escHtml(c.label) + '</td><td class="num">' + formatMoney(c.completedGrossCents) + '</td><td class="num">' + formatMoney(c.estimatedBox1aCents) + '</td><td class="num">' + formatMoney(c.gapCents) + '</td><td>' + c.gaps.map(escHtml).join(' ') + '</td></tr>').join('')
    + '</tbody></table></div>';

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
    if (save) persistProject();
  }
}

const STORE_KEY = 'seller-workbench-2027-v1';
function projectState() {
  return { version: 1, savedAt: new Date().toISOString(), csv: csvInputEl.value, taxRate: taxRateEl.value, feeSettings: readFeeSettings() };
}
function persistProject() {
  const warning = document.getElementById('storageWarning');
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(projectState()));
    warning.classList.add('hidden');
  } catch {
    warning.classList.remove('hidden');
  }
}
function restoreProject(data) {
  if (data?.version !== 1 || typeof data.csv !== 'string') return false;
  invalidateResults();
  clearError();
  resultsAreaEl.classList.add('hidden');
  staleBadgeEl.classList.add('hidden');
  csvInputEl.value = data.csv;
  taxRateEl.value = data.taxRate ?? taxRateEl.defaultValue;
  applyFeeSettings(normalizeFeeSettings(data.feeSettings));
  updateSingle();
  if (data.csv.trim()) runBatch();
  else persistProject();
  return true;
}

csvInputEl.addEventListener('input', invalidateResults);
taxRateEl.addEventListener('input', invalidateResults);
taxRateEl.addEventListener('change', invalidateResults);

document.getElementById('btnSample').addEventListener('click', () => {
  csvInputEl.value = SAMPLE_CSV;
  runBatch(false); // Exploring the sample must not overwrite a saved ledger.
});
document.getElementById('btnRun').addEventListener('click', () => runBatch());
document.getElementById('btnMore').addEventListener('click', () => { shownRows += 200; renderLedgerRows(); });

document.getElementById('csvFile').addEventListener('change', e => {
  loadCsvFile(e.target.files?.[0]);
  e.target.value = '';
});
csvInputEl.addEventListener('dragover', e => {
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
});
csvInputEl.addEventListener('drop', e => {
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  loadCsvFile(e.dataTransfer.files[0]);
});
async function loadCsvFile(f) {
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
  }
}

${isPro ? `
btnExportCsvEl.addEventListener('click', () => {
  if (lastSummary) downloadFile('2027-accountant-sales-ledger.csv', toAccountantCsv(lastSummary), 'text/csv;charset=utf-8');
});
btnExportMdEl.addEventListener('click', () => {
  if (lastSummary) downloadFile('2027-schedule-c-tax-runbook.md', toScheduleCRunbook(lastSummary), 'text/markdown;charset=utf-8');
});
document.getElementById('btnSaveProject').addEventListener('click', () => {
  uploadSeq += 1;
  persistProject();
  downloadFile('seller-workbench-project.json', JSON.stringify(projectState(), null, 2), 'application/json');
});
// A real button keeps the project loader reachable from the keyboard.
document.getElementById('btnLoadProject').addEventListener('click', () => document.getElementById('projectFile').click());
document.getElementById('projectFile').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  e.target.value = '';
  const seq = ++uploadSeq;
  try {
    const data = JSON.parse(await file.text());
    if (seq !== uploadSeq) return;
    if (!restoreProject(data)) showError('That file is not a workbench project.');
  } catch (err) {
    if (seq === uploadSeq) showError('Could not read the project file.');
  }
});
try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  if (saved) restoreProject(saved);
} catch (err) { /* ignore a damaged saved ledger */ }
` : `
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
btnExportMdEl.addEventListener('click', goUpgrade);
document.getElementById('btnSaveProject').addEventListener('click', goUpgrade);`}
</script>
</body>
</html>`;
}

fs.mkdirSync(path.join(rootDir, 'public'), { recursive: true });
fs.mkdirSync(path.join(rootDir, 'release'), { recursive: true });
fs.writeFileSync(path.join(rootDir, 'public', 'index.html'), renderHtml({ isPro: false }));
fs.writeFileSync(path.join(rootDir, 'release', '2027-seller-profit-tax-workbench.html'), renderHtml({ isPro: true }));
console.log('Built public/index.html and release/2027-seller-profit-tax-workbench.html');
