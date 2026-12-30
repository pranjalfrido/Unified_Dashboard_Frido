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
  return { label: `Data as of ${since}`, stale: hours > STALE_HOURS, hours, since }
}
