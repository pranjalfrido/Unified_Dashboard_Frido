// Customer Support phone parity (M39): the "Tickets per day" divisor. Same rule as the desktop headline (SupportHeadV2 `daysOf`):
// a day counts 1; a week / month counts its days up to yesterday (IST) when it is not finished yet.
export const istYesterdayKey = (now = Date.now()) => new Date(now + 5.5 * 3600e3 - 86400e3).toISOString().slice(0, 10)

export function daysOfPeriod(grain, key, yesterday = istYesterdayKey()) {
  if (grain === 'day') return 1
  const a = new Date(`${grain === 'month' ? key.slice(0, 7) + '-01' : key}T00:00:00Z`)
  const e = grain === 'month' ? new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 0)) : new Date(a.getTime() + 6 * 86400e3)
  const stop = e.toISOString().slice(0, 10) > yesterday ? new Date(`${yesterday}T00:00:00Z`) : e
  return Math.max(1, Math.round((stop - a) / 86400e3) + 1)
}
