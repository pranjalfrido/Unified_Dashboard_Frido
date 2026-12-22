import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { authFetch } from '../authFetch.js'
import { logError } from '../errorLogger.js'

// Product Cost Analysis data for one sub-tab (source). The summary carries the end month only; other
// months' SKU rows are fetched when picked (or for the Excel export), the Gaps lists when Gaps is opened. Keeps every
// response small however many months there are (Vercel's 4.5 MB response limit).
const API = import.meta.env.VITE_API_URL || ''
const post = body => authFetch(`${API}/api/product-cost`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => r.json().then(j => (r.ok ? j : Promise.reject(new Error(j.error || `HTTP ${r.status}`)))))

export function useProductCost(source, range) {
  const reqKey = `${source}|${range.start}|${range.end || ''}`
  const [state, setState] = useState({ key: null, data: null, error: null })
  const [extra, setExtra] = useState({ key: null, months: {} })
  const [gaps, setGaps] = useState({ key: null, data: null, error: null })
  const inflight = useRef(new Set())
  // Review & sign-off: after an approval / adjustment the summary is fetched again in place (no skeleton), and the other
  // months' rows and the Data health lists are dropped so they load again with the new numbers.
  const [nonce, setNonce] = useState(0)
  const reload = useCallback(() => setNonce(n => n + 1), [])

  useEffect(() => {
    let live = true
    post({ source, startMonth: range.start, ...(range.end ? { endMonth: range.end } : {}) })
      .then(d => live && setState({ key: reqKey, data: d, error: null }), e => live && setState(s => ({ key: reqKey, data: s.data, error: e.message })))
    return () => { live = false }
  }, [reqKey, nonce]) // eslint-disable-line react-hooks/exhaustive-deps -- reqKey covers source and range

  const d0 = state.data
  const dataKey = d0 ? `${source}|${d0.startMonth}|${d0.endMonth}|${d0.loadedAt}|${nonce}` : null
  const base = useMemo(() => (d0 ? { source, startMonth: d0.startMonth, endMonth: d0.endMonth } : null), [d0, source])
  const months = useMemo(() => (extra.key === dataKey ? extra.months : {}), [extra, dataKey])
  // Older payloads (and tests) carry every month's rows: then every month counts as loaded.
  const loadedMonths = useMemo(() => new Set([...(d0?.rowMonths || d0?.range || []), ...Object.keys(months)]), [d0, months])

  const loadMonth = useCallback(m => {
    if (!base || loadedMonths.has(m) || inflight.current.has(`${dataKey}|${m}`)) return Promise.resolve()
    inflight.current.add(`${dataKey}|${m}`)
    return post({ ...base, action: 'rows', month: m }).then(r => {
      setExtra(e => ({ key: dataKey, months: { ...(e.key === dataKey ? e.months : {}), [m]: r } }))
      return r
    }).finally(() => inflight.current.delete(`${dataKey}|${m}`))
  }, [base, loadedMonths, dataKey])

  // Every month's rows (Excel "all months"): returns the rows once they are all here.
  const loadAll = useCallback(async () => {
    if (!d0) return { rows: [], skus: {} }
    let got
    try {
      got = await Promise.all(d0.range.filter(m => !loadedMonths.has(m)).map(m => post({ ...base, action: 'rows', month: m })))
    } catch (e) {
      logError('useProductCost.loadAll', e, { source, range })
      return { rows: [], skus: {}, error: e.message }
    }
    const rows = [...(d0.rows || []), ...Object.values(months).flatMap(x => x.rows || []), ...got.flatMap(x => x.rows || [])]
    const skus = Object.assign({}, d0.skus, ...Object.values(months).map(x => x.skus || {}), ...got.map(x => x.skus || {}))
    const seen = new Set()
    return { rows: rows.filter(r => { const k = `${r.k}|${r.m}`; if (seen.has(k)) return false; seen.add(k); return true }).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.m < b.m ? -1 : 1)), skus }
  }, [d0, base, loadedMonths, months, source, range])

  const loadGaps = useCallback(() => {
    if (!base || d0?.gaps || (gaps.key === dataKey && gaps.data) || inflight.current.has(`${dataKey}|gaps`)) return
    inflight.current.add(`${dataKey}|gaps`)
    post({ ...base, action: 'gaps' }).then(r => setGaps({ key: dataKey, data: r.gaps, error: null }), e => setGaps({ key: dataKey, data: null, error: e.message }))
      .finally(() => inflight.current.delete(`${dataKey}|gaps`))
  }, [base, d0, gaps, dataKey])

  // The Data health lists on demand, returned (Export ▾ → Data health lists): the same 'gaps' request the page already makes.
  const fetchGaps = useCallback(() => (!base ? Promise.resolve(null) : d0?.gaps ? Promise.resolve(d0.gaps) : gaps.key === dataKey && gaps.data ? Promise.resolve(gaps.data) : post({ ...base, action: 'gaps' }).then(r => r.gaps)), [base, d0, gaps, dataKey])

  const d = useMemo(() => {
    if (!d0) return null
    const extraRows = Object.values(months).flatMap(x => x.rows)
    const gapLists = d0.gaps || (gaps.key === dataKey ? gaps.data : null)
    const gapCounts = d0.gapCounts || Object.fromEntries(Object.entries(d0.gaps || {}).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]))
    return { ...d0, rows: extraRows.length ? [...d0.rows, ...extraRows] : d0.rows, skus: Object.assign({}, d0.skus, ...Object.values(months).map(x => x.skus)), gaps: gapLists, gapCounts }
  }, [d0, months, gaps, dataKey])

  return { d, loading: state.key !== reqKey, error: state.error, loadedMonths, loadMonth, loadAll, loadGaps, fetchGaps, gapsError: gaps.key === dataKey ? gaps.error : null, reload, nonce }
}
