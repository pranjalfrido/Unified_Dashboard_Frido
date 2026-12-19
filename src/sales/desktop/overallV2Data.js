// Pure data for the desktop Sales > Overall sections (movers, category mix, best sellers, where, detail heat table).
// Everything is computed from the /api/bq payload the page already has, plus the previous-period summary the page already
// fetches (useSalesPrev). No new queries.
import { productRows } from '../../overview/desktop/productsStatesData.js'
import { channelName } from '../../overview/desktop/channelsData.js'

export const titleCase = s => (s ? s.toLowerCase().replace(/(^|[\s&(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : s)
const lostOf = v => (v ? (v.cancelRev || 0) + (v.rtoRev || 0) + (v.cirRev || 0) + (v.returnRev || 0) : 0)
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0)

// ── SKU aggregation (skuRows is per SKU × channel) ──
export function skuTotals(skuRows = []) {
  const m = {}
  for (const r of skuRows) {
    const k = r.sku || 'Unknown'
    const e = m[k] || (m[k] = { sku: k, category: r.category, subCategory: r.subCategory, rev: 0, units: 0, lost: 0, top: -Infinity })
    e.rev += num(r.rev); e.units += num(r.units)
    e.lost += num(r.cancel_rev) + num(r.rto_rev) + num(r.cir_rev) + num(r.return_rev)
    if (num(r.rev) > e.top) { e.top = num(r.rev); e.category = r.category; e.subCategory = r.subCategory }
  }
  return m
}
// Small previous-period copy: SKU → revenue
export const skuRevMap = (skuRows = []) => { const m = {}; for (const r of skuRows) m[r.sku || 'Unknown'] = (m[r.sku || 'Unknown'] || 0) + num(r.rev); return m }

// ── Movers ──
// kind: 'products' (sub-category) | 'categories' | 'skus'. Each item: { key, name, sub, rev, prev, change, pct, isNew, returnPct }.
export function moverItems(kind, { subCatMap = {}, subCatPrevMap = {}, catMap = {}, catPrevMap = {}, skuRows = [], prevSkuRev = null }) {
  const items = []
  if (kind === 'products') {
    for (const k of new Set([...Object.keys(subCatMap), ...Object.keys(subCatPrevMap)])) {
      const [cat, sub] = k.split('::'); if (!sub || sub === 'Others' || cat === 'Others') continue
      const v = subCatMap[k], rev = num(v?.rev), prev = num(subCatPrevMap[k])
      items.push({ key: k, name: sub, sub: cat, rev, prev, returnPct: v?.rev > 0 ? lostOf(v) / v.rev * 100 : null })
    }
  } else if (kind === 'categories') {
    for (const k of new Set([...Object.keys(catMap), ...Object.keys(catPrevMap)])) {
      if (k === 'Others') continue
      const v = catMap[k], rev = num(v?.rev), prev = num(catPrevMap[k])
      items.push({ key: k, name: k, sub: '', rev, prev, returnPct: v?.rev > 0 ? lostOf(v) / v.rev * 100 : null })
    }
  } else {
    const cur = skuTotals(skuRows)
    const prevM = prevSkuRev || {}
    for (const k of new Set([...Object.keys(cur), ...Object.keys(prevM)])) {
      const e = cur[k]
      items.push({ key: k, name: e?.subCategory || k, sub: `${e?.category || ''}${e ? ' · ' : ''}${k}`.replace(/^ · /, ''), rev: num(e?.rev), prev: num(prevM[k]), returnPct: e?.rev > 0 ? e.lost / e.rev * 100 : null })
    }
  }
  return items.map(i => ({ ...i, change: i.rev - i.prev, pct: i.prev > 0 ? (i.rev - i.prev) / i.prev * 100 : null, isNew: i.prev <= 0 && i.rev > 0 }))
}

export function topMovers(items, n = 5) {
  const growing = items.filter(i => i.change > 0).sort((a, b) => b.change - a.change).slice(0, n)
  const falling = items.filter(i => i.change < 0).sort((a, b) => a.change - b.change).slice(0, n)
  const maxG = growing[0]?.change || 1, maxF = Math.abs(falling[0]?.change || 1)
  return { growing: growing.map(i => ({ ...i, bar: i.change / maxG })), falling: falling.map(i => ({ ...i, bar: Math.abs(i.change) / maxF })) }
}

// ── Category mix ──
export function categoryMix({ catMap = {}, catPrevMap = {}, subCatMap = {}, subCatPrevMap = {} }) {
  const curTot = Object.values(catMap).reduce((s, v) => s + num(v?.rev), 0)
  const prevTot = Object.values(catPrevMap).reduce((s, v) => s + num(v), 0)
  const topProd = {}
  for (const [k, v] of Object.entries(subCatMap)) { const [c, s] = k.split('::'); if (!s || s === 'Others') continue; if (!topProd[c] || num(v.rev) > topProd[c].rev) topProd[c] = { name: s, rev: num(v.rev) } }
  const rows = Object.entries(catMap).filter(([, v]) => num(v?.rev) > 0).map(([k, v]) => {
    const prev = num(catPrevMap[k]), share = curTot > 0 ? v.rev / curTot * 100 : 0, pshare = prevTot > 0 ? prev / prevTot * 100 : null
    return { name: k, rev: v.rev, share, prevShare: pshare, shareChange: pshare == null ? null : share - pshare, growth: prev > 0 ? (v.rev - prev) / prev * 100 : null, top: topProd[k]?.name || '' }
  }).sort((a, b) => b.rev - a.rev)
  const main = rows.slice(0, rows.length > 8 ? rows.length - 3 : rows.length), folded = rows.slice(main.length)
  const prevBar = Object.entries(catPrevMap).filter(([, v]) => num(v) > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: k, share: prevTot > 0 ? v / prevTot * 100 : 0 }))
  const biggestGain = rows.filter(r => r.shareChange != null).sort((a, b) => b.shareChange - a.shareChange)[0]
  const biggestLoss = rows.filter(r => r.shareChange != null).sort((a, b) => a.shareChange - b.shareChange)[0]
  const subRows = Object.entries(subCatMap).filter(([k, v]) => !k.endsWith('::Others') && num(v?.rev) > 0).map(([k, v]) => {
    const [c, s] = k.split('::'), prev = num(subCatPrevMap[k])
    return { name: s, category: c, rev: v.rev, share: curTot > 0 ? v.rev / curTot * 100 : 0, growth: prev > 0 ? (v.rev - prev) / prev * 100 : null }
  }).sort((a, b) => b.rev - a.rev)
  return { total: curTot, prevTotal: prevTot, rows: main, folded, foldedRev: folded.reduce((s, r) => s + r.rev, 0), foldedShare: folded.reduce((s, r) => s + r.share, 0),
    cur: rows.map(r => ({ name: r.name, share: r.share })), prev: prevBar, biggestGain, biggestLoss, subRows: subRows.slice(0, 9), subMore: Math.max(0, subRows.length - 9) }
}

// ── Best sellers ──
export function bestSellers(kind, { skuRows = [], subCatMap = {}, subCatPrevMap = {}, prevSkuRev = null, totalRev = 0, noPrev = false }) {
  let list
  if (kind === 'products') {
    list = productRows({ skuRows, subCatMap, subCatPrevMap, totalRev }).rows.map(r => ({ key: r.key, name: r.name, sub: r.category, rev: r.value, delta: r.delta, isNew: !noPrev && (subCatPrevMap[r.key] == null || subCatPrevMap[r.key] <= 0) }))
  } else {
    const t = skuTotals(skuRows), pm = prevSkuRev || {}
    list = Object.values(t).sort((a, b) => b.rev - a.rev).map(e => ({ key: e.sku, name: e.subCategory || e.sku, sub: `${e.category || ''} · ${e.sku}`, rev: e.rev, delta: pm[e.sku] > 0 ? (e.rev - pm[e.sku]) / pm[e.sku] * 100 : null, isNew: !noPrev && !(pm[e.sku] > 0) }))
  }
  const top = list.slice(0, 10)
  const topRev = top.reduce((s, r) => s + r.rev, 0)
  return { rows: top.map(r => ({ ...r, share: totalRev > 0 ? r.rev / totalRev * 100 : 0, bar: top[0]?.rev > 0 ? r.rev / top[0].rev : 0 })), topShare: totalRev > 0 ? topRev / totalRev * 100 : 0,
    fell: top.filter(r => r.delta != null && r.delta < 0).length, grew: top.filter(r => r.delta != null && r.delta > 0).length }
}

// ── Where ──
// Region and tier changes use the previous period's own rows (kept from the previous-period payload).
export function regionBar({ regionRows = [], prevRegionRows = null }) {
  const tot = regionRows.reduce((s, r) => s + num(r.rev), 0), ptot = (prevRegionRows || []).reduce((s, r) => s + num(r.rev), 0)
  return regionRows.filter(r => num(r.rev) > 0).sort((a, b) => b.rev - a.rev).map(r => {
    const share = tot > 0 ? r.rev / tot * 100 : 0, p = (prevRegionRows || []).find(x => x.region === r.region)
    return { name: r.region === 'Northeast' ? 'NE' : r.region, rev: r.rev, share, shareChange: p && ptot > 0 ? share - p.rev / ptot * 100 : null, growth: p && num(p.rev) > 0 ? (r.rev - p.rev) / p.rev * 100 : null }
  })
}
export function tierRowsV2({ tierRows = [], prevTierRows = null }) {
  const tot = tierRows.reduce((s, r) => s + num(r.rev), 0), ptot = (prevTierRows || []).reduce((s, r) => s + num(r.rev), 0)
  return tierRows.map(r => { const p = (prevTierRows || []).find(x => String(x.tier) === String(r.tier)); return {
    tier: String(r.tier), label: r.label, rev: r.rev, orders: r.orders, units: r.units, share: tot > 0 ? r.rev / tot * 100 : 0, aov: r.orders > 0 ? r.rev / r.orders : null,
    delta: p && p.rev > 0 ? (r.rev - p.rev) / p.rev * 100 : null, ptotShare: p && ptot > 0 ? p.rev / ptot * 100 : null } })
}
export function cityItems({ cityRows = [], cityPrevMap = {} }) {
  return cityRows.filter(c => num(c.rev) > 0).map(c => ({ name: titleCase(c.city), state: titleCase(c.state || ''), rev: c.rev, orders: c.orders, delta: cityPrevMap[c.city] > 0 ? (c.rev - cityPrevMap[c.city]) / cityPrevMap[c.city] * 100 : null })).sort((a, b) => b.rev - a.rev)
}

// State tile map (positions read from the approved mockup: 51 px pitch, 46 px tiles, viewBox 459 × 367).
export const STATE_TILES = [['JK','JAMMU & KASHMIR',153,0],['HP','HIMACHAL PRADESH',153,51],['PB','PUNJAB',102,51],['UK','UTTARAKHAND',204,51],['RJ','RAJASTHAN',51,102],['HR','HARYANA',102,102],['DL','DELHI',153,102],['UP','UTTAR PRADESH',204,102],['BR','BIHAR',255,102],['SK','SIKKIM',306,51],['AS','ASSAM',357,102],['AR','ARUNACHAL PRADESH',408,51],['NL','NAGALAND',408,102],['GJ','GUJARAT',0,153],['MP','MADHYA PRADESH',102,153],['CG','CHHATTISGARH',153,153],['JH','JHARKHAND',204,153],['WB','WEST BENGAL',255,153],['ML','MEGHALAYA',306,153],['MN','MANIPUR',357,153],['MZ','MIZORAM',357,204],['TR','TRIPURA',306,204],['MH','MAHARASHTRA',51,204],['TG','TELANGANA',102,204],['OD','ODISHA',153,204],['GA','GOA',0,255],['KA','KARNATAKA',51,255],['AP','ANDHRA PRADESH',102,255],['KL','KERALA',51,306],['TN','TAMIL NADU',102,306],['PY','PUDUCHERRY',153,306]]
// States the payload names differently from the tiles
const STATE_ALIAS = { 'NEW DELHI': 'DELHI', AP: 'ANDHRA PRADESH', MP: 'MADHYA PRADESH', UP: 'UTTAR PRADESH', PB: 'PUNJAB' }
export function stateTileValues({ stateMap = {}, statePrevMap = {} }) {
  const cur = {}, prev = {}
  for (const [k, v] of Object.entries(stateMap)) { const n = STATE_ALIAS[k] || k; cur[n] = (cur[n] || 0) + num(v?.rev) }
  for (const [k, v] of Object.entries(statePrevMap)) { const n = STATE_ALIAS[k] || k; prev[n] = (prev[n] || 0) + num(v) }
  return { cur, prev }
}

// ── Detail: revenue by channel, day by day ──
// mode 'gross' | 'net' | 'units'. Net per day = the channel's gross × its own netRev ÷ rev (same rule as the Overview), never the cached `_net`.
// Weekly / monthly / quarterly group the days. Returns { cols: [{key,label}], rows: [{key,name,cells[],total}], totals[] }.
export function heatTable({ dailyArr = [], chMap = {}, mode = 'net', group = 'daily' }) {
  const keys = Object.keys(chMap).filter(k => num(chMap[k]?.rev) > 0).sort((a, b) => num(chMap[b].rev) - num(chMap[a].rev))
  const ratio = k => (chMap[k]?.rev > 0 && chMap[k]?.netRev != null ? chMap[k].netRev / chMap[k].rev : 1)
  const bucket = d => {
    const dt = new Date(`${d}T00:00:00Z`)
    if (group === 'weekly') { const w = new Date(dt); w.setUTCDate(w.getUTCDate() - ((w.getUTCDay() + 6) % 7)); return w.toISOString().slice(0, 10) }
    if (group === 'monthly') return d.slice(0, 7)
    if (group === 'quarterly') return `${dt.getUTCFullYear()}-Q${Math.floor(dt.getUTCMonth() / 3) + 1}`
    return d
  }
  const cols = [], idx = {}
  for (const d of dailyArr) { const b = bucket(d.date); if (!(b in idx)) { idx[b] = cols.length; cols.push({ key: b, first: d.date }) } }
  const rows = keys.map(k => {
    const cells = cols.map(() => 0)
    for (const d of dailyArr) {
      const b = idx[bucket(d.date)]
      cells[b] += mode === 'units' ? num(d[`${k}_u`]) : mode === 'net' ? num(d[k]) * ratio(k) : num(d[k])
    }
    return { key: k, name: channelName(k), cells, total: cells.reduce((s, v) => s + v, 0) }
  })
  const totals = cols.map((_, i) => rows.reduce((s, r) => s + r.cells[i], 0))
  return { cols, rows, totals, grand: totals.reduce((s, v) => s + v, 0) }
}
