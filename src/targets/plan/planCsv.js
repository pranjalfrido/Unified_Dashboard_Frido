// CSV of the plan (channels, levers, products). Pure: returns the text; the page downloads it.
const q = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
const r0 = v => (v == null || !isFinite(v) ? '' : Math.round(v))
export function planCsv(plan) {
  const L = []
  const add = (...c) => L.push(c.map(q).join(','))
  add('Target plan', plan.label, plan.ym); add('Net target', r0(plan.proj.target)); add(plan.closed ? 'Actual net' : 'Projected net', r0(plan.proj.projected)); add('Gap', r0(plan.proj.gap)); add('Percent of target', plan.proj.pct == null ? '' : plan.proj.pct.toFixed(1)); L.push('')
  add('Channel', 'Target', plan.closed ? 'Final' : 'Projected', 'Percent', 'Gap'); for (const c of plan.channels) add(c.label, r0(c.target), r0(c.projected), c.pct == null ? '' : c.pct.toFixed(1), r0(c.gap)); L.push('')
  if (plan.levers.length || plan.otherValue > 0) { add('Lever', 'Owner', 'Net value'); for (const l of plan.levers) add(l.label, l.owner, r0(l.value)); if (plan.otherValue > 0) add("Other teams' levers", '', r0(plan.otherValue)); L.push('') }
  if (plan.products.length) { add('Product', 'SKU', 'Units/day now', 'Units/day last month', 'Net per month lost'); for (const p of plan.products) add(p.subCategory || p.category, p.sku, p.rateNow.toFixed(2), p.rateThen.toFixed(2), r0(p.value)) }
  return L.join('\n')
}
