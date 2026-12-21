// Run: node scripts/security/enforce-impact.mjs [--md]
// What PERMISSION_ENFORCE=enforce would block, per role. Pure logic over api/_permissionMap.js (the same requirementFor /
// isAllowed the middleware uses): no network, no Supabase. Two outputs:
//   1. for every role set, every public data file / api route it is BLOCKED from;
//   2. for every page, the files / routes its screen actually loads (listed by hand below from src/) against the roles that
//      are meant to open that page: anything blocked there is a risk (a legitimately used resource that enforce would break).
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { API_RULES, requirementFor, isAllowed, FILE_RULES } from '../../api/_permissionMap.js'

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const walk = (dir, base = '') => readdirSync(join(dir, base)).flatMap(n => { const p = join(dir, base, n); const rel = base ? base + '/' + n : n; return statSync(p).isDirectory() ? walk(dir, rel) : [rel] })
const PUBLIC_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'ico', 'woff', 'woff2', 'ttf', 'otf', 'css', 'map'])
const OPEN = new Set(['manifest.webmanifest', 'sw.js', 'xlsx-worker.js', 'offline.html', 'robots.txt', 'index.html'])
let files = walk(join(ROOT, 'public')).filter(f => !OPEN.has(f) && !PUBLIC_EXT.has(f.split('.').pop().toLowerCase()))
// alloc/pin/*.json (406 shards) and alloc/accounts/*.json behave as one: show one sample each
const seen = new Set(); files = files.filter(f => { const g = f.startsWith('alloc/pin/') ? 'alloc/pin' : f.startsWith('alloc/accounts/') ? 'alloc/accounts' : f; if (g !== f) { if (seen.has(g)) return false; seen.add(g) } return true })
// the ad-free copies are written by the hourly job after release (not in the repo yet): include them
for (const n of ['sales-data-noads.json', 'sales-data-lastmonth-noads.json']) if (!files.includes(n)) files.push(n)
const FILES = files.map(f => '/' + f).sort()

const routeNames = new Set(readdirSync(join(ROOT, 'api')).filter(n => n.endsWith('.js') && !n.startsWith('_')).map(n => n.slice(0, -3)))
const ROUTES = [...routeNames].sort().map(n => ({ path: '/api/' + n, method: 'POST', body: null, label: '/api/' + n }))
// body-decided variants
const VARIANTS = [
  ['/api/bq', { phase: 'fast' }], ['/api/bq', { phase: 'sales_detail' }], ['/api/bq', { phase: 'ads_detail' }], ['/api/bq', { phase: 'pnl_margin' }], ['/api/bq', { phase: 'pnl_detail' }], ['/api/bq', { adsMonthly: true }], ['/api/bq', {}],
  ['/api/inventory', { mode: 'history' }], ['/api/logistics-cost', { action: 'fileClaim' }],
  ['/api/product-cost', { source: 'domestic' }], ['/api/product-cost', { source: 'packaging' }], ['/api/product-cost', { source: 'overall' }], ['/api/product-cost', { source: 'domestic', action: 'gaps' }],
].map(([path, body]) => ({ path, method: 'POST', body, label: path + '#' + (body.phase || body.mode || body.action || body.source || (body.adsMonthly ? 'adsMonthly' : 'nophase')) + (body.action && body.source ? ':' + body.action : '') }))
const RES = [...FILES.map(path => ({ path, method: 'GET', body: null, label: path })), ...ROUTES, ...VARIANTS]

const ROLES = {
  'admin': { admin: true, tabs: [] },
  'no permissions at all': { tabs: [] },
  'ask only (NavAI)': { tabs: ['ask'] },
  'overview only': { tabs: ['overview'] },
  'overview + overview:ads': { tabs: ['overview', 'overview:ads'] },
  'overview + overview:customers': { tabs: ['overview', 'overview:customers'] },
  'overview + overview:inventory': { tabs: ['overview', 'overview:inventory'] },
  'overview + overview:sales + overview:logistics': { tabs: ['overview', 'overview:sales', 'overview:logistics'] },
  'overview + sales:all': { tabs: ['overview', 'sales:all'] },
  'overview + ads:all': { tabs: ['overview', 'ads:all'] },
  'overview + pnl:all (channel P&L)': { tabs: ['overview', 'pnl:all'] },
  'overview + logistics': { tabs: ['overview', 'logistics'] },
  'overview + inventory': { tabs: ['overview', 'inventory'] },
  'overview + customer': { tabs: ['overview', 'customer'] },
  'no overview: sales:all': { tabs: ['sales:all'] },
  'no overview: ads:all': { tabs: ['ads:all'] },
  'pnl:all only': { tabs: ['pnl:all'] },
  'pnl:product-cost:domestic only': { tabs: ['pnl:product-cost:domestic'] },
  'pnl:product-cost:packaging only': { tabs: ['pnl:product-cost:packaging'] },
  'pnl:product-cost:review only': { tabs: ['pnl:product-cost:review'] },
  'pnl:all + pnl:product-cost:overall': { tabs: ['pnl:all', 'pnl:product-cost:overall'] },
  'logistics only': { tabs: ['logistics'] },
  'logistics:cost:b2c only': { tabs: ['logistics:cost:b2c'] },
  'inventory only': { tabs: ['inventory'] },
  'inventory:sales only': { tabs: ['inventory:sales'] },
  'inventory:detail only': { tabs: ['inventory:detail'] },
  'inventory:inward only': { tabs: ['inventory:inward'] },
  'inventory:cost only': { tabs: ['inventory:cost'] },
  'customer only': { tabs: ['customer'] },
  'customer:support only': { tabs: ['customer:support'] },
  'customer:agent-activity only': { tabs: ['customer:agent-activity'] },
  'documents:cn-manage only': { tabs: ['documents:cn-manage'] },
}
const allowed = (role, r) => { const need = requirementFor(r.path, r.method, r.body); return isAllowed(need.specs, role) }

// Collapse a family (alloc/*, inv-data*, logistics-data*, pnl-data*) into one entry when every member is blocked.
const FAMILY = [[/^\/alloc\//, '/alloc/*.json'], [/^\/inv-data/, '/inv-data*.json'], [/^\/logistics-data/, '/logistics-data*.json'], [/^\/pnl-data/, '/pnl-data*.json']]
function collapse(blocked, ok) {
  const out = []; const done = new Set()
  for (const l of blocked) { const fam = FAMILY.find(([re]) => re.test(l)); if (!fam) { out.push(l); continue } if (ok.some(o => fam[0].test(o))) { out.push(l); continue } if (!done.has(fam[1])) { done.add(fam[1]); out.push(fam[1]) } }
  return out
}
// ---- 1. blocked table
const out = []
out.push('## 1. Blocked (403) under enforce, per role. Everything not listed is allowed.\n')
for (const [name, role] of Object.entries(ROLES)) {
  if (role.admin) { out.push(`- **${name}**: nothing blocked (admins pass the gate).`); continue }
  const blocked = collapse(RES.filter(r => !allowed(role, r)).map(r => r.label), RES.filter(r => allowed(role, r)).map(r => r.label))
  const f = blocked.filter(l => !l.startsWith('/api/')), a = blocked.filter(l => l.startsWith('/api/'))
  out.push(`- **${name}**: ${blocked.length} of ${RES.length} blocked.`)
  out.push(`  - files (${f.length}): ${f.join(', ') || 'none'}`)
  out.push(`  - routes (${a.length}): ${a.join(', ') || 'none'}`)
}

// ---- 2. what each page loads (from src/) vs who is meant to open it
const FREE = ['/api/alerts', '/api/feedback', '/api/presence', '/api/pulse', '/api/push', '/api/auth-admin']
const SALES_FILES = ['/india-states.json', '/return-analysis-data.json']
const PAGES = [
  // [page, roles meant to open it (ROLES keys), resources that page loads]
  ['Overview (Sales + Logistics sections)', ['overview only', 'overview + sales:all', 'overview + ads:all', 'overview + overview:ads', 'overview + overview:customers', 'overview + overview:inventory', 'overview + pnl:all (channel P&L)', 'overview + logistics', 'overview + inventory', 'overview + customer'],
    ['/sales-data-noads.json', '/sales-data-lastmonth-noads.json', '/api/bq#fast', '/api/bq#sales_detail', '/logistics-data.json', '/api/logistics', '/api/return-analysis', ...SALES_FILES, ...FREE]],
  ['Overview Ad spend section (overview:ads)', ['overview + overview:ads'], ['/sales-data.json', '/sales-data-lastmonth.json', '/ads-data.json', '/api/bq#fast']],
  ['Overview Customers section (overview:customers)', ['overview + overview:customers'], ['/customer-data.json', '/api/customer']],
  ['Overview Inventory snapshot (overview:inventory or any Inventory page)', ['overview + overview:inventory', 'overview + inventory'], ['/inv-data-7d.json', '/sales-alloc-data.json']],
  ['Sales (sales:all, no ad rights)', ['no overview: sales:all', 'overview + sales:all'], ['/sales-data-noads.json', '/sales-data-lastmonth-noads.json', '/api/bq#fast', '/api/bq#sales_detail', '/api/cat-daily', '/api/return-analysis', ...SALES_FILES, ...FREE]],
  ['Ads (ads:all)', ['no overview: ads:all', 'overview + ads:all'], ['/sales-data.json', '/sales-data-lastmonth.json', '/ads-data.json', '/api/bq#fast', '/api/bq#ads_detail', '/api/bq#pnl_margin', '/api/bq#adsMonthly', '/api/cogs-monthly', '/api/cat-daily', '/india-states.json', ...FREE]],
  ['Ads: break-even file (probe, falls back when missing)', ['no overview: ads:all'], ['/ads-be-data.json']],
  ['P&L channel (pnl:all)', ['pnl:all only', 'overview + pnl:all (channel P&L)'], ['/pnl-data.json', '/pnl-data-lastmonth.json', '/snd-rates.json', '/sales-data.json', '/api/bq#pnl_detail', '/api/bq#pnl_margin', '/api/cogs-monthly', '/api/cat-daily', '/ads-be-data.json', '/india-states.json', ...FREE]],
  ['P&L Product Cost (domestic)', ['pnl:product-cost:domestic only'], ['/api/product-cost#domestic', ...FREE]],
  ['P&L Product Cost (packaging)', ['pnl:product-cost:packaging only'], ['/api/product-cost#packaging', ...FREE]],
  ['P&L Product Cost (overall)', ['pnl:all + pnl:product-cost:overall'], ['/api/product-cost#overall']],
  ['Logistics > Performance', ['logistics only', 'overview + logistics'], ['/logistics-data.json', '/logistics-data-forward.json', '/logistics-data-forward-cod.json', '/logistics-data-forward-prepaid.json', '/logistics-data-reverse.json', '/logistics-data-reverse-cod.json', '/logistics-data-reverse-prepaid.json', '/logistics-data-cod.json', '/logistics-data-prepaid.json', '/api/logistics', '/api/returns', '/india-states.json', ...FREE]],
  ['Logistics > Cost / Courier allocation', ['logistics:cost:b2c only'], ['/logistics-cost-data.json', '/api/logistics-cost', '/api/courier-allocation', '/alloc/cost.json', '/alloc/pin/abc.json', '/india-states.json', ...FREE]],
  ['Inventory Health / Detail', ['inventory only', 'inventory:detail only'], ['/inv-data-7d.json', '/inv-data-15d.json', '/inv-data-30d.json', '/api/inventory', '/oos-data.json', '/api/inventory-oos', ...FREE]],
  ['Inventory > Sales & Allocation', ['inventory:sales only', 'inventory only'], ['/sales-alloc-data.json', '/api/sales-allocation', ...FREE]],
  ['Inventory > Inward', ['inventory:inward only'], ['/inward-data.json', '/api/inward', '/api/cogs-monthly', ...FREE]],
  ['Inventory > Cost detail', ['inventory:cost only'], ['/api/cogs-monthly', '/api/inventory', '/inv-data-7d.json', ...FREE]],
  ['Customer Intelligence', ['customer only', 'overview + customer'], ['/customer-data.json', '/api/customer', ...FREE]],
  ['Customer Support', ['customer:support only'], ['/api/customer-support', ...FREE]],
  ['Customer Agent Activity', ['customer:agent-activity only'], ['/api/agent-activity', ...FREE]],
  ['Documents (cogs / packaging / purchase parser)', ['documents:cn-manage only'], ['/api/cogs-context', '/api/packaging-products', '/purchase-parser-domestic.html', '/purchase-parser-import.html', '/purchase-parser-packaging.html']],
  ['Any signed-in person (bell, feedback, presence, NavAI)', Object.keys(ROLES).filter(r => r !== 'no permissions at all' && r !== 'admin'), ['/api/alerts', '/api/feedback', '/api/presence', '/api/push']],
]
const resByLabel = new Map(RES.map(r => [r.label, r]))
const resFor = l => resByLabel.get(l) || (() => { const [p, tag] = l.split('#'); const hit = RES.find(r => r.label === l) ; if (hit) return hit; const base = { path: p, method: p.startsWith('/api/') ? 'POST' : 'GET', body: null, label: l }; return base })()
out.push('\n## 2. Legitimately used resources that enforce would block (RISKS)\n')
let risks = 0
for (const [page, roles, loads] of PAGES) for (const rn of roles) {
  const role = ROLES[rn]; if (!role) throw new Error('unknown role ' + rn)
  const bad = loads.filter(l => { const r = resFor(l); return !allowed(role, r) })
  if (bad.length) { risks++; out.push(`- ${page} / role "${rn}": BLOCKED ${bad.join(', ')}`) }
}
if (!risks) out.push('- none')
console.log(out.join('\n'))
