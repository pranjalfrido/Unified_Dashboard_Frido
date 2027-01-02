import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, Suspense } from 'react'
import { lazyRetry } from './lazyRetry.js'
import { useIsMobile, useBreakpoint } from './responsive/useBreakpoint.js'
import { createPortal } from 'react-dom'
import { IC, getDefaultDates } from './inventory/theme.jsx'
import LoadingOverlay from './LoadingOverlay.jsx'
import { SkeletonStack, CardError, MSkeletonStack } from './shell/Skeleton.jsx'
import InventoryHealthPage from './inventory/InventoryHealthPage.jsx'
import StaleStockBanner from './inventory/StaleStockBanner.jsx'
import { istLabel } from './inventory/stockFreshness.js'
import { HealthFilterSidebar } from './inventory/InventoryHealthPage.jsx'
import { SalesFilterSidebar } from './inventory/SalesAllocationPage.jsx'
import SalesAllocationPage from './inventory/SalesAllocationPage.jsx'
import InwardPage from './inventory/InwardPage.jsx'
import IncomingPage from './inventory/IncomingPage.jsx'
import { useInwardData, useIncomingData, inwardFilterCount } from './inventory/useInward.js'
import { thisMonthRange, fmtUnits, fmtRange } from './inventory/inwardUtils.js'
import InvTabletBar from './inventory/mobile/InvTabletBar.jsx'
import { InventoryFrameV2 } from './inventory/desktop/frame/InventoryFrameV2.jsx'
import { fmtDay, fmtIstTime } from './inventory/desktop/shared/ivFormat.js'
import { authFetch } from './authFetch.js'
import { loadDataFile } from './dataCache.js'
import { demandAccess } from './demand/access.js'
import { canOpenDemand, isMarketingOnly } from './demand/ui/marketingLink.js'
import { ProductSourceChip } from './inventory/ProductSourceFilter.jsx'
import { SOURCE_KEY, sourceOfFilters, withSource, matchesSource, countBySource, readSourceFromUrl, writeSourceToUrl } from './productSource.js'
const DemandPlanPage = lazyRetry(() => import('./demand/ui/DemandPlanPage.jsx'))

// Inventory Health's Avg Sale/DOI always use useEndpoint's default trailing-7-day window
// (getDefaultDates()) — no visible date picker for that tab, so those numbers always read
// as "current state" rather than something a stale filter could quietly leave stuck on an old range.

function IconTab({ icon, label, active, onClick }) {
  const [hover, setHover] = useState(false)
  const [pos, setPos] = useState(null)
  const btnRef = useRef(null)

  // Portaled to document.body instead of an absolutely-positioned sibling — this tab now
  // lives inside FilterSidebar, which needs overflow:hidden for its collapse/expand width
  // transition. A same-context tooltip gets clipped by that overflow (and can render behind
  // sidebar content); a portal escapes it entirely, same technique SearchableMultiSelect
  // uses for its dropdown panel.
  const showTooltip = () => {
    const r = btnRef.current?.getBoundingClientRect()
    if (r) setPos({ top: r.bottom + 6, left: r.left + r.width / 2 })
    setHover(true)
  }

  return (
    <div style={{ position: 'relative' }} onMouseEnter={showTooltip} onMouseLeave={() => setHover(false)}>
      <button ref={btnRef} onClick={onClick}
        style={{
          width: 34, height: 34, borderRadius: 7, cursor: 'pointer', fontSize: 15, display: 'flex',
          alignItems: 'center', justifyContent: 'center',
          background: active ? IC.accDim : 'transparent',
          color: active ? IC.t1 : IC.t3,
          border: active ? `1px solid ${IC.accBorder}` : '1px solid transparent',
        }}>
        {icon}
      </button>
      {hover && pos && createPortal(
        <div style={{
          position: 'fixed', top: pos.top, left: pos.left, transform: 'translateX(-50%)',
          background: IC.surfaceHi, border: `1px solid ${IC.border2}`, borderRadius: 6, padding: '4px 9px',
          fontSize: 11, color: IC.t1, whiteSpace: 'nowrap', zIndex: 500, boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
        }}>
          {label}
        </div>,
        document.body
      )}
    </div>
  )
}

// Mobile tab button — icon + label text stacked, used inside the filter drawer
function MobileTab({ icon, label, active, onClick }) {
  return (
    <button onClick={onClick} style={{
      flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
      padding: '8px 4px', borderRadius: 10, cursor: 'pointer', border: 'none',
      background: active ? IC.accDim : 'transparent',
      color: active ? IC.t1 : IC.t3,
      fontWeight: active ? 700 : 500, fontSize: 10, lineHeight: 1.2, transition: 'background .15s',
    }}>
      <span style={{ fontSize: 18 }}>{icon}</span>
      <span style={{ whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

// Sub-tab switcher (Health/Sales/Inward/Incoming) — rendered at the top of each sub-page's own
// FilterSidebar instead of as a second horizontal bar above the page, so the Inventory tab
// matches Logistics's layout convention: one top bar (title + date), everything else lives
// in the left column.
function SubTabSwitcher({ tab, setTab, isMobile, showInward, showDemand }) {
  if (isMobile) {
    return (
      <div style={{ display: 'flex', gap: 4, background: IC.page, borderRadius: 12, padding: 4, marginBottom: 14 }}>
        <MobileTab icon="📦" label="Health" active={tab === 'health'} onClick={() => setTab('health')} />
        <MobileTab icon="📊" label="Sales & Alloc" active={tab === 'sales'} onClick={() => setTab('sales')} />
        {showInward && <MobileTab icon="📥" label="Inward" active={tab === 'inward'} onClick={() => setTab('inward')} />}
        {showInward && <MobileTab icon="🚚" label="POs" active={tab === 'incoming'} onClick={() => setTab('incoming')} />}
        {showDemand && <MobileTab icon="📈" label="Demand" active={tab === 'demand'} onClick={() => setTab('demand')} />}
      </div>
    )
  }
  return (
    <div style={{ display: 'inline-flex', gap: 2, background: IC.surface, border: `1px solid ${IC.border}`, borderRadius: 10, padding: 3, marginBottom: tab === 'inward' ? 0 : 12 }}>
      <IconTab icon="📦" label="Inventory Health" active={tab === 'health'} onClick={() => setTab('health')} />
      <IconTab icon="📊" label="Sales & Allocation" active={tab === 'sales'} onClick={() => setTab('sales')} />
      {showInward && <IconTab icon="📥" label="Inward" active={tab === 'inward'} onClick={() => setTab('inward')} />}
      {showInward && <IconTab icon="🚚" label="POs" active={tab === 'incoming'} onClick={() => setTab('incoming')} />}
      {showDemand && <IconTab icon="📈" label="Demand planning" active={tab === 'demand'} onClick={() => setTab('demand')} />}
    </div>
  )
}

// `enabled` gates the auto-fetch effect so an inactive tab's endpoint doesn't hit BigQuery
// at all until the user actually switches to it — previously all 3 sub-tabs' endpoints
// fired on every page load regardless of which tab was visible, tripling query volume.
function useEndpoint(path, extraFilters, enabled = true) {
  const def = getDefaultDates()
  const [dateFilters, setDateFilters] = useState({ start: def.start, end: def.end })
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const reqIdRef = useRef(0)
  // The initial range guesses `end = today`, since we don't know the pipeline's actual
  // latest complete sales date until the first response comes back. Once it does, snap
  // the range to end on lastSalesDateConsidered (today's data is usually partial) instead
  // — but only on that first auto-correction, so a user's own later date-picker edits or
  // Refresh clicks aren't silently overridden.
  const API = import.meta.env.VITE_API_URL || ''

  const fetchData = useCallback(async (body) => {
    const reqId = ++reqIdRef.current
    setLoading(true)
    setError(null)
    try {
      const res = await authFetch(`${API}${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`)
      const json = await res.json()
      if (reqId !== reqIdRef.current) return
      setData(json)
    } catch (e) { if (reqId === reqIdRef.current) setError(e.message) }
    finally { if (reqId === reqIdRef.current) setLoading(false) }
  }, [API, path])

  useEffect(() => {
    if (!enabled) return
    fetchData({ ...dateFilters, ...extraFilters })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, dateFilters.start, dateFilters.end, JSON.stringify(extraFilters), fetchData])

  return { dateFilters, setDateFilters, data, loading, error, fetchData }
}

// Fetches a pre-computed static JSON from Vercel CDN (~100-200ms, no cold start).
// Falls back to live API POST when: file is stale/missing, user picks a different date
// range, OR any sidebar filter is active (static file holds unfiltered data only).
function useStatic(staticPath, fallbackApiPath, fallbackBody = {}, enabled = true) {
  const def = getDefaultDates()
  const [dateFilters, setDateFilters] = useState({ start: def.start, end: def.end })
  const [data, setData] = useState(null)
  // Stale-number rule (src/staleGate.js): which request `data` answers: 'static' (the pre-built file, re-cut client-side for any range inside
  // its window) or the key of a live request (range + filters). Returned only while it still answers what is asked for now.
  const [dataKey, setDataKey] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const reqIdRef = useRef(0)
  const cachedRangeRef = useRef(null) // { start, end } of the static file's date range
  const [cachedRange, setCachedRange] = useState(null) // the same, as state (read while rendering)
  const cachedDataRef = useRef(null)  // the raw static JSON, so we can restore it when filters are cleared
  const dataRef = useRef(null)        // what `data` holds now (read by the quiet swap of a changed static file)
  dataRef.current = data
  const fallbackBodyRef = useRef(fallbackBody)
  const API = import.meta.env.VITE_API_URL || ''

  // Always keep ref current so fetchFromAPI sees latest filters without stale closure
  fallbackBodyRef.current = fallbackBody

  // True when ANY sidebar filter value is non-empty. `alwaysPresentKeys` are structural
  // params (momentumWindow, topN, etc.) that are always sent regardless of user selection
  // and must not count as "active filters" that bypass the cache.
  const alwaysPresentKeys = new Set(['momentumWindow', 'topN'])
  const hasActiveFilters = (body) => Object.entries(body).some(([k, v]) => {
    if (alwaysPresentKeys.has(k)) return false
    return Array.isArray(v) ? v.length > 0 : v != null && v !== false && v !== ''
  })

  // Hits the live API directly with the current date range + all active filters
  const fetchFromAPI = useCallback(async (start, end) => {
    const reqId = ++reqIdRef.current
    const bodyStr = JSON.stringify(fallbackBodyRef.current)
    setLoading(true); setError(null)
    try {
      const res = await authFetch(`${API}${fallbackApiPath}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start, end, ...fallbackBodyRef.current }),
      })
      if (!res.ok) throw new Error(`API error ${res.status}`)
      const json = await res.json()
      if (reqId !== reqIdRef.current) return
      setData(json)
      setDateFilters({ start, end })
      let keyStart = start, keyEnd = end
      if (json.lastSalesDateConsidered) {
        const correctedEnd = json.lastSalesDateConsidered
        const rangeDays = Math.round((new Date(end) - new Date(start)) / 86400000)
        const correctedStart = new Date(correctedEnd)
        correctedStart.setDate(correctedStart.getDate() - rangeDays)
        keyStart = correctedStart.toISOString().slice(0, 10); keyEnd = correctedEnd
        setDateFilters({ start: keyStart, end: keyEnd })
      }
      setDataKey(`${keyStart}|${keyEnd}|${bodyStr}`)
    } catch (e2) { if (reqId === reqIdRef.current) setError(e2.message) }
    finally { if (reqId === reqIdRef.current) setLoading(false) }
  }, [API, fallbackApiPath])

  // Initial load: try static file first
  const fetchData = useCallback(async () => {
    const reqId = ++reqIdRef.current
    setLoading(true); setError(null)
    try {
      // Saved copy (src/dataCache.js): shown at once while it passes the same age rule; a changed file replaces it quietly.
      const usable = j => !!j && !j._placeholder && !!j.asOf && Date.now() - new Date(j.asOf).getTime() <= 30 * 24 * 60 * 60 * 1000
      const decode = j => {
        // Decode columnar rawRows with string interning (cols + dict + data → array-of-objects)
        if (j.rawRowsCols && j.rawRowsData) {
          const cols = j.rawRowsCols
          const dict = j.rawRowsDict || {}
          const strColCount = j.rawRowsDict ? Object.keys(dict).length : 0
          j.rawRows = j.rawRowsData.map(r => {
            const o = {}
            cols.forEach((c, i) => {
              o[c] = i < strColCount ? dict[c][r[i]] : r[i]
            })
            return o
          })
          j.hasProductSource = cols.includes('productSource')   // an older cache file has no source column: a Product source choice then asks the live API instead
          delete j.rawRowsCols; delete j.rawRowsDict; delete j.rawRowsData
        }
        return j
      }
      const json = await loadDataFile(staticPath, {
        accept: usable,
        onFresh: j => {
          if (!usable(j)) return
          const showing = dataRef.current === cachedDataRef.current // still on the default view: swap it in
          decode(j)
          cachedDataRef.current = j
          if (showing) { setData(j); setDataKey('static') }
        },
      })
      if (!json) throw new Error('static file missing')
      if (reqId !== reqIdRef.current) return
      if (!usable(json)) throw new Error('static file stale or placeholder')
      decode(json)
      cachedDataRef.current = json
      setData(json)
      setDataKey('static')
      // end = max(order_date) - 1 (last complete day), start = end - 6 → 7-day window (default view)
      const lastSales = json.lastSalesDate || getDefaultDates().end
      const endD = new Date(lastSales + 'T00:00:00Z')
      endD.setUTCDate(endD.getUTCDate() - 1) // subtract 1: partial day excluded
      const startD = new Date(endD); startD.setUTCDate(startD.getUTCDate() - 6)
      const toLocal = d => d.toISOString().slice(0, 10)
      // Full data window from cache (may be wider than default 7-day view)
      const fullDataStart = json.dateRange?.start || toLocal(startD)
      const fullDataEnd = toLocal(endD)
      cachedRangeRef.current = { start: toLocal(startD), end: toLocal(endD), dataStart: fullDataStart, dataEnd: fullDataEnd }
      setCachedRange(cachedRangeRef.current)
      setDateFilters({ start: toLocal(startD), end: toLocal(endD) })
    } catch {
      if (cachedDataRef.current) return // static loaded fine already
      const { start, end } = getDefaultDates()
      if (reqId !== reqIdRef.current) return
      setLoading(false)
      fetchFromAPI(start, end)
      return
    }
    if (reqId === reqIdRef.current) setLoading(false)
  }, [staticPath, fetchFromAPI])

  const initialFetchedRef = useRef(false)
  useEffect(() => {
    if (!enabled) return
    if (initialFetchedRef.current) return
    initialFetchedRef.current = true
    fetchData()
  }, [enabled, fetchData])

  // When date range changes: use cache if range falls within cached data window, else hit API
  const prevDateRef = useRef(null)
  useEffect(() => {
    if (!enabled || !initialFetchedRef.current) return
    const { start, end } = dateFilters
    const prev = prevDateRef.current
    if (prev && prev.start === start && prev.end === end) return
    prevDateRef.current = { start, end }
    const cached = cachedRangeRef.current
    if (!cached) return
    const withinCache = start >= (cached.dataStart || cached.start) && end <= (cached.dataEnd || cached.end)
    // If cache has rawRows and selected range is within the cached window, use client-side filtering.
    // If outside the cache window (e.g. prior FY), fall through to BQ API.
    if (cachedDataRef.current?.rawRows && withinCache) {
      setData(cachedDataRef.current); setDataKey('static')
      return
    }
    // No rawRows, or range is outside cache — fall back to API
    if (!cachedDataRef.current?.rawRows && (withinCache || (cached.start === start && cached.end === end && !hasActiveFilters(fallbackBodyRef.current)))) {
      if (cachedDataRef.current) { setData(cachedDataRef.current); setDataKey('static') }
      return
    }
    fetchFromAPI(start, end)
  }, [enabled, dateFilters.start, dateFilters.end, fetchFromAPI]) // eslint-disable-line react-hooks/exhaustive-deps

  // When sidebar filters change: debounce 600ms so multi-select clicks batch into one API call
  const prevFiltersRef = useRef(null)
  const filterTimerRef = useRef(null)
  useEffect(() => {
    if (!enabled || !initialFetchedRef.current) return
    const bodyStr = JSON.stringify(fallbackBody)
    if (prevFiltersRef.current === bodyStr) return
    prevFiltersRef.current = bodyStr
    const cached = cachedRangeRef.current
    const { start, end } = dateFilters
    if (!hasActiveFilters(fallbackBody)) {
      // All filters cleared — restore static cache instantly if on the cached date range
      if (cached && cached.start === start && cached.end === end && cachedDataRef.current) {
        clearTimeout(filterTimerRef.current)
        setData(cachedDataRef.current); setDataKey('static')
        return
      }
    }
    if (!cached) return // still on initial load
    // If static file has rawRows AND date is within cache window, client-side filtering handles it instantly
    const withinCacheF = start >= (cached.dataStart || cached.start) && end <= (cached.dataEnd || cached.end)
    if (cachedDataRef.current?.rawRows && withinCacheF && !(fallbackBody.productSource && !cachedDataRef.current.hasProductSource)) return
    clearTimeout(filterTimerRef.current)
    filterTimerRef.current = setTimeout(() => fetchFromAPI(start, end), 600)
    return () => clearTimeout(filterTimerRef.current)
  }, [enabled, JSON.stringify(fallbackBody), fetchFromAPI]) // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh button
  const refetch = useCallback(() => {
    fetchFromAPI(dateFilters.start, dateFilters.end)
  }, [dateFilters.start, dateFilters.end, fetchFromAPI])

  // what is on hand answers the range + filters asked for now?
  const cr = cachedRange
  const reqSig = `${dateFilters.start}|${dateFilters.end}|${JSON.stringify(fallbackBody)}`
  const inWin = !!cr && dateFilters.start >= (cr.dataStart || cr.start) && dateFilters.end <= (cr.dataEnd || cr.end)
  const staticFits = dataKey === 'static' && !!cr && (data?.rawRows ? (inWin && !(fallbackBody.productSource && !data.hasProductSource)) : (inWin || (cr.start === dateFilters.start && cr.end === dateFilters.end && !hasActiveFilters(fallbackBody))))
  const fits = !!data && (staticFits || (dataKey != null && dataKey !== 'static' && dataKey === reqSig))
  return { dateFilters, setDateFilters, data: fits ? data : null, dataAny: data, loading, error, fetchData: refetch }
}

// Inventory Health uses 3 separate static files (one per avg-sale window).
// Falls back to POST /api/inventory if the file is missing or stale (>2h).
// keepStale (new desktop layout only): when the live fallback also fails, show the stale snapshot with a note instead of an error.
function useStaticInv(enabled = true, windowDays = 7, keepStale = false) {
  const def = getDefaultDates()
  const [dateFilters, setDateFilters] = useState({ start: def.start, end: def.end })
  const [data, setData] = useState(null)
  const [dataWin, setDataWin] = useState(null) // the avg-sale window `data` was built for (stale-number rule, src/staleGate.js)
  const winCache = useRef({})                  // window -> file already loaded in this session (shown at once when the window is picked again)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [staleAsOf, setStaleAsOf] = useState(null)
  const reqIdRef = useRef(0)
  const API = import.meta.env.VITE_API_URL || ''

  const fetchData = useCallback(async (windowDays = 7) => {
    const reqId = ++reqIdRef.current
    setLoading(true)
    setError(null)
    setStaleAsOf(null)
    let staticOk = false
    let staleJson = null
    const fresh = j => !!j && !!j.asOf && Date.now() - new Date(j.asOf).getTime() <= 2 * 60 * 60 * 1000
    const apply = j => { winCache.current[windowDays] = j; setData(j); setDataWin(windowDays); if (j.avgSaleWindow) setDateFilters({ start: j.avgSaleWindow.start, end: j.avgSaleWindow.end }) }
    try {
      // Saved copy (src/dataCache.js) is shown at once only while it passes the same 2 h age rule; a changed file
      // replaces it quietly.
      const json = await loadDataFile(`/inv-data-${windowDays}d.json`, { accept: fresh, onFresh: j => { if (reqId === reqIdRef.current && fresh(j)) apply(j) } })
      if (!json) throw new Error('static file missing')
      if (reqId !== reqIdRef.current) return
      staleJson = json
      if (!fresh(json)) throw new Error('static file stale')
      staticOk = true
      apply(json)
    } catch {
      if (staticOk) return // static loaded fine, no need to fallback
      // fallback: hit live API
      try {
        const { start, end } = getDefaultDates()
        const res2 = await authFetch(`${API}/api/inventory`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ start, end, avgSaleWindowDays: windowDays }),
        })
        if (!res2.ok) throw new Error(`API error ${res2.status}`)
        const json2 = await res2.json()
        if (reqId !== reqIdRef.current) return
        winCache.current[windowDays] = json2; setData(json2); setDataWin(windowDays)
        if (json2.avgSaleWindow) setDateFilters({ start: json2.avgSaleWindow.start, end: json2.avgSaleWindow.end })
      } catch (e2) {
        if (reqId !== reqIdRef.current) return
        if (keepStale && staleJson?.skus) { apply(staleJson); setStaleAsOf(staleJson.asOf || 'earlier') } else setError(e2.message)
      }
    } finally { if (reqId === reqIdRef.current) setLoading(false) }
  }, [API, keepStale])

  const windowDaysRef = useRef(null)
  // a window picked earlier in this session shows before paint (the request below still refreshes it quietly)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useLayoutEffect(() => {
    const w = windowDays || 7
    const hit = winCache.current[w]
    if (enabled && hit && dataWin !== w) { setData(hit); setDataWin(w); if (hit.avgSaleWindow) setDateFilters({ start: hit.avgSaleWindow.start, end: hit.avgSaleWindow.end }) }
  }, [enabled, windowDays]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!enabled) return
    const w = windowDays || 7
    if (data && windowDaysRef.current === w) return  // already loaded for this window
    windowDaysRef.current = w
    fetchData(w)
  }, [enabled, data, windowDays, fetchData])

  return { dateFilters, setDateFilters, data: dataWin === (windowDays || 7) ? data : null, dataAny: data, loading, error, fetchData, staleAsOf }
}

export default function InventoryPage({ onTopbarDateControl, tab = 'health', setTab = () => {}, allowedTabs, preset, v2 = false, onStatus, isAdmin = false }) {
  const isMobile = useIsMobile()
  // Below 1024px (and phones in landscape) the sub-pages render their mobile views
  // (INVENTORY_MOBILE_REDESIGN_PROMPT.md); mobile is locked to Regular facilities.
  const bp = useBreakpoint()
  const invMobile = bp.width < 1024 || bp.isPhoneLandscape
  // Demand planning phone ⋯ menu data, reported up by DemandPlanPage (asOfText, source, setSource, onExport, onHowItWorks).
  const [demandCtrl, setDemandCtrl] = useState(null)
  const poPhone = bp.width <= 768 || bp.isPhoneLandscape // the POs page's phone view (IncomingPage → IncomingMobile)
  // New desktop layout (admin "Use new layout", >= 1024 px). Phone and tablet never get it.
  const v2on = !!v2 && !invMobile
  const [oosOpen, setOosOpen] = useState(false) // Out-of-stock loss opens from Health (page state, no route)
  // "⋯" actions (CSV exports) each mobile sub-page registers for the header's ActionMenu.
  const [healthMenu, setHealthMenu] = useState([])
  const [salesMenu, setSalesMenu] = useState([])
  // Product source (All / Import / Domestic / In-house): ONE choice for every Inventory tab, kept in the URL (?src=). Health and Sales each hold it in their own filter
  // object ({ productSource: ['Import'] }) so every filter surface (sidebar, phone sheet, "Filtered:" strip, Clear all) works unchanged; an effect below keeps the two in step.
  const [healthFilters, setHealthFilters] = useState(() => withSource({}, readSourceFromUrl()))
  // One-shot preset from the mobile Overview's inventory alert rows: { stockStatus: [...] } applies
  // Inventory Health's existing Status filter; { scrollTo: id } scrolls to that section once rendered.
  // Applied once per preset.nonce, adjusting state during render (not in an effect).
  const [appliedPreset, setAppliedPreset] = useState(null)
  if (preset?.nonce && preset.nonce !== appliedPreset) {
    setAppliedPreset(preset.nonce)
    if (preset.stockStatus) setHealthFilters(f => ({ ...f, stockStatus: preset.stockStatus }))
  }
  useEffect(() => {
    if (!preset?.scrollTo) return
    let tries = 0, timer
    const go = () => {
      const el = document.getElementById(preset.scrollTo)
      if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' })
      else if (tries++ < 60) timer = setTimeout(go, 250) // the section renders once inventory data has loaded
    }
    go()
    return () => clearTimeout(timer)
  }, [preset?.nonce, preset?.scrollTo])
  const [salesFilters, setSalesFilters] = useState(() => withSource({}, readSourceFromUrl()))
  const sharedSrc = useRef(readSourceFromUrl())
  const srcTab = useRef(tab)
  useEffect(() => {
    // Switching tabs navigates to a new path and drops ?src=: put the current choice back instead of reading the empty URL as "All"
    if (srcTab.current !== tab) { srcTab.current = tab; writeSourceToUrl(sharedSrc.current) }
    const h = sourceOfFilters(healthFilters), s = sourceOfFilters(salesFilters), cur = sharedSrc.current
    let next = cur
    if (h !== cur) next = h; else if (s !== cur) next = s
    else { const u = readSourceFromUrl(); if (u !== cur) next = u }   // Demand planning's own Source control writes the same URL param
    if (next === cur) return
    sharedSrc.current = next
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (h !== next) setHealthFilters(f => withSource(f, next))
    if (s !== next) setSalesFilters(f => withSource(f, next))
    writeSourceToUrl(next)
  }, [healthFilters, salesFilters, tab])
  // Inward (inventory:inward): its own date range (default 1st of this month → today), filters and
  // phone filter sheet; the API re-checks the permission on the server.
  // demandAccess() (src/demand/access.js) adds the marketing flags; read them defensively until every build has them.
  const demandAcc = demandAccess({ isAdmin: !allowedTabs || isAdmin, tabs: allowedTabs })
  const mkOnly = !isAdmin && isMarketingOnly(allowedTabs)
  const demandPageAccess = {
    ...demandAcc,
    marketingOnly: demandAcc.marketingOnly ?? mkOnly,
    marketingView: demandAcc.marketing?.view ?? (!allowedTabs || isAdmin || canOpenDemand(allowedTabs)),
    marketingEdit: demandAcc.marketing?.edit ?? (!allowedTabs || !!isAdmin || !!allowedTabs?.includes('inventory:demand:marketing')),
  }
  const hasDemand = demandAcc.page || demandPageAccess.marketingView || canOpenDemand(allowedTabs)
  const hasInward = !allowedTabs || allowedTabs.includes('inventory:inward')
  const [inwardFilters, setInwardFilters] = useState({})
  const [inwardDates, setInwardDates] = useState(() => thisMonthRange())
  const [inwardSheetOpen, setInwardSheetOpen] = useState(false)
  // POs on phone: the PO date range (header date pill, opens on this month) and the filter sheet (header filter icon).
  const [poDates, setPoDates] = useState(() => thisMonthRange())
  const [poFilters, setPoFilters] = useState({})
  const [poSheetOpen, setPoSheetOpen] = useState(false)
  const poFilterCount = ['source', 'warehouse', 'status'].reduce((n, k) => n + (poFilters[k]?.length || 0), 0)
  // A member who may only see Inward lands on /inventory (default sub-tab "health"): send them to Inward.
  useEffect(() => {
    if (!allowedTabs || tab !== 'health' || !hasInward) return
    if (!allowedTabs.includes('inventory') && !allowedTabs.includes('inventory:detail') && !allowedTabs.includes('inventory:sales')) setTab('inward')
  }, [allowedTabs, tab, hasInward, setTab])
  // A marketing-only member has no Health / Sales tab: open Demand planning instead of an empty Health page.
  useEffect(() => {
    if (!mkOnly || (tab !== 'health' && tab !== 'sales' && tab !== 'inward' && tab !== 'incoming')) return
    const may = tab === 'health' ? (allowedTabs.includes('inventory') || allowedTabs.includes('inventory:detail')) : tab === 'sales' ? allowedTabs.includes('inventory:sales') : hasInward
    if (!may) setTab('demand')
  }, [mkOnly, allowedTabs, tab, hasInward, setTab])

  const csv = arr => (arr && arr.length ? arr.join(',') : undefined)
  const salesFilterBody = {
    category: csv(salesFilters.category), subCategory: csv(salesFilters.subCategory), sku: csv(salesFilters.sku),
    channel: csv(salesFilters.channel), salesType: csv(salesFilters.salesType), facility: csv(salesFilters.facility),
    region: csv(salesFilters.region), comparePrevious: salesFilters.comparePrevious, momentumWindow: salesFilters.momentumWindow || 7,
    topN: salesFilters.topN || 10,
    productSource: csv(salesFilters[SOURCE_KEY]),
    matrixChannel: csv(salesFilters.matrixChannel),
    drasticChannel: csv(salesFilters.drasticChannel),
  }
  // Only the active tab's endpoint fetches from BigQuery — previously all 3 fired on every
  // page load regardless of which tab was visible, tripling query volume unnecessarily.
  // Sales & Allocation is the one exception: it must always be enabled even on other tabs
  // because Health's date-sync effect below needs its (possibly auto-corrected)
  // dateFilters to exist before Health can sync to them.
  // Inward reuses Inventory Health's own feed (always the 7-day Avg Sale window, Health's default)
  // for current stock / Avg Sale / DOI, so those numbers are identical to the Health page.
  const sales = useStatic('/sales-alloc-data.json', '/api/sales-allocation', salesFilterBody, true)
  // Inward and Incoming (open POs) both read the 7-day stock file, for their stock-cover columns.
  const poTab = tab === 'inward' || tab === 'incoming' || tab === 'demand'
  const inv = useStaticInv(tab === 'health' || ((v2on || invMobile) && tab === 'sales' && !!sales.data) || ((tab === 'inward' || tab === 'incoming') && hasInward), poTab ? 7 : (healthFilters.avgSaleWindowDays || 7), v2on)
  // The pre-built inv-data-*.json files call it lastSalesDateConsidered; the live /api/inventory
  // fallback (used when those files are missing or over 2 h old) calls it lastSalesDate.
  const invLastSales = inv.data?.lastSalesDateConsidered || inv.data?.lastSalesDate || null
  const inward = useInwardData(tab === 'inward' && hasInward, inwardDates, inwardFilters)
  const incoming = useIncomingData(tab === 'incoming' && hasInward)
  const active = tab === 'health' ? inv : tab === 'sales' ? sales : tab === 'incoming' ? incoming : inward

  // New layout: one status line + refresh for the page header (App.jsx renders it). Each sub-tab has its own date / window control in the tab bar.
  const staleText = v2on && inv.staleAsOf ? ` · showing ${inv.staleAsOf === 'earlier' ? 'an earlier refresh' : fmtIstTime(inv.staleAsOf)} (live refresh failed)` : ''
  const statusText0 = tab === 'health'
    ? (inv.data?.asOf ? `Stock snapshot ${fmtIstTime(inv.data.asOf)}${invLastSales ? ` · sales to ${fmtDay(invLastSales)}` : ''}` : 'Inventory health')
    : tab === 'sales'
      ? (sales.data?.lastSalesDateConsidered ? `Sales to ${fmtDay(sales.data.lastSalesDateConsidered)}${sales.data.asOf ? ` · updated ${fmtIstTime(sales.data.asOf)}` : ''}${inv.data?.asOf ? ` · stock check ${fmtIstTime(inv.data.asOf)}` : ''}` : 'Sales & allocation')
      : tab === 'incoming'
        ? (incoming.data?.asOf ? `Open POs, data as of ${String(incoming.data.asOf).slice(0, 16)}` : 'POs')
        : (inward.data?.meta?.end ? `Inward to ${fmtDay(inward.data.meta.end)}` : 'Inward')
  const statusText = statusText0 + staleText
  const headerLoading = tab === 'inward' ? !!inward.loading : tab === 'incoming' ? !!incoming.loading : !!active.loading
  const refreshRef = useRef(null)
  useEffect(() => {
    refreshRef.current = tab === 'health' ? () => inv.fetchData(healthFilters.avgSaleWindowDays || 7)
      : tab === 'sales' ? () => sales.fetchData({ ...sales.dateFilters, ...salesFilterBody })
      : tab === 'incoming' ? () => incoming.refresh?.()
      : () => inward.refresh?.()
  })
  useEffect(() => {
    if (!onStatus || !v2on) return undefined
    onStatus({ text: statusText, warn: !!staleText, loading: headerLoading, refresh: () => refreshRef.current?.() })
    return undefined
  }, [onStatus, v2on, statusText, staleText, headerLoading])
  useEffect(() => () => { if (onStatus) onStatus(null) }, [onStatus])

  // Inventory Health's Warehouse Health cards (Avg Sale / Allocation %) previously always
  // used their own fixed trailing-window, independent of any date picker — which made those
  // numbers structurally impossible to compare against Sales & Allocation's own Fill %,
  // computed over whatever range is selected there. Keeping Health's fetch range in sync
  // with Sales & Allocation's selected range (rather than giving Health a second, separate
  // picker) makes the same-formula numbers on both tabs directly comparable. Only runs the
  // sync (and therefore Health's own re-fetch) once Health has actually been opened, since
  // inv.setDateFilters would otherwise queue up a fetch behind `enabled` for a tab the user
  // hasn't visited yet.
  useEffect(() => {
    if (tab !== 'health') return
    if (inv.dateFilters.start === sales.dateFilters.start && inv.dateFilters.end === sales.dateFilters.end) return
    inv.setDateFilters(sales.dateFilters)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, sales.dateFilters.start, sales.dateFilters.end])

  // Reports the Sales & Allocation date range up to App.jsx's Topnav, which renders it in
  // the actual top bar (same spot/style as the Sales Analytics page) instead of duplicating
  // a second date control inside this page's own sticky header. Health/Inward keep their own
  // in-page control since Health has no picker and Inward isn't in scope for this move.
  useEffect(() => {
    if (!onTopbarDateControl) return
    const extra = {
      invHealthFilters: healthFilters,
      setInvHealthFilters: setHealthFilters,
      invHealthOpts: (inv.dataAny || inv.data)?.filterOptions || null,
      invHealthAsOf: inv.data?.asOf || null,
      invHealthLastSales: invLastSales,
      invSalesFilters: salesFilters,
      setInvSalesFilters: setSalesFilters,
      invSalesOpts: (sales.dataAny || sales.data)?.filterOptions || null,
      invSalesAsOf: sales.data?.asOf || null,
      invSalesLastSales: sales.data?.lastSalesDateConsidered || null,
      invActiveTab: tab,
      invMenu: tab === 'sales' ? salesMenu : healthMenu,
      invFilterCount: Object.values((tab === 'sales' ? salesFilters : healthFilters) || {})
        .reduce((a, v) => a + (Array.isArray(v) ? v.length : v ? 1 : 0), 0),
      invFilterPanel: tab === 'health'
        ? (invData ? <HealthFilterSidebar data={invData} filters={healthFilters} setFilters={setHealthFilters} open popover /> : null)
        : tab === 'sales' ? (sales.data ? <SalesFilterSidebar data={sales.data} filters={salesFilters} setFilters={setSalesFilters} open popover /> : null)
        : null,
    }
    if (tab === 'inward') {
      // Inward: the date range sits in the top bar (desktop) / header date pill (phone), like Sales;
      // the phone header's filter icon opens the Inward filter sheet. The "stock building" / finished-
      // goods note moves into the "⋯" sheet on phone (matching Health/Sales), instead of always-visible
      // text under the KPI tiles.
      const iwMeta = inward.data?.meta
      const iwFinishedGoodsUnits = inward.data?.dataQuality ? inward.data.dataQuality.unmappedSku.units : (iwMeta?.excludedPkgUnits || 0)
      const invInwardNote = iwMeta
        ? `${fmtRange(iwMeta.start, iwMeta.end)} · ▲/▼ vs ${fmtRange(iwMeta.prevStart, iwMeta.prevEnd)}. Inward ÷ sales above 1 = stock building.${(iwMeta.notes || []).map(n => ` ${n}`).join('')} Finished goods only · ${fmtUnits(iwFinishedGoodsUnits)} units of raw material / packaging / unresolved SKUs not shown`
        : null
      onTopbarDateControl({
        ...extra,
        invMenu: [],
        invFilterCount: inwardFilterCount(inwardFilters),
        filters: inwardDates, setFilters: setInwardDates, onRefresh: inward.refresh, loading: inward.loading,
        invInward: { filterCount: inwardFilterCount(inwardFilters), openFilters: () => setInwardSheetOpen(true), hasAccess: hasInward, note: invInwardNote },
      })
    } else if (tab === 'incoming') {
      // Incoming: no date range or filter sheet (status + search live in the page); refresh and the
      // data note go to the "⋯" sheet on phone.
      onTopbarDateControl({
        ...extra,
        invMenu: [],
        invFilterCount: poPhone ? poFilterCount : 0,
        onRefresh: incoming.refresh, loading: incoming.loading,
        // Phone only: the PO date pill and filter icon in the green header (the desktop page has its own controls).
        ...(poPhone ? { filters: poDates, setFilters: setPoDates } : {}),
        invIncoming: { hasAccess: hasInward, note: incoming.data?.asOf ? `Open POs from Unicommerce, data as of ${incoming.data.asOf.slice(0, 16)}` : null,
          ...(poPhone ? { filterCount: poFilterCount, openFilters: () => setPoSheetOpen(true), filters: poFilters, setFilters: setPoFilters } : {}) },
      })
    } else if (tab === 'demand') {
      onTopbarDateControl({ ...extra, invMenu: [], invFilterCount: 0, invFilterPanel: null, ...(demandCtrl ? { invDemand: demandCtrl } : {}) })
    } else if (tab === 'sales') {
      onTopbarDateControl({
        filters: sales.dateFilters, setFilters: sales.setDateFilters,
        onRefresh: () => sales.fetchData({ ...sales.dateFilters, ...salesFilterBody }),
        loading: sales.loading,
        ...extra,
      })
    } else {
      onTopbarDateControl(extra)
    }
    return () => onTopbarDateControl(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, healthMenu, salesMenu, sales.dateFilters, sales.setDateFilters, sales.fetchData, sales.loading, onTopbarDateControl, healthFilters, setHealthFilters, inv.data?.filterOptions, inv.data?.asOf, invLastSales, salesFilters, setSalesFilters, sales.data?.filterOptions, sales.data?.asOf, sales.data?.lastSalesDateConsidered, inwardDates, inwardFilters, inward.loading, hasInward, incoming.loading, incoming.data?.asOf, poPhone, poDates, poFilters, poFilterCount, demandCtrl])

  // Rendered at the top of each sub-page's own FilterSidebar (see SubTabSwitcher comment) —
  // holds the Health/Sales/Inward switcher plus whatever per-tab info/date-control used to
  // live in the old second top bar (snapshot timestamp, Inward's own date range — Sales'
  // date range now lives in App.jsx's actual top bar instead, see onTopbarDateControl above).
  const sidebarTop = v2on ? null : (
    <div style={{ marginBottom: 4 }}>
      {/* Inward's own page is reachable only by already hovering/clicking the Inventory tab icon
          (desktop nav) or its mobile sub-tab, so repeating the Health/Sales/Inward switcher at
          the top of the Inward page itself is redundant chrome — skip it there. */}
      {tab !== 'inward' && tab !== 'incoming' && tab !== 'demand' && <SubTabSwitcher tab={tab} setTab={setTab} isMobile={isMobile} showInward={hasInward} showDemand={hasDemand} />}
      {tab === 'health' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 10 }}>
          {!isMobile && (
            <span style={{ fontSize: 11, color: IC.t3 }}>
              {inv.data?.lastSnapshotUpdated
                ? `Snapshot updated ${istLabel(inv.data.lastSnapshotUpdated)}`
                : inv.loading ? 'Loading snapshot time…' : ''}
            </span>
          )}
          {isMobile && inv.data?.asOf && (
            <span style={{ fontSize: 11, color: IC.t3 }}>
              Updated {new Date(inv.data.asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata', hour12: true })}
            </span>
          )}
          {invLastSales && (
            <span style={{ fontSize: 11, color: IC.t3 }}>
              Latest sales {invLastSales.slice(8,10)} {new Date(invLastSales + 'T12:00:00').toLocaleDateString('en-IN', { month: 'short' })}
            </span>
          )}
        </div>
      )}
      {tab === 'sales' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 10 }}>
          {isMobile && sales.data?.asOf && (
            <span style={{ fontSize: 11, color: IC.t3 }}>
              Updated {new Date(sales.data.asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata', hour12: true })}
            </span>
          )}
          {sales.data?.lastSalesDateConsidered && (
            <span style={{ fontSize: 11, color: IC.t3 }}>
              Latest sales {sales.data.lastSalesDateConsidered.slice(8,10)} {new Date(sales.data.lastSalesDateConsidered + 'T12:00:00').toLocaleDateString('en-IN', { month: 'short' })}
            </span>
          )}
        </div>
      )}
    </div>
  )

  // Apply display-only filters client-side — no API call needed for these
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const invData = useMemo(() => {
    const raw = inv.data
    if (!raw) return raw
    const { category, subCategory, stockStatus: stockStatusF, rtdLevel: rtdLevelF, productId, location: locationF, facility: facilityF, facilityType: facilityTypeF } = healthFilters
    const matchCsv = (val, filterArr) => !filterArr?.length || filterArr.includes(val)

    // Location filter alone still narrows by the location-level `locations[]` breakdown
    // (a Location is never split by type, so this is exact either way).
    let effectiveLocations = locationF?.length ? [...locationF] : null

    // Facility/FacilityType filters narrow at true FACILITY grain via each SKU's `facilities[]`
    // array (added alongside `locations[]` specifically so this filter no longer has to
    // approximate "Regular" as "any location that contains at least one Regular facility" —
    // a Location can host more than one Facility Type, and the old location-level proxy
    // wrongly pulled in stock from non-matching facilities that merely share a city with a
    // matching one. Sales/allocation figures remain Location-grain (sales data has no
    // facility identity — same limitation the live API fallback has), only the INVENTORY
    // portion (totalInvt/rawInvt/rawBlockedInvt/rtdInvt) is now facility-exact.
    const hasFacilityFilter = facilityF?.length || facilityTypeF?.length
    const matchesFacility = f => (!facilityF?.length || facilityF.includes(f.facility)) && (!facilityTypeF?.length || facilityTypeF.includes(f.facilityType))

    let skus = raw.skus
    if (category?.length) skus = skus.filter(s => matchCsv(s.category, category))
    if (subCategory?.length) skus = skus.filter(s => matchCsv(s.subCategory, subCategory))
    if (stockStatusF?.length) skus = skus.filter(s => matchCsv(s.stockStatus, stockStatusF))
    if (rtdLevelF?.length) skus = skus.filter(s => matchCsv(s.rtdLevel, rtdLevelF))
    if (productId?.length) skus = skus.filter(s => matchCsv(s.sku, productId))
    const srcSel = sourceOfFilters(healthFilters)
    if (srcSel !== 'All') skus = skus.filter(s => matchesSource(s.productSource, srcSel))   // Product source: Not mapped SKUs only show under All
    if (hasFacilityFilter) {
      skus = skus
        .filter(s => s.facilities?.some(f => matchesFacility(f) && (!effectiveLocations?.length || effectiveLocations.includes(f.location)) && (f.totalInvt || 0) > 0))
        .map(s => {
          const facs = (s.facilities || []).filter(f => matchesFacility(f) && (!effectiveLocations?.length || effectiveLocations.includes(f.location)))
          const totalInvt = facs.reduce((a, f) => a + (f.totalInvt || 0), 0)
          const rawInvt = facs.reduce((a, f) => a + (f.rawInvt || 0), 0)
          const rawBlockedInvt = facs.reduce((a, f) => a + (f.rawBlockedInvt || 0), 0)
          const rtdInvt = facs.reduce((a, f) => a + (f.rtdInvt || 0), 0)
          // Group matched facilities back to their Location so avgSale/doi/stockStatus (which
          // only exist at Location grain) can still be shown per remaining location — this
          // Location list is now the FILTERED inventory total against the SAME Location's
          // (unfiltered) avgSale, same approach api/inventory.js's true facility filter uses.
          const locKeys = [...new Set(facs.map(f => f.location))]
          const origLocs = (s.locations || []).filter(l => locKeys.includes(l.location))
          const locs = origLocs.map(origLoc => {
            const facsAtLoc = facs.filter(f => f.location === origLoc.location)
            const locTotalInvt = facsAtLoc.reduce((a, f) => a + (f.totalInvt || 0), 0)
            const locRawInvt = facsAtLoc.reduce((a, f) => a + (f.rawInvt || 0), 0)
            const locRawBlockedInvt = facsAtLoc.reduce((a, f) => a + (f.rawBlockedInvt || 0), 0)
            const locRtdInvt = facsAtLoc.reduce((a, f) => a + (f.rtdInvt || 0), 0)
            const doi = origLoc.avgSale > 0 ? Math.floor(locTotalInvt / origLoc.avgSale) : origLoc.doi
            return { ...origLoc, totalInvt: locTotalInvt, rawInvt: locRawInvt, rawBlockedInvt: locRawBlockedInvt, rtdInvt: locRtdInvt, doi }
          })
          // Use SKU-level avgSale (correct all-WH count from cache) — location-level avgSale
          // only covers WHs where the SKU has inventory, undercounting for SKUs stocked at ≤2 WHs
          const avgSale = s.avgSale || locs.reduce((a, l) => a + (l.avgSale || 0), 0)
          const orderAllocation = s.orderAllocation || 0
          const denom = Math.ceil(Math.max(avgSale, orderAllocation))
          const doi = denom > 0 ? Math.floor(totalInvt / denom) : (totalInvt > 0 ? null : 0)
          const status = locs.length === 1 ? locs[0].stockStatus : s.stockStatus
          return { ...s, totalInvt, rawInvt, rawBlockedInvt, rtdInvt, avgSale, orderAllocation, doi, stockStatus: status, locations: locs, facilities: facs }
        })
    } else if (effectiveLocations?.length) {
      skus = skus
        .map(s => {
          let locs = (s.locations || [])
          // Apply location filter
          if (effectiveLocations?.length) locs = locs.filter(l => effectiveLocations.includes(l.location))
          if (!locs.length) return null
          const totalInvt = locs.reduce((a, l) => a + (l.totalInvt || 0), 0)
          const rawInvt = locs.reduce((a, l) => a + (l.rawInvt || 0), 0)
          const rawBlockedInvt = locs.reduce((a, l) => a + (l.rawBlockedInvt || 0), 0)
          const rtdInvt = locs.reduce((a, l) => a + (l.rtdInvt || 0), 0)
          const avgSale = locs.reduce((a, l) => a + (l.avgSale || 0), 0)
          const orderAllocation = s.orderAllocation || 0
          const denom = Math.ceil(Math.max(avgSale, orderAllocation))
          const doi = denom > 0 ? Math.floor(totalInvt / denom) : (totalInvt > 0 ? null : 0)
          const status = locs.length === 1 ? locs[0].stockStatus : s.stockStatus
          return { ...s, totalInvt, rawInvt, rawBlockedInvt, rtdInvt, avgSale, orderAllocation, doi, stockStatus: status, locations: locs }
        })
        .filter(Boolean)
    }
    if (skus === raw.skus) return raw // nothing filtered, return as-is

    // Recompute summary KPIs from filtered skus
    const totalInvt = skus.reduce((s, r) => s + r.totalInvt, 0)
    const rawInvt = skus.reduce((s, r) => s + r.rawInvt, 0)
    const rawBlockedInvt = skus.reduce((s, r) => s + r.rawBlockedInvt, 0)
    const rtdInvt = skus.reduce((s, r) => s + r.rtdInvt, 0)
    const avgSale = skus.reduce((s, r) => s + r.avgSale, 0)
    const totalAvgSale = skus.reduce((s, r) => s + r.totalAvgSale, 0)
    const totalAlloc = skus.reduce((s, r) => s + r.orderAllocation, 0)
    const denom = Math.ceil(Math.max(avgSale, totalAlloc))
    const doi = denom > 0 ? Math.floor(totalInvt / denom) : 0
    const statusCounts = {}
    for (const s of skus) statusCounts[s.stockStatus] = (statusCounts[s.stockStatus] || 0) + 1
    let dominantStatus = null, dominantCount = -1
    for (const [st, cnt] of Object.entries(statusCounts)) { if (cnt > dominantCount) { dominantStatus = st; dominantCount = cnt } }

    // Recompute per-location totals from filtered skus
    const locMap = new Map()
    for (const s of skus) {
      for (const loc of (s.locations || [])) {
        if (!locMap.has(loc.location)) locMap.set(loc.location, { location: loc.location, totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0, avgSale: 0, orderAllocation: 0 })
        const a = locMap.get(loc.location)
        a.totalInvt += loc.totalInvt; a.rawInvt += (loc.rawInvt || 0); a.rawBlockedInvt += (loc.rawBlockedInvt || 0)
        a.rtdInvt += (loc.rtdInvt || 0); a.avgSale += (loc.avgSale || 0); a.orderAllocation += (loc.orderAllocation || 0)
      }
    }
    const mapLoc = origLoc => {
      const l = locMap.get(origLoc.location)
      if (!l || l.totalInvt === 0) return null
      const locAvgSale = l.avgSale
      const locDoi = locAvgSale > 0 ? Math.floor(l.totalInvt / locAvgSale) : 0
      return { ...origLoc, totalInvt: l.totalInvt, rawInvt: l.rawInvt, rawBlockedInvt: l.rawBlockedInvt, rtdInvt: l.rtdInvt, avgSale: locAvgSale, doi: locDoi, orderAllocation: l.orderAllocation }
    }
    // allLocations — always all 7 warehouses from raw (never filtered), used for Warehouse Health cards
    const allLocations = (raw.locations || []).filter(l => l.totalInvt > 0 || l.avgSale > 0)
    const locations = (raw.locations || []).map(mapLoc).filter(Boolean)

    const leadTimeRisk = skus
      .filter(s => s.productSource && s.productSource !== 'Inhouse' && s.leadTime > 0 && s.doi != null && s.totalInvt > 0 && s.doi <= s.leadTime + 10)
      .map(s => ({ sku: s.sku, category: s.category, leadTime: s.leadTime, productSource: s.productSource, doi: s.doi, stockStatus: s.stockStatus, avgSale: s.avgSale }))
      .sort((a, b) => (a.doi - a.leadTime) - (b.doi - b.leadTime)).slice(0, 20)

    return {
      ...raw, skus,
      rawSkuCount: raw.skus.length, sourceCounts: countBySource(raw.skus),
      summary: { ...raw.summary, totalInvt: Math.round(totalInvt), rawInvt: Math.round(rawInvt), rawBlockedInvt: Math.round(rawBlockedInvt), rtdInvt: Math.round(rtdInvt), avgSale: Math.round(avgSale), avgSaleB2C: Math.round(avgSale), totalAvgSale: Math.round(totalAvgSale), doi, stockStatus: dominantStatus, skuCount: skus.length, criticalLowCount: skus.filter(s => s.stockStatus === 'Critical' || s.stockStatus === 'Low').length, deadStockCount: skus.filter(s => s.isDead).length, deadStockUnits: skus.filter(s => s.isDead).reduce((s, r) => s + r.totalInvt, 0) },
      statusBreakdown: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
      locations, allLocations, deadStock: raw.deadStock, slowMoving: raw.slowMoving, leadTimeRisk,
      pivot: raw.pivot,
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inv.data, healthFilters])

  const inner = (
    <div style={{ background: IC.page, height: '100%', display: 'flex', flexDirection: 'column', color: IC.t1, fontFamily: 'Inter, sans-serif' }}>
      {/* Mobile-only tab bar — the desktop tab switcher lives inside the FilterSidebar. On
          mobile the sidebar is hidden, so we surface the same tabs as a horizontal scroll row. */}
      <div className="inv-mobile-subtabs" style={{
        display: 'none', alignItems: 'center', gap: 0,
        borderBottom: `1px solid ${IC.border}`, background: IC.surface,
        padding: '0 12px', overflowX: 'auto', flexShrink: 0,
      }}>
        {[{ id: 'health', label: '📦 Health' }, { id: 'sales', label: '📊 Sales & Alloc' }].map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{
            padding: '10px 14px', border: 'none', borderBottom: tab === t.id ? `3px solid ${IC.accBorder}` : '3px solid transparent',
            background: 'none', fontSize: 13, fontWeight: tab === t.id ? 700 : 500,
            color: tab === t.id ? IC.t1 : IC.t3, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0,
          }}>{t.label}</button>
        ))}
      </div>

      {/* Product source chip (desktop): "Import ✕" while a source is chosen. Phones show it in the header's "Filtered:" strip instead. */}
      {!invMobile && (tab === 'health' || tab === 'sales') && sourceOfFilters(tab === 'sales' ? salesFilters : healthFilters) !== 'All' && (
        <div data-testid="inv-source-chip" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px 8px', flexShrink: 0 }}>
          <span style={{ fontSize: 11, color: IC.t3 }}>Product source:</span>
          <ProductSourceChip filters={tab === 'sales' ? salesFilters : healthFilters} setFilters={tab === 'sales' ? setSalesFilters : setHealthFilters} />
        </div>
      )}

      {/* Tablets: the phone header's controls (sub-tabs, filters, "⋯") as a row above the content. */}
      {invMobile && bp.width > 768 && !bp.isPhoneLandscape && tab !== 'inward' && tab !== 'incoming' && tab !== 'demand' && (
        <InvTabletBar tab={tab === 'sales' ? 'sales' : 'health'} setTab={setTab}
          tabs={[(!allowedTabs || allowedTabs.includes('inventory') || allowedTabs.includes('inventory:detail')) && { id: 'health', label: 'Inventory Health' }, (!allowedTabs || allowedTabs.includes('inventory:sales')) && { id: 'sales', label: 'Sales & Allocation' }, hasInward && { id: 'inward', label: 'Inward' }, hasInward && { id: 'incoming', label: 'POs' }, hasDemand && { id: 'demand', label: 'Demand planning' }].filter(Boolean)}
          ctrl={{
            invHealthFilters: healthFilters, setInvHealthFilters: setHealthFilters, invHealthOpts: (inv.dataAny || inv.data)?.filterOptions || null,
            invHealthAsOf: inv.data?.asOf || null, invHealthLastSales: invLastSales,
            invSalesFilters: salesFilters, setInvSalesFilters: setSalesFilters, invSalesOpts: (sales.dataAny || sales.data)?.filterOptions || null,
            invSalesLastSales: sales.data?.lastSalesDateConsidered || null, invMenu: tab === 'sales' ? salesMenu : healthMenu,
          }} />
      )}
      {/* No horizontal padding here — each sub-page applies its own paddingLeft to content. */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        <LoadingOverlay loading={tab === 'inward' ? (invMobile ? inward.loading && !!inward.data : inward.loading && !inward.data) : tab === 'incoming' ? (incoming.loading && !incoming.data) : active.loading && !(invMobile && !active.data)}
          label={tab === 'inward' ? 'Loading inward' : tab === 'incoming' ? 'Loading open POs' : 'Loading inventory'} />
        {/* Phone / tablet: first load = one skeleton per card (phone shapes); a failed load = one card with Try again. */}
        {invMobile && !poTab && !active.data && (active.error
          ? <div style={{ padding: 12 }}><MSkeletonStack error={active.error} retry={() => active.fetchData?.()} /></div>
          : <div style={{ padding: 12 }}><MSkeletonStack kind="dash" label="Loading inventory" /></div>)}
        {v2on && !poTab && !active.data && !active.error && <SkeletonStack layout="inventory" label="Loading inventory" />}
        {v2on && !poTab && active.error && !active.data && <CardError retry={() => active.fetchData?.()} detail={active.error} />}
        {!v2on && !invMobile && !poTab && active.error && !active.data && (
          <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgba(208,59,59,0.12)', border: '1px solid rgba(208,59,59,0.35)', color: '#ff8b8b', fontSize: 12.5, margin: '0 24px' }}>
            ⚠ {active.error}
          </div>
        )}

        {(tab === 'health' || tab === 'sales') && inv.data && <StaleStockBanner lastLoad={inv.data.lastSnapshotUpdated} />}
        <div style={{ display: tab === 'health' ? 'contents' : 'none' }}><InventoryHealthPage data={invData} filters={healthFilters} setFilters={setHealthFilters} sidebarTop={sidebarTop} asOf={inv.data?.asOf || null} lastSalesDate={invLastSales} allowedTabs={allowedTabs} isAdmin={isAdmin} invMobile={invMobile} onMenu={setHealthMenu} v2={v2on ? { active: tab === 'health', oosOpen, setOosOpen, loading: !!inv.loading, rawSkus: inv.data?.skus || null } : null} /></div>
        <div style={{ display: tab === 'sales' ? 'contents' : 'none' }}><SalesAllocationPage data={sales.data} filters={salesFilters} setFilters={setSalesFilters} sidebarTop={sidebarTop} dateFilters={sales.dateFilters} asOf={sales.data?.asOf || null} lastSalesDate={sales.data?.lastSalesDateConsidered || null} invMobile={invMobile} mobileInvData={invMobile ? inv.data : null} onMenu={setSalesMenu} v2={v2on ? { active: tab === 'sales', setDateFilters: sales.setDateFilters, refresh: () => sales.fetchData({ ...sales.dateFilters, ...salesFilterBody }), loading: !!sales.loading, invData: inv.data } : null} /></div>
        {tab === 'inward' && (hasInward
          ? <InwardPage data={inward.data} loading={inward.loading} error={inward.error} status={inward.status} onRetry={inward.refresh}
              invData={inv.data} invLoading={inv.loading} filters={inwardFilters} setFilters={setInwardFilters} sidebarTop={sidebarTop}
              sheetOpen={inwardSheetOpen} setSheetOpen={setInwardSheetOpen} v2={v2on ? { active: true, dates: inwardDates, setDates: setInwardDates, refresh: inward.refresh, loading: !!inward.loading } : null} />
          : <div style={{ padding: 24, fontSize: 13, color: IC.t3 }}>You don't have access to Inventory → Inward.</div>)}
        {tab === 'demand' && (hasDemand
          ? <Suspense fallback={<div style={{ padding: 24, fontSize: 13, color: IC.t3 }}>Loading demand planning…</div>}><DemandPlanPage isAdmin={isAdmin} allowedTabs={allowedTabs} v2={v2on} phone={invMobile || isMobile} access={demandPageAccess} onDemandCtrl={setDemandCtrl} /></Suspense>
          : <div style={{ padding: 24, fontSize: 13, color: IC.t3 }}>You don't have access to Inventory → Demand planning.</div>)}
        {tab === 'incoming' && (hasInward
          ? <IncomingPage data={incoming.data} loading={incoming.loading} error={incoming.error} invData={inv.data} invLoading={inv.loading} isAdmin={isAdmin} onRetry={incoming.refresh}
              phoneCtl={{ dates: poDates, filters: poFilters, setFilters: setPoFilters, sheetOpen: poSheetOpen, setSheetOpen: setPoSheetOpen }}
              v2={v2on ? { active: true, refresh: incoming.refresh, loading: !!incoming.loading } : null} />
          : <div style={{ padding: 24, fontSize: 13, color: IC.t3 }}>You don't have access to Inventory → Incoming.</div>)}
      </div>
    </div>
  )
  if (!v2on) return inner
  const tabs = [
    (!allowedTabs || allowedTabs.includes('inventory') || allowedTabs.includes('inventory:detail')) && ['health', 'Health'],
    (!allowedTabs || allowedTabs.includes('inventory:sales')) && ['sales', 'Sales & allocation'],
    hasInward && ['inward', 'Inward'],
    hasInward && ['incoming', 'POs'],
    hasDemand && ['demand', 'Demand planning'],
  ].filter(Boolean)
  return (
    <InventoryFrameV2 tab={tab} setTab={t => { setOosOpen(false); setTab(t) }} tabs={tabs} oosOpen={tab === 'health' && oosOpen} onBack={() => setOosOpen(false)}>
      {inner}
    </InventoryFrameV2>
  )
}
