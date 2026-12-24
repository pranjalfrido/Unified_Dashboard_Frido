// Courier allocation, phone view: pure view-models and formatters (no React).
// Every figure comes from the same files and the same rules as CourierAllocDesktop.jsx / allocInsightRules.js;
// only the wording of numbers differs (owner rule: totals in Cr / L / K, per-unit values in whole rupees).
import { int, pct, pct0, days, nameOf, shortName, courierOf, zoneText, bandOfRule, monShort, monYear, daysBetween } from './allocData.js'
import { ALLOC_RULES, rtoRed, pickupRed, replaceRed, sureClass, SEV, ruleStatus, changeText, overviewAlerts } from './allocInsightRules.js'

// ── number format ────────────────────────────────────────────────────────────
// Counts and rupee totals: 1.38 L · 66.1 K · 1.86 Cr · ₹12.4 L · ₹14 K. One format per column.
const sgn = n => (+n < 0 ? '−' : '')
export function fmtCount(n) {
  if (n == null || !Number.isFinite(+n)) return '—'
  const a = Math.abs(+n), s = sgn(n)
  if (a >= 1e7) return `${s}${(a / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `${s}${(a / 1e5).toFixed(2)} L`
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(1)} K`
  return `${s}${Math.round(a)}`
}
// ₹ totals, no sign (unsigned like desktop rs())
export function fmtRs(n) {
  if (n == null || !Number.isFinite(+n)) return '—'
  const a = Math.abs(+n)
  if (a >= 1e7) return `₹${(a / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `₹${(a / 1e5).toFixed(1)} L`
  if (a >= 1e4) return `₹${(a / 1e3).toFixed(0)} K`
  if (a >= 1e3) return `₹${(a / 1e3).toFixed(1)} K`
  return `₹${Math.round(a)}`
}
// signed ₹ total for rows: −₹14 K / +₹3.6 K / ₹0 (same ₹0 cut-off as desktop rsSigned)
export function fmtRsSigned(n) {
  if (n == null || !Number.isFinite(+n)) return '—'
  if (Math.abs(n) < 50) return '₹0'
  return `${n < 0 ? '−' : '+'}${fmtRs(n)}`
}
// per-unit rupees (₹/parcel): whole rupees
export const fmtUnit = n => (n == null || !Number.isFinite(+n) ? '—' : `₹${Math.round(+n).toLocaleString('en-IN')}`)
// small signed count: −96 / +3 / 0 (whole), −2.5 below 10
export function fmtSigned(n) {
  if (n == null || !Number.isFinite(+n)) return '—'
  const a = Math.abs(+n)
  if (Math.round(a) === 0 && a < 0.05) return '0'
  const t = a >= 10 ? int(a) : (Math.round(a * 10) / 10).toFixed(Math.abs(a - Math.round(a)) < 0.05 ? 0 : 1)
  return `${+n < 0 ? '−' : '+'}${t}`
}

// The desktop sentences (allocInsightRules.js) use short()/rs() ("8.1k", "₹1.46 L"). On the phone the same sentence
// reads "8.1 K" and "₹1.5 L".
export function phoneText(s) {
  return String(s ?? '')
    .replace(/(\d+(?:\.\d+)?)k\b/g, '$1 K')
    .replace(/₹(\d+(?:\.\d+)?) L/g, (_, v) => `₹${(+v).toFixed(1)} L`)
}
export const plain = s => String(s ?? '').replace(/\*\*/g, '')

// ── months, mix ──────────────────────────────────────────────────────────────
export const winLabel = meta => meta.window.today.map(monShort).join('–').replace(/–.*–/, '–')   // Sep–Nov
export function monthBars(months, meta) {
  const end = meta.window.end.slice(0, 7), win = new Set(meta.window.today)
  return (months || []).filter(m => m.month <= end).map(m => ({ month: m.month, n: m.n, on: win.has(m.month) }))
}
export const MIX_COL = ['#1f5a3d', '#2f7a55', '#5e9a78', '#8fb8a0', '#c4dccd']
// Top 4 + Others (n); n counts the active accounts in the rest, like desktop's "Others (n)".
export function mixSegs(h, ov, top = 4) {
  const mix = h.mix || []
  const head = mix.slice(0, top), rest = mix.slice(top)
  const other = rest.reduce((t, m) => t + m.share, 0)
  const actSet = new Set((ov.account_health || []).filter(a => a.active).map(a => a.account_code))
  const restActive = rest.filter(m => actSet.has(m.code)).length
  const n = restActive || Math.max(0, (h.active_accounts || 0) - head.length) || rest.length
  return [...head.map((m, i) => ({ name: shortName(m.name), share: m.share, c: MIX_COL[i] })), ...(other > 0 ? [{ name: `Others (${n})`, share: other, c: MIX_COL[4] }] : [])]
}
export function overviewHead(ov, meta) {
  const h = ov.headline, k = ov.kpi, win = winLabel(meta)
  return {
    value: fmtCount(h.fwd_pm), raw: h.fwd_pm,
    sub: `${win} average · ${h.warehouses} warehouses · ${h.active_accounts} active courier accounts`,
    bars: monthBars(h.months, meta), segs: mixSegs(h, ov), active: h.active_accounts,
    tiles: [
      { key: 'cod', label: 'COD returns', value: pct(k.cod_rto), raw: k.cod_rto, def: 'Returns ÷ resolved (delivered + returned + lost), COD, forward B2C, active accounts, 12 months' },
      { key: 'pre', label: 'Prepaid returns', value: pct(k.prepaid_rto), raw: k.prepaid_rto, def: 'Returns ÷ resolved (delivered + returned + lost), prepaid only' },
      { key: 'sdp', label: 'Same-day pickup', value: pct0(k.sdp_am), raw: k.sdp_am, def: 'Picked up on the AWB-created date ÷ picked up, AWBs created before noon' },
      { key: 'loc', label: 'Local share', value: pct0(k.local_share), raw: k.local_share, def: meta.definitions?.local_share || 'Parcels shipped from the nearest warehouse' },
    ],
  }
}

// ── filters (same predicates as desktop) ─────────────────────────────────────
export const NO_FILTERS = { wh: '', pay: '', zone: '', band: '', acct: '', sure: '' }
export const ruleOk = F => r => (!F.wh || r.warehouse === F.wh) && (!F.zone || String(r.zones || '').includes(F.zone)) && (!F.band || bandOfRule(r) === F.band)
  && (!F.acct || r.new_account === F.acct || r.from_account === F.acct) && (!F.sure || r.sure === F.sure) && (!F.pay || !r.set_pay || r.set_pay === F.pay)
// "What to change this week" has its own desktop predicate (no pay filter)
export function weekRows(ov, F) {
  return (ov.week12 || []).filter(r => (!F.wh || r.warehouse === F.wh) && (!F.acct || r.new_account === F.acct || r.from_account === F.acct) && (!F.sure || r.sure === F.sure)
    && (!F.zone || String(r.zones || '').includes(F.zone)) && (!F.band || bandOfRule(r) === F.band))
}
export function weekTotals(ov, F) {
  const wk = weekRows(ov, F), w12 = (ov.lead || []).find(l => l.key === 'week12')
  const filtered = wk.length !== (ov.week12 || []).length
  const perDay = wk.reduce((t, r) => t + (r.per_day || 0), 0)
  return filtered ? { n: wk.length, perDay, rto: wk.reduce((t, r) => t + (r.rto_pm || 0), 0), cost: wk.reduce((t, r) => t + (r.cost_pm || 0), 0), moved: wk.reduce((t, r) => t + (r.moved_pm || 0), 0) }
    : { n: w12?.rules, perDay, rto: w12?.rto_pm, cost: w12?.cost_pm, moved: w12?.moved_pm }
}

// ── rules ────────────────────────────────────────────────────────────────────
// "How sure": the desktop's own High / Medium / Low (sureClass g / m / n), no phone-only wording.
export const sureText = r => r.sure
export const SURE_TONE = { g: 'good', m: 'neutral', n: 'neutral' }
export const sureToneOf = sure => SURE_TONE[sureClass(sure)]
export function ruleWhere(r, meta) {
  if (r.kind === 'set') return `${int(r.pincode_count)} problem pincodes from ${r.warehouse}`
  return `${r.warehouse} → ${zoneText(meta, r.zones) || 'these pincodes'}`
}
export const ruleTitle = (r, meta) => `${ruleWhere(r, meta)} · ${r.set_pay || 'all'} · ${r.weight_label}`
export const ruleFromTo = (r, meta) => `${shortName(nameOf(meta, r.from_account))} → ${shortName(r.new_name || nameOf(meta, r.new_account))}`
// the one effect a row leads with: returns, else days, else cost
export function ruleEffect(r) {
  if (r.rto_pm != null && Math.round(-r.rto_pm) >= 1) return { text: `${fmtSigned(r.rto_pm)} returns`, good: r.rto_pm < 0 }
  if (r.days_per_parcel != null && Math.abs(r.days_per_parcel) >= ALLOC_RULES.fasterMin) return { text: `${r.days_per_parcel < 0 ? '−' : '+'}${Math.abs(r.days_per_parcel).toFixed(1)} days`, good: r.days_per_parcel < 0 }
  return { text: fmtRsSigned(r.cost_pm), good: (r.cost_pm || 0) < 0 }
}
export function ruleStatusText(r, meta) { return ruleStatus(r, meta).t }
// "Today vs Suggested": the data holds today's courier share and the change per moved parcel (not absolute rates).
export function ruleCompare(r, meta) {
  const t0 = (r.today || []).slice().sort((a, b) => (b.share || 0) - (a.share || 0))[0]
  const ptm = String(r.reason || '').match(/RTO (-?[\d.]+) pt/)
  const dpp = r.days_per_parcel, perParcel = r.moved_pm ? r.cost_pm / r.moved_pm : null
  const dLine = []
  if (ptm) dLine.push(`${+ptm[1] < 0 ? '−' : '+'}${Math.abs(+ptm[1]).toFixed(1)} pt returns`)
  if (dpp != null && Math.abs(dpp) >= ALLOC_RULES.fasterMin) dLine.push(`${dpp < 0 ? '−' : '+'}${Math.abs(dpp).toFixed(1)} d`)
  if (perParcel != null && Math.abs(perParcel) >= 0.5) dLine.push(`${perParcel < 0 ? '−' : '+'}${fmtUnit(Math.abs(perParcel))} / parcel`)
  return {
    today: { name: shortName(t0?.name || nameOf(meta, r.from_account)), sub: t0 ? `${pct0(t0.share)} of these parcels today` : 'today\'s courier' },
    next: { name: shortName(r.new_name || nameOf(meta, r.new_account)), sub: dLine.length ? dLine.join(' · ') : 'about the same' },
  }
}
export function ruleEffects(r) {
  const dpp = r.days_per_parcel
  return [
    ['Parcels a month', fmtCount(r.moved_pm), null],
    ['Returns a month', fmtSigned(r.rto_pm), r.rto_pm < 0],
    ['Cost a month', fmtRsSigned(r.cost_pm), r.cost_pm < 0],
    ['Days faster', dpp == null || Math.abs(dpp) < ALLOC_RULES.fasterMin ? '—' : dpp < 0 ? (-dpp).toFixed(1) : `+${dpp.toFixed(1)} slower`, dpp != null && dpp < 0],
  ]
}
// ClickPost rule as readable lines (the copied text is ruleCopyText, unchanged)
export function ruleLines(r) {
  const n = (r.drop_pincodes || []).length
  const parts = []
  parts.push(`IF drop pincode IN [${int(n)} pincodes]`)
  if (r.set_pay) parts.push(`AND payment = ${r.set_pay}`)
  if (r.weight_max_g) parts.push(`AND weight ${r.weight_min_g ? `> ${r.weight_min_g} g and ` : ''}<= ${r.weight_max_g} g`)
  if ((r.pickup_pincodes || []).length) parts.push(`AND pickup pincode IN ${(r.pickup_pincodes || []).slice(0, 3).join(', ')}${r.pickup_pincodes.length > 3 ? '…' : ''}`)
  parts.push(`THEN courier = ${(r.P || []).map(p => `P${p.p} ${p.code}`).join(', ')}`)
  return parts
}
export function chipCounts(rows) {
  const c = { all: rows.length, High: 0, Medium: 0, Low: 0, COD: 0, Prepaid: 0 }
  for (const r of rows) { if (c[r.sure] != null) c[r.sure]++; if (r.set_pay === 'COD') c.COD++; if (r.set_pay === 'Prepaid') c.Prepaid++ }
  return c
}
export function chipFilter(rows, chip) {
  return chip === 'High' || chip === 'Medium' || chip === 'Low' ? rows.filter(r => r.sure === chip) : chip === 'COD' || chip === 'Prepaid' ? rows.filter(r => r.set_pay === chip) : rows
}
export function ruleSearchText(r, meta) {
  return [ruleTitle(r, meta), ruleFromTo(r, meta), r.new_account, courierOf(meta, r.new_account), (r.drop_pincodes || []).slice(0, 400).join(' ')].join(' ').toLowerCase()
}
export const weekTitle = (r, meta) => ruleTitle(r, meta)
export { changeText }

// ── alerts ───────────────────────────────────────────────────────────────────
// Alert severity: the desktop's Critical / Watch / Info.
export const ALERT_LABEL = SEV

// ── accounts ─────────────────────────────────────────────────────────────────
// Account flags: only the desktop's own red lines (no phone-only Good / Watch / Replace). The desktop shows the share of volume rated
// "replace" in red from stdReplaceRed (20%), COD returns above its mix in red (rtoRed) and same-day pickup below 60% in red (pickupRed).
// `replace` = the largest share rated replace among the metrics asked for, only when the desktop would draw it red (else null).
export function accountFlags(a, metric = 'all') {
  const s = a.std || {}
  const shares = metric === 'cod' ? [s.rto_pct?.replace] : metric === 'speed' ? [s.speed_p50?.replace] : [s.rto_pct?.replace, s.speed_p50?.replace]
  const top = Math.max(0, ...shares.filter(v => v != null))
  return { replace: shares.some(replaceRed) ? top : null, codRed: !!rtoRed(a), pickupRed: !!pickupRed(a.Prepaid_same_day_pickup_am_pct) }
}
export function accountRows(ov, F) {
  const acc = (ov.account_health || []).filter(a => a.active && (!F.acct || a.account_code === F.acct))
  const tot = acc.reduce((t, a) => t + (a.last_month || 0), 0) || 1
  return acc.map(a => ({ a, share: (a.last_month || 0) / tot, flags: accountFlags(a) }))
}
export function stdRow(a, metric) {
  if (metric === 'cod') {
    const ok = a.COD_resolved > 300
    return { std: a.std?.rto_pct, sub: ok ? `${pct(a.COD_rto_pct)} returns · normal ${pct(a.COD_rto_expected_for_its_mix)}` : 'too few COD parcels to judge', flags: ok ? accountFlags(a, 'cod') : null }
  }
  if (metric === 'speed') {
    const ok = a.Prepaid_resolved > 300
    return { std: a.std?.speed_p50, sub: ok ? `${days(a.Prepaid_speed_p50)} median · first attempt ${pct0(a.Prepaid_fasr)}` : 'too few prepaid parcels to judge', flags: ok ? accountFlags(a, 'speed') : null }
  }
  const v = a.Prepaid_same_day_pickup_am_pct
  return { std: null, pickup: v, sub: `${pct0(v)} picked up the same day (orders before 12:00)`, flags: v == null ? null : { replace: null, pickupRed: !!pickupRed(v) } }
}

// ── cost: rate card vs invoices, volume discounts, contracts ─────────────────
export function rateRows(cost, ov, F) {
  const byAcc = new Map()
  for (const x of cost.rate_vs_invoice || []) {
    const o = byAcc.get(x.account_code) || { ...x, n: 0, _l: 0, _c: 0, causes: [] }
    o.n += x.n; o._l += x.ledger_avg * x.n; o._c += x.contract_avg * x.n
    for (const c of x.causes || []) { const e = o.causes.find(y => y.cause === c.cause); if (e) e.n = Math.max(e.n, c.n); else o.causes.push({ ...c }) }
    byAcc.set(x.account_code, o)
  }
  return [...byAcc.values()].map(o => ({ ...o, ledger_avg: o._l / o.n, contract_avg: o._c / o.n, gap_pct: o._l / o._c - 1, last_month: (ov.account_health || []).find(a => a.account_code === o.account_code)?.last_month }))
    .filter(o => !F.acct || o.account_code === F.acct).sort((a, b) => b.n - a.n)
}
export const gapRed = o => o.gap_pct > ALLOC_RULES.rateGapFlag
export function tierRows(cost) {
  const tiers = cost.tiers?.contract_tiers || {}
  const restated = cost.tiers?.restated || []
  return [
    { name: 'Delhivery NDD', t: tiers.Delhivery?.discountPct, now: restated.find(r => r.tier_account === 'Delhivery NDD')?.Nov_volume },
    { name: 'Shadowfax', t: tiers.Shadowfax?.discountPct, now: restated.find(r => r.tier_account === 'Shadowfax')?.Nov_volume },
  ].filter(x => x.t && x.now != null).map(x => {
    const top = x.t[x.t.length - 1][0] / 0.87
    const cur = x.t.filter(([v]) => x.now >= v).pop(), nxt = x.t.find(([v]) => x.now < v)
    return { ...x, top, cur, nxt, nowPct: Math.min(100, (x.now / top) * 100), nxtPct: nxt ? Math.min(100, (nxt[0] / top) * 100) : null }
  })
}
const dmy = d => { const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${+m[3]} ${monShort(`${m[1]}-${m[2]}`)} ${m[1]}` : d }
export function contractEnds(c) {
  if (!c.end) return 'open-ended'
  if (/^\d{4}-\d{2}$/.test(c.end)) return `ends ${monYear(c.end)}`
  return `ends ${dmy(c.end)}`
}

// ── pincodes ─────────────────────────────────────────────────────────────────
export const KG_OPTS = [['0.5', 500], ['1', 1000], ['2', 2000], ['5+', 5001]]
// Same lookup as desktop PinCheck.check(), given the shard entry.
export function pinResult({ shard, p, pay, wh, grams, rf, meta }) {
  const e = shard?.[p]
  const other = pay === 'COD' ? 'Prepaid' : 'COD'
  if (!e) return { err: (shard?.few || []).includes(p) ? `Too few parcels to judge: ${p} had fewer than ${meta.counts?.pin_floor || 10} parcels of either payment type in 12 months.` : `No forward parcels to ${p} in the last 12 months.` }
  const usedPay = e[pay[0]] ? pay : other
  const x = { ...e[usedPay[0]], city: e.c, nearest: e.w }
  const rule = (rf?.rules || []).find(r => r.warehouse === wh && (r.drop_pincodes || []).includes(p) && grams > (r.weight_min_g || 0) && grams <= (r.weight_max_g || 1e9) && (!r.set_pay || r.set_pay === pay) && ['a', 'c', 'b'].includes(r.list))
  return { p, x, usedPay, few: usedPay !== pay, rule }
}
export const titleCase = s => String(s || '').toLowerCase().replace(/(^|[\s,-])([a-z])/g, (_, a, b) => a + b.toUpperCase())

// ── month bars for one account (partial last month is lighter, left out of the scale) ──
export function accountBars(months, dataTime) {
  const ent = Object.entries(months || {}).filter(([, v]) => v > 0)
  const dt = dataTime ? String(dataTime).slice(0, 10) : null
  const part = m => !!dt && dt.slice(0, 7) === m && +dt.slice(8, 10) < new Date(+dt.slice(0, 4), +dt.slice(5, 7), 0).getDate()
  return ent.map(([m, v]) => ({ month: m, n: v, partial: part(m) }))
}

// ── return pickups (same wording rules as the desktop's revBetter / revWorse) ──
export const revBetter = reason => {
  const m = String(reason || '').split(';')[0].split(':').slice(1).join(':').split(',')[0].trim()
  return m.replace(/pickup <=2d/, 'picked up within 2 days').replace(/pickup success/, 'successful pickups').replace(/ pt\b/, ' points').replace(/delivered <=5d of pickup/, 'back at the warehouse within 5 days').replace(/speed \(AWB->delivered\)/, 'time to reach the warehouse')
}
export const revWorse = w => (w ? String(w).split(';').map(s => s.trim().replace(/ by up to /, ' by ').replace(/delivered <=5d of pickup/, 'back at the warehouse within 5 days').replace(/speed \(AWB->delivered\)/, 'time to reach the warehouse').replace(/pickup <=2d/, 'picked up within 2 days').replace(/ pt\b/, ' points')).join('; ') : null)
export const revTitle = (r, meta) => `Returns from ${zoneText(meta, r.zones)} to ${r.warehouse}, ${r.weight_label}`

// "Recommended courier changes": the four list totals (desktop tiles)
export function listTiles(ov) {
  const t = ov.tiles || {}
  return [
    ['Do this week', t.week1], ['Ready after that', t.ready_after], ['Needs a courier OK first', t.needs_ok], ['Later: new pickup', t.later],
  ].map(([name, x]) => ({ name, n: x?.rules ?? 0, perDay: x?.per_day, fewer: -(x?.rto_pm || 0), saves: -(x?.cost_pm || 0) }))
}

// ── account view ─────────────────────────────────────────────────────────────
export function accountCost(cost, code) {
  const rows = (cost?.rate_vs_invoice || []).filter(x => x.account_code === code)
  const n = rows.reduce((t, x) => t + x.n, 0)
  return n ? rows.reduce((t, x) => t + x.ledger_avg * x.n, 0) / n : null
}
export function accountDelta(a, meta) {
  const last = meta.window.last_month, [y, mo] = last.split('-').map(Number)
  const prev = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`
  const l = a.months?.[last], p = a.months?.[prev]
  return l != null && p ? { delta: (l / p - 1) * 100, prev } : null
}
export function awayRules(rf, acct) {
  return (rf?.rules || []).filter(r => r.from_account === acct && r.new_account !== acct && ['a', 'c', 'b'].includes(r.list)).sort((x, y) => (y.moved_pm || 0) - (x.moved_pm || 0))
}
// ── alerts, contracts ────────────────────────────────────────────────────────
export const alertRows = (ov, meta, rf) => overviewAlerts(ov, meta, rf?.rules)
const endKey = (c, meta) => c.days_left ?? (c.end ? daysBetween(meta.as_of, /^\d{4}-\d{2}$/.test(c.end) ? `${c.end}-01` : c.end) : 1e6)
export const sortedContracts = (cost, meta) => (cost.contracts || []).slice().sort((a, b) => endKey(a, meta) - endKey(b, meta))
export function contractTodo(c, ov) {
  const ermiss = (ov.elasticrun_min || []).filter(e => !e.meets_100_NDD_most_days).map(e => e.warehouse)
  if (c.courier === 'ElasticRun' && c.days_left != null && c.days_left <= ALLOC_RULES.contractWarnDays) return `Renew${ermiss.length ? `; minimum already missed at ${ermiss.join(', ')}` : ''}`
  if (c.active === false) return `Inactive${c.last_shipment ? ` since ${dmy(c.last_shipment)}` : ''}: ${c.end ? 'decide renew or close' : 'decide keep or close'}`
  if (c.terms?.openIssue) return c.terms.openIssue.replace(/^confirm/, 'Confirm')
  return ''
}
