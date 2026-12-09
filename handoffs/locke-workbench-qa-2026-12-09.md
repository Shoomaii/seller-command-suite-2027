# Seller Profit & Fee Workbench: independent package verification

Tested the $9 standalone draft at `31501d0b608a7ac45b805109445575f0afdce708` ([PR #2](https://github.com/Shoomaii/seller-command-suite-2027/pull/2)). This handoff does not change product source or approve a merge or release.

## Verified

- All 22 repository tests passed on Node v24.22.3.
- The package built without sibling repositories and passed ZIP integrity checks. It contains the standalone HTML, Start Here page, starter CSV, README and license.
- Loaded the packaged script in a simulated DOM: sample results rendered, the three export actions worked, local save was called, and the Etsy fixture returned $4.16 in fees. That fixture does not verify real Etsy export compatibility.
- No live-browser smoke check or Payhip checkout test was completed.

## Reproduce

From a clean checkout of the tested commit, with Node and Python 3 installed:

```sh
unset SUITE_CHECKOUT_URL SUPPORT_EMAIL
npm test
npm run package
unzip -t release/2027-seller-profit-fee-workbench.zip
```

The private copy handed off on Dec. 9 was 25,349 bytes; its SHA-256 is `7a2bc1e927fcd87d193f04e22c90ebbd2ab7517290feeb524491a94aec8bbe5e`. The packager uses file timestamps, so a fresh build need not match this checksum. The paid ZIP is not checked in.

For a live smoke check: unzip, open `START-HERE.html`, load the sample, and check that **Save project file** downloads a JSON. Test the actual checkout and download separately after the team sets up the intended storefront. No checkout, product listing, deployment, or merge was performed.
