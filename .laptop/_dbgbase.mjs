import { chromium } from 'playwright'
const b = await chromium.launch(); const p = await b.newPage({viewport:{width:390,height:844}})
p.on('pageerror',e=>console.log('PE',String(e.message).slice(0,300))); p.on('console',m=>{if(m.type()==='error')console.log('CE',m.text().slice(0,200))}); p.on('requestfailed',r=>console.log('RF',r.url().slice(0,120)))
await p.goto('http://127.0.0.1:'+process.argv[2]+'/sales/all?as=admin'); await p.waitForTimeout(8000); await b.close()
