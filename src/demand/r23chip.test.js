// r23 chip trim: the red "PO line left out" chip only when the left-out line could change a decision.
import { describe, it, expect } from 'vitest'
import { planSku, defaultControls, leftOutInfo, chipDecision } from './plan.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

const left = o => ({ po: 'PO8', status: 'APPROVED', cartons: 500, pack: 100, typed: null, received: 0, pieces: null, rule: 'suspect', reason: 'overCeiling', pending: 0, counted: false, ...o })
const ok = { po: 'PO9', status: 'APPROVED', cartons: 12, pack: 100, typed: null, pieces: 1200, rule: 'cartons', pending: 1200, counted: true }

describe('leftOutInfo', () => {
  it('counts only left-out lines; pieces = the larger of cartons x pack and typed; days vs max(Normal, Forecast)', () => {
    const i = leftOutInfo({ poAssumed: true, rates: { normal: 10, forecast: 20 }, poAssumedLines: [left({ cartons: 10, pack: 100, typed: 2500 }), left({ cartons: 5, pack: 10, typed: 100 }), ok] })
    expect(i.poLeftOut).toBe(true); expect(i.poLeftOutN).toBe(2); expect(i.poLeftOutPieces).toBe(2500 + 100); expect(i.poLeftOutDays).toBeCloseTo(2600 / 20)
  })
  it('an all-accepted SKU is not left out', () => {
    const i = leftOutInfo({ poAssumed: false, poLeftOut: false, poConverted: 1, rates: { normal: 5, forecast: 5 }, poAssumedLines: [ok] })
    expect(i.poLeftOut).toBe(false); expect(i.poLeftOutN).toBe(0)
  })
})

describe('chipDecision', () => {
  const base = { orderQty: 0, status: 'OK', poLeftOutDays: 0 }
  it('no order, healthy, small left-out line: no chip', () => expect(chipDecision(base)).toBe(false))
  it('order > 0: chip', () => expect(chipDecision({ ...base, orderQty: 1 })).toBe(true))
  it('Critical / Watch (and the order-driven statuses): chip', () => {
    for (const status of ['Critical', 'Watch', 'Overdue', 'Order now', 'Order soon']) expect(chipDecision({ ...base, status })).toBe(true)
    for (const status of ['OK', 'Overstock', 'Not for sale']) expect(chipDecision({ ...base, status })).toBe(false)
  })
  it('r24: no 30-day test any more - a huge left-out line on a calm SKU (no order, not Critical/Watch) does not chip', () => {
    expect(chipDecision({ ...base, poLeftOutDays: 400 })).toBe(false)
    expect(chipDecision({ ...base, poLeftOutDays: Infinity })).toBe(false)
  })
})

describe('planSku', () => {
  const sku0 = S.skus[0]
  const mk = o => planSku({ ...sku0, ...o }, defaultControls(), TODAY, S)
  it('no left-out line: no poChip, poLeftOut false', () => {
    const r = mk({ poAssumed: false, poLeftOut: false, poAssumedLines: [] })
    expect(r.poLeftOut).toBe(false); expect(r.poChip).toBe(false)
  })
  it('a left-out line on a SKU with an order gets the chip; poAssumed keeps its meaning', () => {
    const r = mk({ poAssumed: true, poLeftOut: true, poAssumedLines: [left({})] })
    expect(r.poAssumed).toBe(true); expect(r.poLeftOut).toBe(true)
    expect(r.poChip).toBe(r.orderQty > 0 || ['Critical', 'Watch', 'Overdue', 'Order now', 'Order soon'].includes(r.status))
  })
  it('r24: a huge left-out line chips only through order/Critical/Watch; a tiny one on a calm SKU does not', () => {
    const big = mk({ poAssumed: true, poLeftOut: true, poAssumedLines: [left({ cartons: 100000, pack: 100 })] })
    expect(big.poChip).toBe(big.orderQty > 0 || ['Critical', 'Watch', 'Overdue', 'Order now', 'Order soon'].includes(big.status))
    const calm = mk({ poAssumed: true, poLeftOut: true, poAssumedLines: [left({ cartons: 1, pack: 1 })], stock: 1e6, putaway: 0, backlog: 0, openPo: 0 })
    expect(calm.orderQty).toBe(0)
    if (!['Critical', 'Watch', 'Overdue', 'Order now', 'Order soon'].includes(calm.status)) expect(calm.poChip).toBe(false)
  })
})

describe('regression: ProductPanel imports ruleText (the chipped variant detail line used it without an import)', () => {
  it('the import is present', async () => {
    const fs = await import('node:fs')
    const src = fs.readFileSync(new URL('./ui/ProductPanel.jsx', import.meta.url), 'utf8')
    expect(src).toMatch(/import \{[^}]*ruleText[^}]*\} from '..\/exports\.js'/)
  })
})
