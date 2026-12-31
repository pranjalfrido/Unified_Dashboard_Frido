// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { fixtureSummary as FS } from '../fixtures.js'
import { trimSummary } from '../access.js'
import VariantBalanceTab from './VariantBalanceTab.jsx'
import { variantChip, phoneMargin, priceLine, sheetStatusText } from './variantUi.jsx'
import { unitsShort, productLastPush, runOutWarning, supportWord, variantRowLabel } from './marketingUi.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
const S0 = typeof FS === 'function' ? FS() : FS

describe('r8 C pure helpers', () => {
  it('variant chip + margin mapping (Below floor shows as Low)', () => {
    expect(variantChip({ role: 'fast', stock: 0 }).text).toBe('Out of stock')
    expect(variantChip({ role: 'fast', stock: 5 }).text).toBe('Nearly out')
    expect(variantChip({ role: 'slow', stock: 5 }).text).toBe('Extra stock')
    expect(variantChip({ role: 'other', stock: 5 })).toBeNull()
    expect(phoneMargin({ marginAfter: 'OK' })).toBe('OK')
    expect(phoneMargin({ marginAfter: 'Low' })).toBe('Low')
    expect(phoneMargin({ marginAfter: 'Below floor' })).toBe('Low')
  })
  it('price line + status text', () => {
    const up = priceLine({ priceNow: 1922, newPrice: 2209, changed: true, changePct: 2209 / 1922 - 1 })
    expect(up.label).toBe('▲ 15% · raise')
    expect(priceLine({ priceNow: 1968, newPrice: 1743, changed: true, changePct: 1743 / 1968 - 1 }).label).toBe('▼ 11% · discount')
    expect(priceLine({ priceNow: 100, newPrice: 100, changed: false, changePct: 0 })).toBeNull()
    const t = sheetStatusText(0.34, 5789)
    expect(t).toBe('Only 34% of demand can be served · 5,789 units stuck in slow variants')
    expect(t).not.toMatch(/₹/)
  })
  it('marketing helpers', () => {
    expect(unitsShort(27800)).toBe('27.8K'); expect(unitsShort(150000)).toBe('1.5 L')
    expect(productLastPush({ variants: [{ lastPush: { x: 1.8, end: '2026-10-20' } }, { lastPush: { x: 2.4, end: '2026-08-01' } }] })).toBe('last push sold 1.8× normal (Oct 26)')
    expect(productLastPush({ variants: [{}] })).toBe('No push yet')
    expect(productLastPush({ variants: [{ lastPush: { x: 0, start: '2026-12-20', end: '2026-12-26', running: true } }] })).toBe('push running since 20 Dec')
    expect(productLastPush({ variants: [{ lastPush: { x: 0, start: '2026-12-20', end: '2026-12-26', running: true, prev: { x: 1.8, end: '2026-10-20' } } }] })).toBe('push running since 20 Dec · previous push sold 1.8× normal (Oct 26)')
    expect(runOutWarning({ status: 'partly', runsOut: '2027-01-22' })).toBe('Would run out ~22 Jan if pushed. Order before pushing.')
    expect(runOutWarning({ status: 'yes' })).toBeNull()
    expect(supportWord({ status: 'partly' })).toBe('Partly')
    expect(variantRowLabel({ sku: 'FR-1', size: 'L' })).toBe('FR-1 · L')
  })
})

const dFor = (summary, access) => ({ summary, access, products: [], plan: { bySku: {}, rows: [] }, openProduct() {}, goTab() {}, setPlannerFilter() {}, today: '2026-12-29', registerExport: vi.fn() })
async function mount(el) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(el) })
  await act(async () => { await new Promise(r => setTimeout(r, 40)) })
  return { div, root }
}
const clean = div => { const c = div.cloneNode(true); c.querySelectorAll('style').forEach(x => x.remove()); return c.textContent }

describe('Variant balance phone', () => {
  it('product cards open a bottom sheet with variant cards; no cost words for non-P&L', async () => {
    const acc = { cost: false, margin: false }
    const d = dFor(trimSummary(S0, acc), acc)
    const t = await mount(h(VariantBalanceTab, { d, phone: true }))
    expect(d.registerExport).toHaveBeenCalledWith('variants', expect.any(Function))
    const card = t.div.querySelector('.dp-vpc')
    expect(card).toBeTruthy()
    {
      await act(async () => { card.click() })
      const sheet = document.querySelector('.dp-vsh')
      expect(sheet).toBeTruthy()
      expect(sheet.querySelectorAll('.dp-vk').length).toBeGreaterThan(0)
      const txt = clean(document.body)
      expect(txt).not.toMatch(/CM1|CM2|COGS|S&D/)
      // everyone sees price suggestions + the OK/Low badge (never CM1/CM2/COGS/S&D numbers or words)
      expect(txt).not.toMatch(/at cost|unit cost/i)
    }
    t.root.unmount()
  })
  it('P&L user sees the price line with a change chip and the result line', async () => {
    const acc = { cost: true, margin: true }
    const d = dFor(S0, acc)
    const t = await mount(h(VariantBalanceTab, { d, phone: true }))
    const card = t.div.querySelector('.dp-vpc')
    expect(card).toBeTruthy()
    {
      await act(async () => { card.click() })
      const txt = clean(document.body)
      expect(txt).toContain('If applied:'); expect(txt).toContain('Export price list'); expect(txt).not.toMatch(/CM1/)
    }
    t.root.unmount()
  })
})
