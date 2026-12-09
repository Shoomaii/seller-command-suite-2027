# Launch checklist

Hyon sells the **2027 Seller Profit & Fee Workbench** on its own for **$9**. The 4-in-1 bundle stays unlisted.

`checkoutUrl` in `suite.config.json` is the only checkout setting. Leave it `""` until the Payhip product exists.

1. **Build the ZIP.** No other repos are required.

   ```bash
   npm test && npm run package
   ```

   Optional: `SUPPORT_EMAIL=you@example.com npm run package`

   Output: `release/2027-seller-profit-fee-workbench.zip`

2. **Smoke the ZIP.** Unzip it, open `START-HERE.html`, open the workbench, load the sample, and save a project file. Drop `tests/fixtures/etsy-statement.csv` once and confirm the fee on order 1001 is $4.16, not an estimate.

3. **Create one new Payhip product** on the Free plan ($0/month, 5% per sale, plus PayPal or Stripe). Connect a processor before expecting a real card payment.
   - Digital product, price **$9**
   - File: the ZIP from step 1
   - Title and description: the Payhip blocks in `LISTINGS_ETSY_GUMROAD_PAYHIP.md`
   - Do not reuse the Shopify planner product or the invoice n8n pack (`https://payhip.com/b/tWJUD`)
   - Products → Share / Embed → copy the product URL

4. **Wire the URL and deploy** the free preview on Cloudflare Workers static assets (free plan, no Worker script).

   ```bash
   # paste the URL into suite.config.json as checkoutUrl, then:
   npm test && npm run build
   npx wrangler login   # once
   npx wrangler deploy
   ```

   Commit `suite.config.json` and `public/index.html` so the next test matches the page you deploy. The URL Wrangler prints is `https://seller-command-suite-2027.<your-subdomain>.workers.dev`.

5. **Check the sale.** In a private window, **Get the Workbench ($9)** opens the new product. Run Payhip's 100% off coupon test, download the ZIP, then delete or limit the coupon.
