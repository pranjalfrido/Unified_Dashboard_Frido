// Logistics sub-tabs on phone / tablet: Performance · Cost · Courier allocation (live feedback 1, item 3).
// Same permission rules as the desktop sidebar and api/_permissionMap.js: Performance = the 'logistics' key; Cost =
// any Cost key ('logistics:cost' or logistics:cost:all|b2c|b2b), the key the middleware requires for /logistics-cost-data.json.
// Courier allocation has its own key, 'logistics:courier-alloc', the key the middleware requires for /alloc/*.json
// (granted separately from Cost Analytics so the two can be assigned independently). allowedTabs null = unrestricted
// (admin with NavAI, local preview).
export const COST_KEYS = ['logistics:cost:all', 'logistics:cost:b2c', 'logistics:cost:b2b']
export const hasCostAccess = allowedTabs => !allowedTabs || allowedTabs.includes('logistics:cost') || COST_KEYS.some(k => allowedTabs.includes(k))
export const hasCourierAllocAccess = allowedTabs => !allowedTabs || allowedTabs.includes('logistics:courier-alloc')
export const logisticsPhoneTabs = allowedTabs => {
  const hasPerf = !allowedTabs || allowedTabs.includes('logistics')
  const hasCost = hasCostAccess(allowedTabs)
  const hasAlloc = hasCourierAllocAccess(allowedTabs)
  return [hasPerf && { id: 'logistics', label: 'Performance' }, hasCost && { id: 'logistics-cost', label: 'Cost' }, hasAlloc && { id: 'courier-allocation', label: 'Courier allocation' }].filter(Boolean)
}
