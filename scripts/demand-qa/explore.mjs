// Pass 1: every tab, both people, both sizes: screenshot, layout checks, list of controls, ⓘ texts, errors.
import { writeFileSync, mkdirSync } from 'fs'
import { resolve } from 'path'
import { open, gotoDemand, layoutChecks, harvestInfo } from './lib.mjs'

const OUT = process.argv[2]
mkdirSync(OUT, { recursive: true })
const VPS = [{ name: '1440', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]
const report = []
for (const who of ['buyer', 'admin']) for (const vp of VPS) {
  const { browser, page, errors, phone } = await open(who, vp)
  try {
    await gotoDemand(page, who)
    const tabs = await page.locator('.dp .dp-tab').allInnerTexts()
    for (let i = 0; i < tabs.length; i++) {
      await page.locator('.dp .dp-tab').nth(i).click()
      await page.waitForTimeout(1500)
      const panel = '.dp-panel:visible'
      const controls = await page.locator(`${panel} button:visible, ${panel} input:visible, ${panel} select:visible`).evaluateAll(els => els.map(e => `${e.tagName}${e.type ? ':' + e.type : ''} ${(e.getAttribute('aria-label') || e.innerText || e.placeholder || '').trim().slice(0, 40)}`))
      const lay = await page.evaluate(layoutChecks)
      const info = await harvestInfo(page, panel)
      const tag = `r29_explore_${who}_${vp.name}_${i + 1}_${tabs[i].replace(/[^a-z]+/gi, '').toLowerCase()}`
      await page.screenshot({ path: resolve(OUT, `${tag}.png`), fullPage: !phone })
      report.push({ who, vp: vp.name, tab: tabs[i], lay, controls: [...new Set(controls)], info, errors: [...errors] })
      console.log(who, vp.name, tabs[i], 'overflow', lay.docOverflow, 'offRight', lay.offRightN, 'clipped', lay.clippedTextN, 'info', info.length, 'errors', errors.length)
    }
  } catch (e) { console.log('FAIL', who, vp.name, e.message); report.push({ who, vp: vp.name, fail: e.message, errors }) }
  await browser.close()
}
writeFileSync(resolve(OUT, 'explore.json'), JSON.stringify(report, null, 1))
