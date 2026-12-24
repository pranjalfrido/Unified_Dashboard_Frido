// "What stands out" on Out-of-stock loss: computed from the rows shown, by the rules and wording in inventoryInsightRules.js.
import { OOS_RULES as R, OOS_TEXT as T, INV_COMMON, SPARE_TEXT, makeDedupe, fill, evenFill } from '../../inventoryInsightRules.js'
import { fmtInt, fmtRupee, fmtDay } from '../shared/ivFormat.js'

export function oosLines({ rows, byCat, asOf, skip = null }) {
  const out = []
  const total = rows.reduce((s, r) => s + (r.lossToDate || 0), 0)
  const daily = rows.reduce((s, r) => s + (r.dailyLoss || 0), 0)
  if (!rows.length || total <= 0) return []
  const top = (byCat || []).slice(0, R.topCategories)
  if (top.length && rows.length >= INV_COMMON.minUnits / 10) {
    const share = top.reduce((s, [, v]) => s + v, 0) / total * 100
    out.push({ id: 'cats', key: 'cats', tone: 'bad', w: 4, text: fill(T.topCats, { names: top.map(([c]) => c).join(' and '), share: share.toFixed(0) }) })
  }
  const long = rows.filter(r => r.daysOos > R.longDays)
  if (long.length) {
    const share = long.reduce((s, r) => s + (r.lossToDate || 0), 0) / total * 100
    out.push({ id: 'long', key: 'long', tone: 'bad', w: 3, text: fill(T.long, { n: fmtInt(long.length), days: R.longDays, share: share.toFixed(0) }) })
  }
  const topSku = [...rows].sort((a, b) => (b.dailyLoss || 0) - (a.dailyLoss || 0))[0]
  if (topSku && daily > 0) out.push({ id: 'perday', key: 'perday', tone: 'watch', w: 5, text: fill(T.perDay, { perDay: fmtRupee(daily), sku: topSku.sku, skuDay: fmtRupee(topSku.dailyLoss) }) })
  if (rows.length >= R.highAspMinSkus) {
    const n = R.highAspShareTop
    const byAsp = [...rows].filter(r => r.asp != null).sort((a, b) => b.asp - a.asp).slice(0, n)
    const share = byAsp.reduce((s, r) => s + (r.dailyLoss || 0), 0) / daily * 100
    if (byAsp.length === n && Number.isFinite(share)) out.push({ id: 'asp', key: 'asp', tone: 'watch', w: 2, text: fill(T.highAsp, { n, share: share.toFixed(0) }) })
  }
  if (asOf) out.push({ id: 'daily', key: 'daily', tone: 'watch', w: 1, text: fill(T.daily, { date: fmtDay(asOf) }) })
  // spares for an odd count (A7): the biggest loss to date, then the average days out
  const spares = []
  const lossTop = [...rows].sort((a, b) => (b.lossToDate || 0) - (a.lossToDate || 0))[0]
  if (lossTop && lossTop.lossToDate > 0) spares.push({ id: 'sp-loss', key: 'sp-loss', tone: 'bad', w: 1.5, text: fill(SPARE_TEXT.topLoss, { sku: lossTop.sku, loss: fmtRupee(lossTop.lossToDate), days: fmtInt(lossTop.daysOos || 0) }) })
  const dayed = rows.filter(r => r.daysOos != null)
  if (dayed.length) spares.push({ id: 'sp-days', key: 'sp-days', tone: 'watch', w: 1, text: fill(SPARE_TEXT.avgDays, { n: fmtInt(rows.length), days: fmtInt(dayed.reduce((s, r) => s + r.daysOos, 0) / dayed.length) }) })
  const dd = makeDedupe()
  const keep = l => !skip || !skip.has(l.id) // a line an action card now carries is dropped
  return evenFill(dd(out.filter(keep)), dd(spares), R.maxLines)
}
