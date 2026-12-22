# 2027 Seller Profit & Fee Workbench

Browser-only profit, platform-fee, and 1099-K **estimate** helper for Shopify, Etsy, eBay, Amazon, Whatnot, Poshmark, and Stripe. The paid download is this one file for **$9**. It does not include the import-duty estimator, the Shopify redirect planner, or the invoice chaser.

## Local test, build, and package

```bash
npm test
npm run package
```

- Free preview: `public/index.html` (deploy with `npx wrangler deploy`)
- Paid ZIP: `release/2027-seller-profit-fee-workbench.zip` (gitignored)
- Listing copy: [`LISTINGS_ETSY_GUMROAD_PAYHIP.md`](./LISTINGS_ETSY_GUMROAD_PAYHIP.md)
- Launch steps: [`LAUNCH.md`](./LAUNCH.md)

For an optional offline release check with Playwright, Chromium and Python 3 already available, run `node tests/browser.cjs` after packaging. Set `CHROMIUM_PATH` for a custom executable. The check extracts the ZIP into a temporary folder and intercepts preview upgrade clicks locally.

The sample button leaves the browser's saved ledger alone. Calculate or save explicitly to replace it. For full recovery keep the project JSON. The accountant CSV records fees as fixed amounts and appends a Linked Refund Already Netted column for payments already reduced by a linked refund. Do not deduct that amount again. Older CSVs without this field cannot recover those adjustments.

## Release settings

- Checkout URL, one place: `checkoutUrl` in [`suite.config.json`](./suite.config.json). `npm run build` bakes it into the free page. Leave it `""` until the Payhip product exists; the page then says "Buy link coming soon". `SUITE_CHECKOUT_URL`, when set, overrides the file.
- `SUPPORT_EMAIL` (package): optional support address in the ZIP. When it is unset, buyers are told to reply to the receipt.

The free preview calculates a single item with no row limit and the first 15 ledger rows. The $9 file keeps every row, saves the ledger in the browser and in a project file, and downloads the accountant CSV and Schedule C helper.

Imports: your own ledger CSV, the accountant CSV this file exports, an Etsy monthly statement, an eBay transaction report, a Whatnot weekly orders report, a Shopify orders export (Shopify rates, one row per order, Taxes as sales tax) and an Etsy sold-orders or sold-order-items export (Etsy rates). Amounts may carry currency codes or symbols. Dates may be YYYY-MM-DD, MM/DD/YYYY or DD/MM/YYYY (decided per file), 2-digit years, YYYY/MM/DD, or spelled out (Jan 4, 2027). Unreadable money values, unreadable or missing dates, negative amounts and platforms without a fee table are all reported, never silently counted. A platform without a fee table keeps its own name and 1099-K line. Workbooks and PDFs get a save-as-CSV message.

Shopify orders CSV: keep Name, Financial Status and Subtotal. Sorting rows or adding a Channel override does not turn additional line items into payments. Uncollected orders (pending, authorized, unpaid, expired or voided) are excluded with a notice, including their costs. Record any incurred costs separately. Consolidate costs on each order totals row. Duplicate totals, extra line-item amounts and partial payments or refunds stop the import. For partials, use a manual ledger with reconciled payments, refunds, tax and fees.

Fee estimates (US, rechecked 2026-12-09): Etsy 6.5% plus 3% + $0.25 processing, and processing includes sales tax. Offsite Ads are 15%, or 12% after a shop has passed $10k, capped at $100, and only on ad-attributed orders. eBay most categories are 13.6% up to $7,500 (12.7% up to $2,500 with a Basic store or above), $0.30 at $10 or less else $0.40. Whatnot commission follows the US tier card from September 21, 2026, plus 2.9% + $0.30. Poshmark is $2.95 under $15 and 20% at $15+. Unknown channels fall back to 2.9% + $0.30 with a warning. A Platform Fee column, or an imported eBay or Whatnot report, replaces the estimate. Etsy statement import is beta until a real export confirms the columns. eBay CSV headers come from Community posts; eBay's help page does not list them.
