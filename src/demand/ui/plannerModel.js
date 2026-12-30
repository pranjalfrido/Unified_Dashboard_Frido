import { STATUS_ORDER } from '../rules.js'
// Pure helpers for the Order planner table.
export function effQty(r, edits) { return edits?.[r.sku]?.qty != null ? edits[r.sku].qty : r.orderQty }
export function effCost(r, edits) { const q = effQty(r, edits); return r.unitCost != null ? q * r.unitCost : (q === 0 ? 0 : null) }

// Builds the flat row list (product / variant / warehouse) the table renders.
export function flatItems(prods, expanded, skuIdx) {
  const out = []
  for (const p of prods) {
    out.push({ t: 'p', p, k: `p:${p.key}` })
    if (!expanded.has(p.key)) continue
    for (const r of p.rows) {
      out.push({ t: 'v', p, r, k: `v:${r.sku}` })
      if (expanded.has(r.sku)) {
        const wh = skuIdx.get(r.sku)?.stockByWh || {}
        for (const [w, q] of Object.entries(wh)) out.push({ t: 'w', p, r, w, q, k: `w:${r.sku}:${w}` })
      }
    }
  }
  return out
}


// Cover for a group of rows (product line): never negative; backlog days shown separately when open orders exceed stock.
export function groupCover(rows) {
  const avail = rows.reduce((a, r) => a + (r.available || 0), 0), rt = rows.reduce((a, r) => a + (r.rate || 0), 0)
  const backlog = Math.max(0, ...rows.map(r => r.backlogDays || 0))
  const cover = rows.length === 1 && rows[0].coverDays !== undefined ? rows[0].coverDays : (rt > 0 ? Math.max(0, avail / rt) : null)
  return { cover, backlog }
}

// Sort items for the planner. key: gapLoss (default) | gapDays | qty | cost | name | status
export function sortProducts(prods, key = 'gapLoss', dir = -1, edits = {}) {
  const so = s => { const i = STATUS_ORDER.indexOf(s); return i < 0 ? 99 : i }
  const val = {
    gapLoss: p => p.gapLoss || 0, gapDays: p => p.gapDays || 0,
    qty: p => p.rows.reduce((a, r) => a + effQty(r, edits), 0), cost: p => p.rows.reduce((a, r) => a + (effCost(r, edits) || 0), 0),
    name: p => p.name || '', status: p => so(p.status),
  }[key] || (p => p.gapLoss || 0)
  const tie = (a, b) => so(a.status) - so(b.status) || (b.salesAtRisk30 || 0) - (a.salesAtRisk30 || 0) || (b.normalDemand || 0) - (a.normalDemand || 0)
  return [...prods].sort((a, b) => {
    const x = val(a), y = val(b)
    const c = typeof x === 'string' ? x.localeCompare(y) * dir : (x - y) * dir
    return c || tie(a, b)
  })
}
