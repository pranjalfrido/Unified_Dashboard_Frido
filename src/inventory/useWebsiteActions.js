import { useMemo } from 'react'
import { usePublishActions } from '../actions/useActions.js'
import { buildWebsiteActions } from './websiteActionRules.js'
import { aspMapOf } from './inventoryActionRules.js'

// The Website vs warehouse action list, published for the Overview "Top actions" (page key 'website').
// oosRows (optional) give the ASP for the ₹ a week at risk; without them the SKU's sub-category median is not available and the cards show no ₹.
export function useWebsiteActions(skus, oosRows = null) {
  const list = useMemo(() => buildWebsiteActions({ skus: skus || [], asp: aspMapOf(oosRows, skus) }), [skus, oosRows])
  usePublishActions('website', list, '')
  return list
}
