import { SUPPORT_INSIGHT_RULES as R, makeDedupe } from '../supportInsightRules.js'
import { avg, div, dur, int, pctF, periodLabel, pendencyRows, trimPunct, per100, fcr, DOW, MAIN } from '../supportModel.js'

// Customer Support (new desktop layout): every "What stands out" line and in-card callout, computed from the response the page
// already loaded. Rules and thresholds live in supportInsightRules.js. A line is dropped when its data is missing or too small.
// Text uses **bold** markers; the components turn them into <b>. `topic` lets the dedupe step drop the same fact told twice.

const L = (tone, text, topic, label) => ({ tone, text, topic, label })
const f1 = v => Number(v).toFixed(1)
const tooBig = p => p != null && Math.abs(p) > R.maxPct
const chgPct = (cur, prev) => (cur == null || !prev ? null : ((cur - prev) / Math.abs(prev)) * 100)
const pctTxt = v => `${Math.abs(v) >= 10 ? Math.round(Math.abs(v)) : f1(Math.abs(v))}%`
const dm = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const dmShort = dm
// A % change above the cap is a data problem, not an insight: say so without quoting the number.
const check = subject => L('watch', `Data check: ${subject} moved by more than ${R.maxPct}% between the two periods; confirm the source figures before reading it as a trend.`)

// A target in plain words ("15 min", "4 h"); a first-reply SLA threshold is only ever quoted as its own 40 s / 10 min figure.
const tgt = s => (s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${+(s / 60).toFixed(1)} min` : `${+(s / 3600).toFixed(1)} h`)

const A = p => p?.t('All')
const SLA_ROWS = [
  ['Chat', 'sla_20s', 'within 20 s'], ['Chat', 'sla_40s', 'within 40 s'],
  ['Email', 'sla_10m', 'within 10 min'], ['Email', 'sla_15m', 'within 15 min'],
  ['Social media', 'sla_10m', 'within 10 min'], ['Social media', 'sla_15m', 'within 15 min'],
]
const slaShare = (p, ch, k) => div(p?.t(ch)?.[k], p?.t(ch)?.afrt_n)
export const SLA_LIST = SLA_ROWS

// Parent / Child tickets pending longer than the rule's days (the 9-10, 11-15 and 15+ day buckets).
const OLD = new Set(['9-10', '11-15', '15+'])
export function pendingOver(data, kind) {
  const by = new Map()
  let over = 0, total = 0
  for (const r of data?.pendency || []) {
    if (kind && r.kind !== kind) continue
    const n = Number(r.n) || 0
    total += n
    if (OLD.has(r.bucket)) { over += n; by.set(r.grp, (by.get(r.grp) || 0) + n) }
  }
  const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0]
  return { over, total, top: top ? { grp: top[0], n: top[1] } : null }
}

// ── headline "What stands out" ──
export function supportStands({ data, model, back, grain, dayLoading, partialToday = false }) {
  const latest = model.at(-1), prev = model.length > back ? model.at(-1 - back) : null
  const out = []
  if (!latest) return out
  const prevLbl = prev ? periodLabel(grain, prev.key) : ''
  const part = dayLoading ? ' (partial day)' : ''
  if (dayLoading) out.push(L('watch', partialToday ? "Today is a partial day: tickets and calls are still arriving, so its changes are shown in grey and may move." : "Yesterday's support data is partial until the 11:00 IST rebuild; its changes are shown in grey and may move.", 'partial'))

  const inter = A(latest)?.interactions, interP = A(prev)?.interactions
  const ord = latest.orders?.orders, ordP = prev?.orders?.orders
  const base = (...v) => v.every(x => x != null && x >= R.minBase)
  let itoDone = false
  if (prev && base(inter, interP, ord, ordP)) {
    const ito = inter / ord, itoP = interP / ordP
    const itoC = chgPct(ito, itoP), interC = chgPct(inter, interP), ordC = chgPct(ord, ordP)
    if (tooBig(itoC) || tooBig(interC) || tooBig(ordC)) out.push(check('contacts or orders'))
    else if (Math.abs(itoC) >= R.ito.watchPct) {
      itoDone = true
      if (itoC > 0) {
        const why = interC < 0 ? `, but contacts fell ${pctTxt(interC)}: the jump is fewer orders (${int(ord)} vs ${int(ordP)} on ${prevLbl})`
          : ordC < 0 ? `: contacts rose ${pctTxt(interC)} while orders fell ${pctTxt(ordC)} (${int(ord)} vs ${int(ordP)} on ${prevLbl})`
            : `: contacts grew ${pctTxt(interC)} against ${pctTxt(ordC)} more orders (vs ${prevLbl})`
        out.push(L('bad', `Contacts per order rose **${pctTxt(itoC)}** to ${ito.toFixed(2)}${why}${part}.`, 'ito'))
      } else {
        out.push(L('good', `Contacts per order fell **${pctTxt(itoC)}** to ${ito.toFixed(2)} (contacts ${interC <= 0 ? 'down' : 'up'} ${pctTxt(interC)}, orders ${ordC >= 0 ? 'up' : 'down'} ${pctTxt(ordC)} vs ${prevLbl})${part}.`, 'ito'))
      }
    }
  }
  if (!itoDone && prev && base(inter, interP)) {
    const c = chgPct(inter, interP)
    if (tooBig(c)) out.push(check('interactions'))
    else if (Math.abs(c) >= R.ito.watchPct) out.push(L(c > 0 ? 'watch' : 'good', `Interactions ${c > 0 ? 'rose' : 'fell'} **${pctTxt(c)}** to ${int(inter)} (${int(interP)} on ${prevLbl})${part}.`, 'volume'))
  }

  // Agent first reply against the channel target (channels with enough agent replies).
  const over = Object.entries(R.frt.targetSec).map(([ch, t]) => {
    const row = latest.t(ch), v = avg(row, 'afrt_sum', 'afrt_n')
    return { ch, t, v, n: row?.afrt_n || 0 }
  }).filter(x => x.v != null && x.n >= R.frt.minReplies && x.v > x.t).sort((a, b) => b.v / b.t - a.v / a.t).slice(0, R.frt.maxChannels)
  // Chat has its own line: its target comes from the config (single source); the 40 s figure is only the SLA threshold.
  const chat = over.find(x => x.ch === 'Chat'), rest = over.filter(x => x.ch !== 'Chat')
  if (chat) {
    const y = slaShare(latest, 'Chat', 'sla_40s')
    out.push(L('bad', `Chat agent first reply takes **${dur(chat.v)}** against a ${tgt(chat.t)} target${y != null ? `; only **${f1(y * 100)}%** of chats are answered within 40 s` : ''}${part}.`, 'frt'))
  }
  if (rest.length === 1) out.push(L('bad', `${rest[0].ch} agent first reply takes **${dur(rest[0].v)}** against a ${tgt(rest[0].t)} target.`, 'frt'))
  else if (rest.length > 1) out.push(L('bad', `Agent first reply is over target on ${rest.length} channels: ${rest.map(x => `${x.ch} **${dur(x.v)}** vs ${tgt(x.t)}`).join(', ')}.`, 'frt'))

  // First-reply SLA shares that fell by 10+ points (bases of 100+ agent replies in both periods).
  const drops = SLA_ROWS.map(([ch, k, lbl]) => {
    const a = slaShare(latest, ch, k), b = slaShare(prev, ch, k)
    const n1 = latest.t(ch)?.afrt_n, n0 = prev?.t(ch)?.afrt_n
    return { ch, lbl, a, b, pts: a != null && b != null ? (a - b) * 100 : null, ok: n1 >= R.minBase && n0 >= R.minBase }
  }).filter(x => x.ok && x.pts != null && x.pts <= -R.sla.dropPts).sort((x, y) => x.pts - y.pts).slice(0, R.sla.maxLines)
  // one line per channel: its biggest drop, with the other target's share beside it
  const seenCh = new Set()
  for (const x of drops) {
    if (seenCh.has(x.ch)) continue
    seenCh.add(x.ch)
    const mates = drops.filter(y => y.ch === x.ch && y !== x)
    out.push(L('bad', `${x.ch} first replies ${x.lbl} fell **${f1(-x.pts)} pts** to ${pctF(x.a)}${mates.length ? ` (${mates.map(y => `${y.lbl} ${pctF(y.a)}`).join(', ')})` : ''}${part}.`, `sla:${x.ch}`))
  }

  // Pending over the rule's days (as of now, whatever dates are chosen).
  const pp = pendingOver(data, 'Parent'), pc = pendingOver(data, 'Child'), pa = pendingOver(data)
  if (pa.over > 0) {
    const split = pp.over && pc.over ? ` (${int(pp.over)} parent, ${int(pc.over)} child)` : ''
    const noun = pp.over && !pc.over ? 'parent tickets' : pc.over && !pp.over ? 'child tickets' : 'tickets'
    out.push(L('bad', `**${int(pa.over)}** ${noun} are pending over ${R.pending.days} days${split}, most in ${pa.top.grp}.`, 'pending'))
  }

  // Good news: calls answered and first-contact resolution.
  const ca = div(latest.calls?.answered_calls, latest.calls?.total_calls), cp = div(prev?.calls?.answered_calls, prev?.calls?.total_calls)
  const callsPts = ca != null && cp != null && latest.calls.total_calls >= R.minBase && prev.calls.total_calls >= R.minBase ? (ca - cp) * 100 : null
  const f0 = fcr(A(prev)), f1v = fcr(A(latest))
  const fcrPts = f0 != null && f1v != null && base(inter, interP) ? (f1v - f0) * 100 : null
  const callsUp = callsPts != null && callsPts >= R.calls.improvePts, fcrUp = fcrPts != null && fcrPts >= R.fcr.improvePts
  if (callsUp && fcrUp) out.push(L('good', `**${pctF(ca)}** of calls answered (▲${f1(callsPts)} pts) and first-contact resolution up ${f1(fcrPts)} pts to ${pctF(f1v)}.`, 'good'))
  else if (callsUp) out.push(L('good', `**${pctF(ca)}** of calls answered (▲${f1(callsPts)} pts vs ${prevLbl}).`, 'good'))
  else if (fcrUp) out.push(L('good', `First-contact resolution up **${f1(fcrPts)} pts** to ${pctF(f1v)} vs ${prevLbl}.`, 'good'))

  // Escalation rate up (points).
  const e1 = div(A(latest)?.escalations, inter), e0 = div(A(prev)?.escalations, interP)
  if (e1 != null && e0 != null && base(inter, interP) && (e1 - e0) * 100 >= R.escalation.upPts) out.push(L('bad', `Escalation rate up **${f1((e1 - e0) * 100)} pts** to ${pctF(e1)}${part}.`, 'esc'))

  // Dedupe first (the page applies the same step, so a line dropped here would otherwise change the count afterwards), then cap, then make the count even.
  const dd = makeDedupe()
  return evenLines(dd(out).slice(0, R.maxLines), () => dd(supportExtras({ data, model, back, grain, dayLoading })))
}

// "What stands out" always shows an even number of points (two columns). When the lines above come to an odd count, the next-best point
// is added: the first of `extras` (computed from the same loaded data, priority order, already deduped against the lines).
export function evenLines(lines, extras) {
  if (lines.length % 2 === 0) return lines
  const next = extras()[0]
  return next ? [...lines, next] : lines
}

// Next-best points, strongest first. Levels (not changes), so they can run even when nothing moved by the watch thresholds.
export function supportExtras({ data, model, back, grain, dayLoading }) {
  const latest = model.at(-1), prev = model.length > back ? model.at(-1 - back) : null
  const out = []
  if (!latest) return out
  const prevLbl = prev ? periodLabel(grain, prev.key) : ''
  const part = dayLoading ? ' (partial day)' : ''
  const inter = A(latest)?.interactions, interP = A(prev)?.interactions
  const ok = inter >= R.extras.levelMinBase
  if (ok && interP >= R.extras.levelMinBase) {
    const c = chgPct(inter, interP)
    if (c != null && !tooBig(c)) out.push(L('watch', `Interactions ${c >= 0 ? 'rose' : 'fell'} **${pctTxt(c)}** to ${int(inter)} (${int(interP)} on ${prevLbl})${part}.`, ['volume', 'ito']))
  }
  const e1 = div(A(latest)?.escalations, inter), e0 = div(A(prev)?.escalations, interP)
  if (ok && e1 != null) {
    const pts = e0 != null ? (e1 - e0) * 100 : null
    out.push(L('watch', `Escalation rate is **${pctF(e1)}** (${int(A(latest).escalations)} of ${int(inter)})${pts != null ? `, ${Math.abs(pts) < 0.05 ? 'unchanged' : `${pts > 0 ? 'up' : 'down'} ${f1(Math.abs(pts))} pts`} on ${prevLbl}` : ''}${part}.`, 'esc'))
  }
  const f = fcr(A(latest)), f0 = fcr(A(prev))
  if (ok && f != null) out.push(L('watch', `First-contact resolution is **${pctF(f)}**${f0 != null ? `, ${Math.abs(f - f0) * 100 < 0.05 ? 'unchanged' : `${f > f0 ? 'up' : 'down'} ${f1(Math.abs(f - f0) * 100)} pts`} on ${prevLbl}` : ''}${part}.`, 'good'))
  const ca = div(latest.calls?.answered_calls, latest.calls?.total_calls)
  if (ca != null && latest.calls.total_calls >= R.minBase) out.push(L(ca >= 0.9 ? 'good' : 'watch', `**${pctF(ca)}** of inbound calls were answered (${int(latest.calls.answered_calls)} of ${int(latest.calls.total_calls)}).`, 'calls'))
  const pa = pendingOver(data)
  if (pa.over > 0) out.push(L('bad', `**${int(pa.over)}** tickets are pending over ${R.pending.days} days, most in ${pa.top.grp}.`, 'pending'))
  const chat = latest.t('Chat'), v = avg(chat, 'afrt_sum', 'afrt_n'), t = R.frt.targetSec.Chat
  if (v != null && (chat?.afrt_n || 0) >= R.frt.minReplies && v <= t) out.push(L('good', `Chat agent first reply takes **${dur(v)}**, inside the ${tgt(t)} target${part}.`, 'frt'))
  return out
}

// ── in-card callouts ──
export function driversCallouts(data, orders7) {
  const rows = (data?.dispo7 || []).filter(r => r.dispo !== '(blank)').map(r => ({ name: trimPunct(r.dispo), cur: Number(r.cur) || 0, prev: Number(r.prev) || 0 }))
  const out = []
  const rising = rows.filter(r => r.cur >= R.drivers.minCount && r.prev > 0 && r.cur > r.prev)
    .map(r => ({ ...r, pct: chgPct(r.cur, r.prev) })).sort((a, b) => b.pct - a.pct)
  const sane = rising.filter(r => !tooBig(r.pct)).slice(0, R.drivers.rising)
  if (sane.length) out.push(L('bad', sane.map(r => `${r.name} ▲${pctTxt(r.pct)}`).join(' · '), 'drv-rise', 'Rising'))
  if (rising.some(r => tooBig(r.pct))) out.push(check('a contact reason'))
  const top = [...rows].sort((a, b) => b.cur - a.cur)[0]
  if (top && orders7 >= R.drivers.perOrdersMin) out.push(L('watch', `${top.name} ${per100(top.cur, orders7)} per 100 orders`, 'drv-top', 'Biggest'))
  return out.slice(0, R.calloutLines)
}

export function frtCallout(ch, latest) {
  const t = R.frt.targetSec[ch]
  const row = latest?.t(ch), v = avg(row, 'afrt_sum', 'afrt_n')
  if (!t || v == null || (row?.afrt_n || 0) < R.frt.minReplies) return []
  return [L(v > t ? 'bad' : 'good', `${tgt(t)} for ${ch === 'Social media' ? 'social' : ch.toLowerCase()} · now ${dur(v)}`, `frtc:${ch}`, 'Target')]
}

export function slaCallout(latest, prev) {
  const rows = SLA_ROWS.map(([ch, k, lbl]) => {
    const a = slaShare(latest, ch, k), b = slaShare(prev, ch, k)
    return { ch, lbl, a, pts: a != null && b != null && prev?.t(ch)?.afrt_n >= R.minBase ? (a - b) * 100 : null, n: latest?.t(ch)?.afrt_n || 0 }
  }).filter(x => x.a != null && x.n >= R.minBase)
  if (!rows.length) return []
  const worst = [...rows].sort((a, b) => a.a - b.a)[0]
  const drop = rows.filter(x => x.pts != null && x.pts < 0).sort((a, b) => a.pts - b.pts)[0]
  const parts = [`${worst.ch === 'Social media' ? 'Social' : worst.ch} ${pctF(worst.a)} ${worst.lbl}`]
  if (drop && !(drop.ch === worst.ch && drop.lbl === worst.lbl)) parts.push(`${drop.ch === 'Social media' ? 'Social' : drop.ch} ▼${f1(-drop.pts)} pts`)
  else if (drop && drop.pts <= -R.sla.dropPts) parts.push(`▼${f1(-drop.pts)} pts on the day`)
  return [L(worst.a < 0.5 ? 'bad' : 'watch', parts.join(' · '), 'sla-worst', 'Worst')]
}

export function hoursCallout(rows) {
  const list = (rows || []).map(r => ({ hr: r.hr, missed: (r.total || 0) - (r.answered || 0) })).filter(r => r.missed >= R.hours.minMissed).sort((a, b) => b.missed - a.missed || a.hr - b.hr)
  if (!list.length) return []
  const top = list.slice(0, R.hours.top)
  const h = x => `${String(x.hr).padStart(2, '0')}:00`
  // tied hours share one count: "12:00, 13:00 (15 each)"
  const parts = []
  for (const m of [...new Set(top.map(x => x.missed))]) {
    const g = top.filter(x => x.missed === m)
    parts.push(g.length > 1 ? `${g.map(h).join(', ')} (${m} each)` : `${h(g[0])} (${m})`)
  }
  return [L('bad', parts.join(' · '), 'calls-hours', 'Most missed')]
}

export function heatCallout(rows) {
  let best = null
  for (const r of rows || []) if (!best || r.n > best.n) best = r
  if (!best || !best.n) return []
  const hr = String(best.hr).padStart(2, '0'), hr2 = String((best.hr + 1) % 24).padStart(2, '0')
  return [L('watch', `${DOW[best.dow - 1]} ${hr}:00–${hr2}:00, ${int(best.n)} interactions`, 'heat-top', 'Busiest')]
}

export function ordersCallout(model, grain, back) {
  const m = back > 1 ? model.slice(-7) : model
  if (m.length < 2) return []
  const last = m.at(-1), prev = model.length > back ? model.at(-1 - back) : null
  const ito = div(A(last)?.interactions, last.orders?.orders), itoP = div(A(prev)?.interactions, prev?.orders?.orders)
  if (ito == null || itoP == null || !(last.orders?.orders >= R.minBase)) return []
  const c = chgPct(ito, itoP)
  if (c == null || c < R.ito.watchPct || tooBig(c)) return []
  const peak = m.reduce((a, p) => ((p.orders?.orders || 0) > (a.orders?.orders || 0) ? p : a), m[0])
  const po = peak.orders?.orders || 0, lo = last.orders?.orders || 0
  if (!po || ((po - lo) / po) * 100 < R.orders.dropPct) return []
  const k = v => (v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(Math.round(v)))
  return [L('watch', `orders fell from ${k(po)} (${periodLabel(grain, peak.key)}) to ${k(lo)}`, 'ito-orders', 'Why ITO jumped')]
}

export function pendingCallout(data, kind) {
  const { rows } = pendencyRows(data, kind)
  if (!rows.length) return []
  const o8 = r => ['9-10', '11-15', '15+'].reduce((s, b) => s + (r.v[b] || 0), 0)
  const byOver = rows.map(r => ({ grp: r.grp, over: o8(r), old: r.v['15+'] || 0, total: r.total })).filter(r => r.total >= R.pending.minGroupTickets)
  const a = [...byOver].sort((x, y) => y.over - x.over)[0]
  if (!a || !a.over) return []
  const parts = [`${a.grp} ${int(a.over)} over ${R.pending.days} days`]
  const b = [...byOver].filter(x => x.grp !== a.grp).sort((x, y) => y.old - x.old)[0]
  if (b && b.old > 0) parts.push(`${b.grp} ${int(b.old)} at 15d+`)
  return [L('bad', parts.join(' · '), `pend-${kind}`, 'Oldest load')]
}

export function channelNote(latest) {
  const four = MAIN.reduce((s, ch) => s + (latest?.t(ch)?.interactions || 0), 0)
  const all = A(latest)?.interactions || 0
  return all > four ? `${int(all - four)} interactions sit in other groups (e.g. Escalation), so ${int(four)} here vs ${int(all)} in the headline.` : ''
}

// Bold markers -> segments for rendering.
export const boldParts = text => String(text).split(/\*\*(.+?)\*\*/g).map((s, i) => ({ s, b: i % 2 === 1 }))
