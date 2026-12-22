// A2/A3 scan: every big number (>= 17 px, weight >= 600, numeric-looking text) on every page: class signature, size, weight, colour; and delta pills that sit on a different line than their number.
// Usage: node .laptop/numscan.mjs <out.json> [vp=1366x768] [dpr=1] [scale=larger]
import { chromium } from 'playwright'
import fs from 'node:fs'
const src = fs.readFileSync('.laptop/capture.mjs', 'utf8')
const grab = n => { const m = src.match(new RegExp('const ' + n + ' = (\\[[\\s\\S]*?\\r?\\n\\])\\r?\\n')); return m[1] }
const CH = ['ebo', 'amazon', 'flipkart', 'blinkit', 'cred', 'firstcry', 'instamart', 'zepto', 'myntra', 'international', 'offline']
const GROUPS = eval(grab('GROUPS')); const EXTRA = eval(grab('EXTRA'))
const [outf, vp = '1366x768', dpr = '1', scale = 'larger'] = process.argv.slice(2)
const [W, H] = vp.split('x').map(Number)
const pause = ms => new Promise(r => setTimeout(r, ms))
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +dpr, reducedMotion: 'reduce' })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.route(/\/api\/product-cost(\?|$)/, async r => { try { const q = r.request(); const x = await fetch('http://127.0.0.1:3001/api/product-cost', { method: 'POST', body: q.postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch { r.abort() } })
await ctx.addInitScript(([sc]) => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })); localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', sc) }, [scale])
const page = await ctx.newPage(); const res = []
const scan = () => {
  const num = /^[₹\-−+▲▼]?\s*[\d,.]+\s*(%|pt|Cr|L|K|Lakh|x|d|days|hrs?|h|₹)?$|^₹\s*[\d,.]+\s*(Cr|L|K)?$/i
  const sig = e => { const p = []; let x = e; for (let i = 0; i < 3 && x && x.nodeType === 1; i++, x = x.parentElement) p.push(x.tagName.toLowerCase() + (typeof x.className === 'string' && x.className ? '.' + x.className.trim().split(/\s+/).slice(0, 2).join('.') : '')); return p.join(' < ') }
  const big = [], pills = []
  const root = document.querySelector('.app-main') || document.body
  for (const e of root.querySelectorAll('*')) {
    if (e.children.length > 3) continue
    const t = (e.textContent || '').trim(); const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 8) continue
    const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') continue
    const fs = parseFloat(s.fontSize), fw = +s.fontWeight
    const own = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()
    if (fs >= 17 && own && /\d/.test(own) && own.length <= 22 && !/^(h1|h2|h3|h4|button)$/i.test(e.tagName)) big.push({ sig: sig(e), fs, fw, color: s.color, text: own.slice(0, 22) })
    if (/^[▲▼]/.test(t) && t.length < 14 && fs <= 14 && s.borderRadius !== '0px') {
      // the nearest earlier big number in the same tile: pill must share its line (same vertical centre +-0.6 of pill height)
      let tile = e.parentElement; for (let i = 0; i < 4 && tile && tile.children.length < 2; i++) tile = tile.parentElement
      let best = null
      for (const n of (tile || e.parentElement).querySelectorAll('*')) { if (n === e || n.contains(e) || e.contains(n)) continue; const ss = getComputedStyle(n); if (parseFloat(ss.fontSize) < 17) continue; const o = [...n.childNodes].filter(k => k.nodeType === 3).map(k => k.textContent).join('').trim(); if (!/\d/.test(o)) continue; const nr = n.getBoundingClientRect(); if (nr.bottom <= r.top + r.height || true) { const d = Math.abs((nr.top + nr.bottom) / 2 - (r.top + r.bottom) / 2) + Math.abs(nr.right - r.left) * 0.01; if (!best || d < best.d) best = { d, n, nr, o } } }
      if (best) pills.push({ pill: sig(e), text: t, num: best.o, numSig: sig(best.n), sameLine: Math.abs((best.nr.top + best.nr.bottom) / 2 - (r.top + r.bottom) / 2) < r.height * 0.8 && r.left >= best.nr.right - 2, dyc: Math.round(((best.nr.top + best.nr.bottom) / 2 - (r.top + r.bottom) / 2)), gap: Math.round(r.left - best.nr.right) })
    }
  }
  return { big, pills }
}
for (const g of [...GROUPS, ...EXTRA]) {
  try { await page.goto(`http://127.0.0.1:5240/${g.route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await pause(14000) } catch { continue }
  for (const [id, tab] of g.items) {
    try {
      if (tab) { const t = tab.startsWith('btn:') ? page.getByRole('button', { name: tab.slice(4) }).first() : page.getByRole('tab', { name: tab, exact: true }).first(); if (!(await t.count())) continue; await t.click({ timeout: 8000 }); await pause(3500) }
      const r = await page.evaluate(scan); res.push({ id, ...r }); console.log(id, r.big.length, r.pills.length, 'wrapped pills', r.pills.filter(p => !p.sameLine).length)
    } catch (e) { console.log(id, 'FAILED', e.message.slice(0, 80)) }
  }
}
fs.writeFileSync(outf, JSON.stringify(res, null, 1)); await b.close()
