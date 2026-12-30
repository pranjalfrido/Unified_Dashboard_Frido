// Page state for Inventory > Demand planning.
//   const d = useDemandPlan({ isAdmin, allowedTabs })
//   d = { summary, loading, error, plan, products, controls, setControls(patch), setSkuOverride(sku, patch), setProductOverride(key, patch), clearSkuOverride(sku),
//         clearOverrides(), qtyEdits, setQtyEdit(sku, qty|null), editedCount, today, access:{cost,margin},
//         openProduct(key), closeProduct, openKey, loadHistory(key) -> Promise (cached in session), plannerFilter, setPlannerFilter }
// The summary is fetched once when the page first mounts (or taken from fixtureSummary when VITE_DEMAND_FIXTURE=1).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { authFetch } from '../../authFetch.js'
import { demandAccess } from '../access.js'
import { defaultControls, planAll, withGlobal, withSkuOverride, withProductOverride, clearSkuOverride, toDateStr } from '../plan.js'
import { rollupProducts } from '../index.js'
import { fixtureSummary, fixtureToday } from '../fixtures.js'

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
  return { cost: fromRole.cost && (s ? !!s.cost : true), margin: fromRole.margin && (s ? !!s.margin : true) }
}

export function useDemandPlan(opts = {}) {
  const { isAdmin = true, allowedTabs = null } = opts
  const [summary, setSummary] = useState(null)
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
      sumRef.current = s
      setSummary(s)
      const controls = defaultControls()
      setCp({ controls, plan: planAll(s, controls, toDateStr(today)) })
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

  const setControls = useCallback(patch => apply(c => withGlobal(c, patch)), [apply])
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
  const clearSku = useCallback(sku => apply(c => clearSkuOverride(c, sku), new Set([sku])), [apply])
  const clearOverrides = useCallback(() => { apply(c => ({ ...c, overrides: {}, productOverrides: {} })); setQtyEdits({}) }, [apply])
  const setQtyEdit = useCallback((sku, qty) => setQtyEdits(q => {
    const n = { ...q }
    if (qty == null || qty === '' || !Number.isFinite(Number(qty))) delete n[sku]; else n[sku] = { qty: Math.max(0, Math.round(Number(qty))) }
    return n
  }), [])

  const plan = cp?.plan || null
  const controls = cp?.controls || null
  const products = useMemo(() => (plan && summary ? rollupProducts(plan, summary) : []), [plan, summary])
  const access = useMemo(() => accessOf(summary, { isAdmin, allowedTabs }), [summary, isAdmin, allowedTabs])
  const editedCount = (controls ? Object.keys(controls.overrides || {}).length + Object.keys(controls.productOverrides || {}).length : 0) + Object.keys(qtyEdits).length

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
    summary, loading, error, reload: load, plan, products, controls, setControls, setSkuOverride, setProductOverride, clearSkuOverride: clearSku, clearOverrides,
    qtyEdits, setQtyEdit, editedCount, today: toDateStr(today), access,
    openProduct: setOpenKey, closeProduct: useCallback(() => setOpenKey(null), []), openKey, loadHistory,
    plannerFilter, setPlannerFilter,
  }
}
