// Short date-range text for the Performance page: 1–11 Dec, 28 Nov – 4 Dec.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function rangeShort(s, e) {
  if (!s || !e) return ''
  const a = new Date(`${s}T00:00:00Z`), b = new Date(`${e}T00:00:00Z`)
  if (s === e) return `${b.getUTCDate()} ${MON[b.getUTCMonth()]}`
  return a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear() ? `${a.getUTCDate()}–${b.getUTCDate()} ${MON[b.getUTCMonth()]}` : `${a.getUTCDate()} ${MON[a.getUTCMonth()]} – ${b.getUTCDate()} ${MON[b.getUTCMonth()]}`
}

