// @vitest-environment jsdom
// NavAI's vendored P&L bundle (frido-data-connector/vendor/pnl) must give the same Offline / D2C net as the dashboard:
// Offline net = ex-GST sales - ex-GST credit notes (credit-note date), D2C = Shopify India only. Runs on whatever payload is cached.
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { splitLegacyIntl as page } from './intlSplit.js'
import { splitLegacyIntl as navai } from '../frido-data-connector/lib/pnlHeadless.js'
import { offlineNet } from './offlineNet.js'

const have = fs.existsSync('public/pnl-data.json')
const load = () => JSON.parse(fs.readFileSync('public/pnl-data.json', 'utf8'))
// The nightly job now writes the cache already split (chMap.International, chMapSplit). To keep testing the legacy path,
// turn the cache back into the old shape: International inside chMap.Shopify, no chMapSplit marker.
function legacy() {
  const raw = load(); const t = raw.international?.totals
  if (t?.chMapSplit) {
    const put = (m, i) => { if (!m?.Shopify || !i) return; for (const k of ['rev', 'excRev', 'netRev']) m.Shopify[k] = (Number(m.Shopify[k]) || 0) + (Number(i[k]) || 0); delete m.International }
    put(raw.chMap, raw.chMap?.International); put(raw.prevChMap, raw.prevChMap?.International)
    delete t.chMapSplit
  }
  return raw
}
const bundleOk = fs.existsSync('frido-data-connector/vendor/pnl/pnl-bundle.mjs')

describe('NavAI payload normalisation', () => {
  it.skipIf(!have)('splits International out of D2C exactly like the dashboard, and twice is a no-op', () => {
    const a = page(legacy()), b = navai(legacy())
    expect(b.chMap).toEqual(a.chMap); expect(b.prevChMap).toEqual(a.prevChMap)
    expect(navai(navai(legacy())).chMap).toEqual(a.chMap)
    expect(navai(load()).chMap).toEqual(load().chMap) // an already-split cache is left alone
    const raw = legacy()
    expect(b.chMap.Shopify.netRev).toBeLessThan(raw.chMap.Shopify.netRev)
  })
})

async function runBundle(tab, data) {
  window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  class RO { observe() {} unobserve() {} disconnect() {} }
  globalThis.ResizeObserver = globalThis.ResizeObserver || RO; globalThis.IntersectionObserver = globalThis.IntersectionObserver || RO
  const real = globalThis.fetch
  globalThis.fetch = async u => (String(u).includes('snd-rates')
    ? new Response(fs.readFileSync('public/snd-rates.json', 'utf8'), { status: 200, headers: { 'content-type': 'application/json' } })
    : new Response(String(u).includes('cogs-monthly') ? '{"rows":[]}' : '{}', { status: 200, headers: { 'content-type': 'application/json' } }))
  try {
    const PnLPage = (await import('../frido-data-connector/vendor/pnl/pnl-bundle.mjs')).default
    const mount = document.createElement('div'); document.body.appendChild(mount)
    const root = createRoot(mount)
    const s = await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('P&L summary timeout')), 40000)
      root.render(React.createElement(PnLPage, { data, filters: { start: data.mtdStart, end: data.mtdEnd }, setFilters() {}, activeTab: tab, setActiveTab() {}, amzChannelView: 'all', setAmzChannelView() {}, offlineSub: 'all', setOfflineSub() {}, d2cSubCh: 'all', setD2cSubCh() {}, summaryOnly: true, withMargins: true, onSummary: v => { clearTimeout(t); res(v) } }))
    })
    root.unmount(); mount.remove()
    return s
  } finally { globalThis.fetch = real }
}

describe.skipIf(!have || !bundleOk)('NavAI vendored P&L bundle vs the dashboard', () => {
  it('Offline net = ex-GST sales minus ex-GST credit notes = the Sales / Overview figure', async () => {
    const data = navai(load())
    const s = await runBundle('offline', data)
    const chOff = data.chMap.offline_sales?.netRev // only when the cache carries an offline row in chMap
    if (chOff != null) expect(s.net).toBeCloseTo(chOff, 0)
    expect(s.net).toBeCloseTo(offlineNet(data.offline.totalsBySub).netRev, 0)
    const o = offlineNet(data.offline.totalsBySub)
    if (o.cnExcRev > 0) expect(s.net).toBeLessThan(o.excRevSales) // credit notes are taken off
    else expect(s.net).toBeCloseTo(o.excRevSales, 0)
  }, 60000)
  it('D2C = Shopify India only: its net equals chMap.Shopify after the International split', async () => {
    const data = navai(load())
    const s = await runBundle('shopify', data)
    expect(Math.abs(s.net / data.chMap.Shopify.netRev - 1)).toBeLessThan(5e-4) // page rounds per product; International (~5.7k) is not in it
  }, 60000)
})
