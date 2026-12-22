import { useEffect, useState } from 'react'
import { authFetch } from '../authFetch.js'

// Product Cost drill-down requests (SKU detail, one shipment), shared by the laptop drawer (ProductCostDetail.jsx) and
// the phone SKU sheet (pcPhoneSku.jsx). Display only: POST /api/product-cost, nothing is written.
const API = import.meta.env.VITE_API_URL || ''
const post = body => authFetch(`${API}/api/product-cost`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => r.json().then(j => (r.ok ? j : Promise.reject(new Error(j.error || r.status)))))

// Answer stored with its key, so a new request shows "loading" until its own answer arrives.
export function useApi(key, body) {
  const [state, setState] = useState({ key: null, data: null, error: null })
  const [tick, setTick] = useState(0)   // phone "Try again": asks this request once more
  useEffect(() => {
    if (!key) return
    let live = true
    post(body).then(d => live && setState({ key, data: d, error: null }), e => live && setState({ key, data: null, error: e.message }))
    return () => { live = false }
  }, [key, tick]) // eslint-disable-line react-hooks/exhaustive-deps -- key covers the body
  const mine = key && state.key === key
  return { loading: !!key && !mine, data: mine ? state.data : null, error: mine ? state.error : null, retry: () => { setState({ key: null, data: null, error: null }); setTick(t => t + 1) } }
}
// Linking rule of a charge voucher to its goods invoice.
export const RULE = { L1: 'L1 same date', L2: 'L2 nearest', L3: 'L3 before Apr' }
