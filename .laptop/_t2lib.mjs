import { chromium } from 'playwright'
export const VPS = { s15: { w: 1280, h: 720, dpr: 1.5 }, s1366: { w: 1366, h: 768, dpr: 1 }, s1920: { w: 1920, h: 1080, dpr: 1 } }
const FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
export const pause = ms => new Promise(r => setTimeout(r, ms))
export async function openPage(browser, route, vp, { flag = true, hook = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, reducedMotion: 'reduce' })
  await ctx.route(/supabase\.co/, r => r.abort())
  await ctx.addInitScript(([k, on]) => {
    if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k)
    localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false }))
    localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', 'compact')
  }, [FLAG_KEY, flag])
  // cached server only holds the unfiltered answers: a filtered request is answered with the unfiltered one (tests the UI, not the numbers)
  await ctx.route(/\/api\//, async r => {
    const q = r.request(); let b = q.postData()
    if (b && q.method() === 'POST') { try { const o = JSON.parse(b); let ch = false; for (const k of ['category', 'subCategory', 'sku', 'region', 'tier', 'state', 'city', 'paymentType', 'voucher', 'productAge', 'categories', 'subCategories', 'couriers', 'pickupState', 'dropState', 'dropCity', 'paymentMode', 'weightSlabs']) if (k in o && (Array.isArray(o[k]) ? o[k].length : o[k])) { delete o[k]; ch = true } if (ch) return r.continue({ postData: JSON.stringify(o) }) } catch { /* pass */ } }
    return r.fallback()
  })
  await ctx.route(/\/api\/product-cost(\?|$)/, async r => { try { const q = r.request(); const x = await fetch('http://127.0.0.1:3001/api/product-cost', { method: 'POST', body: q.postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch { r.abort() } })
  const page = await ctx.newPage()
  page.errs = []; page.on('pageerror', e => page.errs.push(String(e.message).slice(0, 200)))
  if (hook) hook(page)
  await page.goto(`http://127.0.0.1:5240/${route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  let last = '', same = 0
  for (let i = 0; i < 40; i++) { await pause(1200); const s = await page.evaluate(() => document.body.innerText.length + '|' + document.querySelectorAll('svg').length); same = s === last ? same + 1 : 0; last = s; const busy = await page.evaluate(() => document.body.innerText.length < 400 || /Loading/.test(document.body.innerText.slice(0, 600))); if (same >= 2 && !busy && i > 3) break }
  return { ctx, page }
}
export { chromium }
