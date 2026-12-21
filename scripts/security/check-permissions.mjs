// Run: node scripts/security/check-permissions.mjs
// Security batch 2: page permissions in middleware.js. Mocked users (no real accounts, no network): for every route and
// protected file in api/_permissionMap.js, a person with a listed key, a person without, an admin, the NavAI secret.
process.env.SUPABASE_PROJECT_URL = 'https://test-project.supabase.co'
process.env.VITE_SUPABASE_ANON_KEY = 'anon'
process.env.CRON_SECRET = 'cron-secret-0123456789'
process.env.NAVAI_API_SECRET = 'navai-secret-0123456789-0123456789-ab'
const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const pub = await crypto.subtle.exportKey('jwk', kp.publicKey)
const USERS = {} // id -> { active, admin, tabs | 'error' }
const denialPosts = []
let permFail = false
globalThis.fetch = async (u, o = {}) => {
  u = String(u)
  if (u.endsWith('/.well-known/jwks.json')) return new Response(JSON.stringify({ keys: [{ ...pub, kid: 'k', alg: 'ES256', use: 'sig' }] }))
  if (u.includes('/rest/v1/permission_denials')) { denialPosts.push(JSON.parse(o.body)); return new Response('', { status: 201 }) }
  const id = decodeURIComponent(u.split('user_id=eq.')[1] || '')
  const usr = USERS[id]
  if (u.includes('/rest/v1/user_profiles')) return new Response(JSON.stringify(usr ? [{ is_active: usr.active !== false, is_admin: !!usr.admin }] : []))
  if (u.includes('/rest/v1/user_permissions')) return permFail ? new Response('{}', { status: 500 }) : new Response(JSON.stringify((usr?.tabs || []).map(tab => ({ tab }))))
  throw new Error('unexpected fetch ' + u)
}
const logs = []
const realLog = console.log
const { default: mw } = await import('../../middleware.js')
const { API_RULES, FILE_RULES, requirementFor, isAllowed } = await import('../../api/_permissionMap.js')
const b = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const now = Math.floor(Date.now() / 1000)
async function tokenFor(sub) {
  const data = `${b({ alg: 'ES256', kid: 'k', typ: 'JWT' })}.${b({ iss: 'https://test-project.supabase.co/auth/v1', aud: 'authenticated', role: 'authenticated', sub, exp: now + 3600 })}`
  return `${data}.${Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(data))).toString('base64url')}`
}
let fail = 0
const T = (name, ok) => { if (!ok) { fail++; realLog('FAIL', name) } }
let n = 0
const user = (tabs, extra = {}) => { const id = 'u' + ++n; USERS[id] = { tabs, ...extra }; return id }
async function run(id, path, method, mode, headers = {}, body) {
  if (path === '/api/bq' && method === 'POST' && !body) body = { phase: 'fast' } // the app always sends a phase; no phase = the full response (P&L key), tested in check-batch4
  process.env.PERMISSION_ENFORCE = mode
  logs.length = 0
  console.log = (...a) => logs.push(a.join(' '))
  try {
    const h = { ...headers }
    if (id) h.authorization = `Bearer ${await tokenFor(id)}`
    return await mw(new Request('https://x' + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }))
  } finally { console.log = realLog }
}

// A key that satisfies a spec list, and a key that does not.
const keyFor = specs => { const s = specs.find(x => x !== 'admin' && x !== 'self') || 'any'; return s === 'any' ? 'sales:all' : s === 'pnl-channel' ? 'pnl:all' : s.endsWith('*') ? s.slice(0, -1) + ':x' : s }
const OTHER = ['ask', 'customer:support', 'documents:cn-manage', 'inventory:inward', 'logistics:cost:b2c', 'pnl:amazon', 'sales:amazon', 'ads:all', 'overview', 'logistics']
const unrelated = specs => OTHER.find(k => !isAllowed(specs, { admin: false, tabs: [k] }))

const admin = user([], { admin: true })
const targets = [
  ...API_RULES.map(([r, specs]) => ({ path: '/api/' + r, method: 'POST', specs })),
  ...FILE_RULES.map(([f, specs]) => ({ path: typeof f === 'string' ? f : f.source.includes('purchase-parser') ? '/purchase-parser-domestic.html' : f.source.includes('alloc') ? '/alloc/courier-allocation.json' : f.source.includes('sales-data') ? (f.source.includes('noads') ? '/sales-data-lastmonth-noads.json' : '/sales-data-lastmonth.json') : f.source.includes('pnl-data') ? '/pnl-data-lastmonth.json' : f.source.includes('logistics-data') ? '/logistics-data-reverse-cod.json' : '/inv-data-15d.json', method: 'GET', specs })),
]
for (const t of targets) {
  const selfOnly = t.specs.includes('self'), adminOnly = t.specs.every(s => s === 'admin')
  const withKey = adminOnly ? null : user([keyFor(t.specs)])
  const without = selfOnly ? null : t.specs.includes('any') ? user([]) : user([unrelated(t.specs)])
  const label = `${t.method} ${t.path}`
  if (withKey) for (const mode of ['log', 'enforce']) T(`${label} with the key (${mode}) passes`, (await run(withKey, t.path, t.method, mode)) === undefined)
  if (without) {
    const e = await run(without, t.path, t.method, 'enforce')
    T(`${label} without a key (enforce) -> 403`, e?.status === 403 && (await e.json()).error === 'No access to this data')
    const l = await run(without, t.path, t.method, 'log')
    T(`${label} without a key (log) -> passes and logs`, l === undefined && logs.some(x => x.includes('would-deny') && x.includes(`uid=${without}`) && x.includes(`route=${t.path}`)))
  }
  for (const mode of ['log', 'enforce']) T(`${label} admin (${mode}) passes`, (await run(admin, t.path, t.method, mode)) === undefined)
  if (t.path.startsWith('/api/') ? ['bq','logistics','inventory','inventory-oos','sales-allocation','return-analysis','returns','customer','customer-support','cogs-monthly','cat-daily','courier-allocation','inward'].includes(t.path.slice(5)) : t.path.endsWith('.json'))
    T(`${label} NavAI secret passes`, (await run(null, t.path, t.method, 'enforce', { 'x-navai-secret': process.env.NAVAI_API_SECRET })) === undefined)
  T(`${label} cron secret passes`, (await run(null, t.path, t.method, 'enforce', { 'x-cron-secret': process.env.CRON_SECRET })) === undefined)
  if (!['/api/pulse', '/api/auth-admin'].includes(t.path)) T(`${label} no login -> 401`, (await run(null, t.path, t.method, 'enforce'))?.status === 401)
  else T(`${label} stays open to the login wall (checks the caller itself)`, (await run(null, t.path, t.method, 'enforce')) === undefined)
}

// unknown route / file: admin only
{ const u = user(['sales:all', 'pnl:all', 'overview']); T('unknown /api route -> 403 (enforce)', (await run(u, '/api/brand-new', 'POST', 'enforce'))?.status === 403)
  T('unknown file -> 403 (enforce)', (await run(u, '/new-data.json', 'GET', 'enforce'))?.status === 403)
  T('unknown route passes in log mode', (await run(u, '/api/brand-new', 'POST', 'log')) === undefined && logs.length === 1)
  T('page route (no extension) is not gated', (await run(u, '/overview', 'GET', 'enforce')) === undefined) }

// logistics-cost: reads for cost keys, claim writes / invalidate admin only, decided from the body
{ const cost = user(['logistics:cost:b2c'])
  const call = (id, body, mode = 'enforce') => run(id, '/api/logistics-cost', 'POST', mode, { 'content-type': 'application/json' }, body)
  T('logistics-cost read passes for a cost user', (await call(cost, { action: 'data', scope: 'b2c' })) === undefined)
  T('logistics-cost rawExport passes for a cost user', (await call(cost, { action: 'rawExport', scope: 'b2c' })) === undefined)
  for (const a of ['fileClaim', 'updateClaim', 'invalidate']) {
    T(`logistics-cost ${a}: cost user -> 403 (enforce)`, (await call(cost, { action: a }))?.status === 403)
    T(`logistics-cost ${a}: cost user passes in log mode and logs the action`, (await call(cost, { action: a }, 'log')) === undefined && logs.some(x => x.includes(`#${a}`)))
    T(`logistics-cost ${a}: admin passes`, (await call(admin, { action: a })) === undefined)
  }
  T('logistics-cost with an unreadable body is treated as a read', (await run(cost, '/api/logistics-cost', 'POST', 'enforce', {}, undefined)) === undefined) }

// shared data: any one relevant key is enough
for (const [path, method, keys] of [['/api/cogs-monthly', 'POST', ['pnl:amazon', 'inventory:cost', 'inventory:inward']], ['/sales-data-noads.json', 'GET', ['overview', 'sales:ebo', 'pnl:all', 'ads:d2c']], ['/sales-data.json', 'GET', ['overview:ads', 'pnl:all', 'ads:d2c']], ['/pnl-data.json', 'GET', ['pnl:all', 'pnl:amazon']], ['/sales-alloc-data.json', 'GET', ['overview:inventory', 'inventory:sales']], ['/api/bq', 'POST', ['overview', 'sales:cred', 'ads:all', 'pnl:zepto']]])
  for (const k of keys) T(`${method} ${path} allowed by ${k}`, (await run(user([k]), path, method, 'enforce')) === undefined)
T('inventory-only people cannot read COGS', (await run(user(['inventory']), '/api/cogs-monthly', 'POST', 'enforce'))?.status === 403)
T('a person with only NavAI (ask) cannot use /api/bq in enforce mode', (await run(user(['ask']), '/api/bq', 'POST', 'enforce'))?.status === 403)
T('the raw alerts files are admin only', (await run(user(['customer', 'sales:all']), '/alerts-data.json', 'GET', 'enforce'))?.status === 403)
T('a person with no permissions at all cannot call /api/alerts', (await run(user([]), '/api/alerts', 'POST', 'enforce'))?.status === 403)
T('a person with any permission can call /api/alerts', (await run(user(['customer']), '/api/alerts', 'POST', 'enforce')) === undefined)

// P&L: Product Cost keys open only their own source on /api/product-cost and never the channel P&L data; channel keys
// never open Product Cost; Data health lists (action gaps) are admin only; the old single key counts as every source.
{ const pc = (id, body, mode = 'enforce') => run(id, '/api/product-cost', 'POST', mode, { 'content-type': 'application/json' }, body)
  const dom = user(['pnl:product-cost:domestic']), chan = user(['pnl:all', 'pnl:amazon']), legacy = user(['pnl:product-cost']), group = user(['pnl'])
  T('product-cost: Domestic key opens Domestic', (await pc(dom, { source: 'domestic' })) === undefined)
  T('product-cost: Domestic key, no source given (route default domestic) passes', (await pc(dom, {})) === undefined)
  for (const s of ['overall', 'import', 'inhouse']) T(`product-cost: Domestic key -> ${s} 403`, (await pc(dom, { source: s }))?.status === 403)
  T('product-cost: Domestic key, detail on its source passes', (await pc(dom, { source: 'domestic', action: 'detail', sku: 'X', month: '2026-10' })) === undefined)
  T('product-cost: Domestic key, rows on import -> 403', (await pc(dom, { source: 'import', action: 'rows', month: '2026-10' }))?.status === 403)
  T('product-cost: Data health lists (gaps) -> 403 for a Product Cost user', (await pc(dom, { source: 'domestic', action: 'gaps' }))?.status === 403)
  T('product-cost: gaps pass for an admin', (await pc(admin, { source: 'domestic', action: 'gaps' })) === undefined)
  for (const s of ['overall', 'domestic', 'import', 'inhouse']) T(`product-cost: channel-only user -> ${s} 403`, (await pc(chan, { source: s }))?.status === 403)
  for (const s of ['overall', 'domestic', 'import', 'inhouse']) T(`product-cost: stored group key 'pnl' -> ${s} 403`, (await pc(group, { source: s }))?.status === 403)
  for (const s of ['overall', 'domestic', 'import', 'inhouse']) T(`product-cost: old single key -> ${s} passes`, (await pc(legacy, { source: s })) === undefined)
  T('product-cost: unknown source -> 403 (admin only)', (await pc(dom, { source: 'bogus' }))?.status === 403)
  T('product-cost: GET -> 403 for a Product Cost user', (await run(dom, '/api/product-cost', 'GET', 'enforce'))?.status === 403)
  for (const [path, method] of [['/api/bq', 'POST'], ['/pnl-data.json', 'GET'], ['/api/cogs-monthly', 'POST'], ['/api/cat-daily', 'POST'], ['/snd-rates.json', 'GET']])
    T(`a Product Cost key does not open channel P&L data: ${method} ${path} -> 403`, (await run(user(['pnl:product-cost:overall', 'pnl:product-cost:domestic', 'pnl:product-cost:import', 'pnl:product-cost:inhouse']), path, method, 'enforce'))?.status === 403)
  T('the stored group key pnl still opens channel P&L data, as before', (await run(group, '/pnl-data.json', 'GET', 'enforce')) === undefined) }

// Historical inventory (/api/inventory with mode: 'history', POST body or GET query): admin only, in the middleware (MODE_RULES) and in the
// route itself (api/_inventoryHistory.js), so neither log mode nor the NavAI secret opens it.
{ const inv = user(['inventory']), invDetail = user(['inventory:detail']), noInvUser = user(['sales'])
  const call = (id, body, mode = 'enforce', headers = {}) => run(id, '/api/inventory', 'POST', mode, { 'content-type': 'application/json', ...headers }, body)
  const get = (id, qs, mode = 'enforce') => run(id, '/api/inventory?' + qs, 'GET', mode)
  T('history: inventory user -> 403 (enforce)', (await call(inv, { mode: 'history', kind: 'trend' }))?.status === 403)
  T('history: inventory:detail user -> 403 (enforce)', (await call(invDetail, { mode: 'history', kind: 'product' }))?.status === 403)
  T('history GET: inventory user -> 403 (enforce)', (await get(inv, 'mode=history&kind=trend'))?.status === 403)
  T('history GET: inventory:detail user -> 403 (enforce)', (await get(invDetail, 'mode=history&kind=date&date=2026-12-01'))?.status === 403)
  T('history GET: inventory user in log mode logs #history', (await get(inv, 'mode=history', 'log')) === undefined && logs.some(x => x.includes('would-deny') && x.includes('route=/api/inventory#history')))
  T('history GET: admin passes', (await get(admin, 'mode=history&kind=trend')) === undefined)
  // Built-in object keys as mode must fall through to the normal inventory rule (no throw, same as main).
  for (const m of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    T(`mode=${m}: inventory user passes (POST + GET)`, (await call(inv, { mode: m })) === undefined && (await get(inv, 'mode=' + m)) === undefined)
    T(`mode=${m}: user without inventory -> 403 (POST + GET)`, (await call(noInvUser, { mode: m }))?.status === 403 && (await get(noInvUser, 'mode=' + m))?.status === 403)
  }
  T('inventory GET without mode: inventory user passes the middleware (route answers 405, as before)', (await get(inv, 'x=1')) === undefined)
  T('history: inventory user passes in log mode and logs #history', (await call(inv, { mode: 'history' }, 'log')) === undefined && logs.some(x => x.includes('would-deny') && x.includes('route=/api/inventory#history') && x.includes('need=admin')))
  T('history: admin passes', (await call(admin, { mode: 'history', kind: 'product', ms: 'X' })) === undefined)
  T('inventory without mode: inventory user still passes (unchanged)', (await call(inv, { start: '2026-12-01', end: '2026-12-07' })) === undefined)
  T('inventory with another mode value: unchanged (inventory key passes)', (await call(inv, { mode: 'other', start: '2026-12-01', end: '2026-12-07' })) === undefined)
  const { default: hist, parseHistoryRequest } = await import('../../api/_inventoryHistory.js')
  const mkRes = () => { const r = { code: 200, body: null, headers: {} }; r.setHeader = (k, v) => { r.headers[k] = v }; r.status = c => { r.code = c; return r }; r.json = x => { r.body = x; return r }; return r }
  const fake = { auth: { getUser: async t => ({ data: { user: t === 'tm' ? { id: 'm' } : t === 'ta' ? { id: 'a' } : null }, error: t === 'tm' || t === 'ta' ? null : {} }) },
    from: () => ({ select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => ({ data: { is_admin: id === 'a', is_active: true }, error: null }) }) }) }) }
  let bqCalls = 0
  const fakeBq = { dataset: () => ({ table: () => ({ getMetadata: async () => [{ lastModifiedTime: String(Date.now()) }] }) }), createQueryJob: async () => { bqCalls++; return [{ getQueryResults: async () => [[]], getMetadata: async () => [{ statistics: { query: { totalBytesBilled: '0' } } }] }] } }
  const go = async (headers, body = { mode: 'history', kind: 'trend', from: '2026-12-01', to: '2026-12-07' }, method = 'POST') => { const r = mkRes(); await hist(method === 'GET' ? { method, headers, query: body } : { method, headers, body }, r, { admin: fake, bq: fakeBq, trendFile: 'C:/nonexistent/inv-history-trend.json' }); return r }
  T('history route: no token -> 401, no query run', (await go({})).code === 401 && bqCalls === 0)
  T('history route: NavAI secret alone -> 401, no query run', (await go({ 'x-navai-secret': process.env.NAVAI_API_SECRET })).code === 401 && bqCalls === 0)
  T('history route: inventory member -> 403, no query run', (await go({ authorization: 'Bearer tm' })).code === 403 && bqCalls === 0)
  const ok = await go({ authorization: 'Bearer ta' })
  T('history route: admin -> 200 trend (3 queries)', ok.code === 200 && ok.body.kind === 'trend' && Array.isArray(ok.body.days) && bqCalls === 3)
  T('history route: POST answers are not cached', ok.headers['Cache-Control'] === 'no-store')
  const g = await go({ authorization: 'Bearer ta' }, { mode: 'history', kind: 'date', date: '2026-11-10' }, 'GET')
  T('history route: admin GET -> 200, Cache-Control private (never a shared cache)', g.code === 200 && /^private, max-age=\d+$/.test(g.headers['Cache-Control'] || ''))
  T('history route: GET by an inventory member -> 403', (await go({ authorization: 'Bearer tm' }, { mode: 'history', kind: 'trend' }, 'GET')).code === 403)
  T('history route: admin, 91-day range -> 400', (await go({ authorization: 'Bearer ta' }, { mode: 'history', kind: 'trend', from: '2026-10-20', to: '2027-01-18' })).code === 400)
  T('history route: product without ms or sub -> 400', (await go({ authorization: 'Bearer ta' }, { mode: 'history', kind: 'product' })).code === 400)
  T('history: parse clamps from to 20 Oct and defaults to 30 days', (() => { const r = parseHistoryRequest({ to: '2026-11-10' }, Date.parse('2026-12-16T03:00:00Z')); return r.from === '2026-10-20' && r.to === '2026-11-10' })())
  T('history: long chunk over 10 days -> error', !!parseHistoryRequest({ kind: 'long', from: '2026-12-01', to: '2026-12-11' }, Date.parse('2026-12-16T03:00:00Z')).error) }

// revoked still 401, permissions unreadable: enforce 503 / log passes, denial log shape, default mode is log
{ const revoked = user(['sales:all'], { active: false }); T('revoked user -> 401 before any permission check', (await run(revoked, '/api/bq', 'POST', 'enforce'))?.status === 401)
  permFail = true; const u = user(['sales:all'])
  T('permissions unreadable: enforce -> 503', (await run(u, '/api/bq', 'POST', 'enforce'))?.status === 503)
  T('permissions unreadable: log mode passes', (await run(user(['sales:all']), '/api/bq', 'POST', 'log')) === undefined)
  permFail = false
  const d = user(['ask']); denialPosts.length = 0
  await run(d, '/api/inventory', 'POST', 'log'); await run(d, '/api/inventory', 'POST', 'log')
  T('denial recorded once per user+route, with id, route, keys, mode and nothing else', denialPosts.length === 1 && JSON.stringify(Object.keys(denialPosts[0]).sort()) === JSON.stringify(['mode', 'required', 'route', 'user_id']) && denialPosts[0].mode === 'log' && denialPosts[0].required === 'inventory*')
  T('log line has no email', !logs.concat(['x']).some(x => x.includes('@')))
  const d2 = user(['ask']); delete process.env.PERMISSION_ENFORCE; logs.length = 0
  console.log = () => {}
  const r = await mw(new Request('https://x/api/inventory', { method: 'POST', headers: { authorization: `Bearer ${await tokenFor(d2)}` } }))
  console.log = realLog
  T('PERMISSION_ENFORCE unset = log mode (never blocks)', r === undefined) }

// requirementFor on odd inputs
T('trailing slash is the same route', requirementFor('/api/inventory/', 'POST').label === '/api/inventory')

// /api/permission-denials handler: admin only
{ const h = (await import('../../api/permission-denials.js')).default
  const mkRes = () => { const r = { code: 200, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r }; r.json = x => { r.body = x; return r }; return r }
  const fake = { auth: { getUser: async t => ({ data: { user: t === 'tm' ? { id: 'm' } : t === 'ta' ? { id: 'a' } : null }, error: t === 'tm' || t === 'ta' ? null : {} }) },
    from: tbl => tbl === 'user_profiles' ? { select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => ({ data: { is_admin: id === 'a', is_active: true }, error: null }) }) }) }
      : { select: () => ({ order: () => ({ limit: async () => ({ data: [{ at: 't', user_id: 'x', route: '/api/bq', required: 'sales*', mode: 'log' }, { at: 't', user_id: 'x', route: '/api/bq', required: 'sales*', mode: 'log' }], error: null }) }) }) } }
  const go = async (token, method = 'GET') => { const r = mkRes(); await h({ method, headers: token ? { authorization: `Bearer ${token}` } : {} }, r, { admin: fake }); return r }
  T('permission-denials: no token 401', (await go(null)).code === 401)
  T('permission-denials: member 403', (await go('tm')).code === 403)
  T('permission-denials: admin gets the list, grouped', (await go('ta')).code === 200 && (await go('ta')).body.grouped[0].count === 2)
  T('permission-denials: POST 405', (await go('ta', 'POST')).code === 405) }

realLog(fail ? `${fail} FAILED` : `ALL PASS (${targets.length} routes/files checked)`)
process.exit(fail ? 1 : 0)
