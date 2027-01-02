// Page state for Inventory > Demand planning.
//   const d = useDemandPlan({ isAdmin, allowedTabs })
//   d = { summary, loading, error, plan, products, controls, setControls(patch), setSkuOverride(sku, patch), setProductOverride(key, patch), clearSkuOverride(sku),
//         rateChoice, setRateChoice(patch|fn), resetRateChoice()   (shared rate choice, see rateChoice.js),
//         clearOverrides(), qtyEdits, setQtyEdit(sku, qty|null), editedCount, today, access:{cost,margin},
//         marketing {month, entries}, marketingRows, setMarketingMonth(m), setMarketingEntry(sku, patch), setMarketingMany(skus, patch), replaceMarketingFromCsv(entries), clearMarketing(),
//         access:{cost,margin,marketingEdit,marketingView,marketingOnly},
//         openProduct(key), closeProduct, openKey, loadHistory(key) -> Promise (cached in session), plannerFilter, setPlannerFilter,
//         registerExport(tabId, fn) -> unregister, hasExport(tabId), runExport(tabId) }
// Phone "Export this tab (CSV)" (header menu): a tab registers what its CSV export does, e.g. in an effect:
//   useEffect(() => d.registerExport('slowdead', csv), [d.registerExport, csv])      // the effect returns the unregister fn
// Tabs that do not register fall back to the PO draft (Summary / Planner / Critical / Supply vs demand); Trends registers its own;
// other unregistered tabs hide the menu item.
// The summary is fetched once when the page first mounts (or taken from fixtureSummary when VITE_DEMAND_FIXTURE=1).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { authFetch } from '../../authFetch.js'
import { demandAccess } from '../access.js'
import { defaultControls, planAll, withGlobal, withSkuOverride, withProductOverride, clearSkuOverride, toDateStr } from '../plan.js'
import { rollupProducts } from '../index.js'
import { fixtureSummary, fixtureToday } from '../fixtures.js'
import { marketingRows } from '../marketing.js'
import { choiceOf, withChoice, defaultChoice, loadChoice, saveChoice, writeChoiceToUrl } from '../rateChoice.js'
import { applyMarketing, nextMonthOf } from './marketingUi.jsx'
import { filterSummary, readSourceFromUrl, writeSourceToUrl } from '../source.js'

const API = import.meta.env.VITE_API_URL || ''
export const USE_FIXTURE = import.meta.env.VITE_DEMAND_FIXTURE === '1'
const historyCache = new Map()   // session cache, key -> Promise

export function localToday() {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export function accessOf(summary, opts = {}) {
  const fromRole = demandAccess({ isAdmin: opts.isAdmin ?? true, tabs: opts.allowedTabs ?? null })
  const s = summary?.access
  // Marketing flags: props (opts.access) and the role may only restrict; the server's summary.access.marketing can restrict further. Absent = full access (fixture mode).
  const p = opts.access || {}, rm = fromRole.marketing || {}, sm = s?.marketing || {}
  const marketingOnly = !!(p.marketingOnly ?? rm.marketingOnly ?? s?.marketingOnly ?? false)
  const marketingView = (p.marketingView ?? rm.view ?? true) !== false && sm.view !== false
  const marketingEdit = marketingView && (p.marketingEdit ?? rm.edit ?? true) !== false && sm.edit !== false
  return { admin: !!(opts.isAdmin ?? true), cost: fromRole.cost && (s ? !!s.cost : true), margin: fromRole.margin && (s ? !!s.margin : true), marketingOnly, marketingView: marketingView || marketingOnly, marketingEdit }
}

export function useDemandPlan(opts = {}) {
  const { isAdmin = true, allowedTabs = null, access: accessProp = null } = opts
  const [rawSummary, setRawSummary] = useState(null)
  const [source, setSourceState] = useState(() => readSourceFromUrl())
  const summary = useMemo(() => filterSummary(rawSummary, source), [rawSummary, source])
  const sourceRef = useRef(source)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [cp, setCp] = useState(null)              // { controls, plan }
  const [qtyEdits, setQtyEdits] = useState({})
  const [openKey, setOpenKey] = useState(null)
  const [plannerFilter, setPlannerFilter] = useState({})
  const sumRef = useRef(null)
  const today = useMemo(() => (USE_FIXTURE ? fixtureToday : localToday()), [])

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      let s
      if (USE_FIXTURE) s = fixtureSummary
      else {
        const res = await authFetch(`${API}/api/demand-plan?part=summary`)
        const j = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(j.error || `API error ${res.status}`)
        s = j
      }
      setRawSummary(s)
      const v = filterSummary(s, sourceRef.current)
      sumRef.current = v
      const controls = withChoice({ ...defaultControls(), marketing: { month: nextMonthOf(toDateStr(today)), entries: {} } }, loadChoice(toDateStr(today)))
      setCp({ controls, plan: planAll(v, controls, toDateStr(today)) })
    } catch (e) { setError(e.message || 'Could not load') } finally { setLoading(false) }
  }, [today])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const apply = useCallback((fn, changed) => {
    setCp(prev => {
      if (!prev || !sumRef.current) return prev
      const controls = fn(prev.controls)
      return { controls, plan: planAll(sumRef.current, controls, today, changed ? { prev: prev.plan, changed } : {}) }
    })
  }, [today])

  // Global Source filter: re-plan the same controls on that source's SKUs (kept in the URL so a link opens with the same source).
  const rawRef = useRef(null)
  useEffect(() => { rawRef.current = rawSummary }, [rawSummary])
  const setSource = useCallback(next => {
    sourceRef.current = next; setSourceState(next); writeSourceToUrl(next)
    const v = filterSummary(rawRef.current, next)
    if (!v) return
    sumRef.current = v
    setCp(prev => (prev ? { controls: prev.controls, plan: planAll(v, prev.controls, today) } : prev))
  }, [today])
  const setControls = useCallback(patch => apply(c => withGlobal(c, patch)), [apply])
  // r15: the ONE rate choice (method, Best window, exclude sale days, custom rates). setRateChoice(patch | fn(choice) -> choice); resetRateChoice() = Forecast, 30d, no custom.
  const setRateChoice = useCallback(p => apply(c => { const cur = choiceOf(c); const n = typeof p === 'function' ? p(cur) : { ...cur, ...p, custom: { ...cur.custom, ...(p.custom || {}) } }; return withChoice(c, n) }), [apply])
  const resetRateChoice = useCallback(() => apply(c => withChoice(c, defaultChoice())), [apply])
  const setSkuOverride = useCallback((sku, patch) => apply(c => withSkuOverride(c, sku, patch), new Set([sku])), [apply])
  const setProductOverride = useCallback((key, patch) => {
    const skus = new Set((sumRef.current?.skus || []).filter(x => x.product === key).map(x => x.sku))
    apply(c => {
      const nulls = Object.keys(patch).filter(k => patch[k] === null)
      let n = withProductOverride(c, key, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== null)))
      if (nulls.length) {
        const cur = { ...(n.productOverrides[key] || {}) }
        nulls.forEach(k => delete cur[k])
        n = { ...n, productOverrides: { ...n.productOverrides, [key]: cur } }
      }
      return n
    }, skus)
  }, [apply])
  // Marketing plan (in-session): controls.marketing = { month, entries:{[sku]:{push,adSpend,uplift,note}} }. Changed SKUs take the fast re-plan path.
  const canEditRef = useRef(true)
  const mk = useCallback(action => {
    if (action.type !== 'month' && !canEditRef.current) return
    setCp(prev => {
      if (!prev || !sumRef.current) return prev
      const { state, changed } = applyMarketing(prev.controls.marketing, action)
      if (state === prev.controls.marketing) return prev
      const controls = { ...prev.controls, marketing: state }
      return { controls, plan: planAll(sumRef.current, controls, today, changed ? { prev: prev.plan, changed } : {}) }
    })
  }, [today])
  const setMarketingMonth = useCallback(month => mk({ type: 'month', month }), [mk])
  const setMarketingEntry = useCallback((sku, patch) => mk({ type: 'entry', sku, patch }), [mk])
  const setMarketingMany = useCallback((skus, patch) => mk({ type: 'many', skus, patch }), [mk])
  const replaceMarketingFromCsv = useCallback(entries => mk({ type: 'csv', entries }), [mk])
  const clearMarketing = useCallback(() => mk({ type: 'clear' }), [mk])
  const clearSku = useCallback(sku => apply(c => clearSkuOverride(c, sku), new Set([sku])), [apply])
  const clearOverrides = useCallback(() => { apply(c => ({ ...c, overrides: {}, productOverrides: {} })); setQtyEdits({}) }, [apply])
  const setQtyEdit = useCallback((sku, qty) => setQtyEdits(q => {
    const n = { ...q }
    if (qty == null || qty === '' || !Number.isFinite(Number(qty))) delete n[sku]; else n[sku] = { qty: Math.max(0, Math.round(Number(qty))) }
    return n
  }), [])

  const plan = cp?.plan || null
  const controls = cp?.controls || null
  const rateChoice = useMemo(() => choiceOf(controls), [controls])
  useEffect(() => { if (!controls) return; saveChoice(rateChoice, toDateStr(today)); writeChoiceToUrl(rateChoice) }, [controls, rateChoice, today])
  const products = useMemo(() => (plan && summary ? rollupProducts(plan, summary) : []), [plan, summary])
  const access = useMemo(() => accessOf(summary, { isAdmin, allowedTabs, access: accessProp }), [summary, isAdmin, allowedTabs, accessProp])
  useEffect(() => { canEditRef.current = access.marketingEdit }, [access.marketingEdit])
  const marketing = controls?.marketing || null
  const marketingRowsMemo = useMemo(() => (plan && summary && marketing ? marketingRows(summary, plan.rows, { month: marketing.month, today: toDateStr(today), entries: marketing.entries }) : null), [plan, summary, marketing, today])
  // r29: a cleared override (e.g. a reset custom rate) leaves an empty {} behind; count only overrides that still hold a value
  const liveOv = o => Object.values(o || {}).filter(v => v && Object.values(v).some(x => x != null)).length
  const editedCount = (controls ? liveOv(controls.overrides) + liveOv(controls.productOverrides) : 0) + Object.keys(qtyEdits).length

  // Per-tab CSV export registry (see header). Stored in a ref so a registering tab never re-renders the page.
  const exportsRef = useRef({})
  const [exportVer, setExportVer] = useState(0)   // bumps when a tab registers, so the header menu can show / hide its export item
  const registerExport = useCallback((tabId, fn) => {
    exportsRef.current[tabId] = fn; setExportVer(v => v + 1)
    return () => { if (exportsRef.current[tabId] === fn) { delete exportsRef.current[tabId]; setExportVer(v => v + 1) } }
  }, [])
  const hasExport = useCallback(tabId => typeof exportsRef.current[tabId] === 'function', [])
  const runExport = useCallback(tabId => { const f = exportsRef.current[tabId]; if (typeof f === 'function') { f(); return true } return false }, [])

  const loadHistory = useCallback(key => {
    if (USE_FIXTURE) return Promise.resolve({ key, weeks: [], channels90: {}, warehouses: {}, lastGrn: null, adPushes: [] })
    if (!historyCache.has(key)) {
      // The history file is named by the product's slug (summary.products[].slug), not by its category::subCategory key.
      const slug = sumRef.current?.products?.find(x => x.key === key)?.slug || key
      const p = authFetch(`${API}/api/demand-plan?part=history&product=${encodeURIComponent(slug)}`)
        .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `API error ${r.status}`); return j })
      p.catch(() => historyCache.delete(key))
      historyCache.set(key, p)
    }
    return historyCache.get(key)
  }, [])

  return {
    rateChoice, setRateChoice, resetRateChoice, summary, rawSummary, source, setSource, loading, error, reload: load, plan, products, controls, setControls, setSkuOverride, setProductOverride, clearSkuOverride: clearSku, clearOverrides,
    qtyEdits, setQtyEdit, editedCount, today: toDateStr(today), access,
    openProduct: setOpenKey, closeProduct: useCallback(() => setOpenKey(null), []), openKey, loadHistory,
    plannerFilter, setPlannerFilter, registerExport, hasExport, runExport, exportVer,
    marketing, marketingRows: marketingRowsMemo, setMarketingMonth, setMarketingEntry, setMarketingMany, replaceMarketingFromCsv, clearMarketing,
  }
}
