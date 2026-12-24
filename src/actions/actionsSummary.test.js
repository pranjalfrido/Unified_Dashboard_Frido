import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeAction } from './actionModel.js'
import { summaryActions, SUMMARY_MAX_LAG_MS } from './summaryActions.js'
import { topActionsFor } from '../overview/desktop/useTopActions.js'
import { buildSummary, readFiles, serialiseAction, MISSING } from '../../scripts/generate-actions-summary.mjs'
import { ACTION_RULES } from '../config/metricTargets.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const A = ({ _from, ...o } = {}) => ({ ...makeAction({ id: 'x', page: 'p', problem: 'P', action: 'Do it', owner: 'Supply', severity: 'warn', ...o }), ...(_from ? { _from } : {}) })
const NOW = new Date('2026-12-12T04:30:00Z')
const sum = (actions, extra = {}) => ({ asOf: NOW.toISOString(), generatedAt: NOW.toISOString(), actions: actions.map(a => ({ ...a, _from: a._from || 'inventory-health', _range: '' })), coverage: { included: ['inventory-health'], missing: {} }, ...extra })
const base = { data: null, filters: null, invSnapshotData: null, fwd: null, sec: {}, can: () => true, prevState: null }
const ids = l => l.map(a => a.id)

describe('summaryActions (what the Overview may read from the file)', () => {
  it('returns the cards of a fresh file', () => {
    expect(ids(summaryActions(sum([A({ id: 'a' }), A({ id: 'b' })]), { refTime: NOW.getTime() }))).toEqual(['a', 'b'])
  })
  it('a missing, malformed or too-old file gives nothing (no error)', () => {
    expect(summaryActions(null)).toEqual([])
    expect(summaryActions({ actions: 'x' })).toEqual([])
    expect(summaryActions({ asOf: 'nonsense', actions: [A()] })).toEqual([])
    const old = sum([A()], { asOf: new Date(NOW.getTime() - SUMMARY_MAX_LAG_MS - 60000).toISOString() })
    expect(summaryActions(old, { refTime: NOW.getTime() })).toEqual([])
    expect(summaryActions(sum([A()], { asOf: new Date(NOW.getTime() - SUMMARY_MAX_LAG_MS + 60000).toISOString() }), { refTime: NOW.getTime() })).toHaveLength(1)
  })
  it('a page listed in coverage.missing shows nothing, and a page the caller computes live is skipped', () => {
    const s = sum([A({ id: 'a', _from: 'ads' }), A({ id: 'b', _from: 'sales' }), A({ id: 'c', _from: 'logistics' })], { coverage: { included: [], missing: { ads: 'needs the browser' } } })
    expect(ids(summaryActions(s, { refTime: NOW.getTime(), skipFrom: ['sales'] }))).toEqual(['c'])
  })
})

describe('Overview Top actions from the summary', () => {
  const cards = [
    A({ id: 'inv1', severity: 'bad', owner: 'Supply', impactInr: 9e6, perm: 'inventory' }),
    A({ id: 'inv2', severity: 'bad', owner: 'Supply', impactInr: 8e6, perm: 'inventory' }),
    A({ id: 'inv3', severity: 'bad', owner: 'Supply', impactInr: 7e6, perm: 'inventory' }),
    A({ id: 'cus1', severity: 'warn', owner: 'Marketing', impactInr: 5e6, perm: 'customer' }),
    A({ id: 'log1', severity: 'warn', owner: 'Logistics', impactInr: 4e6, perm: 'logistics' }),
  ]
  const s = sum(cards)
  it('works without any page having been opened: the cards come from the file alone', () => {
    expect(ids(topActionsFor({ ...base, summary: s, now: NOW.getTime() }))).toEqual(['inv1', 'inv2', 'cus1', 'log1'])
  })
  it('at most two cards per owner team: the third Supply card is skipped', () => {
    const out = topActionsFor({ ...base, summary: s, now: NOW.getTime() })
    expect(out.filter(a => a.owner === 'Supply')).toHaveLength(ACTION_RULES.topPerOwner)
    expect(ids(out)).not.toContain('inv3')
  })
  it('access filtering on read: a person without a page permission never gets that page\'s cards', () => {
    const can = k => k === 'customer'
    expect(ids(topActionsFor({ ...base, can, summary: s, now: NOW.getTime() }))).toEqual(['cus1'])
    expect(topActionsFor({ ...base, can: () => false, summary: s, now: NOW.getTime() })).toEqual([])
  })
  it('falls back to the live cards only when the file is missing, failed to load or is too old', () => {
    expect(topActionsFor({ ...base, summary: null, now: NOW.getTime() })).toEqual([])
    const old = sum(cards, { asOf: new Date(NOW.getTime() - SUMMARY_MAX_LAG_MS - 1).toISOString() })
    expect(topActionsFor({ ...base, summary: old, now: NOW.getTime() })).toEqual([])
  })
  it('compares the file with the sales file\'s own asOf when the Overview data has one', () => {
    const data = { asOf: new Date(NOW.getTime() + 7 * 3600000).toISOString() } // sales file 7 h newer than the summary
    expect(topActionsFor({ ...base, data, summary: s, now: NOW.getTime() })).toEqual([])
  })
  it('the same inputs give the same ids in the same order (desktop and phone call one hook)', () => {
    const args = { ...base, summary: s, now: NOW.getTime() }
    const desktop = topActionsFor({ ...args }), phone = topActionsFor({ ...args, prevState: null })
    expect(ids(phone)).toEqual(ids(desktop))
    const root = path.resolve(HERE, '..')
    const app = fs.readFileSync(path.join(root, 'App.jsx'), 'utf8'), desk = fs.readFileSync(path.join(root, 'overview/desktop/OverviewDesktopV2.jsx'), 'utf8')
    const call = /useTopActions\(\{ data, filters, invSnapshotData, fwd[^}]*sec, can, prevState/
    expect(app).toMatch(call)
    expect(desk).toMatch(call)
    expect(desk).not.toMatch(/usePublishedActions/)
  })
})

describe('serialiseAction', () => {
  it('stores a link button and drops row functions', () => {
    const a = A({ id: 'e', nav: { page: 'inventory', sub: 'health' }, button: { kind: 'export', label: 'Export these SKUs', getRows: () => [1], filename: 'x.csv' } })
    const out = serialiseAction(a, 'inventory-health', 'snapshot 12 Dec')
    expect(out.button).toEqual({ kind: 'link', label: 'Open Inventory Health', nav: { page: 'inventory', sub: 'health' }, filters: null })
    expect(out._from).toBe('inventory-health')
    expect(JSON.parse(JSON.stringify(out))).toEqual(out)
  })
  it('keeps a link button as it is and has no button when the card has no page', () => {
    const l = serialiseAction(A({ button: { kind: 'link', label: 'Open it', nav: { page: 'sales' }, filters: { q: 1 } } }), 'sales', '')
    expect(l.button).toMatchObject({ kind: 'link', nav: { page: 'sales' }, filters: { q: 1 } })
    expect(serialiseAction(A({ button: { kind: 'export', label: 'x' } }), 'sales', '').button).toBeNull()
  })
})

describe('buildSummary', () => {
  it('with no cache files: no actions, every page listed as missing with a reason', () => {
    const s = buildSummary({}, { now: NOW })
    expect(s.actions).toEqual([])
    expect(s.coverage.included).toEqual([])
    for (const k of ['inventory-health', 'logistics', 'customer', 'courier-allocation', 'sales', ...Object.keys(MISSING)]) expect(typeof s.coverage.missing[k]).toBe('string')
  })
  it('one failing page never blocks the others', () => {
    const inv = { asOf: NOW.toISOString(), skus: 'not-an-array', locations: null }
    const s = buildSummary({ 'inv-data-7d.json': inv, 'logistics-data.json': { asOf: NOW.toISOString(), dateRange: {}, current: null } }, { now: NOW })
    expect(s.coverage.missing['inventory-health']).toBeTruthy()
    expect(s).toHaveProperty('actions')
  })

  const dir = path.resolve(HERE, '../../public')
  const real = fs.existsSync(path.join(dir, 'inv-data-7d.json')) && fs.existsSync(path.join(dir, 'sales-data.json'))
  it.skipIf(!real)('on the real cache files: serialisable cards with perm / nav / owner, a coverage block, link buttons only', () => {
    const files = readFiles(dir)
    const s = buildSummary(files, { now: new Date() })
    expect(s.actions.length).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(s))).toEqual(s)
    expect(new Set(s.actions.map(a => a.id)).size).toBe(s.actions.length)
    for (const a of s.actions) {
      expect(a.id && a.problem && a._from).toBeTruthy()
      expect(a.button == null || a.button.kind === 'link').toBe(true)
      expect(typeof a._range).toBe('string')
      if (a.severity !== 'data') expect(a.action).toBeTruthy()
    }
    expect(s.coverage.included).toContain('inventory-health')
    expect(Object.keys(s.coverage.missing)).toEqual(expect.arrayContaining(['customer-support', 'pnl', 'ads']))
    expect(s.coverage.included.every(k => !(k in s.coverage.missing))).toBe(true)
    expect(s.asOf).toBe(files['sales-data.json'].asOf)
  }, 60000)
})
