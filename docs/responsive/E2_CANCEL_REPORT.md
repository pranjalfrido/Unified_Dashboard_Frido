# E2 Net revenue / Net ROAS and Cancellation timing: report (19 Dec 2026)

## 1. E2 Net revenue + Net ROAS (Ads): STOPPED at the dry run, nothing applied
| Query (90 days, 2026-09-19 to 2026-12-17) | Bytes (upper bound) | vs today |
|---|---|---|
| `salesDailyByCategory` today | 83,718,266 | - |
| + `SUM(SellingPrice_Inc_GST)` only | 92,869,226 | +9.2 MB |
| + `COUNTIF(Order_Status='RTO')` only | 93,548,335 | +9.8 MB |
| draft (gross_inc_gst + cancel, rto, return, cir, exch) | 102,699,295 | +19.0 MB (+22.7 %) |

Not about 0 extra (the draft assumed the two columns were already scanned; they are only scanned by other queries). No edit to `scripts/generate-ads-cache.mjs`, App.jsx or the Ads page; no Net columns; no net-ROAS test. Cost if approved: +19 MB per cache run (about 0.0001 USD). Decision needed. Draft doc updated with these numbers.

## 2. Cancellation timing page prep: done
What changed
- `api/_cancelTiming.js` (new, not a serverless function): `getCancelledAtColumn(bq)` reads the table schema with `table.getMetadata()` (tables.get, a metadata call: no query, no bytes billed), memoised in-process (10 min while the column is missing, 6 h once present); a failing check counts as "absent". `cancelByBucketSQL()` builds the query for both paths. `cancelDateExpr()` accepts a DATE column as is and converts TIMESTAMP with `DATE(Cancelled_At,'Asia/Kolkata')`.
- `api/return-analysis.js`: uses the builder, returns `cancelTimingAvailable`, `CACHE_VERSION` 12 to 13. (The 30-minute answer cache wrapper means a change shows up within about 30 min.)
- `src/sales/desktop/ReturnAnalysisV2.jsx`: `CANCEL_TIMING_AVAILABLE` constant removed; `Cancels` takes `available` from `data.cancelTimingAvailable`. Hidden-state wording unchanged ("Cancellation timing isn't available yet").
- Test: `src/sales/desktop/cancelTiming.test.js` (SQL fragments for both paths, type handling, memoised detection, failure fallback).
- `docs/responsive/DBT_CANCELLED_AT.md`: the dbt change.

Fallbacks: column missing, or the metadata call fails: the old query (`'0-1' AS bucket`, identical text apart from layout) and `cancelTimingAvailable:false`, so the page and the phone card look exactly as before.

Finding: `Cancelled_At` (DATE) is ALREADY in `production.fact_all_platform_sales_report` (seen with `bq show --schema`, metadata only). So once this is deployed the page switches on by itself.

SQL verification (dry runs, nothing billed)
| Path | Result | Bytes |
|---|---|---|
| column absent (old query) | validates | 218,153,551 |
| column present, against the REAL column (DATE) | validates | 218,717,831 (+0.56 MB) |

Not tested: no data query was run, so I do not know how many rows have `Cancelled_At` filled or whether the values are sensible (negative gaps fall in 0-1). If the column is mostly empty the chart will show mostly "timing unknown" and a small known total; run validation queries 2 and 4 in DBT_CANCELLED_AT.md after deploy. The TIMESTAMP branch of `cancelDateExpr` is unit-tested as text only (the real column is DATE).

Phone: the phone card already copes with real buckets (ignores `Unknown`, drops its "not tracked yet" strip when buckets differ), so it will show real timing too once deployed; with no column it is unchanged.
