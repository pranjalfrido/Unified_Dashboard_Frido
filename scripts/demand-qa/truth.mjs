// Node-side reference numbers for the QA products (same pure code the page runs, default controls, today's date).
import { rawSummary, WHO } from './lib.mjs'
import { trimSummary } from '../../src/demand/access.js'
import { defaultControls, planAll, toDateStr } from '../../src/demand/plan.js'
import { rollupProducts } from '../../src/demand/index.js'
import { withChoice, defaultChoice } from '../../src/demand/rateChoice.js'
const nextMonthOf = t => { const [y, m] = t.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}` }
export const PRODUCTS = ['ErgoLuxe Executive Chair', 'Anti-Slip Bath Mat', '3D Eye Mask', 'Active Knee Cap Support', 'Arch Comfort Slides']
export function truth(who = 'buyer', today = toDateStr(new Date())) {
  const s = trimSummary(rawSummary, WHO[who].acc)
  const controls = withChoice({ ...defaultControls(), marketing: { month: nextMonthOf(today), entries: {} } }, defaultChoice())
  const plan = planAll(s, controls, today)
  const prods = rollupProducts(plan, s)
  const out = {}
  for (const name of PRODUCTS) {
    const p = prods.find(x => x.name === name)
    if (!p) { out[name] = null; continue }
    out[name] = { key: p.key, status: p.status, source: p.source, orderUnits: p.rows.reduce((a, r) => a + (r.notForSale ? 0 : r.orderQty || 0), 0), stock: p.rows.reduce((a, r) => a + (r.stock || 0), 0), inbound: p.rows.reduce((a, r) => a + (r.openPo || 0), 0), gapLoss: p.gapLoss, skus: Object.fromEntries(p.rows.map(r => [r.sku, r.orderQty || 0])) }
  }
  return { out, totalUnits: plan.rows.reduce((a, r) => a + (r.notForSale ? 0 : r.orderQty || 0), 0), nProducts: prods.length }
}
if (process.argv[1] && process.argv[1].endsWith('truth.mjs')) { const t = truth(process.argv[2] || 'buyer'); console.log(JSON.stringify({ ...t, out: Object.fromEntries(Object.entries(t.out).map(([k, v]) => [k, v && { ...v, skus: Object.keys(v.skus).length }])) }, null, 1)) }
