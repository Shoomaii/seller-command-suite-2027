# Listing Kit — 2027 Seller Profit & Fee Workbench ($9 once)

> **File to upload:** `release/2027-seller-profit-fee-workbench.zip` (from `npm run package`)
> **Where to list first:** Payhip at **$9**. Etsy and Gumroad can wait.
> **Checkout URL:** `checkoutUrl` in [`suite.config.json`](./suite.config.json) only.
> **What this is not:** the import-duty estimator, the Shopify redirect planner, or the invoice chaser. Those stay separate products.

The $9 price matches other paid reseller trackers (about $9 to $15). The free page is the lead magnet: one item with no limit, and the first 15 rows of a ledger or an imported report. The paid file is the full year, saved in the browser and in a project file, plus the accountant CSV and the Schedule C helper.

---

## Payhip title

```text
2027 Seller Profit & Fee Workbench — Etsy, eBay, Whatnot, Poshmark (offline, $9 once)
```

## Product description

```markdown
See what you keep after marketplace fees, and read the fees Etsy, eBay, and Whatnot already charged.

The **2027 Seller Profit & Fee Workbench** is one offline HTML file for **$9 once**. Open it in a browser on Mac, Windows, or Chromebook. Nothing is uploaded. There is no subscription.

### What you can do

- Check one sale on Shopify, Etsy, eBay, Amazon, Whatnot, Poshmark, or Stripe. Change the Whatnot tier and category (US card in effect since September 21, 2026), the eBay category and store level, and the Etsy Offsite Ads rate (12% or 15%). That Offsite rate applies only to orders attributed to Offsite Ads.
- Drop an **eBay transaction report** or a **Whatnot weekly orders report**. The workbench uses the fees in the file instead of a guess. eBay's own help page describes that report but does not publish the CSV column names; the columns used here are the ones sellers list in eBay Community posts. **Etsy monthly statement import is beta, unverified format**, until a real Etsy export confirms the columns.
- Or paste your own sales CSV. Add a Sales Tax column when processing fees include tax, and a Platform Fee column when you already know the fee.
- See channel totals, a monthly P&L, and a **1099-K estimate**: completed payments versus a platform-style gross, with refunds, shipping, sales tax, and fees called out. For 2026, a payment app or online marketplace must file Form 1099-K only when gross payments exceed $20,000 and the number of transactions exceeds 200. Payment-card payments have no minimum. A platform may still send a form below that threshold, and some states use a lower one. This file is an estimate, not a tax form.
- Save the ledger in the browser, or save and load a project file. Download an accountant CSV and a Schedule C helper.

Fee figures are US bookkeeping estimates checked in December 2026. Confirm a filing with a CPA.

A starter CSV is in the `templates` folder.
```

---

## Etsy title (140 characters max) — later

```text
2027 Seller Profit Fee Tracker | Offline Etsy eBay Whatnot Poshmark Calculator | CSV Import and 1099-K Estimate Helper
```

## Etsy tags (20 characters max) — later

1. `reseller spreadsheet`
2. `etsy fee calculator`
3. `ebay profit tracker`
4. `whatnot seller tool`
5. `poshmark fees`
6. `1099k estimate`
7. `schedule c helper`
8. `seller bookkeeping`
9. `profit tracker`
10. `platform fee tool`
11. `small business tax`
12. `offline spreadsheet`
13. `reseller ledger`

---

## Release checklist

Follow [`LAUNCH.md`](./LAUNCH.md). Build with `npm run package` in this repo only. Put the new Payhip URL in `suite.config.json`, rebuild, and deploy `public/` with `npx wrangler deploy`.
