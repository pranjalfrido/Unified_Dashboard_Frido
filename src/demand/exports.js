// Flat arrays for exportCSV (src/utils.js). Session edits flow in via `edits`.

const round = n => (n == null ? null : Math.round(n))
const SRC_ORDER = { Import: 0, Domestic: 1, 'In-house': 2 }

// edits = { [sku]: { qty } } (buyer-typed quantity wins over the computed one). Rows with qty 0 are left out.
// Privacy: no cost columns for anyone.
export function poDraftRows(rows, edits = {}) {
  const out = []
  for (const r of rows) {
    if (r.notForSale) continue
    const qty = edits[r.sku]?.qty != null ? Number(edits[r.sku].qty) : r.orderQty
    if (!(qty > 0)) continue
    const cartons = r.carton > 1 ? Math.ceil(qty / r.carton) : null
    const row = {
      Source: r.source, Vendor: r.vendor || '(no vendor)', SKU: r.sku, Product: r.name, Status: r.status, 'Order by': r.orderBy || '',
      'Lead time (days)': r.lt, 'Carton qty': r.carton ?? '', Cartons: cartons ?? '', 'Order qty': qty, Edited: edits[r.sku]?.qty != null ? 'Yes' : '',
    }
    out.push(row)
  }
  return out.sort((a, b) => (SRC_ORDER[a.Source] ?? 9) - (SRC_ORDER[b.Source] ?? 9) || a.Vendor.localeCompare(b.Vendor) || a.SKU.localeCompare(b.SKU))
}

export function poSummary(rows, edits = {}) {
  const m = new Map()
  for (const r of poDraftRows(rows, edits)) {
    const k = `${r.Source}|${r.Vendor}`
    const g = m.get(k) || { source: r.Source, vendor: r.Vendor, lines: 0, units: 0 }
    g.lines++; g.units += r['Order qty']
    m.set(k, g)
  }
  return [...m.values()]
}

// evaluations = suggestPrices() results (or rebalanceList()). Only changed prices go to the pricing team.
export function priceListRows(evaluations, { withMargin = true } = {}) {
  const out = []
  for (const ev of evaluations || []) for (const r of ev.rows) {
    if (!r.changed) continue
    out.push({
      Product: ev.name, SKU: r.sku, Size: r.size ?? '', Colour: r.colour ?? '', Role: r.role === 'fast' ? 'Nearly out' : r.role === 'slow' ? 'Extra stock' : 'Other',
      'Current price': round(r.priceNow), 'New price': round(r.newPrice), 'Change %': Math.round(r.changePct * 1000) / 10,
      'Margin after': r.marginAfter || '', ...(withMargin ? { 'CM1 % after': r.cm1PctAfter != null ? Math.round(r.cm1PctAfter * 1000) / 10 : '' } : {}),
      'Elasticity': r.estimated ? 'estimated' : 'measured', Note: r.note || '',
    })
  }
  return out
}

// Never exports cost; clearance prices only with withClearance (P&L users).
export function slowDeadRows(rollup, { withClearance = false } = {}) {
  return (rollup?.rows || []).map(r => ({
    SKU: r.sku, Product: r.name, Kind: r.kind, Units: r.units,
    'Last sale': r.lastSale || '', 'Last GRN': r.lastGrn || '', 'Current price': round(r.priceNow) ?? '',
    ...(withClearance ? { 'Clearance price': r.clearance?.price != null ? round(r.clearance.price) : '', Note: r.clearance?.note || '' } : {}),
  }))
}
