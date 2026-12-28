// Sales > D2C > Today's hourly sales: client side of /api/bq { phase: 'd2c_hourly' } (api/_d2cHourly.js).
// Pure helpers only, so they can be unit-tested without React.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'react-router-dom'
import { authFetch } from '../../../authFetch.js'

const API = import.meta.env?.VITE_API_URL || ''

export const HOURLY_PATH = '/sales/shopify/hourly'
export const HOURLY_NAV = { page: 'sales', sub: 'shopify', sub2: 'hourly' }
export const REFRESH_MS = 5 * 60 * 1000

export const todayIST = (now = new Date()) => new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10)
// Hour (0-23) and "HH:MM" in IST of an ISO timestamp.
export const istHour = iso => (iso ? new Date(new Date(iso).getTime() + 330 * 60000).getUTCHours() : null)
export const istClock = iso => {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() + 330 * 60000)
  const h = d.getUTCHours(), m = d.getUTCMinutes()
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
export const hourLabel = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`
export const hourRange = h => `${hourLabel(h)}–${hourLabel((h + 1) % 24)}`
export const shortDate = ymd => {
  if (!ymd) return ''
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

// % change; null when there is no base to compare against.
export const pct = (cur, prev) => (prev ? (cur - prev) / Math.abs(prev) * 100 : null)

// The hours to draw. For today, hours after the latest order are left empty (null), not zero,
// and the hour holding the cutoff is flagged as still in progress.
export function hourRows(data) {
  if (!data?.hours) return []
  const lastHour = data.isToday ? (istHour(data.cutoff) ?? -1) : 23 // -1: no orders yet today
  let cum = 0, prevCum = 0
  return data.hours.map(h => {
    const live = h.hour <= lastHour
    if (live) cum += h.rev
    prevCum += h.prevRev
    return {
      ...h,
      label: hourLabel(h.hour),
      live,
      inProgress: data.isToday && h.hour === lastHour,
      curRev: live ? h.rev : null,
      curOrders: live ? h.orders : null,
      aov: h.orders ? h.rev / h.orders : 0,
      cum: live ? cum : null,
      prevCum,
      delta: live ? pct(h.rev, h.prevRev) : null,
    }
  })
}

// Rows for the hourly table: only hours that have happened (or had sales yesterday on a past date).
export const tableRows = rows => rows.filter(r => r.live && (r.orders || r.prevOrders || r.inProgress))

// Share of a list's total, for the split bars.
export const withShare = (list, key = 'rev') => {
  const tot = (list || []).reduce((a, x) => a + (x[key] || 0), 0)
  return (list || []).map(x => ({ ...x, share: tot ? (x[key] || 0) / tot * 100 : 0 }))
}

// Browser-side cache of d2c_hourly answers, keyed date|store. Switching Overall / MyFrido / Mobility reads from here, so it
// is instant like the D2C tab: once the shown store has loaded, the other two are fetched in the background. Today's
// answers count as fresh for REFRESH_MS (the API caches for the same time); an older one is shown at once and refreshed.
const hourlyCache = new Map() // key -> { data, at }
const inflight = new Map() // key -> Promise<data>
const cacheKey = (date, sub) => `${date}|${sub || ''}`
const isFresh = (hit, date) => !!hit && (date !== todayIST() || Date.now() - hit.at < REFRESH_MS)

function fetchHourly(date, sub, nocache = false) {
  const key = cacheKey(date, sub)
  if (!nocache && inflight.has(key)) return inflight.get(key)
  const p = (async () => {
    const res = await authFetch(`${API}/api/bq`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phase: 'd2c_hourly', date, sub, ...(nocache ? { nocache: true } : {}) }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
    hourlyCache.set(key, { data: body, at: Date.now() })
    if (hourlyCache.size > 30) hourlyCache.delete(hourlyCache.keys().next().value)
    return body
  })()
  inflight.set(key, p)
  p.then(() => {}, () => {}).finally(() => { if (inflight.get(key) === p) inflight.delete(key) })
  return p
}

// Fetch the other stores for this day in the background (skips any already fresh or on the way).
function prefetchStores(date, sub) {
  for (const [s] of HOURLY_STORES) {
    if (s === (sub || '')) continue
    const key = cacheKey(date, s)
    if (!isFresh(hourlyCache.get(key), date) && !inflight.has(key)) fetchHourly(date, s).catch(() => {})
  }
}

export function useD2CHourly(date, sub) {
  const [state, setState] = useState(() => {
    const hit = hourlyCache.get(cacheKey(date, sub))
    return hit ? { loading: false, error: null, data: hit.data, at: hit.at } : { loading: true, error: null, data: null }
  })
  const seq = useRef(0)
  // force: skip the browser cache (auto-refresh); nocache: also skip the API cache (Refresh button).
  const load = useCallback(async ({ force = false, nocache = false } = {}) => {
    const my = ++seq.current
    const hit = hourlyCache.get(cacheKey(date, sub))
    if (hit && !nocache) {
      setState({ loading: false, error: null, data: hit.data, at: hit.at })
      if (!force && isFresh(hit, date)) { prefetchStores(date, sub); return }
    }
    setState(s => ({ ...s, loading: true, error: null }))
    try {
      const body = await fetchHourly(date, sub, nocache)
      if (my !== seq.current) return
      setState({ loading: false, error: null, data: body, at: hourlyCache.get(cacheKey(date, sub))?.at || Date.now() })
      prefetchStores(date, sub)
    } catch (e) {
      if (my === seq.current) setState(s => ({ ...s, loading: false, error: String(e.message || e) }))
    }
  }, [date, sub])

  useEffect(() => { load() }, [load])

  // Today only: refresh every 5 minutes while the tab is visible (the API caches for 5 minutes too).
  const isToday = date === todayIST()
  useEffect(() => {
    if (!isToday) return undefined
    const t = setInterval(() => { if (document.visibilityState === 'visible') load({ force: true }) }, REFRESH_MS)
    return () => clearInterval(t)
  }, [isToday, load])

  return { ...state, reload: () => load({ nocache: true }) }
}

// Today only: where the day lands if the rest of it runs at yesterday's pattern (yesterday's full day × today/yesterday so far).
export const paceFor = data => {
  const t = data?.totals
  if (!data?.isToday || !t?.cmp?.rev || !t?.prevFull?.rev) return null
  return t.prevFull.rev * t.cur.rev / t.cmp.rev
}

// Peak hour and the hour with the biggest ₹ gain over yesterday (finished hours only).
export function hourHighlights(rows) {
  const done = rows.filter(r => r.live && !r.inProgress && (r.rev || r.prevRev))
  if (!done.length) return { peak: null, gain: null, drop: null }
  const peak = done.reduce((a, r) => (r.rev > a.rev ? r : a))
  const byDiff = [...done].sort((a, b) => (b.rev - b.prevRev) - (a.rev - a.prevRev))
  const gain = byDiff[0].rev > byDiff[0].prevRev ? byDiff[0] : null
  const last = byDiff[byDiff.length - 1]
  const drop = last.rev < last.prevRev ? last : null
  return { peak, gain, drop }
}

// ── Date + store live in the URL (?d=2026-12-24&store=Mobility) so the app header's date control and the page agree,
// and a link can be shared. Anything invalid falls back to today / Overall.
export const HOURLY_STORES = [['', 'Overall'], ['MyFrido', 'MyFrido'], ['Mobility', 'Mobility']]
export function useHourlyParams() {
  const [sp, setSp] = useSearchParams()
  const today = todayIST()
  const d = sp.get('d')
  const date = d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today && d >= '2024-01-01' ? d : today
  const st = sp.get('store')
  const store = st === 'MyFrido' || st === 'Mobility' ? st : ''
  const set = (k, v, blank) => setSp(prev => { const n = new URLSearchParams(prev); if (!v || v === blank) n.delete(k); else n.set(k, v); return n }, { replace: true })
  return { date, store, today, isToday: date === today, setDate: v => set('d', v, today), setStore: v => set('store', v, '') }
}

// ── Sync status shared with the app header's Live pill (the page publishes, the header reads).
let status = { cutoff: null, error: null, isToday: true, date: null, at: null, loading: false }
const statusSubs = new Set()
export function publishHourlyStatus(next) {
  status = { ...status, ...next }
  statusSubs.forEach(f => f())
}
export const useHourlyStatus = () => useSyncExternalStore(f => { statusSubs.add(f); return () => statusSubs.delete(f) }, () => status)

// The app header's Refresh and the channel strip's Export (desktop) act on the page that is open: it registers its handlers here.
let actions = { reload: null, exportCsv: null, ask: null }
export function registerHourlyActions(next) { actions = { ...actions, ...next }; return () => { actions = { reload: null, exportCsv: null, ask: null } } }
export const reloadHourly = () => actions.reload?.()
export const exportHourly = () => actions.exportCsv?.()
export const askHourly = () => actions.ask?.()
export const canAskHourly = () => !!actions.ask
