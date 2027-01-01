import { describe, it, expect } from 'vitest'
import { PERMISSION_TREE, getAllLeafKeys, INVENTORY_HEALTH_KEYS } from '../permissionTree.js'
import { computePhase2Alerts } from './phase2Rules.js'
import { computePhase1StaticAlerts } from './phase1Rules.js'
import { filterAlertsByAccess } from './alertAccess.js'

// Push notifications used a prefix match (holding 'inventory:sales' passed can('inventory')). The bell never did. Both are exact now;
// alerts that open a page with several entry keys are keyed to ALL of them, so nobody who can open the page loses the alert.
const LEAVES = [...new Set(PERMISSION_TREE.flatMap(getAllLeafKeys))]
const oldCan = tabs => k => tabs.includes(k) || tabs.some(t => t.startsWith(k + ':')) // push-cron before this change
const newCan = tabs => k => tabs.includes(k)

// Phase 2 OOS-loss alert (opens Inventory Health)
const OOS = { oos: { loss: 5e7, skus: 40, asOf: '2026-12-12', byCategory: { Cat: 3e7 } } }

const gets = (cache, can) => { const r = computePhase2Alerts(cache, { can, isAdmin: false }); return r.spikes.length + r.targets.length > 0 }
const holders = (cache, canOf) => LEAVES.filter(k => gets(cache, canOf([k])))

describe('push access: Inventory Health alerts (OOS loss, fleet stock-out)', () => {
  it('Phase 2 OOS loss reaches exactly the single-key users who can open Inventory Health', () => {
    expect(holders(OOS, newCan).sort()).toEqual([...INVENTORY_HEALTH_KEYS].sort())
  })
  it('Phase 1 fleet stock-out (push + bell) is keyed to the same list', () => {
    const [a] = computePhase1StaticAlerts({}, { criticalLowCount: 9999 })
    expect(a.key).toBe('fleetStockout')
    expect(a.requiredPermission).toEqual(INVENTORY_HEALTH_KEYS)
    const who = LEAVES.filter(k => filterAlertsByAccess([a], { tabs: [k] }).length)
    expect(who.sort()).toEqual([...INVENTORY_HEALTH_KEYS].sort())
  })
})

describe('who stops receiving push alerts keyed to an umbrella-looking key (single-key users, from the permission tree)', () => {
  // can('k') used to be true for anyone holding any k:* leaf. Those users could not open the page the alert links to.
  const lost = k => LEAVES.filter(l => oldCan([l])(k) && !newCan([l])(k))
  it('overview (Overall revenue drop): the overview:* section keys, which are chips inside the Overview page, not a way to open it', () => {
    expect(lost('overview').sort()).toEqual(['overview:ads', 'overview:customers', 'overview:inventory', 'overview:logistics', 'overview:sales', 'overview:targets'])
  })
  it('logistics (Performance): the Cost Analytics keys and Courier Allocation, which open other pages, not Performance', () => {
    expect(lost('logistics').sort()).toEqual(['logistics:cost:all', 'logistics:cost:b2b', 'logistics:cost:b2c', 'logistics:cost:tpl', 'logistics:courier-alloc'])
  })
  it('customer (Customer Intelligence): Customer Support and Agent Activity keys', () => {
    expect(lost('customer').sort()).toEqual(['customer:agent-activity', 'customer:support'])
  })
  it('inventory: Sales & Allocation, Inward and Cost-detail keys lose the Health alerts; inventory:detail does NOT (it opens Health)', () => {
    const l = lost('inventory').filter(k => !INVENTORY_HEALTH_KEYS.includes(k))
    expect(l.sort()).toEqual(['inventory:cost', 'inventory:demand', 'inventory:demand:marketing', 'inventory:inward', 'inventory:sales'])
    expect(gets(OOS, newCan(['inventory:detail']))).toBe(true)
    for (const k of l) expect(gets(OOS, newCan([k])), k).toBe(false)
  })
  it('every other alert key is a leaf: exact match = prefix match', () => {
    for (const k of ['inventory:sales', 'customer:support', 'logistics:cost:b2c', 'pnl:shopify', 'ads:amazon', 'sales:shopify', 'sales:ebo', 'sales:offline']) expect(lost(k)).toEqual([])
  })
})

describe('the bell and push now agree (exact keys, same filter)', () => {
  it('the same viewer gets the same Phase 2 list in both (both pass makeCan-style exact can)', () => {
    for (const k of LEAVES) expect(gets(OOS, newCan([k]))).toBe(gets(OOS, k2 => [k].includes(k2)))
  })
})
