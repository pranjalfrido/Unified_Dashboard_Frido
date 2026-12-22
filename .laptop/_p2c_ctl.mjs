// P2-C control test with a reload per control (state is never lost). node _p2c_ctl.mjs route [vp] [skipRegex]
import { chromium, openPage, pause, VPS } from './_t2lib.mjs'
const [route, vpk = 's1366', skipArg] = process.argv.slice(2)
const b = await chromium.launch()
const { ctx, page } = await openPage(b, route, VPS[vpk])
const sigF = () => page.evaluate(() => { const m = [...document.querySelectorAll('main,.app-main,.page-scroll')][0] || document.body; const t = m.innerText.replace(/\s+/g, ' '); let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return t.length + ':' + h + ':' + document.querySelectorAll('svg path').length })
const settle = async () => { for (let i = 0; i < 12; i++) { await pause(900); const busy = await page.evaluate(() => /Loading/.test(document.body.innerText.slice(0, 800))); if (!busy && i > 1) break } }
const tag = () => page.evaluate(() => {
  const els = [...document.querySelectorAll('button,[role=tab],[role=radio],select,input[type=checkbox],input[type=radio]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left > 250 && r.top > 60 && r.top < 6000 })
  return els.map((e, i) => (e.setAttribute('data-p2c', i), { i, tag: e.tagName, t: (e.innerText || e.getAttribute('aria-label') || e.title || '').trim().replace(/\s+/g, ' ').slice(0, 40) }))
})
const skip = new RegExp('Export|Feedback|Filters|Admin|NavAI|Logout|Sign out|Download|Excel|CSV|' + (skipArg || '^$'), 'i')
const URL0 = `http://127.0.0.1:5240/${route}?as=admin`
const list0 = await tag(); const seen = new Set(); const res = []
const base = await sigF()
for (const c0 of list0) {
  const key = c0.tag + '|' + c0.t; if (seen.has(key) || skip.test(c0.t)) continue; seen.add(key)
  try {
    await page.goto(URL0, { waitUntil: 'domcontentloaded' }); await settle()
    const cur = await tag(); const c = cur.find(x => x.tag === c0.tag && x.t === c0.t); if (!c) { res.push(`GONE    ${c0.tag} "${c0.t}"`); continue }
    const s0 = await sigF(); const loc = page.locator(`[data-p2c="${c.i}"]`).first()
    if (c.tag === 'SELECT') { const opts = await loc.evaluate(e => [...e.options].map(o => o.value)); const cv = await loc.inputValue(); const nv = opts.find(v => v !== cv); if (nv == null) { res.push(`same    SELECT "${c.t}" (1 option)`); continue } await loc.selectOption(nv) } else await loc.click({ timeout: 2500 })
    await pause(1100); await settle(); const s1 = await sigF()
    res.push(`${s0 !== s1 ? 'CHANGED' : 'same   '} ${c.tag} "${c.t}"`)
  } catch (e) { res.push(`ERR     ${c0.tag} "${c0.t}" ${e.message.split('\n')[0].slice(0, 60)}`) }
}
console.log(route, vpk, 'controls', list0.length, '\n' + res.join('\n'), '\npageerrors', page.errs)
await b.close()
