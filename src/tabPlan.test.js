// Team members save (api/_tabPlan.js, one NavAI permission 1 Jan 2027): retired keys are kept as they were, never added;
// NavAI ('ask') only by the NavAI owners.
import { describe, it, expect } from 'vitest'
import { planTabs, RETIRED } from '../api/_tabPlan.js'
import { RETIRED_KEYS } from './permissionTree.js'

describe('planTabs', () => {
  it('the retired list matches the permission tree', () => { expect([...RETIRED].sort()).toEqual([...RETIRED_KEYS].sort()) })
  it('a save without the retired keys (the editor no longer shows them) keeps them', () => {
    const had = ['ask', 'overview', 'overview:targets', 'cs:escalation', 'sales:all']
    const p = planTabs(had, ['ask', 'overview', 'sales:all', 'inventory'], true)
    expect(p.want.sort()).toEqual(['ask', 'cs:escalation', 'inventory', 'overview', 'overview:targets', 'sales:all'])
    expect(p.add).toEqual(['inventory']); expect(p.drop).toEqual([])
  })
  it('a retired key is never added, even if sent', () => {
    const p = planTabs(['ask'], ['ask', 'ask:sql', 'ask:files', 'overview:targets', 'cs:escalation'], true)
    expect(p.want).toEqual(['ask']); expect(p.add).toEqual([])
  })
  it('NavAI stays as it was unless a NavAI owner saves', () => {
    expect(planTabs(['sales:all'], ['sales:all', 'ask'], false).want).toEqual(['sales:all'])
    expect(planTabs(['ask', 'sales:all'], ['sales:all'], false).want.sort()).toEqual(['ask', 'sales:all'])
    expect(planTabs(['sales:all'], ['sales:all', 'ask'], true).add).toEqual(['ask'])
    expect(planTabs(['ask', 'sales:all'], ['sales:all'], true).drop).toEqual(['ask'])
  })
  it('ordinary keys are added and removed as sent', () => {
    const p = planTabs(['sales:all', 'logistics'], ['sales:all', 'pnl:all'], false)
    expect(p.add).toEqual(['pnl:all']); expect(p.drop).toEqual(['logistics'])
  })
})
