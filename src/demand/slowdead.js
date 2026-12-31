// Slow & dead stock roll-up. The generator supplies sku.slowDead ('Slow'|'Dead'|null) using the SAME rules as Inventory Health
// (dead = stock, no sale in 90 days, not a new launch; slow = Health's 'Excess' DOI band): nothing is redefined here, we only roll up.
import { clearancePrice } from './variants.js'
import { RULES } from './rules.js'

// Product level = sub-category, never the item-master name.
export const subName = s => s.subCategory || String(s.product || '').split('::').pop() || s.name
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
      sku: s.sku, product: s.product, name: subName(s), category: s.category, size: s.size ?? null, colour: s.colour ?? null,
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

// Per-variant note inside one product, relative to that product's OWN variants (no absolute rule invented here).
// cover = stock / normal daily rate; productCover = all stock / all rate of the product.
//   high stock . low sale -> clear   : cover >= 1.5x the product cover (or stock with no sale)
//   low stock . high sale -> restock : cover <= 0.5x the product cover and under 30 days
//   otherwise                        : balanced
export const VARIANT_NOTE = { highRel: 1.5, lowRel: 0.5, lowDays: 30 }
export function variantNote(s, siblings, cfg = VARIANT_NOTE) {
  const stock = Math.max(0, s.stock || 0), rate = s.rates?.normal || 0
  const list = siblings?.length ? siblings : [s]
  const tStock = list.reduce((a, x) => a + Math.max(0, x.stock || 0), 0), tRate = list.reduce((a, x) => a + (x.rates?.normal || 0), 0)
  if (stock > 0 && rate <= 0) return { code: 'clear', text: 'high stock \u00b7 no sale \u2192 clear' }
  if (stock <= 0) return rate > 0 ? { code: 'restock', text: 'out of stock \u00b7 still sells \u2192 restock' } : { code: 'none', text: 'no stock' }
  if (list.length < 2 || tRate <= 0) return { code: 'balanced', text: 'balanced' }
  const cover = stock / rate, rel = cover / (tStock / tRate)
  if (rel >= cfg.highRel) return { code: 'clear', text: 'high stock \u00b7 low sale \u2192 clear' }
  if (rel <= cfg.lowRel && cover < cfg.lowDays) return { code: 'restock', text: 'low stock \u00b7 high sale \u2192 restock' }
  return { code: 'balanced', text: 'balanced' }
}
// All sellable variants of one product (stock or sale), each with its note. skus = payload skus of that product.
export function productVariantRows(skus) {
  const live = (skus || []).filter(s => !s.notForSale && ((s.stock || 0) > 0 || (s.rates?.normal || 0) > 0))
  return live.map(s => ({ ...s, note: variantNote(s, live) }))
}
