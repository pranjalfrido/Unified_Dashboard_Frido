// r9 data logic: slow / dead rule, one run-out calculation, last GRN, open PO lines (same definition as Inventory > POs).
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { classifySlowDead, incomingPoLines, splitPoLines } from '../../scripts/demandPure.mjs'
import { incomingUnit, buildIncomingPayload } from '../../api/_inward_core.js'
import { runOutDays, planAll, defaultControls } from './plan.js'
import { rollupProducts, productRunOut, productLastGrn, productStatusLine, topCritical } from './product.js'
import { slowDeadRollup } from './slowdead.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

describe('slow / dead rule', () => {
  const base = { stock: 100, subStock: 1000, subAvg30: 2, sku30: 1, subCategory: 'Shoe', lastSaleDays: 1 }
  it('a SKU that sold in the last 90 days is never Dead, however high its cover (Aqua Barefoot Shoe case)', () => {
    expect(classifySlowDead({ ...base, subAvg30: 0.1, sku30: 0.05, lastSaleDays: 0 })).toBe('Slow')
    expect(classifySlowDead({ ...base, lastSaleDays: 90 })).toBe('Slow')
  })
  it('Dead = stock and no sale in 90 days (or never sold)', () => {
    expect(classifySlowDead({ ...base, lastSaleDays: 91 })).toBe('Dead')
    expect(classifySlowDead({ ...base, lastSaleDays: null })).toBe('Dead')
    expect(classifySlowDead({ ...base, lastSaleDays: 400, subStock: 10 })).toBe('Dead')
    expect(classifySlowDead({ ...base, stock: 0, lastSaleDays: 400 })).toBeNull()
  })
  it('a new launch with a sale older than 90 days gets grace; never-sold is Dead', () => {
    expect(classifySlowDead({ ...base, lastSaleDays: 120, isNew: true })).not.toBe('Dead')
    expect(classifySlowDead({ ...base, lastSaleDays: null, isNew: true })).toBe('Dead')
  })
  it('Slow needs sub-category stock > 50, sub-category and own cover > 45 d; spare parts excluded', () => {
    expect(classifySlowDead({ ...base, subStock: 40 })).toBeNull()
    expect(classifySlowDead({ ...base, sku30: 10 })).toBeNull()                 // own cover 10 d
    expect(classifySlowDead({ ...base, subAvg30: 100 })).toBeNull()             // sub-category cover 10 d
    expect(classifySlowDead({ ...base, subCategory: 'SparePart X' })).toBeNull()
  })
  it('product row: Dead only when all listed variants are Dead and nothing in the product sold in 90 d; cover and last sale from the same variants', () => {
    const mk = (sku, o) => ({ sku, product: 'C::P', subCategory: 'P', category: 'C', stock: 10, rate30: 0, lastSale: null, lastSaleDays: null, ...o })
    const mixed = slowDeadRollup([mk('a', { slowDead: 'Dead' }), mk('b', { slowDead: 'Slow', rate30: 1, lastSale: '2026-12-28', lastSaleDays: 1 }), mk('c', { stock: 0, lastSale: '2026-12-29', lastSaleDays: 0 })]).products[0]
    expect(mixed.kind).toBe('Slow'); expect(mixed.lastSale).toBe('2026-12-29'); expect(mixed.coverDays).toBe(20)
    const dead = slowDeadRollup([mk('a', { slowDead: 'Dead', lastSale: '2026-01-01', lastSaleDays: 363 }), mk('b', { slowDead: 'Dead' })]).products[0]
    expect(dead.kind).toBe('Dead'); expect(dead.coverDays).toBeNull()
    // an unlisted variant that sold yesterday stops the product being Dead
    const sold = slowDeadRollup([mk('a', { slowDead: 'Dead' }), mk('z', { stock: 0, lastSale: '2026-12-30', lastSaleDays: 1 })]).products[0]
    expect(sold.kind).toBe('Slow')
  })
  it('generator uses classifySlowDead and no cover-based Dead', () => {
    const src = fs.readFileSync('scripts/generate-demand-plan.mjs', 'utf8')
    expect(src).toMatch(/classifySlowDead\(/); expect(src).not.toMatch(/DEAD_DOI/)
  })
})

describe('one run-out calculation', () => {
  it('runOutDays = max(0, stock + putaway - backlog) / rate', () => {
    expect(runOutDays(113, 0, 0, 10.1)).toBeCloseTo(11.19, 1)
    expect(runOutDays(10, 5, 30, 5)).toBe(0); expect(runOutDays(10, 0, 0, 0)).toBe(Infinity)
  })
  const plan = planAll(S, defaultControls(S), TODAY)
  const prods = rollupProducts(plan, S)
  it('every SKU row: Cover, run-out date and gap use the same days', () => {
    for (const r of plan.rows) {
      if (r.notForSale || !(r.rate > 0)) continue
      expect(r.coverDays).toBeCloseTo(r.daysToStockout, 9)
      expect(r.runsOutDate).toBe(new Date(Date.parse(TODAY) + Math.floor(r.daysToStockout) * 864e5).toISOString().slice(0, 10))
    }
  })
  it('product run-out pools the variants (out-of-stock variants add demand but no stock) and feeds status line, Cover and Critical tab', () => {
    const rows = [{ rate: 5, stock: 30, putaway: 0, backlog: 0 }, { rate: 5, stock: 0, putaway: 0, backlog: 10 }, { rate: 0, stock: 500, putaway: 0, backlog: 0 }]
    const ro = productRunOut(rows, '2026-12-31')
    expect(ro.coverDays).toBe(3); expect(ro.runsOutDate).toBe('2027-01-03')
    for (const p of prods) {
      const st = productStatusLine(p, TODAY, x => x)
      const ro2 = productRunOut(p.rows, plan.today)
      expect(p.coverDays).toBe(ro2.coverDays); expect(p.runsOutDate).toBe(ro2.runsOutDate)
      if (!p.effectivelyOos && p.stock > 0 && p.runsOutDate) expect(st.parts[0]).toBe(`Runs out ${p.runsOutDate}.`)
    }
    for (const t of topCritical(prods, 50)) { const p = prods.find(x => x.key === t.key); expect(t.runsOutDate).toBe(p.runsOutDate ?? t.runsOutDate); expect(t.coverDays).toBe(p.coverDays ?? t.coverDays) }
  })
})

describe('last GRN = sum of the receipts of the latest GRN date', () => {
  it('product: sums SKUs on the latest date only', () => {
    expect(productLastGrn([{ lastGrn: '2026-05-09', lastGrnQty: 10 }, { lastGrn: '2026-05-09', lastGrnQty: 5 }, { lastGrn: '2026-05-06', lastGrnQty: 2 }, { lastGrn: null }])).toEqual({ date: '2026-05-09', qty: 15 })
    expect(productLastGrn([])).toBeNull()
  })
  it('generator reads the Inward table with the Inward filters and sums per SKU and date', () => {
    const src = fs.readFileSync('scripts/generate-demand-plan.mjs', 'utf8')
    const sql = src.slice(src.indexOf('const SQL_GRN'), src.indexOf('const SQL_PO'))
    expect(sql).toMatch(/unicommerce_grn_refined/); expect(sql).toMatch(/SUM\(IFNULL\(qty, 0\)\) qty FROM g/); expect(sql).toMatch(/GROUP BY k, grn_date/)
    for (const f of [/PKG/, /Vadgaon_Traceability/, /WRONG/, /Internal/, /RAW/]) expect(sql).toMatch(f)
  })
})

describe('open PO lines = Inventory > POs', () => {
  const row = (o = {}) => ({ po: 'POAM2627/000390', s: 'FR-X-1', ct: false, op: 560, oc_pcs: null, r: 0, eta: '2027-01-31', rd: '2026-11-01', v: 'V', ...o })
  it('copies of one order are one line (the API groups them); a repeated PO + SKU row keeps the latest', () => {
    const r = incomingPoLines([row({ rd: '2026-10-01', eta: '2026-12-01' }), row({ rd: '2026-11-01', eta: '2027-01-31' })])
    expect(r.lines).toHaveLength(1); expect(r.deduped).toBe(1); expect(r.lines[0]).toMatchObject({ qty: 560, eta: '2027-01-31' })
  })
  it('pending = ordered - received (floored at 0); received in full is not open', () => {
    expect(incomingPoLines([row({ r: 200 })]).lines[0].qty).toBe(360)
    expect(incomingPoLines([row({ r: 560 })]).lines).toHaveLength(0)
    expect(incomingPoLines([row({ r: 900 })]).lines).toHaveLength(0)
  })
  it('carton SKU with unclear units has no quantity; a confirmed one counts', () => {
    expect(incomingPoLines([row({ ct: true, op: 100, oc_pcs: 400 })])).toMatchObject({ lines: [], unclear: 1 })
    expect(incomingPoLines([row({ ct: true, op: 400, oc_pcs: 400 })]).lines[0].qty).toBe(400)
  })
  it('same numbers as the POs page builder (buildIncomingPayload) on the same rows', () => {
    const rows = [row(), row({ po: 'P2', s: 'FR-Y', op: 100, r: 30 }), row({ po: 'P3', s: 'FR-Z', ct: true, op: 10, oc_pcs: 400 }), row({ po: 'P4', s: 'FR-W', r: 600 })]
    const page = buildIncomingPayload({ rows: rows.map(r => ({ ...r, n: 'n', c: 'c', sc: 's', t: 'Domestic', f: 'F', gn: 1, cp: 1, oc: 1 })), asOf: null, today: '2026-12-31' })
    const pageTotal = page.lines.reduce((a, l) => a + (l[page.lineCols.indexOf('pending')] || 0), 0)
    expect(incomingPoLines(rows).lines.reduce((a, l) => a + l.qty, 0)).toBe(pageTotal)
    expect(incomingUnit(rows[2])).toBe('unclear')
  })
  it('suspect placeholder lines are still split out afterwards', () => {
    const { lines } = incomingPoLines([row({ op: 99999 }), row({ po: 'P2', op: 100 })])
    const sp = splitPoLines(lines, 50)
    expect(sp.openPo).toBe(100); expect(sp.openPoRaw).toBe(100 + 99999)
  })
  it('generator runs the POs page query', () => {
    const src = fs.readFileSync('scripts/generate-demand-plan.mjs', 'utf8')
    expect(src).toMatch(/\]\.reduce\(\(q, \[a, b\]\) => sqlSwap\(q, a, b\), INCOMING_SQL\)/)   // r11: the POs page query + AMENDED / CREATED variants; expect(src).toMatch(/incomingPoLines\(poLines/)
  })
})
