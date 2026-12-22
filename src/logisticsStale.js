// Saved Logistics answer (localStorage 'logistics_stale_v3') used when the live request fails.
// It may only stand in for a request with the SAME date range, shipment type (Forward / Reverse / all)
// and payment mode, otherwise Reverse could show Forward numbers.
export const staleKey = (lFilters = {}) => ({
  shipmentType: lFilters.shipmentType && lFilters.shipmentType !== 'all' ? String(lFilters.shipmentType).toLowerCase() : 'all',
  paymentMode: lFilters.paymentMode?.length === 1 ? String(lFilters.paymentMode[0]).toLowerCase() : 'all',
  service: lFilters.sddNdd === 'SDD/NDD' ? 'sdd_ndd' : lFilters.sddNdd && lFilters.sddNdd !== 'all' ? 'standard' : 'all',   // the All / Standard / SDD/NDD toggle
})

export function staleMatches(saved, filters, lFilters) {
  if (!saved?.current || !saved.dateRange) return false
  if (saved.dateRange.start !== filters.start || saved.dateRange.end !== filters.end) return false
  const k = staleKey(lFilters)
  // copies saved before these fields existed count as "all"
  return (saved.shipmentType || 'all') === k.shipmentType && (saved.paymentMode || 'all') === k.paymentMode && (saved.service || 'all') === k.service
}
