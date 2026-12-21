// Round 5, item 6: the current (partial) day. One definition for every page.
// The partial day is "today" in IST (app clock) and exists only when the selected range ends today or later and the
// series really has a row for today. Fully past ranges are never affected.
// Totals still include the partial day; only callouts (best / lowest day), "vs average" text, "What stands out" and
// trend comparisons leave it out. Charts draw it with the estimated-days pattern from ./estimates.js (EST).
export const istTodayStr = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now)
export const istYesterdayStr = (now = new Date()) => { const d = new Date(`${istTodayStr(now)}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10) }

// True when the range [.., end] reaches today (IST).
export const rangeIncludesToday = (end, today = istTodayStr()) => !!end && String(end).slice(0, 10) >= today

// Index of today's row in a daily series (rows with .date / key getter), or -1. Only when the range reaches today.
export function partialIndex(rows, end, today = istTodayStr(), getDate = r => r?.date) {
  if (!rangeIncludesToday(end, today) || !rows?.length) return -1
  const i = rows.length - 1
  return String(getDate(rows[i]) || '').slice(0, 10) === today ? i : -1
}

// Values without the partial day (for best / lowest / average): the partial entry becomes null so indexes stay valid.
export const withoutPartial = (vals, idx) => (idx < 0 ? vals : vals.map((v, i) => (i === idx ? null : v)))

// "12 Dec": the label BigQuery's FORMAT_DATE('%d %b') gives a day (Logistics daily trend), for today (IST) by default.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const dayMonLabel = (iso = istTodayStr()) => `${iso.slice(8, 10)} ${MON[Number(iso.slice(5, 7)) - 1]}`

// Customer Support / Agent Activity default range (main #157): month-to-date, 1st of the month -> yesterday (IST), so
// today's partial day is never in the default. On the 1st of a month there is no complete day yet, so use the whole
// PREVIOUS month (1 Jan rolls back to December of the previous year).
export function mtdDefaultRange(now = new Date()) {
  const today = istTodayStr(now)
  const y = istYesterdayStr(now)
  if (today.slice(8, 10) === '01') {
    return { start: `${y.slice(0, 8)}01`, end: y }
  }
  return { start: `${today.slice(0, 8)}01`, end: y }
}
