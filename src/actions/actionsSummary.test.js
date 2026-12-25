import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeAction } from './actionModel.js'
import { summaryActions, SUMMARY_MAX_LAG_MS } from './summaryActions.js'
import { buildSummary, readFiles, serialiseAction, MISSING } from '../../scripts/generate-actions-summary.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const A = ({ _from, ...o } = {}) => ({ ...makeAction({ id: 'x', page: 'p', problem: 'P', action: 'Do it', owner: 'Supply', severity: 'warn', ...o }), ...(_from ? { _from } : {}) })
const NOW = new Date('2026-12-12T04:30:00Z')
const sum = (actions, extra = {}) => ({ asOf: NOW.toISOString(), generatedAt: NOW.toISOString(), actions: actions.map(a => ({ ...a, _from: a._from || 'inventory-health', _range: '' })), coverage: { included: ['inventory-health'], missing: {} }, ...extra })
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
