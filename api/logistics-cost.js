// Logistics Cost Analytics — server-side aggregation over logistics_invoices_b2c.
//
// WHY THIS EXISTS: the tab originally aggregated in the browser, paging the ledger
// through PostgREST. That table is 539k+ rows and PostgREST caps a response at 1000
// rows, so a full scan meant ~540 requests / ~149MB — which the browser drops with
// "TypeError: Failed to fetch". PostgREST aggregate functions are disabled on this
// project, so the fix is to do the SUM/GROUP BY in Postgres and return a few KB.
// Full-table aggregate measures ~1.2s here versus a crash before.
//
// Read-only: SELECT only, never writes.

import pkg from 'pg'

const { Pool } = pkg

// A DEDICATED pool, deliberately not the shared getPool() from _db.js.
//
// The shared pool is max:10 and serves every other route in server.js. This endpoint's
// queries are full-table scans over 539k rows, and firing several into that shared pool
// starved it — surfacing as "Connection terminated unexpectedly" and "read ECONNRESET",
// two different errors with the same cause. The connection string itself was never the
// problem: at max:3 the identical string runs the heavy aggregate in ~470ms, repeatably.
//
// So: a small private pool, and the queries below are kept few and short.
let costPool
function getCostPool() {
  if (!costPool) {
    const connStr = process.env.SUPABASE_URL
    if (!connStr) throw new Error('SUPABASE_URL not configured')
    // Append options=-c statement_timeout=600000 so the setting survives pgBouncer's
    // transaction-mode session reset (a plain SET in the query is wiped between transactions).
    const connStrWithOpts = connStr.includes('options=') ? connStr : connStr + (connStr.includes('?') ? '&' : '?') + 'options=-c%20statement_timeout%3D600000'
    costPool = new Pool({
      connectionString: connStrWithOpts,
      ssl: { rejectUnauthorized: false },
      // 6, not 3: the handler needs several scans per request and 3 meant queries queued
      // behind each other until connectionTimeoutMillis fired — the "timeout exceeded when
      // trying to connect" this endpoint kept returning. Still well under the shared pool's
      // 10 so the two together stay inside the pooler's limit.
      max: 6,
      // Waiting 45s beats failing: the heavy aggregates take seconds, and a queued request
      // that completes late is far better than a 500 the user has to retry.
      connectionTimeoutMillis: 45000,
      idleTimeoutMillis: 30000,
      // Hard ceiling on a single query. Without it, one pathological scan pins a connection
      // indefinitely and every later request starves behind it.
      statement_timeout: 600000,
    })
    // Without this, an idle-client error from the pooler becomes an unhandled
    // rejection that takes the whole server process down.
    costPool.on('error', e => console.error('[logistics-cost pool]', e.message))
    // Cache build only (scripts/generate-logistics-cost-cache.mjs sets the flag and connects
    // over the SESSION port). Supavisor ignores the startup `options` above, so the role's
    // 120 s default still applied and the full-ledger queries were cancelled. A plain SET
    // sticks for the life of a session-mode connection. Never done on the shared transaction
    // pooler the deployed API uses, where a session SET could leak onto other clients.
    if (process.env.LC_SESSION_STATEMENT_TIMEOUT === '1') {
      costPool.on('connect', client => {
        client.query('SET statement_timeout = 600000').catch(e => console.error('[logistics-cost pool] SET statement_timeout failed:', e.message))
      })
    }
  }
  return costPool
}

// Slicer options, destination cities and the B2B ledger do not depend on the filters,
// so they are fetched once and cached rather than re-queried per request. This was also
// a reliability fix: running them sequentially AFTER the main aggregate meant hitting a
// connection the pooler had since dropped, producing an intermittent ECONNRESET that a
// retry could not recover from mid-stream.
// 60 minutes, not 5. The underlying ledger changes only when invoices are uploaded by hand,
// so a short window bought no freshness and made users pay the ~56s cold rebuild repeatedly.
// After an upload, run scripts/refresh-cost-aggregates.mjs and restart (or POST
// {action:'invalidate'}) rather than waiting this out.
const REF_TTL_MS = 60 * 60 * 1000
let refCache = null
// One build at a time. Without this, concurrent requests on a cold cache each start
// their own rebuild: the heavy BASE scan was observed running 7 times at once, each
// holding a connection for 60-116s, so later callers waited past connectionTimeoutMillis
// and the tab returned "timeout exceeded when trying to connect". Callers now await the
// same promise instead of duplicating the work.
let refCacheBuild = null

// The five reference queries below (weight-vs-rate, rate grid, monthly trend, slab costs and the
// zone x sub-category cube) take NO filters: they run with empty params and describe the whole
// book. But they sit inside refCache, which is keyed on the B2B/month slicers, so changing the
// month selection (or any B2B slicer) rebuilt ALL of them: full-ledger scans of 15-90 s each,
// again and again, on the shared database (29 Oct outage). Memoising them separately, keyed by
// name only, means a slicer change re-runs only the cheap, filter-dependent B2B queries.
// One run at a time per name: concurrent callers await the same promise. A failure is not cached.
const heavyMemo = new Map()
export function memoHeavy(name, fn) {
  return async () => {
    const e = heavyMemo.get(name)
    if (e && e.value !== undefined && Date.now() - e.at < REF_TTL_MS) return e.value
    if (e && e.pending) return e.pending
    const pending = Promise.resolve().then(fn).then(
      v => { heavyMemo.set(name, { at: Date.now(), value: v }); return v },
      err => { heavyMemo.delete(name); throw err },
    )
    heavyMemo.set(name, { pending })
    return pending
  }
}

// Full-response cache keyed on the filter payload. Bounded to RESP_CACHE_MAX entries so a
// user cycling through slicers cannot grow it without limit; oldest key is evicted first.
const RESP_TTL_MS = 60 * 60 * 1000
const RESP_CACHE_MAX = 24
const respCache = new Map()

// Stable key: JSON.stringify is order-sensitive, so sort the entries first or the same
// filter set arriving in a different key order would miss the cache.
function cacheKey(f) {
  const pick = {}
  for (const k of Object.keys(f).sort()) {
    if (k === 'action') continue
    const v = f[k]
    if (v == null || (Array.isArray(v) && v.length === 0)) continue
    pick[k] = Array.isArray(v) ? [...v].sort() : v
  }
  return JSON.stringify(pick)
}

// The pooler occasionally resets an idle connection. That surfaces as ECONNRESET on the
// next use and is transient, so retry once on connection-level errors only — never on a
// SQL error, which would just fail again identically.
const TRANSIENT = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', '57P01', '08006', '08003'])

// Runs tasks with a hard concurrency cap. Promise.all fires everything at once, so 8-10
// queries against a max:6 pool left several waiting on a connection while the ones holding
// them ran multi-second scans — that queueing, not the network, is what produced the
// intermittent connect timeouts. Capping below the pool size guarantees a free connection
// is always available for whichever task starts next.
async function mapLimit(tasks, limit) {
  const out = new Array(tasks.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (true) {
      const i = next++
      if (i >= tasks.length) return
      out[i] = await tasks[i]()
    }
  })
  await Promise.all(workers)
  return out
}

async function query(pool, sql, params) {
  for (let attempt = 0; ; attempt++) {
    try {
      const client = await pool.connect()
      // pool.on('error') only covers IDLE clients. Once a client is checked out, a
      // dropped connection emits 'error' on the client itself, and with no listener
      // Node treats it as an unhandled EventEmitter error and kills the process —
      // which is exactly how the API server died repeatedly. The catch below already
      // knows how to retry ECONNRESET; it just never got the chance to run.
      //
      // Attached per checkout and removed in the finally, so a long-lived pooled
      // client does not accumulate one listener per query.
      const onErr = e => console.error('[logistics-cost client]', e.message)
      client.on('error', onErr)
      try {
        return await client.query(sql, params)
      } finally {
        client.removeListener('error', onErr)
        client.release()
      }
    } catch (e) {
      const transient = TRANSIENT.has(e.code) || /ECONNRESET|terminated unexpectedly/i.test(e.message || '')
      if (!transient || attempt >= 2) throw e
      await new Promise(r => setTimeout(r, 300 * (attempt + 1)))
    }
  }
}

// Weight units were fixed at source (Aug 2026): Swift and Delhivery now upload kilograms
// like every other courier, so the per-courier gram detection that used to live here is
// gone. Verified after reupload — zero rows above 500 kg across all 664,926, and
// Delhivery's max fell from 139,840 to 155 kg.
//
// This ceiling stays as a guard, not a correction. It currently matches nothing, but an
// earlier partial gram->kg conversion left 2,416 rows claiming "139,840 kg" for a ₹3,673
// parcel, which silently wrecked every ₹/kg figure on the page. If that recurs, the
// impossible rows drop out instead of distorting the dashboard.
const MAX_PLAUSIBLE_PARCEL_KG = 500

// Billable slab = how a courier rate card actually steps: 0.5 kg minimum, then round
// up to the next whole kg (0.4->0.5, 0.6->1, 1.2->2, 3.0->3).
// <= 0.5, not < 0.5: a shipment of exactly 0.5 kg belongs in the 0.5 slab. With a
// strict <, CEIL(0.5) promotes it to the 1 kg slab, which over-states the billable
// slab for a large share of parcels (173,220 Bluedart rows sit at exactly 0.5 kg).
//
// Derived from cw (charged_weight_courier), NOT dw. The slab is a BILLING bracket: it is
// the bracket the courier actually invoiced, which follows the weight the courier
// charged. Grouping on dw answered a different question — "what slab should we have been
// billed at" — so the Weight slab detail card reported the slab mix of our declared
// weights while labelling the money as billed spend. 23.3% of August shipments sit in a
// different slab under the two bases, so the two never reconciled.
//
// This also brings the card into line with the exactSlab filter (see below) and with
// public.lc_slab_costs, both of which were already cw-based.
const SLAB_SQL = `CASE WHEN cw > 0 AND cw <= 0.5 THEN 0.5
                       WHEN cw > 0 THEN CEIL(cw)
                       ELSE NULL END`

// Same slab rule, applied to any weight column. Used to round BOTH the courier's
// charged weight and our declared weight before comparing them, so the weight gap is
// expressed in billable slabs rather than raw kilograms.
const SLAB_OF = col => `CASE WHEN ${col} > 0 AND ${col} <= 0.5 THEN 0.5
                             WHEN ${col} > 0 THEN CEIL(${col})
                             ELSE 0 END`

// ── Delhivery GST correction ────────────────────────────────────────────────────
// Delhivery's total_cost was uploaded GST-INCLUSIVE while every other courier's is
// ex-GST, so an uncorrected total mixes tax-inclusive and tax-exclusive figures and no
// cross-courier comparison holds.
//
// Verified before applying: total_cost / (freight + surcharge + other) = 1.180 on
// 58,128 of 58,128 Delhivery rows — 100%, no exceptions in any month. That exactness is
// what makes a blanket divide safe; a partial match would not have been.
//
// Applied on READ, not written to the table: the ledger is the uploaded record and the
// user will re-upload ex-GST totals, at which point this correction must stop firing.
// Keying on the 1.18 ratio rather than on the courier name alone means it retires
// itself automatically — once ex-GST totals land, the ratio is 1.0 and this is a no-op.
// A blanket "if Delhivery then divide" would silently strip 18% from the new data too.
const GST_DIVISOR = 1.18
// Region names that arrive in the ZONE column, mapped to the contract zone they bill as.
//
// 2,627 rows carry a direction rather than a zone — West, South, NORTH, EAST, NE, ROI,
// J&K, Intra City, Metro-Metro and so on. They were being dropped by the A-E filter, which
// silently excluded Rs 26.43L of spend from every figure on the page.
//
// Mapping supplied by the business (direction table + the IFS rule for the remainder).
// NOT defaulted to a single zone: these average Rs 1,006 a shipment against zone E's
// Rs 150, and Intra City / Metro-Metro are the NEAREST shipments while E is the farthest,
// so folding them into one zone would have moved E's average cost 48% and made every
// zone-E figure describe something other than zone E.
//
// Matched on UPPER(TRIM(...)) so West/WEST/west all land together, and keys are compared
// after stripping any bracketed suffix so "NE (North East)" matches "NE".
export const ZONE_MAP_SQL = col => `
  CASE
    WHEN UPPER(TRIM(${col})) IN ('A','B','C','D','E') THEN UPPER(TRIM(${col}))
    -- Delhivery's own sub-zones, present on its Surface/Heavy invoices from Oct 2026
    -- (C1/C2, D1/D2, F). Unmapped they dropped ~24k of ~51k Delhivery rows a month
    -- (Rs 49L in Oct-Nov) from every figure. F is its special-area zone (NE/J&K) -> E.
    WHEN UPPER(TRIM(${col})) IN ('C1','C2')    THEN 'C'
    WHEN UPPER(TRIM(${col})) IN ('D1','D2')    THEN 'D'
    WHEN UPPER(TRIM(${col})) = 'F'             THEN 'E'
    WHEN UPPER(TRIM(${col})) = 'WEST'          THEN 'A'
    WHEN UPPER(TRIM(${col})) = 'INTRA CITY'    THEN 'A'
    WHEN UPPER(TRIM(${col})) = 'NORTH'         THEN 'B'
    WHEN UPPER(TRIM(${col})) = 'SOUTH'         THEN 'B'
    WHEN UPPER(TRIM(${col})) = 'INTRA REGION'  THEN 'B'
    WHEN UPPER(TRIM(${col})) = 'EAST'          THEN 'C'
    WHEN UPPER(TRIM(${col})) = 'METRO-METRO'   THEN 'C'
    WHEN UPPER(TRIM(${col})) = 'ROI'           THEN 'D'
    WHEN SPLIT_PART(UPPER(TRIM(${col})), ' ', 1) = 'NE' THEN 'D'
    -- J&K / JNK / J/K and the NE/JK, NE/JNK combinations all bill as E. Punctuation
    -- varies in the uploads, so these are matched on the letters rather than exactly.
    WHEN REPLACE(REPLACE(REPLACE(UPPER(TRIM(${col})), '&', ''), '/', ''), ' ', '') IN ('JK','JNK') THEN 'E'
    WHEN REPLACE(REPLACE(REPLACE(UPPER(TRIM(${col})), '&', ''), '/', ''), ' ', '') IN ('NEJK','NEJNK') THEN 'E'
    ELSE NULL
  END`

// 141 B2C rows carry a NEGATIVE total_cost — almost all Bluedart RTO/Reverse legs with a
// negative total against a positive freight charge, i.e. credit notes the courier issued.
//
// They were being dropped by a `total_cost > 0` guard, which removed the SHIPMENTS from
// every count as well as the money. Per the business, the shipment should count and the
// cost should read zero rather than reducing spend: a refund is not negative freight.
//
// GREATEST(...,0) rather than ABS(): flipping the sign would ADD Rs 0.25L of spend that
// was never charged.
// Courier charged weight, falling back to our own declared weight when the courier
// uploaded a zero.
//
// 75 ElasticRun rows carry charged_weight_courier = 0, and every one of them has a Frido
// declared weight. Left as zero they produce a NULL billable slab, so they vanish from
// the slab table and from every per-kg figure while still counting as shipments.
//
// Same rule the rest of the pipeline already uses for weight (scripts/refresh-cost-
// aggregates.mjs OUR_WT): Frido weight when the courier weight is missing. NULLIF so a
// stored 0 is treated as absent, not as a real zero-kilo parcel.
//
// NOT applied to the claim comparison: a claim asks "did the courier charge more than our
// weight justifies", and substituting our weight for theirs would make that gap zero by
// construction. Only the cost/slab side uses this.
const CW_OR_OURS = (cwCol, dwCol) => `COALESCE(NULLIF(${cwCol}, 0), ${dwCol})`

const COST_FLOOR = col => `GREATEST(${col}, 0)`

const exGst = (totalCol, freightCol, surCol, othCol) => `
  CASE WHEN abs(${totalCol} / NULLIF(${freightCol} + COALESCE(${surCol}, 0)
                                  + COALESCE(${othCol}, 0), 0) - ${GST_DIVISOR}) < 0.005
       THEN ${totalCol} / ${GST_DIVISOR}
       ELSE ${totalCol} END`


// ── Claim Register (spec §2) ────────────────────────────────────────────────────
// Grain is (courier, tier, month): at ~25-31 rupees recoverable per shipment nobody
// files 256,159 individual claims, so a claim covers the whole group and the AWB detail
// is exported as the evidence pack. Recovered money is the point — claimable is a
// hypothesis, credited is a result.
const CLAIM_TIERS = {
  // Strongest first. 'admitted' needs no argument: the courier's own remarks concede it.
  admitted: `courier_admits = 'admitted' AND frido_carrier - frido_base > 0`,
  wrong_rate: `inv_freight - frido_carrier > 1`,
  wrong_weight: `frido_carrier - frido_base > 1 AND courier_admits IS DISTINCT FROM 'admitted'`,
}

async function fileClaim(pool, body) {
  const { courier, tier, month, minAmount = 10 } = body
  if (!courier || !month) throw new Error('courier and month are required')
  if (!CLAIM_TIERS[tier]) throw new Error(`unknown tier: ${tier}`)

  // Recompute the claim from the ledger at filing time, then freeze it. The ledger gets
  // re-priced whenever rate cards or weights improve, so a filed claim must keep the
  // numbers it was argued on or it cannot be defended later.
  const { rows } = await query(pool, `
    WITH norm AS (
      SELECT i.courier_name, i.month_year,
             i.freight_charge::float8 AS inv_freight,
             i.frido_billed_cost::float8 AS frido_base,
             i.frido_carrier_cost::float8 AS frido_carrier,
             CASE WHEN i.rmk_weight_dispute ILIKE '%wrong weight charged%'
                    OR i.rmk_weight_dispute ILIKE '%under charged%'
                  THEN 'admitted' ELSE NULL END AS courier_admits
        FROM public.logistics_invoices_b2c i
       WHERE i.total_cost IS NOT NULL AND (${ZONE_MAP_SQL('i.zone')}) IS NOT NULL
         AND i.charged_weight_courier <= ${MAX_PLAUSIBLE_PARCEL_KG}
         AND i.frido_carrier_cost IS NOT NULL
         AND i.courier_name = $1 AND i.month_year = $2
    )
    SELECT COUNT(*)::int AS n,
           COALESCE(SUM(GREATEST(frido_carrier - frido_base, 0) + GREATEST(inv_freight - frido_carrier, 0)), 0)::float8 AS claim,
           COALESCE(SUM(frido_base), 0)::float8 AS card_cost,
           COALESCE(SUM(inv_freight), 0)::float8 AS billed
      FROM norm
     WHERE ${CLAIM_TIERS[tier]}
       AND GREATEST(frido_carrier - frido_base, 0) + GREATEST(inv_freight - frido_carrier, 0) > $3
  `, [courier, month, minAmount])

  const r = rows[0]
  if (!r || r.n === 0) throw new Error('nothing claimable for that courier/tier/month at this threshold')

  const { rows: out } = await query(pool, `
    INSERT INTO public.logistics_claims
      (courier_name, month_year, tier, shipment_count, claim_amount, status,
       ev_min_amount, ev_card_cost, ev_billed, ev_snapshot_at)
    VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8, now())
    ON CONFLICT (courier_name, tier, month_year) DO UPDATE SET
      shipment_count = EXCLUDED.shipment_count,
      claim_amount   = EXCLUDED.claim_amount,
      ev_min_amount  = EXCLUDED.ev_min_amount,
      ev_card_cost   = EXCLUDED.ev_card_cost,
      ev_billed      = EXCLUDED.ev_billed,
      ev_snapshot_at = now(),
      updated_at     = now()
    RETURNING *
  `, [courier, month, tier, r.n, r.claim, minAmount, r.card_cost, r.billed])
  return out[0]
}

async function updateClaim(pool, body) {
  const { id, status, creditedAmount, creditNote, notes } = body
  if (!id) throw new Error('id is required')
  const allowed = ['draft', 'filed', 'accepted', 'rejected', 'credited']
  if (status && !allowed.includes(status)) throw new Error(`unknown status: ${status}`)

  const { rows } = await query(pool, `
    UPDATE public.logistics_claims SET
      status          = COALESCE($2, status),
      credited_amount = COALESCE($3, credited_amount),
      credit_note     = COALESCE($4, credit_note),
      notes           = COALESCE($5, notes),
      -- Stamp the lifecycle dates automatically so aging is trustworthy.
      filed_on   = CASE WHEN $2 = 'filed' AND filed_on IS NULL THEN CURRENT_DATE ELSE filed_on END,
      settled_on = CASE WHEN $2 IN ('accepted','rejected','credited') AND settled_on IS NULL
                        THEN CURRENT_DATE ELSE settled_on END,
      updated_at = now()
     WHERE id = $1
    RETURNING *
  `, [id, status ?? null, creditedAmount ?? null, creditNote ?? null, notes ?? null])
  if (!rows.length) throw new Error(`claim ${id} not found`)
  return rows[0]
}

// Fills the caches before any user request, then keeps them filled.
//
// The cold path is ~56s — GROUPED alone is 29s of irreducible aggregation over 660k rows —
// so the goal is that a real request never triggers it. Refreshes at 90% of the TTL, which
// keeps the entry warm without a thundering herd of overlapping rebuilds.
//
// Failures are logged and retried on the next tick rather than thrown: a warm-up that cannot
// reach the database must not stop the server from serving other routes.
// Set on the first unfiltered request; read by the aggregate refresh script so the
// materialised cube is built from the same SQL the API would have run.
let UNFILTERED_CUBE_SQL = null

// Materialises the cube into public.lc_cube using EXACTLY the SQL an unfiltered request
// would run. Called by scripts/refresh-cost-aggregates.mjs after every invoice upload.
//
// Built beside the live table and swapped in a transaction, so a concurrent dashboard
// request never sees a half-built or missing table. Mirrors swap() in that script.
export async function buildCube(pool) {
  // Populate UNFILTERED_CUBE_SQL by running the SQL-building half of the handler.
  // Cheap: it returns before issuing the expensive queries.
  const noop = { status() { return this }, json() { return this } }
  await handler({ method: 'POST', body: { __cubeSqlOnly: true } }, noop)
  const sql = UNFILTERED_CUBE_SQL
  if (!sql) throw new Error('could not capture unfiltered cube SQL')

  const c = await pool.connect()
  // Same reason as in query() above: a checked-out client is outside pool.on('error'),
  // and this one holds the connection for the whole cube rebuild — minutes, not
  // milliseconds — so it is the most exposed of the two to a pooler drop.
  const onErr = e => console.error('[buildCube client]', e.message)
  c.on('error', onErr)
  try {
    await c.query('SET statement_timeout = 600000')
    await c.query('DROP TABLE IF EXISTS public.lc_cube_new')
    await c.query(`CREATE TABLE public.lc_cube_new AS ${sql}`)
    await c.query('ANALYZE public.lc_cube_new')
    await c.query('BEGIN')
    await c.query('DROP TABLE IF EXISTS public.lc_cube')
    await c.query('ALTER TABLE public.lc_cube_new RENAME TO lc_cube')
    await c.query('COMMIT')
    const { rows } = await c.query('SELECT COUNT(*)::int n FROM public.lc_cube')
    return rows[0].n
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    c.removeListener('error', onErr)
    c.release()
  }
}

let warmTimer = null
export async function prewarm() {
  const fakeRes = {
    status() { return this },
    json() { return this },
  }
  const t = Date.now()
  try {
    // MUST match the key the browser actually sends, or the warm entry is never read.
    //
    // cacheKey() skips nulls and empty arrays, so EMPTY_COST_FILTERS in src/App.jsx
    // collapses to {"billing":"all"}. Warming {scope:"b2c"} produced a DIFFERENT key, so
    // every real page load still paid the full cold build (~90s) and the tab appeared to
    // hang. Keep this in sync with EMPTY_COST_FILTERS.
    await handler({ method: 'POST', body: { billing: 'all' } }, fakeRes)
    // Also warm the bare-{} key: the static CDN generator and scripted callers post an
    // empty body.
    await handler({ method: 'POST', body: {} }, fakeRes)
    // ...and the key the UI produces once it applies its default Billing Period (the most
    // recent 6 uploaded months). cacheKey() includes a non-empty months array, so that is a
    // DIFFERENT key from {billing:"all"} — without warming it the tab pays the full ~90s
    // cold build on every first load, exactly the bug this prewarm exists to prevent.
    //
    // The month list is read from the ledger so this tracks new uploads automatically
    // rather than hard-coding a window that silently goes stale.
    try {
      const mr = await query(getCostPool(), `
        SELECT DISTINCT month_year AS m FROM public.logistics_invoices_b2c
         WHERE month_year IS NOT NULL ORDER BY 1`, [])
      const months = mr.rows.map(r => r.m).slice(-6)
      if (months.length) {
        await handler({ method: 'POST', body: { months, billing: 'all' } }, fakeRes)
      }
    } catch (e) {
      console.warn('[logistics-cost] default-window prewarm skipped:', e.message)
    }
    console.log(`[logistics-cost] cache warm in ${((Date.now() - t) / 1000).toFixed(1)}s`)
  } catch (e) {
    console.error('[logistics-cost] prewarm failed:', e.message)
  }
  // A prewarm that overruns is worse than no prewarm: it holds pool connections while it
  // runs, and real requests then fail with "timeout exceeded when trying to connect"
  // rather than merely being slow. Observed at 425s before the cube was materialised.
  // Warn loudly if it ever regresses past a sane budget.
  const warmSec = (Date.now() - t) / 1000
  if (warmSec > 90) {
    console.warn(`[logistics-cost] prewarm took ${warmSec.toFixed(0)}s — pool was held this long. ` +
      `Is public.lc_cube current? Run: node scripts/refresh-cost-aggregates.mjs`)
  }
  clearTimeout(warmTimer)
  warmTimer = setTimeout(prewarm, RESP_TTL_MS * 0.9)
  // Do not hold the process open on this timer alone.
  warmTimer.unref?.()
}

// ── Single-flight + concurrency cap for the aggregate request ──────────────────────
// On 29 Oct several identical cold-cache requests each ran the full-ledger scans at once, which
// starved the shared Supabase database (PostgREST 503, "Couldn't load your profile"). The
// response cache only helps AFTER the first request finishes, so:
//   1. identical requests (same cacheKey) wait for the one already running, then read its cache entry;
//   2. at most LC_MAX_BUILDS (default 2) different aggregate requests run at a time per instance;
//      the rest queue instead of piling more scans onto the database.
// Only the plain aggregate request (no `action`) is guarded; claims, export and invalidate are not.
const MAX_BUILDS = Math.max(1, Number(process.env.LC_MAX_BUILDS) || 2)
const inflight = new Map()
let activeBuilds = 0
const buildQueue = []

async function acquireBuildSlot() {
  if (activeBuilds < MAX_BUILDS) { activeBuilds++; return }
  await new Promise(resolve => buildQueue.push(resolve))
}
function releaseBuildSlot() {
  const next = buildQueue.shift()
  if (next) next()          // hand the slot straight over; activeBuilds stays the same
  else activeBuilds--
}

export default async function handler(req, res) {
  const f = req.body || {}
  if (req.method !== 'POST' || f.action) return handlerCore(req, res)
  const key = cacheKey(f)
  // A waiter re-checks after each wait: if the running request succeeded its response is now in
  // respCache and handlerCore returns it without touching the database; if it failed, the next
  // waiter becomes the single runner instead of every waiter retrying together.
  while (inflight.has(key)) await inflight.get(key)
  const hit = respCache.get(key)
  if (hit && Date.now() - hit.at < RESP_TTL_MS) return handlerCore(req, res)
  let done
  inflight.set(key, new Promise(resolve => { done = resolve }))
  try {
    await acquireBuildSlot()
    try { return await handlerCore(req, res) } finally { releaseBuildSlot() }
  } finally {
    inflight.delete(key)
    done()
  }
}

async function handlerCore(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })

  const f = req.body || {}
  const pool = getCostPool()

  // Cache hit short-circuits everything below. Claim mutations are excluded (handled next)
  // because they must always reach the database.
  if (f.action !== 'fileClaim' && f.action !== 'updateClaim') {
    const hit = respCache.get(cacheKey(f))
    if (hit && Date.now() - hit.at < RESP_TTL_MS) {
      return res.status(200).json(hit.body)
    }
  }

  // Drops both caches. Called after an invoice upload + aggregate refresh so the next
  // request rebuilds, instead of serving stale numbers until the TTL expires.
  if (f.action === 'invalidate') {
    respCache.clear()
    refCache = null
    heavyMemo.clear()
    return res.status(200).json({ ok: true, invalidated: true })
  }

  // ── Raw AWB-level export ────────────────────────────────────────────────────────
  // Streams the underlying invoice rows rather than any aggregate, so a finance query that
  // the dashboard does not answer can be settled in a spreadsheet.
  //
  // MONTHS ARE REQUIRED for b2c. That ledger holds 14.7 lakh rows; a single month is ~3.1
  // lakh, which a browser can turn into a CSV, while the whole table is ~280 MB and exceeds
  // Excel's own 10,48,576-row ceiling — the file would download and then not open. Refusing
  // is better than handing over something unusable. b2b (2,422 rows) and tpl (47) are small
  // enough to send whole, so months are optional there.
  //
  // SELECT *: a RAW export should be raw. Naming columns here would mean editing this file
  // every time the ledger gains one, and the column that gets forgotten is always the one
  // someone needs.
  if (f.action === 'rawExport') {
    const SRC = {
      b2c: { table: 'logistics_invoices_b2c', monthCol: 'month_year', order: 'month_year DESC, id', requireMonths: true },
      b2b: { table: 'logistics_invoices_b2b', monthCol: 'month_year', order: 'month_year DESC, id', requireMonths: false },
      tpl: { table: 'logistics_costs_3pl',    monthCol: 'month_year', order: 'month_year DESC, id', requireMonths: false },
    }
    const src = SRC[f.scope]
    if (!src) return res.status(400).json({ error: `unknown scope "${f.scope}"` })

    const months = Array.isArray(f.months) ? f.months.filter(m => typeof m === 'string' && /^\d{4}-\d{2}$/.test(m)) : []
    if (src.requireMonths && !months.length) {
      return res.status(400).json({ error: 'Select at least one billing month before exporting raw B2C rows — the full ledger is too large to export in one file.' })
    }
    // Hard ceiling even with months chosen: eight months of B2C would still be 14 lakh rows.
    // Reported to the caller rather than silently truncating, so a partial file can never be
    // mistaken for a complete one.
    const CAP = 600000
    try {
      const where = months.length ? `WHERE ${src.monthCol} = ANY($1)` : ''
      const params = months.length ? [months] : []
      const { rows: cnt } = await pool.query(`SELECT COUNT(*)::int n FROM public.${src.table} ${where}`, params)
      if (cnt[0].n > CAP) {
        return res.status(400).json({ error: `${cnt[0].n.toLocaleString('en-IN')} rows selected, over the ${CAP.toLocaleString('en-IN')} export limit. Narrow the billing months and try again.` })
      }
      const { rows } = await pool.query(
        `SELECT * FROM public.${src.table} ${where} ORDER BY ${src.order}`, params)
      return res.status(200).json({ ok: true, scope: f.scope, months, rows })
    } catch (e) {
      console.error('[logistics-cost rawExport]', e.message)
      return res.status(500).json({ error: e.message })
    }
  }

  // Claim mutations share this endpoint so the dashboard needs only one route.
  if (f.action === 'fileClaim' || f.action === 'updateClaim') {
    try {
      const claim = f.action === 'fileClaim'
        ? await fileClaim(pool, f)
        : await updateClaim(pool, f)
      return res.status(200).json({ ok: true, claim })
    } catch (e) {
      console.error('[logistics-cost claim]', e.message)
      return res.status(400).json({ error: e.message })
    }
  }

  try {
    // ── Build the filtered base CTE ──
    // No unit detection: every courier now uploads kilograms (verified — zero rows above
    // 500 kg across all 664,926, and Delhivery's max is 155 kg). The old per-courier
    // gram normalisation is gone; weights are read as stored.
    const params = []
    // Only the five real courier zones. The ledger also holds a handful of malformed
    // values ("North", "West" — 161 rows, 0.025% of volume, ₹25,444) that are city
    // names rather than zones; they have no rate card and were showing as empty bars
    // in the zone chart. Excluded at source so every KPI, chart and table agrees.
    const where = [
      // Negative and zero costs are kept (floored to 0 below) so the shipment still
      // counts; only a missing value is excluded.
      "i.total_cost IS NOT NULL",
      `(${ZONE_MAP_SQL('i.zone')}) IS NOT NULL`,
      // Physical-plausibility guard. Currently matches zero rows (max in the ledger is
      // 198 kg), but it is cheap insurance: a partial gram->kg conversion previously
      // left 2,416 rows claiming "139,840 kg" for a ₹3,673 parcel, which silently wrecked
      // every ₹/kg figure. If that recurs, those rows drop out instead of distorting the
      // dashboard.
      `i.charged_weight_courier <= ${MAX_PLAUSIBLE_PARCEL_KG}`,
    ]
    const add = (sql, val) => { params.push(val); where.push(sql.replace('$?', '$' + params.length)) }

    if (f.months?.length) add('i.month_year = ANY($?)', f.months)
    if (f.zones?.length) add('i.zone = ANY($?)', f.zones)
    // Filter on the SAME collapsed grouping the chart displays — otherwise picking
    // "Reverse" in the slicer would match only literal 'Reverse' rows and silently
    // drop the RVP and DTO shipments folded into that bar.
    if (f.modes?.length) {
      add(`CASE
             WHEN upper(i.shipment_mode) = 'RTO' THEN 'RTO'
             WHEN upper(i.shipment_mode) IN ('REVERSE','RVP','DTO') THEN 'Reverse'
             WHEN upper(i.shipment_mode) = 'FORWARD' THEN 'Forward'
             ELSE COALESCE(i.shipment_mode, 'Unknown')
           END = ANY($?)`, f.modes)
    }
    if (f.payments?.length) add('i.payment_mode = ANY($?)', f.payments)
    if (f.couriers?.length) add('i.courier_name = ANY($?)', f.couriers)
    if (f.accountTypes?.length) add('i.courier_account_type = ANY($?)', f.accountTypes)
    if (f.destCity) add('i.destination_city = $?', f.destCity)

    // Pickup city. Matched on INITCAP(TRIM(...)) because the ledger stores the same
    // warehouse under several spellings — Hoskote/hoskote and Gurgaon/gurgaon/Gurugram —
    // and an exact match would return only part of a site's volume. Normalising folds
    // 2,210 raw values to 2,082 (Hoskote alone: 30,454 + 3,783 rows).
    //
    // Gurugram and Gurgaon stay SEPARATE: they are the same city but arrive as different
    // strings, and merging them here would need a synonym map that the options query would
    // also have to share. The dropdown lists both, so neither is hidden.
    if (f.originCity) add(`INITCAP(TRIM(i.origin_city)) = $?`, f.originCity)


    // Keys must match WEIGHT_BANDS in src/LogisticsCostPage.jsx exactly: the UI sends the
    // key and this is the only place it becomes a filter, so a key in one and not the
    // other silently returns the UNFILTERED set rather than erroring.
    const bandClauses = {
      '0-1': 'cw >= 0 AND cw < 1',
      '1-2': 'cw >= 1 AND cw < 2',
      '2-5': 'cw >= 2 AND cw < 5',
      '5-10': 'cw >= 5 AND cw < 10',
      '10-15': 'cw >= 10 AND cw < 15',
      '15-20': 'cw >= 15 AND cw < 20',
      '20-30': 'cw >= 20 AND cw < 30',
      '30-50': 'cw >= 30 AND cw < 50',
      '50+': 'cw >= 50',
    }
    const postFilters = []
    if (f.band && bandClauses[f.band]) postFilters.push(bandClauses[f.band])
    // Exact billable slab (0.5, 1, 2 ... kg) — distinct from the BAND filter above, which
    // covers a range.
    //
    // Derived from cw (charged_weight_courier), NOT dw. This must match how
    // public.lc_slab_costs is built in scripts/refresh-cost-aggregates.mjs, because that
    // table is what the visible "cost by weight slab" figures come from. Using SLAB_SQL
    // here (which is dw-based) made the filter disagree with the dropdown by ~10k rows:
    // slab 2 kg returned 124,891 while the option said 127,312.
    //
    // Belongs in postFilters, not `where`: cw is aliased by the normalisation CTE and does
    // not exist on the raw table, so `where` would throw "column cw does not exist".
    //
    // postFilters carries no bind params, so the value is coerced and range-checked before
    // interpolation — it can only ever become a bare numeric literal.
    if (f.exactSlab != null && f.exactSlab !== '') {
      const sl = Number(f.exactSlab)
      if (Number.isFinite(sl) && sl > 0 && sl <= MAX_PLAUSIBLE_PARCEL_KG) {
        postFilters.push(`(CASE WHEN cw <= 0.5 THEN 0.5 ELSE CEIL(cw) END) = ${sl}`)
      }
    }
    // Billing accuracy compares two columns, so it also belongs after normalisation.
    // Overbilled/Clean must use the SAME slab-based comparison the KPIs report, or the
    // slicer would disagree with the numbers it is meant to filter.
    //
    // COALESCE(dw, 0) matters: declared_weight_frido is NULL on 17,499 Delhivery rows,
    // and SQL three-valued logic makes NOT(NULL) evaluate to NULL — so without this
    // those rows were dropped from BOTH buckets and over + clean didn't sum to the
    // total. Treating a missing declared weight as 0 puts them in "Clean", which is
    // right: with no declared weight there is nothing proven against the courier.
    // Claim gap uses cw_raw, the courier's OWN charged weight: cw carries the
    // declared-weight fallback, and comparing our weight to our weight would make the
    // gap zero by construction.
    const slabOver = `${SLAB_OF('cw_raw')} - ${SLAB_OF('COALESCE(dw, 0)')} > 0.001 AND COALESCE(dw, 0) > 0`
    if (f.billing === 'over') postFilters.push(slabOver)
    if (f.billing === 'ok') postFilters.push(`NOT (${slabOver})`)

    // ── Surcharge rates, per courier per month ──
    // The rate card prices BASE FREIGHT only, but three couriers add a fuel surcharge and
    // other charges on top, and those are a real part of what we owe. Comparing a
    // base-only entitlement against a base-only invoice hides them from both sides, so the
    // section understates the true bill.
    //
    // The rate is derived from the courier's OWN invoices — sum(surcharge)/sum(freight) per
    // courier per month — because no contract sheet covers every partner and the invoices
    // are the authority on what was actually applied. Weighted (sum ÷ sum) rather than a
    // mean of per-row ratios, so a ₹20 parcel cannot outvote a ₹2,000 one.
    //
    // PER MONTH, not a single blended rate: Bluedart's other-charge load moved 7.1% → 13.3%
    // across Apr–Jul and Bluedart B2B's surcharge moved 40.9% → 57.9%. One blended figure
    // would misprice every month except the average.
    //
    // Six couriers bill a single all-in number (total_cost = freight_charge on 100% of
    // rows), so their rate is legitimately 0 — their surcharge is already inside the
    // freight they invoiced, and grossing it up again would double-count.
    // Derived from (ex-GST total ÷ freight) − 1, NOT from summing the surcharge and
    // other_charge columns. Those two columns do not always account for the whole gap
    // between freight and total: for Delhivery they sum to 6.3% while the real ex-GST
    // add-on load is 20.0%, so column-summing would under-gross the entitlement and
    // manufacture a false overcharge. The total is the authority on what was billed.
    //
    // Six couriers bill a single all-in number (total = freight on 100% of rows), so their
    // rate falls out as 0 naturally — their surcharge is already inside that freight, and
    // grossing it up again would double-count.
    // Reads a PRE-COMPUTED table, not an inline aggregate.
    //
    // As a CTE this scanned and grouped the entire ledger, and because it lives inside BASE —
    // which four separate queries expand — a single page load re-derived it four times. That
    // was ~20s of GROUPED's 31.5s: the query shape alone measures 10s standalone.
    //
    // Rebuilt only by scripts/refresh-cost-aggregates.mjs, run after an invoice upload.
    // Nothing here triggers it: a filter change or reload must never recompute it.
    const RATES = `
      rates AS (SELECT courier_name, month_year, addon_rate FROM public.lc_addon_rate)`

    const BASE = `
      WITH ${RATES},
      norm AS (
        SELECT
          i.month_year, i.courier_name,
          -- MAPPED zone, not raw: region-named rows (West, South, EAST, ROI, ...) now pass
          -- the guard, so they must also GROUP under the zone they bill as.
          (${ZONE_MAP_SQL('i.zone')}) AS zone,
          i.shipment_mode, i.payment_mode,
          i.courier_account_type, i.destination_city, i.origin_city,
          -- Shipment mode, collapsed to the three legs that matter commercially: freight
          -- that carries revenue, goods coming back from the customer (Reverse: RVP/DTO),
          -- and goods that never reached them (RTO). RTO is kept separate because it prices
          -- differently — ~90% of forward, and for the bundling couriers it arrives on the
          -- same invoice row as the forward leg.
          --
          -- NOTE: this grouping is for REPORTING. The rate card prices RTO on its own
          -- terms; do not reuse this as a pricing key.
          CASE
            WHEN upper(i.shipment_mode) = 'RTO' THEN 'RTO'
            WHEN upper(i.shipment_mode) IN ('REVERSE', 'RVP', 'DTO') THEN 'Reverse'
            WHEN upper(i.shipment_mode) = 'FORWARD' THEN 'Forward'
            ELSE COALESCE(i.shipment_mode, 'Unknown')
          END AS mode_group,
          -- Same value under a second name: mode_group reads naturally for the KPI
          -- breakdowns, leg_group for the per-leg cost comparison. Aliased rather than
          -- duplicated so the two can never drift apart.
          CASE
            WHEN upper(i.shipment_mode) = 'RTO' THEN 'RTO'
            WHEN upper(i.shipment_mode) IN ('REVERSE', 'RVP', 'DTO') THEN 'Reverse'
            WHEN upper(i.shipment_mode) = 'FORWARD' THEN 'Forward'
            ELSE COALESCE(i.shipment_mode, 'Unknown')
          END AS leg_group,
          -- Ex-GST so Delhivery is comparable with the other couriers. See exGst().
          ${COST_FLOOR(exGst('i.total_cost::float8', 'i.freight_charge::float8', 'i.surcharge::float8', 'i.other_charge::float8'))} AS cost,
          i.freight_charge::float8 AS inv_freight,
          i.surcharge::float8  AS surcharge,
          i.shipment_value::float8 AS ship_value,
          -- Rate-card pricing written by scripts/price-ledger.mjs:
          --   frido_billed_cost  = card rate on OUR declared weight (entitlement)
          --   frido_carrier_cost = same card on the COURIER's charged weight (control)
          -- The gap between them is freight charged for weight we did not ship.
          i.frido_billed_cost::float8  AS frido_base,
          i.frido_addl_charges::float8 AS frido_addl,
          i.frido_total_cost::float8   AS frido_total,
          i.frido_carrier_cost::float8 AS frido_carrier,
          -- Entitlement GROSSED UP by the courier's own surcharge rate for that month, so
          -- it is comparable with the all-in invoice rather than with base freight only.
          -- COALESCE(rate, 0) leaves the all-in couriers untouched: their surcharge is
          -- already inside the freight they billed, so multiplying again would double it.
          (i.frido_billed_cost::float8  * (1 + COALESCE(r.addon_rate, 0))) AS frido_base_allin,
          (i.frido_carrier_cost::float8 * (1 + COALESCE(r.addon_rate, 0))) AS frido_carrier_allin,
          COALESCE(r.addon_rate, 0)::float8 AS addon_rate,
          -- The courier's OWN weight-dispute annotation, parsed from the remarks blob.
          -- Only Bluedart writes these (42,264 rows). Where it says "wrong weight
          -- charged" our independent slab analysis agrees on 100% of 36,168 rows, and
          -- where it says "under weight charged" we agree on 0% — two unrelated methods
          -- reaching the same verdict, which makes this the strongest claim tier: the
          -- courier has already conceded the error in writing.
          CASE
            WHEN i.rmk_weight_dispute ILIKE '%wrong weight charged%' THEN 'admitted'
            WHEN i.rmk_weight_dispute ILIKE '%under charged%'        THEN 'admitted'
            ELSE NULL
          END AS courier_admits,
          -- Read as stored: all couriers upload kilograms as of the Aug 2026 reupload.
          -- Falls back to our declared weight when the courier uploaded a zero, so those
          -- shipments still get a billable slab and a per-kg figure.
          ${CW_OR_OURS('i.charged_weight_courier::float8', 'i.declared_weight_frido::float8')} AS cw,
          -- Raw charged weight, kept for the claim comparison: substituting our weight
          -- there would zero out the very gap a claim measures.
          i.charged_weight_courier::float8 AS cw_raw,
          i.declared_weight_frido::float8  AS dw
        FROM public.logistics_invoices_b2c i
        LEFT JOIN rates r ON r.courier_name = i.courier_name
                         AND r.month_year  = i.month_year
        WHERE ${where.join(' AND ')}
      ),
      base AS (
        SELECT *,
               ${SLAB_SQL} AS slab,
               -- Both weights rounded to their BILLABLE SLAB before differencing.
               -- Couriers charge per slab, not per gram, so a raw kg difference
               -- overstates the problem: a 0.60 kg parcel billed at 0.72 kg is a 0.12 kg
               -- raw gap but both land in the 1 kg slab, so the invoice is identical and
               -- there is nothing to dispute. Slab-differencing drops those false
               -- positives (196,781 flagged rows -> 127,522) while raising real excess
               -- weight (181,975 kg -> 204,073 kg), because a slab crossing costs a
               -- whole slab.
               -- COALESCE so a NULL declared weight yields a 0 slab rather than a NULL
               -- gap (NULL would silently drop the row from every FILTER below).
               -- cw_raw, not cw: see slabOver.
               (${SLAB_OF('cw_raw')} - ${SLAB_OF('COALESCE(dw, 0)')}) AS gap,
               ${SLAB_OF('cw')} AS cw_slab,
               ${SLAB_OF('COALESCE(dw, 0)')} AS dw_slab,
               -- Materialised so GROUPING SETS can group on it like any other column.
               CASE WHEN cw < 1 THEN '0 – 1 kg'
                    WHEN cw < 2 THEN '1 – 2 kg'
                    WHEN cw < 5 THEN '2 – 5 kg'
                    WHEN cw < 10 THEN '5 – 10 kg'
                    WHEN cw < 15 THEN '10 – 15 kg'
                    WHEN cw < 20 THEN '15 – 20 kg'
                    WHEN cw < 30 THEN '20 – 30 kg'
                    WHEN cw < 50 THEN '30 – 50 kg'
                    ELSE '50 kg +' END AS band
          FROM norm
         WHERE cw > 0
         ${postFilters.length ? 'AND ' + postFilters.map(c => `(${c})`).join(' AND ') : ''}
      )
    `

    // ── 3. Every dimension in ONE pass via GROUPING SETS ──
    // Nine concurrent full-table scans exhausted the connection pool. GROUPING SETS
    // reads the table once and emits the grand total plus every breakdown as labelled
    // rows, so this is a single short query instead of nine competing ones — which is
    // both the correctness fix and ~9x less database work.
    // ── Can this request be answered from the materialised cube? ──
    //
    // The cube is grouped by (courier, zone, mode, month, payment, acct, is_overbilled,
    // slab, band). A filter on any of those dimensions is just a WHERE on the cube, so the
    // rolled-up answer stays exact. Anything else — city filters, the band/slab post
    // filters, billing=over/ok — needs per-shipment detail the cube does not carry, and
    // those requests fall back to scanning the ledger.
    //
    // This matters for the DEFAULT page load, not just the unfiltered one: the UI opens on
    // the most recent 6 billing months, which is a months filter. Serving only the
    // no-filter case left that first load on the slow path, which is where the tab was
    // timing out.
    const cubeDims = []
    const cubeParams = []
    const cubeAdd = (col, val) => { cubeParams.push(val); cubeDims.push(`${col} = ANY($${cubeParams.length})`) }
    // Only dimensions the cube stores VERBATIM. zone and mode are deliberately absent:
    // the ledger holds raw values the base query rewrites before grouping (zone via
    // ZONE_MAP_SQL, which folds 'North'/'EAST'/'ROI' into the lettered zones; mode via
    // the RTO/Reverse/Forward collapse). The cube stores the mapped result, so comparing
    // a raw filter value against it matches nothing and returns a silent zero rather than
    // an error. Those filters take the live path, where the same mapping is applied to
    // both sides.
    if (f.months?.length) cubeAdd('month', f.months)
    if (f.payments?.length) cubeAdd('payment', f.payments)
    if (f.couriers?.length) cubeAdd('courier_name', f.couriers)
    if (f.accountTypes?.length) cubeAdd('acct', f.accountTypes)

    // Every filter the request carries must be expressible on the cube. Comparing counts
    // is what makes this safe: if any filter was added to `params` that did NOT map to a
    // cube dimension above, the counts differ and we take the live path rather than
    // silently ignoring that filter.
    const cubeUsable = postFilters.length === 0 && cubeParams.length === params.length
    const cubeWhere = cubeDims.length ? `WHERE ${cubeDims.join(' AND ')}` : ''
    const cubeIsUnfiltered = cubeUsable

    const GROUPED = `
      ${BASE}
      SELECT
        CASE
          WHEN GROUPING(zone) = 0 THEN 'zone'
          WHEN GROUPING(mode_group) = 0 THEN 'mode'
          WHEN GROUPING(month_year) = 0 THEN 'month'
          WHEN GROUPING(courier_name) = 0 THEN 'courier'
          WHEN GROUPING(payment_mode) = 0 THEN 'pay'
          WHEN GROUPING(courier_account_type) = 0 THEN 'acct'
          WHEN GROUPING(band) = 0 THEN 'band'
          ELSE 'total'
        END AS dim,
        COALESCE(zone, mode_group, month_year, courier_name,
                 payment_mode, courier_account_type, band, 'ALL')::text AS key,
        COUNT(*)::int              AS n,
        SUM(cost)::float8          AS cost,
        SUM(cw)::float8            AS wt,
        SUM(dw)::float8            AS decl_wt,
        SUM(ship_value)::float8    AS value,
        SUM(surcharge)::float8     AS surcharge,
        COUNT(*) FILTER (WHERE gap > 0.001 AND COALESCE(dw, 0) > 0)::int AS over_n,
        -- Mirror of over_n: the charged slab sits BELOW the slab our declared weight
        -- earns. gap is already slab-minus-slab, so a negative gap is exactly this and
        -- needs no second expression. Not a saving — it usually means our declared
        -- weight is overstated, which is a catalogue problem rather than a courier one,
        -- so it is shown beside over_n rather than netted against it.
        COUNT(*) FILTER (WHERE gap < -0.001 AND COALESCE(dw, 0) > 0)::int AS under_n,
        COALESCE(SUM(gap) FILTER (WHERE gap > 0.001 AND COALESCE(dw, 0) > 0), 0)::float8 AS over_kg,
        -- Recoverable split by CAUSE, per dimension. The two need different remedies:
        --   inflation   = courier billed a heavier weight than we shipped (weight dispute)
        --   unexplained = billed above their own card even at their own weight (rate dispute)
        COALESCE(SUM(GREATEST(frido_carrier - frido_base, 0)), 0)::float8 AS rec_infl,
        COALESCE(SUM(GREATEST(inv_freight - frido_carrier, 0)), 0)::float8 AS rec_unexp,
        -- Courier-admitted subset of the weight claim. This is not additional money —
        -- it is the portion of rec_infl the courier has already conceded in writing,
        -- so it must never be added to a claim total, only shown as its strongest part.
        COUNT(*) FILTER (WHERE courier_admits = 'admitted')::int AS rec_admit_n,
        COALESCE(SUM(GREATEST(frido_carrier - frido_base, 0)) FILTER (WHERE courier_admits = 'admitted'), 0)::float8 AS rec_admit,
        -- Claimable at the practical filing threshold. Below ~10 rupees per shipment the
        -- admin cost of a claim exceeds the recovery; a 10-rupee floor keeps 94.4% of the
        -- value in 175k of 256k rows, so the register stays a work queue not a data dump.
        COUNT(*) FILTER (WHERE GREATEST(frido_carrier - frido_base, 0) + GREATEST(inv_freight - frido_carrier, 0) > 10)::int AS claimable_n,
        COALESCE(SUM(GREATEST(frido_carrier - frido_base, 0) + GREATEST(inv_freight - frido_carrier, 0))
                 FILTER (WHERE GREATEST(frido_carrier - frido_base, 0) + GREATEST(inv_freight - frido_carrier, 0) > 10), 0)::float8 AS claimable_rs,
        -- Reverse-leg share, an operational-quality signal per courier.
        COUNT(*) FILTER (WHERE mode_group <> 'Forward')::int AS reverse_n,
        -- Excess valued at each shipment's own effective rate, not a blended one.
        -- The denominator is the CHARGED SLAB, matching the slab-based gap above, so
        -- rate x excess-slabs is internally consistent.
        COALESCE(SUM((cost / NULLIF(cw_slab, 0)) * gap) FILTER (WHERE gap > 0.001 AND COALESCE(dw, 0) > 0), 0)::float8 AS over_cost,
        -- slab_n / slab_kg / slab_cost removed (Oct 2026). They measured the same weight
        -- overbilling as over_n / over_kg / over_cost directly above, but subtracted a
        -- ROUNDED slab from a RAW weight (cw - dw_slab) where over_* differences two slabs
        -- (SLAB_OF(cw_raw) - SLAB_OF(dw)). Mixing the units put the two 9% apart on identical
        -- rows (zone E: over_kg 8,862 vs slab_kg 8,152) while claiming to measure one thing.
        -- Nothing rendered them — the chain ended at an unread kpis field — so deleting the
        -- duplicate was safer than repairing it into a second name for over_*, which would
        -- have been free to drift again. One definition, in one place, is the fix.
        -- Rate-card variance
        COALESCE(SUM(frido_base), 0)::float8      AS rc_entitled,
        COALESCE(SUM(frido_carrier), 0)::float8   AS rc_carrier,
        -- All-in figures: entitlement and control with each courier's own monthly surcharge
        -- applied, so they can be set against total_cost instead of base freight.
        COALESCE(SUM(frido_base_allin), 0)::float8    AS rc_entitled_allin,
        COALESCE(SUM(frido_carrier_allin), 0)::float8 AS rc_carrier_allin,
        -- The surcharge WE owe on our own entitlement — what the card-only figure omits.
        COALESCE(SUM(frido_base_allin - frido_base), 0)::float8 AS rc_entitled_surcharge,
        -- Invoiced surcharge + other, so the two sides of the comparison are visible.
        COALESCE(SUM(cost - inv_freight), 0)::float8 AS inv_addons,
        COALESCE(SUM(frido_total), 0)::float8     AS rc_total,
        COALESCE(SUM(inv_freight), 0)::float8     AS inv_freight,
        COUNT(frido_base)::int                    AS rc_priced,
        -- Rows where the courier's own card, at their own weight, still under-runs the
        -- invoice: that is an overcharge the rate card cannot explain.
        COUNT(*) FILTER (WHERE frido_carrier IS NOT NULL AND inv_freight - frido_carrier > 0.5)::int AS rc_over_n,
        COALESCE(SUM(inv_freight - frido_carrier) FILTER (WHERE frido_carrier IS NOT NULL AND inv_freight - frido_carrier > 0.5), 0)::float8 AS rc_over_cost,
        -- Weight inflation: card priced at their weight minus card priced at ours.
        COALESCE(SUM(frido_carrier - frido_base) FILTER (WHERE frido_carrier IS NOT NULL AND frido_carrier > frido_base), 0)::float8 AS rc_infl_cost,
        COUNT(*) FILTER (WHERE frido_carrier IS NOT NULL AND frido_carrier - frido_base > 0.5)::int AS rc_infl_n,
        -- Deliveries where freight eats more than a quarter of the order value. These
        -- are the shipments that destroy contribution margin regardless of rate card.
        COUNT(*) FILTER (WHERE ship_value > 0 AND cost > 0.25 * ship_value)::int AS margin_killer_n,
        COALESCE(SUM(cost) FILTER (WHERE ship_value > 0 AND cost > 0.25 * ship_value), 0)::float8 AS margin_killer_cost
      FROM base
      GROUP BY GROUPING SETS (
        (), (zone), (mode_group), (month_year),
        (courier_name), (payment_mode), (courier_account_type), (band)
      )
    `

    // GROUPED, served from the materialised cube.
    //
    // Every measure below is a plain SUM of a column the cube already aggregated, because
    // each one is additive: summing per-(courier,zone,mode,month,payment,acct,slab,band)
    // subtotals gives the same answer as evaluating the FILTER against all 1.1M raw rows.
    // The per-row predicates (gap > 0.001, frido_carrier > frido_base, ...) were applied
    // when the cube was built, so they must NOT be repeated here.
    //
    // Dimensions match the cube's columns; GROUPING SETS are unchanged, so the result is
    // row-for-row identical to the live GROUPED query.
    const GROUPED_CUBE = `
      SELECT
        CASE
          WHEN GROUPING(zone) = 0 THEN 'zone'
          WHEN GROUPING(mode) = 0 THEN 'mode'
          WHEN GROUPING(month) = 0 THEN 'month'
          WHEN GROUPING(courier_name) = 0 THEN 'courier'
          WHEN GROUPING(payment) = 0 THEN 'pay'
          WHEN GROUPING(acct) = 0 THEN 'acct'
          WHEN GROUPING(band) = 0 THEN 'band'
          ELSE 'total'
        END AS dim,
        COALESCE(zone, mode, month, courier_name,
                 payment, acct, band, 'ALL')::text AS key,
        COALESCE(SUM(n), 0)::int                      AS n,
        COALESCE(SUM(cost), 0)::float8                AS cost,
        COALESCE(SUM(wt), 0)::float8                  AS wt,
        COALESCE(SUM(decl_wt), 0)::float8             AS decl_wt,
        COALESCE(SUM(value), 0)::float8               AS value,
        COALESCE(SUM(surcharge), 0)::float8           AS surcharge,
        COALESCE(SUM(over_n), 0)::int                 AS over_n,
        COALESCE(SUM(under_n), 0)::int                AS under_n,
        COALESCE(SUM(over_kg), 0)::float8             AS over_kg,
        COALESCE(SUM(rec_infl), 0)::float8            AS rec_infl,
        COALESCE(SUM(rec_unexp), 0)::float8           AS rec_unexp,
        COALESCE(SUM(rec_admit_n), 0)::int            AS rec_admit_n,
        COALESCE(SUM(rec_admit), 0)::float8           AS rec_admit,
        COALESCE(SUM(claimable_n), 0)::int            AS claimable_n,
        COALESCE(SUM(claimable_rs), 0)::float8        AS claimable_rs,
        COALESCE(SUM(reverse_n), 0)::int              AS reverse_n,
        COALESCE(SUM(over_cost), 0)::float8           AS over_cost,
        COALESCE(SUM(rc_entitled), 0)::float8         AS rc_entitled,
        COALESCE(SUM(rc_carrier), 0)::float8          AS rc_carrier,
        COALESCE(SUM(rc_entitled_allin), 0)::float8   AS rc_entitled_allin,
        COALESCE(SUM(rc_carrier_allin), 0)::float8    AS rc_carrier_allin,
        COALESCE(SUM(rc_entitled_surcharge), 0)::float8 AS rc_entitled_surcharge,
        COALESCE(SUM(inv_addons), 0)::float8          AS inv_addons,
        COALESCE(SUM(rc_total), 0)::float8            AS rc_total,
        COALESCE(SUM(inv_freight), 0)::float8         AS inv_freight,
        COALESCE(SUM(rc_priced), 0)::int              AS rc_priced,
        COALESCE(SUM(rc_over_n), 0)::int              AS rc_over_n,
        COALESCE(SUM(rc_over_cost), 0)::float8        AS rc_over_cost,
        COALESCE(SUM(rc_infl_cost), 0)::float8        AS rc_infl_cost,
        COALESCE(SUM(rc_infl_n), 0)::int              AS rc_infl_n,
        COALESCE(SUM(margin_killer_n), 0)::int        AS margin_killer_n,
        COALESCE(SUM(margin_killer_cost), 0)::float8  AS margin_killer_cost
      FROM public.lc_cube
      ${cubeWhere}
      GROUP BY GROUPING SETS (
        (), (zone), (mode), (month),
        (courier_name), (payment), (acct), (band)
      )
    `

    // ── Like-for-like courier comparison ──
    // Per-shipment averages are not comparable across couriers because each carries a
    // different weight and zone mix. This holds BOTH constant — forward parcels only,
    // grouped by (zone, weight slab) — and reports each courier's average within the
    // cell, so the numbers can actually be set side by side. A courier only appears in
    // a cell where it has enough shipments to be meaningful.
    const lflQ = () => query(pool, `
      ${BASE}
      -- RTO is the RETURN LEG ONLY here. For couriers flagged is_rto_bundle the invoice row
      -- is forward + return in one line (measured: row/forward = 1.80-2.00, so net of the
      -- forward the return leg is ~0.90x forward, matching the contracts). Comparing that raw
      -- row against a return-only courier would make the bundlers look ~2x dearer on RTO —
      -- an artefact of the billing convention, not a price difference. Bluedart (0.72x) and
      -- Urbanbolt (0.90x) already bill the return alone and must NOT be netted, or their RTO
      -- cost would go negative.
      --
      -- The netting joins are RESTRICTED TO RTO ROWS (leg_group = 'RTO' in the join
      -- condition, not just the CASE). Only ~24k of 664k rows are RTO, so this keeps the
      -- lookup off the other 96% — wrapping base in a subquery to compute it for every row
      -- pushed this query past the statement timeout.
      , fwdmed AS (SELECT courier_name, zone, acct, slab, fwd_t FROM public.lc_fwd_median),
        prof AS (SELECT courier_name FROM public.lc_courier_profile WHERE is_rto_bundle)
      SELECT base.zone,
             CASE WHEN base.cw < 1 THEN '0 – 1 kg'
                  WHEN base.cw < 2 THEN '1 – 2 kg'
                  WHEN base.cw < 5 THEN '2 – 5 kg'
                  WHEN base.cw < 10 THEN '5 – 10 kg'
                  WHEN base.cw < 15 THEN '10 – 15 kg'
                  WHEN base.cw < 20 THEN '15 – 20 kg'
                  WHEN base.cw < 30 THEN '20 – 30 kg'
                  WHEN base.cw < 50 THEN '30 – 50 kg'
                  ELSE '50 kg +' END AS band,
             ${SLAB_OF('base.cw')} AS slab,
             -- Leg is a returned dimension now, not a hard-coded Forward filter, so the UI
             -- can compare couriers on reverse and RTO legs too. A courier that is cheapest
             -- outbound is not necessarily cheapest on returns.
             base.leg_group AS leg,
             base.courier_name,
             COUNT(*)::int AS n,
             -- GREATEST(...,0) guards the rare cell priced below forward.
             AVG(CASE WHEN fm.fwd_t IS NOT NULL THEN GREATEST(base.cost - fm.fwd_t, 0)
                      ELSE base.cost END)::float8 AS avg_cost,
             (SUM(CASE WHEN fm.fwd_t IS NOT NULL THEN GREATEST(base.cost - fm.fwd_t, 0)
                       ELSE base.cost END) / NULLIF(SUM(base.cw), 0))::float8 AS cpk
        FROM base
        LEFT JOIN prof pr ON base.leg_group = 'RTO' AND pr.courier_name = base.courier_name
        LEFT JOIN fwdmed fm ON pr.courier_name IS NOT NULL
                           AND fm.courier_name = base.courier_name
                           AND fm.zone = base.zone
                           AND fm.acct = COALESCE(base.courier_account_type, '(none)')
                           AND fm.slab IS NOT DISTINCT FROM ${SLAB_OF('base.cw')}
       GROUP BY 1, 2, 3, 4, 5
      -- 200 was tuned for forward-only volumes; reverse and RTO legs are an order of
      -- magnitude thinner, so a flat 200 would erase them from the comparison entirely.
      HAVING COUNT(*) >= 50
       ORDER BY 1, 2, 3, 4, 7
    `, params)

    // ── Rate drift: ₹/kg per courier per month ──
    // A courier quietly raising its effective rate is invisible in a blended total but
    // shows up immediately here. Couriers with thin months are excluded so a handful of
    // shipments can't produce a fake spike.
    // Cost-per-kg drift by month and courier. Both inputs (cost, weight) are additive and
    // both are cube columns, so an unfiltered request rolls up lc_cube — a third full scan
    // removed. The ratio is computed AFTER summing, exactly as the live query does, so the
    // per-kg figure is weight-weighted rather than an average of averages.
    const DRIFT_CUBE = `
      SELECT month AS month_year, courier_name,
             SUM(n)::int AS n,
             (SUM(cost) / NULLIF(SUM(wt), 0))::float8 AS cpk
        FROM public.lc_cube ${cubeWhere}
       GROUP BY 1, 2
      HAVING SUM(n) >= 500
       ORDER BY 2, 1
    `
    const DRIFT_LIVE = `
      ${BASE}
      SELECT month_year, courier_name,
             COUNT(*)::int AS n,
             (SUM(cost) / NULLIF(SUM(cw), 0))::float8 AS cpk
        FROM base
       GROUP BY 1, 2
      HAVING COUNT(*) >= 500
       ORDER BY 2, 1
    `
    const driftQ = cubeIsUnfiltered
      ? (async () => {
          try {
            const r = await query(pool, DRIFT_CUBE, cubeParams)
            if (r.rows.length) return r
          } catch (e) {
            console.warn('[logistics-cost] drift via lc_cube failed (%s) — live scan', e.message)
          }
          return query(pool, DRIFT_LIVE, params)
        })
      : () => query(pool, DRIFT_LIVE, params)

    // Lanes stay separate: high cardinality, and capped + ordered server-side so the
    // payload stays small. One extra short query is fine; nine were not.
    const lanesQ = () => query(pool, `
      ${BASE}
      SELECT COALESCE(origin_city, '?') || ' → ' || COALESCE(destination_city, '?') AS key,
             COUNT(*)::int AS n, SUM(cost)::float8 AS cost, SUM(cw)::float8 AS wt,
             COALESCE(SUM(gap) FILTER (WHERE gap > 0.001 AND COALESCE(dw, 0) > 0), 0)::float8 AS over_kg
        FROM base GROUP BY 1 HAVING COUNT(*) >= 5
        ORDER BY SUM(cost) DESC LIMIT 40
    `, params)

    // ── Cost by product: category -> sub-category, split by leg ──
    // Joins awb_shipment_dims (synced from BigQuery) for category / sub-category / L*B*H.
    //
    // RTO IS THE RETURN LEG ONLY here. Two recording conventions exist in the invoices:
    // Bluedart and Urbanbolt bill the return leg alone, while the other five put forward +
    // return in that single row (verified: no RTO AWB has a separate forward row, so the
    // raw ratio reads ~1.9x of forward and looks like RTO costs double). For the bundlers
    // the matching forward rate is subtracted, which lands every courier near the ~0.9x
    // their contracts specify. Without this the RTO column is roughly twice reality.
    //
    // This is deliberately NOT the 'Reverse' grouping the rest of the page uses: pricing a
    // leg is the point of the table, so Forward / Reverse / RTO stay distinct.
    const productQ = () => query(pool, `
      -- fwd was an inline CTE computing a median over the FULL ledger on every request,
      -- which cost ~40s of the 45s this query took. It is filter-independent, so it is now
      -- a materialised table (public.lc_fwd_median, 1,718 rows) refreshed by
      -- scripts/refresh-fwd-median.mjs alongside the derived rate card.
      WITH fwd AS (SELECT courier_name, zone, acct, slab, fwd_t FROM public.lc_fwd_median),
      p AS (
        -- "Sparepart (Chair & Mobility)" and "Spare Parts" are the same category under two
        -- labels in awb_shipment_dims (973 and 261 shipments, both with the single
        -- sub-category "Sparepart"), so the table listed spares twice. Folded here in the
        -- source CTE rather than summed afterwards: the merge has to happen BEFORE the
        -- aggregate, or the averages, the modal slab and COUNT(DISTINCT cw_slab) would each
        -- be computed on a half of the category and could not be combined correctly after
        -- the fact.
        SELECT CASE WHEN d.category ILIKE 'spare%part%' OR d.category ILIKE 'sparepart%'
                    THEN 'Spare Parts' ELSE d.category END AS cat,
               d.sub_category AS sub,
               CASE WHEN upper(i.shipment_mode) = 'FORWARD' THEN 'Forward'
                    WHEN upper(i.shipment_mode) = 'RTO'     THEN 'RTO'
                    ELSE 'Reverse' END AS leg,
               -- Net out the bundled forward leg for the five couriers that include it.
               -- GREATEST(...,0) guards the rare cell priced below forward.
               CASE WHEN upper(i.shipment_mode) = 'RTO'
                         AND i.courier_name IN (SELECT courier_name FROM public.lc_courier_profile WHERE is_rto_bundle)
                         AND f.fwd_t IS NOT NULL
                    THEN GREATEST(${exGst('i.total_cost::float8', 'i.freight_charge::float8', 'i.surcharge::float8', 'i.other_charge::float8')} - f.fwd_t, 0)
                    ELSE ${COST_FLOOR(exGst('i.total_cost::float8', 'i.freight_charge::float8', 'i.surcharge::float8', 'i.other_charge::float8'))} END AS cost,
               -- Falls back to our declared weight when the courier uploaded a zero, so those
          -- shipments still get a billable slab and a per-kg figure.
          ${CW_OR_OURS('i.charged_weight_courier::float8', 'i.declared_weight_frido::float8')} AS cw,
          -- Raw charged weight, kept for the claim comparison: substituting our weight
          -- there would zero out the very gap a claim measures.
          i.charged_weight_courier::float8 AS cw_raw,
               -- Billable SLAB, not raw kg: couriers charge per slab (0.5 kg floor, then
               -- round up to the next whole kg), so the slab is what the invoice was
               -- actually built on. Slabbed per shipment here and averaged later —
               -- averaging raw kg and slabbing the mean would round the average instead of
               -- reflecting the billed slabs.
               ${SLAB_OF('i.charged_weight_courier::float8')} AS cw_slab,
               d.volumetric_kg::float8 AS vw,
               pmw.weight_kg::float8 AS master_kg,
               pmw.slab_kg::float8   AS master_slab
          FROM public.logistics_invoices_b2c i
          JOIN public.awb_shipment_dims d ON d.awb = i.awb_number
          -- Master product weight per sub-category, from the BigQuery item master
          -- (Weight_gms, converted to kg at sync). This gives ONE real slab per product
          -- instead of an average of billed slabs, which was a value no parcel is charged.
          LEFT JOIN public.product_master_weight pmw
                 ON lower(trim(pmw.sub_category)) = lower(trim(d.sub_category))
          LEFT JOIN fwd f ON f.courier_name = i.courier_name AND f.zone = i.zone
                         AND f.acct = COALESCE(i.courier_account_type, '(none)')
                         AND f.slab = ${SLAB_OF('i.charged_weight_courier::float8')}
         WHERE ${where.join(' AND ')} AND d.category IS NOT NULL
      )
      SELECT cat, sub,
             COUNT(*) FILTER (WHERE leg = 'Forward')::int    AS fwd_n,
             AVG(cost) FILTER (WHERE leg = 'Forward')::float8 AS fwd_avg,
             COUNT(*) FILTER (WHERE leg = 'Reverse')::int    AS rev_n,
             AVG(cost) FILTER (WHERE leg = 'Reverse')::float8 AS rev_avg,
             COUNT(*) FILTER (WHERE leg = 'RTO')::int        AS rto_n,
             AVG(cost) FILTER (WHERE leg = 'RTO')::float8    AS rto_avg,
             COUNT(*)::int        AS n,
             AVG(cost)::float8    AS avg_cost,
             SUM(cost)::float8    AS cost,
             AVG(cw)::float8      AS cw_avg,
             AVG(cw_slab)::float8 AS cw_slab_avg,
             -- Modal slab: the single slab most shipments in this group are billed at.
             -- At SUB-CATEGORY level this is a real billed value (89-96% of Orthotics
             -- Posture Corrector sits at 0.5 kg), whereas the average is a blend no parcel
             -- is charged. At CATEGORY level the mode is misleading — Mixed Shipments spans
             -- 76 slabs with only 21% at the mode — so the UI shows the mode only where the
             -- group is concentrated enough for it to mean something.
             mode() WITHIN GROUP (ORDER BY cw_slab)::float8 AS cw_slab_mode,
             AVG(master_kg)::float8 AS master_kg,
             CASE WHEN COUNT(DISTINCT master_slab) = 1 THEN MIN(master_slab) END::float8
               AS master_slab,
             COUNT(DISTINCT cw_slab)::int AS cw_slab_variants,
             -- See subCube for the slab-vs-slab rationale. master_slab is the per-shipment
             -- column carried down from the pmw join above.
             COUNT(*) FILTER (WHERE master_slab IS NOT NULL AND cw_slab > master_slab)::int AS over_slab_n,
             COUNT(*) FILTER (WHERE master_slab IS NOT NULL AND cw_slab < master_slab)::int AS under_slab_n,
             COUNT(*) FILTER (WHERE master_slab IS NOT NULL)::int AS cmp_n,
             AVG(vw)::float8      AS vw_avg
        FROM p
       GROUP BY GROUPING SETS ((cat), (cat, sub))
      HAVING COUNT(*) >= 20
       ORDER BY 1, SUM(cost) DESC
    `, params)

    // ── What-if rate grid: courier x zone x slab ──
    // Deliberately NOT filtered by the page slicers. The simulator answers "what would
    // this parcel cost on each courier", so it needs every courier's rate regardless of
    // which ones the user is currently looking at — filtering to one courier would leave
    // nothing to compare against. It is also the reason this is cached: the grid is the
    // same for every request.
    //
    // Median of actual invoiced freight, not the contract card: this is what the courier
    // really charges once fuel and slab rounding land. n travels with each cell so the UI
    // can grey out thin ones instead of quoting a rate built on nine shipments.
    const gridQ = () => query(pool, `
      SELECT courier_name AS courier, zone,
             ${SLAB_OF('charged_weight_courier::float8')} AS slab,
             COUNT(*)::int AS n,
             -- Ex-GST, so the simulator does not quote Delhivery 18% high against the rest.
             percentile_cont(0.5) WITHIN GROUP (ORDER BY
               ${exGst('total_cost::float8', 'freight_charge::float8', 'surcharge::float8', 'other_charge::float8')})::float8 AS cost
        FROM public.logistics_invoices_b2c
       WHERE total_cost IS NOT NULL AND (${ZONE_MAP_SQL('zone')}) IS NOT NULL
         AND charged_weight_courier <= ${MAX_PLAUSIBLE_PARCEL_KG}
         AND upper(shipment_mode) = 'FORWARD'
       GROUP BY 1, 2, 3
      HAVING COUNT(*) >= 20
       ORDER BY 1, 2, 3
    `, [])

    // ── Monthly trend, deliberately UNFILTERED ──
    // The slicers scope the rest of the page, but the trend answers "is our total freight
    // bill rising", which must not change when someone filters to one courier or zone —
    // a filtered trend line looks like a spend drop when it is only a narrower question.
    // Same reason as the rate grid: identical for every request, so it is cached below.
    const trendQ = () => query(pool, `
      SELECT t.month_year,
             -- Courier grain, so the Monthly Trend can honour the courier slicer without
             -- a refetch. This row set is filter-independent by design (it lives in
             -- refCache), so the narrowing happens on the client: 8 months x ~11 couriers
             -- is under a hundred rows, far cheaper than re-querying per selection.
             t.courier_name,
             COUNT(*)::int          AS n,
             -- Ex-GST, or the trend would step up whenever Delhivery's share of the month
             -- grew, which is a tax artefact rather than a cost movement.
             SUM(${exGst('t.total_cost::float8', 't.freight_charge::float8', 't.surcharge::float8', 't.other_charge::float8')})::float8 AS cost,
             SUM(t.charged_weight_courier)::float8 AS wt,
             -- Declared shipment value, so freight-as-%-of-GMV can be shown per period
             -- rather than only as one blended figure.
             SUM(t.shipment_value)::float8 AS value,
             -- Claimable weight overbilling for the period, from the pre-computed table.
             -- MAX not SUM: it is already one row per month, so aggregating would multiply
             -- it by the shipment count.
             MAX(m.weight_claim)::float8  AS claim,
             MAX(m.affected_n)::int       AS claim_n
        FROM public.logistics_invoices_b2c t
        LEFT JOIN public.lc_month_claims m ON m.month_year = t.month_year
       WHERE t.total_cost IS NOT NULL AND (${ZONE_MAP_SQL('t.zone')}) IS NOT NULL
         AND t.charged_weight_courier <= ${MAX_PLAUSIBLE_PARCEL_KG}
         AND t.month_year IS NOT NULL
       GROUP BY 1, 2
       ORDER BY 1, 2
    `, [])

    // ── Weight vs rate attribution ──
    // Its own query rather than two more joins on BASE: BASE is reused by four queries, and
    // adding joins there put five concurrent scans over the connection pool and timed the
    // whole endpoint out. One narrow aggregate is cheap.
    //
    // The SAME derived card is looked up twice — at the slab the courier charged, and at the
    // slab our declared weight implies. Identical rate source, so weight is the only
    // variable between them:
    //   card_theirs - card_ours   = weight-driven (they weighed heavier than we shipped)
    //   invoice     - card_theirs = rate-driven (their own card can't explain it)
    // Restricted to rows priced BOTH ways, so all three figures cover one population —
    // comparing unequal row sets produced a spurious 14.9% control variance.
    // Per-courier dispute split, on the same total-cost basis as the summary above. Built by
    // scripts/refresh-cost-aggregates.mjs; see that file for why the clamp is per row.
    // Per-slab cost analysis for the weight-slab table. Pre-computed and filter-independent.
    const slabQ = () => query(pool, `
      SELECT slab, n, cost, avg_cost, cpk, fwd_n, fwd_avg, rev_n, rev_avg, rto_n, rto_avg,
             claim_rs, claim_n, avg_gap_kg
        FROM public.lc_slab_costs
       ORDER BY slab
    `, [])

    // lc_courier_disputes removed: its build joined the rate card twice across the full
    // ledger on `weight_slab IS NOT DISTINCT FROM`, which the planner cannot hash, and
    // never finished — 901s even on a direct connection — so the table sat stale from
    // 24 Sep and poisoned every cache regeneration with a statement timeout.
    //
    // Nothing is lost. The one column it fed (Claimable, per courier) is the same measure
    // as rec_infl, which the cube already computes and rebuilds hourly.

    const wrQ = () => query(pool, `
      -- Reads a PRE-COMPUTED single-row summary, not a live join.
      --
      -- As a live query this was the most expensive on the page (30.6s of a ~70s cold load):
      -- it joins the derived rate card TWICE across the full ledger — once at the courier's
      -- charged weight, once at our declared weight — and IS NOT DISTINCT FROM on the
      -- nullable slab column defeats index use on both joins.
      --
      -- It is filter-independent by design: the weight/rate split and the Billing Accuracy
      -- totals describe the whole book, not a slicer selection. So it is built by
      -- scripts/refresh-cost-aggregates.mjs after an invoice upload and simply read here.
      -- A filter change or page reload never recomputes it.
      SELECT * FROM public.lc_billing_summary
    `, [])

    // Throttled, not Promise.all: these are full-table scans against a max:6 pool, and
    // firing them all at once queued them behind each other until the connect timeout fired.
    // 4 at a time keeps spare connections so nothing waits on the pool itself.
    //
    // wrQ is NOT here — it is filter-independent by design and took 17s, so it moved into
    // refCache and now runs once per cache period instead of once per request.
    // Only the filter-DEPENDENT queries run per request. gridQ, trendQ and wrQ all ignore
    // the slicers by design, so they moved into refCache and now run once per cache period.
    // Parallelism is not the lever here: 4 concurrent scans measured the same 3.1s as fewer
    // because the instance is CPU-bound, so the fix is fewer scans per request, not more
    // connections.
    // ── Cube: (courier × zone × mode × month × payment × is_overbilled) ──
    // Pre-aggregated at the finest grain the common filters need. Returned in the
    // static JSON so the frontend can re-aggregate client-side on every filter change
    // without a round-trip. Band and destCity are excluded — their cardinality would
    // make the cube too large; those filters still hit the live API.
    // ── Zone x sub-category cube ──
    // Answers "zone costs for Cushions, now for Orthotics" without a round trip.
    //
    // Deliberately a SEPARATE, much leaner cube than CUBE_Q rather than another dimension
    // on it: sub_category crossed with the main cube's eight dimensions measured 49,740
    // rows (~37 MB of static JSON). This grain is 5,361 rows / 0.49 MB.
    //
    // sub_category lives in awb_shipment_dims, so this LEFT JOINs it — coverage is 98.4%
    // and the remainder is bucketed as (unknown) rather than dropped, so the cube still
    // sums to the headline total instead of quietly under-reporting.
    //
    // Uses the same exGst() correction as every other cost figure here. Without it this
    // read Rs 12.46Cr against the tab's Rs 12.36Cr, because Delhivery uploaded
    // GST-inclusive totals.
    // `leg` and the weight sums were added so Cost by product can be rebuilt client-side
    // for the selected billing period. byProduct comes from productQ, which is only run on
    // a live request — on the cached path the static JSON carries the ALL-TIME table, and
    // the month slicer left it untouched while every neighbouring table filtered. The
    // client now regroups this cube instead (see cubeToByProduct), which needs the leg
    // split for the Forward/Reverse/RTO columns and the weight sums for the slab column.
    //
    // Cost is the ONLY measure summed per leg: the table shows an average per leg, and an
    // average cannot be re-derived from another average, so the sum and the count must both
    // be carried and divided at the end.
    //
    // Three legs multiplies the row count by at most 3 (5,361 -> ~16k, 0.49 MB -> ~1.5 MB),
    // which is still far below the 49,740 rows that crossing sub_category with the main
    // cube's eight dimensions would have cost.
    const SUBCUBE_Q = () => query(pool, `
      WITH fwd AS (SELECT courier_name, zone, acct, slab, fwd_t FROM public.lc_fwd_median)
      SELECT (${ZONE_MAP_SQL('i.zone')}) AS zone,
             COALESCE(NULLIF(TRIM(d.sub_category), ''), '(unknown)') AS sub,
             -- Same Spare Parts fold as productQ: two labels for one category, and the two
             -- tables must agree or switching months would renumber the rows.
             CASE WHEN d.category ILIKE 'spare%part%' OR d.category ILIKE 'sparepart%'
                  THEN 'Spare Parts'
                  ELSE COALESCE(d.category, '(unknown)') END        AS cat,
             i.month_year                                           AS month,
             CASE WHEN upper(i.shipment_mode) = 'FORWARD' THEN 'Forward'
                  WHEN upper(i.shipment_mode) = 'RTO'     THEN 'RTO'
                  ELSE 'Reverse' END                                AS leg,
             COUNT(*)::int                                          AS n,
             -- Nets out the bundled forward leg on RTO for the couriers that include it,
             -- exactly as productQ does. Without this the cube read 7.1% high against the
             -- server's own table, so selecting a month would have CHANGED the totals
             -- rather than narrowing them.
             SUM(CASE WHEN upper(i.shipment_mode) = 'RTO'
                           AND i.courier_name IN (SELECT courier_name FROM public.lc_courier_profile WHERE is_rto_bundle)
                           AND f.fwd_t IS NOT NULL
                      THEN GREATEST(${exGst('i.total_cost::float8', 'i.freight_charge::float8', 'i.surcharge::float8', 'i.other_charge::float8')} - f.fwd_t, 0)
                      ELSE ${COST_FLOOR(exGst('i.total_cost::float8', 'i.freight_charge::float8', 'i.surcharge::float8', 'i.other_charge::float8'))} END)::float8 AS cost,
             SUM(i.charged_weight_courier::float8)::float8          AS wt,
             -- Billable slab per shipment, summed so the client can average it. Slabbing
             -- the average instead would round a blend no parcel is charged.
             SUM(${SLAB_OF('i.charged_weight_courier::float8')})::float8 AS slab_sum,
             SUM(d.volumetric_kg::float8)::float8                   AS vw_sum,
             COUNT(d.volumetric_kg)::int                            AS vw_n,
             -- Charged slab vs the slab the product's TRUE weight earns. Slab-to-slab, not
             -- kg-to-kg: couriers bill in brackets, so a 0.44 kg product billed at 0.52 kg
             -- is still one 0.5 kg slab and there is nothing to dispute. Only a crossed
             -- bracket costs money.
             -- NULL master weight contributes to neither count (the comparison is unknown,
             -- not zero), which is why both are reported against their own denominator.
             COUNT(*) FILTER (WHERE pmw.slab_kg IS NOT NULL
                              AND ${SLAB_OF('i.charged_weight_courier::float8')} > pmw.slab_kg)::int AS over_slab_n,
             COUNT(*) FILTER (WHERE pmw.slab_kg IS NOT NULL
                              AND ${SLAB_OF('i.charged_weight_courier::float8')} < pmw.slab_kg)::int AS under_slab_n,
             COUNT(*) FILTER (WHERE pmw.slab_kg IS NOT NULL)::int AS cmp_n
        FROM public.logistics_invoices_b2c i
        LEFT JOIN public.awb_shipment_dims d ON d.awb = i.awb_number
        -- Same sub-category join productQ uses, so the two paths agree row for row.
        LEFT JOIN public.product_master_weight pmw
               ON lower(trim(pmw.sub_category)) = lower(trim(d.sub_category))
        LEFT JOIN fwd f ON f.courier_name = i.courier_name AND f.zone = i.zone
                       AND f.acct = COALESCE(i.courier_account_type, '(none)')
                       AND f.slab = ${SLAB_OF('i.charged_weight_courier::float8')}
       WHERE i.total_cost IS NOT NULL
         AND (${ZONE_MAP_SQL('i.zone')}) IS NOT NULL
         -- Admits courier-zero rows: the fallback below gives them a real weight.
         AND COALESCE(NULLIF(i.charged_weight_courier, 0), i.declared_weight_frido) > 0
         AND i.charged_weight_courier <= 500
       GROUP BY 1, 2, 3, 4, 5
    `, [])

    const CUBE_Q = `
      ${BASE}
      SELECT
        courier_name,
        zone,
        mode_group                                                AS mode,
        month_year                                               AS month,
        COALESCE(payment_mode, 'Unknown')                        AS payment,
        -- Carried so the GROUPED rollup can also be served from this table. Without it
        -- the 'acct' grouping set would still need its own full scan of the ledger.
        courier_account_type                                     AS acct,
        (gap > 0.001 AND COALESCE(dw, 0) > 0)                   AS is_overbilled,
        slab,
        CASE WHEN cw < 1 THEN '0-1'
             WHEN cw < 2 THEN '1-2'
             WHEN cw < 5 THEN '2-5'
             WHEN cw < 10 THEN '5-10'
             WHEN cw < 15 THEN '10-15'
             WHEN cw < 20 THEN '15-20'
             WHEN cw < 30 THEN '20-30'
             WHEN cw < 50 THEN '30-50'
             ELSE '50+' END                                      AS band,
        COUNT(*)::int                                            AS n,
        SUM(cost)::float8                                        AS cost,
        SUM(cw)::float8                                          AS wt,
        SUM(dw)::float8                                          AS decl_wt,
        SUM(ship_value)::float8                                  AS value,
        SUM(surcharge)::float8                                   AS surcharge,
        COUNT(*) FILTER (WHERE gap > 0.001 AND COALESCE(dw, 0) > 0)::int  AS over_n,
        COUNT(*) FILTER (WHERE gap < -0.001 AND COALESCE(dw, 0) > 0)::int AS under_n,
        COALESCE(SUM(gap) FILTER (WHERE gap > 0.001 AND COALESCE(dw, 0) > 0), 0)::float8 AS over_kg,
        COALESCE(SUM((cost / NULLIF(cw_slab, 0)) * gap) FILTER (WHERE gap > 0.001 AND COALESCE(dw, 0) > 0), 0)::float8 AS over_cost,
        COALESCE(SUM(GREATEST(frido_carrier - frido_base, 0)), 0)::float8  AS rec_infl,
        COALESCE(SUM(GREATEST(inv_freight - frido_carrier, 0)), 0)::float8 AS rec_unexp,
        COUNT(*) FILTER (WHERE courier_admits = 'admitted')::int            AS rec_admit_n,
        COALESCE(SUM(GREATEST(frido_carrier - frido_base, 0)) FILTER (WHERE courier_admits = 'admitted'), 0)::float8 AS rec_admit,
        COUNT(*) FILTER (WHERE GREATEST(frido_carrier - frido_base, 0) + GREATEST(inv_freight - frido_carrier, 0) > 10)::int AS claimable_n,
        COALESCE(SUM(GREATEST(frido_carrier - frido_base, 0) + GREATEST(inv_freight - frido_carrier, 0))
                 FILTER (WHERE GREATEST(frido_carrier - frido_base, 0) + GREATEST(inv_freight - frido_carrier, 0) > 10), 0)::float8 AS claimable_rs,
        COUNT(*) FILTER (WHERE mode_group <> 'Forward')::int               AS reverse_n,
        -- slab_n / slab_kg / slab_cost removed here too — see the GROUPED query. Keeping a
        -- second copy in a second builder is what let the pair drift in the first place.
        COALESCE(SUM(frido_base), 0)::float8           AS rc_entitled,
        COALESCE(SUM(frido_carrier), 0)::float8        AS rc_carrier,
        COALESCE(SUM(frido_base_allin), 0)::float8     AS rc_entitled_allin,
        COALESCE(SUM(frido_carrier_allin), 0)::float8  AS rc_carrier_allin,
        COALESCE(SUM(frido_base_allin - frido_base), 0)::float8 AS rc_entitled_surcharge,
        COALESCE(SUM(cost - inv_freight), 0)::float8   AS inv_addons,
        COALESCE(SUM(frido_total), 0)::float8          AS rc_total,
        COALESCE(SUM(inv_freight), 0)::float8          AS inv_freight,
        COUNT(frido_base)::int                         AS rc_priced,
        COUNT(*) FILTER (WHERE frido_carrier IS NOT NULL AND inv_freight - frido_carrier > 0.5)::int AS rc_over_n,
        COALESCE(SUM(inv_freight - frido_carrier) FILTER (WHERE frido_carrier IS NOT NULL AND inv_freight - frido_carrier > 0.5), 0)::float8 AS rc_over_cost,
        COALESCE(SUM(frido_carrier - frido_base) FILTER (WHERE frido_carrier IS NOT NULL AND frido_carrier > frido_base), 0)::float8 AS rc_infl_cost,
        COUNT(*) FILTER (WHERE frido_carrier IS NOT NULL AND frido_carrier - frido_base > 0.5)::int AS rc_infl_n,
        COUNT(*) FILTER (WHERE ship_value > 0 AND cost > 0.25 * ship_value)::int AS margin_killer_n,
        COALESCE(SUM(cost) FILTER (WHERE ship_value > 0 AND cost > 0.25 * ship_value), 0)::float8 AS margin_killer_cost
      FROM base
      GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9
      ORDER BY 1, 2, 3, 4, 5, 6, 7, 8, 9
    `

    // The cube is the single most expensive query on this endpoint: it scans the whole
    // 1.1M-row ledger and, cold, overruns the server's 120s statement_timeout — the
    // "canceling statement due to statement timeout" this tab used to fail with.
    //
    // Every cube measure is additive (SUM/COUNT only) and every filter this endpoint
    // accepts is itself a cube dimension, so for an UNFILTERED request the answer is
    // byte-identical to a pre-built rollup. scripts/refresh-cost-aggregates.mjs
    // materialises exactly this query into lc_cube after each upload; here we just read
    // it. Filtered requests still scan, but they are narrow enough to finish in time.
    //
    // Falls back to the live scan if the table is missing (first deploy, or a refresh
    // that has not run yet) so a stale environment degrades to "slow" rather than "broken".
    // Publish the unfiltered form so scripts/refresh-cost-aggregates.mjs can materialise
    // EXACTLY this SQL. Captured from the live builder rather than copied into the script,
    // which is how the two would otherwise drift apart.
    if (params.length === 0 && postFilters.length === 0) UNFILTERED_CUBE_SQL = CUBE_Q
    if (f.__cubeSqlOnly) return res.status(200).json({ ok: true })

    const cubeQ = cubeIsUnfiltered
      ? (async () => {
          try {
            const r = await query(pool, `SELECT * FROM public.lc_cube ${cubeWhere}`, cubeParams)
            if (r.rows.length) return r
            console.warn('[logistics-cost] lc_cube empty — falling back to live scan')
          } catch (e) {
            console.warn('[logistics-cost] lc_cube unavailable (%s) — live scan', e.message)
          }
          return query(pool, CUBE_Q, params)
        })
      : () => query(pool, CUBE_Q, params)

    // Same substitution as the cube: unfiltered requests roll up lc_cube instead of
    // rescanning the ledger. GROUPED and the cube were two of the five full scans this
    // endpoint used to run per request.
    const groupedQ = cubeIsUnfiltered
      ? (async () => {
          try {
            const r = await query(pool, GROUPED_CUBE, cubeParams)
            if (r.rows.length) return r
            console.warn('[logistics-cost] lc_cube empty — GROUPED falling back to live scan')
          } catch (e) {
            console.warn('[logistics-cost] GROUPED via lc_cube failed (%s) — live scan', e.message)
          }
          return query(pool, GROUPED, params)
        })
      : () => query(pool, GROUPED, params)

    // ── Scope gating ──
    // One endpoint serves every tab, and before this it computed everything for all of them
    // on every request. Opening FTL/PTL therefore paid the full B2C workload — measured at
    // ~90s cold, of which the FTL/PTL queries themselves were ~0.5s against 456 kB tables.
    // The parcel ledger is 679 MB; the freight one is not.
    //
    // Only the four heavy B2C DETAIL queries are gated. GROUPED and the cube stay for every
    // scope: Overview reads the same totals, and both come off the materialised lc_cube in
    // ~2s, so skipping them would save nothing and risk a tab rendering empty.
    //
    // A request with no scope (the CDN cache generator, scripted callers) gets everything,
    // so a missing field can never be a silent consequence of this.
    const scope = typeof f.scope === 'string' ? f.scope : null
    const needsB2cDetail = scope === null || scope === 'all' || scope === 'b2c'
    const EMPTY = { rows: [] }
    // Light cache build (scripts/generate-logistics-cost-cache.mjs, hourly): skip ONLY the four
    // full-ledger detail scans below. Each one runs for minutes on the live database; the hourly
    // build keeps their last published values instead and the nightly full build refreshes them.
    // Deliberately separate from needsB2cDetail, which also gates the B2C halves of refCache.
    // Internal flag: no client sends it.
    const runHeavyDetail = needsB2cDetail && f.__lightCache !== true

    const [grouped, lanes, lfl, drift, product, cubeRes] = await mapLimit([
      groupedQ,
      runHeavyDetail ? lanesQ : () => EMPTY,
      runHeavyDetail ? lflQ : () => EMPTY,
      runHeavyDetail ? driftQ : () => EMPTY,
      runHeavyDetail ? productQ : () => EMPTY,
      cubeQ,
    // Concurrency 1, not 3.
    //
    // Five of these queries each open with ${BASE}, a full scan of the 14.6 lakh-row
    // ledger plus the rate CTEs on top. A bare scan is ~8s; the CTE work takes lflQ to
    // ~112s and productQ to ~120s on their own. Run three at a time they contend for the
    // same buffers and every one of them creeps past the pooler's hard 120s ceiling — the
    // whole request then fails with a statement timeout and the cache cannot regenerate.
    //
    // Serialised they finish well inside the limit. Wall-clock is similar, because the
    // contention was never buying parallelism here: these are I/O-bound on the same table.
    ], 1)

    const DIM_KEY = {
      zone: 'byZone', mode: 'byMode', month: 'byMonth', courier: 'byCourier',
      pay: 'byPay', acct: 'byAcct', band: 'byBand',
    }
    const out = { byZone: [], byMode: [], byMonth: [], byCourier: [], byPay: [], byAcct: [], byBand: [] }
    for (const r of grouped.rows) {
      if (r.dim === 'total') {
        out.totals = {
          n: r.n, cost: r.cost, charged_wt: r.wt, declared_wt: r.decl_wt,
          ship_value: r.value, surcharge: r.surcharge,
          overbilled_rows: r.over_n, overbilled_kg: r.over_kg, overbilled_cost: r.over_cost,
          rec_infl: r.rec_infl, rec_unexp: r.rec_unexp, reverse_n: r.reverse_n,
          rec_admit: r.rec_admit, rec_admit_n: r.rec_admit_n,
          rc_entitled: r.rc_entitled, rc_carrier: r.rc_carrier, rc_total: r.rc_total,
          rc_entitled_allin: r.rc_entitled_allin, rc_carrier_allin: r.rc_carrier_allin,
          rc_entitled_surcharge: r.rc_entitled_surcharge, inv_addons: r.inv_addons,
          inv_freight: r.inv_freight, rc_priced: r.rc_priced,
          rc_over_n: r.rc_over_n, rc_over_cost: r.rc_over_cost,
          rc_infl_n: r.rc_infl_n, rc_infl_cost: r.rc_infl_cost,
          rc_admit_n: r.rec_admit_n, rc_admit_cost: r.rec_admit,
          claimable_n: r.claimable_n, claimable_rs: r.claimable_rs,
          margin_killer_n: r.margin_killer_n, margin_killer_cost: r.margin_killer_cost,
        }
      } else {
        out[DIM_KEY[r.dim]].push(r)
      }
    }
    out.totals ||= { n: 0, cost: 0 }
    out.byLane = lanes.rows
    out.likeForLike = lfl.rows
    out.rateDrift = drift.rows

    // Category rows (sub IS NULL) carry their sub-category rows as children, so the page
    // can render an expandable tree without a second request or client-side regrouping.
    const catNode = new Map()
    for (const r of product.rows) {
      if (r.sub === null) catNode.set(r.cat, { ...r, children: [] })
    }
    for (const r of product.rows) {
      if (r.sub !== null) catNode.get(r.cat)?.children.push(r)
    }
    out.byProduct = [...catNode.values()].sort((a, b) => b.cost - a.cost)
    out.cube = cubeRes.rows
    // Served from refCache — see the note on the mapLimit call above.

    // ── 4. Reference data, cached ──
    // Mostly filter-independent, but the B2B aggregates below honour the FTL/PTL slicers,
    // so the entry is keyed on them. Without the key the first caller's selection would be
    // served to every later request until REF_TTL_MS elapsed.
    // needsB2cDetail is part of the key on purpose. A freight-scoped build skips the B2C
    // halves of this cache, so without it the next B2C request would be handed that partial
    // entry and render empty option lists and a blank rate grid — a cache-poisoning bug that
    // would only show up when someone opened FTL/PTL first.
    const b2bFilterKey = JSON.stringify([f.couriers ?? [], f.freightTypes ?? [], f.vehicleTypes ?? [], f.months ?? [], needsB2cDetail])
    const needsBuild = !refCache || refCache.b2bFilterKey !== b2bFilterKey || Date.now() - refCache.at > REF_TTL_MS
    if (needsBuild && refCacheBuild) {
      // A build for this key is already running - wait for it rather than starting another.
      await refCacheBuild
    }
    if (!refCache || refCache.b2bFilterKey !== b2bFilterKey || Date.now() - refCache.at > REF_TTL_MS) {
      refCacheBuild = (async () => {
      // ── FTL/PTL slicers ──
      // The sidebar posts couriers (transporters), freightTypes and vehicleTypes, but the
      // B2B queries below ignored them: the controls rendered, toggled and changed nothing.
      //
      // Two tables answer this tab and they name the same things differently, so each gets
      // its own predicate list:
      //   logistics_invoices_b2b  transporter_name / vehicle_type / "freight_type_FTL_PTL"
      //   b2b_trip_priced         transporter      / vehicle      / freight_type
      // freight_type_FTL_PTL is mixed-case and must stay double-quoted.
      //
      // Values are inlined as quoted literals rather than bound parameters because these
      // fragments are interpolated into a dozen separate query strings, several of which
      // already carry their own $n params — a shared counter across them would be fragile.
      // Every value is escaped below and only ever reaches a TEXT column.
      const sqlLit = (v) => "'" + String(v).replace(/'/g, "''") + "'"
      const inList = (vals) => "(" + vals.map(sqlLit).join(", ") + ")"
      const b2bWhere = (cols, skipMonths = false) => {
        const c = []
        if (f.couriers?.length)     c.push(`${cols.transporter} IN ${inList(f.couriers)}`)
        if (f.freightTypes?.length) c.push(`${cols.freightType} IN ${inList(f.freightTypes)}`)
        if (f.vehicleTypes?.length) c.push(`${cols.vehicle} IN ${inList(f.vehicleTypes)}`)
        // skipMonths: the Monthly Trend charts must keep every period while the rest of
        // the page is scoped to one billing month, so their queries opt out of this one
        // clause and keep all the others.
        if (!skipMonths && f.months?.length) c.push(`${cols.month} IN ${inList(f.months)}`)
        return c
      }
      const LEDGER_COLS = { transporter: 'transporter_name', freightType: '"freight_type_FTL_PTL"', vehicle: 'vehicle_type', month: 'month_year' }
      const PRICED_COLS = { transporter: 'transporter', freightType: 'freight_type', vehicle: 'vehicle', month: 'month_year' }
      // Ready-made clauses: AND-form to append to a query that already has a WHERE,
      // WHERE-form for one that does not.
      const ledgerAnd   = b2bWhere(LEDGER_COLS).map((x) => ` AND ${x}`).join('')
      const ledgerWhere = b2bWhere(LEDGER_COLS).length ? ' WHERE ' + b2bWhere(LEDGER_COLS).join(' AND ') : ''
      const pricedAnd   = b2bWhere(PRICED_COLS).map((x) => ` AND ${x}`).join('')
      const pricedWhere = b2bWhere(PRICED_COLS).length ? ' WHERE ' + b2bWhere(PRICED_COLS).join(' AND ') : ''
      // Same clauses minus the month filter, for the series the trend charts read. They
      // still honour transporter, vehicle and freight type — narrowing to one carrier
      // should redraw the trend for that carrier, not ignore the selection.
      const pricedWhereNoMonth = b2bWhere(PRICED_COLS, true).length
        ? ' WHERE ' + b2bWhere(PRICED_COLS, true).join(' AND ') : ''

      // Throttled to 3: this block is 10 queries and only runs on a cache miss, so it can
      // afford to be slower — but firing all 10 at once starved the pool and produced the
      // same connect timeout the main block hit.
      const [health, joinCov, opt, cityRows, originCityRows, b2b, b2bLanes, b2bTotals, b2bTrans, b2bMonths, b2bTypes, b2bVar, b2bVarMonths, b2bTransMonths, b2bVehicles, b2bLaneVeh, b2bRateCmp, b2bSole, wr, gridRes, trendRes, slabs, subCube, fixedVeh, fixedVehMonths, tplTotals, tplPartners, tplMonths, tplWarehouses, tplWhMonths] = await mapLimit([
        // ── Data Health (spec §0) ──
        // Every exclusion and every coverage rate the page depends on, in one query.
        // This exists so finance can see the gaps before finding one themselves and
        // discarding the whole dashboard.
        //
        // The AWB corruption check uses a STRICT pattern: '^[0-9]+\.[0-9]+E\+[0-9]+$'
        // matches real Excel damage like "2.28332E+13". A looser '[0-9]E\+[0-9]' test
        // reported 4,156 false positives — valid ElasticRun IDs such as FR4C4FF49E26WY
        // that merely contain "E2". Real corruption count is zero.
        () => query(pool, `
          -- unpriced_rows / unpriced_cost: invoice lines in months where the pricing run (scripts/price-ledger.mjs) has
          -- priced nothing yet ("uploaded but not priced yet"). Same idea as the FTL/PTL count (b2bTotals.unpriced_*): per
          -- month, so couriers that never have a card rate inside a priced month do not count. Read-only.
          WITH up AS (
            SELECT COUNT(*)::int AS unpriced_rows, COALESCE(SUM(i.total_cost), 0)::float8 AS unpriced_cost
              FROM public.logistics_invoices_b2c i
             WHERE i.total_cost > 0
               AND i.month_year IN (SELECT month_year FROM public.logistics_invoices_b2c GROUP BY 1 HAVING COUNT(frido_total_cost) = 0)
          )
          SELECT
            COUNT(*)::int AS total_rows,
            (SELECT unpriced_rows FROM up) AS unpriced_rows,
            (SELECT unpriced_cost FROM up) AS unpriced_cost,
            COUNT(*) FILTER (WHERE total_cost <= 0)::int AS zero_cost,
            -- Unmappable now, not merely non-A-E: region names are mapped, so this counts
            -- only values no rule covers (currently zero).
            COUNT(*) FILTER (WHERE (${ZONE_MAP_SQL('zone')}) IS NULL)::int AS bad_zone,
            COUNT(*) FILTER (WHERE charged_weight_courier > ${MAX_PLAUSIBLE_PARCEL_KG})::int AS implausible_wt,
            COUNT(*) FILTER (WHERE declared_weight_frido IS NULL OR declared_weight_frido = 0)::int AS no_declared_wt,
            COUNT(*) FILTER (WHERE frido_total_cost IS NULL)::int AS unpriced,
            COUNT(*) FILTER (WHERE awb_number ~ '^[0-9]+\\.[0-9]+E\\+[0-9]+$')::int AS corrupt_awb,
            COUNT(*) FILTER (WHERE rmk_weight_dispute IS NOT NULL)::int AS courier_disputes
          FROM public.logistics_invoices_b2c
        `),
        // Join coverage, measured only on rows the page actually reports on.
        () => query(pool, `
          SELECT
            COUNT(*)::int AS scoped,
            COUNT(d.awb)::int AS joined,
            COUNT(*) FILTER (WHERE d.len_cm IS NOT NULL)::int AS with_dims,
            COUNT(*) FILTER (WHERE d.category IS NOT NULL AND d.category <> 'Mixed Shipments')::int AS with_cat,
            COUNT(*) FILTER (WHERE d.category = 'Mixed Shipments')::int AS mixed
          FROM public.logistics_invoices_b2c i
          LEFT JOIN public.awb_shipment_dims d ON d.awb = i.awb_number
          WHERE i.total_cost IS NOT NULL AND (${ZONE_MAP_SQL('i.zone')}) IS NOT NULL
            AND i.charged_weight_courier <= ${MAX_PLAUSIBLE_PARCEL_KG}
        `),
        () => query(pool, `
          SELECT
            -- These five are read from lc_cube, not the ledger. They are the SLICER OPTION
            -- LISTS, so they are filter-independent by definition, and every value is
            -- already a cube dimension — the cube is built by grouping on exactly these
            -- columns, so its distinct values are identical to the ledger's by construction.
            --
            -- As six DISTINCT scans over 1.1M rows this block measured 48s, the single
            -- largest item in a cold request after lfl and product. Off the 17,893-row cube
            -- it is milliseconds.
            --
            -- The zone and mode lists also come out already MAPPED here (lettered zones,
            -- collapsed legs), which is what the slicer must offer: the raw ledger holds
            -- 'North'/'EAST'/'ROI' spellings that would filter to zero rows.
            (SELECT array_agg(DISTINCT month ORDER BY month) FROM public.lc_cube WHERE month IS NOT NULL) AS months,
            (SELECT array_agg(DISTINCT zone ORDER BY zone) FROM public.lc_cube WHERE zone IS NOT NULL) AS zones,
            (SELECT array_agg(DISTINCT mode ORDER BY mode) FROM public.lc_cube WHERE mode IS NOT NULL) AS modes,
            (SELECT array_agg(DISTINCT payment ORDER BY payment) FROM public.lc_cube WHERE payment IS NOT NULL) AS payments,
            (SELECT array_agg(DISTINCT courier_name ORDER BY courier_name) FROM public.lc_cube WHERE courier_name IS NOT NULL) AS couriers,
            -- FTL/PTL transporters, for the sidebar when that tab is active. The B2C courier
            -- list is meaningless there: none of those carriers appear in the freight ledger.
            (SELECT array_agg(DISTINCT transporter_name ORDER BY transporter_name)
               FROM public.logistics_invoices_b2b WHERE transporter_name IS NOT NULL) AS transporters,
            -- Vehicle sizes and FTL/PTL types, for the FTL/PTL sidebar. Read from the priced
            -- table so the vehicle spellings match the normalised keys the charts group on
            -- ('20 FT', '20FT' and '20 Ft' are one option, not three).
            (SELECT array_agg(DISTINCT vehicle ORDER BY vehicle)
               FROM public.b2b_trip_priced WHERE vehicle IS NOT NULL) AS vehicle_types,
            (SELECT array_agg(DISTINCT freight_type ORDER BY freight_type)
               FROM public.b2b_trip_priced WHERE freight_type IS NOT NULL) AS freight_types,
            (SELECT array_agg(DISTINCT acct ORDER BY acct) FROM public.lc_cube WHERE acct IS NOT NULL) AS account_types
        `),
        () => query(pool, `
          SELECT destination_city AS c FROM public.logistics_invoices_b2c
           WHERE destination_city IS NOT NULL AND destination_city <> ''
           GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 600
        `),
        // Pickup cities. DISTINCT on the RAW column and normalised in JS, not
        // INITCAP(TRIM(...)) with GROUP BY ... ORDER BY COUNT(*) in SQL.
        //
        // PERFORMANCE: the expression form cost 22.6s because neither the grouping key nor
        // the ordering can use an index — it sorts every grouped row. Combined with the slab
        // query it pushed the cold cache build past the 120s statement_timeout, and the
        // WHOLE request failed: the tab would not load at all. Raw DISTINCT is 3.2s and
        // returns 2,210 values, which is trivial to fold in JS.
        () => query(pool, `
          SELECT DISTINCT origin_city AS c FROM public.logistics_invoices_b2c
           WHERE origin_city IS NOT NULL AND origin_city <> ''
        `),
        // freight_type_FTL_PTL is mixed-case in the schema, so it MUST be double-quoted
        // — unquoted, Postgres folds it to lowercase and the column "does not exist".
        // Do not wrap this in .catch(): swallowing the error made 1,742 real B2B rows
        // silently render as "no B2B invoices uploaded yet".
        () => query(pool, `
          SELECT month_year, transporter_name, origin_location, destination_location,
                 vehicle_type, vehicle_number,
                 "freight_type_FTL_PTL" AS freight_type,
                 charged_weight::float8 AS charged_weight,
                 total_cost::float8 AS total_cost
            FROM public.logistics_invoices_b2b${ledgerWhere}
           ORDER BY month_year DESC NULLS LAST LIMIT 500
        `),
        // ── B2B aggregates for the B2B tab ──
        // NOTE: charged_weight / load_weight / no_of_packages / freight_charge are 100%
        // NULL in this table today, so there is no ₹/kg to report — only trip cost.
        // Those metrics appear automatically once the ledger carries weights.
        () => query(pool, `
          SELECT p.origin || ' → ' || p.dest AS lane,
                 p.origin AS origin_location, p.dest AS destination_location,
                 COUNT(*)::int AS trips,
                 SUM(p.billed)::float8 AS cost,
                 AVG(p.billed)::float8 AS avg_cost,
                 MIN(p.billed)::float8 AS min_cost,
                 MAX(p.billed)::float8 AS max_cost,
                 COUNT(DISTINCT p.transporter)::int AS transporters,
                 -- Contract variance where the card prices the lane. NULL-safe: a lane with
                 -- no priced trip reports NULL rather than a misleading zero.
                 SUM(p.card_rate)::float8 AS card_cost,
                 SUM(p.variance)::float8 AS variance,
                 COUNT(p.card_rate)::int AS priced_trips
            FROM public.b2b_trip_priced p
           WHERE p.billed > 0${pricedAnd.replace(/ (transporter|freight_type|vehicle|month_year) /g, ' p.$1 ')}
           GROUP BY 1, 2, 3
           ORDER BY 5 DESC
           LIMIT 60
        `),
        () => query(pool, `
          SELECT COUNT(*)::int AS trips,
                 SUM(total_cost)::float8 AS cost,
                 AVG(total_cost)::float8 AS avg_cost,
                 COUNT(DISTINCT transporter_name)::int AS transporters,
                 (SELECT COUNT(*)::int FROM (SELECT origin, dest FROM public.b2b_trip_priced GROUP BY 1, 2) l) AS lanes,
                 (SELECT COUNT(*)::int FROM public.logistics_invoices_b2b u
                   WHERE u.total_cost > 0
                     AND NOT EXISTS (SELECT 1 FROM public.b2b_trip_priced pp WHERE pp.month_year = u.month_year)) AS unpriced_rows,
                 (SELECT COALESCE(SUM(u.total_cost), 0)::float8 FROM public.logistics_invoices_b2b u
                   WHERE u.total_cost > 0
                     AND NOT EXISTS (SELECT 1 FROM public.b2b_trip_priced pp WHERE pp.month_year = u.month_year)) AS unpriced_cost
            FROM public.logistics_invoices_b2b WHERE total_cost > 0${ledgerAnd}
        `),
        () => query(pool, `
          SELECT transporter_name AS key, COUNT(*)::int AS trips,
                 SUM(total_cost)::float8 AS cost, AVG(total_cost)::float8 AS avg_cost
            FROM public.logistics_invoices_b2b WHERE total_cost > 0
           GROUP BY 1 ORDER BY 3 DESC
        `),
        () => query(pool, `
          SELECT month_year AS key, COUNT(*)::int AS trips, SUM(total_cost)::float8 AS cost
            FROM public.logistics_invoices_b2b WHERE total_cost > 0
           GROUP BY 1 ORDER BY 1
        `),
        () => query(pool, `
          SELECT COALESCE("freight_type_FTL_PTL", 'Unknown') AS key,
                 COUNT(*)::int AS trips, SUM(total_cost)::float8 AS cost,
                 AVG(total_cost)::float8 AS avg_cost
            FROM public.logistics_invoices_b2b WHERE total_cost > 0${ledgerAnd}
           GROUP BY 1 ORDER BY 3 DESC
        `),
        // ── B2B contract variance (spec: audit trips against the signed rate card) ──
        // Reads public.b2b_trip_priced, written by scripts/build-b2b-variance.mjs from the
        // Jopadevi & Reliable rate sheet. Priced there rather than here because it needs the
        // spreadsheet, and re-parsing it per request would be both slow and a moving target.
        //
        // match_tier matters and is never collapsed: 'exact' means the card names that very
        // lane (unarguable in a dispute); 'market' means the invoice location is a satellite
        // the card prices under a nearby name (defensible, but the transporter can contest
        // the specific drop point). Trips the card cannot price carry a NULL rate and a
        // stated reason, so the gap is reported instead of silently reading as zero variance.
        () => query(pool, `
          SELECT
            COUNT(*)::int                                             AS trips,
            SUM(billed)::float8                                       AS billed_all,
            COUNT(card_rate)::int                                     AS priced_trips,
            SUM(billed) FILTER (WHERE card_rate IS NOT NULL)::float8   AS billed_priced,
            SUM(card_rate)::float8                                    AS card_total,
            SUM(variance)::float8                                     AS variance,
            -- Overcharge and undercharge kept apart. Netting them hides a systematic
            -- overcharge behind a handful of negotiated spot rates.
            SUM(variance) FILTER (WHERE variance > 1)::float8          AS over_rs,
            COUNT(*) FILTER (WHERE variance > 1)::int                  AS over_n,
            SUM(-variance) FILTER (WHERE variance < -1)::float8        AS under_rs,
            COUNT(*) FILTER (WHERE variance < -1)::int                 AS under_n,
            COUNT(*) FILTER (WHERE card_rate IS NOT NULL AND abs(variance) <= 1)::int AS on_card_n,
            -- The exact tier on its own: the number to take to a transporter.
            SUM(variance) FILTER (WHERE match_tier = 'exact')::float8  AS variance_exact,
            COUNT(*) FILTER (WHERE match_tier = 'exact')::int          AS exact_n,
            -- Goods value, for freight-as-%-of-value. Read through to_jsonb so a ledger that
            -- does not carry the column yet returns NULL instead of failing to parse: the
            -- column is mid-rollout and the name may arrive as "Shipment value" or
            -- shipment_value. Both spellings are checked, on TOTAL spend per the spec.
            (SELECT SUM(COALESCE(
                      (to_jsonb(b) ->> 'shipment_value'),
                      (to_jsonb(b) ->> 'Shipment value')
                    )::numeric)::float8
               FROM public.logistics_invoices_b2b b)                  AS value_total
          FROM public.b2b_trip_priced${pricedWhere}
        `),
        // ── Monthly spend + contract variance ──
        // Variance is expressed against PRICED spend only. Dividing it by total spend would
        // blend coverage into the rate story and read as a falling overcharge in a month
        // that simply had more unpriceable trips.
        () => query(pool, `
          -- pricedWhereNoMonth, not pricedWhere: every consumer of this row set is a
          -- trend chart or a month-over-month figure, and both need consecutive periods.
          -- With the page defaulting to a single billing month the month filter left one
          -- row here, which flattened the trend and made every MoM delta null.
          SELECT month_year AS month, transporter, vehicle, freight_type, COUNT(*)::int AS trips,
                 SUM(billed)::float8 AS billed,
                 SUM(billed) FILTER (WHERE card_rate IS NOT NULL)::float8 AS billed_priced,
                 SUM(card_rate)::float8 AS card_total,
                 SUM(variance)::float8 AS variance
            FROM public.b2b_trip_priced${pricedWhereNoMonth}
           GROUP BY 1, 2, 3, 4 ORDER BY 1
        `),
        // ── Transporter x month, long form ──
        // Long rather than pivoted so the client can pick the series: a transporter that
        // stops appearing (VS Transport and KM-Logistic have no July trips) shows as a gap
        // in its line, which is the finding — pivoting to zero would draw it as a collapse
        // in spend rather than an absence of billing.
        () => query(pool, `
          -- Month-free for the same reason as varMonths above: this is the Transporter
          -- Trend's source and a one-month cut would draw a single point per carrier.
          SELECT month_year AS month, transporter, vehicle, freight_type, COUNT(*)::int AS trips,
                 SUM(billed)::float8 AS billed
            FROM public.b2b_trip_priced${pricedWhereNoMonth}
           GROUP BY 1, 2, 3, 4 ORDER BY 1, 4 DESC
        `),
        // ── Vehicle type analysis ──
        // Trips, spend, unit cost and lane reach per vehicle. `priced` carries how much of
        // each vehicle the rate card can audit, so a vehicle with no contracted rate reports
        // a NULL variance rather than a zero that would read as 'billed exactly on rate'.
        () => query(pool, `
          SELECT month_year, vehicle, transporter, freight_type, COUNT(*)::int AS trips,
                 SUM(billed)::float8 AS billed,
                 COUNT(card_rate)::int AS priced_trips,
                 SUM(variance)::float8 AS variance
            FROM public.b2b_trip_priced${pricedWhere}
           GROUP BY 1, 2, 3, 4 ORDER BY 5 DESC
        `),
        // ── Lane x vehicle detail ──
        // 46 lanes become 112 rows once vehicle is in the key. That is the right grain for a
        // rate comparison — a lane price is meaningless without the vehicle it was quoted
        // for — and the table is searchable, so the extra rows cost nothing to navigate.
        () => query(pool, `
          SELECT month_year, origin || ' → ' || dest AS lane, origin, dest, vehicle, transporter, freight_type,
                 COUNT(*)::int AS trips,
                 SUM(billed)::float8 AS cost,
                 MIN(billed)::float8 AS min_cost,
                 MAX(billed)::float8 AS max_cost,
                 SUM(card_rate)::float8 AS card_cost,
                 SUM(variance)::float8 AS variance,
                 COUNT(card_rate)::int AS priced_trips,
                 -- P10 / P90 of the bill per trip for the whole lane + vehicle in this month (all carriers),
                 -- repeated on each carrier row. Read-only; the columns above are unchanged.
                 lv.lv_trips, lv.p10, lv.p90
            FROM public.b2b_trip_priced t
            CROSS JOIN LATERAL (
              SELECT COUNT(*)::int AS lv_trips,
                     percentile_cont(0.1) WITHIN GROUP (ORDER BY p.billed)::float8 AS p10,
                     percentile_cont(0.9) WITHIN GROUP (ORDER BY p.billed)::float8 AS p90
                FROM public.b2b_trip_priced p
               WHERE p.billed > 0${pricedAnd}
                 AND p.month_year = t.month_year AND p.origin IS NOT DISTINCT FROM t.origin
                 AND p.dest IS NOT DISTINCT FROM t.dest AND p.vehicle IS NOT DISTINCT FROM t.vehicle
            ) lv
           WHERE billed > 0${pricedAnd}
           GROUP BY 1, 2, 3, 4, 5, 6, 7, lv.lv_trips, lv.p10, lv.p90
           ORDER BY 9 DESC
        `),
        // ── Rate comparison: same vehicle, different carrier ──
        // The one view on this tab that names a cheaper alternative. Grouped by vehicle rather
        // than lane+vehicle because only 3 lane cells have a comparable second carrier, where
        // 4 vehicles do — the finer grain reads as no data.
        //
        // MEDIAN, not mean: a single outlier trip on a 12-trip carrier would otherwise decide
        // which of two carriers looks cheaper.
        () => query(pool, `
          SELECT vehicle, transporter,
                 COUNT(*)::int AS trips,
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY billed)::float8 AS median_cost,
                 SUM(billed)::float8 AS spend
            FROM public.b2b_trip_priced${pricedWhere}
           GROUP BY 1, 2
          -- 3 trips is the floor for a rate to mean anything. Below it a carrier can look
          -- cheap on one lucky trip and trigger a switch that costs money.
          HAVING COUNT(*) >= 3
           ORDER BY 1, 4
        `),
        // ── Single-sourcing: share of spend on lanes served by ONE transporter ──
        () => query(pool, `
          WITH l AS (SELECT origin, dest, COUNT(DISTINCT transporter)::int AS tr,
                            SUM(billed)::float8 AS spend
                       FROM public.b2b_trip_priced GROUP BY 1, 2)
          SELECT COUNT(*) FILTER (WHERE tr = 1)::int AS sole_lanes,
                 COUNT(*)::int AS lanes,
                 SUM(spend) FILTER (WHERE tr = 1)::float8 AS sole_spend,
                 SUM(spend)::float8 AS total_spend
            FROM l
        `),
        // wrQ / gridQ / trendQ read the 679 MB B2C ledger and cost ~17s, ~14s and ~16s.
        // They feed the weight-vs-rate attribution, the rate-card grid and the B2C monthly
        // trend — none of which the freight tab renders, so a freight-scoped request skips
        // them. b2bFilterKey carries needsB2cDetail, so this partial build can never be
        // served to a request that does need them.
        needsB2cDetail ? memoHeavy('wr', wrQ) : () => EMPTY,
        needsB2cDetail ? memoHeavy('grid', gridQ) : () => EMPTY,
        needsB2cDetail ? memoHeavy('trend', trendQ) : () => EMPTY,
        memoHeavy('slab', slabQ), memoHeavy('subcube', SUBCUBE_Q),
        // ── Fixed vehicle rentals ──
        // Vehicles on a standing monthly charge rather than per-trip billing. Reported
        // separately from freight: there are no trips or lanes to divide by, so folding
        // this into the freight total would distort every per-trip figure on the tab.
        // .catch() keeps the tab working before the table is created.
        () => query(pool, `
          SELECT COUNT(*)::int AS vehicles,
                 COUNT(DISTINCT vehicle_number)::int AS distinct_vehicles,
                 COUNT(DISTINCT month_year)::int AS months,
                 COALESCE(SUM(cost), 0)::float8 AS cost,
                 COALESCE(SUM(agreed_km), 0)::float8 AS agreed_km
            FROM public.logistics_fixed_vehicles
        `).catch(() => ({ rows: [{ vehicles: 0, distinct_vehicles: 0, months: 0, cost: 0, agreed_km: 0 }] })),
        () => query(pool, `
          SELECT month_year, COUNT(*)::int AS vehicles, COALESCE(SUM(cost), 0)::float8 AS cost
            FROM public.logistics_fixed_vehicles
           GROUP BY 1 ORDER BY 1
        `).catch(() => ({ rows: [] })),
        // ── 3PL warehousing ──
        // Storage and handling billed by the warehouse partner, per site per month.
        // A separate cost base from freight: these are not shipments, so they share no
        // per-trip or per-parcel denominator with the other two scopes.
        // .catch() keeps the page working before the table is created.
        () => query(pool, `
          SELECT COUNT(*)::int AS rows,
                 COUNT(DISTINCT threepl_logistics_name)::int AS partners,
                 COUNT(DISTINCT facility_pincode)::int AS warehouses,
                 COUNT(DISTINCT month_year)::int AS months,
                 COALESCE(SUM(total_cost), 0)::float8    AS cost,
                 COALESCE(SUM(operation_fee), 0)::float8 AS operation_fee,
                 COALESCE(SUM(rental_fee), 0)::float8    AS rental_fee,
                 COALESCE(SUM(other_fee), 0)::float8     AS other_fee
            FROM public.logistics_costs_3pl
        `).catch(() => ({ rows: [{ rows: 0, partners: 0, warehouses: 0, months: 0, cost: 0, operation_fee: 0, rental_fee: 0, other_fee: 0 }] })),
        () => query(pool, `
          -- Volume joined on (warehouse, partner, month), the grain the sync now writes.
          -- Partner matters in the key: Hyderabad is billed by Losung and WareIQ in the same
          -- months, and joining on the site alone would hand each of them the other's
          -- parcels as well, roughly halving both per-parcel rates.
          WITH cost AS (
            SELECT threepl_logistics_name AS key,
                   COUNT(DISTINCT facility_pincode)::int AS warehouses,
                   COUNT(DISTINCT month_year)::int  AS months,
                   COALESCE(SUM(total_cost), 0)::float8    AS cost,
                   COALESCE(SUM(operation_fee), 0)::float8 AS operation_fee,
                   COALESCE(SUM(rental_fee), 0)::float8    AS rental_fee,
                   COALESCE(SUM(other_fee), 0)::float8     AS other_fee
              FROM public.logistics_costs_3pl GROUP BY 1
          ),
          -- DISTINCT billed triples first, so a partner billing one site twice in a month
          -- does not double that month's volume.
          vol AS (
            SELECT m.partner AS key,
                   SUM(s.shipments)::int    AS shipments,
                   SUM(s.weight_kg)::float8 AS weight_kg
              FROM (SELECT DISTINCT facility_pincode, threepl_logistics_name AS partner, month_year
                      FROM public.logistics_costs_3pl) m
              JOIN public.logistics_3pl_shipments s
                ON s.facility_pincode = m.facility_pincode AND s.month_year = m.month_year
             GROUP BY 1
          )
          SELECT c.*, v.shipments, v.weight_kg
            FROM cost c LEFT JOIN vol v ON v.key = c.key
           ORDER BY c.cost DESC
        `).catch(() => ({ rows: [] })),
        () => query(pool, `
          -- Volume joined from logistics_3pl_shipments (Uniware dispatched units x SKU weight, synced by
          -- scripts/sync-3pl-shipments.mjs). Summed per month across only the warehouses
          -- that actually billed that month, so the denominator matches the numerator.
          -- Volume is summed over the DISTINCT (warehouse, month) pairs that were billed,
          -- not joined row-by-row onto the cost table: where two partners bill one site in
          -- one month, a direct join would count that site's shipments twice.
          WITH cost AS (
            SELECT month_year,
                   COALESCE(SUM(total_cost), 0)::float8    AS cost,
                   COALESCE(SUM(operation_fee), 0)::float8 AS operation_fee,
                   COALESCE(SUM(rental_fee), 0)::float8    AS rental_fee,
                   COALESCE(SUM(other_fee), 0)::float8     AS other_fee
              FROM public.logistics_costs_3pl GROUP BY 1
          ),
          -- Join on the full (warehouse, partner, month) key the shipments table now uses.
          -- Matching on site+month alone would pair a Hyderabad site-month against BOTH its
          -- partner rows and count that site's parcels twice.
          vol AS (
            SELECT m.month_year,
                   SUM(s.shipments)::int    AS shipments,
                   SUM(s.weight_kg)::float8 AS weight_kg
              FROM (SELECT DISTINCT facility_pincode, month_year
                      FROM public.logistics_costs_3pl) m
              JOIN public.logistics_3pl_shipments s
                ON s.facility_pincode = m.facility_pincode AND s.month_year = m.month_year
             GROUP BY 1
          )
          SELECT c.month_year AS key, c.cost, c.operation_fee, c.rental_fee, c.other_fee,
                 v.shipments, v.weight_kg
            FROM cost c LEFT JOIN vol v ON v.month_year = c.month_year
           ORDER BY 1
        `).catch(() => ({ rows: [] })),
        () => query(pool, `
          -- Per-site cost with the shipment volume that site actually moved in the months
          -- it billed. The EXISTS guard is what keeps the per-unit figures honest: a site
          -- ships in months it is not billed for (and vice versa), and counting those would
          -- divide a part-period cost by a full-period volume.
          --
          -- Shipments/weight are NULL where the billed months have no matching volume —
          -- Haryana May 2026 is the live example — so the UI shows a dash rather than a
          -- fabricated per-shipment cost.
          -- One row per WAREHOUSE, with every partner that bills it listed.
          --
          -- Grain matters here. Haryana is billed by three Hexalog entities, sometimes in
          -- the same month, but there is one physical site with one shipment stream: the
          -- tracking report cannot say which parcel belongs to which contract. Reporting
          -- per (warehouse, partner) gave GGN-1 and GGN-2 the same 61,985 June+July
          -- shipments each, so the same parcels produced 62.9/shipment for one and
          -- 19.8 for the other — both wrong, and neither figure means anything.
          --
          -- Costs for a site are therefore TOTALLED across its partners and divided by that
          -- site's real volume once. That is the only per-unit figure the data supports.
          WITH cost AS (
            SELECT facility_pincode,
                   -- Name falls back to location then the pincode itself, so a facility
                   -- uploaded without a name still has a readable label.
                   COALESCE(MAX(NULLIF(facility_name, '')), MAX(NULLIF(facility_location, '')),
                            facility_pincode) AS facility,
                   MAX(facility_location) AS location,
                   string_agg(DISTINCT threepl_logistics_name, ', ' ORDER BY threepl_logistics_name) AS partner,
                   COUNT(DISTINCT threepl_logistics_name)::int AS partner_n,
                   COUNT(DISTINCT month_year)::int             AS months,
                   COALESCE(SUM(total_cost), 0)::float8        AS cost,
                   COALESCE(SUM(operation_fee), 0)::float8     AS operation_fee,
                   COALESCE(SUM(rental_fee), 0)::float8        AS rental_fee
              FROM public.logistics_costs_3pl
             GROUP BY facility_pincode
          ),
          -- DISTINCT months first: with several partners billing one site in one month the
          -- month would otherwise be counted once per partner, multiplying its volume.
          vol AS (
            SELECT m.facility_pincode,
                   SUM(s.shipments)::int    AS shipments,
                   SUM(s.weight_kg)::float8 AS weight_kg
              FROM (SELECT DISTINCT facility_pincode, month_year
                      FROM public.logistics_costs_3pl) m
              JOIN public.logistics_3pl_shipments s
                ON s.facility_pincode = m.facility_pincode AND s.month_year = m.month_year
             GROUP BY 1
          )
          SELECT c.facility AS key, c.facility_pincode AS pincode, c.location,
                 c.partner, c.partner_n, c.months,
                 c.cost, c.operation_fee, c.rental_fee,
                 v.shipments, v.weight_kg
            FROM cost c LEFT JOIN vol v ON v.facility_pincode = c.facility_pincode
           ORDER BY c.cost DESC
        `).catch(() => ({ rows: [] })),
        // Per-site, per-month cost and volume, for the warehouse trend chart. Same
        // (warehouse, month) join as above, kept at full grain so the UI can plot each
        // site's rate over time and leave a gap in months it did not bill.
        () => query(pool, `
          -- Cost and volume aggregated separately then joined, because the two sides have
          -- different row counts per site-month: a shared site has one cost row per partner
          -- and one volume row per partner, and multiplying them in a single join would
          -- square the site's parcels. MAX() was wrong for the same reason — with two
          -- partners on one site it returned the larger partner's volume instead of both.
          -- Kept at (site, partner, month) grain, NOT rolled to the site. The client
          -- rebuilds every 3PL figure from these rows when a slicer is active, and a
          -- site-grain row cannot answer "just WareIQ" for a site two partners share:
          -- filtering by partner would drag in the co-tenant's spend as well.
          -- Volume is per (pincode, month) while cost is per (pincode, partner, month): a
          -- facility shared by two partners has one volume row and two cost rows. MAX()
          -- rather than SUM() therefore takes that one volume figure once instead of
          -- repeating it per partner and doubling the site's parcels.
          SELECT COALESCE(NULLIF(c.facility_name, ''), NULLIF(c.facility_location, ''),
                          c.facility_pincode) AS warehouse,
                 c.facility_pincode AS pincode,
                 c.threepl_logistics_name AS partner, c.month_year,
                 COALESCE(SUM(c.total_cost), 0)::float8 AS cost,
                 -- The fee split at this grain too. The client rebuilds the monthly trend
                 -- from these rows whenever a slicer is active, and without the split the
                 -- stacked areas had nothing to plot and the chart rendered as a bare line.
                 COALESCE(SUM(c.operation_fee), 0)::float8 AS operation_fee,
                 COALESCE(SUM(c.rental_fee), 0)::float8    AS rental_fee,
                 COALESCE(SUM(c.other_fee), 0)::float8     AS other_fee,
                 MAX(s.shipments)                       AS shipments,
                 MAX(s.weight_kg)::float8               AS weight_kg
            FROM public.logistics_costs_3pl c
            LEFT JOIN public.logistics_3pl_shipments s
              ON s.facility_pincode = c.facility_pincode AND s.month_year = c.month_year
           GROUP BY 1, 2, 3, 4 ORDER BY 1, 4, 3
        `).catch(() => ({ rows: [] })),
      ], 3)
      const options = opt.rows[0] || {}
      options.cities = cityRows.rows.map(r => r.c).sort()
      // Pickup cities: already volume-ordered by the query, then sorted alphabetically for
      // the dropdown so a reader can find a known warehouse by name.
      // Fold the raw spellings into one option per warehouse. The ledger holds the same
      // site as Hoskote/hoskote and Gurgaon/gurgaon, so an un-normalised list would offer
      // duplicates that each match only part of the volume. Sorted by name because the
      // dropdown has a search box and a reader looks up a warehouse they already know.
      options.originCities = [...new Set(
        originCityRows.rows
          .map(r => String(r.c || '').trim().replace(/\s+/g, ' '))
          .filter(Boolean)
          .map(c => c.replace(
            /\S+/g,
            w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
          )),
      )].sort()
      // Slabs come from lc_slab_costs, which this handler ALREADY queries — the visible slab
      // table is built from it, so the dropdown and the table cannot disagree, and it costs
      // no extra round-trip. A dedicated options query here was 8.7s for the same answer.
      options.slabs = (slabs.rows || [])
        .map(r => ({ slab: Number(r.slab), n: Number(r.n) }))
        .filter(s => Number.isFinite(s.slab) && s.slab > 0)
        .sort((a, b) => a.slab - b.slab)
      refCache = {
        // Weight-vs-rate attribution: filter-independent and expensive (17s), so it is
        // measured once per cache period rather than per request.
        weightRate: wr.rows[0] || {},
        rateGrid: gridRes.rows,
        slabCosts: slabs.rows,
        // Zone x sub-category cube. Filter-independent by design — the client slices it,
        // so it is measured once per cache period like the other reference data.
        subCube: subCube.rows,
        trendAll: trendRes.rows,
        at: Date.now(), b2bFilterKey, options, b2b: b2b.rows,
        // Data Health (§0): exclusions + coverage, so every number is auditable.
        health: { ...health.rows[0], ...joinCov.rows[0] },
        // Kept for the existing disclosure line above Cost Overview.
        skipped: health.rows[0].zero_cost + health.rows[0].bad_zone + health.rows[0].implausible_wt,
        b2bLanes: b2bLanes.rows,
        b2bTotals: b2bTotals.rows[0] || { trips: 0, cost: 0 },
        b2bTrans: b2bTrans.rows,
        b2bMonths: b2bMonths.rows,
        b2bTypes: b2bTypes.rows,
        // Contract variance against the signed rate card. Now honours the FTL/PTL
        // slicers (transporter / freight type / vehicle size) like the other B2B
        // aggregates; the B2C zone and weight slicers still do not apply to trip billing.
        b2bVar: b2bVar.rows[0] || null,
        
        
        b2bVarMonths: b2bVarMonths.rows,
        b2bTransMonths: b2bTransMonths.rows,
        b2bVehicles: b2bVehicles.rows,
        b2bLaneVeh: b2bLaneVeh.rows,
        b2bRateCmp: b2bRateCmp.rows,
        
        
        
        
        b2bSole: b2bSole.rows[0] || null,
        fixedVeh: fixedVeh.rows[0] || null,
        fixedVehMonths: fixedVehMonths.rows,
        tplTotals: tplTotals.rows[0] || null,
        tplPartners: tplPartners.rows,
        tplMonths: tplMonths.rows,
        tplWarehouses: tplWarehouses.rows,
        tplWhMonths: tplWhMonths.rows,
      }
      })()
      try { await refCacheBuild } finally { refCacheBuild = null }
    }

    // Attribution describes the whole book, not the slicer-filtered view: the derived card
    // is monthly and the weight/rate split is a property of the ledger, not of a selection.
    // Applied here, after section 4 has guaranteed refCache exists.
    Object.assign(out.totals, refCache.weightRate || {})
    out.rateGrid = refCache.rateGrid || []
    out.slabCosts = refCache.slabCosts || []
    // Zone x sub-category cube for the zone slicer. Sent whole and sliced client-side, so
    // changing sub-category costs no round trip — the point of the feature.
    out.subCube = refCache.subCube || []
    out.trendAll = refCache.trendAll || []
    out.skipped = refCache.skipped
    out.health = refCache.health

    // Claims are read fresh every request, never from refCache — filing one must show up
    // immediately, and the table is tiny compared to the ledger.
    const { rows: claimRows } = await query(pool, `
      SELECT id, courier_name, month_year, tier, shipment_count,
             claim_amount::float8   AS claim_amount,
             credited_amount::float8 AS credited_amount,
             status, filed_on, settled_on, credit_note, notes,
             ev_min_amount::float8 AS ev_min_amount,
             -- Days since filing for open claims, or days taken to settle for closed
             -- ones. Aging is what turns a register into a chase list.
             CASE WHEN status IN ('draft')                       THEN NULL
                  WHEN settled_on IS NOT NULL                    THEN settled_on - filed_on
                  WHEN filed_on IS NOT NULL                      THEN CURRENT_DATE - filed_on
             END::int AS age_days
        FROM public.logistics_claims
       ORDER BY (status = 'credited'), claim_amount DESC
    `)
    out.claims = claimRows
    out.options = refCache.options
    out.b2b = refCache.b2b
    out.b2bLanes = refCache.b2bLanes
    out.b2bTotals = refCache.b2bTotals
    out.b2bTrans = refCache.b2bTrans
    out.b2bMonths = refCache.b2bMonths
    out.b2bTypes = refCache.b2bTypes
    out.b2bVar = refCache.b2bVar
    
    
    out.b2bVarMonths = refCache.b2bVarMonths
    out.b2bTransMonths = refCache.b2bTransMonths
    out.b2bVehicles = refCache.b2bVehicles
    out.b2bLaneVeh = refCache.b2bLaneVeh
    out.b2bRateCmp = refCache.b2bRateCmp
    
    
    
    
    out.b2bSole = refCache.b2bSole
    out.fixedVeh = refCache.fixedVeh
    out.fixedVehMonths = refCache.fixedVehMonths
    out.tplTotals = refCache.tplTotals
    out.tplPartners = refCache.tplPartners
    out.tplMonths = refCache.tplMonths
    out.tplWarehouses = refCache.tplWarehouses
    out.tplWhMonths = refCache.tplWhMonths

    // Store before responding. Claims are read fresh every request elsewhere, so a cached
    // body would not hide a newly filed claim from the register.
    if (f.action !== 'fileClaim' && f.action !== 'updateClaim') {
      respCache.set(cacheKey(f), { at: Date.now(), body: out })
      // Simple FIFO eviction — insertion order is Map's iteration order.
      while (respCache.size > RESP_CACHE_MAX) {
        respCache.delete(respCache.keys().next().value)
      }
    }
    res.status(200).json(out)
  } catch (e) {
    console.error('[logistics-cost]', e)
    res.status(500).json({ error: e.message })
  }
}
