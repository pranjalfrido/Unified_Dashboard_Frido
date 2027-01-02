import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// The International page asks /api/bq for { phase: 'intl_sales' }. If api/bq.js stops handing that phase to intlSalesHandler, the
// request falls through to the generic Sales handler, whose answer has no stores / monthly / products, and the page crashes with
// "Cannot read properties of undefined (reading 'map')". That happened on 31 Dec when a merge dropped the two lines again.
describe('api/bq.js keeps the intl_sales dispatch', () => {
  const src = readFileSync('api/bq.js', 'utf8')
  it('imports the handler', () => expect(src).toMatch(/import \{ intlSalesHandler \} from '\.\/_intlSales\.js'/))
  it('dispatches phase intl_sales to it, before the generic queries', () => {
    const at = src.indexOf("req.body?.phase === 'intl_sales'")
    expect(at).toBeGreaterThan(-1)
    expect(src.slice(at, at + 120)).toContain('intlSalesHandler(req, res, timer)')
    expect(at).toBeLessThan(src.indexOf('const phaseDef = getPhaseDef(phase)'))
  })
})
