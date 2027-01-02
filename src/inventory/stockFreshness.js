// Freshness of the inventory stock snapshot, measured from the data's OWN latest load time
// (lastSnapshotUpdated = the newest Unicommerce/Daton batch in production.shelfwise_inventory_corrected),
// never from a file's write time. Pure module: used by the browser (Inventory Health banner) and by the
// hourly job (scripts/refresh_inventory_snapshot_hourly.mjs, scripts/generate-inv-cache.mjs,
// scripts/commit-data-cache.mjs).
//
// Why (2 Jan 2027): the Unicommerce feed stopped on 31 Dec 21:14 IST. The hourly job kept rebuilding from
// the frozen feed, its 36-hour "row not seen = sold out" rule was measured against the clock, and 37 hours
// later every shelf was zeroed (stock 1,018,416 -> 1,171). Staleness is now measured against the feed's
// own latest batch, so an outage keeps the last good snapshot, and this flag tells the page and the
// alerts that the numbers are "stale since <time>".

// The Shelfwise feed syncs about every 30 min; 3 hours without a new batch is an outage, not a slow sync.
export const STOCK_STALE_HOURS = 3

const IST_MS = 330 * 60 * 1000
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// "31 Dec 21:14 IST" for an ISO/UTC time; null when it is not a time.
export function istLabel(iso) {
  const t = Date.parse(iso || '')
  if (!Number.isFinite(t)) return null
  const d = new Date(t + IST_MS)
  const p = n => String(n).padStart(2, '0')
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} IST`
}

// { known, stale, since (ISO of the last load, or null), hours (age, 1 decimal), label ("31 Dec 21:14 IST") }
export function stockFreshness(lastLoad, now = Date.now(), thresholdHours = STOCK_STALE_HOURS) {
  const t = Date.parse(lastLoad || '')
  const nowMs = typeof now === 'number' ? now : Date.parse(now)
  if (!Number.isFinite(t) || !Number.isFinite(nowMs)) return { known: false, stale: false, since: null, hours: null, label: null }
  const hours = Math.round(((nowMs - t) / 3600e3) * 10) / 10
  const since = new Date(t).toISOString()
  return { known: true, stale: hours > thresholdHours, since, hours, label: istLabel(since) }
}

// The data-status flag written into inv-data-*.json and public/data-status.json. It has no "checked at" time
// on purpose: it changes only when the feed goes stale or recovers, so an unchanged file is not re-committed.
export function stockFreshnessFlag(lastLoad, now = Date.now(), thresholdHours = STOCK_STALE_HOURS) {
  const f = stockFreshness(lastLoad, now, thresholdHours)
  return { stale: f.stale, staleSince: f.stale ? f.since : null, thresholdHours }
}

// Banner / alert text, or null when fresh or unknown.
export function staleStockMessage(lastLoad, now = Date.now(), thresholdHours = STOCK_STALE_HOURS) {
  const f = stockFreshness(lastLoad, now, thresholdHours)
  if (!f.stale) return null
  return `Inventory data is stale since ${f.label}: the Unicommerce feed has not loaded for ${Math.floor(f.hours)} hours. Stock is shown as of that load and may be wrong.`
}

// What the hourly snapshot build does with the feed it found (scripts/refresh_inventory_snapshot_hourly.mjs):
//   no rows / no batch time -> keep the previous table (no rebuild) + ::error
//   feed older than the threshold -> rebuild (the feed rule keeps the last good stock) + ::warning
//   fresh -> rebuild, no message
export function feedDecision({ rows, feedTs }, now = Date.now(), thresholdHours = STOCK_STALE_HOURS) {
  if (!rows || !feedTs) {
    return { action: 'keep', level: 'error', title: 'Inventory feed empty', stale: true, feedLabel: null,
      message: `The Unicommerce Shelfwise source has ${rows ? 'no batch time' : 'no rows'}: kept the previous stock snapshot (not rebuilt). Check the Daton Unicommerce integration.` }
  }
  const f = stockFreshness(feedTs, now, thresholdHours)
  if (!f.stale) return { action: 'rebuild', level: null, title: null, message: null, stale: false, feedLabel: f.label }
  return { action: 'rebuild', level: 'warning', title: 'Inventory feed stale', stale: true, feedLabel: f.label,
    message: `Inventory data is stale since ${f.label}: no new Unicommerce batch for ${Math.floor(f.hours)} hours (threshold ${thresholdHours} h). Stock is kept as of that batch, not zeroed. Check the Daton Unicommerce integration; after it is fixed, re-run the daily history for the stale days (docs/INVENTORY_FEED_OUTAGE.md).` }
}

// For alerts / briefs: the stale message for a loaded inventory file (inv-data-*.json or /api/inventory), or null.
// lastSnapshotUpdated is kept current by data-status.json; the file's own stockFreshness flag is the fallback.
export function invStaleMessage(inv, now = Date.now()) {
  if (!inv) return null
  const last = inv.lastSnapshotUpdated || (inv.stockFreshness?.stale ? inv.stockFreshness.staleSince : null)
  return staleStockMessage(last, now)
}

// The alert that replaces the stockout alerts while the stock data is stale (stock built from a dead feed
// would raise a false "N SKUs at stockout risk").
export function staleStockAlert(inv, requiredPermission, now = Date.now()) {
  const body = invStaleMessage(inv, now)
  if (!body) return null
  return { type: 'amber', title: 'Inventory data is stale', body, key: 'invFeedStale', requiredPermission, nav: { page: 'inventory', sub: 'health' }, category: 'inventory' }
}
