import { describe, it, expect } from 'vitest'
import { shapeHourly } from '../../../../../api/_d2cHourly.js'
import { hourRows } from '../hourlyModel.js'
import { heroView, kpiStrip, chartSeries, hourTable, moverItems, moverMethod, topMovers, mixView, mixSentence, trafficView, paymentMixView, bestView, productTable, restOfDay, hourlyCsv, ptText } from './desktopModel.js'

// Same fixture as hourlyInsights.test.js: today = 26 Dec, synced up to 13:03 IST. Today so far 125; yesterday at the
// same minute 100, yesterday full day 300, so pace = 1.25 and the projection is 375.
const h = (day, hr, orders, rev, units = orders, cRev = 0) => ({ day, hr, orders, rev, units, c_orders: cRev ? 1 : 0, c_rev: cRev })
const RAW = {
  hourly: [
    h('cur', 10, 10, 40), h('cur', 11, 10, 30), h('cur', 12, 10, 50), h('cur', 13, 1, 5),
    h('prev', 10, 8, 30), h('prev', 11, 10, 40, 10, 6), h('prev', 12, 8, 30), h('prev', 13, 5, 20),
    h('prev', 18, 10, 60), h('prev', 19, 10, 70), h('prev', 20, 10, 50),
  ],
  payment: [
    { w: 'cur', payment_type: 'Prepaid', orders: 24, rev: 100, units: 24, c_orders: 1, c_rev: 5 },
    { w: 'cur', payment_type: 'COD', orders: 7, rev: 25, units: 7, c_orders: 0, c_rev: 0 },
    { w: 'cmp', payment_type: 'Prepaid', orders: 18, rev: 70, units: 18, c_orders: 0, c_rev: 0 },
    { w: 'cmp', payment_type: 'COD', orders: 8, rev: 30, units: 8, c_orders: 0, c_rev: 0 },
    { w: 'rest', payment_type: 'Prepaid', orders: 40, rev: 200, units: 40, c_orders: 0, c_rev: 0 },
  ],
  sources: [
    { w: 'cur', source: 'facebook', orders: 20, rev: 50 },
    { w: 'cur', source: '~432505978881', orders: 11, rev: 75 },
    { w: 'cmp', source: 'facebook', orders: 15, rev: 40 },
  ],
  products: [
    { w: 'cur', sku: 'PC-M', title: 'Posture Corrector · M', family: 'Posture Corrector', variant: 'M', units: 5, value: 50, orders: 5 },
    { w: 'cur', sku: 'PC-L', title: 'Posture Corrector · L', family: 'Posture Corrector', variant: 'L', units: 3, value: 30, orders: 3 },
    { w: 'cur', sku: 'BELT', title: 'Heating Belt', family: 'Heating Belt', variant: null, units: 2, value: 40, orders: 2 },
    { w: 'cmp', sku: 'PC-M', title: 'Posture Corrector · M', family: 'Posture Corrector', variant: 'M', units: 4, value: 40, orders: 4 },
    { w: 'cmp', sku: 'OLD', title: 'Old Pillow', family: 'Old Pillow', variant: null, units: 1, value: 25, orders: 1 },
  ],
  product_hours: [{ day: 'cur', hr: 12, sku: 'PC-M', units: 2, value: 20 }, { day: 'cur', hr: 10, sku: 'PC-M', units: 1, value: 10 }, { day: 'prev', hr: 12, sku: 'PC-M', units: 1, value: 10 }],
  meta: [{ cutoff: { value: '2026-12-26T07:33:00.000Z' } }],
}
const data = shapeHourly({ date: '2026-12-26', sub: '', isToday: true }, RAW)
const rows = hourRows(data)
const past = shapeHourly({ date: '2026-12-24', sub: '', isToday: false }, { ...RAW, meta: [{ cutoff: null }] })
const pastRows = hourRows(past)

describe('hero and pace panel', () => {
  it('revenue so far, delta vs yesterday at this time, projection vs yesterday close', () => {
    const v = heroView(data)
    expect(v).toMatchObject({ rev: 125, cmpRev: 100, prevName: 'yesterday' })
    expect(v.delta).toBeCloseTo(25)
    expect(v.pace.projected).toBeCloseTo(375)
    expect(v.pace.prevClose).toBeCloseTo(300)
    expect(v.pace.vsClose).toBeCloseTo(25)
    expect(v.pace.toBeat).toBeCloseTo(175)
    expect(v.pace.projPct).toBeCloseTo(100)
    expect(v.pace.closePct).toBeCloseTo(80)
  })
  it('past date: no pace panel', () => {
    expect(heroView(past).pace).toBeFalsy()
  })
})

describe('KPI strip', () => {
  const k = kpiStrip(data)
  it('five columns in order; cancelled is lower-is-better; prepaid share in points and not chartable', () => {
    expect(k.map(x => x.key)).toEqual(['orders', 'aov', 'units', 'cancel', 'prepaid'])
    expect(k[3].lower).toBe(true)
    expect(k[4]).toMatchObject({ unit: 'pts', none: true, value: '77.4%', was: 'was 69.2%' })
    expect(k[4].delta).toBeCloseTo(24 / 31 * 100 - 18 / 26 * 100)
  })
})

describe('chart series', () => {
  it('hourly: today solid on finished hours, projection from the last finished hour, Now marker at the cutoff', () => {
    const c = chartSeries(data, rows, 'rev')
    expect(c.series).toHaveLength(24)
    expect(c.series[12].cur).toBe(50)
    expect(c.series[13].cur).toBeNull() // hour still filling: not on the solid line
    expect(c.series[11].proj).toBeNull()
    expect(c.series[12].proj).toBe(50) // projection starts where the solid line ends
    expect(c.series[13].proj).toBeCloseTo(30) // 5 so far + 20 still to come yesterday × 1.25
    expect(c.series[18].proj).toBeCloseTo(75)
    expect(c.now).toBeCloseTo(13.05)
    expect(c.marks.best.i).toBe(12)
    expect(c.marks.low.i).toBe(11)
  })
  it('cumulative: running totals; the projection ends at the projected day total', () => {
    const c = chartSeries(data, rows, 'rev', true)
    expect(c.series[12].cur).toBe(120)
    expect(c.series[12].proj).toBe(120)
    expect(c.series[23].proj).toBeCloseTo(375)
    expect(c.series[23].prev).toBe(300)
    expect(c.marks.best).toBeNull()
  })
  it('AOV is revenue ÷ orders per hour', () => {
    expect(chartSeries(data, rows, 'aov').series[10].cur).toBeCloseTo(4)
  })
  it('past date: no projection and no Now marker', () => {
    const c = chartSeries(past, pastRows, 'rev')
    expect(c.now).toBeNull()
    expect(c.metric.proj).toBeNull()
  })
})

describe('hour by hour', () => {
  it('running totals, the filling hour carries minutes and no change %, total matches the hero', () => {
    const t = hourTable(data, rows)
    const r12 = t.rows.find(r => r.hour === 12), r13 = t.rows.find(r => r.hour === 13)
    expect(r12.cumRev).toBe(120)
    expect(r12.deltaRev).toBeCloseTo((50 / 30 - 1) * 100)
    expect(r13.minutes).toBe(3)
    expect(r13.deltaRev).toBeNull()
    expect(t.total).toMatchObject({ rev: 125, prevRev: 100 })
  })
})

describe('top movers', () => {
  it('products ranked by ₹ change, new and gone both count', () => {
    const m = topMovers(moverItems(data, rows, 'products'))
    expect(m.growing.map(x => x.key)).toEqual(['BELT', 'PC-L', 'PC-M'])
    expect(m.growing[0].isNew).toBe(true)
    expect(m.falling.map(x => x.key)).toEqual(['OLD'])
    expect(m.growing[0].bar).toBe(1)
  })
  it('footer line says how each list is worked out', () => {
    expect(moverMethod(data, 'products')).toMatch(/^Change = product sales per variant \(SKU\) till 1:03 PM minus yesterday up to the same minute\. "new" = no sales yesterday by this time\. Top 5 rises/)
    expect(moverMethod(data, 'hours')).toMatch(/finished hour's revenue minus the same hour yesterday \(the hour still filling is left out\)/)
    expect(moverMethod(data, 'sources')).toMatch(/^Change = revenue by traffic source till 1:03 PM minus yesterday up to the same minute/)
    expect(moverMethod(past, 'products')).toMatch(/per variant \(SKU\) minus 23 Dec \(full day\)\. "new" = no sales on 23 Dec\./)
    expect(moverMethod(past, 'hours')).toMatch(/the same hour on 23 Dec\. Top 5/)
  })
  it('hours use finished hours only', () => {
    expect(moverItems(data, rows, 'hours').some(x => x.key === 13)).toBe(false)
  })
})

describe('mix', () => {
  const list = [
    { key: 'a', name: 'A', rev: 60, prevRev: 40 }, { key: 'b', name: 'B', rev: 30, prevRev: 50 },
    { key: 'c', name: 'C', rev: 6, prevRev: 2 }, { key: 'd', name: 'D', rev: 4, prevRev: 8 },
  ]
  it('top N plus a folded row; shares of the list total; sentence names only rows shown', () => {
    const m = mixView(list, { top: 2 })
    expect(m.rows.map(r => r.key)).toEqual(['a', 'b'])
    expect(m.foldedShare).toBeCloseTo(10)
    expect(m.barCur.at(-1)).toMatchObject({ name: '2 smaller sources' })
    expect(m.gain.key).toBe('a')
    expect(m.loss.key).toBe('b')
    expect(mixSentence(m, 'yesterday')).toBe('A gained the most share (+20.0 pt); B lost the most (−20.0 pt) vs yesterday.')
  })
  it('traffic mix uses source names and flags low-AOV sources', () => {
    const t = trafficView(data)
    expect(t.rows).toHaveLength(2)
    expect(t.aovTiles.find(x => x.name === 'facebook').low).toBe(true)
  })
  it('ptText', () => {
    expect(ptText(-1.24)).toBe('−1.2 pt')
    expect(ptText(null)).toBe('—')
  })
})

describe('best sellers', () => {
  it('share of all product sales, top-10 share, fell / grew counts', () => {
    const b = bestView(data)
    expect(b.rows[0]).toMatchObject({ sku: 'PC-M', name: 'Posture Corrector' })
    expect(b.rows[0].share).toBeCloseTo(50 / 120 * 100)
    expect(b.topShare).toBeCloseTo(100)
    expect(b.grew).toBe(3)
    expect(b.fell).toBe(0)
  })
})

describe('rest of today', () => {
  it('yesterday stretches, still to come, needed to beat yesterday and a tip on the biggest stretch ahead', () => {
    const r = restOfDay(data, rows)
    expect(r.stretches[0]).toMatchObject({ value: 50, passed: false, ahead: 0 })
    expect(r.stretches[1]).toMatchObject({ value: 180, ahead: 180 })
    expect(r.toBeat).toBeCloseTo(175)
    expect(r.beaten).toBe(false)
    expect(r.tip).toMatch(/^6 PM–midnight brought/)
  })
  it('past date: none', () => {
    expect(restOfDay(past, pastRows)).toBeNull()
  })
})

describe('CSV', () => {
  it('has hours, sources, payment and products sections', () => {
    const csv = hourlyCsv(data, rows)
    expect(csv.split('\n')[0]).toBe('"D2C hourly sales 2026-12-26"')
    for (const s of ['"Hour"', '"Source"', '"Payment"', '"SKU"']) expect(csv).toContain(s)
  })
})

describe('top products table', () => {
  it('variants: share and point change of all product sales, avg price, peak hour, mini chart; no zero-sale rows', () => {
    const t = productTable(data, 'variants')
    expect(t.rows.map(r => r.sku)).toEqual(['PC-M', 'BELT', 'PC-L'])
    const pc = t.rows[0]
    expect(pc.share).toBeCloseTo(50 / 120 * 100)
    expect(pc.shareChange).toBeCloseTo(50 / 120 * 100 - 40 / 65 * 100)
    expect(pc.price).toBe(10)
    expect(pc.prevPrice).toBe(10)
    expect(pc.priceDelta).toBe(0)
    expect(pc.peak).toBe(12)
    expect(pc.peakValue).toBe(20)
    expect(pc.spark.v[12]).toBe(20)
    expect(pc.spark.pv[12]).toBe(10)
    expect(t.rows[1]).toMatchObject({ isNew: true, shareChange: null, peak: null, spark: null })
  })
  it('families: no hourly columns', () => {
    const t = productTable(data, 'families')
    expect(t.rows[0]).toMatchObject({ key: 'Posture Corrector', value: 80, spark: null, peak: null })
  })
})

describe('traffic mix table', () => {
  it('every source with orders, ₹ change, AOV, order share; ₹ changes add up to the total change', () => {
    const v = trafficView(data)
    expect(v.table).toHaveLength(2)
    const fb = v.table.find(x => x.key === 'facebook')
    expect(fb).toMatchObject({ orders: 20, prevOrders: 15, change: 10, kind: 'UTM source', isNew: false })
    expect(fb.aov).toBe(2.5)
    expect(fb.prevAov).toBeCloseTo(40 / 15)
    expect(fb.orderShare).toBeCloseTo(20 / 31 * 100)
    expect(v.table.find(x => x.key !== 'facebook')).toMatchObject({ isNew: true, kind: 'Shopify channel' })
    expect(v.table.reduce((a, x) => a + x.change, 0)).toBeCloseTo(125 - 40)
    expect(v.moverSentence).toMatch(/moved revenue the most/)
  })
  it('ptText shows no sign on a zero change', () => {
    expect(ptText(-0.01)).toBe('0.0 pt')
  })
})

describe('payment mix (richer)', () => {
  it('per-type cancellations, AOV and order share; tiles', () => {
    const v = paymentMixView(data)
    const pre = v.table.find(x => x.key === 'Prepaid')
    expect(pre).toMatchObject({ orders: 24, prevOrders: 18, cOrders: 1, cRev: 5, change: 30 })
    expect(pre.cancelRate).toBeCloseTo(100 / 24)
    expect(pre.orderShare).toBeCloseTo(24 / 31 * 100)
    expect(v.tiles.map(t => t.key)).toEqual(['pre', 'cod', 'aov', 'can'])
    expect(v.tiles[1].value).toBe('7')
    expect(v.tiles[3].sub).toBe('Prepaid 1')
  })
})

describe('rest of today (richer)', () => {
  it('projection, pace needed, yesterday strip and biggest hour ahead', () => {
    const r = restOfDay(data, rows)
    expect(r.projected).toBeCloseTo(375)
    expect(r.vsClose).toBeCloseTo(25)
    expect(r.needPace).toBeCloseTo(175 / 200)
    expect(r.strip).toHaveLength(24)
    expect(r.strip[12].state).toBe('past')
    expect(r.strip[13].state).toBe('now')
    expect(r.strip[19].state).toBe('ahead')
    expect(r.bestAhead).toMatchObject({ hour: 19, prev: 70 })
    expect(r.aheadTotal).toBe(180)
    expect(r.stretches[1]).toMatchObject({ share: 60, atPace: 225 })
  })
})
