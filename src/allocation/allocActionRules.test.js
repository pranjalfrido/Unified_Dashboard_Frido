import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildAllocActions, standsWithoutActions, allocFocus } from './allocActionRules.js'
import { overviewAlerts, overviewLines } from './allocInsightRules.js'
import ActionList from '../actions/ActionCard.jsx'

const dir = path.resolve(globalThis.process.cwd(), 'public/alloc')
const have = fs.existsSync(path.join(dir, 'meta.json'))
const j = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
const d = have ? { meta: j('meta.json'), ov: j('overview.json'), rf: j('rules_fwd.json') } : null
const it2 = have ? it : it.skip

describe('allocation action cards', () => {
  it2('one card per existing alert, same sentences and keys', () => {
    const alerts = overviewAlerts(d.ov, d.meta, d.rf.rules)
    const acts = buildAllocActions(d.ov, d.meta, d.rf.rules)
    for (const a of alerts) { const c = acts.find(x => x.id === `alloc:${a.key}`); expect(c, a.key).toBeTruthy(); expect(c.problem).toBe(a.text); expect(c.action).toBe(a.act) }
    expect(acts.length).toBeGreaterThanOrEqual(alerts.length)
  })
  it2('fires: Shadowfax tier is the lead rupee figure, owner Finance; pickup holds carry their saving', () => {
    const acts = buildAllocActions(d.ov, d.meta, d.rf.rules)
    const disc = acts.find(a => a.id === 'alloc:discount')
    expect(disc.owner).toBe('Finance'); expect(disc.impactInr).toBeGreaterThan(80000); expect(disc.why).toMatch(/Shadowfax/)
    expect(acts.find(a => a.id.startsWith('alloc:pickup:')).impactInr).toBeGreaterThan(1000)
    expect(acts.find(a => a.id === 'alloc:far').owner).toBe('Supply')
    expect(acts.every(a => a.why !== undefined && a.perm)).toBe(true)
  })
  it2('sale dates and dead rule are grey data checks, never business actions', () => {
    const acts = buildAllocActions(d.ov, d.meta, d.rf.rules)
    for (const id of ['alloc:peak', 'alloc:deadrules']) { const c = acts.find(a => a.id === id); expect(c.severity).toBe('data'); expect(c.owner).toBe('Data'); expect(c.impactInr).toBeNull() }
    expect(acts[acts.length - 1].severity).toBe('data')
  })
  it2('does not fire when nothing is wrong, and below materiality drops the rupee figure only', () => {
    const quiet = { ...d.ov, levers: {}, sdp: [], elasticrun_min: [], rate_flags: [], contracts: [], live_rules: [], inactive: [], account_health: d.ov.account_health.map(a => ({ ...a, COD_rto_pct: 0.1, COD_rto_expected_for_its_mix: 0.1, std: null, COD_rto_vs_expected_pts: 0 })), week12: [], lead: [] }
    const acts = buildAllocActions(quiet, { ...d.meta, peak_dates: ['2026-12-25'] }, [])
    expect(acts).toEqual([])
    const tiny = { ...d.ov, tier_restated: d.ov.tier_restated.map(t => ({ ...t, tier_effect_rs_pm: -500 })) }
    const disc = buildAllocActions(tiny, d.meta, d.rf.rules).find(a => a.id === 'alloc:discount')
    expect(disc.impactInr).toBeNull()
  })
  it2('What stands out loses only the lines that became cards (even count kept)', () => {
    const acts = buildAllocActions(d.ov, d.meta, d.rf.rules)
    const lines = standsWithoutActions(overviewLines(d.ov, d.meta), acts)
    expect(lines.map(l => l.key)).not.toContain('rule5')
    expect(lines.length % 2).toBe(0)
  })
  it('focus filters and render', () => {
    expect(allocFocus({ tab: 'rules', q: 'Pune' })).toEqual({ tab: 'rules', list: null, q: 'Pune', acct: null })
    expect(allocFocus(null)).toBeNull()
    const html = renderToStaticMarkup(createElement(ActionList, { actions: [{ id: 'x', severity: 'bad', problem: 'P', why: 'W', action: 'A', owner: 'Logistics', impactInr: 85000 }], phone: false }))
    expect(html).toContain('Logistics'); expect(html).toContain('₹85.0 K')
  })
})
