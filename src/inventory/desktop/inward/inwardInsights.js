// "What stands out" for Inventory → Inward (new desktop layout). Pure: data in, lines out. All thresholds and wording come from
// src/inventory/inwardInsightRules.js; a line hides when its data is missing or its base is under the minimum.
import { INWARD_INSIGHT_RULES as R, INWARD_INSIGHT_TEXT as T, NUMBER_WORDS } from '../../inwardInsightRules.js'
import { makeDedupe, fill, evenFill, SPARE_TEXT } from '../../inventoryInsightRules.js'
import { fmtUnits, fmtRatio, fmtPct, pctChange } from '../../inwardUtils.js'
import { shortVendor } from './inwardModel.js'

const num = v => Number.isFinite(v)

function ratioText(ratio) {
  if (!num(ratio)) return null
  const r = fmtRatio(ratio)
  if (ratio > R.ratio.buildingAbove) return fill(T.ratioBuilding, { r })
  if (ratio < R.ratio.drawingBelow) return fill(T.ratioDrawing, { r })
  return fill(T.ratioHolding, { r })
}

export function inwardInsights(data, skip = null) {
  const k = data?.kpis
  if (!k?.cur) return []
  const cur = k.cur, prev = k.prev || {}
  const lines = []

  // 1. Inward change and the inward ÷ sales reading
  if (num(cur.units) && cur.units >= R.minUnits) {
    const ratio = ratioText(cur.ratio)
    if (ratio) {
      const units = fmtUnits(cur.units)
      const pct = prev.units >= R.minUnits ? pctChange(cur.units, prev.units) : null
      let text, tone
      if (pct == null) { text = fill(T.changeBase, { units, ratio }); tone = 'watch' } else if (Math.abs(pct) > R.change.maxQuotePct) {
        text = fill(T.changeNoPct, { units, prev: fmtUnits(prev.units), ratio }); tone = 'watch'
      } else if (Math.abs(pct) < 0.05) { text = fill(T.changeFlat, { units, ratio }); tone = 'good' } else {
        text = fill(pct > 0 ? T.changeUp : T.changeDown, { pct: Math.abs(pct).toFixed(1), units, ratio })
        tone = Math.abs(pct) >= R.change.watchPct ? 'watch' : 'good'
      }
      lines.push({ id: 'change', key: 'change', tone, text, w: R.weights.change })
    }
  }

  // 2. Vendor concentration (top N share of units)
  const vendors = [...(data.vendors || [])].filter(v => v.units > 0).sort((a, b) => b.units - a.units)
  const vTotal = vendors.reduce((a, v) => a + v.units, 0)
  if (vendors.length >= R.vendors.minVendors && vTotal >= R.minUnits) {
    const top = vendors.slice(0, R.vendors.top)
    const share = top.reduce((a, v) => a + v.units, 0) / vTotal * 100
    lines.push({
      id: 'vendors', key: 'vendors', tone: share >= R.vendors.watchSharePct ? 'watch' : 'good', w: R.weights.vendors,
      text: fill(T.vendors, { word: NUMBER_WORDS[top.length] || String(top.length), share: share.toFixed(0), names: top.map(v => `${shortVendor(v.vendor)} ${fmtUnits(v.units)}`).join(', ') }),
    })
  }

  // 3. Units with no source type (vendor not in the vendor mapping)
  const un = (data.sourceMix || []).find(s => s.sourceType === 'Unmapped')
  const mixTotal = (data.sourceMix || []).reduce((a, s) => a + (s.units || 0), 0)
  if (un && un.units >= R.unmapped.minUnits && mixTotal >= R.minUnits) {
    const share = un.units / mixTotal * 100
    if (share >= R.unmapped.minSharePct) {
      const nv = vendors.filter(v => v.sourceType === 'Unmapped').length
      lines.push({
        id: 'unmapped', key: 'unmapped', tone: 'bad', w: R.weights.unmapped,
        text: fill(T.unmapped, { units: fmtUnits(un.units), share: share.toFixed(0), grns: fmtUnits(un.grns), vendors: nv === 1 ? T.unmappedVendors.one : T.unmappedVendors.many }),
      })
    }
  }

  // 4. Rejection
  if (num(cur.rejectionPct) && num(cur.rejected) && cur.units + cur.rejected >= R.rejection.minBase) {
    const p = cur.rejectionPct
    const tone = p < R.rejection.goodBelowPct ? 'good' : p >= R.rejection.badFromPct ? 'bad' : 'watch'
    const tpl = tone === 'good' ? T.rejectionGood : tone === 'bad' ? T.rejectionBad : T.rejectionWatch
    lines.push({ id: 'rejection', key: 'rejection', tone, w: R.weights.rejection, text: fill(tpl, { pct: fmtPct(p).replace('%', ''), units: fmtUnits(cur.rejected) }) })
  }

  // spares for an odd count (A7): the largest vendor, then the largest source type
  const spares = []
  if (vendors.length && vTotal >= R.minUnits) spares.push({ id: 'sp-vendor', key: 'sp-vendor', tone: 'watch', w: 1.5, text: fill(SPARE_TEXT.vendorTop, { name: shortVendor(vendors[0].vendor), share: (vendors[0].units / vTotal * 100).toFixed(0), units: fmtUnits(vendors[0].units) }) })
  const src = [...(data.sourceMix || [])].filter(x => x.sourceType && x.sourceType !== 'Unmapped' && x.units > 0).sort((a, b) => b.units - a.units)
  if (src.length && mixTotal >= R.minUnits) spares.push({ id: 'sp-source', key: 'sp-source', tone: 'good', w: 1, text: fill(SPARE_TEXT.sourceTop, { name: src[0].sourceType, share: (src[0].units / mixTotal * 100).toFixed(0) }) })
  const dd = makeDedupe()
  const keep = l => !skip || !skip.has(l.id) // a line an action card now carries (same fact + the action) is dropped
  return evenFill(dd(lines.filter(keep)), dd(spares), R.maxLines)
}
