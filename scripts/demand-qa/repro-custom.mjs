// Repro: drawer Custom rate typed then "reset": does the plan go back to the default?
import { open, gotoDemand } from './lib.mjs'
const { browser, page, errors } = await open(process.argv[2] || 'buyer', { width: 1440, height: 900 })
await gotoDemand(page, process.argv[2] || 'buyer')
const panel = () => page.locator('.dp-panel:visible')
await page.locator('.dp .dp-tab', { hasText: 'Order planner' }).click(); await page.waitForTimeout(800)
const ls = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => /dp|demand|choice/i.test(k)).map(k => [k, localStorage.getItem(k)])))
for (const name of ['3D Eye Mask', 'ErgoLuxe Executive Chair']) {
  await panel().getByRole('searchbox', { name: 'Search order planner' }).fill(name); await page.waitForTimeout(600)
  await panel().locator('.dp-link', { hasText: name }).first().click(); await page.locator('[data-testid=pp-strip]').waitFor(); await page.waitForTimeout(1200)
  const strip = async () => (await page.locator('[data-testid=pp-strip]').innerText()).replace(/\s+/g, ' ').match(/Order qty ([\d,]+)/)?.[1]
  const chip = async () => page.locator('[data-testid=planning-chip]').innerText().catch(() => null)
  console.log(name, 'start', await strip(), await chip(), 'variant', await page.locator('select[aria-label=Variant]').inputValue().catch(() => '-'))
  const ci = page.locator('[data-testid=custom-rate-input]').first()
  await ci.click(); await ci.pressSequentially('5', { delay: 50 }); await page.waitForTimeout(800)
  console.log(' typed 5 ->', await strip(), await chip(), 'input', await ci.inputValue(), 'variant', await page.locator('select[aria-label=Variant]').inputValue().catch(() => '-'))
  console.log(' planning:', (await page.locator('[data-testid=pp-planning]').innerText()).replace(/\s+/g, ' '))
  console.log(' ls', JSON.stringify(await ls()).slice(0, 400))
  await page.locator('[data-testid=custom-reset]').first().click(); await page.waitForTimeout(800)
  console.log(' reset ->', await strip(), await chip(), 'input', await ci.inputValue())
  console.log(' ls', JSON.stringify(await ls()).slice(0, 400))
  await page.getByRole('button', { name: 'Close' }).first().click(); await page.waitForTimeout(400)
}
console.log('errors', errors)
await browser.close()
