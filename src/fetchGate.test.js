import { describe, it, expect } from 'vitest'
import { wantsSalesData, wantsAlerts, isRefused, SALES_DATA_PAGES } from './fetchGate.js'
import { requirementFor, isAllowed } from '../api/_permissionMap.js'

// Background requests only for people who can open a page that uses them (docs/PNL_ACCESS_REPORT.md, "Background
// requests"). The page-access flags here are what App.jsx passes (the sidebar's own checks).
const can = { overview: false, sales: false, ads: false, pnl: false }

describe('sales data (/api/bq, sales-data*.json, pnl-data*.json)', () => {
  it('a Product-Cost-only person on P&L sends nothing (no channel key), and the server would refuse it anyway', () => {
    expect(wantsSalesData('pnl', can)).toBe(false)
    const tabs = ['pnl:product-cost:domestic']
    for (const [p, m, b] of [['/api/bq', 'POST', { phase: 'fast' }], ['/sales-data.json', 'GET'], ['/sales-data-lastmonth.json', 'GET'], ['/pnl-data.json', 'GET']]) expect(isAllowed(requirementFor(p, m, b).specs, { admin: false, tabs })).toBe(false)
  })
  it('each page sends it only with its own access: P&L with a channel key, Sales, Ads, Overview with theirs', () => {
    expect(wantsSalesData('pnl', { ...can, pnl: true })).toBe(true)
    expect(wantsSalesData('sales', { ...can, sales: true })).toBe(true)
    expect(wantsSalesData('sales', { ...can, pnl: true })).toBe(false)
    expect(wantsSalesData('ads', { ...can, ads: true })).toBe(true)
    expect(wantsSalesData('overview', { ...can, overview: true })).toBe(true)
    expect(wantsSalesData('overview', can)).toBe(false)
  })
  it('admins / null tabs (every flag true): every sales-data page sends it, as before', () => {
    const all = { overview: true, sales: true, ads: true, pnl: true }
    for (const p of SALES_DATA_PAGES) expect(wantsSalesData(p, all)).toBe(true)
  })
  it('pages that never used it still do not; Customer Intelligence keeps sending it as before', () => {
    for (const p of ['inventory', 'logistics', 'logistics-cost', 'profile', 'documents', 'customer-support']) expect(wantsSalesData(p, { overview: true, sales: true, ads: true, pnl: true })).toBe(false)
    expect(wantsSalesData('intelligence', can)).toBe(true)
  })
})

describe('alerts (/api/alerts)', () => {
  it('not asked for when every key is a Product Cost key (incl. the old single key)', () => {
    expect(wantsAlerts({ tabs: ['pnl:product-cost:domestic'] })).toBe(false)
    expect(wantsAlerts({ tabs: ['pnl:product-cost:overall', 'pnl:product-cost:import', 'pnl:product-cost'] })).toBe(false)
    expect(wantsAlerts({ tabs: [] })).toBe(false) // no key at all: the server's rule ('any') refuses it
    expect(isAllowed(requirementFor('/api/alerts', 'GET').specs, { admin: false, tabs: [] })).toBe(false)
  })
  it('asked for exactly as before by everyone else: admins, null tabs, channel, inventory, NavAI-only', () => {
    expect(wantsAlerts({ isAdmin: true, tabs: [] })).toBe(true)
    expect(wantsAlerts({ tabs: null })).toBe(true)
    for (const tabs of [['pnl:all'], ['inventory'], ['ask'], ['pnl:product-cost:domestic', 'overview']]) expect(wantsAlerts({ tabs })).toBe(true)
  })
})

describe('refused requests never show the red banner', () => {
  it('a 403 is "refused"; a 5xx, a network error or a timeout is not', () => {
    expect(isRefused(Object.assign(new Error('API error 403: {"error":"No access to this data"}'), { status: 403 }))).toBe(true)
    expect(isRefused(new Error('API error 403: no'))).toBe(true)
    expect(isRefused(Object.assign(new Error('API error 503: down'), { status: 503 }))).toBe(false)
    expect(isRefused(new Error('Failed to fetch'))).toBe(false)
    expect(isRefused(null)).toBe(false)
  })
})
