// Sales action cards (plan: navigator_handoff/laptop_polish/ACTIONABLE_INSIGHTS_PLAN.md, "Sales"). Pure functions, no React.
// Every action reads data the Sales page already loads (the /api/bq payload, the previous-period summary, the inventory snapshot file the
// app already holds, and for the D2C Return analysis page its own response). Thresholds: ACTION_SALES in src/config/metricTargets.js.
// docs: docs/actions/sales_RULES.md
//
// buildSalesActions(input) is reusable: the Overview can call it with scope 'all' and the same channel list (see channelInputsFromData).
import { ACTION_SALES as A, ACTION_RULES, ALERT_RULES, isNonPushable } from '../config/metricTargets.js'
import { makeAction, dataCheck, exportButton, linkButton, inrShort, nameList, skuLabel } from '../actions/actionModel.js'
import { skuTotals } from './desktop/overallV2Data.js'

const num = v => (typeof v === 'number' && isFinite(v) ? v : 0)
const pctFmt = v => `${Math.abs(v).toFixed(v != null && Math.abs(v) < 10 ? 1 : 0)}%`
const sgn = v => (v >= 0 ? 'up' : 'down')
const key = s => String(s || '').trim().toLowerCase()
const lostOf = v => (v ? num(v.cancelRev) + num(v.rtoRev) + num(v.cirRev) + num(v.returnRev) : 0)

// ── dates ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const utc = s => new Date(`${s}T00:00:00Z`)
export const daysIn = (start, end) => (start && end ? Math.max(1, Math.round((utc(end) - utc(start)) / 86400000) + 1) : 0)
const overlapDays = (a0, a1, b0, b1) => { const s = a0 > b0 ? a0 : b0, e = a1 < b1 ? a1 : b1; return s <= e ? daysIn(s, e) : 0 }
// The previous period overlapped a sale window (and the current one does not overlap the same window as much): a "down vs previous" demand rule
// would blame the listing for a sale hangover. Returns the window name or null.
export function saleGuard(range, prevRange, windows = A.saleWindows, minDays = A.saleGuardMinDays) {
  if (!prevRange?.start || !prevRange?.end) return null
  for (const w of windows || []) {
    const p = overlapDays(prevRange.start, prevRange.end, w.start, w.end)
    const c = range?.start && range?.end ? overlapDays(range.start, range.end, w.start, w.end) : 0
    if (p >= minDays && p > c) return w.name
  }
  return null
}
const weekly = (inr, days) => (days > 0 ? inr / days * ACTION_RULES.daysPerWeek : inr)

// ── inventory index (the Overview's inv-data file) ──────────────────────────────────────────────────────────────────
export const invIndex = inv => new Map((inv?.skus || []).map(s => [key(s.sku), s]))
const LOW = new Set(A.lowStock)

// ── SKU changes of one scope ───────────────────────────────────────────────────────────────────────────────────────
// Returns [{ sku, sub, cur, prev, change, pct }] for SKUs that sold in the previous period.
export function skuChanges(skuRows, prevSkuRev) {
  if (!prevSkuRev) return null
  const cur = skuTotals(skuRows || [])
  const out = []
  for (const [sku, prev] of Object.entries(prevSkuRev)) {
    if (!(prev > 0) || sku === 'Unknown') continue
    const e = cur[sku], c = num(e?.rev)
    out.push({ sku, category: e?.category || '', subCategory: e?.subCategory || '', sub: e?.subCategory || '', cur: c, prev, change: c - prev, pct: (c - prev) / prev * 100 })
  }
  return out
}
// product name (the sub-category the SKU rows carry) + code
const lab = r => skuLabel(r.sku, r.name || r.sub)
const withStock = (rows, idx) => rows.map(r => { const s = idx.get(key(r.sku)); return { ...r, label: lab(r), stock: s ? s.stockStatus : null, rtd: s ? num(s.rtdInvt) : null, avgSale: s ? num(s.avgSale) : null, doi: s?.doi ?? null } })
const skuExport = rows => rows.map(r => ({ SKU: r.sku, Product: lab(r), 'Sub-category': r.sub, 'This period (₹)': Math.round(r.cur), 'Previous (₹)': Math.round(r.prev), 'Change (₹)': Math.round(r.change), 'Change (%)': r.pct == null ? '' : +r.pct.toFixed(1), 'Stock status': r.stock || 'not in inventory file', 'Ready to dispatch': r.rtd ?? '', 'Avg sale / day': r.avgSale ?? '' }))

// ── per-channel rules ────────────────────────────────────────────────────────────────────────────────────────────────
// ch = { id, name, cur:{rev,orders}, prev:{rev,orders}|null, comparable, estDays, skuRows, prevSkuRev, ret:{value,limit}|null, subCatMap, reasons, orderBasis }
const permOf = id => `sales:${id}`
const navOf = id => ({ page: 'sales', sub: id })

function channelDrop(ch, ctx, used) {
  if (!ch.prev || ch.comparable === false || num(ch.estDays) > 0) return null
  const pr = num(ch.prev.rev), cr = num(ch.cur.rev)
  if (!(pr >= A.minPrevInr)) return null
  const chg = cr - pr, pct = chg / pr * 100
  if (-chg < A.minChangeInr) return null
  if (!(pct <= -A.dropPct || (pct <= -A.dropSoftPct && -chg >= A.dropSoftInr))) return null
  // driver 1: orders vs order value (only when both periods have orders on the same basis)
  const po = ch.prev.orders, co = ch.cur.orders
  const ordPct = po > 0 && co != null ? (co - po) / po * 100 : null
  const aovC = co > 0 ? cr / co : null, aovP = po > 0 ? pr / po : null
  const aovPct = aovC != null && aovP ? (aovC - aovP) / aovP * 100 : null
  const split = ordPct != null && aovPct != null ? { ordPct, aovPct, aovDriven: Math.abs(aovPct) > Math.abs(ordPct) } : null
  // driver 2: the biggest SKU drops on this channel against stock
  let rows = null, top = [], lowShare = null, lowTop = []
  const all = ch.prevSkuRev && ctx.invIdx.size ? withStock((skuChanges(ch.skuRows, ch.prevSkuRev) || []).filter(r => r.change < 0).sort((a, b) => a.change - b.change), ctx.invIdx) : null
  if (all?.length) {
    rows = all; top = all.slice(0, A.topSkus)
    const tot = top.reduce((s, r) => s - r.change, 0)
    lowTop = top.filter(r => LOW.has(r.stock))
    lowShare = tot > 0 ? lowTop.reduce((s, r) => s - r.change, 0) / tot * 100 : null
  }
  const stockDriven = lowShare != null && lowShare >= A.stockDrivenShare && lowTop.length > 0
  const guard = ctx.guard
  if (guard && !stockDriven) return null // a sale hangover explains the drop; only a stock problem is still worth a card
  const one = top[0] && -top[0].change / -chg >= 0.4 ? top[0] : null
  const parts = []
  if (split) parts.push(split.aovDriven ? `Order value ${sgn(aovPct)} ${pctFmt(aovPct)}, orders ${sgn(ordPct)} ${pctFmt(ordPct)}` : `Orders ${sgn(ordPct)} ${pctFmt(ordPct)}, order value ${sgn(aovPct)} ${pctFmt(aovPct)}`)
  if (stockDriven) parts.push(`${lowTop.length} of the ${top.length} biggest SKU drops are Low, Critical or out of stock`)
  if (guard) parts.push(`the previous period included the ${guard}, so part of the drop is seasonal`)
  const why = parts.length ? parts.join('; ').replace(/^./, c => c.toUpperCase()) : ''
  let action, owner, button
  const exp = top.length ? exportButton('Export top SKU drops', () => skuExport(rows.slice(0, 20)), `${ch.id}_sku_drops.csv`) : null
  if (stockDriven) {
    const names = lowTop.map(r => r.label)
    lowTop.forEach(r => used.add(r.sku))
    action = `Reorder or transfer stock first: ${nameList(names)} (${lowTop.map(r => `${r.stock}${r.rtd != null ? `, ${r.rtd} ready` : ''}`).slice(0, 2).join(' / ')})`; owner = 'Supply'; button = exp
  } else if (split?.aovDriven) {
    action = `Check discounts and combos on ${ch.name}: order value fell ${pctFmt(aovPct)}${top.length ? `; biggest SKU drops ${nameList(top.map(r => r.label), 2)}` : ''}`; owner = 'Category'; button = exp || linkButton(`Open ${ch.name}`, navOf(ch.id))
  } else if (one) {
    used.add(one.sku)
    action = `Check the listing, price and Buy Box for ${one.label}: it alone is ${Math.round(-one.change / -chg * 100)}% of the drop`; owner = 'Category'; button = exp
  } else {
    action = top.length ? `Orders are down: check ad spend and the listings of ${nameList(top.map(r => r.label))}` : `Orders are down: open ${ch.name} and check the top SKUs' stock, listing and ad spend`; owner = 'Sales'; button = exp || linkButton(`Open ${ch.name}`, navOf(ch.id))
  }
  // Sale-window guard: the comparison period was a sale, so the fall is not a loss. The card says so, ranks as a warning and carries no ₹ lost.
  const note = guard ? `Previous period had ${/sale$/i.test(guard) ? `the ${guard}` : `the ${guard} sale`}; compare with a normal week` : ''
  return makeAction({
    id: `sales-${ch.id}-drop`, page: 'sales', severity: guard ? 'warn' : pct <= -A.dropPct ? 'bad' : 'warn',
    problem: `${ch.name} gross ${pct.toFixed(1)}% vs the previous period${note ? ` (${note})` : ''}`,
    why, action, owner, ...(guard ? {} : { impactInr: weekly(-chg, ctx.days), impactKind: 'loss', impactPer: 'week' }), button, perm: permOf(ch.id), nav: navOf(ch.id),
  })
}

// SKUs down at least 25 %: with stock available -> listing / price / Buy Box (Category); Low / Critical / out -> reorder (Supply).
function skuActions(ch, ctx, used) {
  if (!ch.prevSkuRev || !ctx.invIdx.size || ch.comparable === false || num(ch.estDays) > 0) return []
  const rows = withStock((skuChanges(ch.skuRows, ch.prevSkuRev) || []).filter(r => r.prev >= A.skuMinPrevInr && r.pct <= -A.skuDropPct && -r.change >= A.minChangeInr && !used.has(r.sku)), ctx.invIdx)
  const out = []
  const low = rows.filter(r => LOW.has(r.stock)).sort((a, b) => a.change - b.change)
  const ok = rows.filter(r => r.stock && !LOW.has(r.stock) && !isNonPushable(r)) // listing / price check = pushing for sale: not for spare covers.sort((a, b) => a.change - b.change)
  const guardNote = ctx.guard ? `; the previous period included the ${ctx.guard}` : ''
  if (low.length) {
    const sum = low.reduce((s, r) => s - r.change, 0)
    const cover = r => (r.avgSale > 0 ? (r.rtd || 0) / r.avgSale : Infinity)
    const f = [...low].sort((a, b) => cover(a) - cover(b))[0]
    out.push(makeAction({
      id: `sales-${ch.id}-sku-stock`, page: 'sales', severity: 'warn',
      problem: `${ch.name}: ${low.length} SKU${low.length > 1 ? 's' : ''} sold 25%+ less and ${low.length > 1 ? 'are' : 'is'} Low, Critical or out of stock`,
      why: `Stock, not demand: ${f.label} is ${f.stock} with ${f.rtd ?? 0} units ready against ${f.avgSale ?? 0} sold a day${guardNote}`,
      action: `Reorder ${nameList([f.label, ...low.filter(r => r !== f).map(r => r.label)])} (before open POs / inbound)`, owner: 'Supply', impactInr: weekly(sum, ctx.days), impactKind: 'loss', impactPer: 'week',
      button: exportButton('Export these SKUs', () => skuExport(low), `${ch.id}_sku_down_low_stock.csv`), perm: permOf(ch.id), nav: navOf(ch.id),
    }))
  }
  if (ok.length && !ctx.guard) { // demand rule: quiet after a sale period
    const sum = ok.reduce((s, r) => s - r.change, 0)
    out.push(makeAction({
      id: `sales-${ch.id}-sku-listing`, page: 'sales', severity: 'warn',
      problem: `${ch.name}: ${ok.length} SKU${ok.length > 1 ? 's' : ''} sold 25%+ less with stock available`,
      why: `${ok[0].label} fell ${pctFmt(ok[0].pct)} (${inrShort(-ok[0].change)}) while ${ok[0].rtd ?? 0} units are ready to dispatch`,
      action: `Check the listing, price and Buy Box for ${nameList(ok.map(r => r.label))}`, owner: 'Category', impactInr: weekly(sum, ctx.days), impactKind: 'loss', impactPer: 'week',
      button: exportButton('Export these SKUs', () => skuExport(ok), `${ch.id}_sku_down_with_stock.csv`), perm: permOf(ch.id), nav: navOf(ch.id),
    }))
  }
  return out.filter(Boolean)
}

// Reason text -> what to do and who does it (plan: size -> size chart, damaged -> packaging, not as described -> listing).
export function reasonAction(text) {
  const t = String(text || '').toLowerCase()
  if (/received incorrect|wrong item|incorrect product|missing/.test(t)) return { what: 'audit pick and pack', owner: 'Ops' }
  if (/damag|quality|defect|broken/.test(t)) return { what: 'check packaging and quality', owner: 'Ops' }
  if (/size|fit|ordered incorrect/.test(t)) return { what: 'update the size chart and fit guide', owner: 'Category' }
  if (/not as (expected|described)|listing|description|image/.test(t)) return { what: 'fix the listing images and text', owner: 'Category' }
  if (/comfort|pain|hard|uncomfortable/.test(t)) return { what: 'set expectations in the listing and review the product feedback', owner: 'Category' }
  return { what: 'review the top return reason', owner: 'Category' }
}

function returnAction(ch, ctx) {
  const r = ch.ret
  if (!r || r.value == null || r.limit == null || !(r.value > r.limit)) return null
  const gross = num(ch.cur.rev)
  const prods = Object.entries(ch.subCatMap || {}).filter(([k, v]) => !k.endsWith('::Others') && lostOf(v) > 0).map(([k, v]) => ({ name: k.split('::')[1] || k, cat: k.split('::')[0], gross: num(v.rev), lost: lostOf(v) })).sort((a, b) => b.lost - a.lost)
  const top3 = prods.slice(0, 3)
  const reasons = (ch.reasons || []).filter(x => num(x.orders ?? x.count) > 0).sort((a, b) => num(b.orders ?? b.count) - num(a.orders ?? a.count))
  const tr = reasons[0]
  const ra = tr ? reasonAction(`${tr.reason || ''} ${tr.subReason || ''}`) : null
  const above = (r.value - r.limit) / 100 * gross
  const why = top3.length ? `${nameList(top3.map(p => p.name))} lost ${inrShort(top3.reduce((s, p) => s + p.lost, 0))} to returns and cancels${tr ? `; top reason: ${tr.reason}${tr.subReason ? ` (${tr.subReason})` : ''}` : ''}` : (tr ? `Top reason: ${tr.reason}` : '')
  const action = top3.length ? (ra ? `For ${nameList(top3.map(p => p.name))}: ${ra.what}` : `Check the return reasons of ${nameList(top3.map(p => p.name))} and fix the biggest one`) : `Open the return reasons and fix the top one`
  return makeAction({
    id: `sales-${ch.id}-return`, page: 'sales', severity: 'bad',
    problem: `${ch.name} return ${r.value.toFixed(1)}% vs the ${r.limit}% limit`,
    why, action, owner: ra ? ra.owner : 'Category', impactInr: weekly(above, ctx.days), impactKind: 'loss', impactPer: 'week',
    button: top3.length ? exportButton('Export these products', () => prods.slice(0, 20).map(p => ({ Product: p.name, Category: p.cat, 'Gross (₹)': Math.round(p.gross), 'Lost to returns (₹)': Math.round(p.lost), 'Lost %': p.gross > 0 ? +(p.lost / p.gross * 100).toFixed(1) : '' })), `${ch.id}_return_products.csv`) : null,
    perm: permOf(ch.id), nav: navOf(ch.id),
  })
}

// Zero orders on the latest complete day for a channel that normally has orders: a data problem, never a business action.
function zeroOrders(ch, ctx) {
  if (!ch.daily?.length || !ctx.lastDay || (ALERT_RULES.zeroOrderExcludeChannels || []).includes(ch.name)) return null
  const row = ch.daily.find(d => d.date === ctx.lastDay)
  if (!row || num(row.orders) > 0 || num(row.rev) > 0) return null
  const days = ch.daily.filter(d => d.date !== ctx.lastDay && num(d.orders) > 0)
  const avg = days.length ? days.reduce((s, d) => s + num(d.orders), 0) / days.length : 0
  if (!(avg >= A.zeroMinAvgOrders)) return null
  return dataCheck({
    id: `sales-${ch.id}-zero`, page: 'sales', problem: `${ch.name} shows 0 orders on ${ctx.lastDay}, but averages ${Math.round(avg)} a day in this range`,
    why: 'A real stop in orders is rare; the daily feed for this channel probably did not sync that day', action: 'Check the data load for this channel and day before reading its trend',
    perm: permOf(ch.id), nav: navOf(ch.id),
  })
}

// Pace behind a monthly target. Only when a target is loaded (none is today), so this stays silent until one exists.
export function paceAction({ target, mtd, daysElapsed, daysInMonth, topChannels = [] } = {}) {
  if (!(target > 0) || !(daysElapsed > 0) || !(daysInMonth > daysElapsed)) return null
  const runRate = mtd / daysElapsed, need = (target - mtd) / (daysInMonth - daysElapsed)
  if (!(need > runRate * (1 + A.paceBehindPct / 100))) return null
  return makeAction({
    id: 'sales-pace', page: 'sales', severity: 'warn', problem: `Month pace is behind target for the rest of the month`,
    why: `Now ${inrShort(runRate)}/day, need ${inrShort(need)}/day: ${inrShort(mtd)} of ${inrShort(target)} in ${daysElapsed} of ${daysInMonth} days`, action: topChannels.length ? `Push ${nameList(topChannels)}, the channels furthest behind` : 'Push the channels furthest behind', owner: 'Sales',
    impactInr: (target - mtd) - runRate * (daysInMonth - daysElapsed), impactKind: 'atRisk', impactPer: 'month', // shortfall to target by month end perm: 'sales:all', nav: { page: 'sales', sub: 'all' },
  })
}

// ── entry point ──────────────────────────────────────────────────────────────────────────────────────────────────────
// input = { channels: [ch], range:{start,end}, prevRange:{start,end}|null, inv, today (iso, optional), target (optional pace input), scope: 'all' | channelId }
// scope 'all' keeps the best `maxPerRule` channel drops so the page is not a list of every channel; a channel tab has one channel.
export function buildSalesActions({ channels = [], range = null, prevRange = null, inv = null, today = null, pace = null, scope = 'all', maxDrops = 3, skuScope = null } = {}) {
  const days = range ? daysIn(range.start, range.end) : 0
  const idx = invIndex(inv)
  const yesterday = today ? new Date(utc(today).getTime() - 86400000).toISOString().slice(0, 10) : null
  const lastDay = range?.end ? (yesterday && yesterday < range.end ? yesterday : range.end) : null
  const ctx = { days, invIdx: idx, guard: saleGuard(range, prevRange), lastDay }
  const used = new Set()
  const out = []
  const drops = channels.map(ch => channelDrop(ch, ctx, used)).filter(Boolean).sort((a, b) => b.impactInr - a.impactInr).slice(0, scope === 'all' ? maxDrops : 1)
  out.push(...drops)
  for (const ch of channels) out.push(returnAction(ch, ctx), zeroOrders(ch, ctx))
  // SKU rules: one scope only. A channel tab uses its channel's SKU rows; the all-channels page uses the whole SKU table.
  const sk = skuScope || (scope !== 'all' ? channels[0] : null)
  if (sk) out.push(...skuActions({ id: sk.id, name: sk.name, skuRows: sk.skuRows, prevSkuRev: sk.prevSkuRev, comparable: sk.comparable }, ctx, used))
  return [...out, paceAction(pace || undefined)].filter(Boolean)
}

// Orders vs value split for a channel list from the previous-period summary (prev.ch[id] = { totalRev, nOrders }) and the payload (chMap).
export function channelInputsFromData(data, prevCh, { ids, CHANNELS, channelTotals }) {
  return (ids || []).map(id => {
    const c = CHANNELS[id]; if (!c || c.pending) return null
    const t = channelTotals(data, id), p = prevCh?.[id]
    return { id, name: c.name, cur: { rev: t.rev, orders: t.orders }, prev: p && p.totalRev > 0 ? { rev: p.totalRev, orders: p.nOrders } : null, comparable: id !== 'offline' }
  }).filter(Boolean)
}

// ═══ D2C Return analysis page ═══════════════════════════════════════════════════════════════════════════════════════
const canon = s => String(s || '').replace(/\s+/g, ' ').trim()
const WRONG = /received incorrect|missing item/i

// data = the /api/return-analysis response of the page. Everything below reads fields the page already shows.
export function buildReturnAnalysisActions({ data, range = null } = {}) {
  const k = data?.kpis
  if (!k || !(k.totalRevenue > 0)) return []
  const days = range ? daysIn(range.start, range.end) : 0
  const L = A.returnLimits
  const out = []
  const perm = 'sales:shopify', nav = { page: 'sales', sub: 'shopify' }
  const prods = (data.categoryTable || []).map(r => ({ name: r.subCategory, cat: r.category, rev: num(r.revenue), cancelPct: num(r.cancelPct), cancelRev: num(r.cancelRev), rto: num(r.rtoPct), total: num(r.totalReturnPct) })).filter(r => r.name && r.name !== 'Others')
  const pay = Object.fromEntries((data.paymentTypeTable || []).map(r => [String(r.paymentType).toLowerCase(), r]))
  const bySub = data.reasonsBySubCategory || []
  const topReasonOf = sub => {
    const t = {}
    bySub.filter(r => r.kind === 'cir' && r.subCategory === sub).forEach(r => { const kk = `${canon(r.reason)}|||${canon(r.subReason)}`; t[kk] = (t[kk] || 0) + num(r.count) })
    const best = Object.entries(t).sort((a, b) => b[1] - a[1])[0]
    if (!best) return null
    const [reason, subReason] = best[0].split('|||')
    return { reason, subReason, count: best[1] }
  }

  // 1. Cancel % over the page's limit
  if (k.cancelPct > L.cancelPct) {
    const over = (k.cancelPct - L.cancelPct) / 100 * k.totalRevenue
    const topC = prods.filter(p => p.cancelRev > 0).sort((a, b) => b.cancelRev - a.cancelRev).slice(0, 3)
    const cod = pay.cod, pre = pay.prepaid
    const bk = (data.cancelByBucket || [])
    const tot = bk.reduce((s, r) => s + num(r.cancelCount), 0), first = bk.filter(r => r.bucket === '0-1').reduce((s, r) => s + num(r.cancelCount), 0)
    const parts = []
    if (cod && pre) parts.push(`COD cancels ${cod.cancelPct.toFixed(1)}% against ${pre.cancelPct.toFixed(1)}% for prepaid`)
    if (tot > 0 && data.cancelTimingAvailable !== false) parts.push(`${Math.round(first / tot * 100)}% of cancels happen within a day`)
    out.push(makeAction({
      id: 'sales-ra-cancel', page: 'sales', severity: 'bad', problem: `Cancel ${k.cancelPct.toFixed(1)}% vs the ${L.cancelPct}% limit`,
      why: parts.join('; '), action: `Add a COD confirmation call or OTP step${topC.length ? ` on ${nameList(topC.map(p => p.name))}` : ''}, the products that cancel most`, owner: 'Ops',
      impactInr: weekly(over, days), impactKind: 'loss', impactPer: 'week', perm, nav,
      button: exportButton('Export cancels by product', () => prods.filter(p => p.cancelRev > 0).sort((a, b) => b.cancelRev - a.cancelRev).slice(0, 30).map(p => ({ Product: p.name, Category: p.cat, 'Gross (₹)': Math.round(p.rev), 'Cancel %': +p.cancelPct.toFixed(1), 'Cancelled (₹)': Math.round(p.cancelRev) })), 'return_analysis_cancels.csv'),
    }))
  }
  // 2. Products far over the bar, with their top reason
  const hot = (data.topProducts || []).filter(p => num(p.returnPct) >= A.productReturnPct && num(p.returnRevLost) >= A.productMinLostInr).sort((a, b) => b.returnRevLost - a.returnRevLost)
  if (hot.length) {
    const top3 = hot.slice(0, 3)
    const items = top3.map(p => { const tr = topReasonOf(p.subCategory); return { p, tr, ra: tr ? reasonAction(`${tr.reason} ${tr.subReason}`) : null } })
    const lost = hot.reduce((s, p) => s + p.returnRevLost, 0)
    const owners = items.map(i => i.ra?.owner).filter(Boolean)
    out.push(makeAction({
      id: 'sales-ra-products', page: 'sales', severity: 'warn',
      problem: `${hot.length} product${hot.length > 1 ? 's' : ''} return ${A.productReturnPct}%+ of units`,
      why: items.map(i => `${i.p.subCategory} ${i.p.returnPct.toFixed(1)}%${i.tr ? `, top reason ${i.tr.subReason || i.tr.reason}` : ''}`).join('; '),
      action: groupWhat(items.map(i => ({ name: i.p.subCategory, what: i.ra ? i.ra.what : 'review the top return reason' }))),
      owner: owners.length && owners.every(o => o === owners[0]) ? owners[0] : 'Category', impactInr: weekly(lost, days), impactKind: 'loss', impactPer: 'week', perm, nav,
      button: exportButton('Export these products', () => hot.map(p => { const tr = topReasonOf(p.subCategory); return { Product: p.subCategory, Category: p.category, 'Gross (₹)': Math.round(p.grossRev), 'Lost (₹)': Math.round(p.returnRevLost), 'Return %': +p.returnPct.toFixed(1), 'Top reason': tr ? `${tr.reason} / ${tr.subReason}` : '' } }), 'return_analysis_products.csv'),
    }))
  }
  // 3. Wrong / missing item sent: a warehouse error, fully avoidable
  const wrong = (data.returnReasons || []).filter(r => WRONG.test(r.reason))
  const wCount = wrong.reduce((s, r) => s + num(r.count), 0), wInr = wrong.reduce((s, r) => s + num(r.revenueImpact), 0)
  if (wInr >= A.wrongItemMinInr) {
    const subs = {}
    bySub.filter(r => r.kind === 'cir' && WRONG.test(r.reason)).forEach(r => { subs[r.subCategory] = (subs[r.subCategory] || 0) + num(r.count) })
    const topS = Object.entries(subs).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n)
    out.push(makeAction({
      id: 'sales-ra-wrong-item', page: 'sales', severity: 'bad', problem: `${wCount.toLocaleString('en-IN')} orders came back as the wrong or a missing item`,
      why: 'Sent wrong is a picking and packing error, so it is fully avoidable', action: `Audit pick and pack${topS.length ? ` for ${nameList(topS)}` : ''}, and add a scan check at dispatch`, owner: 'Ops', impactInr: weekly(wInr, days), impactKind: 'loss', impactPer: 'week', perm, nav,
      button: exportButton('Export these reasons', () => wrong.map(r => ({ Reason: r.reason, 'Sub-reason': r.subReason, Orders: r.count, 'Value (₹)': Math.round(r.revenueImpact) })), 'return_analysis_wrong_item.csv'),
    }))
  }
  // 4. COD returns far above prepaid
  const cod = pay.cod, pre = pay.prepaid
  if (cod && pre && k.totalRevenue > 0 && cod.revenue / k.totalRevenue * 100 >= A.codMinSharePct && cod.totalReturnPct - pre.totalReturnPct >= A.codGapPts) {
    const extra = (cod.totalReturnPct - pre.totalReturnPct) / 100 * cod.revenue
    const worst = [...(data.topProducts || [])].sort((a, b) => b.returnRevLost - a.returnRevLost).slice(0, 3).map(p => p.subCategory)
    out.push(makeAction({
      id: 'sales-ra-cod-gap', page: 'sales', severity: 'warn', problem: `COD returns ${cod.totalReturnPct.toFixed(1)}% vs ${pre.totalReturnPct.toFixed(1)}% for prepaid`,
      why: `COD RTO ${cod.rtoPct.toFixed(1)}% against ${pre.rtoPct.toFixed(1)}%; COD is ${Math.round(cod.revenue / k.totalRevenue * 100)}% of gross`,
      action: `Offer a small prepaid discount and OTP-verify COD orders${worst.length ? `, starting with ${nameList(worst)}` : ''}`, owner: 'Marketing', impactInr: weekly(extra, days), impactKind: 'loss', impactPer: 'week', perm, nav,
      button: exportButton('Export payment split', () => (data.paymentTypeTable || []).map(r => ({ 'Payment type': r.paymentType, 'Gross (₹)': Math.round(r.revenue), 'Cancel %': +num(r.cancelPct).toFixed(1), 'RTO %': +num(r.rtoPct).toFixed(1), 'CIR %': +num(r.cirPct).toFixed(1), 'Total return %': +num(r.totalReturnPct).toFixed(1) })), 'return_analysis_payment.csv'),
    }))
  }
  // 5. Size exchanges: the same product exchanged for another size
  const swaps = (data.exchangeSkuDetail || []).filter(r => num(r.exchPct) >= A.exchangeBarPct && num(r.exchRev) >= A.exchangeMinInr && r.top1Pct >= 50 && sameProductSizes(r.sku, r.top1Sku)).sort((a, b) => b.exchRev - a.exchRev)
  if (swaps.length) {
    const t = swaps.slice(0, 3), sum = swaps.reduce((s, r) => s + num(r.exchRev), 0)
    out.push(makeAction({
      id: 'sales-ra-size-exchange', page: 'sales', severity: 'warn', problem: `${swaps.length} SKU${swaps.length > 1 ? 's' : ''} exchange ${A.exchangeBarPct}%+ of units for another size`,
      why: t.map(r => `${skuLabel(r.sku, r.subCategory)} to ${skuLabel(r.top1Sku, r.subCategory)} (${Math.round(r.top1Pct)}%)`).join('; '), action: `Show a size guide on ${nameList(t.map(r => skuLabel(r.sku, r.subCategory)))}, or default the size to ${nameList(t.map(r => skuLabel(r.top1Sku, r.subCategory)), 2)}`, owner: 'Category', impactInr: weekly(sum, days), impactKind: 'loss', impactPer: 'week', perm, nav,
      button: exportButton('Export these SKUs', () => swaps.map(r => ({ SKU: r.sku, Product: r.subCategory, 'Exchange %': +r.exchPct.toFixed(1), 'Exchange (₹)': Math.round(r.exchRev), 'Mostly exchanged to': r.top1Sku, 'Share %': +r.top1Pct.toFixed(0) })), 'return_analysis_size_exchanges.csv'),
    }))
  }
  // 6. Data check: cancels with no cancel date make the timing split unreliable
  const bk = data.cancelByBucket || []
  const unknown = bk.filter(r => r.bucket === 'Unknown').reduce((s, r) => s + num(r.cancelCount), 0), all = bk.reduce((s, r) => s + num(r.cancelCount), 0)
  if (all > 0 && unknown / all * 100 >= A.cancelUnknownPct) {
    out.push(dataCheck({ id: 'sales-ra-cancel-date', page: 'sales', problem: `${Math.round(unknown / all * 100)}% of cancelled orders have no cancel date`, why: 'The cancel-timing split on this page leaves them out', action: 'Fix the cancel date in the order feed before reading how fast customers cancel', perm, nav }))
  }
  return out.filter(Boolean)
}
// "A and B: fix X; C: fix Y" (products with the same fix are named together)
function groupWhat(list) {
  const m = new Map()
  for (const { name, what } of list) m.set(what, [...(m.get(what) || []), name])
  return [...m.entries()].map(([what, names]) => `${nameList(names)}: ${what}`).join('; ')
}
// Same product, another size: codes differ in exactly one dash part (FR-OPC-M1 and FR-OPC-L1).
function sameProductSizes(a, b) {
  if (!a || !b || a === b) return false
  const x = a.split('-'), y = b.split('-')
  return x.length === y.length && x.filter((p, i) => p !== y[i]).length === 1
}
