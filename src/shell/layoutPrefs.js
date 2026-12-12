import { useCallback, useEffect, useState } from 'react'

// Desktop shell preferences (docs/responsive/OVERVIEW_DESKTOP_PLAN.md §1, DESKTOP_DESIGN_SYSTEM.md §1b).
// Saved per browser in localStorage (always inside try/catch: storage can be full, disabled or absent).
export const SIDEBAR_KEY = 'nav.sidebar'
export const NEW_LAYOUT_KEY = 'nav.newLayout'
export const SB_MIN = 200
export const SB_MAX = 300
export const SB_DEFAULT = 240
export const SB_RAIL = 72
export const AUTO_RAIL_MAX = 1280

export const clampWidth = w => Math.min(SB_MAX, Math.max(SB_MIN, Math.round(Number(w) || SB_DEFAULT)))

// { w, collapsed } where collapsed is null until the person picks a state themselves.
export function readSidebarPrefs() {
  try {
    const j = JSON.parse(localStorage.getItem(SIDEBAR_KEY) || 'null')
    if (j && typeof j === 'object') return { w: clampWidth(j.w), collapsed: typeof j.collapsed === 'boolean' ? j.collapsed : null }
  } catch { /* fall through to the defaults */ }
  return { w: SB_DEFAULT, collapsed: null }
}
export function writeSidebarPrefs(p) {
  try { localStorage.setItem(SIDEBAR_KEY, JSON.stringify({ w: clampWidth(p.w), collapsed: p.collapsed })) } catch { /* ignore */ }
}

// The rail is used when the person chose it, or automatically at 1280 px and below until they choose.
export const isRail = (prefs, viewportWidth) => (prefs.collapsed == null ? viewportWidth <= AUTO_RAIL_MAX : prefs.collapsed)

export function useSidebarPrefs(viewportWidth) {
  const [prefs, setPrefs] = useState(readSidebarPrefs)
  const update = useCallback(patch => setPrefs(p => { const n = { ...p, ...patch }; writeSidebarPrefs(n); return n }), [])
  const rail = isRail(prefs, viewportWidth)
  return {
    width: rail ? SB_RAIL : prefs.w,
    rail,
    setWidth: w => update({ w: clampWidth(w) }),
    resetWidth: () => update({ w: SB_DEFAULT }),
    toggleRail: () => update({ collapsed: !rail }),
  }
}

// Ctrl/⌘ B toggles the rail, anywhere on the page (not while typing in a field).
export function useSidebarShortcut(toggle) {
  useEffect(() => {
    const onKey = e => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'b' || e.shiftKey || e.altKey) return
      const t = e.target
      if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])
}

// "Use new layout" switch (the visible switch for admins comes in the last step). Default is the new layout.
export function readNewLayout() {
  try { return localStorage.getItem(NEW_LAYOUT_KEY) !== '0' } catch { return true }
}
export function writeNewLayout(on) {
  try { localStorage.setItem(NEW_LAYOUT_KEY, on ? '1' : '0') } catch { /* ignore */ }
}
