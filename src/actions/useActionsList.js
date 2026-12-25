import { useMemo } from 'react'
import { usePublishedActions } from './useActions.js'
import { useActionsSummary } from './summaryActions.js'
import { panelList } from './panelModel.js'

// The list for the page being viewed (shared by the panel host, the Overview's Needs attention matching and tests).
export function useActionsList({ page, can }) {
  const published = usePublishedActions()
  const summary = useActionsSummary(page === 'overview')
  return useMemo(() => panelList({ page, published, summary, can }), [page, published, summary, can])
}
