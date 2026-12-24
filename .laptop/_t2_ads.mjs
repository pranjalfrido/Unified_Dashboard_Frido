import { chromium, openPage, VPS, pause } from './_t2lib.mjs'
const b = await chromium.launch()
for (const k of ['s15', 's1366', 's1920']) {
  const { ctx, page } = await openPage(b, 'ads', VPS[k])
  await page.getByRole('button', { name: /^Filters/ }).first().click(); await pause(500)
  await page.locator('.fd-body select[aria-label=Category]').selectOption({ index: 1 }); await pause(800)
  const geo = await page.evaluate(() => { const r = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }; return { vw: innerWidth, vh: innerHeight, panel: r(document.querySelector('.fd-panel')), apply: r(document.querySelector('.fd-app')), clr: r(document.querySelector('.fd-clr')) } })
  await page.screenshot({ path: `C:/wt-revamp-baseline/t2_ads_${k}_a.png` })
  await page.locator('.fd-app').click(); await pause(1500)
  const chips = await page.locator('.fd-chip').allInnerTexts(), n = await page.locator('.fd-btn .n').allInnerTexts()
  await page.locator('.fd-chip').first().click(); await pause(800)
  console.log(k, JSON.stringify(geo), chips, n, 'after remove', await page.locator('.fd-chip').count(), await page.locator('.fd-btn .n').count(), page.errs)
  // clear all path
  await page.getByRole('button', { name: /^Filters/ }).first().click(); await pause(400)
  await page.locator('.fd-body select[aria-label=Category]').selectOption({ index: 1 }); await pause(500)
  await page.locator('.fd-app').click(); await pause(800)
  await page.getByRole('button', { name: /^Filters/ }).first().click(); await pause(400)
  await page.locator('.fd-clr').click(); await pause(800)
  console.log(k, 'after Clear all: chips', await page.locator('.fd-chip').count(), 'count', await page.locator('.fd-btn .n').count())
  await ctx.close()
}
await b.close()
