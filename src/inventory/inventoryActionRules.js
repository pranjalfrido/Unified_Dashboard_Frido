// Inventory action cards: Health, Out-of-stock loss, Inward, Incoming and Sales & allocation. Pure functions (no React): data the page already loads in,
// an array of actions out (shape in src/actions/actionModel.js). Every threshold lives in ACTION_INVENTORY (config/metricTargets.js).
// ₹ rules: a ₹ figure is "sales value lost in a week" (avg sale x ASP x 7, or the OOS file's daily loss x 7). Stock value (₹ tied up) needs the cost
// sheet, which these pages do not load, so overstock cards quote units only. Docs: docs/actions/INVENTORY_RULES.md.
import { ACTION_INVENTORY as A, ACTION_RULES, isNonPushable } from '../config/metricTargets.js'
import { HEALTH_RULES, OOS_RULES, INV_COMMON, INWARD_INSIGHT_RULES as IW, SALES_INSIGHT_RULES as SR } from './inventoryInsightRules.js'
import { makeAction, dataCheck, exportButton, nameList, inrShort, skuLabel } from '../actions/actionModel.js'

const num = Number.isFinite
const n0 = v => (num(v) ? Math.round(v).toLocaleString('en-IN') : '–')
const pct0 = v => `${Math.round(v)}%`
const sum = (rows, f) => rows.reduce((s, r) => s + (f(r) || 0), 0)
const WEEK = ACTION_RULES.daysPerWeek
const navTo = sub => ({ page: 'inventory', sub })
const PERM = { health: 'inventory', sales: 'inventory:sales', inward: 'inventory:inward' }
const meets = v => v == null || v >= ACTION_RULES.minImpactInr // ₹ known and below the materiality floor = not shown

// stock status used on the Health feed
const LOW = new Set(A.reorderStatuses)

const spareAt = (loc, keepDays = A.transferKeepDays) => (loc.totalInvt || 0) - keepDays * (loc.avgSale || 0)
// The warehouse that could give this SKU stock: Excess status, at least transferMinExcess units, most spare units after keeping its own cover.
function donorOf(s, exceptLoc) {
  let best = null
  for (const l of s.locations || []) {
    if (l.location === exceptLoc || l.stockStatus !== 'Excess' || (l.totalInvt || 0) < A.transferMinExcess) continue
    const spare = spareAt(l)
    if (spare > 0 && (!best || spare > best.spare)) best = { location: l.location, units: l.totalInvt, spare: Math.round(spare) }
  }
  return best
}
// Product name + code for every SKU shown in a card ("Heel Protector · FR-TNP-SB1"); the stock feed carries the sub-category, the OOS file a name.
const lab = s => skuLabel(s.sku, s.name || s.subCategory)
const median = a => { const v = a.filter(x => num(x) && x > 0).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null }
// ASP per SKU for "₹ of sales a week at risk" (avg sale x ASP x 7): the SKU's own ASP from the OOS rows when loaded, else the median ASP of its
// sub-category in those rows; null (no ₹) when neither exists. Map(sku -> asp); `skus` = the stock feed rows to fill the fallback for.
export const aspMapOf = (oosRows, skus) => {
  const m = new Map(), bySub = {}
  for (const r of oosRows || []) if (num(r.asp) && r.asp > 0) { m.set(r.sku, r.asp); (bySub[r.subCategory] ||= []).push(r.asp) }
  const subAsp = {}; for (const k of Object.keys(bySub)) subAsp[k] = median(bySub[k])
  for (const s of skus || []) if (!m.has(s.sku) && subAsp[s.subCategory]) m.set(s.sku, subAsp[s.subCategory])
  return m
}
const biggestLoc = s => [...(s.locations || [])].sort((a, b) => (b.totalInvt || 0) - (a.totalInvt || 0))[0]

// ── Health ───────────────────────────────────────────────────────────────────────────────────────────────────────────

// H1: top sellers that are Out of Stock / Critical / Low -> reorder N units (or transfer), PO draft.
export function reorderTopSellers(skus, { asp = new Map() } = {}) {
  const top = [...(skus || [])].filter(s => num(s.avgSale) && s.avgSale > 0).sort((a, b) => b.avgSale - a.avgSale).slice(0, A.topSellers)
  const rows = top.filter(s => LOW.has(s.stockStatus)).map(s => {
    const need = Math.max(0, Math.round(num(s.inventoryShort) ? s.inventoryShort : A.targetDays * s.avgSale - (s.totalInvt || 0)))
    return { s, need, donor: donorOf(s) }
  }).filter(r => r.need >= A.reorderMinUnits).sort((a, b) => b.s.avgSale - a.s.avgSale)
  if (!rows.length) return { rows, action: null }
  const units = sum(rows, r => r.need)
  const counts = {}
  for (const r of rows) counts[r.s.stockStatus] = (counts[r.s.stockStatus] || 0) + 1
  const order = ['Out of Stock', 'Critical', 'Low']
  const breakdown = order.filter(k => counts[k]).map(k => `${counts[k]} ${k === 'Out of Stock' ? 'out of stock' : k}`).join(', ')
  const longLead = rows.filter(r => num(r.s.leadTime) && num(r.s.doi) && r.s.leadTime > r.s.doi)
  const biggest = [...rows].sort((a, b) => b.need - a.need)[0]
  const why = longLead.length
    ? `Together they are short ${n0(units)} units against ${A.targetDays} days of sale; ${longLead.length} have a lead time longer than the days of stock left (${nameList(longLead.slice(0, 2).map(r => `${lab(r.s)} ${r.s.leadTime}d lead, ${n0(r.s.doi)}d stock`), 2)}).`
    : `Together they are short ${n0(units)} units against ${A.targetDays} days of sale; ${lab(biggest.s)} alone is ${pct0(biggest.need / units * 100)} of it.`
  const tok = r => `${lab(r.s)} ${n0(r.need)}${r.donor ? ` (or transfer from ${r.donor.location})` : ''}`
  const withDonor = rows.filter(r => r.donor).length
  const weekly = rows.filter(r => asp.has(r.s.sku))
  const impact = weekly.length ? sum(weekly, r => r.s.avgSale * asp.get(r.s.sku) * WEEK) : null
  const bad = rows.some(r => r.s.stockStatus !== 'Low')
  const exportRows = () => rows.map(r => ({ SKU: r.s.sku, Product: lab(r.s), 'Sub-category': r.s.subCategory, Status: r.s.stockStatus, 'Avg sale / day': r.s.avgSale, 'Stock': r.s.totalInvt, DOI: r.s.doi, 'Lead time (days)': r.s.leadTime ?? '', 'Reorder units (before open POs / inbound)': r.need, 'Or transfer from': r.donor?.location || '', 'Extra units there': r.donor?.spare ?? '' }))
  return {
    rows,
    action: makeAction({
      id: 'inv-reorder', page: 'inventory', severity: bad ? 'bad' : 'warn', owner: 'Supply', perm: PERM.health, nav: navTo('health'),
      problem: `${rows.length} of your top ${A.topSellers} sellers are low on stock (${breakdown}).`,
      why,
      action: `Reorder ${n0(units)} units (before open POs / inbound), largest first: ${nameList(rows.map(tok), 3)}. Check open POs before ordering${withDonor ? `; ${withDonor} of them can be filled from an Excess warehouse` : ''}.`,
      impactInr: impact, impactKind: 'atRisk', impactPer: 'week', button: exportButton('Export PO draft', exportRows, 'reorder_top_sellers.csv'),
    }),
  }
}

// H2: a warehouse is Low / Critical / OOS on a SKU while another holds Excess of it -> transfer before buying.
export function transferBeforeBuy(skus, { skip = new Set(), asp = new Map() } = {}) {
  const rows = []
  for (const s of skus || []) {
    if (skip.has(s.sku)) continue
    for (const l of s.locations || []) {
      if (!LOW.has(l.stockStatus) || (l.avgSale || 0) < A.transferLocMinSale) continue
      const d = donorOf(s, l.location)
      if (!d) continue
      const need = Math.max(0, Math.round(A.targetDays * l.avgSale - (l.totalInvt || 0)))
      const qty = Math.min(need, d.spare)
      if (qty >= A.transferMinQty) rows.push({ sku: s.sku, subCategory: s.subCategory, label: lab(s), to: l.location, toStatus: l.stockStatus, toDoi: l.doi, toSale: l.avgSale, from: d.location, fromUnits: d.units, qty })
    }
  }
  rows.sort((a, b) => b.qty - a.qty)
  if (!rows.length) return null
  const skuCount = new Set(rows.map(r => r.sku)).size
  const pair = {}
  for (const r of rows) { const k = `${r.from} to ${r.to}`; pair[k] = (pair[k] || 0) + r.qty }
  const [topPair, topQty] = Object.entries(pair).sort((a, b) => b[1] - a[1])[0]
  const units = sum(rows, r => r.qty)
  const priced = rows.filter(r => asp.has(r.sku))
  const wk = priced.length ? sum(priced, r => r.toSale * asp.get(r.sku) * WEEK) : null
  return makeAction({
    id: 'inv-transfer', page: 'inventory', severity: 'warn', owner: 'Supply', perm: PERM.health, nav: navTo('health'),
    problem: `${n0(skuCount)} SKUs are short in one warehouse while another holds Excess stock of the same SKU.`,
    why: `The biggest move is ${topPair} (${n0(topQty)} units of ${n0(units)} in total).`,
    impactInr: wk, impactKind: 'atRisk', impactPer: 'week', // sales a week at risk in the short warehouses (their avg sale x the SKU's ASP x 7)
    action: `Transfer before buying: ${nameList(rows.map(r => `${r.label} ${r.from} to ${r.to} ${n0(r.qty)}`), 3)}.`,
    button: exportButton('Export transfer list', () => rows.map(r => ({ SKU: r.sku, Product: r.label, 'Sub-category': r.subCategory, From: r.from, 'Units there': r.fromUnits, To: r.to, 'To status': r.toStatus, 'To DOI': r.toDoi, 'To avg sale / day': r.toSale, 'Transfer units': r.qty })), 'transfer_before_buying.csv'),
  })
}

// Spare covers / spare parts / raw materials (isNonPushable) are left out of H3a and H3b: they are never offered for sale.
// H3a: Excess SKUs (and warehouses in Excess) -> offer / ads push, stop reordering. Dead-stock SKUs are left to H3b.
export function overstock(skus, locations, { deadSkus = new Set() } = {}) {
  const rows = (skus || []).filter(s => !isNonPushable(s) && s.stockStatus === 'Excess' && (s.totalInvt || 0) >= A.overstockMinUnits && !deadSkus.has(s.sku)).sort((a, b) => b.totalInvt - a.totalInvt)
  if (!rows.length) return null
  const units = sum(rows, r => r.totalInvt)
  const shown = (locations || []).filter(l => l.totalInvt > 0)
  const exLoc = shown.filter(l => l.stockStatus === 'Excess')
  const topCover = [...shown].filter(l => l.doi != null).sort((a, b) => b.doi - a.doi)[0]
  const whPart = exLoc.length >= HEALTH_RULES.excessWatchLocations && topCover ? ` ${exLoc.length} of ${shown.length} warehouses are in Excess; ${topCover.location} holds the most cover at ${n0(topCover.doi)} days.` : ''
  const named = rows.slice(0, A.overstockSkusNamed)
  const share = sum(named, r => r.totalInvt) / units * 100
  return makeAction({
    id: 'inv-overstock', page: 'inventory', severity: 'warn', owner: 'Category', perm: PERM.health, nav: navTo('health'),
    problem: `${n0(rows.length)} SKUs hold ${n0(units)} units of Excess stock (above ${A.transferKeepDays} days of cover).${whPart}`,
    why: `The top ${named.length} SKUs hold ${pct0(share)} of it; units are shown because the stock value needs the cost sheet, which this page does not load.`,
    action: `Run an offer or an ads push on ${nameList(named.map(r => `${lab(r)} (${n0(r.totalInvt)} units, ${n0(r.doi)} days)`), A.overstockSkusNamed)} and stop reordering them.`,
    button: exportButton('Export overstock list', () => rows.map(r => ({ SKU: r.sku, Product: lab(r), Category: r.category, 'Sub-category': r.subCategory, 'Total units': r.totalInvt, 'Avg sale / day': r.avgSale, DOI: r.doi, 'Largest Excess warehouse': biggestLoc(r)?.location || '' })), 'overstock_skus.csv'),
  })
}

// H3b: dead stock by sub-category (the page's own Dead stock list).
export function deadStock(deadAll) {
  const dead = (deadAll || []).filter(r => !isNonPushable(r)) // spare covers / raw materials are never offered for sale: not pushed, not counted
  const top = [...dead].sort((a, b) => (b.totalInvt || 0) - (a.totalInvt || 0)).slice(0, HEALTH_RULES.deadTopN)
  const units = sum(top, r => r.totalInvt)
  if (!top.length || units < INV_COMMON.minUnits) return null
  const all = sum(dead, r => r.totalInvt)
  const skuRows = (dead || []).flatMap(r => (r.skus || []).map(s => ({ ...s, subCategory: r.subCategory, category: r.category }))).filter(s => !isNonPushable(s)).sort((a, b) => (b.totalInvt || 0) - (a.totalInvt || 0))
  return makeAction({
    id: 'inv-dead', page: 'inventory', severity: 'warn', owner: 'Category', perm: PERM.health, nav: navTo('health'),
    problem: `Dead stock is led by ${top.map(r => r.subCategory).join(', ')}: ${n0(units)} units across the top ${top.length} sub-categories.`,
    why: `All dead sub-categories hold ${n0(all)} units; the largest SKU is ${skuRows[0] ? lab(skuRows[0]) : ''}${skuRows[0] ? ` at ${n0(skuRows[0].totalInvt)} units` : ''}.`,
    action: `Clear it with a liquidation offer or an ads push and stop reordering: ${nameList(skuRows.slice(0, A.namedSkus).map(s => `${lab(s)} (${n0(s.totalInvt)} units)`), A.namedSkus)}.`,
    button: exportButton('Export dead stock', () => skuRows.map(s => ({ SKU: s.sku, Product: lab(s), Category: s.category, 'Sub-category': s.subCategory, 'Total units': s.totalInvt, 'Avg sale / day': s.avgSale, DOI: s.doi })), 'dead_stock_skus.csv'),
  })
}

// H4: warehouse allocation outside the band, on a warehouse with real volume (CHN at 64 a day is noise).
export function allocationOffBand(locations) {
  const shown = (locations || []).filter(l => l.totalInvt > 0 && l.allocationPct != null && (l.avgSale || 0) >= A.allocMinAvgSale)
  const hi = shown.filter(l => l.allocationPct > HEALTH_RULES.allocHigh), lo = shown.filter(l => l.allocationPct < HEALTH_RULES.allocLow)
  if (!hi.length && !lo.length) return null
  const nm = arr => nameList(arr.map(l => `${l.location} (${pct0(l.allocationPct)})`), 4)
  const extra = l => Math.round(l.avgSale * (l.allocationPct - 100) / 100)
  const problem = [hi.length ? `${nm(hi)} ship${hi.length === 1 ? 's' : ''} more than the orders placed near ${hi.length === 1 ? 'it' : 'them'}` : '', lo.length ? `${nm(lo)} ship${lo.length === 1 ? 's' : ''} less than the orders placed near ${lo.length === 1 ? 'it' : 'them'}` : ''].filter(Boolean).join('; ')
  const big = [...hi].sort((a, b) => extra(b) - extra(a))[0]
  return makeAction({
    id: 'inv-alloc', page: 'inventory', severity: lo.length ? 'bad' : 'warn', owner: 'Supply', perm: PERM.health, nav: navTo('health'),
    problem: `${problem}. The healthy band is 90–110%.`,
    why: big ? `${big.location} ships about ${n0(extra(big))} units a day more than its own demand: that volume is served from far away.` : `${lo[0].location} ships about ${n0(Math.abs(extra(lo[0])))} units a day less than its demand: other warehouses cover it.`,
    action: `Move stock toward the regions served from far away${lo.length ? `, starting with ${nameList(lo.map(l => l.location), 3)}` : ''}; the Sales & allocation ship-from list names the SKUs.`,
    button: exportButton('Export warehouse allocation', () => shown.map(l => ({ Warehouse: l.location, Status: l.stockStatus, 'Total units': l.totalInvt, 'Avg sale / day': l.avgSale, 'Allocation %': Math.round(l.allocationPct), 'Extra units / day vs demand': extra(l), DOI: l.doi })), 'warehouse_allocation.csv'),
  })
}

// H7: lots of raw stock but little ready to ship.
export function rawNotReady(skus, { asp = new Map() } = {}) {
  const rows = (skus || []).filter(s => (s.rawInvt || 0) >= A.rawMinUnits && (s.rtdInvt || 0) < A.rawCoverDays * (s.avgSale || 0)).sort((a, b) => (b.rawInvt || 0) - (a.rawInvt || 0))
  if (!rows.length) return null
  const zero = rows.filter(s => (s.rtdInvt || 0) === 0 && (s.avgSale || 0) > 0)
  const raw = sum(rows, s => s.rawInvt), blocked = sum(rows, s => s.rawBlockedInvt)
  const zp = zero.filter(s => asp.has(s.sku)) // nothing ready to ship = sales at risk now
  const wk = zp.length ? sum(zp, s => s.avgSale * asp.get(s.sku) * WEEK) : null
  return makeAction({
    id: 'inv-raw', page: 'inventory', severity: zero.length ? 'bad' : 'warn', owner: 'Ops', perm: PERM.health, nav: navTo('health'), impactInr: wk, impactKind: 'atRisk', impactPer: 'week',
    problem: `${n0(rows.length)} SKUs hold ${n0(raw)} units of raw stock but have less than ${A.rawCoverDays} days of ready-to-ship stock${zero.length ? ` (${zero.length} have none ready)` : ''}.`,
    why: `${n0(blocked)} of the raw units are blocked; the rest is waiting to be packed.`,
    action: `Pack or release the raw stock for ${nameList([...(zero.length ? zero : rows)].sort((a, b) => (b.avgSale || 0) - (a.avgSale || 0)).slice(0, A.namedSkus).map(s => `${lab(s)} (raw ${n0(s.rawInvt)}, ready ${n0(s.rtdInvt)}, sells ${n0(s.avgSale)}/day)`), A.namedSkus)}.`,
    button: exportButton('Export raw not ready', () => rows.map(s => ({ SKU: s.sku, Product: lab(s), 'Sub-category': s.subCategory, Raw: s.rawInvt, Blocked: s.rawBlockedInvt, 'Ready to ship': s.rtdInvt, 'Avg sale / day': s.avgSale, 'Ready cover (days)': s.avgSale > 0 ? +(s.rtdInvt / s.avgSale).toFixed(1) : '' })), 'raw_not_ready_to_ship.csv'),
  })
}

// H8: lead time longer than the stock cover on a selling SKU that is out or critical, not already named by H1.
export function leadLongerThanCover(skus, { skip = new Set(), asp = new Map() } = {}) {
  const rows = (skus || []).filter(s => !skip.has(s.sku) && A.leadStatuses.includes(s.stockStatus) && (s.avgSale || 0) >= A.leadMinSale && num(s.leadTime) && num(s.doi) && s.leadTime > s.doi).sort((a, b) => b.avgSale - a.avgSale)
  if (!rows.length) return null
  const lts = rows.map(s => s.leadTime), dois = rows.map(s => s.doi)
  const weekly = rows.filter(s => asp.has(s.sku))
  return makeAction({
    id: 'inv-leadtime', page: 'inventory', severity: 'bad', owner: 'Supply', perm: PERM.health, nav: navTo('health'),
    problem: `${n0(rows.length)} selling SKUs will stay out of stock until a PO arrives: the lead time is longer than the stock left.`,
    why: `Lead times run ${Math.min(...lts)}–${Math.max(...lts)} days against ${Math.min(...dois)}–${Math.max(...dois)} days of stock.`,
    action: `Place the PO today for ${nameList(rows.map(s => `${lab(s)} (${s.leadTime}d lead, ${n0(s.doi)}d stock, ${n0(s.avgSale)}/day)`), A.namedSkus)}.`,
    impactInr: weekly.length ? sum(weekly, s => s.avgSale * asp.get(s.sku) * WEEK) : null, impactKind: 'atRisk', impactPer: 'week',
    button: exportButton('Export PO list', () => rows.map(s => ({ SKU: s.sku, Product: lab(s), 'Sub-category': s.subCategory, Status: s.stockStatus, 'Avg sale / day': s.avgSale, 'Stock': s.totalInvt, DOI: s.doi, 'Lead time (days)': s.leadTime, 'Product source': s.productSource || '' })), 'lead_time_longer_than_cover.csv'),
  })
}

// ── Out-of-stock loss ──────────────────────────────────────────────────────────────────────────────────────────────

// O1: the top SKUs by daily loss -> reorder first. Same figures as the Health "out of stock" sentence it replaces.
export function oosReorderFirst(rows) {
  const list = (rows || []).filter(r => (r.dailyLoss || 0) > 0)
  if (!list.length) return null
  const loss = sum(list, r => r.lossToDate), daily = sum(list, r => r.dailyLoss)
  const top = [...list].sort((a, b) => b.dailyLoss - a.dailyLoss).slice(0, A.oosTopN)
  const topDaily = sum(top, r => r.dailyLoss)
  if (!meets(topDaily * WEEK)) return null
  const cats = {}
  for (const r of top) cats[r.category] = (cats[r.category] || 0) + r.dailyLoss
  const [cat, catV] = Object.entries(cats).sort((a, b) => b[1] - a[1])[0]
  const money = v => inrShort(v).replace(' ', '\u00a0')
  return makeAction({
    id: 'inv-oos-reorder', page: 'inventory', severity: 'bad', owner: 'Supply', perm: PERM.health, nav: navTo('health'),
    problem: `${n0(list.length)} selling SKUs are out of stock.`,
    why: `${money(loss)} of sales lost so far and ${money(daily)} each day. The ${top.length} biggest SKUs carry ${pct0(topDaily / daily * 100)} of the daily loss; ${cat} is ${pct0(catV / topDaily * 100)} of those ${top.length}.`,
    action: `Reorder these first, in this order: ${nameList(top.map(r => `${lab(r)} (${money(r.dailyLoss)} a day)`), 3)}.`,
    impactInr: topDaily * WEEK, impactKind: 'loss', impactPer: 'week', // daily loss x 7: the stock-out keeps costing this each week
    button: exportButton('Export reorder-first list', () => top.map((r, i) => ({ Priority: i + 1, SKU: r.sku, Product: lab(r), Name: r.name || '', Category: r.category, 'Sub-category': r.subCategory, 'Days out of stock': r.daysOos, 'Avg daily sale': r.avgDailySale, ASP: r.asp, 'Loss per day': r.dailyLoss, 'Loss so far': r.lossToDate, 'Lead time (days)': r.leadTime ?? '', [`Suggested qty (${A.targetDays} days, before open POs / inbound)`]: Math.round((r.avgDailySale || 0) * A.targetDays) })), 'oos_reorder_first.csv'),
  })
}

// O2: SKUs out for a long time -> decide reorder or discontinue.
export function oosLongOut(rows) {
  const long = (rows || []).filter(r => r.daysOos > OOS_RULES.longDays)
  if (long.length < A.oosLongMinSkus) return null
  const total = sum(rows, r => r.lossToDate)
  const loss = sum(long, r => r.lossToDate), daily = sum(long, r => r.dailyLoss)
  if (!(total > 0) || !meets(daily * WEEK)) return null
  const noLead = long.filter(r => !num(r.leadTime)).length
  const sorted = [...long].sort((a, b) => b.lossToDate - a.lossToDate)
  return makeAction({
    id: 'inv-oos-long', page: 'inventory', severity: 'warn', owner: 'Category', perm: PERM.health, nav: navTo('health'),
    problem: `${n0(long.length)} SKUs have been out of stock for over ${OOS_RULES.longDays} days and carry ${pct0(loss / total * 100)} of the loss.`,
    why: noLead ? `${noLead} of them have no lead time in the item master, so no restock date is planned.` : `They have been out ${n0(sum(long, r => r.daysOos) / long.length)} days on average.`,
    action: `Decide for each: reorder or discontinue, and ask the supplier for a date. Biggest loss: ${nameList(sorted.map(r => `${lab(r)} (out ${r.daysOos} days, ${inrShort(r.lossToDate)})`), 3)}.`,
    impactInr: daily * WEEK, impactKind: 'loss', impactPer: 'week',
    button: exportButton('Export long stock-outs', () => sorted.map(r => ({ SKU: r.sku, Product: lab(r), Category: r.category, 'Sub-category': r.subCategory, 'Days out of stock': r.daysOos, 'Loss so far': r.lossToDate, 'Loss per day': r.dailyLoss, 'Lead time (days)': r.leadTime ?? '', 'OOS since': r.oosSince || '' })), 'oos_long_out.csv'),
  })
}

// O3 (Health, where both feeds are loaded): on the out-of-stock list yet the stock feed shows units.
export function oosButStock(oosRows, skus) {
  if (!oosRows?.length || !skus?.length) return null
  const bySku = new Map(); for (const s of skus) { bySku.set(s.sku, s); if (s.skuKey) bySku.set(s.skuKey, s) }
  const rows = []
  for (const r of oosRows) {
    const s = bySku.get(r.sku) || bySku.get(r.skuKey)
    if (!s || (s.totalInvt || 0) < A.oosStockMinUnits || (r.dailyLoss || 0) < A.oosStockMinDailyLoss) continue
    rows.push({ r, s, where: biggestLoc(s) })
  }
  rows.sort((a, b) => b.r.dailyLoss - a.r.dailyLoss)
  if (!rows.length) return null
  const daily = sum(rows, x => x.r.dailyLoss), units = sum(rows, x => x.s.totalInvt)
  if (!meets(daily * WEEK)) return null
  const ready = rows.filter(x => (x.s.rtdInvt || 0) > 0)
  return makeAction({
    id: 'inv-oos-has-stock', page: 'inventory', severity: 'bad', owner: 'Ops', perm: PERM.health, nav: navTo('health'),
    problem: `${n0(rows.length)} SKUs on the out-of-stock list still show ${n0(units)} units in the stock feed.`,
    why: `${ready.length} have ready-to-ship stock somewhere (${n0(sum(ready, x => x.s.rtdInvt))} units), so it is a transfer or a release, not a reorder.`,
    action: `Release or transfer the stock to a live warehouse: ${nameList(rows.map(x => `${lab({ ...x.s, ...x.r })} (${n0(x.s.totalInvt)} units at ${x.where?.location || '?'})`), 3)}. If the stock is not real, correct the feed.`,
    impactInr: daily * WEEK, impactKind: 'loss', impactPer: 'week',
    button: exportButton('Export OOS with stock', () => rows.map(x => ({ SKU: x.r.sku, Product: lab(x.r), Category: x.r.category, 'Days out of stock': x.r.daysOos, 'Loss per day': x.r.dailyLoss, 'Stock units': x.s.totalInvt, 'Ready to ship': x.s.rtdInvt, Raw: x.s.rawInvt, 'Largest location': x.where?.location || '', 'Stock status': x.s.stockStatus })), 'oos_but_stock_exists.csv'),
  })
}

// O5: SKUs on the loss list with no name and no category.
export function oosDataCheck(rows) {
  const bad = (rows || []).filter(r => !r.name && (!r.category || r.category === 'Uncategorized'))
  if (!bad.length) return null
  return dataCheck({
    id: 'inv-oos-data', page: 'inventory', perm: PERM.health, nav: navTo('health'),
    problem: `${n0(bad.length)} SKUs on the out-of-stock list have no product name or category (${nameList(bad.map(r => r.sku), 3) /* no name exists: code only */}); their loss is counted under Uncategorized.`,
    action: 'Add them to the item master so the loss lands on a category.',
    button: exportButton('Export these SKUs', () => bad.map(r => ({ SKU: r.sku, Category: r.category, 'Loss so far': r.lossToDate })), 'oos_unmapped_skus.csv'),
  })
}

// Health tab list. `oosRows` = the stocked rows of the OOS file (null until it loads).
export function buildHealthActions({ skus, locations, dead, oosRows } = {}) {
  const asp = aspMapOf(oosRows, skus)
  const h1 = reorderTopSellers(skus, { asp })
  const named = new Set(h1.rows.map(r => r.s.sku))
  const deadSkus = new Set((dead || []).flatMap(r => (r.skus || []).map(s => s.sku)))
  return [
    h1.action,
    oosRows?.length ? oosReorderFirst(oosRows) : null,
    oosRows?.length ? oosButStock(oosRows, skus) : null,
    leadLongerThanCover(skus, { skip: named, asp }),
    transferBeforeBuy(skus, { skip: named, asp }),
    rawNotReady(skus, { asp }),
    overstock(skus, locations, { deadSkus }),
    deadStock(dead),
  ].filter(Boolean)
}

// OOS tab list (rows = the rows shown).
export function buildOosActions({ rows } = {}) {
  return [oosReorderFirst(rows), oosLongOut(rows), oosDataCheck(rows)].filter(Boolean)
}

// "What stands out" lines the cards above carry (same fact + the action): the old sentence is dropped when its card shows.
export const HEALTH_LINE_COVERED = { 'inv-oos-reorder': 'oos', 'inv-alloc': 'alloc', 'inv-overstock': 'excess', 'inv-dead': 'dead' }
export const OOS_LINE_COVERED = { 'inv-oos-reorder': 'perday', 'inv-oos-long': 'long' }
export const coveredLines = (actions, map) => new Set((actions || []).map(a => map[a.id]).filter(Boolean))

// ── Inward ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const isInternalVendor = v => A.internalVendor.test(String(v || ''))
const rejPct = v => (num(v.rejectionPct) ? v.rejectionPct : (v.units + v.rejected) > 0 ? v.rejected / (v.units + v.rejected) * 100 : 0)

export function vendorRejection(vendors) {
  const rows = (vendors || []).filter(v => !isInternalVendor(v.vendor) && (v.units || 0) + (v.rejected || 0) >= A.rejectMinUnits && rejPct(v) >= A.rejectMinPct).sort((a, b) => rejPct(b) - rejPct(a))
  if (!rows.length) return null
  const w = rows[0], rejected = sum(vendors.filter(v => !isInternalVendor(v.vendor)), v => v.rejected)
  const tok = v => `${v.vendor} ${rejPct(v).toFixed(1)}% (${n0(v.rejected)} of ${n0(v.units + v.rejected)} units)`
  return makeAction({
    id: 'inv-vendor-reject', page: 'inventory', severity: rejPct(w) >= A.rejectBadPct ? 'bad' : 'warn', owner: 'Supply', perm: PERM.inward, nav: navTo('inward'),
    problem: rows.length === 1 ? `${tok(w)} were rejected, against a ${A.rejectMinPct}% limit.` : `${rows.length} vendors had ${A.rejectMinPct}% or more of their units rejected; the worst is ${tok(w)}.`,
    why: `${w.vendor} accounts for ${pct0(w.rejected / rejected * 100)} of all rejected units in the period.`,
    action: `Raise the rejections with ${nameList(rows.map(v => v.vendor), 3)} and hold the next PO for ${w.vendor} until the QC fix is confirmed.`,
    button: exportButton('Export vendor rejections', () => rows.map(v => ({ Vendor: v.vendor, Source: v.sourceType, 'Received units': v.units, 'Rejected units': v.rejected, 'Rejection %': +rejPct(v).toFixed(1), 'Last GRN': v.lastGrn || '' })), 'vendor_rejections.csv'),
  })
}

export function overInwarded(skus, { mainVendorOf = () => null } = {}) {
  const rows = (skus || []).filter(s => (s.units || 0) >= A.overInwardMinUnits && num(s.salesUnits) && s.salesUnits < A.overInwardSalesShare * s.units).sort((a, b) => b.units - a.units)
  if (!rows.length) return null
  const units = sum(rows, s => s.units), sold = sum(rows, s => s.salesUnits)
  const w = rows[0]
  return makeAction({
    id: 'inv-over-inward', page: 'inventory', severity: 'warn', owner: 'Supply', perm: PERM.inward, nav: navTo('inward'),
    problem: `${n0(rows.length)} SKUs took in ${n0(units)} units but sold only ${n0(sold)} (${pct0(sold / units * 100)}) in the same period.`,
    why: `${lab(w)} alone took in ${n0(w.units)} and sold ${n0(w.salesUnits)} (${pct0(w.salesUnits / w.units * 100)}); stock is building on these SKUs.`,
    action: `Hold further POs on ${nameList(rows.map(s => `${lab(s)} (in ${n0(s.units)}, sold ${n0(s.salesUnits)}${mainVendorOf(s) ? `, ${mainVendorOf(s)}` : ''})`), A.namedSkus)}.`,
    button: exportButton('Export over-inwarded SKUs', () => rows.map(s => ({ SKU: s.sku, Product: lab(s), 'Sub-category': s.subCategory || '', 'Inward units': s.units, 'Sales units': s.salesUnits, 'Sold %': +(s.salesUnits / s.units * 100).toFixed(1), 'Main vendor': mainVendorOf(s) || '', 'Last inward': s.lastInward || '' })), 'over_inwarded_skus.csv'),
  })
}

export function unmappedVendors(data) {
  const mix = data?.sourceMix || []
  const un = mix.find(s => s.sourceType === 'Unmapped')
  const total = sum(mix, s => s.units)
  if (!un || un.units < A.unmappedMinUnits || total < IW.minUnits || un.units / total * 100 < IW.unmapped.minSharePct) return null
  const vs = (data.vendors || []).filter(v => v.sourceType === 'Unmapped').sort((a, b) => b.units - a.units)
  return dataCheck({
    id: 'inv-unmapped-vendor', page: 'inventory', perm: PERM.inward, nav: navTo('inward'),
    problem: `${vs.length ? `${vs.length} vendor${vs.length === 1 ? ' is' : 's are'}` : 'Some vendors are'} not in the vendor mapping: ${n0(un.units)} units (${pct0(un.units / total * 100)} of inward) have no source type${vs.length ? ` (${nameList(vs.map(v => `${v.vendor} ${n0(v.units)}`), 3)})` : ''}.`,
    action: 'Add them to the vendor mapping so the source split and the vendor view are complete.',
    button: vs.length ? exportButton('Export unmapped vendors', () => vs.map(v => ({ Vendor: v.vendor, Units: v.units, GRNs: v.grns, 'Last GRN': v.lastGrn || '' })), 'unmapped_vendors.csv') : null,
  })
}

// Inward lines the cards carry: the old sentence goes when its card shows.
export const INWARD_LINE_COVERED = { 'inv-vendor-reject': 'rejection', 'inv-unmapped-vendor': 'unmapped' }

export function buildInwardActions({ data, mainVendorOf } = {}) {
  if (!data?.kpis?.cur) return []
  return [vendorRejection(data.vendors), overInwarded(data.skus, { mainVendorOf }), unmappedVendors(data)].filter(Boolean)
}

// ── Incoming (open POs): needs expected dates, which only this tab loads ───────────────────────────────────────────────
export function buildIncomingActions({ lines, vendorPerf = {} } = {}) {
  const late = (lines || []).filter(l => (l.status === 'arriving' || l.status === 'stale') && l.unit !== 'unclear' && (l.pending || 0) > 0)
  const by = new Map()
  for (const l of late) {
    const g = by.get(l.vendor) || { vendor: l.vendor, pending: 0, lines: 0, maxOverdue: 0, stale: 0, pos: new Set() }
    g.pending += l.pending; g.lines++; g.maxOverdue = Math.max(g.maxOverdue, l.overdueDays || 0); g.pos.add(l.po)
    if (l.status === 'stale') g.stale += l.pending
    by.set(l.vendor, g)
  }
  const vs = [...by.values()].filter(g => g.pending >= A.lateMinPending).sort((a, b) => b.pending - a.pending)
  if (!vs.length) return []
  const pcs = sum(vs, g => g.pending), w = vs[0]
  const fill = vendorPerf[w.vendor]?.fill
  const rows = late.filter(l => vs.some(g => g.vendor === l.vendor)).sort((a, b) => (b.overdueDays || 0) - (a.overdueDays || 0))
  return [makeAction({
    id: 'inv-late-pos', page: 'inventory', severity: sum(vs, g => g.stale) > 0 ? 'bad' : 'warn', owner: 'Supply', perm: PERM.inward, nav: navTo('incoming'),
    problem: `${n0(vs.length)} vendor${vs.length === 1 ? ' is' : 's are'} past the expected date on ${n0(pcs)} pieces (longest ${n0(Math.max(...vs.map(g => g.maxOverdue)))} days late).`,
    why: `${w.vendor} owes ${pct0(w.pending / pcs * 100)} of it (${n0(w.pending)} pieces on ${w.pos.size} PO${w.pos.size === 1 ? '' : 's'})${num(fill) ? `; its 12-month fill rate is ${pct0(fill * (fill <= 1 ? 100 : 1))}` : ''}.`,
    action: `Follow up today with ${nameList(vs.map(g => `${g.vendor} (${n0(g.pending)} pcs, ${n0(g.maxOverdue)} days late)`), A.lateVendorsNamed)}; the PO list is attached.`,
    button: exportButton('Export PO list', () => rows.map(l => ({ Vendor: l.vendor, PO: l.po, SKU: l.sku, 'Pending pieces': l.pending, 'Expected date': l.eta || '', 'Days overdue': l.overdueDays || 0, Warehouse: l.facility || '' })), 'late_pos.csv'),
  })]
}

// ── Sales & allocation ─────────────────────────────────────────────────────────────────────────────────────────────
const REGION = { PNQ: 'Pune', MUM: 'Mumbai', GGN: 'Gurugram', BLR: 'Bengaluru', HYD: 'Hyderabad', KOL: 'Kolkata', CHN: 'Chennai' }
const rg = c => REGION[c] || c

// fs = flowSummary(flow,'qty'); lists = flowLists(flow,'qty'); regions = regionTable(flow,'qty'); swap = biggestSwap(flow,'qty')
export function buildSalesAllocActions({ fs, lists, regions, swap, fillRate, riserSkus, healthSkus } = {}) {
  const out = []
  if (fs?.hasStock && fs.total > 0) {
    if (fillRate != null && fillRate < SR.fill.target && fs.ready >= A.routeMinUnits && lists?.avoidSku?.length) {
      const top = lists.avoidSku.slice(0, A.namedSkus), w = top[0]
      out.push(makeAction({
        id: 'inv-route', page: 'inventory', severity: 'bad', owner: 'Ops', perm: PERM.sales, nav: navTo('sales'),
        problem: `${n0(fs.ready)} units (${pct0(fs.ready / fs.total * 100)}) shipped from a far warehouse although the nearest one had ready stock; fill rate is ${pct0(fillRate * 100)} against ${pct0(SR.fill.target * 100)}.`,
        why: `${lab(w)} is the largest: ${n0(w.qty)} units for the ${rg(w.nearest)} region shipped from ${rg(w.loc)}. It is a routing problem, not a stock problem.`,
        action: `Fix the allocation rule so these ship from the nearest warehouse: ${nameList(top.map(r => `${lab(r)} (${r.nearest} region from ${r.loc}, ${n0(r.qty)})`), A.namedSkus)}.`,
        button: exportButton('Export routing fixes', () => lists.avoidSku.map(r => ({ SKU: r.sku, Product: lab(r), 'Sub-category': r.subCategory, 'Nearest warehouse': r.nearest, 'Shipped from': r.loc, Units: r.qty, Revenue: Math.round(r.rev) })), 'routing_fixes.csv'),
      }))
    }
    if (fs.none >= A.placeMinUnits && lists?.placeSku?.length) {
      const top = lists.placeSku.slice(0, A.namedSkus)
      const noLocal = (regions || []).filter(r => r.none >= SR.gap.minUnits).sort((a, b) => b.none - a.none).slice(0, SR.chips.regionsListed)
      const swapOn = swap && swap.min >= SR.swap.minUnits && fs.total > 0 && swap.min / fs.total >= SR.swap.minShare
      out.push(makeAction({
        id: 'inv-place', page: 'inventory', severity: 'warn', owner: 'Supply', perm: PERM.sales, nav: navTo('sales'),
        problem: `${n0(fs.none)} units (${pct0(fs.none / fs.total * 100)}) shipped far because the nearest warehouse had none of that SKU.`,
        why: noLocal.length ? `Regions with the least local stock: ${noLocal.map(r => `${rg(r.code)} ${n0(r.none)} of ${n0(r.demand)} units`).join(', ')}.` : `${lab(top[0])} is the largest gap.`,
        action: `Place stock where it sells: ${nameList(top.map(r => `${lab(r)} in ${r.nearest} (${n0(r.qty)} units, now from ${r.loc})`), A.namedSkus)}${swapOn ? `; rebalance ${swap.a} and ${swap.b}, which swap ${n0(swap.ab)} and ${n0(swap.ba)} units` : ''}.`,
        button: exportButton('Export stock to place', () => lists.placeSku.map(r => ({ SKU: r.sku, Product: lab(r), 'Sub-category': r.subCategory, 'Place stock in': r.nearest, 'Now shipped from': r.loc, Units: r.qty, Revenue: Math.round(r.rev) })), 'stock_to_place.csv'),
      }))
    }
  }
  // S4: a SKU's last-day sale at least doubled and the ready-to-ship stock covers under surgeCoverDays of it.
  if (riserSkus?.length && healthSkus?.length) {
    const bySku = new Map(); for (const s of healthSkus) { bySku.set(s.sku, s); if (s.skuKey) bySku.set(s.skuKey, s) }
    const rows = []
    for (const r of riserSkus) {
      const s = bySku.get(r.sku)
      if (!s || (r.lastVal || 0) < A.surgeMinUnits || !((r.compareVal || 0) > 0)) continue
      if ((r.lastVal / r.compareVal - 1) * 100 < A.surgeMinGrowthPct) continue
      const cover = (s.rtdInvt || 0) / r.lastVal
      if (cover < A.surgeCoverDays) rows.push({ r, s, cover })
    }
    rows.sort((a, b) => b.r.lastVal - a.r.lastVal)
    if (rows.length) {
      const w = rows[0], zero = rows.filter(x => (x.s.rtdInvt || 0) === 0)
      out.push(makeAction({
        id: 'inv-surge', page: 'inventory', severity: 'bad', owner: 'Supply', perm: PERM.sales, nav: navTo('sales'),
        problem: `${n0(rows.length)} fast-rising SKUs have under ${A.surgeCoverDays} days of ready-to-ship stock at today's rate${zero.length ? ` (${zero.length} have none)` : ''}.`,
        why: `${lab({ ...w.s, ...w.r })} went from ${n0(w.r.compareVal)} to ${n0(w.r.lastVal)} units a day; ready-to-ship is ${n0(w.s.rtdInvt)}${(w.s.rawInvt || 0) > 0 ? ` while ${n0(w.s.rawInvt)} units sit raw` : ''}.`,
        action: `${(w.s.rawInvt || 0) > 0 ? `Release the raw stock and reorder` : 'Reorder'} (before open POs / inbound) for ${nameList(rows.map(x => `${lab({ ...x.s, ...x.r })} (${n0(x.r.lastVal)}/day, ready ${n0(x.s.rtdInvt)})`), A.namedSkus)}.`,
        button: exportButton('Export surge cover', () => rows.map(x => ({ SKU: x.r.sku, Product: lab({ ...x.s, ...x.r }), 'Units before': x.r.compareVal, 'Units now': x.r.lastVal, 'Ready to ship': x.s.rtdInvt, Raw: x.s.rawInvt, 'Total stock': x.s.totalInvt, 'Ready cover (days)': +x.cover.toFixed(1) })), 'surge_cover.csv'),
      }))
    }
  }
  return out.filter(Boolean)
}

export const SALES_LINE_COVERED = { 'inv-route': ['fill'], 'inv-place': ['gap', 'swap'] }
export const salesCovered = actions => new Set((actions || []).flatMap(a => SALES_LINE_COVERED[a.id] || []))
