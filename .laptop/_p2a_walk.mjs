// P2-A walk: node .laptop/_p2a_walk.mjs <outdir> <vp: s15|s1366> route[,route...]  -> per route: every tab/sub-tab text, console, api calls, bad-text scan
import fs from 'node:fs'
import { chromium, openPage, pause, VPS } from './_t2lib.mjs'
const [out, vpk, routes] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const BAD = /\b(NaN|undefined|Infinity|null)\b|\[object|-\s?₹\s?\d|₹-|\bNaN%|-0\.0%|—\s*%/
const b = await chromium.launch()
for (const route of routes.split(',')) {
  if (fs.existsSync(`${out}/${route.replace(/\//g, '_')}.${vpk}.json`)) continue
  const t0 = Date.now()
  const calls = [], cons = [], fails = []
  const hook = page => {
  page.on('request', r => { if (/\/api\/|\.json/.test(r.url()) && !/supabase/.test(r.url())) calls.push(r.method() + ' ' + r.url().replace(/^http:\/\/127.0.0.1:\d+/, '') + ' ' + (r.postData() || '').slice(0, 150)) })
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) cons.push(m.type() + ': ' + m.text().slice(0, 200)) })
  page.on('response', r => { if (r.status() >= 400 && !/supabase/.test(r.url())) fails.push(r.status() + ' ' + r.url().slice(0, 100)) })
  }
  const { ctx, page } = await openPage(b, route, VPS[vpk], { hook })
  const load = Date.now() - t0
  const snap = async (label) => {
    await pause(2500)
    const t = await page.evaluate(() => document.body.innerText)
    const bad = t.split('\n').filter(l => BAD.test(l)).slice(0, 12)
    return { label, len: t.length, bad, text: t }
  }
  const views = [await snap('default')]
  const tabs = await page.evaluate(() => [...document.querySelectorAll('[role=tab],button.stab')].filter(e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().left > 250).map(e => e.textContent.trim()))
  const seen = new Set()
  for (const tb of [...new Set(tabs)]) {
    if (seen.has(tb)) continue; seen.add(tb)
    try { await page.locator('[role=tab],button.stab').filter({ hasText: new RegExp('^' + tb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).first().click({ timeout: 5000 }); views.push(await snap('tab:' + tb)) } catch (e) { views.push({ label: 'tab:' + tb, err: e.message.slice(0, 80) }) }
  }
  const name = route.replace(/\//g, '_')
  fs.writeFileSync(`${out}/${name}.${vpk}.json`, JSON.stringify({ route, load, tabs, calls, cons: [...new Set(cons)], fails, errs: page.errs, views }, null, 1))
  console.log(route, 'load', load, 'tabs', tabs.length, 'calls', calls.length, 'dups', calls.length - new Set(calls).size, 'cons', new Set(cons).size, 'fails', fails.length, 'errs', page.errs.length, 'bad', views.reduce((a, v) => a + (v.bad?.length || 0), 0))
  await ctx.close()
}
await b.close()
