import { useEffect, useState } from 'react'
import { startFitNumbers, stopFitNumbers } from './fitNumbers.js'

// Display size (preview round 2, A1). Desktop new layout only. Phone and tablet (< 1024 px) never get a scale.
// Compact (default) = the 75% look at 100% zoom on high-DPI laptops; Larger = 1.0 everywhere.
//
// How it works (same result as browser zoom 75%): CSS `zoom` on <html>, plus a small shim that reports the scaled coordinate space
// to the app (innerWidth/innerHeight, getBoundingClientRect, mouse/touch coordinates), because with `zoom` Chrome hands these out in
// un-zoomed screen pixels while every position:fixed popover, tooltip and chart hover is written in layout pixels.
// Media queries ((min|max)-width in px) are rewritten in the loaded stylesheets so breakpoints use the scaled width.
export const DISPLAY_SIZE_KEY = 'nav.displaySize'
export const DISPLAY_MIN_VIEWPORT = 1024

// The rule from the brief. dpr = devicePixelRatio, width = the real (unscaled) viewport width in CSS px.
export function scaleFor({ dpr = 1, width = 1440, larger = false } = {}) {
  if (larger) return 1
  if (width < DISPLAY_MIN_VIEWPORT) return 1
  if (dpr >= 1.25) return 0.75
  if (width >= 1800) return 0.75
  if (width >= 1440) return 0.85
  return 1
}

/* ---------- per-user preference (localStorage, like the layout switch) ---------- */
const SIZE_EVENT = 'nav-displaysize-change'
const sizeKey = uid => `${DISPLAY_SIZE_KEY}.${uid || 'anon'}`
export function readDisplaySize(uid) {
  try { return localStorage.getItem(sizeKey(uid)) === 'larger' ? 'larger' : 'compact' } catch { return 'compact' }
}
export function writeDisplaySize(uid, v) {
  try { localStorage.setItem(sizeKey(uid), v === 'larger' ? 'larger' : 'compact') } catch { /* ignore */ }
  try { window.dispatchEvent(new Event(SIZE_EVENT)) } catch { /* ignore */ }
}
export function useDisplaySize(uid) {
  const [v, setV] = useState(() => readDisplaySize(uid))
  useEffect(() => {
    const sync = () => setV(readDisplaySize(uid))
    sync()
    window.addEventListener(SIZE_EVENT, sync); window.addEventListener('storage', sync)
    return () => { window.removeEventListener(SIZE_EVENT, sync); window.removeEventListener('storage', sync) }
  }, [uid])
  return v
}

/* ---------- the shim ---------- */
const own = (o, k) => Object.getOwnPropertyDescriptor(o, k)
const saved = {}      // original descriptors / functions, filled on first install
let z = 1             // current scale
let installed = false
let mo = null

function rawViewport() {
  const w = saved.iw ? saved.iw.get.call(window) : window.innerWidth
  const h = saved.ih ? saved.ih.get.call(window) : window.innerHeight
  return { w, h }
}
export const currentScale = () => z

const scaleRect = r => (r ? new DOMRect(r.x / z, r.y / z, r.width / z, r.height / z) : r)

function patchGetter(proto, key) {
  const d = own(proto, key)
  if (!d || !d.get) return
  saved['g:' + proto.constructor.name + ':' + key] = d
  Object.defineProperty(proto, key, { ...d, get() { const v = d.get.call(this); return typeof v === 'number' && z !== 1 ? v / z : v } })
}
function unpatchGetters() {
  for (const k of Object.keys(saved)) {
    if (!k.startsWith('g:')) continue
    const [, name, key] = k.split(':')
    const proto = { MouseEvent: window.MouseEvent?.prototype, Touch: window.Touch?.prototype }[name]
    if (proto) Object.defineProperty(proto, key, saved[k])
    delete saved[k]
  }
}

function install() {
  if (installed) return
  installed = true
  saved.iw = own(window, 'innerWidth'); saved.ih = own(window, 'innerHeight')
  if (saved.iw) Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => rawViewport().w / z })
  if (saved.ih) Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => rawViewport().h / z })
  saved.gbr = Element.prototype.getBoundingClientRect
  saved.gcr = Element.prototype.getClientRects
  saved.rgbr = Range.prototype.getBoundingClientRect
  saved.rgcr = Range.prototype.getClientRects
  Element.prototype.getBoundingClientRect = function () { return z === 1 ? saved.gbr.call(this) : scaleRect(saved.gbr.call(this)) }
  Element.prototype.getClientRects = function () { const l = saved.gcr.call(this); return z === 1 ? l : Array.from(l, scaleRect) }
  Range.prototype.getBoundingClientRect = function () { return z === 1 ? saved.rgbr.call(this) : scaleRect(saved.rgbr.call(this)) }
  Range.prototype.getClientRects = function () { const l = saved.rgcr.call(this); return z === 1 ? l : Array.from(l, scaleRect) }
  for (const k of ['clientX', 'clientY', 'pageX', 'pageY', 'x', 'y', 'offsetX', 'offsetY']) patchGetter(MouseEvent.prototype, k)
  if (window.Touch) for (const k of ['clientX', 'clientY', 'pageX', 'pageY']) patchGetter(Touch.prototype, k)
}
function uninstall() {
  if (!installed) return
  installed = false
  if (saved.iw) Object.defineProperty(window, 'innerWidth', saved.iw)
  if (saved.ih) Object.defineProperty(window, 'innerHeight', saved.ih)
  Element.prototype.getBoundingClientRect = saved.gbr
  Element.prototype.getClientRects = saved.gcr
  Range.prototype.getBoundingClientRect = saved.rgbr
  Range.prototype.getClientRects = saved.rgcr
  unpatchGetters()
  delete saved.iw; delete saved.ih
}

/* ---------- media queries follow the scaled width ---------- */
const origMedia = new WeakMap()
const WIDTH_RE = /((?:min|max)-width\s*:\s*)([\d.]+)px/g
export function scaleMediaText(text, s) {
  return s === 1 ? text : text.replace(WIDTH_RE, (_m, pre, n) => pre + +(parseFloat(n) * s).toFixed(3) + 'px')
}
// Viewport units (vw, vh, dvh ...) are measured in raw pixels, then zoomed: 100vw would be 1280, not 1707. Divide the number by the scale.
const origDecl = new WeakMap()
const UNIT_RE = /(-?\d*\.?\d+)(vw|vh|vmin|vmax|dvw|dvh|svw|svh|lvw|lvh)\b/g
export function scaleViewportUnits(v, s) {
  return s === 1 ? v : v.replace(UNIT_RE, (_m, n, u) => +(parseFloat(n) / s).toFixed(4) + u)
}
function fixDeclarations(r, s) {
  let orig = origDecl.get(r)
  if (!origDecl.has(r)) {
    if (!/\d(vw|vh|vmin|vmax|dvw|dvh|svw|svh|lvw|lvh)\b/.test(r.style.cssText)) { origDecl.set(r, null); return }
    orig = {}
    for (let i = 0; i < r.style.length; i++) { const n = r.style[i]; const v = r.style.getPropertyValue(n); if (/\d(vw|vh|vmin|vmax|dvw|dvh|svw|svh|lvw|lvh)\b/.test(v)) orig[n] = [v, r.style.getPropertyPriority(n)] }
    origDecl.set(r, orig)
  }
  if (!orig) return
  for (const n of Object.keys(orig)) { const [v, pr] = orig[n]; r.style.setProperty(n, scaleViewportUnits(v, s), pr) }
}
function walk(rules, s) {
  for (const r of rules) {
    if (r.style && r.selectorText !== undefined) fixDeclarations(r, s)
    if (typeof CSSMediaRule !== 'undefined' && r instanceof CSSMediaRule) {
      if (!origMedia.has(r)) origMedia.set(r, r.media.mediaText)
      const next = scaleMediaText(origMedia.get(r), s)
      if (r.media.mediaText !== next) { try { r.media.mediaText = next } catch { /* ignore */ } }
    }
    if (r.cssRules && r.cssRules.length) walk(r.cssRules, s)
  }
}
function rewriteAll(s) {
  for (const sh of Array.from(document.styleSheets)) { try { walk(sh.cssRules, s) } catch { /* cross-origin sheet */ } }
}
function watchStyles() {
  if (mo || typeof MutationObserver === 'undefined') return
  mo = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') { if (m.target.parentNode?.nodeName === 'STYLE') return rewriteAll(z) ; continue }
      for (const n of m.addedNodes) {
        if (n.nodeName === 'STYLE' || n.nodeName === 'LINK' || (n.nodeType === 1 && n.querySelector && n.querySelector('style'))) return rewriteAll(z)
      }
    }
  })
  mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true })
}
function unwatchStyles() { if (mo) { mo.disconnect(); mo = null } }

// Does this browser use the standard (Chrome 128+, Firefox 126+, Safari) `zoom` model? If not, do nothing.
let zoomOk = null
function probeZoom() {
  if (zoomOk != null) return zoomOk
  try {
    const d = document.createElement('div')
    d.style.cssText = 'position:absolute;left:-9999px;top:0;width:100px;height:10px;zoom:.5'
    document.body.appendChild(d)
    const w = d.getBoundingClientRect().width
    d.remove()
    zoomOk = Math.abs(w - 50) < 0.5
  } catch { zoomOk = false }
  return zoomOk
}

function setRootZoom(s) {
  const el = document.documentElement
  if (s === 1) { el.style.removeProperty('zoom'); el.style.removeProperty('--app-h'); el.removeAttribute('data-dscale'); return }
  el.style.zoom = String(s)
  el.style.setProperty('--app-h', `calc(100dvh / ${s})`)
  el.setAttribute('data-dscale', String(s))
}

// Apply scale s (1 = off). Safe to call repeatedly.
export function applyScale(s) {
  if (typeof document === 'undefined') return
  if (s !== 1 && !probeZoom()) s = 1
  if (s === z && (s === 1) === !installed) return
  if (s === 1) {
    z = 1
    setRootZoom(1); rewriteAll(1); unwatchStyles(); uninstall()
  } else {
    install(); z = s
    setRootZoom(s); rewriteAll(s); watchStyles()
  }
  try { window.dispatchEvent(new Event('resize')) } catch { /* ignore */ }
}

// Keeps the scale right for the shell. active = new desktop layout is showing.
export function useDisplayScale(active, uid) {
  const size = useDisplaySize(uid)
  useEffect(() => {
    if (!active) { document.documentElement.removeAttribute('data-nl'); stopFitNumbers(); applyScale(1); return undefined }
    document.documentElement.setAttribute('data-nl', '1')   // desktop new layout is on: CSS keyed on html[data-nl] (thin scrollbars) reaches portals too
    const evaluate = () => {
      const { w } = rawViewport()
      applyScale(scaleFor({ dpr: window.devicePixelRatio || 1, width: w, larger: size === 'larger' }))
    }
    evaluate()
    startFitNumbers()
    window.addEventListener('resize', evaluate)
    // devicePixelRatio changes (another monitor, browser zoom) fire a media query change, not always a resize
    let mq = null
    const bind = () => {
      if (mq) mq.removeEventListener('change', onDpr)
      mq = window.matchMedia ? window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`) : null
      if (mq) mq.addEventListener('change', onDpr)
    }
    const onDpr = () => { evaluate(); bind() }
    bind()
    return () => { window.removeEventListener('resize', evaluate); if (mq) mq.removeEventListener('change', onDpr); applyScale(1); stopFitNumbers(); document.documentElement.removeAttribute('data-nl') }
  }, [active, size])
}
