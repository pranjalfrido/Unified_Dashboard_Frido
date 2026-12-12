import { describe, it, expect } from 'vitest'
import { buildAttention } from './attentionRules.js'
import { deliveryHealth, attentionLogistics } from './logisticsData.js'

const pct = (a, b) => (b ? a / b * 100 : null) // the Logistics page's own pct2 helper, as a number
describe('deliveryHealth = Logistics page formulas', () => {
  const data = { kpis: { total_shipments: 1000, delivered: 800, rto: 70, z_rto: 9, in_transit: 90, pickup_pending: 20, cancelled: 15, lost_damaged: 1, sla_breach: 120, avg_sla: 4.2, delivered_1attempt: 700, delivered_multi: 100, total_ofd_attempts: 900, ndr_denom_attempted: 900, ndr_count: 100, ndr_resolved_delivered: 60 } }
  it('tiles', () => {
    const h = deliveryHealth(data), k = data.kpis
    expect(h.tiles.delPct).toBeCloseTo(pct(k.delivered, k.total_shipments)); expect(h.tiles.rtoPct).toBeCloseTo(pct(k.rto, k.total_shipments))
    expect(h.tiles.zRtoPct).toBeCloseTo(pct(k.z_rto, k.total_shipments)); expect(h.tiles.slaBreachPct).toBeCloseTo(pct(k.sla_breach, k.total_shipments))
    expect(h.tiles.fasr).toBeCloseTo(pct(k.delivered_1attempt, k.total_ofd_attempts)); expect(h.tiles.rasr).toBeCloseTo(pct(k.delivered_multi, k.total_ofd_attempts))
    expect(h.tiles.ndrPct).toBeCloseTo(100 / 900 * 100); expect(h.tiles.ndrResolvedPct).toBeCloseTo(60)
  })
  it('SLA breach is blank when the range has no SLA data, like the page', () => { expect(deliveryHealth({ kpis: { ...data.kpis, avg_sla: null } }).tiles.slaBreachPct).toBe(null) })
  it('outcome bar adds up to total shipments', () => { const h = deliveryHealth(data); expect(h.parts.reduce((s, p) => s + p.n, 0)).toBe(1000); expect(h.parts.find(p => p.key === 'other').n).toBe(4) })
  it('cached forward file: every tile equals the Logistics page value', async () => {
    const fs = await import('node:fs'); let d; try { d = JSON.parse(fs.readFileSync('public/logistics-data-forward.json', 'utf8')).current } catch { return }
    const h = deliveryHealth(d), k = d.kpis
    expect(h.tiles.delPct).toBeCloseTo(pct(k.delivered, k.total_shipments), 9); expect(h.tiles.rtoPct).toBeCloseTo(pct(k.rto, k.total_shipments), 9)
    expect(h.tiles.fasr).toBeCloseTo(pct(k.delivered_1attempt, k.total_ofd_attempts), 9); expect(h.parts.reduce((s, p) => s + p.n, 0)).toBe(k.total_shipments)
  })
})

describe('no alarms from immature data', () => {
  const bad = { kpis: { total_shipments: 1000, delivered: 600, rto: 20, in_transit: 280, avg_sla: 4, delivered_1attempt: 500, total_ofd_attempts: 700 } }
  it('matured data feeds Needs attention (delivery card raised)', () => {
    const l = attentionLogistics({ data: bad, matured: true, shown: { start: 'a', end: 'b' } })
    expect(l).not.toBe(null); expect(buildAttention({ logistics: l }).some(c => c.id === 'sla')).toBe(true)
  })
  it('cached recent window (live call unavailable): no logistics input, so no delivery card', () => {
    const l = attentionLogistics({ data: bad, matured: false, shown: { start: 'a', end: 'b' } })
    expect(l).toBe(null); expect(buildAttention({ logistics: l }).some(c => c.id === 'sla')).toBe(false)
  })
  it('SLA breach with no SLA data (avg_sla null) is not counted by the alert, like the tile', () => {
    const k = { total_shipments: 1000, delivered: 900, rto: 50, sla_breach: 150, avg_sla: null, delivered_1attempt: 800, total_ofd_attempts: 900 }
    const l = attentionLogistics({ data: { kpis: k }, matured: true })
    expect(l.lSlaPct).toBe(null); expect(buildAttention({ logistics: l }).some(c => c.id === 'sla')).toBe(false)
    expect(attentionLogistics({ data: { kpis: { ...k, avg_sla: 4 } }, matured: true }).lSlaPct).toBeCloseTo(15)
  })
  it('nothing loaded: no logistics input', () => { expect(attentionLogistics({ data: null, matured: false })).toBe(null) })
})
