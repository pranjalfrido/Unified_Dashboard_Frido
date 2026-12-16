import * as XLSX from 'xlsx'
import { monthLabel } from './productCostViews.js'
import { total, unit, pctTxt, signedPct, fmtDate } from './productCostFmt.js'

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

// ── Windows (Suraj, 12 Dec; as Domestic): KPIs, the cost explorer and Rate movement = the END month vs the month
// before; Vendor savings / vendor list = the range (as Domestic's); Cost by product / Review = end month; Bought vs
// used = its own 60 days to the last ledger date. docs/product-cost/PACKAGING_TAB_REPORT.md maps each to Domestic.
const mon3 = m => monthLabel(m).split(' ')[0]
export const rangeShortOf = d => `${mon3(d.startMonth)}–${monthLabel(d.endMonth)}` // 'Apr–Nov 26'
export const rangeLabelOf = d => `${monthLabel(d.startMonth)} – ${monthLabel(d.endMonth)}`
export const prevMonthLabel = d => monthLabel(d.prevMonth || prevOf(d.endMonth))
// Months of the range with no packaging purchases, and a partial end month: said on the cards, never dropped.
export function coverOf(d) {
  const mc = d.monthCover || []
  const end = mc.find(c => c.m === d.endMonth)
  return { none: mc.filter(c => c.noData).map(c => c.m), endPartial: !!end?.partial && !end?.noData, endNoData: !!end?.noData, endLast: end?.lastDate || null,
    endIncomplete: end?.incomplete || null, incomplete: mc.filter(c => c.incomplete) }
}
// "May be incomplete": purchase lines < 70% of the 3 months before (server: packagingCoverage). Tile form.
export const incompleteShort = () => 'May be incomplete' // the cover note above the tiles gives the line counts
// " · partial" / " · may be incomplete" / " · no data" after a month's name (month picker).
export const monthTag = (d, m) => { const c = (d.monthCover || []).find(x => x.m === m) || {}; return c.noData ? ' · no data' : c.partial ? ' · partial' : c.incomplete ? ' · may be incomplete' : '' }
// Explorer footer: purchases of the explorer's month with no packaging SKU (in the Spend tile, not in the explorer rows).
export const unmappedOf = (d, m) => (d.spendByMonth || []).find(s => s.m === m)?.unmapped || 0
export const unmappedText = (d, m) => { const v = unmappedOf(d, m); return v > 0 ? `${total(v)} of packaging purchases not mapped to a packaging SKU` : null }
export const covOfMonth = (d, m) => (d.monthCover || []).find(c => c.m === m) || { partial: false, noData: false }
export function coverText(d) {
  const c = coverOf(d), parts = []
  if (c.endNoData) parts.push(`No packaging purchases in ${monthLabel(d.endMonth)}${c.endLast ? ` (ledger data to ${fmtDate(c.endLast)})` : ''}`)
  else if (c.endPartial) parts.push(`${monthLabel(d.endMonth)} is partial: packaging ledger data to ${fmtDate(c.endLast)}`)
  for (const x of c.incomplete) parts.push(`${monthLabel(x.m)} may be incomplete: ${x.incomplete.lines.toLocaleString('en-IN')} packaging purchase lines vs an average of ${x.incomplete.avg.toLocaleString('en-IN')} in the ${x.incomplete.months === 3 ? '3 months' : 'months'} before (under 70%), so its change vs the month before is not shown`)
  const other = c.none.filter(m => m !== d.endMonth)
  if (other.length) parts.push(`No packaging purchases in ${other.map(monthLabel).join(', ')}`)
  return parts.length ? parts.join(' · ') : null
}
const rel = (a, b) => (a == null || b == null || !(b > 0) ? null : a / b - 1)
const ptsTxt = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(1)} pts`
const toneOf = (v, invert = false) => (!v ? 'neutral' : (invert ? v > 0 : v < 0) ? 'bad' : 'good')

// KPI tiles (Domestic's KpiTiles shape): end month, ▲▼ vs the month before, sparkline over the range. A partial / empty end
// month shows no change and says so (as Domestic). raw: the change as a number (phone trend card).
export function packagingTiles(d, { onMoved } = {}) {
  const k = d.kpis, endS = mon3(d.endMonth), prevS = mon3(d.prevMonth || prevOf(d.endMonth))
  const c = coverOf(d), off = c.endPartial || c.endNoData
  const partial = c.endNoData ? 'No purchase data yet' : c.endPartial ? `Partial month · to ${fmtDate(c.endLast)}` : null
  // a month that may be incomplete: the tiles that count bookings (spend, SKUs bought, rate moved) show the flag, not ▲▼
  const inc = c.endIncomplete, flagged = partial || (inc ? incompleteShort(inc) : null)
  const s = d.series || [], sp = f => s.map(x => x[f])
  const spendC = off || inc ? null : rel(k.spend, k.spendPrev), unitC = off ? null : rel(k.perUnit, k.perUnitPrev)
  const goodsC = off || k.ofGoods == null || k.ofGoodsPrev == null ? null : k.ofGoods - k.ofGoodsPrev
  const skuC = off || inc || k.skusBoughtPrev == null ? null : k.skusBought - k.skusBoughtPrev
  const masterC = off ? null : rel(k.masterUsage60, k.masterPrev)
  const movedC = off || inc || k.movedPrev == null ? null : k.moved - k.movedPrev
  const num = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString('en-IN')}`
  return [
    { key: 'spend', label: `Packaging spend · ${endS}`, value: total(k.spend), delta: spendC == null ? null : signedPct(spendC), tone: 'neutral', spark: sp('spend'), sub: `${rangeShortOf(d)} ${total(k.range?.spend)}`, partial: flagged, raw: { kind: 'pct', v: spendC },
      title: `Packaging-ledger purchases in ${monthLabel(d.endMonth)} (₹${Math.round(k.ledgerTotal).toLocaleString('en-IN')}) less ${k.leftOutLines} line(s) the rules leave out (₹${Math.round(k.leftOutValue).toLocaleString('en-IN')}). Not mapped to a packaging SKU: ${total(k.spendUnmapped)}. ${prevS}: ${total(k.spendPrev)}.` },
    { key: 'perUnit', label: 'Packaging / unit sold', value: unit(k.perUnit), delta: unitC == null ? null : signedPct(unitC), tone: toneOf(unitC, true), spark: sp('perUnit'), sub: `${endS} rates, 60-day units`, raw: { kind: 'pct', v: unitC },
      title: `Packaging ₹ per unit at ${monthLabel(d.endMonth)} rates (vs the same units at ${prevS} rates), weighted by units sold in the last 60 days; SKUs with a packaging BOM (${pctTxt(k.unitsSold ? k.unitsWithBom / k.unitsSold : null, 0)} of units).` },
    { key: 'ofGoods', label: 'Packaging % of goods', value: pctTxt(k.ofGoods), delta: goodsC == null ? null : ptsTxt(goodsC), tone: toneOf(goodsC, true), spark: sp('ofGoods'), sub: 'Sales-weighted, 60 days', raw: { kind: 'pts', v: goodsC },
      title: `Σ packaging ₹ × units ÷ Σ goods rate × units (last 60 days), ${monthLabel(d.endMonth)} rates, Overall goods rate; ${prevS}: ${pctTxt(k.ofGoodsPrev)}.` },
    { key: 'skus', label: 'Packaging SKUs bought', value: k.skusBought.toLocaleString('en-IN'), delta: skuC == null ? null : num(skuC), tone: 'neutral', spark: sp('skus'), sub: `${rangeShortOf(d)}: ${(k.range?.skusBought ?? 0).toLocaleString('en-IN')} of ${(d.materials || []).length.toLocaleString('en-IN')}`, partial: inc ? flagged : null, raw: { kind: 'abs', v: skuC } },
    { key: 'master', label: 'Master-priced', value: total(k.masterUsage60), delta: masterC == null ? null : signedPct(masterC), tone: toneOf(masterC, true), spark: sp('master'), sub: `${k.masterOnlySkus} SKUs · 60-day use`, raw: { kind: 'pct', v: masterC },
      title: 'Packaging lines with no Tally purchase, priced from the Packaging SKU Master: ₹ cost × BOM qty × units sold in the last 60 days.' },
    { key: 'moved', label: `Rate moved · ${endS}`, value: `${(k.moved ?? 0).toLocaleString('en-IN')} SKUs`, delta: movedC == null ? null : num(movedC), tone: 'neutral', spark: sp('moved'), sub: `${endS} vs ${prevS}`, partial: inc ? flagged : null, raw: { kind: 'abs', v: movedC }, onClick: onMoved },
  ]
}

// ── Packaging cost explorer (Domestic's SkuTable pattern): quick chips, groups by packaging type ──
// f(m, month): materials of the explorer's month.
export const PKG_QUICK = [
  ['all', 'All', () => true],
  ['bought', 'Bought this month', m => m.qty > 0],
  ['jump', 'Rate up > 10%', m => m.chg != null && m.chg > 0.1],
  ['drop', 'Rate down > 10%', m => m.chg != null && m.chg < -0.1],
  ['master', 'Master-priced', m => m.src === 'master'],
  ['nobom', 'In no BOM', m => !m.usedIn],
  ['carried', 'Carried forward', (m, month) => m.src === 'ledger' && !!m.from && m.from < month],
  ['missing', 'No rate', m => m.src === 'missing'],
]
// One row per packaging type: value / qty bought, rate change weighted by use (60-day BOM × sold), use, vendors.
export function typeGroups(list) {
  const by = new Map()
  for (const m of list) { const k = m.type || 'No type'; if (!by.has(k)) by.set(k, []); by.get(k).push(m) }
  return [...by].map(([type, items]) => {
    let value = 0, qty = 0, use = 0, dn = 0, dd = 0, last = null
    const vend = new Set()
    for (const m of items) {
      value += m.value || 0; qty += m.qty || 0; use += m.use60 || 0
      if (m.rate != null && m.prevRate > 0) { const w = m.use60 || 0; dn += (m.rate - m.prevRate) * w; dd += m.prevRate * w }
      for (const v of m.vendorsM || []) vend.add(v)
      if (m.lastBought && (!last || m.lastBought > last)) last = m.lastBought
    }
    return { key: `type|${type}`, type, items, n: items.length, value, qty, use60: use, chg: dd > 0 ? dn / dd : null, vendors: vend.size, lastBought: last, usedIn: items.filter(m => m.usedIn).length }
  })
}
// Rate movement, type level: the type's rate change weighted by use (60-day BOM × sold; SKUs not used count by rate).
export function movementByType(materials) {
  const moved = materials.filter(m => m.chg != null && Math.abs(m.chg) > 0.0005)
  const g = typeGroups(moved).map(x => {
    let dn = 0, dd = 0
    for (const m of x.items) { const w = m.use60 || 0; if (w) { dn += (m.rate - m.prevRate) * w; dd += m.prevRate * w } }
    const chg = dd > 0 ? dn / dd : x.items.reduce((a, m) => a + m.chg, 0) / x.items.length
    return { ...x, chg, impact: Math.round(x.items.reduce((a, m) => a + (m.rate - m.prevRate) * (m.useMonth || 0), 0)) }
  })
  return { up: g.filter(x => x.chg > 0).sort((a, b) => b.chg - a.chg), down: g.filter(x => x.chg < 0).sort((a, b) => a.chg - b.chg) }
}

// Needs attention (end month): each line opens / filters the part of the page it is about.
export function pkgAttention(d, x, act) {
  const att = [], endS = monthLabel(d.endMonth), mats = d.materials || []
  const jumps = mats.filter(m => m.chg != null && m.chg > 0.1)
  if (jumps.length) { const t = [...jumps].sort((a, b) => (b.rate - b.prevRate) * (b.useMonth || 0) - (a.rate - a.prevRate) * (a.useMonth || 0))[0]; att.push({ key: 'jump', tone: 'red', text: `${jumps.length} packaging SKUs: rate up more than 10%`, sub: `Top: ${t.sku} ${unit(t.prevRate)} → ${unit(t.rate)} · ${endS} vs ${prevMonthLabel(d)}`, value: jumps.length.toLocaleString('en-IN'), onClick: () => act.chip('jump') }) }
  const end = (d.spendByMonth || []).find(s => s.m === d.endMonth)
  const noBomMats = mats.filter(m => !m.usedIn && m.value > 0).sort((a, b) => b.value - a.value)
  if (end?.noBom > 0) att.push({ key: 'nobomBuy', tone: 'amber', text: 'Bought, but in no packaging BOM', sub: `${noBomMats.length} SKUs · e.g. ${noBomMats[0]?.name || noBomMats[0]?.sku || '—'} · ${endS}`, value: total(end.noBom), onClick: () => act.chip('nobom') })
  if (x.vendorCheck?.length) { const t = x.vendorCheck[0]; att.push({ key: 'vcheck', tone: 'amber', text: `${x.vendorCheck.length} vendor rates to check: likely a different item or unit`, sub: `Not in Vendor savings · top: ${t.sku} ${unit(t.vendors[0].rate)} vs ${unit(t.vendors.at(-1).rate)} · ${rangeShortOf(d)}`, value: total(x.vendorCheck.reduce((a, m) => a + (m.savingRaw || 0), 0)), onClick: act.vcheck }) }
  const over = (d.boughtUsed || []).filter(r => r.used > 0 && r.pct != null && r.pct > 0.2)
  if (over.length) att.push({ key: 'over', tone: 'amber', text: `${over.length} packaging SKUs over-bought (> 20% above use)`, sub: `Top: ${over[0].sku} · ${d.window ? `${fmtDate(d.window.from)} – ${fmtDate(d.window.to)}` : ''}`, value: over.length.toLocaleString('en-IN'), onClick: () => act.bu('Over-bought') })
  if (d.kpis.masterOnlySkus) att.push({ key: 'master', tone: 'amber', text: `${d.kpis.masterOnlySkus} packaging SKUs priced from the master only`, sub: 'No Tally purchase · ₹ = 60-day use', value: total(d.kpis.masterUsage60), onClick: () => act.chip('master') })
  if (d.coverage?.noBomUnits) att.push({ key: 'nobomSold', text: `${d.coverage.noBomUnits.toLocaleString('en-IN')} units sold with no packaging BOM`, sub: `${pctTxt(d.coverage.revenue ? d.coverage.noBomRev / d.coverage.revenue : null)} of sales · not in "Used"`, value: total(d.coverage.noBomRev), onClick: act.noBom })
  return att
}

// Excel: one sheet per section, each as currently filtered; row 1 of each sheet says its window.
export function packagingWorkbook({ d, materials, month, products, subRows, view, boughtUsed, vendors, multiVendor, vendorCheck = [], matBy }) {
  const em = month || d.endMonth, prev = monthLabel(prevOf(em)), end = monthLabel(em), rs = rangeLabelOf(d), k = d.kpis
  const kEnd = monthLabel(d.endMonth), kPrev = prevMonthLabel(d)
  const wb = XLSX.utils.book_new()
  const add = (name, head, rows) => {
    const ws = XLSX.utils.aoa_to_sheet([[head], [coverText(d) || '']])
    XLSX.utils.sheet_add_json(ws, rows.length ? rows : [{ Note: 'No rows for the current filters' }], { origin: 'A4' })
    XLSX.utils.book_append_sheet(wb, ws, name)
  }
  add('KPIs', `Window: ${kEnd}, change vs ${kPrev} (as Domestic). Per unit / % of goods / master-priced = ${kEnd} rates × units sold in the last 60 days. Monthly columns = each month of ${rs} on the same basis.`, [
    ['Packaging spend ₹', 'spend', k.spend, k.spendPrev, rel(k.spend, k.spendPrev)],
    ['Packaging ₹ per unit sold', 'perUnit', k.perUnit, k.perUnitPrev, rel(k.perUnit, k.perUnitPrev)],
    ['Packaging % of goods', 'ofGoods', k.ofGoods, k.ofGoodsPrev, k.ofGoods != null && k.ofGoodsPrev != null ? k.ofGoods - k.ofGoodsPrev : null],
    ['Packaging SKUs bought', 'skus', k.skusBought, k.skusBoughtPrev, k.skusBoughtPrev != null ? k.skusBought - k.skusBoughtPrev : null],
    ['Master-priced ₹ (60-day use)', 'master', k.masterUsage60, k.masterPrev, rel(k.masterUsage60, k.masterPrev)],
    ['Packaging SKUs whose rate moved', 'moved', k.moved, k.movedPrev, k.movedPrev != null ? k.moved - k.movedPrev : null],
  ].map(([KPI, f, a, b, c]) => ({ KPI, [kEnd]: a, [kPrev]: b, Change: c, ...Object.fromEntries((d.series || []).map(x => [monthLabel(x.m), x[f]])) })))
  add('Cost explorer', `Window: ${end} (the explorer's month): value / qty bought in ${end}; rate = ${end} vs ${prev}; used = BOM qty × units sold in the last 60 days; range columns = ${rs} total.`, materials.map(m => ({ Type: m.type, 'Packaging SKU': m.sku, Name: m.name, [`Qty bought ${end}`]: m.qty, [`Value bought ₹ ${end}`]: m.value, [`Rate ${end}`]: m.rate, [`Rate ${prev}`]: m.prevRate, 'Change %': m.chg, 'Rate source': srcLabel(m.src), 'Used in products': m.usedIn, 'Used 60d (BOM × sold)': m.use60, [`Vendors ${end}`]: (m.vendorsM || []).join(', '), 'Last bought': m.lastBought, [`Qty bought ${rs}`]: m.rangeQty, [`Value bought ₹ ${rs}`]: m.rangeValue, 'In master': m.inMaster ? 'Yes' : 'No' })))
  add('Rate movement', `Window: ${end} vs ${prev}.`, materials.filter(m => m.chg != null && Math.abs(m.chg) > 0.0005).sort((a, b) => b.chg - a.chg).map(m => ({ Type: m.type, 'Packaging SKU': m.sku, Name: m.name, [`Rate ${prev}`]: m.prevRate, [`Rate ${end}`]: m.rate, 'Change %': m.chg, '₹ impact / month': m.rate != null && m.prevRate != null ? Math.round((m.rate - m.prevRate) * (m.useMonth || 0)) : null })))
  add('Vendor savings', `Window: ${rs} (as Domestic's Vendor savings). Same packaging SKU from 2+ vendors; saving / month = Σ (rate − lowest rate) × qty ÷ ${d.range.length} months. Only like-for-like items: highest rate ≤ 2× lowest and the cheapest vendor ≥ 10% of the qty (others: sheet "Vendor rate check").`, multiVendor.flatMap(x => x.vendors.map(v => ({ Type: x.type, 'Packaging SKU': x.sku, Name: x.name, Vendor: v.vendor, Qty: v.qty, 'Rate ₹': v.rate, 'Value ₹': v.value, 'Above lowest %': v.gapPct, Cheapest: v.gapPct ? '' : 'Yes', 'Paid above the lowest rate ₹ (range)': x.extra, 'Saving ₹ / month at the lowest rate': x.saving }))))
  add('Vendor rate check', `Window: ${rs}. Same packaging SKU from 2+ vendors but not like-for-like (rates more than 2× apart): likely a different item or unit. Not in the Vendor savings total. (Items within 2× whose cheapest vendor bought under 10% of the qty are left out of the saving and not listed here.)`, vendorCheck.flatMap(x => x.vendors.map(v => ({ Type: x.type, 'Packaging SKU': x.sku, Name: x.name, Why: checkWhyText(x), Vendor: v.vendor, Qty: v.qty, 'Share of qty': x.vendors.reduce((a, y) => a + y.qty, 0) ? v.qty / x.vendors.reduce((a, y) => a + y.qty, 0) : null, 'Rate ₹': v.rate, 'Value ₹': v.value, 'Saving ₹ / month if counted': x.savingRaw }))))
  add('Vendor spend', `Window: ${rs}. Every packaging purchase line not left out; names differing only by suffix / spacing shown as one.`, vendors.map(v => ({ Vendor: v.vendor, 'Value ₹': v.value, Share: v.share, Lines: v.lines, 'Packaging SKUs': v.skus, 'Last bought': v.lastBought, 'Booked as': (v.names || [v.vendor]).join(' · ') })))
  add(view === 'sub' ? 'Cost by sub-category' : 'Cost by SKU', `Window: packaging ₹ / unit at ${kEnd} rates (as Overall / Domestic / Import); units sold = last 60 days.`, view === 'sub'
    ? subRows.map(s => ({ Category: s.cat, 'Sub-category': s.sub, SKUs: s.n, 'Packaging ₹ / unit': s.pack, 'Packaging % of goods': s.share, 'Units sold 60d': s.u60, 'SKUs > 30%': s.flagged, Components: s.set != null ? componentsText(d.bomSets[s.set], matBy) : `${s.sets} different BOMs` }))
    : products.map(p => ({ SKU: p.k, Category: p.cat, 'Sub-category': p.sub, 'Packaging ₹ / unit': p.pack, 'Goods rate ₹': p.goods, 'Packaging % of goods': p.share, 'Units sold 60d': p.u60, 'Over 30%': p.share > 0.3 ? 'Yes' : '', Components: componentsText(d.bomSets[p.set], matBy) })))
  add('Bought vs used', `Window: ${d.window ? `${d.window.from} to ${d.window.to} (${d.window.days} days to the last packaging-ledger date)` : 'no packaging purchases'}; same days for both sides.`, boughtUsed.map(x => ({ 'Packaging SKU': x.sku, Type: x.type, Name: x.name, 'Used (BOM × units sold)': x.used, 'Bought': x.bought, Difference: x.diff, 'Difference %': x.pct, Group: buGroup(x) })))
  return wb
}
// Why a multi-vendor item is in "Check" instead of the saving (server rule: highest rate ≤ 2× lowest, cheapest lot ≥ 10%).
export const checkWhyText = m => [m.check?.includes('ratio') ? `rates ${m.ratio == null ? '—' : m.ratio.toFixed(1)}× apart` : null, m.check?.includes('smallLot') ? `cheapest lot ${pctTxt(m.cheapShare)} of qty` : null].filter(Boolean).join(' · ')
export const srcLabel = s => ({ ledger: 'Ledger', master: 'Master', override: 'Override', missing: 'Missing' }[s] || s || '—')
export const prevOf = ym => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 2, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}` }
export const chgTxt = v => (v == null ? '—' : `${v > 0 ? '▲' : v < 0 ? '▼' : ''}${signedPct(Math.abs(v)).replace('+', '')}`)
