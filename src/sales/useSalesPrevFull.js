import { useEffect, useMemo, useState } from 'react'
import { useSalesPrev } from '../overview/desktop/useSalesPrev.js'
import { mergePrevDetail } from './prevMerge.js'

const DETAILS = ['sales_detail']
// The previous period with the detail phase, asked for when the browser is idle (same request and cache key the Sales page makes, so it is made once).
// Used by the Overview's action cards: without the detail phase the channel and SKU rules have nothing to compare with.
export function useSalesPrevFull({ data, filters, prevLoaders, enabled = true }) {
  const fast = useSalesPrev(enabled ? data : null, filters, enabled ? prevLoaders : null)
  const [want, setWant] = useState(false)
  useEffect(() => {
    if (!enabled || !fast.prev) return undefined
    if (typeof window.requestIdleCallback === 'function') { const h = window.requestIdleCallback(() => setWant(true), { timeout: 2500 }); return () => window.cancelIdleCallback(h) }
    const t = setTimeout(() => setWant(true), 800); return () => clearTimeout(t)
  }, [enabled, fast.prev])
  const det = useSalesPrev(enabled ? data : null, filters, enabled ? prevLoaders : null, DETAILS, want)
  return useMemo(() => mergePrevDetail(fast, det), [fast, det])
}
