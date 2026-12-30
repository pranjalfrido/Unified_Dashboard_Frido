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

