import { useEffect, useState } from 'react'
import { authFetch } from '../../authFetch.js'
import { loadDataFile } from '../../dataCache.js'

// The Logistics page's default is forward shipments only; the Overview's own logistics call mixes in RTO/reverse shipments, which
// is why its numbers did not match. This section loads the same forward data the Logistics page shows, for the same window.
const memo = new Map()
const MAX_AGE = 7 * 60 * 60 * 1000
export function useForwardLogistics(range) {
  const key = `${range.start}|${range.end}`
  const [st, setSt] = useState(() => ({ key, data: memo.get(key) || null, failed: false }))
  useEffect(() => {
    if (memo.has(key)) return
    let live = true
    const done = data => { memo.set(key, data); if (live) setSt({ key, data, failed: false }) }
    const accept = j => !!j?.current && j.dateRange?.start === range.start && j.dateRange?.end === range.end && (j.asOf ? Date.now() - new Date(j.asOf).getTime() : Infinity) <= MAX_AGE
    loadDataFile('/logistics-data-forward.json', { accept }).then(j => {
      if (accept(j)) return done(j.current)
      return authFetch(`${import.meta.env.VITE_API_URL || ''}/api/logistics`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ start: range.start, end: range.end, shipmentType: 'forward' }) })
        .then(r => (r.ok ? r.json() : Promise.reject(new Error('logistics'))))
        .then(done)
    }).catch(() => { if (live) setSt({ key, data: null, failed: true }) })
    return () => { live = false }
  }, [key, range.start, range.end])
  return st.key === key ? { data: st.data || memo.get(key) || null, failed: st.failed } : { data: memo.get(key) || null, failed: false }
}

