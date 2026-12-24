// Screenshot one card by its heading text. node .parity/spot.mjs --port 5441 --out DIR --w 1440 --route sales/amazon --text "Revenue by category" [--scroll 700] [--tabs "A,B"] [--name x]
import { chromium } from 'playwright'
import fs from 'node:fs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const PORT = arg('port', '5441'), OUT = arg('out', '.parity/spots'), W = +arg('w', 1440), ROUTE = arg('route'), TEXT = arg('text'), SCROLL = +arg('scroll', 0)
const TABS = (arg('tabs', '') || '').split(',').filter(Boolean), NAME = arg('name', TEXT.replace(/\W+/g, '_').slice(0, 30))
fs.mkdirSync(OUT, { recursive: true })
const b = await chromium.launch(); const small = W < 1024
const ctx = await b.newContext({ viewport: { width: W, height: small ? 844 : 900 }, isMobile: small, hasTouch: small, deviceScaleFactor: 1 })
await ctx.route(/supabase\.co|127\.0\.0\.1:1\//, r => r.abort())
await ctx.addInitScript(() => { localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
await ctx.route(/\/api\/cat-daily/, r => { const cats = { 'Orthotics': ['Insoles', 'Heel cups', 'Arch support'], '4L Gel Seat Cushions (long name)': ['Standard', 'XL'], 'Neck Pillows': ['Travel'], 'Knee Support': ['Left', 'Right'], 'Back Support': ['Lumbar'], 'Ergo Chairs': ['Mesh'], 'Others': ['Misc'] }; const m = {}; let k = 3; for (const [c, subs] of Object.entries(cats)) { m[c] = {}; for (const s of subs) { m[c][s] = {}; for (let d = 1; d <= 45; d++) { const dt = new Date(Date.UTC(2026, 9, 25 + d)).toISOString().slice(0, 10); k = (k * 7 + 11) % 97; if (k % 5) m[c][s][dt] = { rev: k * 1234.5, units: k } } } } r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ subCatDateMap: m }) }) })
const page = await ctx.newPage(); const sleep = ms => new Promise(r => setTimeout(r, ms))
await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
await page.goto(`http://127.0.0.1:${PORT}/${ROUTE}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 90000 })
await sleep(9000)
for (const t of TABS) { for (const l of [page.getByRole('tab', { name: t, exact: true }), page.getByRole('button', { name: t, exact: true }), page.getByText(t, { exact: true })]) { const n = await l.count(); let done = false; for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).click().catch(() => {}); done = true; break } if (done) break } await sleep(3500) }
await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' })
const h = page.getByText(TEXT, { exact: false }).first()
await h.scrollIntoViewIfNeeded({ timeout: 30000 }); await sleep(3000)
const card = h.locator('xpath=ancestor::*[contains(@class,"card") or self::section][1]')
if (SCROLL) await page.evaluate(s => { for (const e of document.querySelectorAll('.dtx')) if (e.scrollWidth > e.clientWidth + 20) e.scrollLeft = s }, SCROLL)
await sleep(500)
if (arg('measure')) console.log(JSON.stringify(await page.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => e.offsetParent).slice(0, 14).map(e => Math.round(e.getBoundingClientRect().height)), arg('measure'))))
const file = `${OUT}/${NAME}__${W}.png`
await card.screenshot({ path: file }).catch(async () => { await page.screenshot({ path: file }) })
console.log('saved', file)
await b.close()
