import { describe, it, expect } from 'vitest'
import { createElement as e } from 'react'
import { renderToString } from 'react-dom/server'
import PnLHeadlineV2, { PnLBridgeV2 } from './PnLHeadlineV2.jsx'
import { bridgeSteps, bridgeBars } from './pnlV2Data.js'

const rows = Array.from({ length: 5 }, (_, i) => ({ date: `2026-12-0${i + 1}`, gross: 1e6 + i * 1e5, net: 8e5, prevGross: 9e5, prevNet: 7e5 }))
const base = {
  label: 'D2C gross revenue incl. GST', tip: 't', gross: 12.5e7, grossChange: -9.6, ctx: '1,03,798 units · ASP ₹1,210',
  kpis: [
    { key: 'net', label: 'Net revenue', value: '₹10 Cr', change: -3, sub: 'x' },
    { key: 'gm', label: 'Gross margin', value: '50%', change: 1, unit: 'pt' },
    { key: 'cm2', label: 'CM2', na: true },
  ],
  chart: { rows, curLabel: '1 – 11 Dec', prevLabel: '20 – 30 Nov' },
}
const head = h => renderToString(e(PnLHeadlineV2, { h }))

describe('PnLHeadlineV2', () => {
  it('renders ads room', () => {
    const html = head({ ...base, room: { mode: 'ads', roas: 3.9, breakeven: 3.78, headroom: 3.2, adsUse: 96, tone: 'warn' } })
    expect(html).toContain('Room for ads')
    expect(html).toContain('3% headroom')
    expect(html).toContain('Ads use 96% of CM1')
    expect(html).toContain('Not available')
    expect(html).not.toContain('est.')   // Round 5: no per-tile est. pill (the card-level banner says it)
  })
  it('omits the box when room is none', () => {
    const html = head({ ...base, room: { mode: 'none' }, banner: 'Cost sheet' })
    expect(html).not.toContain('Room for ads')
    expect(html).toContain('Cost sheet')
  })
  it('renders cm1 and nobe modes', () => {
    expect(head({ ...base, room: { mode: 'cm1', cm1Pct: 33.8, bar: 30, gap: 3.8, tone: 'good' } })).toContain('CM1 33.8% vs 30% bar')
    expect(head({ ...base, room: { mode: 'nobe', text: 'No breakeven: CM1 is not positive' } })).toContain('CM1 is not positive')
  })
})

describe('PnLBridgeV2', () => {
  it('renders steps', () => {
    const steps = bridgeBars(bridgeSteps({ gross: 100, returnRev: 10, net: 80, kpi: { cogs: 30, gm: 50, snd: 10, cm1: 40, spend: 20, cm2: 20, cogsPct: 37, gmPct: 62, sndPct: 12, cm1Pct: 50, spendPct: 25, cm2Pct: 25 }, flags: { showMarketing: true } }))
    const html = renderToString(e(PnLBridgeV2, { steps, prevLabel: '20 – 30 Nov' }))
    expect(html).toContain('Where each rupee goes')
    expect(html).toContain('Expected returns')
    expect(html).toContain('CM2')
    expect(html).toContain('% of net')
  })
  it('handles empty steps', () => {
    expect(renderToString(e(PnLBridgeV2, { steps: [] }))).toContain('Where each rupee goes')
  })
})
