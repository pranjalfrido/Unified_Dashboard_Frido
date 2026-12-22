() => {
  const z = +document.documentElement.getAttribute('data-dscale') || 1, res = []
  for (const e of document.querySelectorAll('*')) {
    const s = getComputedStyle(e); if (!/(auto|scroll)/.test(s.overflowY)) continue
    if (e.scrollHeight <= e.clientHeight + 1) continue
    const r = e.getBoundingClientRect(); if (r.width < 80 || r.height < 40) continue
    if (e.matches('.page-scroll,.app-main,html,body') || e.className.toString().match(/xc-body|xgc-body|xg-body|ca-scroll/)) continue
    const sb = e.offsetWidth - e.clientWidth
    res.push({ sel: e.tagName.toLowerCase() + '.' + String(e.className).split(' ').slice(0, 3).join('.'), w: Math.round(r.width), h: Math.round(r.height), sb: Math.round(sb * z * 10) / 10, pr: s.paddingRight, gutter: s.scrollbarGutter })
  }
  return res
}
