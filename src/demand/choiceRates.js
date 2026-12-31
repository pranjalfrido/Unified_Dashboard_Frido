// r15 (U15b): helpers that let the Supply vs demand, Variant balance, Slow & dead and Marketing tabs follow the ONE shared rate choice (rateChoice.js).
// Nothing here has its own Best / percentile / Peak logic: every rate comes from resolveSkuRate() or from the plan rows (which call it).
import { resolveSkuRate, bestWindowOf, planningLabel, isDefault } from './rateChoice.js'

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
// Compare actual sales (Now) with Best at the SELECTED window. If the user typed a custom rate for the SKU / product, that rate is the comparison instead (a custom rate applies on every tab).
// Method Forecast / Now / Normal does not change the comparison: it is still Best at the selected window. `ctx` = { summary } (needed only for a product-level custom rate).
export function supplyDemandTarget(sku, choice, ctx = {}, override = {}) {
  const planned = resolveSkuRate(sku, choice, ctx, override)
  if (planned.custom) return { rate: planned.rate, type: 'custom', window: null, custom: true, estFromProduct: false }
  const win = choice?.window, xs = !!choice?.excludeSale
  const r = resolveSkuRate(sku, choice, ctx, { method: 'best', window: win, excludeSale: xs })
  return { rate: r.rate, type: 'best', window: r.window, custom: false, estFromProduct: r.estFromProduct }
}
export const targetLabel = (choice, custom) => (custom ? 'your rate' : `Best ${choice?.window || 30}-day`)

// One SKU row of the Supply vs demand tab. e = entry from supplyDemandLists (now, normal, asp, ...); planRow = plan.rows entry (the page's rate, cover, run-out, gap, order qty).
export function supplyDemandRow(sku, choice, ctx = {}, override = {}, planRow = null, entry = null) {
  const now = num(sku?.rates?.now) ?? num(entry?.now) ?? 0
  const t = supplyDemandTarget(sku, choice, ctx, override)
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

// Lists as the tab shows them. Membership (supply / demand / both) stays the payload's sales-based rule (why); the comparison number and the rupees follow the choice.
export function supplyDemandView(lists, summary, plan, choice) {
  const idx = new Map((summary?.skus || []).map(s => [s.sku, s]))
  const out = { supply: [], demand: [], both: [] }
  for (const k of Object.keys(out)) {
    out[k] = (lists?.[k] || []).map(e => {
      const sku = idx.get(e.sku)
      if (!sku) return { ...e, target: e.best, targetType: 'best', targetWindow: null, targetCustom: false, targetEst: false }
      // custom rates (SKU and product) live in choice.custom, so resolveSkuRate sees them without any override
      const r = supplyDemandRow(sku, choice, { summary }, {}, plan?.bySku?.[e.sku] || null, e)
      return { ...e, ...r, best: r.target }
    })
    if (k === 'demand') out[k].sort((a, b) => (b.gapRs || 0) - (a.gapRs || 0))
  }
  return out
}

// Small label for tab headers: what the page is planning at (null at the default).
export const planningNote = choice => (isDefault(choice) ? null : planningLabel(choice))
export { bestWindowOf }
