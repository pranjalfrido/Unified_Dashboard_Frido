import { useEffect, useState } from 'react'
import { authFetch } from '../authFetch.js'

// Ads Campaigns table (new desktop layout): one light POST /api/bq { adsCampaigns, start, end } per range (the campaigns SELECT only, not the
// whole fast phase). Cached in the browser session. State is keyed by range, so a stale answer is never shown for another range.
const API = import.meta.env.VITE_API_URL || ''
const SS = 'ads.campaigns.v1.'

export function useAdsCampaigns(start, end, enabled = true) {
  const key = `${start}|${end}`
  const [state, setState] = useState(() => {
    try { const v = sessionStorage.getItem(SS + key); if (v) return { key, status: 'ready', campaigns: JSON.parse(v) } } catch { /* storage blocked */ }
    return { key: null, status: 'idle', campaigns: [] }
  })
  const [tries, setTries] = useState(0)   // Try again on the failed card
  const retry = () => { try { sessionStorage.removeItem(SS + key) } catch { /* storage blocked */ } setState({ key: null, status: 'idle', campaigns: [] }); setTries(n => n + 1) }
  useEffect(() => {
    if (!enabled || !start || !end) return
    let gone = false
    let cached = null
    try { cached = sessionStorage.getItem(SS + key) } catch { /* storage blocked */ }
    if (cached) { queueMicrotask(() => { if (!gone) setState({ key, status: 'ready', campaigns: JSON.parse(cached) }) }); return () => { gone = true } }
    authFetch(`${API}/api/bq`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adsCampaigns: true, start, end }) })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(j => {
        if (gone) return
        try { sessionStorage.setItem(SS + key, JSON.stringify(j.campaigns || [])) } catch { /* quota */ }
        setState({ key, status: 'ready', campaigns: j.campaigns || [] })
      })
      .catch(() => { if (!gone) setState({ key, status: 'error', campaigns: [] }) })
    return () => { gone = true }
  }, [key, enabled, tries]) // eslint-disable-line react-hooks/exhaustive-deps -- key = start|end
  return state.key === key ? { ...state, retry } : { key, status: enabled ? 'loading' : 'idle', campaigns: [], retry }
}
