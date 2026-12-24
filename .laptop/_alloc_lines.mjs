import fs from 'node:fs'
import * as R from '../src/allocation/allocInsightRules.js'
const j = f => JSON.parse(fs.readFileSync('public/alloc/' + f, 'utf8'))
const ov = j('overview.json'), meta = j('meta.json'), ps = j('pincodes_summary.json'), st = j('standards.json')
const rf = j('rules_fwd.json')
const show = (n, l) => console.log(n, l.length, l.map(x => x.id).join(','))
show('overview', R.overviewLines(ov, meta))
show('pincodes', R.pincodeLines(ps))
show('standards', R.standardsLines(st, ov))
const accs = fs.readdirSync('public/alloc/accounts')
let odd = 0
for (const a of accs) { try { const acc = JSON.parse(fs.readFileSync('public/alloc/accounts/' + a, 'utf8')); const l = R.accountLines(acc, ov, rf?.rules || acc.rules); if (l.length % 2) odd++; if (accs.indexOf(a) < 4) show('acct ' + a, l) } catch (e) { console.log(a, e.message) } }
console.log('accounts', accs.length, 'odd', odd)
