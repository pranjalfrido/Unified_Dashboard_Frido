import { useEffect, useMemo, useState } from 'react'
import { filterRows, monthLabel, addMonths } from './productCostViews.js'
import { download } from './productCostFmt.js'
import { useProductCost } from './useProductCost.js'

// Shared page state for a sub-tab: data, month, filters, quick-filter chip, drawer.
export function usePcPage(source, range, onEnd) {
  const { d, loading, error, loadedMonths, loadMonth, loadAll, loadGaps, gapsError } = useProductCost(source, range)
  const [f, setF] = useState({ category: '', sub: '', vendor: '', basis: '', search: '' })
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
  const monthRows = useMemo(() => rowsAll.filter(r => r.m === month), [rowsAll, month])
  const cats = useMemo(() => d?.facets?.cats || [], [d])
  const subs = useMemo(() => (d?.facets ? d.facets.subs.filter(s => !f.category || s.cat === f.category).map(s => s.sub) : []), [d, f.category])
  const vendors = useMemo(() => (d ? [...new Set(d.vendors.map(v => v.vendor))] : []), [d])
  const setFilter = (key, v) => setF(x => ({ ...x, [key]: v, ...(key === 'category' ? { sub: '' } : {}) }))
  const cov = m => d?.coverage?.[m] || { partial: false }
  const exportAll = async (toRow, name) => {
    setExporting(true)
    try { const all = await loadAll(); download(name, filterRows(all.rows, all.skus, { ...f, month: null }).map(r => toRow(r, all.skus))) } finally { setExporting(false) }
  }
  const openGap = card => { loadGaps(); setDrawer({ type: 'gap', card }) }
  const monthOptions = d ? d.range.map(m => ({ id: m, label: `${monthLabel(m)}${cov(m).partial ? (cov(m).noData ? ' · no data' : ' · partial') : ''}` })) : []
  const scrollTo = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return { d, loading, error, loadedMonths, loadGaps, monthLoading: !!month && !loadedMonths.has(month), f, setFilter, month, setMonth, chip, setChip, drawer, setDrawer, exporting, exportAll, skus, rowsAll, monthRows, cats, subs, vendors, cov, openGap, gapsError, monthOptions, scrollTo }
}

