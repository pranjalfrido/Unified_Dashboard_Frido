## E2 Net revenue / Net ROAS (agent E2)

Status: built, local commits, not pushed. The cache job was NOT run and no live query was run; only `bq --dry_run`.

**Bytes.** Final `--dry_run` of the exact changed `salesDailyByCategory` text (`scripts/generate-ads-cache.mjs`, window 2026-09-19 to 2026-12-17): **102,699,295 bytes**, identical to the draft (today 83,718,266; +19.0 MB, +22.7 % per cache run).

**What changed**
- `scripts/generate-ads-cache.mjs`: 5 extra SUMs on `salesDailyByCategory` (`gross_inc_gst`, `cancel_rev`, `return_rev` = RTO + Return, `cir_rev`, `exch_rev`); mapper passes `grossInc, cancelRev, returnRev, cirRev, exchRev`; rows now sorted (date, platform, category, sub-category) so the JSON is deterministic. Old fields unchanged.
- `src/adsNetRevenue.js` (new): net = ex-GST revenue x (1 - (cancel + return/RTO + CIR) / gross inc GST), same formula as `computeNetRevenueMeasures` (Exchange not deducted); `netRoas = net / spend`; `netTotal` for the Total row. Missing field gives null, never gross.
- `src/App.jsx` (`buildSpendDetailFromDaily`): category and product rows get a real `netRevenue` (null when the cache has no net inputs; it was a copy of gross before). Legacy By Product table got the same two columns.
- `src/ads/desktop/AdsTablesV2.jsx` (the new-layout Products / Categories table, every tab that has it): **Net revenue** after Revenue, **Net ROAS** after ROAS, in the Total row too, in the CSV export, sortable. Net ROAS is plain text, not coloured: net revenue is already after returns, so the gross 1x / breakeven colour rules would mislead. No vs-prev pill on the two new columns (no previous-period net is cached). Missing net shows a dash with the tooltip "Net revenue arrives with the next cache refresh". CRED and the Flipkart/Myntra estimate rows have no net figure: dash, and the Total's tooltip names the rows it leaves out (Net ROAS total divides by the spend of the rows included). CRED's own tab table (`CredProductsTable`) is not changed. Phone/tablet layouts are not changed.
- Saved column order for the legacy By Product table resets once (column set changed).

**Checks** (cached server :3020, fake clock 12 Dec 10:00, spare Vite ports, clean temp worktree of 832b172f with dummy env, removed after)
- Numbers at 1366x768, 1920x1080 and 1280x720 DPR 1.5 on Ads Overall + D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED: old cache (empty state) vs 832b172f: **0 numeric cells lost or changed**; the only new cells are dashes. Filled fixture vs 832b172f: 0 lost; only new Net cells added. (Flipkart/Myntra pages show the same apiErr in the baseline: cached server has no answer.)
- Hover on a dash cell: tooltip text correct, page height unchanged (2812 before and after).
- Phone 390x844, 360x780 and tablet 768x1024, flag off and on, Ads Overall + D2C + Amazon vs 832b172f: all 18 PNGs **pixel-identical**.
- `npx vitest run`: 70 files, 698 tests pass (9 in `src/adsNetRevenue.test.js`: net formula, Exchange not deducted, never below zero, missing field = null not gross, Net ROAS, total with excluded rows). `vite build` OK. ESLint: no new errors in the touched files (App.jsx error count equals HEAD for the Ads ranges).
- Crops (filled state uses a fixture: cache copy with synthetic net inputs, via `ADS_FIXTURE` in `.laptop/capture.mjs`; values are illustrative): `docs/responsive/cn_crops/e2_filled_overall_1366.png`, `e2_filled_amazon_1366.png`, `e2_empty_overall_1366.png`, `e2_empty_amazon_1366.png`.

**Notes for release:** the Net columns fill only after the hourly cache job rebuilds `ads-data.json` post merge (RELEASE_CHECKLIST updated). At 1366 px the new columns narrow the Product name column (names truncate earlier, full name in the hover title). NavAI knowledge updated (PULSE_METRICS both copies, PULSE_PLAYBOOK both copies, ENDPOINT_MAP, test questions 148 and 151); NavAI needs a canary redeploy to pick it up.
