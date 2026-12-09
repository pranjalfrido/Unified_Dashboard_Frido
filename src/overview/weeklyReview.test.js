import { describe, it, expect } from 'vitest'
import { reviewWeek, maturedWeek, isoWeek, paceCalc, statusVs, weightedCm2, mondayOf, todayIST, rangeLabel, buildDaily, weekFigures, availableWeeks, weekOf, addDays } from './weeklyReviewLib.js'

describe('week calculation', () => {
  it('review week on Wed 9 Dec 2026 is W49, 30 Nov - 6 Dec', () => {
    const w = reviewWeek('2026-12-09')
    expect(w.monday).toBe('2026-11-30'); expect(w.sunday).toBe('2026-12-06'); expect(w.week).toBe(49)
    expect(w.days).toHaveLength(7)
  })
  it('on a Monday the review week is the one that just ended', () => {
    expect(reviewWeek('2026-12-07').monday).toBe('2026-11-30')
    expect(reviewWeek('2026-12-06').monday).toBe('2026-11-23') // Sunday: week not over until it ends
  })
  it('matured week on 9 Dec is W47', () => {
    const m = maturedWeek('2026-12-09')
    expect(m.week).toBe(47); expect(m.monday).toBe('2026-11-16'); expect(m.sunday).toBe('2026-11-22')
  })
  it('matured week moves on exactly 15 days after a Sunday', () => {
    expect(maturedWeek('2026-12-13').week).toBe(47) // Sunday 29 Nov is only 14 days back
    expect(maturedWeek('2026-12-14').week).toBe(48) // 15 days back
  })
  it('ISO weeks, year boundary and IST date', () => {
    expect(isoWeek('2026-12-28')).toBe(53)
    expect(isoWeek('2027-01-04')).toBe(1)
    expect(mondayOf('2026-12-06')).toBe('2026-11-30')
    expect(todayIST(new Date('2026-12-08T20:00:00Z'))).toBe('2026-12-09')
    expect(rangeLabel('2026-11-30', '2026-12-06')).toBe('30 Nov–6 Dec 2026')
  })
})

describe('pace and need per day', () => {
  it('matches the mockup arithmetic', () => {
    const p = paceCalc(134200000, 7, 31, 620000000)
    expect(p.pace).toBeCloseTo(134200000 / 7 * 31, 0)
    expect(p.pacePct).toBeCloseTo(0.9586, 3)
    expect(p.expectedByToday).toBeCloseTo(140000000, -3)
    expect(p.nowPerDay).toBeCloseTo(19171428.6, 0)
    expect(p.needPerDay).toBeCloseTo((620000000 - 134200000) / 24, 0)
  })
  it('no target gives pace but no target fields', () => {
    const p = paceCalc(100, 10, 30, null)
    expect(p.pace).toBe(300); expect(p.target).toBeNull(); expect(p.needPerDay).toBeUndefined()
  })
  it('last day of month has no need-per-day', () => {
    expect(paceCalc(500, 31, 31, 400).needPerDay).toBeNull()
  })
  it('zero days passed is not computable', () => { expect(paceCalc(0, 0, 31, 10)).toBeNull() })
})

describe('status', () => {
  it('on / watch / off, no target = no label', () => {
    expect(statusVs(100, 100)).toBe('on')
    expect(statusVs(96, 100)).toBe('watch')
    expect(statusVs(94, 100)).toBe('off')
    expect(statusVs(9, null)).toBeNull()
    expect(statusVs(null, 10)).toBeNull()
  })
})

describe('weighted CM2', () => {
  it('is total CM2 / total net, not an average of percentages', () => {
    const r = weightedCm2([{ cm2: 10, net: 100 }, { cm2: 0, net: 900 }, { cm2: null, net: 500 }])
    expect(r.pct).toBeCloseTo(1, 6) // 10 / 1000, not (10% + 0%) / 2
    expect(weightedCm2([])).toBeNull()
  })
})

describe('weekly sums from daily files', () => {
  const mk = (date, a, b) => ({ date, Shopify: a, Shopify_o: 1, Shopify_net: 5, Amazon: b, Amazon_o: 2 })
  const cur = { dailyArr: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'].map(d => mk(d, 100, 50)) }
  const prev = { dailyArr: [mk('2026-11-30', 100, 50)], prevDailyArr: [{ date: '2026-11-29', rev: 999 }, { date: '2026-11-30', rev: 1 }] }
  const daily = buildDaily([cur, prev])
  it('ignores _net/_o/_u columns and prefers per-channel sums over prev rows', () => {
    expect(daily.total['2026-11-30']).toBe(150)
    expect(daily.total['2026-11-29']).toBe(999)
  })
  it('weekFigures sums gross, orders and AOV', () => {
    const f = weekFigures(daily, weekOf('2026-11-30'))
    expect(f.gross).toBe(1050); expect(f.orders).toBe(21); expect(f.aov).toBe(50)
    expect(f.channels.Shopify).toBe(700)
  })
  it('a week with a missing day is not complete', () => {
    expect(weekFigures(daily, weekOf('2026-11-23')).gross).toBeNull()
    expect(availableWeeks(daily, '2026-11-30').map(w => w.monday)).toEqual(['2026-11-30'])
    expect(addDays('2026-11-30', 7)).toBe('2026-12-07')
  })
})

describe('weekly ROAS = Overview formula', () => {
  it('W49 from the real ads file equals sum of ex-GST sales of the 7 Overview channels / total ad spend', async () => {
    const fs = await import('node:fs')
    const { buildExcDaily, weekExc, overviewRoas, buildAdsDaily, weekSpend, weekOf } = await import('./weeklyReviewLib.js')
    const ads = JSON.parse(fs.readFileSync(new URL('../../public/ads-data.json', import.meta.url), 'utf8'))
    const wk = weekOf('2026-11-30')
    const inWeek = d => d >= wk.monday && d <= wk.sunday
    // Independent computation straight from the raw rows, using the Overview's channel list.
    let sales = 0
    for (const ch of ['Amazon', 'Blinkit', 'Zepto', 'Instamart', 'Myntra', 'Flipkart']) for (const [d, v] of Object.entries(ads.ads.channelDailyExcRev[ch] || {})) if (inWeek(d)) sales += v
    for (const r of ads.ads.salesDailyByCategory) if (r.platform === 'Shopify' && inWeek(r.date)) sales += r.revenue
    const spend = ads.ads.daily.filter(r => inWeek(r.date)).reduce((s, r) => s + r.spend, 0)
    const sp = weekSpend(buildAdsDaily(ads), wk)
    expect(sp.total).toBeCloseTo(spend, 0)
    const roas = overviewRoas(weekExc(buildExcDaily(ads), wk), sp.total)
    expect(roas).toBeCloseTo(sales / spend, 8)
    expect(roas).toBeGreaterThan(1)
  })
  it('ignores channels the Overview does not count (CRED, EBO)', async () => {
    const { overviewRoas } = await import('./weeklyReviewLib.js')
    expect(overviewRoas({ Shopify: 100, Amazon: 100, CRED: 999, EBO: 999 }, 50)).toBe(4)
  })
})
