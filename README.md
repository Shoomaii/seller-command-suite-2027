# 2027 E-Commerce & Reseller All-in-One Command Suite

100% browser-only multi-channel profit, platform fee (Shopify, Etsy, eBay, Amazon, Whatnot, Poshmark, Stripe), and Schedule C / 1099-K tax workbench — plus a 4-in-1 offline suite packager bundling all 4 Shoomaii browser tools.

## Local Test, Build & Package

```bash
npm test
npm run package
```

- Free web preview: `public/index.html` (deploy via `npx wrangler deploy`)
- Paid 4-in-1 ZIP bundle: `release/2027-ecommerce-reseller-command-suite.zip` (gitignored; upload to Etsy, Gumroad, and Payhip)
- Copy-paste marketplace listings: [`LISTINGS_ETSY_GUMROAD_PAYHIP.md`](./LISTINGS_ETSY_GUMROAD_PAYHIP.md)

## Release settings

- `SUITE_CHECKOUT_URL` (build): the $19 product page. Without it the free page shows no buy button; no personal address is baked in.
- `SUPPORT_EMAIL` (package): optional support address printed in the ZIP's START-HERE, README and LICENSE.
- The ZIP also needs `../us-import-duty-estimator/release/us-import-duty-estimator-pro.html` and the Pro builds of the Shopify planner and invoice chaser next to this repo.

Fee estimates (US, checked 2026-12-03): eBay 13.6% of the total incl. shipping, $0.30 per order at $10 or less or $0.40 above; Whatnot 8% of the item price plus 2.9% + $0.30 of the order; Etsy 6.5% + 3% + $0.25 + $0.20 listing, Offsite Ads 15% capped at $100; Poshmark $2.95 under $15, 20% at $15+. Unknown channels fall back to 2.9% + $0.30 with a warning.
