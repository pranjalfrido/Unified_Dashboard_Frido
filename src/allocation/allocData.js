// Courier allocation desktop page: data loading and formatting.
// The page reads only the static files the nightly job writes to public/alloc/ (no API calls).

import { authFetch } from '../authFetch.js'

const BASE = '/alloc/'
const cache = new Map()

export function loadAlloc(name) {
  if (!cache.has(name)) {
    const p = authFetch(BASE + name, { cache: 'no-cache' }).then(r => {
      if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`)
      return r.json()
    })
    p.catch(() => cache.delete(name))
    cache.set(name, p)
  }
  return cache.get(name)
}

// Pin shards are keyed by the first 3 digits of the pincode.
export const loadPinShard = pin => loadAlloc(`pin/${String(pin).slice(0, 3)}.json`)

// ── numbers ──────────────────────────────────────────────────────────────────
const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
export const int = n => (n == null || !Number.isFinite(+n) ? '—' : nf0.format(Math.round(+n)))
export const pct = (x, d = 1) => (x == null || !Number.isFinite(+x) ? '—' : `${(+x * 100).toFixed(d)}%`)
export const pct0 = x => pct(x, 0)
export const days = (x, d = 1) => (x == null || !Number.isFinite(+x) ? '—' : `${(+x).toFixed(d)} d`)

// 2.20 L / 8.1k / 640
export function short(n) {
  if (n == null || !Number.isFinite(+n)) return '—'
  const a = Math.abs(+n), s = +n < 0 ? '−' : ''
  if (a >= 1e5) return `${s}${(a / 1e5).toFixed(2)} L`
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(1)}k`
  return `${s}${Math.round(a)}`
}
// ₹5.4k / ₹1.46 L ; no sign
export const rs = n => (n == null || !Number.isFinite(+n) ? '—' : `₹${short(Math.abs(+n))}`)
// signed rupees for table cells: −₹5.4k / +₹3.6k / ₹0
export function rsSigned(n) {
  if (n == null || !Number.isFinite(+n)) return '—'
  if (Math.abs(n) < 50) return '₹0'
  return `${n < 0 ? '−' : '+'}${rs(n)}`
}
export const signedInt = n => (n == null || !Number.isFinite(+n) ? '—' : Math.round(n) === 0 ? '0' : `${n < 0 ? '−' : '+'}${int(Math.abs(n))}`)
export const rupee1 = n => (n == null || !Number.isFinite(+n) ? '—' : `₹${(+n).toFixed(1)}`)

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const parseD = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
export const dayMon = s => { if (!s) return '—'; const d = parseD(s); return `${d.getDate()} ${MON[d.getMonth()]}` }
export const dayMonYear = s => { if (!s) return '—'; const d = parseD(s); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}` }
export const dowDayMon = s => { if (!s) return '—'; const d = parseD(s); return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}` }
export const monYear = ym => { if (!ym) return '—'; const [y, m] = ym.split('-').map(Number); return `${MON[m - 1]} ${y}` }
export const monShort = ym => { if (!ym) return '—'; const [, m] = ym.split('-').map(Number); return MON[m - 1] }
export function dataTimeText(s) {
  if (!s) return '—'
  const [d, t] = String(s).split(' ')
  return `${dayMon(d)}${t ? ` ${t.slice(0, 5)}` : ''}`
}
// "12 months to Nov 2026 · updated 21 Dec": the window end month and the day the data files were built (both from meta.json)
export const windowChipText = meta => `12 months to ${monYear(String(meta.window.end).slice(0, 7))} · updated ${dayMon(String(meta.generated_at || '').slice(0, 10))}`
export const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5)

// ── names ────────────────────────────────────────────────────────────────────
export const nameOf = (meta, code) => (meta?.display_names?.[code]) || code
// Display name of a ClickPost account code for tables; unknown code falls back to the raw code.
// The raw code stays in the tooltip and in "Copy rule" (ClickPost needs the code).
export const accountLabel = (meta, code) => (code == null ? '' : nameOf(meta, code))
// Replace raw account codes inside a pre-written sentence (e.g. rules_*.json what_changes) with display names.
export function codesToNames(meta, text) {
  const dn = meta?.display_names || {}
  const codes = Object.keys(dn).filter(c => c && dn[c] !== c).sort((a, b) => b.length - a.length)
  let out = String(text ?? '')
  for (const c of codes) out = out.replace(new RegExp(`(?<![\\w-])${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g'), dn[c])
  return out
}
// "Delhivery NDD (express)" → "Delhivery NDD" in sentences (the mockup's wording); other names stay whole
export const shortName = n => String(n || '').replace(/ \(express\)$/, '')
export const courierOf = (meta, code) => (meta?.couriers?.[code]) || shortName(nameOf(meta, code)).split(' ')[0]
export const zoneText = (meta, zones) => String(zones || '').split('').filter(z => meta?.zone_names?.[z]).map(z => meta.zone_names[z]).join(' + ')

export const BANDS = [
  ['2', 'up to 2 kg', 0, 2000], ['5', '2–5 kg', 2001, 5000], ['10', '5–10 kg', 5001, 10000], ['30', '10–30 kg', 10001, 30000],
]
export const bandOfRule = r => (BANDS.find(b => (r.weight_max_g || 0) <= b[3]) || BANDS[3])[0]

// ── export ───────────────────────────────────────────────────────────────────
const cell = v => {
  if (v == null) return ''
  const s = Array.isArray(v) ? v.join(',') : typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export function toCSV(rows, cols) {
  if (!rows?.length) return ''
  const keys = cols || Object.keys(rows[0])
  return [keys.join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\n')
}
export function download(name, text, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export const downloadCSV = (name, rows, cols) => download(name, toCSV(rows, cols))

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
    document.body.appendChild(ta); ta.select()
    let ok
    try { ok = document.execCommand('copy') } catch { ok = false }
    ta.remove()
    return ok
  }
}
