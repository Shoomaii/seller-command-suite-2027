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

## Release settings

- Checkout URL, one place: `checkoutUrl` in [`suite.config.json`](./suite.config.json). `npm run build` bakes it into the free page. Leave it `""` until the Payhip product exists; the page then says "Buy link coming soon". `SUITE_CHECKOUT_URL`, when set, overrides the file.
- `SUPPORT_EMAIL` (package): optional support address in the ZIP. When it is unset, buyers are told to reply to the receipt.

The free preview calculates a single item with no row limit and the first 15 ledger rows. The $9 file keeps every row, saves the ledger in the browser and in a project file, and downloads the accountant CSV and Schedule C helper.

Fee estimates (US, rechecked 2026-12-09): Etsy 6.5% plus 3% + $0.25 processing, and processing includes sales tax; Offsite Ads 15% or 12% after $10k, cap $100. eBay most categories 13.6% up to $7,500 (12.7% up to $2,500 with a Basic store or above), $0.30 at $10 or less else $0.40. Whatnot commission follows the US tier card from September 21, 2026, plus 2.9% + $0.30. Poshmark $2.95 under $15, 20% at $15+. Unknown channels fall back to 2.9% + $0.30 with a warning. An imported Etsy, eBay, or Whatnot report, or a Platform Fee column, replaces the estimate.
