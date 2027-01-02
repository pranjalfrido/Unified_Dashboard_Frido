// Inventory feed outage safety (2 Jan 2027): stock staleness is measured against the feed's own latest batch,
// an outage keeps the last good snapshot and is flagged "stale since <time>", never zeroed by the clock.
import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { stockFreshness, stockFreshnessFlag, staleStockMessage, feedDecision, istLabel, STOCK_STALE_HOURS } from './inventory/stockFreshness.js'
import StaleStockBanner from './inventory/StaleStockBanner.jsx'
import { dailySelect } from '../scripts/inventory-daily-snapshot.mjs'
import { planCommit } from '../scripts/commit-data-cache.mjs'
import { computePhase1StaticAlerts } from './alerts/phase1Rules.js'
import { computeCombinedAlerts } from './utils.js'
import { vi } from 'vitest'

// the real outage: last Unicommerce batch 31 Dec 15:44:53 UTC; stock collapsed at the 2 Jan 05:18 UTC build
const LAST = '2026-12-31T15:44:53.000Z'
const COLLAPSE = Date.parse('2027-01-02T05:18:00Z')
const HEALTHY = Date.parse('2026-12-31T16:30:00Z')

describe('stock freshness (data time, not file time)', () => {
  it('labels in IST', () => expect(istLabel(LAST)).toBe('31 Dec 21:14 IST'))
  it('fresh within the threshold, stale after it', () => {
    expect(stockFreshness(LAST, HEALTHY)).toMatchObject({ known: true, stale: false, hours: 0.8 })
    expect(stockFreshness(LAST, Date.parse(LAST) + (STOCK_STALE_HOURS + 0.1) * 3600e3).stale).toBe(true)
    expect(stockFreshness(LAST, COLLAPSE)).toMatchObject({ stale: true, since: LAST, label: '31 Dec 21:14 IST' })
  })
  it('unknown time is not called stale', () => expect(stockFreshness(null, COLLAPSE)).toMatchObject({ known: false, stale: false }))
  it('the flag has no run time in it (an unchanged file is not re-committed every hour)', () => {
    expect(stockFreshnessFlag(LAST, HEALTHY)).toEqual({ stale: false, staleSince: null, thresholdHours: 3 })
    const a = stockFreshnessFlag(LAST, COLLAPSE), b = stockFreshnessFlag(LAST, COLLAPSE + 3600e3)
    expect(a).toEqual({ stale: true, staleSince: LAST, thresholdHours: 3 })
    expect(b).toEqual(a)
  })
  it('message names the stale-since time and says numbers may be wrong', () => {
    expect(staleStockMessage(LAST, HEALTHY)).toBeNull()
    expect(staleStockMessage(LAST, COLLAPSE)).toMatch(/^Inventory data is stale since 31 Dec 21:14 IST.*37 hours.*may be wrong/)
  })
})

describe('hourly build freshness gate', () => {
  it('empty source: keep the previous table, error', () => {
    expect(feedDecision({ rows: 0, feedTs: null }, COLLAPSE)).toMatchObject({ action: 'keep', level: 'error' })
    expect(feedDecision({ rows: 5, feedTs: null }, COLLAPSE)).toMatchObject({ action: 'keep', level: 'error' })
  })
  it('stale feed: rebuild (feed rule keeps the last stock) with a warning', () => {
    const g = feedDecision({ rows: 200000, feedTs: LAST }, COLLAPSE)
    expect(g).toMatchObject({ action: 'rebuild', level: 'warning', title: 'Inventory feed stale', stale: true })
    expect(g.message).toMatch(/stale since 31 Dec 21:14 IST.*not zeroed/)
  })
  it('fresh feed: rebuild, no message', () => {
    expect(feedDecision({ rows: 200000, feedTs: LAST }, HEALTHY)).toMatchObject({ action: 'rebuild', level: null, message: null })
  })
})

describe('staleness SQL is measured against the feed, not the clock', () => {
  const hourly = execFileSync(process.execPath, ['scripts/refresh_inventory_snapshot_hourly.mjs', '--print-select'], { encoding: 'utf8' }).replace(/\r\n/g, '\n')
  it('hourly SELECT: feed CTE, 3 checks against feed_ts, no CURRENT_TIMESTAMP', () => {
    expect(hourly).toMatch(/feed AS \(SELECT MAX\(batch_ts\) AS feed_ts FROM base\)/)
    expect(hourly.split('TIMESTAMP_DIFF(feed_ts, last_seen_ts, HOUR) > 36').length - 1).toBe(3)
    expect(hourly).not.toMatch(/CURRENT_TIMESTAMP/)
    expect(hourly).toMatch(/FROM raw_latest CROSS JOIN feed\n/)
  })
  it('daily replay: each day is measured against its own latest landed batch (day_feed)', () => {
    const days = [{ d: '2026-12-31', cutoffUs: Date.parse('2026-12-31T18:16:00Z') * 1000 }, { d: '2027-01-01', cutoffUs: Date.parse('2027-01-01T18:16:00Z') * 1000 }]
    const s = dailySelect(days, { source: 'build', marginMin: 10 })
    expect(s).toMatch(/day_feed AS \([^)]*\n\s*SELECT d, MAX\(max_ts\) AS feed_ts FROM latest_ts_per_key GROUP BY d/)
    expect(s).toMatch(/FROM raw_latest JOIN day_feed USING \(d\)/)
    expect(s.split('TIMESTAMP_DIFF(feed_ts, last_seen_ts, HOUR) > 36').length - 1).toBe(3)
    expect(s).not.toMatch(/CURRENT_TIMESTAMP|feed AS \(SELECT MAX\(batch_ts\)|CROSS JOIN feed/)
    // the day's cutoff still feeds snapshot_cutoff
    expect(s).toMatch(/MAX\(cutoff\) AS snapshot_cutoff/)
  })
})

describe('data-status flag', () => {
  it('commit-data-cache copies inv-data-7d stockFreshness into data-status.json flags', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'stockfresh-'))
    const gen = path.join(root, 'gen'), pub = path.join(root, 'pub')
    mkdirSync(gen); mkdirSync(pub)
    const flag = stockFreshnessFlag(LAST, COLLAPSE)
    writeFileSync(path.join(gen, 'inv-data-7d.json'), JSON.stringify({ asOf: '2027-01-02T05:18:00Z', lastSnapshotUpdated: LAST, stockFreshness: flag, summary: { totalInvt: 1 } }))
    planCommit({ generatedDir: gen, publicDir: pub, now: new Date(COLLAPSE) })
    const st = JSON.parse(readFileSync(path.join(pub, 'data-status.json'), 'utf8'))
    expect(st.flags.inventoryStock).toEqual(flag)
    expect(st.files['inv-data-7d.json'].lastSnapshotUpdated).toBe(LAST)
  })
})

describe('Inventory page banner', () => {
  it('shows "stale since" when the stock data is stale, nothing when fresh', () => {
    expect(renderToStaticMarkup(createElement(StaleStockBanner, { lastLoad: LAST, now: HEALTHY }))).toBe('')
    const html = renderToStaticMarkup(createElement(StaleStockBanner, { lastLoad: LAST, now: COLLAPSE }))
    expect(html).toContain('role="alert"')
    expect(html).toContain('Inventory data is stale since 31 Dec 21:14 IST')
  })
})

describe('alerts and briefs: stale stock replaces the stockout alerts', () => {
  const invStale = { lastSnapshotUpdated: LAST, summary: { criticalLowCount: 900 }, skus: [{ sku: 'A', stockStatus: 'Out of Stock' }] }
  it('push briefs (phase 1): stale -> one "stale since" alert, no fleet stockout', () => {
    const a = computePhase1StaticAlerts({}, invStale.summary, invStale, COLLAPSE)
    expect(a.map(x => x.key)).toEqual(['invFeedStale'])
    expect(a[0]).toMatchObject({ category: 'inventory', title: 'Inventory data is stale' })
    expect(a[0].body).toMatch(/stale since 31 Dec 21:14 IST/)
  })
  it('push briefs (phase 1): fresh -> the fleet stockout alert as before; no metadata -> as before', () => {
    expect(computePhase1StaticAlerts({}, invStale.summary, invStale, HEALTHY).map(x => x.key)).toEqual(['fleetStockout'])
    expect(computePhase1StaticAlerts({}, invStale.summary).map(x => x.key)).toEqual(['fleetStockout'])
  })
  it('the bell: stale -> stale alert for inventory users, no top-20 / fleet stockout alerts', () => {
    vi.useFakeTimers(); vi.setSystemTime(COLLAPSE)
    try {
      const data = { skuRows: [{ sku: 'A', rev: 100 }] }
      const keys = computeCombinedAlerts(data, null, invStale, [], { is_admin: false }).map(x => x.key)
      expect(keys).toContain('invFeedStale')
      expect(keys).not.toContain('fleetStockout')
      expect(keys).not.toContain('top20Stockout')
      vi.setSystemTime(HEALTHY)
      const fresh = computeCombinedAlerts(data, null, invStale, [], { is_admin: false }).map(x => x.key)
      expect(fresh).not.toContain('invFeedStale')
      expect(fresh).toContain('fleetStockout')
    } finally { vi.useRealTimers() }
  })
})
