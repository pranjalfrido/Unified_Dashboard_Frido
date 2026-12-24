// "View all / Show all" modal check (Round 5 item 1): opens each modal at 1366 (DPR 1.5), checks the card keeps its height, the dialog
// has search / sortable headers / sticky header / Export, closes on Esc, click outside and the x. Local, cached data only.
import { chromium } from 'playwright'
import fs from 'node:fs'
const PORT = '5240', OUT = 'docs/responsive/round5_crops'
const FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
const CLOCK = new Date('2026-12-12T10:00:00+05:30')
const pause = ms => new Promise(r => setTimeout(r, ms))
const CASES = [
  { id: 'inv_stockout', route: 'inventory/inventory_health', btn: /View all 1?\d{2}/, nth: 1, card: '.iv-wlist' },
  { id: 'inv_live', route: 'inventory/inventory_health', btn: /View all \d+/, nth: 0, card: '.iv-wlist' },
  { id: 'overview_states', route: 'overview', btn: /Show all \d+/, nth: 0, card: '.ct2' },
  { id: 'sales_returns', route: 'sales/shopify/return_analysis', btn: /Show all \d+/, nth: 0, card: '.card' },
  { id: 'support_pending', route: 'customer-support', tab: 'Pending', btn: /Show all \d+/, nth: 0, card: '.xu-card' },
  { id: 'inward', route: 'inventory/inward', btn: /^Show all$/, nth: 0, card: '.iv-card' },
]
const only = process.argv[2] ? process.argv[2].split(',') : null
const b = await chromium.launch(); let bad = 0
const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.route(/\/api\/cogs-monthly(\?|$)/, r => r.fulfill({ status: 200, body: JSON.stringify({ rows: [] }), contentType: 'application/json' }))
await ctx.addInitScript(k => { localStorage.setItem(k, '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) }, FLAG_KEY)
const page = await ctx.newPage(); await page.clock.install({ time: CLOCK })
for (const c of CASES) {
  if (only && !only.includes(c.id)) continue
  try {
    await page.goto(`http://127.0.0.1:${PORT}/${c.route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 90000 }); await pause(10000)
    if (c.tab) { await page.getByRole('tab', { name: c.tab, exact: true }).first().click(); await pause(3000) }
    const btn = page.getByRole('button', { name: c.btn }).nth(c.nth); console.log(c.id, 'matches', await page.getByRole('button', { name: c.btn }).count())
    if (!(await btn.count())) { console.log(c.id, 'NO BUTTON'); bad++; continue }
    await btn.scrollIntoViewIfNeeded({ timeout: 5000 })
    const host = btn.locator(`xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' ${c.card.slice(1)} ')][1]`)
    const h0 = (await host.boundingBox())?.height
    await btn.click({ force: true }); await pause(500)
    const d = page.locator('.vam'); const open = await d.count()
    const h1 = (await host.boundingBox())?.height
    const info = open ? await page.evaluate(() => { const m = document.querySelector('.vam'); const th = m.querySelector('th'); const pos = getComputedStyle(th).position; const r = m.getBoundingClientRect(); return { title: m.querySelector('h3')?.textContent, search: !!m.querySelector('input[type=search]'), exp: !!m.querySelector('.xpb'), sticky: pos, sortable: m.querySelectorAll('th button').length, rows: m.querySelectorAll('tbody tr').length, w: Math.round(r.width), h: Math.round(r.height), centred: Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 2 && Math.abs((r.top + r.bottom) / 2 - innerHeight / 2) < 2 } }) : null
    let sorted = null
    if (open) { const first = () => page.locator('.vam tbody tr').first().innerText(); const a = await first(); await page.locator('.vam th button').nth(1).click(); await pause(150); const a2 = await first(); sorted = a !== a2 || 'same'; await page.locator('.vam input[type=search]').fill('zzzzqq'); await pause(150); const none = await page.locator('.vam-e').count(); await page.locator('.vam input[type=search]').fill(''); sorted = `${sorted}; search-empty-msg ${none}` }
    if (open) await page.screenshot({ path: `${OUT}/A_modal_${c.id}.png`, clip: { x: 0, y: 0, width: 1366, height: 768 } })
    const closes = []
    for (const how of ['esc', 'outside', 'x']) {
      if (how !== 'esc') { await page.locator('.vam').count() || (await btn.click({ force: true }), await pause(300)) }
      if (how === 'esc') await page.keyboard.press('Escape'); else if (how === 'outside') await page.mouse.click(8, 8); else await page.locator('.vam-x').click()
      await pause(250); closes.push(`${how}:${(await page.locator('.vam').count()) === 0 ? 'ok' : 'STILL OPEN'}`)
      if (how !== 'x') { await btn.click({ force: true }); await pause(300) }
    }
    const ok = open && Math.abs(h1 - h0) < 0.6 && closes.every(x => x.endsWith('ok')) && info.search && info.exp && info.sticky === 'sticky' && info.centred
    if (!ok) bad++
    console.log(c.id, ok ? 'OK' : 'FAIL', JSON.stringify({ cardH: [h0, h1], ...info, sorted, closes }))
  } catch (e) { bad++; console.log(c.id, 'ERROR', e.message.split('\n').slice(0, 6).join(' | ').slice(0, 600)) }
}
await b.close(); process.exit(bad ? 1 : 0)
