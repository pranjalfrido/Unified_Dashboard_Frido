// @vitest-environment jsdom
// r9 P1: phone Variant balance cards, Summary "To order now" in rupees for P&L users, source chip stays visible, no "needs P&L access" wording.
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import fs from 'node:fs'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
const wait = () => act(async () => { await new Promise(r => setTimeout(r, 80)) })
async function run(tabFile, phone, access) {
  vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
  const { useDemandPlan } = await import('./useDemandPlan.js')
  const Tab = (await ({ summary: () => import('./SummaryTab.jsx'), variants: () => import('./VariantBalanceTab.jsx') }[tabFile])()).default
  function Probe() {
    const d = useDemandPlan({ isAdmin: true, allowedTabs: null })
    if (!d.plan) return h('div', null, 'loading')
    return h('div', { className: `dp${phone ? ' phone' : ''}` }, h(Tab, { d: { ...d, access: { ...d.access, ...access }, goTab: () => {}, openProduct: () => {}, registerExport: () => {} }, phone }))
  }
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(h(Probe)) }); await wait(); await wait()
  return { div, root }
}
const tile = (div, label) => [...div.querySelectorAll('.dp-kpi')].find(t => t.textContent.includes(label))

describe('r9 P1', () => {
  it('Summary: P&L users see To order now in rupees (est.) with units below; others units only', async () => {
    const a = await run('summary', true, { margin: true })
    const ta = tile(a.div, 'To order now').textContent
    expect(ta).toMatch(/[₹].*\(est\.\)/); expect(ta).toMatch(/units/); expect(ta).toMatch(/est\. sales value/)
    a.root.unmount()
    const b = await run('summary', true, { margin: false })
    const tb = tile(b.div, 'To order now').textContent
    expect(tb).not.toMatch(/₹/); expect(tb).toMatch(/\d units/)
    b.root.unmount()
  })
  it('Variant balance phone: product cards carry their own styles and no P&L-access wording', async () => {
    for (const margin of [true, false]) {
      const m = await run('variants', true, { margin })
      const cards = m.div.querySelectorAll('.dp-vpc')
      expect(cards.length).toBeGreaterThan(0)
      expect([...m.div.querySelectorAll('style')].map(s => s.textContent).join('')).toContain('.dp-vpc')
      expect(cards[0].textContent).toMatch(/fast/); expect(cards[0].textContent).toMatch(/Availability/); expect(cards[0].textContent).toContain('›')
      expect(m.div.textContent).not.toMatch(/needs P&L access/)
      m.root.unmount()
    }
  })
  it('no "needs P&L access" price-suggestion wording anywhere in src/demand or the docs', () => {
    const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
    const files = [...walk('src/demand').filter(f => /\.(jsx?|md)$/.test(f) && !/\.test\./.test(f)), 'docs/demand/HOW_IT_WORKS.md']
    for (const f of files) expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/price suggestions? needs? P&L|need P&L access; without it no prices/i)
  })
})
