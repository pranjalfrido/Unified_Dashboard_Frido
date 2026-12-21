import { useEffect, useState } from 'react'
import { authFetch } from '../../authFetch.js'
import { loadDataFile } from '../../dataCache.js'

// The Logistics page's default is forward shipments only; the Overview's own logistics call mixes in RTO/reverse shipments.
// This loads the same forward data the Logistics page shows, for the matured window.
// Result: { data, failed, matured, shown }
//   matured = true  -> data is for the matured window `shown` (cache file for that exact window, or a live call)
//   matured = false -> the live call was not available; data is the cached file's own (recent, still-open) window `shown`,
//                      so callers must label it as such and must not colour or alert from it.
const memo = new Map()
const MAX_AGE = 7 * 60 * 60 * 1000
const same = (a, b) => a?.start === b.start && a?.end === b.end

export const useForwardLogistics = (range, enabled = true) => useShipmentLogistics(range, 'forward', enabled)
export const useReverseLogistics = (range, enabled = true) => useShipmentLogistics(range, 'reverse', enabled)

// type: 'forward' | 'reverse' - the same split as the Logistics page's Shipment Direction filter.
// enabled=false: nothing is fetched (the Overview's Logistics section is off for this person).
export function useShipmentLogistics(range, type = 'forward', enabled = true) {
  const key = `${type}|${range.start}|${range.end}`
  const [st, setSt] = useState(() => ({ key, res: memo.get(key) || null, failed: false }))
  const [tries, setTries] = useState(0)   // Try again on a failed card: refetch just this one
  useEffect(() => {
    if (!enabled || memo.has(key)) return
    let live = true
    const done = res => { memo.set(key, res); if (live) setSt({ key, res, failed: false }) }
    const accept = j => !!j?.current && same(j.dateRange, range) && (j.asOf ? Date.now() - new Date(j.asOf).getTime() : Infinity) <= MAX_AGE
    loadDataFile(`/logistics-data-${type}.json`, { accept }).catch(() => null).then(j => {
      if (j && accept(j)) return done({ data: j.current, matured: true, shown: { start: range.start, end: range.end } })
      return authFetch(`${import.meta.env.VITE_API_URL || ''}/api/logistics`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ start: range.start, end: range.end, shipmentType: type }) })
        .then(r => (r.ok ? r.json() : Promise.reject(new Error('logistics'))))
        .then(data => done({ data, matured: true, shown: { start: range.start, end: range.end } }))
        .catch(() => {
          // Live call unavailable: fall back to whatever the cache file holds, labelled with its own dates, never as matured.
          if (j?.current && j.dateRange?.start) return done({ data: j.current, matured: false, shown: { start: j.dateRange.start, end: j.dateRange.end } })
          if (live) setSt({ key, res: null, failed: true })
        })
    })
    return () => { live = false }
  }, [key, range.start, range.end, type, tries, enabled]) // eslint-disable-line react-hooks/exhaustive-deps -- range is fully described by start/end
  const res = (st.key === key ? st.res : null) || memo.get(key) || null
  const retry = () => { setSt({ key, res: null, failed: false }); setTries(n => n + 1) }
  return { data: res?.data || null, matured: !!res?.matured, shown: res?.shown || null, failed: st.key === key ? st.failed : false, retry }
}
