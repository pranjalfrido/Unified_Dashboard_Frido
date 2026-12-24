// Action cards: the shared shape, ranking and access rules (docs: navigator_handoff/laptop_polish/ACTIONABLE_INSIGHTS_PLAN.md).
//
// An action is  { id, page, severity, problem, why, action, owner, impactInr, button, perm, nav }
//   severity   'bad' | 'warn' | 'good' | 'data'   ('data' = the grey "Data check" card, owner Data, never a business action)
//   problem    what is bad, with the number and the comparison (required)
//   why        the ONE main driver (optional: leave out what the data cannot support)
//   action     one plain sentence naming the actual SKUs / couriers / campaigns / pincodes (required)
//   owner      one of OWNERS
//   impactInr  ₹ at stake (lost a week, or saved a month if fixed); decides the ranking inside a severity. null = not computable
//   button     { kind, label, ... } built with the helpers below (optional)
//   perm       permission key(s) a user needs to see it (same keys as the bell alerts, e.g. 'sales:amazon', 'inventory', 'logistics')
//   nav        { page, sub, sub2 } the page the card belongs to (used by "Top actions" on the Overview)

export const OWNERS = ['Marketing', 'Category', 'Supply', 'Logistics', 'Support', 'Finance', 'Sales', 'Ops', 'Data']
export const SEVERITY_RANK = { bad: 0, warn: 1, good: 2, data: 3 }

export const isDataCheck = a => a?.severity === 'data'

// Normalise one action. Returns null when it is not usable (no problem / no action text), so a rule can simply `return makeAction({...})`.
export function makeAction(o) {
  if (!o || !o.id || !o.problem) return null
  const data = o.severity === 'data'
  if (!data && !o.action) return null
  const impact = Number.isFinite(o.impactInr) ? Math.max(0, o.impactInr) : null
  return {
    id: String(o.id), page: o.page || '', severity: SEVERITY_RANK[o.severity] != null ? o.severity : 'warn',
    problem: String(o.problem), why: o.why || '', action: o.action || '', owner: data ? 'Data' : (OWNERS.includes(o.owner) ? o.owner : (o.owner || '')),
    impactInr: data ? null : impact, button: o.button || null, perm: o.perm ?? null, nav: o.nav || null,
  }
}

// A data problem (COGS above 100 % of revenue, missing cost, unmapped store, zero orders from a sync gap): grey card, owner Data.
export const dataCheck = o => makeAction({ ...o, severity: 'data', owner: 'Data', impactInr: null })

// Severity first (bad, warn, good, then data checks), then ₹ impact (bigger first), then id so the order is stable.
export function rankActions(list) {
  return [...(list || [])].filter(Boolean).sort((a, b) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || (b.impactInr || 0) - (a.impactInr || 0) || (a.id < b.id ? -1 : 1))
}

// Keep what the person may see. `can(key)` is hasPermission(allowedTabs, key) (admins: always true). A card with no perm is visible to everyone.
export function visibleActions(list, can) {
  if (!can) return list || []
  return (list || []).filter(a => {
    const req = a.perm
    if (req == null || (Array.isArray(req) && !req.length)) return true
    return Array.isArray(req) ? req.some(k => can(k)) : can(req)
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
