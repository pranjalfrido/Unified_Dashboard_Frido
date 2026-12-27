import { supabase } from './supabase.js'

// Usage analytics: queue every click/filter change (auto-captured, see captureClick/captureChange
// below) plus curated events (tab switches, exports, NavAI questions — still fired explicitly via
// trackEvent for cleaner labels) and flush them in batches every FLUSH_MS, mirroring presence.js's
// heartbeat pattern. Never throws — a failed flush just drops that batch.
const API = import.meta.env.VITE_API_URL || ''
const FLUSH_MS = 8 * 1000
const MAX_QUEUE = 40
const MAX_BATCH_PER_FLUSH = 40
const DEDUPE_MS = 300

let queue = []
let timer = null
let lastKey = ''
let lastAt = 0

async function flush() {
  if (!queue.length) return
  const events = queue.splice(0, MAX_BATCH_PER_FLUSH)
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (!token) return
    await fetch(`${API}/api/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'log', events }),
      keepalive: true,
    })
  } catch { /* drop */ }
}

function schedule() {
  if (timer) return
  timer = setTimeout(() => { timer = null; flush() }, FLUSH_MS)
}

// type: short category ('tab' | 'filter' | 'export' | 'action' | 'click' | 'change'); label: what
// was used, e.g. 'inventory:health', 'export_csv', 'navai_query', or an auto-captured element label;
// page: current URL path (optional); meta: small extra context (optional, stored as-is).
export function trackEvent(type, label, { page, meta } = {}) {
  if (!type || !label) return
  const key = `${type}|${label}`
  const now = Date.now()
  if (key === lastKey && now - lastAt < DEDUPE_MS) return // same click firing twice (bubbling, double-binds)
  lastKey = key; lastAt = now
  queue.push({ type, label: String(label).slice(0, 120), page: page || (typeof location !== 'undefined' ? location.pathname : ''), meta })
  if (queue.length >= MAX_QUEUE) flush()
  else schedule()
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })

  // ── Auto-capture: every click and every filter/control change, anywhere in the app ──────────
  const CLICKABLE = 'button, a, [role="button"], [role="tab"], [role="menuitem"], summary, [data-track]'
  const labelOf = el => {
    const explicit = el.getAttribute('data-track') || el.getAttribute('aria-label') || el.getAttribute('title')
    if (explicit) return explicit.trim().slice(0, 100)
    const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ')
    if (text) return text.slice(0, 60)
    const icon = el.querySelector?.('svg')
    if (icon) return `${el.tagName.toLowerCase()}[icon]${el.className ? '.' + String(el.className).split(' ')[0] : ''}`
    return el.id ? `#${el.id}` : el.tagName.toLowerCase()
  }

  document.addEventListener('click', e => {
    const el = e.target.closest?.(CLICKABLE)
    if (!el) return
    trackEvent('click', labelOf(el))
  }, { capture: true, passive: true })

  const CONTROL = 'select, input[type="checkbox"], input[type="radio"], input[type="date"], input[type="range"]'
  document.addEventListener('change', e => {
    const el = e.target.closest?.(CONTROL)
    if (!el) return
    const name = el.getAttribute('data-track') || el.getAttribute('aria-label') || el.name || el.id || el.tagName.toLowerCase()
    const value = el.type === 'checkbox' ? (el.checked ? 'on' : 'off') : String(el.value ?? '').slice(0, 60)
    trackEvent('filter', `${name}=${value}`.slice(0, 100))
  }, { capture: true, passive: true })
}
