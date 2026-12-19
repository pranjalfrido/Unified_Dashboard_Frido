# Offline net and credit notes (CN): investigation report (steps 1-3, nothing applied)

Branch revamp/desktop, 19 Dec 2026. No source file was changed. Queries were read-only SELECTs, run once each (impact query 152 MB; two dry-run-only checks of 23.6 MB and 23.8 MB). Scratch SQL: `docs/responsive/offline_cn/impact_monthly.sql`.

## Summary (10 lines)

1. **The premise does not hold for the main screens: Offline net already subtracts credit notes.** Sales (Overall + Offline tab), Overview, P&L Offline and Overall, and the weekly-review and alerts jobs all take Offline net as Sales ex-GST minus Credit-Note ex-GST (`api/bq.js:1867-1878`, `src/App.jsx:15540`, `src/pnl/PnLPage.jsx:1709-1713`).
2. The fact table `production.fact_all_platform_sales_report` holds the CNs as `Order_Status='Credit Note'` rows with positive amounts. They are left out of the default base query (`api/_bq.js:608`) and read back through `includeCreditNotes`.
3. CNs carry only their own date and document number (`CN/FR2627/0542`, `HRCN/...`). There is no original-invoice reference, no reason and no customer id. Jun to 15 Dec: 2,071 lines, 206 CN documents, 0 sharing an OrderId with a sale.
4. **Booking rule recommendation: CN date.** The original-invoice rule cannot be built from this data (see section D).
5. **A real bug found: `prevChMap.offline_sales.netRev` is gross ex-GST, with no CN.** `prevChMap` is built from `prevBase`, which leaves CNs out, and nothing overrides Offline afterwards. The previous-period Offline net is overstated, for example ₹2.26 Cr against a true ₹1.74 Cr for 16-30 Nov. The Overview Channels table in Net mode and the Sales "Channel share" table read it. On the 16 Dec cache, Offline shows -22.1% vs previous when the true change is +1.0%.
6. **NavAI's vendored P&L bundle is stale.** `frido-data-connector/vendor/pnl/pnl-bundle.mjs` (copied from main on 12 Dec) has no `cnExcRev`, so its Offline net still converts inc-GST CNs at the sales GST rate: ₹1.59 Cr against the page's ₹1.60 Cr for 1-11 Dec.
7. Several breakdowns show Offline gross only and no CN: state, city, region, tier, `cat-daily`, and the Ads monthly "sales ex GST". They are labelled gross, so they are not wrong, but they do not reconcile to net.
8. Impact if CN were not subtracted (the counterfactual): Offline net would be higher by ₹8.3 L (Jun), 16.8 L (Jul), 34.5 L (Aug), 35.6 L (Sep), 59.3 L (Oct), 53.2 L (Nov) and 9.95 L (1-15 Dec). That is 2.6% to 17.9% of gross ex-GST, and 0.45% of Overall net for 1-15 Dec and 1.2% for Nov.
9. The proposed fix is small: one shared helper, an override of the previous-period Offline net, the "Credit notes" line in the gross breakdowns, and a re-vendor of the NavAI bundle. No new SQL and no extra bytes.
10. **Open question for Suraj:** which screen or number looked un-netted? Candidates are the Overview Net-mode delta for Offline, NavAI P&L Offline, or a gross-only table. Or do you mean CNs missing from the source? See section G.

## A. Where Offline net is calculated today

Formula: `net = Σ SellingPrice_Exc_GST (Order_Status='Sales') − Σ SellingPrice_Exc_GST (Order_Status='Credit Note')`. Both are ex-GST and CN is stored positive.

| Place | File:line | Formula | Includes CN? |
|---|---|---|---|
| `offlineTotals` / `prevOffline` queries (by SubChannel) | `api/bq.js:1444-1445` | `rev_sales`, `exc_rev_sales`, `cn_rev`, `cn_exc_rev` (CN rows read with `baseWithCN`) | yes |
| `chMap.offline_sales` | `api/bq.js:1862-1878` | `netRev = ΣexcRevSales − |ΣcnExcRev|`; `returnRev = |Σcn_rev|` (inc-GST, feeds Return %) | yes |
| `netRevenueCalc` (Overall net) | `api/bq.js:2208` | Σ `chMap[*].netRev` | yes, via chMap |
| `dailyArr` `Offline_net` | `api/bq.js:2222-2236` | gross per day × (chMap net ÷ gross) | yes, spread over days (not on the CN date) |
| `payload.returnRev` | `api/bq.js:4567-4570` | adds Offline CN (inc-GST) to the Overall return numerator | yes |
| **`prevChMap.offline_sales`** | `api/bq.js:2763-2780` | from `prevByChannel` on `prevBase`, so CN rows are excluded and `netRev = excRev` | **no (bug)** |
| `offline.totalsBySub`, `prevBySub`, `daily`, `subCategoryRows` | `api/bq.js:4258-4259` | carry the `cn*` fields to the front end | yes |
| Offline tab | `src/App.jsx:15529-15577` | `netRev = excRevSales − |cnExcRev|`; the daily series uses CN-date values | yes |
| Sales desktop channel view and entity table | `src/sales/desktop/channelView.js:225-230, 273-275` | same, per sub-channel, plus "Credit notes %" | yes |
| P&L Offline tab | `src/pnl/PnLPage.jsx:1709-1713` | rows scaled to Sales' ex-GST net (`offNetScale`); a "Credit notes" waterfall step (`creditNotesStep`, 2285) | yes |
| Overview Channels table | `src/overview/desktop/channelsData.js:19-27` | Net mode uses `chMap.netRev` (current: yes; previous period `prevChMap.netRev`: **no**) | current yes, prev no |
| Overview and Sales Overall tiles | `src/sales/desktop/headlineData.js:22` | previous-period net comes from a second full `/api/bq` call (`prev.netRevenueCalc`) | yes |
| P&L cache / weekly review / WBR | `scripts/generate-pnl-cache.mjs`, `scripts/weekly-review/assemble.mjs:16` | call the API and the P&L page logic (`offline: cm1Only`) | yes |
| Alerts phase 2 | `scripts/generate-alerts-phase2.mjs:130-131` | CN % = Σcn_rev ÷ Σrev_sales (inc-GST) | n/a (a rate) |
| Ads | `src/ads/desktop/adsV2Data.js` | no Offline channel (no ad spend). `adsMonthly` sales are gross ex-GST | n/a |
| NavAI | `frido-data-connector/vendor/pnl/pnl-bundle.mjs` | the old P&L: inc-GST CN converted at the sales GST rate (no `cnExcRev`) | yes, but on the old basis |
| NavAI knowledge | `knowledge/PULSE_METRICS.md:40` (14l) and `14h` | already says "Net = after credit notes, ex GST" | consistent with the page |
| Gross-only views (state, city, region, tier, category rev, `cat-daily`) | `api/bq.js:1478-1490`, `api/cat-daily.js` | `Order_Status='Sales'` only, or CNs excluded | no, by design (gross) |

## B. Where CNs live

- Table: `frido-429506.production.fact_all_platform_sales_report` (partitioned by OrderDate, clustered by Channel).
- Rows: `Channel='offline_sales'`, `Order_Status='Credit Note'`. Offline carries only the statuses 'Sales' and 'Credit Note' (value in any other status = 0 in every month).
- Columns on a CN row:
  - CN date = `OrderDate`.
  - `SellingPrice_Inc_GST` and `SellingPrice_Exc_GST`, both **positive**. Neg-value lines = 0, so code takes `Math.abs`.
  - `ItemQty`, `SubChannel` (`Offline_B2B_Savio`, `Stockist_Ravi Shetty`, `Stockist_Sayball`, ...), `ChannelAccount`.
  - `ChannelSKUCode` holds a product description, so SKU, category and sub-category are mostly unmapped. The earlier audit found ₹43.8 L of ₹47.9 L B2B CN in 1-25 Oct had no sub-category.
  - `OrderId` is the CN number (`CN/FR2627/0542`, `HRCN/2627/0122`).
  - `Customer_Return_Reason` is empty for every CN line.
- Linked invoice, party id, reason: **not available** in this table.
- Other CN sources in the repo are unrelated: logistics courier CNs (`api/logistics-cost.js`, the CN Received page, the `cn_received` NavAI tool) and Tally purchase-side debit and credit notes (ignored by `api/_productCostCalc.js`). No Tally sales-side CN is wired in.
- Earlier work agrees (`docs/responsive/PNL_DATA_VERIFICATION.md:45-58`, `docs/BACKLOG.md:69,74`): no CN in October shares an OrderId with a sale, and matching to the same customer's earlier sale of the same SKU works only partly (about ₹7.6 L of ₹66.76 L).

## C. Double-subtraction check

- Offline net is computed once per place, from the same four totals. The P&L does not subtract a second time: it scales its product-level rows to Sales' ex-GST net (`offNetScale`) and shows CN as a waterfall step only.
- `chMap.offline_sales.returnRev` (CN inc-GST) is used only as the Return % numerator (`overviewDesktopData.js:28`, `bq.js:4567`), not deducted again from net.
- So subtracting CN "everywhere" on top of today's code would double-count. The only real change is previous-period Offline net (`prevChMap`), which currently has none.
- The "Where gross revenue goes" card (Overview) takes `netRevenueCalc` (CN already out) and adds Offline CN into "RTO & returns" through `returnRev`. Nothing is doubled, but CN has no line of its own.

## D. Booking rule

- **CN date (recommended).** A CN reduces the month it is issued, which is how the data arrives and how Sales, P&L and the daily chart already book it. It is exact and reproducible. Downside: a CN for a September sale lowers October, so a month's CN % swings (2.6% in Jun, 17.9% in Nov, 22.8% for 16-30 Nov) and Offline margins look noisy.
- **Original-invoice month.** Cleaner economics (the sale month is restated), but the data cannot do it: no invoice reference, and the same-customer-same-SKU match fails for most Stockist CNs. It would also restate closed months every time a CN arrives, which breaks "yesterday's number never moves".
- Recommendation: stay on the **CN date**. Ask the team to put the original invoice number on CNs at source (already logged in `docs/BACKLOG.md`). Once that column exists, add an "as of invoice month" view as a second, labelled option.

## E. Step 2: draft fix (NOT applied)

One shared definition and no new SQL, so no extra BigQuery bytes.

1. `api/_bq.js` gets the shared helper `offlineNetFromTotals(rows)`. It returns `{ rev, excRev, cnRev, cnExcRev, netRev, orders, units, returnRev }` from rows shaped like `offlineTotals` / `prevOffline`, using `netRev = excRev − |cnExcRev|`.
   `api/bq.js:1867-1878` calls it for `chMap.offline_sales`, with the output unchanged.

2. The previous-period fix. It reuses the `prevOffline` query that is already fetched, and goes right after `addLegacyIntlToChMap(m, ...)` at `api/bq.js:~2778`:
   ```js
   if (r.prevOffline?.length) {
     const p = offlineNetFromTotals(r.prevOffline)
     m['offline_sales'] = { rev: p.rev, excRev: p.excRev, netRev: p.netRev }
   }
   ```
   Because `prevByChannel` and `prevOffline` come from different base queries, the previous-period offline gross is also taken from `prevOffline`, so `rev` and `excRev` match the current-period basis.

3. Front end: `src/offlineNet.js` exports `offlineNet(totalsBySub, filter)`. It replaces the four inline reductions (`App.jsx:15535-15540`, `channelView.js:230`, `channelView.js:274`, `PnLPage.jsx:1709`).

4. CN as its own line (after OK):
   - Overview "Where gross revenue goes": add `creditNotes` as a separate part, taken out of "RTO & returns" (`payload.creditNoteRev = chMap.offline_sales.returnRev`; `grossBreakdown` in `paceData.js` subtracts it from `rto`).
   - Sales Offline "Where gross goes" (new desktop): add a "Credit notes" step.
   - P&L Offline "Where each rupee goes": the step exists (`creditNotesStep`); add its note and its tooltip.

5. NavAI: re-vendor `frido-data-connector/vendor/pnl/pnl-bundle.mjs` from the current P&L page (picks up the ex-GST CN fix). Update the knowledge files (`PULSE_METRICS.md` 14l and 14h: the definition "Offline net = Sales ex-GST minus credit notes ex-GST, booked on the CN date; previous-period comparison now includes CN"; `ENDPOINT_MAP.md` for `prevChMap`; a row in `pulse_test_set.csv`). Needs a canary redeploy.

6. Tests to add: `prevChMap.offline_sales.netRev === prevOffline excRev − CN`; a numbers check where only `prevChMap.offline_sales`, the Overview and Sales Net-mode Offline delta, and the Channel-share table change.

## F. Dry-run bytes

| Query | Range | Bytes (dry run) |
|---|---|---|
| `offlineTotals` (exact app SQL, `includeCreditNotes`) | 1-15 Dec | 23,636,290 |
| `prevOffline` (exact app SQL) | 16-30 Nov | 23,826,813 |
| New or changed SQL in the proposal | none | 0 |
| Step 3 impact query (`offline_cn/impact_monthly.sql`) | 1 Jun - 15 Dec | 152,124,389 (run once) |

## G. Step 3: impact (₹ lakh, ex-GST; "before" = CN not subtracted)

Offline net "before" is gross ex-GST. "After" equals what the app shows today (it already subtracts). Filters match the app (`_EX` orders out). Net change is −CN ex-GST.

| Period | Gross inc-GST | Gross ex-GST (net before) | CN inc-GST | CN ex-GST | Net after | Change ₹ | Change % | CN docs / lines |
|---|---|---|---|---|---|---|---|---|
| Jun 2026 | 356.42 | 313.46 | 9.12 | 8.29 | 305.17 | −8.29 | −2.6% | 15 / 79 |
| Jul 2026 | 409.79 | 362.28 | 18.69 | 16.79 | 345.50 | −16.79 | −4.6% | 38 / 288 |
| Aug 2026 | 320.92 | 283.25 | 38.53 | 34.54 | 248.71 | −34.54 | −12.2% | 18 / 191 |
| Sep 2026 | 443.19 | 390.54 | 39.56 | 35.64 | 354.90 | −35.64 | −9.1% | 32 / 511 |
| Oct 2026 | 657.53 | 578.56 | 68.66 | 59.28 | 519.28 | −59.28 | −10.2% | 43 / 313 |
| Nov 2026 | 338.39 | 297.68 | 60.89 | 53.16 | 244.52 | −53.16 | −17.9% | 48 / 590 |
| 1-15 Dec 2026 | 245.34 | 224.32 | 11.45 | 9.95 | 214.37 | −9.95 | −4.4% | 13 / 99 |
| 16-30 Nov (previous period of 1-15 Dec) | 257.65 | 225.75 | 59.04 | 51.57 | 174.18 | −51.57 | −22.8% | 31 / 568 |

Split of CN ex-GST by sub-channel group (B2B / Stockist / other), in ₹ lakh: Jun 6.44 / 1.85 / 0.00; Jul 14.45 / 2.31 / 0.02; Aug 13.29 / 17.97 / 3.28; Sep 6.42 / 29.20 / 0.02; Oct 41.90 / 17.33 / 0.05; Nov 17.87 / 35.27 / 0.01; 1-15 Dec 1.56 / 8.38 / 0.00.

Effect on other numbers:
- **Overall net** (cached, 16 Dec): 1-15 Dec ₹21.94 Cr, of which Offline CN = 0.45%. Nov ₹43.64 Cr (cache), of which CN = 1.2%. These are what Overall net is already lower by.
- **P&L Offline margin**: the P&L computes COGS on gross units, so the CN deduction lowers margin. Counterfactual for 1-11 Dec from the documented figures (net ₹1.60 Cr, GM 44.5%, COGS ₹0.89 Cr, CN ex-GST ₹9.1 L): without the CN deduction net would be ₹1.69 Cr and GM 47.5%, so the CN deduction costs about 3.0 pts of Offline GM. Oct 1-25 (CN ₹66.8 L inc-GST) is in `PNL_DATA_VERIFICATION.md`.
- **Previous-period bug**, from `public/pnl-data.json` (16 Dec): `prevChMap.offline_sales.netRev` = 225.75 L (equal to its gross ex-GST), true = 174.18 L. With the 1-15 Dec net of 175.85 L (cache) the Offline "vs previous" shows −22.1% and should show +1.0%.
- Cache note: the live gross for 1-15 Dec (₹224.3 L) is ₹38.5 L above the 16 Dec cache (₹185.8 L); CN is identical (₹9.95 L). Late-booked B2B invoices (Offline_B2B_Savio). The cache is refreshed on the next run.

## H. Risks and open questions

1. Which screen showed Offline net without CN? On current code only the previous-period figure (section A), NavAI's P&L, and gross-only tables qualify.
2. Are CNs complete in the fact table? Only three sub-channels carry CNs in December, and MT GT and Miscellaneous show almost none. If the finance team issues CNs outside the offline ledger feed, the overstatement would be at source, and neither code nor SQL here can see it. A Tally sales-CN extract would settle it.
3. CN-date booking makes monthly Offline net lumpy (a CN lands in the month it is issued). This is accepted in the recommendation; flag it on the Offline tab with the existing "Credit notes %" column.
4. Re-vendoring the NavAI bundle is a connector change: branch from origin/main in a worktree, then a canary redeploy by Suraj. Not done here.
5. `docs/BACKLOG.md:25`: the Offline "Credit Notes %" badge shows a rise in green and compares the ₹ amount (still open).

## I. If you OK it, "apply everywhere" means

Items 1-6 of section E, plus: the "Credit notes" line in "Where gross revenue goes" (Overview and Sales Offline) and in "Where each rupee goes" (P&L Offline, tooltip text), the NavAI knowledge files and the re-vendored bundle, and the checks (numbers: only `prevChMap.offline_sales`, Net-mode Offline deltas, the Channel-share table and the gross breakdown lines may change; tests; build; ESLint; phone and tablet diff).
