// Push notification sender. Runs in GitHub Actions twice daily (morning 10 AM IST, evening 6 PM IST).
// Usage: node scripts/send-push.mjs --slot=morning|evening [--dry-run]
//
// What it sends:
//   Phase 1 static alerts (derived from public/alerts-data.json + public/inv-data.json):
//     fleet stockout, delivery %, SLA breach, D2C return-rate red lines, zero orders
//   Phase 2 BQ-only alerts (re-derived here, no browser needed):
//     top-20 SKU stockout, NDR high, stuck shipments, ads no-sales, CAC up
//
// Dedup: push_send_log UNIQUE(user_id, slot, sent_date) prevents double-sends per IST day.
// Stale check: errors if alerts-data.json or inv-data.json are older than 24 h.
// Evening: only sends if any alert is new vs morning's last send (avoid "nothing changed" noise).
// Pref filtering: respects per-user notification_prefs (morning, evening, logistics, sales_returns, inventory, targets).
// Subscription cleanup: removes 404/410 endpoint rows from push_subscriptions automatically.

import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'
import { BigQuery } from '@google-cloud/bigquery'
import { computePhase1StaticAlerts } from '../src/alerts/phase1Rules.js'
import { ALERT_RULES } from '../src/config/metricTargets.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// ── CLI args ──────────────────────────────────────────────────────────────────
const args = Object.fromEntries(process.argv.slice(2).map(a => a.startsWith('--') ? a.slice(2).split('=') : [a, true]))
const SLOT = args.slot
const DRY_RUN = !!args['dry-run']
if (SLOT !== 'morning' && SLOT !== 'evening') { console.error('Usage: --slot=morning|evening'); process.exit(1) }

// ── IST date helpers ──────────────────────────────────────────────────────────
const istParts = d => Object.fromEntries(
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d).map(x => [x.type, x.value])
)
const NOW = new Date()
const P = istParts(NOW)
const TODAY_IST = `${P.year}-${P.month}-${P.day}`
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

// ── Env ───────────────────────────────────────────────────────────────────────
const SB_URL = process.env.SUPABASE_PROJECT_URL
const SB_KEY = process.env.SUPABASE_SECRET_KEY
const VAPID_PUB = process.env.VAPID_PUBLIC_KEY
const VAPID_PRIV = process.env.VAPID_PRIVATE_KEY
const VAPID_EMAIL = process.env.VAPID_EMAIL || 'mailto:data.team@myfrido.com'
if (!SB_URL || !SB_KEY) throw new Error('Missing SUPABASE_PROJECT_URL or SUPABASE_SECRET_KEY')
if (!VAPID_PUB || !VAPID_PRIV) throw new Error('Missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY')

webpush.setVapidDetails(VAPID_EMAIL, VAPID_PUB, VAPID_PRIV)
const admin = createClient(SB_URL, SB_KEY, { auth: { autoRefreshToken: false, persistSession: false } })

// ── BigQuery ──────────────────────────────────────────────────────────────────
const bq = new BigQuery({ keyFilename: join(ROOT, 'sa_key.json'), projectId: 'frido-429506' })
const bqQuery = async sql => { const [rows] = await bq.query({ query: sql, useLegacySql: false }); return rows }

// ── Load static alert data files ──────────────────────────────────────────────
function loadJson(rel) {
  const path = join(ROOT, rel)
  const raw = readFileSync(path, 'utf-8')
  const data = JSON.parse(raw)
  const genAt = data.generatedAt ? new Date(data.generatedAt) : null
  if (genAt && NOW - genAt > 24 * 60 * 60 * 1000) {
    throw new Error(`${rel} is stale — generatedAt ${data.generatedAt} is older than 24 h`)
  }
  return data
}

const alertsData = loadJson('public/alerts-data.json')
const invData = loadJson('public/inv-data.json')

// ── Phase 1 static alerts ─────────────────────────────────────────────────────
const phase1Alerts = computePhase1StaticAlerts(alertsData, invData?.summary)
console.log(`Phase 1: ${phase1Alerts.length} alerts`)

// ── Phase 2 BQ-only alerts (the 5 excluded from phase1Rules.js) ───────────────
//
// These 5 are normally only computed in the browser from live API data.
// Here we re-derive them with targeted BQ queries so push can include them.
//
// Window: 15–21 days ago (mature logistics window, same as generate-alerts-cache.mjs).
const LOG_END = addDays(TODAY_IST, -15)
const LOG_START = addDays(TODAY_IST, -21)
const REV_END = addDays(TODAY_IST, -1 - (ALERT_RULES.revenueLagDays || 2))
const REV_START = addDays(REV_END, -6)

async function safeRun(name, fn) {
  try { const r = await fn(); console.log(`${name}: ok`); return r }
  catch (e) { console.error(`${name}: FAILED —`, e.message); return null }
}

const phase2Alerts = []

// #1 Top-20 SKU stockout — inventory snapshot + BQ sales
await safeRun('top20-stockout', async () => {
  const [snapRows] = await bq.query({
    query: `SELECT sku_code, SUM(CAST(available_qty AS INT64)) AS available
            FROM \`frido-429506.Frido_BigQuery.Frido_Unicommerce_3_Inventory_Snapshot_Inventory_Snapshot\`
            WHERE DATE(_PARTITIONTIME) = (SELECT MAX(DATE(_PARTITIONTIME)) FROM \`frido-429506.Frido_BigQuery.Frido_Unicommerce_3_Inventory_Snapshot_Inventory_Snapshot\`)
            GROUP BY sku_code`,
    useLegacySql: false,
  })
  // Top-20 by recent sales (Shopify primary channel, 7-day revenue end)
  const [salesRows] = await bq.query({
    query: `SELECT product_name AS sku_code, SUM(net_sales_quantity) AS qty
            FROM \`frido-429506.production.fact_all_platform_sales_report\`
            WHERE DATE(order_date) BETWEEN '${REV_START}' AND '${REV_END}'
              AND channel_name = 'Shopify'
            GROUP BY sku_code
            ORDER BY qty DESC
            LIMIT 20`,
    useLegacySql: false,
  })
  const topSkus = new Set(salesRows.map(r => r.sku_code))
  const snapMap = Object.fromEntries(snapRows.map(r => [r.sku_code, Number(r.available) || 0]))
  const oosTop20 = salesRows.filter(r => (snapMap[r.sku_code] || 0) === 0 && topSkus.has(r.sku_code))
  if (oosTop20.length > 0) {
    phase2Alerts.push({
      type: 'red', key: 'top20Stockout', category: 'inventory',
      title: `${oosTop20.length} of top-20 SKUs out of stock`,
      body: `${oosTop20.slice(0, 3).map(r => r.sku_code).join(', ')}${oosTop20.length > 3 ? ' and more' : ''} — zero Shopify inventory.`,
    })
  }
})

// #5b NDR high
await safeRun('ndr', async () => {
  const rows = await bqQuery(`
    SELECT
      COUNTIF(LOWER(unified_status) LIKE '%ndr%' OR LOWER(shipment_status) LIKE '%ndr%') AS ndr_count,
      COUNT(*) AS total
    FROM \`frido-429506.production.Clickpost_Shipment_Tracking_Report\`
    WHERE DATE(created_at) BETWEEN '${LOG_START}' AND '${LOG_END}'
      AND LOWER(shipment_type) = 'forward'`)
  const ndr = rows[0]
  const ndrCount = Number(ndr?.ndr_count) || 0
  const total = Number(ndr?.total) || 1
  const ndrPct = (ndrCount / total) * 100
  if (ndrCount > (ALERT_RULES.ndrCountThreshold || 50) && ndrPct > (ALERT_RULES.ndrPctThreshold || 10)) {
    phase2Alerts.push({
      type: 'amber', key: 'ndrHigh', category: 'logistics',
      title: `NDR count high: ${ndrCount} shipments`,
      body: `${ndrPct.toFixed(1)}% NDR rate in the ${LOG_START}–${LOG_END} window.`,
    })
  }
})

// #5a Stuck shipments
await safeRun('stuck', async () => {
  const rows = await bqQuery(`
    SELECT COUNT(*) AS stuck
    FROM \`frido-429506.production.Clickpost_Shipment_Tracking_Report\`
    WHERE DATE(created_at) BETWEEN '${LOG_START}' AND '${LOG_END}'
      AND LOWER(shipment_type) = 'forward'
      AND unified_status NOT IN ('delivered', 'rto_delivered', 'cancelled', 'lost')
      AND DATE(last_updated_at) < DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 3 DAY)`)
  const stuck = Number(rows[0]?.stuck) || 0
  if (stuck > (ALERT_RULES.stuckShipmentsThreshold || 100)) {
    phase2Alerts.push({
      type: 'amber', key: 'stuckShipments', category: 'logistics',
      title: `${stuck} shipments stuck for 3+ days`,
      body: `Forward shipments from ${LOG_START}–${LOG_END} with no update in 3+ days.`,
    })
  }
})

// #9 Ads spend with no D2C sales (a spend day where Shopify rev = 0 but ads spend > 0)
await safeRun('ads-no-sales', async () => {
  const rows = await bqQuery(`
    WITH shopify_rev AS (
      SELECT DATE(order_date) AS d, SUM(net_sales_quantity) AS orders
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE DATE(order_date) BETWEEN '${REV_START}' AND '${REV_END}'
        AND channel_name = 'Shopify'
      GROUP BY d
    ),
    ads_spend AS (
      SELECT DATE(date) AS d, SUM(spend) AS spend
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE DATE(date) BETWEEN '${REV_START}' AND '${REV_END}'
        AND channel_name IN ('Meta', 'Google')
        AND spend IS NOT NULL
      GROUP BY d
    )
    SELECT a.d
    FROM ads_spend a
    LEFT JOIN shopify_rev s ON s.d = a.d
    WHERE (s.orders IS NULL OR s.orders = 0) AND a.spend > 0`)
  if (rows.length > 0) {
    const dates = rows.map(r => r.d?.value || String(r.d)).join(', ')
    phase2Alerts.push({
      type: 'red', key: 'adsNoSales', category: 'sales_returns',
      title: `Ads spend with zero D2C orders: ${rows.length} day(s)`,
      body: `Days: ${dates}.`,
    })
  }
})

// #13 CAC up — total D2C ads spend / new customers this period vs prior period
await safeRun('cac', async () => {
  const rows = await bqQuery(`
    WITH cac AS (
      SELECT
        SUM(CASE WHEN DATE(order_date) BETWEEN '${REV_START}' AND '${REV_END}' AND is_first_order THEN 1 ELSE 0 END) AS new_cur,
        SUM(CASE WHEN DATE(order_date) BETWEEN '${addDays(REV_START, -7)}' AND '${addDays(REV_START, -1)}' AND is_first_order THEN 1 ELSE 0 END) AS new_prev
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE channel_name = 'Shopify'
        AND DATE(order_date) BETWEEN '${addDays(REV_START, -7)}' AND '${REV_END}'
    )
    SELECT new_cur, new_prev FROM cac`)
  const newCur = Number(rows[0]?.new_cur) || 0
  const newPrev = Number(rows[0]?.new_prev) || 0
  if (newPrev > 0 && newCur > 0 && newCur < newPrev * 0.8) {
    phase2Alerts.push({
      type: 'amber', key: 'cacUp', category: 'sales_returns',
      title: 'New customer count down vs prior week',
      body: `${newCur} new customers vs ${newPrev} prior week — acquisition efficiency declining.`,
    })
  }
})

console.log(`Phase 2: ${phase2Alerts.length} alerts`)

const allAlerts = [...phase1Alerts, ...phase2Alerts]
console.log(`Total: ${allAlerts.length} alerts across ${new Set(allAlerts.map(a => a.category)).size} categories`)

if (allAlerts.length === 0) {
  console.log('No alerts to send — exiting.')
  process.exit(0)
}

// ── Load all subscribed users + their prefs ───────────────────────────────────
const { data: subs, error: subsErr } = await admin
  .from('push_subscriptions')
  .select('id, user_id, endpoint, p256dh, auth')
if (subsErr) throw new Error(`Failed to load subscriptions: ${subsErr.message}`)
if (!subs?.length) { console.log('No subscriptions — exiting.'); process.exit(0) }

const userIds = [...new Set(subs.map(s => s.user_id))]
const { data: prefRows } = await admin
  .from('notification_prefs')
  .select('*')
  .in('user_id', userIds)
const prefsMap = Object.fromEntries((prefRows || []).map(p => [p.user_id, p]))

// ── Dedup: check who already got this slot today ──────────────────────────────
const { data: sentRows } = await admin
  .from('push_send_log')
  .select('user_id')
  .in('user_id', userIds)
  .eq('slot', SLOT)
  .eq('sent_date', TODAY_IST)
const alreadySent = new Set((sentRows || []).map(r => r.user_id))

// ── Evening "only if something new" logic ─────────────────────────────────────
// For evening, check if the same set of alert keys was sent in the morning.
// If keys are identical and no new alerts appeared, skip to avoid noise.
let morningAlertKeys = null
if (SLOT === 'evening') {
  const { data: morningLog } = await admin
    .from('push_send_log')
    .select('alert_keys')
    .eq('slot', 'morning')
    .eq('sent_date', TODAY_IST)
    .limit(1)
  morningAlertKeys = morningLog?.[0]?.alert_keys || null
}

const currentAlertKeys = allAlerts.map(a => a.key).sort()

if (SLOT === 'evening' && morningAlertKeys && JSON.stringify(morningAlertKeys) === JSON.stringify(currentAlertKeys)) {
  console.log('Evening: alert set unchanged from morning — nothing new to report.')
  process.exit(0)
}

// ── Send ──────────────────────────────────────────────────────────────────────
const DEFAULT_PREFS = { morning: true, evening: true, logistics: true, sales_returns: true, inventory: true, targets: false }

let sent = 0, skipped = 0, failed = 0, cleaned = 0

for (const sub of subs) {
  if (alreadySent.has(sub.user_id)) { skipped++; continue }

  const prefs = { ...DEFAULT_PREFS, ...(prefsMap[sub.user_id] || {}) }

  // Check slot pref
  if (SLOT === 'morning' && !prefs.morning) { skipped++; continue }
  if (SLOT === 'evening' && !prefs.evening) { skipped++; continue }

  // Filter alerts by user prefs
  const userAlerts = allAlerts.filter(a => {
    if (a.category === 'logistics') return prefs.logistics
    if (a.category === 'sales_returns') return prefs.sales_returns
    if (a.category === 'inventory') return prefs.inventory
    if (a.category === 'targets') return prefs.targets
    return true
  })

  if (!userAlerts.length) { skipped++; continue }

  // Build notification payload
  const redAlerts = userAlerts.filter(a => a.type === 'red')
  const title = redAlerts.length > 0
    ? `⚠ ${redAlerts.length} critical alert${redAlerts.length > 1 ? 's' : ''} — Frido Navigator`
    : `${userAlerts.length} alert${userAlerts.length > 1 ? 's' : ''} — Frido Navigator`
  const body = userAlerts.slice(0, 3).map(a => a.title).join(' · ')
    + (userAlerts.length > 3 ? ` +${userAlerts.length - 3} more` : '')

  const payload = JSON.stringify({
    title,
    body,
    icon: '/icon-192.png',
    badge: '/badge-72.png',
    tag: `frido-${SLOT}-${TODAY_IST}`,
    data: { url: '/?alerts=1', slot: SLOT, alertCount: userAlerts.length },
  })

  if (DRY_RUN) {
    console.log(`[dry-run] Would send to user ${sub.user_id}: ${title} | ${body}`)
    sent++
    continue
  }

  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      payload,
      { urgency: SLOT === 'morning' ? 'normal' : 'low', TTL: 4 * 60 * 60 }
    )
    await admin.from('push_subscriptions').update({ last_success_at: new Date().toISOString() }).eq('id', sub.id)
    // Log the send (dedup). Upsert is safe if GH Actions runs twice.
    await admin.from('push_send_log').upsert(
      { user_id: sub.user_id, slot: SLOT, sent_date: TODAY_IST, alert_keys: currentAlertKeys },
      { onConflict: 'user_id,slot,sent_date' }
    )
    sent++
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) {
      console.log(`Removing expired subscription ${sub.id} for user ${sub.user_id}`)
      await admin.from('push_subscriptions').delete().eq('id', sub.id)
      cleaned++
    } else {
      console.error(`Failed to send to user ${sub.user_id}:`, err.message)
      failed++
    }
  }
}

console.log(`Done — slot=${SLOT} date=${TODAY_IST} sent=${sent} skipped=${skipped} failed=${failed} cleaned=${cleaned}${DRY_RUN ? ' [DRY RUN]' : ''}`)
if (failed > 0) process.exit(1)
