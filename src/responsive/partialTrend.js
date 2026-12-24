// Phone trend charts, partial current day (shell/partialDay.js is the one definition; main #157 item 65).
// Values for drawing: the partial day is cut from the solid line and the average guide, and drawn as a faded last segment.
import { partialIndex, withoutPartial } from '../shell/partialDay.js'

// Index of today's row in a DAILY series when the range reaches today (IST), else -1. Weekly / monthly buckets never mark one.
export const trendPartialIdx = (rows, end, gran = 'daily', today) => (gran === 'daily' ? partialIndex(rows, end, today) : -1)

// { solid: values with today left out, avg: mean without today (null when no complete day) }
export function trendParts(values, pIdx) {
  const solid = withoutPartial(values, pIdx)
  const live = solid.filter(v => v != null && isFinite(v))
  return { solid, avg: live.length ? live.reduce((s, v) => s + v, 0) / live.length : null }
}

// Bars: partial flag for the bar whose key is today's date (StackedDailyBars `partialKey`).
export const isPartialBar = (bar, partialKey) => partialKey != null && String(bar?.key ?? '').slice(0, 10) === String(partialKey).slice(0, 10)
