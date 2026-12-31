// Data freshness for the Demand planning header. The nightly build writes summary.generatedAt (ISO, UTC).
export const STALE_HOURS = 36
const stampIST = iso => {
  try { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') } catch { return null }
}
// -> { label: 'Data as of 30 Dec 17:00', stale: bool, hours: number|null, since: '29 Dec 04:00'|null }
export function freshness(summary, nowMs = Date.now()) {
  const iso = summary?.generatedAt || null
  const t = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(t)) return { label: 'Data as of –', stale: false, hours: null, since: null, unknown: true }
  const hours = (nowMs - t) / 36e5
  const since = stampIST(iso)
  // r10: stock now = the latest day of inventory_daily_page (same source as the stock history); summary.stockAsOf = end of that day (UTC), so the date is its first 10 chars
  const sd = /^\d{4}-(\d{2})-(\d{2})/.exec(String(summary?.stockAsOf || ''))
  const stockDay = sd ? `${+sd[2]} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+sd[1] - 1]}` : null
  return { label: `Data as of ${since}${stockDay ? ` \u00b7 stock ${stockDay}` : ''}`, stale: hours > STALE_HOURS, hours, since, stockDay }
}
