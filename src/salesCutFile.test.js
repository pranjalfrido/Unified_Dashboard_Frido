import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { salesCutFiles } from './salesCutFile.js'
import { salesCutNoAds, noAdsFileName } from '../scripts/_salesCut.mjs'
import { ADS_PAYLOAD_FIELDS } from '../api/_overviewSections.js'
import { requirementFor, isAllowed } from '../api/_permissionMap.js'

const AD_KEYS = [...ADS_PAYLOAD_FIELDS]
const cutFile = 'public/sales-data.json'

describe('ad-free sales cut (generator)', () => {
  const sample = existsSync(cutFile)
    ? JSON.parse(readFileSync(cutFile, 'utf8'))
    : { asOf: 'x', mtdStart: '2026-12-01', mtdEnd: '2026-12-02', totalRev: 1, chMap: { Shopify: { rev: 1 } }, dailyArr: [], ads: { totals: [{ spend: 5 }] }, pnlAdSpendMap: { a: 1 }, pnlRawAdSpend: [1] }

  it('has none of the ad-spend fields at the top level and keeps the sales ones', () => {
    const out = salesCutNoAds(sample)
    for (const k of AD_KEYS) expect(k in out, k).toBe(false)
    expect(out.adsWithheld).toBe(true)
    expect(out.chMap).toBeTruthy()
    expect(out.totalRev).toBe(sample.totalRev)
    expect(out.mtdStart).toBe(sample.mtdStart)
  })
  it('serialised copy has no ad-spend payload anywhere under the ad keys', () => {
    const json = JSON.stringify(salesCutNoAds(sample))
    for (const k of AD_KEYS) expect(json.includes(`"${k}":`), k).toBe(false)
    expect(json.length).toBeLessThan(JSON.stringify(sample).length)
  })
  it('does not change its input', () => {
    const before = AD_KEYS.map(k => k in sample)
    salesCutNoAds(sample)
    expect(AD_KEYS.map(k => k in sample)).toEqual(before)
  })
  it('file names', () => {
    expect(noAdsFileName('public/sales-data.json')).toBe('public/sales-data-noads.json')
    expect(noAdsFileName('public/sales-data-lastmonth.json')).toBe('public/sales-data-lastmonth-noads.json')
  })
})

describe('which file the app loads', () => {
  const full = { cur: '/sales-data.json', last: '/sales-data-lastmonth.json', noAds: false }
  const free = { cur: '/sales-data-noads.json', last: '/sales-data-lastmonth-noads.json', noAds: true }
  it.each([
    ['admin', { isAdmin: true, tabs: ['overview'] }, full],
    ['access not loaded', { tabs: null }, full],
    ['overview only', { tabs: ['overview'] }, free],
    ['overview + inventory', { tabs: ['overview', 'inventory'] }, free],
    ['overview + sales page', { tabs: ['overview', 'sales:ebo'] }, free],
    ['sales page only', { tabs: ['sales:all'] }, free],
    ['overview + overview:ads', { tabs: ['overview', 'overview:ads'] }, full],
    ['ads page', { tabs: ['ads:d2c'] }, full],
    ['p&l channel', { tabs: ['overview', 'pnl:amazon'] }, full],
    ['product cost only', { tabs: ['overview', 'pnl:product-cost:domestic'] }, free],
  ])('%s', (_n, who, want) => expect(salesCutFiles(who)).toEqual(want))
})

describe('file permission rules match the file chosen', () => {
  const ok = (path, tabs) => isAllowed(requirementFor(path, 'GET').specs, { admin: false, tabs })
  it('overview-only person: ad-free copy yes, full copy no', () => {
    expect(ok('/sales-data-noads.json', ['overview'])).toBe(true)
    expect(ok('/sales-data-lastmonth-noads.json', ['overview'])).toBe(true)
    expect(ok('/sales-data.json', ['overview'])).toBe(false)
    expect(ok('/sales-data-lastmonth.json', ['overview', 'sales:ebo', 'inventory'])).toBe(false)
  })
  it('people with ad rights may read the full copy', () => {
    for (const t of [['overview:ads'], ['ads:all'], ['pnl:all']]) expect(ok('/sales-data.json', t)).toBe(true)
  })
  it('every person the client sends to a file may read that file', () => {
    for (const tabs of [['overview'], ['overview', 'overview:ads'], ['sales:all'], ['ads:d2c'], ['pnl:all'], ['overview', 'inventory']]) {
      const f = salesCutFiles({ tabs })
      expect(ok(f.cur, tabs), `${tabs} -> ${f.cur}`).toBe(true)
      expect(ok(f.last, tabs), `${tabs} -> ${f.last}`).toBe(true)
    }
  })
})

describe('ad-free sales cut: CRED block', () => {
  const sample = { totalRev: 1, ads: {}, cred: { totals: { rev: 1 }, additionalSpend: 5, additionalSpendByProduct: {}, dailyByCategory: [{ date: 'd', rev: 1, spend: 2 }] } }
  it('has no CRED ad spend, keeps CRED sales', () => {
    const out = salesCutNoAds(sample)
    expect(out.cred.totals.rev).toBe(1)
    expect(JSON.stringify(out).includes('additionalSpend')).toBe(false)
    expect(out.cred.dailyByCategory[0]).toEqual({ date: 'd', rev: 1 })
  })
  it('real cut file: no additionalSpend / cred spend after stripping', () => {
    if (!existsSync(cutFile)) return
    const out = salesCutNoAds(JSON.parse(readFileSync(cutFile, 'utf8')))
    expect(JSON.stringify(out.cred).includes('additionalSpend')).toBe(false)
    expect((out.cred.dailyByCategory || []).some(r => 'spend' in r)).toBe(false)
  })
})
