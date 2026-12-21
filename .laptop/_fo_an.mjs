import fs from 'fs'
import { unitsAsOrders } from '../src/unitsAsOrders.js'
const dir = process.argv[2]
for (const f of fs.readdirSync(dir).filter(x => /_bq/.test(x))) {
  const { req, res } = JSON.parse(fs.readFileSync(`${dir}/${f}`)); let d; try { d = JSON.parse(res) } catch { continue }
  console.log(f, req?.slice(0,160), 'nOrders', d.nOrders, 'prevOrders', d.prevOrders, 'keys', Object.keys(d).length)
  if (d.chMap && d.nOrders) { const u = unitsAsOrders(d); console.log('   ->new nOrders', u.nOrders, 'delta', u.nOrders - d.nOrders)
    for (const ch of Object.keys(d.chMap)) { const o=d.chMap[ch].orders, n=u.chMap[ch].orders; if (o!==n) console.log('    ', ch, o, '->', n, 'units', d.chMap[ch].qty, 'prevOrders', d.chMap[ch].prevOrders, 'prevUnits', d.chMap[ch].prevUnits) }
    console.log('   prev period?', d.prevStart, d.prevEnd, d.prevRange) }
}
