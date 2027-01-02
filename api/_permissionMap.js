// Which page permission (src/permissionTree.js key) lets a signed-in person call which /api route or read which
// protected file in public/. Used by middleware.js; docs/PERMISSION_MAP.md is generated from this file
// (node scripts/security/gen-permission-map.mjs). Pure JS, no imports, runs in the middleware.
//
// Spec words:  'sales*'  = the key 'sales' or any 'sales:...' key        'overview' = exactly that key
//              'pnl-channel' = Channel-wise P&L: 'pnl' or any 'pnl:...' key EXCEPT the Product Cost ones ('pnl:product-cost…'),
//                          so a Product Cost grant never opens the channel P&L data
//              'any'     = any permission at all (data every signed-in team member's screens load)
//              'self'    = the route checks the caller itself (feedback, presence, pulse): any active user passes here
//              'admin'   = admins only (also what an unknown route or file gets: new things start closed)
// A person passes if they hold ANY listed key. Admins (user_profiles.is_admin) pass everything.
// Shared data lists every page that uses it (e.g. cogs-monthly: P&L and Inventory).

// Overview sections (api/_overviewSections.js has the defaults): Sales and Logistics come with 'overview'; Ad spend,
// Customers and the Inventory snapshot need their own key (the snapshot also opens for anyone with an Inventory page).
const OV_ADS = 'overview:ads', OV_CUST = 'overview:customers', OV_INV = 'overview:inventory'
const SALES = 'sales*', ADS = 'ads*', PNL = 'pnl-channel', INV = 'inventory*', COST = 'logistics:cost*', ALLOC = 'logistics:courier-alloc', DOCS = 'documents*'

// [route, specs, note]
export const API_RULES = [
  ['bq',                [ 'overview', SALES, ADS, PNL ], 'Overview, Sales, Ads, P&L. Decided by the request body (phase), see PHASE_RULES'],
  ['logistics',         [ 'overview', 'logistics' ], 'Overview logistics tile, Logistics > Performance'],
  ['returns',           [ 'logistics' ], 'Logistics > Performance returns block'],
  ['logistics-cost',    [ COST ], 'Cost Analytics (read + CSV export). fileClaim / updateClaim / invalidate: admin only (see ACTION_RULES)'],
  ['courier-allocation',[ ALLOC ], 'Courier allocation (own key, granted independently of Cost Analytics)'],
  ['inventory',         [ INV ], 'Inventory Health (live fallback when inv-data.json is stale). mode: history (Historical inventory) is admin only, see MODE_RULES'],
  ['inventory-oos',     [ INV ], 'Inventory > OOS loss'],
  ['inward',            [ INV ], 'Inventory > Inward (also checks inventory:inward itself)'],
  ['sales-allocation',  [ INV ], 'Inventory > Sales & Allocation'],
  ['demand-plan',       [ 'inventory:demand', 'inventory:demand:marketing' ], 'Inventory > Demand planning (nightly per-SKU summary + per-product history). Own keys (Demand planning; Demand planning – Marketing plan, which serves the same read-only summary for marketing users), not the generic Inventory ones; admins always. Cost and CM1/CM2 fields are removed on the server for people without Inventory cost / P&L access'],
  ['cogs-monthly',      [ PNL, ADS, 'inventory:cost', 'inventory:inward' ], 'P&L (COGS), Ads (breakeven ROAS needs real COGS), Inventory > Cost detail (inventory:cost), Inward value (inventory:inward)'],
  ['cogs-context',      [ DOCS ], 'Documents > COGS ledger'],
  ['packaging-products',[ DOCS ], 'Documents > Packaging BOM'],
  ['cat-daily',         [ SALES, PNL, ADS ], 'Category / SKU daily expand in Sales, P&L, Ads tables'],
  ['customer',          [ OV_CUST, 'customer' ], 'Overview customers section (overview:customers), Customer Intelligence'],
  ['customer-support',  [ 'customer:support' ], 'Customer Support'],
  ['agent-activity',    [ 'customer:agent-activity' ], 'Customer > Agent Activity (CS KRA scores). Was missing from this map, so enforce would have shut it for everyone but admins'],
  ['actions-summary',   [ 'overview' ], 'Overview Top actions: the hourly cross-page cards, trimmed on the server to the person\'s access keys (no session: 401)'],
  ['targets',           [ PNL ], 'Overview net revenue target card + Target plan page: month targets in rupees, for any P&L channel tab only (the retired overview:targets key grants nothing since 2 Jan 2027; also checks the Overview Sales section itself). No session: 401'],
  ['return-analysis',   [ 'overview', SALES ], 'Overview, Sales > return analysis'],
  ['email-controls',    [ 'admin' ], 'Scheduler pause / resume (also checks admin itself)'],
  ['permission-denials',[ 'admin' ], 'Would-be denial log (also checks admin itself)'],
  ['alerts',            [ 'any' ], 'Alerts bell: returns only the alerts for pages / channels the person can open (admins get all)'],
  ['feedback',          [ 'self' ], 'Checks the caller itself'],
  ['presence',          [ 'self' ], 'Checks the caller itself (list is admin only)'],
  ['pulse',             [ 'self' ], 'NavAI: asked person\'s own permissions are applied inside (api/pulse.js)'],
  ['auth-admin',        [ 'self' ], 'Checks the caller itself (open to the login wall by design)'],
  ['product-cost',      [ 'admin' ], 'P&L > Product Cost Analysis: decided by body.source, key pnl:product-cost:<source> (pcSpecsFor); Data health lists (action gaps) admin only. The route checks the same itself'],
  ['push',              [ 'self' ], 'Web push: subscribe/unsubscribe/prefs/test — route verifies active user itself'],
  ['push-admin',        [ 'admin' ], 'Push admin panel: stats, subscribers, trigger send, config — admin only'],
  ['push-cron',         [ 'admin' ], 'Push cron sender: called by Vercel Cron (CRON_SECRET) or push-admin trigger — not user-facing'],
]

// /api/product-cost: one key per source; 'pnl:product-cost' is the single key used before the per-source keys (no one
// held it on 4 Dec 2026) and still counts as the original four — not Packaging (added 2026-12-11), so no one holding it
// gains the new tab. A missing source is 'domestic' (the route's default).
export const PC_SOURCES = ['overall', 'domestic', 'import', 'inhouse', 'packaging']
export const PC_LEGACY_SOURCES = ['overall', 'domestic', 'import', 'inhouse']
export const PC_LEGACY_KEY = 'pnl:product-cost'
// Review & sign-off (2026-12-06): same values as api/_pcReview.js REVIEW_KEY / REVIEW_ACTIONS (a test checks the copies).
export const PC_REVIEW_KEY = 'pnl:product-cost:review'
export const PC_REVIEW_ACTIONS = ['review', 'approve', 'adjust', 'unadjust', 'signoff', 'reopen']
export const pcSpecsFor = body => {
  const src = body && body.source != null ? body.source : 'domestic'
  if (!PC_SOURCES.includes(src)) return [ 'admin' ]
  // Data health lists and the review actions: admins, or the review key.
  if (body && (body.action === 'gaps' || PC_REVIEW_ACTIONS.includes(body.action))) return [ 'admin', PC_REVIEW_KEY ]
  return PC_LEGACY_SOURCES.includes(src) ? [ `pnl:product-cost:${src}`, PC_LEGACY_KEY ] : [ `pnl:product-cost:${src}` ]
}

// /api/bq returns different groups of data depending on body.phase; the full response (no phase) holds everything,
// including the whole P&L, so it needs a P&L key. adsMonthly is the Ads monthly view.
export const PHASE_RULES = {
  bq: {
    fast:         [ 'overview', SALES, ADS, PNL ],
    sales_detail: [ 'overview', SALES ],
    ads_detail:   [ ADS ],
    pnl_margin:   [ ADS, PNL ],
    pnl_detail:   [ PNL ],
    d2c_hourly:   [ 'overview', SALES ],   // Sales > D2C > Today's hourly sales (linked from the Overview D2C row)
    intl_sales:   [ 'sales', 'sales:international' ],   // Sales > International (its own tab key)
  },
}
export const BQ_NO_PHASE = [ PNL ]
export const BQ_ADS_MONTHLY = [ ADS ]

// Routes whose POST body decides the requirement (middleware reads the body for these).
export const BODY_ROUTES = ['/api/logistics-cost', '/api/bq', '/api/product-cost', '/api/inventory']

// POST bodies (and for GET /api/inventory, ?mode=) on these routes decide the requirement (middleware reads body.mode).
// Historical inventory (mode: 'history', reads production.inventory_daily_page) is admin only; the route checks the same
// itself, so the NavAI secret (which passes the middleware for /api/inventory) cannot read it either. Looked up by own key
// only, so modes like 'constructor' or '__proto__' fall through to the route's normal rule.
export const MODE_RULES = {
  inventory: { history: [ 'admin' ] },
}

// POST bodies on these routes decide the requirement (middleware reads body.action).
export const ACTION_RULES = {
  'logistics-cost': { fileClaim: [ 'admin' ], updateClaim: [ 'admin' ], invalidate: [ 'admin' ] },
}

// [file matcher (exact path or /regex/), specs, note]
export const FILE_RULES = [
  [ /^\/pnl-data(-lastmonth)?\.json$/,        [ PNL ], 'Full P&L payload (COGS, margins, costs): P&L only. Others read sales-data*.json' ],
  // The full sales cut holds the ad-spend fields: only people who may read ad data. Everyone else reads the '-noads' copy
  // (same cut without ads / pnlAdSpendMap / pnlRawAdSpend, written by scripts/generate-pnl-cache.mjs).
  [ /^\/sales-data(-lastmonth)?-noads\.json$/, [ 'overview', SALES, ADS, PNL ], 'Sales cut without ad-spend fields: Overview, Sales read it before calling /api/bq (src/salesCutFile.js picks it for people without ad rights)' ],
  [ /^\/sales-data(-lastmonth)?\.json$/,      [ OV_ADS, ADS, PNL ], 'Sales cut of the same query (no P&L detail) WITH the ad-spend fields: needs ad rights (overview:ads, an Ads page or a P&L channel key), the same rule as /api/bq (api/_overviewGate.js). Others read sales-data*-noads.json' ],
  [ '/ads-data.json',                          [ OV_ADS, ADS ], 'Ads cache (Ads page, Overview ad-spend section)' ],
  [ '/ads-be-data.json',                       [ PNL ], 'Ads breakeven results taken from the P&L snapshot (CM1-based): same people as pnl-data*.json' ],
  // The bell reads /api/alerts, which filters these two per person on the server. The raw files hold every channel.
  [ '/alerts-data.json',                       [ 'admin' ], 'Raw alerts input, read by /api/alerts (server) only' ],
  [ '/alerts-phase2.json',                     [ 'admin' ], 'Raw alerts input, read by /api/alerts (server) only' ],
  // Weekly review data (profit, ROAS, customers, supply): admin only until PR B adds the overview:weekly-review key.
  [ '/weekly-review.json',                     [ 'admin' ], 'Weekly review data file (built weekly-review.yml); no page reads it yet' ],
  [ '/cogs-data.json',                         [ PNL, ADS, 'inventory:cost', 'inventory:inward' ], 'COGS rate card (no page reads it directly any more; /api/cogs-monthly is the source)' ],
  [ '/snd-rates.json',                         [ PNL ], 'P&L shipping-and-delivery rates' ],
  [ '/flipkart-snd-ratecard.json',             [ PNL ], 'P&L Flipkart rate card' ],
  [ '/data-status.json',                       [ 'any' ], 'As-of time of every hourly data file (timestamps only, no business data); the app overlays them on the data files it loads' ],
  [ '/india-states.json',                      [ 'any' ], 'Map outlines (no business data)' ],
  [ '/india-districts-full.json',              [ 'any' ], 'Map outlines (no business data)' ],
  [ '/inv-data-7d.json',                       [ OV_INV, INV ], 'Overview inventory snapshot (overview:inventory), Inventory' ],
  [ /^\/inv-data(-\d+d)?\.json$/,              [ INV ], 'Inventory Health snapshots' ],
  [ '/customer-data.json',                     [ OV_CUST, 'customer' ], 'Pre-built /api/customer answers (this month, last month): same keys as the route' ],
  [ '/oos-data.json',                          [ INV ], 'Pre-built /api/inventory-oos answer: same keys as the route' ],
  [ '/actions-summary.json',                   [ 'admin' ], 'Raw Overview Top actions input (every page\'s cards), read by /api/actions-summary (server) only, which returns the cards this person may see' ],
  [ '/return-analysis-data.json',              [ 'overview', SALES ], 'Pre-built /api/return-analysis answers (this month, last month): same keys as the route' ],
  [ '/inward-data.json',                       [ INV ], 'Inventory > Inward' ],
  [ '/logistics-cost-data.json',               [ COST ], 'Cost Analytics cache' ],
  [ /^\/alloc\/.+\.json$/,                    [ ALLOC ], 'Courier allocation page data (nightly job, public/alloc/*.json incl. accounts/): same key as /api/courier-allocation' ],
  [ '/logistics-data.json',                    [ 'overview', 'logistics' ], 'Logistics cache (Overview tile + Performance)' ],
  [ /^\/logistics-data-[a-z-]+\.json$/,        [ 'logistics' ], 'Logistics > Performance forward / reverse / COD / prepaid cuts' ],
  [ '/sales-alloc-data.json',                  [ OV_INV, INV ], 'Overview inventory snapshot (overview:inventory), Inventory > Sales & Allocation' ],
  [ /^\/purchase-parser-(domestic|import|packaging)\.html$/, [ DOCS ], 'Documents > Purchase Ledger parser pages (loaded with the login token)' ],
  // Read only by api/bq.js on the server (from disk): no browser needs them, so they stay admin only.
  [ '/subcat-first-order.json',                [ 'admin' ], 'Server-side input of api/bq.js' ],
  [ '/vc-event-calendar.json',                 [ 'admin' ], 'Server-side input of api/bq.js' ],
  [ '/vc-margin-rates.json',                   [ 'admin' ], 'Server-side input of api/bq.js' ],
]

const norm = p => p.replace(/\/+$/, '') || '/'

// What this request needs: { specs, label } (label is what the denial log records).
export function requirementFor(pathname, method = 'GET', body = null) {
  const path = norm(pathname)
  if (path.startsWith('/api/')) {
    const name = path.slice(5)
    const rule = API_RULES.find(r => r[0] === name)
    if (!rule) return { specs: ['admin'], label: path }
    if (name === 'bq' && method === 'POST') {
      if (body && body.adsMonthly) return { specs: BQ_ADS_MONTHLY, label: `${path}#adsMonthly` }
      const ph = body && typeof body.phase === 'string' ? body.phase : ''
      return PHASE_RULES.bq[ph] ? { specs: PHASE_RULES.bq[ph], label: `${path}#${ph}` } : { specs: BQ_NO_PHASE, label: `${path}#${ph || 'full'}` }
    }
    if (name === 'product-cost') {
      if (method !== 'POST') return { specs: [ 'admin' ], label: path }
      const specs = pcSpecsFor(body)
      return { specs, label: `${path}#${(body && body.source) || 'domestic'}${body && body.action ? `:${body.action}` : ''}` }
    }
    // mode comes from the POST body, or for GET /api/inventory from the query string (middleware passes { mode }).
    const mode = (method === 'POST' || method === 'GET') && body && typeof body.mode === 'string' && Object.hasOwn(MODE_RULES, name) && Object.hasOwn(MODE_RULES[name], body.mode) ? MODE_RULES[name][body.mode] : null
    if (mode) return { specs: mode, label: `${path}#${body.mode}` }
    const act = method === 'POST' && body && typeof body.action === 'string' ? ACTION_RULES[name]?.[body.action] : null
    return act ? { specs: act, label: `${path}#${body.action}` } : { specs: rule[1], label: path }
  }
  const rule = FILE_RULES.find(r => (typeof r[0] === 'string' ? r[0] === path : r[0].test(path)))
  return { specs: rule ? rule[1] : ['admin'], label: path }
}

function holds(tabs, spec) {
  if (spec === 'any') return tabs.length > 0
  if (spec === 'pnl-channel') return tabs.some(t => t === 'pnl' || (t.startsWith('pnl:') && !t.startsWith('pnl:product-cost')))
  if (spec.endsWith('*')) { const p = spec.slice(0, -1); return tabs.some(t => t === p || t.startsWith(p + ':')) }
  return tabs.includes(spec)
}

// admin: user_profiles.is_admin. tabs: user_permissions.tab values.
export function isAllowed(specs, { admin, tabs }) {
  if (admin) return true
  if (specs.includes('self')) return true
  return specs.some(s => s !== 'admin' && holds(tabs || [], s))
}
