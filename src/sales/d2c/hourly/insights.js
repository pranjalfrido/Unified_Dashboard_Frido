// Sales > D2C > Hourly: everything the page says that is worked out rather than read (pace, insights, chart projections,
// KPI context lines, payment / source / product views). Pure functions of the /api/bq d2c_hourly payload + hourRows(),
// shared by the desktop and phone layouts, unit-tested in hourlyInsights.test.js. Every sentence is built from data.
import { fmt, fmtN } from '../../../utils.js'
import { HOURLY_THRESHOLDS as T } from './thresholds.js'
import { pct, istHour, hourLabel, hourRange, shortDate } from './hourlyModel.js'

export const fmtAov = v => `₹${Math.round(v || 0).toLocaleString('en-IN')}`
const signed = (v, f) => `${v >= 0 ? '+' : '−'}${f(Math.abs(v))}`
const pts = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} pts`
const prevName = data => (data.isToday ? 'yesterday' : shortDate(data.prevDate))
const sourceName = s => (s.utm ? s.label : s.label.replace(/^No UTM · /, ''))

// Minute of the hour the latest sync reached (today) — 0-59; null for a past date.
export function minutesIn(data) {
  if (!data?.isToday || !data.cutoff) return null
  return new Date(new Date(data.cutoff).getTime() + 330 * 60000).getUTCMinutes()
}

// Today's pace vs yesterday at the same minute, per metric. null for a past date or when yesterday had nothing.
export function paceRatio(data, metric = 'rev') {
  const t = data?.totals
  if (!data?.isToday || !t) return null
  const k = metric === 'orders' ? 'orders' : 'rev'
  return t.cmp[k] > 0 ? t.cur[k] / t.cmp[k] : null
}

// Projected day = today so far + yesterday's remaining hours × pace. (Algebraically the same as yesterday's full day × pace.)
export function projection(data) {
  const r = paceRatio(data)
  if (r == null) return null
  const t = data.totals
  const projected = t.cur.rev + (t.prevFull.rev - t.cmp.rev) * r
  const now = istHour(data.cutoff)
  const m = minutesIn(data) || 0
  const hoursLeft = Math.max(0, 24 - (now + m / 60))
  return { projected, ratio: r, toCome: projected - t.cur.rev, donePct: projected > 0 ? t.cur.rev / projected * 100 : 0, hoursLeft, prevClose: t.prevFull.rev }
}

const finished = rows => rows.filter(r => r.live && !r.inProgress && (r.rev || r.prevRev || r.orders))

// Small live stats under the hero number.
export function liveStats(data, rows) {
  const done = finished(rows)
  const beat = { n: done.filter(r => r.rev > r.prevRev).length, m: done.length }
  const cur = rows.find(r => r.inProgress) || null
  const last = data.isToday ? (cur ? rows[cur.hour - 1] : null) : null
  const peak = done.length ? done.reduce((a, r) => (r.rev > a.rev ? r : a)) : null
  return {
    lastFull: last && last.live ? { hour: last.hour, rev: last.rev, prevRev: last.prevRev, delta: pct(last.rev, last.prevRev) } : null,
    thisHour: cur ? { hour: cur.hour, rev: cur.rev, orders: cur.orders, minutes: minutesIn(data) } : null,
    beat,
    peak,
  }
}

// Product family share of all product sales.
export function familyView(data) {
  const base = data.productTotals?.value || 0
  return (data.families || []).map(f => ({ ...f, share: base ? f.value / base * 100 : 0, delta: pct(f.value, f.prevValue) }))
}

// Up to four auto insights (PEAK / WATCH / TRAFFIC / PRODUCT). A rule that does not fire is left out.
export function insightCards(data, rows) {
  const out = []
  const pn = prevName(data)
  const done = finished(rows)
  if (done.length) {
    const peak = done.reduce((a, r) => (r.rev > a.rev ? r : a))
    const d = pct(peak.rev, peak.prevRev)
    out.push({ tag: 'PEAK', tone: 'good', title: `${hourRange(peak.hour)} is the best hour${data.isToday ? ' so far' : ''}`,
      lines: [`${fmt(peak.rev)} from ${fmtN(peak.orders)} orders`, d == null ? `No sales in that hour ${pn}` : `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}% vs the same hour ${pn}`] })
    const drops = done.map(r => ({ r, abs: r.prevRev - r.rev, p: r.prevRev ? (r.prevRev - r.rev) / r.prevRev * 100 : 0 }))
      .filter(x => x.p >= T.dropPct && x.abs >= T.dropAbs).sort((a, b) => b.abs - a.abs)
    if (drops.length) {
      const { r, abs, p } = drops[0]
      out.push({ tag: 'WATCH', tone: 'bad', title: `${hourRange(r.hour)} fell short of ${pn}`,
        lines: [`${fmt(r.rev)} vs ${fmt(r.prevRev)}: ${fmt(abs)} (${p.toFixed(0)}%) lower`, `${fmtN(r.orders)} orders vs ${fmtN(r.prevOrders)}`] })
    }
  }
  const src = (data.sources || []).filter(s => s.orders > 0)
  if (src.length > 1) {
    const byOrders = src.reduce((a, s) => (s.orders > a.orders ? s : a))
    const byRev = src.reduce((a, s) => (s.rev > a.rev ? s : a))
    const aovO = byOrders.rev / byOrders.orders, aovR = byRev.rev / byRev.orders
    if (byOrders.key !== byRev.key && Math.abs(aovO - aovR) / aovR * 100 > T.aovGapPct) {
      out.push({ tag: 'TRAFFIC', tone: 'info', title: `${sourceName(byOrders)} brings the most orders, ${sourceName(byRev)} the most revenue`,
        lines: [`AOV ${fmtAov(aovO)} vs ${fmtAov(aovR)} (${Math.abs((aovO - aovR) / aovR * 100).toFixed(0)}% ${aovO < aovR ? 'lower' : 'higher'})`, `${fmtN(byOrders.orders)} vs ${fmtN(byRev.orders)} orders`] })
    }
  }
  const fam = familyView(data)[0]
  if (fam && fam.value > 0) {
    out.push({ tag: 'PRODUCT', tone: 'info', title: `${fam.family} leads products`,
      lines: [`${fmt(fam.value)} · ${fam.share.toFixed(1)}% of product sales`, `${fmtN(fam.units)} units across ${fam.variants} variant${fam.variants === 1 ? '' : 's'}${fam.delta == null ? '' : ` · ${fam.delta >= 0 ? '+' : '−'}${Math.abs(fam.delta).toFixed(0)}% vs ${pn}`}`] })
  }
  return out
}

// Chart rows for Revenue or Orders, hourly or cumulative, with today's projection (today only).
//   done: finished hours · live: the hour still filling · liveRest: its projected remainder (dashed outline)
//   proj: hours still to come (yesterday's hour × pace, hatched) · yday: yesterday's hour (dashed line)
//   cum / projCum / ydayCum: running totals for the cumulative view
export function chartRows(data, rows, metric = 'rev') {
  const r = paceRatio(data, metric)
  const get = x => (metric === 'orders' ? x.orders : x.rev)
  const getP = x => (metric === 'orders' ? x.prevOrders : x.prevRev)
  let cum = 0, yCum = 0, pCum = null
  const out = rows.map(x => {
    const cur = get(x), prev = getP(x)
    const done = x.live && !x.inProgress ? cur : null
    const live = x.inProgress ? cur : null
    const liveFull = x.inProgress && r != null ? Math.max(cur, prev * r) : null
    const proj = data.isToday && !x.live && r != null ? prev * r : null
    if (x.live) cum += cur
    yCum += prev
    if (x.inProgress && liveFull != null) pCum = cum - cur + liveFull
    else if (proj != null && pCum != null) pCum += proj
    return {
      hour: x.hour, label: x.label, inProgress: x.inProgress, live: x.live,
      cur, prev, done, liveVal: live, liveRest: liveFull != null ? liveFull - cur : null, liveFull, proj, yday: prev,
      cum: x.live ? cum : null, projCum: x.inProgress ? cum : (pCum != null && !x.live ? pCum : null), ydayCum: yCum,
    }
  })
  const fin = out.filter(x => x.done != null)
  const peak = fin.length ? fin.reduce((a, x) => (x.done > a.done ? x : a)) : null
  return { rows: out, peak, ratio: r }
}

// The three tiles under the chart.
export function chartStats(data, rows) {
  const t = data.totals
  const { beat } = liveStats(data, rows)
  const now = data.isToday ? istHour(data.cutoff) : null
  // Best 3-hour stretch of yesterday still to come (today) / of the day itself (past date).
  const pool = data.isToday ? rows.filter(r => r.hour > now).map(r => ({ h: r.hour, v: r.prevRev })) : rows.map(r => ({ h: r.hour, v: r.rev }))
  let stretch = null
  const w = Math.min(3, pool.length)
  for (let i = 0; w > 0 && i + w <= pool.length; i++) {
    const v = pool.slice(i, i + w).reduce((a, x) => a + x.v, 0)
    if (!stretch || v > stretch.value) stretch = { from: pool[i].h, to: (pool[i + w - 1].h + 1) % 24, value: v, hours: w }
  }
  const proj = projection(data)
  return { ahead: t.cur.rev - t.cmp.rev, beat, stretch, toCome: proj ? proj.toCome : null, projected: proj ? proj.projected : null }
}

// One context line per KPI tile, plus today / yesterday values for the comparison bars.
export function kpiTiles(data, rows) {
  const t = data.totals
  const { cur, cmp } = t
  const pn = prevName(data)
  const now = data.isToday ? istHour(data.cutoff) : 23
  const hoursGone = data.isToday ? Math.max(1, now + (minutesIn(data) || 0) / 60) : 24
  const done = finished(rows)
  const peakO = done.length ? done.reduce((a, r) => (r.orders > a.orders ? r : a)) : null
  const upo = cur.orders ? cur.units / cur.orders : 0, upoP = cmp.orders ? cmp.units / cmp.orders : 0
  const aovDiff = cur.aov - cmp.aov
  const basket = upo - upoP > 0.02 ? ' · bigger baskets' : upoP - upo > 0.02 ? ' · smaller baskets' : ''
  const pre = (data.payment || []).find(p => p.key === 'Prepaid') || { orders: 0, prevOrders: 0 }
  const preShare = cur.orders ? pre.orders / cur.orders * 100 : 0
  const preShareP = cmp.orders ? pre.prevOrders / cmp.orders * 100 : 0
  return [
    { k: 'orders', label: 'Orders', value: fmtN(cur.orders), cur: cur.orders, prev: cmp.orders, fv: fmtN,
      context: `≈${fmtN(Math.round(cur.orders / hoursGone))} per hour${peakO ? ` · peak ${fmtN(peakO.orders)} at ${hourLabel(peakO.hour)}` : ''}`, mini: r => r.orders },
    { k: 'aov', label: 'AOV', value: fmtAov(cur.aov), cur: cur.aov, prev: cmp.aov, fv: fmtAov,
      context: Math.abs(aovDiff) < 1 ? `Same as ${pn}` : `${fmtAov(Math.abs(aovDiff))} ${aovDiff > 0 ? 'more' : 'less'} per order than ${pn}${basket}`, mini: r => r.aov },
    { k: 'units', label: 'Units', value: fmtN(cur.units), cur: cur.units, prev: cmp.units, fv: fmtN,
      context: `${upo.toFixed(2)} units per order (${pn} ${upoP.toFixed(2)})` },
    { k: 'cancel', label: 'Cancelled', value: fmt(cur.cRev), cur: cur.cRev, prev: cmp.cRev, fv: fmt, lowerIsBetter: true,
      context: `${fmtN(cur.cOrders)} orders · ${cur.rev ? (cur.cRev / cur.rev * 100).toFixed(1) : '0.0'}% of revenue` },
    { k: 'prepaid', label: 'Prepaid share', value: `${preShare.toFixed(1)}%`, cur: preShare, prev: preShareP, fv: v => `${v.toFixed(1)}%`, deltaPts: preShare - preShareP,
      context: `of orders · ${pts(preShare - preShareP)} vs ${pn}` },
  ]
}

// Payment mix: % of revenue and % of orders side by side, two stat tiles and one insight line.
export function paymentView(data) {
  const t = data.totals
  const rows = (data.payment || []).map(p => ({
    ...p,
    revShare: t.cur.rev ? p.rev / t.cur.rev * 100 : 0,
    prevRevShare: t.cmp.rev ? p.prevRev / t.cmp.rev * 100 : 0,
    orderShare: t.cur.orders ? p.orders / t.cur.orders * 100 : 0,
    prevOrderShare: t.cmp.orders ? p.prevOrders / t.cmp.orders * 100 : 0,
    aov: p.orders ? p.rev / p.orders : 0,
    delta: pct(p.rev, p.prevRev),
  }))
  const get = k => rows.find(r => r.key === k)
  const pre = get('Prepaid'), cod = get('COD')
  const pn = prevName(data)
  const preD = pre ? pre.revShare - pre.prevRevShare : 0, codD = cod ? cod.revShare - cod.prevRevShare : 0
  let insight
  if (preD >= T.flatPts && codD <= -T.flatPts) insight = `Prepaid share up ${preD.toFixed(1)} pts and COD down ${Math.abs(codD).toFixed(1)} pts vs ${pn}: fewer COD orders means lower RTO risk on today's orders.`
  else if (codD >= T.flatPts) insight = `COD share up ${codD.toFixed(1)} pts vs ${pn}: watch RTO on today's orders.`
  else insight = `Payment mix in line with ${pn}: prepaid is ${pre ? pre.revShare.toFixed(1) : '0'}% of revenue.`
  return {
    rows,
    codShare: cod ? { cur: cod.revShare, prev: cod.prevRevShare } : null,
    aov: { prepaid: pre?.aov || 0, cod: cod?.aov || 0 },
    insight,
  }
}

// Traffic sources with AOV (flagged when well below the D2C AOV) and one insight line.
export function sourceView(data) {
  const t = data.totals
  const d2cAov = t.cur.aov
  const rows = (data.sources || []).map(s => {
    const aov = s.orders ? s.rev / s.orders : 0
    return { ...s, name: sourceName(s), aov, lowAov: s.orders >= 5 && aov < d2cAov * (1 - T.aovGapPct / 100), share: t.cur.rev ? s.rev / t.cur.rev * 100 : 0, orderShare: t.cur.orders ? s.orders / t.cur.orders * 100 : 0, delta: pct(s.rev, s.prevRev) }
  })
  let insight = null
  const pn = prevName(data)
  const top = rows.filter(r => r.orders > 0)
  if (top.length) {
    const byOrders = top.reduce((a, s) => (s.orders > a.orders ? s : a))
    if (byOrders.lowAov) insight = `${byOrders.name} brings ${byOrders.orderShare.toFixed(0)}% of orders at AOV ${fmtAov(byOrders.aov)}, ${((1 - byOrders.aov / d2cAov) * 100).toFixed(0)}% below the D2C average.`
    else {
      const byRev = top.reduce((a, s) => (s.rev > a.rev ? s : a))
      insight = `${byRev.name} drives ${byRev.share.toFixed(0)}% of revenue${byRev.delta == null ? '' : `, ${byRev.delta >= 0 ? 'up' : 'down'} ${Math.abs(byRev.delta).toFixed(0)}% vs ${pn}`}.`
    }
  }
  return { rows, d2cAov, insight }
}

// Top products with share of all product sales.
export function productView(data) {
  const base = data.productTotals?.value || 0
  return (data.products || []).map(p => ({ ...p, share: base ? p.value / base * 100 : 0, delta: pct(p.value, p.prevValue), name: p.family || p.title }))
}

// A question for NavAI built from today's numbers.
export function askQuestion(data) {
  const t = data.totals
  const d = pct(t.cur.rev, t.cmp.rev)
  const store = data.sub ? `${data.sub} ` : ''
  return data.isToday
    ? `How are ${store}D2C sales doing today? Revenue so far is ${fmt(t.cur.rev)} from ${fmtN(t.cur.orders)} orders${d == null ? '' : `, ${d >= 0 ? 'up' : 'down'} ${Math.abs(d).toFixed(1)}% vs yesterday at the same time`}. Which hours, products and traffic sources explain the change?`
    : `How did ${store}D2C sales do on ${shortDate(data.date)}? Revenue was ${fmt(t.cur.rev)} from ${fmtN(t.cur.orders)} orders${d == null ? '' : `, ${d >= 0 ? 'up' : 'down'} ${Math.abs(d).toFixed(1)}% vs ${shortDate(data.prevDate)}`}. Which hours, products and traffic sources explain it?`
}

export { signed, pts }
