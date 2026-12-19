# Return analysis redesign (Sales > D2C > Return analysis, desktop new layout)

Branch `revamp/desktop`, local commits only, nothing pushed.

## Summary
1. All six sections are rebuilt to the mockup: headline (Total return %), By product, Why customers return (owners), Where to act first, By payment type | Cancellations (one row), Last 12 months (table by default). Exchange analysis is a "Returns | Exchange analysis" toggle at the top right; the Exchanges card itself is unchanged.
2. Everything is aggregated on the client from the existing `/api/return-analysis` payload (`returnAnalysisAgg.js`). No `api/*` edit, no new query.
3. Definitions: Total return % = Cancel + RTO + CIR; Exchange separate; Retained = Gross - Cancel - RTO - CIR value; Retained % = 100 - Total. The old headline already used the same sum (see "Headline definition" below): no number changed.
4. Reconciliation (vitest on the cached D2C answer): per-product rows sum to the totals row, totals row = headline (all five rates, lost, retained), payment table and daily trend = headline, units add up (see below).
5. Reason to owner mapping is one file: `src/config/returnReasonOwners.js`. "Damage/ Quality Issue(s)" merged, "Size/ Product" spacing fixed.
6. Placeholders (need SQL / API, listed below): reason change vs previous period, 6-month per-product trend, true previous-period daily line, order counts.
7. Hover: 5 charts on Returns + MyFrido pages, card height equal before/during/after on all; tooltips inside the viewport.
8. Phone/tablet: new code is only in `ReturnAnalysisV2` (desktop). Pixel diff on 18 Sales files: 15 identical; 3 differ (see below), none render the new code.
9. `npm test` 646/646, `npm run build` ok, ESLint clean on the 5 touched files.
10. NavAI needs: see last section. No push, no PR.

## Commits
See `git log` on revamp/desktop (hashes in the hand-off message).

## Headline definition difference
The old headline "Return % booked so far" was `kpis.returnPct`, and `returnPct = cancelPct + rtoPct + cirPct` exactly on the cached data (15.036 = 5.583 + 4.705 + 4.747; verified for every product, payment type, month and day row in the test). So the new "Total return %" has the same value. Only the label changed, and the ⓘ now states the formula. The old red "Return % booked" colouring against the 25% limit is kept as a bar. Old page also had "Expected" return %: kept (small, after the retained line).

## Reconciliation results (cached Dec 1-11 D2C answer; test `returnAnalysisAgg.test.js`)
- Sum of 232 product rows: gross Rs 17.19 Cr = headline gross; lost = cancelRev + rtoRev + cirRev = headline lost; retained = gross - lost; Total return % 15.04 = headline; cancel/RTO/CIR/exchange % equal the headline tiles to 6 decimals.
- Each row: cancel% + rto% + cir% = total return %, and (cancelRev + rtoRev + cirRev) / revenue = total return % to 4 decimals.
- Payment types: weighted total = headline; revenue sums to gross.
- Daily trend: revenue and lost Rs sum to the headline; the "monthly" regroup equals the headline.
- Where to act first: sum of Rs lost over all products = headline lost; category avg and gap are derived from the same rows. Units: product qty sum = daily qty sum (1,03,798 on the Dec 1-11 page).
(Dates in the cache are Dec 1-11 with the fake clock 12 Dec; same figures shown on the page.)

## Decisions (made without asking)
- "Orders" in the mockup: the payload has units (qty), not order counts. The tile and the payment/month columns say Units / Qty. The Orders delta is omitted (no previous-period qty in the payload); the tile shows the gross delta instead.
- Retained revenue delta is derived from `prevTotalRevenue x (1 - prevReturnPct)`.
- Previous-period line on the chart: the payload has only the previous period's whole-period total, so the grey dashed line is flat at that value, labelled "(whole period, 21.6%)".
- Weekly / monthly chart points are now revenue-weighted (sum of Rs), not the plain average of daily %; daily points are unchanged. Reason: so a week/month equals what the tables show.
- Settled vs still coming in: day <= today - 14 days (existing `PROVISIONAL_MATURITY_CUTOFF_DAYS`). In the Dec 1-11 view every day is still coming in, so there is no divider.
- Tile limit text uses the red limit (Cancel 4, RTO 12, CIR 12, Exchange 8) with "over the X% limit" in muted red; the mockup printed 9/9/6 for RTO/CIR/Exchange (the amber numbers). Pills in tables follow the footer rule (amber/red) as before.
- Top reason in "Where to act first" is the product's most common customer-return (CIR) reason (cancel and RTO reasons are not in the data), so it need not explain "Main type". Owner follows that reason. Stated in the column ⓘ.
- Main type = largest of cancel / RTO / CIR value for that product (from `topProductsTypes`, which follows the Payment filter).
- Reason by category: category is looked up from the product table (sub-category to category); the one sub-category not in it ("Frido") falls under "Other". Grid shows the 6 biggest categories; shares only (counts count an order once per sub-category). Grid ignores the product filter, follows All/CIR/Exchange.
- Merging the two Damage spellings changes the Damage row (269 + 75 = 344 orders) vs the old page, which showed two rows.
- Cancellation takeaways: the cached data holds 100% of cancellations in the 0-1 day bucket (also in the pre-existing chart), so the boxes read 100% / 0%. This looks like a data issue in `cancelByBucket`, not a UI one; worth a check in `api/return-analysis.js` (bucket column).
- By product shows the top 8 rows with "Show all N" (as in the mockup); total row covers all rows. Under the Qty toggle the percentages use the qty basis, Retained revenue stays in rupees.
- Months: the current calendar month is marked "*" with the footnote.
- Unmapped reasons (not in the config) show an "Unmapped" tag and count in the total, not in the three owner boxes.

## Data finding: cancelByBucket
In the cached answer, `cancelByBucket` holds all 42,867 cancellations in the "0-1" bucket for every month and sub-category (the other four buckets are 0). The pre-existing page showed the same single-colour bars, so it is not caused by the redesign. The two takeaway boxes ("100% cancel within a day", "0% after 5+ days") therefore read 100% / 0% until the query is checked. Please look at how the bucket is derived in `api/return-analysis.js` (days between order date and cancel date; probably the cancel date is missing or equal to the order date). I did not touch `api/`.

## Not built, needs data (placeholders in the page)
1. Reason change vs previous period: needs `reasonsBySubCategory` / `returnReasons` / `exchangeReasons` for the previous date range (grain: reason x kind; columns count, revenueImpact), e.g. the same query run for the previous range and returned as `prev*`. The column shows "-" with an ⓘ.
2. 6-month trend per product in Where to act first: needs per sub-category x month: revenue, cancelRev, rtoRev, cirRev for the last 6 months (the existing `monthlyTable` is month only). Cell shows "needs data".
3. Previous-period daily total return % (a real second line): needs `dailyTrend` of the previous range (date, revenue, cancelRev, rtoRev, cirRev).
4. Order counts (Orders tile, payment and month "orders"): needs distinct order count per row, and previous-period units for the delta.
5. Reason x category with exact order counts (distinct orders per category): needs a reason x category query; the page uses shares from the sub-category list.
6. Owner for RTO / cancel reasons (e.g. courier, COD refusal): needs RTO / cancel reasons in the payload.

## Checks
- Captures: `docs/responsive/return_analysis_crops/` before / after at 1366 and DPR 1.5 / 1280x720 (compact scale); after at 1440 and 1920.
- The two cards in the payment | cancellations row are the same height; the legend and the four takeaway boxes sit on the same lines at 1280 (DPR 1.5), 1366, 1440, 1920. Tables sit inside their cards (payment table scrolls inside its card only below ~560 px).
- Hover test (`.laptop/hover_test.mjs --extra --pages sales_returns,sales_shopify_myfrido`): 5 charts, equal, tooltips inside viewport. The Months chart view and the product table have no hover chart in the test.
- Phone/tablet pixel diff against a clean checkout (follow-up): temp worktree of c654d9a8 on Vite port 5250 (removed afterwards, server stopped), pages `sales_returns` and `sales_shopify_mobility`, 6 sizes each (phone 390 / 360, tablet 768, flag off/on = 12 files), two captures from base and two from current (same cached API on :3020).
  - base1 vs base2: 11 of 12 identical; `sales_shopify_mobility` phone 360 differs by 976 px = capture noise with NO code difference.
  - current1 vs current2: 11 of 12 identical; mobility phone 390 differs by 961 px.
  - base1 vs current2: 12 of 12 identical. base1 vs current1: 11 of 12 (mobility phone 390, 961 px). base2 vs current1 / current2: only the same mobility phone 360 / 390 files, with the same 976 / 961 px.
  - Conclusion: base-vs-base differs as much as base-vs-current, and one base-vs-current pair is fully identical. The differences are text anti-aliasing noise on the Mobility phone page; no code difference below 1024 px, nothing to fix. (The earlier `sales_returns` phone 360 flag-on difference did not reproduce: identical in all four runs.)
- Hover test extended to the 12-month chart view (`hover_test.mjs` gained the item `sales_returns_months_chart`, which clicks "Chart"): 3 charts (headline chart, cancellations chart, 12-month line chart): card height equal before / during / after on all three; every tooltip is inside the viewport.
- Overflow check at 1280 (layout measured at DPR 1.5 / compact scale, and unscaled 1280 at DPR 1): the by-product table, the reasons table and the 12-month table sit inside their cards. At DPR 1.5 nothing overflows except the pre-existing sidebar and the Sales tab strip (scrolls on purpose). At unscaled 1280 and at 1366 the only extra items are product names cut with an ellipsis at 200 px (full name in the tooltip). I first found the by-product table (997 vs 954 px) and the reasons table (507 vs 465 px) scrolling inside their cards at unscaled 1280, so I tightened cell padding below 1440 px; they now fit without scrolling.
- MyFrido / Mobility sub-tabs: same component with `subChannel`; not separately captured (only the cached Overall answer was used).

## NavAI must update
- `frido-data-connector/knowledge/PULSE_METRICS.md` / `PULSE_PLAYBOOK.md` (and `docs/` mirror): name the headline "Total return %" = Cancel % + RTO % + CIR % (booked so far), Exchange % reported separately and not in the total; add Retained revenue = Gross - Cancel - RTO - CIR value, Retained % = 100 - Total return %.
- `ENDPOINT_MAP.md`: no endpoint changed; note the page now derives Retained, Category avg, Gap and Main type client-side from `/api/return-analysis`.
- `repo-scope.json`: add `src/sales/desktop/returnAnalysisAgg.js`, `src/config/returnReasonOwners.js` (reason-to-owner mapping: Product / Customer / Warehouse).
- `docs/pulse_test_set.csv`: questions such as "What is the total return % this month?", "How much revenue was retained?", "Which return reasons are warehouse faults?".
- No logic copied into `frido-data-connector/lib/` changed. Remind Suraj: NavAI needs a manual canary redeploy after the release reaches main.

## Follow-up round (19 Dec 2026, after Suraj accepted the round)
- **Confirmed by Suraj:** revenue-weighted weekly / monthly chart points; page limits Cancel 4, RTO 12, CIR 12, Exchange 8; "Top reason" = the most common customer-return (CIR) reason; the two Damage / Quality spellings merged.
- **Cancellation timing hidden.** The two takeaway boxes, the bucket legend and the bucket tooltip lines are off; the card shows "Cancellation timing isn't available yet" in a box of the same height under the chart, so the card keeps the payment card's height and alignment (desktop only). One constant brings them back: `CANCEL_TIMING_AVAILABLE` in `src/sales/desktop/ReturnAnalysisV2.jsx`.
- **Cause of "all cancellations in 0-1 days":** `api/return-analysis.js` hard-codes `'0-1' AS bucket`. Commit `b7052f79` (5 Sep 2026) removed the `Cancelled_At` logic because that column does not exist in `fact_all_platform_sales_report`. A cancel date exists only in `Frido_BigQuery.Frido_Shopify_orders.cancelled_at`. Proposed SQL diff, join-key check and cost estimate (not applied): `docs/responsive/RETURN_ANALYSIS_SQL_DRAFTS.md`.
- **SQL drafts for review (not run, not applied)** in the same file: (a) order counts per product, payment type and month, (b) reason change vs previous period, (c) previous period's daily total return % line. Each has the diff, the route it changes, and a cost / runtime estimate with its reasoning. The other three placeholders are unchanged.
- **NavAI docs updated (no connector logic, no redeploy):** `PULSE_METRICS.md` item 7 and `PULSE_PLAYBOOK.md` (Return Analysis lines) in `frido-data-connector/knowledge/` and the `docs/` mirror; `repo-scope.json` (`returnAnalysisAgg.js`, `returnReasonOwners.js`); `docs/pulse_test_set.csv` rows 139-142; canary redeploy step added to `docs/responsive/RELEASE_CHECKLIST.md` (step 7).
- **Correction to NavAI wording, please confirm:** both files said the Return Analysis total used "prepaid-only cancellations". The page's Total return % uses all cancellations (COD included): `kpis.returnPct` in the route is `totalReturnPct` (cancel + RTO + CIR), not `overallReturnPct` (the prepaid-only one in `api/_bq.js` that is used for the Overall return %). Verified on every row of the cached data (cancel % = cancel revenue / gross; payment table sums to the same). I changed the wording to match the page.

## Follow-up round 2 (19 Dec 2026, Suraj's decisions; api edit + `--dry_run` authorised)
Only `bq query --dry_run` was run (bills nothing); no non-dry-run query, no credential file opened. SQL was captured from the route by patching `BigQuery.prototype.query` to write the text to disk instead of running it.

**Dry-run bytes (real)**

| Query | Bytes | Note |
|---|---|---|
| dailyTrend (baseline) | 21,889,684 | 2x limit = 43,779,368 |
| kpiCurrent / kpiPrev | 20,688,308 / 21,001,848 | `COUNT(DISTINCT OrderId)` added, 0 extra bytes |
| byCategorySubCategory / bySkuVariant | 22,083,503 each | + orders, 0 extra |
| byPaymentType | 22,758,222 | + orders, 0 extra |
| byMonth | 501,042,670 | + orders, 0 extra |
| prevDailyTrend (new) | 22,221,240 | about 1.0x dailyTrend, applied |
| prevReturnReasons (new) | 10,122,816 | applied |
| prevExchangeReasons (new) | 10,122,816 | applied |
| cancelByBucket, today (hard-coded `'0-1'`) | 218,153,551 | unchanged |
| cancelByBucket, drafted fix | 1,438,220,356 | **NOT applied: 6.6x dailyTrend** |
| cancelByBucket, lean variant (name + cancelled_at only, no date filter) | 513,238,900 | **NOT applied: 2.35x the old query (+295 MB), over the 2x rule** |

**STOP notice, cancelByBucket.** `Frido_Shopify_orders` is 132 GB and unpartitioned, so the scan is the same for 2 weeks or 6 months. Per the rule the fix was not applied; the route's `cancelByBucket` is identical to HEAD and `CANCEL_TIMING_AVAILABLE` stays `false` (page still shows "Cancellation timing isn't available yet"). The page already handles real buckets and an `Unknown` share (ignored in bars, shown as a small grey "timing unknown" share in the tooltip) so turning it on is a one-line change. Options for Suraj: (1) accept the lean join (+295 MB per request, and the existing 15-min cache absorbs repeats); (2) pre-aggregate the cancel dates into a small table in the nightly job and join that (about the cost of today's query); (3) keep it hidden.

**Applied in `api/return-analysis.js`** (`CACHE_VERSION` 11 to 12): `orders` (distinct OrderId) on every product / payment / month row, `kpis.orders`, `kpis.prevOrders`; new `prevDailyTrend`, `prevReturnReasons`, `prevExchangeReasons`. `kpiPrev` kept as is. `reasonsBySubCategory` not changed (as decided).

**Wired into the page:** Orders tile with delta (the Units tile returns if the answer has no orders); Orders column in By product and Last 12 months, orders on the payment rows; footnote "an order is counted once under every product it contains, so product rows can add up to more orders than the total"; Units / Qty kept as its own column; Why customers return "vs prev" pills (change in share of returns, all products; "-" when no previous data or a product filter is set); real dashed previous-period line in the chart (flat placeholder line when the answer lacks `prevDailyTrend`). Payment rows put orders and units on separate lines so Retained is not clipped at 1366.

**Still placeholder:** 6-month trend per product ("needs data"), exact reason x category counts (revenue-share estimate), RTO / cancel owners, cancellation timing.

**Checks:** `npm test` 651/651; `npm run build` ok; ESLint clean on `api/return-analysis.js`, `ReturnAnalysisV2.jsx`, `ReturnChartV2.jsx`, `returnAnalysisAgg.js`, test file. The cached Dec 1-11 answer has none of the new fields, so the new-field tests use a synthetic fixture (orders add up, product rows can exceed the total, alignPrev, reasonShareChange, Unknown bucket) and the page was captured with a synthetic fixture (`RA_FIXTURE`, `.laptop/capture.mjs`) at 1366: Orders tile, Orders columns, vs prev pills and prev line render; the real cached payload still renders with the fallbacks. The fixture numbers are fake, for layout only. Phone / tablet `sales_returns` (360, 390, 768, flag off / on): 6/6 identical to base on the second run (the first run showed 2,842 px of scattered text noise at 360 only; a repeat run of the same code was identical to base).

**NavAI must update (endpoint output changed):** `frido-data-connector/knowledge/ENDPOINT_MAP.md` (Group 4 `return-analysis` line: new fields `orders`, `kpis.orders`, `kpis.prevOrders`, `prevDailyTrend`, `prevReturnReasons`, `prevExchangeReasons`; "orders" is an order count, not units); mention in `PULSE_METRICS.md` / `PULSE_PLAYBOOK.md` once released; test questions (an orders-count and a reason-vs-previous question) in `docs/pulse_test_set.csv`. NavAI needs a manual canary redeploy only after this reaches main.
