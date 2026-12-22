import { chromium } from 'playwright'
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } })
await p.goto('file:///C:/Users/SurajSingh/OneDrive%20-%20Arcatron%20Mobility%20Pvt%20Ltd/Desktop/mis02/navigator_handoff/laptop_polish/laptop_polish_mockup.html')
const out = 'C:/wt-revamp-baseline/laptop/crops/'
const frames = await p.$$('.frame')
console.log(frames.length)
const names = ['G','F','A','B','C','D','E','I','J']
for (let i = 0; i < frames.length; i++) { await frames[i].screenshot({ path: out + `sr_${names[i]}_mock.png` }); console.log(names[i], JSON.stringify(await frames[i].boundingBox())) }
await b.close()
