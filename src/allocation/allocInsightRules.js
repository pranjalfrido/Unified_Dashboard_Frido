// Courier allocation: every generated sentence on the desktop page comes from here —
// change sentences, statuses, "Our take", "What stands out" lines and alerts.
// Writing rule (ALLOC_INTERACTIONS.md): warehouse → destination area → weight → courier first;
// zone names, not letters; "returns" not "RTO" in sentences; How sure = High / Medium / Low.
// A line whose data is missing is left out (returns null). What stands out is always an even count, reached by ADDING a spare point
// (preview round A7), never by dropping one; only when no spare exists is the weakest dropped.
import { makeDedupe, evenLines, evenFill } from '../inventory/inventoryInsightRules.js'
import { int, pct, pct0, short, rs, nameOf, shortName, courierOf, zoneText, dayMonYear, monShort, daysBetween } from './allocData.js'

export { makeDedupe, evenLines, evenFill }

export const ALLOC_RULES = {
  watchRedPickup: 0.6,        // same-day pickup (AWB before 12:00) below this is red / a hold
  rtoVsExpectedRed: 0.03,     // COD return rate this far above its own mix's normal is red
  stdReplaceRed: 0.2,         // share of volume rated "replace" shown red from here
  bigAccountNov: 5000,        // alerts on account quality only for accounts this big (parcels in the last full month)
  contractWarnDays: 90,       // contract alert inside this many days
  rateGapFlag: 0.05,          // invoice vs rate card gap flagged from here
  fasterMin: 0.05,            // days per parcel below this shows as "—"
}

// ── statuses ─────────────────────────────────────────────────────────────────
export function ruleStatus(r, meta) {
  if (r.week === 'week 1') return { t: 'Do this week', c: 'p' }
  if (r.list === 'a') return { t: 'Ready', c: 'g' }
  if (r.list === 'c') return { t: `Ask ${courierOf(meta, r.new_account)}`, c: 'w' }
  if (r.list === 'b') return { t: 'Later: new pickup', c: 'n' }
  if (r.list === 'd') return { t: 'Pilot', c: 'n' }
  return { t: 'Minor', c: 'n' }
}
export const sureClass = s => (s === 'High' ? 'g' : s === 'Medium' ? 'm' : 'n')

// ── the change sentence ──────────────────────────────────────────────────────
// returns **bold** markup; render with <Rich>
export function changeText(r, meta) {
  const nu = shortName(r.new_name || nameOf(meta, r.new_account))
  const from = shortName(nameOf(meta, r.from_account))
  if (r.kind === 'set') return `**${int(r.pincode_count)} problem pincodes** from ${r.warehouse}: **${nu}** instead of ${from}`
  const where = `${r.warehouse} → ${zoneText(meta, r.zones) || 'these pincodes'}, ${r.weight_label}`
  if (r.kind === 'fallback') {
    const keep = (r.P || []).find(p => p.code !== r.new_account)
    return `${where}: keep ${shortName(keep?.name || 'today\'s courier')} first, make **${nu}** the backup`
  }
  if (r.from_account && r.from_account === r.new_account) return `${where}: make **${nu}** first for all (it carries ${pct0(r.from_share)} today)`
  return `${where}: **${nu}** instead of ${from}`
}
export function reverseChangeText(r, meta) {
  return `Returns from ${zoneText(meta, r.zones)} to **${r.warehouse}**, ${r.weight_label}: **${r.new_name}** instead of ${r.today_name}`
}

// ── what gets better / what to watch (short, for tables) ─────────────────────
export function betterParts(r) {
  const out = []
  if (r.rto_pm != null && Math.round(-r.rto_pm) >= 1) out.push(`${int(-r.rto_pm)} fewer returns`)
  if (r.days_per_parcel != null && r.days_per_parcel <= -ALLOC_RULES.fasterMin) out.push(`${(-r.days_per_parcel).toFixed(1)} days sooner`)
  if (r.cost_pm != null && r.cost_pm <= -50) out.push(`${rs(r.cost_pm)} cheaper`)
  return out
}
const WORSE = [
  [/lost\/damaged worse by up to ([\d.]+) pt/, (v, long) => (long ? `lost or damaged parcels worse by ${v} points` : `lost/damaged up ${v} pts`)],
  [/speed \(AWB->delivered\) worse by up to ([\d.]+) d/, (v, long) => (long ? `delivery time worse by ${v} d` : `delivery time up ${v} d`)],
  [/FASR worse by up to ([\d.]+) pt/, (v, long) => (long ? `first-attempt delivery worse by ${v} points` : `first attempt down ${v} pts`)],
  [/RTO worse by up to ([\d.]+) pt/, (v, long) => (long ? `returns worse by ${v} points` : `returns up ${v} pts`)],
]
export function worseList(worse, long = false) {
  if (!worse) return []
  return String(worse).split(';').map(s => s.trim()).filter(Boolean).map(s => {
    for (const [re, f] of WORSE) { const m = s.match(re); if (m) return f(m[1], long) }
    return s.replace(/RTO/g, 'returns')
  })
}
export const slipsOnSale = r => !!r.peak_flag
export function watchText(r) {
  const w = worseList(r.worse_metrics)
  if (slipsOnSale(r)) w.push('pause on sale days')
  return w.length ? w.join('; ') : 'nothing major'
}

// hold reason → plain sentence
export function holdSentence(r, meta) {
  const h = r.hold_reason
  if (!h) return null
  const nu = shortName(r.new_name || nameOf(meta, r.new_account))
  let m = h.match(/same-day pickup \(AWB before 12:00\) (\d+)% at (\w+)/)
  if (m) return `${nu} picks up only ${m[1]}% of orders the same day at ${m[2]}; ask for a pickup commitment first`
  m = h.match(/more than doubles .* at (\w+) \(([\d.]+) -> ([\d.]+)\/day\)/)
  if (m) return `it would more than double ${nu} pickups at ${m[1]} (${int(+m[2])} → ${int(+m[3])} a day); ask for a pickup commitment first`
  m = h.match(/does not pick up at (\w+)/)
  if (m) return `${nu} does not pick up at ${m[1]} yet, so it needs a new pickup first`
  return h.replace(/RTO/g, 'returns')
}

// ── Our take ─────────────────────────────────────────────────────────────────
export function ourTake(r, meta) {
  const nu = r.new_name || nameOf(meta, r.new_account)
  const wins = []
  if (r.rto_pm != null && Math.round(-r.rto_pm) >= 1) wins.push(`about **${int(-r.rto_pm)} fewer returns** a month`)
  if (r.days_per_parcel != null && r.days_per_parcel <= -ALLOC_RULES.fasterMin) wins.push(`parcels arrive **${(-r.days_per_parcel).toFixed(1)} days sooner**`)
  if (r.cost_pm != null && r.cost_pm <= -50) wins.push(`it costs **${rs(r.cost_pm)} less** a month`)
  const first = wins.length ? `On these pincodes ${nu} has done better than today's courier: ${wins.join(', ')}.` : `On these pincodes ${nu} does about as well as today's courier.`
  const watch = worseList(r.worse_metrics, true)
  if (r.cost_pm != null && r.cost_pm >= 50) watch.push(`it costs ${rs(r.cost_pm)} a month more`)
  if (slipsOnSale(r)) watch.push('it slips on sale days, so pause it on peak days')
  const hs = r.hold ? holdSentence(r, meta) : null
  if (hs) watch.push(hs)
  const sure = r.sure === 'High' ? 'Confident: it held all year.'
    : r.sure === 'Medium' ? 'Fairly confident: part of the volume has a strong track record.'
      : 'Early signal: fewer parcels behind it, so try it as a pilot.'
  const text = [first, watch.length ? `Watch: ${watch.join('; ')}.` : null, sure].filter(Boolean).join(' ')
  const t0 = (r.today || []).slice().sort((a, b) => (b.share || 0) - (a.share || 0))[0]
  const today = t0 ? `Today these parcels go mostly with ${t0.name} (${pct0(t0.share)}).` : null
  return { text, today }
}

// ── ClickPost rule text (Copy rule and the CSV use the same builder) ─────────
export function ruleCondition(r) {
  const parts = [`delivery_type = ${r.delivery_type || 'FORWARD'}`, `pickup_pincode In ${(r.pickup_pincodes || []).join(',')}`, `drop_pincode In ${(r.drop_pincodes || []).join(',')}`]
  if (r.weight_max_g) parts.push(`weight <= ${r.weight_max_g}`)
  for (const c of r.channel_exclusions || ['AMAZON_API_NEW', 'AMAZON_EASYSHIP_SELFSHIP']) parts.push(`channel_name != ${c}`)
  return parts.join(' AND ')
}
export const priorityText = P => (P || []).map(p => `P${p.p} ${p.code}`).join('; ')
export function ruleCopyText(r, name = r.id || r.rule_name) {
  return `Rule name: ${name}\nCondition: ${ruleCondition(r)}\nCourier priority: ${priorityText(r.P)}`
}
export function clickpostRow(r, name, order, warehouse) {
  const P = r.P || []
  return {
    order, rule_name: name, warehouse, delivery_type: r.delivery_type || 'FORWARD',
    pickup_pincodes: (r.pickup_pincodes || []).join(','), weight_max_g: r.weight_max_g ?? '',
    channel_exclusions: (r.channel_exclusions || []).join(','),
    P1: P[0]?.code || '', P2: P[1]?.code || '', P3: P[2]?.code || '', P4: P[3]?.code || '',
    pincode_count: (r.drop_pincodes || []).length, drop_pincodes: (r.drop_pincodes || []).join(','),
    condition: ruleCondition(r), copy_rule_text: ruleCopyText(r, name),
  }
}
// one rule per row; a rule's guard rules come first (they must sit above it in ClickPost)
export function clickpostRows(rules) {
  const out = []
  for (const r of rules) {
    for (const g of r.guards || []) out.push(clickpostRow({ ...g, channel_exclusions: r.channel_exclusions }, g.rule_name, out.length + 1, r.warehouse))
    out.push(clickpostRow(r, r.id, out.length + 1, r.warehouse))
  }
  return out
}

// ── account health colouring ─────────────────────────────────────────────────
export const rtoRed = a => a.COD_rto_vs_expected_pts != null && a.COD_rto_vs_expected_pts > ALLOC_RULES.rtoVsExpectedRed
export const pickupRed = v => v != null && v < ALLOC_RULES.watchRedPickup
export const replaceRed = v => v != null && v >= ALLOC_RULES.stdReplaceRed

// ── rate card vs invoices: what it likely means ──────────────────────────────
export function rateCause(row, tiers) {
  const causes = (row.causes || []).slice().sort((a, b) => b.n - a.n)
  const top = causes.find(c => !/^ok/.test(c.cause))
  const gap = row.gap_pct
  if (row.not_priced_n > 0 && Math.abs(gap) < ALLOC_RULES.rateGapFlag) return `Zone ${(row.not_priced_zones || []).join(', ')} is billed but has no rate on the card`
  if (Math.abs(gap) < 0.02 || !top) return 'Matches'
  const audit = gap > ALLOC_RULES.rateGapFlag   // anything more than 5% above the card goes to invoice audit
  if (/BEFORE the volume discount/.test(top.cause)) {
    const t = tiers?.[row.courier]
    const now = t?.discountPct ? (t.discountPct.filter(([v]) => (row.last_month || 0) >= v).pop()?.[1] ?? t.discountPct[0][1]) : null
    return `Invoice is at the full rate; the ${now != null ? `${now}% ` : ''}volume discount is not on it${audit ? ': check for credit notes, else send to invoice audit' : ''}`
  }
  if (audit) return 'Billed above the card: send to invoice audit'
  if (/surcharge/.test(top.cause)) return gap < 0 ? 'Surcharges billed lower than the card' : 'Surcharges billed above the card'
  if (/ledger below card/.test(top.cause)) return 'Below the card'
  if (/ledger above card/.test(top.cause)) return 'Billed above the card'
  return top.cause
}

// ── contract key terms (plain words from courier_contracts.json) ─────────────
export function contractTerms(t) {
  if (!t) return ''
  const out = []
  const mv = t.minVolume
  if (mv?.SDD || mv?.NDD) out.push(`Min ${mv.SDD ? `${mv.SDD} SDD` : ''}${mv.SDD && mv.NDD ? ' / ' : ''}${mv.NDD ? `${mv.NDD} NDD` : ''} orders a day per pickup point`)
  if (t.rtoCostPctOfForward) out.push(`returns charged at ${t.rtoCostPctOfForward}% of forward`)
  if (t.minFreight?.surface) out.push(`Min ₹${t.minFreight.surface} surface`)
  if (t.minChargeableKg) { const v = Object.values(t.minChargeableKg)[0]; if (v) out.push(`${v} kg minimum`) }
  const vt = t.volumeTiers
  if (vt?.discountPct) out.push(`${vt.account === 'NDD only' ? 'NDD ' : ''}discount ${vt.discountPct.map(([v, p]) => `${p}% over ${short(v)}`).join(', ')} a month`)
  if (vt?.basePriceInr) out.push(`price steps ${vt.basePriceInr.map(([v, p]) => `₹${p} from ${short(v)}`).join(', ')}`)
  if (t.fuelSurchargePct) out.push(`Fuel ${t.fuelSurchargePct}%`)
  if (t.revision) out.push(String(t.revision).replace(/^rates were for a (.*?), to be relooked after it$/, 'Rates were for a $1'))
  return out.join('; ')
}

// spare points: split the lines into the main rule set and a spare list, then even them up
const withSpares = (L, spares, max) => evenFill(makeDedupe()(L), makeDedupe()(spares.filter(Boolean)), max)

// ══ What stands out ═════════════════════════════════════════════════════════
const active = ov => (ov?.account_health || []).filter(a => a.active)
const mixShare = (ov, code) => (ov?.headline?.mix || []).find(m => m.code === code)?.share

export function overviewLines(ov, meta) {
  if (!ov) return []
  const L = []
  const acc = active(ov)
  // 1. biggest account vs the fastest big express accounts
  const big = (ov.headline?.mix || [])[0]
  const bigA = acc.find(a => a.account_code === big?.code)
  const fast = acc.filter(a => a.account_code !== big?.code && a.service_class === 'express' && (mixShare(ov, a.account_code) || 0) >= 0.05 && a.Prepaid_speed_p50 != null)
    .sort((a, b) => a.Prepaid_speed_p50 - b.Prepaid_speed_p50).slice(0, 2)
  if (bigA && fast.length && bigA.Prepaid_speed_p50 - fast[fast.length - 1].Prepaid_speed_p50 >= 0.3) {
    L.push({ id: 'big-slow', tone: 'bad', key: `acct:${big.code}:speed`, w: 6, text: `**${bigA.display}** carries ${pct0(big.share)} of parcels at a **${bigA.Prepaid_speed_p50.toFixed(1)}-day** median (AWB → delivered), about ${(bigA.Prepaid_speed_p50 - fast[fast.length - 1].Prepaid_speed_p50).toFixed(1)} days slower than ${fast.map(a => shortName(a.display)).join(' and ')}.` })
  }
  // 2. a live rule that barely works
  const ro = ov.levers?.rule_order
  if (ro?.r5_visible_since?.served_by_P1_pct != null && ro.r5_visible_since.served_by_P1_pct < 0.85) {
    const fb = (ro.monthly || []).filter(m => m.rule === ro.r5_visible_since.rule).pop()?.top_fallback
    L.push({ id: 'rule5', tone: 'bad', key: 'rule5', w: 5, text: `Live rule **${ro.r5_visible_since.rule}** served only **${pct0(ro.r5_visible_since.served_by_P1_pct)}** of its parcels since ${dayMonYear(ro.r5_visible_since.from).replace(/ \d{4}$/, '')}${fb ? `: most of the rest go to ${fb}, whose rule sits above it` : ''}.` })
  }
  // 3. weak same-day pickup where proposals wait
  const held = pickupHolds(ov, meta).sort((a, b) => a.sdp - b.sdp)
  if (held[0]) {
    const h = held[0]
    const others = held.filter(x => x.facility === h.facility && x.code !== h.code).map(x => `${shortName(x.name)} ${pct0(x.sdp)}`)
    L.push({ id: 'pickup', tone: 'watch', key: `pickup:${h.facility}`, w: 4, text: `${shortName(h.name)} picks up only **${pct0(h.sdp)}** of ${h.facility} orders the same day${others.length ? ` (${others.join(', ')})` : ''}. The ${h.facility} rules wait for a pickup commitment.` })
  }
  // 4. account returning far more COD than normal for its mix
  const worst = acc.filter(a => (a.last_month || 0) >= ALLOC_RULES.bigAccountNov && rtoRed(a)).sort((a, b) => b.COD_rto_vs_expected_pts - a.COD_rto_vs_expected_pts)[0]
  if (worst) L.push({ id: 'rto-red', tone: 'bad', key: `acct:${worst.account_code}:rto`, w: 5, text: `**${worst.display}** returns **${pct(worst.COD_rto_pct)}** of COD parcels against ${pct(worst.COD_rto_expected_for_its_mix)} normal for its mix.` })
  // 5. local share and the far-warehouse lever
  const far = ov.levers?.far
  if (ov.kpi?.local_share != null && far?.rto_yr) L.push({ id: 'local', tone: 'watch', key: 'far', w: 3, text: `Only **${pct0(ov.kpi.local_share)}** of parcels leave from the nearest warehouse. On problem pincodes, far shipping adds about **${short(far.rto_yr)} returns** and **${short(far.days_yr)} customer-days** a year: a stock lever, not a courier one.` })
  // 6. weeks 1 + 2
  const w12 = (ov.lead || []).find(l => l.key === 'week12')
  if (w12?.rules) {
    const heldW2 = (ov.week12 || []).some(r => r.hold)
    L.push({ id: 'w12', tone: 'good', key: 'w12', w: 4.5, link: 'rules', text: `Weeks 1 + 2: **${w12.rules} rule changes**, about **${short(w12.moved_pm)} parcels** a month, returns **${short(w12.rto_pm)}** and **−${rs(w12.cost_pm)}** a month${heldW2 ? ' once pickups are confirmed' : ''}.` })
  }
  // spare lines (used only if one above is missing)
  const c = (ov.contracts || []).filter(x => x.days_left != null && x.days_left <= ALLOC_RULES.contractWarnDays).sort((a, b) => a.days_left - b.days_left)[0]
  if (c) L.push({ id: 'contract', tone: 'watch', key: `contract:${c.courier}`, w: 1, text: `The **${c.courier}** contract ends on ${dayMonYear(c.end)} (${c.days_left} days).` })
  const disc = discountNotCredited(ov)
  if (disc.length) L.push({ id: 'disc', tone: 'watch', key: 'discount', w: 0.5, text: `${disc.map(d => `**${d.name}**`).join(' and ')} invoices are at the full rate: the volume discount is not on them.` })
  const nAcc = acc.filter(a => (a.last_month || 0) > 0).length
  const spares = [nAcc >= 2 ? { id: 'accounts', tone: 'watch', key: 'accounts', w: 0.3, text: `**${nAcc} courier accounts** carried parcels last month.` } : null]
  return withSpares(L, spares, 6)
}

// accounts with weak same-day pickup at a warehouse where held proposals wait
export function pickupHolds(ov, meta, rules) {
  const list = rules || ov?.week12 || []
  const out = new Map()
  for (const s of ov?.sdp || []) {
    if (s.sdp_am >= ALLOC_RULES.watchRedPickup || s.picked_am < 5000) continue
    const n = list.filter(r => r.hold && ['a', 'b', 'c'].includes(r.list) && (!r.hold_reason || /same-day pickup/.test(r.hold_reason)) && r.warehouse === s.facility && r.new_account === s.account_code).length
    if (!n) continue
    out.set(`${s.facility}:${s.account_code}`, { facility: s.facility, code: s.account_code, name: s.display || nameOf(meta, s.account_code), sdp: s.sdp_am, n })
  }
  return [...out.values()].sort((a, b) => b.n - a.n || a.sdp - b.sdp)
}

export function discountNotCredited(ov) {
  const by = new Map()
  for (const r of ov?.rate_flags || []) {
    if ((r.causes || []).some(c => /BEFORE the volume discount/.test(c.cause))) by.set(r.account_code, { code: r.account_code, name: shortName(r.display), courier: (ov.account_health || []).find(a => a.account_code === r.account_code)?.courier })
  }
  return [...by.values()]
}

export function pincodeLines(ps) {
  if (!ps) return []
  const L = []
  const rto = (ps.causes || []).filter(c => c.problem === 'RTO')
  const pw = rto.find(c => c.primary_cause === 'pincode-wide')
  const known = rto.filter(c => !/^unclear/.test(c.primary_cause)).sort((a, b) => b.excess_rto - a.excess_rto)[0]
  if (pw && known === pw) L.push({ id: 'pw', tone: 'bad', key: 'pw', w: 5, text: `The biggest known cause is the pincode itself: **${int(pw.excess_rto)} extra returns** a year on ${int(pw.pins)} pincodes${ps.levers?.pincode_wide?.cod_share > 0.5 ? ', mostly COD' : ''}. A courier change won't fix these.` })
  else if (known) L.push({ id: 'known', tone: 'bad', key: 'known', w: 5, text: `The biggest known cause is ${CAUSE[known.primary_cause]?.label?.toLowerCase() || known.primary_cause}: **${int(known.excess_rto)} extra returns** a year on ${int(known.pins)} pincodes.` })
  const pair = (ps.levers?.far?.pairs || [])[0]
  if (pair) {
    const groups = (ps.far_sets || []).filter(f => f.from === pair.from && f.nearest === pair.nearest).length
    L.push({ id: 'far', tone: 'watch', key: 'far', w: 4, text: `${pair.from} ships to **${pair.nearest}-area pincodes** that ${pair.nearest} could serve: about **${int(pair.rto_yr)} extra returns** and **${short(pair.days_yr)} extra customer-days** a year${groups ? ` across ${groups} groups` : ''}.` })
  }
  const sets = ps.courier_sets || []
  if (sets.length) {
    const inRules = sets.filter(s => s.rule?.id).length
    L.push({ id: 'sets', tone: 'good', key: 'sets', w: 3, text: `**${sets.length} groups of pincodes** do better with another courier all year round; ${inRules} ${inRules === 1 ? 'is' : 'are'} already in the proposals.` })
  }
  if (ps.reach_test?.pins) L.push({ id: 'reach', tone: 'watch', key: 'reach', w: 2, text: `**${int(ps.reach_test.pins)} pincodes** were kept out of the rules because the suggested courier has never delivered there.` })
  const unc = rto.find(c => /^unclear/.test(c.primary_cause))
  if (unc) L.push({ id: 'unclear', tone: 'watch', key: 'unclear', w: 1, text: `**${int(unc.pins)} problem pincodes** have no clear cause yet (${int(unc.excess_rto)} extra returns a year): keep watching.` })
  const tot = rto.reduce((a, c) => ({ e: a.e + (c.excess_rto || 0), p: a.p + (c.pins || 0) }), { e: 0, p: 0 })
  const spares = [tot.e > 0 ? { id: 'total', tone: 'watch', key: 'total', w: 0.3, text: `Problem pincodes add up to **${int(tot.e)} extra returns** a year across ${int(tot.p)} pincodes.` } : null]
  return withSpares(L, spares, 4)
}

export const CAUSE = {
  'courier (same facility)': { label: 'The courier', sub: 'Another courier does clearly better on the same pincodes from the same warehouse.', todo: 'Change the courier for these pincodes (sets below).' },
  'far-warehouse': { label: 'A far warehouse', sub: 'Parcels ship from a warehouse far away; from the nearest warehouse the same pincodes do fine.', todo: 'Stock the nearest warehouse (Inventory team).' },
  'pincode-wide': { label: 'The pincode itself', sub: 'Every courier struggles here, mostly COD orders refused at the door.', todo: 'COD checks, address confirmation, prepaid nudges.' },
  'single account - cannot separate': { label: 'Only one courier delivers', sub: 'There is nothing to compare against.', todo: 'Try a second courier on a small share.' },
  'unclear (alternatives not clearly better)': { label: 'Not clear yet', sub: 'Too few parcels or mixed signals.', todo: 'Keep watching; no action now.' },
}

export function standardsLines(st, ov) {
  if (!st?.grid?.length) return []
  const L = []
  const g = st.groups || []
  const lab = i => `${g[i]?.zone_name} (${(g[i]?.band || '').replace('kg', ' kg')})`
  const reds = st.grid.map(row => ({ row, n: row.cells.filter(c => c?.band === 'replace').length })).sort((a, b) => b.n - a.n)
  if (reds[0]?.n) {
    const row = reds[0].row
    const idx = row.cells.map((c, i) => (c?.band === 'replace' && g[i]?.pay === 'COD' ? i : -1)).filter(i => i >= 0)
    if (idx.length) L.push({ id: 'red', tone: 'bad', key: `std:${row.code}`, w: 5, text: `**${shortName(row.name)}** returns too many COD parcels: **${pct(row.cells[idx[0]].value)}** to ${lab(idx[0])}${idx[1] != null ? ` and ${pct(row.cells[idx[1]].value)} to ${g[idx[1]].zone_name}` : ''}.` })
    else L.push({ id: 'red', tone: 'bad', key: `std:${row.code}`, w: 5, text: `**${shortName(row.name)}** is red in ${reds[0].n} of the ${g.length} biggest parcel groups.` })
  }
  const greens = st.grid.map(row => ({ row, n: row.cells.filter((c, i) => c?.band === 'good' && g[i]?.pay === 'Prepaid').length })).sort((a, b) => b.n - a.n)
  if (greens[0]?.n >= 2) {
    const row = greens[0].row
    const pune = (ov?.sdp || []).filter(s => s.account_code === row.code && s.sdp_am < ALLOC_RULES.watchRedPickup && s.picked_am > 5000).sort((a, b) => a.sdp_am - b.sdp_am)[0]
    L.push({ id: 'green', tone: 'good', key: `stdg:${row.code}`, w: 4, text: `**${shortName(row.name)}** is good on prepaid delivery time in ${greens[0].n} of ${g.filter(x => x.pay === 'Prepaid').length} prepaid groups${pune ? `; it is held back mainly by pickup at ${pune.facility}` : ''}.` })
  }
  const mix = ov?.headline?.mix || []
  const used = new Set(L.map(l => l.key.split(':')[1]))
  const flat = st.grid.filter(row => !used.has(row.code) && row.cells.filter(Boolean).length >= 3 && !row.cells.some(c => c?.band === 'replace') && row.cells.filter(c => c?.band === 'good').length <= 1)
    .map(row => ({ row, share: mix.find(m => m.code === row.code)?.share || 0, good: row.cells.filter(c => c?.band === 'good').length, n: row.cells.filter(Boolean).length })).sort((a, b) => b.share - a.share)[0]
  if (flat?.share > 0.1) {
    used.add(flat.row.code)
    L.push({ id: 'flat', tone: 'watch', key: `stdf:${flat.row.code}`, w: 3, text: flat.good ? `**${shortName(flat.row.name)}** is only acceptable in ${flat.n - flat.good} of its ${flat.n} groups and good in ${flat.good}, while it carries ${pct0(flat.share)} of parcels.` : `**${shortName(flat.row.name)}** is acceptable everywhere and best nowhere: it carries ${pct0(flat.share)} of parcels.` })
  }
  // best COD return rate in the biggest COD group vs the biggest account
  const i0 = g.findIndex(x => x.pay === 'COD')
  if (i0 >= 0) {
    const vals = st.grid.map(row => ({ row, c: row.cells[i0] })).filter(x => x.c?.value != null)
    const best = vals.filter(x => x.c.band === 'good' && !used.has(x.row.code)).sort((a, b) => a.c.value - b.c.value)[0]
    const bigRow = vals.find(x => x.row.code === mix[0]?.code)
    if (best && bigRow && best.row.code !== bigRow.row.code) L.push({ id: 'best', tone: 'good', key: `stdb:${best.row.code}`, w: 2, text: `**${shortName(best.row.name)}** is good on COD returns to ${g[i0].zone_name} (${pct(best.c.value)} vs ${pct(bigRow.c.value)} for ${shortName(bigRow.row.name)}).` })
  }
  const nRed = st.grid.reduce((a, row) => a + row.cells.filter(c => c?.band === 'replace').length, 0)
  const spares = [nRed ? { id: 'redcount', tone: 'watch', key: 'redcount', w: 0.3, text: `**${nRed} of the ${st.grid.length * g.length} courier-and-group cells** are red (replace).` } : null]
  return withSpares(L, spares, 4)
}

export function accountLines(acc, ov, rules) {
  const a = acc?.account
  if (!a) return []
  const L = []
  if (a.COD_rto_pct != null && a.COD_rto_expected_for_its_mix != null) {
    const better = a.COD_rto_pct <= a.COD_rto_expected_for_its_mix
    L.push({ id: 'rto', tone: better ? 'good' : 'bad', key: 'rto', w: 5, text: `Returns are **${better ? 'better' : 'worse'} than expected** for its mix: COD ${pct(a.COD_rto_pct)} vs ${pct(a.COD_rto_expected_for_its_mix)}${a.std?.rto_pct ? `; ${pct0(a.std.rto_pct.good)} of its volume rates "good" on returns` : ''}.` })
  }
  const sdpAll = a.Prepaid_same_day_pickup_am_pct ?? a.COD_same_day_pickup_am_pct
  const weak = (acc.sdp_by_warehouse || []).filter(s => s.picked_am > 1000).sort((x, y) => x.sdp_am - y.sdp_am)[0]
  if (sdpAll != null && weak && sdpAll < ALLOC_RULES.watchRedPickup + 0.1) L.push({ id: 'pickup', tone: 'bad', key: 'pickup', w: 4, text: `Pickup is the weak spot: **${pct0(sdpAll)}** same-day overall, **${pct0(weak.sdp_am)}** at ${weak.facility}${(rules || []).some(r => r.hold && r.warehouse === weak.facility) ? `; every ${weak.facility} proposal waits for a pickup commitment` : ''}.` })
  else if (sdpAll != null) L.push({ id: 'pickup', tone: 'good', key: 'pickup', w: 2, text: `Same-day pickup is **${pct0(sdpAll)}** for AWBs created before noon.` })
  const mine = (rules || []).filter(r => r.new_account === a.account_code)
  if (mine.length) {
    const byWh = {}
    for (const r of mine) byWh[r.warehouse] = (byWh[r.warehouse] || 0) + (r.per_day || 0)
    const top = Object.entries(byWh).sort((x, y) => y[1] - x[1])[0]
    const dbl = mine.find(r => /more than doubles/.test(r.hold_reason || ''))
    const m2 = dbl?.hold_reason?.match(/at (\w+) \(([\d.]+) -> ([\d.]+)\/day\)/)
    L.push({ id: 'adds', tone: 'watch', key: 'adds', w: 3, text: `Proposals would add up to **+${int(top[1])} parcels a day at ${top[0]}**${m2 ? ` and take ${m2[1]} from ${int(+m2[2])} to ${int(+m2[3])} a day` : ''}.` })
  }
  const rate = (acc.rate || [])[0]
  if (rate) {
    const cause = rateCause({ ...rate, last_month: a.last_month }, ov?._tiers)
    if (cause !== 'Matches') L.push({ id: 'rate', tone: 'watch', key: 'rate', w: 2.5, text: `Billing: ${cause.charAt(0).toLowerCase()}${cause.slice(1)}${rate.not_priced_n && !/has no rate/.test(cause) ? `; zone ${(rate.not_priced_zones || []).join(', ')} (${short(rate.not_priced_n)} parcels) has no rate on the card` : ''}.` })
  }
  if (a.std?.speed_p50 && replaceRed(a.std.speed_p50.replace)) L.push({ id: 'speed', tone: 'bad', key: 'speed', w: 3.5, text: `Delivery time is red on **${pct0(a.std.speed_p50.replace)}** of its volume against the standard.` })
  if (a.Prepaid_speed_p50 != null) L.push({ id: 'speedp', tone: 'good', key: 'speedp', w: 1, text: `Prepaid parcels take **${a.Prepaid_speed_p50.toFixed(1)} days** (median, AWB → delivered).` })
  const spares = [a.shipments_12m ? { id: 'vol12', tone: 'watch', key: 'vol12', w: 0.3, text: `**${int(a.shipments_12m)} parcels** in 12 months${a.COD_share != null ? `, ${pct0(a.COD_share)} of them COD` : ''}.` } : null]
  return withSpares(L, spares, 4)
}

// ══ Alerts (Overview) ═══════════════════════════════════════════════════════
export function overviewAlerts(ov, meta, rules) {
  if (!ov) return []
  const A = []
  const ro = ov.levers?.rule_order
  // rule #5 shadowed by #4
  if (ro?.r5_visible_sepnov?.alert_P1_below_85pct) {
    const xs = [ro.r5_extended_sepnov, ro.r5_visible_sepnov].filter(Boolean).map(x => x.served_by_account_not_visible_pct).filter(v => v != null).sort((a, b) => a - b)
    const fb = (ro.monthly || []).filter(m => m.rule === ro.r5_visible_sepnov.rule).pop()?.top_fallback
    A.push({ sev: 'r', key: 'rule5', text: `Live rule ${ro.r5_visible_sepnov.rule.split(' ')[0]} (${shortName(nameOf(meta, (ro.r5_visible_sepnov.P1_account || '').split(' - ').pop()))}) barely works: ${fb ? `${fb}, whose rule sits above it,` : 'a rule above it'} takes ${xs.length > 1 ? `${pct0(xs[0]).replace('%', '')}–${pct0(xs[xs.length - 1])}` : pct0(xs[0])} of its parcels.`, act: 'Move it above the rule that catches its parcels, or narrow that rule' })
  }
  // weak pickup where proposals wait, one alert per warehouse
  const holds = pickupHolds(ov, meta, rules)
  const byWh = {}
  for (const h of holds) (byWh[h.facility] = byWh[h.facility] || []).push(h)
  for (const [wh, hs] of Object.entries(byWh)) {
    const n = hs.reduce((t, h) => t + h.n, 0)
    const worst = hs.sort((a, b) => a.sdp - b.sdp)[0]
    const rest = hs.filter(h => h !== worst).map(h => `${shortName(h.name)} ${pct0(h.sdp)}`)
    A.push({ sev: 'r', key: `pickup:${wh}`, text: `${shortName(worst.name)} picks up only ${pct0(worst.sdp)} of ${wh} orders the same day${rest.length ? ` (${rest.join(', ')})` : ''}, and ${n} proposal${n === 1 ? ' adds' : 's add'} ${wh} volume.`, act: `Ask ${courierOf(meta, worst.code)} for a pickup-slot commitment (note ready)` })
  }
  // account quality
  for (const a of active(ov).filter(x => (x.last_month || 0) >= ALLOC_RULES.bigAccountNov && rtoRed(x))) {
    const red = a.std?.speed_p50?.replace
    const moving = (rules || []).filter(r => r.from_account === a.account_code && ['a', 'c'].includes(r.list)).length
    A.push({ sev: 'r', key: `acct:${a.account_code}:rto`, text: `${a.display} returns ${pct(a.COD_rto_pct)} of COD parcels, against ${pct(a.COD_rto_expected_for_its_mix)} normal for its mix${replaceRed(red) ? `: red on ${pct0(red)} of its volume for delivery time` : ''}.`, act: moving ? `Move part of its parcels (${moving} proposal${moving === 1 ? '' : 's'} ready)` : `Review with ${a.courier}` })
  }
  // Kolkata (any live rule whose P1 slipped below 85% last full month)
  const kol = ro?.kol_extended_sepnov
  if (kol?.alert_P1_below_85pct) {
    const mon = (ro.monthly || []).filter(m => m.rule === kol.rule && m.month <= (meta?.window?.end || '').slice(0, 7))
    const last = mon[mon.length - 1]
    const p1 = shortName(nameOf(meta, (kol.P1_account || '').split(' - ').pop()))
    const edit = (ov.edits || []).find(e => /712223|KOL/.test(e.live_rule))
    A.push({ sev: 'r', key: 'kol', text: `Kolkata rule: ${p1} served only ${pct0(last?.P1_share ?? kol.served_by_P1_pct)}${last ? ` in ${monShort(last.month)}` : ''} (${pct0(kol.served_by_P1_pct)} over Sep–Nov)${edit ? `, and the backup goes to ${last?.top_fallback || 'Bluedart'} instead of the next courier on the list` : ''}.`, act: `Check ${p1.split(' ')[0]} pickups at Kolkata; fix the backup order` })
  }
  // ElasticRun minimum
  const miss = (ov.elasticrun_min || []).filter(e => !e.meets_100_NDD_most_days)
  if (miss.length) A.push({ sev: 'w', key: 'ermin', text: `ElasticRun misses its contract minimum of 100 NDD orders a day at ${miss.map(m => `${m.warehouse} (${int(m.orders_per_day_avg)})`).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`, act: 'Discuss with ElasticRun before renewal' })
  // discounts not on invoices
  const disc = discountNotCredited(ov)
  if (disc.length) {
    const tiers = ov._tiers || {}
    const pcts = disc.map(d => { const t = tiers[d.courier]?.discountPct; const nov = (ov.account_health || []).find(a => a.account_code === d.code)?.last_month || 0; return t ? (t.filter(([v]) => nov >= v).pop()?.[1] ?? null) : null })
    A.push({ sev: 'w', key: 'discount', text: `${disc.map(d => d.name).join(' and ')} invoices are at the full rate; the volume discounts${pcts.every(p => p != null) ? ` (${pcts.map(p => `${p}%`).join(' and ')})` : ''} are not on them.`, act: 'Check that credit notes come; else raise it' })
  }
  // billed over card / zones not priced
  const by = new Map()
  for (const r of ov.rate_flags || []) {
    const o = by.get(r.account_code) || { name: shortName(r.display), n: 0, led: 0, con: 0, np: r.not_priced_n || 0, zones: r.not_priced_zones || [], disc: false }
    o.n += r.n; o.led += r.ledger_avg * r.n; o.con += r.contract_avg * r.n
    if ((r.causes || []).some(c => /BEFORE the volume discount/.test(c.cause))) o.disc = true
    by.set(r.account_code, o)
  }
  const over = [...by.values()].map(o => ({ ...o, gap: o.con ? o.led / o.con - 1 : 0 })).filter(o => !o.disc && o.gap > ALLOC_RULES.rateGapFlag).sort((a, b) => b.gap - a.gap)
  const np = [...by.values()].filter(o => o.np > 0)
  if (over.length || np.length) A.push({ sev: 'w', key: 'overcard', text: [over.length ? `${over.map(o => `${o.name} bills ${pct(o.gap)} above the rate card`).join('; ')}` : null, np.length ? `${np.map(o => `${o.name} zone ${o.zones.join(', ')} (${short(o.np)} parcels) has no rate on the card`).join('; ')}` : null].filter(Boolean).join('; ') + '.', act: np.length ? `Invoice audit; get the zone ${np[0].zones.join(', ')} rate` : 'Invoice audit' })
  // contracts ending
  const asOf = meta?.as_of   // one as-of date for every card
  const ends = (ov.contracts || []).map(c => {
    if (c.days_left != null) return { ...c, d: c.days_left, txt: dayMonYear(c.end) }
    if (c.end && /^\d{4}-\d{2}$/.test(c.end) && asOf) return { ...c, d: daysBetween(asOf, `${c.end}-01`), txt: `in ${monYearTxt(c.end)}` }
    return null
  }).filter(c => c && c.d <= ALLOC_RULES.contractWarnDays).sort((a, b) => (a.days_left == null) - (b.days_left == null) || a.d - b.d)
  if (ends.length) A.push({ sev: 'w', key: 'contracts', text: `${ends.map((c, i) => (i === 0 ? `${c.courier} contract ends ${c.txt}${c.days_left != null ? ` (${c.days_left} days)` : ''}` : `${c.courier} ${c.txt}`)).join('; ')}.`, act: 'Start renewal talks' })
  // live rules switched on for accounts that stopped shipping
  const inactive = new Map((ov.inactive || []).map(i => [i.code, i]))
  const dead = (ov.live_rules || []).filter(r => r.active && inactive.has(r.carriers?.[0]))
  if (dead.length) A.push({ sev: 'n', key: 'deadrules', text: `${dead.map(r => `Rule #${r.order} (${nameOf(meta, r.carriers[0])})`).join(' and ')} ${dead.length > 1 ? 'are' : 'is'} switched on, but ${dead.length > 1 ? 'neither account has' : 'the account has not'} shipped since ${dead.map(r => monShort((inactive.get(r.carriers[0]).last_shipment || '').slice(0, 7))).join(' / ')}.`, act: dead.length > 1 ? 'Switch both rules off' : 'Switch the rule off' })
  // sale dates
  if (!(meta?.peak_dates || ov.peak_dates || []).length) A.push({ sev: 'n', key: 'peak', text: "Sale dates are not set, so rules that slip on sale days can't be paused automatically.", act: 'Add sale dates in settings' })
  const order = { r: 0, w: 1, n: 2 }
  const seen = new Set()
  return A.filter(a => (seen.has(a.key) ? false : seen.add(a.key))).sort((a, b) => order[a.sev] - order[b.sev])
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monYearTxt = ym => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}` }
export const SEV = { r: 'Critical', w: 'Watch', n: 'Info' }
