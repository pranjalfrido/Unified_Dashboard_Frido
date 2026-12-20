// Per-D2C-sub-channel rollup helpers for api/bq.js (pure, no BQ calls).
//
// The Shopify "previous period" and geo queries are grouped with
//   GROUP BY GROUPING SETS ((<keys>), (<keys>, SubChannel))
// and select `GROUPING(SubChannel) AS is_total` + `SubChannel AS sub_channel`.
// One scan returns both the exact all-D2C total rows (is_total = 1, identical to what the
// query returned before) and the per-sub-channel rows (is_total = 0). Totals are NOT summed
// from the sub rows, so COUNT(DISTINCT ...) values stay exact.

// A row with no is_total field (old shape / cached file) counts as a total row.
export function isTotalRow(x) {
  if (!x || x.is_total === undefined || x.is_total === null) return true
  return Number(x.is_total) === 1 || x.is_total === true
}

// Lower-cased trimmed sub-channel key, same convention as dailySKU.subChannel.
export function subKey(name) {
  return String(name ?? '').trim().toLowerCase()
}

// Moves per-sub-channel rows out of r[key] (leaving only total rows, so every existing
// reader sees the old shape) and returns { [key]: subRows[] }. Mutates r.
export function splitRollupRows(r, keys) {
  const subs = {}
  for (const k of keys) {
    const rows = r[k] || []
    r[k] = rows.filter(isTotalRow)
    subs[k] = rows.filter(x => !isTotalRow(x) && subKey(x.sub_channel))
  }
  return subs
}

// rows -> { [subKey]: build(rowsOfThatSub) }
export function groupBySub(rows, build) {
  const by = {}
  for (const x of rows || []) {
    const k = subKey(x.sub_channel)
    if (!k) continue
    ;(by[k] = by[k] || []).push(x)
  }
  const out = {}
  for (const k of Object.keys(by)) out[k] = build(by[k])
  return out
}

const num = v => parseFloat(v) || 0
const int = v => parseInt(v) || 0

export function prevSummaryBySub(rows) {
  return groupBySub(rows, rs => {
    const x = rs[0]
    return {
      rev: num(x.rev), excRev: num(x.exc_rev), orders: int(x.orders), units: int(x.units),
      rtoOrders: int(x.rto_orders), cirOrders: int(x.cir_orders),
      exchangeOrders: int(x.exchange_orders), cancelledOrders: int(x.cancelled_orders),
    }
  })
}

export function prevDailyBySub(rows) {
  return groupBySub(rows, rs => rs.map(x => ({ date: x.date, rev: num(x.rev) })))
}

export function catPrevBySub(rows) {
  return groupBySub(rows, rs => {
    const m = {}
    rs.forEach(x => { const c = x.Category || 'Others'; m[c] = (m[c] || 0) + num(x.rev) })
    return m
  })
}

export function subCatPrevBySub(rows) {
  return groupBySub(rows, rs => Object.fromEntries(rs.map(x => [`${x.Category || 'Others'}::${x.SubCategory || 'Others'}`, num(x.rev)])))
}

export function skuPrevBySub(rows) {
  return groupBySub(rows, rs => {
    const m = {}
    rs.forEach(x => {
      const c = x.Category || 'Others', sc = x.SubCategory || 'Others'
      ;((m[c] = m[c] || {})[sc] = m[c][sc] || {})[x.sku] = num(x.rev)
    })
    return m
  })
}

// Geo. Raw return revenue (no resolved-rate substitution), RTO orders as in the all-D2C rows.
export function stateMapBySub(rows) {
  return groupBySub(rows.filter(x => x.state), rs => Object.fromEntries(rs.map(x => [x.state, {
    rev: num(x.rev), orders: int(x.orders), units: int(x.units), cities: { size: int(x.cities) },
    rtoOrders: int(x.rto_orders), returnRev: num(x.return_rev),
  }])))
}

export function cityRowsBySub(rows) {
  return groupBySub(rows.filter(x => x.city), rs => rs.map(x => ({
    city: x.city, state: x.state || '', region: x.region || '', orders: int(x.orders), rev: num(x.rev),
    rtoOrders: int(x.rto_orders), returnRev: num(x.return_rev),
  })))
}

export function regionRowsBySub(rows) {
  return groupBySub(rows, rs => rs.map(x => ({ region: x.region, orders: int(x.orders), rev: num(x.rev), units: int(x.units) })))
}

export function tierRowsBySub(rows) {
  return groupBySub(rows, rs => rs.map(x => ({ tier: parseInt(x.city_tier) || x.city_tier, label: x.tier_label, orders: int(x.orders), rev: num(x.rev), units: int(x.units) })))
}

export const ROLLUP_KEYS = ['prevShopify', 'prevShopifyDaily', 'shSubCategoryPrev', 'shSKUPrev', 'shState', 'shCity', 'shRegion', 'shTier']
