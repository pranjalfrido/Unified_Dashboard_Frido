// Who may open Inventory > Demand planning and which money columns they see. One source for the page and /api/demand-plan.
// Pure JS, no imports from the app. `tabs` = stored permission keys.
export const DEMAND_KEY = 'inventory:demand'
export const MARKETING_KEY = 'inventory:demand:marketing'
const has = (t, k) => Array.isArray(t) && t.includes(k)
const PNL_ANY = t => Array.isArray(t) && t.some(k => k === 'pnl' || (String(k).startsWith('pnl:') && !String(k).startsWith('pnl:product-cost')))

export function demandAccess({ isAdmin = false, tabs = null } = {}) {
  const admin = !!isAdmin
  const t = Array.isArray(tabs) ? tabs : []
  const page = admin || has(t, DEMAND_KEY)
  const mkEdit = admin || has(t, MARKETING_KEY)
  const mkView = page || mkEdit
  return {
    page,
    // Marketing plan tab: demand planners see it read-only; the marketing key (and admins) can edit. A marketing-only person sees only this tab
    // (+ the read-only summary); /api/demand-plan serves them with the same cost/CM stripping.
    marketing: { view: mkView, edit: mkEdit },
    marketingOnly: mkView && !page,
    // ONE rule for every money-at-cost figure (₹ at cost, unit cost, CM1, CM2, price suggestions that use margin):
    // P&L access (any pnl tab except product-cost) OR inventory:cost, or admin.
    cost: admin || has(t, 'inventory:cost') || PNL_ANY(t),
    margin: admin || has(t, 'inventory:cost') || PNL_ANY(t),
  }
}

// Every payload key derived from unit cost or margin. Stripped (at any depth) for people without access.
export const COST_KEYS = ['unitCost', 'costFrom', 'costEstimate', 'costNote', 'orderCost', 'unitCostAfter']
export const MARGIN_KEYS = ['cm1PerUnit', 'cm2PerUnit', 'cm1', 'cm2', 'cm1After', 'cm2After', 'margin', 'marginPct']
const COST_TEXT = /\b(cost|cm1|cm2|margin)/i

function strip(v, drop) {
  if (Array.isArray(v)) return v.map(x => strip(x, drop))
  if (v && typeof v === 'object') {
    const o = {}
    for (const k of Object.keys(v)) if (!drop.has(k)) o[k] = strip(v[k], drop)
    return o
  }
  return v
}
const dropSet = acc => new Set([...(acc.cost ? [] : COST_KEYS), ...(acc.margin ? [] : MARGIN_KEYS)])

// What the UI may show: one flag for "Rs at cost / unit cost", one for CM1/CM2. Reads summary.access (set by the server) or a demandAccess result.
export function moneyAllowed(source) {
  const a = source?.access ?? source ?? {}
  return { cost: !!a.cost, margin: !!a.margin, any: !!(a.cost || a.margin) }
}

// Removes the fields a person may not see from a summary (server side; the browser never gets them).
export function trimSummary(summary, acc) {
  const access = { cost: !!acc.cost, margin: !!acc.margin }
  if (access.cost && access.margin) return { ...summary, access }
  const out = strip(summary, dropSet(access))
  if (Array.isArray(out.warnings)) out.warnings = out.warnings.filter(w => !COST_TEXT.test(String(w)))
  return { ...out, access }
}

// Same for a product history payload.
export function trimHistory(history, acc) {
  return strip(history, dropSet({ cost: !!acc.cost, margin: !!acc.margin }))
}
