import { chromium } from 'playwright'
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
for (const r of ['all', 'shopify', 'ebo', 'amazon', 'flipkart', 'blinkit', 'cred', 'firstcry', 'instamart', 'zepto', 'myntra', 'international', 'offline']) {
  const page = await ctx.newPage(); await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
  await page.goto(`http://127.0.0.1:5252/sales/${r}?as=admin`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9000)
  const o = await page.evaluate(() => [...document.querySelectorAll('.ws .stk')].map(s => { const row = s.querySelector('.bs'); const cs = getComputedStyle(s), rc = row && getComputedStyle(row); return { n: s.querySelectorAll('.bs').length, padR: cs.paddingRight, rowPad: rc && rc.paddingTop, gap: cs.rowGap, scroll: s.scrollHeight > s.clientHeight } }))
  console.log(r, JSON.stringify(o)); await page.close()
}
await b.close()
