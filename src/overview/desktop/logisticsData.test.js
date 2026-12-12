import { describe, it, expect } from 'vitest'
import { buildAttention } from './attentionRules.js'
import { deliveryHealth, attentionLogistics, pageNdr } from './logisticsData.js'

const pct = (a, b) => (b ? a / b * 100 : null) // the Logistics page's own pct2 helper, as a number
describe('deliveryHealth = Logistics page formulas', () => {
  const data = { kpis: { total_shipments: 1000, delivered: 800, rto: 70, z_rto: 9, in_transit: 90, pickup_pending: 20, cancelled: 15, lost_damaged: 1, sla_breach: 120, avg_sla: 4.2, delivered_1attempt: 700, delivered_multi: 100, total_ofd_attempts: 900, ndr_denom_attempted: 900, ndr_count: 100, ndr_resolved_delivered: 60 } }
  it('tiles', () => {
    const h = deliveryHealth(data), k = data.kpis
    expect(h.tiles.delPct).toBeCloseTo(pct(k.delivered, k.total_shipments)); expect(h.tiles.rtoPct).toBeCloseTo(pct(k.rto, k.total_shipments))
    expect(h.tiles.zRtoPct).toBeCloseTo(pct(k.z_rto, k.total_shipments)); expect(h.tiles.slaBreachPct).toBeCloseTo(pct(k.sla_breach, k.total_shipments))
    expect(h.tiles.fasr).toBeCloseTo(pct(k.delivered_1attempt, k.total_ofd_attempts)); expect(h.tiles.rasr).toBeCloseTo(pct(k.delivered_multi, k.total_ofd_attempts))
    expect(h.tiles.ndrPct).toBe(null); expect(h.tiles.ndrResolvedPct).toBe(null) // no ndrByCourier rows: blank, not the old attempts-based figure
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

describe('NDR = Logistics page definition (NDR Analysis Total row)', () => {
  const rows = [
    { courier: 'A', payment_mode: 'COD', total_shipments: 600, ndr_count: 150, ndr_del: 60 },
    { courier: 'A', payment_mode: 'PREPAID', total_shipments: 400, ndr_count: 50, ndr_del: 30 },
  ]
  it('NDR % = NDR shipments / total shipments; resolved = NDR shipments later delivered / NDR shipments', () => {
    const n = pageNdr({ ndrByCourier: rows })
    expect(n.pct).toBeCloseTo(20); expect(n.resolvedPct).toBeCloseTo(45)
    const h = deliveryHealth({ kpis: { total_shipments: 1000, ndr_count: 999, ndr_denom_attempted: 1, ndr_resolved_delivered: 1 }, ndrByCourier: rows })
    expect(h.tiles.ndrPct).toBeCloseTo(20); expect(h.tiles.ndrResolvedPct).toBeCloseTo(45)
  })
  it('the alert uses the same number as the tile', () => {
    const l = attentionLogistics({ data: { kpis: { total_shipments: 1000, avg_sla: 4 }, ndrByCourier: rows }, matured: true })
    expect(l.lNdrPct).toBeCloseTo(20); expect(l.lNdrResolvedPct).toBeCloseTo(45)
  })
  it('live 28 Oct - 27 Nov 2026 totals: 41,946 / 2,03,114 = 20.65%, resolved 18,831 / 41,946 = 44.89%', () => {
    const n = pageNdr({ ndrByCourier: [{ total_shipments: 203114, ndr_count: 41946, ndr_del: 18831 }] })
    expect(n.pct).toBeCloseTo(20.65, 2); expect(n.resolvedPct).toBeCloseTo(44.89, 2)
  })
  it('targets follow the rule on the Sep-Nov 2026 baseline (mean 18.15 % / 49.96 %)', async () => {
    const { DESKTOP_METRIC_TARGETS: T } = await import('../../config/metricTargets.js')
    const r5 = x => Math.round(x * 2) / 2, mean = 18.1505, res = 49.9646, fail = 100 - res
    expect(T.ndrPct).toMatchObject({ lowerIsBetter: true, amber: r5(mean * 1.1), red: r5(mean * 1.25) })
    expect(T.ndrResolvedPct).toMatchObject({ lowerIsBetter: false, amber: r5(100 - fail * 1.1), red: r5(100 - fail * 1.25) })
  })
})
