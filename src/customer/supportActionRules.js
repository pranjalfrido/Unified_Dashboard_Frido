// Customer Support action cards (docs/actions/CUSTOMER_SUPPORT_RULES.md). Pure functions, no React, no new data: every rule reads the
// response the page already loaded (/api/customer-support) through the same model the page uses. Thresholds: config/metricTargets.js
// (ACTION_SUPPORT, plus SUPPORT_RULES and ACTION_RULES). Ticket ids, phone numbers and the courier behind a ticket are NOT on the page,
// so exports are counts by group / hour / reason. Cards that read the latest period are held (one grey card) while it is a partial day.
import { ACTION_SUPPORT as A, SUPPORT_RULES as S } from '../config/metricTargets.js'
import { makeAction, dataCheck, rankActions, exportButton, linkButton, nameList } from '../actions/actionModel.js'
import { SUPPORT_INSIGHT_RULES as IR } from './supportInsightRules.js'
import { avg, div, dur, int, pctF, periodLabel, pendencyRows, pendencyCsv, trimPunct, per100, shiftDay, DOW, MAIN } from './supportModel.js'

const PERM = 'customer:support'
const NAV = { page: 'customer-support' }
const mk = (rule, o) => makeAction({ perm: PERM, nav: NAV, ...o, id: `support:${rule}`, page: 'customer-support' })
const dc = (rule, o) => dataCheck({ perm: PERM, nav: NAV, ...o, id: `support:${rule}`, page: 'customer-support' })
const f1 = v => Number(v).toFixed(1)
const tgt = s => (s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${+(s / 60).toFixed(1)} min` : `${+(s / 3600).toFixed(1)} h`)
const hh = h => `${String(h).padStart(2, '0')}:00`

// ── K1: agent first reply above the channel target. Cover goes where the contacts are (busiest weekday x hour slot). ──
function frtCards({ latest, data, grain }) {
  const over = Object.entries(S.frtTargetSec).map(([ch, t]) => {
    const row = latest.t(ch), v = avg(row, 'afrt_sum', 'afrt_n')
    return { ch, t, v, n: row?.afrt_n || 0, row }
  }).filter(x => x.v != null && x.n >= S.frtMinReplies && x.v > x.t).sort((a, b) => b.v / b.t - a.v / a.t).slice(0, A.frtMaxCards)
  if (!over.length) return []
  let slot = null
  for (const r of data.heat || []) if (!slot || r.n > slot.n) slot = r
  const slotTxt = slot ? `${DOW[slot.dow - 1]} ${hh(slot.hr)}-${hh((slot.hr + 1) % 24)}` : null
  return over.map(x => {
    const agents = latest.agents?.[x.ch]
    const slaN = x.row?.sla_40s != null && x.ch === 'Chat' ? div(x.row.sla_40s, x.row.afrt_n) : null
    const label = x.ch === 'Social media' ? 'Social' : x.ch
    return mk(`frt:${x.ch}`, {
      severity: x.v > x.t * 2 ? 'bad' : 'warn', owner: 'Support',
      problem: `${label} agent first reply takes ${dur(x.v)} against a ${tgt(x.t)} target (${x.n.toLocaleString('en-IN')} replies, ${x.v >= x.t * 2 ? `${f1(x.v / x.t)}x` : `${Math.round((x.v / x.t - 1) * 100)}% over`}).`,
      why: `${slaN != null ? `Only ${f1(slaN * 100)}% of chats are answered within 40 s. ` : ''}${agents ? `${agents} agents replied on ${periodLabel(grain, latest.key)}; ` : ''}${slotTxt ? `the busiest slot overall is ${slotTxt} (${int(slot.n)} interactions).` : 'contacts peak in the day-time hours.'}`,
      action: `Add ${label.toLowerCase()} cover${slotTxt ? ` on ${slotTxt}, the busiest slot,` : ''} until first reply is back inside ${tgt(x.t)}.`,
      impactInr: null,
      button: exportButton('Export reply times', Object.keys(S.frtTargetSec).map(ch => { const r = latest.t(ch); const v = avg(r, 'afrt_sum', 'afrt_n'); return { Channel: ch, Period: periodLabel(grain, latest.key), 'Agent replies': r?.afrt_n || 0, 'Avg first reply (s)': v == null ? '' : Math.round(v), 'Target (s)': S.frtTargetSec[ch] } }), 'support_first_reply.csv'),
    })
  })
}

// ── K2: a contact driver is rising. The cause is the biggest sub-reason that rose, with the page that owns the fix. ──
const LOGI = /deliver|attempt|\bEDD\b|transit|dispatch|ship|track|courier|pick ?up|order status/i
const OWNER_BY = [[/refund|utr/i, 'Finance'], [/return|exchange|replace/i, 'Ops'], [LOGI, 'Logistics']]
function subReasons(data, dispo) {
  if (data.grain !== 'day' || !data.end) return []
  const c0 = shiftDay(data.end, -6), p0 = shiftDay(data.end, -13), p1 = shiftDay(data.end, -7)
  const m = new Map()
  for (const r of data.dispositions || []) {
    if (trimPunct(r.dispo) !== dispo || r.sub2 === '(blank)') continue
    const k = trimPunct(r.sub2)
    const o = m.get(k) || { name: k, cur: 0, prev: 0 }
    if (r.bucket >= c0 && r.bucket <= data.end) o.cur += Number(r.n) || 0
    else if (r.bucket >= p0 && r.bucket <= p1) o.prev += Number(r.n) || 0
    m.set(k, o)
  }
  return [...m.values()].map(o => ({ ...o, rise: o.cur - o.prev })).sort((a, b) => b.rise - a.rise)
}
function driverCards({ data, model, orders7 }) {
  const rows = (data.dispo7 || []).filter(r => r.dispo !== '(blank)').map(r => ({ name: trimPunct(r.dispo), cur: Number(r.cur) || 0, prev: Number(r.prev) || 0 }))
  const rising = rows.filter(r => r.cur >= IR.drivers.minCount && r.prev > 0 && (r.cur - r.prev) >= A.driverMinRise && (r.cur - r.prev) / r.prev * 100 >= A.driverRisePct)
    .sort((a, b) => (b.cur - b.prev) - (a.cur - a.prev)).slice(0, A.driverCards)
  const ordersPrev = model.length >= 14 ? model.slice(-14, -7).reduce((s, p) => s + (p.orders?.orders || 0), 0) : 0
  return rising.map(r => {
    const subs = subReasons(data, r.name).filter(s => s.rise > 0)
    const top = subs.slice(0, 2)
    const rule = OWNER_BY.find(([re]) => re.test(`${r.name} ${top[0]?.name || ''}`))
    const returns = /return|exchange|refund|replace/i.test(r.name) && !LOGI.test(top[0]?.name || '')
    const topPer = top[0] && orders7 > 0 ? `${per100(top[0].cur, orders7)}${ordersPrev > 0 ? ` (${per100(top[0].prev, ordersPrev)} the 7 days before)` : ''} per 100 orders` : null
    const pctUp = Math.round((r.cur - r.prev) / r.prev * 100)
    const rowsOut = subs.map(s => ({ Disposition: r.name, 'Sub reason': s.name, 'Last 7 days': s.cur, 'Previous 7 days': s.prev, Change: s.rise }))
    return mk(`driver:${r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, {
      severity: 'warn', owner: rule ? rule[1] : 'Support',
      problem: `${r.name} contacts rose ${pctUp}% to ${int(r.cur)} in 7 days (${int(r.prev)} the 7 days before)${orders7 > 0 ? `, ${per100(r.cur, orders7)} per 100 orders` : ''}.`,
      why: top.length ? `${top.map(s => `"${s.name}" ${int(s.cur)} (${s.prev ? `from ${int(s.prev)}` : 'new'})`).join(' and ')} drive${top.length === 1 ? 's' : ''} the rise${topPer ? `; ${top[0].name} runs at ${topPer}` : ''}.` : 'No single sub-reason explains the rise.',
      action: LOGI.test(`${r.name} ${top[0]?.name || ''}`)
        ? `Fix the cause with Logistics: ${top[0] ? `"${top[0].name}" is a delivery-side reason, so check courier delays and NDRs` : 'check courier delays and NDRs'}; send the customer an EDD update at dispatch so they do not need to ask.`
        : returns ? `Fix the cause in the return / exchange flow (${top[0] ? `"${top[0].name}"` : 'the top sub-reason'}); publish the process steps where customers ask.`
          : `Find what changed behind ${top[0] ? `"${top[0].name}"` : r.name} and fix it at the source; brief the agents meanwhile.`,
      impactInr: null,
      button: returns ? linkButton('Open Return Analysis', { page: 'sales', sub: 'shopify', sub2: 'return_analysis' })
        : LOGI.test(`${r.name} ${top[0]?.name || ''}`) ? linkButton('Open Logistics', { page: 'logistics' })
          : exportButton('Export sub-reasons', rowsOut, 'support_driver_sub_reasons.csv'),
    })
  })
}

// ── K3: tickets pending more than 8 days, by resolver group (counts only: ticket ids are not on the page). ──
const OLD = ['9-10', '11-15', '15+']
const ownerOfGroup = g => (/refund|utr|payment|coupon/i.test(g) ? 'Finance' : /reverse|warehouse|pick ?up|return/i.test(g) ? 'Ops' : /retail|store|x-?squad/i.test(g) ? 'Ops' : 'Support')
function pendingCards({ data }) {
  return ['Parent', 'Child'].map(kind => {
    const { rows } = pendencyRows(data, kind)
    const g = rows.map(r => ({ grp: r.grp, total: r.total, over: OLD.reduce((s, b) => s + (r.v[b] || 0), 0), old: r.v['15+'] || 0 }))
      .filter(r => r.over >= A.pendingMinOver && r.over / r.total >= A.pendingOverShare).sort((a, b) => b.over - a.over)
    if (!g.length) return null
    const over = g.reduce((s, r) => s + r.over, 0), old = g.reduce((s, r) => s + r.old, 0)
    const top = g.slice(0, A.pendingGroupsNamed)
    const by = Object.fromEntries(OLD.map(b => [b, rows.filter(r => g.some(x => x.grp === r.grp)).reduce((s, r) => s + (r.v[b] || 0), 0)]))
    return mk(`pending:${kind.toLowerCase()}`, {
      severity: 'bad', owner: ownerOfGroup(top[0].grp),
      problem: `${int(over)} ${kind.toLowerCase()} tickets have been pending over ${S.pendingDays} days in ${g.length} resolver group${g.length === 1 ? '' : 's'}: ${top.map(x => `${x.grp} ${int(x.over)} (${Math.round(x.over / x.total * 100)}% of its queue)`).join(', ')}.`,
      why: `${int(by['9-10'])} are 9-10 days old, ${int(by['11-15'])} are 11-15 and ${int(by['15+'])} are 15+. Ticket ids are not on this page, so the list is counts by group and age.`,
      action: `Close these ${int(over)}: start with ${nameList(top.map(x => x.grp), 3)}, oldest first${old ? ` (${int(old)} are 15+ days)` : ''}.`,
      impactInr: null, button: exportButton(`Export ${kind.toLowerCase()} ageing`, pendencyCsv(data, kind), `support_pending_${kind.toLowerCase()}.csv`),
    })
  }).filter(Boolean)
}

// ── K4: missed calls, by hour (the page's own "Most missed" hours, with enough missed share). ──
function missedCard({ data }) {
  const list = (data.callsHourly || []).map(r => ({ hr: r.hr, total: r.total || 0, missed: (r.total || 0) - (r.answered || 0) }))
    .filter(r => r.missed >= 5 && r.total >= A.missedHourMinCalls && r.missed / r.total * 100 >= A.missedHourMinSharePct).sort((a, b) => b.missed - a.missed || a.hr - b.hr)
  if (!list.length) return null
  const top = list.slice(0, A.missedHoursNamed)
  const all = (data.callsHourly || []).reduce((s, r) => ({ t: s.t + (r.total || 0), m: s.m + ((r.total || 0) - (r.answered || 0)) }), { t: 0, m: 0 })
  const topMissed = top.reduce((s, r) => s + r.missed, 0)
  return mk('missed', {
    severity: 'warn', owner: 'Support',
    problem: `${int(topMissed)} inbound calls were missed in ${nameList(top.map(r => hh(r.hr)), 3)}: ${top.map(r => `${hh(r.hr)} ${int(r.missed)} (${Math.round(r.missed / r.total * 100)}% of its calls)`).join(', ')}.`,
    why: `${int(all.m)} of ${int(all.t)} calls were missed in the window (${f1(all.m / all.t * 100)}%); these hours hold ${Math.round(topMissed / all.m * 100)}% of them.`,
    action: `Add voice agents at ${nameList(top.map(r => hh(r.hr)), 3)}; call-back numbers are not on the page, so work the missed-call list in Ozonetel.`,
    impactInr: null,
    button: exportButton('Export missed calls by hour', (data.callsHourly || []).map(r => ({ Hour: hh(r.hr), Calls: r.total, Answered: r.answered, Missed: (r.total || 0) - (r.answered || 0) })).sort((a, b) => a.Hour < b.Hour ? -1 : 1), 'support_missed_calls_by_hour.csv'),
  })
}

// ── K5: escalation rate up (needs a real base of escalations, not a handful). ──
function escalationCard({ latest, prev, grain }) {
  const a = latest?.t('All'), b = prev?.t('All')
  if (!a || !b || !(a.interactions >= 100) || !(b.interactions >= 100) || !(a.escalations >= A.escalationMinCount)) return null
  const e1 = a.escalations / a.interactions, e0 = b.escalations / b.interactions
  const pts = (e1 - e0) * 100
  if (pts < S.escalationUpPts) return null
  const ch = MAIN.map(c => ({ c, n: latest.t(c)?.escalations || 0 })).sort((x, y) => y.n - x.n)[0]
  return mk('escalation', {
    severity: 'warn', owner: 'Support',
    problem: `Escalations rose ${f1(pts)} pts to ${pctF(e1)} (${int(a.escalations)} of ${int(a.interactions)}) from ${pctF(e0)} on ${periodLabel(grain, prev.key)}.`,
    why: ch && ch.n > 0 ? `${ch.c} carries the most escalations (${int(ch.n)}).` : '',
    action: 'Read this period\'s escalated tickets with the Support lead and fix the top repeat reason at its source.',
    impactInr: null, button: null,
  })
}

// ── data checks ──
function dataChecks({ data, latest, dayLoading, partialToday }) {
  const out = []
  if (dayLoading) out.push(dc('partial', {
    problem: partialToday ? 'Today is a partial day: tickets and calls are still arriving.' : "Yesterday's support data is partial until the 11:00 IST rebuild.",
    why: 'First-reply and escalation cards read the latest period, so they are held until it is complete. Pending, missed calls and contact drivers are not affected.', action: '',
  }))
  const ab = data.agentBoard || [], un = ab.find(r => r.agent === 'Unassigned'), totI = ab.reduce((s, r) => s + (r.interactions || 0), 0)
  if (un && totI > 0 && un.interactions / totI >= A.unassignedMinShare) out.push(dc('unassigned', {
    problem: `"Unassigned" is the largest agent bucket: ${int(un.interactions)} of ${int(totI)} interactions (${Math.round(un.interactions / totI * 100)}%), first reply ${dur(avg(un, 'afrt_sum', 'afrt_n'))} on average.`,
    why: 'It is the bot / auto-closed bucket, not a person, so it is left out of every agent action.', action: '',
  }))
  const inb = latest?.t('Inbound'), v = avg(inb, 'afrt_sum', 'afrt_n')
  if (v != null && (inb?.afrt_n || 0) >= S.frtMinReplies && v > 24 * 3600) out.push(dc('inbound-frt', {
    problem: `Inbound (tickets) first reply shows ${dur(v)} on ${int(inb.afrt_n)} replies.`,
    why: 'Phone-source tickets have no first-reply clock, so this is not a service-speed figure and no action names it.', action: '',
  }))
  return out
}

// input: what the page already holds. `latest` / `prev` / `model` come from buildModel; orders7 from orders7Of.
export function buildSupportActions({ data, model, latest, prev, grain = 'day', dayLoading = false, partialToday = false, orders7 = 0 } = {}) {
  if (!data || !latest) return []
  const inp = { data, model: model || [], latest, prev, orders7, grain }
  const run = f => { try { return [].concat(f(inp) || []) } catch { return [] } }
  const held = dayLoading
  const list = [
    ...(held ? [] : run(frtCards)), ...run(driverCards), ...run(pendingCards), ...run(missedCard), ...(held ? [] : run(escalationCard)),
    ...dataChecks({ data, latest, dayLoading, partialToday }),
  ].filter(Boolean)
  return rankActions(list)
}
