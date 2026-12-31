// r11: admin-only "Check" chips (summary.flags) + draft PO / not-in-stock-table helpers. Pure functions, no cost/margin wording.
const nf = v => (v == null || !Number.isFinite(Number(v)) ? '–' : Math.round(Number(v) * 10) / 10).toString()
const n0 = v => Math.round(Number(v) || 0).toLocaleString('en-IN')

// Map sku -> flag entry. Cached per flags list object.
const cache = new WeakMap()
export function flagMap(summary) {
  const list = summary?.flags?.list
  if (!Array.isArray(list)) return new Map()
  if (cache.has(list)) return cache.get(list)
  const m = new Map(list.map(x => [x.sku, x]))
  cache.set(list, m)
  return m
}

const kinds = f => (Array.isArray(f.f) ? f.f : [f.f]).filter(Boolean)
const normKind = k => (k === 'quantity' ? 'qty' : k)

// Reason text for one flagged SKU.
export function flagReason(f, summary) {
  if (!f) return ''
  const rule = summary?.flags?.rule || {}
  const ks = kinds(f).map(normKind)
  const out = []
  if (ks.includes('qty')) out.push(`Order qty ${n0(f.q)} is more than ${rule.qtyMult ?? 5}× the r7 value (${n0(f.q7)})`)
  if (ks.includes('rate')) out.push(`Forecast/now rate ${nf(f.now)} is more than ${rule.rateMult ?? 3}× Normal (${nf(f.normal)})`)
  return out.join('. ')
}

// Flagged entries for a list of SKU codes (rows or strings).
export function flagsFor(summary, skus) {
  const m = flagMap(summary)
  if (!m.size) return []
  return skus.map(s => m.get(typeof s === 'string' ? s : s?.sku)).filter(Boolean)
}

// Chip text + tooltip for a set of SKUs; null when none flagged or not admin.
export function checkChip(summary, skus, admin) {
  if (!admin) return null
  const fl = flagsFor(summary, skus)
  if (!fl.length) return null
  return { n: fl.length, text: fl.length > 1 ? `Check · ${fl.length}` : 'Check', title: fl.length === 1 ? flagReason(fl[0], summary) : fl.slice(0, 6).map(f => `${f.sku}: ${flagReason(f, summary)}`).join('\n') + (fl.length > 6 ? `\n+ ${fl.length - 6} more` : '') }
}

export const draftOf = (idx, rows) => rows.reduce((a, r) => a + (Number((idx instanceof Map ? idx.get(r.sku) : null)?.draftPo ?? r.draftPo) || 0), 0)
export const draftNote = n => `Draft PO ${n0(n)} units (not counted)`
export const NOT_IN_STOCK_TAG = 'Not in stock table'
export const notInStock = (idx, r) => !!((idx instanceof Map ? idx.get(r.sku) : null)?.notInStockTable ?? r.notInStockTable)

// r13: blocked stock (admins only)
export const BLOCKED_INFO = 'Blocked stock cannot be sold and is not counted in stock or cover'
