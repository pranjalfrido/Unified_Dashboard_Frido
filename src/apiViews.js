// Pre-built answers of the three slowest read routes for their default requests (this month so far, last month), written
// by the hourly precompute (scripts/generate-api-views.mjs) as public/customer-data.json, return-analysis-data.json and
// oos-data.json: { asOf, views: { <request key>: <the route's own answer> } }. A page asks loadView() first; it gets the
// answer only when the file holds that exact request (same route, same body) and is under 3 h old, otherwise null and the
// page calls the live route exactly as before. Each file has the same page permission as its route (api/_permissionMap.js).
import { loadDataFile } from './dataCache.js'

export const VIEW_MAX_AGE_MS = 3 * 60 * 60 * 1000

// Same body -> same key, whatever the key order; undefined values do not count (JSON.stringify drops them).
export function viewKey(body) {
  return JSON.stringify(body || {}, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))
}

export const VIEW_FILES = { customer: '/customer-data.json', 'return-analysis': '/return-analysis-data.json', 'inventory-oos': '/oos-data.json' }

// The file is small, so it is always checked with the server (304 = no download): a prebuilt answer is never shown from a
// saved copy without that check.
export async function loadView(route, body, fetcher) {
  const file = VIEW_FILES[route]
  if (!file) return null
  try {
    const j = await loadDataFile(file, { accept: () => false, ...(fetcher ? { fetcher } : {}) })
    if (!j || !j.asOf || !j.views || Date.now() - new Date(j.asOf).getTime() > VIEW_MAX_AGE_MS) return null
    return j.views[viewKey(body)] || null
  } catch { return null }
}
