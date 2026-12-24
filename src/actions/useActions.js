import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { publishActions, subscribeActions, actionsVersion, publishedActions } from './actionsStore.js'

// A page computes its list with its own useMemo(() => rankActions(buildXActions(data)), [data]) and publishes it here, so the Overview
// "Top actions" can reach it. Kept after the page closes (memory only, this session). `range` = the page's date-range label shown on the card.
export function usePublishActions(pageKey, list, range = '') {
  useEffect(() => { publishActions(pageKey, list, { range }) }, [pageKey, list, range])
}

// Overview: every action the pages have published so far.
export function usePublishedActions() {
  const v = useSyncExternalStore(subscribeActions, actionsVersion)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `v` is the store's change counter
  return useMemo(() => publishedActions(), [v])
}
