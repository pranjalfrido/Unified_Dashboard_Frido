import { chromium, openPage, VPS, pause } from './_t2lib.mjs'
const b = await chromium.launch()
for (const k of ['s15', 's1366', 's1920']) {
  const { ctx, page } = await openPage(b, 'logistics/courier_allocation', VPS[k])
  await page.getByRole('button', { name: /^Filters/ }).first().click(); await pause(500)
  await page.screenshot({ path: `C:/wt-revamp-baseline/t2_ca_${k}_a.png` })
  const sel = page.locator('.fd-body select').first()
  const opts = await sel.locator('option').allInnerTexts()
  await sel.selectOption({ index: 1 })
  const note = await page.locator('.fd-body > label').allInnerTexts()
  await page.locator('.fd-app').click(); await pause(1200)
  const chips = await page.locator('.fd-chip').allInnerTexts()
  await page.screenshot({ path: `C:/wt-revamp-baseline/t2_ca_${k}_c.png` })
  let after = null
  if (chips.length) { await page.locator('.fd-chip').first().click(); await pause(800); after = await page.locator('.fd-chip').allInnerTexts() }
  const geo = await page.evaluate(() => 0)
  console.log(k, 'opts', opts.slice(0, 3), 'labels', note.map(x => x.split('\n')[0]), 'chips', chips, 'after', after, page.errs)
  await ctx.close()
}
await b.close()
