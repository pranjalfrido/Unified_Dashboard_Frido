import { useEffect, useState } from 'react'
import { loadDataFile } from '../../dataCache.js'

// Last month's own file gives its full-month total. It is the file the Sales tab already reads for "Last month";
// loaded lazily (idle, only when the pace card is on screen) through the shared saved-copy cache, and only the two
// numbers needed are kept.
const lastMonthMemo = new Map()
export function useLastMonth(enabled, start, end) {
  const [state, setState] = useState(() => lastMonthMemo.get(start) || null)
  useEffect(() => {
    if (!enabled || !start || lastMonthMemo.has(start)) return
    let off = false
    const run = () => loadDataFile('/sales-data-lastmonth.json', { accept: j => j?.mtdStart === start && j?.mtdEnd === end }).then(j => {
      if (off || !j || j.mtdStart !== start || j.mtdEnd !== end) return
      const daily = (j.dailyArr || []).map(d => Object.entries(d).reduce((s, [k, v]) => (k !== 'date' && !k.endsWith('_o') && !k.endsWith('_u') && !k.endsWith('_net') && typeof v === 'number' ? s + v : s), 0))
      const v = { total: j.totalRev || 0, daily }
      lastMonthMemo.set(start, v); setState(v)
    }).catch(() => {})
    const idle = window.requestIdleCallback || (cb => setTimeout(cb, 300))
    const h = idle(run)
    return () => { off = true; ;(window.cancelIdleCallback || clearTimeout)(h) }
  }, [enabled, start, end])
  return enabled ? (state || lastMonthMemo.get(start) || null) : null
}
