# CN + E2 report (19 Dec)

## Summary
1. Offline credit notes: the premise was mostly wrong. Offline net already subtracted ex-GST credit notes on every current-period screen. Booking rule stays the credit-note date (CNs carry no original-invoice link).
2. Fixed the real bug: previous-period Offline net was gross. `applyOfflinePrev` overrides `prevChMap.offline_sales` from the `prevOffline` rows already fetched (no new SQL). Offline vs previous on the 16 Dec cache, 1-15 Dec: -22.1% -> +1.0% (previous net 2,25,75,311 -> 1,74,17,884). Nov vs Oct: -56.8% -> -51.8%. Only visible once the API is deployed and caches refresh.
3. One shared definition: `offlineNetFromTotals` (api/_bq.js) and `src/offlineNet.js`, used by chMap, Offline tab, Sales channelView and P&L Offline. Current-period numbers unchanged (tested).
4. New "Credit notes" lines: Overview "Where gross revenue goes" (taken out of RTO & returns: 2.48 Cr / 10.5% -> 2.38 Cr / 10.1%, Credit notes 10.57 L / 0.4%), a new Sales > Offline card, and a clearer P&L Offline step. No phone card changed.
5. "Credit Notes %" badge now compares the rate with the previous period and a rise is red (old tile, phone tile, new desktop card). On phone Sales > Offline the badge changes from red amount delta to green rate delta: the only intended phone change.
6. NavAI: P&L bundle re-vendored, lib tools fixed (D2C excludes International, offline net ex-GST credit notes), knowledge files updated. No redeploy; canary after release to main (RELEASE_CHECKLIST step 7).
7. E2 built: Net revenue and Net ROAS columns in the Ads Products/Categories tables (all tabs, Total row, CSV, sortable). Dry run 102,699,295 bytes (+19.0 MB per cache run, as approved). Cells show a dash until the hourly cache job reruns after merge; never gross.
8. Net ROAS is plain text (net is already after returns); CRED and Flipkart/Myntra estimate rows show a dash.
9. Checks: 698 tests pass, build ok, numbers differ only by the items above, phone/tablet identical except the Sales > Offline badge.
10. For Suraj: after merge, rerun the ads cache job and the P&L/sales cache jobs, then verify Net columns fill and the Offline delta reads +1.0%. Still to check on your side: a Tally CN extract for Nov (feed treated as complete).

---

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

## Offline credit notes (agent CN)

Status: built, local commits (`c8ca7af5`, `c147ddaf`, `e8c68568`), not pushed. No live BigQuery, no new SQL, no extra bytes. Credit-note feed treated as complete at source (Suraj, 19 Dec: he will check a Tally CN extract for Nov). Booking rule: credit-note date.

**What changed**
- One definition: `offlineNetFromTotals` (`api/_bq.js`) and `offlineNet` / `offlineNetFromParts` (`src/offlineNet.js`): net = sales ex-GST minus |credit notes ex-GST|; CN inc-GST is only the Return % numerator, never deducted from net again. Used by `chMap.offline_sales`, the Sales Offline tab (tiles, daily series, export), the channel view and entity table, and the P&L Offline build. Current-period numbers do not change (tests below). The weekly review, WBR and alerts jobs call the API / page logic, so they follow; no separate recompute found.
- Previous-period fix: `applyOfflinePrev` (`api/_bq.js`, called in `prevChMap` in `api/bq.js`) overrides `prevChMap.offline_sales` from the already-fetched `prevOffline` rows (gross ex-GST was being used as "net").
- Credit notes as its own line: Overview "Where gross revenue goes" (new "Credit notes" part, taken out of "RTO & returns", same total, GST balance adjusted); Sales > Offline: new card "Where gross revenue goes" (Net revenue / Credit notes / GST, share change in pts) in `OfflineBreakdownCard.jsx`; P&L > Offline "Where each rupee goes": the existing "Credit notes" step now has its own tooltip (it showed the Returns text). Phone layouts: no new card.
- Badge (docs/BACKLOG.md:25): Offline "Credit Notes %" now compares the rate (not the amount) with the previous period and a rise is red, a fall green (old layout tile `OfflineTab`, phone tile `creditNotesPct` with `lowerIsBetter`; the new desktop card uses the same rule).
- NavAI: `vendor/pnl/pnl-bundle.mjs` rebuilt from the current P&L page (`node scripts/build-pnl-bundle.mjs HEAD`, local, no network; SOURCE.txt updated); `lib/pnlHeadless.js` moves International out of a pre-B1 payload (copy of `src/intlSplit.js`, kept identical by a test); `lib/pnlTool.js` prints the D2C and Offline definitions; `lib/salesCategorySql.js` re-verified identical to `api/bq.js` (already Shopify India only; comment added). Knowledge: `PULSE_METRICS.md` (both copies: item 14l reworded, new item 58), `PULSE_PLAYBOOK.md` (both), `ENDPOINT_MAP.md` (`prevChMap.offline_sales`), `repo-scope.json` (`src/offlineNet.js`), `docs/pulse_test_set.csv` rows 152-153. NavAI needs the manual canary redeploy after the release (RELEASE_CHECKLIST step 7 already says so).

**Offline "vs previous" (net), before / after.** Computed by running the old and the new aggregation on the cached 16 Dec payload (`public/pnl-data.json` = `sales-data.json`, 1-15 Dec vs 16-30 Nov); the live API would give the same once deployed, the cached server on :3020 still serves old prevChMap.

| | current net | previous net before | previous net after | vs previous before | vs previous after |
|---|---|---|---|---|---|
| Overview Channels table (Net mode) and Sales "Channel share" / Offline tab, 1-15 Dec | ₹1,75,84,654 | ₹2,25,75,311 | ₹1,74,17,884 | **-22.1%** | **+1.0%** |
| Same, November vs October (cached last-month files) | ₹2,44,51,987 | ₹5,66,29,050 | ₹5,07,00,953 | -56.8% | -51.8% |

Overall net, current period and every other channel's delta are unchanged (test). The Overall previous-period net comes from a second API call that already used the right Offline net, so no Overall number moves.

**Numbers check at 1366x768 (cached 12 Dec data, base = clean temp worktree of 832b172f, dummy env, removed after).** Only differences: Overview "RTO & returns" ₹2.48 Cr / 10.5% becomes ₹2.38 Cr / 10.1% with the new "Credit notes" line ₹10.57 L / 0.4% (same total); Sales > Offline gets the new card (₹10.57 L, 5.4%, plus the Net / GST shares). Sales Overall, P&L Offline, P&L Overall, Sales EBO: text identical. The cached 12 Dec payload carries the old previous period, so the vs-previous digits move only after the API is deployed and the caches refresh (table above).

**Phone / tablet (390, 360, 768, flag off and on; Overview, Sales Overall, Sales Offline, Sales EBO, P&L Overall, P&L Offline; 36 + 6 files).** All identical except Sales > Offline phone: the Credit Notes % badge changes from red "▼73.5%" (amount) to green "▼70.5%" (rate; 284 px in one tile, 360, 390 flag and 768) and, on 390 non-flag only, text anti-aliasing differs (subpixel colour fringes, layout and size identical, same in two runs); no other change. P&L Overall phone 360 flag differed once (1,188 px) and was identical when re-captured alone (known noise). Crops: `docs/responsive/cn_crops/overview_where_gross_goes_1366.png`, `sales_offline_where_gross_goes_1366.png`, `pnl_offline_where_each_rupee_1366.png`, and the badge before / after at 360.

**Tests / build / lint.** `npm test`: 70 files, 696 tests pass (new: `src/offlineNet.test.js` for the helpers, the prev-period override on the cached fixture and Overall invariance, the Credit notes parts; `src/navaiPnlConsistency.test.js`: NavAI normaliser equals the dashboard's, and the vendored bundle's Offline net equals `chMap.offline_sales.netRev` and D2C net equals `chMap.Shopify` after the split). `vite build` OK. ESLint: no new errors in touched files (App.jsx unused locals I created were removed; the remaining `prevExcRev` unused in `OfflineTab` was already there).

**Left alone / notes.** Gross-only tables (state, city, region, tier, `cat-daily`, Ads sales) are gross by design and still show no credit notes. `_local-api-server.mjs` untouched. RELEASE_CHECKLIST not edited (E2 had it open). The wt-cnbase worktree folder is deleted; git could not remove its metadata folder (OneDrive permission), `git worktree prune` cleaned the list.
