// Slow & dead stock roll-up. The generator supplies sku.slowDead ('Slow'|'Dead'|null) using the SAME rules as Inventory Health
// (r9: dead = stock and no sale in 90 days, nothing else; slow = cover above 45 days, never Dead if it sold in the last 90 days): nothing is redefined here, we only roll up.
// Product row = sub-category: status, cover and last sale are all derived from the same variants (see productStatus / productCover below).
import { clearancePrice } from './variants.js'
import { RULES } from './rules.js'

// Product level = sub-category, never the item-master name.
export const subName = s => s.subCategory || String(s.product || '').split('::').pop() || s.name
const maxDate = (a, b) => (!a ? b : !b ? a : a > b ? a : b)
// Daily sales used for cover: payload rate30 (30-day sales per day, the rate the slow / dead class uses); older payloads: back out of doi (doi = floor(stock / rate30), or the stock count when nothing sold).
export const rate30Of = s => {
  if (s.rate30 != null) return s.rate30
  const stock = s.stock || 0
  if (!(stock > 0) || s.doi == null || !(s.doi > 0)) return 0
  if (Math.round(stock) === s.doi && !(s.lastSaleDays != null && s.lastSaleDays <= 30)) return 0
  return stock / (s.doi + 0.5)
}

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
      sku: s.sku, product: s.product, name: subName(s), skuName: s.name ?? null, category: s.category, size: s.size ?? null, colour: s.colour ?? null,
      kind: s.slowDead, units, cost, lastSale: s.lastSale ?? null, lastSaleDays: s.lastSaleDays ?? null, lastGrn: s.lastGrn ?? null, doi: s.doi ?? null, rate30: rate30Of(s),
      // r15: planning rate (the user's choice: Forecast / Now / Normal / Best window / Custom) -> days to clear. s.planRate is set by planningSummary(); without it the 30-day sales rate is used. Slow / Dead itself stays sales-based.
      rate: s.planRate != null ? s.planRate : rate30Of(s),
      clearance: clearancePrice(s, { cm1Floor, targetDays }), priceNow: s.priceNow ?? s.asp ?? null, handledInVariantBalance: handled,
    })
  }
  const map = new Map()
  // last sale of the WHOLE product (every variant, also the ones with no stock) so a product never shows Dead next to a recent sale
  const soldBy = new Map()
  for (const s of skus || []) {
    if (s.notForSale) continue
    const o = soldBy.get(s.product) || { lastSale: null, lastSaleDays: null }
    o.lastSale = maxDate(o.lastSale, s.lastSale ?? null)
    if (s.lastSaleDays != null) o.lastSaleDays = o.lastSaleDays == null ? s.lastSaleDays : Math.min(o.lastSaleDays, s.lastSaleDays)
    soldBy.set(s.product, o)
  }
  for (const r of rows) {
    let p = map.get(r.product)
    if (!p) { p = { key: r.product, name: r.name, category: r.category, units: 0, cost: 0, costMissing: 0, deadUnits: 0, slowUnits: 0, deadSkus: 0, slowSkus: 0, rate30: 0, rate: 0, lastSale: null, lastSaleDays: null, lastGrn: null, rows: [] }; map.set(r.product, p) }
    p.units += r.units; if (r.cost == null) p.costMissing++; else p.cost += r.cost
    if (r.kind === 'Dead') { p.deadUnits += r.units; p.deadSkus++ } else { p.slowUnits += r.units; p.slowSkus++ }
    p.rate30 += r.rate30 || 0
    p.rate += r.rate || 0
    p.lastGrn = maxDate(p.lastGrn, r.lastGrn)
    p.rows.push(r)
  }
  const products = [...map.values()].map(p => {
    const sold = soldBy.get(p.key) || {}
    const lastSale = sold.lastSale ?? null, lastSaleDays = sold.lastSaleDays ?? null
    // Product status: Dead only when every listed variant is Dead AND nothing in the product sold in the last 90 days; otherwise Slow.
    const kind = p.slowSkus === 0 && (lastSaleDays == null || lastSaleDays > 90) ? 'Dead' : 'Slow'
    // Product cover (days to clear) = listed stock / listed planning rate per day (the user's rate choice; 30-day sales when no plan is given); null = no rate.
    const coverDays = p.rate > 0 ? p.units / p.rate : null
    return { ...p, kind, lastSale, lastSaleDays, coverDays }
  }).sort((a, b) => b.cost - a.cost)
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
