// Usage analytics: queue every click/filter change (auto-captured, see captureClick/captureChange
// below) plus curated events (tab switches, exports, NavAI questions — still fired explicitly via
// trackEvent for cleaner labels) and flush them in batches every FLUSH_MS, mirroring presence.js's
// heartbeat pattern. Never throws — a failed flush just drops that batch.
//
// './supabase.js' is imported lazily (inside flush(), below) rather than at the top of this file.
// This file is reached by Node build/cron scripts through src/utils.js's import chain (e.g.
// generate-alerts-cache.mjs -> src/pnl/pnlUtils.js -> src/utils.js -> here), and supabase.js reads
// import.meta.env.VITE_SUPABASE_URL, which only exists under Vite's browser build — a static import
// here would crash any such script immediately on load, even though it never calls trackEvent().
const API = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || ''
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
    const { supabase } = await import('./supabase.js')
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

// Cheap, reliable, same breakpoints the app already uses elsewhere (src/responsive/useBreakpoint.js).
function viewportCategory() {
  if (typeof window === 'undefined') return 'unknown'
  const w = window.innerWidth
  return w < 768 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop'
}

// type: short category ('tab' | 'filter' | 'export' | 'action' | 'click' | 'change'); label: what
// was used, e.g. 'inventory:health', 'export_csv', 'navai_query', or an auto-captured element label;
// page: current URL path (optional); meta: small extra context (optional, stored as-is — never put
// raw cell values, customer PII or full form contents in here, only structural/UI context).
export function trackEvent(type, label, { page, meta } = {}) {
  if (!type || !label) return
  const key = `${type}|${label}`
  const now = Date.now()
  if (key === lastKey && now - lastAt < DEDUPE_MS) return // same click firing twice (bubbling, double-binds)
  lastKey = key; lastAt = now
  queue.push({ type, label: String(label).slice(0, 120), page: page || (typeof location !== 'undefined' ? location.pathname : ''), meta: { viewport: viewportCategory(), ...meta } })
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
    // Section context, if the clicked element sits inside something that names itself — cheap,
    // purely structural (never reads cell/row values), skipped silently when there's none nearby.
    const section = el.closest?.('[data-section]')?.getAttribute('data-section') || null
    trackEvent('click', labelOf(el), { meta: { tag: el.tagName.toLowerCase(), ...(section ? { section } : {}) } })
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
