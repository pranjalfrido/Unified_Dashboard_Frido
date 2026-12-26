import { useEffect, useMemo, useState } from 'react'
import { buildPlan } from './planModel.js'
import { monthBounds, prevYm } from './targetModel.js'
import { todayIST } from '../overview/desktop/salesTrendData.js'

const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10)
const memo = new Map()

// Loads the three sales payloads the plan needs through the app's own period loader (prevLoaders.sales: same /api/bq requests and cache the
// Overview and Sales pages use; no new SQL): the month so far (or the whole closed month) with its SKU rows, the month before, and the last 90 days.
// Returns { plan, status: 'loading' | 'ready' | 'error' | 'notarget', today }.
export function useTargetPlan({ ym, targets, access, prevLoaders, invSnapshotData }) {
  const today = todayIST()
  const mb = monthBounds(ym || '2000-01')
  const end = mb.end < today ? mb.end : addDays(today, -1)
  const pm = monthBounds(prevYm(ym || '2000-01'))
  const key = `${ym}|${end}|${today}`
  const [box, setBox] = useState({ key: null })
  const st = useMemo(() => memo.get(key) || (box.key === key ? box : { key: null }), [key, box])
  const wanted = !!ym && !!targets && !!prevLoaders && !!access?.page && end >= mb.start
  useEffect(() => {
    if (!wanted) return
    if (memo.has(key)) return
    let off = false
    const d90s = addDays(today, -90), d90e = addDays(today, -1)
    Promise.all([
      prevLoaders.sales(mb.start, end, ['sales_detail']),
      prevLoaders.sales(pm.start, pm.end, ['sales_detail']).catch(() => null),
      prevLoaders.sales(d90s, d90e, []).catch(() => null),
    ]).then(([month, last, d90]) => {
      const v = { key, month: { ...month, mtdEnd: end }, last, d90 }
      memo.set(key, v); if (!off) setBox(v)
    }).catch(() => { if (!off) setBox({ key, error: true }) })
    return () => { off = true }
  }, [wanted, key]) // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => (st.key === key && st.month && access ? buildPlan({ ym, today, targets, access, month: st.month, last: st.last, d90: st.d90, invSkus: invSnapshotData?.skus || [] }) : null),
    [st, key, ym, today, targets, access, invSnapshotData])
  const status = !wanted ? 'notarget' : st.key === key && st.error ? 'error' : plan ? 'ready' : st.key === key && st.month ? 'notarget' : 'loading'
  return { plan, status, today }
}
