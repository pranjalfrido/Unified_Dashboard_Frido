import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  fmtCount, fmtRs, fmtRsSigned, fmtUnit, fmtSigned, phoneText, overviewHead, chipCounts, chipFilter, ruleEffect, ruleCompare, weekRows, weekTotals, accountFlags, accountRows, stdRow, alertRows, ALERT_LABEL, sureText, sureToneOf,
  pinResult, accountDelta, accountCost, awayRules, contractEnds, listTiles, monthBars, NO_FILTERS, ruleOk, KG_OPTS, rateRows,
} from './allocMobileModel.js'
import { short, rs } from './allocData.js'
import { rtoRed, pickupRed, replaceRed, sureClass, SEV, overviewAlerts } from './allocInsightRules.js'

const dir = path.resolve(globalThis.process.cwd(), 'public/alloc')
const j = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
const have = fs.existsSync(path.join(dir, 'meta.json'))
const meta = have ? j('meta.json') : null, ov = have ? j('overview.json') : null, rf = have ? j('rules_fwd.json') : null

describe('phone number format: totals in Cr / L / K, per-unit in whole rupees', () => {
  it('counts', () => {
    expect(fmtCount(220230)).toBe('2.20 L')
    expect(fmtCount(66100)).toBe('66.1 K')
    expect(fmtCount(1240)).toBe('1.2 K')
    expect(fmtCount(96)).toBe('96')
    expect(fmtCount(21500000)).toBe('2.15 Cr')
    expect(fmtCount(null)).toBe('—')
  })
  it('rupee totals', () => {
    expect(fmtRs(1240000)).toBe('₹12.4 L')
    expect(fmtRs(18600000)).toBe('₹1.86 Cr')
    expect(fmtRs(14000)).toBe('₹14 K')
    expect(fmtRs(5362)).toBe('₹5.4 K')
    expect(fmtRs(320)).toBe('₹320')
    expect(fmtRsSigned(-14000)).toBe('−₹14 K')
    expect(fmtRsSigned(10)).toBe('₹0')
  })
  it('per-unit values are whole rupees', () => {
    expect(fmtUnit(58.4)).toBe('₹58')
    expect(fmtUnit(41.6)).toBe('₹42')
    expect(fmtUnit(1234.2)).toBe('₹1,234')
  })
  it('small signed counts', () => {
    expect(fmtSigned(-96.2)).toBe('−96')
    expect(fmtSigned(-2.5)).toBe('−2.5')
    expect(fmtSigned(3)).toBe('+3')
    expect(fmtSigned(0)).toBe('0')
  })
  it('desktop sentences are reworded to the phone format, same value', () => {
    expect(phoneText(`about ${short(8101)} parcels, −${rs(145701)} a month`)).toBe('about 8.1 K parcels, −₹1.5 L a month')
  })
})

describe.runIf(have)('overview model = the desktop numbers', () => {
  it('headline, 4 tiles, mix top 4 + Others (n)', () => {
    const h = overviewHead(ov, meta)
    expect(h.raw).toBe(ov.headline.fwd_pm)
    expect(h.tiles.map(t => t.raw)).toEqual([ov.kpi.cod_rto, ov.kpi.prepaid_rto, ov.kpi.sdp_am, ov.kpi.local_share])
    expect(h.segs).toHaveLength(5)
    expect(h.segs[4].name).toMatch(/^Others \(\d+\)$/)
    expect(h.segs.reduce((t, s) => t + s.share, 0)).toBeCloseTo(ov.headline.mix.reduce((t, m) => t + m.share, 0), 5)
    expect(h.bars).toHaveLength(12)
    expect(h.bars.filter(b => b.on).map(b => b.month)).toEqual(meta.window.today)
  })
  it('week totals use the same sums as desktop, filters narrow them', () => {
    const t = weekTotals(ov, NO_FILTERS)
    const w12 = ov.lead.find(l => l.key === 'week12')
    expect(t.n).toBe(w12.rules); expect(t.rto).toBe(w12.rto_pm); expect(t.cost).toBe(w12.cost_pm)
    const wh = ov.week12[0].warehouse
    const f = weekTotals(ov, { ...NO_FILTERS, wh })
    expect(f.n).toBe(ov.week12.filter(r => r.warehouse === wh).length)
    expect(weekRows(ov, NO_FILTERS)).toHaveLength(ov.week12.length)
  })
  it('account rows: only the desktop red lines (no phone-only Good / Watch / Replace)', () => {
    const rows = accountRows(ov, NO_FILTERS)
    expect(rows).toHaveLength(ov.account_health.filter(a => a.active).length)
    expect(rows.reduce((t, r) => t + r.share, 0)).toBeCloseTo(1, 5)
    expect(accountFlags({ std: { rto_pct: { replace: 0.25 } } }).replace).toBe(0.25)
    expect(accountFlags({ std: { rto_pct: { replace: 0.12 } } }).replace).toBeNull()
    expect(accountFlags({ std: {}, COD_rto_vs_expected_pts: 0.05 }).codRed).toBe(rtoRed({ COD_rto_vs_expected_pts: 0.05 }))
  })
  it('phone and desktop flag the same accounts, same labels (desktop functions)', () => {
    for (const a of ov.account_health.filter(x => x.active)) {
      const f = accountFlags(a)
      expect(f.codRed).toBe(!!rtoRed(a))
      expect(f.pickupRed).toBe(!!pickupRed(a.Prepaid_same_day_pickup_am_pct))
      const s = a.std || {}
      expect(f.replace != null).toBe(replaceRed(s.rto_pct?.replace) || replaceRed(s.speed_p50?.replace))
      expect(accountRows(ov, NO_FILTERS).find(r => r.a === a).flags).toEqual(f)
      expect(!!stdRow(a, 'cod').flags?.replace || stdRow(a, 'cod').flags == null).toBe(replaceRed(s.rto_pct?.replace) || stdRow(a, 'cod').flags == null)
    }
    // How sure = the desktop's High / Medium / Low, tone from sureClass; alert severity = the desktop's Critical / Watch / Info
    for (const r of rf.rules) { expect(sureText(r)).toBe(r.sure); expect(sureToneOf(r.sure)).toBe({ g: 'good', m: 'neutral', n: 'neutral' }[sureClass(r.sure)]) }
    expect(ALERT_LABEL).toEqual(SEV)
    expect(ALERT_LABEL).toEqual({ r: 'Critical', w: 'Watch', n: 'Info' })
    expect(alertRows(ov, meta, rf)).toEqual(overviewAlerts(ov, meta, rf.rules))
  })
})

describe.runIf(have)('rules model', () => {
  it('High + Medium + Low always add up to All (desktop How sure); COD / Prepaid are explicit', () => {
    const rows = rf.rules.filter(r => r.list === 'a')
    const c = chipCounts(rows)
    expect(c.High + c.Medium + c.Low).toBe(c.all)
    expect(chipFilter(rows, 'High')).toHaveLength(c.High)
    expect(chipFilter(rows, 'COD').every(r => r.set_pay === 'COD')).toBe(true)
  })
  it('rule filters are the desktop predicates', () => {
    const wh = rf.rules[0].warehouse
    expect(rf.rules.filter(ruleOk({ ...NO_FILTERS, wh })).every(r => r.warehouse === wh)).toBe(true)
  })
  it('leading effect: returns, else days, else cost; compare tile never invents absolute rates', () => {
    expect(ruleEffect({ rto_pm: -96, cost_pm: -14000 })).toEqual({ text: '−96 returns', good: true })
    expect(ruleEffect({ rto_pm: -0.2, days_per_parcel: -1.1, cost_pm: 0 }).text).toBe('−1.1 days')
    expect(ruleEffect({ rto_pm: 0, days_per_parcel: 0, cost_pm: -5000 }).text).toBe('−₹5.0 K')
    const r = rf.rules.find(x => x.kind === 'zone' && x.list === 'a')
    const c = ruleCompare(r, meta)
    expect(c.today.sub).toMatch(/of these parcels today/)
    expect(c.next.sub).not.toMatch(/%\s*returns$/)
  })
  it('the four list tiles match the desktop tiles', () => {
    const t = listTiles(ov)
    expect(t.map(x => x.n)).toEqual([ov.tiles.week1.rules, ov.tiles.ready_after.rules, ov.tiles.needs_ok.rules, ov.tiles.later.rules])
  })
})

describe.runIf(have)('pincode check, cost and account helpers', () => {
  const shard = { 411001: { c: 'Pune', w: 'West', P: { n: 100, r: 2.4, oe: 1.1, far: 39, sp: 2.8, mix: [['Bluedart_b2c', 60]] }, C: { n: 50, r: 18, oe: 0.8, far: 40, sp: 3, mix: [['Bluedart_b2c', 70]] } }, few: ['411099'] }
  it('same lookup as desktop', () => {
    const r = pinResult({ shard, p: '411001', pay: 'COD', wh: 'Pune', grams: 1000, rf: { rules: [] }, meta })
    expect(r.usedPay).toBe('COD'); expect(r.x.r).toBe(18); expect(r.few).toBe(false)
    expect(pinResult({ shard, p: '411099', pay: 'COD', wh: 'Pune', grams: 1000, meta }).err).toMatch(/Too few parcels/)
    expect(pinResult({ shard, p: '999999', pay: 'COD', wh: 'Pune', grams: 1000, meta }).err).toMatch(/No forward parcels/)
    expect(KG_OPTS.map(o => o[0])).toEqual(['0.5', '1', '2', '5+'])
  })
  it('rate card rows weight the lines by parcels, like desktop', () => {
    const cost = j('cost.json')
    const rows = rateRows(cost, ov, NO_FILTERS)
    const x = rows[0]
    const lines = cost.rate_vs_invoice.filter(l => l.account_code === x.account_code)
    expect(x.n).toBe(lines.reduce((t, l) => t + l.n, 0))
    expect(accountCost(cost, x.account_code)).toBeCloseTo(x.ledger_avg, 6)
  })
  it('account change vs the previous month and the rules that move parcels away', () => {
    expect(accountDelta({ months: { '2026-11': 90, '2026-10': 100 } }, meta).delta).toBeCloseTo(-10, 6)
    expect(accountDelta({ months: { '2026-11': 90 } }, meta)).toBeNull()
    const away = awayRules(rf, 'Bluedart_b2c')
    expect(away.every(r => r.from_account === 'Bluedart_b2c' && r.new_account !== 'Bluedart_b2c')).toBe(true)
    expect(contractEnds({ end: '2027-03-31' })).toBe('ends 31 Mar 2027')
    expect(contractEnds({ end: '2027-03' })).toBe('ends Mar 2027')
    expect(contractEnds({ end: null })).toBe('open-ended')
    expect(monthBars([{ month: '2026-12', n: 1 }, { month: '2026-11', n: 2 }], meta)).toHaveLength(1)
  })
})
