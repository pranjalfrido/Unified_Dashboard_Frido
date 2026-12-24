// Sales & allocation insight lines + in-card callout chips. Rules and wording live in src/inventory/salesInsightRules.js; this file only fills them from the loaded data.
// A line hides when its data is missing or its base is too small. "What stands out" always has an even number of points.
import { SALES_INSIGHT_RULES as R, REGION_NAME, fillText } from '../../salesInsightRules.js'
import { fmtInt, fmtDay } from '../shared/ivFormat.js'
import { istTodayStr } from '../../../shell/partialDay.js'
import { evenFill } from '../../inventoryInsightRules.js'

const pct0 = x => `${Math.round(x * 100)}%`
const pct1 = x => `${(x * 100).toFixed(1)}%`
const name = c => REGION_NAME[c] || c

// Momentum of the range: units in the last 3 days vs the first 3 days (a single day swings too much). A range of 2-5 days uses half of its days
// on each side; fewer than 2 days has no momentum. daily: [{ date, qty }] in date order.
export function momentum3(daily0 = [], today = istTodayStr()) {
  const daily = daily0.length > 1 ? daily0.filter(d => d.date !== today) : daily0 // Round 5 item 6: today is a partial day
  const n = Math.min(3, Math.floor(daily.length / 2))
  if (n < 1) return null
  const sum = rows => rows.reduce((t, d) => t + (d.qty || 0), 0)
  const first = sum(daily.slice(0, n)), last = sum(daily.slice(-n))
  return { n, first, last, pct: first > 0 ? (last - first) / first * 100 : null }
}

// fd: the page's filtered data; fs: flowSummary(qty); swap: biggestSwap(qty); lists: flowLists(qty); movers: day2 qty risers (sub-category)
export function buildSalesStands({ fd, fs, swap, lists, risers, fallers, regions, snapAsOf, skip = null }) {
  const out = []
  const total = fs?.total || fd?.summary?.totalUnits || 0
  const T = R.text

  // 1 fill rate (+ avoidable share)
  const fillRate = fd?.summary?.exactFillRate
  if (fillRate != null && total >= R.minBase) {
    const ok = fillRate >= R.fill.target
    let text, tone
    if (fs?.hasStock && fs.ready > 0 && !ok) {
      text = fillText(T.fillBad, { pct: pct0(fillRate), avoid: fmtInt(fs.ready), avoidPct: pct0(fs.ready / total), snap: snapAsOf || 'latest' }); tone = 'bad'
    } else if (ok) { text = fillText(T.fillOk, { pct: pct0(fillRate), target: pct0(R.fill.target) }); tone = 'good' } else { text = fillText(T.fillNoStock, { pct: pct0(fillRate) }); tone = 'bad' }
    out.push({ id: 'fill', tone, text, topic: 'fill', weight: R.priority.fill })
  }

  // 2 biggest two-way swap
  if (swap && swap.min >= R.swap.minUnits && total > 0 && swap.min / total >= R.swap.minShare) {
    out.push({ id: 'swap', tone: 'bad', topic: 'swap', weight: R.priority.swap,
      text: fillText(T.swap, { a: name(swap.a), b: name(swap.b), aName: name(swap.a), bName: name(swap.b), ab: fmtInt(swap.ab), ba: fmtInt(swap.ba) }) })
  }

  // 3 largest stock-placement gap
  const g = lists?.place?.[0]
  if (fs?.hasStock && g && g.qty >= R.gap.minUnits && fs.none > 0) {
    out.push({ id: 'gap', tone: 'watch', topic: 'gap', weight: R.priority.gap,
      text: fillText(T.gap, { units: fmtInt(fs.none), sub: g.subCategory, top: fmtInt(g.qty), region: name(g.nearest), src: name(g.loc) }) })
  }

  // 4 momentum with the peak day (last 3 days vs first 3 days of the range, see momentum3)
  const daily = (fd?.daily || []).filter(d => d.date !== istTodayStr() || (fd?.daily || []).length < 2) // today is partial: no peak / momentum claims on it
  const m3 = momentum3(daily), mom = m3?.pct
  if (mom != null && m3.first >= R.momentum.minBaseUnits * m3.n && Math.abs(mom) >= R.momentum.minAbsPct) {
    const first = { qty: m3.first, date: daily[0].date }, last = { qty: m3.last, date: daily[daily.length - 1].date }
    let peak = daily[0]; for (const d of daily) if (d.qty > peak.qty) peak = d
    const inEdge = daily.slice(0, m3.n).concat(daily.slice(-m3.n)).some(d => d.date === peak.date)
    const showPeak = !inEdge
    out.push({ id: 'momentum', tone: mom < 0 ? 'bad' : 'good', topic: 'momentum', weight: R.priority.momentum,
      text: fillText(T.momentum, {
        pct: `${mom > 0 ? '+' : '−'}${Math.abs(Math.round(mom))}%`, first: fmtInt(first.qty), firstDay: fmtDay(first.date), last: fmtInt(last.qty), lastDay: fmtDay(last.date), n: m3.n,
        peak: showPeak ? fillText(T.momentumPeak, { peak: fmtInt(peak.qty), peakDay: fmtDay(peak.date) }) : '',
      }) })
  }

  // 5 top riser above the units floor (a % only when the "before" is 100+)
  // the biggest rise in units (not the biggest %: a jump from 10 to 176 is noise next to 68 to 685)
  const cand = (risers || []).filter(r => (r.lastVal || 0) >= R.riser.floorUnits && (r.compareVal || 0) > 0).sort((a, b) => (b.lastVal - b.compareVal) - (a.lastVal - a.compareVal))
  const top = cand[0]
  if (top) {
    const next = cand[1]
    out.push({ id: 'riser', tone: 'good', topic: 'riser', weight: R.priority.riser,
      text: fillText(T.riser, {
        name: top.subCategory || top.category || top.sku, before: fmtInt(top.compareVal), now: fmtInt(top.lastVal),
        pct: top.compareVal >= R.riser.minBaseForPct ? ` (▲${Math.round(top.pctChange)}%)` : '',
        next: next ? `; ${next.subCategory || next.category || next.sku} ${fmtInt(next.compareVal)} → ${fmtInt(next.lastVal)}` : '',
      }) })
  }

  // 6 channel concentration
  const ch = [...(fd?.channelSales2 || [])].filter(c => c.channel).sort((a, b) => b.qty - a.qty)
  const chTotal = ch.reduce((s, c) => s + c.qty, 0)
  if (ch.length >= 2 && chTotal >= R.channel.minUnits && ch[0].qty / chTotal >= R.channel.topShare) {
    out.push({ id: 'channel', tone: 'watch', topic: ['channel-top', 'channel-next'], weight: R.priority.channel,
      text: fillText(T.channel, { name: ch[0].channel, pct: pct1(ch[0].qty / chTotal), revPct: ((rt) => (rt > 0 && ch[0].rev > 0 ? ` (${pct1(ch[0].rev / rt)} of revenue)` : ''))(ch.reduce((x, c) => x + (c.rev || 0), 0)), others: ch.slice(1, 3).map(c => `${c.channel} ${pct1(c.qty / chTotal)}`).join(', ') }) })
  }

  // spares for an odd count (A7): the biggest faller, the largest category, the region served least locally
  const spares = []
  const fl = (fallers || []).filter(r => (r.compareVal || 0) >= R.riser.floorUnits && (r.lastVal || 0) < r.compareVal).sort((a, b) => (b.compareVal - b.lastVal) - (a.compareVal - a.lastVal))[0]
  if (fl) spares.push({ id: 'faller', tone: 'bad', topic: 'faller', weight: 40, text: fillText(R.spare.faller, { name: fl.subCategory || fl.category || fl.sku, before: fmtInt(fl.compareVal), now: fmtInt(fl.lastVal), pct: Math.abs(Math.round(fl.pctChange ?? ((fl.lastVal - fl.compareVal) / fl.compareVal * 100))) }) })
  const cats = [...(fd?.categorySales || [])].filter(c => c.category && c.qty > 0).sort((a, b) => b.qty - a.qty), catTotal = cats.reduce((s, c) => s + c.qty, 0)
  if (cats.length >= 2 && catTotal >= R.minBase) spares.push({ id: 'category', tone: 'watch', topic: 'category-top', weight: 30, text: fillText(R.spare.category, { name: cats[0].category, pct: pct1(cats[0].qty / catTotal), others: cats.slice(1, 3).map(c => `${c.category} ${pct1(c.qty / catTotal)}`).join(', ') }) })
  const rg = (regions || []).filter(r => r.demand >= R.minBase && r.localPct != null).sort((a, b) => a.localPct - b.localPct)[0]
  if (rg) spares.push({ id: 'region', tone: 'bad', topic: 'nolocal-spare', weight: 35, text: fillText(R.spare.region, { name: name(rg.code), pct: pct0(rg.localPct), demand: fmtInt(rg.demand) }) })
  return evenFill(skip ? out.filter(l => !skip.has(l.id)) : out, spares, R.maxLines) // a line an action card now carries is dropped
}

// Keep the order, cap at maxLines, and make the count even by dropping the weakest point.
export function evenLines(lines, maxLines) {
  let l = [...lines]
  while (l.length > maxLines) { const w = Math.min(...l.map(x => x.weight)); l.splice(l.findIndex(x => x.weight === w), 1) }
  if (l.length % 2 === 1) { const w = Math.min(...l.map(x => x.weight)); l.splice(l.findIndex(x => x.weight === w), 1) }
  return l
}

// In-card callouts. Each returns chips [{label, tone, text, topic}] that the caller passes through the page's dedupe.
export function flowChips({ swap, regions, total }) {
  const chips = []
  if (swap && swap.min >= R.swap.minUnits && total > 0 && swap.min / total >= R.swap.minShare) {
    chips.push({ label: R.chipText.swap.label, tone: 'bad', topic: 'swap',
      text: fillText(R.chipText.swap.text, { a: swap.a, b: swap.b, ab: fmtInt(swap.ab), ba: fmtInt(swap.ba) }) })
  }
  const none = (regions || []).filter(r => r.none >= R.gap.minUnits).sort((a, b) => b.none - a.none).slice(0, R.chips.regionsListed)
  if (none.length) {
    const list = none.map((r, i) => (i === 0 ? `${r.code} region ${fmtInt(r.none)} of ${fmtInt(r.demand)}` : `${r.code} ${fmtInt(r.none)}`)).join(' · ')
    chips.push({ label: R.chipText.noLocal.label, tone: 'bad', topic: 'nolocal', text: fillText(R.chipText.noLocal.text, { list }) })
  }
  return chips
}

export function channelChips(rows, total) {
  if (!rows?.length || !(total > 0)) return []
  const out = [{ label: R.chipText.chLargest.label, tone: 'good', topic: 'channel-top', text: fillText(R.chipText.chLargest.text, { name: rows[0].name, pct: pct1(rows[0].value / total) }) }]
  const next = rows.slice(1, 3)
  if (next.length) out.push({ label: R.chipText.chNext.label, tone: 'watch', topic: 'channel-next', text: next.map(r => `${r.name} ${pct1(r.value / total)}`).join(' · ') })
  return out
}

export function categoryChips(rows, total) {
  if (!rows?.length || !(total > 0)) return []
  return [{ label: R.chipText.catLargest.label, tone: 'good', topic: 'category-top', text: rows.slice(0, 2).map(r => `${r.name} ${pct1(r.value / total)}`).join(' · ') }]
}
