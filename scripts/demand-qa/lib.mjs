// Demand planning browser QA helpers (local only, no credentials, no BigQuery, no Supabase).
// Dev server: VITE_FEEDBACK_LOCAL=1 VITE_SUPABASE_URL=https://placeholder.invalid VITE_SUPABASE_ANON_KEY=x
//   npx vite --config <copy of vite.config.js without server.proxy> --port 5231
// /api/demand-plan is answered in the browser test by the REAL api/demand-plan.js trimming (src/demand/access.js trimSummary /
// trimHistory) over the cached payload committed in api/data/demand/*.json.gz. Every other /api call gets 503 (offline).
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'fs'
import { gunzipSync } from 'zlib'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { demandAccess, trimSummary, trimHistory } from '../../src/demand/access.js'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const BASE = process.env.DEMAND_BASE_URL || 'http://127.0.0.1:5231'
const DIR = resolve(root, 'api/data/demand')
const gz = rel => { const f = resolve(DIR, rel); return existsSync(f) ? JSON.parse(gunzipSync(readFileSync(f)).toString('utf8')) : null }
export const rawSummary = gz('summary.json.gz')

// who: 'admin' | 'buyer' (member with inventory + inventory:demand only, no P&L / cost keys)
export const WHO = {
  admin: { q: 'as=admin', acc: demandAccess({ isAdmin: true, tabs: [] }) },
  buyer: { q: 'as=asha&tabs=inventory,inventory:demand', acc: demandAccess({ isAdmin: false, tabs: ['inventory', 'inventory:demand'] }) },
}

export async function open(who, vp) {
  const browser = await chromium.launch()
  const phone = vp.width < 700
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1, acceptDownloads: true })
  const acc = WHO[who].acc
  const sumBody = JSON.stringify(trimSummary(rawSummary, acc))
  await ctx.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.hostname.endsWith('placeholder.invalid')) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
    if (url.pathname === '/api/demand-plan') {
      const part = url.searchParams.get('part') || 'summary'
      if (part === 'summary') return route.fulfill({ status: 200, contentType: 'application/json', body: sumBody })
      const h = gz(`history/${url.searchParams.get('product')}.json.gz`)
      if (!h) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"No history for this product"}' })
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(trimHistory(h, acc)) })
    }
    if ((url.pathname.startsWith('/api/') && !/\.(js|jsx|mjs)$/.test(url.pathname)) || (url.origin === BASE && url.pathname.endsWith('.json') && !url.pathname.startsWith('/src/') && !url.pathname.startsWith('/node_modules/'))) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' })
    return route.continue()
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error') { const t = m.text(); if (!/503|Failed to load resource|offline|placeholder\.invalid|ERR_NAME|net::/i.test(t)) errors.push(`console: ${t.slice(0, 300)}`) } })
  return { browser, ctx, page, errors, phone }
}

export async function gotoDemand(page, who) {
  await page.goto(`${BASE}/inventory/demand?${WHO[who].q}`, { waitUntil: 'domcontentloaded' })
  await page.locator('.dp .dp-tab').first().waitFor({ timeout: 90000 })
  await page.waitForFunction(() => !!document.querySelector('.dp-panel'), null, { timeout: 90000 })
  await page.waitForTimeout(1200)
}

// Layout checks: page-level horizontal scroll, elements pushed past the right edge (not inside a scroller), text clipped by its own box, overlaps of sibling text.
export function layoutChecks() {
  const vw = window.innerWidth
  const root = document.querySelector('.dp') || document.body
  const docOverflow = document.documentElement.scrollWidth > vw + 1
  const inScroller = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return true } return false }
  const offRight = [], clippedText = []
  for (const el of root.querySelectorAll('*')) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none') continue
    if (r.right > vw + 1 && !inScroller(el)) offRight.push(`${el.tagName}.${el.className && el.className.baseVal === undefined ? String(el.className).slice(0, 30) : ''} "${(el.innerText || '').slice(0, 40)}" r=${Math.round(r.right)}`)
    const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
    if (hasText && cs.overflow !== 'visible' && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2 && cs.whiteSpace !== 'normal' && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA' && el.tagName !== 'SELECT') clippedText.push(`${el.tagName} "${el.textContent.trim().slice(0, 50)}" ${el.scrollWidth}>${el.clientWidth}`)
  }
  return { docOverflow, scrollW: document.documentElement.scrollWidth, vw, offRight: offRight.slice(0, 10), offRightN: offRight.length, clippedText: clippedText.slice(0, 10), clippedTextN: clippedText.length }
}

// Every ⓘ in scope: hover/click it and read the tooltip. Returns [{ label, text }].
export async function harvestInfo(page, scopeSel = '.dp') {
  const out = []
  const btns = page.locator(`${scopeSel} button.dp-info:visible`)
  const n = Math.min(await btns.count(), 60)
  for (let i = 0; i < n; i++) {
    const b = btns.nth(i)
    let label = null
    try {
      label = await b.getAttribute('aria-label', { timeout: 1500 })
      await b.scrollIntoViewIfNeeded({ timeout: 2000 })
      await b.hover({ timeout: 2000 })
      const tip = page.locator('.dp-tip').last()
      await tip.waitFor({ timeout: 1500 })
      const text = (await tip.innerText()).trim()
      const box = await tip.boundingBox()
      const vw = page.viewportSize().width
      out.push({ label, text, offscreen: !!box && (box.x < 0 || box.x + box.width > vw + 1) })
      await page.mouse.move(0, 0)
    } catch (e) { out.push({ label, text: null, err: String(e.message).slice(0, 80) }) }
  }
  return out
}

// Click something that downloads; returns { name, text } of the file.
export async function download(page, clickFn, timeout = 15000) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout }), clickFn()])
  const p = await dl.path()
  return { name: dl.suggestedFilename(), text: p ? readFileSync(p, 'utf8') : '' }
}

export function csvParse(text) {
  const rows = []; let row = [], cell = '', q = false
  const t = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.length > 1 || r[0] !== '')
}
export const COSTY = /cost|margin|cm1|cm2|cogs|s&d|unit ?price|landed|₹ ?at cost/i

// Close any open demand Sheet / pop-over (click its backdrop).
export async function closeSheets(page) { for (let i = 0; i < 3; i++) { const bg = page.locator('.dp-sheet-bg'); if (!(await bg.count())) return; await bg.last().click({ position: { x: 5, y: 5 }, force: true }).catch(() => {}); await page.waitForTimeout(250) } }
// Text of the table row that holds a product link with this exact name (climbs to the first ancestor at least minW wide).
export function rowTextOf(name, minW = 700) {
  const links = [...document.querySelectorAll('.dp-panel .dp-link')].filter(a => a.offsetParent && a.textContent.trim() === name)
  return links.map(a => { let el = a; while (el.parentElement && el.getBoundingClientRect().width < minW) el = el.parentElement; return el.innerText.replace(/\s+/g, ' ').slice(0, 400) })
}
