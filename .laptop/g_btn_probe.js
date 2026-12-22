() => {
  const lum = c => { const m = c.match(/[\d.]+/g); if (!m) return null; const [r, g, b, a = 1] = m.map(Number); if (a < .5) return null; const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4) }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
  const res = []
  for (const e of document.querySelectorAll('button,a,[role=button],[role=tab],label,span,div')) {
    const s = getComputedStyle(e); const bl = lum(s.backgroundColor); if (bl == null || bl > .25) continue
    if (!e.textContent.trim() || e.children.length > 3) continue
    const r = e.getBoundingClientRect(); if (r.width < 14 || r.height < 14 || r.width > 600) continue
    if (e.tagName === 'DIV' && !/button|btn/i.test(e.className)) continue
    if (e.tagName === 'SPAN' && !/btn|button|pill|chip/i.test(e.className)) continue
    const tl = lum(s.color); const hi = Math.max(bl, tl), lo = Math.min(bl, tl); const cr = (hi + .05) / (lo + .05)
    if (cr < 4.5) res.push({ t: e.textContent.trim().slice(0, 24), cls: String(e.className).slice(0, 40), bg: s.backgroundColor, color: s.color, cr: Math.round(cr * 10) / 10 })
  }
  return res
}
