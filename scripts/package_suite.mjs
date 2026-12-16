import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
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

const workbench = path.join(rootDir, 'release', '2027-seller-profit-tax-workbench.html');
if (!fs.existsSync(workbench)) {
  throw new Error(`Missing workbench file: ${workbench}. Run npm run build first.`);
}
fs.copyFileSync(workbench, path.join(stageDir, '2027-seller-profit-fee-workbench.html'));

const salesTemplate = [
  'Date,Channel,SKU,Item,Qty,Sale Price,Shipping Collected,Sales Tax,COGS,Shipping Paid,Ad Spend,Status',
  '2027-01-05,Shopify,SKU-101,Sample Product A,1,45.00,6.00,0.00,12.00,5.25,3.00,Completed',
  '2027-01-10,Etsy,SKU-102,Sample Product B,1,32.00,5.00,2.40,8.50,4.80,1.50,Completed',
  '2027-01-18,eBay,SKU-103,Sample Product C,1,64.00,9.00,0.00,20.00,8.75,0.00,Completed',
  '2027-02-01,Whatnot,SKU-105,Sample Product E,1,52.00,5.00,0.00,21.00,4.90,0.00,Completed',
].join('\n') + '\n';
fs.writeFileSync(path.join(stageDir, 'templates', '2027-reseller-sales-template.csv'), salesTemplate);

const startHereHtml = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>2027 Seller Profit & Fee Workbench — Start Here</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #0b1221; color: #f8fafc; margin: 0; padding: 32px 16px; }
  .wrap { max-width: 760px; margin: 0 auto; }
  h1 { margin: 0 0 8px; font-size: 26px; }
  p { color: #cbd5e1; }
  a.card { display: block; background: #13203b; border: 1px solid #1e3a5f; border-radius: 12px; padding: 18px; color: inherit; text-decoration: none; }
  a.card:hover { border-color: #14f195; }
  h2 { margin: 0 0 6px; font-size: 17px; }
</style></head><body><div class="wrap">
  <h1>2027 Seller Profit &amp; Fee Workbench</h1>
  <p>One offline browser file. It estimates US marketplace fees, reads Etsy, eBay, and Whatnot reports using the fees they already charged, and keeps a profit ledger with a 1099-K estimate. Nothing is uploaded.</p>
  <a class="card" href="./2027-seller-profit-fee-workbench.html"><h2>Open the workbench</h2><p>Load the sample, import a platform CSV, and save a project file. Fee figures are estimates until a report or a Platform Fee column replaces them.</p></a>
  <p style="margin-top:22px;font-size:13px;color:#94a3b8;">A starter ledger is in <code>templates/2027-reseller-sales-template.csv</code>. License terms are in <code>LICENSE.txt</code>. ${SUPPORT_LINE.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>
</div></body></html>`;

fs.writeFileSync(path.join(stageDir, 'START-HERE.html'), startHereHtml);
fs.writeFileSync(path.join(stageDir, 'LICENSE.txt'), [
  '2027 Seller Profit & Fee Workbench — Single-user license',
  '========================================================',
  'Copyright (c) 2026-2027 Shoomaii. All rights reserved.',
  '',
  'You may run this HTML file and the starter CSV on computers you or your business own,',
  'including for your own stores and for client bookkeeping.',
  '',
  'You may not resell, sublicense, or redistribute the HTML file, template, or ZIP as a product.',
  '',
  'The file is provided "AS IS". Fee and tax outputs are bookkeeping estimates. Confirm filings with a CPA.',
  '',
  SUPPORT_LINE,
].join('\n') + '\n');
fs.writeFileSync(path.join(stageDir, 'README.txt'), [
  '2027 Seller Profit & Fee Workbench ($9 offline file)',
  '====================================================',
  '1. Unzip this folder on Mac, Windows, or Chromebook.',
  '2. Double-click START-HERE.html, then open the workbench.',
  '3. Use templates/2027-reseller-sales-template.csv, or drop an Etsy monthly statement, an eBay transaction report, or a Whatnot weekly orders report.',
  '4. Save a project file if you want the ledger outside the browser.',
  '',
  'This download is the workbench only. It does not include the import-duty estimator, the Shopify redirect planner, or the invoice chaser.',
  '',
  SUPPORT_LINE,
].join('\n') + '\n');

const zipPath = path.join(rootDir, 'release', '2027-seller-profit-fee-workbench.zip');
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
print('Built workbench ZIP:', out, os.path.getsize(out), 'bytes')
`], { stdio: 'inherit' });
