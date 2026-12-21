() => ({ trunc: (() => {
  const res = []
  const trunc = e => e.scrollWidth > e.clientWidth + 1 && /ellipsis/.test(getComputedStyle(e).textOverflow)
  const seen = new Set()
  for (const t of document.querySelectorAll('table')) {
    const rows = [...t.querySelectorAll('tbody tr')].slice(0, 12); if (!rows.length) continue
    const ncol = Math.max(...rows.map(r => r.cells.length)); let tr = 0, spare = 0, nm = ''
    for (let c = 0; c < ncol; c++) {
      let tcount = 0, minSlack = 1e9, w = 0
      for (const r of rows) { const td = r.cells[c]; if (!td) continue; const el = [td, ...td.querySelectorAll('*')].find(trunc); if (el) { tcount++; nm = nm || td.textContent.trim().slice(0, 30) } }
      if (tcount) tr += tcount
    }
    if (!tr) continue
    // spare: other columns whose content is much narrower than the cell
    for (let c = 0; c < ncol; c++) { const sl = rows.map(r => r.cells[c]).filter(Boolean).map(td => { const w = td.clientWidth - (parseFloat(getComputedStyle(td).paddingLeft) + parseFloat(getComputedStyle(td).paddingRight)); const r = document.createRange(); r.selectNodeContents(td); return w - r.getBoundingClientRect().width }); spare += Math.max(0, Math.min(...sl) - 12) }
    const cls = String(t.className).split(' ')[0] + '<' + String(t.parentElement.className).split(' ')[0]
    res.push({ table: cls, truncatedCells: tr, spareInOtherCols: Math.round(spare), sample: nm })
  }
  return res
})(), rows: (() => {
  const body = [...document.querySelectorAll('*')].filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.clientWidth > 600 && !e.matches('.dsb-scroll')).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]
  if (!body) return { error: 'no body' }
  const br = body.getBoundingClientRect(), cards = []
  const isCard = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (r.width < 240 || r.height < 60) return false; if (s.display === 'none' || s.visibility === 'hidden') return false; const bg = s.backgroundColor; const white = /rgb\(255, 255, 255\)|rgba\(255, 255, 255/.test(bg); const brd = parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none'; return white && brd && parseFloat(s.borderTopLeftRadius) >= 6 }
  const walk = e => { for (const c of e.children) { if (isCard(c)) cards.push(c); else walk(c) } }
  walk(body)
  const rows = []
  for (const c of cards) { const r = c.getBoundingClientRect(); let g = rows.find(g => Math.abs(g.top - r.top) < 3 && g.items.every(i => i.r.right <= r.left + 2 || i.r.left >= r.right - 2)); if (!g) { g = { top: r.top, items: [] }; rows.push(g) } g.items.push({ c, r }) }
  const out = []
  for (const g of rows) { if (g.items.length < 2) continue; const hs = g.items.map(i => Math.round(i.r.height)); if (Math.max(...hs) - Math.min(...hs) > 2) out.push({ top: Math.round(g.top - br.top), heights: hs, cards: g.items.map(i => (i.c.getAttribute('aria-label') || i.c.querySelector('h3,h2,b')?.textContent || i.c.className).toString().slice(0, 26)) }) }
  return out
})() })
