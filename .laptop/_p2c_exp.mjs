// P2-C export test: node _p2c_exp.mjs route outprefix  -> clicks every Export/Download button (reload each), saves the files.
import { chromium, openPage, pause, VPS } from './_t2lib.mjs'
import fs from 'node:fs'
const [route, pre] = process.argv.slice(2)
const b = await chromium.launch()
const { ctx, page } = await openPage(b, route, VPS.s1366)
const URL0 = `http://127.0.0.1:5240/${route}?as=admin`
const list = await page.evaluate(() => [...document.querySelectorAll('button,a')].filter(e => /export|download/i.test((e.innerText || e.getAttribute('aria-label') || '').trim()) && e.getBoundingClientRect().width > 0).map((e, i) => (e.getBoundingClientRect().top + scrollY) + '|' + (e.innerText || e.getAttribute('aria-label')).trim().replace(/\s+/g, ' ').slice(0, 40)))
console.log(route, 'export buttons:', list.length, JSON.stringify(list))
let n = 0
for (let k = 0; k < list.length; k++) {
  await page.goto(URL0, { waitUntil: 'domcontentloaded' }); for (let i = 0; i < 10; i++) { await pause(900); if (!(await page.evaluate(() => /Loading/.test(document.body.innerText.slice(0, 800)))) && i > 2) break }
  const loc = page.locator('button,a').filter({ hasText: /export|download/i }).filter({ visible: true }).nth(k)
  try {
    const dl = page.waitForEvent('download', { timeout: 6000 }).catch(() => null)
    await loc.scrollIntoViewIfNeeded(); await loc.click({ timeout: 3000 })
    let d = await Promise.race([dl, pause(1500).then(() => null)])
    if (!d) { const item = page.locator('[role=menuitem],[role=menu] button,.xg-menu button,.menu button').filter({ hasText: /csv|excel|xlsx/i }).first(); const dl2 = page.waitForEvent('download', { timeout: 8000 }).catch(() => null); if (await item.count()) { await item.click({ timeout: 2000 }); d = await dl2 } else d = await dl }
    if (d) { const f = `.tmp_p2c/dl/${pre}_${k}_${d.suggestedFilename()}`; await d.saveAs(f); n++; console.log('  saved', f, fs.statSync(f).size) } else console.log('  no download for button', k, list[k])
  } catch (e) { console.log('  ERR', k, e.message.split('\n')[0].slice(0, 80)) }
}
await page.goto(URL0, { waitUntil: 'domcontentloaded' }); await pause(6000)
fs.writeFileSync(`.tmp_p2c/dl/${pre}_screen.txt`, await page.evaluate(() => document.body.innerText))
await b.close()
