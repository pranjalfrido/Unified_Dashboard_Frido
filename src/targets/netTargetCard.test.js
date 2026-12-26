import { describe, it, expect } from 'vitest'
import { buildCardView } from './cardView.js'
import { cardModel, groupDaily } from './targetModel.js'
import { targetAccess } from './targetAccess.js'

const targets = { months: { '2027-01': 3100, '2027-02': 2800 } }
const fmt = v => `R${Math.round(v)}`
const days = (from, n, perDay) => Array.from({ length: n }, (_, i) => ({ date: `2027-01-${String(from + i).padStart(2, '0')}`, Amazon: perDay.a, Shopify: perDay.s }))
const chMap = { Amazon: { rev: 100, netRev: 80 }, Shopify: { rev: 100, netRev: 100 } }
// 31 days of Jan: Amazon gross 50/day (net 40), Shopify gross 30/day (net 30) → net 70/day
const dailyArr = days(1, 31, { a: 50, s: 30 })
const rows = dailyArr.map(d => ({ date: d.date, revenue: d.Amazon + d.Shopify, netRevenue: d.Amazon * 0.8 + d.Shopify }))
const shares = { amazon: 0.5, offline: 0, d2c: 0.5, marketplace: 0, quick: 0, ebo: 0 }
const admin = targetAccess({ isAdmin: true })
const amazonOnly = targetAccess({ tabs: ['overview', 'overview:sales', 'overview:targets', 'sales:amazon'] })
const noTargets = targetAccess({ tabs: ['overview', 'overview:sales', 'sales:all'] })
const mk = (start, end, today) => {
  const r = rows.filter(x => x.date <= end)
  const net = r.filter(x => x.date >= start && x.date < today).reduce((s, x) => s + x.netRevenue, 0)
  const gross = r.filter(x => x.date >= start && x.date < today).reduce((s, x) => s + x.revenue, 0)
  const model = cardModel({ start, end, today, targets, rows: r, netTotal: net, grossTotal: gross })
  const groupRows = groupDaily(dailyArr.filter(d => d.date <= end), chMap)
  return { model, groupRows }
}
const view = (start, end, today, access = admin, sh = shares) => {
  const { model, groupRows } = mk(start, end, today)
  return buildCardView({ model, fmt, today, groupRows, shares: sh, targets, visible: access.groupSet, grossLast: 5000, grossLastShort: 'Dec', nextTarget: 2800, start, end })
}

describe('net target card', () => {
  it('A: month to date', () => {
    const v = view('2027-01-01', '2027-01-13', '2027-01-14')
    expect(v.state).toBe('A'); expect(v.title).toBe('January net target'); expect(v.link).toBe('Target plan →')
    expect(v.big).toBe('R2170'); expect(v.tag).toEqual({ text: '70% of R3100', tone: 'red' })
    expect(v.progress).toBe('R910 so far · 13 of 31 days')
    expect(v.rows.map(r => r.label)).toEqual(['Gap to target', 'Needed / day · now', 'Biggest channel gap', 'Gross pace'])
    expect(v.rows[0].value).toBe('R930'); expect(v.rows[1].value).toBe('R122 · R70')
    expect(v.rows[2].value).toMatch(/^(Amazon|D2C) −R/)
    expect(v.rows[3]).toMatchObject({ value: 'R2480', faint: ' (Dec R5000)' })
  })
  it('B: closed month', () => {
    const v = view('2027-01-01', '2027-01-31', '2027-02-10')
    expect(v.title).toBe('January result'); expect(v.link).toBe('Month review →')
    expect(v.big).toBe('R2170'); expect(v.sub).toBe('net revenue · missed by R930')
    expect(v.rows.map(r => r.label)).toEqual(['Best vs target', 'Worst vs target', 'Net / gross', 'February needs'])
    expect(v.rows[3].value).toBe('R100 / day')
    expect(v.rows[0].value).toBe('Amazon 80%'); expect(v.rows[1].value).toBe('D2C 60%')
  })
  it('C: part of a month', () => {
    const v = view('2027-01-05', '2027-01-20', '2027-02-10')
    expect(v.title).toBe('Net vs target · 5–20 Jan'); expect(v.link).toBe('Target plan →')
    expect(v.sub).toBe('target for these 16 days R1600'); expect(v.big).toBe('R1120')
    expect(v.rows.map(r => r.label)).toEqual(['Short by', 'Biggest gap']); expect(v.rows[0].value).toBe('R480')
    expect(v.foot).toMatch(/spread evenly/)
  })
  it('D: no target / no model → no card; no complete day → none', () => {
    expect(mk('2026-12-01', '2026-12-13', '2026-12-14').model).toBeNull()
    expect(buildCardView({ model: null, fmt })).toBeNull()
    expect(mk('2027-01-14', '2027-01-14', '2027-01-14').model).toBeNull()
  })
  it('no access: the hook is off for people without the card flag (card false) so D stays', () => {
    expect(noTargets.card).toBe(false); expect(admin.card).toBe(true); expect(amazonOnly.card).toBe(true)
  })
  it('channel rows wait for the 90-day share', () => {
    const v = view('2027-01-01', '2027-01-13', '2027-01-14', admin, null)
    expect(v.rows[2].value).toBe('—')
  })
  it('Amazon-only user: biggest gap is Amazon or nothing', () => {
    const a = view('2027-01-01', '2027-01-13', '2027-01-14', amazonOnly)
    expect(a.rows[2].value).toMatch(/^Amazon −R/)
    const none = view('2027-01-01', '2027-01-13', '2027-01-14', amazonOnly, { ...shares, amazon: 0, d2c: 1 })
    expect(none.rows[2].value).toBe('None behind')
    const b = view('2027-01-01', '2027-01-31', '2027-02-10', amazonOnly)
    expect(b.rows[0].value).toMatch(/^Amazon /); expect(b.rows[1].value).toMatch(/^Amazon /)
    const noGroup = view('2027-01-01', '2027-01-13', '2027-01-14', targetAccess({ tabs: ['overview', 'overview:sales', 'overview:targets'] }))
    expect(noGroup.rows.map(r => r.label)).not.toContain('Biggest channel gap')
  })
})
