import { chromium } from 'playwright'
const [,, file, out, w = '640'] = process.argv
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: +w + 24, height: 600 } })
await p.goto('file:///' + file.replace(/\\/g, '/')); await p.screenshot({ path: out, fullPage: true }); await b.close()
