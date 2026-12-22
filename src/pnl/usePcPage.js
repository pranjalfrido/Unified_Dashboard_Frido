import { useEffect, useMemo, useRef, useState } from 'react'
import { filterRows, monthLabel, addMonths, asList } from './productCostViews.js'
import { download } from './productCostFmt.js'
import { useProductCost } from './useProductCost.js'
import { usePcReview } from './usePcReview.js'

// Gap types tied to SKUs, with their ₹ at stake (as the server's gap cards) and whether the vendor filter applies.
const GAP_VALUE = { soldNoCost: x => x.revenue60, noBom: x => x.revenue60, zeroDuty: x => x.goods, rateOutliers: x => x.rate * x.qty, pending: x => x.goods, unallocated: x => x.value, pkgHighShare: x => x.revenue60 }
const GAP_VENDOR = { rateOutliers: true, pending: true }
const gapSkus = x => (Array.isArray(x.skus) ? x.skus : x.sku ? [x.sku] : [])

// Shared page state for a sub-tab: data, month, filters, quick-filter chip, drawer.
export function usePcPage(source, range, onEnd) {
  const { d, loading, error, loadedMonths, loadMonth, loadAll, loadGaps, fetchGaps, gapsError, reload, nonce } = useProductCost(source, range)
  const rv = usePcReview({ source, d, reload }) // Review & sign-off (reviewers only; rv.can)
  const [f, setF] = useState({ category: [], sub: [], vendor: [], basis: '', search: '' })
  const [monthPick, setMonth] = useState(null)
  const [chip, setChip] = useState('all')
  const [drawer, setDrawer] = useState(null) // { type: 'sku', row } | { type: 'gap', card } | { type: 'ship', id }
  const [exporting, setExporting] = useState(false)
  useEffect(() => { if (d?.endMonth) onEnd?.(d.endMonth) }, [d?.endMonth, onEnd])
  const month = d ? (monthPick && d.range.includes(monthPick) ? monthPick : d.endMonth) : null
  useEffect(() => { if (month) loadMonth(month) }, [month, loadMonth])
  const prevEnd = d && d.range.includes(addMonths(d.endMonth, -1)) ? addMonths(d.endMonth, -1) : null
  useEffect(() => { if (prevEnd) loadMonth(prevEnd) }, [prevEnd, loadMonth])
  const skus = useMemo(() => d?.skus || {}, [d])
  const rowsAll = useMemo(() => (d ? filterRows(d.rows, skus, { ...f, month: null }) : []), [d, skus, f])
  // With a filter on, every month's rows are loaded once (the same request as the all-months Excel) so the charts and
  // KPI sparklines follow the filter too, and the gap lists are loaded so Data health can. everyRows: filtered, all months.
  const filtered = ['category', 'sub', 'vendor'].some(k => asList(f[k]).length > 0) || !!(f.search || '').trim()
  const dataKey = d ? `${d.startMonth}|${d.endMonth}|${d.loadedAt}|${nonce}` : null
  const [every, setEvery] = useState({ key: null, rows: null, skus: null })
  const asked = useRef(null)
  useEffect(() => {
    if (!filtered || !dataKey || asked.current === dataKey) return
    asked.current = dataKey
    loadGaps()
    loadAll().then(a => setEvery({ key: dataKey, rows: a.rows, skus: a.skus }), () => { asked.current = null })
  }, [filtered, dataKey, loadAll, loadGaps])
  const everyRows = useMemo(() => (filtered && every.key === dataKey ? filterRows(every.rows, { ...every.skus, ...skus }, { ...f, month: null }) : null), [filtered, every, dataKey, skus, f])
  const monthRows = useMemo(() => rowsAll.filter(r => r.m === month), [rowsAll, month])
  const cats = useMemo(() => d?.facets?.cats || [], [d])
  // Sub-category choices follow the picked categories; vendor choices are this tab's vendors (Overall: all, Domestic:
  // domestic, Import: import), as the server lists them for the source.
  const subs = useMemo(() => (d?.facets ? [...new Set(d.facets.subs.filter(s => !asList(f.category).length || asList(f.category).includes(s.cat)).map(s => s.sub))] : []), [d, f.category])
  const vendors = useMemo(() => (d ? [...new Set(d.vendors.map(v => v.vendor))].sort((a, b) => a.localeCompare(b)) : []), [d])
  // Picking categories drops sub-categories that are no longer in them.
  const setFilter = (key, v) => setF(x => {
    const next = { ...x, [key]: v }
    if (key === 'category' && d?.facets && asList(v).length) next.sub = asList(x.sub).filter(sb => d.facets.subs.some(o => o.sub === sb && asList(v).includes(o.cat)))
    return next
  })
  const clearFilters = () => setF(x => ({ ...x, category: [], sub: [], vendor: [], search: '' }))
  // Lists keyed by SKU (vendor savings, gap lists, shipments): the same category / sub-category / search filters as the
  // rows; vendorsOf() gives an item's vendors for the vendor filter (no vendorsOf = the vendor filter does not apply).
  const keepSku = (sku, vendorsOf) => {
    const s = skus[sku] || {}, q = (f.search || '').trim().toLowerCase()
    if (asList(f.category).length && !asList(f.category).includes(s.cat)) return false
    if (asList(f.sub).length && !asList(f.sub).includes(s.sub)) return false
    if (asList(f.vendor).length && vendorsOf && !vendorsOf().some(v => asList(f.vendor).includes(v))) return false
    if (q && !(String(sku).toLowerCase().includes(q) || String(s.sub || '').toLowerCase().includes(q) || String(s.cat || '').toLowerCase().includes(q))) return false
    return true
  }
  // Data health under a filter: gap types tied to SKUs (sold with no cost, no BOM, zero duty, unusual rates, pending
  // shipments, unlinked charges with a SKU) are recounted over the filtered SKUs; the rest have no SKU (unmapped Tally
  // names, packaging, vendor exclusions) and stay as they are, marked "not filtered".
  const gapList = (key, list) => (!filtered || !GAP_VALUE[key] || !list ? list : list.filter(x => gapSkus(x).some(k => keepSku(k, GAP_VENDOR[key] && x.vendor ? () => [x.vendor] : null))))
  const gapCardsOf = cards => (!filtered ? cards : cards.map(c => {
    if (!GAP_VALUE[c.key]) return { ...c, scope: `${c.scope} · not filtered (no SKU)` }
    const list = d?.gaps?.[c.key]
    if (!list) return { ...c, scope: `${c.scope} · filtering…` }
    const l = gapList(c.key, list)
    return { ...c, count: l.length, value: Math.round(l.reduce((a, x) => a + (Number(GAP_VALUE[c.key](x)) || 0), 0)) }
  }).filter(c => c.count > 0).sort((a, b) => b.value - a.value || b.count - a.count))
  const cov = m => d?.coverage?.[m] || { partial: false }
  const exportAll = async (toRow, name) => {
    setExporting(true)
    try { const all = await loadAll(); download(name, filterRows(all.rows, all.skus, { ...f, month: null }).map(r => toRow(r, all.skus))) } finally { setExporting(false) }
  }
  const openGap = card => { loadGaps(); setDrawer({ type: 'gap', card }) }
  const monthOptions = d ? d.range.map(m => ({ id: m, label: `${monthLabel(m)}${cov(m).partial ? (cov(m).noData ? ' · no data' : ' · partial') : ''}` })) : []
  const scrollTo = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  // The drawer / sheet keeps the row it was opened with; after an adjustment the same SKU-month's new row is shown.
  const freshRow = r => (r && d ? d.rows.find(x => x.k === r.k && x.m === r.m) || r : r)
  return { rv, freshRow, reload, fetchGaps, d, loading, error, loadedMonths, loadGaps, monthLoading: !!month && !loadedMonths.has(month), f, setFilter, clearFilters, filtered, keepSku, everyRows, gapList, gapCardsOf, month, setMonth, chip, setChip, drawer, setDrawer, exporting, exportAll, skus, rowsAll, monthRows, cats, subs, vendors, cov, openGap, gapsError, monthOptions, scrollTo }
}


// Every row lives in its card's own scroll box (no pager). Long lists render progressively: the first `step` rows, then
// more as the box nears its end, invisible to the user. resetKey (view / filter / sort) starts again from the top.
export function useProgressive(total, resetKey, step = 120) {
  const [st, setSt] = useState({ key: resetKey, n: step })
  const n = st.key === resetKey ? st.n : step // a new view / filter / sort starts from the top
  const onScroll = e => {
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 900 && n < total) setSt({ key: resetKey, n: Math.min(total, n + step) })
  }
  return [Math.min(n, total), onScroll]
}
