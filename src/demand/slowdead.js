// Slow & dead stock roll-up. The generator supplies sku.slowDead ('Slow'|'Dead'|null) using the SAME rules as Inventory Health
// (dead = stock, no sale in 90 days, not a new launch; slow = Health's 'Excess' DOI band): nothing is redefined here, we only roll up.
import { clearancePrice } from './variants.js'
import { RULES } from './rules.js'

const maxDate = (a, b) => (!a ? b : !b ? a : a > b ? a : b)

export function slowDeadRollup(skus, { cm1Floor = RULES.cm1Floor, targetDays = RULES.clearTargetDays, variantTriggered = null } = {}) {
  const totals = {
    dead: { units: 0, cost: 0, skus: 0, costMissing: 0 },
    slow: { units: 0, cost: 0, skus: 0, costMissing: 0 },
    notForSale: { units: 0, cost: 0, skus: 0, costMissing: 0 },
  }
  const rows = []
  const add = (t, units, cost) => { t.units += units; t.skus++; if (cost == null) t.costMissing++; else t.cost += cost }
  for (const s of skus || []) {
    const units = s.stock || 0
    if (units <= 0) continue
    const cost = s.unitCost != null ? units * s.unitCost : null
    if (s.notForSale) { add(totals.notForSale, units, cost); continue }
    if (s.slowDead !== 'Dead' && s.slowDead !== 'Slow') continue
    add(s.slowDead === 'Dead' ? totals.dead : totals.slow, units, cost)
    const handled = !!variantTriggered?.has?.(s.product)
    rows.push({
      sku: s.sku, product: s.product, name: s.name, category: s.category, size: s.size ?? null, colour: s.colour ?? null,
      kind: s.slowDead, units, cost, lastSale: s.lastSale ?? null, lastSaleDays: s.lastSaleDays ?? null, lastGrn: s.lastGrn ?? null, doi: s.doi ?? null,
      clearance: clearancePrice(s, { cm1Floor, targetDays }), priceNow: s.priceNow ?? s.asp ?? null, handledInVariantBalance: handled,
    })
  }
  const map = new Map()
  for (const r of rows) {
    let p = map.get(r.product)
    if (!p) { p = { key: r.product, name: r.name, category: r.category, units: 0, cost: 0, costMissing: 0, deadUnits: 0, slowUnits: 0, lastSale: null, lastGrn: null, rows: [] }; map.set(r.product, p) }
    p.units += r.units; if (r.cost == null) p.costMissing++; else p.cost += r.cost
    if (r.kind === 'Dead') p.deadUnits += r.units; else p.slowUnits += r.units
    p.lastSale = maxDate(p.lastSale, r.lastSale); p.lastGrn = maxDate(p.lastGrn, r.lastGrn)
    p.rows.push(r)
  }
  const products = [...map.values()].map(p => ({ ...p, kind: p.deadUnits >= p.slowUnits ? 'Dead' : 'Slow' })).sort((a, b) => b.cost - a.cost)
  rows.sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0))
  return { products, rows, totals }
}
