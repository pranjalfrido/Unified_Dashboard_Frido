// 12-month D2C units per SKU for Inventory Health's stock-out table ("SKUs with 3+ D2C units sold in the last 12 months").
// Used ONLY by scripts/generate-inv-cache.mjs inside the nightly window. Never by a request (api/inventory.js omits the field).
// Cancelled orders are left out (the page tooltip says so). BigQuery scan: ~197.6 MB per run (dry run, 21 Dec 2026), so it runs once a day, not hourly.

export const D2C365_SQL = `SELECT masterskucode AS final_sku, SUM(ItemQty) AS units
FROM \`frido-429506.production.fact_all_platform_sales_report\`
WHERE Channel = 'Shopify' AND SubChannel IN ('MyFrido', 'Mobility')
  AND OrderDate BETWEEN DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 365 DAY) AND DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 1 DAY)
  AND masterskucode IS NOT NULL AND Cancelled_At IS NULL
GROUP BY masterskucode`

const HOUR = 3600 * 1000

// Gate. Returns { run, reason }.
//  - nightly: true only in the 21:00 UTC run (02:31 IST) or a manual refresh_cost dispatch (the workflow's `costgate`), and the stamp is
//    missing or older than 12 h  -> the query runs once a day.
//  - catch-up: a stamp exists but is older than 36 h (a nightly run was missed) -> run at the next hourly run.
//  - otherwise carry the previous values forward unchanged. A previous file WITHOUT any stamp waits for the nightly window.
export function shouldRunD2c365({ nightly, prevAsOf, now = Date.now() }) {
  const t = prevAsOf ? Date.parse(prevAsOf) : NaN
  const age = Number.isFinite(t) ? now - t : null
  if (nightly && (age == null || age > 12 * HOUR)) return { run: true, reason: age == null ? 'nightly window, no previous value' : 'nightly window, previous value older than 12 h' }
  if (age != null && age > 36 * HOUR) return { run: true, reason: 'catch-up: previous value older than 36 h' }
  return { run: false, reason: age == null ? 'no previous value, waiting for the nightly window' : `carried forward (${(age / HOUR).toFixed(1)} h old)` }
}
