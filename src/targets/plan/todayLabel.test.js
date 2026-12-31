import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement as h } from 'react'
import BurnUpChart from './BurnUpChart.jsx'

const plan = k => ({ label: 'December', dim: 31, ym: '2026-12', proj: { target: 5.417e8, closed: false, k, dim: 31, sofar: k * 1.5e7, runRate: 1.5e7, projected: 31 * 1.5e7, projectedGross: 0 }, daily: Array.from({ length: k }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, net: 1.5e7 })), closed: false, daysLeft: 31 - k })
const html = (k, compact) => renderToStaticMarkup(h(BurnUpChart, { plan: plan(k), compact }))
const label = s => s.match(/<text[^>]*>Today [^<]*<\/text>/)?.[0] || ''

describe('burn-up "Today" label', () => {
  for (const compact of [true, false]) {
    it(`${compact ? 'phone' : 'laptop'}: in the last third (26 Dec) the label is left of the dot (text-anchor end)`, () => { expect(label(html(26, compact))).toMatch(/text-anchor="end"/) })
    it(`${compact ? 'phone' : 'laptop'}: early in the month (10 Dec) it stays to the right of the dot`, () => { const l = label(html(10, compact)); expect(l).not.toMatch(/text-anchor="end"/); expect(l).toMatch(/Today/) })
  }
})
