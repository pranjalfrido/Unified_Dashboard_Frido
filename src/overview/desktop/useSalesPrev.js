import { prevRange, usePrevPeriod } from '../usePrevPeriod.js'
import { prevSummary } from './salesTrendData.js'

// The previous period's sales summary for the desktop Overview. Every caller uses the same key, so the request is made
// once and shared (usePrevPeriod keeps one in-flight promise and one session copy per key).
export function useSalesPrev(data, filters, prevLoaders) {
  const pr = prevRange(filters?.start, filters?.end)
  const sig = JSON.stringify(Object.fromEntries(Object.entries(filters || {}).filter(([k]) => k !== 'start' && k !== 'end')))
  const st = usePrevPeriod(
    prevLoaders && pr ? `salesD2:${pr.start}:${pr.end}:${sig}` : null,
    async () => prevSummary(await prevLoaders.sales(pr.start, pr.end), pr),
    { ready: !!data },
  )
  return { pr, prev: st.value, loading: st.status === 'loading', failed: st.status === 'error' }
}
