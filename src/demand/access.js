// Who may open Inventory > Demand planning and which money columns they see. One source for the page and /api/demand-plan.
// Pure JS, no imports from the app. `tabs` = stored permission keys.
export const DEMAND_KEY = 'inventory:demand'
const has = (t, k) => Array.isArray(t) && t.includes(k)
const PNL_ANY = t => Array.isArray(t) && t.some(k => k === 'pnl' || (String(k).startsWith('pnl:') && !String(k).startsWith('pnl:product-cost')))

export function demandAccess({ isAdmin = false, tabs = null } = {}) {
  const admin = !!isAdmin
  const t = Array.isArray(tabs) ? tabs : []
  return {
    page: admin || has(t, DEMAND_KEY),
    cost: admin || has(t, 'inventory:cost'),        // ₹ at cost, unit cost
    margin: admin || PNL_ANY(t),                    // CM1 / CM2 (P&L access)
  }
}

// Removes the fields a person may not see from a summary (server side; the browser never gets them).
export function trimSummary(summary, acc) {
  if (acc.cost && acc.margin) return summary
  const skus = (summary.skus || []).map(s => {
    const o = { ...s }
    if (!acc.cost) delete o.unitCost
    if (!acc.margin) { delete o.cm1PerUnit; delete o.cm2PerUnit }
    return o
  })
  return { ...summary, skus, access: { cost: !!acc.cost, margin: !!acc.margin } }
}
