// B1 (Dec 2026): International is not part of D2C. New /api/bq payloads carry it in chMap.International and
// leave it out of chMap.Shopify (api/_intlSplit.js, marked by international.totals.chMapSplit). Static cache files
// written before that change (public/pnl-data*.json, sales-data*.json) still carry International inside chMap.Shopify
// until their job reruns. splitLegacyIntl() moves it over so the pages see one shape. Nothing changes for a payload
// that is already split (or has no International), so it never subtracts twice. The sum of chMap is unchanged.
const num = v => Number(v) || 0

function move(map, key, rev, excRev, orders, qty, withCounts) {
  if (!map?.Shopify || !(rev > 1)) return false
  const sh = map.Shopify
  sh.rev = num(sh.rev) - rev
  sh.excRev = num(sh.excRev) - excRev
  sh.netRev = num(sh.netRev) - excRev
  const i = map[key] || (map[key] = withCounts ? { rev: 0, excRev: 0, netRev: 0, orders: 0, qty: 0 } : { rev: 0, excRev: 0, netRev: 0 })
  i.rev = num(i.rev) + rev
  i.excRev = num(i.excRev) + excRev
  i.netRev = num(i.netRev) + excRev
  if (withCounts) { i.orders = Math.max(num(i.orders), orders); i.qty = Math.max(num(i.qty), qty) }
  return true
}

export function splitLegacyIntl(data) {
  const tot = data?.international?.totals
  if (!data || typeof data !== 'object' || !data.chMap || !tot || tot.chMapSplit) return data
  const ci = data.chMap.International
  move(data.chMap, 'International', num(tot.rev) - num(ci?.rev), num(tot.excRev) - num(ci?.excRev), num(tot.orders), num(tot.units), true)
  const pi = data.prevChMap?.International
  move(data.prevChMap, 'International', num(data.international.prevRev) - num(pi?.rev), num(data.international.prevExcRev) - num(pi?.excRev), 0, 0, false)
  tot.chMapSplit = true
  return data
}
