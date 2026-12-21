import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { makeDedupe as intelDedupe, INTEL_RULES } from './customerInsightRules.js'
import { makeDedupe as supDedupe, SUPPORT_INSIGHT_RULES } from './supportInsightRules.js'
import { insightsFor } from './intel/intelInsights.js'
import { dayStatus, prevPeriod, cohortModel } from './intel/intelModel.js'
import { cohortM1Ended } from './customerRules.js'
import { pickView, viewKey } from '../apiViews.js'
import { intelStatusText } from './frame/CustomerFrameV2.jsx'
import { supportStands, supportExtras, evenLines } from './support/supportInsights.js'

// Frozen copy of the prebuilt file (public/customer-data.json is rebuilt hourly and moves on) carrying the 1-11 Dec 2026 view the page opens on.
const file = JSON.parse(readFileSync(new URL('./fixtures/customer-data-2026-12-12.json', import.meta.url), 'utf8'))
const data = file.views['{"end":"2026-12-11","start":"2026-12-01"}']
const ctxFor = today => {
  const start = '2026-12-01', end = '2026-12-11'
  return { data, k: data.kpis, p: data.prevKpis, start, end, prev: prevPeriod(start, end), partial: dayStatus(data, end, today), payback: 9.2, paybackLabel: '35% margin' }
}
const TABS = ['overview', 'trends', 'cohort', 'purchase', 'rfm', 'spend']

describe('Customer header time', () => {
  const body = { start: '2026-12-01', end: '2026-12-11' }
  it('file path: the answer carries the file asOf and the header says "refreshed"', () => {
    const hit = pickView(file, body, new Date(file.asOf).getTime() + 60 * 60 * 1000)
    expect(hit.asOf).toBe(file.asOf) // 2026-12-12T05:22:08Z
    expect(intelStatusText('2026-12-11', hit.asOf, true)).toBe('Orders to 11 Dec · refreshed 10:52 am')
  })
  it('live path: no file hit (other range or file over 3 h old) -> the header says "loaded"', () => {
    expect(pickView(file, { start: '2026-10-01', end: '2026-10-05' }, new Date(file.asOf).getTime())).toBeNull()
    expect(pickView(file, body, new Date(file.asOf).getTime() + 4 * 60 * 60 * 1000)).toBeNull()
    expect(viewKey(body)).toBe(viewKey({ end: '2026-12-11', start: '2026-12-01' }))
    expect(intelStatusText('2026-12-11', new Date('2026-12-12T06:30:00Z').getTime(), false)).toBe('Orders to 11 Dec · loaded 12:00 pm')
  })
  it('no time yet: only the date', () => { expect(intelStatusText('2026-12-11', null)).toBe('Orders to 11 Dec') })
})

describe('customer intelligence insights', () => {
  it('every tab yields at most the line cap, with no ISO dates or month codes', () => {
    for (const t of TABS) {
      const lines = insightsFor(t, ctxFor('2026-12-12'))
      expect(lines.length).toBeLessThanOrEqual(INTEL_RULES.maxLines)
      for (const l of lines) {
        expect(l.text).not.toMatch(/\b20\d\d-\d\d(-\d\d)?\b/)
      }
    }
  })
  it('incomplete-day guard: an end date equal to today is named in one line and left out', () => {
    expect([...dayStatus(data, '2026-12-11', '2026-12-12')]).toEqual([])
    expect([...dayStatus(data, '2026-12-11', '2026-12-11')]).toEqual(['2026-12-11'])
    const lines = insightsFor('overview', ctxFor('2026-12-11'))
    expect(lines.some(l => /11 Dec is still loading/.test(l.text))).toBe(true)
    expect(insightsFor('overview', ctxFor('2026-12-12')).some(l => /still loading/.test(l.text))).toBe(false)
  })
  it('incomplete-cohort guard: the Nov 2026 cohort is named and never called the latest complete one', () => {
    const lines = insightsFor('cohort', ctxFor('2026-12-12'))
    expect(lines.some(l => /Nov 2026 cohort has not finished its first month/.test(l.text))).toBe(true)
    expect(lines.some(l => /latest complete cohort, Nov/i.test(l.text))).toBe(false)
  })
  it('cohort completeness: a cohort is complete when its M1 month has ended on or before the end date', () => {
    expect(cohortM1Ended('2026-10', '2026-11-30')).toBe(true) // Nov ended 30 Nov
    expect(cohortM1Ended('2026-10', '2026-11-29')).toBe(false)
    expect(cohortM1Ended('2026-11', '2026-11-30')).toBe(false) // Dec still to come
    expect(cohortM1Ended('2026-11', '2026-12-14')).toBe(false) // Dec still running
    expect(cohortM1Ended('2026-10', '2026-12-14')).toBe(true)
    const nov = file.views['{"end":"2026-11-30","start":"2026-11-01"}']
    const ctxNov = { data: nov, k: nov.kpis, p: nov.prevKpis, start: '2026-11-01', end: '2026-11-30', prev: prevPeriod('2026-11-01', '2026-11-30'), partial: dayStatus(nov, '2026-11-30', '2026-12-12'), payback: 9.6, paybackLabel: '35% margin' }
    const a = insightsFor('cohort', ctxNov)
    expect(a.some(l => /latest complete cohort, \*\*Oct 2026\*\*/.test(l.text))).toBe(true)
    expect(a.some(l => /Nov 2026 cohort has not finished/.test(l.text))).toBe(true)
    const q = cohortModel(nov.cohort, 'customer', '2026-11-30').quality
    expect(q.filter(x => !x.complete).map(x => x.cohort)).toEqual(['2026-11'])
    expect(q.find(x => x.cohort === '2026-10').complete).toBe(true)
    const b = insightsFor('cohort', ctxFor('2026-12-12')) // end 11 Dec... and the 14 Dec case below
    expect(b.some(l => /latest complete cohort, \*\*Oct 2026\*\*/.test(l.text))).toBe(true)
    const q14 = cohortModel(data.cohort, 'customer', '2026-12-14').quality
    expect(q14.filter(x => !x.complete).map(x => x.cohort)).toEqual(['2026-11'])
    expect(q14.filter(x => x.complete).at(-1).cohort).toBe('2026-10')
  })
  it('ratio insights are skipped on a base under 100', () => {
    const tiny = { ...ctxFor('2026-12-12'), data: { ...data, discountDist: (data.discountDist || []).map(r => ({ ...r, totalOrders: 3 })), categoryDiscountAnalysis: [], rfm: (data.rfm || []).map(r => ({ ...r, customers: 2, totalRevenue: 10 })) } }
    expect(insightsFor('spend', tiny).filter(l => !/still loading/.test(l.text))).toEqual([])
    expect(insightsFor('rfm', tiny)).toEqual([])
  })
  it('dedupe drops the same wording and the same fact, keeps the first', () => {
    const dd = intelDedupe()
    expect(dd([{ text: 'A is big.', key: 'a' }, { text: 'B', key: 'k' }])).toHaveLength(2)
    expect(dd([{ text: 'a  is big.', key: 'z' }, { text: 'B again', key: 'k' }, { text: 'C' }])).toEqual([{ text: 'C' }])
  })
})

// A tiny Support model: t(channel) returns the channel's row.
const period = (key, interactions, orders) => ({ key, orders: { orders }, t: () => ({ interactions, afrt_n: 0 }) })
describe('customer support insights', () => {
  it('Support before 11:00 IST: the partial-day line leads', () => {
    const model = [period('2026-12-04', 3000, 8000), period('2026-12-11', 2600, 4800)]
    const lines = supportStands({ data: {}, model, back: 1, grain: 'day', dayLoading: true })
    expect(lines[0].text).toMatch(/partial until the 11:00 IST rebuild/)
    expect(lines.find(l => /Contacts per order/.test(l.text))?.text).toMatch(/partial day/)
  })
  it('no ratio insight on a base under 100', () => {
    const model = [period('2026-12-04', 40, 90), period('2026-12-11', 80, 60)]
    const lines = supportStands({ data: {}, model, back: 1, grain: 'day', dayLoading: false })
    expect(lines.some(l => /Contacts per order|Interactions (rose|fell)/.test(l.text))).toBe(false)
  })
  it('a change above the cap becomes a data check and never quotes the number', () => {
    const model = [period('2026-12-04', 200, 5000), period('2026-12-11', 5000, 5000)]
    const lines = supportStands({ data: {}, model, back: 1, grain: 'day', dayLoading: false })
    const chk = lines.find(l => /Data check/.test(l.text))
    expect(chk).toBeTruthy()
    expect(chk.text).not.toMatch(/\d{4}%/)
    expect(chk.text).toContain(`${SUPPORT_INSIGHT_RULES.maxPct}%`)
  })
  it('chat first reply: target from the config, 40 s only as the SLA share', () => {
    const chat = { interactions: 1000, afrt_n: 300, afrt_sum: 300 * 2568, sla_40s: 4 }
    const mk = (key, orders) => ({ key, orders: { orders }, t: ch => (ch === 'Chat' ? chat : { interactions: 1000, afrt_n: 0 }) })
    const lines = supportStands({ data: {}, model: [mk('2026-12-04', 5000), mk('2026-12-11', 5000)], back: 1, grain: 'day', dayLoading: false })
    const l = lines.find(x => /^Chat agent first reply/.test(x.text))
    expect(l.text).toMatch(/takes \*\*42\.8m\*\* against a 15 min target; only \*\*1\.3%\*\* of chats are answered within 40 s\./)
  })
  it('dedupe drops a repeated topic', () => {
    const dd = supDedupe()
    expect(dd([{ text: 'x', topic: 't' }])).toHaveLength(1)
    expect(dd([{ text: 'y', topic: 't' }, { text: 'z' }])).toEqual([{ text: 'z' }])
  })
})

describe('What stands out: always an even number of points', () => {
  it('every Intelligence tab, on the frozen 1-11 Dec view, shows 2, 4 or 6 points', () => {
    for (const today of ['2026-12-12', '2026-12-30']) for (const t of TABS) {
      const n = insightsFor(t, ctxFor(today)).length
      expect(n % 2, `${t} ${today}: ${n}`).toBe(0)
      expect(n).toBeLessThanOrEqual(INTEL_RULES.maxLines)
    }
  })
  it('an odd tab gets the next-best point and never repeats a line already shown', () => {
    const ids = insightsFor('trends', ctxFor('2026-12-12')).map(l => l.id)
    expect(ids).toEqual(['payback', 'cac'])
    const ov = insightsFor('overview', ctxFor('2026-12-12')).map(l => l.id)
    expect(ov).toEqual(['sales', 'conc', 'ltv', 'newcust'])
    expect(new Set(ov).size).toBe(ov.length)
  })
  it('Support: odd count adds the next-best point from the same data; even stays untouched; capped at the (even) max', () => {
    const lines = [{ text: 'a', topic: 'a' }, { text: 'b', topic: 'b' }, { text: 'c', topic: 'c' }]
    expect(evenLines(lines, () => [{ text: 'd' }])).toHaveLength(4)
    expect(evenLines(lines.slice(0, 2), () => { throw new Error('not called') })).toHaveLength(2)
    expect(evenLines(lines, () => [])).toHaveLength(3) // nothing left to add: never drops one
    expect(SUPPORT_INSIGHT_RULES.maxLines % 2).toBe(0)
    expect(INTEL_RULES.maxLines % 2).toBe(0)
  })
  it('Support extras: escalation level, FCR level, calls and volume from the loaded model; none under the base', () => {
    const row = { interactions: 1000, tasks: 300, escalations: 20, afrt_n: 0 }
    const mk = (key, i) => ({ key, orders: { orders: 5000 }, calls: { answered_calls: 180, total_calls: 200 }, t: () => ({ ...row, interactions: i }) })
    const ex = supportExtras({ data: {}, model: [mk('2026-12-04', 900), mk('2026-12-11', 1000)], back: 1, grain: 'day', dayLoading: false })
    expect(ex.map(l => l.text).join(' | ')).toMatch(/Interactions rose.*\| Escalation rate is \*\*2\.0%\*\*.*\| First-contact resolution is \*\*70\.0%\*\*.*\| \*\*90\.0%\*\* of inbound calls/)
    const small = supportExtras({ data: {}, model: [mk('2026-12-04', 50), mk('2026-12-11', 60)], back: 1, grain: 'day', dayLoading: false })
    expect(small.some(l => /Escalation rate|First-contact/.test(l.text))).toBe(false)
  })
  it('Support stands: dedupe happens before the cap, so the page count is the shown count', () => {
    const chat = { interactions: 1000, afrt_n: 300, afrt_sum: 300 * 2568, sla_40s: 4 }
    const social = { interactions: 500, afrt_n: 200, afrt_sum: 200 * 2400, sla_40s: 0 }
    const mk = (key, orders) => ({ key, orders: { orders }, t: ch => (ch === 'Chat' ? chat : ch === 'Social media' ? social : { interactions: 1000, afrt_n: 0 }) })
    const lines = supportStands({ data: {}, model: [mk('2026-12-04', 5000), mk('2026-12-11', 5000)], back: 1, grain: 'day', dayLoading: false })
    expect(lines.length % 2).toBe(0)
    expect(lines.filter(l => l.topic === 'frt')).toHaveLength(1)
  })
})
