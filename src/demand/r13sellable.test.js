import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { splitProductRate, knownCalendar, stockStatus } from '../../scripts/demandPure.mjs'

const src = readFileSync(new URL('../../scripts/generate-demand-plan.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n')   // CRLF checkouts (Windows) would otherwise run the SQL slice on into the next query
const sqlOf = name => { const i = src.indexOf(`const ${name} =`); return src.slice(i, src.indexOf('`\n', src.indexOf('`', i) + 1)) }

describe('r13 sellable stock for demand', () => {
  it('stock history / stock now SQL use rtd + raw only (raw_blocked is excluded from the in-stock sum, kept only as the blocked column)', () => {
    const page = sqlOf('SQL_STOCK_PAGE'); expect(page).not.toMatch(/raw_blocked/); expect(page).toMatch(/rtd, 0\) \+ IFNULL\(raw, 0\)\) st/)
    const qty = sqlOf('SQL_STOCK_QTY'); expect(qty).toMatch(/SUM\(IFNULL\(rtd, 0\) \+ IFNULL\(raw, 0\)\) st, SUM\(IFNULL\(raw_blocked, 0\)\) bl/); expect(qty).toMatch(/st <= 0 AND bl > 0/)
    const now = sqlOf('SQL_NOW'); expect(now).toMatch(/SUM\(IFNULL\(rtd, 0\) \+ IFNULL\(raw, 0\)\) units, SUM\(IFNULL\(raw_blocked, 0\)\) blocked/)
  })
  it('Inventory Health rule is unchanged (rtd + raw + raw_blocked)', () => {
    expect(readFileSync(new URL('../../api/_inventoryHistory.js', import.meta.url), 'utf8')).toMatch(/IFNULL\(rtd, 0\) \+ IFNULL\(raw, 0\) \+ IFNULL\(raw_blocked, 0\)/)
  })
  it('a known day without a sellable-stock row (blocked only) is OUT of stock, not unknown', () => {
    const dates = ['2026-10-20', '2026-10-21', '2026-10-22'], t0 = Date.parse('2026-10-20T00:00:00Z')
    const dayIdx = d => Math.round((Date.parse(d + 'T00:00:00Z') - t0) / 864e5)
    const known = knownCalendar(dates, '2026-10-20', dayIdx, 3)
    const ins = stockStatus(known, [0])   // sellable stock only on day 0; day 1 had blocked stock only (no sellable row)
    expect(Array.from(ins)).toEqual([1, 0, 0])
  })
  it('r15: a thin SKU absent from the product best window still gets a share (Normal-window weights), shares add up', () => {
    const N = 400, mk = f => Float32Array.from({ length: N }, (_, i) => f(i)), insO = f => Int8Array.from({ length: N }, (_, i) => f(i))
    const A = { key: 'A', daily: mk(() => 20), ins: insO(() => 1), firstSaleIdx: 0 }
    const B = { key: 'B', daily: mk(i => (i >= 380 ? 5 : 0)), ins: insO(i => (i >= 380 ? 1 : 0)), firstSaleIdx: 380 }
    const r = splitProductRate({ skus: [A, B], isSale: new Uint8Array(N), nDays: N, shIdx: 0, rules: { nowDays: 30, normalDays: 90, trimPct: 0 } })
    const b = r.perSku.get('B'); expect(b.source).toBe('split')
    expect(b.bestW.d30.est).toBe(true); expect(b.bestW.d30.rate).toBeGreaterThan(0)
    expect(r.perSku.get('A').bestW.d30.rate + b.bestW.d30.rate).toBeCloseTo(r.product.bestW.d30.rate, 6)
  })
})
