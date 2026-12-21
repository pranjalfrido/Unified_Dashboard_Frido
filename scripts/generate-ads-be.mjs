// Writes public/ads-be-data.json: the Ads breakeven results (Overall per channel + per product, and each channel tab's per-product margins)
// for the same two windows as public/pnl-data.json / pnl-data-lastmonth.json, taken from the very code the Ads page runs on the P&L snapshot.
// No query of its own: it opens the Ads page in a headless browser on a test build and saves what the page stores for itself.
//
//   node scripts/generate-ads-be.mjs                     build + serve + run (CI; needs the cogs-monthly API env, as the P&L job has)
//   BE_BASE=http://127.0.0.1:5199 node scripts/generate-ads-be.mjs   use an app that is already running (local checks)
import { spawnSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { chromium } from 'playwright'

const TABS = { D2C: 'shopify', Amazon: 'amazon', Flipkart: 'flipkart', Blinkit: 'blinkit', Zepto: 'zepto', Instamart: 'instamart' }
const LS = 'ads-be-ls-v1:'
const OUT = process.env.BE_OUT || 'public/ads-be-data.json'
const windows = ['public/pnl-data.json', 'public/pnl-data-lastmonth.json'].map(f => {
  // the header of the snapshot only (mtdStart / mtdEnd); the file is large
  const head = readFileSync(f, 'utf8').slice(0, 400)
  return { file: f, start: /"mtdStart":"([^"]+)"/.exec(head)?.[1], end: /"mtdEnd":"([^"]+)"/.exec(head)?.[1], preset: f.includes('lastmonth') ? 'Last Month' : null }
}).filter(w => w.start && w.end)

let base = process.env.BE_BASE, server = null
if (!base) {
  const dist = '.tmp_be_dist'
  const b = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir'], { stdio: 'inherit', shell: true, env: { ...process.env, VITE_FEEDBACK_LOCAL: '1', VITE_SUPABASE_URL: 'https://placeholder.supabase.co', VITE_SUPABASE_ANON_KEY: 'placeholder', VITE_API_URL: 'http://127.0.0.1:5197' } })
  if (b.status) process.exit(1)
  const cogs = (await import('../api/cogs-monthly.js')).default
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' }
  server = http.createServer((req, res) => {
    const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', async () => {
      res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*')
      if (req.method === 'OPTIONS') { res.statusCode = 200; return res.end() }
      const url = req.url.split('?')[0]
      if (url === '/api/cogs-monthly') {
        req.body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
        const r = { setHeader: (k, v) => res.setHeader(k, v), status: c => { res.statusCode = c; return r }, json: o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)) }, end: s => res.end(s) }
        try { return await cogs(req, r) } catch (e) { res.statusCode = 500; return res.end('{}') }
      }
      if (url.startsWith('/api/')) { res.statusCode = 503; return res.end('{}') }
      let f = path.join(dist, url === '/' ? 'index.html' : url); if (!existsSync(f) || !path.extname(f)) f = path.join(dist, 'index.html')
      res.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream'); res.end(readFileSync(f))
    })
  }).listen(5197)
  base = 'http://127.0.0.1:5197'
}

const browser = await chromium.launch()
const out = { asOf: new Date().toISOString(), windows: [] }
for (const w of windows) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1') })
  const p = await ctx.newPage()
  if (process.env.BE_CLOCK) await p.clock.install({ time: new Date(process.env.BE_CLOCK) }) // local checks against an older snapshot
  await p.goto(`${base}/ads?as=admin`, { waitUntil: 'domcontentloaded' })
  if (w.preset) {
    await p.getByRole('button').filter({ hasText: /Dec|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov/ }).first().click()
    await p.getByText(w.preset, { exact: true }).first().click()
  }
  const k0 = [w.start, w.end, ...Array(9).fill('')].join('|')
  const read = k => p.evaluate(([a, k]) => { const v = localStorage.getItem(a + k); return v ? JSON.parse(v).value : null }, [LS, k])
  const wait = async k => { for (let i = 0; i < 90; i++) { const v = await read(k); if (v) return v; await p.waitForTimeout(2000) } return null }
  const overall = await wait(k0)
  const tabs = {}
  for (const [label, tab] of Object.entries(TABS)) {
    await p.getByRole('tab', { name: new RegExp(label) }).first().click().catch(() => p.getByText(label, { exact: true }).first().click())
    const v = await wait(`m|${tab}|${w.start}|${w.end}`)
    if (v?.margins) tabs[tab] = v.margins
  }
  if (overall) { const { key, ...rest } = overall; out.windows.push({ start: w.start, end: w.end, overall: rest, tabs }) } else console.error(`no breakeven result for ${w.start} → ${w.end}; window left out`)
  await ctx.close()
}
await browser.close(); server?.close()
if (!out.windows.length) { console.error('nothing written'); process.exit(1) }
writeFileSync(OUT, JSON.stringify(out))
console.log(`✓ Written ${OUT} (${(JSON.stringify(out).length / 1024).toFixed(0)} KB, ${out.windows.length} window(s))`)
