import { describe, it, expect } from 'vitest'
import { buildRollingRateMap, CHANNEL_COMPONENTS } from '../api/_returnComponents.js'

const comps = [{ key: 'rto', isReturn: true }, { key: 'cir', isReturn: true }]

describe('buildRollingRateMap', () => {
  it('one row per key: rate = component revenue ÷ gross, as before', () => {
    const m = buildRollingRateMap([{ sku: 'A', gross_inc_gst: 1000, rto_rev: 100, cir_rev: 50 }], comps)
    expect(m.A).toEqual({ rto: 0.1, cir: 0.05 })
  })

  it('rows that share a key are pooled, so row order does not matter', () => {
    // A non-Mobility SKU's Mobility-storefront row is moved onto its MyFrido key (api/bq.js reassignSubCh).
    const rows = [
      { sku: 'FR-X', key: 'FR-X::myfrido', gross_inc_gst: 9000, rto_rev: 900, cir_rev: 0 },
      { sku: 'FR-X', key: 'FR-X::myfrido', gross_inc_gst: 1000, rto_rev: 500, cir_rev: 100 },
    ]
    const a = buildRollingRateMap(rows, comps, r => r.key)
    const b = buildRollingRateMap([...rows].reverse(), comps, r => r.key)
    expect(a).toEqual(b)
    expect(a['FR-X::myfrido'].rto).toBeCloseTo(1400 / 10000)
    expect(a['FR-X::myfrido'].cir).toBeCloseTo(100 / 10000)
  })

  it('rows with no gross are skipped and do not create a key', () => {
    const m = buildRollingRateMap([{ sku: 'A', gross_inc_gst: 0, rto_rev: 10 }, { sku: 'B', gross_inc_gst: -5, rto_rev: 1 }], comps)
    expect(m).toEqual({})
  })

  it('works with the real Shopify component list', () => {
    const c = CHANNEL_COMPONENTS.shopify
    const row = { sku: 'A', gross_inc_gst: 200, ...Object.fromEntries(c.map(x => [`${x.key}_rev`, 20])) }
    const m = buildRollingRateMap([row, { ...row }], c)
    for (const x of c) expect(m.A[x.key]).toBeCloseTo(0.1)
  })
})
