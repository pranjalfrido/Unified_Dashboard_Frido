// Same SKU, two views: product drawer "Variant balance" section vs Variant balance tab sheet (default settings, fresh page).
import { open, gotoDemand, closeSheets } from './lib.mjs'
const who = process.argv[2] || 'buyer'
const { browser, page } = await open(who, { width: 1440, height: 900 })
await gotoDemand(page, who)
const panel = () => page.locator('.dp-panel:visible')
const grab = async scope => page.evaluate(sel => { const root = document.querySelector(sel); if (!root) return null; const t = root.innerText.replace(/\s+/g, ' '); return { blkM1: t.match(/FR-OKCS-BLK-M1[^F]{0,80}/)?.[0], result: t.match(/Result this month.{0,120}/)?.[0] } }, scope)
await page.locator('.dp .dp-tab', { hasText: 'Variant balance' }).click(); await page.waitForTimeout(900)
await panel().getByRole('searchbox', { name: 'Search products' }).fill('Active Knee Cap'); await page.waitForTimeout(500)
await panel().locator('tbody tr, [role=row]').filter({ hasText: 'Active Knee Cap Support' }).first().click(); await page.waitForTimeout(1200)
console.log('sheet', JSON.stringify(await grab('[role=dialog]')))
await page.keyboard.press('Escape'); await page.waitForTimeout(400); await closeSheets(page)
await page.locator('.dp .dp-tab', { hasText: 'Order planner' }).click(); await page.waitForTimeout(800)
await panel().getByRole('searchbox', { name: 'Search order planner' }).fill('Active Knee Cap Support'); await page.waitForTimeout(600)
await panel().locator('.dp-link', { hasText: 'Active Knee Cap Support' }).first().click(); await page.locator('[data-testid=pp-strip]').waitFor(); await page.waitForTimeout(1500)
console.log('drawer', JSON.stringify(await grab('.dp-pnl')))
await browser.close()
