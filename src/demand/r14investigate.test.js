// @vitest-environment jsdom
// r14: "Investigate" chip: rule, generator fields, real payload, marketing-only gate, chip rendering.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { INVESTIGATE_RULE, INVESTIGATE_TEXT, investigateRule, isInvestigate, investigateChip, investigateChipFor } from './investigate.js'
import { InvestigateChip } from './ui/phoneUi.jsx'
import { trimSummary, demandAccess } from './access.js'

const row = (o = {}) => ({ sku: 'A', rates: { now: 0.5, best: 10 }, inStockDays30: 25, ...o })
describe('Investigate rule', () => {
  it('flags: in stock >= 20 of 30 days, Now < 10% of Best, Best >= 5/day', () => {
    expect(isInvestigate(row())).toBe(true)
    expect(isInvestigate(row({ inStockDays30: 19 }))).toBe(false)
    expect(isInvestigate(row({ inStockDays30: 20 }))).toBe(true)
    expect(isInvestigate(row({ rates: { now: 1, best: 10 } }))).toBe(false)       // exactly 10% is not below
    expect(isInvestigate(row({ rates: { now: 0.05, best: 0.9 } }))).toBe(false)   // Best under the floor
    expect(isInvestigate(row({ rates: { now: 0.1, best: 4.9 } }))).toBe(false)    // r17: floor is 5 units/day
    expect(isInvestigate(row({ rates: { now: 0.1, best: 5 } }))).toBe(true)
    expect(isInvestigate(row({ notForSale: true }))).toBe(false)
  })
  it('the payload flag wins over the fallback', () => {
    expect(isInvestigate(row({ investigate: false }))).toBe(false)
    expect(isInvestigate({ sku: 'B', investigate: true, rates: { best: 9 } })).toBe(true)
  })
  it('rule constants and wording', () => {
    expect(INVESTIGATE_RULE).toEqual({ window: 30, minInStock: 20, nowFrac: 0.1, minBest: 5 })
    expect(INVESTIGATE_TEXT).toBe('Selling far below usual while in stock — check listing/channel')
    expect(investigateRule(10, 0.9, 20, false)).toBe(true)
  })
  it('chip descriptor: counts, tooltip, hidden for marketing-only', () => {
    const rows = [row(), row({ sku: 'B' }), row({ sku: 'C', investigate: false })]
    const c = investigateChip(rows)
    expect(c.n).toBe(2); expect(c.text).toBe('Investigate · 2'); expect(c.title).toContain(INVESTIGATE_TEXT)
    expect(investigateChip([row()]).text).toBe('Investigate')
    expect(investigateChip(rows, false)).toBeNull(); expect(investigateChip([row({ investigate: false })])).toBeNull()
    expect(investigateChipFor(new Map([['P', row({ sku: 'P' })]]), [{ sku: 'P' }]).n).toBe(1)
  })
  it('renders the chip with the reason and no cost wording', () => {
    const html = renderToStaticMarkup(h(InvestigateChip, { chip: investigateChip([row()]) }))
    expect(html).toContain('data-testid="investigate-chip"'); expect(html).toContain(INVESTIGATE_TEXT)
    expect(html.replace(/<[^>]*>/g, '')).not.toMatch(/cost|margin|cm1|cm2/i)
    expect(INVESTIGATE_TEXT).not.toMatch(/cost|margin|cm1|cm2/i)
    expect(renderToStaticMarkup(h(InvestigateChip, { chip: null }))).toBe('')
  })
  it('payload fields reach buyers (non-admin) and the UI hides the chip for marketing-only viewers', () => {
    const S = { skus: [row({ investigate: true })], investigate: { n: 1 } }
    const buyer = trimSummary(S, demandAccess({ isAdmin: false, tabs: ['inventory:demand'] }))
    expect(buyer.skus[0].investigate).toBe(true); expect(buyer.skus[0].inStockDays30).toBe(25); expect(buyer.investigate.n).toBe(1)
    expect(demandAccess({ isAdmin: false, tabs: ['inventory:demand:marketing'] }).marketingOnly).toBe(true)
    expect(investigateChipFor(new Map(), [row()], false)).toBeNull()   // UI passes show = !access.marketingOnly
  })
})

const P = globalThis.process?.env?.DP_PAYLOAD || 'api/data/demand/summary.json.gz'
describe.skipIf(!fs.existsSync(P))('Investigate on the real payload', () => {
  const S = fs.existsSync(P) ? JSON.parse(gunzipSync(fs.readFileSync(P)).toString('utf8')) : null
  it('summary.investigate matches the per-SKU flags and the rule', () => {
    if (!S.investigate) return   // payload generated before r14
    const fl = S.skus.filter(s => s.investigate)
    expect(S.investigate.n).toBe(fl.length)   // the payload count is what the generator flagged (rule at build time)
    expect(S.investigate.rule.text).toBe(INVESTIGATE_TEXT)
    // r17: the page re-applies the live floor (Best >= 5) on top of the generator flag, so every SKU it shows meets the current rule
    const live = S.skus.filter(s => isInvestigate(s))
    for (const s of live) expect(investigateRule(s.rates.best, s.rates.now, s.inStockDays30, s.notForSale)).toBe(true)
    expect(live.length).toBeLessThanOrEqual(fl.length)
    for (const s of live) { expect(s.inStockDays30).toBeGreaterThanOrEqual(20); expect(s.rates.now).toBeLessThan(0.1 * s.rates.best); expect(s.rates.best).toBeGreaterThanOrEqual(5) }
  })
  it('BGBM 8040-SG1 is flagged, the others are not', () => {
    if (!S.investigate) return
    const g = k => S.skus.find(s => s.sku === `FR-IMP-BGBM-${k}`)
    expect(g('8040-SG1').investigate).toBe(true)
    for (const k of ['6060-SG1', '6060-WB1', '8040-WB1']) expect(g(k).investigate).toBe(false)
  })
})
