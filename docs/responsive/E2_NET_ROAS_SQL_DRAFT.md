# E2 Net revenue and Net ROAS columns on Ads > Products (STATUS: GO from Suraj 19 Dec 2026, built; bytes confirmed)

**Status 19 Dec 2026:** Suraj approved the +19 MB per run. Built: `scripts/generate-ads-cache.mjs` (5 extra SUMs, mapper fields `grossInc, cancelRev, returnRev, cirRev, exchRev`, rows sorted so the JSON is deterministic), `src/adsNetRevenue.js` (+ vitest), Ads Products table columns in `src/App.jsx`. Final `bq --dry_run` of the exact changed query text (window 2026-09-19 to 2026-12-17): **102,699,295 bytes**, identical to the draft figure. The cache job was NOT run; the columns fill after the hourly job rebuilds `ads-data.json` post merge.

Decision (T3, Preview round 3): the columns are NOT shown. Reason: the Products table gets its rows from `allSpendDetail.subCategoryRows` / `spendDetailByPlatform[...]`.
- Live path (`api/bq.js` `buildSpendDetail`): rows carry a real `netRevenue` (shared `computeNetRevenueMeasures`).
- Cached path (`injectAdsFromCache` in `src/App.jsx`, used for ranges inside the 90-day ads cache, i.e. almost always): `netRevenue` is set equal to `revenue` (placeholder), because `salesDailyByCategory` in `public/ads-cache` only has `revenue` (ex GST gross), no cancel / return / CIR / exchange split.
Showing "Net revenue" there would repeat gross revenue and a Net ROAS equal to ROAS: wrong. No SQL was run.

## Draft change (data job, not api/*)
File: `scripts/generate-ads-cache.mjs`, query `salesDailyByCategory` (line ~45). Add to the SELECT, per day / platform / category / sub-category (same grain):
```sql
ROUND(SUM(s.SellingPrice_Inc_GST),0) AS gross_revenue,
ROUND(SUM(CASE WHEN s.Order_Status = 'Cancelled' THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev,
ROUND(SUM(CASE WHEN s.Order_Status IN ('RTO','Return') THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev,
ROUND(SUM(CASE WHEN s.Order_Status = 'CIR' THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev,
ROUND(SUM(CASE WHEN s.Order_Status = 'Exchange' THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS exch_rev
```
(identical expressions to `salesCategoryOrders` in the same file; Flipkart goes through the same query so no extra route.) Then in the mapper (line ~402) pass the five fields through, and in `buildSpendDetailFromDaily` (App.jsx ~21947/21973) compute `netRevenue = computeNetRevenueMeasures({...}).netRevenueExcGst` as `api/bq.js` does. Frontend then adds `Net revenue` (= row.netRevenue) and `Net ROAS` (= netRevenue / spend) columns after Revenue and ROAS.
Caveat: day-level return attribution is by order date, so recent days under-count returns (same as every other net figure on the page; the mature-window rate used by P&L is a separate method).

## Route and cost
- Route: none new. The existing hourly/nightly cache build (`scripts/generate-ads-cache.mjs`) runs the same single query with 5 extra SUMs over the same scan. Added bytes processed: about 0 (same columns of `fact_all_platform_sales_report` mostly already scanned: `SellingPrice_Inc_GST`, `Order_Status`; both already read by the sibling queries). Estimated extra cost: under 1 percent of the job. Cache JSON grows by about 5 numbers per row (~ +60 percent of that array; roughly +1 MB gzip-free, to be measured with a dry run).
- Live path (`api/bq.js`): already returns the figures, nothing to change.

## Dry run result (19 Dec 2026, `bq query --dry_run`, nothing billed) - NOT applied
Window 2026-09-19 to 2026-12-17 (90 days), exact current query vs the draft query (5 extra SUMs + gross_inc_gst):

| Query | Bytes processed (upper bound) |
|---|---|
| `salesDailyByCategory` today | 83,718,266 (83.7 MB) |
| + `SUM(SellingPrice_Inc_GST)` only | 92,869,226 (+9.2 MB) |
| + `COUNTIF(Order_Status = 'RTO')` only | 93,548,335 (+9.8 MB) |
| draft query (all columns) | 102,699,295 (+19.0 MB, +22.7 %) |

The estimate in this draft ("about 0 extra, both columns already scanned by sibling queries") was wrong for this query: sibling queries are separate jobs, so each query pays for the columns it reads. Extra cost is +19 MB per run of the cache job (about 0.0001 USD per run at on-demand rates); relative to this one query it is +23 %. Because the bytes are not about 0 extra, the change was NOT applied and no Net columns were built. Waiting for a decision.
