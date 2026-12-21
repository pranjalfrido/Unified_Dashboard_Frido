// Inventory history: requests to GET /api/inventory?mode=history (api/_inventoryHistory.js, admin only), the hooks the
// laptop and phone views share, and the Excel downloads. The maths is in model.js.
import { useEffect, useMemo, useRef, useState } from 'react'
import { authFetch } from '../../authFetch.js'
import { LONG_CHUNK, addDays, buildTrend, rangeOf, historyParams, hasFilters, masterIndex, movers, trendSheets, productSheet, daySheet } from './model.js'

const API = import.meta.env.VITE_API_URL || ''

export function historyUrl(params) {
  const q = new URLSearchParams({ mode: 'history' })
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === '') continue
    if (Array.isArray(v)) v.forEach(x => q.append(k, x))
    else q.set(k, v)
  }
  return `${API}/api/inventory?${q}`
}

// One promise per distinct request for the life of the page (the browser cache holds it across reloads: the API sends
// Cache-Control: private, max-age up to the next hourly write).
const memo = new Map()
export function fetchHistory(params) {
  const url = historyUrl(params)
  if (memo.has(url)) return memo.get(url)
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0
  const p = authFetch(url).then(async r => {
    if (!r.ok) throw new Error(r.status === 403 ? 'Admins only' : `HTTP ${r.status}`)
    const j = await r.json()
    if (typeof window !== 'undefined') (window.__invHistoryTimings ||= []).push({ kind: params.kind, ms: Math.round(performance.now() - t0), bytesBilled: j.bytesBilled ?? null, source: j.source || null })
    return j
  })
  memo.set(url, p)
  p.catch(() => memo.delete(url))
  if (memo.size > 60) memo.delete(memo.keys().next().value)
  return p
}

// { data, error, loading } for one request; params null = nothing fetched. Debounced so a burst of filter clicks sends
// one request; while a new answer is on its way the last one stays on screen.
export function useHistoryFetch(params, { debounce = 250 } = {}) {
  const key = params ? JSON.stringify(params) : null
  const [state, setState] = useState({ key: null, data: null, error: null })
  const seq = useRef(0)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!key) return
    const my = ++seq.current
    const t = setTimeout(() => fetchHistory(JSON.parse(key)).then(
      data => { if (seq.current === my) setState({ key, data, error: null }) },
      error => { if (seq.current === my) setState({ key, data: null, error }) }), state.key ? debounce : 0)
    return () => clearTimeout(t)
  }, [key, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  // retry (phone "Try again"): a failed request is already dropped from the memo, so this sends one new request for this card only.
  const retry = () => { setState(s => ({ ...s, key: null, error: null })); setTick(t => t + 1) }
  return { data: state.data, error: state.key === key ? state.error : null, loading: !!key && state.key !== key, retry }
}

// Shared state of the section: Health's filters → params; the range (7 / 15 / 30 days are sliced from one 30-day
// answer, which with no filters is the hourly precomputed file; custom ranges and filters go to BigQuery).
export function useHistory({ filters, search, skus }) {
  const params = useMemo(() => historyParams(filters, search), [filters, search])
  const [preset, setPreset] = useState(30)
  const [custom, setCustom] = useState(null)
  const trendParams = useMemo(() => (preset === 'custom' && custom ? { kind: 'trend', ...params, from: custom.from, to: custom.to } : { kind: 'trend', ...params }), [preset, custom, params])
  const trend = useHistoryFetch(trendParams)
  const model = useMemo(() => (trend.data ? buildTrend(trend.data) : null), [trend.data])
  const r = useMemo(() => (model ? rangeOf(model, preset === 'custom' ? 'custom' : preset) : null), [model, preset])
  const index = useMemo(() => masterIndex(skus || []), [skus])
  const pickPreset = v => {
    if (v === 'custom' && !custom && model) setCustom({ from: model.from, to: model.to })
    setPreset(v)
  }
  return { params, filtered: hasFilters(params), preset, setPreset: pickPreset, custom: custom || (model ? { from: model.from, to: model.to } : null), setCustom, model, r, index, error: trend.error, retry: trend.retry, loading: trend.loading }
}

export const productParams = (h, sel) => (sel ? { kind: 'product', ...h.params, from: h.r.from, to: h.r.to, ...(sel.ms ? { ms: sel.ms } : { cat: sel.cat, sub: sel.sub }) } : null)

export const dateParams = (h, a, b) => ({ kind: 'date', ...h.params, date: a.shown, ...(b && b.shown !== a.shown ? { compare: b.shown } : {}) })

// The SKU the Product tab opens with: the biggest SKU mover of the range.
export function defaultProduct(h) {
  const m = movers(h.model, h.r, 'sku').sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0]
  return m ? { ms: m.ms } : null
}

async function writeXlsx(sheets, name) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const [title, rows] of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), title)
  XLSX.writeFile(wb, name)
}
export async function downloadTrend(model, r, params) {
  const parts = []
  for (let f = r.from; f <= r.to; f = addDays(f, LONG_CHUNK)) {
    const t = [addDays(f, LONG_CHUNK - 1), r.to].sort()[0]
    parts.push(await fetchHistory({ kind: 'long', ...params, from: f, to: t }))
  }
  const { s1, s2, s3 } = trendSheets(model, r, parts)
  await writeXlsx([['Master SKU x day', s1], ['Facility x day', s2], ['Long', s3]], `inventory_history_${r.from}_to_${r.to}.xlsx`)
}
export const downloadProduct = (hist, resp, r) => writeXlsx([['History', productSheet(hist, resp)]], `inventory_history_${hist.title.replace(/[^\w-]+/g, '_')}_${r.from}_to_${r.to}.xlsx`)
export const downloadDay = (rows, a, b) => writeXlsx([[a, daySheet(rows, a, b)]], `inventory_on_${a}${b ? `_vs_${b}` : ''}.xlsx`)
