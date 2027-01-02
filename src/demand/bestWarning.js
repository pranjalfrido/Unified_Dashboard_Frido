// r30 (item 2): "Best from an old / ad-driven peak (<window dates>, ad spend ₹X)". A warning only: the Best rate is never capped.
// A SKU is flagged by plan.js (bestWarningOf) when planning at Best and its Best window started more than 90 days ago OR its Best rate is above 2x Forecast.
// Product level: any flagged variant shows the note; the dates span the flagged windows and the ad spend is the sum over the flagged variants that have it.
import { inrShort } from './format.js'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const dayMon = s => { if (!s) return ''; const [, m, d] = String(s).slice(0, 10).split('-'); return `${Number(d)} ${MON[Number(m) - 1]}` }
const sellableOf = rows => { const l = (rows || []).filter(r => !r.notForSale); return l.length ? l : (rows || []) }
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

export function bestWarningNote(rows) {
  const flagged = sellableOf(rows).filter(r => r.bestWarning)
  if (!flagged.length) return null
  const ws = flagged.map(r => r.bestWarning)
  const starts = ws.map(w => w.start).filter(Boolean).sort(), ends = ws.map(w => w.end).filter(Boolean).sort()
  const dates = starts.length ? `${dayMon(starts[0])} – ${dayMon(ends[ends.length - 1])}` : ''
  const ad = ws.filter(w => w.adSpend != null)
  const adText = ad.length ? `ad spend ${inrShort(ad.reduce((a, w) => a + w.adSpend, 0))}` : ''
  const inner = [dates, adText].filter(Boolean).join(', ')
  const text = `Best from an old / ad-driven peak${inner ? ` (${inner})` : ''}`
  const why = flagged.map(r => {
    const w = r.bestWarning, bits = []
    if (w.old) bits.push(`window started ${w.ageDays} days ago`)
    if (w.high) bits.push(`Best rate is ${(Math.round(w.ratio * 10) / 10).toLocaleString('en-IN')}× Forecast`)
    return `${r.sku}: ${bits.join(', ')}`
  })
  const title = `${text}. ${plural(flagged.length, 'variant')} flagged (window older than 90 days, or Best rate above 2× Forecast). The order is not capped: check it before sending a PO.\n${why.join('\n')}`
  return { text, title, skus: flagged.map(r => r.sku), n: flagged.length, dates, adSpend: ad.length ? ad.reduce((a, w) => a + w.adSpend, 0) : null }
}
// CSV cell for one SKU row (PO draft): '' when not flagged.
export function bestWarningCell(r) {
  const n = bestWarningNote([{ ...r, notForSale: false }])
  return n ? n.text : ''
}
