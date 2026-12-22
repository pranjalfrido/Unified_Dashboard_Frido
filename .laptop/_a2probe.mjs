import { chromium } from 'playwright'
const routes = ['overview','sales/all','pnl/all','ads','inventory/inventory_health','inventory/sales_allocation','inventory/inward','logistics/performance_analytics','logistics/cost_analytics','customer','customer-support','logistics/courier_allocation','pnl/product-cost/overall']
const b = await chromium.launch(); const ctx = await b.newContext({viewport:{width:1366,height:768}})
await ctx.route(/supabase\.co/, r=>r.abort())
await ctx.addInitScript(()=>{localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1','1');localStorage.setItem('nav.sidebar',JSON.stringify({w:240,collapsed:false}))})
for (const r of routes) {
  const p = await ctx.newPage(); await p.goto('http://127.0.0.1:5240/'+r+'?as=admin'); await p.waitForTimeout(14000)
  const res = await p.evaluate(()=>{ const out={}; const seen=new Set()
    for (const el of document.body.querySelectorAll('*')) { if (el.children.length) continue; const t=(el.textContent||'').trim(); if(!/^[₹]?\d[\d,.]*\s?(Cr|L|K|%|x|d|mo|h|m|pt|min|hrs?)?$/.test(t)) continue
      const cs=getComputedStyle(el), fs=parseFloat(cs.fontSize); if (fs<17) continue
      const k=fs+'|'+cs.fontWeight+'|'+cs.color+'|'+(el.className||el.parentElement.className||'').toString().slice(0,40); (out[k]=out[k]||[]).push(t)}
    return out})
  console.log(r, JSON.stringify(Object.fromEntries(Object.entries(res).map(([k,v])=>[k,v.slice(0,3).join(' / ')+' ('+v.length+')']))))
  await p.close() }
await b.close()
