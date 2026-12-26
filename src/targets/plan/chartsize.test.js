import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement as h } from 'react'
import BurnUpChart from './BurnUpChart.jsx'
import BridgeChart from './BridgeChart.jsx'

const T = 5.417e8
const plan = k => ({
  label: 'December', dim: 31, ym: '2026-12', closed: false, daysLeft: 31 - k,
  proj: { target: T, closed: false, k, dim: 31, sofar: k * 1.5e7, runRate: 1.5e7, projected: 31 * 1.5e7, projectedGross: 0 },
  daily: Array.from({ length: k }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, net: 1.5e7 })),
  bridge: {
    covered: 2e7, gap: 7.5e7, open: 5.5e7,
    steps: [
      { id: 's', kind: 'start', value: 4.65e8 },
      { id: 'a', kind: 'lever', label: 'Push spare-stock, high-margin products', from: 4.65e8, value: 1e7 },
      { id: 'b', kind: 'lever', label: 'Unblock stock on top sellers', from: 4.75e8, value: 6e6 },
      { id: 'c', kind: 'lever', label: 'Cut returns & cancels', from: 4.81e8, value: 4e6 },
      { id: 'o', kind: 'open', from: 4.85e8, value: 5.67e7 },
      { id: 'e', kind: 'end', value: T },
    ],
  },
})
const charts = { burnup: BurnUpChart, bridge: BridgeChart }
const render = (k, compact, p = plan(12)) => renderToStaticMarkup(h(charts[k], { plan: p, compact }))

describe('charts draw 1:1 in screen pixels', () => {
  for (const k of ['burnup', 'bridge']) for (const compact of [false, true]) {
    const html = render(k, compact)
    it(`${k} ${compact ? 'phone' : 'laptop'}: numeric svg size, no viewBox`, () => {
      expect(html).toMatch(/<svg[^>]* width="\d+"/); expect(html).toMatch(/<svg[^>]* height="\d+"/); expect(html).not.toMatch(/viewBox/)
    })
    it(`${k} ${compact ? 'phone' : 'laptop'}: every text has an inline 11-13 px font`, () => {
      const texts = html.match(/<text[^>]*>/g) || []; expect(texts.length).toBeGreaterThan(3)
      for (const t of texts) { const m = t.match(/font-size:\s*([\d.]+)px/); expect(m, t).toBeTruthy(); expect(+m[1]).toBeGreaterThanOrEqual(11); expect(+m[1]).toBeLessThanOrEqual(13) }
    })
  }
  it('laptop container heights are 300 (burn-up) and 280 (bridge)', () => {
    expect(render('burnup', false)).toMatch(/position:relative;width:100%;height:300px/)
    expect(render('bridge', false)).toMatch(/position:relative;width:100%;height:280px/)
  })
})
