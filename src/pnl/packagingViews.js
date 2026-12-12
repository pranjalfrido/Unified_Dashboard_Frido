import * as XLSX from 'xlsx'
import { monthLabel } from './productCostViews.js'
import { total, unit, pctTxt, signedPct } from './productCostFmt.js'

// Product Cost → Packaging tab: figures for the laptop and phone views from the /api/product-cost packaging summary
// (api/_packagingTab.js). Display only — every number is the server's; here they are filtered, grouped and exported.
// Product rows never carry SKU-master product names: SKU code, sub-category, category only.

// Filters: packaging type, vendor (multi) and search. Materials match a vendor when it sold them in the period.
export function filterMaterials(materials, f = {}) {
  const q = (f.search || '').trim().toLowerCase()
  return materials.filter(m => (!f.type?.length || f.type.includes(m.type)) && (!f.vendor?.length || m.vendors.some(v => f.vendor.includes(v)))
    && (!q || `${m.sku} ${m.name || ''} ${m.type || ''} ${m.vendors.join(' ')}`.toLowerCase().includes(q)))
}
// Products whose BOM uses at least one of the packaging SKUs left by the filters (all products when no filter is on).
export function filterProducts(products, bomSets, keys, q = '') {
  const s = q.trim().toLowerCase()
  const keep = keys ? new Set(bomSets.map((set, i) => (set.some(([k]) => keys.has(k)) ? i : -1)).filter(i => i >= 0)) : null
  return products.filter(p => (!keep || keep.has(p.set)) && (!s || `${p.k} ${p.sub || ''} ${p.cat || ''}`.toLowerCase().includes(s)))
}
// Sub-category rows: sales-weighted packaging ₹ / unit and % of goods; SKUs with no sales count equally.
export function bySubcategory(products) {
  const by = new Map()
  for (const p of products) {
    const k = p.sub || '(no sub-category)'
    const e = by.get(k) || { k, sub: k, cat: p.cat, n: 0, u60: 0, rev60: 0, packW: 0, packWg: 0, goodsW: 0, packN: 0, flagged: 0, sets: new Set() }
    e.n += 1; e.u60 += p.u60; e.rev60 += p.rev60 || 0; e.sets.add(p.set)
    const w = p.u60 || 0
    // % of goods: packaging and goods weighted over the same SKUs (sold, with a goods rate). Before 12 Dec packaging was
    // weighted over every sold SKU and goods only over those with a rate, which inflated mixed sub-categories (561% → 90.9%).
    if (w) { e.packW += p.pack * w; if (p.goods > 0) { e.goodsW += p.goods * w; e.packWg += p.pack * w } } else e.packN += p.pack
    if (p.share != null && p.share > 0.3) e.flagged += 1
    by.set(k, e)
  }
  return [...by.values()].map(e => {
    const pack = e.u60 ? e.packW / e.u60 : e.n ? e.packN / e.n : null
    return { k: e.k, sub: e.sub, cat: e.cat, n: e.n, u60: e.u60, rev60: e.rev60, pack, share: e.goodsW ? e.packWg / e.goodsW : null, flagged: e.flagged, sets: e.sets.size, set: e.sets.size === 1 ? [...e.sets][0] : null }
  }).sort((a, b) => b.u60 - a.u60 || a.sub.localeCompare(b.sub))
}
// One BOM set as text ("FR-X ×1 @ ₹3.50 · …"), costed with the materials' current rate (the end month's packaging cost).
// "4 items" for a sub-category whose SKUs share one BOM (open the row for the lines), else "N different BOMs".
export const compText = (r, bomSets) => (r.set != null ? `${(bomSets?.[r.set]?.length ?? 0).toLocaleString('en-IN')} item${bomSets?.[r.set]?.length === 1 ? '' : 's'}` : `${r.sets} different BOMs`)
// Vendor names grouped on this tab (suffix / spacing / case): the spellings as booked, for hover / tap.
export const bookedAs = r => (r.names?.length > 1 ? `Booked as: ${r.names.join(' · ')}` : undefined)
export function componentsText(set, matBy) {
  return (set || []).map(([k, q]) => { const m = matBy.get(k); return `${m?.sku || k} ×${q}${m?.rate != null ? ` @ ${unit(m.rate)}` : ' (no cost)'}` }).join(' · ')
}
export const moversOf = (materials, n = 8) => {
  const moved = materials.filter(m => m.chg != null && Math.abs(m.chg) > 0.0005)
  return { up: [...moved].filter(m => m.chg > 0).sort((a, b) => b.chg - a.chg).slice(0, n), down: [...moved].filter(m => m.chg < 0).sort((a, b) => a.chg - b.chg).slice(0, n), n: moved.length }
}

// Every packaging SKU whose rate moved vs the previous month, with "₹ impact / month" = rate change × units used a month
// (BOM qty × units sold in the last 60 days ÷ 2). Phone Rate movement list; sorted by the impact, biggest first.
export const movesWithImpact = materials => materials.filter(m => m.chg != null && Math.abs(m.chg) > 0.0005)
  .map(m => ({ ...m, impact: m.rate != null && m.prevRate != null && m.useMonth ? Math.round((m.rate - m.prevRate) * m.useMonth) : 0 }))
  .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact) || Math.abs(b.chg) - Math.abs(a.chg))
// Bought vs used, one word per row (phone chips): bought 0 → Not bought, used 0 → Not used, else Over- / Under-bought.
export const buGroup = r => (!(r.bought > 0) ? 'Not bought' : !(r.used > 0) ? 'Not used' : r.diff >= 0 ? 'Over-bought' : 'Under-bought')
export const BU_GROUPS = ['Over-bought', 'Under-bought', 'Not used', 'Not bought']
// Short quantity for phone lines: 1.2 L (lakh), 12,400, 85.
export const qtyShort = v => (v == null ? '—' : Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)} L` : Math.round(v).toLocaleString('en-IN'))

// KPI tiles (laptop KpiTiles shape; the phone shows the same five as 2-column tiles with short wording that fits 360 px).
export function packagingTiles(d, { phone = false } = {}) {
  const k = d.kpis, range = `${monthLabel(d.startMonth)} – ${monthLabel(d.endMonth)}`
  if (phone) {
    const short = `${monthLabel(d.startMonth).split(' ')[0]}–${monthLabel(d.endMonth).split(' ')[0]}`
    return [
      { key: 'spend', label: 'Spend', value: total(k.spend), sub: short },
      { key: 'perUnit', label: 'Per unit sold', value: unit(k.perUnit), sub: 'last 60 days' },
      { key: 'ofGoods', label: '% of goods', value: pctTxt(k.ofGoods), sub: 'sales-weighted' },
      { key: 'skusBought', label: 'SKUs bought', value: k.skusBought.toLocaleString('en-IN'), sub: short },
      { key: 'master', label: 'Master-priced', value: total(k.masterUsage60), sub: `${k.masterOnlySkus} SKUs · 60 days` },
      // Sixth tile so the phone grid is 2 × 3 (no lone tile): packaging SKUs whose rate moved vs the previous month.
      { key: 'moved', label: 'Rate moved', value: `${moversOf(d.materials || []).n.toLocaleString('en-IN')} SKUs`, sub: `${monthLabel(d.endMonth).split(' ')[0]} vs ${monthLabel(prevOf(d.endMonth)).split(' ')[0]}` },
    ]
  }
  return [
    { key: 'spend', label: 'Packaging spend', value: total(k.spend), sub: `${range} · ${(k.ledgerLines - k.leftOutLines).toLocaleString('en-IN')} lines`, title: `Every packaging-ledger purchase in the period (₹${Math.round(k.ledgerTotal).toLocaleString('en-IN')}) less ${k.leftOutLines} line(s) the rules leave out (₹${Math.round(k.leftOutValue).toLocaleString('en-IN')}). Not mapped to a packaging SKU: ${total(k.spendUnmapped)}.` },
    { key: 'perUnit', label: 'Packaging / unit sold', value: unit(k.perUnit), sub: `last 60 days · ${pctTxt(k.unitsSold ? k.unitsWithBom / k.unitsSold : null, 0)} of units have a BOM`, title: `Packaging ₹ per unit (${monthLabel(d.endMonth)} rates), weighted by units sold in the last 60 days, SKUs with a packaging BOM.` },
    { key: 'ofGoods', label: 'Packaging % of goods', value: pctTxt(k.ofGoods), sub: 'sales-weighted · SKUs with a goods rate', title: 'Σ packaging ₹ × units ÷ Σ goods rate × units (last 60 days), SKUs with both a BOM and a goods rate (Overall).' },
    { key: 'skusBought', label: 'Packaging SKUs bought', value: k.skusBought.toLocaleString('en-IN'), sub: range },
    { key: 'master', label: 'Priced from master only', value: total(k.masterUsage60), sub: `${k.masterOnlySkus} packaging SKUs · 60-day use`, title: 'Packaging lines with no Tally purchase, priced from the Packaging SKU Master: ₹ cost × BOM qty × units sold in the last 60 days.' },
  ]
}

// Excel: one sheet per section, each as currently filtered.
export function packagingWorkbook({ d, materials, products, subRows, view, boughtUsed, vendors, multiVendor, matBy }) {
  const prev = monthLabel(prevOf(d.endMonth)), end = monthLabel(d.endMonth)
  const wb = XLSX.utils.book_new()
  const add = (name, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No rows for the current filters' }]), name)
  const k = d.kpis
  add('KPIs', [
    { KPI: 'Packaging spend ₹', Value: k.spend, Note: `${monthLabel(d.startMonth)} – ${end}; ledger ${k.ledgerTotal} less left out ${k.leftOutValue}` },
    { KPI: 'Packaging ₹ per unit sold', Value: k.perUnit, Note: '60-day units, SKUs with a BOM' },
    { KPI: 'Packaging % of goods', Value: k.ofGoods, Note: 'sales-weighted' },
    { KPI: 'Packaging SKUs bought', Value: k.skusBought, Note: '' },
    { KPI: 'Priced from master only ₹ (60-day use)', Value: k.masterUsage60, Note: `${k.masterOnlySkus} packaging SKUs` },
  ])
  add('Materials', materials.map(m => ({ 'Packaging SKU': m.sku, Type: m.type, Name: m.name, 'Qty bought': m.qty, 'Value bought ₹': m.value, [`Rate ${end}`]: m.rate, [`Rate ${prev}`]: m.prevRate, 'Change %': m.chg, Vendors: m.vendors.join(', '), 'Last bought': m.lastBought, 'Rate source': srcLabel(m.src), 'Used in products': m.usedIn, 'In master': m.inMaster ? 'Yes' : 'No' })))
  add('Rate movement', materials.filter(m => m.chg != null && Math.abs(m.chg) > 0.0005).sort((a, b) => b.chg - a.chg).map(m => ({ 'Packaging SKU': m.sku, Name: m.name, [`Rate ${prev}`]: m.prevRate, [`Rate ${end}`]: m.rate, 'Change %': m.chg })))
  add(view === 'sub' ? 'Cost by sub-category' : 'Cost by SKU', view === 'sub'
    ? subRows.map(s => ({ Category: s.cat, 'Sub-category': s.sub, SKUs: s.n, 'Packaging ₹ / unit': s.pack, 'Packaging % of goods': s.share, 'Units sold 60d': s.u60, 'SKUs > 30%': s.flagged, Components: s.set != null ? componentsText(d.bomSets[s.set], matBy) : `${s.sets} different BOMs` }))
    : products.map(p => ({ SKU: p.k, Category: p.cat, 'Sub-category': p.sub, 'Packaging ₹ / unit': p.pack, 'Goods rate ₹': p.goods, 'Packaging % of goods': p.share, 'Units sold 60d': p.u60, 'Over 30%': p.share > 0.3 ? 'Yes' : '', Components: componentsText(d.bomSets[p.set], matBy) })))
  add('Bought vs used', boughtUsed.map(x => ({ 'Packaging SKU': x.sku, Type: x.type, Name: x.name, 'Used (BOM × units sold)': x.used, 'Bought': x.bought, Difference: x.diff, 'Difference %': x.pct, Window: d.window ? `${d.window.from} to ${d.window.to}` : '' })))
  add('Vendor spend', vendors.map(v => ({ Vendor: v.vendor, 'Value ₹': v.value, Share: v.share, Lines: v.lines, 'Packaging SKUs': v.skus, 'Booked as': (v.names || [v.vendor]).join(' · ') })))
  add('Same item 2+ vendors', multiVendor.flatMap(x => x.vendors.map(v => ({ 'Packaging SKU': x.sku, Name: x.name, Vendor: v.vendor, Qty: v.qty, 'Rate ₹': v.rate, 'Value ₹': v.value, 'Max ÷ min rate − 1': x.gap, 'Paid above the lowest rate ₹': x.extra }))))
  return wb
}
export const srcLabel = s => ({ ledger: 'Ledger', master: 'Master', override: 'Override', missing: 'Missing' }[s] || s || '—')
export const prevOf = ym => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 2, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}` }
export const chgTxt = v => (v == null ? '—' : `${v > 0 ? '▲' : v < 0 ? '▼' : ''}${signedPct(Math.abs(v)).replace('+', '')}`)
