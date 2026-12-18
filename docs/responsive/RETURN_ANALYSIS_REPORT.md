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
- Phone/tablet pixel diff (before vs after): 18 files; identical 15. Differing: `sales_returns` phone 360 flag-on (2,842 px; differs between two after runs too = noise, identical to before on the re-capture), `sales_shopify_mobility` phone 390 and 360 (961 / 976 px, scattered text anti-aliasing across the page, same in both after runs; the page does not render any changed file). Not proven against a clean checkout; if wanted, re-run on a clean worktree.
- MyFrido / Mobility sub-tabs: same component with `subChannel`; not separately captured (only the cached Overall answer was used).

## NavAI must update
- `frido-data-connector/knowledge/PULSE_METRICS.md` / `PULSE_PLAYBOOK.md` (and `docs/` mirror): name the headline "Total return %" = Cancel % + RTO % + CIR % (booked so far), Exchange % reported separately and not in the total; add Retained revenue = Gross - Cancel - RTO - CIR value, Retained % = 100 - Total return %.
- `ENDPOINT_MAP.md`: no endpoint changed; note the page now derives Retained, Category avg, Gap and Main type client-side from `/api/return-analysis`.
- `repo-scope.json`: add `src/sales/desktop/returnAnalysisAgg.js`, `src/config/returnReasonOwners.js` (reason-to-owner mapping: Product / Customer / Warehouse).
- `docs/pulse_test_set.csv`: questions such as "What is the total return % this month?", "How much revenue was retained?", "Which return reasons are warehouse faults?".
- No logic copied into `frido-data-connector/lib/` changed. Remind Suraj: NavAI needs a manual canary redeploy after the release reaches main.
