// "What stands out" on Inventory Health: every line is computed from the loaded Health feed (and the OOS file when it is loaded) by the
// rules and wording in src/inventory/inventoryInsightRules.js. Nothing is hand-written; a line hides when its data is missing.
import { HEALTH_RULES as R, HEALTH_TEXT as T, INV_COMMON, SPARE_TEXT, makeDedupe, fill, evenFill } from '../../inventoryInsightRules.js'
import { fmtInt, fmtRupee } from '../shared/ivFormat.js'

const BAD = new Set(['Out of Stock', 'Critical'])
// "Stock out" on the website while the warehouse itself is Sufficient or Excess.
export const STOCKED = new Set(['Sufficient', 'Excess'])
// Stock-out list rule (Round 5 item 2): only SKUs with 3+ D2C (MyFrido + Mobility) units sold in the last 365 days. The per-SKU
// 12-month figure (`d2cUnits365`) is written by the nightly cache job (carried forward by the hourly runs; written to inv-data-*.json beside `d2cUnits365AsOf`); a cache from before that field existed has none, so then nothing is
// hidden (`filtered: false`) and the card says so. One rule for the card, its modal, its export and the "What stands out" line.
export const STOCKOUT_MIN_D2C_UNITS = 3
export const stockOutRows = skus => {
  const has = skus.some(s => s.d2cUnits365 != null)
  const base = skus.filter(s => s.websiteStatus === 'Stock Out' && STOCKED.has(s.stockStatus))
  return { rows: (has ? base.filter(s => (s.d2cUnits365 || 0) >= STOCKOUT_MIN_D2C_UNITS) : base).sort((a, b) => (b.rtdInvt || 0) - (a.rtdInvt || 0)), filtered: has, before: base.length }
}

export function healthLines({ locations = [], skus = [], dead = [], oosRows = null, oosSummary = null, skip = null }) {
  const out = []
  // Warehouses in Excess and the highest cover.
  const shown = locations.filter(l => l.totalInvt > 0)
  const excess = shown.filter(l => l.stockStatus === 'Excess')
  if (excess.length >= R.excessWatchLocations && shown.length) {
    const top = [...shown].filter(l => l.doi != null).sort((a, b) => b.doi - a.doi)[0]
    if (top) out.push({ id: 'excess', key: 'wh-excess', tone: 'watch', w: 3, text: fill(T.excess, { n: excess.length, m: shown.length, top: top.location, doi: fmtInt(top.doi) }) })
  }
  // Allocation outliers (shipped ÷ demand).
  const lo = shown.filter(l => l.allocationPct != null && l.allocationPct < R.allocLow)
  const hi = shown.filter(l => l.allocationPct != null && l.allocationPct > R.allocHigh)
  if (lo.length || hi.length) {
    const part = (arr, word) => arr.length ? `${arr.map(l => `${l.location} (**${Math.round(l.allocationPct)}%**)`).join(', ')} ${word}` : ''
    const text = [part(hi, 'ship more than the orders placed near them'), part(lo, 'ship less than the orders placed near them')].filter(Boolean).join('; ')
    out.push({ id: 'alloc', key: 'wh-alloc', tone: lo.length ? 'bad' : 'watch', w: 4, text: `${text}. The healthy band is 90–110%.` })
  }
  // Dead stock: top sub-categories by units.
  const deadTop = [...dead].sort((a, b) => (b.totalInvt || 0) - (a.totalInvt || 0)).slice(0, R.deadTopN)
  const deadUnits = deadTop.reduce((s, r) => s + (r.totalInvt || 0), 0)
  if (deadTop.length && deadUnits >= INV_COMMON.minUnits) {
    out.push({ id: 'dead', key: 'dead', tone: 'watch', w: 2, text: fill(T.dead, { names: deadTop.map(r => r.subCategory).join(', '), units: fmtInt(deadUnits), n: deadTop.length }) })
  }
  // Website vs warehouse.
  const liveBad = skus.filter(s => s.websiteStatus === 'Live' && BAD.has(s.stockStatus))
  if (liveBad.length) {
    const top = [...liveBad].sort((a, b) => (b.avgSale || 0) - (a.avgSale || 0))[0]
    out.push({ id: 'web-crit', key: 'web-crit', tone: 'bad', w: 5, text: fill(T.webCrit, { n: fmtInt(liveBad.length), top: top ? ` (largest seller ${top.sku})` : '' }) + ' See Website vs warehouse below.' })
  }
  const so = stockOutRows(skus), stockOutWithStock = so.rows
  if (stockOutWithStock.length) out.push({ id: 'web-out', key: 'web-out', tone: 'watch', w: 4, text: fill(T.webOut, { n: fmtInt(stockOutWithStock.length) }) + (so.filtered ? ' Only SKUs with 3+ D2C units sold in the last 12 months are counted.' : '') })
  // Out-of-stock loss (from the OOS file the OOS view uses; hidden until it has loaded).
  if (oosSummary && oosSummary.skus > 0) {
    out.push({ id: 'oos', key: 'oos', tone: 'bad', w: 6, link: 'oos', text: fill(T.oos, { n: fmtInt(oosSummary.skus), loss: fmtRupee(oosSummary.loss), perDay: fmtRupee(oosSummary.daily) }) })
  }
  void oosRows
  // spares for an odd count (A7): cover range across warehouses, then warehouse-level critical SKUs
  const spares = []
  const withDoi = shown.filter(l => l.doi != null).sort((a, b) => b.doi - a.doi)
  if (withDoi.length >= 2) spares.push({ id: 'sp-cover', key: 'sp-cover', tone: 'watch', w: 1.5, text: fill(SPARE_TEXT.coverTop, { top: withDoi[0].location, doi: fmtInt(withDoi[0].doi), low: withDoi[withDoi.length - 1].location, doiLow: fmtInt(withDoi[withDoi.length - 1].doi) }) })
  const critical = skus.filter(s => BAD.has(s.stockStatus))
  if (critical.length) spares.push({ id: 'sp-critical', key: 'sp-critical', tone: 'bad', w: 1, text: fill(SPARE_TEXT.critical, { n: fmtInt(critical.length) }) })
  const dd = makeDedupe()
  const keep = l => !skip || !skip.has(l.id) // a sentence an action card now carries (same fact + the action) is dropped
  return evenFill(dd(out.filter(keep)), dd(spares), R.maxLines)
}
