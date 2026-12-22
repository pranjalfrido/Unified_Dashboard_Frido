import fs from 'fs'
import { unitsAsOrders } from '../src/unitsAsOrders.js'
for (const f of ['public/pnl-data.json','public/sales-data.json']) {
  if (!fs.existsSync(f)) { console.log(f,'missing'); continue }
  const d = JSON.parse(fs.readFileSync(f,'utf8')); const u = unitsAsOrders(d)
  console.log(f, 'range', d.mtdStart||d.start, d.mtdEnd||d.end, 'nOrders old', d.nOrders, 'new', u.nOrders, 'prevOrders', d.prevOrders, 'u.prevOrders', u.prevOrders, 'basisChanged', u.ordersBasisChanged)
  for (const ch of ['Amazon','Blinkit','Zepto','Instamart']) console.log('  ', ch, 'old', d.chMap?.[ch]?.orders, 'new', u.chMap?.[ch]?.orders, 'units', d.chMap?.[ch]?.qty)
  const sum=(o)=>Object.values(o.chMap).reduce((s,x)=>s+(x.orders||0),0)
  console.log('  sum chMap orders old', sum(d),'new',sum(u), ' delta', u.nOrders-d.nOrders)
  console.log('  spend? ads' , d.ads?.totalSpend, 'prev chMap orders sum', d.prevChMap? Object.values(d.prevChMap).reduce((s,x)=>s+(x.orders||0),0):null)
}
