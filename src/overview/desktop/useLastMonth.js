import { useEffect, useState } from 'react'
import { loadDataFile } from '../../dataCache.js'

// Last month's own file gives its full-month total. It is the file the Sales tab already reads for "Last month";
// loaded lazily (idle, only when the pace card is on screen) through the shared saved-copy cache, and only the two
// numbers needed are kept.
// chKey (opt-in, comma list of dailyArr keys): the channel tabs' pace card — then the total is that channel's chMap rev.
const lastMonthMemo = new Map()
const isMoney = k => k !== 'date' && !k.endsWith('_o') && !k.endsWith('_u') && !k.endsWith('_net')
export function useLastMonth(enabled, start, end, chKey = '') {
  const mk = `${start}|${chKey}`
  const [st, setSt] = useState({ mk, v: lastMonthMemo.get(mk) || null })
  useEffect(() => {
    if (!enabled || !start || lastMonthMemo.has(mk)) return
    let off = false
    const keys = chKey ? chKey.split(',') : null
    const run = () => loadDataFile('/sales-data-lastmonth.json', { accept: j => j?.mtdStart === start && j?.mtdEnd === end }).then(j => {
      if (off || !j || j.mtdStart !== start || j.mtdEnd !== end) return
      const daily = (j.dailyArr || []).map(d => Object.entries(d).reduce((s, [k, v]) => (isMoney(k) && typeof v === 'number' && (!keys || keys.includes(k)) ? s + v : s), 0))
      // D2C's chMap row already includes International, so only the first key's chMap row is the channel total
      const v = { total: keys ? (j.chMap?.[keys[0]]?.rev || 0) : (j.totalRev || 0), daily }
      lastMonthMemo.set(mk, v); setSt({ mk, v })
    }).catch(() => {})
    const idle = window.requestIdleCallback || (cb => setTimeout(cb, 300))
    const h = idle(run)
    return () => { off = true; ;(window.cancelIdleCallback || clearTimeout)(h) }
  }, [enabled, start, end, chKey, mk])
  return enabled ? (lastMonthMemo.get(mk) || (st.mk === mk ? st.v : null)) : null
}
