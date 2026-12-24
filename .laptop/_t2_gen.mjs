// generic: open route, open the Filters drawer, expand first dropdown whose text matches, pick first option, check geometry, screenshot
import { chromium, openPage, VPS, pause } from './_t2lib.mjs'
const [route, tag, ddl = 'Categories', vpkeys = 's15,s1366,s1920'] = process.argv.slice(2)
const b = await chromium.launch()
for (const k of vpkeys.split(',')) {
  const vp = VPS[k]
  const { ctx, page } = await openPage(b, route, vp)
  const res = { k }
  await page.getByRole('button', { name: /^Filters/ }).first().click(); await pause(500)
  await page.screenshot({ path: `C:/wt-revamp-baseline/t2_${tag}_${k}_a.png` })
  const dd = page.locator('.fd-body').getByText(new RegExp(ddl)).first()
  if (await dd.count()) {
    await dd.click(); await pause(500)
    await page.screenshot({ path: `C:/wt-revamp-baseline/t2_${tag}_${k}_b.png` })
    const lab = page.locator('.fd-fly label, .fd-fly [role=option], .fd-fly div[style*="cursor: pointer"]').nth(2)
    res.pick = await lab.innerText().catch(() => '?')
    await lab.click().catch(() => {}); await pause(300)
  }
  res.geo = await page.evaluate(() => { const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }; return { vw: innerWidth, vh: innerHeight, panel: r(document.querySelector('.fd-panel')), foot: r(document.querySelector('.fd-ft')), apply: r(document.querySelector('.fd-app')), fly: r(document.querySelector('.fd-fly')) } })
  await page.locator('.fd-app').click(); await pause(2500)
  res.chips = await page.locator('.fd-chip').allInnerTexts()
  res.count = await page.locator('.fd-btn .n').allInnerTexts()
  await page.screenshot({ path: `C:/wt-revamp-baseline/t2_${tag}_${k}_c.png` })
  if (res.chips.length) { await page.locator('.fd-chip').first().click(); await pause(1500); res.chipsAfterRemove = await page.locator('.fd-chip').allInnerTexts() }
  res.errs = page.errs
  console.log(JSON.stringify(res))
  await ctx.close()
}
await b.close()
