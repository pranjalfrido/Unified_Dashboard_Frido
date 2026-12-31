import { useEffect, useState } from 'react'
import { authFetch } from '../authFetch.js'

// Month targets from /api/targets (session + overview:targets checked on the server). Fetched only when `enabled` (the person's access says so);
// 401 / 403 / any failure means "no targets": the caller falls back to today's card. Kept for the session.
let memo = null
export function useTargets(enabled) {
  const [t, setT] = useState(memo)
  useEffect(() => {
    if (!enabled || memo) return
    let off = false
    const API = import.meta.env.VITE_API_URL || ''
    authFetch(`${API}/api/targets`).then(r => (r.ok ? r.json() : null)).then(j => { if (j?.months) { memo = j; if (!off) setT(j) } }).catch(() => {})
    return () => { off = true }
  }, [enabled])
  return enabled ? t : null
}
export const resetTargetsMemo = () => { memo = null }
