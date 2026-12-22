// P2-A control test: for a route, click every candidate control (buttons with short text inside page body, tabs) one at a time, report whether the page text changed. node _p2a_ctl.mjs route [vp]
import { chromium, openPage, pause, VPS } from './_t2lib.mjs'
const [route, vpk = 's1366'] = process.argv.slice(2)
const b = await chromium.launch()
const { ctx, page } = await openPage(b, route, VPS[vpk])
const sig = () => page.evaluate(() => { const m = [...document.querySelectorAll('main,.app-main,.page-scroll')][0] || document.body; return m.innerText.length + ':' + m.innerText.replace(/\s+/g, '').slice(0, 20000).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) })
const tag = () => page.evaluate(() => {
  const els = [...document.querySelectorAll('button,[role=tab],[role=radio],[role=button]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left > 250 && r.top > 60 && r.top < 2500 })
  return els.map((e, i) => (e.setAttribute('data-p2a', i), { i, t: (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40), role: e.getAttribute('role') || 'button' }))
})
const list0 = await tag(); const seen = new Set(); const res = []
const skip = /Export|Feedback|Filters|Admin|NavAI|Logout|Sign out|^Overall$|^D2C$|^EBO$|^Amazon$|^Flipkart$|^Blinkit$|^CRED$|^Firstcry$|^Instamart$|^Zepto$|^Myntra$|^International$|^Offline Sales$|^Open /i
for (const c0 of list0) {
  const key = c0.role + '|' + c0.t; if (!c0.t || seen.has(key) || skip.test(c0.t)) continue; seen.add(key)
  try {
    const cur = await tag(); const c = cur.find(x => x.t === c0.t && x.role === c0.role); if (!c) { res.push(`GONE    ${c0.role} "${c0.t}"`); continue }
    const s0 = await sig(); await page.locator(`[data-p2a="${c.i}"]`).first().click({ timeout: 2500 }); await pause(900); const s1 = await sig()
    res.push(`${s0 !== s1 ? 'CHANGED' : 'same   '} ${c.role} "${c.t}"`)
    await page.keyboard.press('Escape')
  } catch (e) { res.push(`ERR     ${c0.role} "${c0.t}" ${e.message.split('\n')[0].slice(0, 60)}`) }
}
console.log(route, '\n' + res.join('\n'), '\npageerrors', page.errs)
await b.close()
