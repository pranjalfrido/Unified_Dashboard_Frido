// Inventory → Incoming: the browser-side derivation shared by the phone / old layout (IncomingPage.jsx) and the
// new desktop layout (desktop/incoming/IncomingDesktopV2.jsx), so both show the same numbers.
// `source` and `range` (PO raised date, from poDateRange; null = all dates) filter everything; `q` (search) filters only
// the Future POs and vendor tables. The headline "booked this month vs last month" ignores `range` (it is a fixed comparison).
import { useMemo } from 'react'
import { stockIndex, attachStock, pctChange, dayDiff, SOURCE_TYPES } from './inwardUtils.js'
import { decodeBooked, arrivalsByWeek, vendorPendency, bookedBetween, sameDaysLastMonth, inPoRange } from './incomingModel.js'

const hit = (q, ...vals) => vals.some(v => String(v || '').toLowerCase().includes(q))

export function useIncomingView({ data, invData, source, q, vendor, range = null }) {
  const today = data?.today
  const statuses = useMemo(() => data?.statuses || [], [data])
  const labelOf = useMemo(() => Object.fromEntries(statuses.map(s => [s.id, s.label])), [statuses])
  const allLines = useMemo(() => {
    const cols = data?.lineCols || []
    const skus = data?.skus || {}
    return (data?.lines || []).map(a => {
      const l = Object.fromEntries(cols.map((c, i) => [c, a[i]]))
      const s = skus[l.sku] || {}
      return { ...l, name: s.name || l.sku, category: s.category, subCategory: s.subCategory, _key: `${l.po}|${l.sku}` }
    })
  }, [data])
  const allBooked = useMemo(() => decodeBooked(data), [data])
  const sources = useMemo(() => {
    const have = new Set([...allBooked.map(r => r.sourceType), ...allLines.map(l => l.sourceType)])
    return [...SOURCE_TYPES, 'Unmapped'].filter(s => have.has(s))
  }, [allBooked, allLines])

  const rFrom = range?.from || null, rTo = range?.to || null
  const lines = useMemo(() => allLines.filter(l => (source === 'all' || l.sourceType === source) && inPoRange(l.raised, range)), [allLines, source, rFrom, rTo]) // eslint-disable-line react-hooks/exhaustive-deps
  const sourceBooked = useMemo(() => (source === 'all' ? allBooked : allBooked.filter(r => r.sourceType === source)), [allBooked, source])
  const booked = useMemo(() => (range ? sourceBooked.filter(r => inPoRange(r.d, range)) : sourceBooked), [sourceBooked, rFrom, rTo]) // eslint-disable-line react-hooks/exhaustive-deps
  const needle = (q || '').trim().toLowerCase()
  const searched = useMemo(() => (needle ? lines.filter(l => hit(needle, l.po, l.sku, l.name, l.vendor, l.facility, l.subCategory)) : lines), [lines, needle])

  const kpi = useMemo(() => {
    if (!today) return null
    const open = lines.filter(l => l.status !== 'full')
    const sum = ls => ls.reduce((a, l) => a + (l.pending || 0), 0)
    const pos = ls => new Set(ls.map(l => l.po)).size
    const prevRange = sameDaysLastMonth(today)
    const mtd = bookedBetween(sourceBooked, `${today.slice(0, 7)}-01`, today), prev = bookedBetween(sourceBooked, prevRange.from, prevRange.to)
    const due30 = open.filter(l => l.status === 'due30'), overdue = open.filter(l => l.status === 'arriving' || l.status === 'stale')
    const full = lines.filter(l => l.status === 'full')
    return {
      mtd, prev, mtdDelta: pctChange(mtd.pos, prev.pos),
      openPos: pos(open), openLines: open.length, pending: sum(open), unclear: open.filter(l => l.unit === 'unclear').length,
      due30: sum(due30), due30Lines: due30.length, overdue: sum(overdue), stale: sum(open.filter(l => l.status === 'stale')),
      later: sum(open.filter(l => l.status === 'later')), arriving: sum(open.filter(l => l.status === 'arriving')), noeta: sum(open.filter(l => l.status === 'noeta')),
      toClosePos: pos(full), toCloseLines: full.length,
    }
  }, [lines, sourceBooked, today])

  const arrivals = useMemo(() => (today ? arrivalsByWeek(lines, today) : []), [lines, today])
  const vendorRows = useMemo(() => vendorPendency(searched, data?.vendorPerf), [searched, data])
  const vendorLines = useMemo(() => (vendor ? searched.filter(l => l.vendor === vendor) : []), [searched, vendor])

  const idx = useMemo(() => stockIndex(invData), [invData])
  const futureRows = useMemo(() => {
    const fut = searched.filter(l => l.status === 'due30' || l.status === 'later')
    const stock = new Map(attachStock([...new Set(fut.map(l => l.sku))].map(sku => ({ sku })), idx).map(r => [r.sku, r]))
    return fut.map(l => {
      const s = stock.get(l.sku) || {}
      return { ...l, daysToGo: dayDiff(today, l.eta), stock: s.stock ?? null, avgSale: s.avgSale ?? null, doi: s.doi ?? null }
    })
  }, [searched, idx, today])

  return { today, labelOf, allLines, sources, lines, booked, searched, kpi, arrivals, vendorRows, vendorLines, futureRows }
}
