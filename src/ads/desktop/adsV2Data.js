import { istTodayStr } from '../../shell/partialDay.js'
// Pure helpers for the new Ads desktop layout (ADS_INTERACTIONS.md). Nothing here changes a number the old Ads page
// computes: totals, spend, revenue, ROAS, product rows and the watchlist are passed in from AdsTab. What is new here:
// breakeven colouring, per-channel orders (D1 / D2), the channel / platform tables, the campaign rows and flags,
// chart aggregation and the monthly projection.

export const AD_CHANNELS = [
  { id: 'D2C', label: 'D2C', sales: 'Shopify', platforms: ['Meta', 'Google'], sub: 'Meta + Google (+ additional spend)' },
  { id: 'Amazon', label: 'Amazon', sales: 'Amazon', platforms: ['Amazon'], sub: 'SP · SB · SD' },
  { id: 'Flipkart', label: 'Flipkart', sales: 'Flipkart', platforms: ['Flipkart'] },
  { id: 'Myntra', label: 'Myntra', sales: 'Myntra', platforms: ['Myntra'] },
  { id: 'Blinkit', label: 'Blinkit', sales: 'Blinkit', platforms: ['Blinkit'] },
  { id: 'Zepto', label: 'Zepto', sales: 'Zepto', platforms: ['Zepto'] },
  { id: 'Instamart', label: 'Instamart', sales: 'Instamart', platforms: ['Instamart'] },
  { id: 'CRED', label: 'CRED', sales: 'CRED', platforms: [] },
]
// tabs rendered by the new layout (A1: Overall + D2C; the rest still use the old body inside the new frame)
export const ADS_V2_TABS = ['All', 'D2C', 'Amazon', 'Flipkart', 'Myntra', 'Blinkit', 'Zepto', 'Instamart', 'CRED']
export const AD_TAB_ORDER = ['All', 'D2C', 'Amazon', 'Flipkart', 'Myntra', 'Blinkit', 'Zepto', 'Instamart', 'CRED'] // D6: the Sales order
// the P&L tab id each ads channel reads its breakeven from (Myntra and CRED have no CM1)
export const PNL_ID = { D2C: 'shopify', Amazon: 'amazon', Flipkart: 'flipkart', Blinkit: 'blinkit', Zepto: 'zepto', Instamart: 'instamart', Myntra: 'myntra', CRED: 'cred' }

const num = v => (Number.isFinite(+v) ? +v : 0)
const has = v => v != null && Number.isFinite(+v)

// ── Breakeven ───────────────────────────────────────────────────────────────────────────────────────────────────
// breakeven ROAS = ROAS at which profit after ads is zero = gross ex GST ÷ CM1 (P&L). Infinity = CM1 ≤ 0 (no ROAS breaks even).
export function breakevenOf(cm1, cm1ExcRev) {
  if (!has(cm1) || !has(cm1ExcRev)) return null
  return cm1 > 0 && cm1ExcRev > 0 ? cm1ExcRev / cm1 : Infinity
}
// kind: good (15 %+ above breakeven), warn (0–15 % above), bad (below), none (no breakeven known). pct is vs breakeven.
export function beStatus(roas, be) {
  if (!has(roas) || !(roas > 0) || be == null) return { kind: 'none', pct: null, label: be == null ? 'no breakeven' : '' }
  if (be === Infinity) return { kind: 'bad', pct: null, label: 'below breakeven' }
  const pct = (roas / be - 1) * 100
  const kind = pct >= 15 ? 'good' : pct >= 0 ? 'warn' : 'bad'
  return { kind, pct, label: `${Math.round(Math.abs(pct)).toLocaleString('en-IN')}% ${pct >= 0 ? 'above' : 'below'} breakeven` }
}
export const BE_COLOR = { good: '#2f7a55', warn: '#b8862b', bad: '#b5483b', none: '#9aa39e' }

// ── Orders (D1, D2) ─────────────────────────────────────────────────────────────────────────────────────────────
// D2: a channel's orders are the same figure the Sales page and the Overview use (chMap[…].orders, vendor-central and
// quick-commerce units counted as orders, Flipkart with its estimated days). The previous period comes from the same
// payload's own previous-period fields, which unitsAsOrders already put on the same basis; null where there is none.
export function channelOrders(data, id) {
  const c = AD_CHANNELS.find(x => x.id === id)
  if (!c || !data) return { cur: null, prev: null }
  const cur = data.chMap?.[c.sales]?.orders
  let prev = null
  if (id === 'D2C') prev = data.shopify?.prevOrders
  else if (id === 'Amazon') prev = data.amzSC?.prevOrders != null ? num(data.amzSC.prevOrders) + num(data.amzVC?.prevUnits) : null
  else if (id === 'Flipkart') prev = data.flipkart?.prevOrders
  else if (id === 'Myntra') prev = data.myntra?.prevOrders
  else if (id === 'Blinkit') prev = data.blinkit?.prevOrders
  else if (id === 'Zepto') prev = data.zepto?.prevOrders
  else if (id === 'Instamart') prev = data.instamart?.prevOrders
  else if (id === 'CRED') prev = data.cred?.prevOrders
  return { cur: has(cur) ? +cur : null, prev: has(prev) && +prev > 0 ? +prev : null }
}

export const pctChange = (cur, prev) => (has(cur) && has(prev) && prev > 0 ? (cur - prev) / prev * 100 : null)

// ── Channel table (Overall) ─────────────────────────────────────────────────────────────────────────────────────
// totals: ads.totals rows; prevTotals: { platform: { spend } }; netRev: { D2C, Amazon, … } ex-GST sales per channel (as the page's
// platformNetRev); be: { channelId: breakeven ROAS | null }.
export function channelTableRows({ totals = [], prevTotals = {}, netRev = {}, prevNetRev = {}, credSpend = 0, data, be = {}, ordersReady = true, only = null }) {
  const rows = AD_CHANNELS.map(c => {
    const t = totals.filter(x => c.platforms.includes(x.platform))
    const spend = t.reduce((s, x) => s + num(x.spend), 0) + (c.id === 'CRED' ? num(credSpend) : 0)
    const prevSpend = c.platforms.reduce((s, p) => s + num(prevTotals[p]?.spend), 0)
    const clicks = t.reduce((s, x) => s + num(x.clicks), 0), impressions = t.reduce((s, x) => s + num(x.impressions), 0)
    const rev = num(netRev[c.id])
    const o = ordersReady ? channelOrders(data, c.id) : { cur: null, prev: null }
    const roas = spend > 0 && rev > 0 ? rev / spend : 0
    return {
      id: c.id, label: c.label, sub: c.sub, spend, prevSpend: c.id === 'CRED' ? null : prevSpend, rev, prevRev: c.id === 'CRED' || !has(prevNetRev[c.id]) ? null : num(prevNetRev[c.id]), roas, be: be[c.id] ?? null,
      orders: o.cur, prevOrders: o.prev, cpo: o.cur > 0 && spend > 0 ? spend / o.cur : null,
      clicks: c.id === 'CRED' ? null : clicks, impressions: c.id === 'CRED' ? null : impressions,
      ctr: impressions > 0 ? clicks / impressions * 100 : null, cpc: clicks > 0 ? spend / clicks : null,
    }
  }).filter(r => (only ? r.id === only : r.spend > 0 || r.rev > 0 || r.orders > 0))
  rows.sort((a, b) => b.spend - a.spend)
  const spend = rows.reduce((s, r) => s + r.spend, 0), rev = rows.reduce((s, r) => s + r.rev, 0)
  const orders = rows.every(r => r.orders != null) ? rows.reduce((s, r) => s + r.orders, 0) : null
  const prevOrders = rows.every(r => r.prevOrders != null) ? rows.reduce((s, r) => s + r.prevOrders, 0) : null
  const clicks = rows.reduce((s, r) => s + num(r.clicks), 0), impressions = rows.reduce((s, r) => s + num(r.impressions), 0)
  const prevSpendAll = rows.reduce((s, r) => s + num(r.prevSpend), 0)
  const total = { id: 'all', label: only ? `${rows[0]?.label || only} total` : 'All channels', spend, prevSpend: prevSpendAll, rev, prevRev: rows.length && rows.every(r => r.prevRev != null) ? rows.reduce((s, r) => s + r.prevRev, 0) : null, roas: spend > 0 ? rev / spend : 0, orders, prevOrders, cpo: orders > 0 ? spend / orders : null, clicks, impressions, ctr: impressions > 0 ? clicks / impressions * 100 : null, cpc: clicks > 0 ? spend / clicks : null }
  rows.forEach(r => { r.share = spend > 0 ? r.spend / spend * 100 : 0; r.shareRev = rev > 0 ? r.rev / rev * 100 : 0 })
  return { rows, total }
}

// ── Platforms table (D2C: Meta, Google, Additional; Amazon: SP, SB, SD) ───────────────────────────────────────────
export function d2cPlatformRows({ totals = [], prevTotals = {}, shopifyRev = 0, prevShopifyRev = null, additionalSpend = null, be = null, orders = null, prevOrders = null }) {
  const meta = totals.find(t => t.platform === 'Meta') || {}, google = totals.find(t => t.platform === 'Google') || {}
  const addl = num(additionalSpend)
  const ms = num(meta.spend), gs = num(google.spend)
  const adSpend = ms + gs
  const mk = (id, label, sub, t, prev, spend) => {
    const rev = adSpend > 0 ? shopifyRev * (num(t.spend) / adSpend) : 0
    const o = has(orders) ? orders * (adSpend > 0 ? num(t.spend) / adSpend : 0) : null
    const prevAd = num(prevTotals.Meta?.spend) + num(prevTotals.Google?.spend)
    return { id, label, sub, spend, prevSpend: prev, rev, prevRev: has(prevShopifyRev) && prevAd > 0 ? prevShopifyRev * (prev / prevAd) : null, roas: spend > 0 && rev > 0 ? rev / spend : 0, be, orders: o, cpo: o > 0 ? spend / o : null, clicks: num(t.clicks), impressions: num(t.impressions), ctr: num(t.impressions) > 0 ? num(t.clicks) / num(t.impressions) * 100 : null, cpc: num(t.clicks) > 0 ? spend / num(t.clicks) : null, share: 0 }
  }
  const rows = [
    mk('Meta', 'Meta', 'Facebook + Instagram', meta, num(prevTotals.Meta?.spend), ms),
    mk('Google', 'Google', 'Search, PMax, YouTube', google, num(prevTotals.Google?.spend), gs),
  ]
  if (additionalSpend != null) rows.push({ id: 'Additional', label: 'Additional', sub: 'manual marketing spend', spend: addl, prevSpend: null, rev: 0, roas: 0, be: null, orders: null, cpo: null, clicks: null, ctr: null, cpc: null, share: 0, noSales: true })
  const spend = rows.reduce((s, r) => s + r.spend, 0)
  rows.forEach(r => { r.share = spend > 0 ? r.spend / spend * 100 : 0 })
  const clicks = num(meta.clicks) + num(google.clicks), impressions = num(meta.impressions) + num(google.impressions)
  const total = { id: 'all', label: 'D2C total', spend, prevSpend: num(prevTotals.Meta?.spend) + num(prevTotals.Google?.spend), rev: shopifyRev, prevRev: has(prevShopifyRev) ? prevShopifyRev : null, roas: spend > 0 ? shopifyRev / spend : 0, be, orders, prevOrders, cpo: orders > 0 && spend > 0 ? spend / orders : null, clicks, impressions, ctr: impressions > 0 ? clicks / impressions * 100 : null, cpc: clicks > 0 ? spend / clicks : null }
  return { rows, total }
}

const AMZ_TYPES = [['Sponsored Products', 'SP', 'Sponsored Products'], ['Sponsored Brands', 'SB', 'Sponsored Brands'], ['Sponsored Display', 'SD', 'Sponsored Display']]
export function amazonPlatformRows({ byAdType = [] }) {
  const rows = AMZ_TYPES.map(([name, code, sub]) => {
    const r = byAdType.filter(x => x.platform === 'Amazon' && x.adType === name)
    const spend = r.reduce((s, x) => s + num(x.spend), 0), clicks = r.reduce((s, x) => s + num(x.clicks), 0), impressions = r.reduce((s, x) => s + num(x.impressions), 0)
    return { id: code, label: code, sub, spend, prevSpend: null, rev: null, roas: null, be: null, orders: null, cpo: null, clicks, impressions, ctr: impressions > 0 ? clicks / impressions * 100 : null, cpc: clicks > 0 ? spend / clicks : null, share: 0 }
  }).filter(r => r.spend > 0)
  const other = byAdType.filter(x => x.platform === 'Amazon' && !AMZ_TYPES.some(a => a[0] === x.adType))
  if (other.length) { const spend = other.reduce((s, x) => s + num(x.spend), 0); if (spend > 0) rows.push({ id: 'Other', label: 'Other', sub: 'other ad types', spend, prevSpend: null, rev: null, roas: null, be: null, orders: null, cpo: null, clicks: other.reduce((s, x) => s + num(x.clicks), 0), impressions: 0, ctr: null, cpc: null, share: 0 }) }
  const spend = rows.reduce((s, r) => s + r.spend, 0)
  rows.forEach(r => { r.share = spend > 0 ? r.spend / spend * 100 : 0 })
  const clicks = rows.reduce((s, r) => s + num(r.clicks), 0), impressions = rows.reduce((s, r) => s + num(r.impressions), 0)
  return { rows, total: { id: 'all', label: 'Amazon ads', spend, prevSpend: null, rev: null, roas: null, orders: null, cpo: null, clicks, impressions, ctr: impressions > 0 ? clicks / impressions * 100 : null, cpc: clicks > 0 ? spend / clicks : null } }
}

// ── Daily chart ─────────────────────────────────────────────────────────────────────────────────────────────────
// dailyArr: [{ date, spend, revenue }] ; prevDaily: [{ date, spend }] (spend only: revenue of the previous period is gross, not ex GST).
export function chartSeries(dailyArr, prevDaily, metric, gran = 'daily', pendingAfter = null, today = istTodayStr()) {
  const keyOf = d => {
    if (gran === 'weekly') { const x = new Date(d + 'T00:00:00'); const day = x.getDay(); x.setDate(x.getDate() - (day === 0 ? 6 : day - 1)); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
    if (gran === 'monthly') return d.slice(0, 7)
    return d
  }
  const agg = rows => { const m = new Map(); rows.forEach(r => { const k = keyOf(r.date); const o = m.get(k) || { key: k, spend: 0, revenue: 0, pending: false }; o.spend += num(r.spend); o.revenue += num(r.revenue); if (pendingAfter && r.date > pendingAfter) o.pending = true; m.set(k, o) }); return [...m.values()].sort((a, b) => a.key.localeCompare(b.key)) }
  const cur = agg(dailyArr || [])
  const prv = prevDaily && prevDaily.length ? agg(prevDaily) : null
  const val = o => metric === 'revenue' ? (o.pending ? null : o.revenue) : metric === 'roas' ? (o.pending ? null : o.spend > 0 ? o.revenue / o.spend : null) : o.spend
  const points = cur.map((o, i) => ({ key: o.key, value: val(o), pending: o.pending, prev: metric === 'spend' && prv && prv[i] ? prv[i].spend : null, prevKey: prv && prv[i] ? prv[i].key : null, partial: gran === 'daily' && cur.length > 1 && i === cur.length - 1 && o.key === today }))
  // Round 5 item 6: today (IST) is partial: drawn with the estimated-days pattern, never the highest / lowest day.
  const vals = points.filter(p => !p.partial).map(p => p.value).filter(v => v != null)
  return { points, hi: vals.length ? Math.max(...vals) : null, lo: vals.length ? Math.min(...vals) : null }
}

// nice axis ticks up to max (4 divisions)
export function niceTicks(max, n = 4) {
  if (!(max > 0)) return { max: 1, ticks: [0, 1] }
  const raw = max / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag
  const top = Math.ceil(max / step) * step
  const ticks = []; for (let v = 0; v <= top + step / 1000; v += step) ticks.push(+v.toFixed(6))
  return { max: top, ticks }
}

// ── Pacing + last 6 months ──────────────────────────────────────────────────────────────────────────────────────
// spent: month to date spend of the tab's series; lastMonth: previous month's full spend (monthly table); asked only for a current-month range.
export function pacingBox({ spent, daysElapsed, daysInMonth, lastMonth, monthLabel, lastLabel }) {
  if (!(spent > 0) || !(daysElapsed > 0)) return null
  const run = spent / daysElapsed
  const projected = run * daysInMonth
  return { spent, daysElapsed, daysInMonth, run, projected, lastMonth: lastMonth > 0 ? lastMonth : null, vsLast: lastMonth > 0 ? (projected - lastMonth) / lastMonth * 100 : null, monthLabel, lastLabel }
}

// ── Campaigns ───────────────────────────────────────────────────────────────────────────────────────────────────
// campaigns: ads.campaigns rows (live; platform, campaign, spend, clicks, impressions, ctr, cpc, prevSpend, products[], categories[], nPlatform)
// productRows: page product rows { category, subCategory, spend, revenue, roas }; beByProd: { subCategory: breakeven | null }
// flagsByKey: from computeAdsRules ('category::subCategory' → ['loss', 'nosales', 'roasdown'])
const splitList = arr => (arr || []).flatMap(s => String(s).split(/\s*,\s*/)).map(s => s.trim()).filter(Boolean)
export function campaignRows({ campaigns = [], platforms = null, productRows = [], beByProd = null, flagsByKey = {}, prevByProd = null }) {
  const byKey = new Map(productRows.map(r => [`${r.category}::${r.subCategory}`, r]))
  const bySub = new Map(); productRows.forEach(r => { const a = bySub.get(r.subCategory) || []; a.push(r); bySub.set(r.subCategory, a) })
  const rows = campaigns.filter(c => (!platforms || platforms.includes(c.platform)) && c.spend > 0).map(c => {
    const prods = [...new Set(splitList(c.products))]
    const cats = splitList(c.categories)
    let prow = null
    if (prods.length === 1) {
      const k = `${cats[0]}::${prods[0]}`
      prow = byKey.get(k) || (bySub.get(prods[0]) || [])[0] || null
    }
    const flagIds = prow ? (flagsByKey[`${prow.category}::${prow.subCategory}`] || []) : []
    const be = prow && beByProd ? beByProd[prow.subCategory] ?? null : null
    const prevP = prow && prevByProd ? prevByProd[prow.subCategory] : null
    return {
      key: `${c.platform}|${c.adType}|${c.campaign}`, platform: c.platform, adType: c.adType, name: c.campaign, spend: c.spend, prevSpend: has(c.prevSpend) ? c.prevSpend : null,
      clicks: c.clicks, impressions: c.impressions, ctr: c.ctr, cpc: c.cpc, cpm: c.impressions > 0 ? c.spend / c.impressions * 1000 : null,
      products: prods, productCount: prods.length, linked: prods.length > 0, category: cats[0] || null, categories: cats,
      productRoas: prow && prow.roas > 0 ? prow.roas : prow ? 0 : null, be, flagIds, hasProductRow: !!prow, prevRoas: prevP && prevP.spend > 0 ? prevP.revenue / prevP.spend : null,
    }
  })
  rows.sort((a, b) => b.spend - a.spend)
  return rows
}
export function campaignPills(rows) {
  const count = f => rows.filter(f).length
  return [
    { id: 'all', label: 'All', n: rows.length, test: () => true },
    { id: 'loss', label: 'Spending at a loss', n: count(r => r.flagIds.includes('loss')), test: r => r.flagIds.includes('loss') },
    { id: 'nosales', label: 'Spend, no sales', n: count(r => r.flagIds.includes('nosales')), test: r => r.flagIds.includes('nosales') },
    { id: 'roasdown', label: 'ROAS down ≥ 20%', n: count(r => r.flagIds.includes('roasdown')), test: r => r.flagIds.includes('roasdown') },
    { id: 'unlinked', label: 'Not linked to a product', n: count(r => !r.linked), test: r => !r.linked },
  ]
}

// ── Products table ──────────────────────────────────────────────────────────────────────────────────────────────
export function productPills(rows, flagsByKey) {
  const flags = r => flagsByKey[`${r.category}::${r.subCategory}`] || []
  const c = id => rows.filter(r => flags(r).includes(id)).length
  return [
    { id: 'all', label: 'All', n: rows.length },
    { id: 'loss', label: 'Spending at a loss', n: c('loss') },
    { id: 'nosales', label: 'Spend, no sales', n: c('nosales') },
    { id: 'roasdown', label: 'ROAS down ≥ 20%', n: c('roasdown') },
  ]
}

// ── Last 6 months ───────────────────────────────────────────────────────────────────────────────────────────────
// table: monthlyTable() result; value(rowCell) → number for the chosen metric. The last month is "so far" with a projection at its run rate.
export function monthValue(cell, metric) {
  if (!cell) return null
  if (metric === 'spend') return cell.spend
  if (metric === 'revenue') return cell.rev
  return cell.spend > 0 ? cell.rev / cell.spend : null
}
export function projectLast(value, win) {
  if (!(value > 0) || !win || !(win.toDay > 0) || win.toDay >= win.daysInLast) return null
  return value / win.toDay * win.daysInLast
}
