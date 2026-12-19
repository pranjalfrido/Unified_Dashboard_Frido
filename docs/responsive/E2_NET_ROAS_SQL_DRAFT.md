# E2 Net revenue and Net ROAS columns on Ads > Products (draft, not built)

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
