// Pass 3 (phone 390x844): every Demand planning tab, the ⋯ menu, sheets, search, and the product page for the QA products.
//   node scripts/demand-qa/walk-phone.mjs <outDir> <buyer|admin>
import { writeFileSync, mkdirSync } from 'fs'
import { resolve } from 'path'
import { open, gotoDemand, layoutChecks, download, csvParse, COSTY, closeSheets } from './lib.mjs'
import { truth, PRODUCTS } from './truth.mjs'

const OUT = process.argv[2], who = process.argv[3] || 'buyer'
mkdirSync(OUT, { recursive: true })
const T = truth(who)
const R = { who, steps: [], csv: {}, numbers: {}, layout: {} }
const { browser, page, errors } = await open(who, { width: 390, height: 844 })
const shot = async name => { await page.screenshot({ path: resolve(OUT, `r29_${name}.png`) }) }
const step = async (name, fn) => {
  const e0 = errors.length
  try { const v = await fn(); R.steps.push({ name, ok: true, v, errors: errors.slice(e0) }); if (errors.length > e0) console.log('  errors in', name, errors.slice(e0)); return v }
  catch (e) { R.steps.push({ name, ok: false, err: String(e.message).split('\n')[0], errors: errors.slice(e0) }); console.log('STEP FAIL', name, String(e.message).split('\n')[0]); return null }
}
const panel = () => page.locator('.dp-panel:visible')
const tab = async label => { await closeSheets(page); await page.locator('.dp .dp-tab', { hasText: new RegExp(`^${label.replace('/', '\\/')}$`) }).first().click(); await page.waitForTimeout(900) }
const menu = () => page.getByRole('button', { name: /^More/ }).first()
const csvInfo = dl => { const rows = csvParse(dl.text); const head = rows[0] || []; return { name: dl.name, cols: head, n: rows.length - 1, costCols: head.filter(h => COSTY.test(h)), rows } }
const scrollEl = `(() => { for (const s of ['.page-scroll', 'main', '.dp']) { const el = document.querySelector(s); if (el && el.scrollHeight > el.clientHeight + 4) return el } return document.scrollingElement })()`
const scrollTo = async y => { await page.evaluate(`(() => { const el = ${scrollEl}; el.scrollTop = ${y} })()`); await page.waitForTimeout(400) }

await gotoDemand(page, who)
const TABS = ['Summary', 'Planner', 'Critical', 'Supply/Demand', 'Trends', 'Variants', 'Slow & dead', 'Marketing']
for (const t of TABS) {
  await step(`tab ${t}`, async () => {
    await tab(t)
    const slug = t.replace(/[^a-z]+/gi, '').toLowerCase()
    R.layout[slug] = await page.evaluate(layoutChecks)
    await shot(`${who}_phone_${slug}`)
    await scrollTo(1200); await shot(`${who}_phone_${slug}_scrolled`); await scrollTo(0)
    // ⋯ menu: Export this tab
    await menu().click(); await page.waitForTimeout(500)
    const items = await page.locator('[role=menu] [role=menuitem], [role=dialog] button').allInnerTexts().catch(() => [])
    if (t === 'Summary') await shot(`${who}_phone_menu`)
    const ex = page.getByText('Export this tab (CSV)').first()
    let csv = null
    if (await ex.count()) { const dl = await download(page, () => ex.click(), 8000).catch(e => ({ err: e.message })); if (dl.err) csv = 'no download'; else { const c = csvInfo(dl); csv = { name: c.name, n: c.n, cols: c.cols.join(';').slice(0, 220), costCols: c.costCols } } }
    else { await page.keyboard.press('Escape'); await page.mouse.click(195, 820).catch(() => {}) }
    await page.waitForTimeout(400)
    R.csv[slug] = csv
    return { items: items.map(s => s.replace(/\s+/g, ' ')).slice(0, 12), csv }
  })
}
await step('menu source + how it works', async () => {
  await tab('Summary')
  await menu().click(); await page.waitForTimeout(400)
  await page.getByRole('radio', { name: 'Import' }).click(); await page.waitForTimeout(900)
  await page.keyboard.press('Escape').catch(() => {})
  const chip = await page.locator('.dp-srcchip').innerText().catch(() => null)
  const kpis = (await panel().locator('.dp-kpi .v').allInnerTexts()).join(' | ')
  await shot(`${who}_phone_source_import`)
  await page.locator('.dp-srcchip').click().catch(() => {}); await page.waitForTimeout(700)
  await menu().click(); await page.waitForTimeout(400)
  await page.getByText('How demand planning works').first().click(); await page.waitForTimeout(900)
  await shot(`${who}_phone_how_it_works`)
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  const howOpenAfterEscape = await page.locator('.dp-sheet').count()
  await closeSheets(page)
  return { chip, kpis, howOpenAfterEscape }
})
await step('summary kpi explain sheet', async () => {
  await page.getByRole('button', { name: 'Explain To order now' }).click(); await page.waitForTimeout(500)
  const t = await page.locator('.dp-explain').last().innerText(); await shot(`${who}_phone_kpi_sheet`)
  await page.keyboard.press('Escape'); await closeSheets(page)
  return t
})
await step('planner sheets', async () => {
  await tab('Planner')
  const out = {}
  await page.getByRole('button', { name: /^Planning rate/ }).click(); await page.waitForTimeout(500); await shot(`${who}_phone_planner_rate_sheet`)
  out.rateSheet = (await page.locator('.dp-sheet, [role=dialog]').last().innerText()).replace(/\s+/g, ' ').slice(0, 300)
  await page.locator('.dp-sheet, [role=dialog]').last().getByText(/^Custom$/).first().click(); await page.waitForTimeout(700)
  out.afterCustom = await panel().locator('.dp-lh').innerText().catch(() => null)
  await shot(`${who}_phone_planner_custom`)
  const cr = page.getByRole('textbox', { name: 'Custom rate per day' }); if (await cr.count()) { await cr.fill('3'); await cr.press('Enter'); await page.waitForTimeout(600) }
  out.custom3 = await panel().locator('.dp-lh').innerText().catch(() => null)
  const sheetForecast = page.locator('.dp-sheet, [role=dialog]').last().getByText(/^Forecast$/).first()
  if (await sheetForecast.isVisible().catch(() => false)) await sheetForecast.click()
  else { await page.getByRole('button', { name: /^Planning rate/ }).click(); await page.waitForTimeout(400); await page.locator('.dp-sheet, [role=dialog]').last().getByText(/^Forecast$/).first().click() }
  await page.waitForTimeout(600); await page.keyboard.press('Escape').catch(() => {})
  out.planningLine = await page.locator('[data-testid=planning-line]').innerText().catch(() => null)
  await page.getByRole('button', { name: /^Order cover/ }).click(); await page.waitForTimeout(400); await page.locator('.dp-sheet, [role=dialog]').last().getByText(/^60 days$/).first().click(); await page.waitForTimeout(600)
  out.cover60 = await panel().locator('.dp-lh').innerText().catch(() => null)
  await page.getByRole('button', { name: /^Order cover/ }).click(); await page.waitForTimeout(400); await page.locator('.dp-sheet, [role=dialog]').last().getByText(/^Lead \+ review$/).first().click(); await page.waitForTimeout(600)
  out.coverAuto = await panel().locator('.dp-lh').innerText().catch(() => null)
  await page.getByRole('button', { name: /^Filters/ }).click(); await page.waitForTimeout(400)
  await page.locator('select[aria-label=Category]').selectOption('Footwear'); await page.getByRole('button', { name: 'Apply' }).click(); await page.waitForTimeout(700)
  out.footwear = await panel().locator('.dp-lh').innerText().catch(() => null); await shot(`${who}_phone_planner_filtered`)
  await panel().getByRole('button', { name: 'Clear all' }).click().catch(() => {}); await page.waitForTimeout(500)
  await page.getByRole('button', { name: /^Sort:/ }).click(); await page.waitForTimeout(400); await page.locator('.dp-sheet, [role=dialog]').last().getByText(/^order qty$/).first().click(); await page.waitForTimeout(600)
  out.sortQty = (await panel().innerText()).replace(/\s+/g, ' ').match(/units to order.{0,160}/)?.[0]
  await page.getByRole('button', { name: /^Sort:/ }).click(); await page.waitForTimeout(400); await page.locator('.dp-sheet, [role=dialog]').last().getByText(/^₹ lost$/).first().click(); await page.waitForTimeout(600)
  return out
})
for (const name of PRODUCTS) {
  const slug = name.replace(/[^a-z0-9]+/gi, '_').toLowerCase()
  const N = R.numbers[name] = { truth: T.out[name] && { orderUnits: T.out[name].orderUnits, stock: T.out[name].stock, inbound: T.out[name].inbound } }
  await step(`${name}: phone card + product page`, async () => {
    await tab('Planner')
    const s = panel().getByRole('searchbox', { name: 'Search order planner' }); await s.fill(name); await page.waitForTimeout(800)
    N.card = (await panel().getByText(name, { exact: true }).first().locator('xpath=ancestor::*[self::button or @role="button" or contains(@class,"card")][1]').innerText()).replace(/\s+/g, ' ')
    await panel().getByText(name, { exact: true }).first().click(); await page.waitForTimeout(2000)
    const pageText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    N.pageTop = pageText.slice(0, 700)
    R.layout[`pp_${slug}`] = await page.evaluate(layoutChecks)
    await shot(`${who}_phone_pp_${slug}_top`)
    for (const y of [700, 1400, 2100, 99999]) { await page.evaluate(y => { for (const el of document.querySelectorAll('*')) { const cs = getComputedStyle(el); if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 4 && el.closest('.dp')) el.scrollTop = y } window.scrollTo(0, y) }, y); await page.waitForTimeout(400); await shot(`${who}_phone_pp_${slug}_${y === 99999 ? 'bottom' : y}`) }
    const ex = page.getByRole('button', { name: /^Export$/ }).last()
    if (await ex.count()) { const dl = await download(page, () => ex.click(), 8000).catch(() => null); if (dl) { const c = csvInfo(dl); N.csv = { name: c.name, cols: c.cols, costCols: c.costCols }; N.csvUnits = c.rows.slice(1).reduce((a, r) => a + Number(r[c.cols.indexOf('Order qty')] || 0), 0) } }
    const add = page.getByRole('button', { name: /^Add to PO draft/ }).last()
    if (await add.count() && await add.isEnabled()) { await add.click(); await page.waitForTimeout(500); N.addMsg = (await page.locator('body').innerText()).match(/[\d,]+ units across \d+ SKUs? added to the PO draft\.|Nothing to order for this product\./)?.[0] || null }
    const ed = page.getByRole('button', { name: 'Edit rate / days' }); if (await ed.count()) { await ed.click(); await page.waitForTimeout(400); await shot(`${who}_phone_pp_${slug}_edit_sheet`); await page.getByRole('button', { name: 'Done' }).last().click(); await page.waitForTimeout(300) }
    await page.locator('.dp-pp-back').click()
    await page.waitForTimeout(600)
    await panel().getByRole('searchbox', { name: 'Search order planner' }).fill('').catch(() => {})
    return N.card
  })
}
await step('critical / supply / trends / variants / slowdead / marketing interactions', async () => {
  const out = {}
  await tab('Critical'); const cs = panel().getByRole('searchbox', { name: 'Search critical products' }); await cs.fill('Eye Mask'); await page.waitForTimeout(500); out.critical = (await panel().locator('.dp-card').first().innerText()).replace(/\s+/g, ' ').slice(0, 300); await shot(`${who}_phone_critical_search`); await cs.fill('')
  const more = panel().getByRole('button', { name: /^Show more/ }).first(); if (await more.count()) { await more.click(); await page.waitForTimeout(400) }
  const wk = panel().locator('button', { hasText: /Overdue/ }).first(); if (await wk.count()) { await wk.click(); await page.waitForTimeout(600); await shot(`${who}_phone_critical_overdue_week`) }
  await tab('Supply/Demand'); const ss = panel().getByRole('searchbox', { name: 'Search supply-limited table' }); await ss.fill('chair'); await page.waitForTimeout(500); out.supply = await ss.locator('xpath=..').innerText(); await ss.fill('')
  await tab('Trends'); for (const v of ['Product', 'SKU', 'Category']) { const b = panel().locator('button', { hasText: new RegExp(`^${v}$`) }).first(); if (await b.count()) { await b.click(); await page.waitForTimeout(500) } }
  await shot(`${who}_phone_trends_after_toggle`)
  await tab('Variants'); await panel().getByRole('button', { name: 'Open variants of Active Knee Cap Support' }).click(); await page.waitForTimeout(1000); await shot(`${who}_phone_variants_knee_sheet`)
  R.layout.variantSheet = await page.evaluate(layoutChecks)
  const pl = page.getByRole('button', { name: 'Export price list' }).last(); if (await pl.count()) { const dl = await download(page, () => pl.click(), 8000).catch(() => null); if (dl) { const c = csvInfo(dl); out.priceList = { cols: c.cols, costCols: c.costCols } } }
  const x = page.getByRole('button', { name: 'Close' }).last(); if (await x.count()) await x.click()
  await tab('Slow & dead'); for (const v of ['Slow', 'Dead', 'All']) { await panel().locator('button', { hasText: new RegExp(`^${v}$`) }).first().click(); await page.waitForTimeout(400) }
  await tab('Marketing'); const ms = panel().getByRole('searchbox', { name: 'Search products' }); await ms.fill('Anti-Slip'); await page.waitForTimeout(500)
  await panel().locator('.mkp-card [role=button].nm').first().click(); await page.waitForTimeout(500)
  out.mkSwitch = await panel().getByRole('switch').count()
  if (out.mkSwitch) { await panel().getByRole('switch').first().click(); await page.waitForTimeout(600) }
  await shot(`${who}_phone_marketing_antislip`)
  const vr = panel().locator('.mkp-vr').first(); if (await vr.count()) { await vr.click(); await page.waitForTimeout(700); await shot(`${who}_phone_marketing_sku_sheet`); R.layout.mkSheet = await page.evaluate(layoutChecks); await page.keyboard.press('Escape'); const c = page.getByRole('button', { name: /^(Close|Done)$/ }).last(); if (await c.count()) await c.click().catch(() => {}) }
  await page.getByRole('button', { name: /^Filters/ }).first().click().catch(() => {}); await page.waitForTimeout(500); await shot(`${who}_phone_marketing_filters`); await page.keyboard.press('Escape'); const c2 = page.getByRole('button', { name: /^(Close|Done|Apply)$/ }).last(); if (await c2.count()) await c2.click().catch(() => {})
  return out
})
R.errors = errors
writeFileSync(resolve(OUT, `walk-phone-${who}.json`), JSON.stringify(R, null, 1))
console.log('done', who, 'steps', R.steps.length, 'failed', R.steps.filter(s => !s.ok).length, 'errors', errors.length)
await browser.close()
