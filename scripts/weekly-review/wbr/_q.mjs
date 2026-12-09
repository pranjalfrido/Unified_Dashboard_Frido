// Shared BigQuery runner for the WBR section modules (copied unchanged from WBR_Handover/scripts/wbr/).
// Only this file differs from the WBR original: it reaches BigQuery through the app's own getBQ()
// (api/_bq.js), the same way every scripts/generate-*.mjs does (sa_key.json locally, GCP_SA_KEY in Actions),
// instead of reading sa_key.json by path. Read-only SELECTs.
import { getBQ } from '../../../api/_bq.js'

export async function q(sql, params) {
  const [rows] = await getBQ().query({ query: sql, params, maximumBytesBilled: '30000000000' })
  return rows
}

// Percentile on a pre-sorted array, same rule as scripts/_wbr_compute_week.mjs.
export function percentile(sorted, p) {
  if (!sorted.length) return null
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
}

export function average(arr) {
  return arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null
}
