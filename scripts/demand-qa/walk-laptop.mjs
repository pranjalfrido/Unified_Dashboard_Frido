// Pass 2 (laptop 1440): a buyer / admin walk through every control of Demand planning. Writes r29_* screenshots + walk-laptop-<who>.json.
//   node scripts/demand-qa/walk-laptop.mjs <outDir> <buyer|admin>
import { writeFileSync, mkdirSync } from 'fs'
import { resolve } from 'path'
import { open, gotoDemand, layoutChecks, harvestInfo, download, csvParse, COSTY, closeSheets, rowTextOf } from './lib.mjs'
import { truth, PRODUCTS } from './truth.mjs'

const OUT = process.argv[2], who = process.argv[3] || 'buyer'
mkdirSync(OUT, { recursive: true })
const T = truth(who)
const R = { who, steps: [], csv: {}, numbers: {}, info: {}, layout: {}, issues: [] }
const { browser, ctx, page, errors } = await open(who, { width: 1440, height: 900 })
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:5231' })
const shot = async (name, full = false) => { await page.screenshot({ path: resolve(OUT, `r29_${name}.png`), fullPage: full }) }
const step = async (name, fn) => {
  const e0 = errors.length
  try { const v = await fn(); R.steps.push({ name, ok: true, v, errors: errors.slice(e0) }); if (errors.length > e0) console.log('  errors in', name, errors.slice(e0)) ; return v }
  catch (e) { R.steps.push({ name, ok: false, err: String(e.message).split('\n')[0], errors: errors.slice(e0) }); console.log('STEP FAIL', name, String(e.message).split('\n')[0]); return null }
}
const panel = () => page.locator('.dp-panel:visible')
const tab = async label => { await closeSheets(page); await page.locator('.dp .dp-tab', { hasText: label }).first().click(); await page.waitForTimeout(900) }
const csvInfo = (dl) => { const rows = csvParse(dl.text); const head = rows[0] || []; return { name: dl.name, cols: head, n: rows.length - 1, costCols: head.filter(h => COSTY.test(h)), rows } }
const keepCsv = (k, dl) => { const c = csvInfo(dl); R.csv[k] = { name: c.name, cols: c.cols, n: c.n, costCols: c.costCols }; return c }
const plannerSub = async () => (await panel().locator('.dp-plcard .dp-ct').first().innerText()).replace(/\s+/g, ' ')
const segClick = async (group, label) => { await panel().locator(`[role=group][aria-label="${group}"] button`, { hasText: new RegExp(`^${label}$`) }).first().click(); await page.waitForTimeout(700) }

await gotoDemand(page, who)
await page.evaluate(() => { try { localStorage.removeItem('dp-planner-cols') } catch { /* */ } })

// ── Source filter (applies to every tab) ──
await step('source filter', async () => {
  const out = {}
  for (const s of ['Import', 'Domestic', 'In-house', 'All']) {
    await page.locator('.dp-srcseg button', { hasText: new RegExp(`^${s}$`) }).click(); await page.waitForTimeout(900)
    out[s] = (await panel().locator('.dp-kpi .v').allInnerTexts()).join(' | ')
    if (s === 'Domestic') await shot(`${who}_1440_source_domestic`)
  }
  return out
})
await step('summary layout + info', async () => { R.layout.summary = await page.evaluate(layoutChecks); R.info.summary = await harvestInfo(page, '.dp-panel:visible'); await shot(`${who}_1440_summary`) })
await step('summary top-critical search', async () => {
  const s = panel().getByRole('searchbox', { name: 'Search top critical products' }); await s.fill('knee'); await page.waitForTimeout(500)
  const t = await panel().locator('section', { hasText: 'Top critical products' }).innerText(); await s.fill(''); return t.slice(0, 300)
})
await step('summary health box -> planner', async () => {
  await panel().locator('button', { hasText: /^Watch/ }).first().click(); await page.waitForTimeout(1200)
  const sub = await plannerSub(); const chips = await panel().locator('[data-testid=dp-active-filters]').innerText().catch(() => '')
  await shot(`${who}_1440_planner_from_watch_box`)
  const clr = panel().getByRole('button', { name: 'Clear all' }); if (await clr.count()) await clr.first().click()
  await page.waitForTimeout(600); return { sub, chips }
})
await step('summary export (header)', async () => { await tab('Summary'); const dl = await download(page, () => page.locator('.dp-srcseg').locator('xpath=..').locator('button.dp-btn', { hasText: /^Export$/ }).first().click()); return keepCsv('summary_export', dl).cols })

// ── Order planner ──
await tab('Order planner')
await step('planner switches', async () => {
  const out = { default: await plannerSub() }
  for (const m of ['Now', 'Normal', 'Best']) { await segClick('Rate method', m); out[`rate ${m}`] = await plannerSub() }
  for (const w of ['7d', '15d', '30d']) { await segClick('Best window', w); out[`best ${w}`] = await plannerSub() }
  await segClick('Rate method', 'Custom'); out['rate Custom (default 1)'] = await plannerSub()
  const ci = panel().getByRole('textbox', { name: 'Custom rate per day' }); await ci.fill('2'); await ci.press('Enter'); await page.waitForTimeout(800)
  out['rate Custom 2'] = await plannerSub(); await shot(`${who}_1440_planner_custom`)
  await segClick('Rate method', 'Forecast'); out['back to Forecast'] = await plannerSub()
  for (const c of ['60 d', '90 d', 'Auto']) { await segClick('Days of cover', c); out[`cover ${c}`] = await plannerSub() }
  await segClick('Safety rule', 'Fixed'); out['safety Fixed'] = await plannerSub()
  const sd = panel().getByRole('textbox', { name: 'Safety days' }); await sd.fill('30'); await sd.press('Enter'); await page.waitForTimeout(800); out['safety Fixed 30'] = await plannerSub()
  await segClick('Safety rule', 'By class'); out['safety By class'] = await plannerSub()
  const ex = panel().getByRole('checkbox', { name: 'Exclude sale days' }).first(); await ex.check(); await page.waitForTimeout(800); out['exclude sale'] = await plannerSub()
  out.chip = await page.locator('[data-testid=planning-chip]').innerText().catch(() => null)
  await shot(`${who}_1440_planner_exclude_chip`)
  await ex.uncheck(); await page.waitForTimeout(800); out['exclude off'] = await plannerSub()
  out.chipAfter = await page.locator('[data-testid=planning-chip]').innerText().catch(() => null)
  return out
})
await step('planner filters', async () => {
  const out = {}
  await panel().locator('select[aria-label=Category]').selectOption('Footwear'); await page.waitForTimeout(700); out.footwear = await plannerSub()
  await panel().locator('select[aria-label=Status]').selectOption('Critical'); await page.waitForTimeout(700); out.footwearCritical = await plannerSub()
  out.chips = await panel().locator('[data-testid=dp-active-filters]').innerText().catch(() => '')
  await shot(`${who}_1440_planner_filters`)
  await panel().getByRole('button', { name: 'Clear all' }).first().click(); await page.waitForTimeout(700); out.cleared = await plannerSub()
  return out
})
await step('planner sort', async () => {
  const out = {}
  for (const h of ['Product', 'Status', 'Gap (d)', 'Order qty', '₹ lost in gap']) {
    await panel().getByRole('button', { name: `Sort by ${h}` }).click(); await page.waitForTimeout(600)
    out[h] = (await panel().locator('.dp-link').first().innerText().catch(() => '')) + ' / ' + (await panel().locator('.dp-fr .dp-mut').first().innerText())
  }
  return out
})
await step('planner columns', async () => {
  await panel().getByRole('button', { name: 'Columns' }).click(); await page.waitForTimeout(300)
  const boxes = panel().locator('[aria-label="Optional columns"] input[type=checkbox]'); const n = await boxes.count()
  for (let i = 0; i < n; i++) await boxes.nth(i).check()
  await page.waitForTimeout(600); R.layout.plannerAllCols = await page.evaluate(layoutChecks); await shot(`${who}_1440_planner_all_columns`)
  const heads = await panel().locator('.dp-vh, [role=columnheader]').allInnerTexts().catch(() => [])
  await panel().getByRole('button', { name: 'Back to default' }).click(); await page.mouse.click(5, 5); await page.waitForTimeout(400)
  return { n, heads: heads.slice(0, 20) }
})
await step('planner downloads', async () => {
  const po = keepCsv('po_draft', await download(page, () => panel().getByRole('button', { name: 'PO draft' }).click()))
  const poSum = po.rows.slice(1).reduce((a, r) => a + Number(r[po.cols.indexOf('Order qty')] || 0), 0)
  keepCsv('po_summary_by_vendor', await download(page, () => panel().getByRole('button', { name: 'By vendor' }).click()))
  const chk = panel().getByRole('button', { name: /^PO check/ }); let chkCols = null
  if (await chk.count()) chkCols = keepCsv('po_lines_check', await download(page, () => chk.click())).cols
  await panel().getByRole('button', { name: 'Copy' }).click(); await page.waitForTimeout(400)
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(e => 'clipboard error ' + e.message)
  const clipLines = clip.split('\n')
  return { poLines: po.n, poUnits: poSum, clipLines: clipLines.length, clipHead: clipLines[0], chkCols }
})

// ── Products end to end (planner row, drawer, Critical, Supply) ──
for (const name of PRODUCTS) {
  const slug = name.replace(/[^a-z0-9]+/gi, '_').toLowerCase()
  const N = R.numbers[name] = { truth: T.out[name] && { orderUnits: T.out[name].orderUnits, stock: T.out[name].stock, inbound: T.out[name].inbound, status: T.out[name].status } }
  await tab('Order planner')
  await step(`${name}: planner search + expand`, async () => {
    const s = panel().getByRole('searchbox', { name: 'Search order planner' }); await s.fill(name); await page.waitForTimeout(800)
    const row = panel().locator('.dp-link', { hasText: name }).first(); await row.waitFor({ timeout: 5000 })
    N.plannerRow = (await row.locator('xpath=ancestor::*[contains(@class,"dp-vr") or @role="row"][1]').innerText().catch(async () => await panel().locator('.dp-plcard').innerText())).replace(/\s+/g, ' ').slice(0, 400)
    N.plannerSub = await plannerSub()
    const exp = panel().getByRole('button', { name: 'Expand' }).first(); if (await exp.count()) { await exp.click(); await page.waitForTimeout(700) }
    await shot(`${who}_1440_planner_${slug}`)
    R.layout[`planner_${slug}`] = await page.evaluate(layoutChecks)
    return N.plannerRow
  })
  await step(`${name}: drawer`, async () => {
    await panel().locator('.dp-link', { hasText: name }).first().click()
    const dr = page.locator('[data-testid=pp-strip]').first(); await dr.waitFor({ timeout: 10000 }); await page.waitForTimeout(1800)
    N.drawerStrip = (await dr.innerText()).replace(/\s+/g, ' ')
    N.drawerBanner = (await page.locator('[data-testid=pp-banner]').innerText()).replace(/\s+/g, ' ')
    N.drawerWhy = (await page.locator('section[aria-label="Why order"]').first().innerText()).replace(/\s+/g, ' ').slice(0, 500)
    N.drawerWhatIf = (await page.locator('section[aria-label="What if"]').first().innerText()).replace(/\s+/g, ' ').slice(0, 400)
    N.drawerAddBtn = await page.getByRole('button', { name: /^Add to PO draft/ }).first().innerText()
    const drawerSel = '.dp-pnl, [role=dialog]'
    R.layout[`drawer_${slug}`] = await page.evaluate(() => { const el = document.querySelector('.dp-pnl') || document.querySelector('[role=dialog]'); if (!el) return null; return { w: el.clientWidth, sw: el.scrollWidth, overflowX: el.scrollWidth > el.clientWidth + 1 } })
    await shot(`${who}_1440_drawer_${slug}`)
    if (name === PRODUCTS[0]) R.info.drawer = await harvestInfo(page, drawerSel)
    // scroll the drawer to the bottom and shoot
    await page.evaluate(() => { const el = document.querySelector('.dp-pnl'); if (el) el.scrollTop = el.scrollHeight })
    await page.waitForTimeout(500); await shot(`${who}_1440_drawer_${slug}_bottom`)
    await page.evaluate(() => { const el = document.querySelector('.dp-pnl'); if (el) el.scrollTop = 0 })
    // Edit inputs open / close, Export product CSV
    await page.getByRole('button', { name: 'Edit inputs' }).first().click(); await page.waitForTimeout(300); await page.getByRole('button', { name: 'Edit inputs' }).first().click()
    const pc = keepCsv(`product_${slug}`, await download(page, () => page.locator('.dp-pnl-h button', { hasText: /^Export$/ }).click()))
    N.productCsvUnits = pc.rows.slice(1).reduce((a, r) => a + Number(r[pc.cols.indexOf('Order qty')] || 0), 0)
    // Add to PO draft (whole product)
    const add = page.getByRole('button', { name: /^Add to PO draft/ }).first()
    if (await add.isEnabled()) { await add.click(); await page.waitForTimeout(500); N.addMsg = await page.locator('section[aria-label="Why order"] .dp-mut').last().innerText().catch(() => null) }
    return N.drawerStrip
  })
  await step(`${name}: drawer custom rate`, async () => {
    const ci = page.locator('[data-testid=custom-rate-input]').first(); await ci.fill('5'); await page.waitForTimeout(900)
    const after = (await page.locator('[data-testid=pp-strip]').innerText()).replace(/\s+/g, ' ')
    const plan = await page.locator('[data-testid=pp-planning]').innerText()
    const chip = await page.locator('[data-testid=planning-chip]').innerText().catch(() => null)
    await shot(`${who}_1440_drawer_${slug}_custom5`)
    const rs = page.locator('[data-testid=custom-reset]'); if (await rs.count()) await rs.first().click()
    await page.waitForTimeout(600)
    const back = (await page.locator('[data-testid=pp-strip]').innerText()).replace(/\s+/g, ' ')
    return { after, plan, chip, back }
  })
  await step(`${name}: close drawer`, async () => { await page.getByRole('button', { name: 'Close' }).first().click(); await page.waitForTimeout(500); await panel().getByRole('searchbox', { name: 'Search order planner' }).fill('') })
  await step(`${name}: critical tab`, async () => {
    await tab('Critical & watch')
    const s = panel().getByRole('searchbox', { name: 'Search critical products' }); await s.fill(name); await page.waitForTimeout(800)
    const sec = panel().locator('section').filter({ has: page.getByRole('searchbox', { name: 'Search critical products' }) }).first()
    N.criticalRow = (await page.evaluate(rowTextOf, name)).join(' || ') || (await sec.innerText()).replace(/\s+/g, ' ').slice(0, 600)
    await shot(`${who}_1440_critical_${slug}`)
    await s.fill('')
    return N.criticalRow.slice(0, 200)
  })
  await step(`${name}: supply tab`, async () => {
    await tab('Supply vs demand')
    const out = {}
    for (const [lab, key] of [['Search supply-limited table', 'supply'], ['Search demand-limited table', 'demand']]) {
      const s = panel().getByRole('searchbox', { name: lab }); await s.fill(name); await page.waitForTimeout(600)
      out[key] = (await panel().locator('section').filter({ has: page.getByRole('searchbox', { name: lab }) }).first().innerText()).replace(/\s+/g, ' ').slice(0, 400)
      await s.fill('')
    }
    N.supply = out; return out
  })
}

// PO draft after "Add to PO draft" on each product: the draft must hold each product's order total
await step('PO draft after adds', async () => {
  await tab('Order planner')
  const po = keepCsv('po_draft_after_adds', await download(page, () => panel().getByRole('button', { name: 'PO draft' }).click()))
  const iSku = po.cols.indexOf('SKU'), iQ = po.cols.indexOf('Order qty'), iE = po.cols.indexOf('Edited'), iP = po.cols.indexOf('Product')
  const bySku = Object.fromEntries(po.rows.slice(1).map(r => [r[iSku], { q: Number(r[iQ]), e: r[iE], p: r[iP] }]))
  const out = {}
  for (const name of PRODUCTS) { const t = T.out[name]; if (!t) continue; out[name] = { truth: t.orderUnits, inDraft: Object.keys(t.skus).reduce((a, k) => a + (bySku[k]?.q || 0), 0) } }
  out.mojibakeProducts = po.rows.slice(1).map(r => r[iP]).filter(p => /ï¿½|â€|Ã|Â/.test(p)).slice(0, 5)
  return out
})
// Order qty edit with a comma
await step('planner qty edit with comma', async () => {
  const s = panel().getByRole('searchbox', { name: 'Search order planner' }); await s.fill('Hot and Cold Therapy Knee Wrap'); await page.waitForTimeout(700)
  const inp = panel().getByRole('textbox', { name: 'Order qty' }).first(); if (!(await inp.count())) return 'no single-SKU row'
  const before = await inp.inputValue(); await inp.fill('1,200'); await inp.press('Enter'); await page.waitForTimeout(700)
  const after = await panel().getByRole('textbox', { name: 'Order qty' }).first().inputValue()
  const sub = await plannerSub()
  await panel().getByRole('textbox', { name: 'Order qty' }).first().fill(''); await panel().getByRole('textbox', { name: 'Order qty' }).first().press('Enter'); await page.waitForTimeout(500)
  await panel().getByRole('button', { name: 'How this order quantity is worked out' }).first().click(); await page.waitForTimeout(400)
  await shot(`${who}_1440_planner_qty_breakdown`)
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  const stillOpen = await page.locator('.dp-sheet').count()
  await closeSheets(page)
  await s.fill('')
  return { before, after, sub, sheetOpenAfterEscape: stillOpen }
})

// ── Critical & watch: filters, Add to PO, Export ──
await step('critical controls', async () => {
  await tab('Critical & watch')
  const out = {}
  for (const b of ['Watch', 'Expedite', 'Critical']) { const btn = panel().locator('button', { hasText: new RegExp(`^${b}\\s*\\d`) }).first(); if (await btn.count()) { await btn.click(); await page.waitForTimeout(500); out[b] = (await panel().locator('section').first().innerText()).replace(/\s+/g, ' ').slice(0, 160) } }
  const dl = await download(page, () => panel().locator('button', { hasText: /^Export$/ }).first().click()); out.cols = keepCsv('critical_export', dl).cols
  for (const s of ['Search investigate list', 'Search fallen stars', 'Search stock-out list', 'Search order-by list']) { const box = panel().getByRole('searchbox', { name: s }); if (await box.count()) { await box.fill('socks'); await page.waitForTimeout(400); out[s] = await box.locator('xpath=..').innerText(); await box.fill('') } }
  const wk = panel().locator('[aria-label="Order-by week"] button, [aria-label^="Order-by calendar"] button').nth(2); if (await wk.count()) { await wk.click(); await page.waitForTimeout(500) }
  R.info.critical = await harvestInfo(page, '.dp-panel:visible')
  await shot(`${who}_1440_critical`, true)
  R.layout.critical = await page.evaluate(layoutChecks)
  return out
})
await step('critical has no header Export (card Export only)', async () => { const n = await page.locator('.dp-srcseg').locator('xpath=..').locator('button.dp-btn', { hasText: /^Export$/ }).count(); if (n) throw new Error('header Export still shown on Critical'); return 'none' })
await step('supply exports', async () => {
  await tab('Supply vs demand')
  const a = keepCsv('supply_export', await download(page, () => panel().getByRole('button', { name: 'Export supply-limited list' }).click()))
  const b = keepCsv('demand_export', await download(page, () => panel().getByRole('button', { name: 'Export demand-limited list' }).click()))
  R.layout.supply = await page.evaluate(layoutChecks); await shot(`${who}_1440_supply`)
  return { a: a.cols, b: b.cols }
})
await step('trends', async () => {
  await tab('Trends & seasonality')
  const out = {}
  for (const v of ['Product', 'SKU', 'Category']) { await panel().locator('button', { hasText: new RegExp(`^${v}$`) }).first().click(); await page.waitForTimeout(700); out[v] = (await panel().locator('table').last().innerText().catch(() => '')).slice(0, 120) }
  for (const v of ['Growing', 'Falling', 'Biggest']) { const b = panel().locator('button', { hasText: new RegExp(`^${v}$`) }).first(); if (await b.count()) { await b.click(); await page.waitForTimeout(500) } }
  const s = panel().getByRole('searchbox', { name: 'Search trends table' }); await s.fill('knee'); await page.waitForTimeout(500); out.search = await s.locator('xpath=..').innerText(); await s.fill('')
  out.cols = keepCsv('trends_export', await download(page, () => panel().locator('button', { hasText: /^Export$/ }).first().click())).cols
  R.layout.trends = await page.evaluate(layoutChecks); await shot(`${who}_1440_trends`, true)
  return out
})
await step('variants', async () => {
  await tab('Variant balance')
  const s = panel().getByRole('searchbox', { name: 'Search products' }); await s.fill('Active Knee Cap'); await page.waitForTimeout(600)
  await panel().locator('tbody tr, [role=row]').filter({ hasText: 'Active Knee Cap Support' }).first().click(); await page.waitForTimeout(1200)
  await shot(`${who}_1440_variants_knee_sheet`)
  R.info.variantSheet = await harvestInfo(page, '[role=dialog], .dp-vsheet, .dp-pnl')
  const out = {}
  const pl = page.getByRole('button', { name: 'Export price list' }).first(); if (await pl.count()) out.priceList = keepCsv('variant_price_list', await download(page, () => pl.click())).cols
  const rs = page.getByRole('button', { name: /^Reset/ }).first(); if (await rs.count()) await rs.click()
  const ap = page.getByRole('button', { name: 'Add PO for fast variants' }).first(); if (await ap.count()) { await ap.click(); await page.waitForTimeout(400); out.addPo = true }
  const x = page.getByRole('button', { name: 'Close' }).first(); if (await x.count()) await x.click()
  await s.fill('')
  out.tabExport = keepCsv('variants_export', await download(page, () => panel().locator('button', { hasText: /^Export$/ }).first().click())).cols
  R.layout.variants = await page.evaluate(layoutChecks)
  return out
})
await step('slow & dead', async () => {
  await tab('Slow & dead stock')
  const out = {}
  for (const v of ['Slow', 'Dead', 'All']) { await panel().locator('button', { hasText: new RegExp(`^${v}$`) }).first().click(); await page.waitForTimeout(500); out[v] = await panel().locator('.dp-card').nth(1).innerText().then(t => t.slice(0, 100)).catch(() => '') }
  await panel().getByRole('button', { name: /^Toggle variants of/ }).first().click(); await page.waitForTimeout(500)
  const s = panel().getByRole('searchbox', { name: 'Search products' }); await s.fill('knee'); await page.waitForTimeout(500); out.search = await s.locator('xpath=..').innerText(); await s.fill('')
  out.cols = keepCsv('slowdead_export', await download(page, () => panel().locator('button', { hasText: /^Export$/ }).first().click())).cols
  R.layout.slowdead = await page.evaluate(layoutChecks); await shot(`${who}_1440_slowdead`)
  return out
})
await step('marketing', async () => {
  await tab('Marketing plan')
  const out = {}
  for (const v of ["Don't push", 'All', 'Suggested to push']) { const b = panel().locator('button', { hasText: new RegExp(`^${v.replace("'", ".")}`) }).first(); if (await b.count()) { await b.click(); await page.waitForTimeout(500) } }
  const s = panel().getByRole('searchbox', { name: 'Search products' }); await s.fill('Anti-Slip'); await page.waitForTimeout(500)
  const exp = panel().getByRole('button', { name: /^Expand Anti-Slip/ }).first(); if (await exp.count()) { await exp.click(); await page.waitForTimeout(500) }
  out.pushBtns = await panel().getByRole('button', { name: /^(Push|No push)$/ }).count()
  if (out.pushBtns) { await panel().getByRole('button', { name: /^Push$/ }).first().click(); await page.waitForTimeout(700); out.afterPush = (await panel().locator('.dp-kpi .v').allInnerTexts()).join(' | ') }
  await shot(`${who}_1440_marketing_antislip`)
  await s.fill('')
  const ex = keepCsv('marketing_export', await download(page, () => panel().locator('button', { hasText: /^(Export|Export CSV)$/ }).first().click()))
  out.cols = ex.cols
  const up = panel().locator('input[type=file]')
  if (await up.count()) {
    const f = resolve(OUT, `r29_${who}_marketing_roundtrip.csv`); writeFileSync(f, ex.rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\n'))
    await up.first().setInputFiles(f); await page.waitForTimeout(1500)
    out.uploadReport = (await panel().innerText()).match(/(\d[\d,]* rows?[^\n]{0,120})/)?.[1] || null
    await shot(`${who}_1440_marketing_after_upload`)
  }
  R.layout.marketing = await page.evaluate(layoutChecks)
  return out
})
await step('header export on each tab', async () => {
  const out = {}
  for (const t of ['Summary', 'Order planner', 'Critical & watch', 'Supply vs demand', 'Trends & seasonality', 'Variant balance', 'Slow & dead stock', 'Marketing plan']) {
    await tab(t)
    const b = page.locator('.dp-srcseg').locator('xpath=..').locator('button.dp-btn', { hasText: /^Export$/ }).first()
    if (!(await b.count())) { out[t] = 'no header Export'; continue }
    try { const dl = await download(page, () => b.click(), 8000); const c = csvInfo(dl); out[t] = { name: c.name, n: c.n, cols: c.cols.join(';').slice(0, 200), costCols: c.costCols } } catch (e) { out[t] = 'no download: ' + String(e.message).slice(0, 60) }
  }
  return out
})
R.errors = errors
R.truthTotal = T.totalUnits
writeFileSync(resolve(OUT, `walk-laptop-${who}.json`), JSON.stringify(R, null, 1))
console.log('done', who, 'steps', R.steps.length, 'failed', R.steps.filter(s => !s.ok).length, 'errors', errors.length)
await browser.close()
