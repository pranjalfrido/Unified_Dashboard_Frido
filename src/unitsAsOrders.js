// Order count where a channel gives no order data (decided 14 Dec 2026).
//
// Amazon Vendor Central and the quick-commerce channels (Blinkit, Zepto, Instamart) report units sold, not customer orders:
// their "OrderId" in the sales fact table is a number the data pipeline makes up per line (AVC######, BLI######, ZEP######),
// so COUNT(DISTINCT OrderId) counts lines, not orders. Rule: for those channels the order count is the units sold.
// Revenue, net, returns and units are not touched; every channel with a real order id (D2C, Amazon Seller Central, Flipkart,
// Myntra, CRED, Firstcry, EBO bills, Offline invoices) keeps its own count.
//
// Applied once, where a /api/bq payload (or a static sales file) becomes the page's `data`, so every reader (Overview row,
// Overall orders / AOV / ASP, channel tabs, Amazon views, daily charts, previous-period payloads) sees the same count.
// Pure: returns a new object, never changes its input, and is a no-op on an already adjusted payload.
// the ⓘ shown next to Orders where the rule applies (Overall, Amazon, quick commerce, Overview channel table)
export const UNITS_AS_ORDERS_TIP = 'Orders · Vendor Central and quick commerce report units sold, not orders, so units are counted as orders there.'
const QC = [['Blinkit', 'blinkit'], ['Zepto', 'zepto'], ['Instamart', 'instamart']]
const num = v => (Number.isFinite(+v) ? +v : 0)
const unitsKey = o => ('units' in o ? 'units' : 'qty' in o ? 'qty' : 'orderedUnits' in o ? 'orderedUnits' : null)

// copy of a channel object where every `orders` that sits next to a units figure becomes that figure (and prevOrders -> prevUnits)
function unitsIntoOrders(node) {
  if (Array.isArray(node)) return node.map(unitsIntoOrders)
  if (!node || typeof node !== 'object') return node
  const out = {}
  for (const [k, v] of Object.entries(node)) out[k] = unitsIntoOrders(v)
  const uk = unitsKey(node)
  if (uk && typeof node.orders === 'number') out.orders = num(node[uk])
  if (typeof node.prevOrders === 'number' && typeof node.prevUnits === 'number') out.prevOrders = num(node.prevUnits)
  return out
}

export function unitsAsOrders(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.unitsAsOrders || !d.chMap) return d
  const out = { ...d, unitsAsOrders: true }
  let delta = 0
  const chMap = { ...d.chMap }
  const dailyOrders = {} // channel key -> { date -> orders } overrides for dailyArr
  // quick commerce
  for (const [ch, obj] of QC) {
    const m = chMap[ch]
    if (!m) continue
    const orders = num(m.qty)
    delta += orders - num(m.orders)
    chMap[ch] = { ...m, orders }
    if (d[obj]) out[obj] = unitsIntoOrders(d[obj])
    dailyOrders[ch] = null // null = take the day's units
  }
  // Amazon: Seller Central keeps its orders (FBA + MFN), Vendor Central counts its units
  const am = chMap.Amazon, sc = d.amzSC, vc = d.amzVC
  if (am && sc && Array.isArray(vc?.accounts)) {
    const f = (sc.fulfillment || []).reduce((s, x) => s + num(x.orders), 0)
    const scOrders = f > 0 ? f : num(sc.totalOrders)
    const vcUnits = vc.accounts.reduce((s, a) => s + num(a.orderedUnits), 0)
    const orders = scOrders + vcUnits
    delta += orders - num(am.orders)
    chMap.Amazon = { ...am, orders }
    const scDay = {}; for (const r of sc.daily || []) scDay[r.date] = (scDay[r.date] || 0) + num(r.orders)
    const vcDay = {}; for (const r of vc.daily || []) vcDay[r.date] = (vcDay[r.date] || 0) + num(r.orderedUnits)
    dailyOrders.Amazon = date => num(scDay[date]) + num(vcDay[date])
    out.amzVC = { ...vc, accounts: vc.accounts.map(a => ({ ...a, orders: num(a.orderedUnits) })), daily: (vc.daily || []).map(r => ({ ...r, orders: num(r.orderedUnits) })) }
  }
  out.chMap = chMap
  if (Array.isArray(d.dailyArr)) {
    out.dailyArr = d.dailyArr.map(r => {
      let row = r
      for (const [ch, f] of Object.entries(dailyOrders)) {
        const k = `${ch}_o`
        if (!(k in r)) continue
        if (row === r) row = { ...r }
        row[k] = f === null ? num(r[`${ch}_u`]) : f(r.date)
      }
      return row
    })
  }
  const nOrders = num(d.nOrders) + delta
  out.nOrders = nOrders
  // same formula the server uses for the all-channel figure: gross revenue (inc GST) / orders
  out.blendedAOV = nOrders > 0 ? num(d.totalRev) / nOrders : 0
  // the previous period's own order count was made the old way; deltas that read it are hidden where they cannot be recomputed
  out.ordersBasisChanged = true
  return out
}
