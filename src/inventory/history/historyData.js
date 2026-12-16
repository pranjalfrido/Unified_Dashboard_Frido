// Historical inventory: requests (POST /api/inventory { mode: 'history' }, api/_inventoryHistory.js, admin only), the
// fetch hook, the Excel download and the colours. The maths is in historyMath.js (re-exported here).
import { useEffect, useRef, useState } from 'react'
import { authFetch } from '../../authFetch.js'
import { IC } from '../theme.jsx'
import { LONG_CHUNK, addDays, excelSheets } from './historyMath.js'

export * from './historyMath.js'
const API = import.meta.env.VITE_API_URL || ''

const memo = new Map()
export async function fetchHistory(body) {
  const key = JSON.stringify(body)
  if (memo.has(key)) return memo.get(key)
  const p = authFetch(`${API}/api/inventory`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'history', ...body }) })
    .then(async r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
  memo.set(key, p)
  p.catch(() => memo.delete(key))
  if (memo.size > 60) memo.delete(memo.keys().next().value)
  return p
}

// { data, error, loading } for one request; `enabled` false = nothing fetched. Debounced so typing in search or
// clicking several filters sends one request. `defer` waits for the browser to be idle first (summary after Health).
export function useHistory(body, enabled, { debounce = 350, defer = false } = {}) {
  const [state, setState] = useState({ key: null, data: null, error: null })
  const key = enabled ? JSON.stringify(body) : null
  const seq = useRef(0)
  useEffect(() => {
    if (!key) return
    const my = ++seq.current
    let idle = null
    const go = () => fetchHistory(JSON.parse(key)).then(
      data => { if (seq.current === my) setState({ key, data, error: null }) },
      error => { if (seq.current === my) setState({ key, data: null, error }) })
    const t = setTimeout(() => {
      if (defer && typeof window !== 'undefined' && window.requestIdleCallback) idle = window.requestIdleCallback(go, { timeout: 1500 })
      else go()
    }, debounce)
    return () => { clearTimeout(t); if (idle != null) window.cancelIdleCallback?.(idle) }
  }, [key, debounce, defer])
  // While a new request is on its way the last answer stays on screen (no flicker); error only for this request.
  return { data: state.data, error: state.key === key ? state.error : null, loading: !!key && state.key !== key }
}

// Chart / sparkline colours: Health's own (RTD = accent, RAW = t3, RAW blocked = the Blocked RAW card's amber).
export const DESK_COLORS = { get rtd() { return IC.acc }, get raw() { return IC.t3 }, get rawBlocked() { return IC.status.Low.c } }

export async function downloadExcel(view, body) {
  const parts = []
  for (let f = view.range.from; f <= view.range.to; f = addDays(f, LONG_CHUNK)) {
    const t = [addDays(f, LONG_CHUNK - 1), view.range.to].sort()[0]
    parts.push(await fetchHistory({ ...body, kind: 'long', from: f, to: t }))
  }
  const { s1, s2, s3 } = excelSheets(view, parts)
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s1), 'Master SKU x day')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s2), 'Facility x day')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s3), 'Long')
  XLSX.writeFile(wb, `historical_inventory_${view.range.from}_to_${view.range.to}.xlsx`)
}

