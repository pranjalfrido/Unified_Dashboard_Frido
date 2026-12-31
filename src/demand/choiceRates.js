// r15 (U15b): helpers that let the Supply vs demand, Variant balance, Slow & dead and Marketing tabs follow the ONE shared rate choice (rateChoice.js).
// Nothing here has its own Best / percentile / Peak logic: every rate comes from resolveSkuRate() or from the plan rows (which call it).
import { bestWindowOf, planningLabel, isDefault } from './rateChoice.js'

const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))

// ── planning summary: payload summary whose SKUs carry the user's planning rate in rates.normal ──
// The variant / slow & dead engines (variants.js, slowdead.js) read rates.normal as "the daily sale to plan with". Feeding them the planning rate
// (plan row rate: Forecast by default, or Now / Normal / Best 7-15-30 / Custom, SKU and product custom rates included) makes days to clear,
// availability, fast / slow roles and price moves follow the choice with no second copy of the rule. The sales-based value stays in rates.normalSales.
const psCache = new WeakMap()
export function planningSummary(summary, plan) {
  if (!summary || !plan?.bySku) return summary
  let m = psCache.get(plan)
  if (m && m.summary === summary) return m.out
  const skus = (summary.skus || []).map(s => {
    const row = plan.bySku[s.sku]
    const r = row ? num(row.rate) : null
    if (r == null) return s
    return { ...s, rates: { ...(s.rates || {}), normal: r, normalSales: s.rates?.normal ?? null }, planRate: r, planRateType: row.rateType || null }
  })
  const out = { ...summary, skus }
  psCache.set(plan, { summary, out })
  return out
}

// ── Supply vs demand ──
// "Below normal" has ONE basis everywhere: actual sales (Now) against NORMAL (payload rates.normal, the same number Summary > "Why sales are below normal" uses).
// Not Best, not the page's planning rate, not a typed custom rate: those drive orders and cover, they do not define "below normal".
export function supplyDemandTarget(sku) {
  return { rate: num(sku?.rates?.normal) ?? 0, type: 'normal', window: null, custom: false, estFromProduct: false }
}
export const targetLabel = () => 'Normal'

// One SKU row of the Supply vs demand tab. e = entry from supplyDemandLists (now, normal, asp, ...); planRow = plan.rows entry (the page's rate, cover, run-out, gap, order qty).
export function supplyDemandRow(sku, choice, ctx, override, planRow = null, entry = null) {   // choice / ctx / override kept for callers: the comparison no longer depends on them
  const now = num(sku?.rates?.now) ?? num(entry?.now) ?? 0
  const t = supplyDemandTarget(sku)
  const asp = num(sku?.asp) ?? num(entry?.asp) ?? 0
  const gapUnits = Math.max(0, t.rate - now)
  return {
    sku: sku?.sku, product: sku?.product,
    now, target: t.rate, targetType: t.type, targetWindow: t.window, targetCustom: t.custom, targetEst: t.estFromProduct,
    gapPerDay: gapUnits, gapRs: gapUnits * 30 * asp,
    // the page's planning figures for this SKU (identical on every tab): taken from the plan row
    rate: planRow ? planRow.rate : null, rateType: planRow?.rateType ?? null, coverDays: planRow ? planRow.coverDays : null, runsOutDate: planRow?.runsOutDate ?? null,
    gapDays: planRow ? planRow.gapDays : null, orderQty: planRow ? planRow.orderQty : null, salesAtRisk30: planRow ? planRow.salesAtRisk30 : null,
  }
}

// Lists as the tab shows them. Membership (supply / demand / both) is the payload's sales-based rule (why); the comparison is Normal, so ₹ here = Summary's demand-limited bar.
export function supplyDemandView(lists, summary, plan, choice) {
  const idx = new Map((summary?.skus || []).map(s => [s.sku, s]))
  const out = { supply: [], demand: [], both: [] }
  for (const k of Object.keys(out)) {
    out[k] = (lists?.[k] || []).map(e => {
      const sku = idx.get(e.sku)
      if (!sku) return { ...e, target: e.normal, targetType: 'normal', targetWindow: null, targetCustom: false, targetEst: false }
      // custom rates (SKU and product) live in choice.custom, so resolveSkuRate sees them without any override
      const r = supplyDemandRow(sku, choice, { summary }, {}, plan?.bySku?.[e.sku] || null, e)
      return { ...e, ...r }
    })
    if (k === 'demand') out[k].sort((a, b) => (b.gapRs || 0) - (a.gapRs || 0))
  }
  return out
}

// Small label for tab headers: what the page is planning at (null at the default).
export const planningNote = choice => (isDefault(choice) ? null : planningLabel(choice))
export { bestWindowOf }
