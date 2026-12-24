import { useMemo } from 'react'
import { usePublishActions } from '../actions/useActions.js'
import { buildWebsiteActions } from './websiteActionRules.js'

// The Website vs warehouse action list, published for the Overview "Top actions" (page key 'website').
export function useWebsiteActions(skus) {
  const list = useMemo(() => buildWebsiteActions({ skus: skus || [] }), [skus])
  usePublishActions('website', list, '')
  return list
}
