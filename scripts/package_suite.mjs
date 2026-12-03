import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const workspace = path.resolve(rootDir, '..');
const stageDir = path.join(rootDir, 'release', 'suite-staging');

// Buyers reach the seller through the store they bought from unless SUPPORT_EMAIL is set; no personal address is baked in.
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || '';
if (SUPPORT_EMAIL && !/^[^\s@"'<>?]+@[^\s@"'<>?]+\.[a-z]{2,}$/i.test(SUPPORT_EMAIL)) {
  throw new Error(`Invalid SUPPORT_EMAIL: ${SUPPORT_EMAIL}`);
}
const SUPPORT_LINE = SUPPORT_EMAIL
  ? `Support: ${SUPPORT_EMAIL}`
  : 'Support: reply to your purchase receipt or message the seller on the store where you bought this.';

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(path.join(stageDir, 'templates'), { recursive: true });

const filesToCopy = [
  [path.join(rootDir, 'release', '2027-seller-profit-tax-workbench.html'), '01-2027-seller-profit-tax-workbench.html'],
  [path.join(workspace, 'us-import-duty-estimator', 'release', 'us-import-duty-estimator-pro.html'), '02-us-import-duty-estimator-pro.html'],
  [path.join(workspace, 'shopify-redirect-restore-planner', 'release', 'shopify-redirect-restore-planner-pro.html'), '03-shopify-redirect-restore-planner-pro.html'],
  [path.join(workspace, 'overdue-invoice-chaser', 'release', 'overdue-invoice-chaser-pro.html'), '04-overdue-invoice-chaser.html'],
];

for (const [src, destName] of filesToCopy) {
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required suite artifact: ${src}`);
  }
  fs.copyFileSync(src, path.join(stageDir, destName));
}

const salesTemplate = [
  'Date,Channel,SKU,Item,Qty,Sale Price,Shipping Collected,COGS,Shipping Paid,Ad Spend,Other Costs,Status',
  '2027-01-05,Shopify,SKU-101,Sample Product A,1,45.00,6.00,12.00,5.25,3.00,0.75,Completed',
  '2027-01-10,Etsy,SKU-102,Sample Product B,1,32.00,5.00,8.50,4.80,1.50,0.50,Completed',
  '2027-01-18,eBay,SKU-103,Sample Product C,1,64.00,9.00,20.00,8.75,0.00,0.60,Completed',
  '2027-02-01,Amazon,SKU-104,Sample Product D,1,39.00,0.00,11.00,6.20,2.50,0.50,Completed',
  '2027-02-09,Whatnot,SKU-105,Sample Product E,1,52.00,5.00,21.00,4.90,0.00,0.40,Completed',
].join('\n') + '\n';

const inventoryTemplate = [
  'SKU,Item Name,Supplier,Origin Country,HTS Code,Unit Cost,Units In Stock,Reorder Point,Target Retail Price',
  'SKU-101,Sample Product A,Factory One,VN,4202.92,12.00,85,20,45.00',
  'SKU-102,Sample Product B,Studio Supply,US,,8.50,40,10,32.00',
].join('\n') + '\n';

fs.writeFileSync(path.join(stageDir, 'templates', '2027-reseller-sales-template.csv'), salesTemplate);
fs.writeFileSync(path.join(stageDir, 'templates', '2027-inventory-cogs-template.csv'), inventoryTemplate);

const startHereHtml = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>2027 E-Commerce & Reseller Command Suite — Start Here</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #0b1221; color: #f8fafc; margin: 0; padding: 32px 16px; }
  .wrap { max-width: 860px; margin: 0 auto; }
  h1 { margin: 0 0 8px; font-size: 26px; }
  p.lead { color: #cbd5e1; margin: 0 0 24px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
  a.card { display: block; background: #13203b; border: 1px solid #1e3a5f; border-radius: 12px; padding: 18px; color: inherit; text-decoration: none; }
  a.card:hover { border-color: #14f195; }
  .tag { display: inline-block; font-size: 11px; font-weight: 700; color: #042f2e; background: #14f195; padding: 2px 8px; border-radius: 999px; margin-bottom: 8px; }
  h2 { margin: 0 0 6px; font-size: 17px; }
  p { margin: 0; font-size: 13.5px; color: #cbd5e1; line-height: 1.45; }
</style></head><body><div class="wrap">
  <h1>2027 E-Commerce &amp; Reseller Command Suite</h1>
  <p class="lead">All 4 tools run 100% locally in your browser with zero subscriptions, zero logins, and zero cloud uploads. Click any tool below to open it.</p>
  <div class="grid">
    <a class="card" href="./01-2027-seller-profit-tax-workbench.html"><span class="tag">TOOL 1</span><h2>2027 Seller Profit, Fee &amp; 1099-K Workbench</h2><p>Built-in fee math for Shopify, Etsy, eBay, Amazon, Whatnot &amp; Poshmark + unlimited CSV P&amp;L + Accountant &amp; Schedule C exports.</p></a>
    <a class="card" href="./02-us-import-duty-estimator-pro.html"><span class="tag">TOOL 2</span><h2>US Import Duty &amp; Landed Cost Estimator Pro</h2><p>Unlimited SKU CSV tariff &amp; FY2027 CBP MPF/HMF calculator (Section 301/232 + USMCA) with DDP retail price recommendations.</p></a>
    <a class="card" href="./03-shopify-redirect-restore-planner-pro.html"><span class="tag">TOOL 3</span><h2>Shopify Redirect Overwrite &amp; Rollback Pro</h2><p>Catch silent URL overwrites, duplicate conflicts, chains &amp; loops before importing Shopify redirects + 1-click rollback CSVs.</p></a>
    <a class="card" href="./04-overdue-invoice-chaser.html"><span class="tag">TOOL 4</span><h2>Overdue-Invoice Chaser &amp; AR Aging Workbench</h2><p>Group unpaid wholesale/client invoices into 4 aging buckets and generate tone-escalating payment reminders in seconds.</p></a>
  </div>
  <p style="margin-top:22px;font-size:13px;color:#94a3b8;">Starter Excel/Google Sheets CSV templates are inside the <code>templates/</code> folder. License terms in <code>LICENSE.txt</code>. ${SUPPORT_LINE.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>
</div></body></html>`;

fs.writeFileSync(path.join(stageDir, 'START-HERE.html'), startHereHtml);
fs.writeFileSync(path.join(stageDir, 'LICENSE.txt'), [
  '2027 E-Commerce & Reseller All-in-One Command Suite — Commercial Single-Seat / Team License',
  '===========================================================================================',
  'Copyright (c) 2026-2027 Shoomaii. All rights reserved.',
  '',
  'PERMITTED USE:',
  '- Install and run all 4 offline HTML workbooks and starter CSV templates on unlimited computers',
  '  owned by you or your business (including for client bookkeeping and store operations).',
  '- Export unlimited CSV reports, tax runbooks, redirect plans, and AR trackers.',
  '',
  'RESTRICTIONS:',
  '- You may NOT resell, sublicense, repackage, or publicly redistribute the raw HTML files,',
  '  templates, or ZIP archive as a standalone product or template.',
  '',
  'DISCLAIMER:',
  '- Software is provided "AS IS" without warranty of any kind. Tax, tariff, and accounting outputs',
  '  are bookkeeping references; confirm final filings with your CPA or licensed customs broker.',
  '',
  SUPPORT_LINE,
].join('\n') + '\n');
fs.writeFileSync(path.join(stageDir, 'README.txt'), [
  '2027 E-Commerce & Reseller All-in-One Command Suite (Offline Pro)',
  '=================================================================',
  '1. Unzip this folder anywhere on Mac, Windows, or Chromebook.',
  '2. Double-click START-HERE.html to launch any of the 4 offline browser tools.',
  '3. Use templates/2027-reseller-sales-template.csv in Excel or Google Sheets to log sales, then drop it into Tool #1 for instant P&L and Schedule C tax prep.',
  '',
  'License: See LICENSE.txt (personal & commercial use for your own stores/clients; no resale of raw bundle).',
  SUPPORT_LINE,
].join('\n') + '\n');

const zipPath = path.join(rootDir, 'release', '2027-ecommerce-reseller-command-suite.zip');
fs.rmSync(zipPath, { force: true });
execFileSync('python3', ['-c', `
import os, zipfile
stage = ${JSON.stringify(stageDir)}
out = ${JSON.stringify(zipPath)}
with zipfile.ZipFile(out, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
    for root, _, files in os.walk(stage):
        for f in sorted(files):
            full = os.path.join(root, f)
            zf.write(full, os.path.relpath(full, stage))
print('Built suite ZIP:', out, os.path.getsize(out), 'bytes')
`], { stdio: 'inherit' });
