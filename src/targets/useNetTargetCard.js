import { useEffect, useMemo, useState } from 'react'
import { useTargets } from './useTargets.js'
import { cardModel, groupDaily, groupShares, nextYm, targetFor } from './targetModel.js'
import { buildCardView } from './cardView.js'
import { dailyRows, todayIST } from '../overview/desktop/salesTrendData.js'

const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10)
const sharesMemo = new Map()

// Last-90-days share of each channel group in net revenue: the same loader the pages use (prevLoaders.sales), no new SQL, idle, loaded once per day.
function useShares(enabled, prevLoaders, today) {
  const key = `${addDays(today, -90)}|${addDays(today, -1)}`
  const [box, setBox] = useState({ key: null, v: null })
  useEffect(() => {
    if (!enabled || !prevLoaders || sharesMemo.has(key)) return
    let off = false
    const idle = window.requestIdleCallback || (cb => setTimeout(cb, 300))
    const cancel = window.cancelIdleCallback || clearTimeout
    const h = idle(() => {
      const [s, e] = key.split('|')
      Promise.resolve(prevLoaders.sales(s, e, [])).then(p => {
        if (!p?.chMap) return
        const v = groupShares(p.chMap); sharesMemo.set(key, v); if (!off) setBox({ key, v })
      }).catch(() => {})
    })
    return () => { off = true; cancel(h) }
  }, [enabled, key, prevLoaders])
  return enabled ? sharesMemo.get(key) || (box.key === key ? box.v : null) : null
}

// One call per page: returns { view } for states A / B / C (null for D, no access, no target, or no complete day).
export function useNetTargetCard({ access, active = true, data, filters, prevLoaders, fmt, grossLast = null, grossLastShort = '' }) {
  const on = !!access?.card && active
  const targets = useTargets(on)
  const today = todayIST()
  const start = filters?.start, end = filters?.end
  const model = useMemo(() => {
    if (!on || !targets || !data) return null
    return cardModel({ start, end, today, targets, rows: dailyRows(data.dailyArr, data.chMap, data.netRevenueCalc, data.totalRev), netTotal: data.netRevenueCalc, grossTotal: data.totalRev })
  }, [on, targets, data, start, end, today])
  const shares = useShares(!!model, prevLoaders, today)
  const view = useMemo(() => {
    if (!model) return null
    const groupRows = groupDaily(data.dailyArr, data.chMap)
    return buildCardView({ model, fmt, today, groupRows, shares, targets, visible: access.groupSet, grossLast, grossLastShort, nextTarget: targetFor(targets, nextYm(model.ym)), start, end })
  }, [model, shares, data, targets, access, fmt, today, grossLast, grossLastShort, start, end])
  return { view }
}
