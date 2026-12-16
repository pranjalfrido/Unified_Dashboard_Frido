// "What stands out" on Out-of-stock loss: computed from the rows shown, by the rules and wording in inventoryInsightRules.js.
import { OOS_RULES as R, OOS_TEXT as T, INV_COMMON, makeDedupe, fill, evenLines } from '../../inventoryInsightRules.js'
import { fmtInt, fmtRupee, fmtDay } from '../shared/ivFormat.js'

export function oosLines({ rows, byCat, asOf }) {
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
  return evenLines(makeDedupe()(out), R.maxLines)
}
