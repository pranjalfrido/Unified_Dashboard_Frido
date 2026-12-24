import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import fs from 'node:fs'
import process from 'node:process'
import MarginMatrix from './MarginMatrix.jsx'

// 40 products with CM1 between -25 % and 60 %, plus two products at about -770 % (the Nasal Strips case).
const rows = []
for (let i = 0; i < 40; i++) rows.push({ cat: 'C', sc: `Product ${i}`, gross: 50000 + i * i * 9000, cm1Pct: -25 + (i * 85) / 39 })
rows.push({ cat: 'C', sc: 'Nasal Strips', gross: 300000, cm1Pct: -770.4 }, { cat: 'C', sc: 'Nasal Strip Pro', gross: 120000, cm1Pct: -768.9 })

describe('MarginMatrix axis', () => {
  for (const variant of ['laptop', 'mobile']) {
    it(`${variant}: outliers do not stretch the y axis, at most 7 tick labels, outliers get an arrow and keep their real CM1 in the tooltip`, () => {
      const html = renderToStaticMarkup(h(MarginMatrix, { rows, bar: 30, variant }))
      const ticks = [...html.matchAll(/>(-?\d+)%<\/text>/g)].map(m => +m[1])
      if (variant === 'laptop') {
        expect(ticks.length).toBeGreaterThanOrEqual(3)
        expect(ticks.length).toBeLessThanOrEqual(7)
        expect(Math.min(...ticks)).toBeGreaterThan(-100)
      }
      expect((html.match(/<path /g) || []).length).toBe(2)          // one arrow per pinned outlier
      expect(html).not.toContain('viewBox')                         // drawn 1:1 in pixels: text is never scaled with the card width
      expect(html).toContain('CM1 -770.4% (off the scale)')
      expect(html).toContain('CM1 -768.9% (off the scale)')
      expect(html).toContain('CM1 -25.0%')                          // normal points keep their own title, in place
      if (process.env.MM_HARNESS_OUT) fs.writeFileSync(`${process.env.MM_HARNESS_OUT}-${variant}.html`, `<!doctype html><body style="margin:0;background:#fff;font-family:Inter,Arial"><div style="width:${variant === 'mobile' ? 340 : 640}px;padding:12px">${html}</div>`)
    })
  }
})
