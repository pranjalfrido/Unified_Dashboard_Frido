// Nykaa / Scapia on the phone (src/config/mirrorMarkets.js): they are reported exactly like Firstcry, so with
// Firstcry's own data copied under their names the phone tiles, tile config and rendered phone view must
// equal Firstcry's, apart from the channel name. Uses a copy because the cached payload may predate them.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { splitLegacyIntl } from '../intlSplit.js'
import { buildParity } from './salesParityMobile.js'
import { SALES_MOBILE } from './mobileChannelConfig.js'
import SalesMobileView from './SalesMobileView.jsx'
import { CHANNELS } from './desktop/channelView.js'
import { MIRROR_MARKETS } from '../config/mirrorMarkets.js'

const base = splitLegacyIntl(JSON.parse(readFileSync('public/sales-data.json', 'utf8')))
const dates = (base.daily || base.dailyTrend || []).map(r => r.date).filter(Boolean).sort()
const filters = { start: dates[0] || '2026-12-01', end: dates[dates.length - 1] || '2026-12-10' }
const today = '2026-12-31'

// The payload with Firstcry's channel object, its chMap / prevChMap entries and per-channel daily columns copied to market m.
function withCopy(d, m) {
  const out = structuredClone(d)
  out[m.id] = structuredClone(d.firstcry)
  for (const v of Object.values(out)) {
    if (Array.isArray(v)) { for (const row of v) if (row && typeof row === 'object' && 'Firstcry' in row) row[m.channel] = row.Firstcry }
    else if (v && typeof v === 'object' && 'Firstcry' in v) v[m.channel] = structuredClone(v.Firstcry) // chMap, prevChMap
  }
  return out
}
const values = p => Object.fromEntries(Object.entries(p.metrics).map(([k, t]) => [k, [t.value, t.delta ?? null]]))

describe.each(MIRROR_MARKETS)('phone Sales: $name is built like Firstcry', m => {
  const d = withCopy(base, m)
  const fc = buildParity({ id: 'firstcry', data: d, prevState: null, filters, today })
  const mk = buildParity({ id: m.id, data: d, prevState: null, filters, today })

  it('has a tab config, the same phone tiles and the same order as Firstcry', () => {
    expect(CHANNELS[m.id]).toMatchObject({ name: m.name, key: m.channel, obj: m.id, catDaily: m.id })
    expect(SALES_MOBILE[m.id]).toEqual(SALES_MOBILE.firstcry)
  })

  it('phone tile values equal Firstcry\'s on the same data', () => {
    expect(Object.keys(mk.metrics).sort()).toEqual(Object.keys(fc.metrics).sort())
    expect(values(mk)).toEqual(values(fc))
    if (d.firstcry?.totals?.orders > 0) expect(mk.metrics.gross.value).toBeTruthy()
  })

  it('names the channel on its tiles', () => {
    expect(mk.metrics.gross.def || mk.metrics.gross.label).toContain(m.name)
  })

  it('renders the phone view the same as Firstcry\'s, apart from the name', () => {
    const view = (id, p) => renderToString(createElement(SalesMobileView, { channel: id, metrics: p.metrics, par: p, trendRows: d.firstcry?.daily || [], start: filters.start, end: filters.end, data: {} }))
    const fcHtml = view('firstcry', fc), mkHtml = view(m.id, mk)
    expect(mkHtml.length).toBeGreaterThan(200)
    expect(mkHtml.split(m.name).join('Firstcry')).toBe(fcHtml)
  })
})
