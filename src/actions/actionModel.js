// Action cards: the shared shape, ranking and access rules (docs: navigator_handoff/laptop_polish/ACTIONABLE_INSIGHTS_PLAN.md).
//
// An action is  { id, page, severity, problem, why, action, owner, impactInr, button, perm, nav }
//   severity   'bad' | 'warn' | 'good' | 'data'   ('data' = the grey "Data check" card, owner Data, never a business action)
//   problem    what is bad, with the number and the comparison (required)
//   why        the ONE main driver (optional: leave out what the data cannot support)
//   action     one plain sentence naming the actual SKUs / couriers / campaigns / pincodes (required)
//   owner      one of OWNERS
//   impactInr  ₹ figure of the card, in the period given by impactPer. null = not computable
//   impactKind what the ₹ is: 'loss' (money already lost), 'atRisk' (sales / margin that will be lost if nothing is done), 'held' (parcels stuck / late: the
//              order value LIKELY TO COME BACK = parcels x AOV x the courier's RTO %), 'value' (a customer segment: monthly revenue x a churn share).
//   impactPer  'day' | 'week' | 'month' | 'once' (a snapshot, e.g. held parcels). Top actions ranks by monthlyImpact(a) = impactInr converted to a month.
//   button     { kind, label, ... } built with the helpers below (optional)
//   perm       permission key(s) a user needs to see it (same keys as the bell alerts, e.g. 'sales:amazon', 'inventory', 'logistics')
//   nav        { page, sub, sub2 } the page the card belongs to (used by "Top actions" on the Overview)

import { ACTION_RULES } from '../config/metricTargets.js'

export const OWNERS = ['Marketing', 'Category', 'Supply', 'Logistics', 'Support', 'Finance', 'Sales', 'Ops', 'Data']
export const SEVERITY_RANK = { bad: 0, warn: 1, good: 2, data: 3 }

export const isDataCheck = a => a?.severity === 'data'

export const IMPACT_KINDS = ['loss', 'atRisk', 'held', 'value', 'discount']
export const IMPACT_PERS = ['day', 'week', 'month', 'once']
// The words that sit next to the ₹ so "lost", "at risk" and "likely returns" are never confused.
export const IMPACT_LABEL = { loss: 'lost', atRisk: 'at risk', held: 'likely returns', value: 'at risk a month', discount: 'given as discount' }

// Normalise one action. Returns null when it is not usable (no problem / no action text), so a rule can simply `return makeAction({...})`.
export function makeAction(o) {
  if (!o || !o.id || !o.problem) return null
  const data = o.severity === 'data'
  if (!data && !o.action) return null
  const impact = Number.isFinite(o.impactInr) ? Math.max(0, o.impactInr) : null
  // no basis given: sales / margin at risk, already per month (no conversion, so a card that forgot to say never out-ranks one that did)
  const kind = IMPACT_KINDS.includes(o.impactKind) ? o.impactKind : 'atRisk'
  const per = IMPACT_PERS.includes(o.impactPer) ? o.impactPer : 'month'
  return {
    id: String(o.id), page: o.page || '', severity: SEVERITY_RANK[o.severity] != null ? o.severity : 'warn',
    problem: String(o.problem), why: o.why || '', action: o.action || '', owner: data ? 'Data' : (OWNERS.includes(o.owner) ? o.owner : (o.owner || '')),
    impactInr: data ? null : impact, impactKind: data || impact == null ? null : kind, impactPer: data || impact == null ? null : (kind === 'held' ? 'once' : kind === 'value' ? 'month' : per), button: o.button || null, perm: o.perm ?? null, nav: o.nav || null,
  }
}

// A data problem (COGS above 100 % of revenue, missing cost, unmapped store, zero orders from a sync gap): grey card, owner Data.
export const dataCheck = o => makeAction({ ...o, severity: 'data', owner: 'Data', impactInr: null })

// ₹ a month at stake: the card's ₹ converted to a month, so a weekly stock-out figure and a monthly margin figure can be compared.
// held (parcels stuck) and once (a snapshot) are taken as they are; value cards are already a month.
export function monthlyImpact(a) {
  const v = a?.impactInr
  if (!Number.isFinite(v) || v <= 0) return 0
  if (a.impactPer === 'day') return v * ACTION_RULES.daysPerMonth
  if (a.impactPer === 'week') return v * ACTION_RULES.daysPerMonth / ACTION_RULES.daysPerWeek
  return v
}

// "₹95.3 L at risk a month": the ₹ with its label. `monthly` shows the normalised month figure (Overview Top actions); a page card shows its own period.
export function impactText(a, monthly = false) {
  if (!Number.isFinite(a?.impactInr) || a.impactInr <= 0) return ''
  const kind = a.impactKind || 'atRisk'
  if (a.severity === 'good') return `${inrShort(monthly ? monthlyImpact(a) : a.impactInr)} upside`
  if (kind === 'held' || kind === 'value') return `${inrShort(a.impactInr)} ${IMPACT_LABEL[kind]}`
  const per = monthly ? 'month' : a.impactPer
  return `${inrShort(monthly ? monthlyImpact(a) : a.impactInr)} ${IMPACT_LABEL[kind]}${per && per !== 'once' ? ` a ${per}` : ''}`
}

// A customer segment's ₹ at risk a month: its 12-month revenue / 12 x the share that churns (ACTION_RULES.segmentChurnShare).
export const segmentAtRiskMonthly = revenue12m => (Number.isFinite(revenue12m) && revenue12m > 0 ? (revenue12m / 12) * ACTION_RULES.segmentChurnShare : null)

// Severity first (bad, warn, good, then data checks), then ₹ a month at stake (bigger first), then id so the order is stable.
export function rankActions(list) {
  return [...(list || [])].filter(Boolean).sort((a, b) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || monthlyImpact(b) - monthlyImpact(a) || (a.id < b.id ? -1 : 1))
}

// The access check for cards. `tabs` = the person's stored permission keys (an array); anything else (null = not known yet, undefined) grants nothing.
// Admins pass every key AND may see a card that carries no key. One function for the browser panel, the Needs attention match and /api/actions-summary.
export function makeCan({ isAdmin = false, tabs = null } = {}) {
  const can = k => !!isAdmin || (Array.isArray(tabs) && tabs.includes(k))
  can.admin = !!isAdmin
  return can
}

// Keep what the person may see. `can` comes from makeCan. FAIL CLOSED: no `can` = nothing; a card with no permission key = admins only (never "everyone").
export function visibleActions(list, can) {
  if (typeof can !== 'function') return []
  return (list || []).filter(a => {
    const req = a?.perm
    const keys = (Array.isArray(req) ? req : [req]).filter(Boolean)
    if (!keys.length) return can.admin === true
    return keys.some(k => can(k))
  })
}

// Overview "Top actions": business actions only (never data checks), the best `n` across pages after the access filter.
// "Good" cards (a channel growing) come after every bad / warn card.
// No more than `perOwner` cards per owner team, so one team cannot fill the list; a skipped card makes room for the next best from another team.
export function topActions(list, n = 5, can, perOwner = Infinity) {
  const ranked = rankActions(visibleActions(list, can).filter(a => !isDataCheck(a)))
  if (!Number.isFinite(perOwner)) return ranked.slice(0, n)
  const used = {}, out = []
  for (const a of ranked) {
    const o = a.owner || '-'
    if ((used[o] || 0) >= perOwner) continue
    used[o] = (used[o] || 0) + 1
    out.push(a)
    if (out.length >= n) break
  }
  return out
}

// A product the way a person says it: "Heel Protector · FR-TNP-SB1". `name` = product name (or the sub-category when the data has no name); long names are cut.
export function skuLabel(code, name, max = 26) {
  const c = String(code ?? '').trim()
  let n = String(name ?? '').trim()
  if (!c) return n
  if (!n || n.toLowerCase() === c.toLowerCase() || /^(uncategori[sz]ed|null|undefined|-)$/i.test(n)) return c
  if (n.length > max) n = `${n.slice(0, max - 1).trimEnd()}…`
  return `${n} · ${c}`
}

// ── buttons ──────────────────────────────────────────────────────────────────────────────────────────────────────
// kind 'export'   CSV of the named rows            { rows | getRows(), filename }
// kind 'link'     open a page, filters applied     { nav: { page, sub, sub2 }, filters }
// kind 'simulate' open the simulator on a product   { arg }
// kind 'alloc'    open a Courier allocation rule    { arg: rule id }
export const exportButton = (label, rows, filename) => ({ kind: 'export', label, rows, filename })
export const linkButton = (label, nav, filters) => ({ kind: 'link', label, nav, filters: filters || null })
export const simulateButton = (label, arg) => ({ kind: 'simulate', label: label || 'Simulate', arg })
export const allocButton = (label, arg) => ({ kind: 'alloc', label: label || 'Open allocation rule', arg, nav: { page: 'logistics', sub: 'courier_allocation' } })

// ₹ in the same units as the rest of the app: totals in Cr / L / K, never a per-unit figure here.
export function inrShort(v) {
  if (v == null || !Number.isFinite(v)) return ''
  const a = Math.abs(v)
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(1)} L`
  if (a >= 1e3) return `₹${(v / 1e3).toFixed(1)} K`
  return `₹${Math.round(v).toLocaleString('en-IN')}`
}

// A list for a sentence: "A, B and 3 more".
export function nameList(names, max = 3) {
  const n = (names || []).filter(Boolean)
  if (n.length <= max) return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : (n[0] || '')
  return `${n.slice(0, max).join(', ')} and ${n.length - max} more`
}
