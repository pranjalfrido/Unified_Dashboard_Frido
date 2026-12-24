import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ActionList from '../actions/ActionCard.jsx'
import { buildSupportActions } from './supportActionRules.js'
import { buildModel, orders7Of } from './supportModel.js'
import { ACTION_SUPPORT as A } from '../config/metricTargets.js'

// 14 days to 11 Dec 2026 of the cached /api/customer-support answer (trimmed).
// The real Support payload (one cached day) is a local-only fixture: it holds business data, so it is not committed. Without it the tests that need it are skipped.
const fixtureUrl = new URL('./fixtures/support-data-2026-12-11.json', import.meta.url)
const HAS_REAL = existsSync(fixtureUrl)
const real = HAS_REAL ? JSON.parse(readFileSync(fixtureUrl, 'utf8')) : null
const clone = o => JSON.parse(JSON.stringify(o))
const inputOf = (data, o = {}) => {
  const model = buildModel(data)
  return { data, model, latest: model.at(-1), prev: model.at(-8), grain: 'day', orders7: orders7Of(model), dayLoading: false, ...o }
}
const run = (data, o) => buildSupportActions(inputOf(data, o))
const ids = l => l.map(a => a.id)
const find = (l, id) => l.find(a => a.id === id)

describe.skipIf(!HAS_REAL)('support actions on the cached data (partial day off)', () => {
  const list = HAS_REAL ? run(real) : []
  it('fires first-reply, drivers, pending and missed calls', () => {
    expect(ids(list)).toEqual(expect.arrayContaining(['support:frt:Chat', 'support:pending:parent', 'support:missed']))
    expect(ids(list).some(i => i.startsWith('support:driver:'))).toBe(true)
  })
  it('chat first reply names the target and the busiest slot', () => {
    const a = find(list, 'support:frt:Chat')
    expect(a.problem).toMatch(/Chat agent first reply takes .* against a 15 min target/)
    expect(a.action).toMatch(/Add chat cover on Mon 11:00-12:00/)
    expect(a.owner).toBe('Support'); expect(a.button.kind).toBe('export')
  })
  it('the Order Status driver names its sub-reasons and links to Logistics; Issue With An Order names Fake Delivery Attempt', () => {
    const o = find(list, 'support:driver:order-status-query')
    expect(o.why).toMatch(/EDD/); expect(o.owner).toBe('Logistics'); expect(o.button.nav.page).toBe('logistics')
    const i = find(list, 'support:driver:issue-with-an-order')
    expect(i?.why).toMatch(/Fake Delivery Attempt/)
  })
  it('pending names groups over the share bar with counts, and exports the ageing table', () => {
    const a = find(list, 'support:pending:parent')
    expect(a.problem).toMatch(/Frido X-Squad/); expect(a.action).toMatch(/^Close these \d/)
    expect(a.severity).toBe('bad'); expect(a.button.kind).toBe('export'); expect(a.button.rows.length).toBeGreaterThan(1)
  })
  it('missed calls name hours, most missed first', () => {
    const a = find(list, 'support:missed')
    expect(a.problem).toMatch(/10:00 1,476/)
  })
  it('escalation is below materiality on the cached day (under 50 escalations)', () => { expect(ids(list)).not.toContain('support:escalation') })
  it('grey data checks: Unassigned bucket and Inbound first reply; owner Data, no impact', () => {
    for (const id of ['support:unassigned', 'support:inbound-frt']) { const a = find(list, id); expect(a.severity).toBe('data'); expect(a.owner).toBe('Data'); expect(a.impactInr).toBeNull() }
  })
  it('every card carries the support perm and a page nav', () => { for (const a of list) { expect(a.perm).toBe('customer:support'); expect(a.nav.page).toBe('customer-support') } })
  it('ranks bad before warn before data', () => {
    const order = { bad: 0, warn: 1, good: 2, data: 3 }, r = list.map(a => order[a.severity])
    expect(r).toEqual([...r].sort((a, b) => a - b))
  })
  it('renders on desktop and phone', () => {
    expect(renderToStaticMarkup(createElement(ActionList, { actions: list, phone: false }))).toContain('data-testid="action-card"')
    expect(renderToStaticMarkup(createElement(ActionList, { actions: list, phone: true }))).toContain('ac ph')
  })
})

describe.skipIf(!HAS_REAL)('partial day', () => {
  it('holds first-reply and escalation cards and says so in one grey card', () => {
    const l = run(real, { dayLoading: true })
    expect(ids(l)).not.toContain('support:frt:Chat')
    expect(find(l, 'support:partial').severity).toBe('data')
    expect(ids(l)).toContain('support:pending:parent') // not tied to the latest period
  })
})

describe.skipIf(!HAS_REAL)('does not fire / materiality', () => {
  it('first reply inside target stays silent', () => {
    const d = clone(real); d.tickets.forEach(r => { r.afrt_sum = 60 * (r.afrt_n || 0) })
    expect(ids(run(d)).some(i => i.startsWith('support:frt:'))).toBe(false)
  })
  it('a channel under the reply floor is not checked', () => {
    const d = clone(real); d.tickets.forEach(r => { r.afrt_n = 5 })
    expect(ids(run(d)).some(i => i.startsWith('support:frt:'))).toBe(false)
  })
  it('pending groups under the count or share floor are not named', () => {
    const d = clone(real); d.pendency.forEach(r => { r.n = 1 })
    expect(ids(run(d)).some(i => i.startsWith('support:pending:'))).toBe(false)
  })
  it('missed hours under the share floor stay silent', () => {
    const d = clone(real); d.callsHourly.forEach(r => { r.answered = r.total })
    expect(ids(run(d))).not.toContain('support:missed')
  })
  it('drivers: flat or small rises stay silent', () => {
    const d = clone(real); d.dispo7.forEach(r => { r.prev = r.cur })
    expect(ids(run(d)).some(i => i.startsWith('support:driver:'))).toBe(false)
    const e = clone(real); e.dispo7.forEach(r => { r.prev = Math.max(1, r.cur - (A.driverMinRise - 1)) })
    expect(ids(run(e)).some(i => i.startsWith('support:driver:'))).toBe(false)
  })
  it('escalation fires only with enough escalations and a rise of 0.3 pts', () => {
    const d = clone(real), m = buildModel(d), lk = m.at(-1).key, pk = m.at(-8).key
    d.tickets.filter(r => r.ch === 'All' && r.bucket === lk).forEach(r => { r.interactions = 2000; r.escalations = 80 })
    d.tickets.filter(r => r.ch === 'All' && r.bucket === pk).forEach(r => { r.interactions = 2000; r.escalations = 20 })
    const a = find(run(d), 'support:escalation')
    expect(a).toBeTruthy(); expect(a.problem).toMatch(/Escalations rose 3\.0 pts/)
    d.tickets.filter(r => r.ch === 'All' && r.bucket === lk).forEach(r => { r.escalations = A.escalationMinCount - 1 })
    expect(find(run(d), 'support:escalation')).toBeFalsy()
  })
})
