// Delivery-health numbers, computed exactly as the Logistics page does (LogisticsPage in App.jsx, pct2(a, total_shipments) etc.)
// from the forward-shipment kpis (the Logistics page's default Shipment Type is "forward").
import { logisticsMetrics } from '../overviewMetrics.js'

const OUTCOMES = [['delivered', 'Delivered', '#1f5a3d'], ['in_transit', 'In transit', '#9cc4ad'], ['pickup_pending', 'Pickup pending', '#cfd8d3'], ['rto', 'RTO', '#c0392b'], ['cancelled', 'Cancelled', '#d99a1c'], ['lost_damaged', 'Lost / damaged', '#7a3b8f']]

export function deliveryHealth(data) {
  const k = data?.kpis || {}
  const m = logisticsMetrics(data)
  const total = m.lTotal
  const parts = OUTCOMES.map(([key, label, color]) => ({ key, label, color, n: parseInt(k[key]) || 0 }))
  const other = Math.max(0, total - parts.reduce((s, p) => s + p.n, 0))
  if (other > 0) parts.push({ key: 'other', label: 'Other', color: '#e6ebe8', n: other })
  return {
    total, m, parts,
    tiles: {
      delPct: m.lDelPct, rtoPct: m.lRtoPct, zRtoPct: m.lZRtoPct,
      slaBreachPct: k.avg_sla == null ? null : m.lSlaPct, // the page shows "—" when the range has no SLA data
      fasr: m.lFasr, rasr: m.lRasr, ndrPct: m.lNdrPct, ndrResolvedPct: m.lNdrResolvedPct,
    },
  }
}

// What the rest of the page may use: forward numbers only when they are for the matured window. Immature data (live call
// unavailable, cached recent window shown) must never colour a tile or raise "delivery measures below target".
// SLA breach is blank on the Logistics page (and on the tile here) when the range has no SLA data (avg_sla null), so the
// alert must not count it either.
export const attentionLogistics = fwd => {
  if (!fwd?.matured || !fwd.data?.kpis) return null
  const m = logisticsMetrics(fwd.data)
  return fwd.data.kpis.avg_sla == null ? { ...m, lSlaPct: null } : m
}
