import { chromium, openPage, VPS, pause } from './_t2lib.mjs'
const b = await chromium.launch()
for (const k of (process.argv[2] || 's15,s1366,s1920').split(',')) {
  const { ctx, page } = await openPage(b, 'logistics/cost_analytics', VPS[k])
  for (const t of ['Overview', 'B2C', 'FTL/PTL', '3PL']) {
    await page.getByRole('tab', { name: t, exact: true }).first().click(); await pause(2500)
    const n = await page.locator('.cn-btn').count()
    const left = await page.locator('[data-testid=cost-callout]').count()
    console.log(k, t, 'notes buttons', n, 'old callouts left', left)
    if (t === 'B2C' && n) {
      const btn = page.locator('.cn-btn').first(); await btn.scrollIntoViewIfNeeded(); await btn.hover(); await pause(500)
      const g = await page.evaluate(() => { const p = document.querySelector('.cn-pop'); if (!p) return null; const r = p.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight].map(Math.round) })
      console.log(k, 'popover', g, 'lines', await page.locator('.cn-pop .l').count())
      await page.screenshot({ path: `C:/wt-revamp-baseline/t2_notes_${k}.png` })
      // click pin, move away
      await btn.click(); await page.mouse.move(5, 5); await pause(500)
      console.log(k, 'pinned after click+leave', await page.locator('.cn-pop').count())
      await page.keyboard.press('Escape'); await pause(200)
    }
  }
  console.log(k, page.errs)
  await ctx.close()
}
await b.close()
