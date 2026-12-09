// Weekly review: week maths. Weeks are Monday-Sunday, IST. Pure functions, no I/O.
const DAY = 86400000
const pad = n => String(n).padStart(2, '0')
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }

export const addDays = (s, n) => ymd(new Date(parse(s).getTime() + n * DAY))

// Calendar date in IST for an instant (injectable for tests).
export const todayIST = (now = new Date()) => ymd(new Date(now.getTime() + 5.5 * 3600000))

// 'YYYY-MM-DD HH:MM:SS' IST wall clock, the cut-off format of the WBR modules.
export const nowIST = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600000).toISOString().slice(0, 19).replace('T', ' ')

export const mondayOf = s => addDays(s, -((parse(s).getUTCDay() + 6) % 7))

// ISO week number of the week that starts on `monday`.
export function isoWeek(monday) {
  const thu = new Date(parse(monday).getTime() + 3 * DAY)
  return Math.floor((thu.getTime() - Date.UTC(thu.getUTCFullYear(), 0, 1)) / DAY / 7) + 1
}

export const weekOf = monday => ({ week: isoWeek(monday), start: monday, end: addDays(monday, 6) })

// Last complete week = the week before the one that contains today.
export const reviewWeek = today => weekOf(addDays(mondayOf(today), -7))

// Matured week = latest complete week whose Sunday is at least 15 days before today.
export function maturedWeek(today) {
  let m = addDays(mondayOf(today), -7)
  while (addDays(m, 6) > addDays(today, -15)) m = addDays(m, -7)
  return weekOf(m)
}

// n consecutive weeks ending at (and including) `last`, oldest first.
export const weeksEndingAt = (last, n) => Array.from({ length: n }, (_, i) => weekOf(addDays(last.start, -7 * (n - 1 - i))))

// The same weekday-aligned week one year earlier (52 weeks = 364 days back).
export const lastYearWeek = w => ({ week: w.week, start: addDays(w.start, -364), end: addDays(w.end, -364) })

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function label(w) {
  const a = parse(w.start), b = parse(w.end)
  const l = a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}` : `${a.getUTCDate()} ${MON[a.getUTCMonth()]}`
  return `W${w.week} (${l}–${b.getUTCDate()} ${MON[b.getUTCMonth()]})`
}
