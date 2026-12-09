// Weekly review: pure helpers (week maths, pace, status, weekly sums from the static data files).
// No React, no network. Weeks are Mon-Sun, IST.

const DAY = 86400000
const pad = n => String(n).padStart(2, '0')
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
export const addDays = (s, n) => ymd(new Date(parse(s).getTime() + n * DAY))

// Today's calendar date in IST as YYYY-MM-DD. `now` is injectable for tests.
export function todayIST(now = new Date()) {
  return ymd(new Date(now.getTime() + 5.5 * 3600000))
}

// Monday of the week containing the date.
export function mondayOf(s) {
  const dow = (parse(s).getUTCDay() + 6) % 7 // Mon=0
  return addDays(s, -dow)
}

// ISO week number of the Monday-based week.
export function isoWeek(monday) {
  const d = parse(monday)
  const thu = new Date(d.getTime() + 3 * DAY)
  const jan1 = Date.UTC(thu.getUTCFullYear(), 0, 1)
  return Math.floor((thu.getTime() - jan1) / DAY / 7) + 1
}

export const weekOf = monday => ({ monday, sunday: addDays(monday, 6), week: isoWeek(monday), days: Array.from({ length: 7 }, (_, i) => addDays(monday, i)) })

// Last complete Mon-Sun week = the week before the one containing today.
export function reviewWeek(today) { return weekOf(addDays(mondayOf(today), -7)) }

// Matured week = latest complete week whose Sunday is at least 15 days before today.
export function maturedWeek(today) {
  let m = addDays(mondayOf(today), -7)
  while (addDays(m, 6) > addDays(today, -15)) m = addDays(m, -7)
  return weekOf(m)
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = s => MONTH_FULL[parse(s).getUTCMonth()]
export const daysInMonth = s => { const d = parse(s); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() }
export function rangeLabel(a, b) {
  const x = parse(a), y = parse(b)
  const left = x.getUTCMonth() === y.getUTCMonth() ? `${x.getUTCDate()}` : `${x.getUTCDate()} ${MON[x.getUTCMonth()]}`
  return `${left}–${y.getUTCDate()} ${MON[y.getUTCMonth()]} ${y.getUTCFullYear()}`
}

// Month target pace. mtd = revenue so far this month, daysPassed = days of the month covered.
export function paceCalc(mtd, daysPassed, daysInMo, target) {
  if (!(daysPassed > 0) || !(daysInMo > 0) || mtd == null) return null
  const pace = (mtd / daysPassed) * daysInMo
  const base = { mtd, daysPassed, daysInMo, pace, nowPerDay: mtd / daysPassed }
  if (!(target > 0)) return { ...base, target: null }
  const remaining = daysInMo - daysPassed
  return {
    ...base, target,
    expectedByToday: (target * daysPassed) / daysInMo,
    mtdPct: mtd / target,
    pacePct: pace / target,
    remainingDays: remaining,
    needPerDay: remaining > 0 ? Math.max(0, target - mtd) / remaining : null,
  }
}

// On track / Watch (within 5% of target) / Off track. null when there is no target or no value.
export function statusVs(value, target, higherBetter = true) {
  if (value == null || !(target > 0) || isNaN(value)) return null
  const ratio = higherBetter ? value / target : target / value
  if (ratio >= 1) return 'on'
  if (ratio >= 0.95) return 'watch'
  return 'off'
}

// Weighted CM2 %: total CM2 rupees / total net revenue over the channels that have both. Never an average of %.
export function weightedCm2(rows) {
  let cm2 = 0, net = 0
  for (const r of rows || []) {
    if (r && r.cm2 != null && r.net > 0) { cm2 += r.cm2; net += r.net }
  }
  return net > 0 ? { cm2, net, pct: (cm2 / net) * 100 } : null
}

export const growth = (cur, prev) => (cur != null && prev > 0 ? (cur - prev) / prev : null)

// The channels in the app's own keys, in the order the review shows them.
export const PNL_CHANNELS = [
  { key: 'Shopify', label: 'D2C' }, { key: 'Amazon', label: 'Amazon' }, { key: 'Flipkart', label: 'Flipkart' },
  { key: 'Blinkit', label: 'Blinkit' }, { key: 'Instamart', label: 'Instamart' }, { key: 'Zepto', label: 'Zepto' },
  { key: 'offline_sales', label: 'Offline Sales' },
]
export const REVENUE_ONLY_CHANNELS = [
  { key: 'EBO', label: 'EBO' }, { key: 'CRED', label: 'CRED' }, { key: 'Firstcry', label: 'Firstcry' },
  { key: 'Myntra', label: 'Myntra' }, { key: 'International', label: 'International' },
]
export const ALL_CHANNEL_KEYS = [...PNL_CHANNELS, ...REVENUE_ONLY_CHANNELS].map(c => c.key)
const SUFFIX = /_(net|o|u)$/

// Per-day figures from the static files. Sources are the sales cut files: current month (dailyArr),
// last month (dailyArr + prevDailyArr {date, rev} for the month before).
// Returns { total: {date: gross}, channels: {date: {ch: gross}}, orders: {date: n} } (orders only where per-channel rows exist).
export function buildDaily(files) {
  const total = {}, channels = {}, orders = {}
  for (const f of files || []) {
    if (!f) continue
    for (const r of f.prevDailyArr || []) if (r?.date && total[r.date] == null) total[r.date] = Number(r.rev) || 0
  }
  for (const f of files || []) {
    if (!f) continue
    for (const r of f.dailyArr || []) {
      if (!r?.date) continue
      const ch = {}; let t = 0, o = 0
      for (const k of Object.keys(r)) {
        if (k === 'date' || SUFFIX.test(k)) continue
        const v = Number(r[k]) || 0
        ch[k] = v; t += v
        o += Number(r[`${k}_o`]) || 0
      }
      channels[r.date] = ch; total[r.date] = t; orders[r.date] = o
    }
  }
  return { total, channels, orders }
}

// Sum a per-day map across a list of dates. null when any date is missing.
export function sumDays(map, days, pick = v => v) {
  let s = 0
  for (const d of days) { if (map[d] == null) return null; s += pick(map[d]) }
  return s
}

// Everything the sales part of the page needs for one week.
export function weekFigures(daily, wk) {
  const gross = sumDays(daily.total, wk.days)
  const orders = daily.channels[wk.days[0]] && wk.days.every(d => daily.channels[d]) ? sumDays(daily.orders, wk.days) : null
  const ch = {}
  if (wk.days.every(d => daily.channels[d])) {
    for (const k of ALL_CHANNEL_KEYS) ch[k] = sumDays(daily.channels, wk.days, m => m[k] || 0)
  }
  return { gross, orders: orders > 0 ? orders : null, aov: gross != null && orders > 0 ? gross / orders : null, channels: ch }
}

// Ad spend per platform per day from ads-data.json (ads.daily). Sums a week; null if any day is missing.
export function buildAdsDaily(adsFile) {
  const out = {}
  for (const r of adsFile?.ads?.daily || []) {
    if (!r?.date) continue
    const o = out[r.date] || (out[r.date] = {})
    o[r.platform] = (o[r.platform] || 0) + (Number(r.spend) || 0)
  }
  return out
}
export function weekSpend(adsDaily, wk) {
  if (!wk.days.every(d => adsDaily[d])) return null
  const by = {}; let total = 0
  for (const d of wk.days) for (const [p, v] of Object.entries(adsDaily[d])) { by[p] = (by[p] || 0) + v; total += v }
  return { total, by }
}

export const QUICK_COM = ['Blinkit', 'Zepto', 'Instamart']

// Overview ROAS (src/App.jsx OverviewPage: overallRoas): ex-GST sales of D2C + Amazon + Blinkit + Zepto +
// Instamart + Myntra + Flipkart, divided by total ad spend of all platforms.
export const ROAS_CHANNELS = ['Shopify', 'Amazon', 'Blinkit', 'Zepto', 'Instamart', 'Myntra', 'Flipkart']

// Ex-GST sales per day per channel from ads-data.json: channelDailyExcRev {ch: {date: v}} for the marketplaces,
// salesDailyByCategory rows (platform 'Shopify') for D2C.
export function buildExcDaily(adsFile) {
  const out = {}
  const put = (d, ch, v) => { (out[d] || (out[d] = {}))[ch] = (out[d][ch] || 0) + (Number(v) || 0) }
  for (const [ch, byDate] of Object.entries(adsFile?.ads?.channelDailyExcRev || {})) for (const [d, v] of Object.entries(byDate || {})) put(d, ch, v)
  for (const r of adsFile?.ads?.salesDailyByCategory || []) if (r?.platform === 'Shopify') put(r.date, 'Shopify', r.revenue)
  return out
}
export function weekExc(excDaily, wk) {
  if (!wk.days.every(d => excDaily[d])) return null
  const by = {}
  for (const d of wk.days) for (const [ch, v] of Object.entries(excDaily[d])) by[ch] = (by[ch] || 0) + v
  return by
}
export function overviewRoas(excByChannel, totalSpend) {
  if (!excByChannel || !(totalSpend > 0)) return null
  return ROAS_CHANNELS.reduce((s, k) => s + (excByChannel[k] || 0), 0) / totalSpend
}

// Week list for the picker: every complete week whose 7 days are in the revenue series, newest last.
export function availableWeeks(daily, latestMonday) {
  const out = []
  for (let m = latestMonday; ; m = addDays(m, -7)) {
    const wk = weekOf(m)
    if (!wk.days.every(d => daily.total[d] != null)) break
    out.unshift(wk)
    if (out.length > 60) break
  }
  return out
}
