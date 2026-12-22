() => {
  const res = {}
  const eff = e => { let o = 1; for (let x = e; x && x !== document.body; x = x.parentElement || x.parentNode) { if (!x.nodeType || x.nodeType !== 1) break; const s = getComputedStyle(x); o *= parseFloat(s.opacity || 1) } return o }
  for (const e of document.querySelectorAll('svg rect, svg path')) {
    const s = getComputedStyle(e); const f = s.fill; if (!f || f === 'none' || /url\(/.test(f)) continue
    const r = e.getBoundingClientRect(); if (r.width < 5 || r.height < 4 || r.width > 400) continue
    const fo = parseFloat(s.fillOpacity || 1), o = eff(e) * fo
    const m = f.match(/[\d.]+/g).map(Number); const [R, G, B] = m; const mx = Math.max(R, G, B), mn = Math.min(R, G, B)
    if (mx - mn < 18) continue // neutral
    const pale = (R + G + B) / 3 > 190
    if (o < 0.93 || pale) { const k = `${f}|op${o.toFixed(2)}`; res[k] = (res[k] || 0) + 1 }
  }
  for (const e of document.querySelectorAll('i, span, div')) {
    if (e.children.length) continue; const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 3 || r.height > 40 || r.width > 600) continue
    const s = getComputedStyle(e); if (!/(bar|bd|fl|rf|hb|seg|trk|xg-|xu-|iv-)/i.test(String(e.className)) && e.tagName !== 'I') continue
    const bg = s.backgroundColor; if (!/rgb/.test(bg)) continue
    const m = bg.match(/[\d.]+/g).map(Number); const [R, G, B, A = 1] = m; if (A === 0) continue
    const o = eff(e) * A; if (Math.max(R, G, B) - Math.min(R, G, B) < 18) continue
    if (o < 0.93 && o > 0.05) { const k = `div ${bg}|op${eff(e).toFixed(2)}`; res[k] = (res[k] || 0) + 1 }
  }
  return res
}
