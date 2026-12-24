import { fmtDateRangeHuman } from '../../responsive/format.js'
import { estimateNote } from '../../shell/estimates.js'

// Which Sales tabs carry estimated days: Flipkart and Myntra (the report arrives late, the last days are 7-day rolling estimates).
const EST_CH = [['myntra', 'Myntra'], ['flipkart', 'Flipkart']]
const day = d => fmtDateRangeHuman(d, d, { withYear: false })
// tab: 'all' (Overall) or a channel id. Returns null when nothing is estimated, else
// { estimatedDays, dataTill, note } for the header status text and the headline pill.
export function salesEstimateInfo(data, tab) {
  if (!data) return null
  const list = EST_CH.filter(([k]) => (tab === 'all' || tab === k) && Number(data[k]?.estimatedDays) > 0)
  if (!list.length) return null
  const days = Math.max(...list.map(([k]) => Number(data[k].estimatedDays)))
  const tills = list.map(([k]) => data[k].latestRealDate).filter(Boolean).sort()
  const note = list.map(([k, n]) => estimateNote({ what: n, dataTill: data[k].latestRealDate ? day(data[k].latestRealDate) : null, estimatedDays: Number(data[k].estimatedDays) })).join(' ')
    + ' A change that includes estimated days is not like-for-like.'
  return { estimatedDays: days, dataTill: tills.length ? day(tills[0]) : null, note }
}
