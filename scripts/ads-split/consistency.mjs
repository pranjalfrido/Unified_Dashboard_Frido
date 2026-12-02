#!/usr/bin/env node
// Product-wise spend consistency on one /api/bq response (the "N" side of a parity.mjs file):
//  A. API tables (allSpendDetail + every spendDetailByPlatform): per category, the product rows'
//     spend == the category row's spend; the "not linked to a product" line is the same in both;
//     no product row is named after a category.
//  B. The Ads tab's cached path (src/App.jsx buildSpendDetailFromDaily, run verbatim on this
//     response's daily rows) gives the same spend per platform x category x product as the API.
//   node scripts/ads-split/consistency.mjs .parity-old/resp_<start>_<end>.json
import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const { N } = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const ads = N.ads
let ok = true
const say = (good, msg) => { console.log(`${good ? 'OK  ' : 'FAIL'} ${msg}`); ok = ok && good }
const UN = 'Unattributed'

// category names (anything appearing as a category in the API's own tables)
const catNames = new Set()
const details = { all: ads.allSpendDetail, ...ads.spendDetailByPlatform }
Object.values(details).forEach(d => (d.categoryRows || []).forEach(r => catNames.add(r.category)))

function checkDetail(label, d) {
  const cat = {}, prod = {}
  ;(d.categoryRows || []).forEach(r => { cat[r.category] = (cat[r.category] || 0) + (r.spend || 0) })
  ;(d.subCategoryRows || []).forEach(r => { const k = r.subCategory === UN ? UN : r.category; prod[k] = (prod[k] || 0) + (r.spend || 0) })
  const keys = [...new Set([...Object.keys(cat), ...Object.keys(prod)])]
  const bad = keys.filter(k => Math.abs((cat[k] || 0) - (prod[k] || 0)) > 1)
  say(!bad.length, `${label}: product rows vs category rows by category (${keys.length} categories)${bad.length ? ' — ' + bad.map(k => `${k}: cat ${Math.round(cat[k] || 0)} vs prod ${Math.round(prod[k] || 0)}`).join('; ') : ''}`)
  const named = (d.subCategoryRows || []).filter(r => r.spend > 0.5 && catNames.has(r.subCategory) && r.subCategory !== UN && r.subCategory !== 'Others')
  say(!named.length, `${label}: product rows named after a category: ${named.length}${named.length ? ' — ' + named.map(r => `${r.category}/${r.subCategory} ${Math.round(r.spend)}`).join('; ') : ''}`)
  const oth = (d.subCategoryRows || []).filter(r => r.category === 'Others' && r.subCategory !== UN && r.spend > 0.5)
  console.log(`     ${label}: Others product rows with spend: ${oth.length ? oth.map(r => `${r.subCategory} ${Math.round(r.spend)}`).join('; ') : 'none'}; Others category spend ${Math.round(cat.Others || 0)}; ${UN} ${Math.round(cat[UN] || 0)}`)
  return d
}
Object.entries(details).forEach(([k, d]) => checkDetail(`API ${k}`, d))

// B. cached path, verbatim from App.jsx
const app = readFileSync(join(ROOT, 'src', 'App.jsx'), 'utf8')
const a = app.indexOf('    const AD_PLATS = {'), b = app.indexOf('    const allSpendDetail = buildSpendDetailFromDaily(null)')
if (a < 0 || b < 0) throw new Error('App.jsx anchors not found')
const body = app.slice(a, b)
const chDaily = ads.channelDailyExcRev || {}
const build = new Function('slicedAdsDBC', 'slicedSalDBC', 'slicedChannelDailyExcRev', `${body}; return buildSpendDetailFromDaily`)(ads.adsDailyByCategory || [], ads.salesDailyByCategory || [], chDaily)
for (const plat of ['all', 'D2C', 'Meta', 'Google', 'Amazon', 'Flipkart', 'Myntra', 'Zepto', 'Instamart', 'Blinkit']) {
  const c = checkDetail(`cached ${plat}`, build(plat === 'all' ? null : plat))
  const api = details[plat]
  if (!api) continue
  const m = rows => { const o = {}; (rows || []).forEach(r => { if (r.spend > 0.5) { const k = `${r.category}||${r.subCategory}`; o[k] = (o[k] || 0) + r.spend } }); return o }
  const x = m(c.subCategoryRows), y = m(api.subCategoryRows)
  const keys = [...new Set([...Object.keys(x), ...Object.keys(y)])]
  // adsDailyByCategory rows are rounded to whole rupees per date x product, so allow 1 rupee per day
  const days = new Set((ads.adsDailyByCategory || []).map(r => r.date)).size
  const bad = keys.filter(k => Math.abs((x[k] || 0) - (y[k] || 0)) > Math.max(2, days))
  say(!bad.length, `cached vs API ${plat}: ${keys.length} category x product rows, ${bad.length} differ (tol ${Math.max(2, days)} rupees)${bad.length ? ' — ' + bad.slice(0, 6).map(k => `${k}: ${Math.round(x[k] || 0)} vs ${Math.round(y[k] || 0)}`).join('; ') : ''}`)
}
console.log(ok ? 'RESULT: CONSISTENT' : 'RESULT: FAILURES ABOVE')
