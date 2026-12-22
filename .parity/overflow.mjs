// Lists clipped / overflowing text on phone widths. node .parity/overflow.mjs --port P --out file.json [--widths 390,360,768] [--user admin]
import { chromium } from 'playwright'
import fs from 'node:fs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const src = fs.readFileSync(new URL('./shoot.mjs', import.meta.url), 'utf8')
const m = src.match(/let ITEMS = \[[\s\S]*?\r?\n\]\r?\n/)[0].replace('let ITEMS =', 'const ITEMS =')
const CH = ['ebo','amazon','flipkart','blinkit','cred','firstcry','instamart','zepto','myntra','international','offline']
const REV = ['btn:Filters', 'btn:Reverse', 'btn:Done']
const ITEMS = eval('(()=>{' + m + ';return ITEMS})()')
const PORT = arg('port', '5430'), OUT = arg('out', '.parity/overflow.json'), WIDTHS = arg('widths', '390,360,768').split(',').map(Number), USER = arg('user', 'admin'), W = +arg('workers', 4)
const b = await chromium.launch(); const sleep = ms => new Promise(r => setTimeout(r, ms))
async function clickText(page, t) {
  if (t.startsWith('btn:')) { const l = page.getByRole('button', { name: t.slice(4), exact: true }); const n = await l.count(); for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).click({ timeout: 5000 }).catch(() => {}); return true } return false }
  for (const l of [page.getByRole('tab', { name: t, exact: true }), page.getByRole('button', { name: t, exact: true }), page.getByText(t, { exact: true })]) { const n = await l.count(); for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).click({ timeout: 5000 }).catch(() => {}); return true } }
  return false
}
const res = []
const todo = []; for (const it of ITEMS) for (const w of WIDTHS) todo.push([w, ...it])
async function one([w, id, route, tabs = []]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true })
  await ctx.route(/supabase\.co|127\.0\.0\.1:1\//, r => r.abort())
  const page = await ctx.newPage(); await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
  try {
    await page.goto(`http://127.0.0.1:${PORT}/${route}?as=${USER}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    let last = '', same = 0; const t0 = Date.now(); while (Date.now() - t0 < 60000) { await sleep(1500); const s = await page.evaluate(() => document.body.innerText.length); same = s === last ? same + 1 : 0; last = s; if (same >= 3 && Date.now() - t0 > 4000) break }
    for (const t of tabs) { await clickText(page, t); await sleep(3500) }
    const r = await page.evaluate(() => {
      const out = []; const vw = window.innerWidth
      for (const e of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue
        const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
        const txt = (e.innerText || '').trim().slice(0, 40)
        if (own && r.right > vw + 1 && !e.closest('[style*="overflow-x"],[class*="scroll"]')) out.push({ k: 'beyond', t: txt, r: Math.round(r.right) })
        if (own && e.scrollWidth > e.clientWidth + 2 && (cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis')) out.push({ k: 'clipped', t: txt, sw: e.scrollWidth, cw: e.clientWidth })
      }
      return out.slice(0, 60)
    })
    res.push({ w, id, items: r })
  } catch (e) { res.push({ w, id, err: String(e.message).slice(0, 80) }) }
  await ctx.close(); process.stderr.write(`${w} ${id}\n`)
}
let i = 0; await Promise.all(Array.from({ length: W }, async () => { while (i < todo.length) await one(todo[i++]) }))
fs.writeFileSync(OUT, JSON.stringify(res, null, 1)); await b.close()
