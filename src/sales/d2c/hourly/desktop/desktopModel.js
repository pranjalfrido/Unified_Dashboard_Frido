// Sales > D2C > Hourly, desktop (live D2C page style): every number and sentence the desktop page shows, as pure functions of
// the /api/bq d2c_hourly payload + hourRows(). Unit-tested in desktopModel.test.js. The phone layout keeps using insights.js.
import { fmt, fmtN } from '../../../../overview/desktop/money.js'
import { HOURLY_THRESHOLDS as T } from '../thresholds.js'
import { pct, istHour, istClock, hourLabel, hourRange, shortDate } from '../hourlyModel.js'
import { projection, paceRatio, minutesIn, sourceView, paymentView } from '../insights.js'

export const rupees = v => `₹${Math.round(v || 0).toLocaleString('en-IN')}`
const pn = data => (data.isToday ? 'yesterday' : shortDate(data.prevDate))
const sgn = (v, f) => `${v >= 0 ? '+' : '−'}${f(Math.abs(v))}`
export const ptText = v => (v == null ? '—' : Math.abs(v) < 0.05 ? '0.0 pt' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} pt`)

// ── Hero ──────────────────────────────────────────────────────────────────────────────────────────────
export function heroView(data) {
  const t = data.totals
  const proj = projection(data)
  return {
    rev: t.cur.rev, orders: t.cur.orders, units: t.cur.units,
    delta: pct(t.cur.rev, t.cmp.rev), cmpRev: t.cmp.rev, prevName: pn(data),
    pace: proj && {
      projected: proj.projected,
      vsClose: pct(proj.projected, proj.prevClose),
      prevClose: proj.prevClose,
      donePct: Math.min(100, proj.donePct),
      closePct: proj.projected > 0 ? Math.min(100, proj.prevClose / Math.max(proj.projected, proj.prevClose) * 100) : null,
      fillPct: Math.min(100, t.cur.rev / Math.max(proj.projected, proj.prevClose, 1) * 100),
      projPct: Math.min(100, proj.projected / Math.max(proj.projected, proj.prevClose, 1) * 100),
      hoursLeft: proj.hoursLeft,
      toBeat: Math.max(0, proj.prevClose - t.cur.rev),
    },
  }
}

// ── KPI strip (5 columns, like the D2C hero) ─────────────────────────────────────────────────────────
export function kpiStrip(data) {
  const { cur, cmp } = data.totals
  const p = pn(data)
  const pre = (data.payment || []).find(x => x.key === 'Prepaid') || { orders: 0, prevOrders: 0 }
  const preShare = cur.orders ? pre.orders / cur.orders * 100 : 0
  const preShareP = cmp.orders ? pre.prevOrders / cmp.orders * 100 : 0
  const sameTime = data.isToday ? ` ${p} at this time` : ` on ${p}`
  return [
    { key: 'orders', label: 'Orders', value: fmtN(cur.orders), delta: pct(cur.orders, cmp.orders), was: `was ${fmtN(cmp.orders)}`, tip: `Orders so far (cancelled included), vs${sameTime}.` },
    { key: 'aov', label: 'AOV', value: rupees(cur.aov), delta: pct(cur.aov, cmp.aov), was: `was ${rupees(cmp.aov)}`, tip: 'Average order value: revenue ÷ orders.' },
    { key: 'units', label: 'Units', value: fmtN(cur.units), delta: pct(cur.units, cmp.units), was: `was ${fmtN(cmp.units)}`, tip: 'Units on those orders.' },
    { key: 'cancel', label: 'Cancelled', value: fmt(cur.cRev), delta: pct(cur.cRev, cmp.cRev), lower: true, was: `was ${fmt(cmp.cRev)} · lower is better`, tip: `Revenue of orders cancelled so far (${fmtN(cur.cOrders)} orders). They are part of the revenue above, as on the D2C tab.` },
    { key: 'prepaid', label: 'Prepaid share', value: `${preShare.toFixed(1)}%`, delta: preShare - preShareP, unit: 'pts', none: true, was: `was ${preShareP.toFixed(1)}%`, tip: 'Prepaid orders as a share of all orders. Change is in points. Payment type is not split by hour, so it cannot be charted.' },
  ]
}

// ── Chart series ──────────────────────────────────────────────────────────────────────────────────────
// Per hour, for each chartable metric: today (finished hours, solid), yesterday (all 24 h, dashed) and today's projection
// (today only: from the last finished hour through the hour still filling to midnight, dotted). Hourly or cumulative.
const ADD = { rev: ['rev', 'prevRev'], orders: ['orders', 'prevOrders'], units: ['units', 'prevUnits'], cancel: ['cRev', 'prevCRev'] }
const TOT = { rev: 'rev', orders: 'orders', units: 'units', cancel: 'cRev' }
export const CHART_METRICS = {
  rev: { label: 'revenue', fmt, axis: fmt },
  orders: { label: 'orders', fmt: fmtN, axis: fmtN },
  aov: { label: 'AOV', fmt: rupees, axis: rupees },
  units: { label: 'units', fmt: fmtN, axis: fmtN },
  cancel: { label: 'cancelled revenue', fmt, axis: fmt },
}
const ratioOf = (data, k) => { const t = data.totals; return data.isToday && t.cmp[TOT[k]] > 0 ? t.cur[TOT[k]] / t.cmp[TOT[k]] : null }

function additive(data, rows, k, cumulative) {
  const [ck, pk] = ADD[k]
  const r = ratioOf(data, k)
  const lastDone = data.isToday ? rows.reduce((a, x) => (x.live && !x.inProgress ? x.hour : a), -1) : 23
  // Yesterday's part of the filling hour already inside "yesterday at this time": the hero's projection only scales what is left of it.
  const prevDone = rows.reduce((a, x) => (x.hour <= lastDone ? a + (x[pk] || 0) : a), 0)
  const prevHourSoFar = data.isToday ? Math.max(0, (data.totals.cmp[TOT[k]] || 0) - prevDone) : 0
  let c = 0, pc = 0, j = null
  return rows.map(x => {
    const cur = x[ck] || 0, prev = x[pk] || 0
    const done = x.live && !x.inProgress
    if (done) c += cur
    pc += prev
    // projected value of this hour: the hour still filling = what it has + the rest of yesterday's hour × pace; later hours = yesterday's × pace.
    // Same maths as the hero, so the cumulative line ends on the projected day total.
    const full = r == null || x.hour <= lastDone ? null : x.inProgress ? cur + Math.max(0, prev - prevHourSoFar) * r : prev * r
    if (cumulative) {
      if (x.hour === lastDone && r != null) j = c
      else if (full != null) j = (j ?? c) + full
    }
    const projVal = cumulative ? (full != null || (x.hour === lastDone && r != null) ? j : null) : (full != null ? full : x.hour === lastDone && r != null ? cur : null)
    return { cur: done || !data.isToday ? (cumulative ? c : cur) : null, prev: cumulative ? pc : prev, proj: projVal }
  })
}

export function chartSeries(data, rows, key = 'rev', cumulative = false) {
  let vals
  if (key === 'aov') {
    const R = additive(data, rows, 'rev', cumulative), O = additive(data, rows, 'orders', cumulative)
    const div = (a, b) => (a != null && b ? a / b : null)
    vals = R.map((x, i) => ({ cur: div(x.cur, O[i].cur), prev: div(x.prev, O[i].prev), proj: div(x.proj, O[i].proj) }))
  } else vals = additive(data, rows, key, cumulative)
  const series = rows.map((x, i) => ({ hour: x.hour, ...vals[i] }))
  const m = CHART_METRICS[key]
  const metric = { key, label: m.label, fmt: m.fmt, axis: m.axis, cur: r => r.cur, prev: r => r.prev, proj: data.isToday ? r => r.proj : null }
  // Best / weakest finished hour (hourly view, 3+ finished hours with a value): a dot each, and a note vs the hourly average.
  let marks = { best: null, low: null }
  const fin = series.map((r, i) => [r.cur, i]).filter(([v]) => v != null && v > 0)
  if (!cumulative && fin.length >= 3) {
    const avg = fin.reduce((a, [v]) => a + v, 0) / fin.length
    const best = fin.reduce((a, b) => (b[0] > a[0] ? b : a)), low = fin.reduce((a, b) => (b[0] < a[0] ? b : a))
    marks = {
      best: { i: best[1], pct: (best[0] / avg - 1) * 100, title: `${hourRange(best[1])} best hour` },
      low: { i: low[1], pct: (low[0] / avg - 1) * 100, title: `${hourRange(low[1])} weakest hour` },
    }
  }
  const nowAt = data.isToday && data.cutoff ? istHour(data.cutoff) + (minutesIn(data) || 0) / 60 : null
  return { series, metric, marks, now: nowAt }
}

// ── Hour by hour ──────────────────────────────────────────────────────────────────────────────────────
export function hourTable(data, rows) {
  const list = rows.filter(r => r.live && (r.orders || r.prevOrders || r.inProgress))
  const maxRev = Math.max(1, ...list.map(r => Math.max(r.rev, r.prevRev)))
  const maxOrd = Math.max(1, ...list.map(r => Math.max(r.orders, r.prevOrders)))
  const m = minutesIn(data)
  let cum = 0, pcum = 0
  const out = list.map(r => {
    cum += r.rev; pcum += r.prevRev
    return { ...r, cumRev: cum, prevCumRev: pcum, barRev: r.rev / maxRev, tickRev: r.prevRev / maxRev, barOrd: r.orders / maxOrd, tickOrd: r.prevOrders / maxOrd, minutes: r.inProgress ? m : null, deltaOrd: r.inProgress ? null : pct(r.orders, r.prevOrders), deltaRev: r.inProgress ? null : pct(r.rev, r.prevRev) }
  })
  const t = data.totals
  return { rows: out, total: { orders: t.cur.orders, rev: t.cur.rev, prevRev: t.cmp.rev, prevOrders: t.cmp.orders, aov: t.cur.aov, deltaRev: pct(t.cur.rev, t.cmp.rev), deltaOrd: pct(t.cur.orders, t.cmp.orders) } }
}

// ── Top movers: biggest ₹ change vs yesterday at the same time ────────────────────────────────────────
export const MOVER_KINDS = [['products', 'Products'], ['hours', 'Hours'], ['sources', 'Sources']]
export function moverItems(data, rows, kind) {
  let items
  if (kind === 'hours') {
    items = rows.filter(r => r.live && !r.inProgress && (r.rev || r.prevRev)).map(r => ({ key: `h${r.hour}`, name: hourRange(r.hour), sub: `${fmtN(r.orders)} orders vs ${fmtN(r.prevOrders)}`, rev: r.rev, prev: r.prevRev }))
  } else if (kind === 'sources') {
    items = sourceView(data).rows.map(s => ({ key: s.key, name: s.name, sub: `${fmtN(s.orders)} orders vs ${fmtN(s.prevOrders)}`, rev: s.rev, prev: s.prevRev }))
  } else {
    items = (data.productMovers || data.products || []).map(p => ({ key: p.sku, name: p.family || p.title, sub: [p.variant, p.sku].filter(Boolean).join(' · '), rev: p.value, prev: p.prevValue, sku: p.sku }))
  }
  return items.map(i => ({ ...i, change: i.rev - i.prev, pct: pct(i.rev, i.prev), isNew: !i.prev && i.rev > 0 })).filter(i => i.change !== 0)
}
// The footer line under Top movers: how the list is worked out, for the toggle that is on.
export function moverMethod(data, kind) {
  const pn = data.isToday ? 'yesterday' : shortDate(data.prevDate)
  const upTo = data.isToday ? ` till ${istClock(data.cutoff) || 'now'}` : ''
  const vs = data.isToday ? `${pn} up to the same minute` : `${pn} (full day)`
  const tail = 'Top 5 rises and top 5 falls by ₹, so small items with big % swings don\'t crowd the list.'
  if (kind === 'hours') return `Change = each finished hour's revenue minus the same hour ${data.isToday ? pn : `on ${pn}`}${data.isToday ? ' (the hour still filling is left out)' : ''}. ${tail}`
  if (kind === 'sources') return `Change = revenue by traffic source${upTo} minus ${vs}. ${tail}`
  return `Change = product sales per variant (SKU)${upTo} minus ${vs}. "new" = no sales ${data.isToday ? `${pn} by this time` : `on ${pn}`}. ${tail}`
}
export function topMovers(items, n = 5) {
  const g = items.filter(i => i.change > 0).sort((a, b) => b.change - a.change).slice(0, n)
  const f = items.filter(i => i.change < 0).sort((a, b) => a.change - b.change).slice(0, n)
  const max = Math.max(1, ...g.map(i => i.change), ...f.map(i => -i.change))
  const withBar = l => l.map(i => ({ ...i, bar: Math.abs(i.change) / max }))
  return { growing: withBar(g), falling: withBar(f) }
}

// ── Mix (traffic / payment): yesterday vs today shares, a table, one sentence ─────────────────────────
// list: [{ key, name, rev, prevRev, orders, prevOrders }]. Shares are of the list's own total; yesterday = up to the same minute.
export function mixView(list, { top = 5, kindPlural = 'sources' } = {}) {
  const cur = list.reduce((a, x) => a + x.rev, 0), prev = list.reduce((a, x) => a + x.prevRev, 0)
  const all = list.map(x => {
    const share = cur ? x.rev / cur * 100 : 0
    const prevShare = prev ? x.prevRev / prev * 100 : 0
    return { ...x, share, prevShare, shareChange: prev ? share - prevShare : null, growth: pct(x.rev, x.prevRev), aov: x.orders ? x.rev / x.orders : 0 }
  }).sort((a, b) => b.rev - a.rev || b.prevRev - a.prevRev)
  const rows = all.slice(0, top), folded = all.slice(top)
  const foldRow = arr => ({ name: `${arr.length} smaller ${kindPlural}`, share: arr.reduce((a, x) => a + x.share, 0), prevShare: arr.reduce((a, x) => a + x.prevShare, 0) })
  const barCur = [...rows.map(r => ({ name: r.name, share: r.share })), ...(folded.length ? [foldRow(folded)] : [])].filter(x => x.share > 0)
  const barPrev = prev ? [...rows.map(r => ({ name: r.name, share: r.prevShare })), ...(folded.length ? [{ name: foldRow(folded).name, share: foldRow(folded).prevShare }] : [])].filter(x => x.share > 0) : null
  const moved = rows.filter(x => x.shareChange != null) // only rows the table shows, so the sentence never names a folded source
  const gain = moved.length ? moved.reduce((a, x) => (x.shareChange > a.shareChange ? x : a)) : null
  const loss = moved.length ? moved.reduce((a, x) => (x.shareChange < a.shareChange ? x : a)) : null
  return {
    rows, all, folded, foldedRev: folded.reduce((a, x) => a + x.rev, 0), foldedShare: folded.reduce((a, x) => a + x.share, 0),
    barCur, barPrev,
    gain: gain && gain.shareChange > 0 ? gain : null, loss: loss && loss.shareChange < 0 ? loss : null,
  }
}
export function mixSentence(mix, prevNameText) {
  if (!mix.gain && !mix.loss) return `Shares are in line with ${prevNameText}.`
  return `${mix.gain ? `${mix.gain.name} gained the most share (${ptText(mix.gain.shareChange)})` : ''}${mix.gain && mix.loss ? '; ' : ''}${mix.loss ? `${mix.loss.name} lost the most (${ptText(mix.loss.shareChange)})` : ''} vs ${prevNameText}.`
}

// Every row of a mix (not just the top N) with orders, ₹ change, AOV (and yesterday's), order share and a low-AOV flag.
function mixRowsFull(mix, d2cAov) {
  const curOrders = mix.all.reduce((a, x) => a + x.orders, 0), prevOrders = mix.all.reduce((a, x) => a + (x.prevOrders || 0), 0)
  const lowAt = d2cAov * (1 - T.aovGapPct / 100)
  return mix.all.map(x => {
    const prevAov = x.prevOrders ? x.prevRev / x.prevOrders : null
    return {
      ...x, change: x.rev - x.prevRev, isNew: !x.prevRev && x.rev > 0, ordersDelta: pct(x.orders, x.prevOrders),
      prevAov, aovDelta: prevAov && x.orders ? pct(x.aov, prevAov) : null, low: x.orders >= 5 && x.aov < lowAt,
      orderShare: curOrders ? x.orders / curOrders * 100 : 0, prevOrderShare: prevOrders ? (x.prevOrders || 0) / prevOrders * 100 : null,
    }
  })
}

export function trafficView(data) {
  const sv = sourceView(data)
  const mix = mixView(sv.rows.map(s => ({ key: s.key, name: s.name, rev: s.rev, prevRev: s.prevRev, orders: s.orders, prevOrders: s.prevOrders })), { top: 5, kindPlural: 'sources' })
  const aovTiles = sv.rows.filter(s => s.orders >= 5).slice(0, 4).map(s => ({ name: s.name, aov: s.aov, low: s.lowAov, gap: sv.d2cAov ? (s.aov / sv.d2cAov - 1) * 100 : null }))
  const table = mixRowsFull(mix, sv.d2cAov).map(x => ({ ...x, kind: String(x.key).startsWith('~') ? 'Shopify channel' : 'UTM source' }))
  // Second sentence: which source moved revenue the most in ₹, and how much of the total change that is.
  const totalChange = table.reduce((a, x) => a + x.change, 0)
  const big = table.length ? table.reduce((a, x) => (Math.abs(x.change) > Math.abs(a.change) ? x : a)) : null
  const p = pn(data)
  const moverSentence = big && big.change !== 0 && sv.rows.some(x => x.prevRev)
    ? `${big.name} moved revenue the most: ${sgn(big.change, fmt)} vs ${p}${totalChange ? `, against a total change of ${sgn(totalChange, fmt)}` : ''}.`
    : null
  return { ...mix, sentence: mixSentence(mix, p), moverSentence, table, maxShare: Math.max(1, ...table.map(x => x.share)), aovTiles, d2cAov: sv.d2cAov, lowGap: T.aovGapPct }
}

export function paymentMixView(data) {
  const pv = paymentView(data)
  const mix = mixView(pv.rows.map(p => ({ key: p.key, name: p.key, rev: p.rev, prevRev: p.prevRev, orders: p.orders, prevOrders: p.prevOrders, cRev: p.cRev || 0, cOrders: p.cOrders || 0, prevCRev: p.prevCRev || 0, prevCOrders: p.prevCOrders || 0 })), { top: 3, kindPlural: 'types' })
  const table = mixRowsFull(mix, data.totals.cur.aov).map(x => ({
    ...x,
    cancelRate: x.orders ? x.cOrders / x.orders * 100 : null,
    prevCancelRate: x.prevOrders ? x.prevCOrders / x.prevOrders * 100 : null,
  }))
  const get = k => table.find(x => x.key === k)
  const pre = get('Prepaid'), cod = get('COD'), pcod = get('Partial COD')
  const p = pn(data)
  const codLike = [cod, pcod].filter(Boolean)
  const codOrders = codLike.reduce((a, x) => a + x.orders, 0), codPrev = codLike.reduce((a, x) => a + (x.prevOrders || 0), 0)
  const allOrders = table.reduce((a, x) => a + x.orders, 0), allPrev = table.reduce((a, x) => a + (x.prevOrders || 0), 0)
  const codShare = allOrders ? codOrders / allOrders * 100 : 0, codShareP = allPrev ? codPrev / allPrev * 100 : null
  const tiles = [
    { key: 'pre', label: 'Prepaid orders', value: `${(pre?.orderShare || 0).toFixed(1)}%`, sub: `share of orders${pre?.prevOrderShare == null ? '' : ` · was ${pre.prevOrderShare.toFixed(1)}%`}`, delta: pre?.prevOrderShare == null ? null : pre.orderShare - pre.prevOrderShare, unit: 'pts' },
    { key: 'cod', label: 'COD orders', value: fmtN(codOrders), sub: `incl. partial · ${codShare.toFixed(1)}% of orders${codShareP == null ? '' : ` (was ${codShareP.toFixed(1)}%)`}`, delta: codShareP == null ? null : codShare - codShareP, unit: 'pts', lower: true },
    { key: 'aov', label: 'Prepaid vs COD AOV', value: pre && cod && cod.aov ? `${sgn((pre.aov / cod.aov - 1) * 100, v => `${v.toFixed(0)}%`)}` : '—', sub: pre && cod ? `${rupees(pre.aov)} vs ${rupees(cod.aov)}` : '' },
    { key: 'can', label: 'Cancelled', value: fmt(table.reduce((a, x) => a + x.cRev, 0)), sub: table.filter(x => x.cOrders).map(x => `${x.name} ${fmtN(x.cOrders)}`).join(' · ') || 'no cancellations', lower: true },
  ]
  return { ...mix, sentence: pv.insight, table, tiles, maxShare: Math.max(1, ...table.map(x => x.share)), prevName: p }
}

// ── Best sellers: top 10 products by product sales (price × qty − item discount), share of all product sales ──
export function bestView(data) {
  const base = data.productTotals?.value || 0
  const list = (data.products || []).filter(p => p.value > 0).slice(0, 10)
  const max = Math.max(1, ...list.map(p => p.value))
  const rows = list.map(p => ({ ...p, name: p.family || p.title, share: base ? p.value / base * 100 : 0, delta: pct(p.value, p.prevValue), isNew: !p.prevValue && p.value > 0, bar: p.value / max }))
  return {
    rows,
    topShare: base ? rows.reduce((a, r) => a + r.value, 0) / base * 100 : 0,
    fell: rows.filter(r => r.delta != null && r.delta < 0).length,
    grew: rows.filter(r => (r.delta != null && r.delta > 0) || r.isNew).length,
  }
}

// ── Top products table (full width): variants or product families, with the extra columns ───────────────
// share / prevShare are of all products' product sales; avg price = product sales ÷ units; hours (variants only) =
// today's product sales per hour and yesterday's, for the mini chart and the peak hour.
export function productTable(data, mode = 'variants') {
  const base = data.productTotals?.value || 0, pbase = data.productTotals?.prevValue || 0
  const src = mode === 'variants'
    ? (data.products || []).map(p => ({ ...p, key: p.sku, name: p.family || p.title }))
    : (data.families || []).map(f => ({ ...f, key: f.family, name: f.family }))
  const rows = src.filter(p => p.value > 0).map(p => {
    const share = base ? p.value / base * 100 : 0
    const prevShare = pbase ? (p.prevValue || 0) / pbase * 100 : null
    const price = p.units ? p.value / p.units : null
    const prevPrice = p.prevUnits ? p.prevValue / p.prevUnits : null
    const h = mode === 'variants' && p.hours ? p.hours : null
    const peak = h && h.v.some(v => v > 0) ? h.v.reduce((a, v, i) => (v > h.v[a] ? i : a), 0) : null
    return {
      ...p, share, prevShare, shareChange: prevShare == null || !p.prevValue ? null : share - prevShare,
      delta: pct(p.value, p.prevValue), isNew: !p.prevValue && p.value > 0,
      unitsDelta: pct(p.units, p.prevUnits), price, prevPrice, priceDelta: price != null && prevPrice ? pct(price, prevPrice) : null,
      spark: h ? { v: h.v, pv: h.pv } : null, peak, peakValue: peak == null ? null : h.v[peak],
    }
  })
  return { rows, maxShare: Math.max(1, ...rows.map(r => r.share)) }
}

// ── Rest of today (today only) ────────────────────────────────────────────────────────────────────────
export function restOfDay(data, rows) {
  const proj = projection(data)
  if (!proj) return null
  const now = istHour(data.cutoff)
  const r = paceRatio(data)
  const prevClose = proj.prevClose
  const sum = (a, b) => rows.filter(x => x.hour >= a && x.hour < b).reduce((s, x) => s + x.prevRev, 0)
  const end = h => (h === 24 ? 'midnight' : hourLabel(h))
  // Stretches of yesterday from here: the rest of the morning (if any), 12–6 PM and 6 PM–midnight.
  const defs = [
    ...(now + 1 < 12 ? [{ key: 'morn', label: `Yesterday ${hourLabel(now + 1)}–12 PM`, from: now + 1, to: 12 }] : []),
    { key: 'aft', label: 'Yesterday 12–6 PM', from: 12, to: 18 },
    { key: 'eve', label: 'Yesterday 6 PM–midnight', from: 18, to: 24 },
  ]
  const stretches = defs.map(s => {
    const value = sum(s.from, s.to), ahead = sum(Math.max(s.from, now + 1), s.to)
    return { ...s, value, passed: now >= s.to, ahead, share: prevClose ? value / prevClose * 100 : 0, atPace: ahead * r, range: `${hourLabel(Math.max(s.from, now + 1))}–${end(s.to)}` }
  })
  const toBeat = Math.max(0, prevClose - data.totals.cur.rev)
  // 24 hours of yesterday for the strip: hours behind us, the hour filling now, hours still ahead.
  const strip = rows.map(x => ({ hour: x.hour, prev: x.prevRev, state: x.hour < now ? 'past' : x.hour === now ? 'now' : 'ahead' }))
  const aheadHours = strip.filter(x => x.state === 'ahead' && x.prev > 0)
  const bestAhead = aheadHours.length ? aheadHours.reduce((a, x) => (x.prev > a.prev ? x : a)) : null
  const aheadTotal = aheadHours.reduce((a, x) => a + x.prev, 0)
  const open = stretches.filter(s => !s.passed && s.ahead > 0).sort((a, b) => b.ahead - a.ahead)[0]
  let tip
  if (open) {
    const share = prevClose ? open.ahead / prevClose * 100 : 0
    tip = `${open.range} brought ${fmt(open.ahead)} yesterday (${share.toFixed(0)}% of its day). At today's pace (${sgn((r - 1) * 100, v => `${v.toFixed(0)}%`)}) that stretch is worth about ${fmt(open.ahead * r)}: it decides whether today beats ${fmt(prevClose)}.`
  } else tip = `Most of yesterday's sales are already behind us; the projection mostly rests on the hours already in.`
  // What pace today needs from here to beat yesterday: needed ÷ what yesterday did in the remaining time.
  const remainingPrev = Math.max(0, prevClose - data.totals.cmp.rev)
  const needPace = remainingPrev > 0 ? toBeat / remainingPrev : null
  return {
    stretches, strip, bestAhead, aheadTotal, toCome: proj.toCome, toBeat, beaten: toBeat === 0, tip,
    projected: proj.projected, prevClose, vsClose: pct(proj.projected, prevClose), hoursLeft: proj.hoursLeft, pace: r,
    needPace, needVsYest: needPace == null ? null : (needPace - 1) * 100,
  }
}

// ── Footer ────────────────────────────────────────────────────────────────────────────────────────────
export const PROJECTION_TEXT = "Projection: today so far + yesterday's remaining hours × (today so far ÷ yesterday at the same minute)."
export const PRODUCT_SALES_TEXT = 'Product sales: price × qty − item discount on each line (before order-level discounts and shipping), so it differs from revenue.'

// ── CSV (Export in the channel strip): hours, then sources, payment and products ──────────────────────
export function hourlyCsv(data, rows) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  const p = pn(data)
  const lines = [[`D2C hourly sales ${data.date}${data.sub ? ` · ${data.sub}` : ''}`], [], ['Hour', 'Orders', 'Revenue', `${p} orders`, `${p} revenue`, 'AOV']]
  for (const r of rows.filter(x => x.live || !data.isToday)) lines.push([hourRange(r.hour), r.orders, Math.round(r.rev), r.prevOrders, Math.round(r.prevRev), Math.round(r.aov)])
  lines.push([], ['Source', 'Orders', 'Revenue', `${p} orders`, `${p} revenue`])
  for (const s of sourceView(data).rows) lines.push([s.name, s.orders, Math.round(s.rev), s.prevOrders, Math.round(s.prevRev)])
  lines.push([], ['Payment', 'Orders', 'Revenue', `${p} orders`, `${p} revenue`])
  for (const x of data.payment || []) lines.push([x.key, x.orders, Math.round(x.rev), x.prevOrders, Math.round(x.prevRev)])
  lines.push([], ['SKU', 'Product', 'Variant', 'Units', 'Orders', 'Product sales', `${p} product sales`])
  for (const x of data.products || []) lines.push([x.sku, x.family || x.title, x.variant || '', x.units, x.orders, Math.round(x.value), Math.round(x.prevValue)])
  return lines.map(l => l.map(q).join(',')).join('\n')
}
