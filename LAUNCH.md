# Launch checklist

Hyon does every step below. Nothing here deploys or creates a listing by itself. Details and the sell-readiness spec live with the draft PR; this is the short order of operations.

`checkoutUrl` in `suite.config.json` is the only checkout setting. `SUITE_CHECKOUT_URL` overrides it when the variable is set. Leave `checkoutUrl` as `""` until the Payhip product exists.

1. **Build the ZIP.** This repo is only tool 1. Clone these three repos as siblings of this directory (same parent folder), then build them with Node 18+ (no `npm install`; they have no dependencies):
   - `us-import-duty-estimator`: `npm test && npm run build` → `release/us-import-duty-estimator-pro.html`
   - `shopify-redirect-restore-planner`: `npm test && npm run build` → `release/shopify-redirect-restore-planner-pro.html`
   - `overdue-invoice-chaser`: `npm test && npm run build` → `release/overdue-invoice-chaser-pro.html`
   Do not set `PRO_CHECKOUT_URL` or `PAYHIP_URL` for those builds. Those variables only affect each tool's free preview, which is not in the ZIP.
   Then, here: `npm test && npm run package`
   Optional support line in the ZIP: `SUPPORT_EMAIL=you@example.com npm run package`
   Output: `release/2027-ecommerce-reseller-command-suite.zip` (gitignored). Packaging stops with `Missing required suite artifact` if any of the three HTML files is missing.

2. **Smoke the ZIP.** Unzip it, open `START-HERE.html`, open each of the 4 tools, and load each tool's sample once.

3. **Create one new Payhip product** on the Free plan ($0/mo, 5% per sale, plus PayPal or Stripe fees). Connect PayPal or Stripe first or a real card payment cannot complete.
   - Digital product, price **$19**, file = the ZIP from step 1.
   - Paste the Gumroad / Payhip title and the Full Product Description from `LISTINGS_ETSY_GUMROAD_PAYHIP.md`.
   - Do not reuse an existing tool's Payhip link. The Shopify planner's `PAYHIP_URL` is a separate $10 product, and the invoice chaser's public n8n pack is `https://payhip.com/b/tWJUD` ($10). This suite needs its own product.
   - Products → that product → Share / Embed → copy the product URL.

4. **Wire the URL and deploy the free page** on Cloudflare Workers static assets (free; this project has no Worker script). Account must already have a `workers.dev` subdomain.
   - Put the copied URL in `suite.config.json` as `checkoutUrl`.
   - `npm test && npm run build`
   - Commit `suite.config.json` and `public/index.html` so the next test run matches the page you deploy.
   - `npx wrangler login` once, then `npx wrangler deploy`.
   - The printed URL is `https://seller-command-suite-2027.<your-subdomain>.workers.dev`.

5. **Check the sale path.** Open that URL in a private window. "Get 4-in-1 Suite ($19)" must open the new Payhip product. Run Payhip's 100% off coupon test (Help Center → Testing Checkout Flow), download the ZIP, then delete or limit the coupon.
