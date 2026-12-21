import { chromium, openPage, VPS, pause } from './_t2lib.mjs'
const tag = process.argv[2] || 'after'
const b = await chromium.launch()
for (const [k, vp] of Object.entries(VPS)) {
  const { ctx, page } = await openPage(b, 'logistics/performance_analytics', vp)
  await page.getByRole('button', { name: /^Filters/ }).first().click(); await pause(600)
  await page.screenshot({ path: `C:/wt-revamp-baseline/t2_perf_filters_${tag}_${k}.png` })
  const cat = page.getByRole('button', { name: /^Category/ }).first()
  await cat.click(); await pause(600)
  await page.screenshot({ path: `C:/wt-revamp-baseline/t2_perf_filters_${tag}_cat_${k}.png` })
  await page.locator('.fd-fly label').filter({ hasText: 'Footwear' }).first().click(); await pause(300)
  await page.locator('.fd-app').click(); await pause(2500)
  await page.screenshot({ path: `C:/wt-revamp-baseline/t2_perf_filters_${tag}_applied_${k}.png` })
  console.log(k, page.errs)
  await ctx.close()
}
await b.close()
