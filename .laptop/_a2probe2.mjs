import { chromium } from 'playwright'
const routes = process.argv.slice(2)
const b = await chromium.launch(); const ctx = await b.newContext({viewport:{width:1366,height:768}})
await ctx.route(/supabase\.co/, r=>r.abort())
await ctx.addInitScript(()=>{localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1','1');localStorage.setItem('nav.sidebar',JSON.stringify({w:240,collapsed:false}))})
for (const r of routes) {
  const p = await ctx.newPage(); await p.goto('http://127.0.0.1:5240/'+r+'?as=admin'); await p.waitForTimeout(12000)
  const res = await p.evaluate(()=>{ const out=[]
    for (const el of document.body.querySelectorAll('*')) { if (el.children.length) continue; const t=(el.textContent||'').trim(); if(!/^[₹]?\d[\d,.]*\s?(Cr|L|K|%|x|d|mo|h|m|pt|min|hrs?)?$/.test(t)) continue
      const rc=el.getBoundingClientRect(); if(!rc.width||!rc.height||getComputedStyle(el).visibility==='hidden') continue
      const cs=getComputedStyle(el), fs=parseFloat(cs.fontSize); if (fs<17) continue
      if (cs.fontWeight!=='600'||cs.color!=='rgb(43, 52, 48)') { let a=el,path=[];for(let i=0;i<4&&a;i++){path.push((a.tagName+'.'+(a.className&&a.className.baseVal===undefined?a.className:'')).slice(0,45));a=a.parentElement}; out.push([t,fs,cs.fontWeight,cs.color,Math.round(rc.top),path.join(' < ')])}}
    return out})
  console.log('##',r); for (const x of res) console.log(JSON.stringify(x)); await p.close() }
await b.close()
