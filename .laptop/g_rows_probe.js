() => {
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
}
