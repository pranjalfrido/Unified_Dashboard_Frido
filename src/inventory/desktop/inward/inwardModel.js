// Inventory → Inward (new desktop layout): browser-side derivation from the response the page already loads (/api/inward + Health's 7-day feed).
// Nothing here changes a number: it only re-uses fields (vendors, skus, sourceMix, vendorMaster, masterSkus) and adds shares, ratios and ages.
import { normKey, dayDiff, addDays } from '../../inwardUtils.js'

// Green source palette (desktop only): the same four colours as the mockup.
export const IW_SOURCE_COLORS = { Domestic: '#1f5a3d', Inhouse: '#5e9a78', Import: '#2f7a55', Unmapped: '#c9826f' }

// "M-Fab Pvt Ltd" → "M-Fab", "Super Knit Industries" → "Super Knit". The full name stays in the cell's title.
const SUFFIX = /\s+(pvt\.?\s*ltd\.?|private\s+limited|limited|ltd\.?|industries|llp|inc\.?)\s*$/i
export function shortVendor(name) {
  let s = String(name || '').trim()
  for (let i = 0; i < 2; i++) s = s.replace(SUFFIX, '').trim()
  return s || String(name || '')
}

// Days between an ISO date and "today" (ISO). null when either is missing.
export function ageDays(iso, today) {
  if (!iso || !today) return null
  return dayDiff(String(iso).slice(0, 10), today)
}
export function agoText(iso, today) {
  const n = ageDays(iso, today)
  if (n == null) return ''
  return n <= 0 ? 'today' : `${n}d ago`
}

// Today in IST as YYYY-MM-DD (the data's own calendar), from a Date.
export function istToday(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  return p
}

// Vendors card: share of inward, units per GRN. Total row: GRNs / units summed as today, SKUs = the headline distinct count.
export function vendorRows(vendors, totalSkus) {
  const list = (vendors || []).map(v => ({ ...v, _key: v.vendor }))
  const total = list.reduce((a, r) => a + (r.units || 0), 0)
  const rows = list.map(r => ({ ...r, share: total > 0 ? r.units / total : null, unitsPerGrn: r.grns > 0 ? r.units / r.grns : null }))
  const grns = list.reduce((a, r) => a + (r.grns || 0), 0)
  return { rows, total: { _key: 'total', vendor: `Total · ${list.length}`, sourceType: '', grns, units: total, share: total > 0 ? 1 : null, skus: totalSkus ?? null, unitsPerGrn: grns > 0 ? total / grns : null, lastGrn: null } }
}

// Main vendor per SKU / sub-category: the vendor with the most lifetime units in the vendor master's SKU breakdown (browser-side, no new call).
// Falls back to the vendor of the SKU's last inward (product master) when the master has no breakdown for it.
export function mainVendorIndex(vendorMaster, masterSkus) {
  const bySku = new Map(), bySub = new Map()
  const put = (map, key, vendor, units) => { const cur = map.get(key); if (!cur || units > cur.units) map.set(key, { vendor, units }) }
  for (const v of vendorMaster || []) {
    for (const p of v.productsSupplied || []) {
      put(bySub, p.subCategory, v.vendor, p.units || 0)
      for (const s of p.skus || []) put(bySku, normKey(s.sku), v.vendor, s.units || 0)
    }
  }
  const lastVendor = new Map()
  for (const m of masterSkus || []) if (m.lastInwardVendors?.length) lastVendor.set(m.skuKey || normKey(m.sku), m.lastInwardVendors[0])
  return {
    sku: key => bySku.get(key)?.vendor || lastVendor.get(key) || null,
    sub: name => bySub.get(name)?.vendor || null,
  }
}

export function skuTableRows(skuRows, main, grnTotal) {
  const rows = skuRows.map(s => ({ ...s, _key: s.skuKey, mainVendor: main.sku(s.skuKey || normKey(s.sku)) }))
  return { rows, total: totalOf(rows, `Total · ${rows.length}`, grnTotal) }
}
export function subCatTableRows(subCatRows, main, grnTotal) {
  const rows = subCatRows.map(s => ({ ...s, _key: s.subCategory, mainVendor: main.sub(s.subCategory) }))
  return { rows, total: totalOf(rows, `Total · ${rows.length}`, grnTotal, true) }
}
// Units sum across rows. Stock / avg sale / DOI are snapshot figures and stay blank (as today). GRNs: the headline distinct count.
function totalOf(rows, label, grnTotal, isSub) {
  return {
    _key: 'total', sku: label, subCategory: isSub ? label : '',
    skuCount: isSub ? rows.reduce((a, r) => a + (r.skuCount || 0), 0) : null,
    grns: grnTotal ?? null, units: rows.reduce((a, r) => a + (r.units || 0), 0),
    stock: null, avgSale: null, doi: null, lastInward: null, mainVendor: null,
  }
}

// Reference lists. Vendor master: Status = Active when the vendor had a GRN in the last 30 days (counted from today).
export const ACTIVE_DAYS = 30
export function vendorMasterRows(vm, today) {
  return (vm || []).map(r => {
    const age = ageDays(r.lastGrn, today)
    return { ...r, _key: r.vendor, active: age != null && age <= ACTIVE_DAYS }
  })
}

// Daily series for the headline sparkline: inward units per day.
export function sparkValues(daily) { return (daily || []).map(d => d.total || 0) }

export { addDays }

// Sub-category roll-up of the SKU rows: exactly InwardPage's own (units / GRNs / stock / avg sale summed, DOI = floor(summed stock ÷ summed avg sale)).
export function rollupSubCats(skuRows) {
  const m = new Map()
  for (const s of skuRows) {
    const key = s.subCategory || 'Uncategorized'
    if (!m.has(key)) m.set(key, { subCategory: key, category: s.category, units: 0, grns: 0, stock: 0, avgSale: 0, hasStock: false, skuCount: 0, lastInward: null })
    const g = m.get(key)
    g.units += s.units; g.grns += s.grns; g.skuCount += 1
    if (s.stock != null) { g.stock += s.stock; g.hasStock = true }
    if (s.avgSale != null) g.avgSale += s.avgSale
    if (!g.lastInward || (s.lastInward && s.lastInward > g.lastInward)) g.lastInward = s.lastInward
  }
  return [...m.values()].map(g => ({
    ...g, _key: g.subCategory, sku: g.subCategory,
    stock: g.hasStock ? g.stock : null, avgSale: g.hasStock ? g.avgSale : null,
    doi: g.hasStock && g.avgSale > 0 ? Math.floor(g.stock / g.avgSale) : null,
  })).sort((a, b) => b.units - a.units)
}
