// @vitest-environment jsdom
// r8 B: phone KPI tiles (ⓘ sheet + hint), planner settings/filter/sort/cards, summary health + top critical, card lists on Critical / Supply / Slow & dead.
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
const wait = () => act(async () => { await new Promise(r => setTimeout(r, 60)) })
async function run(tabFile, phone, extra = {}) {
  vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
  const { useDemandPlan } = await import('./useDemandPlan.js')
  const Tab = (await ({ planner: () => import('./OrderPlannerTab.jsx'), summary: () => import('./SummaryTab.jsx'), critical: () => import('./CriticalTab.jsx'), supply: () => import('./SupplyDemandTab.jsx'), slow: () => import('./SlowDeadTab.jsx') }[tabFile])()).default
  const opened = []
  function Probe() {
    const d = useDemandPlan({ isAdmin: true, allowedTabs: null })
    if (!d.plan) return h('div', null, 'loading')
    return h('div', { className: `dp${phone ? ' phone' : ''}` }, h(Tab, { d: { ...d, goTab: () => {}, openProduct: k => opened.push(k), ...extra }, phone }))
  }
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(h(Probe)) }); await wait()
  return { div, root, opened }
}
const click = async el => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) }) }
const FORBIDDEN = /\b(COGS|CM1|CM2|S&D|unit cost|at cost)\b/i

describe('r8 B phone', () => {
  it('Kpi: every Summary tile has an ⓘ that opens a sheet, and a one-line hint', async () => {
    const m = await run('summary', true)
    const tiles = [...m.div.querySelectorAll('.dp-kpi')]
    expect(tiles.length).toBe(6)   // r14: + Investigate tile; r16: Forecast tile removed
    for (const t of tiles) { expect(t.querySelector('.dp-kpi-i')).toBeTruthy(); expect(t.querySelector('.hint')?.textContent.length).toBeGreaterThan(5) }
    expect(m.div.textContent).toContain('products that run out before new stock can arrive')
    await click(tiles[0].querySelector('.dp-kpi-i'))
    expect(document.querySelector('.dp-sheet .dp-explain')?.textContent.length).toBeGreaterThan(10)
    expect(document.body.textContent).not.toMatch(FORBIDDEN)
    m.root.unmount()
  })
  it('Summary: 6 health boxes and top critical rows open the product page', async () => {
    const m = await run('summary', true)
    expect(m.div.querySelectorAll('.dp-hm button').length).toBe(6)
    expect(m.div.textContent).toContain('Tap a box to see those products')
    const row = m.div.querySelector('.dp-tc'); expect(row).toBeTruthy()
    await click(row)
    expect(m.opened.length).toBe(1)
    m.root.unmount()
  })
  it('Planner: settings row, filter sheet with Apply/Clear, sort sheet, cards open the product page, no cost wording', async () => {
    const m = await run('planner', true)
    expect(m.div.querySelectorAll('.dp-fld').length).toBe(2)
    expect(m.div.querySelector('.dp-fld').textContent).toContain('Planning rate')
    expect(m.div.querySelector('.dp-lh').textContent).toMatch(/\d+ products/)
    const cards = m.div.querySelectorAll('.dp-pc'); expect(cards.length).toBeGreaterThan(0)
    expect(cards[0].querySelectorAll('.dp-kbx').length).toBe(3)
    await click(cards[0]); expect(m.opened.length).toBe(1)
    await click(m.div.querySelector('.dp-sortbtn'))
    expect([...document.querySelectorAll('.dp-opt')].map(x => x.textContent)).toEqual(['₹ lost', 'gap days', 'order qty', 'name'])
    await click([...document.querySelectorAll('.dp-opt')][3])
    expect(m.div.querySelector('.dp-sortbtn').textContent).toContain('name')
    await click(m.div.querySelector('.dp-fbtn'))
    const sel = document.querySelector('.dp-sheet select[aria-label="Class"]'); expect(sel).toBeTruthy()
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'A'); sel.dispatchEvent(new Event('change', { bubbles: true })) })
    await click([...document.querySelectorAll('.dp-sheet .dp-btn.pri')].find(b => b.textContent === 'Apply'))
    expect(m.div.querySelector('.dp-fbtn .dp-badge').textContent).toBe('1')
    expect(m.div.querySelector('[data-testid="dp-active-filters"]').textContent).toContain('Class: A')
    expect(m.div.textContent).not.toMatch(FORBIDDEN)
    m.root.unmount()
  })
  it('Critical / Supply vs demand / Slow & dead render cards with search at the top and open the product page', async () => {
    for (const tab of ['critical', 'supply', 'slow']) {
      const m = await run(tab, true)
      expect(m.div.querySelectorAll('.dp-tsearch-row .dp-tsearch').length).toBeGreaterThan(0)
      const c = m.div.querySelector('.dp-pc'); expect(c).toBeTruthy()
      expect(m.div.querySelector('.dp-vs')).toBeNull()
      await click(c); expect(m.opened.length).toBe(1)
      expect(m.div.textContent).not.toMatch(FORBIDDEN)
      m.root.unmount()
    }
  })
  it('laptop Kpi keeps the tooltip ⓘ and hides phone-only pieces via CSS only', async () => {
    const m = await run('summary', false)
    expect(m.div.querySelectorAll('.dp-kpi .dp-info').length).toBeGreaterThanOrEqual(6)
    expect(m.div.querySelector('.dp-hm')).toBeNull()
    m.root.unmount()
  })
})
