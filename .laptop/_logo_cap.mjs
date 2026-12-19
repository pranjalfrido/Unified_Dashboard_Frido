// Logo before/after captures. node .laptop/_logo_cap.mjs <set> [--port 5240] [--login-port 5251] [--api 3020]
import { chromium } from 'playwright'
import fs from 'node:fs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const SET = process.argv[2], PORT = arg('port', '5240'), LP = arg('login-port', '5251')
const OUT = `C:/wt-revamp-baseline/logo/${SET}`; fs.mkdirSync(OUT, { recursive: true })
const FLAG = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
const CLOCK = new Date('2026-12-12T10:00:00+05:30')
const pause = ms => new Promise(r => setTimeout(r, ms))
const browser = await chromium.launch()
const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'
async function ctxFor(w, h, dpr, collapsed, flag = true, small = false) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: small, hasTouch: small, reducedMotion: 'reduce' })
  await c.route(/supabase\.co/, r => r.abort())
  await c.addInitScript(([k, on, col]) => {
    if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k)
    localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: col }))
  }, [FLAG, flag, collapsed])
  return c
}
// sidebars
for (const [w, h] of [[1366, 768], [1920, 1080]]) for (const col of [false, true]) {
  const c = await ctxFor(w, h, 1.5, col); const p = await c.newPage()
  await p.clock.install({ time: CLOCK })
  await p.goto(`http://127.0.0.1:${PORT}/overview?as=admin`, { waitUntil: 'domcontentloaded' })
  await pause(9000); await p.clock.setFixedTime(new Date(CLOCK.getTime() + 60000)); await p.addStyleTag({ content: FREEZE }); await pause(800)
  await p.screenshot({ path: `${OUT}/sidebar_${col ? 'rail' : 'exp'}_${w}.png`, clip: { x: 0, y: 0, width: col ? 120 : 300, height: 200 } })
  await c.close()
}
// loading screen: hang every api call so the overlay shows
{
  const c = await ctxFor(1366, 768, 1.5, false); const p = await c.newPage()
  await c.route(u => /^\/api\/[^.]*$/.test(new URL(u).pathname) || u.port === '3020', () => { })
  await p.goto(`http://127.0.0.1:${PORT}/overview?as=admin`, { waitUntil: 'domcontentloaded' })
  await pause(4000); await p.addStyleTag({ content: FREEZE }); await pause(500)
  await p.screenshot({ path: `${OUT}/loading_overlay_1366.png` })
  await c.close()
}
// boot loading screen (LoadingScreen): hold supabase session
{
  const c = await ctxFor(1366, 768, 1.5, false, false); const p = await c.newPage()
  await c.route(/supabase\.co/, () => { })
  await p.goto(`http://127.0.0.1:${PORT}/overview?as=admin`, { waitUntil: 'domcontentloaded' })
  await pause(2500); await p.addStyleTag({ content: FREEZE }); await pause(300)
  await p.screenshot({ path: `${OUT}/loading_screen_boot.png` })
  await c.close()
}
// login page desktop + phone (+ html of the hidden .mobile-logo)
for (const [n, w, h, small] of [['desktop', 1366, 768, false], ['phone', 390, 844, true]]) {
  const c = await ctxFor(w, h, small ? 2 : 1.5, false, true, small); const p = await c.newPage()
  await p.goto(`http://127.0.0.1:${LP}/login`, { waitUntil: 'domcontentloaded' })
  await pause(3500); await p.addStyleTag({ content: FREEZE }); await pause(300)
  await p.screenshot({ path: `${OUT}/login_${n}.png` })
  if (n === 'desktop') {
    const html = await p.evaluate(() => document.querySelector('.mobile-logo')?.innerHTML || 'MISSING')
    fs.writeFileSync(`${OUT}/mobile_logo.html`, html.replace(/id="[^"]*"|url\(#[^)]*\)/g, ''))
    // force-show the hidden logo so its pixels can be compared
    await p.addStyleTag({ content: '.mobile-logo{display:block!important;position:fixed;left:20px;top:20px;background:#fff;padding:10px;z-index:99}' })
    await pause(300); await p.screenshot({ path: `${OUT}/login_mobile_logo_forced.png`, clip: { x: 0, y: 0, width: 260, height: 110 } })
  }
  await c.close()
}
// favicon rendered at tab size on a tab-ish bar
{
  const svg = fs.readFileSync('public/favicon.svg', 'utf8')
  const c = await browser.newContext({ viewport: { width: 320, height: 90 }, deviceScaleFactor: 4 }); const p = await c.newPage()
  await p.setContent(`<body style="margin:0;background:#dee1e6;display:flex;gap:16px;align-items:center;padding:20px;font:13px sans-serif"><div style="background:#fff;border-radius:8px;padding:8px 12px;display:flex;gap:8px;align-items:center"><span style="width:16px;height:16px;display:block">${svg.replace('<svg ', '<svg width="16" height="16" ')}</span>Navigator</div><span style="width:48px;height:48px;display:block;background:#fff">${svg.replace('<svg ', '<svg width="48" height="48" ')}</span></body>`)
  await p.screenshot({ path: `${OUT}/favicon_tab.png` })
  await c.close()
}
await browser.close(); console.log('done', OUT)
