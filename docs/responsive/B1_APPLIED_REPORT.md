# B1 applied: International out of D2C (option A)

Branch `revamp/desktop`, local commit only. Spec: `B1_INTERNATIONAL_IMPACT.md`. No BigQuery was used: numbers below come from running the old and the new aggregation on the cached payloads (`public/sales-data.json` = 1-15 Dec 2026, `public/sales-data-lastmonth.json` = Nov 2026).

## What changed

API (`api/`)
- `api/_intlSplit.js` (new): `addLegacyIntlToChMap()`. The legacy Shopify International table (`fact_shopify_international_orders`) now goes into `chMap.International` instead of being added to `chMap.Shopify`. Its net is its ex-GST revenue, as before (option A), so the sum of `chMap` (Overall gross, ex-GST, net) is bit-identical. Orders and units come from `intlTotals` (the larger of that and the existing Amazon International count; never summed).
- `api/bq.js`: current-period block (was l.1817-1828) and `prevChMap` (was l.2773-2778) use it; `chMap.Shopify` is India only. The resolved-engine block (was l.4555-4567) no longer subtracts the International ex-GST from the GST ratio and no longer re-adds it to Shopify net (it is already in `chMap.International`). `international.totals` carries `chMapSplit: true` (marker for the cache loader). No SQL text changed; the two legacy-table queries stay (they feed `chMap.International`).
- `api/_bq.js`: dead `'Shopify International'` removed from `CHANNEL_GROUPS.d2c.subChannels` (no effect; comment updated).

Client
- `src/intlSplit.js` (new): `splitLegacyIntl(data)`. For OLD cache files (`chMap.Shopify` still includes International, no `chMapSplit` marker) it moves International into its own key, current and previous period. A split payload is left alone, so nothing is subtracted twice. `src/dataCache.js` applies it in `loadDataFile` (all three paths: network, saved copy, plain). `scripts/weekly-review/cross-check.mjs` applies it to the cache files it reads.
- `src/sales/desktop/channelView.js`: D2C `dailyKeys` / `skuCh` are `['Shopify']`; International row removed from the D2C Sub-channels table; comments.
- `src/sales/desktop/ChannelTabV2.jsx`: "part of the D2C total" wording and the "International is in the total" sub-line removed.
- `src/pnl/desktop/PnLOverallV2.jsx`: the `shopify` footnote reason removed (P&L D2C and Sales D2C now agree).
- `src/ads/desktop/AdsDesktopV2.jsx` (only the two text lines, tooltip and sub-line): "D2C = Shopify India sales, International excluded." and "D2C, International excluded".
- Comments only: `useLastMonth.js`, `paceData.js`.
- Not changed because they read `chMap.Shopify` and are right as they are: `App.jsx` (phone overall ROAS l.6002, Ads l.12206), `utils.js:500`, `marketingData.js`, `channelsData.js` (International is now its own row by key), `scripts/weekly-review/assemble.mjs` (ROAS numerator list has no International; the weekly review's International row now fills from `chMap.International`), `scripts/generate-alerts-phase2.mjs` and `src/alerts/phase1Rules.js` (D2C figures drop by the International amount; Overall unchanged), `scripts/generate-ads-cache.mjs` (already India only).
- `mobileChannelConfig.js:55` phone text: left unchanged (placeholder; does not mention D2C).

Tests: `src/intlSplit.test.js` (new: grouping, old-to-new move, Overall invariance gross/ex-GST/net current and previous, no double subtraction, Amazon International not double counted, Overview row, ROAS numerator, real Dec and Nov cached files). `channelView.test.js`, `channelsData.test.js`, `marketingData.test.js` read the cached files through `splitLegacyIntl` (as the app loads them); `weeklyReviewData.test.js` has a new B1 test. Full `npm test`: 67 files, 679 tests pass.

## Before / after (cached payloads)

| Figure | Dec 1-15 before | after | Nov before | after |
|---|---|---|---|---|
| D2C gross | 155,598,939 | 155,592,203 | 323,266,353 | 323,263,087 |
| D2C ex-GST | 138,737,704 | 138,731,975 | 286,548,696 | 286,545,929 |
| D2C net | 110,430,950 | 110,425,221 | 226,163,101 | 226,160,334 |
| D2C orders / units | 89,527 / 124,797 | same | 181,290 / 248,797 | same |
| International gross / ex-GST / net | 0 (not a row) | 6,736 / 5,729 / 5,729 | 218 (Amazon part) | 3,484 / 2,952 / 2,952 |
| International orders / units | none | 164 / 180 | 3 / 2 | 72 / 76 |
| D2C ROAS (Meta+Google) | 3.93937 | 3.93921 | 3.90639 | 3.90635 |
| Overall ROAS (Overview tile formula, incl. CRED) | 5.27250 | 5.27237 | 5.30788 | 5.30785 |
| Overall: sum of chMap gross / ex-GST / net | 297,978,160.48 / 266,122,121.42 / 219,400,943.90 | identical | 609,328,806.29 / 540,087,489.23 / 436,369,056.10 | identical |
| `totalRev`, `netRevenueCalc`, `nOrders` (tiles) | 297,407,703 / 219,400,944 / 149,409 | identical | 609,328,807 / 436,369,056 / 308,887 | identical |
| Previous period D2C gross (`prevChMap`) | 176,134,723 | 176,131,783 | 328,672,738 | 328,668,177 |

Overview rows (gross, Dec): D2C 155,598,939 to 155,592,203; a new International row 6,736 (0.0 %, so it falls under the folded "other" row; Nov 3,484, replacing the old 218 Amazon-only row). All other rows identical. Sales D2C Sub-channels table: MyFrido + Mobility only. P&L D2C: unchanged (already India only); the footnote about the 6,736 gap is gone.

Note: the doc's "Ads Overall ROAS 5.27116" uses the Ads page's own revenue list; the Overview formula above includes CRED. Both move by the same -0.00013 order.

## Old cache files (until regenerated)

The cached files in `public/` still have International inside `chMap.Shopify`. The app moves it out when it loads them, from `international.totals` / `prevRev` / `prevExcRev` (which are rounded, so D2C can differ from the regenerated value by under Rs 1). Orders and units of Shopify are not touched. Regeneration step (added to `RELEASE_CHECKLIST.md`, section 2 step 4): run the hourly job after the merge so `pnl-data*.json` / `sales-data*.json` carry the new `chMap`. NavAI reads `pnl-data.json` directly: until regenerated it still sees the old D2C.

## Checks
- `npm test`: 679 pass. `npm run build`: ok. ESLint on touched files: no new errors (the remaining ones in `api/bq.js` unused vars l.1996-2002, 3892, 4314-4315, 4878 and `api/_bq.js:10,12` `process` already existed).
- Phone / tablet: no layout, CSS or component structure change. Numbers shift by the amounts above. Phone Overview channel list may gain an International row only if it is above the 1 % fold (not in Dec or Nov). No screenshot pixel diff was run; the change is data and text only (no file in the phone path changed except through `chMap`).

## NavAI items (listed only; the NavAI doc agent updates them; `frido-data-connector/lib/` not edited)
- `frido-data-connector/knowledge/PULSE_METRICS.md` 14g (D2C Gross "includes International"; Sub-channels list) and the `docs/` mirror.
- `frido-data-connector/knowledge/ENDPOINT_MAP.md:187` (`chMap` keys: International is its own key; Shopify = India only).
- `frido-data-connector/knowledge/CLAUDE.md` l.458-474 (D2C definition, `Shopify International`).
- `frido-data-connector/lib/` D2C tool / query wording (check whether it adds the legacy table to D2C).
- `docs/pulse_test_set.csv` (D2C revenue and ROAS questions).
- NavAI needs a canary redeploy afterwards (manual `gcloud`).
