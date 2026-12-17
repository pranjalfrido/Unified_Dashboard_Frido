// Layout measurement for one loaded page. Library: `import { measurePage } from './measure.mjs'` (used by capture.mjs).
// CLI: `node .laptop/measure.mjs <before|after> [1366x768]` prints a summary table of the JSON files in the output folder.
// See README.md for the exact definition of "card" and of every number.
import fs from 'node:fs'
import path from 'node:path'

export const OUT_ROOT = 'C:/wt-revamp-baseline/laptop'

// Runs INSIDE the page. Pure DOM reads; changes nothing.
export function measureInPage() {
  const num = v => Math.round(v * 10) / 10
  const vis = e => {
    const s = getComputedStyle(e), r = e.getBoundingClientRect()
    return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity) > 0.02 && r.width > 0 && r.height > 0
  }
  const sel = e => {
    const part = n => n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + [...(n.classList || [])].slice(0, 3).map(c => '.' + c).join('')
    const out = []; let n = e
    for (let i = 0; i < 4 && n && n.nodeType === 1 && n !== document.body; i++, n = n.parentElement) out.unshift(part(n))
    return out.join(' > ')
  }
  // 1. the scrolling page body = largest-area vertical scroller wider than 600 px
  const scrollers = [...document.querySelectorAll('*')].filter(e => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50 && e.clientWidth > 600)
    .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)
  const root = scrollers[0] || document.querySelector('.page-scroll,.xc-body,.xgc-body,.ca-scroll') || document.scrollingElement
  const rr = root.getBoundingClientRect()
  const rootLeft = rr.left, rootRight = rr.left + root.clientWidth // clientWidth excludes the scrollbar
  const sb = document.querySelector('nav.dsb'); const sbr = sb ? sb.getBoundingClientRect() : null
  const sidebarRight = sbr ? sbr.right : rootLeft
  // 2. cards = outermost elements that look like a card: wide enough, tall enough, rounded, bordered or shadowed, with a background.
  //    Also anything carrying a shared card class (class contains "card" / ends in "card"), same size limits.
  const inRoot = [...root.querySelectorAll('*')]
  const isCard = e => {
    if (e.closest('svg')) return false
    const r = e.getBoundingClientRect(); if (r.width < 240 || r.height < 40 || !vis(e)) return false
    const s = getComputedStyle(e)
    const classHit = /(^|\s)[\w-]*card(\s|$)|(^|\s)card(\s|$)|-card/.test(typeof e.className === 'string' ? e.className : '')
    const styleHit = parseFloat(s.borderTopLeftRadius) >= 6 && (s.boxShadow !== 'none' || parseFloat(s.borderTopWidth) > 0) && s.backgroundColor !== 'rgba(0, 0, 0, 0)'
    return classHit || styleHit
  }
  const cand = inRoot.filter(isCard)
  const set = new Set(cand)
  let outer = cand.filter(e => { for (let p = e.parentElement; p && p !== root; p = p.parentElement) if (set.has(p)) return false; return true })
  // a card that wraps all the other cards of the row (full-width layout wrapper with a background) would hide them; keep the wrapper only if no card is inside it
  outer = outer.sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return (ra.top - rb.top) || (ra.left - rb.left) })
  // 3. empty space at the bottom of a card = card inner bottom (minus padding + border) - bottom of the lowest painted content
  const contentBottom = (el, depth = 0) => {
    let m = -Infinity
    for (const c of el.children) {
      // display:contents wrappers (grid rows in a list) have no box of their own: measure their children
      if (getComputedStyle(c).display === 'contents') { m = Math.max(m, contentBottom(c, depth + 1)); continue }
      if (!vis(c)) continue
      const s = getComputedStyle(c); if (s.position === 'fixed') continue
      const r = c.getBoundingClientRect()
      const hasKids = [...c.children].some(vis)
      if (!hasKids || c.tagName === 'svg' || c.tagName === 'IMG' || c.tagName === 'CANVAS' || depth > 12) {
        // leaf: text height via Range when it only holds text
        let b = r.bottom
        if (!hasKids && c.tagName !== 'svg' && c.tagName !== 'IMG' && c.childNodes.length && [...c.childNodes].every(n => n.nodeType === 3 || n.nodeType === 1)) {
          const rg = document.createRange(); rg.selectNodeContents(c); const t = rg.getBoundingClientRect(); if (t.height > 0 && (c.textContent || '').trim()) b = Math.min(r.bottom, t.bottom)
        }
        // an empty styled block (bar, divider, pill) still counts as content
        m = Math.max(m, b)
      } else m = Math.max(m, contentBottom(c, depth + 1))
    }
    return m
  }
  const cards = outer.map((e, i) => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e)
    const innerBottom = r.bottom - parseFloat(s.paddingBottom) - parseFloat(s.borderBottomWidth)
    const cb = contentBottom(e)
    return { i, sel: sel(e), top: num(r.top - rr.top + root.scrollTop), left: num(r.left), right: num(r.right), width: num(r.width), height: num(r.height), bottomEmpty: Number.isFinite(cb) ? num(Math.max(0, innerBottom - cb)) : null }
  })
  // 4. gutters + gaps
  const first = cards[0], minLeft = cards.length ? Math.min(...cards.map(c => c.left)) : null, maxRight = cards.length ? Math.max(...cards.map(c => c.right)) : null
  const vgaps = [], hgaps = []
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const a = cards[i], b = cards[j]
    const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left)
    if (ox > 0.5 * Math.min(a.width, b.width) && b.top >= a.top + a.height - 1) { vgaps.push(num(b.top - (a.top + a.height))); break } // next card directly below
  }
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const a = cards[i], b = cards[j], oy = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
    if (oy > 20 && b.left >= a.right - 1 && b.left - a.right < 80) hgaps.push(num(b.left - a.right))
  }
  const wide = cards.find(c => c.width >= 0.55 * root.clientWidth)
  // 5. frame facts: header, tab strips, title
  const hdr = document.querySelector('header.dh2'); const hr = hdr ? hdr.getBoundingClientRect() : null
  const h1 = hdr && hdr.querySelector('h1')
  const strips = [...document.querySelectorAll('[role=tablist]')].filter(vis).map(e => { const r = e.getBoundingClientRect(); return { sel: sel(e), left: num(r.left), right: num(r.right), top: num(r.top), bottom: num(r.bottom), height: num(r.height) } })
    .filter(s => s.left >= sidebarRight - 1)
  // 6. horizontal overflow: any element wider inside than outside (+1 px tolerance for rounding); also whether it scrolls on purpose
  const overflow = []
  for (const e of [document.documentElement, ...document.body.querySelectorAll('*')]) {
    if (e.closest('svg') && e.tagName !== 'svg') continue
    if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1) {
      const s = getComputedStyle(e)
      overflow.push({ sel: sel(e), scrollWidth: e.scrollWidth, clientWidth: e.clientWidth, overflowX: s.overflowX, scrollsOnPurpose: /auto|scroll/.test(s.overflowX), ellipsis: s.textOverflow === 'ellipsis' || (e.parentElement && getComputedStyle(e.parentElement).textOverflow === 'ellipsis') })
      if (overflow.length >= 150) break
    }
  }
  const txt = document.body.innerText
  return {
    viewport: { w: innerWidth, h: innerHeight }, dpr: devicePixelRatio,
    root: { sel: sel(root), left: num(rootLeft), right: num(rootRight), clientWidth: root.clientWidth, scrollHeight: root.scrollHeight, top: num(rr.top) },
    sidebar: sbr ? { left: num(sbr.left), right: num(sbr.right), width: num(sbr.width) } : null,
    header: hr ? { height: num(hr.height), titleFontPx: h1 ? parseFloat(getComputedStyle(h1).fontSize) : null } : null,
    strips,
    leftGutter: first ? num(minLeft - sidebarRight) : null,
    rightGutter: first ? num(rootRight - maxRight) : null,           // content right edge (scrollbar excluded) - rightmost card edge
    rightGutterViewport: first ? num(innerWidth - maxRight) : null,   // viewport - rightmost card edge (includes any scrollbar)
    firstCardTopFromStrip: first && strips.length ? num(first.top - (strips[strips.length - 1].bottom - rr.top + root.scrollTop)) : null,
    cardCount: cards.length,
    verticalGaps: vgaps, horizontalGaps: hgaps,
    headlineCard: wide ? { sel: wide.sel, height: wide.height, width: wide.width } : null,
    maxBottomEmpty: cards.reduce((m, c) => Math.max(m, c.bottomEmpty || 0), 0),
    cards,
    // phase 6: every section-level heading candidate (h1-h4 or a known heading class that sits outside any card) with its size and whether it is a SectionHeading
    headings: (() => {
      const out = []
      for (const e of root.querySelectorAll('h1,h2,h3,h4,.nl-sh,.qh,.sec,.ov-sec,.xu-qh,.lsec,.xgc-sechdr,[class*="sechdr"],[class*="sec-title"]')) {
        if (!vis(e) || e.closest('svg')) continue
        const sh = e.classList.contains('nl-sh') ? e : e.closest('.nl-sh')
        if (!sh && e.closest('[class*="card"],section,.ct,.ct2,.ct2-h,[class*="-card"],[role="dialog"],table,.xu-ai,.ca-card')) continue
        const h = sh ? sh.querySelector('h2,h3') || sh : e; const cs = getComputedStyle(h); const r = (sh || e).getBoundingClientRect()
        out.push({ text: (h.textContent || '').trim().slice(0, 70), tag: e.tagName.toLowerCase(), cls: (typeof e.className === 'string' ? e.className : '').slice(0, 50), isSectionHeading: !!sh, fontPx: parseFloat(cs.fontSize), weight: cs.fontWeight, top: Math.round(r.top - rr.top + root.scrollTop), qOrAmp: /[?&]/.test(h.textContent || '') })
      }
      return out
    })(),
    overflowElements: overflow,
    pageHasHorizontalScroll: document.documentElement.scrollWidth > innerWidth + 1,
    flags: { apiError: /API error|route not available|\b503\b/i.test(txt), loading: /Loading\.\.\.|Loading…/i.test(txt.slice(0, 4000)), textLength: txt.length },
  }
}

export async function measurePage(page) { return page.evaluate(measureInPage) }

// Visible text + sorted numeric tokens, for the before/after numbers check.
export async function pageText(page) {
  const full = await page.evaluate(() => document.body.innerText)
  const lines = full.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  const toks = []
  for (const l of lines) for (const m of l.matchAll(/[₹$]?\s?-?\d[\d,]*(?:\.\d+)?\s?(?:%|pp|x|L|Cr|K|M|B|d|h)?/g)) toks.push(m[0].replace(/\s+/g, ''))
  toks.sort()
  return `NUMBERS ${toks.length} (sorted)\n${toks.join('\n')}\n---FULLTEXT---\n${lines.join('\n')}\n`
}

// CLI summary
if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('.laptop/measure.mjs')) {
  const set = process.argv[2] || 'before', vp = process.argv[3] || '1366x768'
  const dir = path.join(OUT_ROOT, set)
  const rows = fs.readdirSync(dir).filter(f => f.endsWith(`__${vp}.json`)).sort()
  console.log(['page', 'leftG', 'rightG', 'headH', 'maxEmpty', 'vgaps(min-max)', 'overflow'].join('\t'))
  for (const f of rows) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
    const g = j.verticalGaps.length ? Math.min(...j.verticalGaps) + '-' + Math.max(...j.verticalGaps) : '-'
    console.log([f.replace(`__${vp}.json`, ''), j.leftGutter, j.rightGutter, j.headlineCard?.height ?? '-', j.maxBottomEmpty, g, j.overflowElements.filter(o => !o.scrollsOnPurpose && !o.ellipsis).length].join('\t'))
  }
}
