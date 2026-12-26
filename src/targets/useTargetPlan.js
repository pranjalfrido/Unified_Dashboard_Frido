import { useEffect, useMemo, useState } from 'react'
import { buildPlan } from './planModel.js'
import { monthBounds, prevYm } from './targetModel.js'
import { loadDataFile } from '../dataCache.js'
import { todayIST } from '../overview/desktop/salesTrendData.js'

const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10)
const memo = new Map()
// The stock snapshot: ONE loader for laptop and phone (the same shared, authenticated file cache the Overview uses), so both always see the same
// stock. Not taken from the app's Overview state (that is empty when the page is opened directly) and never read by someone the middleware refuses.
let invFile = null
const loadInv = () => invFile || (invFile = loadDataFile('/inv-data-7d.json').catch(() => { invFile = null; return null }))

// Loads the three sales payloads the plan needs through the app's own period loader (prevLoaders.sales: same /api/bq requests and cache the
// Overview and Sales pages use; no new SQL): the month so far (or the whole closed month) with its SKU rows, the month before, and the last 90 days.
// Returns { plan, status: 'loading' | 'ready' | 'error' | 'notarget', today }.
export function useTargetPlan({ ym, targets, access, prevLoaders }) {
  const today = todayIST()
  const mb = monthBounds(ym || '2000-01')
  const end = mb.end < today ? mb.end : addDays(today, -1)
  const pm = monthBounds(prevYm(ym || '2000-01'))
  const key = `${ym}|${end}|${today}`
  const [box, setBox] = useState({ key: null })
  const [ownInv, setOwnInv] = useState(undefined) // undefined = not asked yet, null = failed / not allowed
  const needInv = !!access?.stockData
  useEffect(() => { if (needInv && ownInv === undefined) loadInv().then(j => setOwnInv(j || null)) }, [needInv, ownInv])
  const inv = ownInv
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
  const plan = useMemo(() => (st.key === key && st.month && access ? buildPlan({ ym, today, targets, access, month: st.month, last: st.last, d90: st.d90, invSkus: inv?.skus || [] }) : null),
    [st, key, ym, today, targets, access, inv])
  const invWait = needInv && ownInv === undefined
  const status = invWait && wanted ? 'loading' : !wanted ? 'notarget' : st.key === key && st.error ? 'error' : plan ? 'ready' : st.key === key && st.month ? 'notarget' : 'loading'
  return { plan, status, today }
}
