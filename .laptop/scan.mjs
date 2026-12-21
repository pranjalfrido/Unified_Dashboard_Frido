// In-page scans used by capture.mjs: bar widths/gaps (barsInPage) and heading / colour / nested-box / What stands out checks (scanInPage).
export const barsInPage = () => {
  const out = []
  const cardOf = el => { let p = el; for (let i = 0; i < 8 && p; i++, p = p.parentElement) { const h = p.querySelector && p.querySelector('b,h3,h2,[class*=title],[class*=ttl],[class*=cap]'); if (h && h.textContent.trim() && !h.closest('svg')) return h.textContent.trim().slice(0, 50) } return '?' }
  const groups = new Map()
  const add = (svg, layerKey, r) => { if (r.width < 1 || r.height < 0.5) return; const k = svg; if (!groups.has(k)) groups.set(k, new Map()); const g = groups.get(k); if (!g.has(layerKey)) g.set(layerKey, []); g.get(layerKey).push(r) }
  for (const svg of document.querySelectorAll('svg')) {
    const sr = svg.getBoundingClientRect(); if (sr.width < 200 || sr.height < 60) continue
    const layers = svg.querySelectorAll('.recharts-bar')
    if (layers.length) layers.forEach((L, i) => { const f0 = L.querySelector('path,rect'); if (f0 && (f0.getAttribute('fill') === 'transparent' || f0.getAttribute('fill') === 'none')) return; L.querySelectorAll('.recharts-bar-rectangle, .recharts-rectangle').forEach(e => { if (e.classList.contains('recharts-rectangle') && e.closest('.recharts-bar-rectangle')) return; const r = e.getBoundingClientRect(); add(svg, 'L' + i, r) }) })
    else if (svg.querySelector(':scope > rect, :scope > g > rect, :scope > g > g > rect')) { svg.querySelectorAll('rect').forEach((e, i) => { const r = e.getBoundingClientRect(); if (r.width > 40 && r.height > 100) return; add(svg, 'R', r) }) }
  }
  for (const box of document.querySelectorAll('.pc-bars')) {
    const bars = [...box.querySelectorAll('div[style*="column-reverse"]')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0)
    if (bars.length) { bars.sort((a, b) => a.left - b.left); let mg = null; for (let i = 1; i < bars.length; i++) { const g = bars[i].left - bars[i - 1].right; mg = mg == null ? g : Math.min(mg, g) } out.push({ title: 'HTML ' + cardOf(box), bars: bars.length, maxThick: +Math.max(...bars.map(b => b.width)).toFixed(1), minGap: mg == null ? null : +mg.toFixed(1), svgH: 0, svgW: 0 }) }
  }
  for (const [svg, layers] of groups) {
    let maxThick = 0, minGap = null, n = 0
    for (const [, rs] of layers) {
      const lefts = new Set(rs.map(r => Math.round(r.left / 2))), tops = new Set(rs.map(r => Math.round(r.top / 2)))
      const horiz = tops.size > lefts.size * 1.5 && lefts.size <= 3
      const key = horiz ? 'top' : 'left', sz = horiz ? 'height' : 'width', end = horiz ? 'bottom' : 'right'
      for (const r of rs) maxThick = Math.max(maxThick, r[sz])
      const uniq = []; for (const r of [...rs].sort((a, b) => a[key] - b[key])) if (!uniq.length || Math.abs(r[key] - uniq[uniq.length - 1][key]) > 1.5) uniq.push(r)
      n += uniq.length
      for (let i = 1; i < uniq.length; i++) { const gp = uniq[i][key] - Math.max(...rs.filter(r => Math.abs(r[key] - uniq[i - 1][key]) <= 1.5).map(r => r[end])); minGap = minGap == null ? gp : Math.min(minGap, gp) }
    }
    const sr = svg.getBoundingClientRect()
    if (maxThick > 0) out.push({ title: cardOf(svg), bars: n, maxThick: +maxThick.toFixed(1), minGap: minGap == null ? null : +minGap.toFixed(1), svgH: Math.round(sr.height), svgW: Math.round(sr.width) })
  }
  return out
}
// Heading / colour / nested-box / "What stands out" scan. Runs INSIDE the page; pure DOM reads.
export const scanInPage = (PALETTE) => {
  const vis = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0 }
  const out = { headings: [], headingIssues: [], colours: {}, offPalette: [], nested: [], stands: [], wrapped: [], truncNoTitle: [] }
  const sc = [...document.querySelectorAll('*')].filter(e => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50 && e.clientWidth > 600).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)
  const root = sc[0] || document.body
  // headings: SectionHeading = .nl-sh. Everything heading-like (h1-h4, big bold text) that is not inside one is listed as "other"
  const shs = [...root.querySelectorAll('.nl-sh')].filter(vis)
  for (const h of shs) { const t = (h.querySelector('h1,h2,h3,h4')?.textContent || '').trim(); out.headings.push(t); if (/[?&]/.test(t)) out.headingIssues.push('SectionHeading with ? or &: ' + t) }
  for (const h of root.querySelectorAll('h1,h2,h3,h4,[role=heading]')) { if (!vis(h) || h.closest('.nl-sh') || h.closest('svg')) continue; const t = h.textContent.trim(); if (/[?&]/.test(t) && t.length < 80) out.headingIssues.push('heading with ? or &: ' + t.slice(0, 60)) }
  // colours of chart marks
  const norm = c => { const m = c && c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); return m ? '#' + [m[1], m[2], m[3]].map(x => (+x).toString(16).padStart(2, '0')).join('') : null }
  for (const svg of root.querySelectorAll('svg')) {
    const r = svg.getBoundingClientRect(); if (r.width < 200 || r.height < 60 || !vis(svg)) continue
    const title = (() => { let p = svg; for (let i = 0; i < 8 && p; i++, p = p.parentElement) { const h = p.querySelector && p.querySelector('b,h3,h2,[class*=title],[class*=ttl]'); if (h && h.textContent.trim() && !h.closest('svg')) return h.textContent.trim().slice(0, 40) } return '?' })()
    const seen = new Set()
    for (const e of svg.querySelectorAll('.recharts-bar-rectangle path, .recharts-bar-rectangle rect, .recharts-line-curve, .recharts-area-area, .recharts-area-curve, .recharts-pie-sector path, rect[fill], path[stroke]')) {
      if (e.closest('.recharts-legend-wrapper, .recharts-cartesian-grid, .recharts-cartesian-axis')) continue
      const cs = getComputedStyle(e); for (const c of [norm(cs.fill), norm(cs.stroke)]) if (c) seen.add(c)
    }
    for (const c of seen) { out.colours[c] = (out.colours[c] || 0) + 1; if (!PALETTE.includes(c)) out.offPalette.push(title + ' ' + c) }
  }
  // nested grey boxes: a wide, rounded, filled, bordered block inside a card (tiles are narrower than 60% of the card)
  for (const card of root.querySelectorAll('[class*=card],section')) {
    const cr = card.getBoundingClientRect(); if (cr.width < 300 || !vis(card)) continue
    const ccls = typeof card.className === 'string' ? card.className : ''
    if (!/card/.test(ccls) && card.tagName !== 'SECTION') continue
    for (const d of card.querySelectorAll('div,ul,section')) {
      if (d === card) continue
      const r = d.getBoundingClientRect(); if (r.width < cr.width * 0.6 || r.height < 50 || !vis(d)) continue
      const s = getComputedStyle(d); const bg = s.backgroundColor
      if (bg === 'rgba(0, 0, 0, 0)' || bg === 'rgb(255, 255, 255)') continue
      if (parseFloat(s.borderTopLeftRadius) >= 6) { out.nested.push((card.querySelector('h3,b')?.textContent || '').trim().slice(0, 30) + ' > ' + (typeof d.className === 'string' ? d.className : '').slice(0, 30) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + bg) ; break }
    }
  }
  // "What stands out" points
  for (const h of root.querySelectorAll('h3,h2,b,div')) {
    if (h.children.length || h.textContent.trim() !== 'What stands out' || !vis(h)) continue
    const card = h.closest('section,[class*=card]'); if (!card) continue
    const g = card.querySelector('.iv-ins-g,.xu-stand,.ls-stands,[class*=stand] ul,[class*=ins-g],ul'); const kids = g ? [...g.children].filter(vis).length : -1
    out.stands.push(kids)
  }
  // names that wrap although they should truncate: table cells / list rows with text over 2 lines whose first cell is a name
  for (const td of root.querySelectorAll('td:first-child, th:first-child, [class*=nm],[class*=name]')) {
    if (!vis(td) || td.querySelector('td,div')) continue
    const lh = parseFloat(getComputedStyle(td).lineHeight) || 16; const h = td.getBoundingClientRect().height
    const s = getComputedStyle(td)
    if (h > lh * 1.6 && td.textContent.trim().length > 12 && s.whiteSpace !== 'nowrap') out.wrapped.push(td.textContent.trim().slice(0, 40) + ' h=' + Math.round(h))
    if (s.textOverflow === 'ellipsis' && !td.title && !td.querySelector('[title]') && td.scrollWidth > td.clientWidth + 1) out.truncNoTitle.push(td.textContent.trim().slice(0, 40))
  }
  out.wrapped = out.wrapped.slice(0, 12); out.truncNoTitle = out.truncNoTitle.slice(0, 12); out.nested = out.nested.slice(0, 12)
  return out
}

// Chart theme scan (INSIDE the page): for every chart svg, the fill of each bar layer (gradients / patterns resolved to their first colour),
// line strokes, and the y-axis tick labels (to spot % mixed with rupees / counts on one axis).
export const chartsInPage = () => {
  const norm = c => { const m = c && c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); return m ? '#' + [m[1], m[2], m[3]].map(x => (+x).toString(16).padStart(2, '0')).join('') : null }
  const resolve = (svg, el) => {
    const raw = el.getAttribute('fill') || ''; const u = raw.match(/url\(#([^)]+)\)/)
    if (!u) return norm(getComputedStyle(el).fill) || raw
    const d = svg.querySelector('#' + CSS.escape(u[1])); if (!d) return raw
    const s = d.querySelector('stop'); if (s) return 'grad:' + (norm(getComputedStyle(s).stopColor) || s.getAttribute('stop-color'))
    const r = d.querySelector('rect,path'); return 'pattern:' + (r ? r.getAttribute('fill') : '?')
  }
  const titleOf = el => { let p = el; for (let i = 0; i < 9 && p; i++, p = p.parentElement) { const h = p.querySelector && p.querySelector('b,h3,h2,[class*=title],[class*=ttl],[class*=cap]'); if (h && h.textContent.trim() && !h.closest('svg')) return h.textContent.trim().slice(0, 60) } return '?' }
  const out = []
  for (const svg of document.querySelectorAll('svg')) {
    const sr = svg.getBoundingClientRect(); if (sr.width < 200 || sr.height < 60) continue
    const bars = [], lines = []
    svg.querySelectorAll('.recharts-bar').forEach(L => {
      const cells = [...L.querySelectorAll('.recharts-bar-rectangle path, .recharts-bar-rectangle rect')]; if (!cells.length) return
      const set = [...new Set(cells.map(c => resolve(svg, c)))]; if (set.every(f => f === 'transparent' || f === 'none')) return
      bars.push(set.slice(0, 6).join(' '))
    })
    svg.querySelectorAll('.recharts-line-curve').forEach(L => lines.push(norm(getComputedStyle(L).stroke) || L.getAttribute('stroke')))
    const axes = []
    svg.querySelectorAll('.recharts-yAxis').forEach(a => axes.push([...a.querySelectorAll('.recharts-cartesian-axis-tick-value')].map(t => t.textContent).slice(0, 6).join(' | ')))
    let hand = []
    if (!bars.length && !lines.length) { const rs = [...svg.querySelectorAll('rect[fill]')].filter(r => { const b = r.getBoundingClientRect(); return b.width > 3 && b.width < 120 && b.height > 3 }); hand = [...new Set(rs.map(r => resolve(svg, r)))].slice(0, 6) }
    if (bars.length || lines.length || hand.length) out.push({ title: titleOf(svg), bars, lines, axes, hand })
  }
  return out
}
