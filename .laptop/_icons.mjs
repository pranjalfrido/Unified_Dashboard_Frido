// Regenerate the app PNG icons from public/favicon.svg (local Playwright; no network).
import { chromium } from 'playwright'
import fs from 'node:fs'
const svg = fs.readFileSync('public/favicon.svg', 'utf8')
const b = await chromium.launch()
async function render(file, size, { bg = null, markPct = 100 }) {
  const c = await b.newContext({ viewport: { width: size, height: size }, deviceScaleFactor: 1 }); const p = await c.newPage()
  const m = Math.round(size * markPct / 100)
  await p.setContent(`<body style="margin:0;background:${bg || 'transparent'};width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center"><div style="width:${m}px;height:${m}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`)
  await p.screenshot({ path: file, omitBackground: !bg }); await c.close()
}
await render('public/icon-192.png', 192, {})
await render('public/icon-512.png', 512, {})
await render('public/icon-maskable-512.png', 512, { bg: '#FFFFFF', markPct: 66 })
await render('public/apple-touch-icon.png', 180, { bg: '#FFFFFF', markPct: 88 })
await b.close()
