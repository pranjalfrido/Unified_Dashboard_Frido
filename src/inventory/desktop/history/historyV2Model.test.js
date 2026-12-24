import { describe, it, expect } from 'vitest'
import { splitMovers, summaryLines, productAgg, noRtdDays, stockAddedDates, searchGroups, dateRows } from './historyV2Model.js'
import { HISTORY_RULES as R } from '../../inventoryInsightRules.js'

const mv = (name, open, close) => ({ key: name, name, sub: 'C', cat: 'C', open, close, change: close - open, pct: { text: '', v: open ? ((close - open) / open) * 100 : Infinity }, spark: [open, close] })
const cards = (o, c, went = 5) => ({ open: { total: o, date: '2026-11-17' }, close: { total: c, date: '2026-12-16' }, change: c - o, wentOos: went })

describe('history card rules', () => {
  it('splitMovers returns the five biggest risers and fallers', () => {
    const rows = Array.from({ length: 8 }, (_, i) => mv('u' + i, 100, 200 + i * 10)).concat(Array.from({ length: 8 }, (_, i) => mv('d' + i, 500, 400 - i * 10)))
    const { up, down } = splitMovers(rows)
    expect(up).toHaveLength(5); expect(down).toHaveLength(5)
    expect(up[0].name).toBe('u7'); expect(down[0].name).toBe('d7')
  })
  it('gives an even number of summary lines (two, or none)', () => {
    const rows = [mv('Socks', 0, 54000), mv('Slippers', 90000, 75000), mv('Eye Mask', 15000, 2500)]
    const lines = summaryLines(cards(973000, 991000), rows, 30)
    expect(lines.length % 2).toBe(0); expect(lines).toHaveLength(2)
    expect(lines[0].text).toMatch(/rose \*\*1\.8%\*\* in 30 days/)
    expect(lines[0].text).toMatch(/new, \+54\.0K/)
  })
  it('hides the lines on a base under the minimum and never quotes more than the cap', () => {
    expect(summaryLines(cards(R.minUnits - 1, 500), [mv('A', 10, 5000)], 30)).toEqual([])
    const l = summaryLines(cards(1000, 9000), [mv('A', 100, 9000)], 30)
    expect(l.every(x => !/\d{3,}%/.test(x.text))).toBe(true) // +800% is not quoted
  })
  it('product aggregates: opening/closing, no-RTD days and stock-added dates from the per-facility parts', () => {
    const d = (date, a, b) => ({ date, isToday: false, closedEarly: false, cutoff: null, hasData: true, cells: [], parts: [{ rtd: a, raw: 100, rb: 0, t: a + 100 }, { rtd: b, raw: 0, rb: 0, t: b }] })
    const hist = { facilities: ['A', 'B'], days: [d('2026-12-01', 0, 0), d('2026-12-02', 500, 50), { date: '2026-12-03', hasData: false, parts: null }, d('2026-12-04', 520, 50)] }
    const all = productAgg(hist)
    expect(all.open.total).toBe(100); expect(all.close.total).toBe(670); expect(all.change).toBe(570)
    expect(productAgg(hist, 1).close.total).toBe(50)
    const nr = noRtdDays(hist)
    expect(nr.company).toBe(1); expect(nr.perFac[0].n).toBe(1)
    expect(stockAddedDates(all.days).map(x => x.date)).toEqual(['2026-12-02'])
  })
  it('find box answers from 2 letters, grouped Sub-categories / SKUs', () => {
    const index = { list: [{ ms: 'FR-OPPC-L1', sub: 'Orthotics Posture Corrector Pro', cat: 'Orthotics' }, { ms: 'XX-1', sub: 'Other', cat: 'Misc' }], subCount: new Map([['Orthotics|Orthotics Posture Corrector Pro', 1], ['Misc|Other', 1]]) }
    expect(searchGroups(index, null, 'p')).toEqual([])
    const g = searchGroups(index, null, 'posture')
    expect(g.map(x => x.title)).toEqual(['Sub-categories', 'SKUs'])
    expect(g[1].items[0].ms).toBe('FR-OPPC-L1')
  })
  it('stock on a date: groups by sub-category, SKU or warehouse; change = today − that day', () => {
    const resp = { dates: ['2026-12-01', '2026-12-16'], facilities: ['Pune', 'Delhi'], skus: [['S1', 'C', 'Sub1'], ['S2', 'C', 'Sub1']], rows: [[0, 0, 0, 10, 0, 0], [0, 0, 1, 5, 0, 0], [0, 1, 0, 20, 0, 0], [1, 0, 0, 40, 0, 0], [1, 1, 1, 4, 0, 0]] }
    const sub = dateRows(resp, '2026-12-01', '2026-12-16', 'sub')
    expect(sub).toHaveLength(1); expect(sub[0].on).toBe(35); expect(sub[0].today).toBe(44); expect(sub[0].change).toBe(9)
    const sku = dateRows(resp, '2026-12-01', '2026-12-16', 'sku')
    expect(sku.find(x => x.name === 'S1').on).toBe(15)
    const wh = dateRows(resp, '2026-12-01', '2026-12-16', 'wh')
    expect(wh.map(x => x.name).sort()).toEqual(['Delhi', 'Pune']); expect(wh.find(x => x.name === 'Pune').on).toBe(30)
  })
})
