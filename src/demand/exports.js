// Flat arrays for exportCSV (src/utils.js). Session edits flow in via `edits`.
import { fixText, screenProductName } from './format.js'
import { bestWarningCell } from './bestWarning.js'

const round = n => (n == null ? null : Math.round(n))
const SRC_ORDER = { Import: 0, Domestic: 1, 'In-house': 2 }

// r15: rate columns of every planning CSV: rate type used, window (7/15/30 + dates), the rate, custom yes/no.
const RATE_LABEL = { forecast: 'Forecast', now: 'Now', normal: 'Normal', best: 'Best', custom: 'Custom', mult: '× Forecast' }
export function rateColumns(r) {
  const w = r.rateWindow
  return {
    'Rate type': RATE_LABEL[r.rateType] || RATE_LABEL[r.method] || '',
    'Window': r.rateType === 'best' && w ? `${w.size}-day${r.rateEst ? ' (est. from product)' : ''}` : '',
    'Window dates': r.rateType === 'best' && w?.start ? `${w.start} to ${w.end}` : '',
    'Rate (units/day)': r.rate == null ? '' : Math.round(r.rate * 100) / 100,
    'Custom rate': r.rateCustom ? 'Yes' : 'No',
  }
}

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
      Source: r.source, Vendor: r.vendor || '(no vendor)', SKU: r.sku, Product: screenProductName(r), 'SKU name': fixText(r.name), Status: r.status, 'Order by': r.orderBy || '',
      'Lead time (days)': r.lt, 'Carton qty': r.carton ?? '', Cartons: cartons ?? '', 'Order qty': qty, Edited: edits[r.sku]?.qty != null ? 'Yes' : '', ...rateColumns(r), 'Best warning': bestWarningCell(r),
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
    SKU: r.sku, Product: fixText(r.name), 'SKU name': fixText(r.skuName || ''), Kind: r.kind, Units: r.units,
    'Last sale': r.lastSale || '', 'Last GRN': r.lastGrn || '', 'Current price': round(r.priceNow) ?? '',
    ...(withClearance ? { 'Clearance price': r.clearance?.price != null ? round(r.clearance.price) : '', Note: r.clearance?.note || '' } : {}),
  }))
}

// r19: carton PO lines whose unit was unclear (read by rule): one row per line, for buyers to confirm. rows = summary SKUs (poAssumedLines per SKU). No cost or margin.
export const CARTON_RULE_TEXT = { master: 'Item-master carton size', cartons: 'Cartons x pack (plausible vs 12-month sales)', typed: 'Typed pieces (cartons x pack not plausible)', typedOnly: 'Typed pieces (no carton copy)', suspect: 'Left out (no plausible reading)' }
export const CARTON_REASON_TEXT = { implausible: 'no plausible reading vs 12-month sales', overCeiling: 'more than the demand ceiling (12 months Import / 6 months other, of the higher of Normal and Forecast)', over6m: 'more than 6 months of Normal demand', overPast: 'more than the largest single past PO', noPast: 'no past PO received to check against' }
export const ruleText = l => (l.rule === 'suspect' && l.reason && CARTON_REASON_TEXT[l.reason] ? `Left out: ${CARTON_REASON_TEXT[l.reason]}` : (CARTON_RULE_TEXT[l.rule] || l.rule))
const etaOf = (r, po) => ((r.openPoLines || []).find(x => x.po === po) || {}).eta || ''
const etaPassedOf = (eta, today) => !!eta && !!today && String(eta).slice(0, 10) < today
export function poAssumedRows(rows, today = null) {
  const out = []
  for (const r of rows || []) for (const l of r.poAssumedLines || []) out.push({
    SKU: r.sku, Product: screenProductName(r), 'SKU name': fixText(r.name || ''), 'PO code': l.po, Status: l.status, ETA: l.eta || etaOf(r, l.po) || '', 'ETA passed': etaPassedOf(l.eta || etaOf(r, l.po), today) ? 'yes' : '', Cartons: l.cartons ?? '', 'Pack size': l.pack ?? '', 'Typed pieces': l.typed ?? '',
    'Pieces used': l.pieces ?? '(left out)', 'Received (pcs)': l.received ?? 0, 'Pending counted (pcs)': l.counted ? l.pending : 0, 'Months of demand': l.monthsOfDemand ?? '', Counted: l.counted ? 'yes' : 'LEFT OUT', 'Left-out reason': l.counted ? '' : (CARTON_REASON_TEXT[l.reason] || ''), 'Rule used': ruleText(l),
  })
  // r30 (item 9): counted open PO lines whose ETA is already past and that have no carton question: one row each, so the buyer can chase the vendor for a new date
  for (const r of rows || []) {
    const have = new Set((r.poAssumedLines || []).map(l => l.po))
    for (const l of r.openPoLines || []) {
      if (l.counted === false || !(+l.pending > 0) || have.has(l.po) || !etaPassedOf(l.eta, today)) continue
      out.push({ SKU: r.sku, Product: screenProductName(r), 'SKU name': fixText(r.name || ''), 'PO code': l.po, Status: l.status, ETA: l.eta, 'ETA passed': 'yes', Cartons: '', 'Pack size': '', 'Typed pieces': '', 'Pieces used': l.pending, 'Received (pcs)': l.received ?? 0, 'Pending counted (pcs)': l.pending, 'Months of demand': '', Counted: 'yes', 'Left-out reason': '', 'Rule used': 'Open PO (ETA passed: ask the vendor for a new date)' })
    }
  }
  return out.sort((a, b) => (a.Counted === 'yes') - (b.Counted === 'yes') || String(a.SKU).localeCompare(String(b.SKU)) || String(a['PO code']).localeCompare(String(b['PO code'])))
}
