// Inventory → POs, desktop: the page's derived data. Decodes the payload the same way as useIncomingView (phone), then applies the
// desktop filters (sources, warehouses, PO date, status) and builds every section. useIncomingView is left as it is.
import { useMemo } from 'react'
import { stockIndex, attachStock, dayDiff, SOURCE_TYPES } from '../../inwardUtils.js'
import { decodeBooked, arrivalsByWeek } from '../../incomingModel.js'
import { filterLines, filterBooked, statusTotals, closeOut, bookingPace, vendorTable, sourceShift } from './posModel.js'

export function usePosView({ data, invData, sources, warehouses, range, status }) {
  const today = data?.today
  const statuses = useMemo(() => data?.statuses || [], [data])
  const labelOf = useMemo(() => Object.fromEntries(statuses.map(s => [s.id, s.label])), [statuses])
  const allLines = useMemo(() => {
    const cols = data?.lineCols || []
    const skus = data?.skus || {}
    return (data?.lines || []).map(a => {
      const l = Object.fromEntries(cols.map((c, i) => [c, a[i]]))
      const s = skus[l.sku] || {}
      return { ...l, name: s.name || l.sku, category: s.category, subCategory: s.subCategory, nameFixed: !!s.nameFixed, _key: `${l.po}|${l.sku}` }
    })
  }, [data])
  const allBooked = useMemo(() => decodeBooked(data), [data])
  const sourceOpts = useMemo(() => {
    const have = new Set([...allBooked.map(r => r.sourceType), ...allLines.map(l => l.sourceType)])
    return [...SOURCE_TYPES, 'Unmapped'].filter(s => have.has(s))
  }, [allBooked, allLines])
  const warehouseOpts = useMemo(() => {
    const n = new Map()
    for (const l of allLines) if (l.status !== 'full') n.set(l.facility || 'Unknown', (n.get(l.facility || 'Unknown') || 0) + 1)
    for (const r of allBooked) if (!n.has(r.facility || 'Unknown')) n.set(r.facility || 'Unknown', 0)
    return [...n].sort((a, b) => b[1] - a[1]).map(([f]) => f)
  }, [allLines, allBooked])

  const base = { sources, warehouses }
  const rKey = `${range?.from || ''}|${range?.to || ''}`
  // Before the status filter: the hero, its Status panel and the KPI strip. After it: every section below.
  const scoped = useMemo(() => filterLines(allLines, { ...base, range }), [allLines, sources, warehouses, rKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const lines = useMemo(() => (status ? scoped.filter(l => l.status === status) : scoped), [scoped, status])
  const bookedAll = useMemo(() => filterBooked(allBooked, base), [allBooked, sources, warehouses]) // eslint-disable-line react-hooks/exhaustive-deps
  const booked = useMemo(() => (range ? filterBooked(bookedAll, { range }) : bookedAll), [bookedAll, rKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(() => statusTotals(scoped), [scoped])
  const close = useMemo(() => closeOut(scoped), [scoped])
  const pace = useMemo(() => (today ? bookingPace(bookedAll, today) : null), [bookedAll, today])
  const shift = useMemo(() => (today ? sourceShift(bookedAll, today) : null), [bookedAll, today])
  const arrivals = useMemo(() => (today ? arrivalsByWeek(lines, today) : []), [lines, today])
  const vendors = useMemo(() => vendorTable(lines, data?.vendorPerf, status ? closeOut(lines) : close), [lines, data, status, close])

  const idx = useMemo(() => stockIndex(invData), [invData])
  const future = useMemo(() => {
    const fut = lines.filter(l => l.status === 'due30' || l.status === 'later')
    const stock = new Map(attachStock([...new Set(fut.map(l => l.sku))].map(sku => ({ sku })), idx).map(r => [r.sku, r]))
    return fut.map(l => {
      const s = stock.get(l.sku) || {}
      return { ...l, daysToGo: dayDiff(today, l.eta), stock: s.stock ?? null, avgSale: s.avgSale ?? null, doi: s.doi ?? null }
    })
  }, [lines, idx, today])

  return { today, labelOf, allLines, sourceOpts, warehouseOpts, scoped, lines, bookedAll, booked, totals, close, pace, shift, arrivals, vendors, future }
}
