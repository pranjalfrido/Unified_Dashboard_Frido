import { applyD2cSubChannelNet } from './_d2cNet.js'
import { splitRollupRows, ROLLUP_KEYS, prevSummaryBySub, prevDailyBySub, catPrevBySub, subCatPrevBySub, skuPrevBySub, stateMapBySub, cityRowsBySub, regionRowsBySub, tierRowsBySub } from './_subChannelRollup.js'
import { getBQ, buildQuery, netRevenueSelectFragment, computeNetRevenueMeasures, vcReturnsSelectFragment, eboSubChannelCondition, EBO_SUB_CHANNELS, runQueriesLimited, buildReturnRateMature, buildFkReturnRateMature, buildOfflineCreditNoteRateMature, offlineNetFromTotals, applyOfflinePrev, requestTimer } from './_bq.js'
import { buildRollingRateMap, resolveDailySkuComponents, CHANNEL_COMPONENTS } from './_returnComponents.js'
import { MIRROR_MARKETS, MIRROR_CHANNELS, addMirrorQueries, asFirstcryRows } from '../src/config/mirrorMarkets.js'
import { getPool } from './_db.js'
import { getStoreIdMap, getStoreCosts, getCostForMonth, scaleFixedCosts, storeNameFor } from './_store_pnl.js'
import { getPhaseDef, pickPhaseFields } from './_bqPhases.js'
import { withAdsSplit, adsDailyByCategorySQL, adsCategoryBreakdownSQL } from './_adsSplit.js'
import { loadSndRateSlabs, rateForWeight, loadFkSndRatecard, resolveFkRate } from './_sndRates.js'
import { addLegacyIntlToChMap } from './_intlSplit.js'
import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { gateAdsPayload, callerAccess, withAccessMarker } from './_overviewGate.js'
import { mayReadAdsData } from './_overviewSections.js'
import { d2cHourlyHandler } from './_d2cHourly.js'
import { intlSalesHandler } from './_intlSales.js'
import { createRangeCache, rangeKey, isLiveRange } from './_liveRangeCache.js'

// Query keys that belong to one channel other than EBO (D2C/Shopify, Flipkart, Myntra, Amazon SC/VC, Blinkit,
// Instamart, Zepto, FirstCry, CRED, Offline, International) — skipped for an EBO MyFrido / Mobility request.
export const OTHER_CHANNEL_QUERY = /^(sh[A-Z]|shopify|mobility|fk|mn[A-Z]|amzSC|amzVC|bl[A-Z]|in[A-Z]|intl|fc[A-Z]|cr[A-Z]|zp[A-Z]|off|prev(Shopify|Sh[A-Z]|Fk|Mn|Bl|Fc|Cr|Intl|AmzSC|Offline))|Fk$/

// EBO store × month revenue (joined to the POS store_id by order number). `b` is the base CTE: the page's own base,
// or the sub-channel-agnostic one for eboStoreMonthlyAll (EBO MyFrido / Mobility fixed-cost split).
const eboStoreMonthlySQL = b => `WITH q AS (${b}),
  store_map AS (
    SELECT DISTINCT order_name, store_id
    FROM \`frido-429506.production.fact_shopify_myfrido_mobility_all_orders\`
    WHERE store_id IS NOT NULL AND TRIM(store_id) != ''
  )
  SELECT
    sm.store_id,
    FORMAT_DATE('%Y-%m', q.OrderDate) AS month,
    SUM(q.SellingPrice_Inc_GST) AS gross_inc_gst,
    SUM(q.SellingPrice_Exc_GST) AS gross_exc_gst,
    SUM(CASE WHEN q.Order_Status='CIR' THEN q.SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
    SUM(CASE WHEN q.Order_Status='RTO' THEN q.SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
    SUM(CASE WHEN q.Order_Status='Return' THEN q.SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
    SUM(CASE WHEN q.Order_Status='Cancelled' THEN q.SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev,
    COUNT(DISTINCT q.OrderId) AS orders,
    SUM(q.ItemQty) AS units,
    SUM(q.ItemQty * q.Weight_gms) AS weight_gms
  FROM q JOIN store_map sm ON q.OrderId = sm.order_name
  WHERE q.Channel='Retail'
  GROUP BY sm.store_id, month`


// Sub-category "first order date" lookup — precomputed static file (public/subcat-first-order.json),
// read here server-side once and cached in a module-level variable.
let subCatFirstOrderStatic = null
function loadSubCatFirstOrder() {
  if (subCatFirstOrderStatic) return subCatFirstOrderStatic
  try {
    const p = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'subcat-first-order.json')
    subCatFirstOrderStatic = JSON.parse(readFileSync(p, 'utf8')).subCatFirstOrderMap || {}
  } catch { subCatFirstOrderStatic = {} }
  return subCatFirstOrderStatic
}

// Stock-movement rate for Vendor Central and quick commerce (Blinkit/Zepto/Instamart): ₹10/kg.
// Seller Central and D2C keep their own ₹4/kg (separate constants, unchanged).
const PO_CHANNEL_STOCK_MOVEMENT_PER_KG = 10

// Q-commerce (Blinkit/Zepto/Instamart) SnD — identical formula across all three, per user:
// SnD = stock-movement cost only: SUM(ItemQty*Weight_gms) for the row, rounded up to the nearest
// slab via rateForWeight(), then (slab.weightGm/1000) × ₹10. Changed 2026-12-21 (Suraj): the
// fact table's selling price for these channels is now the PO rate (what Frido is paid), so the
// platform margin is already out of revenue — the old platform_margin% component is removed so
// it isn't deducted twice. No returns for these 3 channels, so gross/units are the full sale.
function computeQcSnd(rows) {
  const weightSlabs = loadSndRateSlabs()
  const STOCK_MOVEMENT_RATE_PER_KG = PO_CHANNEL_STOCK_MOVEMENT_PER_KG
  const sndBySku = {}
  const dailyPnLBySku = []
  ;(rows || []).forEach(x => {
    const units = parseFloat(x.units) || 0
    const gross = parseFloat(x.gross) || 0
    const excRev = parseFloat(x.exc_rev) || 0
    const net = excRev

    let snd = 0
    if (excRev > 0) {
      const weightGm = parseFloat(x.total_weight) || 0
      if (weightGm > 0) {
        const wRate = rateForWeight(weightSlabs, weightGm)
        if (wRate) snd += (wRate.weightGm / 1000) * STOCK_MOVEMENT_RATE_PER_KG
      }
      sndBySku[x.sku] = (sndBySku[x.sku] || 0) + snd
    }
    if (units > 0 || gross > 0) {
      dailyPnLBySku.push({ date: x.order_date, sku: x.sku, gross, excRev, net, units, snd })
    }
  })
  return { sndBySku, dailyPnLBySku }
}

// Server-side in-memory cache with 5-minute TTL
const cache = new Map()
const CACHE_TTL = 30 * 60 * 1000

// FK latest date cached for 1 hour — only changes when new FK data lands (daily)
let fkLatestCache = { date: null, ts: 0 }
const FK_LATEST_TTL = 60 * 60 * 1000

// Bumped 2026-08-25 (v10): amzSC.monthlyProductSettlement's bucket field names changed
// (commission/fulfilment/promotionsOther → referralFee/fulfilmentFee/storageFee/
// promotionsAdjustments). Bumped again same day (v11): monthlyProductSettlement's 5 real
// buckets now apply the same coverage-floor + rolling-window gross-up the main Financial View's
// CM1 already uses, instead of showing only the matched-settlement slice — a cached pre-gross-up
// response would otherwise keep showing understated figures for any month below ~100% coverage.

// Which queries each staged-loading phase runs and which response fields it returns live in
// api/_bqPhases.js (generated from measured query→field dependencies — this replaces the old
// hand-kept SLOW_QUERY_KEYS / SLOW_PAYLOAD_KEYS / CHANNEL_SLOW_FIELDS lists, which had drifted:
// the old 'fast' phase returned chMap / netRevenueCalc / returnRev / *.resolvedDailySKU computed
// WITHOUT the resolved-engine queries they need, and 'slow' alone crashed on chMap['Shopify']).

// v14: staged phases (fast/sales_detail/pnl_detail/ads_detail) + shopify.dailySkuCostRows removed
// v15: pnl_detail ships pnlAgg / pnlTrend instead of the per-SKU-per-day rows; new pnl_margin phase
const CACHE_VERSION = 16
function getCacheKey(body) {
  const { start, end, category, subCategory, sku, subChannel, voucher, channel, region, tier, state, city, country, paymentType, channelGroup, phase } = body
  return JSON.stringify({ v: CACHE_VERSION, start, end, category, subCategory, sku, subChannel, voucher, channel, region, tier, state, city, country, paymentType, channelGroup, phase: phase || null })
}

function getFromCache(key) {
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() - entry.ts > CACHE_TTL) { cache.delete(key); return null }
  return entry.data
}

function setInCache(key, data) {
  // Keep cache size bounded to 200 entries
  if (cache.size >= 200) {
    const oldest = cache.keys().next().value
    cache.delete(oldest)
  }
  cache.set(key, { data, ts: Date.now() })
}

// Ads campaigns (read-only SELECT on the ads fact table): current-period figures, previous-period spend and the product(s) / categor(ies) each campaign is
// linked to, top 50 campaigns per platform. Used by the fast phase and by the light { adsCampaigns } request below (same SQL).
function adsCampaignsSQL(start, end, ps, pe) {
  return `SELECT platform, ad_type, campaign_name, spend, revenue, impressions, clicks, orders, ROUND(SAFE_DIVIDE(clicks, impressions)*100,2) AS ctr, ROUND(SAFE_DIVIDE(spend, clicks),2) AS cpc, ROUND(SAFE_DIVIDE(revenue, spend),2) AS roas, prev_spend, link_products, link_categories, n_platform FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY platform ORDER BY spend DESC) AS rn, COUNT(*) OVER (PARTITION BY platform) AS n_platform FROM (SELECT platform, ad_type, campaign_name, ROUND(SUM(IF(report_date BETWEEN '${start}' AND '${end}', spend, 0)),0) AS spend, ROUND(SUM(IF(report_date BETWEEN '${start}' AND '${end}', revenue, 0)),0) AS revenue, ROUND(SUM(IF(report_date BETWEEN '${start}' AND '${end}', impressions, 0)),0) AS impressions, ROUND(SUM(IF(report_date BETWEEN '${start}' AND '${end}', clicks, 0)),0) AS clicks, ROUND(SUM(IF(report_date BETWEEN '${start}' AND '${end}', orders, 0)),0) AS orders, ROUND(SUM(IF(report_date BETWEEN '${ps}' AND '${pe}', spend, 0)),0) AS prev_spend, STRING_AGG(DISTINCT IF(report_date BETWEEN '${start}' AND '${end}' AND target_type = 'product' AND TRIM(COALESCE(product_name, '')) != '', TRIM(product_name), NULL), '||') AS link_products, STRING_AGG(DISTINCT IF(report_date BETWEEN '${start}' AND '${end}' AND target_type = 'product' AND TRIM(COALESCE(category, '')) != '', TRIM(category), NULL), '||') AS link_categories FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN LEAST(DATE '${ps}', DATE '${start}') AND '${end}' GROUP BY platform, ad_type, campaign_name HAVING spend > 0)) WHERE rn <= 50 ORDER BY spend DESC`
}
function mapAdsCampaign(x) {
  return { platform: x.platform, adType: x.ad_type, campaign: x.campaign_name, spend: parseFloat(x.spend)||0, revenue: parseFloat(x.revenue)||0, impressions: parseFloat(x.impressions)||0, clicks: parseFloat(x.clicks)||0, orders: parseFloat(x.orders)||0, ctr: parseFloat(x.ctr)||0, cpc: parseFloat(x.cpc)||0, roas: parseFloat(x.roas)||0, prevSpend: parseFloat(x.prev_spend)||0, nPlatform: parseInt(x.n_platform)||0, products: x.link_products ? String(x.link_products).split('||') : [], categories: x.link_categories ? String(x.link_categories).split('||') : [] }
}

// Live-range answers (end date today or later): 10-minute per-instance cache keyed by phase + range + every filter + the caller's ad
// visibility, single flight, admin-only bypass. See api/_liveRangeCache.js and docs/responsive/LIVE_RANGE_CACHE.md. No SQL change.
const liveCache = createRangeCache()
export const _liveCache = liveCache
const captureRes = () => {
  const r = { code: 200, body: undefined, headers: {}, setHeader(k, v) { r.headers[k] = v }, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }
  return r
}
export default async function handler(req, res) {
  const b = req.body
  if (req.method !== 'POST' || !b || typeof b !== 'object' || b.adsMonthly || b.adsCampaigns || !b.start || !b.end || !isLiveRange(b.end)) return handlerCore(req, res)
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  const who = await callerAccess(req)
  const scope = who.everything || mayReadAdsData(who) ? 'ads' : 'noads'
  const hdr = n => String(req.headers?.[n] || '')
  const wantsBypass = b.nocache === true || b.nocache === 1 || hdr('x-nocache') === '1' || req.query?.nocache === '1'
  const bypass = wantsBypass && who.admin === true
  const out = await liveCache.get(rangeKey('bq', b, scope), async () => {
    const cap = captureRes()
    await handlerCore(Object.assign(Object.create(req), { __access: who }), cap)
    return { status: cap.code, body: cap.body }
  }, { bypass })
  res.setHeader('X-Cache-Live', out.source.toUpperCase())
  // Trimmed answers carry this caller's marker (the cached body may hold another caller's reason, so it is set again here).
  const trimmed = !(who.everything || mayReadAdsData(who)) && out.status === 200
  return res.status(out.status).json(trimmed ? withAccessMarker(out.body, who) : out.body)
}

async function handlerCore(req, res) {
  const timer = requestTimer('bq')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  // Overview section access: the ad-spend fields leave the server only for people who may read them (api/_overviewGate.js).
  await gateAdsPayload(req, res)

  // Sales > D2C > Today's hourly sales: raw Shopify orders by IST hour, its own small queries + 5-min cache (api/_d2cHourly.js).
  if (req.body?.phase === 'd2c_hourly') return d2cHourlyHandler(req, res, timer)

  // Sales > International: its own queries + 30-min cache (api/_intlSales.js).
  if (req.body?.phase === 'intl_sales') return intlSalesHandler(req, res, timer)

  // Ads "Last 6 months" (ADS_MASTER_PLAN.md Part B §1.2): monthly ad spend / clicks / impressions per
  // platform + monthly channel sales ex GST (same base and Channel grouping as the cards' chMap, no
  // late-report estimates). One extra request, cached here and in the browser session.
  if (req.body?.adsMonthly) {
    const { from, to } = req.body
    const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '')
    if (!isDate(from) || !isDate(to)) return res.status(400).json({ error: 'Bad from / to' })
    const ck = `adsMonthly|${from}|${to}`
    const hit = getFromCache(ck)
    if (hit) { timer.markCacheHit(ck); timer.finish(res); return res.json(hit) }
    timer.markCacheMiss(ck)
    try {
      const bqm = getBQ()
      const [[spendRows], [salesRows]] = await Promise.all([
        bqm.query({ query: `SELECT FORMAT_DATE('%Y-%m', report_date) AS month, platform, SUM(spend) AS spend, SUM(clicks) AS clicks, SUM(impressions) AS impressions FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN '${from}' AND '${to}' GROUP BY 1, 2` }),
        bqm.query({ query: `WITH q AS (${buildQuery(from, to, {})}) SELECT FORMAT_DATE('%Y-%m', OrderDate) AS month, Channel, SUM(SellingPrice_Exc_GST) AS exc_rev FROM q GROUP BY 1, 2` }),
      ])
      const out = {
        from, to,
        spend: spendRows.map(x => ({ month: x.month, platform: x.platform, spend: Number(x.spend) || 0, clicks: Number(x.clicks) || 0, impressions: Number(x.impressions) || 0 })),
        sales: salesRows.map(x => ({ month: x.month, channel: x.Channel === 'Retail' ? 'EBO' : x.Channel, excRev: Number(x.exc_rev) || 0 })),
      }
      setInCache(ck, out)
      timer.finish(res)
      return res.json(out)
    } catch (e) {
      timer.finish(res)
      return res.status(500).json({ error: String(e.message || e).slice(0, 300) })
    }
  }

  // Ads Campaigns table (new desktop layout): only the campaigns SELECT above, for one range, without the rest of the fast phase. Cached like adsMonthly.
  if (req.body?.adsCampaigns) {
    const { start: cs, end: ce } = req.body
    const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '')
    if (!isDate(cs) || !isDate(ce)) return res.status(400).json({ error: 'Bad start / end' })
    const ck = `adsCampaigns|${cs}|${ce}`
    const hit = getFromCache(ck)
    if (hit) { timer.markCacheHit(ck); timer.finish(res); return res.json(hit) }
    timer.markCacheMiss(ck)
    try {
      const n = Math.round((new Date(ce) - new Date(cs)) / 86400000) + 1
      const cpe = new Date(cs); cpe.setDate(cpe.getDate() - 1)
      const cps = new Date(cpe); cps.setDate(cps.getDate() - n + 1)
      const [rows] = await getBQ().query({ query: adsCampaignsSQL(cs, ce, cps.toISOString().slice(0, 10), cpe.toISOString().slice(0, 10)) })
      const out = { start: cs, end: ce, campaigns: rows.map(mapAdsCampaign) }
      setInCache(ck, out)
      timer.finish(res)
      return res.json(out)
    } catch (e) {
      timer.finish(res)
      return res.status(500).json({ error: String(e.message || e).slice(0, 300) })
    }
  }

  const { start, end, category, subCategory, sku, subChannel, voucher, channel: activeChannel, region, tier, state, city, country, paymentType, channelGroup, phase } = req.body
  if (!start || !end) return res.status(400).json({ error: 'Missing start or end date' })

  const cacheKey = getCacheKey(req.body)
  const liveRange = isLiveRange(end)   // live ranges are cached by the 10-minute layer in handler() instead
  const cached = liveRange ? null : getFromCache(cacheKey)
  if (cached) {
    timer.markCacheHit(cacheKey)
    res.setHeader('X-Cache', 'HIT')
    timer.finish(res)
    return res.json(cached)
  }
  timer.markCacheMiss(cacheKey)

  const bq = getBQ()

  // Compute previous period dates (same length, immediately before start)
  const startD = new Date(start), endD = new Date(end)
  const nDaysRange = Math.round((endD - startD) / 86400000) + 1
  const prevEnd = new Date(startD); prevEnd.setDate(prevEnd.getDate() - 1)
  const prevStart = new Date(prevEnd); prevStart.setDate(prevStart.getDate() - nDaysRange + 1)
  const ps = prevStart.toISOString().slice(0, 10), pe = prevEnd.toISOString().slice(0, 10)

  // MoM: same date range shifted back 1 month
  const momStartD = new Date(startD); momStartD.setMonth(momStartD.getMonth() - 1)
  const momEndD = new Date(endD); momEndD.setMonth(momEndD.getMonth() - 1)
  const moms = momStartD.toISOString().slice(0, 10), mome = momEndD.toISOString().slice(0, 10)

  // YoY: same date range shifted back 1 year
  const yoyStartD = new Date(startD); yoyStartD.setFullYear(yoyStartD.getFullYear() - 1)
  const yoyEndD = new Date(endD); yoyEndD.setFullYear(yoyEndD.getFullYear() - 1)
  const yoys = yoyStartD.toISOString().slice(0, 10), yoye = yoyEndD.toISOString().slice(0, 10)

  // Run all aggregation queries in parallel directly on BigQuery
  const base = buildQuery(start, end, { category, subCategory, sku, subChannel, voucher, region, tier, state, city, country, paymentType, channelGroup })
  // Sub-channel-agnostic base — used only to list all available D2C sub-channels for the
  // toggle itself, so the option list doesn't collapse to just the currently-selected one.
  const baseNoSubCh = buildQuery(start, end, { category, subCategory, sku, voucher, region, tier, state, city, country, paymentType, channelGroup })
  // Offline Credit Notes are excluded from `base` by default (every other query in this file sums
  // SellingPrice_Inc_GST with no Order_Status filter, so leaving Credit Notes in would silently
  // inflate revenue). Only the offline-specific queries — which explicitly CASE on Order_Status —
  // need Credit Note rows present, so they alone use this variant.
  const baseWithCN = buildQuery(start, end, { category, subCategory, sku, subChannel, voucher, region, tier, state, city, country, paymentType, channelGroup, includeCreditNotes: true })
  const prevBaseWithCN = buildQuery(ps, pe, { category, subCategory, sku, subChannel, voucher, region, tier, state, city, country, paymentType, channelGroup, includeCreditNotes: true })
  const prevBase = buildQuery(ps, pe, { category, subCategory, sku, subChannel, voucher, region, tier, state, city, country, paymentType, channelGroup })
  const momBase = buildQuery(moms, mome, { category, subCategory, sku, subChannel, voucher, region, tier, state, city, country, paymentType, channelGroup })
  const yoyBase = buildQuery(yoys, yoye, { category, subCategory, sku, subChannel, voucher, region, tier, state, city, country, paymentType, channelGroup })
  // momBase and yoyBase are only used inside momYoyTotals (merged UNION ALL) — not referenced elsewhere


  // Detect if selected range is entirely after latest FK data — cached 1hr since it only
  // changes when new Flipkart data lands (daily), so no need to re-query on every request.
  if (Date.now() - fkLatestCache.ts > FK_LATEST_TTL) {
    const [[fkLatestRow]] = await bq.query({ query: `SELECT MAX(OrderDate) AS latest FROM \`frido-429506.production.fact_all_platform_sales_report\` WHERE Channel='Flipkart'`, maximumBytesBilled: '1000000000' })
    fkLatestCache = { date: fkLatestRow?.latest?.value || fkLatestRow?.latest || null, ts: Date.now() }
  }
  const fkLatestDate = fkLatestCache.date
  let fkStart = start, fkEnd = end
  if (fkLatestDate && start > fkLatestDate) {
    // Shift the FK query window so it ends at fkLatestDate with same number of days
    const fkEndD = new Date(fkLatestDate)
    const fkStartD = new Date(fkEndD); fkStartD.setDate(fkStartD.getDate() - nDaysRange + 1)
    fkStart = fkStartD.toISOString().slice(0, 10)
    fkEnd = fkLatestDate
  }
  const fkBase = buildQuery(fkStart, fkEnd, { category, subCategory, sku, subChannel, voucher, region, tier, state, city, country, paymentType, channelGroup })

  // Amazon SC S&D day-wise rate card — settlement coverage for a given order date climbs
  // gradually (empirically ~0% at day 0 to ~85-100% by ~day 10-14) and even old days never
  // fully reach 100% (a persistent 5-20% residual never settles). A fixed "older than 30 days
  // = fully real, newer = fully estimated" split (the old approach) is wrong on both ends: it
  // silently zeroes out the permanent residual gap on old days (understating S&D — this is what
  // caused June's S&D% to read ~17% instead of the real ~23%), and it throws away perfectly
  // good partial data on recent days. The fix computes a real S&D% PER DAY PER (Category,
  // SubCategory) from whatever settlement data actually exists for that day, then "grosses up"
  // — applies that rate to the day's FULL net revenue, not just the matched/settled portion —
  // so the unsettled residual is assumed to behave like the settled majority. A day's own rate
  // is only trusted once its own coverage crosses RATE_COVERAGE_FLOOR; below that (freshly
  // placed orders with near-zero settlement yet) it borrows the trailing rolling-window rate
  // instead, anchored to *today* so it always uses the most recently well-settled data available.
  const RATE_COVERAGE_FLOOR = 0.3
  const today = new Date()
  const rollingEndD = new Date(today); rollingEndD.setDate(rollingEndD.getDate() - 14)
  const rollingStartD = new Date(rollingEndD); rollingStartD.setDate(rollingStartD.getDate() - 29)
  const rollingStart = rollingStartD.toISOString().slice(0, 10), rollingEnd = rollingEndD.toISOString().slice(0, 10)

  const queries = {
    totals: subChannel === 'International'
      ? (() => { const cWhere = country ? ` AND source_system = '${country.replace(/'/g,"''")}'` : ''; return `SELECT COUNT(DISTINCT order_id) AS n_orders, SUM(final_total_incl_tax) AS total_rev, SUM(total_excl_tax) AS total_exc_rev, SUM(qty) AS total_qty, COUNT(DISTINCT order_date) AS n_days, COUNT(DISTINCT customer_id) AS n_custs FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${start}' AND '${end}' AND (financial_status IS NULL OR financial_status != 'voided')${cWhere}` })()
      : `WITH q AS (${base}) SELECT COUNT(DISTINCT OrderId) AS n_orders, SUM(SellingPrice_Inc_GST) AS total_rev, SUM(SellingPrice_Exc_GST) AS total_exc_rev, SUM(ItemQty) AS total_qty, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_qty, COUNT(DISTINCT OrderDate) AS n_days, COUNT(DISTINCT CustomerId) AS n_custs, SUM(CASE WHEN (Channel='Amazon' AND SubChannel IN ('Amazon Seller Central','Amazon International')) OR Channel='Flipkart' OR Channel='Myntra' OR (Channel='Shopify' AND SubChannel != 'Shopify International') THEN SellingPrice_Inc_GST ELSE 0 END) AS return_trackable_rev FROM q`,
    // Excludes Shopify International by SubChannel alone (NOT the old "Channel='Shopify' AND
    // SubChannel='Shopify International'" pair) — international orders now carry Channel=
    // 'International' (not 'Shopify'), so the old pair-based NOT() had gone trivially-true for
    // these rows and started leaking them back in as their own Channel='International' group.
    byChannel: `WITH q AS (${base}) SELECT Channel, SubChannel, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS qty, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status = 'Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev FROM q WHERE SubChannel != 'Shopify International' GROUP BY Channel, SubChannel ORDER BY rev DESC`,
    // AOV/ASP scope: All-tab blended AOV/ASP should only reflect channels with reliable per-order
    // economics — Shopify, Amazon Seller Central, Myntra, Flipkart, Firstcry, CRED — excluding
    // Amazon Vendor Central, quick-commerce (Blinkit/Zepto/Instamart, no order-level AOV concept),
    // and Offline (B2B/distributor bulk orders skew AOV/ASP heavily).
    aspAovTotals: `WITH q AS (${base}) SELECT COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_qty FROM q WHERE (Channel='Shopify' AND SubChannel != 'Shopify International') OR (Channel='Amazon' AND SubChannel='Amazon Seller Central') OR Channel IN ('Myntra','Flipkart','Firstcry','CRED')`,
    shopifyIntlTotals: subChannel === 'International' ? `SELECT 0 AS intl_rev, 0 AS intl_exc_rev` : `SELECT SUM(final_total_incl_tax) AS intl_rev, SUM(total_excl_tax) AS intl_exc_rev FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${start}' AND '${end}' AND (financial_status IS NULL OR financial_status != 'voided')`,
    prevShopifyIntlTotals: subChannel === 'International' ? `SELECT 0 AS intl_rev, 0 AS intl_exc_rev` : `SELECT SUM(final_total_incl_tax) AS intl_rev, SUM(total_excl_tax) AS intl_exc_rev FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${ps}' AND '${pe}' AND (financial_status IS NULL OR financial_status != 'voided')`,
    // Mobility net revenue uses manager-defined filter (FinancialStatus × Order_Status whitelist)
    // instead of the generic retained-share formula. Only SellingPrice_Exc_GST from qualifying
    // rows is summed — no GST, no deduction %, just the exact combinations that count as real sales.
    // Category filter added alongside SubChannel='Mobility' — SubChannel is an ORDER-level tag
    // that can carry a non-Mobility PRODUCT category (e.g. a Mobility-storefront customer buying
    // a pillow); left unfiltered, this whitelist total silently included those stray rows'
    // revenue even after pnlSalesRows (the row-level Category/SubCategory breakdown) started
    // excluding them, causing this whole-range total to permanently disagree with the sum of its
    // own per-row breakdown. Category IS NULL is included since some Mobility rows have no
    // Category tagged at all in the raw fact table (same category-inference behavior as
    // salesCategoryOrders' item-master LEFT JOIN, which falls back to 'Others' for the same case —
    // here we still treat untagged rows as Mobility since we can't identify them as stray).
    // NOT (OrderId LIKE '%_EX%') excludes the recreated re-shipment order Frido's ops team creates
    // for every exchange (see buildQuery in api/_bq.js for the full mechanic) — without it, an
    // Exchange-status row counted here would double up with its own recreated '_EX...' sibling,
    // which also qualifies (Order_Status='Exchange') under this same whitelist.
    mobilityNetCalc: `SELECT SubCategory AS sub_category, ROUND(SUM(SellingPrice_Exc_GST), 2) AS net_rev FROM \`frido-429506.production.fact_all_platform_sales_report\` WHERE OrderDate BETWEEN '${start}' AND '${end}' AND Channel = 'Shopify' AND SubChannel = 'Mobility' AND NOT (OrderId LIKE '%_EX%') AND (Category IS NULL OR TRIM(Category) = '' OR Category = 'Mobility' OR Category LIKE 'Sparepart%') AND LOWER(COALESCE(FinancialStatus,'')) NOT LIKE '%refund%' AND ((FinancialStatus = 'paid' AND (Order_Status IN ('Delivered','Dispatched','Exchange') OR Order_Status IS NULL OR TRIM(Order_Status) = '' OR Order_Status = 'null')) OR (FinancialStatus IN ('pending','partially_paid') AND Order_Status IN ('Delivered','Dispatched','Exchange'))) GROUP BY SubCategory`,
    // mobilityNetBySubCat merged into mobilityNetCalc — mobilityNetCalc now groups by SubCategory
    // so the per-SubCategory rows replace both queries. The total is derived in payload by summing.
    // shNetCalc / prevShNetCalc feed the shared measures layer (netRevenueSelectFragment +
    // computeNetRevenueMeasures in _bq.js) — the same fragment every tab uses, so Net Revenue/
    // GST/return-rate math can never drift between Shopify, other channels, and the All tab.
    shNetCalc: subChannel === 'International'
      ? (() => { const cWhere = country ? ` AND source_system = '${country.replace(/'/g,"''")}'` : ''; return `SELECT SUM(final_total_incl_tax) AS gross_inc_gst, SUM(total_excl_tax) AS gross_exc_gst, 0 AS cancel_rev, 0 AS rto_rev, 0 AS return_rev, 0 AS cir_rev, 0 AS exch_rev, 0 AS exch_orders FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${start}' AND '${end}' AND (financial_status IS NULL OR financial_status != 'voided')${cWhere}` })()
      : `WITH q AS (${base}) SELECT ${netRevenueSelectFragment()}, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch_orders, SUM(CASE WHEN Order_Status='Cancelled' AND PaymentMode='COD' THEN SellingPrice_Inc_GST ELSE 0 END) AS cod_cancel_rev FROM q WHERE Channel='Shopify' AND SubChannel != 'Shopify International' AND SubChannel != 'Retail Store'`,
    prevShNetCalc: subChannel === 'International'
      ? (() => { const cWhere = country ? ` AND source_system = '${country.replace(/'/g,"''")}'` : ''; return `SELECT SUM(final_total_incl_tax) AS gross_inc_gst, SUM(total_excl_tax) AS gross_exc_gst, 0 AS cancel_rev, 0 AS rto_rev, 0 AS return_rev, 0 AS cir_rev, 0 AS exch_rev, 0 AS exch_orders, 0 AS cod_cancel_rev FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${ps}' AND '${pe}' AND (financial_status IS NULL OR financial_status != 'voided')${cWhere}` })()
      : `WITH q AS (${prevBase}) SELECT ${netRevenueSelectFragment()}, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch_orders, SUM(CASE WHEN Order_Status='Cancelled' AND PaymentMode='COD' THEN SellingPrice_Inc_GST ELSE 0 END) AS cod_cancel_rev FROM q WHERE Channel='Shopify' AND SubChannel != 'Shopify International' AND SubChannel != 'Retail Store'`,
    byDate: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, Channel, SubChannel, SUM(SellingPrice_Inc_GST) AS rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status NOT IN ('Cancelled','RTO','Return','CIR') THEN SellingPrice_Exc_GST ELSE 0 END) AS net_exc_rev FROM q GROUP BY date, Channel, SubChannel ORDER BY date`,
    byCategory: `WITH q AS (${base}) SELECT Category, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_units FROM q GROUP BY Category ORDER BY rev DESC`,
    byState: `WITH q AS (${base}) SELECT CASE WHEN TRIM(State) IS NULL OR TRIM(State) IN ('','-') THEN 'OTHERS' ELSE UPPER(TRIM(State)) END AS state, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, COUNT(DISTINCT City) AS cities FROM q WHERE State IS NOT NULL GROUP BY 1 ORDER BY rev DESC`,
    shCategory: `WITH q AS (${base}) SELECT Category, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_units, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancelled, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return') THEN OrderId END) AS rto, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status='Cancelled' AND PaymentMode='COD' THEN SellingPrice_Inc_GST ELSE 0 END) AS cod_cancel_rev, SUM(CASE WHEN Order_Status IN ('RTO','Return') THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev FROM q WHERE Channel='Shopify' GROUP BY Category ORDER BY rev DESC`,
    // shCategoryPrev removed — derived from shSubCategoryPrev in payload (confirmed perfect match)
    shSubCategory: `WITH q AS (${base}) SELECT Category, SubCategory, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_units, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancelled, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return') THEN OrderId END) AS rto, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status='Cancelled' AND PaymentMode='COD' THEN SellingPrice_Inc_GST ELSE 0 END) AS cod_cancel_rev, SUM(CASE WHEN Order_Status IN ('RTO','Return') THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev FROM q WHERE Channel='Shopify' GROUP BY Category, SubCategory ORDER BY rev DESC`,
    shSubCategoryPrev: `WITH q AS (${prevBase}) SELECT Category, SubCategory, SubChannel AS sub_channel, GROUPING(SubChannel) AS is_total, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel='Shopify' GROUP BY GROUPING SETS ((Category, SubCategory), (Category, SubCategory, SubChannel))`,
    shDailySubCat: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, Category, SubCategory, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status IN ('RTO','Return') THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev FROM q WHERE Channel='Shopify' AND SubChannel != 'Shopify International' AND SubChannel != 'Retail Store' GROUP BY date, Category, SubCategory ORDER BY date`,
    shSKU: `WITH q AS (${base}) SELECT Category, SubCategory, SubChannel, MasterSKU AS sku, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status IN ('Cancelled','RTO','Return','CIR') THEN ItemQty ELSE 0 END) AS return_units, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancelled, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return') THEN OrderId END) AS rto, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status='Cancelled' AND PaymentMode='COD' THEN SellingPrice_Inc_GST ELSE 0 END) AS cod_cancel_rev, SUM(CASE WHEN Order_Status IN ('RTO','Return') THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev FROM q WHERE Channel='Shopify' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY Category, SubCategory, SubChannel, MasterSKU ORDER BY rev DESC`,
    // Same Category/SubCategory/SKU grain as shSKU, but split by SubChannel (MyFrido/Mobility/
    // Shopify International/etc) so the PnL tab's D2C All/MyFrido/Mobility toggle can filter the
    // Financial View table client-side without a refetch — same pattern as data.subChannelMap's
    // top-line totals, just at product grain instead of channel-total grain.
    // shSKUBySubChannel removed — derived from shSKU in payload (confirmed perfect match)
    // Day-wise, per-SKU grain — same Order_Status classification as shSKU above (Cancelled/RTO+
    // Return/CIR/Exchange, COD-cancel split out) — feeds the PnL D2C trend chart's day-wise
    // COGS%/GM%/SnD%/CM1%/CM2% lines the same way amzSC.dailyPnLBySku/amzVCMatrix.dailyPnLBySku
    // already do for Amazon (see PnLPage.jsx's shDailyPnL construction).
    // SubChannel included (not just filtered on) so the frontend can slice day-wise data by the
    // Overall/MyFrido/Mobility toggle — without it, every sub-channel view showed identical
    // (unfiltered, combined) day-wise COGS%/GM%/SnD%/CM1% regardless of the selected toggle.
    // exchange_rev added (2026-10-22) — additive only, every existing column stays as-is — so the
    // new resolveD2CReturnComponents() engine (api/_returnComponents.js) can resolve Exchange% the
    // same way it resolves RTO/CIR/Cancelled, without a second query.
    // Category/SubCategory added (confirmed bug fix 2026-10-23) — shResolvedForMaps (built from
    // this query's rows below) feeds payload.shopify.resolvedDailySKU, which the cross-channel
    // Overview/Sales "All Channels" subCatMap override (crossChByCatSubCat, further down this
    // file) groups by row.category/row.subCategory. Without these columns every Shopify row's
    // category/subCategory came through as undefined, so ALL of D2C's real resolved RTO/CIR/
    // Cancel revenue was silently pooled into a generic 'Others::Others' bucket instead of each
    // SKU's real SubCategory — live-confirmed: 'Orthotics Posture Corrector'/'...Pro' showed 0%
    // Return% in Sales/Overview despite real ₹6.1M/₹15.2M RTO revenue, while 'Others::Others'
    // absorbed ₹86.8M of RTO revenue that belonged to dozens of real SubCategories. One SKU maps
    // to exactly one Category/SubCategory via the item master join, so adding them to GROUP BY
    // cannot fan out rows beyond the existing (date, sku, sub_channel) grain.
    shDailySKU: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, MasterSKU AS sku, SubChannel AS sub_channel, Category AS category, SubCategory AS subcategory, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status IN ('Cancelled','RTO','Return','CIR') THEN ItemQty ELSE 0 END) AS return_units, ROUND(SUM(SellingPrice_Inc_GST),2) AS rev, ROUND(SUM(SellingPrice_Exc_GST),2) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),2) AS cancel_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' AND PaymentMode='COD' THEN SellingPrice_Inc_GST ELSE 0 END),2) AS cod_cancel_rev, ROUND(SUM(CASE WHEN Order_Status IN ('RTO','Return') THEN SellingPrice_Inc_GST ELSE 0 END),2) AS rto_rev, ROUND(SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END),2) AS cir_rev, ROUND(SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END),2) AS exchange_rev FROM q WHERE Channel='Shopify' AND SubChannel != 'Shopify International' AND SubChannel != 'Retail Store' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY date, sku, sub_channel, category, subcategory ORDER BY date`,
    shSKUPrev: `WITH q AS (${prevBase}) SELECT Category, SubCategory, MasterSKU AS sku, SubChannel AS sub_channel, GROUPING(SubChannel) AS is_total, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel='Shopify' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY GROUPING SETS ((Category, SubCategory, MasterSKU), (Category, SubCategory, MasterSKU, SubChannel))`,
    // Real, single-unit item-master weight per SKU (confirmed bug fix 2026-10-23) — NEVER
    // multiplied by ItemQty, unlike shSkuCosts'/shDailySkuCosts' weight_slab (that's a SHIPMENT
    // billing weight, used only internally to pick a courier rate — it is NOT "the product's
    // weight" and must never be shown to the user or fed into a per-unit cost model as if it were).
    // This was the actual root cause of "Ultimate Cozy Pillow" showing 8.4-8.5kg in Breakeven
    // ROAS/Price Simulator's product picker: those tools read shSkuWeightSlab (the units-weighted
    // AVERAGE shipment weight across all real orders, inflated by bulk 2-4 unit orders) as if it
    // were the single-unit weight, when the real item-master value is 3.48kg. MAX() here is a
    // no-op aggregator (Weight_gms is constant per SKU in the item master; this just collapses the
    // row count to one per SKU) — not a derivation of any kind.
    shSKUWeight: `WITH q AS (${base}) SELECT MasterSKU AS sku, MAX(Weight_gms) AS weight_gms FROM q WHERE Channel='Shopify' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' AND Weight_gms IS NOT NULL GROUP BY sku`,
    // Real listing price / discount for the Price Simulator's "current discount" readout —
    // Listing_Price and Discount live directly on the fact table (confirmed via
    // INFORMATION_SCHEMA), NOT through buildQuery's base CTE, which doesn't select them — a
    // standalone query straight against the fact table instead of joining through `base`.
    // Raw fact table column is masterskucode (lowercase) — MasterSKU only exists as buildQuery's
    // own base-CTE alias (u.masterskucode AS MasterSKU), which this query never joins through
    // (it reads fact_all_platform_sales_report directly, same as shReturnReasons/cancelByBucket
    // elsewhere in this file, since Listing_Price/Discount aren't projected through the base CTE).
    //
    // Listing_Price is NOT a stable per-unit MRP — one real, confirmed distortion (verified 2026-09
    // against a live Shopify export for FR-OHP-BG-L1/GN-L1): it SCALES LINEARLY with order quantity
    // for the same SKU — a qty=2 row's Listing_Price is exactly 2× the qty=1 unit price (confirmed:
    // 899×2=1798, 899×3=2697 for FR-OHP-BG-L1) — it is NOT an independent "combo package" price as
    // first assumed. Dividing by ItemQty on every row (not just qty=1 ones) recovers the true
    // per-unit price from every row instead of discarding qty>1 rows' otherwise-valid data.
    //
    // The per-unit price is then averaged UNITS-WEIGHTED across the caller's selected date range —
    // NOT taken from the single most-recent row. An earlier version of this query used
    // most-recent-row, reasoning that Listing_Price can genuinely change mid-range and a plain
    // average would blend unrelated price points into a number never actually charged. That holds
    // for a WIDE range spanning a real price change (e.g. a full month: FR-OHP-BG-L1's weighted avg
    // was ₹850 over Aug 1–Sep 9 vs. its steady ₹899 in the final ~9 days — a genuine shift, where
    // most-recent-row happens to land on the right answer). But most-recent-row FAILS for SKUs
    // whose Listing_Price bounces order-to-order within the SAME day (confirmed for "Ultimate Car
    // Comfort Bundle" FR-CNCBCW-B1/G1/GY1 — flash-sale/coupon-style listing changes, e.g. ₹3299 vs
    // ₹2999 vs ₹3499 on the same day) — there, most-recent-row returned ₹3299 (whatever the last
    // order happened to catch) while the user's own manual check confirmed the TRUE average listing
    // price over the selected range was ₹3263.95 and true average selling price ₹3023.11 — both
    // matched EXACTLY by a units-weighted average over that same range, not by most-recent-row.
    // Since the caller already scopes `start`/`end` to whatever range the user actually selected
    // (not an arbitrarily wide one), a units-weighted average WITHIN that range is the statistically
    // correct summary in both cases — it reduces to the steady value when the price was stable, and
    // reflects the true blended reality when it wasn't. Discount is likewise a genuine
    // units-weighted average (avg_discount), same as before.
    // Excludes '_EX%' OrderIds — same exclusion buildQuery's base CTE applies for every other D2C
    // query (shSKU/shCategory/etc, see _bq.js's comment on the ops team's exchange-recreation
    // OrderId convention) — confirmed via live BigQuery this MUST match: for
    // "Orthotics Posture Corrector Pro" in Sep 2026, _EX rows (≈19% of units) have a
    // meaningfully LOWER selling price than non-_EX rows at the SAME listing price (ASP ₹955 vs
    // ₹1003), so leaving them in this query while shSKU's ASP excludes them produced an
    // impossible Listing Price < ASP (i.e. a negative "current discount") purely from the two
    // queries scoping different row sets, not from any real pricing anomaly.
    // sku backfilled the SAME way as _bq.js buildQuery's MasterSKU (see that file's comment) —
    // this query reads the fact table directly, bypassing buildQuery's base CTE entirely, so
    // without this fallback it would group the corrupted/null-masterskucode rows (e.g.
    // FR-OCVP-PB1's 85,647-row ingestion-bug slice) under a literal null key, and the Price
    // Simulator's listingPriceBySku[sku] lookup — keyed off shSKU's now-backfilled MasterSKU —
    // would silently find nothing for that SKU's real majority of sales.
    shListingPrice: `SELECT COALESCE(
          NULLIF(REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[^A-Z0-9-]', ''), ''),
          NULLIF(REGEXP_REPLACE(UPPER(TRIM(ChannelSKUCode)), r'[^A-Z0-9-]', ''), ''),
          NULLIF(REGEXP_REPLACE(UPPER(TRIM(ProductId)), r'[^A-Z0-9-]', ''), '')
        ) AS sku,
        SUM(Listing_Price) / SUM(ItemQty) AS avg_listing_price,
        SUM(Discount * ItemQty) / SUM(ItemQty) AS avg_discount,
        SUM(ItemQty) AS units
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE OrderDate BETWEEN '${start}' AND '${end}' AND Channel = 'Shopify' AND Country = 'India'
        AND Listing_Price IS NOT NULL AND Listing_Price > 0 AND ItemQty > 0
        AND NOT (OrderId LIKE '%_EX%')
      GROUP BY sku
      HAVING sku IS NOT NULL`,
    // Prepaid-only ASP per SKU — the Price Simulator's "Current Discount" needs Listing Price
    // compared against a selling price that's actually comparable to it. Confirmed via live
    // BigQuery (order-level detail, e.g. #MF0223605498 and 1,382 others on FR-OPPC-L1 in Sep 2026):
    // COD orders carry a real ~₹68 handling fee baked directly into SellingPrice_Inc_GST that
    // Listing_Price/Discount NEVER reflect (COD SellingPrice_Inc_GST=₹1067 vs Listing_Price=₹999,
    // Discount=0 — the ₹68 gap is a genuine COD surcharge, not a data error). Blending COD's
    // fee-inflated price into ASP was making "Current Discount" = (Listing−ASP)/Listing come out
    // NEGATIVE for COD-heavy products (an impossible-looking result the user flagged and we traced
    // to this exact cause). No stable COD-fee constant exists anywhere in this codebase to
    // subtract it back out, so instead: compute ASP from PREPAID orders only for this one
    // comparison — Prepaid's SellingPrice_Inc_GST cleanly reflects Listing Price minus the real
    // tracked discount, with no payment-surcharge mixed in. This is a SEPARATE query from shSKU
    // (which still blends both payment types for Gross Revenue/CM1/CM2/etc — nothing else in the
    // app changes) — used ONLY by the Price Simulator's Current Discount / reference-price
    // calculations, per explicit user decision to keep COD units in every other KPI.
    // sku backfilled the same way as shListingPrice above (see its comment) — same bypass-of-base
    // reasoning applies here.
    shPrepaidAsp: `SELECT COALESCE(
          NULLIF(REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[^A-Z0-9-]', ''), ''),
          NULLIF(REGEXP_REPLACE(UPPER(TRIM(ChannelSKUCode)), r'[^A-Z0-9-]', ''), ''),
          NULLIF(REGEXP_REPLACE(UPPER(TRIM(ProductId)), r'[^A-Z0-9-]', ''), '')
        ) AS sku,
        SUM(SellingPrice_Inc_GST) / SUM(ItemQty) AS prepaid_asp,
        SUM(ItemQty) AS prepaid_units
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE OrderDate BETWEEN '${start}' AND '${end}' AND Channel = 'Shopify' AND Country = 'India'
        AND ItemQty > 0
        AND NOT (OrderId LIKE '%_EX%')
        AND payment_type = 'Prepaid'
      GROUP BY sku
      HAVING sku IS NOT NULL`,
    // Return-rate baseline for the Price Simulator's "Return Rate Impact" lever — reuses the EXACT
    // SAME formula as the D2C Return Analysis tab's headline "Return%" KPI (api/return-analysis.js),
    // via the shared netRevenueSelectFragment/computeNetRevenueMeasures helpers (_bq.js) —
    // overallReturnPct = (rtoRev + cirRev + returnRev + prepaidCancelRev) / grossIncGst — instead
    // of a separately-invented formula, so this number always reconciles with what Return Analysis
    // itself would show for the same window.
    //
    // MUST be measured on MATURE orders only, never on the user's live-selected date range. An
    // order's Order_Status (RTO/Return/CIR/Cancelled) reflects whatever its LATEST known state is
    // (see buildQuery's comment), and a return/RTO/CIR typically resolves over 1-3+ weeks after the
    // order date — so a recent range (e.g. "last 7 days") reads a falsely LOW return rate simply
    // because most of its orders haven't finished their return cycle yet, not because the product
    // actually returns less. Anchored to the exact same rollingStart/rollingEnd mature window
    // (today − 44 days to today − 14 days) every other rolling-rate metric in this file already
    // uses (see RATE_COVERAGE_FLOOR/amzSCRollingNetRevenue above) — NOT the request's own start/end.
    //
    // Grain: SKU AND Category, in one query, so the frontend can fall back SKU → Category → whole
    // D2C (computed client-side from this same table) without a second round-trip, matching the
    // same floor-then-borrow fallback pattern used for Amazon SC's day-wise S&D rate card. `units`
    // is still summed alongside the revenue fields — it's what decides whether a grain has ENOUGH
    // mature-window volume to trust its own rate (the fallback floor), even though the rate itself
    // is revenue-share, not unit-share.
    shReturnRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ${netRevenueSelectFragment('q')} FROM q WHERE Channel='Shopify' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    // Per-component (RTO/CIR/Cancelled/Exchange) rolling rate, SKU-wise, same rolling window as
    // shReturnRateMature above — feeds resolveD2CReturnComponents() (api/_returnComponents.js),
    // which substitutes each component's OWN rolling rate for any day inside the last 15 days,
    // instead of one blended Total-Return rate (confirmed design 2026-10-22). Purely additive: a
    // new query, doesn't touch shReturnRateMature or anything that already consumes it.
    // Grouped by (sku, SubChannel) — not just sku — so MyFrido/Mobility sub-tabs (confirmed
    // 2026-10-22) each get their own rolling rate per SKU rather than inheriting a blended
    // whole-D2C rate; the same SKU can legitimately have a different return profile per
    // sub-channel. sub_channel is lowercased to match dailySKU's own convention.
    shComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT
        MasterSKU AS sku, LOWER(SubChannel) AS sub_channel,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev,
        SUM(CASE WHEN Order_Status = 'Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exchange_rev
      FROM q
      WHERE Channel = 'Shopify' AND SubChannel != 'Shopify International'
        AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
      GROUP BY sku, sub_channel`,
    // amzSCReturnRateMature — same mature-rolling-window pattern as shReturnRateMature above
    // (confirmed 2026-10-19), replicated for Amazon Seller Central: Order_Status carries genuine
    // separate Cancelled/RTO/CIR/Return values on this channel too (see amzSCSubCatChannel/
    // amzSCCatChannel, which already break them out individually — amzSCNetCalc's hardcoded
    // `0 AS rto_rev, 0 AS cir_rev` was only a simplification for THAT query, not a real data gap),
    // so the same netRevenueSelectFragment formula applies unchanged, just filtered to
    // SubChannel='Amazon Seller Central' instead of Channel='Shopify'.
    amzSCReturnRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ${netRevenueSelectFragment('q')} FROM q WHERE SubChannel='Amazon Seller Central' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY category, subcategory, sku`,
    // Per-component (RTO/Return/CIR/Cancelled) rolling rate, SKU-wise, same rolling window as
    // amzSCReturnRateMature above — feeds resolveDailySkuComponents() (api/_returnComponents.js)
    // for Amazon Seller Central's own resolvedDailySKU, same pattern as D2C's shComponentRateMature.
    amzSCComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT
        MasterSKU AS sku,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE SubChannel = 'Amazon Seller Central' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
        AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)'
      GROUP BY sku`,
    // fkReturnRateMature — Flipkart's OWN simpler formula, NOT the shared netRevenueSelectFragment
    // (confirmed 2026-10-19): Flipkart's data genuinely has no separate CIR status, Return+RTO are
    // always combined into one Order_Status bucket, and cancellation is tracked via
    // FulfilmentStatus='Cancelled' (not Order_Status), not Order_Status='Cancelled' — reusing the
    // shared fragment unchanged would silently read 0 for rto/cir and miss cancellations entirely.
    // Matches fkReturnRate's own existing live-range formula exactly (return_rev ÷ total_rev,
    // where return_rev = Order_Status IN ('Return','RTO') only — no cancellation, no CIR — see
    // that query above and its payload builder), so the two numbers are directly comparable.
    fkReturnRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),2) AS total_rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),2) AS return_rev FROM q WHERE Channel='Flipkart' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    // Per-component (RTO/Return/CIR/Cancelled) rolling rate + day-wise SKU grain, same resolved-
    // rate engine as D2C/Amazon SC above (api/_returnComponents.js) — new queries, purely additive,
    // nothing existing (fkReturnRateMature, fkDailyCat, etc.) is touched.
    fkComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT
        MasterSKU AS sku,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE Channel = 'Flipkart' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
      GROUP BY sku`,
    // Category/SubCategory added (2026-10-22, additive) so the Flipkart tab's Category/SubCategory
    // filter can narrow resolvedDailySKU the same way it already narrows totals/dailyCat — without
    // this, selecting a category left Net Revenue pinned to the whole-Flipkart total while Gross
    // Revenue/Orders correctly narrowed (confirmed bug, fixed). A SKU can map to only one Category/
    // SubCategory per row here since the GROUP BY includes them, matching shSKU's own grain.
    // units added (2026-10-22) for per-component resolved units (same pattern as other channels).
    fkDailySKUComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT
        MasterSKU AS sku, CAST(OrderDate AS STRING) AS order_date,
        Category AS category, SubCategory AS subcategory,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(ItemQty) AS units,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE Channel = 'Flipkart' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
      GROUP BY sku, order_date, category, subcategory`,
    // mnReturnRateMature — same pattern as shReturnRateMature (confirmed 2026-10-19): Myntra's
    // mnTotals already uses the shared netRevenueSelectFragment with genuine separate Cancelled/
    // RTO/CIR/Return Order_Status values (see mnSubCategories, which already breaks them out
    // individually) and mnReturnPct's own formula is identical to netRevenueReturnPct (RTO+CIR+
    // Return+full Cancellation ÷ Gross Inc GST) — so the shared fragment/aggregator applies
    // unchanged, just filtered to Channel='Myntra'.
    mnReturnRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ${netRevenueSelectFragment('q')} FROM q WHERE Channel='Myntra' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    // Per-component (RTO/Return/CIR/Cancelled) rolling rate + day-wise SKU grain, same resolved-
    // rate engine as D2C/Amazon SC/Flipkart above — new queries, purely additive.
    mnComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT
        MasterSKU AS sku,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE Channel = 'Myntra' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
      GROUP BY sku`,
    // Category/SubCategory added (2026-10-22, additive) so mn.subCategories' returnRev can be
    // overridden with this resolved engine, same as other channels. Note: this query groups by
    // MasterSKU, while mnSKUMatrix (PnL's SKU-level table) groups by ChannelSKUCode — a different
    // SKU identity with no direct join available, so only the Category/SubCategory-level override
    // is applied for Myntra; SKU-level stays on its own raw query for now.
    // units added (2026-10-22) for per-component resolved units (same pattern as other channels).
    mnDailySKUComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT
        MasterSKU AS sku, CAST(OrderDate AS STRING) AS order_date,
        Category AS category, SubCategory AS subcategory,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(ItemQty) AS units,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE Channel = 'Myntra' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
      GROUP BY sku, order_date, category, subcategory`,
    // eboReturnRateMature — same pattern as shReturnRateMature/mnReturnRateMature (confirmed
    // 2026-10-19): EBO (Channel='Retail') carries the full genuine RTO/CIR/Return/Cancelled/
    // Exchange vocabulary (see eboTotals/eboSKU, which already break them out individually), and
    // EBO's own live-range returnRevPct formula (rtoRev+returnRev+cirRev+cancelRev ÷ totalRev)
    // already matches netRevenueReturnPct exactly, so the shared fragment/aggregator applies
    // unchanged, just filtered to Channel='Retail'.
    eboReturnRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ${netRevenueSelectFragment('q')} FROM q WHERE Channel='Retail' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    // Per-component (RTO/Return/CIR/Cancelled/Exchange) rolling rate + day-wise SKU grain, same
    // resolved-rate engine as other channels — new queries, purely additive. EBO/Retail is the
    // only Marketplace-shaped channel (besides D2C) with an Exchange status (confirmed live
    // 2026-10-22), tracked separately here same as D2C.
    eboComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT
        MasterSKU AS sku,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev,
        SUM(CASE WHEN Order_Status = 'Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exchange_rev
      FROM q
      WHERE Channel = 'Retail' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
      GROUP BY sku`,
    // Category/SubCategory added (2026-10-22, additive) so ebo.subCatMap/skuMap (PnL's source) can
    // be overridden with this SAME resolved engine ebo.resolvedDailySKU already uses for the Sales
    // tab — confirmed bug: eboSubCategory/eboSKU (PnL's prior source) computed RTO+Return combined
    // and used raw/live Order_Status sums only, producing EBO Returns% of 4.0% in PnL vs the
    // correct resolved 7.8% in Sales for the same date range ("check the return% in both for ebo").
    // units added (2026-10-22) so resolveDailySkuComponents() can compute per-component resolved
    // units (rtoUnits/cirUnits/cancelUnits/exchUnits) the same way D2C's shDailySKU feeds netUnits.
    eboDailySKUComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT
        MasterSKU AS sku, CAST(OrderDate AS STRING) AS order_date,
        Category AS category, SubCategory AS subcategory,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(ItemQty) AS units,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev,
        SUM(CASE WHEN Order_Status = 'Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exchange_rev
      FROM q
      WHERE Channel = 'Retail' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
      GROUP BY sku, order_date, category, subcategory`,
    // overallReturnRateMature — the ALL-CHANNEL version (confirmed 2026-10-19), for Overview's
    // headline "Return %" tile, which blends every channel via byOrderStatus (no Channel= filter
    // at all — see that query above) using the exact same (cancelRev+rtoRev+returnRev+cirRev) ÷
    // totalRev formula as netRevenueReturnPct. A SINGLE all-channel query here, rather than
    // summing the 6 per-channel *ReturnRateMature queries built so far, since 5 channels
    // (Blinkit/Instamart/Zepto/CRED/Firstcry) still have none — this stays correct and complete
    // regardless of per-channel build progress, since it's computed independently from BigQuery's
    // full fact table, not derived from the other channel-specific queries above.
    overallReturnRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ${netRevenueSelectFragment('q')} FROM q WHERE MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    // allTabReturnRateMature — for Sales tab's "All" (cross-channel) subtab specifically, NOT the
    // same as overallReturnRateMature above (confirmed 2026-10-19: that one is Overview's cruder
    // all-channel-indiscriminate sum). The All tab's own returnPct uses returnNumeratorRev, which
    // deliberately scopes to only channels with a real/trackable return lifecycle (Amazon/
    // Flipkart/Myntra/Shopify/Retail/CRED/Firstcry treat RTO+Return+CIR+Cancelled as returns;
    // CRED/Firstcry count ONLY Order_Status='Return'; offline_sales counts Credit Note; Blinkit/
    // Instamart/Zepto are excluded entirely since they have no returns pipeline — see
    // returnNumerator query's own CASE WHEN for the exact per-channel rules) — replicating that
    // same scoped numerator here, against the rolling mature window, so the two are comparable.
    // Shopify's Cancelled branch includes COD — matches returnNumerator's current formula exactly.
    // (A Sept 30 fix briefly excluded COD cancellations here; a later fix on 2026-10-16, "include
    // Shopify COD cancellations in returnTrackableRev," reverted that, so COD is counted. This
    // query must stay in lockstep with returnNumerator's CASE WHEN or the Provisional Return% on
    // the Sales "All" subtab would silently diverge from the live number it estimates.)
    allTabReturnRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),2) AS total_rev, ROUND(SUM(CASE WHEN ((Channel='Amazon' AND SubChannel IN ('Amazon Seller Central','Amazon International')) OR Channel IN ('Flipkart','Myntra')) AND Order_Status IN ('RTO','Return','CIR','Cancelled') THEN SellingPrice_Inc_GST WHEN Channel='Shopify' AND SubChannel != 'Shopify International' AND Order_Status IN ('RTO','Return','CIR') THEN SellingPrice_Inc_GST WHEN Channel='Shopify' AND SubChannel != 'Shopify International' AND Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST WHEN Channel IN ('CRED','Firstcry','Nykaa','Scapia') AND Order_Status = 'Return' THEN SellingPrice_Inc_GST WHEN Channel='Retail' AND Order_Status IN ('RTO','Return','CIR','Cancelled') THEN SellingPrice_Inc_GST WHEN Channel='offline_sales' AND Order_Status = 'Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END),2) AS return_rev FROM q WHERE MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    // offlineCreditNoteRateMature — Offline Sales has no e-commerce return lifecycle at all
    // (confirmed 2026-10-19): Order_Status is only ever 'Sales' or 'Credit Note', no RTO/CIR/
    // Return/Cancelled anywhere. There was also no existing "Returns %" KPI tile for this channel
    // to attach a Provisional number to — a new "Credit Note %" tile is being added alongside this
    // query, matching OfflineTab's own existing formula (|Credit Note revenue| ÷ Sales revenue).
    offlineCreditNoteRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, { includeCreditNotes: true })}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, ROUND(SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END),2) AS sales_rev, ROUND(SUM(CASE WHEN Order_Status='Credit Note' THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),2) AS cn_rev FROM q WHERE Channel='offline_sales' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    // Same resolved-rate engine as other channels, one component (Credit Note) — gross here is
    // Sales-status revenue only (matches offlineCreditNoteRateMature's own sales_rev), and the
    // Credit Note amount is taken as ABS() since it's stored negative/offsetting in the raw data
    // (same convention offlineCreditNoteRateMature above already uses).
    offComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, { includeCreditNotes: true })}) SELECT MasterSKU AS sku, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS gross_inc_gst, SUM(CASE WHEN Order_Status='Credit Note' THEN ABS(SellingPrice_Inc_GST) ELSE 0 END) AS credit_note_rev FROM q WHERE Channel='offline_sales' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY sku`,
    offDailySKUComponents: `WITH q AS (${buildQuery(start, end, { includeCreditNotes: true })}) SELECT MasterSKU AS sku, CAST(OrderDate AS STRING) AS order_date, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS gross_inc_gst, SUM(CASE WHEN Order_Status='Credit Note' THEN ABS(SellingPrice_Inc_GST) ELSE 0 END) AS credit_note_rev FROM q WHERE Channel='offline_sales' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY sku, order_date`,
    // PnL cost rows — per SKU × Order_Status × weight_slab for D2C India (Shopify, non-international).
    // Weight slab: if Weight_gms <= 500 → 500, else CEIL(Weight_gms / 1000) * 1000.
    // Client applies snd-rates.json lookup per slab + status to get logistics & fulfilment costs.
    // Fulfilment is charged on ALL statuses including Cancelled; logistics is status-dependent.
    // Payment gateway (1.1% of gross) and software fee (₹15/unit) are also summed here for D2C.
    shSkuCosts: `WITH q AS (${base}),
    lined AS (
      SELECT
        MasterSKU AS sku,
        Category AS category,
        SubChannel AS sub_channel,
        COALESCE(Order_Status, 'Delivered') AS order_status,
        ItemQty AS qty,
        SellingPrice_Inc_GST AS gross_inc_gst,
        CASE
          WHEN Weight_gms IS NULL THEN NULL
          WHEN (Weight_gms * ItemQty) <= 500 THEN 500
          ELSE CAST(CEIL((Weight_gms * ItemQty) / 1000.0) * 1000 AS INT64)
        END AS weight_slab
      FROM q
      WHERE Channel = 'Shopify'
        AND SubChannel NOT IN ('Shopify International', 'Retail Store')
        AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
    )
    SELECT
      sku,
      category,
      sub_channel,
      order_status,
      weight_slab,
      COUNT(*) AS line_count,
      SUM(qty) AS total_qty,
      SUM(gross_inc_gst) AS gross_inc_gst
    FROM lined
    GROUP BY sku, category, sub_channel, order_status, weight_slab`,
    // shDailySkuCosts removed 2026-10-30 (staged loading): it fed only shopify.dailySkuCostRows, which
    // nothing in src/ ever read (grep -rn dailySkuCostRows src/ → 0 matches), and was the single most
    // expensive query in this file (YTD: 302k rows / ~50MB / ~15s).
    shState: `WITH q AS (${base}), g AS (SELECT UPPER(TRIM(State)) AS state, SubChannel AS sub_channel, GROUPING(SubChannel) AS is_total, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(ItemQty) AS units, COUNT(DISTINCT City) AS cities, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return','CIR') THEN OrderId END) AS rto_orders, SUM(CASE WHEN Order_Status IN ('RTO','Return','CIR') THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev FROM q WHERE Channel='Shopify' AND State IS NOT NULL AND TRIM(State) != '' GROUP BY GROUPING SETS ((UPPER(TRIM(State))), (UPPER(TRIM(State)), SubChannel))), w AS (SELECT g.*, MAX(IF(is_total = 1, rev, NULL)) OVER (PARTITION BY state) AS tot_rev FROM g) SELECT * EXCEPT(tot_rev) FROM w WHERE TRUE QUALIFY DENSE_RANK() OVER (ORDER BY tot_rev DESC, state) <= 30 ORDER BY tot_rev DESC, state, is_total DESC`,
    // Day-wise, State-wise component revenue + rolling-window rate, same resolved-rate engine as
    // the SKU-grain queries above (confirmed 2026-10-22) — Top States' Return% was still using the
    // raw live-only rtoPct from shState (RTO+Return+CIR, missing Cancelled entirely), so this adds
    // the missing geography dimension. Day-wise query is NOT LIMITed (unlike shState's top-30) —
    // needs every state's real daily data for the resolution/mature-vs-immature split to be
    // correct, only the final aggregated rows get capped when displayed.
    shStateComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT
        UPPER(TRIM(State)) AS state,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE Channel = 'Shopify' AND SubChannel != 'Shopify International' AND State IS NOT NULL AND TRIM(State) != ''
      GROUP BY state`,
    shDailyStateComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT
        UPPER(TRIM(State)) AS state, CAST(OrderDate AS STRING) AS order_date,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE Channel = 'Shopify' AND SubChannel != 'Shopify International' AND State IS NOT NULL AND TRIM(State) != ''
      GROUP BY state, order_date`,
    // shStateTotal removed — derived from shState rows in payload
    shStatePrev: `WITH q AS (${prevBase}) SELECT UPPER(TRIM(State)) AS state, SUM(SellingPrice_Inc_GST) AS rev, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel='Shopify' AND State IS NOT NULL AND TRIM(State) != '' GROUP BY UPPER(TRIM(State))`,
    shRegion: `WITH q AS (${base}), g AS (SELECT Region AS region, SubChannel AS sub_channel, GROUPING(SubChannel) AS is_total, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(ItemQty) AS units FROM q WHERE Channel='Shopify' AND Region IS NOT NULL GROUP BY GROUPING SETS ((Region), (Region, SubChannel))), w AS (SELECT g.*, MAX(IF(is_total = 1, rev, NULL)) OVER (PARTITION BY region) AS tot_rev FROM g) SELECT * EXCEPT(tot_rev) FROM w WHERE TRUE ORDER BY tot_rev DESC, region, is_total DESC`,
    shTier: `WITH q AS (${base}), g AS (SELECT City_Tier AS city_tier, Tier_Label AS tier_label, SubChannel AS sub_channel, GROUPING(SubChannel) AS is_total, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(ItemQty) AS units FROM q WHERE Channel='Shopify' AND City_Tier IS NOT NULL GROUP BY GROUPING SETS ((City_Tier, Tier_Label), (City_Tier, Tier_Label, SubChannel))), w AS (SELECT g.*, MAX(IF(is_total = 1, rev, NULL)) OVER (PARTITION BY city_tier, tier_label) AS tot_rev FROM g) SELECT * EXCEPT(tot_rev) FROM w WHERE TRUE ORDER BY city_tier, is_total DESC`,
    shCity: `WITH q AS (${base}), g AS (SELECT INITCAP(TRIM(City)) AS city, INITCAP(TRIM(State)) AS state, SubChannel AS sub_channel, GROUPING(SubChannel) AS is_total, MAX(Region) AS region, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return','CIR') THEN OrderId END) AS rto_orders, SUM(CASE WHEN Order_Status IN ('RTO','Return','CIR') THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev FROM q WHERE Channel='Shopify' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY GROUPING SETS ((INITCAP(TRIM(City)), INITCAP(TRIM(State))), (INITCAP(TRIM(City)), INITCAP(TRIM(State)), SubChannel))), w AS (SELECT g.*, MAX(IF(is_total = 1, rev, NULL)) OVER (PARTITION BY city, state) AS tot_rev FROM g) SELECT * EXCEPT(tot_rev) FROM w WHERE TRUE QUALIFY DENSE_RANK() OVER (ORDER BY tot_rev DESC, city, state) <= 50 ORDER BY tot_rev DESC, city, state, is_total DESC`,
    // Day-wise, City-wise (keyed city::state since city names repeat across states) component
    // revenue + rolling-window rate, same resolved-rate engine as State above.
    shCityComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT
        INITCAP(TRIM(City)) AS city, INITCAP(TRIM(State)) AS state,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE Channel = 'Shopify' AND SubChannel != 'Shopify International' AND City IS NOT NULL AND TRIM(City) != ''
      GROUP BY city, state`,
    shDailyCityComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT
        INITCAP(TRIM(City)) AS city, INITCAP(TRIM(State)) AS state, CAST(OrderDate AS STRING) AS order_date,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE Channel = 'Shopify' AND SubChannel != 'Shopify International' AND City IS NOT NULL AND TRIM(City) != ''
      GROUP BY city, state, order_date`,
    // shCityTotal removed — derived from shCity rows in payload
    shCityPrev: `WITH q AS (${prevBase}) SELECT INITCAP(TRIM(City)) AS city, INITCAP(TRIM(State)) AS state, SUM(SellingPrice_Inc_GST) AS rev, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel='Shopify' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY INITCAP(TRIM(City)), INITCAP(TRIM(State))`,
    byRegion: `WITH q AS (${base}) SELECT Region AS region, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(ItemQty) AS units FROM q WHERE Region IS NOT NULL GROUP BY Region ORDER BY rev DESC`,
    byTier: `WITH q AS (${base}) SELECT City_Tier AS city_tier, Tier_Label AS tier_label, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(ItemQty) AS units FROM q WHERE City_Tier IS NOT NULL GROUP BY City_Tier, Tier_Label ORDER BY City_Tier`,
    byOrderValue: `WITH q AS (${base}), ot AS (SELECT OrderId, SUM(SellingPrice_Inc_GST) AS order_rev FROM q GROUP BY OrderId) SELECT CASE WHEN order_rev < 500 THEN '<₹500' WHEN order_rev < 1000 THEN '₹500-1K' WHEN order_rev < 2500 THEN '₹1K-2.5K' WHEN order_rev < 5000 THEN '₹2.5K-5K' WHEN order_rev < 10000 THEN '₹5K-10K' WHEN order_rev < 25000 THEN '₹10K-25K' ELSE '₹25K+' END AS bucket, COUNT(*) AS cnt, SUM(order_rev) AS rev FROM ot GROUP BY 1`,
    byVoucher: `WITH q AS (${base}) SELECT CASE WHEN voucher_code IS NULL OR TRIM(voucher_code) = '' THEN 'No voucher' WHEN UPPER(voucher_code) LIKE '%PREPAID%' THEN 'Prepaid Disc' WHEN UPPER(voucher_code) LIKE '%PLM%' THEN 'Loyalty (PLM)' WHEN UPPER(voucher_code) LIKE '%FRV%' THEN 'Repeat (FRV)' WHEN REGEXP_CONTAINS(voucher_code, r'^[0-9]') OR LOWER(voucher_code) IN ('custom discount','custom_discount','simpl discount','simpldiscount','percentage','discount-3') OR LOWER(voucher_code) LIKE '%total pos%' OR LOWER(voucher_code) LIKE 'clickpost%' THEN 'POS/Manual' WHEN UPPER(voucher_code) LIKE '%HDFC%' OR UPPER(voucher_code) LIKE '%APAY%' OR UPPER(voucher_code) LIKE '%NOCOST%' OR UPPER(voucher_code) LIKE '%EMI%' OR UPPER(voucher_code) LIKE '%ONECARD%' OR UPPER(voucher_code) LIKE '%SIMPL%' THEN 'Bank/EMI' WHEN UPPER(voucher_code) LIKE 'IST-%' OR UPPER(voucher_code) LIKE '%INFLUENCER%' OR UPPER(voucher_code) LIKE 'AC-%' OR UPPER(voucher_code) LIKE 'GC-%' OR UPPER(voucher_code) LIKE 'DC-%' THEN 'Influencer/Aff' WHEN UPPER(voucher_code) LIKE '%SUMMER%' OR UPPER(voucher_code) LIKE '%BFS%' OR UPPER(voucher_code) LIKE '%LOVE%' THEN 'Sale Campaign' WHEN UPPER(voucher_code) LIKE '%FGP500%' OR UPPER(voucher_code) LIKE '%TECBXAY2%' OR UPPER(voucher_code) LIKE '%FREE GIFT COUPON%' OR LOWER(voucher_code) LIKE '%free-gift-coupon-500%' THEN 'Free Gift ₹500' WHEN UPPER(voucher_code) LIKE '%FGP1000%' OR UPPER(voucher_code) LIKE '%TECBXAY4%' THEN 'Free Gift ₹1000' WHEN UPPER(voucher_code) LIKE '%CARCOMFORT%' OR UPPER(voucher_code) LIKE '%BUNDLE%' OR UPPER(voucher_code) LIKE '%PACK%' OR UPPER(voucher_code) LIKE '%-PACK' OR UPPER(voucher_code) LIKE 'P2-%' OR UPPER(voucher_code) LIKE '%OFF-2%' OR UPPER(voucher_code) LIKE '%PACKOFF%' THEN 'Bundle/Pack' WHEN UPPER(voucher_code) IN ('FIRST50','ARCH10','FRIDO5','COMFY15','COMFY10','COMFY20','FIXPOSTURE200','FIXYOURPOSTURESALE','MYFRIDO10','FLAT100','PD20','OFF-2-PACK','WEDGEPL-59','SUMMER65') OR UPPER(voucher_code) LIKE 'COMFY%' OR UPPER(voucher_code) LIKE 'FIRST%' OR UPPER(voucher_code) LIKE 'FRIDO%' OR UPPER(voucher_code) LIKE 'ARCH%' OR UPPER(voucher_code) LIKE 'FLAT%' OR UPPER(voucher_code) LIKE 'FIXPOSTURE%' THEN 'Campaign' ELSE 'Other' END AS voucher_type, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel = 'Shopify' AND SubChannel != 'Retail Store' GROUP BY 1`,
    // cancel_rev/cod_cancel_rev/rto_rev/return_rev/cir_rev/exch_rev added so the frontend's D2C
    // sub-channel toggle (MyFrido/Mobility) can derive Cancellation%/RTO%/CIR%/Returns%/Exchange%
    // from THIS SAME per-sub-channel row, instead of mixing it with sh.netCalc (which is scoped
    // to all-of-D2C, not the single active sub-channel) — confirmed 2026-08-19 that mixing the two
    // produced nonsensical Mobility rate cards (e.g. RTO% > 90%) whenever the two sources drifted
    // out of sync during a render.
    bySubChannel: `WITH q AS (${base}) SELECT SubChannel, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS qty, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status='Cancelled' AND PaymentMode='COD' THEN SellingPrice_Inc_GST ELSE 0 END) AS cod_cancel_rev, SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev, COUNT(DISTINCT CASE WHEN Order_Status='RTO' THEN OrderId END) AS rto_orders, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir_orders, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch_orders, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancel_orders FROM q WHERE Channel = 'Shopify' AND SubChannel != 'Retail Store' GROUP BY SubChannel ORDER BY rev DESC`,
    // Sub-channel-agnostic — always lists every D2C sub-channel regardless of which one is
    // currently selected, so the toggle's own option list never collapses to just the active pick.
    allSubChannels: `WITH q AS (${baseNoSubCh}) SELECT SubChannel FROM q WHERE Channel = 'Shopify' AND SubChannel NOT IN ('Retail Store', 'International', 'Shopify B2B', 'Shopify International') AND SubChannel IS NOT NULL GROUP BY SubChannel ORDER BY SubChannel`,
    byPaymentMode: `WITH q AS (${base}) SELECT CASE WHEN PaymentMode IS NULL OR TRIM(PaymentMode) = '' THEN 'Unknown' WHEN LOWER(PaymentMode) LIKE '%cod%' OR LOWER(PaymentMode) LIKE '%cash%' THEN 'COD' ELSE 'Prepaid' END AS payment_mode, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel = 'Shopify' AND SubChannel != 'Retail Store' GROUP BY 1`,
    shPaymentTypes: `WITH q AS (${base}) SELECT PaymentMode AS payment_type, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel = 'Shopify' AND SubChannel != 'Retail Store' AND PaymentMode IS NOT NULL AND TRIM(PaymentMode) != '' GROUP BY PaymentMode ORDER BY orders DESC LIMIT 50`,
    byOrderStatus: subChannel === 'International' ? `SELECT 'Unknown' AS order_status, 0 AS cnt, 0 AS rev, 0 AS exc_rev` : `WITH q AS (${base}) SELECT Order_Status AS order_status, COUNT(DISTINCT OrderId) AS cnt, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev FROM q GROUP BY Order_Status`,
    highTicket: `WITH q AS (${base}), ot AS (SELECT OrderId, SUM(SellingPrice_Inc_GST) AS rev FROM q GROUP BY OrderId HAVING SUM(SellingPrice_Inc_GST) >= 10000) SELECT COUNT(*) AS ht_count, SUM(rev) AS ht_rev FROM ot`,
    multiItem: `WITH q AS (${base}), ot AS (SELECT OrderId, SUM(ItemQty) AS total_qty FROM q GROUP BY OrderId) SELECT COUNT(CASE WHEN total_qty > 1 THEN 1 END) AS multi_item_orders FROM ot`,
    repeatRate: subChannel === 'International'
      ? `WITH in_range AS (SELECT DISTINCT customer_id FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${start}' AND '${end}' AND customer_id IS NOT NULL), prior AS (SELECT DISTINCT customer_id FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date < '${start}' AND customer_id IS NOT NULL) SELECT COUNT(*) AS n_custs, COUNTIF(p.customer_id IS NOT NULL) AS repeat_custs FROM in_range ir LEFT JOIN prior p USING (customer_id)`
      : `WITH in_range AS (SELECT DISTINCT customer_id FROM \`frido-429506.production.fact_shopify_myfrido_mobility_all_orders\` WHERE order_date_ist BETWEEN '${start}' AND '${end}' AND customer_id IS NOT NULL), prior AS (SELECT DISTINCT customer_id FROM \`frido-429506.production.fact_shopify_myfrido_mobility_all_orders\` WHERE order_date_ist < '${start}' AND customer_id IS NOT NULL) SELECT COUNT(*) AS n_custs, COUNTIF(p.customer_id IS NOT NULL) AS repeat_custs FROM in_range ir LEFT JOIN prior p USING (customer_id)`,
    // Same repeat-rate logic as `repeatRate` above, shifted to the previous comparison period
    // (ps/pe) — powers the Repeat Customer Rate KPI's trend badge (WoW/MoM change).
    prevRepeatRate: subChannel === 'International'
      ? `WITH in_range AS (SELECT DISTINCT customer_id FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${ps}' AND '${pe}' AND customer_id IS NOT NULL), prior AS (SELECT DISTINCT customer_id FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date < '${ps}' AND customer_id IS NOT NULL) SELECT COUNT(*) AS n_custs, COUNTIF(p.customer_id IS NOT NULL) AS repeat_custs FROM in_range ir LEFT JOIN prior p USING (customer_id)`
      : `WITH in_range AS (SELECT DISTINCT customer_id FROM \`frido-429506.production.fact_shopify_myfrido_mobility_all_orders\` WHERE order_date_ist BETWEEN '${ps}' AND '${pe}' AND customer_id IS NOT NULL), prior AS (SELECT DISTINCT customer_id FROM \`frido-429506.production.fact_shopify_myfrido_mobility_all_orders\` WHERE order_date_ist < '${ps}' AND customer_id IS NOT NULL) SELECT COUNT(*) AS n_custs, COUNTIF(p.customer_id IS NOT NULL) AS repeat_custs FROM in_range ir LEFT JOIN prior p USING (customer_id)`,
    bySubCategory: `WITH q AS (${base}) SELECT Category, SubCategory, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_units, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status IN ('Return','Credit Note') THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev FROM q GROUP BY Category, SubCategory ORDER BY rev DESC LIMIT 200`,
    prevByCategory: `WITH q AS (${prevBase}) SELECT Category, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Category IS NOT NULL GROUP BY Category`,
    prevBySubCategory: `WITH q AS (${prevBase}) SELECT Category, SubCategory, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Category IS NOT NULL GROUP BY Category, SubCategory`,
    byCategoryChannel: `WITH q AS (${base}) SELECT Category, Channel, SubChannel, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel != 'Flipkart' GROUP BY Category, Channel, SubChannel`,
    byCategoryChannelFk: `WITH q AS (${fkBase}) SELECT Category, Channel, SubChannel, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel = 'Flipkart' GROUP BY Category, Channel, SubChannel`,
    bySubCategoryChannel: `WITH q AS (${base}) SELECT Category, SubCategory, Channel, SubChannel, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel != 'Flipkart' GROUP BY Category, SubCategory, Channel, SubChannel ORDER BY rev DESC`,
    bySubCategoryChannelFk: `WITH q AS (${fkBase}) SELECT Category, SubCategory, Channel, SubChannel, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel = 'Flipkart' GROUP BY Category, SubCategory, Channel, SubChannel ORDER BY rev DESC`,
    byCity: `WITH q AS (${base}) SELECT UPPER(TRIM(City_L2)) AS city, CASE WHEN TRIM(State) IS NULL OR TRIM(State) IN ('','-') THEN 'OTHERS' ELSE UPPER(TRIM(State)) END AS state, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE City_L2 IS NOT NULL AND TRIM(City_L2) != '' GROUP BY 1, 2 ORDER BY rev DESC`,
    byStatePrev: `WITH q AS (${prevBase}) SELECT CASE WHEN TRIM(State) IS NULL OR TRIM(State) IN ('','-') THEN 'OTHERS' ELSE UPPER(TRIM(State)) END AS state, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE State IS NOT NULL GROUP BY 1`,
    // byStateTotal removed — derived from byState rows in payload
    byCityPrev: `WITH q AS (${prevBase}) SELECT UPPER(TRIM(City_L2)) AS city, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE City_L2 IS NOT NULL AND TRIM(City_L2) != '' GROUP BY UPPER(TRIM(City_L2))`,
    // byCityTotal removed — derived from byCity rows in payload
    // No LIMIT here — this feeds skuChannelMap (AllTab's Category×Channel drill-down), and a cap
    // silently drops sub-categories from the tree entirely (their expand arrow just disappears)
    // once total SKU×category×channel combos exceed the limit. Already aggregated (SUM/COUNT),
    // not raw rows, so the result set stays small even at full SKU catalog size.
    bySKU: `WITH q AS (${base}) SELECT MasterSKU AS sku, Category AS category, SubCategory AS subcategory, Channel AS channel, SUM(ItemQty) AS units, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status IN ('Return','Credit Note') THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev FROM q WHERE MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY MasterSKU, Category, SubCategory, Channel ORDER BY rev DESC`,
    byFinancialStatus: `WITH q AS (${base}) SELECT FinancialStatus AS financial_status, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel = 'Shopify' AND SubChannel != 'Retail Store' AND FinancialStatus IS NOT NULL GROUP BY FinancialStatus ORDER BY orders DESC`,
    byFulfilmentStatus: `WITH q AS (${base}) SELECT FulfilmentStatus AS fulfil_status, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel = 'Shopify' AND SubChannel != 'Retail Store' AND FulfilmentStatus IS NOT NULL GROUP BY FulfilmentStatus ORDER BY orders DESC`,
    byRefundTrend: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, COUNT(DISTINCT OrderId) AS total_orders, COUNTIF(is_refund = 1) AS refund_lines FROM q WHERE Channel = 'Shopify' AND SubChannel != 'Retail Store' GROUP BY date ORDER BY date`,
    byDailyReturnTrend: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, COUNT(DISTINCT OrderId) AS total_orders, SUM(SellingPrice_Inc_GST) AS gross_rev, COUNT(DISTINCT CASE WHEN Order_Status='RTO' THEN OrderId END) AS rto_orders, SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, COUNT(DISTINCT CASE WHEN Order_Status='Return' THEN OrderId END) AS return_orders, SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch_orders, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir_orders, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancel_orders, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel = 'Shopify' AND SubChannel != 'Retail Store' GROUP BY date ORDER BY date`,
    topOrders: `WITH q AS (${base}), ot AS (SELECT OrderId, CAST(OrderDate AS STRING) AS order_date, Channel, State, City, SUM(SellingPrice_Inc_GST) AS rev, SUM(ItemQty) AS qty, MAX(FulfilmentStatus) AS order_status, MAX(CustomerId) AS customer_id, MAX(voucher_code) AS voucher_code, STRING_AGG(DISTINCT ChannelSKUCode, ', ' ORDER BY ChannelSKUCode LIMIT 5) AS skus FROM q GROUP BY OrderId, OrderDate, Channel, State, City) SELECT * FROM ot ORDER BY rev DESC LIMIT 20`,
    byVoucherRaw: `WITH q AS (${base}) SELECT TRIM(voucher_code) AS voucher_code, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel = 'Shopify' AND SubChannel != 'Retail Store' AND voucher_code IS NOT NULL AND TRIM(voucher_code) != '' GROUP BY TRIM(voucher_code) ORDER BY orders DESC LIMIT 300`,
    // byCIR, byReturn, byExchange removed — derived from byOrderStatus in payload (confirmed perfect match)
    shReturnReasons: `SELECT COALESCE(NULLIF(TRIM(Customer_Return_Reason),''), 'Unknown') AS reason, COALESCE(NULLIF(TRIM(Customer_Sub_Reason),''), 'Unknown') AS sub_reason, COALESCE(NULLIF(TRIM(Category),''), 'Others') AS category, COALESCE(NULLIF(TRIM(SubCategory),''), 'Others') AS sub_category, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev FROM \`frido-429506.production.fact_all_platform_sales_report\` WHERE OrderDate BETWEEN '${start}' AND '${end}' AND Channel = 'Shopify' AND SubChannel != 'Retail Store' AND Order_Status IN ('RTO','Return','CIR') AND Customer_Return_Reason IS NOT NULL AND TRIM(Customer_Return_Reason) != ''${subChannel === 'ShopifyIndia' ? ` AND SubChannel != 'Shopify International'` : ''} GROUP BY 1,2,3,4 ORDER BY orders DESC`,
    // byRTO removed — derived from byOrderStatus in payload (confirmed perfect match)
    // returnNumerator: Shopify cancellations exclude COD (prepaid-only), matching overallReturnPct
    // in _bq.js. Amazon/Flipkart/Myntra/Retail use full cancellations (no PaymentMode field).
    returnNumerator: subChannel === 'International' ? `SELECT 0 AS return_numerator_rev` : `WITH q AS (${base}) SELECT SUM(CASE WHEN ((Channel='Amazon' AND SubChannel IN ('Amazon Seller Central','Amazon International')) OR Channel IN ('Flipkart','Myntra')) AND Order_Status IN ('RTO','Return','CIR','Cancelled') THEN SellingPrice_Inc_GST WHEN Channel='Shopify' AND SubChannel != 'Shopify International' AND Order_Status IN ('RTO','Return','CIR') THEN SellingPrice_Inc_GST WHEN Channel='Shopify' AND SubChannel != 'Shopify International' AND Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST WHEN Channel IN ('CRED','Firstcry','Nykaa','Scapia') AND Order_Status = 'Return' THEN SellingPrice_Inc_GST WHEN Channel='Retail' AND Order_Status IN ('RTO','Return','CIR','Cancelled') THEN SellingPrice_Inc_GST WHEN Channel='offline_sales' AND Order_Status = 'Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_numerator_rev FROM q`,
    // prevTotals + prevAspAovTotals merged — saves 1 prevBase scan
    prevTotals: `WITH q AS (${prevBase}) SELECT SUM(SellingPrice_Inc_GST) AS total_rev, SUM(SellingPrice_Exc_GST) AS total_exc_rev, COUNT(DISTINCT OrderId) AS n_orders, SUM(ItemQty) AS total_qty, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return') THEN OrderId END) AS rto_orders, COUNT(DISTINCT CASE WHEN Order_Status = 'CIR' THEN OrderId END) AS cir_orders, COUNT(DISTINCT CASE WHEN ((Channel='Shopify' AND SubChannel != 'Shopify International') OR (Channel='Amazon' AND SubChannel='Amazon Seller Central') OR Channel IN ('Myntra','Flipkart','Firstcry','CRED')) THEN OrderId END) AS scoped_orders, SUM(CASE WHEN ((Channel='Shopify' AND SubChannel != 'Shopify International') OR (Channel='Amazon' AND SubChannel='Amazon Seller Central') OR Channel IN ('Myntra','Flipkart','Firstcry','CRED')) AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS scoped_asp_qty, SUM(CASE WHEN ((Channel='Shopify' AND SubChannel != 'Shopify International') OR (Channel='Amazon' AND SubChannel='Amazon Seller Central') OR Channel IN ('Myntra','Flipkart','Firstcry','CRED')) THEN SellingPrice_Inc_GST ELSE 0 END) AS scoped_rev FROM q`,
    // momTotals + yoyTotals merged into one UNION ALL — saves 2 full table scans (confirmed match)
    momYoyTotals: `WITH mom AS (${momBase}), yoy AS (${yoyBase}), combined AS (SELECT 'mom' AS period, SellingPrice_Inc_GST, SellingPrice_Exc_GST, OrderId FROM mom UNION ALL SELECT 'yoy' AS period, SellingPrice_Inc_GST, SellingPrice_Exc_GST, OrderId FROM yoy) SELECT period, SUM(SellingPrice_Inc_GST) AS total_rev, SUM(SellingPrice_Exc_GST) AS total_exc_rev, COUNT(DISTINCT OrderId) AS n_orders FROM combined GROUP BY period`,
    prevByChannel: `WITH q AS (${prevBase}) SELECT Channel, SubChannel, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status = 'RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev FROM q WHERE SubChannel != 'Shopify International' GROUP BY Channel, SubChannel`,
    prevByDate: `WITH q AS (${prevBase}) SELECT CAST(OrderDate AS STRING) AS date, SUM(SellingPrice_Inc_GST) AS rev FROM q GROUP BY date ORDER BY date`,
    // prevShopify + prevShopifyCancel merged — saves 1 prevBase scan (non-International)
    prevShopify: subChannel === 'International'
      ? (() => { const cWhere = country ? ` AND source_system = '${country.replace(/'/g,"''")}'` : ''; return `SELECT SUM(final_total_incl_tax) AS rev, SUM(total_excl_tax) AS exc_rev, COUNT(DISTINCT order_id) AS orders, SUM(qty) AS units, 0 AS rto_orders, 0 AS cir_orders, 0 AS exchange_orders, 0 AS cancelled_orders, 0 AS total_orders FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${ps}' AND '${pe}' AND (financial_status IS NULL OR financial_status != 'voided')${cWhere}` })()
      : `WITH q AS (${prevBase}) SELECT SubChannel AS sub_channel, GROUPING(SubChannel) AS is_total, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return') THEN OrderId END) AS rto_orders, COUNT(DISTINCT CASE WHEN Order_Status = 'CIR' THEN OrderId END) AS cir_orders, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exchange_orders, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancelled_orders, COUNT(DISTINCT OrderId) AS total_orders FROM q WHERE Channel='Shopify' AND SubChannel != 'Shopify International' GROUP BY GROUPING SETS ((), (SubChannel)) ORDER BY is_total DESC`,
    shTotals: subChannel === 'International'
      ? (() => { const cWhere = country ? ` AND source_system = '${country.replace(/'/g,"''")}'` : ''; return `SELECT SUM(final_total_incl_tax) AS rev, SUM(total_excl_tax) AS exc_rev, COUNT(DISTINCT order_id) AS orders, SUM(qty) AS qty FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${start}' AND '${end}' AND (financial_status IS NULL OR financial_status != 'voided')${cWhere}` })()
      : `WITH q AS (${base}) SELECT SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS qty, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_qty FROM q WHERE Channel='Shopify' AND SubChannel != 'Shopify International'`,
    shDaily: subChannel === 'International'
      ? (() => { const cWhere = country ? ` AND source_system = '${country.replace(/'/g,"''")}'` : ''; return `SELECT CAST(order_date AS STRING) AS date, SUM(final_total_incl_tax) AS rev, SUM(total_excl_tax) AS exc_rev, COUNT(DISTINCT order_id) AS orders, SUM(qty) AS units FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${start}' AND '${end}' AND (financial_status IS NULL OR financial_status != 'voided')${cWhere} GROUP BY date ORDER BY date` })()
      : `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units FROM q WHERE Channel='Shopify' AND SubChannel != 'Shopify International' GROUP BY date ORDER BY date`,
    prevShopifyDaily: subChannel === 'International'
      ? (() => { const cWhere = country ? ` AND source_system = '${country.replace(/'/g,"''")}'` : ''; return `SELECT CAST(order_date AS STRING) AS date, SUM(final_total_incl_tax) AS rev FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${ps}' AND '${pe}' AND (financial_status IS NULL OR financial_status != 'voided')${cWhere} GROUP BY date ORDER BY date` })()
      : `WITH q AS (${prevBase}) SELECT CAST(OrderDate AS STRING) AS date, SubChannel AS sub_channel, GROUPING(SubChannel) AS is_total, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel='Shopify' AND SubChannel != 'Shopify International' GROUP BY GROUPING SETS ((CAST(OrderDate AS STRING)), (CAST(OrderDate AS STRING), SubChannel)) ORDER BY date, is_total DESC`,
    // prevShopifyCancel merged into prevShopify above
    // prevAmzSC + prevAmzVC merged — saves 1 prevBase scan; result has rows keyed by SubChannel
    prevAmzSC: `WITH q AS (${prevBase}) SELECT SubChannel, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT CASE WHEN COALESCE(Order_Status,'') != 'Cancelled' THEN OrderId END) AS orders, SUM(CASE WHEN COALESCE(Order_Status,'') != 'Cancelled' THEN ItemQty ELSE 0 END) AS units, SUM(CASE WHEN fulfillment_channel='Amazon' THEN SellingPrice_Inc_GST ELSE 0 END) AS fba_rev, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancelled_orders, COUNT(DISTINCT CASE WHEN FulfilmentStatus='Shipped' THEN OrderId END) AS shipped_orders FROM q WHERE SubChannel IN ('Amazon Seller Central','Amazon Vendor Central') GROUP BY SubChannel`,
    // prevXxxDaily (10 queries) merged into one — confirmed perfect match by compare-prev-daily-merge.mjs
    prevDailyByChannel: `WITH q AS (${prevBase}) SELECT CAST(OrderDate AS STRING) AS date, Channel, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel IN ('Amazon','Flipkart','Blinkit','Instamart','Zepto','CRED','Firstcry','Myntra','Retail','International',${MIRROR_CHANNELS.map(c => `'${c}'`).join(',')}) GROUP BY date, Channel ORDER BY date`,
    prevFk: `WITH q AS (${prevBase}) SELECT SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, SUM(CASE WHEN SubChannel='FBF' THEN SellingPrice_Inc_GST ELSE 0 END) AS fbf_rev, SUM(CASE WHEN SubChannel!='FBF' THEN SellingPrice_Inc_GST ELSE 0 END) AS nonfbf_rev, COUNT(DISTINCT CASE WHEN FulfilmentStatus='Cancelled' THEN OrderId END) AS cancel_orders, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev, ROUND(SUM(CASE WHEN FulfilmentStatus != 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS delivered_rev FROM q WHERE Channel='Flipkart'`,
    // prevFkDaily removed — merged into prevDailyByChannel
    // prevBl + prevIn + prevZp merged — saves 2 prevBase scans; rows keyed by Channel
    prevBl: `WITH q AS (${prevBase}) SELECT Channel, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT City) AS cities, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel IN ('Blinkit','Instamart','Zepto') GROUP BY Channel`,
    // prevIn + prevZp merged into prevBl above
    // prevCr + prevCrNetCalc merged — saves 1 prevBase scan
    prevCr: `WITH q AS (${prevBase}) SELECT SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT City) AS cities, ${netRevenueSelectFragment()} FROM q WHERE Channel='CRED'`,
    // prevFc + prevFcNetCalc merged — saves 1 prevBase scan
    prevFc: `WITH q AS (${prevBase}) SELECT SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT City) AS cities, ${netRevenueSelectFragment()} FROM q WHERE Channel='Firstcry'`,
    // prevFcDaily removed — merged into prevDailyByChannel
    amzSCTotals: `WITH q AS (${base}) SELECT COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units FROM q WHERE SubChannel = 'Amazon Seller Central' AND COALESCE(Order_Status,'') != 'Cancelled' AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)'`,
    // Gross here is ALL orders (not pre-filtering out Cancelled) so cancel_rev/return_rev read as a
    // true share-of-gross, consistent with the shared measures formula (computeNetRevenueMeasures).
    // Amazon SC doesn't distinguish RTO from Return (combined as return_rev) and has no CIR status;
    // cancellation comes from Order_Status (not FinancialStatus/FulfilmentStatus) on this channel.
    amzSCNetCalc: `WITH q AS (${base}) SELECT ROUND(SUM(CASE WHEN SellingPrice_Inc_GST > 0 THEN SellingPrice_Inc_GST ELSE 0 END),2) AS gross_inc_gst, ROUND(SUM(CASE WHEN SellingPrice_Inc_GST > 0 THEN SellingPrice_Exc_GST ELSE 0 END),2) AS gross_exc_gst, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),2) AS return_rev, ROUND(SUM(CASE WHEN Order_Status = 'Cancelled' THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),2) AS cancel_rev, 0 AS rto_rev, 0 AS cir_rev FROM q WHERE SubChannel = 'Amazon Seller Central'`,
    amzSCFulfillment: `WITH q AS (${base}) SELECT fulfillment_channel, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, SUM(ItemQty) AS units FROM q WHERE SubChannel = 'Amazon Seller Central' AND FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY fulfillment_channel`,
    amzSCStatus: `WITH q AS (${base}) SELECT FinancialStatus AS order_status, COUNT(DISTINCT OrderId) AS orders FROM q WHERE SubChannel = 'Amazon Seller Central' GROUP BY order_status ORDER BY orders DESC`,
    // amzSCOrderStatusDebug removed 2026-10-19 — confirmed dead: its result was only ever mapped
    // into payload.amzSC.orderStatusDebug, and `grep -rn "orderStatusDebug" src/` found zero
    // consumers anywhere in the frontend. Verified independently before deleting (not just taking
    // an earlier audit's word for it) — see api/bq.js git history for the removed query text if
    // ever needed again.
    amzSCStates: `WITH q AS (${base}), base AS (SELECT UPPER(TRIM(State)) AS ship_state, OrderId, Order_Status, SellingPrice_Inc_GST, FulfilmentStatus FROM q WHERE SubChannel = 'Amazon Seller Central') SELECT ship_state, COUNT(DISTINCT CASE WHEN FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 THEN OrderId END) AS orders, ROUND(SUM(CASE WHEN FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rev, COUNT(DISTINCT CASE WHEN Order_Status IN ('Return','RTO') THEN OrderId END) AS rto_orders, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev FROM base GROUP BY ship_state ORDER BY rev DESC`,
    amzSCCities: `WITH q AS (${base}), base AS (SELECT UPPER(TRIM(City_L2)) AS city, OrderId, Order_Status, SellingPrice_Inc_GST FROM q WHERE SubChannel = 'Amazon Seller Central' AND City_L2 IS NOT NULL AND TRIM(City_L2) != '') SELECT city, COUNT(DISTINCT CASE WHEN COALESCE(Order_Status,'') != 'Cancelled' AND SellingPrice_Inc_GST > 0 THEN OrderId END) AS orders, ROUND(SUM(CASE WHEN COALESCE(Order_Status,'') != 'Cancelled' AND SellingPrice_Inc_GST > 0 THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rev, COUNT(DISTINCT CASE WHEN Order_Status IN ('Return','RTO') THEN OrderId END) AS rto_orders, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev FROM base GROUP BY city ORDER BY rev DESC LIMIT 50`,
    // Day-wise, State/City-wise component revenue + rolling-window rate, same resolved-rate engine
    // as shStateComponentRateMature/shDailyStateComponents for D2C (confirmed 2026-10-22) —
    // amzSCStates/amzSCCities' returnRev was still the raw live-only RTO+Return figure. RTO
    // dropped, Cancelled added (confirmed live: Amazon SC has no RTO status at all).
    amzSCStateComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT
        UPPER(TRIM(State)) AS state,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE SubChannel = 'Amazon Seller Central' AND State IS NOT NULL AND TRIM(State) != ''
      GROUP BY state`,
    amzSCDailyStateComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT
        UPPER(TRIM(State)) AS state, CAST(OrderDate AS STRING) AS order_date,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE SubChannel = 'Amazon Seller Central' AND State IS NOT NULL AND TRIM(State) != ''
      GROUP BY state, order_date`,
    amzSCCityComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT
        UPPER(TRIM(City_L2)) AS city,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE SubChannel = 'Amazon Seller Central' AND City_L2 IS NOT NULL AND TRIM(City_L2) != ''
      GROUP BY city`,
    amzSCDailyCityComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT
        UPPER(TRIM(City_L2)) AS city, CAST(OrderDate AS STRING) AS order_date,
        SUM(SellingPrice_Inc_GST) AS gross_inc_gst,
        SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev
      FROM q
      WHERE SubChannel = 'Amazon Seller Central' AND City_L2 IS NOT NULL AND TRIM(City_L2) != ''
      GROUP BY city, order_date`,
    amzSCStatesPrev: `WITH q AS (${prevBase}) SELECT UPPER(TRIM(State)) AS ship_state, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 GROUP BY ship_state`,
    amzSCCitiesPrev: `WITH q AS (${prevBase}) SELECT UPPER(TRIM(City_L2)) AS city, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND COALESCE(Order_Status,'') != 'Cancelled' AND City_L2 IS NOT NULL AND TRIM(City_L2) != '' GROUP BY city`,
    // amzSCStateTotal removed — derived from amzSCStates rows in payload
    // amzSCCityTotal removed — derived from amzSCCities rows in payload
    amzSCSKUs: `WITH q AS (${base}) SELECT ChannelSKUCode AS sku, ProductId AS asin, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY sku, asin ORDER BY rev DESC LIMIT 20`,
    amzSCDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, fulfillment_channel, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY date, fulfillment_channel ORDER BY date`,
    // amzSCReturnRate removed — derived from amzSCNetCalc in payload (confirmed perfect match)
    // amzSCReturnCat / amzSCReturnSubCat / amzSCReturnSKU removed 2026-10-19 — confirmed dead via
    // `grep -c "r\.<key>\b" api/bq.js` = 0 for each (never read downstream, server or frontend).
    // Verified independently before deleting. See git history for the removed query text.
    amzSCCatChannel: `WITH q AS (${base}) SELECT Category, CASE WHEN fulfillment_channel='Amazon' THEN 'FBA' ELSE 'MFN' END AS ch, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rto_rev, ROUND(SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev, ROUND(SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS exch_rev, ROUND(SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND Category IS NOT NULL AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY Category, ch ORDER BY rev DESC`,
    // returned_units = cancelled/RTO/returned/CIR unit count, so the frontend can derive
    // net units sold (units - returned_units) for COGS — COGS should price only units that
    // actually stayed sold, not gross units before returns are netted out.
    // 'S02-' order IDs are Amazon RTV (Return-to-Vendor) stock movements, not customer sales —
    // already excluded in buildQuery's base, but re-asserted explicitly here too (belt and
    // suspenders) since these are the exact queries that feed COGS/ASP in the PnL table and
    // must never let RTV units leak into a per-unit-cost calculation.
    // FulfilmentStatus != 'Cancelled' added to both (2026-10-22, confirmed bug fix) — amzSCFulfillment
    // (feeds Sales tab's Units KPI) already excludes these; amzSCSubCatChannel/amzSCSKUChannel (feed
    // PnL's Category/SKU tables) didn't, producing a ~1.85% Units mismatch between Sales and PnL.
    amzSCSubCatChannel: `WITH q AS (${base}) SELECT Category, SubCategory, CASE WHEN fulfillment_channel='Amazon' THEN 'FBA' ELSE 'MFN' END AS ch, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status IN ('Cancelled','RTO','CIR','Return') THEN ItemQty ELSE 0 END) AS returned_units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rto_rev, ROUND(SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev, ROUND(SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS exch_rev, ROUND(SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND Category IS NOT NULL AND FulfilmentStatus != 'Cancelled' AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY Category, SubCategory, ch ORDER BY rev DESC`,
    amzSCSKUChannel: `WITH q AS (${base}) SELECT Category, SubCategory, MasterSKU AS sku, CASE WHEN fulfillment_channel='Amazon' THEN 'FBA' ELSE 'MFN' END AS ch, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status IN ('Cancelled','RTO','CIR','Return') THEN ItemQty ELSE 0 END) AS returned_units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rto_rev, ROUND(SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev, ROUND(SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS exch_rev, ROUND(SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND MasterSKU IS NOT NULL AND FulfilmentStatus != 'Cancelled' AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY Category, SubCategory, sku, ch ORDER BY rev DESC`,
    amzSCCatChannelPrev: `WITH q AS (${prevBase}) SELECT Category, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND Category IS NOT NULL GROUP BY Category`,
    amzSCSubCatChannelPrev: `WITH q AS (${prevBase}) SELECT Category, SubCategory, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND Category IS NOT NULL GROUP BY Category, SubCategory`,
    amzSCSKUChannelPrev: `WITH q AS (${prevBase}) SELECT Category, SubCategory, MasterSKU AS sku, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE SubChannel = 'Amazon Seller Central' AND MasterSKU IS NOT NULL GROUP BY Category, SubCategory, sku`,
    // MFN (Merchant Fulfilled / self-ship) order-line weights — Amazon's settlement report has
    // NO fulfilment/logistics fee for MFN orders at all (Amazon never charges for them; the
    // seller ships them directly), so the settlement-based S&D above always undercounts MFN.
    // Reuses the exact same weight-slab rate card as Shopify's SnD (public/snd-rates.json /
    // logistics_and_fulfilment_cost.xlsx — verified byte-identical) but applied outcome-specific
    // rather than flat, since a self-ship order's real logistics cost genuinely differs by
    // outcome: a plain delivery never incurs RTO/reverse legs, so charging them anyway would
    // overstate S&D exactly the way the settlement-based side used to understate it. Order_Status
    // is kept (not filtered out) so the frontend can pick forward+fulfilment (delivered/
    // dispatched/null-status), +rto_logistics (RTO), +reverse_logistics (Return/CIR), or
    // fulfilment-only (Cancelled — assumes packing already happened before cancellation).
    amzSCMFNOrderWeights: `WITH q AS (${base}), lined AS (
      SELECT OrderId, OrderDate, Category, SubCategory, MasterSKU AS sku, Order_Status, ItemQty, Weight_gms,
        (ItemQty * Weight_gms) AS line_weight,
        SUM(ItemQty * Weight_gms) OVER (PARTITION BY OrderId) AS order_weight
      FROM q
      WHERE SubChannel = 'Amazon Seller Central' AND fulfillment_channel != 'Amazon'
        AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' AND Weight_gms IS NOT NULL AND Weight_gms > 0
        AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)'
        -- ItemQty = 0 lines (adjustment/placeholder rows, no real quantity or revenue) contribute
        -- zero to line_weight but still pollute the per-order GROUP BY with a dead (sku, weight)
        -- row — exclude them so an order's weight-share only ever reflects lines that actually sold.
        AND ItemQty > 0
    )
    SELECT OrderId AS order_id, CAST(OrderDate AS STRING) AS order_date, Category AS category, SubCategory AS subcategory, sku, order_weight,
      COALESCE(Order_Status, '') AS order_status,
      SUM(line_weight) AS total_line_weight,
      SAFE_DIVIDE(SUM(line_weight), ANY_VALUE(order_weight)) AS weight_share
    FROM lined
    WHERE order_weight > 0
    GROUP BY OrderId, OrderDate, Category, SubCategory, sku, order_weight, Order_Status`,
    // Stock-movement (mother-warehouse → FBA/3PL regional warehouse) cost — ₹4/kg, charged per
    // ORDER LINE ITEM (each SKU line in an order gets its own weight slab, unlike the pooled
    // per-order weight above), applies to BOTH FBA and MFN — FBA stock is transferred to
    // Amazon's fulfilment centers, and MFN stock is transferred from the mother warehouse to a
    // 3PL regional warehouse for faster self-ship delivery, so both incur this cost. Uses the
    // same weight-slab table (round up to next 1000g) as logistics/fulfilment, but the ₹4/kg
    // rate is applied to the SLAB'S weight in kg, not the rupee columns in snd-rates.json.
    amzSCLineItemWeights: `WITH q AS (${base})
      SELECT CAST(OrderDate AS STRING) AS order_date, Category AS category, SubCategory AS subcategory, MasterSKU AS sku,
        (ItemQty * Weight_gms) AS line_weight
      FROM q
      WHERE SubChannel = 'Amazon Seller Central' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != ''
        AND Weight_gms IS NOT NULL AND Weight_gms > 0 AND ItemQty > 0
        AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)'`,
    // Amazon SC S&D (Selling & Distribution) from the real settlement report — see
    // PNL_TAB_ROADMAP.md. Settlement rows are keyed by (order_id, sku_code) with events spread
    // across multiple transaction_type rows (Order, Refund, Fulfillment Fee Refund,
    // Adjustment/other-transaction, etc.); summing every column across all of them per
    // (order_id, sku_code) nets an original charge against its later reversal correctly — this
    // was verified against Amazon's own UI settlement export (113/114 exact match on a 10-order
    // sample, 341/364 on a random 300-order sample from a full quarter; documented in
    // PNL_TAB_ROADMAP.md). GST columns (_cgst/_sgst/_igst) are excluded throughout since gross
    // revenue elsewhere in the P&L is already ex-GST. Reserve-balance snapshot columns
    // (previous_reserve_amount_balance, current_reserve_amount) are excluded — they're a
    // point-in-time balance, not a transaction, and summing them across rows is meaningless.
    // sku_code (e.g. "FR-OHP-BK-L1-FBA") is the channel-specific SKU, not MasterSKU — resolved
    // via a join to the sales fact table on ChannelSKUCode, then re-aggregated to MasterSKU
    // grain to match how every other Amazon SC query keys its SKU rollups.
    // Rolling-window real S&D per (Category, SubCategory), used only when a day's own coverage
    // is below RATE_COVERAGE_FLOOR (freshly placed orders with ~0% settlement yet). Anchored to
    // a window ending 14 days before today (rollingEnd) — by then coverage is consistently high
    // per the empirical coverage curve — not to the selected date range, so it always reflects
    // the most recently well-settled data available regardless of what period the user is viewing.
    amzSCRollingRate: `
      WITH settlement_by_item AS (
        SELECT
          order_id, sku_code,
          SUM(COALESCE(item_fees_fba_pick_and_pack_fee,0) + COALESCE(item_fee_adjustment_fba_pick_and_pack_fee,0)
            + COALESCE(item_fees_fba_weight_handling_fee,0) + COALESCE(item_fee_adjustment_fba_weight_handling_fee,0)
            + COALESCE(shipping_chargeback_amount,0)) AS logistics,
          SUM(COALESCE(storage_fee,0)) AS storage,
          SUM(COALESCE(commission_amount,0) + COALESCE(refund_commission_amount,0)
            + COALESCE(fixed_closing_fee,0)
            + COALESCE(item_fees_technology_fee,0) + COALESCE(item_fee_adjustment_technology_fee,0)) AS fulfilment_selling,
          -- 'Other' is genuine charges only. cs_error_items_amount, free_replacement_refund_items_amount,
          -- incorrect_fee_non_itemized_amount, reversal_reimbursement_amount, and
          -- reimbursement_for_lost_package are excluded here — verified against the FULL
          -- settlement_report table (every row, all time) that each of these is ALWAYS >= 0,
          -- meaning they are Amazon reimbursing/crediting YOU (CS-error compensation, free-
          -- replacement cost recovery, an over-charged fee refunded, reverse-logistics loss/
          -- damage compensation, lost-package compensation) — not a cost. Bundling a pure credit
          -- into a cost bucket was silently canceling out genuine logistics/commission charges
          -- on any SubCategory with meaningful return/CS volume (confirmed on Mobility Transfer
          -- Lift: reversal_reimbursement_amount alone was +₹2.6L, masking ₹2.7L of real charges
          -- and understating its SnD by ~7x). warehouse_damage is ALSO always >= 0 for the same
          -- reason (Amazon compensating a warehouse-caused damage) and is excluded too.
          -- clawback_reimbursment_amount is kept despite its name — verified ALWAYS negative
          -- (Amazon clawing money back FROM you), a genuine charge.
          SUM(COALESCE(clawback_reimbursment_amount,0) + COALESCE(gift_wrap_chargeback,0)
            + COALESCE(gift_wrap,0)
            + COALESCE(misadjustment_amount,0) + COALESCE(order_cancellation_charge,0)
            + COALESCE(promo_rebates,0) + COALESCE(shipping_commission,0)) AS other
        FROM \`frido-429506.production.fact_amazon_all_settlement_report\`
        WHERE settlement_region = 'India' AND posted_date BETWEEN '${rollingStart}' AND '${rollingEnd}' AND order_id IS NOT NULL AND order_id != ''
        GROUP BY order_id, sku_code
      ),
      sku_resolved AS (
        SELECT s.order_id, s.sku_code, s.logistics, s.storage, s.fulfilment_selling, s.other, sales.Category AS category, sales.SubCategory AS subcategory
        FROM settlement_by_item s
        JOIN \`frido-429506.production.fact_all_platform_sales_report\` sales
          ON s.order_id = sales.OrderId AND s.sku_code = sales.ChannelSKUCode
        WHERE sales.SubChannel = 'Amazon Seller Central' AND s.sku_code IS NOT NULL AND s.sku_code != ''
      )
      SELECT category, subcategory,
        SUM(logistics) AS logistics, SUM(storage) AS storage, SUM(fulfilment_selling) AS fulfilment_selling, SUM(other) AS other
      FROM sku_resolved
      GROUP BY category, subcategory`,
    // Net-revenue denominator for the rolling window, same (Category, SubCategory) grain —
    // kept separate so logistics/storage/fulfilment/other can each be computed as an
    // independent %-of-net-revenue rate.
    amzSCRollingNetRevenue: `
      WITH q AS (${buildQuery(rollingStart, rollingEnd, {})})
      SELECT Category AS category, SubCategory AS subcategory,
        SUM(SellingPrice_Inc_GST) AS gross, SUM(SellingPrice_Exc_GST) AS exc_rev,
        SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev,
        SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev
      FROM q WHERE SubChannel = 'Amazon Seller Central' AND Category IS NOT NULL
      GROUP BY category, subcategory`,
    // Per-(OrderDate, Category, SubCategory, MasterSKU) net-revenue components for the SELECTED
    // range — the denominator the day-wise rate gets grossed up against (or the rolling rate,
    // for days below the coverage floor). Deliberately NOT restricted to only-settled orders —
    // this is every order in range, matched or not, which is what "gross up to the full day"
    // means.
    amzSCDailyNetBySKU: `
      WITH q AS (${base})
      SELECT CAST(OrderDate AS STRING) AS order_date, Category AS category, SubCategory AS subcategory, MasterSKU AS sku,
        SUM(SellingPrice_Inc_GST) AS gross, SUM(SellingPrice_Exc_GST) AS exc_rev,
        SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev,
        SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev,
        SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev,
        SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev,
        -- units/returned_units feed the day-wise trend's COGS (net units × flat per-unit COGS
        -- rate) the same way PnLFinancialTable's mapRow() derives netUnits for the whole-range view.
        SUM(ItemQty) AS units,
        SUM(CASE WHEN Order_Status IN ('Cancelled','RTO','CIR','Return') THEN ItemQty ELSE 0 END) AS returned_units
      FROM q WHERE SubChannel = 'Amazon Seller Central' AND MasterSKU IS NOT NULL
      GROUP BY order_date, category, subcategory, sku`,
    // Day-wise real settlement S&D, per (OrderDate, Category, SubCategory) — the settled portion
    // only. Compared against amzSCDailyNetBySKU's full-day net revenue (rolled up to the same
    // Category/SubCategory grain) to get both this day's coverage% and its own real rate.
    amzSCDailySettlement: `
      WITH settlement_by_item AS (
        SELECT
          order_id, sku_code,
          SUM(COALESCE(item_fees_fba_pick_and_pack_fee,0) + COALESCE(item_fee_adjustment_fba_pick_and_pack_fee,0)
            + COALESCE(item_fees_fba_weight_handling_fee,0) + COALESCE(item_fee_adjustment_fba_weight_handling_fee,0)
            + COALESCE(shipping_chargeback_amount,0)) AS logistics,
          SUM(COALESCE(storage_fee,0)) AS storage,
          SUM(COALESCE(commission_amount,0) + COALESCE(refund_commission_amount,0)
            + COALESCE(fixed_closing_fee,0)
            + COALESCE(item_fees_technology_fee,0) + COALESCE(item_fee_adjustment_technology_fee,0)) AS fulfilment_selling,
          -- 'Other' is genuine charges only. cs_error_items_amount, free_replacement_refund_items_amount,
          -- incorrect_fee_non_itemized_amount, reversal_reimbursement_amount, and
          -- reimbursement_for_lost_package are excluded here — verified against the FULL
          -- settlement_report table (every row, all time) that each of these is ALWAYS >= 0,
          -- meaning they are Amazon reimbursing/crediting YOU (CS-error compensation, free-
          -- replacement cost recovery, an over-charged fee refunded, reverse-logistics loss/
          -- damage compensation, lost-package compensation) — not a cost. Bundling a pure credit
          -- into a cost bucket was silently canceling out genuine logistics/commission charges
          -- on any SubCategory with meaningful return/CS volume (confirmed on Mobility Transfer
          -- Lift: reversal_reimbursement_amount alone was +₹2.6L, masking ₹2.7L of real charges
          -- and understating its SnD by ~7x). warehouse_damage is ALSO always >= 0 for the same
          -- reason (Amazon compensating a warehouse-caused damage) and is excluded too.
          -- clawback_reimbursment_amount is kept despite its name — verified ALWAYS negative
          -- (Amazon clawing money back FROM you), a genuine charge.
          SUM(COALESCE(clawback_reimbursment_amount,0) + COALESCE(gift_wrap_chargeback,0)
            + COALESCE(gift_wrap,0)
            + COALESCE(misadjustment_amount,0) + COALESCE(order_cancellation_charge,0)
            + COALESCE(promo_rebates,0) + COALESCE(shipping_commission,0)) AS other
        FROM \`frido-429506.production.fact_amazon_all_settlement_report\`
        WHERE settlement_region = 'India' AND order_id IS NOT NULL AND order_id != ''
        GROUP BY order_id, sku_code
      ),
      sku_resolved AS (
        SELECT s.order_id, s.sku_code, s.logistics, s.storage, s.fulfilment_selling, s.other,
          sales.Category AS category, sales.SubCategory AS subcategory, sales.masterskucode AS sku, sales.OrderDate AS order_date,
          sales.SellingPrice_Inc_GST AS gross, sales.SellingPrice_Exc_GST AS exc_rev,
          CASE WHEN sales.Order_Status='Cancelled' THEN sales.SellingPrice_Inc_GST ELSE 0 END AS cancel_rev,
          CASE WHEN sales.Order_Status='RTO' THEN sales.SellingPrice_Inc_GST ELSE 0 END AS rto_rev,
          CASE WHEN sales.Order_Status='CIR' THEN sales.SellingPrice_Inc_GST ELSE 0 END AS cir_rev,
          CASE WHEN sales.Order_Status='Return' THEN sales.SellingPrice_Inc_GST ELSE 0 END AS return_rev
        FROM settlement_by_item s
        JOIN (SELECT OrderId, ChannelSKUCode, Category, SubCategory, masterskucode, OrderDate, SellingPrice_Inc_GST, SellingPrice_Exc_GST, Order_Status FROM \`frido-429506.production.fact_all_platform_sales_report\` WHERE SubChannel = 'Amazon Seller Central' AND OrderDate BETWEEN '${start}' AND '${end}') sales
          ON s.order_id = sales.OrderId AND s.sku_code = sales.ChannelSKUCode
        WHERE s.sku_code IS NOT NULL AND s.sku_code != ''
      )
      SELECT CAST(order_date AS STRING) AS order_date, category, subcategory,
        SUM(logistics) AS logistics, SUM(storage) AS storage, SUM(fulfilment_selling) AS fulfilment_selling, SUM(other) AS other,
        -- Matched net revenue (same components as amzSCDailyNetBySKU) for exactly the orders
        -- that DID get a settlement match — the denominator for this day's own real rate.
        SUM(gross) AS matched_gross, SUM(exc_rev) AS matched_exc_rev, SUM(cancel_rev) AS matched_cancel_rev,
        SUM(rto_rev) AS matched_rto_rev, SUM(cir_rev) AS matched_cir_rev, SUM(return_rev) AS matched_return_rev
      FROM sku_resolved
      GROUP BY order_date, category, subcategory`,
    // amzSCSettlement removed 2026-10-19 — confirmed dead: `grep -c "r\.amzSCSettlement\b"
    // api/bq.js` = 0, never read downstream. The day-wise settlement query right above this
    // (producing matched_gross/matched_rto_rev/etc. per order_date/category/subcategory) is a
    // SEPARATE, actively-used query — not touched. Verified independently before deleting.
    // TODO(VC returns): fact_all_platform_sales_report is getting a schema change for Vendor
    // Central — delivered vs. returned line items will be bifurcated (with a dummy OrderId per
    // line, same additive "delivered + returned = total revenue" convention Shopify/Amazon
    // SC/Flipkart already use). Once that lands, this query (and amzVCSKU/amzVCDailySKU below)
    // needs real cancel_rev/rto_rev/cir_rev/return_rev CASE WHEN columns keyed off the new
    // Order_Status, matching amzSCSubCatChannel's pattern — VC currently hardcodes all of these
    // VC now has real Order_Status ('Sales' = delivered, 'Return' = returned), with a dummy
    // OrderId per line (AVC###### for Sales, AVCR###### for Return) — same additive convention
    // Shopify/Amazon SC/Flipkart already use. return_rev/returned_units feed Net Revenue/
    // Returns%/COGS the same way as every other channel now: Net Revenue = (gross −
    // totalReturnRev) × (1 − gstRatio), Returns% = totalReturnRev/gross, COGS uses net units
    // (gross units − returned units). Some 'Sales' rows carry a NEGATIVE ItemQty with
    // positive revenue (~10-20/day, every day, confirmed with user this is just how Amazon's VC
    // feed arrives, not a data quality issue to special-case) — units/rev are summed as plain
    // SUM(), no ABS()/filtering, so those rows net out naturally within the total exactly like
    // any other row would.
    amzVCCat: `WITH q AS (${base}) SELECT Category, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ${vcReturnsSelectFragment()} FROM q WHERE SubChannel = 'Amazon Vendor Central' AND Category IS NOT NULL GROUP BY Category ORDER BY rev DESC`,
    amzVCSubCat: `WITH q AS (${base}) SELECT Category, SubCategory, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ${vcReturnsSelectFragment()} FROM q WHERE SubChannel = 'Amazon Vendor Central' AND Category IS NOT NULL GROUP BY Category, SubCategory ORDER BY rev DESC`,
    amzVCSKU: `WITH q AS (${base}) SELECT Category, SubCategory, MasterSKU AS sku, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ${vcReturnsSelectFragment()} FROM q WHERE SubChannel = 'Amazon Vendor Central' AND MasterSKU IS NOT NULL GROUP BY Category, SubCategory, sku ORDER BY rev DESC`,
    amzVCCatPrev: `WITH q AS (${prevBase}) SELECT Category, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE SubChannel = 'Amazon Vendor Central' AND Category IS NOT NULL GROUP BY Category`,
    amzVCSubCatPrev: `WITH q AS (${prevBase}) SELECT Category, SubCategory, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE SubChannel = 'Amazon Vendor Central' AND Category IS NOT NULL GROUP BY Category, SubCategory`,
    amzVCSKUPrev: `WITH q AS (${prevBase}) SELECT Category, SubCategory, MasterSKU AS sku, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE SubChannel = 'Amazon Vendor Central' AND MasterSKU IS NOT NULL GROUP BY Category, SubCategory, sku`,
    // Vendor Central S&D — stock movement only (₹10/kg on the day's weight slab), day-wise +
    // SKU-wise. The fact table's VC selling price is now the PO rate, so the old ASP-slab margin%
    // is removed (2026-12-21, Suraj). SnD% is still SnD ÷ Net Revenue.
    // returned_units/return_rev feed dailyPnLBySku's Net Revenue/Returns% (see comment above
    // amzVCCat) — no ItemQty > 0 filter here (removed): a negative-ItemQty 'Sales' row is a real
    // row that should net into the day's totals via plain SUM(), not be silently dropped.
    amzVCDailySKU: `WITH q AS (${base})
      SELECT CAST(OrderDate AS STRING) AS order_date, Category AS category, SubCategory AS subcategory, MasterSKU AS sku,
        SUM(ItemQty) AS units, SUM(SellingPrice_Inc_GST) AS gross, SUM(SellingPrice_Exc_GST) AS exc_rev,
        SUM(ItemQty * Weight_gms) AS total_weight,
        ${vcReturnsSelectFragment()}
      FROM q WHERE SubChannel = 'Amazon Vendor Central' AND MasterSKU IS NOT NULL
      GROUP BY order_date, category, subcategory, sku`,
    // Amazon Vendor Central has only a Return status (confirmed via vcReturnsSelectFragment's own
    // CASE WHEN above), same resolved-rate engine as other single-component channels.
    amzVCComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT MasterSKU AS sku, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev FROM q WHERE SubChannel = 'Amazon Vendor Central' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY sku`,
    // Category/SubCategory added (2026-10-22, additive) — same reason as fkDailySKUComponents/
    // eboDailySKUComponents: lets amzVCMatrix.catData/subCatData/skuData be overridden with this
    // resolved engine instead of their own raw vcReturnsSelectFragment()-based sums.
    // units added (2026-10-22) for per-component resolved units (same pattern as other channels).
    amzVCDailySKUComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT MasterSKU AS sku, CAST(OrderDate AS STRING) AS order_date, Category AS category, SubCategory AS subcategory, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev FROM q WHERE SubChannel = 'Amazon Vendor Central' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY sku, order_date, category, subcategory`,
    amzSCRegion: `WITH q AS (${base}) SELECT Region AS region, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, SUM(ItemQty) AS units FROM q WHERE SubChannel = 'Amazon Seller Central' AND COALESCE(Order_Status,'') != 'Cancelled' AND Region IS NOT NULL AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY Region ORDER BY rev DESC`,
    amzSCTier: `WITH q AS (${base}) SELECT City_Tier AS city_tier, Tier_Label AS tier_label, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, SUM(ItemQty) AS units FROM q WHERE SubChannel = 'Amazon Seller Central' AND COALESCE(Order_Status,'') != 'Cancelled' AND City_Tier IS NOT NULL AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY City_Tier, Tier_Label ORDER BY City_Tier`,
    // returns/return_rev now real (Order_Status='Return') — see the comment above amzVCCat for
    // the full VC-returns rollout. Feeds chMap['Amazon'].netRev on the All-Channels summary page.
    // `returns` (COUNT(DISTINCT OrderId) of Return-status lines) is display-only — a raw returned-
    // order count, never to be used as a Returns% numerator. `return_rev` (via the shared
    // vcReturnsSelectFragment, same fragment amzVCCat/SubCat/SKU/DailySKU use) is the canonical
    // revenue-based figure: Returns% = return_rev ÷ ordered_rev. See src/App.jsx's vcReturnRate.
    amzVCAccounts: `WITH q AS (${base}) SELECT ChannelAccount AS vendor_account, SUM(ItemQty) AS ordered_units, ROUND(SUM(SellingPrice_Inc_GST),0) AS ordered_rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS ordered_exc_rev, SUM(ItemQty) AS shipped_units, ROUND(SUM(SellingPrice_Inc_GST),0) AS shipped_rev, COUNT(DISTINCT CASE WHEN Order_Status = 'Return' THEN OrderId END) AS returns, ${vcReturnsSelectFragment()} FROM q WHERE SubChannel = 'Amazon Vendor Central' GROUP BY vendor_account ORDER BY ordered_rev DESC`,
    // Vendor Central accounts, previous period: gives each account row its own 'vs prev' on Sales > Amazon > Vendor Central (dry run 33 MB, additive).
    amzVCAccountsPrev: `WITH q AS (${prevBase}) SELECT ChannelAccount AS vendor_account, ROUND(SUM(SellingPrice_Inc_GST),0) AS ordered_rev FROM q WHERE SubChannel = 'Amazon Vendor Central' GROUP BY vendor_account`,
    amzVCDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, SUM(ItemQty) AS ordered_units, ROUND(SUM(SellingPrice_Inc_GST),0) AS ordered_rev, SUM(ItemQty) AS shipped_units FROM q WHERE SubChannel = 'Amazon Vendor Central' GROUP BY date ORDER BY date`,
    amzVCASINs: `WITH q AS (${base}) SELECT ProductId AS asin, COALESCE(NULLIF(TRIM(ChannelSKUCode),''), NULLIF(TRIM(MasterSKU),'')) AS sku, SUM(ItemQty) AS ordered_units, ROUND(SUM(SellingPrice_Inc_GST),0) AS ordered_rev, SUM(ItemQty) AS shipped_units, 0 AS returns FROM q WHERE SubChannel = 'Amazon Vendor Central' GROUP BY asin, sku ORDER BY ordered_rev DESC LIMIT 20`,
    // amzIntlPrev/ReturnRate/ReturnCat/ReturnSubCat/ReturnSKU/Countries/CatChannel/SubCatChannel/
    // SKUChannel/SKUs/Daily (11 queries) removed 2026-10-19 — confirmed dead: all 11 were read
    // server-side into payload.amzIntl (a full sub-object, built below), but `grep -rn "amzIntl"
    // src/` found zero occurrences anywhere in the frontend. The Sales tab's "International"
    // channel renders <InternationalPlaceholderTab/>, which takes no props at all, so there was
    // no possible consumer. The separate, LIVE "international" namespace (Channel='International'
    // rows, used by PnL's International tab) is unaffected — different data entirely, not touched
    // here. Verified independently before deleting. See git history for the removed query text.
    // Flipkart doesn't distinguish RTO from Return (combined here as return_rev, rto_rev always 0)
    // and has no CIR status; cancellation comes from FulfilmentStatus, not Order_Status, on this
    // channel. Field names match netRevenueSelectFragment's output so computeNetRevenueMeasures works.
    // fkNetCalc removed 2026-10-19 — confirmed dead (`r.fkNetCalc` never read). Was already
    // explicitly superseded by fkBlock.patchedTotals (see comment near adjAspQty below) because
    // this query's own base/status logic didn't reconcile with the Flipkart tab's real numbers —
    // kept running anyway, for no reason, until now. See git history for the removed query text.
    fkTotals: `WITH q AS (${fkBase}) SELECT CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, SUM(ItemQty) AS units, COUNT(DISTINCT CASE WHEN Order_Status='Return' THEN OrderId END) AS returns, ROUND(SUM(CASE WHEN Order_Status='Return' THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS total_return_rev, COUNT(DISTINCT CASE WHEN FulfilmentStatus='Cancelled' THEN OrderId END) AS cancel_orders, ROUND(SUM(CASE WHEN FulfilmentStatus='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev FROM q WHERE Channel='Flipkart' GROUP BY sub`,
    fkDaily: `WITH q AS (${fkBase}) SELECT CAST(OrderDate AS STRING) AS date, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT CASE WHEN Order_Status='Return' THEN OrderId END) AS returns, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev FROM q WHERE Channel='Flipkart' GROUP BY date, sub ORDER BY date`,
    fkStatus: `WITH q AS (${fkBase}) SELECT FulfilmentStatus AS status, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel='Flipkart' AND FulfilmentStatus IS NOT NULL GROUP BY status, sub ORDER BY orders DESC`,
    fkSKUs: `WITH q AS (${fkBase}) SELECT ChannelSKUCode AS sku, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Flipkart' AND ChannelSKUCode IS NOT NULL GROUP BY sku, sub ORDER BY rev DESC LIMIT 30`,
    fkCategories: `WITH q AS (${fkBase}) SELECT Category AS category, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, SUM(ItemQty) AS units, COUNT(DISTINCT CASE WHEN Order_Status='Return' THEN OrderId END) AS returns, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev, ROUND(SUM(CASE WHEN FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 THEN SellingPrice_Inc_GST ELSE 0 END),0) AS delivered_rev FROM q WHERE Channel='Flipkart' GROUP BY category, sub ORDER BY rev DESC`,
    fkStates: `WITH q AS (${fkBase}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'), 'OTHERS') AS state, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev, ROUND(SUM(CASE WHEN FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 THEN SellingPrice_Inc_GST ELSE 0 END),0) AS delivered_rev FROM q WHERE Channel='Flipkart' GROUP BY state, sub ORDER BY rev DESC`,
    fkCities: `WITH q AS (${fkBase}) SELECT UPPER(TRIM(City_L2)) AS city, UPPER(TRIM(State)) AS state, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev, ROUND(SUM(CASE WHEN FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 THEN SellingPrice_Inc_GST ELSE 0 END),0) AS delivered_rev FROM q WHERE Channel='Flipkart' AND City_L2 IS NOT NULL AND TRIM(City_L2) != '' GROUP BY city, state, sub ORDER BY rev DESC`,
    // Day-wise, State/City-wise component revenue + rolling-window rate, same resolved-rate engine
    // as Amazon SC's geography fix above — fkStates/fkCities' return_rev was still raw live-only.
    // RTO dropped, Cancelled added (confirmed live: Flipkart has no RTO status at all).
    fkStateComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'), 'OTHERS') AS state, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel = 'Flipkart' GROUP BY state`,
    fkDailyStateComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'), 'OTHERS') AS state, CAST(OrderDate AS STRING) AS order_date, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel = 'Flipkart' GROUP BY state, order_date`,
    fkCityComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT UPPER(TRIM(City_L2)) AS city, UPPER(TRIM(State)) AS state, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel = 'Flipkart' AND City_L2 IS NOT NULL AND TRIM(City_L2) != '' GROUP BY city, state`,
    fkDailyCityComponents2: `WITH q AS (${buildQuery(start, end, {})}) SELECT UPPER(TRIM(City_L2)) AS city, UPPER(TRIM(State)) AS state, CAST(OrderDate AS STRING) AS order_date, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel = 'Flipkart' AND City_L2 IS NOT NULL AND TRIM(City_L2) != '' GROUP BY city, state, order_date`,
    fkStatesPrev: `WITH q AS (${prevBase}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'), 'OTHERS') AS state, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Flipkart' GROUP BY state, sub`,
    fkCitiesPrev: `WITH q AS (${prevBase}) SELECT UPPER(TRIM(City_L2)) AS city, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Flipkart' AND City_L2 IS NOT NULL AND TRIM(City_L2) != '' GROUP BY city, sub`,
    fkReturnRate: `WITH q AS (${fkBase}) SELECT CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, ROUND(SUM(SellingPrice_Inc_GST),0) AS total_rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev FROM q WHERE Channel='Flipkart' GROUP BY sub`,
    // fkStateTotal removed — derived from fkStates rows in payload
    // fkCityTotal removed — derived from fkCities rows in payload
    fkRegions: `WITH q AS (${fkBase}) SELECT Region AS region, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Flipkart' AND Region IS NOT NULL GROUP BY region, sub ORDER BY rev DESC`,
    fkSubCategory: `WITH q AS (${fkBase}) SELECT Category AS category, SubCategory AS subcategory, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, SUM(ItemQty) AS units, COUNT(DISTINCT CASE WHEN Order_Status='Return' THEN OrderId END) AS returns, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev, ROUND(SUM(CASE WHEN FulfilmentStatus != 'Cancelled' AND SellingPrice_Inc_GST > 0 THEN SellingPrice_Inc_GST ELSE 0 END),0) AS delivered_rev FROM q WHERE Channel='Flipkart' AND Category IS NOT NULL GROUP BY category, subcategory, sub ORDER BY rev DESC`,
    fkSKUMatrix: `WITH q AS (${fkBase}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, SUM(ItemQty) AS units FROM q WHERE Channel='Flipkart' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku, sub ORDER BY rev DESC`,
    // Day-wise, per-SKU net-revenue components for the Flipkart SnD rate card lookup (see
    // flipkart-snd-ratecard.json / resolveFkRate in api/_sndRates.js). "sub" here is normalized
    // to 'FBF'/'NON_FBF' (underscore, matching the ratecard's own key strings exactly) rather
    // than the display-oriented 'FBF'/'NON-FBF' (hyphen) fkSKUMatrix uses elsewhere — a silent
    // hyphen/underscore mismatch here would make every ratecard lookup miss.
    fkSKUMatrixDaily: `WITH q AS (${fkBase}) SELECT CAST(OrderDate AS STRING) AS order_date, Category AS category, SubCategory AS subcategory, MasterSKU AS sku, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON_FBF' END AS sub, SUM(SellingPrice_Inc_GST) AS gross, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(CASE WHEN Order_Status IN ('Return','RTO') THEN ABS(SellingPrice_Inc_GST) ELSE 0 END) AS return_rev, SUM(CASE WHEN FulfilmentStatus='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status IN ('Return','RTO') OR FulfilmentStatus='Cancelled' THEN ItemQty ELSE 0 END) AS returned_units FROM q WHERE Channel='Flipkart' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' AND Category IS NOT NULL AND SubCategory IS NOT NULL GROUP BY order_date, category, subcategory, sku, sub`,
    fkDailyCat: `WITH q AS (${fkBase}) SELECT CAST(OrderDate AS STRING) AS date, Category AS category, SubCategory AS subcategory, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Flipkart' AND Category IS NOT NULL GROUP BY date, category, subcategory, sub ORDER BY date`,
    fkCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Flipkart' AND Category IS NOT NULL GROUP BY category, sub`,
    fkSubCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, SubCategory AS subcategory, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Flipkart' AND Category IS NOT NULL GROUP BY category, subcategory, sub`,
    fkSKUPrev: `WITH q AS (${prevBase}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, CASE WHEN SubChannel='Flipkart FBF' THEN 'FBF' ELSE 'NON-FBF' END AS sub, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Flipkart' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku, sub`,
    amzSCDailyCat: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, Category AS category, SubCategory AS subcategory, CASE WHEN fulfillment_channel='Amazon' THEN 'FBA' ELSE 'MFN' END AS ch, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE SubChannel='Amazon Seller Central' AND COALESCE(Order_Status,'') != 'Cancelled' AND Category IS NOT NULL AND COALESCE(Order_Status, '') != 'RTV (Return to vendor)' GROUP BY date, category, subcategory, ch ORDER BY date`,
    amzVCDailyCat: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, Category AS category, SubCategory AS subcategory, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE SubChannel = 'Amazon Vendor Central' AND Category IS NOT NULL GROUP BY date, category, subcategory ORDER BY date`,
    // Q-commerce (Blinkit/Zepto/Instamart) SnD — same shape as amzVCDailySKU above: one row per
    // (OrderDate, Category, SubCategory, SKU), carrying total_weight (SUM(ItemQty * Weight_gms),
    // im.Weight_gms already joined into every channel's base query) for the ₹10/kg stock-movement
    // cost — the only SnD component since 2026-12-21 (selling price = PO rate; platform_margin
    // join removed). No returns exist for these 3 channels (confirmed with user), so unlike
    // Amazon VC there's no returned_units/return_rev split — gross IS sales gross here, full stop.
    blDailySKU: `WITH q AS (${base})
      SELECT CAST(q.OrderDate AS STRING) AS order_date, q.Category AS category, q.SubCategory AS subcategory, q.MasterSKU AS sku,
        SUM(q.ItemQty) AS units, SUM(q.SellingPrice_Inc_GST) AS gross, SUM(q.SellingPrice_Exc_GST) AS exc_rev,
        SUM(q.ItemQty * q.Weight_gms) AS total_weight
      FROM q
      WHERE q.Channel = 'Blinkit' AND q.MasterSKU IS NOT NULL
      GROUP BY order_date, category, subcategory, sku`,
    zpDailySKU: `WITH q AS (${base})
      SELECT CAST(q.OrderDate AS STRING) AS order_date, q.Category AS category, q.SubCategory AS subcategory, q.MasterSKU AS sku,
        SUM(q.ItemQty) AS units, SUM(q.SellingPrice_Inc_GST) AS gross, SUM(q.SellingPrice_Exc_GST) AS exc_rev,
        SUM(q.ItemQty * q.Weight_gms) AS total_weight
      FROM q
      WHERE q.Channel = 'Zepto' AND q.MasterSKU IS NOT NULL
      GROUP BY order_date, category, subcategory, sku`,
    inDailySKU: `WITH q AS (${base})
      SELECT CAST(q.OrderDate AS STRING) AS order_date, q.Category AS category, q.SubCategory AS subcategory, q.MasterSKU AS sku,
        SUM(q.ItemQty) AS units, SUM(q.SellingPrice_Inc_GST) AS gross, SUM(q.SellingPrice_Exc_GST) AS exc_rev,
        SUM(q.ItemQty * q.Weight_gms) AS total_weight
      FROM q
      WHERE q.Channel = 'Instamart' AND q.MasterSKU IS NOT NULL
      GROUP BY order_date, category, subcategory, sku`,
    blTotals: `WITH q AS (${base}) SELECT SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT City) AS cities, COUNT(DISTINCT OrderDate) AS days, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel='Blinkit'`,
    blDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Blinkit' GROUP BY date ORDER BY date`,
    blCategories: `WITH q AS (${base}) SELECT Category AS category, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT ChannelSKUCode) AS skus FROM q WHERE Channel='Blinkit' GROUP BY category ORDER BY rev DESC`,
    blSubCategories: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Blinkit' AND Category IS NOT NULL GROUP BY category, subcategory ORDER BY rev DESC`,
    blStates: `WITH q AS (${base}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'),'OTHERS') AS state, SUM(ItemQty) AS units, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Blinkit' AND State IS NOT NULL GROUP BY state ORDER BY rev DESC`,
    blStatesPrev: `WITH q AS (${prevBase}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'),'OTHERS') AS state, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Blinkit' AND State IS NOT NULL GROUP BY state`,
    // blStateTotal removed — derived from blStates rows in payload
    blSKUs: `WITH q AS (${base}), names AS (SELECT DISTINCT TRIM(CAST(item_id AS STRING)) AS item_id, item_name FROM \`frido-429506.partnerbizz_reports_v2.sales\`) SELECT q.ChannelSKUCode AS item_id, COALESCE(MAX(n.item_name), q.ChannelSKUCode) AS item_name, SUM(q.ItemQty) AS units, ROUND(SUM(q.SellingPrice_Inc_GST),0) AS rev, COUNT(DISTINCT q.City) AS cities FROM q LEFT JOIN names n ON q.ChannelSKUCode = n.item_id WHERE q.Channel='Blinkit' GROUP BY item_id ORDER BY rev DESC`,
    blSKUMatrix: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Blinkit' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku ORDER BY rev DESC`,
    blCities: `WITH q AS (${base}) SELECT City AS city_name, Region AS region, City_Tier AS city_tier, SUM(ItemQty) AS units, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, COUNT(DISTINCT ChannelSKUCode) AS skus FROM q WHERE Channel='Blinkit' AND City IS NOT NULL GROUP BY city_name, region, city_tier ORDER BY rev DESC`,
    blCitiesPrev: `WITH q AS (${prevBase}) SELECT City AS city_name, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Blinkit' AND City IS NOT NULL GROUP BY city_name`,
    // blCityTotal removed — derived from blCities rows in payload
    // blCatPrev + blSubCatPrev removed — derived from blSKUPrev in payload (confirmed perfect match)
    blSKUPrev: `WITH q AS (${prevBase}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Blinkit' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    inTotals: `WITH q AS (${base}) SELECT SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT City) AS cities, COUNT(DISTINCT OrderDate) AS days, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel='Instamart'`,
    inDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Instamart' GROUP BY date ORDER BY date`,
    inCategories: `WITH q AS (${base}) SELECT Category AS category, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT ChannelSKUCode) AS skus FROM q WHERE Channel='Instamart' GROUP BY category ORDER BY rev DESC`,
    inSubCategories: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Instamart' AND Category IS NOT NULL GROUP BY category, subcategory ORDER BY rev DESC`,
    inStates: `WITH q AS (${base}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'),'OTHERS') AS state, SUM(ItemQty) AS units, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Instamart' AND State IS NOT NULL GROUP BY state ORDER BY rev DESC`,
    inStatesPrev: `WITH q AS (${prevBase}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'),'OTHERS') AS state, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Instamart' AND State IS NOT NULL GROUP BY state`,
    // inStateTotal removed — derived from inStates rows in payload
    inSKUs: `WITH q AS (${base}), names AS (SELECT DISTINCT TRIM(productid) AS productid, channelproductname FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\` WHERE TRIM(channelname)='Instamart') SELECT q.ChannelSKUCode AS item_id, COALESCE(MAX(n.channelproductname), q.ChannelSKUCode) AS item_name, SUM(q.ItemQty) AS units, ROUND(SUM(q.SellingPrice_Inc_GST),0) AS rev, COUNT(DISTINCT q.City) AS cities FROM q LEFT JOIN names n ON q.ChannelSKUCode = n.productid WHERE q.Channel='Instamart' AND q.ChannelSKUCode IS NOT NULL GROUP BY item_id ORDER BY rev DESC`,
    inSKUMatrix: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Instamart' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku ORDER BY rev DESC`,
    inCities: `WITH q AS (${base}) SELECT City AS city_name, Region AS region, City_Tier AS city_tier, SUM(ItemQty) AS units, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, COUNT(DISTINCT ChannelSKUCode) AS skus FROM q WHERE Channel='Instamart' AND City IS NOT NULL GROUP BY city_name, region, city_tier ORDER BY rev DESC`,
    inCitiesPrev: `WITH q AS (${prevBase}) SELECT City AS city_name, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Instamart' AND City IS NOT NULL GROUP BY city_name`,
    // inCityTotal removed — derived from inCities rows in payload
    // inCatPrev + inSubCatPrev removed — derived from inSKUPrev in payload (confirmed perfect match)
    inSKUPrev: `WITH q AS (${prevBase}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Instamart' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    // orders: COUNT(DISTINCT OrderId) on the fact table — matches chMap.Zepto.orders (byChannel
    // query above) exactly, so the Sales tab overview and the Zepto detail page never disagree on
    // order count. Previously sourced from the separate zepto_sales_report table, which used a
    // different order definition and diverged from chMap by ~35% for the same date range.
    zpTotals: `WITH q AS (${base}) SELECT SUM(q.ItemQty) AS units, ROUND(SUM(q.SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(q.SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT q.SubCategory) AS skus, COUNT(DISTINCT q.City) AS cities, COUNT(DISTINCT q.OrderDate) AS days, COUNT(DISTINCT q.OrderId) AS orders FROM q WHERE q.Channel='Zepto'`,
    zpDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Zepto' GROUP BY date ORDER BY date`,
    zpCategories: `WITH q AS (${base}) SELECT Category AS category, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT ChannelSKUCode) AS skus FROM q WHERE Channel='Zepto' GROUP BY category ORDER BY rev DESC`,
    zpSubCategories: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Zepto' AND Category IS NOT NULL GROUP BY category, subcategory ORDER BY rev DESC`,
    zpStates: `WITH q AS (${base}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'),'OTHERS') AS state, SUM(ItemQty) AS units, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Zepto' AND State IS NOT NULL GROUP BY state ORDER BY rev DESC`,
    zpStatesPrev: `WITH q AS (${prevBase}) SELECT COALESCE(NULLIF(TRIM(UPPER(State)),'-'),'OTHERS') AS state, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Zepto' AND State IS NOT NULL GROUP BY state`,
    // zpStateTotal removed — derived from zpStates rows in payload
    zpSKUs: `WITH q AS (${base}), names AS (SELECT DISTINCT TRIM(sku_number) AS sku_number, sku_name FROM \`frido-429506.production.zepto_sales_report\`) SELECT q.ChannelSKUCode AS item_id, COALESCE(MAX(n.sku_name), q.ChannelSKUCode) AS item_name, SUM(q.ItemQty) AS units, ROUND(SUM(q.SellingPrice_Inc_GST),0) AS rev, COUNT(DISTINCT q.City) AS cities FROM q LEFT JOIN names n ON q.ChannelSKUCode = n.sku_number WHERE q.Channel='Zepto' AND q.ChannelSKUCode IS NOT NULL GROUP BY item_id ORDER BY rev DESC`,
    zpSKUMatrix: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Zepto' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku ORDER BY rev DESC`,
    zpCities: `WITH q AS (${base}) SELECT City AS city_name, Region AS region, City_Tier AS city_tier, SUM(ItemQty) AS units, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, COUNT(DISTINCT ChannelSKUCode) AS skus FROM q WHERE Channel='Zepto' AND City IS NOT NULL GROUP BY city_name, region, city_tier ORDER BY rev DESC`,
    zpCitiesPrev: `WITH q AS (${prevBase}) SELECT City AS city_name, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Zepto' AND City IS NOT NULL GROUP BY city_name`,
    // zpCityTotal removed — derived from zpCities rows in payload
    // zpCatPrev + zpSubCatPrev removed — derived from zpSKUPrev in payload (confirmed perfect match)
    zpSKUPrev: `WITH q AS (${prevBase}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Zepto' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku`,
    crTotals: `WITH q AS (${base}) SELECT COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT City) AS cities, COUNT(DISTINCT OrderDate) AS days, ${netRevenueSelectFragment()} FROM q WHERE Channel='CRED'`,
    // CRED has only a Return status (confirmed live 2026-10-22, no RTO/CIR/Cancelled at this
    // grain) — same resolved-rate engine as other channels, just the one component.
    crComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT MasterSKU AS sku, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel = 'CRED' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY sku`,
    // Category/SubCategory added (2026-10-22, additive) so cr.subCategories/skuMatrix can be
    // overridden with this resolved engine instead of their own raw cancel/return_rev sums.
    // units added (2026-10-22) for per-component resolved units.
    crDailySKUComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT MasterSKU AS sku, CAST(OrderDate AS STRING) AS order_date, Category AS category, SubCategory AS subcategory, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel = 'CRED' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY sku, order_date, category, subcategory`,
    crDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='CRED' GROUP BY date ORDER BY date`,
    crSKUs: `WITH q AS (${base}) SELECT ChannelSKUCode AS sku, MAX(COALESCE(NULLIF(TRIM(ChannelSKUCode),''), ChannelSKUCode)) AS sku_name, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='CRED' AND ChannelSKUCode IS NOT NULL GROUP BY sku ORDER BY rev DESC LIMIT 30`,
    // Category/SubCategory/SKU grain now also carries the same return-classification fields
    // (cancel_rev/rto_rev/cir_rev/return_rev) as crNetCalc's netRevenueSelectFragment() — CRED
    // had real return data at the whole-range level but not per-category/product/SKU, so the
    // Financial View/Category Revenue Matrix always showed 0% returns despite real returns
    // existing (confirmed: crNetCalc's returnRev is non-zero for real date ranges).
    crCategories: `WITH q AS (${base}) SELECT Category AS category, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rto_rev, ROUND(SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev, ROUND(SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='CRED' GROUP BY category ORDER BY rev DESC`,
    crSubCategories: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rto_rev, ROUND(SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev, ROUND(SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='CRED' GROUP BY category, subcategory ORDER BY rev DESC`,
    crSKUMatrix: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rto_rev, ROUND(SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev, ROUND(SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='CRED' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku ORDER BY rev DESC`,
    crCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='CRED' GROUP BY category`,
    crSubCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, SubCategory AS subcategory, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='CRED' GROUP BY category, subcategory`,
    crStates: `WITH q AS (${base}) SELECT INITCAP(TRIM(State)) AS state, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO','CIR') THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='CRED' AND State IS NOT NULL GROUP BY state ORDER BY rev DESC`,
    crStatesPrev: `WITH q AS (${prevBase}) SELECT INITCAP(TRIM(State)) AS state, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='CRED' AND State IS NOT NULL GROUP BY state`,
    // crStateTotal removed — derived from crStates rows in payload
    // crCityTotal removed — derived from crCities rows in payload
    crRegion: `WITH q AS (${base}), sm AS (SELECT DISTINCT State, Region FROM \`frido-429506.production.pincode_master_cache\` WHERE State IS NOT NULL AND Region IS NOT NULL) SELECT sm.Region AS region, COUNT(DISTINCT q.OrderId) AS orders, ROUND(SUM(q.SellingPrice_Inc_GST),0) AS rev, SUM(q.ItemQty) AS units FROM q JOIN sm ON UPPER(TRIM(q.State)) = UPPER(TRIM(sm.State)) WHERE q.Channel='CRED' GROUP BY region ORDER BY rev DESC`,
    crTier: `WITH q AS (${base}), tm AS (SELECT DISTINCT State, City_Tier, Tier_Label FROM \`frido-429506.production.pincode_master_cache\` WHERE State IS NOT NULL AND City_Tier IS NOT NULL) SELECT tm.City_Tier AS city_tier, tm.Tier_Label AS tier_label, COUNT(DISTINCT q.OrderId) AS orders, ROUND(SUM(q.SellingPrice_Inc_GST),0) AS rev, SUM(q.ItemQty) AS units FROM q JOIN tm ON UPPER(TRIM(q.State)) = UPPER(TRIM(tm.State)) WHERE q.Channel='CRED' GROUP BY city_tier, tier_label ORDER BY city_tier`,
    crStatus: `WITH q AS (${base}) SELECT FulfilmentStatus AS status, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='CRED' AND FulfilmentStatus IS NOT NULL GROUP BY status ORDER BY orders DESC`,
    crCities: `WITH q AS (${base}) SELECT INITCAP(TRIM(City)) AS city, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO','CIR') THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='CRED' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY city ORDER BY rev DESC`,
    crCitiesPrev: `WITH q AS (${prevBase}) SELECT INITCAP(TRIM(City)) AS city, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='CRED' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY city`,
    // ── International (Channel='International') — Amazon International + Shopify International
    // sub-brands, unified under one Channel by the 2026-08 schema change. Modeled on CRED's
    // simple single-Channel query set (no SC/VC-style sub-split) — see PnL "International" tab.
    intlTotals: `WITH q AS (${base}) SELECT COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT Country) AS cities, COUNT(DISTINCT OrderDate) AS days, ${netRevenueSelectFragment()} FROM q WHERE Channel='International'`,
    prevIntl: `WITH q AS (${prevBase}) SELECT SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT Country) AS cities FROM q WHERE Channel='International'`,
    prevIntlNetCalc: `WITH q AS (${prevBase}) SELECT ${netRevenueSelectFragment()} FROM q WHERE Channel='International'`,
    // prevIntlDaily removed — merged into prevDailyByChannel
    intlDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='International' GROUP BY date ORDER BY date`,
    intlCategories: `WITH q AS (${base}) SELECT Category AS category, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='International' GROUP BY category ORDER BY rev DESC`,
    intlSubCategories: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO','CIR') THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='International' GROUP BY category, subcategory ORDER BY rev DESC`,
    intlSKUMatrix: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='International' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku ORDER BY rev DESC`,
    intlCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='International' GROUP BY category`,
    intlSubCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, SubCategory AS subcategory, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='International' GROUP BY category, subcategory`,
    fcTotals: `WITH q AS (${base}) SELECT COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT City) AS cities, COUNT(DISTINCT OrderDate) AS days, ${netRevenueSelectFragment()} FROM q WHERE Channel='Firstcry'`,
    // Firstcry has only a Return status, same as CRED — same resolved-rate engine, one component.
    fcComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT MasterSKU AS sku, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel = 'Firstcry' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY sku`,
    // Category/SubCategory added (2026-10-22, additive) — same reason as crDailySKUComponents.
    // units added (2026-10-22) for per-component resolved units.
    fcDailySKUComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT MasterSKU AS sku, CAST(OrderDate AS STRING) AS order_date, Category AS category, SubCategory AS subcategory, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel = 'Firstcry' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY sku, order_date, category, subcategory`,
    fcDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Firstcry' GROUP BY date ORDER BY date`,
    fcSKUs: `WITH q AS (${base}) SELECT ChannelSKUCode AS sku, MAX(COALESCE(NULLIF(TRIM(ChannelSKUCode),''), ChannelSKUCode)) AS sku_name, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Firstcry' AND ChannelSKUCode IS NOT NULL GROUP BY sku ORDER BY rev DESC LIMIT 30`,
    fcCategories: `WITH q AS (${base}) SELECT Category AS category, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Firstcry' GROUP BY category ORDER BY rev DESC`,
    fcSubCategories: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rto_rev, ROUND(SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev, ROUND(SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='Firstcry' GROUP BY category, subcategory ORDER BY rev DESC`,
    fcSKUMatrix: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Firstcry' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY category, subcategory, sku ORDER BY rev DESC`,
    fcStates: `WITH q AS (${base}) SELECT INITCAP(TRIM(State)) AS state, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO','CIR') THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='Firstcry' AND State IS NOT NULL GROUP BY state ORDER BY rev DESC`,
    fcStatesPrev: `WITH q AS (${prevBase}) SELECT INITCAP(TRIM(State)) AS state, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Firstcry' AND State IS NOT NULL GROUP BY state`,
    // fcStateTotal removed — derived from fcStates rows in payload
    // fcCityTotal removed — derived from fcCities rows in payload
    fcCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Firstcry' GROUP BY category`,
    fcSubCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, SubCategory AS subcategory, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Firstcry' GROUP BY category, subcategory`,
    fcRegion: `WITH q AS (${base}), sm AS (SELECT DISTINCT State, Region FROM \`frido-429506.production.pincode_master_cache\` WHERE State IS NOT NULL AND Region IS NOT NULL) SELECT sm.Region AS region, COUNT(DISTINCT q.OrderId) AS orders, ROUND(SUM(q.SellingPrice_Inc_GST),0) AS rev, SUM(q.ItemQty) AS units FROM q JOIN sm ON UPPER(TRIM(q.State)) = UPPER(TRIM(sm.State)) WHERE q.Channel='Firstcry' GROUP BY region ORDER BY rev DESC`,
    fcTier: `WITH q AS (${base}), tm AS (SELECT DISTINCT State, City_Tier, Tier_Label FROM \`frido-429506.production.pincode_master_cache\` WHERE State IS NOT NULL AND City_Tier IS NOT NULL) SELECT tm.City_Tier AS city_tier, tm.Tier_Label AS tier_label, COUNT(DISTINCT q.OrderId) AS orders, ROUND(SUM(q.SellingPrice_Inc_GST),0) AS rev, SUM(q.ItemQty) AS units FROM q JOIN tm ON UPPER(TRIM(q.State)) = UPPER(TRIM(tm.State)) WHERE q.Channel='Firstcry' GROUP BY city_tier, tier_label ORDER BY city_tier`,
    fcStatus: `WITH q AS (${base}) SELECT FulfilmentStatus AS status, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Firstcry' AND FulfilmentStatus IS NOT NULL GROUP BY status ORDER BY orders DESC`,
    fcCities: `WITH q AS (${base}) SELECT INITCAP(TRIM(City)) AS city, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO','CIR') THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='Firstcry' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY city ORDER BY rev DESC LIMIT 50`,
    fcCitiesPrev: `WITH q AS (${prevBase}) SELECT INITCAP(TRIM(City)) AS city, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Firstcry' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY city`,
    mnTotals: `WITH q AS (${base}) SELECT COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT SubCategory) AS skus, COUNT(DISTINCT City) AS cities, COUNT(DISTINCT OrderDate) AS days, ROUND(SUM(CASE WHEN Order_Status='Return' THEN ABS(SellingPrice_Inc_GST) ELSE 0 END),0) AS return_rev, COUNT(DISTINCT CASE WHEN Order_Status='Return' THEN OrderId END) AS return_orders, ${netRevenueSelectFragment()} FROM q WHERE Channel='Myntra'`,
    mnDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Myntra' GROUP BY date ORDER BY date`,
    mnStatus: `WITH q AS (${base}) SELECT FulfilmentStatus AS status, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Myntra' AND FulfilmentStatus IS NOT NULL GROUP BY status ORDER BY orders DESC`,
    mnCategories: `WITH q AS (${base}) SELECT Category AS category, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Myntra' GROUP BY category ORDER BY rev DESC`,
    mnSubCategories: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, ROUND(SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rto_rev, ROUND(SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev, ROUND(SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='Myntra' AND SubCategory IS NOT NULL GROUP BY category, subcategory ORDER BY rev DESC`,
    // Switched from ChannelSKUCode to MasterSKU (2026-10-22, confirmed bug fix) — ChannelSKUCode
    // has no overlap with MasterSKU, the identity mnDailySKUComponents/mnComponentRateMature (the
    // resolved engine) and every other channel's SKU-level query use. The old ChannelSKUCode key
    // meant mnResolvedBySku[sku] (src/App.jsx) and the PnL skuMatrix override always missed, so
    // EVERY Myntra SKU row showed a flat 0% Cancellation/RTO/CIR/Returns regardless of actual
    // returns — a total blackout, not a numeric drift, versus the correctly-resolved ~19% aggregate
    // one level up at Category/SubCategory. Total revenue confirmed unchanged (₹2.17Cr either way).
    mnSKUMatrix: `WITH q AS (${base}) SELECT Category AS category, SubCategory AS subcategory, MasterSKU AS sku, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel='Myntra' AND MasterSKU IS NOT NULL GROUP BY category, subcategory, sku ORDER BY rev DESC`,
    mnSKUs: `WITH q AS (${base}) SELECT ChannelSKUCode AS sku, Category AS category, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM q WHERE Channel='Myntra' AND ChannelSKUCode IS NOT NULL GROUP BY sku, category ORDER BY rev DESC LIMIT 30`,
    mnStates: `WITH q AS (${base}) SELECT INITCAP(TRIM(State)) AS state, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO','CIR') THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='Myntra' AND State IS NOT NULL GROUP BY state ORDER BY rev DESC`,
    // Day-wise, State/City-wise component revenue + rolling-window rate, same resolved-rate engine
    // as other channels' geography fixes above.
    // RTO/CIR dropped (confirmed 2026-10-22: Myntra has neither status at all), Cancelled added —
    // see CHANNEL_COMPONENTS.myntraGeo's comment for the full correction.
    mnStateComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT INITCAP(TRIM(State)) AS state, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel='Myntra' AND State IS NOT NULL GROUP BY state`,
    mnDailyStateComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT INITCAP(TRIM(State)) AS state, CAST(OrderDate AS STRING) AS order_date, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel='Myntra' AND State IS NOT NULL GROUP BY state, order_date`,
    mnCityComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT City AS city, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel='Myntra' AND City IS NOT NULL GROUP BY city`,
    mnDailyCityComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT City AS city, CAST(OrderDate AS STRING) AS order_date, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel='Myntra' AND City IS NOT NULL GROUP BY city, order_date`,
    mnStatesPrev: `WITH q AS (${prevBase}) SELECT INITCAP(TRIM(State)) AS state, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Myntra' AND State IS NOT NULL GROUP BY state`,
    // mnStateTotal removed — derived from mnStates rows in payload
    // mnCityTotal removed — derived from mnCities rows in payload
    mnCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Myntra' GROUP BY category`,
    mnSubCatPrev: `WITH q AS (${prevBase}) SELECT Category AS category, SubCategory AS subcategory, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Myntra' AND SubCategory IS NOT NULL GROUP BY category, subcategory`,
    mnCities: `WITH q AS (${base}) SELECT City AS city, Region AS region, City_Tier AS city_tier, COUNT(DISTINCT OrderId) AS orders, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev, ROUND(SUM(CASE WHEN Order_Status IN ('Return','RTO','CIR') THEN SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev FROM q WHERE Channel='Myntra' AND City IS NOT NULL GROUP BY city, region, city_tier ORDER BY rev DESC`,
    mnCitiesPrev: `WITH q AS (${prevBase}) SELECT City AS city, ROUND(SUM(SellingPrice_Inc_GST),0) AS rev FROM q WHERE Channel='Myntra' AND City IS NOT NULL GROUP BY city`,
    // prevMn + prevMnNetCalc merged — saves 1 prevBase scan
    prevMn: `WITH q AS (${prevBase}) SELECT SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, ${netRevenueSelectFragment()} FROM q WHERE Channel='Myntra'`,
    // prevMnDaily removed — merged into prevDailyByChannel
    masterSkuList: `SELECT DISTINCT TRIM(Product_Code) AS sku FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\` WHERE TRIM(Product_Code) != '' ORDER BY sku`,
    // gross_units (Sales-only ItemQty) added alongside units (Sales − Credit Note, i.e. net units)
    // so the Offline Sales/P&L tabs can show "Sold Units" (gross) and "Net Units" side by side, the
    // same way Gross Revenue and Net Revenue are already shown — Offline only (no Cancel/RTO status
    // exists in its Order_Status vocabulary, confirmed live: only 'Sales' and 'Credit Note').
    offlineTotals: `WITH q AS (${baseWithCN}) SELECT SubChannel, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev_sales, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev_sales, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Exc_GST ELSE 0 END) AS cn_exc_rev, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty ELSE 0 END) AS gross_units, COUNT(DISTINCT CASE WHEN Order_Status='Credit Note' THEN OrderId END) AS cn_orders, SUM(CASE WHEN Order_Status='Credit Note' THEN ItemQty ELSE 0 END) AS cn_units FROM q WHERE Channel='offline_sales' GROUP BY SubChannel`,
    prevOffline: `WITH q AS (${prevBaseWithCN}) SELECT SubChannel, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev_sales, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev_sales, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Exc_GST ELSE 0 END) AS cn_exc_rev, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty ELSE 0 END) AS gross_units, COUNT(DISTINCT CASE WHEN Order_Status='Credit Note' THEN OrderId END) AS cn_orders, SUM(CASE WHEN Order_Status='Credit Note' THEN ItemQty ELSE 0 END) AS cn_units FROM q WHERE Channel='offline_sales' GROUP BY SubChannel`,
    // Previous-period Category/Sub-category/Super Category breakdown — lets the Offline Sales P&L
    // tab's "vs previous period" KPI comparison stay correct when a Category/Sub-category/Super
    // Category filter is active (same grain as offlineSubCategory, just on prevBaseWithCN). Cheap:
    // same row-count order of magnitude as offlineSubCategory (SubChannel × Category × SubCategory),
    // not a per-day multiplication like the daily trend chart would need.
    prevOfflineSubCategory: `WITH q AS (${prevBaseWithCN}) SELECT SubChannel, Category, SubCategory, COALESCE(NULLIF(TRIM(Category_Finance), ''), 'Others') AS category_finance, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Exc_GST ELSE 0 END) AS cn_exc_rev FROM q WHERE Channel='offline_sales' GROUP BY SubChannel, Category, SubCategory, category_finance`,
    prevOfflineDaily: `WITH q AS (${prevBaseWithCN}) SELECT CAST(OrderDate AS STRING) AS date, SubChannel, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev FROM q WHERE Channel='offline_sales' GROUP BY date, SubChannel ORDER BY date`,
    offlineDaily: `WITH q AS (${baseWithCN}) SELECT CAST(OrderDate AS STRING) AS date, SubChannel, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Exc_GST ELSE 0 END) AS cn_exc_rev FROM q WHERE Channel='offline_sales' GROUP BY date, SubChannel ORDER BY date`,
    // Category/Sub-category/Super Category grain of the same daily trend, kept as a SEPARATE query
    // (not added to offlineDaily above) — offlineDaily lives in the 'fast' phase (first paint for
    // every tab), and adding Category×SubCategory grain there would multiply its row count ~200x
    // for every single page load, including Overview/Sales, which never touch this filter. This
    // query instead lives only in pnl_detail/sales_detail (phases the Offline P&L tab already pays
    // the cost of loading heavier category-level data in), so only Offline P&L's own payload gets
    // heavier, not every tab's.
    offlineDailyCat: `WITH q AS (${baseWithCN}) SELECT CAST(OrderDate AS STRING) AS date, SubChannel, Category, SubCategory, COALESCE(NULLIF(TRIM(Category_Finance), ''), 'Others') AS category_finance, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Exc_GST ELSE 0 END) AS cn_exc_rev FROM q WHERE Channel='offline_sales' GROUP BY date, SubChannel, Category, SubCategory, category_finance ORDER BY date`,
    offlineSubChannel: `WITH q AS (${baseWithCN}) SELECT SubChannel, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty ELSE 0 END) AS gross_units, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev FROM q WHERE Channel='offline_sales' GROUP BY SubChannel ORDER BY rev DESC`,
    offlineCategory: `WITH q AS (${baseWithCN}) SELECT SubChannel, Category, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty ELSE 0 END) AS gross_units, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev FROM q WHERE Channel='offline_sales' GROUP BY SubChannel, Category ORDER BY rev DESC`,
    offlineSubCategory: `WITH q AS (${baseWithCN}) SELECT SubChannel, Category, SubCategory, COALESCE(NULLIF(TRIM(Category_Finance), ''), 'Others') AS category_finance, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty ELSE 0 END) AS gross_units, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Exc_GST ELSE 0 END) AS cn_exc_rev FROM q WHERE Channel='offline_sales' GROUP BY SubChannel, Category, SubCategory, category_finance ORDER BY rev DESC`,
    // weight_gms: GROSS outward weight for this SKU (Sales qty only, Credit Note/return weight is
    // NOT subtracted — confirmed 2027-01-02: the outbound transport leg is already spent once a
    // unit ships, so a later return doesn't refund that cost; netting it out understated transport)
    // × the item master's per-unit Weight_gms — feeds the ₹20/kg transport component of offline
    // S&D. unit_weight_gms: the SKU's own per-unit weight alone (ANY_VALUE — constant per
    // SKU since it comes from the item master join, same value on every row for this SKU), used to
    // look up the weight-slab fulfilment rate PER UNIT SOLD (confirmed 2026-08-20: the rate card's
    // fulfilment figure — VAS + storage + box-in — is a cost to store/handle/box ONE unit at that
    // weight, so it must be looked up per-unit and multiplied by units, not once for the SKU's
    // aggregate total weight).
    // Rows with no MasterSKU mapped (blank/null — a real data-quality gap in offline's source,
    // confirmed 2026-08-20) used to be dropped entirely (AND MasterSKU IS NOT NULL), which silently
    // excluded their revenue from every SubCategory's visible SKU rows while offlineCategory/
    // offlineSubCategory (which have no such filter) still counted it in the Category/SubCategory
    // total — a real Financial View mismatch where 'Others' showed ~34x more Category total than
    // its single visible SKU row summed to. Folded into a synthetic '(No SKU)' placeholder row per
    // SubChannel/Category/SubCategory instead, so the subtotal always ties to its visible children;
    // this bucket naturally has no item-master weight/COGS match, so it'll show '—' for
    // SnD%/COGS%/CM1% like any other uncosted row, same as a real unmatched SKU would.
    // LIMIT raised from 600 to 5000 (2026-08-20): 600 was silently truncating long-tail low-revenue
    // SKU rows out of the result entirely (ORDER BY rev DESC LIMIT N drops whatever ranks below N)
    // — confirmed live, several real B2B SubCategories (Orthotics Sports Elbow Brace, Toe
    // Separator, etc., each only a few thousand rupees of revenue) had rows ranking just past 600
    // across the ~1300+ combos in a single month, so their SKUs were completely absent from
    // offSkuData/offSndBySku — not merely uncosted, but invisible — showing SnD%/CM1% as "—" even
    // though the SubCategory-level rev/COGS% (from the separate, uncapped offlineCategory/
    // offlineSubCategory queries) displayed fine. 5000 comfortably covers a full-FY range (~2700
    // combos for Apr-Aug alone) with room to grow; a true runaway-query backstop, not a working cap.
    offlineSKU: `WITH q AS (${baseWithCN}) SELECT SubChannel, Category, SubCategory, COALESCE(NULLIF(TRIM(MasterSKU), ''), '(No SKU)') AS sku, ANY_VALUE(COALESCE(NULLIF(TRIM(Category_Finance), ''), 'Others')) AS category_finance, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty ELSE 0 END) AS gross_units, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty * Weight_gms ELSE 0 END) AS weight_gms, ANY_VALUE(Weight_gms) AS unit_weight_gms FROM q WHERE Channel='offline_sales' GROUP BY SubChannel, Category, SubCategory, sku ORDER BY rev DESC LIMIT 5000`,
    // "Party-wise" breakdown — who the stock actually went to (distributor/stockist/company name),
    // using CustomerId, which for Offline Sales rows holds the real party name (e.g. "Nitin
    // Distributor SuperStockist", "Corona Remedies Limited") — confirmed live, 100% populated
    // across every offline SubChannel, no blanks. Not a real "customer" in the D2C sense; this
    // field is only meaningfully a party/stockist name for Channel='offline_sales'.
    offlineParty: `WITH q AS (${baseWithCN}) SELECT SubChannel, COALESCE(NULLIF(TRIM(CustomerId), ''), '(Unknown)') AS party, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty ELSE 0 END) AS gross_units, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev FROM q WHERE Channel='offline_sales' GROUP BY SubChannel, party ORDER BY rev DESC LIMIT 5000`,
    // party x SKU breakdown — lets the frontend compute real COGS/SnD/GM/CM1 per party (same
    // month-aware cogsMonthlyMap + offSndBySku client-side model buildFinancialRows already uses),
    // without duplicating that costing logic in SQL. LIMIT generous (parties × SKUs stays well
    // under this for any one date range in practice).
    offlinePartySku: `WITH q AS (${baseWithCN}) SELECT SubChannel, COALESCE(NULLIF(TRIM(CustomerId), ''), '(Unknown)') AS party, COALESCE(NULLIF(TRIM(MasterSKU), ''), '(No SKU)') AS sku, ANY_VALUE(Category) AS category, ANY_VALUE(SubCategory) AS sub_category, ANY_VALUE(COALESCE(NULLIF(TRIM(Category_Finance), ''), 'Others')) AS category_finance, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty WHEN Order_Status='Credit Note' THEN -ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty ELSE 0 END) AS gross_units, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Exc_GST ELSE 0 END) AS cn_exc_rev FROM q WHERE Channel='offline_sales' GROUP BY SubChannel, party, sku ORDER BY rev DESC LIMIT 20000`,
    // Invoice/order-level detail for Offline Sales (one row per OrderId × SKU line, no further
    // aggregation) — for the "Biggest fixes" popup's invoice-level export only (manager's ask:
    // drill from a product's period-aggregate CM1%/S&D%/COGS% down to the individual orders behind
    // it). Loaded lazily (its own query, not in any staged-loading phase) only when that export is
    // clicked, since this is row-per-order rather than row-per-product and can run much larger.
    offlineInvoiceLines: `WITH q AS (${baseWithCN}) SELECT OrderId AS order_id, CAST(OrderDate AS STRING) AS date, SubChannel, COALESCE(NULLIF(TRIM(CustomerId), ''), '(Unknown)') AS party, COALESCE(NULLIF(TRIM(MasterSKU), ''), '(No SKU)') AS sku, ANY_VALUE(Category) AS category, ANY_VALUE(SubCategory) AS sub_category, SUM(CASE WHEN Order_Status='Sales' THEN ItemQty ELSE 0 END) AS units, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Exc_GST ELSE 0 END) AS exc_rev, SUM(CASE WHEN Order_Status='Credit Note' THEN SellingPrice_Inc_GST ELSE 0 END) AS cn_rev FROM q WHERE Channel='offline_sales' GROUP BY order_id, date, SubChannel, party, sku ORDER BY date, order_id LIMIT 50000`,
    offlineState: `WITH q AS (${base}) SELECT SubChannel, UPPER(TRIM(State)) AS state, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev, COUNT(DISTINCT City) AS cities FROM q WHERE Channel='offline_sales' AND State IS NOT NULL AND TRIM(State) != '' AND Order_Status='Sales' GROUP BY SubChannel, UPPER(TRIM(State)) ORDER BY rev DESC`,
    offlineCity: `WITH q AS (${base}) SELECT SubChannel, INITCAP(TRIM(City)) AS city, INITCAP(TRIM(State)) AS state, MAX(Region) AS region, COUNT(DISTINCT CASE WHEN Order_Status='Sales' THEN OrderId END) AS orders, SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END) AS rev FROM q WHERE Channel='offline_sales' AND City IS NOT NULL AND TRIM(City) != '' AND Order_Status='Sales' GROUP BY SubChannel, INITCAP(TRIM(City)), INITCAP(TRIM(State)) ORDER BY rev DESC`,
    offCatPrev: `WITH q AS (${prevBase}) SELECT SubChannel, Category AS category, ROUND(SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rev FROM q WHERE Channel='offline_sales' GROUP BY SubChannel, category`,
    offSubCatPrev: `WITH q AS (${prevBase}) SELECT SubChannel, Category AS category, SubCategory AS subcategory, ROUND(SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rev FROM q WHERE Channel='offline_sales' GROUP BY SubChannel, category, subcategory`,
    offStatesPrev: `WITH q AS (${prevBase}) SELECT SubChannel, UPPER(TRIM(State)) AS state, ROUND(SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rev FROM q WHERE Channel='offline_sales' AND State IS NOT NULL AND TRIM(State) != '' GROUP BY SubChannel, state`,
    offCitiesPrev: `WITH q AS (${prevBase}) SELECT SubChannel, INITCAP(TRIM(City)) AS city, ROUND(SUM(CASE WHEN Order_Status='Sales' THEN SellingPrice_Inc_GST ELSE 0 END),0) AS rev FROM q WHERE Channel='offline_sales' AND City IS NOT NULL AND TRIM(City) != '' AND Order_Status='Sales' GROUP BY SubChannel, city`,
    // offStateTotal removed — derived from offlineState rows in payload
    // offCityTotal removed — derived from offlineCity rows in payload
    // Region/City_Tier columns are unpopulated for Stockist (and former MT GT) distributor records, so derive
    // from State via pincode_city_master (same pattern as CRED/Firstcry's crRegion/crTier) instead
    // of relying on the raw Region/City_Tier columns which only exist for Shopify B2B rows.
    offlineRegion: `WITH q AS (${baseWithCN}), sm AS (SELECT DISTINCT State, Region FROM \`frido-429506.production.pincode_master_cache\` WHERE State IS NOT NULL AND Region IS NOT NULL) SELECT q.SubChannel, sm.Region AS region, COUNT(DISTINCT CASE WHEN q.Order_Status='Sales' THEN q.OrderId END) AS orders, SUM(CASE WHEN q.Order_Status='Sales' THEN q.SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN q.Order_Status='Sales' THEN q.ItemQty WHEN q.Order_Status='Credit Note' THEN -q.ItemQty ELSE 0 END) AS units FROM q JOIN sm ON UPPER(TRIM(q.State)) = UPPER(TRIM(sm.State)) WHERE q.Channel='offline_sales' AND q.Order_Status IN ('Sales','Credit Note') GROUP BY q.SubChannel, region ORDER BY rev DESC`,
    offlineTier: `WITH q AS (${baseWithCN}), tm AS (SELECT DISTINCT State, City_Tier, Tier_Label FROM \`frido-429506.production.pincode_master_cache\` WHERE State IS NOT NULL AND City_Tier IS NOT NULL) SELECT q.SubChannel, tm.City_Tier AS city_tier, tm.Tier_Label AS tier_label, COUNT(DISTINCT CASE WHEN q.Order_Status='Sales' THEN q.OrderId END) AS orders, SUM(CASE WHEN q.Order_Status='Sales' THEN q.SellingPrice_Inc_GST ELSE 0 END) AS rev, SUM(CASE WHEN q.Order_Status='Sales' THEN q.ItemQty WHEN q.Order_Status='Credit Note' THEN -q.ItemQty ELSE 0 END) AS units FROM q JOIN tm ON UPPER(TRIM(q.State)) = UPPER(TRIM(tm.State)) WHERE q.Channel='offline_sales' AND q.Order_Status IN ('Sales','Credit Note') GROUP BY q.SubChannel, city_tier, tier_label ORDER BY city_tier`,
    adsTotals: `SELECT platform, ROUND(SUM(spend),0) AS spend, ROUND(SUM(revenue),0) AS revenue, ROUND(SUM(impressions),0) AS impressions, ROUND(SUM(clicks),0) AS clicks, ROUND(SUM(orders),0) AS orders, ROUND(SAFE_DIVIDE(SUM(clicks),SUM(impressions))*100,2) AS ctr, ROUND(SAFE_DIVIDE(SUM(spend),SUM(clicks)),2) AS cpc, ROUND(SAFE_DIVIDE(SUM(revenue),SUM(spend)),2) AS roas FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN '${start}' AND '${end}' GROUP BY platform ORDER BY spend DESC`,
    adsDaily: `SELECT CAST(report_date AS STRING) AS date, platform, ROUND(SUM(spend),0) AS spend, ROUND(SUM(revenue),0) AS revenue, ROUND(SUM(impressions),0) AS impressions, ROUND(SUM(clicks),0) AS clicks FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN '${start}' AND '${end}' GROUP BY date, platform ORDER BY date`,
    adsByAdType: `SELECT platform, ad_type, ROUND(SUM(spend),0) AS spend, ROUND(SUM(revenue),0) AS revenue, ROUND(SUM(impressions),0) AS impressions, ROUND(SUM(clicks),0) AS clicks, ROUND(SUM(orders),0) AS orders, ROUND(SAFE_DIVIDE(SUM(clicks),SUM(impressions))*100,2) AS ctr, ROUND(SAFE_DIVIDE(SUM(spend),SUM(clicks)),2) AS cpc, ROUND(SAFE_DIVIDE(SUM(revenue),SUM(spend)),2) AS roas FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN '${start}' AND '${end}' GROUP BY platform, ad_type ORDER BY platform, spend DESC`,
    adsCampaigns: adsCampaignsSQL(start, end, ps, pe),
    adsByCategory: withAdsSplit(`SELECT platform, category, ROUND(SUM(spend),0) AS spend, ROUND(SUM(revenue),0) AS revenue, ROUND(SUM(impressions),0) AS impressions, ROUND(SUM(clicks),0) AS clicks, ROUND(SUM(orders),0) AS orders, ROUND(SAFE_DIVIDE(SUM(revenue),SUM(spend)),2) AS roas FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN '${start}' AND '${end}' AND category IS NOT NULL AND TRIM(category) != '' GROUP BY platform, category ORDER BY spend DESC`, start, end),
    adsBySku: withAdsSplit(`SELECT platform, category, product_name, ROUND(SUM(spend),0) AS spend, ROUND(SUM(revenue),0) AS revenue, ROUND(SUM(impressions),0) AS impressions, ROUND(SUM(clicks),0) AS clicks, ROUND(SUM(orders),0) AS orders, ROUND(SAFE_DIVIDE(SUM(revenue),SUM(spend)),2) AS roas FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN '${start}' AND '${end}' AND product_name IS NOT NULL AND TRIM(product_name) != '' GROUP BY platform, category, product_name ORDER BY spend DESC LIMIT 200`, start, end),
    // Ad platform rows have no SKU — only a free-text product_name/campaign-target string — so
    // this can't join the canonical SKU-keyed item_master CTE like the other 4 migrated queries;
    // fuzzy STRPOS substring matching against Category/SubCategory text is unavoidable here. The
    // real bug this `im` CTE had: it included a genuine blank-SubCategory item-master row
    // (Sub_category = '', under Category = 'Orthotics'), and BigQuery's STRPOS(any_string, '') is
    // always > 0 (empty string is trivially "found" at position 1) — so every single ad row
    // spuriously matched this blank row IN ADDITION to its real match, in every one of the three
    // fuzzy-join CTEs below (product_join_raw/category_join_raw/all_attributed's `JOIN im ON
    // TRUE`). Confirmed via direct BQ query this doesn't distort any REAL product's attributed
    // spend value (the blank row's own subcat_rev is always 0, since no sales rows actually carry
    // a blank SubCategory) — but it does add a spurious extra 'Category: Orthotics, SubCategory:
    // blank' row to every result set, and burns a real bug waiting to happen if that blank-
    // SubCategory item-master row ever gets real sales attributed to it. Filtering it out here
    // (Sub_category != '') plus the Sparepart->Others fold (for consistency with the canonical
    // item_master CTE used by the 4 sibling queries) closes both gaps.
    // Dec 2026: built by adsCategoryBreakdownSQL (api/_adsSplit.js) on the shared day-grain
    // attribution (ads_attr) — product rows by EXACT item-master sub-category (substring matching
    // used to move e.g. Posture Corrector Pro spend to Posture Corrector), category-targeted spend
    // spread over the category's products by daily sales share — so it equals adsDailyByCategory
    // summed over the range (the cached Ads path). Unattributed ('all') spread is unchanged.
    adsCategoryBreakdown: adsCategoryBreakdownSQL(start, end),
    adsZeroOrder: `SELECT * FROM (SELECT platform, COALESCE(NULLIF(TRIM(product_name),''), NULLIF(TRIM(campaign_name),''), 'Unknown') AS product, campaign_name, ROUND(SUM(spend),0) AS spend, ROUND(SUM(orders),0) AS orders, ROUND(SUM(clicks),0) AS clicks, ROUND(SUM(impressions),0) AS impressions, ROUND(SAFE_DIVIDE(SUM(clicks),SUM(impressions))*100,2) AS ctr, ROUND(SAFE_DIVIDE(SUM(spend),SUM(clicks)),2) AS cpc FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN '${start}' AND '${end}' AND platform IN ('Google','Flipkart') GROUP BY platform, product, campaign_name) WHERE spend > 0 ORDER BY platform, spend DESC LIMIT 500`,
    // Flipkart is excluded here and queried separately via salesCategoryOrdersFk using the
    // fkStart/fkEnd-shifted window — Flipkart data lags the other channels, so on a range that
    // runs past Flipkart's latest ingested date, querying it with the same start/end as everyone
    // else silently undercounts its revenue (this was the source of the By Category/By Product
    // revenue total falling short of the KPI card's Net Revenue, which already accounts for the lag).
    // Category/SubCategory resolution mirrors api/_bq.js's canonical `item_master` CTE EXACTLY
    // (same SKU-key normalization, same Sparepart->Others fold) — joined by MasterSKU, not by
    // fuzzy-matching the fact table's own (dbt-side, sometimes-wrong) Category/SubCategory text
    // columns like this query used to. A SubCategory name that legitimately exists under two
    // different Categories (e.g. "Sparepart" under both "Mobility" and a separate Sparepart
    // category) previously produced two different, disagreeing rows here depending on which
    // Category happened to co-occur in the same GROUP BY bucket — this can no longer happen since
    // every row now resolves to the exact same single source of truth every other tab already uses.
    // return_units excludes Exchange (confirmed 2026-10-19) — must match shSKU's own return_units
    // CASE WHEN exactly, since this feeds shSubCatData.returnUnits (PnLPage.jsx), which is used
    // to compute the PnL Financial View's exported "Net Units" for Category/Product-level rows.
    // An exchanged unit is still with the customer (not actually returned to inventory — see
    // pnlUtils.js's netRevenueOf header comment: "Exchange is NOT deducted... the customer keeps
    // a product either way"), so COGS should still price it. Previously this query counted
    // Exchange as a return while shSKU (the per-SKU query backing COGS itself) did not — the two
    // disagreed by exactly this product's Exchange unit count, understating the exported Net
    // Units figure and making a manual COGS ÷ Net Units recompute come out higher than the real
    // per-unit rate (COGS itself, built from shSKU's SKU-level netUnits, was always correct).
    salesCategoryOrders: `WITH item_master AS (SELECT REGEXP_REPLACE(UPPER(TRIM(Product_Code)), r'[^A-Z0-9-]', '') AS sku_key, CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(Category_Name) END AS Category_Name, CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(Sub_category) END AS Sub_category FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\` WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != '' GROUP BY sku_key) SELECT s.Channel AS platform, s.SubChannel AS sub_channel, COALESCE(im.Category_Name, 'Others') AS category, im.Sub_category AS sub_category, COUNT(DISTINCT s.OrderId) AS orders, SUM(s.ItemQty) AS units, SUM(CASE WHEN s.Order_Status IN ('Cancelled','RTO','Return','CIR') THEN s.ItemQty ELSE 0 END) AS return_units, ROUND(SUM(s.SellingPrice_Exc_GST),0) AS revenue, ROUND(SUM(s.SellingPrice_Inc_GST),0) AS gross_revenue, ROUND(SUM(CASE WHEN s.Order_Status = 'Cancelled' THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN s.Order_Status = 'Cancelled' AND s.payment_type = 'COD' THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS cod_cancel_rev, ROUND(SUM(CASE WHEN s.Order_Status IN ('RTO','Return') THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev, ROUND(SUM(CASE WHEN s.Order_Status = 'CIR' THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev, ROUND(SUM(CASE WHEN s.Order_Status = 'Exchange' THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS exch_rev FROM \`frido-429506.production.fact_all_platform_sales_report\` s LEFT JOIN item_master im ON REGEXP_REPLACE(UPPER(TRIM(s.masterskucode)), r'[^A-Z0-9-]', '') = im.sku_key WHERE s.OrderDate BETWEEN '${start}' AND '${end}' AND s.Channel IN ('Amazon','Shopify','Zepto','Instamart','Myntra','Blinkit') AND s.Country = 'India' AND NOT (s.OrderId LIKE '%_EX%') GROUP BY platform, sub_channel, category, sub_category ORDER BY platform, orders DESC`,
    // Same canonical item_master join as salesCategoryOrders above (SKU-keyed, Sparepart->Others
    // fold) instead of an independently-derived text-match join.
    salesCategoryOrdersFk: `WITH item_master AS (SELECT REGEXP_REPLACE(UPPER(TRIM(Product_Code)), r'[^A-Z0-9-]', '') AS sku_key, CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(Category_Name) END AS Category_Name, CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(Sub_category) END AS Sub_category FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\` WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != '' GROUP BY sku_key) SELECT s.Channel AS platform, COALESCE(im.Category_Name, 'Others') AS category, im.Sub_category AS sub_category, COUNT(DISTINCT s.OrderId) AS orders, SUM(s.ItemQty) AS units, ROUND(SUM(s.SellingPrice_Exc_GST),0) AS revenue, ROUND(SUM(s.SellingPrice_Inc_GST),0) AS gross_revenue, ROUND(SUM(CASE WHEN s.Order_Status = 'Cancelled' THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS cancel_rev, ROUND(SUM(CASE WHEN s.Order_Status IN ('RTO','Return') THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS return_rev, ROUND(SUM(CASE WHEN s.Order_Status = 'CIR' THEN s.SellingPrice_Inc_GST ELSE 0 END),0) AS cir_rev FROM \`frido-429506.production.fact_all_platform_sales_report\` s LEFT JOIN item_master im ON REGEXP_REPLACE(UPPER(TRIM(s.masterskucode)), r'[^A-Z0-9-]', '') = im.sku_key WHERE s.OrderDate BETWEEN '${fkStart}' AND '${fkEnd}' AND s.Channel = 'Flipkart' AND s.Country = 'India' GROUP BY platform, category, sub_category ORDER BY orders DESC`,
    channelDailyExcRev: `SELECT Channel, CAST(OrderDate AS STRING) AS date, ROUND(SUM(SellingPrice_Exc_GST),0) AS exc_rev FROM \`frido-429506.production.fact_all_platform_sales_report\` WHERE OrderDate BETWEEN '${start}' AND '${end}' AND Channel IN ('Amazon','Flipkart','Zepto','Instamart','Myntra','Blinkit') AND Country = 'India' GROUP BY Channel, date ORDER BY Channel, date`,
    // Powers the Ads trend chart's category/sub-category slicer — daily ad spend split by
    // category+sub-category (product_name doubles as sub-category here, same as elsewhere in
    // this file). No item-master join needed since fact_all_platform_ads_report already carries
    // category/product_name directly.
    // Category here is validated against the item master, same base every category/sub-category
    // field in the Ads tab is measured against — anything not in Category_Name (including the
    // literal 'all' from ad targeting metadata, i.e. target_type='all' spend not tied to a
    // specific category/product) folds into 'Others' instead of leaking a raw, unmapped label
    // into the slicer where it can never join to real sales revenue.
    // impressions/clicks/orders added alongside spend (2026-09) so the Category/Sub-category
    // slicer can drive every KPI card, not just Spend/Revenue/ROAS — same columns adsByCategory
    // already sums from this table, just also broken out by date + sub_category here.
    adsDailyByCategory: adsDailyByCategorySQL(start, end),
    // Daily sales revenue by category/sub-category, mirroring salesCategoryOrders' item-master
    // join so category names line up with the ads side above and with the By Category table.
    // Canonical item_master join (SKU-keyed, Sparepart->Others fold) — previously this trusted
    // the fact table's own (dbt-side, sometimes-wrong) Category/SubCategory columns directly,
    // validated only against a Category-only whitelist with no SubCategory resolution at all.
    salesDailyByCategory: `WITH item_master AS (SELECT REGEXP_REPLACE(UPPER(TRIM(Product_Code)), r'[^A-Z0-9-]', '') AS sku_key, CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(Category_Name) END AS Category_Name, CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(Sub_category) END AS Sub_category FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\` WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != '' GROUP BY sku_key) SELECT CAST(s.OrderDate AS STRING) AS date, s.Channel AS platform, COALESCE(im.Category_Name, 'Others') AS category, im.Sub_category AS sub_category, ROUND(SUM(s.SellingPrice_Exc_GST),0) AS revenue FROM \`frido-429506.production.fact_all_platform_sales_report\` s LEFT JOIN item_master im ON REGEXP_REPLACE(UPPER(TRIM(s.masterskucode)), r'[^A-Z0-9-]', '') = im.sku_key WHERE s.OrderDate BETWEEN '${start}' AND '${end}' AND s.Channel IN ('Amazon','Flipkart','Shopify','Zepto','Instamart','Myntra','Blinkit') AND s.Country = 'India' AND NOT (s.Channel = 'Shopify' AND s.OrderId LIKE '%_EX%') GROUP BY date, platform, category, sub_category`,
    prevAdsTotals: `SELECT platform, ROUND(SUM(spend),0) AS spend, ROUND(SUM(revenue),0) AS revenue, ROUND(SUM(impressions),0) AS impressions, ROUND(SUM(clicks),0) AS clicks FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN '${ps}' AND '${pe}' GROUP BY platform`,
    // Ads CAC's new customers (D4, Suraj 27 Oct): the Customer tab's definition (api/customer.js Q1) —
    // sales report, Shopify, first order date per CustomerId, _EX orders excluded. n_custs = customers
    // ordering in range, repeat_custs = those whose first order is before it; new = n − repeat.
    shopifyNewCusts: `WITH first_dates AS (SELECT CustomerId, MIN(DATE(OrderDate)) AS first_date FROM \`frido-429506.production.fact_all_platform_sales_report\` WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX') GROUP BY CustomerId), in_range AS (SELECT DISTINCT CustomerId FROM \`frido-429506.production.fact_all_platform_sales_report\` WHERE Channel = 'Shopify' AND DATE(OrderDate) BETWEEN '${start}' AND '${end}' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')) SELECT COUNT(*) AS n_custs, COUNTIF(f.first_date < DATE('${start}')) AS repeat_custs FROM in_range ir JOIN first_dates f USING (CustomerId)`,
    // Same (sku, order_status, weight_slab) cost-line grain as shSkuCosts — EBO's SnD is the
    // identical D2C weight-slab-courier formula (confirmed 2026-08-20: ~70% of EBO orders are
    // punched online and shipped courier-direct from the warehouse, indistinguishable from a
    // normal D2C order in this data — no column marks the other ~30% that are fulfilled directly
    // from the physical store instead), just scaled down 15% in PnLPage.jsx to approximate the
    // in-store-fulfilled share's lower logistics cost (lighter/low-volumetric SKUs like footwear
    // and pillows are what typically leave a store directly; heavier SKUs are the ones that get
    // warehouse-dispatched regardless) — an explicit approximation, not a per-order split, since
    // no field distinguishes the two fulfillment paths.
    eboTotals: `WITH q AS (${base}) SELECT SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS qty, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(SellingPrice_Exc_GST * CASE WHEN Order_Status='RTO' THEN 1 ELSE 0 END) AS rto_exc_rev, COUNT(DISTINCT CASE WHEN Order_Status='RTO' THEN OrderId END) AS rto_orders, SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(SellingPrice_Exc_GST * CASE WHEN Order_Status='Return' THEN 1 ELSE 0 END) AS return_exc_rev, COUNT(DISTINCT CASE WHEN Order_Status='Return' THEN OrderId END) AS return_orders, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(SellingPrice_Exc_GST * CASE WHEN Order_Status='CIR' THEN 1 ELSE 0 END) AS cir_exc_rev, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir_orders, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch_orders FROM q WHERE Channel='Retail'`,
    eboNetCalc: `WITH q AS (${base}) SELECT SUM(SellingPrice_Inc_GST) AS gross, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch_orders FROM q WHERE Channel='Retail'`,
    prevEboNetCalc: `WITH q AS (${prevBase}) SELECT SUM(SellingPrice_Inc_GST) AS gross, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch_orders FROM q WHERE Channel='Retail'`,
    eboDaily: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units FROM q WHERE Channel='Retail' GROUP BY date ORDER BY date`,
    // prevEboDaily removed — merged into prevDailyByChannel
    prevEbo: `WITH q AS (${prevBase}) SELECT SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return') THEN OrderId END) AS rto_orders, COUNT(DISTINCT CASE WHEN Order_Status = 'CIR' THEN OrderId END) AS cir_orders, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exchange_orders FROM q WHERE Channel='Retail'`,
    eboCategory: `WITH q AS (${base}) SELECT Category, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_units, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancelled, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return') THEN OrderId END) AS rto, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status IN ('RTO','Return') THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev FROM q WHERE Channel='Retail' GROUP BY Category ORDER BY rev DESC`,
    eboCategoryPrev: `WITH q AS (${prevBase}) SELECT Category, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel='Retail' GROUP BY Category`,
    // return_units added 2026-10-19 (previously absent entirely, so netRevenueOf() silently fell
    // back to netUnits = gross units for every EBO Category/Product row — no returns ever priced
    // out of COGS at this grain, even though eboSKU, one level down, did have a real returnUnits).
    // Excludes Exchange, matching eboSKU's own (also-fixed) return_units definition and the D2C
    // salesCategoryOrders fix above — an exchanged unit stays with the customer, not an inventory
    // return, so COGS should still price it.
    eboSubCategory: `WITH q AS (${base}) SELECT Category, SubCategory, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status IN ('Cancelled','RTO','Return','CIR') THEN ItemQty ELSE 0 END) AS return_units, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_units, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancelled, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return') THEN OrderId END) AS rto, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status IN ('RTO','Return') THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev FROM q WHERE Channel='Retail' GROUP BY Category, SubCategory ORDER BY rev DESC`,
    eboSubCategoryPrev: `WITH q AS (${prevBase}) SELECT Category, SubCategory, SUM(SellingPrice_Inc_GST) AS rev FROM q WHERE Channel='Retail' GROUP BY Category, SubCategory`,
    eboDailySubCat: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, Category, SubCategory, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status IN ('RTO','Return') THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev FROM q WHERE Channel='Retail' GROUP BY date, Category, SubCategory ORDER BY date`,
    // return_units: units whose Order_Status is Cancelled/RTO/Return/CIR/Exchange — same
    // "isReturnLike" status set storePnLRows (PnLPage.jsx) already excludes before costing COGS,
    // fed into pick()'s returnUnits so netRevenueOf()'s netUnits calc excludes them here too
    // (confirmed 2026-08-20: without this, Financial View's EBO COGS silently costed ALL units
    // including returns, since no returnUnits was tracked — the two tables' COGS%/GM%/CM1%/CM2%
    // disagreed for the identical date range until this was added; see skuCostRows' own comment).
    // return_units excludes Exchange (fixed 2026-10-19, matches eboSubCategory above and
    // shSKU/salesCategoryOrders's D2C fix) — an exchanged unit stays with the customer.
    eboSKU: `WITH q AS (${base}) SELECT Category, SubCategory, MasterSKU AS sku, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status IN ('Cancelled','RTO','Return','CIR') THEN ItemQty ELSE 0 END) AS return_units, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancelled, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return') THEN OrderId END) AS rto, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev, SUM(CASE WHEN Order_Status IN ('RTO','Return') THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev FROM q WHERE Channel='Retail' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY Category, SubCategory, MasterSKU ORDER BY rev DESC`,
    // Previous-period per-SKU units/revenue ONLY (no return/cancel breakdown — the current-period
    // eboSKU query needs that for the Financial View table's Returns/Cancel columns, but a
    // previous-period COGS/GM/SnD/CM1/ROAS/CM2 estimate only needs units per SKU to re-run the
    // same cogs-data.json lookup PnLPage.jsx already does for the current period). Kept as a
    // separate lightweight query rather than reusing eboSKU's shape against prevBase, so this
    // doesn't add the extra CASE-WHEN aggregations' cost to a query that doesn't need them.
    prevEboSKU: `WITH q AS (${prevBase}) SELECT Category, SubCategory, MasterSKU AS sku, SUM(SellingPrice_Inc_GST) AS rev, SUM(SellingPrice_Exc_GST) AS exc_rev, SUM(ItemQty) AS units, SUM(CASE WHEN Order_Status IN ('Cancelled','RTO','Return','CIR','Exchange') THEN ItemQty ELSE 0 END) AS return_units FROM q WHERE Channel='Retail' AND MasterSKU IS NOT NULL AND TRIM(MasterSKU) != '' GROUP BY Category, SubCategory, MasterSKU`,
    eboState: `WITH q AS (${base}) SELECT UPPER(TRIM(State)) AS state, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(ItemQty) AS units, COUNT(DISTINCT City) AS cities, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return','CIR') THEN OrderId END) AS rto_orders, SUM(CASE WHEN Order_Status IN ('RTO','Return','CIR') THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev FROM q WHERE Channel='Retail' AND State IS NOT NULL AND TRIM(State) != '' GROUP BY UPPER(TRIM(State)) ORDER BY rev DESC LIMIT 30`,
    // eboStateTotal removed — derived from eboState rows in payload
    eboStatePrev: `WITH q AS (${prevBase}) SELECT UPPER(TRIM(State)) AS state, SUM(SellingPrice_Inc_GST) AS rev, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel='Retail' AND State IS NOT NULL AND TRIM(State) != '' GROUP BY UPPER(TRIM(State))`,
    // Day-wise, State-wise component revenue + rolling-window rate, same resolved-rate engine as
    // other channels' geography fixes above.
    // RTO dropped, Cancelled added (confirmed live: EBO/Retail has no RTO status at all).
    eboStateComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT UPPER(TRIM(State)) AS state, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel='Retail' AND State IS NOT NULL AND TRIM(State) != '' GROUP BY state`,
    eboDailyStateComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT UPPER(TRIM(State)) AS state, CAST(OrderDate AS STRING) AS order_date, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel='Retail' AND State IS NOT NULL AND TRIM(State) != '' GROUP BY state, order_date`,
    eboCity: `WITH q AS (${base}) SELECT INITCAP(TRIM(City)) AS city, INITCAP(TRIM(State)) AS state, MAX(Region) AS region, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, COUNT(DISTINCT CASE WHEN Order_Status IN ('RTO','Return','CIR') THEN OrderId END) AS rto_orders, SUM(CASE WHEN Order_Status IN ('RTO','Return','CIR') THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev FROM q WHERE Channel='Retail' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY INITCAP(TRIM(City)), INITCAP(TRIM(State)) ORDER BY rev DESC LIMIT 50`,
    // eboCityTotal removed — derived from eboCity rows in payload
    eboCityComponentRateMature: `WITH q AS (${buildQuery(rollingStart, rollingEnd, {})}) SELECT INITCAP(TRIM(City)) AS city, INITCAP(TRIM(State)) AS state, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel='Retail' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY city, state`,
    eboDailyCityComponents: `WITH q AS (${buildQuery(start, end, {})}) SELECT INITCAP(TRIM(City)) AS city, INITCAP(TRIM(State)) AS state, CAST(OrderDate AS STRING) AS order_date, SUM(SellingPrice_Inc_GST) AS gross_inc_gst, SUM(CASE WHEN Order_Status = 'Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, SUM(CASE WHEN Order_Status = 'CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, SUM(CASE WHEN Order_Status = 'Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel='Retail' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY city, state, order_date`,
    eboCityPrev: `WITH q AS (${prevBase}) SELECT INITCAP(TRIM(City)) AS city, INITCAP(TRIM(State)) AS state, SUM(SellingPrice_Inc_GST) AS rev, COUNT(DISTINCT OrderId) AS orders FROM q WHERE Channel='Retail' AND City IS NOT NULL AND TRIM(City) != '' GROUP BY INITCAP(TRIM(City)), INITCAP(TRIM(State))`,
    eboRegion: `WITH q AS (${base}) SELECT Region AS region, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(ItemQty) AS units FROM q WHERE Channel='Retail' AND Region IS NOT NULL GROUP BY Region ORDER BY rev DESC`,
    eboTier: `WITH q AS (${base}) SELECT City_Tier AS city_tier, Tier_Label AS tier_label, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev, SUM(ItemQty) AS units FROM q WHERE Channel='Retail' AND City_Tier IS NOT NULL GROUP BY City_Tier, Tier_Label ORDER BY City_Tier`,
    // Retail Store rows carry Channel='Retail' (not 'Shopify', which matched nothing). Reads the fact
    // table directly (not ${base}), so the EBO MyFrido/Mobility sub-toggle is applied here explicitly.
    eboReturnReasons: `SELECT COALESCE(NULLIF(TRIM(Customer_Return_Reason),''), 'Unknown') AS reason, COALESCE(NULLIF(TRIM(Customer_Sub_Reason),''), 'Unknown') AS sub_reason, COALESCE(NULLIF(TRIM(Category),''), 'Unknown') AS category, COALESCE(NULLIF(TRIM(SubCategory),''), 'Unknown') AS sub_category, COUNT(DISTINCT OrderId) AS orders, SUM(SellingPrice_Inc_GST) AS rev FROM \`frido-429506.production.fact_all_platform_sales_report\` WHERE OrderDate BETWEEN '${start}' AND '${end}' AND Channel = 'Retail' AND SubChannel = 'Retail Store'${eboSubChannelCondition(subChannel, { prefix: '', categoryCol: 'Category' }) ? ` AND ${eboSubChannelCondition(subChannel, { prefix: '', categoryCol: 'Category' })}` : ''} AND Order_Status IN ('RTO','Return','CIR') AND Customer_Return_Reason IS NOT NULL AND TRIM(Customer_Return_Reason) != '' GROUP BY 1,2,3,4 ORDER BY orders DESC`,
    // eboCIR/eboReturn/eboExchange/eboRTO merged into eboTotals (status breakdown columns added)
    eboDailyReturnTrend: `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, COUNT(DISTINCT OrderId) AS total_orders, SUM(SellingPrice_Inc_GST) AS gross_rev, COUNT(DISTINCT CASE WHEN Order_Status='RTO' THEN OrderId END) AS rto_orders, SUM(CASE WHEN Order_Status='RTO' THEN SellingPrice_Inc_GST ELSE 0 END) AS rto_rev, COUNT(DISTINCT CASE WHEN Order_Status='Return' THEN OrderId END) AS return_orders, SUM(CASE WHEN Order_Status='Return' THEN SellingPrice_Inc_GST ELSE 0 END) AS return_rev, COUNT(DISTINCT CASE WHEN Order_Status='Exchange' THEN OrderId END) AS exch_orders, SUM(CASE WHEN Order_Status='Exchange' THEN SellingPrice_Inc_GST ELSE 0 END) AS exch_rev, COUNT(DISTINCT CASE WHEN Order_Status='CIR' THEN OrderId END) AS cir_orders, SUM(CASE WHEN Order_Status='CIR' THEN SellingPrice_Inc_GST ELSE 0 END) AS cir_rev, COUNT(DISTINCT CASE WHEN Order_Status='Cancelled' THEN OrderId END) AS cancel_orders, SUM(CASE WHEN Order_Status='Cancelled' THEN SellingPrice_Inc_GST ELSE 0 END) AS cancel_rev FROM q WHERE Channel='Retail' GROUP BY date ORDER BY date`,
    // Store-wise EBO P&L (confirmed 2026-08-20): fact_shopify_myfrido_mobility_all_orders.order_name
    // is the SAME identifier as fact_all_platform_sales_report.OrderId for Retail rows (verified
    // 100% match, 25,842/25,842 Channel='Retail' orders resolve to exactly one store_id — no order
    // ever splits across stores) — so store_id is joined onto the already-correct EBO revenue query
    // by OrderId rather than re-deriving revenue from the raw Shopify orders table, which uses a
    // different status vocabulary (financial_status/order_fulfillment_status vs this file's
    // Order_Status). store_id → unifiedstorename resolution happens in JS (api/_store_pnl.js),
    // not here, since that mapping lives in Supabase, not BigQuery.
    eboStoreMonthly: eboStoreMonthlySQL(base),
    // EBO MyFrido / Mobility sub-tab (P&L store table): each store's month across BOTH brands, so a store that sells
    // both has its fixed costs split by the brand's share of its net revenue (see storeRows below). Sub-tab only.
    ...(EBO_SUB_CHANNELS[subChannel] ? { eboStoreMonthlyAll: eboStoreMonthlySQL(baseNoSubCh) } : {}),
    // Per-SKU cost-line grain, carrying store_id/month — the SOLE source for EBO's per-SKU cost
    // data (channel-wide skuCostRows below derives from this by summing away store_id/month, so
    // the Financial View's EBO costs and the Store-wise table's costs can never independently
    // drift — see skuCostRows' own comment for the drift bug this replaced).
    eboStoreSkuCosts: `WITH q AS (${base}),
    store_map AS (
      SELECT DISTINCT order_name, store_id
      FROM \`frido-429506.production.fact_shopify_myfrido_mobility_all_orders\`
      WHERE store_id IS NOT NULL AND TRIM(store_id) != ''
    ),
    lined AS (
      SELECT
        sm.store_id,
        FORMAT_DATE('%Y-%m', q.OrderDate) AS month,
        q.MasterSKU AS sku,
        COALESCE(q.Order_Status, 'Delivered') AS order_status,
        q.ItemQty AS qty,
        q.SellingPrice_Inc_GST AS gross_inc_gst,
        CASE
          WHEN q.Weight_gms IS NULL THEN NULL
          WHEN (q.Weight_gms * q.ItemQty) <= 500 THEN 500
          ELSE CAST(CEIL((q.Weight_gms * q.ItemQty) / 1000.0) * 1000 AS INT64)
        END AS weight_slab
      FROM q JOIN store_map sm ON q.OrderId = sm.order_name
      WHERE q.Channel = 'Retail'
        AND q.MasterSKU IS NOT NULL AND TRIM(q.MasterSKU) != ''
    )
    SELECT
      store_id, month, sku, order_status, weight_slab,
      COUNT(*) AS line_count,
      SUM(qty) AS total_qty,
      SUM(gross_inc_gst) AS gross_inc_gst
    FROM lined
    GROUP BY store_id, month, sku, order_status, weight_slab`,
    pnlAdRawTotals: `SELECT platform, ROUND(SUM(spend),2) AS spend FROM \`frido-429506.production.fact_all_platform_ads_report\` WHERE report_date BETWEEN '${start}' AND '${end}' AND platform IN ('Meta','Google') GROUP BY platform`,
    // subCatFirstOrder removed — loaded from public/subcat-first-order.json static file
  }

  try {
    // Bounded-concurrency + retry-with-backoff runner (api/_bq.js) — replaces the old
    // Object.entries(queries).map(...) + Promise.all, which fired all 317 of this request's
    // queries (verified 2026-10-29 by direct instrumentation — this comment previously said
    // ~150, stale after the file grew) as truly concurrent BigQuery jobs and regularly tripped
    // BigQuery's per-user
    // JobService.query rate limit (confirmed 2026-08-19: real 500s that made the frontend
    // silently keep showing stale data from the last successful fetch).
    // Staged loading (api/_bqPhases.js): a recognised `phase` runs only the queries its response
    // fields were measured to depend on; no phase (or an unrecognised one) runs every query and
    // returns the full response exactly as before. byChannel/byDate are part of every phase's list —
    // chMap/netRevenueCalc/dailyArr are built from them unconditionally further down.
    // Nykaa / Scapia: Firstcry's queries again with their own Channel filter (src/config/mirrorMarkets.js).
    addMirrorQueries(queries)
    const phaseDef = getPhaseDef(phase)
    // EBO MyFrido / Mobility (subChannel EBO-*): only the Sales / P&L EBO tabs send it (the frontend clears it on every
    // other page / tab) and they read data.ebo alone, so the other channels' queries are skipped: under the EBO filter they
    // are empty or, for the ones reading their own tables (Amazon VC, …), not shown. ~125 → ~45 queries per call, which is
    // what makes the toggle and its background prefetch quick. Shared queries (byChannel, byDate, totals, ads, …) still run.
    const eboSubOnly = !!EBO_SUB_CHANNELS[subChannel]
    const filteredQueries = Object.fromEntries(Object.entries(queries).filter(([k]) =>
      (!phaseDef || phaseDef.queries.has(k)) && !(eboSubOnly && OTHER_CHANNEL_QUERY.test(k))))

    // Store P&L reference data lives in Supabase, not BigQuery — fetched alongside the BQ run
    // rather than blocking on it first. Defensive fallback to empty maps on failure (Supabase
    // outage, missing grants, etc.) so a store-cost fetch problem never breaks the whole PnL
    // payload — the store drill-down just renders with "—" costs instead, same convention as
    // every other missing-cost-data case on this page.
    const [results, storeIdMap, storeCosts] = await Promise.all([
      runQueriesLimited(bq, filteredQueries, timer),
      getStoreIdMap().catch(e => { console.warn('getStoreIdMap failed:', e.message); return {} }),
      getStoreCosts().catch(e => { console.warn('getStoreCosts failed:', e.message); return {} }),
    ])
    // Fill missing keys (not run in this phase) with empty arrays so payload builders don't throw
    const r = Object.fromEntries(Object.keys(queries).map(k => [k, []]))
    results.forEach(({ key, rows }) => { r[key] = rows })
    // Per-D2C-sub-channel rows of the grouped Shopify prev-period + geo queries move to rSub; r[key] keeps
    // only the all-D2C total rows (old shape) so every existing reader is unchanged. See api/_subChannelRollup.js.
    const rSub = splitRollupRows(r, ROLLUP_KEYS)

    const dateSet = [...new Set(r.byDate.map(x => x.date))].sort()
    const dailyArr = dateSet.map(date => {
      const entry = { date }
      r.byDate.filter(x => x.date === date).forEach(x => {
        const key = (x.Channel === 'Retail') ? 'EBO' : x.Channel
        const rev = parseFloat(x.rev) || 0
        const net = parseFloat(x.net_exc_rev) || 0
        const ord = parseInt(x.orders) || 0
        const uni = parseInt(x.units) || 0
        entry[key] = (entry[key] || 0) + rev
        entry[key + '_net'] = (entry[key + '_net'] || 0) + net
        entry[key + '_o'] = (entry[key + '_o'] || 0) + ord
        entry[key + '_u'] = (entry[key + '_u'] || 0) + uni
      })
      return entry
    })

    const catMap = {}
    r.byCategory.forEach(x => { catMap[x.Category || 'Others'] = { rev: parseFloat(x.rev) || 0, excRev: parseFloat(x.exc_rev) || 0, orders: { size: parseInt(x.orders) }, units: parseInt(x.units) || 0, aspUnits: parseInt(x.asp_units) || parseInt(x.units) || 0 } })

    const subCatMap = {}
    r.bySubCategory.forEach(x => { const key = `${x.Category || 'Others'}::${x.SubCategory || 'Others'}`; subCatMap[key] = { rev: parseFloat(x.rev) || 0, excRev: parseFloat(x.exc_rev) || 0, cancelRev: parseFloat(x.cancel_rev) || 0, rtoRev: parseFloat(x.rto_rev) || 0, cirRev: parseFloat(x.cir_rev) || 0, returnRev: parseFloat(x.return_rev) || 0, orders: { size: parseInt(x.orders) || 0 }, units: parseInt(x.units) || 0, aspUnits: parseInt(x.asp_units) || parseInt(x.units) || 0 } })

    const catPrevMap = {}
    ;(r.prevByCategory || []).forEach(x => { catPrevMap[x.Category || 'Others'] = parseFloat(x.rev) || 0 })

    const subCatPrevMap = {}
    ;(r.prevBySubCategory || []).forEach(x => { subCatPrevMap[`${x.Category || 'Others'}::${x.SubCategory || 'Others'}`] = parseFloat(x.rev) || 0 })

    const catChannelMap = {}
    ;[...(r.byCategoryChannel || []), ...(r.byCategoryChannelFk || [])].forEach(x => {
      const cat = x.Category || 'Others'
      const ch = (x.Channel === 'Retail') ? 'EBO' : x.Channel
      if (!catChannelMap[cat]) catChannelMap[cat] = {}
      catChannelMap[cat][ch] = (catChannelMap[cat][ch] || 0) + (parseFloat(x.rev) || 0)
    })

    const subCatChannelMap = {}
    ;[...(r.bySubCategoryChannel || []), ...(r.bySubCategoryChannelFk || [])].forEach(x => {
      const cat = x.Category || 'Others'
      const sc = x.SubCategory || 'Others'
      const ch = (x.Channel === 'Retail') ? 'EBO' : x.Channel
      if (!ch) return
      if (!subCatChannelMap[cat]) subCatChannelMap[cat] = {}
      if (!subCatChannelMap[cat][sc]) subCatChannelMap[cat][sc] = {}
      subCatChannelMap[cat][sc][ch] = (subCatChannelMap[cat][sc][ch] || 0) + (parseFloat(x.rev) || 0)
    })

    const stateMap = {}
    r.byState.forEach(x => { if (!x.state) return; stateMap[x.state] = { rev: parseFloat(x.rev) || 0, orders: parseInt(x.orders) || 0, cities: { size: parseInt(x.cities) } } })
    const statePrevMap = Object.fromEntries((r.byStatePrev || []).filter(x => x.state).map(x => [x.state, parseFloat(x.rev) || 0]))
    const stateTotal = (r.byState || []).reduce((s, x) => s + (parseFloat(x.rev) || 0), 0)

    const cityRows = (r.byCity || []).map(x => ({ city: x.city, state: x.state, region: x.region || '', cityTier: x.city_tier || '', orders: parseInt(x.orders) || 0, rev: parseFloat(x.rev) || 0 }))
    const cityPrevMap = Object.fromEntries((r.byCityPrev || []).filter(x => x.city).map(x => [x.city, parseFloat(x.rev) || 0]))
    const cityTotal = (r.byCity || []).reduce((s, x) => s + (parseFloat(x.rev) || 0), 0)
    const regionRows = (r.byRegion || []).map(x => ({ region: x.region, orders: parseInt(x.orders) || 0, rev: parseFloat(x.rev) || 0, units: parseInt(x.units) || 0 }))
    const tierRows = (r.byTier || []).map(x => ({ tier: parseInt(x.city_tier) || x.city_tier, label: x.tier_label, orders: parseInt(x.orders) || 0, rev: parseFloat(x.rev) || 0, units: parseInt(x.units) || 0 }))
    const skuRows = (r.bySKU || []).map(x => ({ sku: x.sku, category: x.category || '', subCategory: x.subcategory || '', channel: x.channel || '', units: parseInt(x.units) || 0, orders: parseInt(x.orders) || 0, rev: parseFloat(x.rev) || 0, exc_rev: parseFloat(x.exc_rev) || 0, cancel_rev: parseFloat(x.cancel_rev) || 0, rto_rev: parseFloat(x.rto_rev) || 0, cir_rev: parseFloat(x.cir_rev) || 0, return_rev: parseFloat(x.return_rev) || 0 }))

    const financialStatusMap = {}
    r.byFinancialStatus.forEach(x => { financialStatusMap[x.financial_status || 'Unknown'] = { orders: parseInt(x.orders) || 0, rev: parseFloat(x.rev) || 0 } })

    const fulfilmentStatusMap = {}
    r.byFulfilmentStatus.forEach(x => { fulfilmentStatusMap[x.fulfil_status || 'Unknown'] = parseInt(x.orders) || 0 })

    const refundTrend = (r.byRefundTrend || []).map(x => ({ date: x.date, total: parseInt(x.total_orders) || 0, refunds: parseInt(x.refund_lines) || 0, rate: x.total_orders ? (parseInt(x.refund_lines) / parseInt(x.total_orders) * 100) : 0 }))
    const dailyReturnTrend = (r.byDailyReturnTrend || []).map(x => { const gr = parseFloat(x.gross_rev) || 0; return { date: x.date, total: parseInt(x.total_orders) || 0, grossRev: gr, rtoRev: parseFloat(x.rto_rev)||0, returnRev: parseFloat(x.return_rev)||0, cirRev: parseFloat(x.cir_rev)||0, cancelRev: parseFloat(x.cancel_rev)||0, exchRev: parseFloat(x.exch_rev)||0, rtoPct: gr > 0 ? ((parseFloat(x.rto_rev)||0) + (parseFloat(x.return_rev)||0)) / gr * 100 : 0, exchPct: gr > 0 ? (parseFloat(x.exch_rev)||0) / gr * 100 : 0, cirPct: gr > 0 ? (parseFloat(x.cir_rev)||0) / gr * 100 : 0, cancelPct: gr > 0 ? (parseFloat(x.cancel_rev)||0) / gr * 100 : 0 } })

    // Shared measures layer (computeNetRevenueMeasures in _bq.js) drives every channel's netRev
    // here too — %s are share-of-Gross-Inc-GST, Net Revenue (Exc GST) = Gross Exc GST × retained
    // share. This keeps chMap (and the All tab's summed total) reconcilable with each channel tab.
    const chMap = {}
    r.byChannel.forEach(x => {
      const m = computeNetRevenueMeasures({
        gross_inc_gst: x.rev, gross_exc_gst: x.exc_rev,
        cir_rev: x.cir_rev, rto_rev: x.rto_rev, return_rev: x.return_rev, cancel_rev: x.cancel_rev, exch_rev: x.exch_rev,
      })
      // Split Shopify Retail Store rows into EBO channel
      const key = x.Channel === 'Retail' ? 'EBO' : x.Channel
      if (!chMap[key]) chMap[key] = { rev: 0, excRev: 0, netRev: 0, orders: 0, qty: 0 }
      chMap[key].rev += m.grossIncGst
      chMap[key].excRev += m.grossExcGst
      chMap[key].netRev += m.netRevenueExcGst
      chMap[key].orders += parseInt(x.orders) || 0
      chMap[key].qty += parseInt(x.qty) || 0
    })
    // Override chMap['Shopify'] netRev using exact same shared-measures formula as the Shopify tab
    // (India only, from shNetCalc). International is NOT part of D2C: the legacy Shopify International
    // table (fact_shopify_international_orders) goes into chMap['International'] instead (B1, Dec 2026).
    // Its net is its ex-GST revenue (no returns are tracked for it), so the sum of chMap is unchanged.
    const shM = computeNetRevenueMeasures(r.shNetCalc?.[0] || {})
    if (shM.grossIncGst > 0) {
      if (chMap['Shopify']) {
        chMap['Shopify'].netRev = shM.netRevenueExcGst
        chMap['Shopify'].rev = shM.grossIncGst
        chMap['Shopify'].excRev = shM.grossExcGst
      } else {
        chMap['Shopify'] = { rev: shM.grossIncGst, excRev: shM.grossExcGst, netRev: shM.netRevenueExcGst, orders: 0, qty: 0 }
      }
    }
    addLegacyIntlToChMap(chMap, r.shopifyIntlTotals?.[0], r.intlTotals?.[0])

    // (Myntra previously had excRev shown directly as netRev here, on the assumption the platform
    // reports net-of-returns — that's false, Myntra has real Return/Cancelled revenue in Order_Status,
    // so it's now computed by the shared-measures loop above like every other channel. No override needed.)

    // Override chMap['Amazon'] — the Amazon tab's own SC net revenue (amzSCNetCalc) uses Amazon-
    // specific quirks that byChannel's generic aggregation doesn't replicate: only rows with
    // SellingPrice_Inc_GST > 0 count toward gross, Return+RTO are combined into one return_rev,
    // and Cancelled comes from Order_Status (same field as every other channel now). VC now has a real
    // Order_Status='Return' bucket too (see amzVCAccounts/amzVCCat comments) — its net revenue
    // is (gross − returnRev) × (1 − gstRatio), same formula every other channel uses, no longer
    // just its Exc-GST total. Mirror the Amazon tab's exact SC-netCalc + VC-net sum so the
    // All-tab total reconciles with the Amazon tab.
    if (r.amzSCNetCalc?.length) {
      const scM = computeNetRevenueMeasures(r.amzSCNetCalc[0])
      const vcRev = (r.amzVCAccounts || []).reduce((s, x) => s + (parseFloat(x.ordered_rev) || 0), 0)
      const vcExcRev = (r.amzVCAccounts || []).reduce((s, x) => s + (parseFloat(x.ordered_exc_rev) || 0), 0)
      const vcUnits = (r.amzVCAccounts || []).reduce((s, x) => s + (parseInt(x.ordered_units) || 0), 0)
      const vcReturnRev = (r.amzVCAccounts || []).reduce((s, x) => s + (parseFloat(x.return_rev) || 0), 0)
      const vcGstRatio = vcRev > 0 ? Math.max(0, (vcRev - vcExcRev) / vcRev) : 0
      const vcNetRev = Math.max(vcRev - vcReturnRev, 0) * (1 - vcGstRatio)
      if (chMap['Amazon']) {
        chMap['Amazon'].rev = scM.grossIncGst + vcRev
        chMap['Amazon'].excRev = scM.grossExcGst + vcExcRev
        chMap['Amazon'].netRev = scM.netRevenueExcGst + vcNetRev
        chMap['Amazon'].qty = (chMap['Amazon'].qty || 0)
      } else {
        chMap['Amazon'] = { rev: scM.grossIncGst + vcRev, excRev: scM.grossExcGst + vcExcRev, netRev: scM.netRevenueExcGst + vcNetRev, orders: 0, qty: vcUnits }
      }
    }

    // Override chMap['offline_sales'] — Offline has no Cancel/RTO/Return/CIR order-status concept,
    // so computeNetRevenueMeasures always returns a 0% deduction for it above, silently dropping
    // Credit Notes from the All-tab's Net Revenue. Offline's own tab computes
    // Net Rev = Exc-GST Sales − Exc-GST Credit Notes (see offlineTotals) — mirror that here so the
    // All-tab total reconciles with the Offline tab.
    if (r.offlineTotals?.length) {
      // Shared definition (api/_bq.js offlineNetFromTotals): net = Sales ex-GST − CN ex-GST; returnRev = CN inc-GST
      // (feeds the Return % numerator only, never deducted from net again).
      const off = offlineNetFromTotals(r.offlineTotals)
      chMap['offline_sales'] = { rev: off.rev, excRev: off.excRev, netRev: off.netRev, orders: off.orders, qty: off.units, returnRev: off.returnRev }
    }

    const orderStatusMap = {}
    const orderStatusRevMap = {}
    r.byOrderStatus.forEach(x => { orderStatusMap[x.order_status || 'Unknown'] = parseInt(x.cnt) || 0; orderStatusRevMap[x.order_status || 'Unknown'] = parseFloat(x.rev) || 0 })

    const bucketOrder = ['<₹500','₹500-1K','₹1K-2.5K','₹2.5K-5K','₹5K-10K','₹10K-25K','₹25K+']
    const buckets = Object.fromEntries(bucketOrder.map(k => [k, 0]))
    const bucketRev = Object.fromEntries(bucketOrder.map(k => [k, 0]))
    r.byOrderValue.forEach(x => { buckets[x.bucket] = parseInt(x.cnt) || 0; bucketRev[x.bucket] = parseFloat(x.rev) || 0 })

    const voucherMap = {}
    r.byVoucher.forEach(x => { voucherMap[x.voucher_type] = { orders: parseInt(x.orders) || 0, rev: parseFloat(x.rev) || 0 } })
    // SubChannel is an ORDER-level tag that can carry a non-Mobility PRODUCT category (e.g. a
    // Mobility-storefront customer buying a pillow) — reassigning those stray rows to MyFrido
    // here (shared with pnlSalesRows below) keeps subChannelMap.Mobility/MyFrido's rev/excRev/qty
    // consistent with the Category/SubCategory breakdown and the Mobility whitelist net revenue
    // (mobilityNetCalc, which now also excludes these rows) — previously subChannelMap came from a
    // separate raw SubChannel-only BQ aggregate (bySubChannel) with no category join, so it always
    // included the stray rows' revenue even after every other consumer stopped counting them.
    const reconciledSalesCatOrders = [...(r.salesCategoryOrders || []), ...(r.salesCategoryOrdersFk || [])].map(x => {
      if (x.platform === 'Shopify' && x.sub_channel === 'Mobility' && x.category !== 'Mobility' && !/^sparepart/i.test(x.category || '')) {
        return { ...x, sub_channel: 'MyFrido' }
      }
      return x
    })
    const subChannelMap = {}
    r.bySubChannel.forEach(x => {
      if (!x.SubChannel) return
      // netCalc here is scoped to THIS single sub-channel's own rows (unlike sh.netCalc, which is
      // all-of-D2C combined) — the Sales tab's Mobility/MyFrido toggle reads cancel/RTO/CIR/
      // exchange %s from here instead of mixing this sub-channel's gross with all-D2C's returns
      // (confirmed 2026-08-19: that mix produced nonsensical Mobility rate cards, e.g. RTO% > 90%).
      const m = computeNetRevenueMeasures({
        gross_inc_gst: x.rev, gross_exc_gst: x.exc_rev,
        cancel_rev: x.cancel_rev, cod_cancel_rev: x.cod_cancel_rev, rto_rev: x.rto_rev, return_rev: x.return_rev, cir_rev: x.cir_rev, exch_rev: x.exch_rev,
      })
      subChannelMap[x.SubChannel] = {
        rev: parseFloat(x.rev) || 0, excRev: parseFloat(x.exc_rev) || 0, orders: parseInt(x.orders) || 0, qty: parseInt(x.qty) || 0,
        netCalc: {
          gross: m.grossIncGst, excRev: m.grossExcGst,
          cancelRev: m.cancelRev, codCancelRev: parseFloat(x.cod_cancel_rev) || 0, rtoRev: m.rtoRev, returnRev: m.returnRev, cirRev: m.cirRev,
          exchRev: parseFloat(x.exch_rev) || 0, exchOrders: parseInt(x.exch_orders) || 0,
          rtoOrders: parseInt(x.rto_orders) || 0, cirOrders: parseInt(x.cir_orders) || 0, cancelOrders: parseInt(x.cancel_orders) || 0,
          cirPct: m.cirPct, rtoPct: m.rtoPct, returnPct: m.returnPct, cancelPct: m.cancelPct, totalReturnPct: m.totalReturnPct,
          gstCompleted: m.gstAmount, netRevIncGst: m.netRevenueIncGst, netRev: m.netRevenueExcGst,
        },
      }
    })
    // Rebuild rev/excRev/qty for Mobility/MyFrido specifically from the reassigned rows above —
    // safe to sum (line-item revenue/qty are additive), unlike `orders`, which is a per-
    // (category, sub_category) COUNT(DISTINCT OrderId) in salesCategoryOrders and would
    // double-count any order spanning multiple categories if summed the same way, so `orders`
    // intentionally stays on the raw bySubChannel aggregate above (a small, accepted imprecision
    // vs. a definitely-wrong sum).
    ;['Mobility', 'MyFrido'].forEach(ch => {
      const rows = reconciledSalesCatOrders.filter(x => x.platform === 'Shopify' && x.sub_channel === ch)
      if (!rows.length) return
      const rev = rows.reduce((s, x) => s + (parseFloat(x.gross_revenue) || 0), 0)
      const excRev = rows.reduce((s, x) => s + (parseFloat(x.revenue) || 0), 0)
      const qty = rows.reduce((s, x) => s + (parseInt(x.units) || 0), 0)
      if (!subChannelMap[ch]) subChannelMap[ch] = { orders: 0 }
      subChannelMap[ch].rev = rev
      subChannelMap[ch].excRev = excRev
      subChannelMap[ch].qty = qty
    })
    // Override Mobility net revenue with manager-defined filter (paid/pending/partially_paid × Delivered/Dispatched/Exchange/Blank)
    const mobilityNetRev = (r.mobilityNetCalc || []).reduce((s, x) => s + (parseFloat(x.net_rev) || 0), 0)
    if (subChannelMap['Mobility'] && mobilityNetRev > 0) subChannelMap['Mobility'].netRev = mobilityNetRev
    const SUB_CHANNEL_ORDER = ['MyFrido', 'Mobility']
    const allSubChannels = (r.allSubChannels || []).map(x => x.SubChannel).filter(Boolean)
      .sort((a, b) => (SUB_CHANNEL_ORDER.indexOf(a) === -1 ? 99 : SUB_CHANNEL_ORDER.indexOf(a)) - (SUB_CHANNEL_ORDER.indexOf(b) === -1 ? 99 : SUB_CHANNEL_ORDER.indexOf(b)))
    const paymentModeMap = {}
    r.byPaymentMode.forEach(x => { paymentModeMap[x.payment_mode] = { orders: parseInt(x.orders) || 0, rev: parseFloat(x.rev) || 0 } })

    const t = r.totals[0] || {}
    const totalRev = parseFloat(t.total_rev) || 0
    const totalExcRev = parseFloat(t.total_exc_rev) || 0
    const nOrders = parseInt(t.n_orders) || 0
    const totalQty = parseInt(t.total_qty) || 0
    const aspQtyRaw = parseFloat(t.asp_qty)
    const aspQty = (!isNaN(aspQtyRaw) && aspQtyRaw > 0) ? aspQtyRaw : totalQty
    const returnTrackableRev = parseFloat(r.returnNumerator?.[0]?.return_numerator_rev) || 0
    // AOV/ASP for the All tab only reflect Shopify, Amazon SC, Myntra, Flipkart, Firstcry, CRED —
    // not blended across every channel (VC/quick-commerce/offline have no comparable order economics).
    const aaT = r.aspAovTotals?.[0] || {}
    const aspAovOrders = parseInt(aaT.orders) || 0
    const aspAovRev = parseFloat(aaT.rev) || 0
    const aspAovQty = parseFloat(aaT.asp_qty) || 0
    const blendedAOVScoped = aspAovOrders ? aspAovRev / aspAovOrders : 0
    const aspScoped = aspAovQty ? aspAovRev / aspAovQty : 0
    const nDays = parseInt(t.n_days) || 1
    const nCusts = parseInt(r.repeatRate[0]?.n_custs) || parseInt(t.n_custs) || 0
    const repeatCusts = parseInt(r.repeatRate[0]?.repeat_custs) || 0
    const prevNCusts = parseInt(r.prevRepeatRate?.[0]?.n_custs) || 0
    const prevRepeatCusts = parseInt(r.prevRepeatRate?.[0]?.repeat_custs) || 0
    const htCount = parseInt(r.highTicket[0]?.ht_count) || 0
    const htRevAgg = parseFloat(r.highTicket[0]?.ht_rev) || 0
    const multiItemOrders = parseInt(r.multiItem[0]?.multi_item_orders) || 0

    const orders = r.topOrders.map(x => ({
      orderId: x.OrderId, rev: parseFloat(x.rev) || 0, qty: parseInt(x.qty) || 0, items: parseInt(x.qty) || 0,
      channel: x.Channel, date: x.order_date, state: x.State, city: x.City,
      orderStatus: x.order_status, customerId: x.customer_id, voucher: x.voucher_code, skus: x.skus || '',
      isRTO: false, isCIR: false, isCancelled: false, isExchange: false
    }))

    const momYoyMap = {}
    ;(r.momYoyTotals || []).forEach(x => { momYoyMap[x.period] = x })
    const momRev = parseFloat(momYoyMap.mom?.total_rev) || 0
    const yoyRev = parseFloat(momYoyMap.yoy?.total_rev) || 0
    const momOrders = parseInt(momYoyMap.mom?.n_orders) || 0
    const yoyOrders = parseInt(momYoyMap.yoy?.n_orders) || 0

    // All order-status metrics derived from byOrderStatus (byCIR/byReturn/byRTO/byExchange removed)
    const osByStatus = s => r.byOrderStatus?.find(x => x.order_status === s) || {}
    const rtoRev      = parseFloat(osByStatus('RTO').rev)       || 0
    const rtoExcRev   = parseFloat(osByStatus('RTO').exc_rev)   || 0
    const returnRev   = parseFloat(osByStatus('Return').rev)    || 0
    const returnExcRev= parseFloat(osByStatus('Return').exc_rev)|| 0
    const cancellRev  = parseFloat(osByStatus('Cancelled').rev)    || 0
    const cancellExcRev=parseFloat(osByStatus('Cancelled').exc_rev)|| 0
    const cirRev      = parseFloat(osByStatus('CIR').rev)       || 0
    const cirExcRev   = parseFloat(osByStatus('CIR').exc_rev)   || 0
    const rtoRevDirect= rtoRev
    // netRevenueCalc is finalized below (after chMap/fkBlock apply their per-channel overrides) as
    // the SUM of each channel's own shared-measures Net Revenue — not one blended global retained-
    // share applied to the whole business. Summing each channel's own % rates is more accurate
    // (and is what keeps this reconcilable with every channel tab), since CIR/RTO/Return/Cancel
    // rates genuinely differ by channel. Placeholder here; real value set after fkBlock below.
    let netRevenueCalc = 0

    // Build flipkart block early so we can patch overall totals with estimated days
    const fkBlock = (() => {
        // excRev was missing from this mapping entirely (fkDaily's SQL never selected exc_rev
        // either, until this fix) — the trend chart's "Net Revenue" line (TREND_METRICS' excRev
        // key) plotted `undefined` for every Flipkart data point as a result, rendering as a flat
        // line pinned to 0 for the whole chart. Confirmed live via a screenshot showing exactly
        // that. Added here to match every other channel's daily mapping.
        const fkRealDailyRaw = (r.fkDaily || []).map(x => ({ date: x.date, sub: x.sub, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, returns: parseInt(x.returns)||0, returnRev: parseFloat(x.return_rev)||0, estimated: false }))
        const fkDatesRaw = [...new Set(fkRealDailyRaw.map(x => x.date))].sort()
        // Partial-sync detection (confirmed 2026-10-22, "the last sync was happened [mid-day]..
        // what it's considering is that we have the data till 18th.. taking rolling avg for 19,20,
        // 21") — a sync that stops mid-day leaves that day's date WITH a row, just a tiny one (e.g.
        // ₹6.1K vs a normal ₹9L day), so the old "latest date with any row = complete" check treated
        // it as real and only backfilled days strictly after it. Flag the LATEST date as partial
        // (and keep walking backward through consecutive still-partial latest dates) whenever its
        // revenue is under 30% of the prior 7 real days' average — a full day's real variance
        // doesn't get anywhere near that low, so this only ever catches genuine sync cutoffs, not a
        // slow sales day. Only ever checks the tail (never a complete day buried mid-range), so a
        // real slow day in the middle of the range is never misflagged.
        const PARTIAL_DAY_THRESHOLD = 0.4
        const fkDayTotals = {}
        fkRealDailyRaw.forEach(x => { if (!fkDayTotals[x.date]) fkDayTotals[x.date] = 0; fkDayTotals[x.date] += x.rev })
        let fkDates = [...fkDatesRaw]
        while (fkDates.length > 1) {
          const lastDate = fkDates[fkDates.length - 1]
          const priorDates = fkDates.slice(0, -1).slice(-7)
          const priorAvg = priorDates.reduce((s, d) => s + (fkDayTotals[d] || 0), 0) / priorDates.length
          if (priorAvg > 0 && fkDayTotals[lastDate] < priorAvg * PARTIAL_DAY_THRESHOLD) fkDates.pop()
          else break
        }
        const partialDates = new Set(fkDatesRaw.filter(d => !fkDates.includes(d)))
        const fkRealDaily = fkRealDailyRaw.filter(x => !partialDates.has(x.date))
        // When selected range is entirely after latest FK data, fall back to fkLast7 for avg baseline
        const fkLast7Rows = (r.fkLast7 || []).map(x => ({ date: x.date, sub: x.sub === 'FBF' ? 'FBF' : 'NON-FBF', orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0 }))
        const fkLast7Dates = [...new Set(fkLast7Rows.map(x => x.date))].sort()
        const latestFkDate = fkDates[fkDates.length - 1] || fkLast7Dates[fkLast7Dates.length - 1]
        const estimatedDaily = []
        if (latestFkDate && latestFkDate < end) {
          // Use real daily rows if available, else fall back to fkLast7 baseline
          const baselineRows = fkRealDaily.length > 0 ? fkRealDaily : fkLast7Rows
          const baselineDates = fkRealDaily.length > 0 ? fkDates : fkLast7Dates
          const subTotals = { FBF: {}, 'NON-FBF': {} }
          baselineRows.forEach(x => {
            const s = x.sub === 'FBF' ? 'FBF' : 'NON-FBF'
            if (!subTotals[s][x.date]) subTotals[s][x.date] = { rev: 0, excRev: 0, orders: 0, units: 0 }
            subTotals[s][x.date].rev += x.rev; subTotals[s][x.date].excRev += x.excRev || 0; subTotals[s][x.date].orders += x.orders; subTotals[s][x.date].units += x.units
          })
          const last7Dates = baselineDates.slice(-7)
          for (const sub of ['FBF', 'NON-FBF']) {
            const last7 = last7Dates.map(d => subTotals[sub][d] || { rev: 0, excRev: 0, orders: 0, units: 0 })
            const avgRev = Math.round(last7.reduce((s, d) => s + d.rev, 0) / last7.length)
            // fkLast7Rows (the baseline when there's no real fkRealDaily at all) never carries
            // excRev, so this falls back to 0 in that rare case rather than crashing — same
            // "estimate what we can, never fabricate what we can't" principle as the rest of
            // this estimation block.
            const avgExcRev = Math.round(last7.reduce((s, d) => s + (d.excRev || 0), 0) / last7.length)
            const avgOrders = Math.round(last7.reduce((s, d) => s + d.orders, 0) / last7.length)
            const avgUnits = Math.round(last7.reduce((s, d) => s + d.units, 0) / last7.length)
            // Start the backfill from the day AFTER latestFkDate — any day flagged partial above
            // (dropped from fkDates but still present in fkDatesRaw) falls inside [latestFkDate+1,
            // end] here too, so it gets a full estimated row instead of its tiny real one, and its
            // real sliver is excluded below (fkRealDaily/partialRevBySub) so it isn't double-counted.
            const cur = new Date(latestFkDate), end_ = new Date(end)
            cur.setDate(cur.getDate() + 1)
            while (cur <= end_) {
              const d = cur.toISOString().slice(0, 10)
              estimatedDaily.push({ date: d, sub, rev: avgRev, excRev: avgExcRev > 0 ? avgExcRev : avgRev, orders: avgOrders, units: avgUnits, estimated: true })
              cur.setDate(cur.getDate() + 1)
            }
          }
        }
        const estBySub = { FBF: { rev: 0, excRev: 0, orders: 0, units: 0 }, 'NON-FBF': { rev: 0, excRev: 0, orders: 0, units: 0 } }
        estimatedDaily.forEach(d => { const s = d.sub === 'FBF' ? 'FBF' : 'NON-FBF'; estBySub[s].rev += d.rev; estBySub[s].excRev += d.excRev; estBySub[s].orders += d.orders; estBySub[s].units += d.units })
        const estTotalRev = estimatedDaily.reduce((s, d) => s + d.rev, 0)
        // ex-GST estimate (D3, Suraj 27 Oct): ex-GST totals add this, never the Inc-GST estTotalRev
        const estTotalExcRev = estimatedDaily.reduce((s, d) => s + d.excRev, 0)
        const estTotalOrders = estimatedDaily.reduce((s, d) => s + d.orders, 0)
        const estTotalUnits = estimatedDaily.reduce((s, d) => s + d.units, 0)
        // partialBySub: the tiny real revenue/orders/units sitting inside r.fkTotals' SQL-summed
        // total for each now-excluded partial day — must be subtracted before adding the estimate,
        // or the partial day's real sliver AND its full estimated replacement both land in the
        // total, double-counting it.
        const partialBySub = { FBF: { rev: 0, orders: 0, units: 0, excRev: 0 }, 'NON-FBF': { rev: 0, orders: 0, units: 0, excRev: 0 } }
        fkRealDailyRaw.filter(x => partialDates.has(x.date)).forEach(x => {
          const s = x.sub === 'FBF' ? 'FBF' : 'NON-FBF'
          partialBySub[s].rev += x.rev; partialBySub[s].excRev += x.excRev || 0; partialBySub[s].orders += x.orders; partialBySub[s].units += x.units
        })
        const realTotals = (r.fkTotals || []).map(x => ({ sub: x.sub, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, returns: parseInt(x.returns)||0, cancelOrders: parseInt(x.cancel_orders)||0, cancelRev: parseFloat(x.cancel_rev)||0, returnRev: parseFloat(x.return_rev)||0, totalReturnRev: parseFloat(x.total_return_rev)||0 }))
        const patchedTotals = realTotals.map(t => {
          const e = estBySub[t.sub] || { rev: 0, excRev: 0, orders: 0, units: 0 }
          const p = partialBySub[t.sub] || { rev: 0, orders: 0, units: 0, excRev: 0 }
          // Only patch rev/excRev with estimated — orders/units stay as real COUNT(DISTINCT) to avoid inflation
          return { ...t, rev: t.rev - p.rev + e.rev, orders: t.orders, units: t.units, excRev: t.excRev - p.excRev + e.excRev }
        })
        if (!patchedTotals.find(t => t.sub === 'NON-FBF') && estBySub['NON-FBF'].rev > 0) patchedTotals.push({ sub: 'NON-FBF', ...estBySub['NON-FBF'] })
        return { estTotalRev, estTotalExcRev, estTotalOrders, estTotalUnits, estBySub, latestFkDate, estimatedDays: estimatedDaily.length, daily: [...fkRealDaily, ...estimatedDaily], patchedTotals }
    })()

    // Myntra — same "estimate missing recent days via 7-day trailing average" mechanism as
    // Flipkart's fkBlock above (confirmed 2026-10-22: "go through the same what we are doing in
    // flipkart.. and then we will implement the same in myntra as well"), simplified since Myntra
    // has no FBF/NON-FBF-style sub-channel split — one trailing average across whole-Myntra
    // rev/excRev/orders/units, not per-sub. Myntra's feed lags a few days behind BigQuery sync the
    // same way Flipkart's does.
    const mnBlock = (() => {
      const mnRealDailyRaw = (r.mnDaily || []).map(x => ({ date: x.date, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, estimated: false }))
      const mnDatesRaw = [...new Set(mnRealDailyRaw.map(x => x.date))].sort()
      // Partial-sync detection — same mechanism as fkBlock above (confirmed 2026-10-22, "same may be
      // happening in the myntra too"): a sync that stops mid-day still leaves that date WITH a tiny
      // row, which the old "latest date with any row = complete" check wrongly treated as a real,
      // complete day. Flag the tail as partial whenever its revenue is under 40% of the prior 7 real
      // days' average.
      const PARTIAL_DAY_THRESHOLD = 0.4
      const mnDayTotals = {}
      mnRealDailyRaw.forEach(x => { mnDayTotals[x.date] = (mnDayTotals[x.date] || 0) + x.rev })
      let mnDates = [...mnDatesRaw]
      while (mnDates.length > 1) {
        const lastDate = mnDates[mnDates.length - 1]
        const priorDates = mnDates.slice(0, -1).slice(-7)
        const priorAvg = priorDates.reduce((s, d) => s + (mnDayTotals[d] || 0), 0) / priorDates.length
        if (priorAvg > 0 && mnDayTotals[lastDate] < priorAvg * PARTIAL_DAY_THRESHOLD) mnDates.pop()
        else break
      }
      const partialDates = new Set(mnDatesRaw.filter(d => !mnDates.includes(d)))
      const mnRealDaily = mnRealDailyRaw.filter(x => !partialDates.has(x.date))
      const latestMnDate = mnDates[mnDates.length - 1]
      const estimatedDaily = []
      if (latestMnDate && latestMnDate < end) {
        const last7Dates = mnDates.slice(-7)
        const last7 = last7Dates.map(d => mnRealDaily.find(x => x.date === d) || { rev: 0, excRev: 0, orders: 0, units: 0 })
        const avgRev = Math.round(last7.reduce((s, d) => s + d.rev, 0) / last7.length)
        const avgExcRev = Math.round(last7.reduce((s, d) => s + d.excRev, 0) / last7.length)
        const avgOrders = Math.round(last7.reduce((s, d) => s + d.orders, 0) / last7.length)
        const avgUnits = Math.round(last7.reduce((s, d) => s + d.units, 0) / last7.length)
        // Starts the day after latestMnDate — any day flagged partial above falls inside this
        // range too, so it gets a full estimated row in place of its tiny real one.
        const cur = new Date(latestMnDate), end_ = new Date(end)
        cur.setDate(cur.getDate() + 1)
        while (cur <= end_) {
          const d = cur.toISOString().slice(0, 10)
          estimatedDaily.push({ date: d, rev: avgRev, excRev: avgExcRev, orders: avgOrders, units: avgUnits, estimated: true })
          cur.setDate(cur.getDate() + 1)
        }
      }
      // partialReal: the tiny real revenue/orders/units sitting inside r.mnTotals' SQL-summed total
      // for each now-excluded partial day — subtracted before adding the estimate below (in the
      // myntra payload block's totals override), same double-count guard as fkBlock's partialBySub.
      const partialReal = mnRealDailyRaw.filter(x => partialDates.has(x.date)).reduce((a, x) => ({
        rev: a.rev + x.rev, excRev: a.excRev + x.excRev, orders: a.orders + x.orders, units: a.units + x.units,
      }), { rev: 0, excRev: 0, orders: 0, units: 0 })
      const estTotalRev = estimatedDaily.reduce((s, d) => s + d.rev, 0) - partialReal.rev
      const estTotalExcRev = estimatedDaily.reduce((s, d) => s + d.excRev, 0) - partialReal.excRev
      const estTotalOrders = estimatedDaily.reduce((s, d) => s + d.orders, 0) - partialReal.orders
      const estTotalUnits = estimatedDaily.reduce((s, d) => s + d.units, 0) - partialReal.units
      return { estTotalRev, estTotalExcRev, estTotalOrders, estTotalUnits, latestMnDate, estimatedDays: estimatedDaily.length, daily: [...mnRealDaily, ...estimatedDaily] }
    })()

    // Patch overall totals with Flipkart estimated days
    const adjTotalRev = totalRev + fkBlock.estTotalRev
    const adjTotalExcRev = totalExcRev + fkBlock.estTotalExcRev
    const adjNOrders = nOrders + fkBlock.estTotalOrders
    const adjTotalQty = totalQty + fkBlock.estTotalUnits
    const adjAspQty = aspQty + fkBlock.estTotalUnits
    if (chMap['Flipkart']) {
      chMap['Flipkart'].rev += fkBlock.estTotalRev
      chMap['Flipkart'].excRev += fkBlock.estTotalExcRev
      chMap['Flipkart'].orders += fkBlock.estTotalOrders
      chMap['Flipkart'].qty += fkBlock.estTotalUnits
      // Override netRev using the exact same aggregate the Flipkart tab itself computes from
      // (fkBlock.patchedTotals — FBF+NON-FBF combined, real+estimated-days patched), NOT the
      // separate fkNetCalc query, which runs on a different base (FulfilmentStatus-based Cancelled,
      // combined Return+RTO via ABS()) and doesn't reconcile with the tab's own numbers.
      const fkAgg = fkBlock.patchedTotals.reduce((a, t) => ({
        rev: a.rev + t.rev, excRev: a.excRev + t.excRev,
        cancelRev: a.cancelRev + (t.cancelRev || 0), returnRev: a.returnRev + (t.totalReturnRev || 0),
      }), { rev: 0, excRev: 0, cancelRev: 0, returnRev: 0 })
      const fkM = computeNetRevenueMeasures({ gross_inc_gst: fkAgg.rev, gross_exc_gst: fkAgg.excRev, cancel_rev: fkAgg.cancelRev, return_rev: fkAgg.returnRev, rto_rev: 0, cir_rev: 0 })
      if (fkM.grossIncGst > 0) {
        // patchedTotals already includes the estimated-days patch (rev/excRev), so no separate
        // fkBlock.estTotalRev add-on is needed here — that would double-count it.
        chMap['Flipkart'].netRev = fkM.netRevenueExcGst
      }
    }
    // Myntra — same estimated-days patch as Flipkart above. netRev itself is NOT set here (unlike
    // Flipkart's block, which predates the resolved engine) — the Overall-tab reconciliation block
    // further down overrides chMap['Myntra'].netRev from mnResolvedForMaps/resolvedDailySKU using
    // this patched excRev for its GST ratio, so there's only one place computing Myntra's Net
    // Revenue, not two independently-patched ones.
    if (chMap['Myntra']) {
      chMap['Myntra'].rev += mnBlock.estTotalRev
      chMap['Myntra'].excRev += mnBlock.estTotalExcRev
      chMap['Myntra'].orders += mnBlock.estTotalOrders
      chMap['Myntra'].qty += mnBlock.estTotalUnits
    }
    // Now that every chMap[channel].netRev override (Shopify, Flipkart) has been applied, finalize
    // netRevenueCalc as their sum — same number the "All" tab's Net Revenue KPI derives client-side
    // from chMap (AllTab, App.jsx), so the two can never drift apart.
    netRevenueCalc = Object.values(chMap).reduce((s, v) => s + (v.netRev || 0), 0)
    // Patch dailyArr for all-channels chart
    fkBlock.daily.filter(x => x.estimated).forEach(x => {
      const entry = dailyArr.find(d => d.date === x.date)
      if (entry) { entry['Flipkart'] = (entry['Flipkart'] || 0) + x.rev; entry['Flipkart_o'] = (entry['Flipkart_o'] || 0) + x.orders; entry['Flipkart_u'] = (entry['Flipkart_u'] || 0) + x.units }
      else dailyArr.push({ date: x.date, Flipkart: x.rev, Flipkart_o: x.orders, Flipkart_u: x.units })
    })
    mnBlock.daily.filter(x => x.estimated).forEach(x => {
      const entry = dailyArr.find(d => d.date === x.date)
      if (entry) { entry['Myntra'] = (entry['Myntra'] || 0) + x.rev; entry['Myntra_o'] = (entry['Myntra_o'] || 0) + x.orders; entry['Myntra_u'] = (entry['Myntra_u'] || 0) + x.units }
      else dailyArr.push({ date: x.date, Myntra: x.rev, Myntra_o: x.orders, Myntra_u: x.units })
    })
    dailyArr.sort((a, b) => a.date?.localeCompare(b.date))

    // Patch dailyArr _net using each channel's overall netRev/rev ratio from chMap — runs after
    // every chMap override (Shopify/Amazon/Flipkart/Offline) and the Flipkart estimated-days gross
    // patch above, so daily chart values use the same final netRev the KPIs/tables show, not a
    // stale pre-override ratio. Also gives QC channels (Blinkit/Zepto/Instamart), which have no
    // per-day exc_rev, a correct net figure.
    dailyArr.forEach(entry => {
      Object.keys(entry).forEach(k => {
        if (k === 'date' || k.endsWith('_net') || k.endsWith('_o') || k.endsWith('_u')) return
        const ch = k
        const gross = entry[ch] || 0
        if (gross > 0 && chMap[ch]) {
          const ratio = chMap[ch].rev > 0 ? chMap[ch].netRev / chMap[ch].rev : 0
          entry[ch + '_net'] = gross * ratio
        }
      })
    })

    // Builds the By Category / By Product breakdown feeding the Ads tab's Spend Detail tables.
    // platformFilter is null for "All", a single sales-Channel/ads-platform name (e.g. 'Amazon'),
    // or 'D2C' to combine Meta+Google ad spend against Shopify sales (mirrors chMap's D2C row).
    // Only the Flipkart Others-estimate patch applies when Flipkart is in scope (All or 'Flipkart').
    const buildSpendDetail = (platformFilter) => {
      const adsPlatforms = platformFilter === 'D2C' ? ['Meta', 'Google'] : platformFilter ? [platformFilter] : null
      const salesChannels = ['D2C', 'Meta', 'Google'].includes(platformFilter) ? ['Shopify'] : platformFilter ? [platformFilter] : null // Meta/Google ads sell on Shopify (same as the cached path's SAL_CHANS)
      const includesFlipkart = !platformFilter || platformFilter === 'Flipkart'

      // Fold "Sparepart" categories into "Others" — they're a small, miscellaneous bucket
      // that doesn't warrant its own row alongside the real product categories.
      const normCat = cat => (cat || 'Others').trim().toLowerCase().startsWith('sparepart') ? 'Others' : (cat || 'Others').trim()
      const allSalesRows = [...(r.salesCategoryOrders || []), ...(includesFlipkart ? (r.salesCategoryOrdersFk || []) : [])]
      const rows = allSalesRows
        .filter(x => !salesChannels || salesChannels.includes(x.platform))
        .map(x => ({ ...x, category: normCat(x.category) }))
      const adsCB = (r.adsCategoryBreakdown || []).filter(x => !adsPlatforms || adsPlatforms.includes(x.platform))
      // D2 (Suraj 27 Oct): spend not linked to a product — "all products" campaigns (target_type 'all',
      // which the query spreads over every sub-category by revenue share, plus product / category
      // targets that match nothing in the item master) or rows with no product — stays out of the
      // category and product spend (so their ROAS is attributed-only) and is one "Unattributed" line,
      // the same as the cached path. P&L reads adsCategoryBreakdown on its own and still spreads it.
      const isUnattributed = x => x.target_type === 'all' || !x.product_name
      const adCatMapAll = {}
      adsCB.filter(x => !isUnattributed(x)).forEach(x => {
        const cat = normCat(x.category)
        if (!adCatMapAll[cat]) adCatMapAll[cat] = 0
        adCatMapAll[cat] += parseFloat(x.spend) || 0
      })
      // Dec 2026: keyed category||product so every product row stays under the category its spend is
      // counted in by the category table (the old product-only key took the category from the first
      // sales match, or "Others" when the product had no sales in the range).
      const adSubCatMapAll = {}
      adsCB.filter(x => !isUnattributed(x)).forEach(x => {
        const key = `${normCat(x.category)}||${x.product_name.trim()}`
        if (!adSubCatMapAll[key]) adSubCatMapAll[key] = 0
        adSubCatMapAll[key] += parseFloat(x.spend) || 0
      })
      // Ad spend with no product_name at all (platform/account-level spend not tied to
      // any product) — this can't be joined to a sub-category, so it's tracked separately
      // and folded into "Others" below so total spend always reconciles to adCatMapAll.
      let unmatchedProductSpend = 0
      adsCB.filter(isUnattributed).forEach(x => { unmatchedProductSpend += parseFloat(x.spend) || 0 })

      // Shared measures layer — same formula as Shopify/EBO/All tab.
      const netRevOf = row => computeNetRevenueMeasures({
        gross_inc_gst: row.grossRevenue, gross_exc_gst: row.revenue,
        cancel_rev: row.cancelRev, return_rev: row.returnRev, cir_rev: row.cirRev, rto_rev: 0, exch_rev: row.exchRev,
      }).netRevenueExcGst

      // Category-level
      const catMap = {}
      rows.forEach(x => {
        const cat = (x.category || 'Others').trim()
        if (!catMap[cat]) catMap[cat] = { orders: 0, revenue: 0, grossRevenue: 0, cancelRev: 0, returnRev: 0, cirRev: 0, exchRev: 0 }
        catMap[cat].orders += parseFloat(x.orders) || 0
        catMap[cat].revenue += parseFloat(x.revenue) || 0
        catMap[cat].grossRevenue += parseFloat(x.gross_revenue) || 0
        catMap[cat].cancelRev += parseFloat(x.cancel_rev) || 0
        catMap[cat].returnRev += parseFloat(x.return_rev) || 0
        catMap[cat].cirRev += parseFloat(x.cir_rev) || 0
        catMap[cat].exchRev += parseFloat(x.exch_rev) || 0
      })
      const categoryRowsAll = Object.entries(catMap).map(([cat, v]) => ({
        category: cat, spend: adCatMapAll[cat] || 0, revenue: Math.round(v.revenue), netRevenue: Math.round(netRevOf(v)),
        orders: Math.round(v.orders), returns: Math.round(v.returnRev), cancellations: Math.round(v.cancelRev),
        // ROAS = Revenue (Ex GST) ÷ Spend — same definition as the Platform Overview table, not the
        // returns/cancel/CIR-adjusted netRevenue.
        roas: adCatMapAll[cat] > 0 ? v.revenue / adCatMapAll[cat] : 0,
      }))
      // Dec 2026: a category with ad spend but no sales in the range keeps its own row (₹0 revenue) instead of
      // being folded into "Others", so product rows always sit under the same category as their spend and
      // the result does not depend on how far a channel's sales have reported (Flipkart/Myntra lag).
      Object.entries(adCatMapAll).filter(([cat, v]) => !catMap[cat] && v > 0)
        .forEach(([cat, v]) => categoryRowsAll.push({ category: cat, spend: v, revenue: 0, netRevenue: 0, orders: 0, returns: 0, cancellations: 0, roas: 0 }))
      // D2: one "Unattributed" category row (spend only), so no category's ROAS carries it
      if (unmatchedProductSpend > 0) categoryRowsAll.push({ category: 'Unattributed', spend: unmatchedProductSpend, revenue: 0, netRevenue: 0, orders: 0, returns: 0, cancellations: 0, roas: 0 })
      // Flipkart / Myntra late-report estimates have no category / product breakdown: they are NOT
      // put in "Others" here (D3, Suraj 27 Oct). The Ads tab shows them as one labelled row,
      // "Flipkart / Myntra estimate (no product detail)", the same on the cached path; the
      // reconcile target below leaves them out.

      // Sub-category level
      const subCatMap = {}
      const subCatBySubOnly = {} // product_name -> sales stats, ignoring category (fallback join key)
      rows.forEach(x => {
        // Sales rows with no sub_category (mostly the "Others" category bucket) still
        // carry real revenue — fold them into "Unspecified" instead of dropping them,
        // otherwise this revenue silently disappears from the By Product table.
        const subCat = (x.sub_category || '').trim() || 'Unspecified'
        const cat = (x.category || 'Others').trim()
        const key = `${cat}||${subCat}`
        if (!subCatMap[key]) subCatMap[key] = { category: cat, subCategory: subCat, orders: 0, revenue: 0, grossRevenue: 0, cancelRev: 0, returnRev: 0, cirRev: 0, exchRev: 0 }
        subCatMap[key].orders += parseFloat(x.orders) || 0
        subCatMap[key].revenue += parseFloat(x.revenue) || 0
        subCatMap[key].grossRevenue += parseFloat(x.gross_revenue) || 0
        subCatMap[key].cancelRev += parseFloat(x.cancel_rev) || 0
        subCatMap[key].returnRev += parseFloat(x.return_rev) || 0
        subCatMap[key].cirRev += parseFloat(x.cir_rev) || 0
        subCatMap[key].exchRev += parseFloat(x.exch_rev) || 0

        if (!subCatBySubOnly[subCat]) subCatBySubOnly[subCat] = { orders: 0, revenue: 0, grossRevenue: 0, cancelRev: 0, returnRev: 0, cirRev: 0, exchRev: 0 }
        subCatBySubOnly[subCat].orders += parseFloat(x.orders) || 0
        subCatBySubOnly[subCat].revenue += parseFloat(x.revenue) || 0
        subCatBySubOnly[subCat].grossRevenue += parseFloat(x.gross_revenue) || 0
        subCatBySubOnly[subCat].cancelRev += parseFloat(x.cancel_rev) || 0
        subCatBySubOnly[subCat].returnRev += parseFloat(x.return_rev) || 0
        subCatBySubOnly[subCat].cirRev += parseFloat(x.cir_rev) || 0
        subCatBySubOnly[subCat].exchRev += parseFloat(x.exch_rev) || 0
      })

      // Build product rows FROM ad spend (not from sales rows) so every rupee of spend is
      // represented — a sales-driven join silently drops any product_name with no matching
      // sub_category, which is what caused By Product spend to undercount vs the real total.
      const usedSalesKeys = new Set()
      const adKeys = Object.keys(adSubCatMapAll)
      // sales for the same category||product first; else the same product under another sales category
      const salesKeyFor = {}
      adKeys.forEach(k => { if (subCatMap[k]) { salesKeyFor[k] = k; usedSalesKeys.add(k) } })
      adKeys.forEach(k => {
        if (salesKeyFor[k]) return
        const subCat = k.slice(k.indexOf('||') + 2)
        const alt = Object.keys(subCatMap).find(sk => !usedSalesKeys.has(sk) && sk.endsWith(`||${subCat}`))
        if (alt) { salesKeyFor[k] = alt; usedSalesKeys.add(alt) }
      })
      const spendMatchedRows = adKeys.map(k => {
        const subCat = k.slice(k.indexOf('||') + 2)
        const category = k.slice(0, k.indexOf('||'))
        const spend = adSubCatMapAll[k] || 0
        const v = salesKeyFor[k] ? subCatMap[salesKeyFor[k]] : null
        if (v) return {
            category, subCategory: subCat, spend,
            revenue: Math.round(v.revenue), netRevenue: Math.round(netRevOf(v)), orders: Math.round(v.orders),
            returns: Math.round(v.returnRev), cancellations: Math.round(v.cancelRev),
            // ROAS = Revenue (Ex GST) ÷ Spend — matches the Platform Overview definition.
            roas: spend > 0 ? v.revenue / spend : 0,
          }
        return { category, subCategory: subCat, spend, revenue: 0, netRevenue: 0, orders: 0, returns: 0, cancellations: 0, roas: 0 }
      })

      // Sales sub-categories with zero matched ad spend still get a row (spend: 0) for completeness.
      const unspentRows = Object.entries(subCatMap).filter(([k]) => !usedSalesKeys.has(k)).map(([, v]) => ({
        category: v.category, subCategory: v.subCategory, spend: 0,
        revenue: Math.round(v.revenue), netRevenue: Math.round(netRevOf(v)), orders: Math.round(v.orders),
        returns: Math.round(v.returnRev), cancellations: Math.round(v.cancelRev), roas: 0,
      }))

      // Any ad spend with no product_name (platform/account-level) — bucket into Others too.
      const otherSpendRows = unmatchedProductSpend > 0
        ? [{ category: 'Others', subCategory: 'Unattributed', spend: unmatchedProductSpend, revenue: 0, netRevenue: 0, orders: 0, returns: 0, cancellations: 0, roas: 0 }]
        : []

      const subCategoryRowsAll = [...spendMatchedRows, ...unspentRows, ...otherSpendRows]

      // Force exact reconciliation to the KPI card's own revenue number (same chMap source the
      // frontend's Net Revenue / Platform Overview use). The two sides are built from genuinely
      // different queries (item-master category validation, Country='India' filtering, Flipkart's
      // lag-shifted window, etc.) that can never be made to agree to the rupee by construction —
      // rather than let those small structural gaps grow with the date range, plug the residual
      // straight into "Others" so By Category / By Product always foot to the KPI exactly.
      // without the Flipkart / Myntra estimates (their own labelled row in the Ads tab, D3)
      const estOf = c => (c === 'Flipkart' ? fkBlock.estTotalExcRev || 0 : c === 'Myntra' ? mnBlock.estTotalExcRev || 0 : 0)
      const trueRevenue = ['D2C', 'Meta', 'Google'].includes(platformFilter)
        ? (chMap['Shopify']?.excRev || 0)
        : platformFilter
          ? (chMap[platformFilter]?.excRev || 0) - estOf(platformFilter)
          : ['Shopify', 'Amazon', 'Blinkit', 'Zepto', 'Instamart', 'Myntra', 'Flipkart'].reduce((s, c) => s + (chMap[c]?.excRev || 0) - estOf(c), 0)
      const reconcile = (rows) => {
        const currentTotal = rows.reduce((s, x) => s + x.revenue, 0)
        const residual = Math.round(trueRevenue - currentTotal)
        if (Math.abs(residual) < 1) return rows
        const others = rows.find(x => x.category === 'Others' && (rows === categoryRowsAll || x.subCategory === 'Unspecified'))
        if (others) { others.revenue += residual; others.netRevenue += residual }
        else rows.push(rows === categoryRowsAll
          ? { category: 'Others', spend: 0, revenue: residual, netRevenue: residual, orders: 0, returns: 0, cancellations: 0, roas: 0 }
          : { category: 'Others', subCategory: 'Unspecified', spend: 0, revenue: residual, netRevenue: residual, orders: 0, returns: 0, cancellations: 0, roas: 0 })
        return rows
      }
      reconcile(categoryRowsAll)
      reconcile(subCategoryRowsAll)

      return { categoryRows: categoryRowsAll, subCategoryRows: subCategoryRowsAll }
    }

    // prevDailyByChannel fan-out — build per-channel date→rev arrays once, used in 10 places below
    const prevDailyByChannelMap = {}
    ;(r.prevDailyByChannel || []).forEach(x => {
      if (!prevDailyByChannelMap[x.Channel]) prevDailyByChannelMap[x.Channel] = []
      prevDailyByChannelMap[x.Channel].push({ date: x.date, rev: parseFloat(x.rev) || 0 })
    })

    // ── Single source of truth for D2C's resolved RTO/CIR/Cancelled/Exchange revenue (NEW,
    // 2026-10-22) — computed ONCE here and used below to override catMap/subCatMap/skuMap's
    // cancelRev/rtoRev/cirRev/exchRev fields, so Sales (App.jsx, which reads these same maps) and
    // PnL (PnLPage.jsx/PnLFinancialTable.jsx, via netRevenueOf()) can never silently compute two
    // different Return%/Net Revenue numbers for the same D2C SKU/Category/SubCategory/date range
    // again — confirmed explicit requirement 2026-10-22: "ensure we are not duplicating anything."
    // Keyed by (sku, sub_channel) composite, matching resolvedDailySKU's own grain, then summed up
    // to whole-Category/SubCategory totals (applying skuMap's own Mobility-reassignment rule, so
    // the two can never diverge) for catMap/subCatMap's grain.
    //
    // KNOWN, ACCEPTED RESIDUAL GAP (confirmed 2026-10-22, by design, not a bug): shCategory (feeds
    // catMap's gross revenue) has no MasterSKU filter, while shSKU (the source of this resolved
    // override) requires MasterSKU IS NOT NULL — so a tiny slice of D2C gross revenue (~0.01% in
    // live testing — 10-11 orders with a null/blank MasterSKU, a real upstream data-entry gap) has
    // no SKU to resolve a rolling rate against and is left on its own live/raw return rate inside
    // catMap's total. This makes catMap's Category-level Return% differ from the SKU-level true
    // figure by a few hundredths of a percentage point — accepted as negligible rather than
    // fabricating a SKU for revenue that genuinely has none recorded.
    // skuMap/catMap/subCatMap (via shSKU, which carries Category) reassign any 'mobility'
    // subChannelRows entry whose product Category ISN'T Mobility/Sparepart into 'myfrido' — an
    // order-level SubChannel='Mobility' tag can carry a non-Mobility product (e.g. a Mobility-
    // storefront customer buying a pillow). shDailySKU has no Category column to apply that same
    // rule directly, so build a sku -> primary-Category lookup from shSKU (same source skuMap
    // already uses) and apply the identical reassignment here, so resolvedDailySKU's subChannel
    // split can never diverge from skuMap/catMap/subCatMap's (confirmed live 2026-10-22: a ~0.06pp
    // Return% gap existed between the two before this fix, from Mobility-tagged non-Mobility rows
    // counted under 'mobility' in one map and 'myfrido' in the other).
    const skuPrimaryCategory = {}
    ;(r.shSKU || []).forEach(x => { if (!skuPrimaryCategory[x.sku]) skuPrimaryCategory[x.sku] = x.Category || 'Others' })
    const reassignSubCh = (sku, subCh) => {
      if (subCh !== 'mobility') return subCh
      const cat = skuPrimaryCategory[sku]
      return (cat && cat !== 'Mobility' && !/^sparepart/i.test(cat)) ? 'myfrido' : subCh
    }
    const shResolvedForMaps = resolveDailySkuComponents(
      (r.shDailySKU || []).map(x => { const subChannel = reassignSubCh(x.sku, (x.sub_channel || '').toLowerCase()); return { skuKey: `${x.sku}::${subChannel}`, sku: x.sku, subChannel, category: x.category || 'Others', subCategory: x.subcategory || 'Others', order_date: x.date, gross_inc_gst: x.rev, units: x.units, rto_rev: x.rto_rev, cir_rev: x.cir_rev, cancel_rev: x.cancel_rev, exchange_rev: x.exchange_rev } }),
      buildRollingRateMap((r.shComponentRateMature || []).map(x => { const subChannel = reassignSubCh(x.sku, (x.sub_channel || '').toLowerCase()); return { ...x, skuKey: `${x.sku}::${subChannel}` } }), CHANNEL_COMPONENTS.shopify, x => x.skuKey),
      CHANNEL_COMPONENTS.shopify,
      x => x.skuKey,
    )
    // Per-component units (rtoUnits/cirUnits/cancelUnits/exchUnits) alongside each component's
    // revenue (confirmed 2026-10-22: "cir_units = resolved_cir%*units, rto_units =
    // resolved_rto%*units.. etc.. so we have to now go like this") — each resolved independently
    // the SAME way its revenue counterpart already is (live rate on mature days, rolling-30d rate
    // on immature days), not one blended returnUnits total. returnUnits (the isReturn-only
    // components summed) is kept too, for callers that just need the netUnits total.
    const shResolvedBySkuSubCh = {} // key: 'sku::subchannel' -> { rtoRev, cirRev, cancelRev, exchRev, rtoUnits, cirUnits, cancelUnits, exchUnits, returnUnits }
    shResolvedForMaps.forEach(row => {
      const key = `${row.sku}::${row.subChannel}`
      const e = shResolvedBySkuSubCh[key] || (shResolvedBySkuSubCh[key] = { rtoRev: 0, cirRev: 0, cancelRev: 0, exchRev: 0, rtoUnits: 0, cirUnits: 0, cancelUnits: 0, exchUnits: 0, returnUnits: 0 })
      e.rtoRev += row.components?.rto?.rev || 0
      e.cirRev += row.components?.cir?.rev || 0
      e.cancelRev += row.components?.cancel?.rev || 0
      e.exchRev += row.components?.exchange?.rev || 0
      e.rtoUnits += row.components?.rto?.units || 0
      e.cirUnits += row.components?.cir?.units || 0
      e.cancelUnits += row.components?.cancel?.units || 0
      e.exchUnits += row.components?.exchange?.units || 0
      e.returnUnits += row.resolvedReturnUnits || 0
    })
    // skuSubChGross: a SKU's resolved total is per (sku, subChannel) — a COARSER grain than shSKU's
    // own (Category, SubCategory, SubChannel, MasterSKU) rows, so a SKU with 2+ such rows (e.g.
    // split across SubCategory due to miscategorization) must have its resolved total distributed
    // proportionally by each row's own gross-revenue share, computed once here and reused by both
    // shResolvedByCatSubCat below and skuMap's own build loop further down.
    const skuSubChGross = {}
    ;(r.shSKU || []).forEach(x => {
      const subCh = reassignSubCh(x.sku, (x.SubChannel||'').toLowerCase())
      const key = `${x.sku}::${subCh}`
      skuSubChGross[key] = (skuSubChGross[key] || 0) + (parseFloat(x.rev)||0)
    })
    const shResolvedByCatSubCat = {} // key: 'Category' or 'Category::SubCategory' -> { rtoRev, cirRev, cancelRev, exchRev, rtoUnits, cirUnits, cancelUnits, exchUnits, returnUnits }
    ;(r.shSKU || []).forEach(x => {
      const cat = x.Category || 'Others', sc = x.SubCategory || 'Others', sku = x.sku
      const subCh = reassignSubCh(sku, (x.SubChannel || '').toLowerCase())
      const key = `${sku}::${subCh}`
      const resolved = shResolvedBySkuSubCh[key]
      if (!resolved) return
      // Confirmed bug fix 2026-10-22: the full resolved total was previously added on EVERY shSKU
      // row for this (sku, subChannel), double/triple-counting any SKU with 2+ rows (e.g. split
      // across SubCategory) — catMap/subCatMap showed ₹40.19L more returnRev than the correctly
      // de-duplicated skuMap for the identical date range (concentrated in Pillows/Cushions/
      // Personal Care/Mattress Topper). Same proportional-share fix as skuMap's own build loop below.
      const rowGross = parseFloat(x.rev)||0
      const share = skuSubChGross[key] > 0 ? rowGross / skuSubChGross[key] : 0
      const catAcc = shResolvedByCatSubCat[cat] || (shResolvedByCatSubCat[cat] = { rtoRev: 0, cirRev: 0, cancelRev: 0, exchRev: 0, rtoUnits: 0, cirUnits: 0, cancelUnits: 0, exchUnits: 0, returnUnits: 0 })
      catAcc.rtoRev += resolved.rtoRev*share; catAcc.cirRev += resolved.cirRev*share; catAcc.cancelRev += resolved.cancelRev*share; catAcc.exchRev += resolved.exchRev*share
      catAcc.rtoUnits += resolved.rtoUnits*share; catAcc.cirUnits += resolved.cirUnits*share; catAcc.cancelUnits += resolved.cancelUnits*share; catAcc.exchUnits += resolved.exchUnits*share; catAcc.returnUnits += resolved.returnUnits*share
      const subCatKey = `${cat}::${sc}`
      const subCatAcc = shResolvedByCatSubCat[subCatKey] || (shResolvedByCatSubCat[subCatKey] = { rtoRev: 0, cirRev: 0, cancelRev: 0, exchRev: 0, rtoUnits: 0, cirUnits: 0, cancelUnits: 0, exchUnits: 0, returnUnits: 0 })
      subCatAcc.rtoRev += resolved.rtoRev*share; subCatAcc.cirRev += resolved.cirRev*share; subCatAcc.cancelRev += resolved.cancelRev*share; subCatAcc.exchRev += resolved.exchRev*share
      subCatAcc.rtoUnits += resolved.rtoUnits*share; subCatAcc.cirUnits += resolved.cirUnits*share; subCatAcc.cancelUnits += resolved.cancelUnits*share; subCatAcc.exchUnits += resolved.exchUnits*share; subCatAcc.returnUnits += resolved.returnUnits*share
    })

    // ── Amazon Seller Central — single source of truth for Category/SubCategory/SKU tables (NEW,
    // 2026-10-22, confirmed bug fix) — amzSCSubCatChannel/amzSCSKUChannel (raw, FBA/MFN-split
    // queries) previously fed subCatChannel/skuChannel directly with unresolved Order_Status sums,
    // while the KPI card already read the resolved amzSCDailyNetBySKU-based engine — confirmed
    // live: Sales tab KPI showed 16.8% Return%, the Category table beneath it (and PnL, which reads
    // the same subCatChannel) showed 12.8%, for the identical date range. amzSCDailyNetBySKU has no
    // FBA/MFN split, so the resolved per-SKU total is distributed across a SKU's FBA/MFN rows by
    // each row's own share of that SKU's combined gross revenue (same proportional-share pattern as
    // D2C's skuMap fix, needed since amzSCSKUChannel can have 2 rows per SKU — one per channel).
    const amzSCResolvedForMaps = resolveDailySkuComponents(
      (r.amzSCDailyNetBySKU || []).map(x => ({ sku: x.sku, order_date: x.order_date, category: x.category || 'Others', subCategory: x.subcategory || 'Others', gross_inc_gst: x.gross, units: x.units, rto_rev: x.rto_rev, return_rev: x.return_rev, cir_rev: x.cir_rev, cancel_rev: x.cancel_rev })),
      buildRollingRateMap(r.amzSCComponentRateMature || [], CHANNEL_COMPONENTS.amazonSC),
      CHANNEL_COMPONENTS.amazonSC,
    )
    // Per-component units (rtoUnits/cirUnits/cancelUnits — Amazon SC has no Exchange status)
    // alongside revenue (confirmed 2026-10-22, same pattern as D2C/EBO).
    const amzSCResolvedBySku = {} // sku -> { rtoRev, returnRev, cirRev, cancelRev, rtoUnits, cirUnits, cancelUnits, returnUnits }
    amzSCResolvedForMaps.forEach(row => {
      const e = amzSCResolvedBySku[row.sku] || (amzSCResolvedBySku[row.sku] = { rtoRev: 0, returnRev: 0, cirRev: 0, cancelRev: 0, rtoUnits: 0, cirUnits: 0, cancelUnits: 0, returnUnits: 0 })
      e.rtoRev += row.components?.rto?.rev || 0
      e.returnRev += row.components?.return?.rev || 0
      e.cirRev += row.components?.cir?.rev || 0
      e.cancelRev += row.components?.cancel?.rev || 0
      e.rtoUnits += row.components?.rto?.units || 0
      e.cirUnits += row.components?.cir?.units || 0
      e.cancelUnits += row.components?.cancel?.units || 0
      // returnUnits is the GRAND TOTAL of every isReturn component (resolvedReturnUnits) — this is
      // intentional and safe here: the only consumer of amzSCResolvedBySku.returnUnits is the single
      // combined `returnedUnits` field in catChannel/subCatChannel/skuChannel below, never summed
      // alongside rtoUnits/cirUnits/cancelUnits (those stay unused dead fields for now, kept for a
      // future per-component SnD cost formula). Contrast with Myntra, where returnUnits previously
      // held this same grand total AND was summed together with cancelUnits/rtoUnits/cirUnits by a
      // downstream consumer (simpleSubCatOf in PnLPage.jsx) — a genuine double-count there, fixed
      // to use the Return-status-only component instead. Not the same bug here.
      e.returnUnits += row.resolvedReturnUnits || 0
    })
    const amzSCResolvedByCatSubCat = {} // 'Category' or 'Category::SubCategory' -> same shape, SKU-deduped
    amzSCResolvedForMaps.forEach(row => {
      const cat = row.category || 'Others', sc = row.subCategory || 'Others'
      const resolved = amzSCResolvedBySku[row.sku]
      if (!resolved) return
      const catAcc = amzSCResolvedByCatSubCat[cat] || (amzSCResolvedByCatSubCat[cat] = { rtoRev: 0, returnRev: 0, cirRev: 0, cancelRev: 0, rtoUnits: 0, cirUnits: 0, cancelUnits: 0, returnUnits: 0, _seen: new Set() })
      const subCatKey = `${cat}::${sc}`
      const subCatAcc = amzSCResolvedByCatSubCat[subCatKey] || (amzSCResolvedByCatSubCat[subCatKey] = { rtoRev: 0, returnRev: 0, cirRev: 0, cancelRev: 0, rtoUnits: 0, cirUnits: 0, cancelUnits: 0, returnUnits: 0, _seen: new Set() })
      if (!catAcc._seen.has(row.sku)) { catAcc._seen.add(row.sku); catAcc.rtoRev += resolved.rtoRev; catAcc.returnRev += resolved.returnRev; catAcc.cirRev += resolved.cirRev; catAcc.cancelRev += resolved.cancelRev; catAcc.rtoUnits += resolved.rtoUnits; catAcc.cirUnits += resolved.cirUnits; catAcc.cancelUnits += resolved.cancelUnits; catAcc.returnUnits += resolved.returnUnits }
      if (!subCatAcc._seen.has(row.sku)) { subCatAcc._seen.add(row.sku); subCatAcc.rtoRev += resolved.rtoRev; subCatAcc.returnRev += resolved.returnRev; subCatAcc.cirRev += resolved.cirRev; subCatAcc.cancelRev += resolved.cancelRev; subCatAcc.rtoUnits += resolved.rtoUnits; subCatAcc.cirUnits += resolved.cirUnits; subCatAcc.cancelUnits += resolved.cancelUnits; subCatAcc.returnUnits += resolved.returnUnits }
    })

    // ── Amazon Vendor Central — single source of truth for Category/SubCategory/SKU tables (NEW,
    // 2026-10-22, confirmed bug fix) — amzVCMatrix.catData/subCatData/skuData previously used their
    // own raw vcReturnsSelectFragment()-based return_rev, unresolved. Single Return-only component,
    // no FBA/MFN-style channel split, so no proportional-share distribution needed here.
    const amzVCResolvedForMaps = resolveDailySkuComponents(
      (r.amzVCDailySKUComponents || []).map(x => ({ sku: x.sku, order_date: x.order_date, category: x.category || 'Others', subCategory: x.subcategory || 'Others', gross_inc_gst: x.gross_inc_gst, units: x.units, return_rev: x.return_rev })),
      buildRollingRateMap(r.amzVCComponentRateMature || [], CHANNEL_COMPONENTS.amazonVC),
      CHANNEL_COMPONENTS.amazonVC,
    )
    // returnUnits tracked alongside returnRev (confirmed 2026-10-22, same per-component resolved-
    // units pattern — VC has only one component, Return, so returnUnits IS its resolved units).
    const amzVCResolvedBySku = {} // sku -> { returnRev, returnUnits }
    amzVCResolvedForMaps.forEach(row => {
      const e = amzVCResolvedBySku[row.sku] || (amzVCResolvedBySku[row.sku] = { returnRev: 0, returnUnits: 0 })
      e.returnRev += row.components?.return?.rev || 0
      e.returnUnits += row.resolvedReturnUnits || 0
    })
    const amzVCResolvedByCatSubCat = {} // 'Category' or 'Category::SubCategory' -> {returnRev, returnUnits}, SKU-deduped
    amzVCResolvedForMaps.forEach(row => {
      const cat = row.category || 'Others', sc = row.subCategory || 'Others'
      const resolved = amzVCResolvedBySku[row.sku]
      if (!resolved) return
      if (!amzVCResolvedByCatSubCat[cat]) amzVCResolvedByCatSubCat[cat] = { returnRev: 0, returnUnits: 0, _seen: new Set() }
      const subCatKey = `${cat}::${sc}`
      if (!amzVCResolvedByCatSubCat[subCatKey]) amzVCResolvedByCatSubCat[subCatKey] = { returnRev: 0, returnUnits: 0, _seen: new Set() }
      if (!amzVCResolvedByCatSubCat[cat]._seen.has(row.sku)) { amzVCResolvedByCatSubCat[cat]._seen.add(row.sku); amzVCResolvedByCatSubCat[cat].returnRev += resolved.returnRev; amzVCResolvedByCatSubCat[cat].returnUnits += resolved.returnUnits }
      if (!amzVCResolvedByCatSubCat[subCatKey]._seen.has(row.sku)) { amzVCResolvedByCatSubCat[subCatKey]._seen.add(row.sku); amzVCResolvedByCatSubCat[subCatKey].returnRev += resolved.returnRev; amzVCResolvedByCatSubCat[subCatKey].returnUnits += resolved.returnUnits }
    })

    // ── Flipkart — single source of truth for Category/SubCategory/SKU tables (NEW, 2026-10-22,
    // confirmed bug fix) — fk.subCategories/skuMatrix previously used their own raw returnRev
    // (from fkSubCategory/fkSKUMatrix), unresolved, confirmed live: KPI card 26.5% Return% vs
    // Category table's 16.3% for the same date range. No SKU spans multiple Category/SubCategory
    // in live data (confirmed), so the per-SKU resolved total is summed once per bucket, no
    // proportional-share distribution needed (Flipkart's FBF/NON-FBF split happens one level
    // below SKU, inside fkSubCategory/fkSKUMatrix's own `sub` rows, which this override doesn't
    // touch — only returnRev is replaced, rev/units/orders stay exactly as queried).
    const fkResolvedForMaps = resolveDailySkuComponents(
      (r.fkDailySKUComponents || []).map(x => ({ sku: x.sku, order_date: x.order_date, category: x.category || 'Others', subCategory: x.subcategory || 'Others', gross_inc_gst: x.gross_inc_gst, units: x.units, rto_rev: x.rto_rev, return_rev: x.return_rev, cir_rev: x.cir_rev, cancel_rev: x.cancel_rev })),
      buildRollingRateMap(r.fkComponentRateMature || [], CHANNEL_COMPONENTS.flipkart),
      CHANNEL_COMPONENTS.flipkart,
    )
    // Tracks cancelRev and returnRev (RTO+Return+CIR combined, Flipkart's existing convention)
    // SEPARATELY — confirmed bug fix 2026-10-22: PnL's fkSubCatData computed its OWN independent
    // cancelRev as `rev - deliveredRev`, a stale pre-resolved-engine formula never updated when
    // returnRev was fixed, producing a 6x-inflated Cancellation figure (₹39.3L vs the resolved
    // engine's real ₹6.39L for the same date range) that silently fed Returns%/Net Revenue even
    // after returnRev itself was correctly resolved — caught via "do u see the difference" (PnL
    // showed 36.1% Returns vs Sales tab's correct 22.3% for the identical Flipkart/date range).
    // cancelUnits/returnUnits (RTO+Return+CIR units combined, same convention as returnRev) added
    // alongside (confirmed 2026-10-22, per-component resolved units).
    const fkResolvedBySku = {} // sku -> {cancelRev, returnRev, cancelUnits, returnUnits}
    fkResolvedForMaps.forEach(row => {
      const e = fkResolvedBySku[row.sku] || (fkResolvedBySku[row.sku] = { cancelRev: 0, returnRev: 0, cancelUnits: 0, returnUnits: 0 })
      e.cancelRev += row.components?.cancel?.rev || 0
      e.returnRev += (row.components?.rto?.rev || 0) + (row.components?.return?.rev || 0) + (row.components?.cir?.rev || 0)
      e.cancelUnits += row.components?.cancel?.units || 0
      e.returnUnits += (row.components?.rto?.units || 0) + (row.components?.return?.units || 0) + (row.components?.cir?.units || 0)
    })
    const fkResolvedByCatSubCat = {} // 'Category' or 'Category::SubCategory' -> {cancelRev, returnRev, cancelUnits, returnUnits}, SKU-deduped
    fkResolvedForMaps.forEach(row => {
      const cat = row.category || 'Others', sc = row.subCategory || 'Others'
      const resolved = fkResolvedBySku[row.sku]
      if (!resolved) return
      if (!fkResolvedByCatSubCat[cat]) fkResolvedByCatSubCat[cat] = { cancelRev: 0, returnRev: 0, cancelUnits: 0, returnUnits: 0, _seen: new Set() }
      const subCatKey = `${cat}::${sc}`
      if (!fkResolvedByCatSubCat[subCatKey]) fkResolvedByCatSubCat[subCatKey] = { cancelRev: 0, returnRev: 0, cancelUnits: 0, returnUnits: 0, _seen: new Set() }
      if (!fkResolvedByCatSubCat[cat]._seen.has(row.sku)) { fkResolvedByCatSubCat[cat]._seen.add(row.sku); fkResolvedByCatSubCat[cat].cancelRev += resolved.cancelRev; fkResolvedByCatSubCat[cat].returnRev += resolved.returnRev; fkResolvedByCatSubCat[cat].cancelUnits += resolved.cancelUnits; fkResolvedByCatSubCat[cat].returnUnits += resolved.returnUnits }
      if (!fkResolvedByCatSubCat[subCatKey]._seen.has(row.sku)) { fkResolvedByCatSubCat[subCatKey]._seen.add(row.sku); fkResolvedByCatSubCat[subCatKey].cancelRev += resolved.cancelRev; fkResolvedByCatSubCat[subCatKey].returnRev += resolved.returnRev; fkResolvedByCatSubCat[subCatKey].cancelUnits += resolved.cancelUnits; fkResolvedByCatSubCat[subCatKey].returnUnits += resolved.returnUnits }
    })

    // ── Myntra — single source of truth for Category/SubCategory/SKU tables (NEW, 2026-10-22,
    // confirmed bug fix) — mn.subCategories previously used its own raw cancel/rto/cir/return_rev
    // sums, unresolved, confirmed live: KPI card 19.4% Return% vs Category table's 14.6% for the
    // same date range. SKU-level (mnSKUMatrix) is NOW also covered — it used to group by
    // ChannelSKUCode (no overlap with this resolved engine's MasterSKU identity, so every SKU row
    // showed a flat 0% Cancellation/RTO/CIR/Returns), switched to MasterSKU (same query fix,
    // confirmed revenue total unchanged) so the per-SKU resolved override below can actually join.
    const mnResolvedForMaps = resolveDailySkuComponents(
      (r.mnDailySKUComponents || []).map(x => ({ sku: x.sku, order_date: x.order_date, category: x.category || 'Others', subCategory: x.subcategory || 'Others', gross_inc_gst: x.gross_inc_gst, units: x.units, rto_rev: x.rto_rev, return_rev: x.return_rev, cir_rev: x.cir_rev, cancel_rev: x.cancel_rev })),
      buildRollingRateMap(r.mnComponentRateMature || [], CHANNEL_COMPONENTS.myntra),
      CHANNEL_COMPONENTS.myntra,
    )
    // Per-component units alongside revenue (confirmed 2026-10-22, same pattern as other channels).
    const mnResolvedBySku = {} // sku -> {cancelRev, rtoRev, cirRev, returnRev, cancelUnits, rtoUnits, cirUnits, returnUnits}
    mnResolvedForMaps.forEach(row => {
      const e = mnResolvedBySku[row.sku] || (mnResolvedBySku[row.sku] = { cancelRev: 0, rtoRev: 0, cirRev: 0, returnRev: 0, cancelUnits: 0, rtoUnits: 0, cirUnits: 0, returnUnits: 0 })
      e.cancelRev += row.components?.cancel?.rev || 0
      e.rtoRev += row.components?.rto?.rev || 0
      e.cirRev += row.components?.cir?.rev || 0
      e.returnRev += row.components?.return?.rev || 0
      e.cancelUnits += row.components?.cancel?.units || 0
      e.rtoUnits += row.components?.rto?.units || 0
      e.cirUnits += row.components?.cir?.units || 0
      // returnUnits is the Return-STATUS-only component (components.return.units), matching
      // returnRev's own convention above — NOT resolvedReturnUnits (the grand total of every
      // isReturn component), which would double-count cancelUnits/rtoUnits/cirUnits when all four
      // fields are summed together downstream (confirmed bug fix 2026-10-22: Myntra's categories/
      // subCategories/skuMatrix showed 24.7-25.0% return-unit rate vs the correct resolvedDailySKU
      // rate of 18.9% for the same range).
      e.returnUnits += row.components?.return?.units || 0
    })
    const mnResolvedByCatSubCat = {} // 'Category' or 'Category::SubCategory' -> same shape as mnResolvedBySku
    mnResolvedForMaps.forEach(row => {
      const cat = row.category || 'Others', sc = row.subCategory || 'Others'
      ;[cat, `${cat}::${sc}`].forEach(key => {
        const e = mnResolvedByCatSubCat[key] || (mnResolvedByCatSubCat[key] = { cancelRev: 0, rtoRev: 0, cirRev: 0, returnRev: 0, cancelUnits: 0, rtoUnits: 0, cirUnits: 0, returnUnits: 0 })
        e.cancelRev += row.components?.cancel?.rev || 0
        e.rtoRev += row.components?.rto?.rev || 0
        e.cirRev += row.components?.cir?.rev || 0
        e.returnRev += row.components?.return?.rev || 0
        e.cancelUnits += row.components?.cancel?.units || 0
        e.rtoUnits += row.components?.rto?.units || 0
        e.cirUnits += row.components?.cir?.units || 0
        // returnUnits = Return-status-only component (matches returnRev's convention) — see
        // mnResolvedBySku's note above for why this must not be resolvedReturnUnits.
        e.returnUnits += row.components?.return?.units || 0
      })
    })

    // ── CRED / Firstcry — single source of truth for Category/SubCategory/SKU tables (NEW,
    // 2026-10-22, confirmed bug fix) — cr/fc.categories/subCategories/skuMatrix previously used
    // their own raw cancel/return_rev sums, unresolved. Both share the same MasterSKU identity
    // between their *DailySKUComponents and *SKUMatrix queries, so SKU-level override applies
    // directly (no proportional distribution needed — no FBA/MFN-style sub-split for either).
    const crResolvedForMaps = resolveDailySkuComponents(
      (r.crDailySKUComponents || []).map(x => ({ sku: x.sku, order_date: x.order_date, category: x.category || 'Others', subCategory: x.subcategory || 'Others', gross_inc_gst: x.gross_inc_gst, units: x.units, return_rev: x.return_rev, cancel_rev: x.cancel_rev })),
      buildRollingRateMap(r.crComponentRateMature || [], CHANNEL_COMPONENTS.cred),
      CHANNEL_COMPONENTS.cred,
    )
    // Per-component units alongside revenue (confirmed 2026-10-22, same pattern as other channels).
    const crResolvedBySku = {} // sku -> {cancelRev, returnRev, cancelUnits, returnUnits}
    crResolvedForMaps.forEach(row => {
      const e = crResolvedBySku[row.sku] || (crResolvedBySku[row.sku] = { cancelRev: 0, returnRev: 0, cancelUnits: 0, returnUnits: 0 })
      e.cancelRev += row.components?.cancel?.rev || 0
      e.returnRev += row.components?.return?.rev || 0
      e.cancelUnits += row.components?.cancel?.units || 0
      e.returnUnits += row.components?.return?.units || 0
    })
    const crResolvedByCatSubCat = {} // 'Category' or 'Category::SubCategory' -> same shape as crResolvedBySku, SKU-deduped
    crResolvedForMaps.forEach(row => {
      const cat = row.category || 'Others', sc = row.subCategory || 'Others'
      const resolved = crResolvedBySku[row.sku]
      if (!resolved) return
      if (!crResolvedByCatSubCat[cat]) crResolvedByCatSubCat[cat] = { cancelRev: 0, returnRev: 0, cancelUnits: 0, returnUnits: 0, _seen: new Set() }
      const subCatKey = `${cat}::${sc}`
      if (!crResolvedByCatSubCat[subCatKey]) crResolvedByCatSubCat[subCatKey] = { cancelRev: 0, returnRev: 0, cancelUnits: 0, returnUnits: 0, _seen: new Set() }
      if (!crResolvedByCatSubCat[cat]._seen.has(row.sku)) { crResolvedByCatSubCat[cat]._seen.add(row.sku); crResolvedByCatSubCat[cat].cancelRev += resolved.cancelRev; crResolvedByCatSubCat[cat].returnRev += resolved.returnRev; crResolvedByCatSubCat[cat].cancelUnits += resolved.cancelUnits; crResolvedByCatSubCat[cat].returnUnits += resolved.returnUnits }
      if (!crResolvedByCatSubCat[subCatKey]._seen.has(row.sku)) { crResolvedByCatSubCat[subCatKey]._seen.add(row.sku); crResolvedByCatSubCat[subCatKey].cancelRev += resolved.cancelRev; crResolvedByCatSubCat[subCatKey].returnRev += resolved.returnRev; crResolvedByCatSubCat[subCatKey].cancelUnits += resolved.cancelUnits; crResolvedByCatSubCat[subCatKey].returnUnits += resolved.returnUnits }
    })

    // Firstcry's resolved maps and payload object, as one function so the markets reported exactly like it
    // (Nykaa, Scapia: src/config/mirrorMarkets.js) get the very same object from their own rows.
    // `r` here is the query results with that market's rows under Firstcry's keys (asFirstcryRows).
    const firstcryObject = (r, channel) => {
      const fcResolvedForMaps = resolveDailySkuComponents(
        (r.fcDailySKUComponents || []).map(x => ({ sku: x.sku, order_date: x.order_date, category: x.category || 'Others', subCategory: x.subcategory || 'Others', gross_inc_gst: x.gross_inc_gst, units: x.units, return_rev: x.return_rev, cancel_rev: x.cancel_rev })),
        buildRollingRateMap(r.fcComponentRateMature || [], CHANNEL_COMPONENTS.firstcry),
        CHANNEL_COMPONENTS.firstcry,
      )
      const fcResolvedBySku = {} // sku -> {cancelRev, returnRev, cancelUnits, returnUnits}
      fcResolvedForMaps.forEach(row => {
        const e = fcResolvedBySku[row.sku] || (fcResolvedBySku[row.sku] = { cancelRev: 0, returnRev: 0, cancelUnits: 0, returnUnits: 0 })
        e.cancelRev += row.components?.cancel?.rev || 0
        e.returnRev += row.components?.return?.rev || 0
        e.cancelUnits += row.components?.cancel?.units || 0
        e.returnUnits += row.components?.return?.units || 0
      })
      const fcResolvedByCatSubCat = {} // 'Category' or 'Category::SubCategory' -> same shape as fcResolvedBySku, SKU-deduped
      fcResolvedForMaps.forEach(row => {
        const cat = row.category || 'Others', sc = row.subCategory || 'Others'
        const resolved = fcResolvedBySku[row.sku]
        if (!resolved) return
        if (!fcResolvedByCatSubCat[cat]) fcResolvedByCatSubCat[cat] = { cancelRev: 0, returnRev: 0, cancelUnits: 0, returnUnits: 0, _seen: new Set() }
        const subCatKey = `${cat}::${sc}`
        if (!fcResolvedByCatSubCat[subCatKey]) fcResolvedByCatSubCat[subCatKey] = { cancelRev: 0, returnRev: 0, cancelUnits: 0, returnUnits: 0, _seen: new Set() }
        if (!fcResolvedByCatSubCat[cat]._seen.has(row.sku)) { fcResolvedByCatSubCat[cat]._seen.add(row.sku); fcResolvedByCatSubCat[cat].cancelRev += resolved.cancelRev; fcResolvedByCatSubCat[cat].returnRev += resolved.returnRev; fcResolvedByCatSubCat[cat].cancelUnits += resolved.cancelUnits; fcResolvedByCatSubCat[cat].returnUnits += resolved.returnUnits }
        if (!fcResolvedByCatSubCat[subCatKey]._seen.has(row.sku)) { fcResolvedByCatSubCat[subCatKey]._seen.add(row.sku); fcResolvedByCatSubCat[subCatKey].cancelRev += resolved.cancelRev; fcResolvedByCatSubCat[subCatKey].returnRev += resolved.returnRev; fcResolvedByCatSubCat[subCatKey].cancelUnits += resolved.cancelUnits; fcResolvedByCatSubCat[subCatKey].returnUnits += resolved.returnUnits }
      })
      return {
        // ── Resolved per-component Return Revenue/Net Revenue, SKU x day grain (NEW, additive,
        // 2026-10-22) — Firstcry has only a Return status, single-component resolution.
        resolvedDailySKU: fcResolvedForMaps,
        // Shared measures layer — same formula as Shopify/EBO/Amazon SC/All tab.
        netCalc: (() => {
          const m = computeNetRevenueMeasures(r.fcTotals?.[0] || {})
          return { gross: m.grossIncGst, excRev: m.grossExcGst, cancelRev: m.cancelRev, returnRev: m.returnRev, cirRev: m.cirRev, rtoRev: m.rtoRev, netRev: m.netRevenueExcGst, gstCollected: m.gstAmount }
        })(),
        prevNetCalc: (() => { const m = computeNetRevenueMeasures(r.prevFc?.[0] || {}); return { netRev: m.netRevenueExcGst, gstCollected: m.gstAmount } })(),
        prevRev: parseFloat(r.prevFc?.[0]?.rev) || 0,
        prevExcRev: parseFloat(r.prevFc?.[0]?.exc_rev) || 0,
        prevOrders: parseInt(r.prevFc?.[0]?.orders) || 0,
        prevUnits: parseInt(r.prevFc?.[0]?.units) || 0,
        prevSkus: parseInt(r.prevFc?.[0]?.skus) || 0,
        prevCities: parseInt(r.prevFc?.[0]?.cities) || 0,
        prevDaily: prevDailyByChannelMap[channel] || [],
        totals: r.fcTotals?.[0] ? { orders: parseInt(r.fcTotals[0].orders)||0, units: parseInt(r.fcTotals[0].units)||0, rev: parseFloat(r.fcTotals[0].rev)||0, excRev: parseFloat(r.fcTotals[0].exc_rev)||0, skus: parseInt(r.fcTotals[0].skus)||0, cities: parseInt(r.fcTotals[0].cities)||0, days: parseInt(r.fcTotals[0].days)||0 } : {},
        daily: (r.fcDaily || []).map(x => ({ date: x.date, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        skus: (r.fcSKUs || []).map(x => ({ sku: x.sku, name: x.sku_name, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0 })),
        // cancelRev/returnRev added to categories and overridden on subCategories/skuMatrix from
        // fcResolvedByCatSubCat/fcResolvedBySku (built above, same resolved engine as
        // resolvedDailySKU) — confirmed bug fix 2026-10-22. categories/skuMatrix previously had no
        // cancelRev/returnRev fields at all.
        categories: (r.fcCategories || []).map(x => { const resolved = fcResolvedByCatSubCat[x.category]; return { category: x.category, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, cancelRev: resolved?.cancelRev ?? 0, returnRev: resolved?.returnRev ?? 0, cancelUnits: resolved?.cancelUnits ?? 0, returnUnits: resolved?.returnUnits ?? 0 } }),
        subCategories: (r.fcSubCategories || []).map(x => { const resolved = fcResolvedByCatSubCat[`${x.category}::${x.subcategory}`]; return { category: x.category, subcategory: x.subcategory, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, cancelRev: resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0), rtoRev: parseFloat(x.rto_rev)||0, cirRev: parseFloat(x.cir_rev)||0, returnRev: resolved?.returnRev ?? (parseFloat(x.return_rev)||0), cancelUnits: resolved?.cancelUnits ?? 0, returnUnits: resolved?.returnUnits ?? 0 } }),
        skuMatrix: (() => { const m = {}; (r.fcSKUMatrix||[]).forEach(x => { const cat=x.category||'Others', sc=x.subcategory||'Others', sku=x.sku; const resolved = fcResolvedBySku[sku]; if(!m[cat])m[cat]={}; if(!m[cat][sc])m[cat][sc]={}; m[cat][sc][sku]={rev:parseFloat(x.rev)||0,excRev:parseFloat(x.exc_rev)||0,units:parseInt(x.units)||0,orders:parseInt(x.orders)||0,cancelRev:resolved?.cancelRev ?? 0,returnRev:resolved?.returnRev ?? 0,cancelUnits:resolved?.cancelUnits ?? 0,returnUnits:resolved?.returnUnits ?? 0} }); return m })(),
        states: (r.fcStates || []).map(x => ({ state: x.state, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, returnRev: parseFloat(x.return_rev)||0 })),
        statePrevMap: Object.fromEntries((r.fcStatesPrev || []).map(x => [x.state, parseFloat(x.rev)||0])),
        stateTotal: (r.fcStates||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        cityTotal: (r.fcCities||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        catPrevMap: Object.fromEntries((r.fcCatPrev || []).map(x => [x.category, parseFloat(x.rev)||0])),
        subCatPrevMap: (r.fcSubCatPrev || []).reduce((m,x) => { m[`${x.category}::${x.subcategory}`] = parseFloat(x.rev)||0; return m }, {}),
        status: (r.fcStatus || []).map(x => ({ status: x.status, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })),
        cities: (r.fcCities || []).map(x => ({ city: x.city, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, returnRev: parseFloat(x.return_rev)||0 })),
        cityPrevMap: Object.fromEntries((r.fcCitiesPrev || []).map(x => [x.city, parseFloat(x.rev)||0])),
        regionRows: (r.fcRegion || []).map(x => ({ name: x.region, region: x.region, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
        tierRows: (r.fcTier || []).map(x => ({ name: `Tier ${x.city_tier}`, tier: parseInt(x.city_tier)||x.city_tier, label: x.tier_label, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
      }
    }

    const payload = {
      source: 'postgres-aggregated',
      prevRev: parseFloat(r.prevTotals?.[0]?.total_rev) || 0,
      prevExcRev: parseFloat(r.prevTotals?.[0]?.total_exc_rev) || 0,
      prevOrders: parseInt(r.prevTotals?.[0]?.n_orders) || 0,
      prevQty: parseInt(r.prevTotals?.[0]?.total_qty) || 0,
      prevRtoOrders: parseInt(r.prevTotals?.[0]?.rto_orders) || 0,
      prevCirOrders: parseInt(r.prevTotals?.[0]?.cir_orders) || 0,
      prevRtoRev: parseFloat(r.prevTotals?.[0]?.rto_rev) || 0,
      prevCirRev: parseFloat(r.prevTotals?.[0]?.cir_rev) || 0,
      prevScopedAOV: (() => { const o = parseInt(r.prevTotals?.[0]?.scoped_orders) || 0; const rv = parseFloat(r.prevTotals?.[0]?.scoped_rev) || 0; return o ? rv / o : 0 })(),
      prevScopedASP: (() => { const q = parseFloat(r.prevTotals?.[0]?.scoped_asp_qty) || 0; const rv = parseFloat(r.prevTotals?.[0]?.scoped_rev) || 0; return q ? rv / q : 0 })(),
      prevDailyArr: (r.prevByDate || []).map(x => ({ date: x.date, rev: parseFloat(x.rev) || 0 })),
      // Shared measures layer — same formula as chMap above, applied to the previous period, so
      // the WoW/MoM channel-share comparison is apples-to-apples with the current period's chMap.
      prevChMap: (() => {
        const m = {}
        ;(r.prevByChannel || []).forEach(x => {
          const cm = computeNetRevenueMeasures({
            gross_inc_gst: x.rev, gross_exc_gst: x.exc_rev,
            cir_rev: x.cir_rev, rto_rev: x.rto_rev, return_rev: x.return_rev, cancel_rev: x.cancel_rev,
          })
          const key = x.Channel === 'Retail' ? 'EBO' : x.Channel
          if (!m[key]) m[key] = { rev: 0, excRev: 0, netRev: 0 }
          m[key].rev += cm.grossIncGst; m[key].excRev += cm.grossExcGst; m[key].netRev += cm.netRevenueExcGst
        })
        const prevShM = computeNetRevenueMeasures(r.prevShNetCalc?.[0] || {})
        if (prevShM.grossIncGst > 0) {
          if (m['Shopify']) { m['Shopify'].rev = prevShM.grossIncGst; m['Shopify'].excRev = prevShM.grossExcGst; m['Shopify'].netRev = prevShM.netRevenueExcGst }
          else m['Shopify'] = { rev: prevShM.grossIncGst, excRev: prevShM.grossExcGst, netRev: prevShM.netRevenueExcGst }
        }
        addLegacyIntlToChMap(m, r.prevShopifyIntlTotals?.[0])
        // Offline previous period: prevBase leaves credit notes out, so prevByChannel would give gross ex-GST as
        // 'net'. Override from the prevOffline query (already fetched) with the same shared definition as chMap.
        applyOfflinePrev(m, r.prevOffline)
        return m
      })(),
      totalRev: adjTotalRev, totalExcRev: adjTotalExcRev, totalQty: adjTotalQty, aspQty: adjAspQty, nOrders: adjNOrders, nDays,
      blendedAOV: adjNOrders ? adjTotalRev / adjNOrders : 0,
      // Scoped AOV/ASP for the All tab — Shopify, Amazon SC, Myntra, Flipkart, Firstcry, CRED only.
      scopedAOV: blendedAOVScoped, scopedASP: aspScoped,
      gstCollected: adjTotalRev - adjTotalExcRev,
      rtoRev, returnRev, cancellRev, cirRev, rtoRevDirect, netRevenueCalc, returnTrackableRev,
      // Mature-window (today-44d to today-14d), ALL-CHANNEL return rate for Overview's headline
      // "Return %" tile — replicated from the per-channel pattern (confirmed 2026-10-19), but
      // sourced from overallReturnRateMature's own all-channel query, not summed from per-channel
      // results, so it's always complete regardless of per-channel build progress.
      returnRateMature: buildReturnRateMature(r.overallReturnRateMature),
      // allTabReturnRateMature — separate from returnRateMature above (Overview's cruder
      // all-channel sum): this one matches the Sales "All" tab's own scoped returnNumeratorRev
      // formula exactly (confirmed 2026-10-19), so the two tabs' Provisional numbers don't
      // silently disagree with their own respective live-range formulas.
      allTabReturnRateMature: buildFkReturnRateMature(r.allTabReturnRateMature),
      cirOrders: parseInt(osByStatus('CIR').cnt) || 0,
      exchangeOrders: parseInt(osByStatus('Exchange').cnt) || 0,
      exchangeRev: parseFloat(osByStatus('Exchange').rev) || 0,
      momRev, yoyRev, momOrders, yoyOrders,
      momPeriod: `${moms} → ${mome}`, yoyPeriod: `${yoys} → ${yoye}`,
      nCusts, repeatCusts, prevNCusts, prevRepeatCusts,
      uniqueDates: dateSet,
      dailyArr, chMap, catMap, subCatMap, catPrevMap, subCatPrevMap, stateMap, statePrevMap, stateTotal, cityRows, cityPrevMap, cityTotal, regionRows, tierRows, catChannelMap, subCatChannelMap, orderStatusMap, orderStatusRevMap,
      buckets, bucketRev, voucherMap, subChannelMap, allSubChannels, paymentModeMap, tatOrders: [],
      htCount, htRev: htRevAgg, multiItemOrders,
      financialStatusMap, fulfilmentStatusMap, refundTrend, dailyReturnTrend,
      voucherList: (r.byVoucherRaw || []).map(x => ({ code: x.voucher_code, orders: parseInt(x.orders) || 0 })),
      orders, skuRows, rows: [],
      // Category-reassigned rows (see reconciledSalesCatOrders above) — every downstream consumer
      // (Sales tab, PnL tab, CSV exports) sees a category-consistent Mobility bucket.
      pnlSalesRows: reconciledSalesCatOrders,
      // D2C ad spend (Meta + Google) by item-master sub_category — mirrors the Ads tab's adProdMap
      // which keys by platform||product_name from adsCategoryBreakdown (already revenue-share attributed).
      pnlAdSpendMap: (() => {
        // Only keys that actually exist as a D2C SubCategory in salesCategoryOrders for THIS
        // date range can ever be reached by PnLPage.jsx's kpiSummary (it sums
        // activeAdSpendMap[sc] only for sc keys present in shSubCatData) — a product_name from
        // the ads platform that doesn't exactly match a real SubCategory (renamed/discontinued/
        // spelling drift) would otherwise sit in this map under an orphaned key forever summed
        // into nothing, silently undercounting Marketing Spend/CM2 versus the Ads tab's raw
        // Meta+Google total (confirmed case: "Shower Chair Pro"/"Barefoot Shoes - Men"/"Gel Toe
        // Separator" spend, ~₹4L, wasn't reaching any SubCategory sales rows in July 2026).
        const validSubCats = new Set((r.salesCategoryOrders || []).filter(x => x.platform === 'Shopify').map(x => x.sub_category).filter(Boolean))
        const m = {}
        ;(r.adsCategoryBreakdown || [])
          .filter(x => x.platform === 'Meta' || x.platform === 'Google')
          .forEach(x => {
            const scRaw = (x.product_name || '').trim()
            const sc = validSubCats.has(scRaw) ? scRaw : 'Others'
            if (!scRaw) return
            m[sc] = (m[sc] || 0) + (parseFloat(x.spend) || 0)
          })
        // Add unattributed spend to Others so table total matches raw Meta+Google
        const rawRows = r.pnlAdRawTotals || []
        const rawTotal = (parseFloat(rawRows.find(t => t.platform === 'Meta')?.spend) || 0)
                       + (parseFloat(rawRows.find(t => t.platform === 'Google')?.spend) || 0)
        const attributed = Object.values(m).reduce((s, v) => s + v, 0)
        const unattributed = rawTotal - attributed
        if (unattributed > 0) m['Others'] = (m['Others'] || 0) + unattributed
        return m
      })(),
      pnlRawAdSpend: (() => {
        const rows = r.pnlAdRawTotals || []
        const meta = parseFloat(rows.find(t => t.platform === 'Meta')?.spend) || 0
        const google = parseFloat(rows.find(t => t.platform === 'Google')?.spend) || 0
        return meta + google
      })(),
      masterSkuList: (r.masterSkuList || []).map(x => x.sku).filter(Boolean),
      shopify: {
        // Shared measures layer (computeNetRevenueMeasures in _bq.js) — see formula note there.
        // exchRev/exchOrders are Shopify-tab-specific extras, not part of the shared measure set.
        netCalc: (() => {
          const sc = r.shNetCalc?.[0] || {}
          const m = computeNetRevenueMeasures(sc)
          return {
            gross: m.grossIncGst, excRev: m.grossExcGst,
            cancelRev: m.cancelRev, codCancelRev: parseFloat(sc.cod_cancel_rev) || 0, rtoRev: m.rtoRev, returnRev: m.returnRev, cirRev: m.cirRev,
            exchRev: parseFloat(sc.exch_rev) || 0, exchOrders: parseInt(sc.exch_orders) || 0,
            cirPct: m.cirPct, rtoPct: m.rtoPct, returnPct: m.returnPct, cancelPct: m.cancelPct, totalReturnPct: m.totalReturnPct,
            gstCompleted: m.gstAmount, netRevIncGst: m.netRevenueIncGst, netRev: m.netRevenueExcGst,
          }
        })(),
        prevNetCalc: (() => {
          const m = computeNetRevenueMeasures(r.prevShNetCalc?.[0] || {})
          return { gross: m.grossIncGst, netRevIncGst: m.netRevenueIncGst, gstCompleted: m.gstAmount, netRev: m.netRevenueExcGst }
        })(),
        totals: r.shTotals?.[0] ? { rev: parseFloat(r.shTotals[0].rev)||0, excRev: parseFloat(r.shTotals[0].exc_rev)||0, orders: parseInt(r.shTotals[0].orders)||0, qty: parseInt(r.shTotals[0].qty)||0, aspQty: parseInt(r.shTotals[0].asp_qty)||parseInt(r.shTotals[0].qty)||0 } : {},
        daily: (r.shDaily || []).map(x => ({ date: x.date, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0 })),
        // Day-wise per-SKU rows (see shDailySKU query above) — feeds PnLPage.jsx's day-wise
        // COGS%/GM%/SnD%/CM1%/CM2% trend lines the same way Amazon's dailyPnLBySku does.
        // exchangeRev added 2026-10-22 (additive) for resolvedDailySKU below — every other
        // consumer of this array is unaffected since they just don't read the new field.
        dailySKU: (r.shDailySKU || []).map(x => ({ date: x.date, sku: x.sku, subChannel: (x.sub_channel || '').toLowerCase(), units: parseInt(x.units)||0, returnUnits: parseInt(x.return_units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, cancelRev: parseFloat(x.cancel_rev)||0, codCancelRev: parseFloat(x.cod_cancel_rev)||0, rtoRev: parseFloat(x.rto_rev)||0, cirRev: parseFloat(x.cir_rev)||0, exchangeRev: parseFloat(x.exchange_rev)||0 })),
        // ── Resolved per-component Return Revenue/Net Revenue, SKU x day grain (NEW, additive,
        // 2026-10-22) — confirmed design: for any day older than 15 days, uses that day's own real
        // RTO/CIR/Cancelled/Exchange revenue; for any day within the last 15 days, substitutes that
        // SKU's own rolling 30-day-window rate per component instead (not one blended rate), scaled
        // to that day's own real gross. See api/_returnComponents.js for the full rationale. This
        // is a NEW, separate array — nothing above (dailySKU, totals, shNetCalc, etc.) is touched,
        // so every existing page/number stays exactly as it was until something explicitly reads
        // resolvedDailySKU instead.
        // Keyed by (sku, sub_channel) composite (confirmed 2026-10-22) — MyFrido/Mobility sub-tabs
        // each resolve against their OWN rolling rate, not a blended whole-D2C one. subChannel is
        // passed through on each resolved row (lowercased, matching dailySKU's convention) so
        // src/App.jsx can filter resolvedDailySKU by sub-channel the same way it filters dailySKU.
        // Reuses shResolvedForMaps (computed once, above the payload object, confirmed 2026-10-22)
        // instead of re-running resolveDailySkuComponents a second time with identical inputs —
        // single computation feeds both this array and catMap/subCatMap/skuMap's overrides.
        resolvedDailySKU: shResolvedForMaps,
        prevRev: parseFloat(r.prevShopify?.[0]?.rev) || 0,
        prevExcRev: parseFloat(r.prevShopify?.[0]?.exc_rev) || 0,
        prevOrders: parseInt(r.prevShopify?.[0]?.orders) || 0,
        prevUnits: parseInt(r.prevShopify?.[0]?.units) || 0,
        prevRtoOrders: parseInt(r.prevShopify?.[0]?.rto_orders) || 0,
        prevCirOrders: parseInt(r.prevShopify?.[0]?.cir_orders) || 0,
        prevExchangeOrders: parseInt(r.prevShopify?.[0]?.exchange_orders) || 0,
        prevCancelledOrders: parseInt(r.prevShopify?.[0]?.cancelled_orders) || 0,
        prevDaily: (r.prevShopifyDaily || []).map(x => ({ date: x.date, rev: parseFloat(x.rev) || 0 })),
        // Per D2C sub-channel (key = lower-cased SubChannel), ADDITIVE: previous-period summary / daily / category /
        // sub-category / SKU revenue and geo, same shapes as prev*/catPrevMap/subCatPrevMap/skuPrevMap/stateMap/
        // cityRows/regionRows/tierRows. Geo returnRev here is the raw booked return revenue.
        prevBySub: prevSummaryBySub(rSub.prevShopify),
        prevDailyBySub: prevDailyBySub(rSub.prevShopifyDaily),
        catPrevBySub: catPrevBySub(rSub.shSubCategoryPrev),
        subCatPrevBySub: subCatPrevBySub(rSub.shSubCategoryPrev),
        skuPrevBySub: skuPrevBySub(rSub.shSKUPrev),
        stateMapBySub: stateMapBySub(rSub.shState),
        cityRowsBySub: cityRowsBySub(rSub.shCity),
        regionRowsBySub: regionRowsBySub(rSub.shRegion),
        tierRowsBySub: tierRowsBySub(rSub.shTier),
        // cancelRev/rtoRev/cirRev/exchRev overridden from shResolvedByCatSubCat (resolved engine,
        // confirmed 2026-10-22) — both Sales (this map) and PnL (via netRevenueOf()) read catMap,
        // so this is the single place both sides' Category-grain Return%/Net Revenue come from.
        catMap: Object.fromEntries((r.shCategory || []).map(x => { const cat = x.Category || 'Others'; const resolved = shResolvedByCatSubCat[cat]; return [cat, { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: { size: parseInt(x.orders)||0 }, units: parseInt(x.units)||0, aspUnits: parseInt(x.asp_units)||parseInt(x.units)||0, cancelled: parseInt(x.cancelled)||0, rto: parseInt(x.rto)||0, cir: parseInt(x.cir)||0, exch: parseInt(x.exch)||0, cancelRev: resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0), codCancelRev: parseFloat(x.cod_cancel_rev)||0, rtoRev: resolved?.rtoRev ?? (parseFloat(x.rto_rev)||0), cirRev: resolved?.cirRev ?? (parseFloat(x.cir_rev)||0), exchRev: resolved?.exchRev ?? (parseFloat(x.exch_rev)||0), rtoUnits: resolved?.rtoUnits ?? 0, cirUnits: resolved?.cirUnits ?? 0, cancelUnits: resolved?.cancelUnits ?? 0, exchUnits: resolved?.exchUnits ?? 0, returnUnits: resolved?.returnUnits ?? 0 }] })),
        catPrevMap: (() => { const m = {}; (r.shSubCategoryPrev || []).forEach(x => { const cat = x.Category || 'Others'; m[cat] = (m[cat] || 0) + (parseFloat(x.rev) || 0) }); return m })(),
        // Same shResolvedByCatSubCat override as catMap above, for the single source of truth
        // both Sales and PnL read at SubCategory grain.
        // returnUnits overridden from shResolvedByCatSubCat's resolved returnUnits (confirmed
        // 2026-10-22: "net qty now should be calculated based on the revised return%... same logic
        // for the net units across dates") — units × totalReturnPct per (sku, day), summed up, so
        // PnLFinancialTable's COGS/GM% use the same resolved rate for units that Return%/Net
        // Revenue already use, instead of a raw returnUnits count that stays near-zero on recent
        // (immature) days even while the resolved Return% already discounts a rolling-rate share.
        subCatMap: Object.fromEntries((r.shSubCategory || []).map(x => { const key = `${x.Category||'Others'}::${x.SubCategory||'Others'}`; const resolved = shResolvedByCatSubCat[key]; return [key, { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: { size: parseInt(x.orders)||0 }, units: parseInt(x.units)||0, returnUnits: resolved ? resolved.returnUnits : parseInt(x.return_units)||0, rtoUnits: resolved?.rtoUnits ?? 0, cirUnits: resolved?.cirUnits ?? 0, cancelUnits: resolved?.cancelUnits ?? 0, exchUnits: resolved?.exchUnits ?? 0, aspUnits: parseInt(x.asp_units)||parseInt(x.units)||0, cancelled: parseInt(x.cancelled)||0, rto: parseInt(x.rto)||0, cir: parseInt(x.cir)||0, exch: parseInt(x.exch)||0, cancelRev: resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0), codCancelRev: parseFloat(x.cod_cancel_rev)||0, rtoRev: resolved?.rtoRev ?? (parseFloat(x.rto_rev)||0), cirRev: resolved?.cirRev ?? (parseFloat(x.cir_rev)||0), exchRev: resolved?.exchRev ?? (parseFloat(x.exch_rev)||0) }] })),
        subCatPrevMap: Object.fromEntries((r.shSubCategoryPrev || []).map(x => [`${x.Category||'Others'}::${x.SubCategory||'Others'}`, parseFloat(x.rev)||0])),
        subCatDateMap: (() => { const m = {}; (r.shDailySubCat || []).forEach(x => { const cat = x.Category||'Others', sc = x.SubCategory||'Others', date = x.date; if (!m[cat]) m[cat] = {}; if (!m[cat][sc]) m[cat][sc] = {}; m[cat][sc][date] = { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, cancelRev: parseFloat(x.cancel_rev)||0, rtoRev: parseFloat(x.rto_rev)||0, cirRev: parseFloat(x.cir_rev)||0, exchRev: parseFloat(x.exch_rev)||0 } }); return m })(),
        // shSKU groups by (Category, SubCategory, SubChannel) straight off the raw fact table
        // (no item-master join) — same SubChannel-is-order-level-not-product-level leak as
        // pnlSalesRows/mobilityNetCalc above: a 'mobility' subChannelRows entry can carry a
        // non-Mobility Category (e.g. Pillows). Reassign it into 'myfrido' (merging with any
        // existing myfrido entry for the same SKU) so the Sales tab's Category Revenue Matrix
        // Mobility filter (App.jsx's matrixSubCh, which reads exactly this subChannelRows map)
        // only ever shows Mobility-category rows, consistent with pnlSalesRows/mobilityNetCalc.
        skuMap: (() => {
          const m = {}
          const mergeRow = (a, b) => a ? { rev: a.rev+(b.rev||0), excRev: a.excRev+(b.excRev||0), orders: a.orders+(b.orders||0), units: a.units+(b.units||0), returnUnits: a.returnUnits+(b.returnUnits||0), rtoUnits: a.rtoUnits+(b.rtoUnits||0), cirUnits: a.cirUnits+(b.cirUnits||0), cancelUnits: a.cancelUnits+(b.cancelUnits||0), exchUnits: a.exchUnits+(b.exchUnits||0), cancelled: a.cancelled+(b.cancelled||0), rto: a.rto+(b.rto||0), cir: a.cir+(b.cir||0), exch: a.exch+(b.exch||0), cancelRev: a.cancelRev+(b.cancelRev||0), codCancelRev: a.codCancelRev+(b.codCancelRev||0), rtoRev: a.rtoRev+(b.rtoRev||0), cirRev: a.cirRev+(b.cirRev||0), exchRev: a.exchRev+(b.exchRev||0) } : b
          // shSKU groups by (Category, SubCategory, SubChannel, MasterSKU) — the SAME MasterSKU
          // can legitimately appear in >1 row here (e.g. split across SubCategories for a
          // miscategorized SKU). The resolved override below is per (sku, subChannel), a COARSER
          // grain, so it must be distributed proportionally by each row's own gross-revenue share
          // within that (sku, subChannel) group — applying the FULL resolved total to every row
          // independently (the original version of this fix) silently doubled it whenever a SKU
          // had 2+ such rows (confirmed live 2026-10-22, e.g. FR-TNP-CB1::myfrido was exactly 2x).
          // skuSubChGross is computed once, above, before shResolvedByCatSubCat — reused here.
          ;(r.shSKU || []).forEach(x => {
            const cat = x.Category||'Others', sc = x.SubCategory||'Others', sku = x.sku
            const subCh = reassignSubCh(sku, (x.SubChannel||'').toLowerCase())
            if (!m[cat]) m[cat] = {}; if (!m[cat][sc]) m[cat][sc] = {}; if (!m[cat][sc][sku]) m[cat][sc][sku] = { subChannelRows: {} }
            const e = m[cat][sc][sku]
            // cancelRev/rtoRev/cirRev/exchRev overridden from shResolvedBySkuSubCh (resolved
            // engine, confirmed 2026-10-22) — same single source of truth as catMap/subCatMap
            // above, now at SKU grain, so Sales and PnL's per-product Return%/Net Revenue can
            // never diverge either. Scaled by this row's gross share of the (sku, subChannel)
            // total so a multi-row SKU's resolved total isn't counted once per row.
            const resolvedRow = shResolvedBySkuSubCh[`${sku}::${subCh}`]
            const key = `${sku}::${subCh}`
            const rowGross = parseFloat(x.rev)||0
            const share = skuSubChGross[key] > 0 ? rowGross / skuSubChGross[key] : 0
            // returnUnits/rtoUnits/cirUnits/cancelUnits/exchUnits overridden from resolvedRow
            // (confirmed 2026-10-22: resolved engine's per-component units × totalReturnPct — "cir_
            // units = resolved_cir%*units, rto_units = resolved_rto%*units.. this will be helping us
            // in snd logistics calculation" — same share-scaling as cancelRev/rtoRev/cirRev above)
            // instead of raw status-count columns, so SKU-level COGS/GM AND any per-component SnD
            // cost (rtoCost = rtoUnits × slab rate, etc.) use the same resolved units everywhere.
            const row = { rev: rowGross, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, returnUnits: resolvedRow ? resolvedRow.returnUnits * share : (parseInt(x.return_units)||0), rtoUnits: resolvedRow ? resolvedRow.rtoUnits * share : 0, cirUnits: resolvedRow ? resolvedRow.cirUnits * share : 0, cancelUnits: resolvedRow ? resolvedRow.cancelUnits * share : 0, exchUnits: resolvedRow ? resolvedRow.exchUnits * share : 0, cancelled: parseInt(x.cancelled)||0, rto: parseInt(x.rto)||0, cir: parseInt(x.cir)||0, exch: parseInt(x.exch)||0, cancelRev: resolvedRow ? resolvedRow.cancelRev * share : (parseFloat(x.cancel_rev)||0), codCancelRev: parseFloat(x.cod_cancel_rev)||0, rtoRev: resolvedRow ? resolvedRow.rtoRev * share : (parseFloat(x.rto_rev)||0), cirRev: resolvedRow ? resolvedRow.cirRev * share : (parseFloat(x.cir_rev)||0), exchRev: resolvedRow ? resolvedRow.exchRev * share : (parseFloat(x.exch_rev)||0) }
            e.subChannelRows[subCh] = mergeRow(e.subChannelRows[subCh], row)
          })
          return m
        })(),
        skuPrevMap: (() => { const m = {}; (r.shSKUPrev || []).forEach(x => { const cat = x.Category||'Others', sc = x.SubCategory||'Others', sku = x.sku; if (!m[cat]) m[cat] = {}; if (!m[cat][sc]) m[cat][sc] = {}; m[cat][sc][sku] = parseFloat(x.rev)||0 }); return m })(),
        mobilityNetBySubCat: Object.fromEntries((r.mobilityNetCalc || []).filter(x => x.sub_category).map(x => [x.sub_category, parseFloat(x.net_rev) || 0])),
        // Real Listing_Price/Discount per SKU (see shListingPrice query above) — powers the Price
        // Simulator's "Current Discount %" readout, sourced from the fact table's own tracked
        // discount rather than derived/assumed.
        listingPriceBySku: Object.fromEntries((r.shListingPrice || []).map(x => [x.sku, { listingPrice: parseFloat(x.avg_listing_price) || 0, discount: parseFloat(x.avg_discount) || 0 }])),
        // Prepaid-only ASP per SKU (see shPrepaidAsp query above) — used ONLY by the Price
        // Simulator's Current Discount / reference-price comparison against Listing Price, since
        // COD orders carry a real handling-fee surcharge baked into SellingPrice_Inc_GST that
        // Listing_Price never reflects (confirmed via live BigQuery order-level detail). Every
        // other KPI in the app (Gross Revenue, CM1, CM2, blended ASP, etc.) still blends BOTH
        // payment types via the existing shSKU-based figures — this is a narrowly-scoped addition,
        // not a change to any other calculation.
        prepaidAspBySku: Object.fromEntries((r.shPrepaidAsp || []).map(x => [x.sku, { asp: parseFloat(x.prepaid_asp) || 0, units: parseInt(x.prepaid_units) || 0 }])),
        // Mature-window (today-44d to today-14d — see shReturnRateMature query above) return rate,
        // pre-aggregated at 3 grains so the frontend can fall back SKU → Category → whole D2C
        // without a second round-trip: a SKU with too few mature-window UNITS to trust its own
        // rate (MIN_MATURE_UNITS floor) borrows its Category's rate, and a Category with too
        // little data borrows the whole-D2C rate. Never derived from the user's live-selected date
        // range — see the query's comment for why that would silently understate a recent range's
        // true return rate.
        // The rate itself is computeNetRevenueMeasures(...).totalReturnPct — the EXACT SAME
        // revenue-share formula (RTO+CIR+Return+prepaid-Cancel revenue ÷ Gross Inc GST) the D2C
        // Return Analysis tab's headline "Return%" KPI uses — never re-derived independently, so
        // this always reconciles with what that tab shows for the same window. Revenue sums are
        // aggregated across rows first (SKU → Category → whole-D2C), THEN computeNetRevenueMeasures
        // is applied once per grain — summing already-computed %s would silently weight every SKU
        // equally regardless of its revenue.
        // Full component breakdown per grain (not just one blended number) — SnD impact needs
        // the INDIVIDUAL rto/cir/return/cancel/exchange %s, since each outcome carries a
        // different real logistics cost path (see pnlUtils.js's blendedLogisticsPerUnit: RTO =
        // forward+rto, Return/CIR/Exchange = forward+reverse, Cancelled = no logistics at all —
        // a single blended "return rate" can't distinguish these). Net Revenue impact uses
        // netRevenueReturnPct = 1 − retainedShare, i.e. RTO+CIR+Return+FULL Cancellation (COD
        // included) — the SAME cancellation treatment computeNetRevenueMeasures' retainedShare
        // itself uses to derive real Net Revenue, NOT the Return Analysis tab's headline
        // "Return%" KPI (overallReturnPct), which deliberately uses prepaid-only cancellation
        // for that one display metric. A Net Revenue *simulation* needs the same full-cancellation
        // treatment the real Net Revenue formula uses, not the display-only KPI's narrower one.
        // Aggregation itself moved to the shared buildReturnRateMature() helper (_bq.js) — this
        // channel's own logic now ends at its *ReturnRateMature query above.
        returnRateMature: buildReturnRateMature(r.shReturnRateMature),
        // Per-SKU cost rows — each row is (sku, order_status, weight_slab, total_qty, gross_inc_gst).
        // PnLPage.jsx applies snd-rates.json lookup + status logic to compute logistics/fulfilment.
        skuCostRows: (r.shSkuCosts || []).map(x => ({
          sku: x.sku,
          category: x.category || '',
          subChannel: (x.sub_channel || '').toLowerCase(),
          orderStatus: x.order_status || 'Delivered',
          weightSlab: x.weight_slab != null ? parseInt(x.weight_slab) : null,
          lineCount: parseInt(x.line_count) || 0,
          totalQty: parseInt(x.total_qty) || 0,
          grossIncGst: parseFloat(x.gross_inc_gst) || 0,
        })),
        // Real, single-unit item-master weight per SKU (see shSKUWeight query above) — this is
        // "the product's weight" everywhere one needs to be shown or used in a per-unit model
        // (Breakeven ROAS seed, Price Simulator). NEVER the shSkuCosts weight_slab/skuCostRows
        // figure above, which is a courier-billing SHIPMENT weight (real weight × units in that
        // order), not a per-unit value.
        skuWeightGm: Object.fromEntries((r.shSKUWeight || []).map(x => [x.sku, parseFloat(x.weight_gms) || null])),
        // Category/Product/SKU rev breakdown split by SubChannel (MyFrido/Mobility/Shopify
        // International/...) — feeds the PnL tab's D2C All/MyFrido/Mobility toggle.
        skuMapBySubChannel: (() => { const m = {}; (r.shSKU || []).forEach(x => { const subCh = x.SubChannel||'Unknown', cat = x.Category||'Others', sc = x.SubCategory||'Others', sku = x.sku; if (!m[subCh]) m[subCh] = {}; if (!m[subCh][cat]) m[subCh][cat] = {}; if (!m[subCh][cat][sc]) m[subCh][cat][sc] = {}; m[subCh][cat][sc][sku] = { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, cancelRev: parseFloat(x.cancel_rev)||0, rtoRev: parseFloat(x.rto_rev)||0, cirRev: parseFloat(x.cir_rev)||0, exchRev: parseFloat(x.exch_rev)||0 } }); return m })(),
        // Rows for SnD (Shipping & Distribution) cost — see shOrderLineWeights in the queries
        // dict. Each row is one (SKU, order_weight) pair with the summed weight_share the
        // client multiplies by that order_weight's slab rate (from public/snd-rates.json).
        skuWeightShares: (r.shOrderLineWeights || []).map(x => ({ category: x.Category||'Others', subCategory: x.SubCategory||'Others', sku: x.sku, orderWeight: parseFloat(x.order_weight)||0, weightShare: parseFloat(x.weight_share)||0 })),
        // Resolved per-State/per-City Return Revenue (NEW, additive, 2026-10-22) — Top States/Top
        // Cities' returnRev was still the raw live-only RTO+Return+CIR figure (missing Cancelled
        // entirely); this overrides it with the same mature/immature-resolved engine used for the
        // SKU-grain numbers above, now at State/City grain.
        ...(() => {
          const stateResolved = resolveDailySkuComponents(
            (r.shDailyStateComponents || []).map(x => ({ state: x.state, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, rto_rev: x.rto_rev, cir_rev: x.cir_rev, cancel_rev: x.cancel_rev })),
            buildRollingRateMap(r.shStateComponentRateMature || [], CHANNEL_COMPONENTS.shopify.filter(c => c.isReturn), x => x.state),
            CHANNEL_COMPONENTS.shopify.filter(c => c.isReturn),
            x => x.state,
          )
          const resolvedByState = {}
          stateResolved.forEach(x => { resolvedByState[x.sku] = (resolvedByState[x.sku] || 0) + x.totalReturnRev })
          const cityResolved = resolveDailySkuComponents(
            (r.shDailyCityComponents || []).map(x => ({ cityKey: `${x.city}::${x.state}`, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, rto_rev: x.rto_rev, cir_rev: x.cir_rev, cancel_rev: x.cancel_rev })),
            buildRollingRateMap((r.shCityComponentRateMature || []).map(x => ({ ...x, cityKey: `${x.city}::${x.state}` })), CHANNEL_COMPONENTS.shopify.filter(c => c.isReturn), x => x.cityKey),
            CHANNEL_COMPONENTS.shopify.filter(c => c.isReturn),
            x => x.cityKey,
          )
          const resolvedByCity = {}
          cityResolved.forEach(x => { resolvedByCity[x.sku] = (resolvedByCity[x.sku] || 0) + x.totalReturnRev })
          return {
            stateMap: Object.fromEntries((r.shState || []).filter(x => x.state).map(x => [x.state, { rev: parseFloat(x.rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, cities: { size: parseInt(x.cities)||0 }, rtoOrders: parseInt(x.rto_orders)||0, returnRev: resolvedByState[x.state] ?? (parseFloat(x.return_rev)||0) }])),
            cityRows: (r.shCity || []).map(x => ({ city: x.city, state: x.state || '', region: x.region || '', orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, rtoOrders: parseInt(x.rto_orders)||0, returnRev: resolvedByCity[`${x.city}::${x.state}`] ?? (parseFloat(x.return_rev)||0) })).filter(x => x.city),
          }
        })(),
        statePrevMap: Object.fromEntries((r.shStatePrev || []).filter(x => x.state).map(x => [x.state, { rev: parseFloat(x.rev)||0, orders: parseInt(x.orders)||0 }])),
        cityPrevMap: Object.fromEntries((r.shCityPrev || []).filter(x => x.city).map(x => [`${x.city}|${x.state||''}`, { rev: parseFloat(x.rev)||0, orders: parseInt(x.orders)||0 }])),
        cityTotal: { rev: (r.shCity||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0), orders: (r.shCity||[]).reduce((s,x)=>s+(parseInt(x.orders)||0),0) },
        stateTotal: { rev: (r.shState||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0), orders: (r.shState||[]).reduce((s,x)=>s+(parseInt(x.orders)||0),0) },
        paymentTypes: (r.shPaymentTypes || []).map(x => ({ paymentType: x.payment_type, orders: parseInt(x.orders)||0 })).filter(x => x.paymentType),
        regionRows: (r.shRegion || []).map(x => ({ region: x.region, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
        tierRows: (r.shTier || []).map(x => ({ tier: parseInt(x.city_tier)||x.city_tier, label: x.tier_label, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
        topStates: (r.shState || []).slice(0, 6).filter(x => x.state).map(x => ({ name: x.state, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: 0 })),
        returnReasons: (r.shReturnReasons || []).map(x => ({ reason: x.reason, subReason: x.sub_reason, category: x.category, subCategory: x.sub_category, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })),
      },
      ebo: (() => {
        // EBO MyFrido / Mobility sub-tab: the brand's share of each store's net revenue in a month (store name|month),
        // from eboStoreMonthly (this brand) over eboStoreMonthlyAll (both brands). 1 on Overall or when unknown; falls back to
        // the gross share when the store's net is not positive. Used to split shared stores' fixed costs (storeRows).
        const eboBrandShare = (() => {
          if (!EBO_SUB_CHANNELS[subChannel] || !(r.eboStoreMonthlyAll || []).length) return () => 1
          const sum = rows => rows.reduce((m, x) => {
            const k = `${storeNameFor(storeIdMap, x.store_id)}|${x.month}`
            const n = computeNetRevenueMeasures({ gross_inc_gst: x.gross_inc_gst, gross_exc_gst: x.gross_exc_gst, cir_rev: x.cir_rev, rto_rev: x.rto_rev, return_rev: x.return_rev, cancel_rev: x.cancel_rev })
            const e = m[k] || (m[k] = { net: 0, gross: 0 })
            e.net += n.netRevenueExcGst; e.gross += n.grossIncGst
            return m
          }, {})
          const all = sum(r.eboStoreMonthlyAll), own = sum(r.eboStoreMonthly || [])
          const clamp = v => Math.min(1, Math.max(0, v))
          return (store, month) => {
            const t = all[`${store}|${month}`], o = own[`${store}|${month}`]
            if (!t || !o) return 1
            return t.net > 0 ? clamp(o.net / t.net) : t.gross > 0 ? clamp(o.gross / t.gross) : 1
          }
        })()
        // Shared measures layer — same formula as Shopify/All tab.
        const nc = r.eboNetCalc?.[0] || {}
        const m = computeNetRevenueMeasures({
          gross_inc_gst: nc.gross, gross_exc_gst: nc.exc_rev,
          cir_rev: nc.cir_rev, rto_rev: nc.rto_rev, return_rev: nc.return_rev, cancel_rev: nc.cancel_rev,
        })
        const exchRev = parseFloat(nc.exch_rev) || 0
        const exchOrders = parseInt(nc.exch_orders) || 0
        const netCalc = {
          gross: m.grossIncGst, excRev: m.grossExcGst,
          cancelRev: m.cancelRev, rtoRev: m.rtoRev, returnRev: m.returnRev, cirRev: m.cirRev,
          cirPct: m.cirPct, rtoPct: m.rtoPct, returnPct: m.returnPct, cancelPct: m.cancelPct, totalReturnPct: m.totalReturnPct,
          exchRev, exchOrders, netRev: m.netRevenueExcGst, gstCollected: m.gstAmount,
        }
        const pncM = computeNetRevenueMeasures(r.prevEboNetCalc?.[0] || {})
        const prevNetCalc = { gross: pncM.grossIncGst, excRev: pncM.grossExcGst, cancelRev: pncM.cancelRev, rtoRev: pncM.rtoRev, returnRev: pncM.returnRev, cirRev: pncM.cirRev, netRev: pncM.netRevenueExcGst }
        // Resolved per-(sku,Category,SubCategory) totals (2026-10-22, confirmed bug fix) — built
        // once here from the SAME resolveDailySkuComponents() output as resolvedDailySKU below, then
        // used to override catMap/subCatMap/skuMap's cancelRev/rtoRev/cirRev/exchRev fields further
        // down, so PnL (which reads those maps, not resolvedDailySKU directly) can never again show
        // a different Returns%/Net Revenue than the Sales tab for EBO — confirmed live: PnL showed
        // 4.0% Returns (from eboSubCategory/eboSKU's raw, RTO+Return-combined Order_Status sums)
        // vs Sales tab's correct resolved 7.8% for the same date range. Same pattern as D2C's
        // shResolvedByCatSubCat/shResolvedBySkuSubCh override.
        const eboResolvedForMaps = resolveDailySkuComponents(
          (r.eboDailySKUComponents || []).map(x => ({ sku: x.sku, order_date: x.order_date, category: x.category || 'Others', subCategory: x.subcategory || 'Others', gross_inc_gst: x.gross_inc_gst, units: x.units, rto_rev: x.rto_rev, return_rev: x.return_rev, cir_rev: x.cir_rev, cancel_rev: x.cancel_rev, exchange_rev: x.exchange_rev })),
          buildRollingRateMap(r.eboComponentRateMature || [], CHANNEL_COMPONENTS.ebo),
          CHANNEL_COMPONENTS.ebo,
        )
        // Per-component units (rtoUnits/cirUnits/cancelUnits/exchUnits) alongside revenue (confirmed
        // 2026-10-22: "cir_units = resolved_cir%*units, rto_units = resolved_rto%*units.. this will
        // be helping us in snd logistics calculation") — same pattern as D2C's shResolvedBySkuSubCh.
        const eboResolvedBySkuForMaps = {} // sku -> { rtoRev, returnRev, cirRev, cancelRev, exchRev, rtoUnits, cirUnits, cancelUnits, exchUnits, returnUnits }
        eboResolvedForMaps.forEach(row => {
          const e = eboResolvedBySkuForMaps[row.sku] || (eboResolvedBySkuForMaps[row.sku] = { rtoRev: 0, returnRev: 0, cirRev: 0, cancelRev: 0, exchRev: 0, rtoUnits: 0, cirUnits: 0, cancelUnits: 0, exchUnits: 0, returnUnits: 0 })
          e.rtoRev += row.components?.rto?.rev || 0
          e.returnRev += row.components?.return?.rev || 0
          e.cirRev += row.components?.cir?.rev || 0
          e.cancelRev += row.components?.cancel?.rev || 0
          e.exchRev += row.components?.exchange?.rev || 0
          e.rtoUnits += row.components?.rto?.units || 0
          e.cirUnits += row.components?.cir?.units || 0
          e.cancelUnits += row.components?.cancel?.units || 0
          e.exchUnits += row.components?.exchange?.units || 0
          e.returnUnits += row.resolvedReturnUnits || 0
        })
        const eboResolvedByCatSubCat = {} // 'Category' or 'Category::SubCategory' -> same shape
        eboResolvedForMaps.forEach(row => {
          const cat = row.category || 'Others', sc = row.subCategory || 'Others'
          const resolved = eboResolvedBySkuForMaps[row.sku]
          if (!resolved) return
          const catKey = cat
          const catAcc = eboResolvedByCatSubCat[catKey] || (eboResolvedByCatSubCat[catKey] = { rtoRev: 0, returnRev: 0, cirRev: 0, cancelRev: 0, exchRev: 0, rtoUnits: 0, cirUnits: 0, cancelUnits: 0, exchUnits: 0, returnUnits: 0, _seen: new Set() })
          const subCatKey = `${cat}::${sc}`
          const subCatAcc = eboResolvedByCatSubCat[subCatKey] || (eboResolvedByCatSubCat[subCatKey] = { rtoRev: 0, returnRev: 0, cirRev: 0, cancelRev: 0, exchRev: 0, rtoUnits: 0, cirUnits: 0, cancelUnits: 0, exchUnits: 0, returnUnits: 0, _seen: new Set() })
          // Guard against summing the same SKU's whole-range resolved total more than once — a SKU
          // can appear in multiple (sku, day) resolvedDailySKU rows, but its PER-SKU resolved total
          // (eboResolvedBySkuForMaps) must only be added ONCE per Category/SubCategory bucket.
          if (!catAcc._seen.has(row.sku)) { catAcc._seen.add(row.sku); catAcc.rtoRev += resolved.rtoRev; catAcc.returnRev += resolved.returnRev; catAcc.cirRev += resolved.cirRev; catAcc.cancelRev += resolved.cancelRev; catAcc.exchRev += resolved.exchRev; catAcc.rtoUnits += resolved.rtoUnits; catAcc.cirUnits += resolved.cirUnits; catAcc.cancelUnits += resolved.cancelUnits; catAcc.exchUnits += resolved.exchUnits; catAcc.returnUnits += resolved.returnUnits }
          if (!subCatAcc._seen.has(row.sku)) { subCatAcc._seen.add(row.sku); subCatAcc.rtoRev += resolved.rtoRev; subCatAcc.returnRev += resolved.returnRev; subCatAcc.cirRev += resolved.cirRev; subCatAcc.cancelRev += resolved.cancelRev; subCatAcc.exchRev += resolved.exchRev; subCatAcc.rtoUnits += resolved.rtoUnits; subCatAcc.cirUnits += resolved.cirUnits; subCatAcc.cancelUnits += resolved.cancelUnits; subCatAcc.exchUnits += resolved.exchUnits; subCatAcc.returnUnits += resolved.returnUnits }
        })
        return {
          // ── Resolved per-component Return Revenue/Net Revenue, SKU x day grain (NEW, additive,
          // 2026-10-22) — same engine as other channels. Purely additive.
          resolvedDailySKU: eboResolvedForMaps,
          netCalc,
          prevNetCalc,
          // Mature-window (today-44d to today-14d) return rate, replicated from Shopify's pattern
          // (confirmed 2026-10-19) — EBO's own live-range formula already matches
          // netRevenueReturnPct exactly, so the shared fragment/aggregator applies unchanged.
          returnRateMature: buildReturnRateMature(r.eboReturnRateMature),
          totals: r.eboTotals?.[0] ? { rev: parseFloat(r.eboTotals[0].rev)||0, excRev: parseFloat(r.eboTotals[0].exc_rev)||0, orders: parseInt(r.eboTotals[0].orders)||0, qty: parseInt(r.eboTotals[0].qty)||0 } : {},
          // Same shape as Shopify's skuCostRows — PnLPage.jsx applies the identical D2C weight-slab
          // SnD formula to these, scaled by 0.85. Derived from eboStoreSkuCosts' RAW rows (summed
          // across store_id/month back down to sku/order_status/weight_slab), not a separate
          // eboSkuCosts query — a prior version had two independently-written BigQuery queries for
          // the channel-wide Financial View vs the Store-wise table, which silently drifted apart
          // (confirmed 2026-08-20: Financial View's COGS%/GM%/CM1%/CM2% for EBO disagreed with the
          // Store-wise table's Total row for the identical date range, because the two pipelines'
          // COGS computation used a different netUnits definition — this file's storePnLRows path
          // correctly excluded RTO/Cancelled/CIR/Return/Exchange units before costing, while the old
          // eboSkuCosts-based path silently costed ALL units including returns). Deriving both from
          // one row set makes that kind of drift structurally impossible going forward.
          // Summed on RAW store_id (not storeIdMap-resolved names) so revenue from a store_id with
          // no unifiedstorename mapping — or an explicit "Ignore" POS id like Exhibition/Retail
          // Inside Sales (see api/_store_pnl.js) — still counts here exactly as it did before this
          // derivation existed; only storePnLRows (which needs a real store NAME to group by)
          // additionally filters through storeIdMap and drops those rows.
          skuCostRows: (() => {
            const bySku = {}
            ;(r.eboStoreSkuCosts || []).forEach(x => {
              const key = `${x.sku}::${x.order_status || 'Delivered'}::${x.weight_slab ?? 'null'}`
              if (!bySku[key]) bySku[key] = { sku: x.sku, orderStatus: x.order_status || 'Delivered', weightSlab: x.weight_slab != null ? parseInt(x.weight_slab) : null, lineCount: 0, totalQty: 0, grossIncGst: 0 }
              bySku[key].lineCount += parseInt(x.line_count) || 0
              bySku[key].totalQty += parseInt(x.total_qty) || 0
              bySku[key].grossIncGst += parseFloat(x.gross_inc_gst) || 0
            })
            return Object.values(bySku)
          })(),
          daily: (r.eboDaily || []).map(x => ({ date: x.date, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0 })),
          prevDaily: prevDailyByChannelMap['Retail'] || [],
          prevRev: parseFloat(r.prevEbo?.[0]?.rev) || 0,
          prevExcRev: parseFloat(r.prevEbo?.[0]?.exc_rev) || 0,
          prevOrders: parseInt(r.prevEbo?.[0]?.orders) || 0,
          prevUnits: parseInt(r.prevEbo?.[0]?.units) || 0,
          prevRtoOrders: parseInt(r.prevEbo?.[0]?.rto_orders) || 0,
          prevCirOrders: parseInt(r.prevEbo?.[0]?.cir_orders) || 0,
          prevExchangeOrders: parseInt(r.prevEbo?.[0]?.exchange_orders) || 0,
          // cancelRev/rtoRev/cirRev/exchRev below are overridden from eboResolvedByCatSubCat/
          // eboResolvedBySkuForMaps (built above from the SAME resolveDailySkuComponents() output
          // as resolvedDailySKU) wherever resolved data exists — falls back to the raw query's own
          // value only when a Category/SubCategory/SKU has no resolved coverage (shouldn't normally
          // happen; eboSubCategory/eboSKU and eboDailySKUComponents share the same Channel='Retail'
          // scope). Note: eboSubCategory/eboSKU's own rto_rev combines RTO+Return together — the
          // resolved override also fixes that, exposing them as genuinely separate figures.
          catMap: Object.fromEntries((r.eboCategory || []).map(x => { const cat = x.Category || 'Others'; const resolved = eboResolvedByCatSubCat[cat]; return [cat, { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: { size: parseInt(x.orders)||0 }, units: parseInt(x.units)||0, aspUnits: parseInt(x.asp_units)||parseInt(x.units)||0, cancelled: parseInt(x.cancelled)||0, rto: parseInt(x.rto)||0, cir: parseInt(x.cir)||0, exch: parseInt(x.exch)||0, cancelRev: resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0), rtoRev: resolved?.rtoRev ?? (parseFloat(x.rto_rev)||0), cirRev: resolved?.cirRev ?? (parseFloat(x.cir_rev)||0), exchRev: resolved?.exchRev ?? (parseFloat(x.exch_rev)||0), returnRev: resolved?.returnRev ?? 0, rtoUnits: resolved?.rtoUnits ?? 0, cirUnits: resolved?.cirUnits ?? 0, cancelUnits: resolved?.cancelUnits ?? 0, exchUnits: resolved?.exchUnits ?? 0, returnUnits: resolved?.returnUnits ?? 0 }] })),
          catPrevMap: Object.fromEntries((r.eboCategoryPrev || []).map(x => [x.Category || 'Others', parseFloat(x.rev)||0])),
          subCatMap: Object.fromEntries((r.eboSubCategory || []).map(x => { const key = `${x.Category||'Others'}::${x.SubCategory||'Others'}`; const resolved = eboResolvedByCatSubCat[key]; return [key, { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: { size: parseInt(x.orders)||0 }, units: parseInt(x.units)||0, returnUnits: resolved?.returnUnits ?? (parseInt(x.return_units)||0), rtoUnits: resolved?.rtoUnits ?? 0, cirUnits: resolved?.cirUnits ?? 0, cancelUnits: resolved?.cancelUnits ?? 0, exchUnits: resolved?.exchUnits ?? 0, aspUnits: parseInt(x.asp_units)||parseInt(x.units)||0, cancelled: parseInt(x.cancelled)||0, rto: parseInt(x.rto)||0, cir: parseInt(x.cir)||0, exch: parseInt(x.exch)||0, cancelRev: resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0), rtoRev: resolved?.rtoRev ?? (parseFloat(x.rto_rev)||0), cirRev: resolved?.cirRev ?? (parseFloat(x.cir_rev)||0), exchRev: resolved?.exchRev ?? (parseFloat(x.exch_rev)||0), returnRev: resolved?.returnRev ?? 0 }] })),
          subCatPrevMap: Object.fromEntries((r.eboSubCategoryPrev || []).map(x => [`${x.Category||'Others'}::${x.SubCategory||'Others'}`, parseFloat(x.rev)||0])),
          subCatDateMap: (() => { const m = {}; (r.eboDailySubCat || []).forEach(x => { const cat = x.Category||'Others', sc = x.SubCategory||'Others', date = x.date; if (!m[cat]) m[cat] = {}; if (!m[cat][sc]) m[cat][sc] = {}; m[cat][sc][date] = { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, cancelRev: parseFloat(x.cancel_rev)||0, rtoRev: parseFloat(x.rto_rev)||0, cirRev: parseFloat(x.cir_rev)||0, exchRev: parseFloat(x.exch_rev)||0 } }); return m })(),
          // returnUnits/rtoUnits/cirUnits/cancelUnits/exchUnits overridden from eboResolvedBySkuForMaps
          // (confirmed 2026-10-22, same per-component resolved-units pattern as D2C) instead of raw
          // return_units, so SKU-level COGS/GM and any SnD cost formula built on top use the same
          // resolved units everywhere.
          skuMap: (() => { const m = {}; (r.eboSKU || []).forEach(x => { const cat = x.Category||'Others', sc = x.SubCategory||'Others', sku = x.sku; const resolved = eboResolvedBySkuForMaps[sku]; if (!m[cat]) m[cat] = {}; if (!m[cat][sc]) m[cat][sc] = {}; m[cat][sc][sku] = { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, returnUnits: resolved?.returnUnits ?? (parseInt(x.return_units)||0), rtoUnits: resolved?.rtoUnits ?? 0, cirUnits: resolved?.cirUnits ?? 0, cancelUnits: resolved?.cancelUnits ?? 0, exchUnits: resolved?.exchUnits ?? 0, cancelled: parseInt(x.cancelled)||0, rto: parseInt(x.rto)||0, cir: parseInt(x.cir)||0, exch: parseInt(x.exch)||0, cancelRev: resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0), rtoRev: resolved?.rtoRev ?? (parseFloat(x.rto_rev)||0), cirRev: resolved?.cirRev ?? (parseFloat(x.cir_rev)||0), exchRev: resolved?.exchRev ?? (parseFloat(x.exch_rev)||0), returnRev: resolved?.returnRev ?? 0 } }); return m })(),
          // Previous-period per-SKU units/rev — feeds PnLPage.jsx's real (not ratio-estimated)
          // previous-period COGS/GM/SnD/CM1/ROAS/CM2 recomputation, re-running the exact same
          // cogs-data.json per-unit lookup against last period's real unit counts.
          prevSkuMap: (() => { const m = {}; (r.prevEboSKU || []).forEach(x => { const cat = x.Category||'Others', sc = x.SubCategory||'Others', sku = x.sku; if (!m[cat]) m[cat] = {}; if (!m[cat][sc]) m[cat][sc] = {}; m[cat][sc][sku] = { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, returnUnits: parseInt(x.return_units)||0 } }); return m })(),
          // Resolved per-State/City Return Revenue (NEW, additive, 2026-10-22) — same engine as
          // other channels' geography fixes.
          ...(() => {
            const stateResolved = resolveDailySkuComponents(
              (r.eboDailyStateComponents || []).map(x => ({ state: x.state, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, return_rev: x.return_rev, cir_rev: x.cir_rev, cancel_rev: x.cancel_rev })),
              buildRollingRateMap(r.eboStateComponentRateMature || [], CHANNEL_COMPONENTS.eboGeo, x => x.state),
              CHANNEL_COMPONENTS.eboGeo,
              x => x.state,
            )
            const resolvedByState = {}
            stateResolved.forEach(x => { resolvedByState[x.sku] = (resolvedByState[x.sku] || 0) + x.totalReturnRev })
            const cityResolved = resolveDailySkuComponents(
              (r.eboDailyCityComponents || []).map(x => ({ cityKey: `${x.city}::${x.state}`, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, return_rev: x.return_rev, cir_rev: x.cir_rev, cancel_rev: x.cancel_rev })),
              buildRollingRateMap((r.eboCityComponentRateMature || []).map(x => ({ ...x, cityKey: `${x.city}::${x.state}` })), CHANNEL_COMPONENTS.eboGeo, x => x.cityKey),
              CHANNEL_COMPONENTS.eboGeo,
              x => x.cityKey,
            )
            const resolvedByCity = {}
            cityResolved.forEach(x => { resolvedByCity[x.sku] = (resolvedByCity[x.sku] || 0) + x.totalReturnRev })
            return {
              stateMap: Object.fromEntries((r.eboState || []).filter(x => x.state).map(x => [x.state, { rev: parseFloat(x.rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, cities: { size: parseInt(x.cities)||0 }, rtoOrders: parseInt(x.rto_orders)||0, returnRev: resolvedByState[x.state] ?? (parseFloat(x.return_rev)||0) }])),
              cityRows: (r.eboCity || []).map(x => ({ city: x.city, state: x.state || '', region: x.region || '', orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, rtoOrders: parseInt(x.rto_orders)||0, returnRev: resolvedByCity[`${x.city}::${x.state}`] ?? (parseFloat(x.return_rev)||0) })).filter(x => x.city),
            }
          })(),
          statePrevMap: Object.fromEntries((r.eboStatePrev || []).filter(x => x.state).map(x => [x.state, { rev: parseFloat(x.rev)||0, orders: parseInt(x.orders)||0 }])),
          stateTotal: { rev: (r.eboState||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0), orders: (r.eboState||[]).reduce((s,x)=>s+(parseInt(x.orders)||0),0) },
          cityPrevMap: Object.fromEntries((r.eboCityPrev || []).filter(x => x.city).map(x => [`${x.city}|${x.state||''}`, { rev: parseFloat(x.rev)||0, orders: parseInt(x.orders)||0 }])),
          cityTotal: { rev: (r.eboCity||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0), orders: (r.eboCity||[]).reduce((s,x)=>s+(parseInt(x.orders)||0),0) },
          regionRows: (r.eboRegion || []).map(x => ({ region: x.region, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
          tierRows: (r.eboTier || []).map(x => ({ tier: parseInt(x.city_tier)||x.city_tier, label: x.tier_label, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
          returnReasons: (r.eboReturnReasons || []).map(x => ({ reason: x.reason, subReason: x.sub_reason, category: x.category, subCategory: x.sub_category, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })),
          cir: r.eboTotals?.[0] ? { cirRev: parseFloat(r.eboTotals[0].cir_rev)||0, cirExcRev: parseFloat(r.eboTotals[0].cir_exc_rev)||0, cirOrders: parseInt(r.eboTotals[0].cir_orders)||0 } : { cirRev: 0, cirExcRev: 0, cirOrders: 0 },
          returnData: r.eboTotals?.[0] ? { returnRev: parseFloat(r.eboTotals[0].return_rev)||0, returnExcRev: parseFloat(r.eboTotals[0].return_exc_rev)||0, returnOrders: parseInt(r.eboTotals[0].return_orders)||0 } : { returnRev: 0, returnExcRev: 0, returnOrders: 0 },
          exchange: r.eboTotals?.[0] ? { exchangeOrders: parseInt(r.eboTotals[0].exch_orders)||0, exchangeRev: parseFloat(r.eboTotals[0].exch_rev)||0 } : { exchangeOrders: 0, exchangeRev: 0 },
          rto: r.eboTotals?.[0] ? { rtoRev: parseFloat(r.eboTotals[0].rto_rev)||0, rtoExcRev: parseFloat(r.eboTotals[0].rto_exc_rev)||0, rtoOrders: parseInt(r.eboTotals[0].rto_orders)||0 } : { rtoRev: 0, rtoExcRev: 0, rtoOrders: 0 },
          dailyReturnTrend: (r.eboDailyReturnTrend || []).map(x => { const gr = parseFloat(x.gross_rev)||0; return { date: x.date, total: parseInt(x.total_orders)||0, grossRev: gr, rtoRev: parseFloat(x.rto_rev)||0, returnRev: parseFloat(x.return_rev)||0, cirRev: parseFloat(x.cir_rev)||0, cancelRev: parseFloat(x.cancel_rev)||0, exchRev: parseFloat(x.exch_rev)||0, rtoPct: gr > 0 ? ((parseFloat(x.rto_rev)||0)+(parseFloat(x.return_rev)||0))/gr*100 : 0, exchPct: gr > 0 ? (parseFloat(x.exch_rev)||0)/gr*100 : 0, cirPct: gr > 0 ? (parseFloat(x.cir_rev)||0)/gr*100 : 0, cancelPct: gr > 0 ? (parseFloat(x.cancel_rev)||0)/gr*100 : 0 } }),
          // Store-wise EBO P&L drill-down (confirmed 2026-08-20) — one row per (unifiedstorename,
          // month). Revenue/returns use the same computeNetRevenueMeasures formula as the
          // channel-level netCalc above, just re-run per store×month instead of once for all of
          // EBO. SKU cost rows are exposed separately (storeSkuCostRows) so the frontend can apply
          // the same weight-slab SnD formula the channel-wide skuCostRows uses, scoped per store. Rows whose
          // store_id has no unifiedstorename mapping go to an "Unmapped / Other" row and explicitly-
          // "Ignore" ids to "Ignored (UTSAV)" (api/_store_pnl.js storeNameFor) instead of being dropped,
          // so the store table's Total Gross equals the Financial View (fix/pnl-data item 4).
          storeRows: (r.eboStoreMonthly || []).reduce((acc, x) => {
            const storeName = storeNameFor(storeIdMap, x.store_id)
            const sm = computeNetRevenueMeasures({
              gross_inc_gst: x.gross_inc_gst, gross_exc_gst: x.gross_exc_gst,
              cir_rev: x.cir_rev, rto_rev: x.rto_rev, return_rev: x.return_rev, cancel_rev: x.cancel_rev,
            })
            const fixedCosts = scaleFixedCosts(getCostForMonth(storeCosts, storeName, x.month, sm.netRevenueExcGst), eboBrandShare(storeName, x.month))
            acc.push({
              storeName, month: x.month,
              gross: sm.grossIncGst, excRev: sm.grossExcGst, netRev: sm.netRevenueExcGst,
              cancelRev: sm.cancelRev, rtoRev: sm.rtoRev, returnRev: sm.returnRev, cirRev: sm.cirRev,
              orders: parseInt(x.orders) || 0, units: parseInt(x.units) || 0,
              weightGms: parseFloat(x.weight_gms) || 0,
              fixedCosts,
            })
            return acc
          }, []),
          storeSkuCostRows: (r.eboStoreSkuCosts || []).map(x => {
            const storeName = storeNameFor(storeIdMap, x.store_id)
            return storeName ? {
              storeName, month: x.month, sku: x.sku,
              orderStatus: x.order_status || 'Delivered',
              weightSlab: x.weight_slab != null ? parseInt(x.weight_slab) : null,
              lineCount: parseInt(x.line_count) || 0,
              totalQty: parseInt(x.total_qty) || 0,
              grossIncGst: parseFloat(x.gross_inc_gst) || 0,
            } : null
          }).filter(Boolean),
        }
      })(),
      amzSC: {
        totalOrders: parseInt(r.amzSCTotals?.[0]?.orders) || 0,
        totalUnits: parseInt(r.amzSCTotals?.[0]?.units) || 0,
        // Shared measures layer — same formula as Shopify/EBO/All tab.
        netCalc: (() => {
          const m = computeNetRevenueMeasures(r.amzSCNetCalc?.[0] || {})
          return { gross: m.grossIncGst, cancelRev: m.cancelRev, returnRev: m.returnRev, afterReturns: m.netRevenueIncGst, netRev: m.netRevenueExcGst, gstRatio: m.grossIncGst > 0 ? (m.grossIncGst - m.grossExcGst) / m.grossIncGst : 0 }
        })(),
        prevRev: parseFloat((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Seller Central')?.rev) || 0,
        prevExcRev: parseFloat((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Seller Central')?.exc_rev) || 0,
        prevOrders: parseInt((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Seller Central')?.orders) || 0,
        prevUnits: parseInt((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Seller Central')?.units) || 0,
        prevFbaRev: parseFloat((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Seller Central')?.fba_rev) || 0,
        prevCancelledOrders: parseInt((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Seller Central')?.cancelled_orders) || 0,
        prevShippedOrders: parseInt((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Seller Central')?.shipped_orders) || 0,
        prevDaily: prevDailyByChannelMap['Amazon'] || [],
        // rev/excRev/units now summed from amzSCSubCatChannel (the SAME query subCatChannel/
        // catChannel/skuChannel below already read) instead of amzSCFulfillment's own independent
        // SUM — confirmed bug fix 2026-10-22: the two queries had different WHERE clauses
        // (amzSCFulfillment additionally filtered FulfilmentStatus != 'Cancelled' and
        // SellingPrice_Inc_GST > 0), so Sales tab's FBA/MFN units/revenue silently diverged from
        // PnL's Category/SubCategory tables by ~1.85%. `orders` still comes from amzSCFulfillment's
        // own COUNT(DISTINCT OrderId) — that can't be safely summed from amzSCSubCatChannel's rows
        // without double-counting any order spanning multiple SubCategories.
        fulfillment: (() => {
          const orderCountByCh = Object.fromEntries((r.amzSCFulfillment || []).map(x => [x.fulfillment_channel === 'Amazon' ? 'FBA' : 'MFN', parseInt(x.orders) || 0]))
          const sums = { FBA: { rev: 0, excRev: 0, units: 0 }, MFN: { rev: 0, excRev: 0, units: 0 } }
          ;(r.amzSCSubCatChannel || []).forEach(x => {
            const s = sums[x.ch]
            if (!s) return
            s.rev += parseFloat(x.rev) || 0; s.excRev += parseFloat(x.exc_rev) || 0; s.units += parseInt(x.units) || 0
          })
          return ['FBA', 'MFN'].map(type => ({ type, orders: orderCountByCh[type] || 0, rev: sums[type].rev, excRev: sums[type].excRev, units: sums[type].units }))
        })(),
        status: (r.amzSCStatus || []).map(x => ({ status: x.order_status, orders: parseInt(x.orders)||0 })),
        // orderStatusDebug removed 2026-10-19 alongside its source query (confirmed dead, see
        // amzSCOrderStatusDebug removal comment above).
        // Resolved per-State Return Revenue (NEW, additive, 2026-10-22) — overrides the raw
        // live-only RTO+Return figure, same resolved-rate engine as D2C's geography fix.
        states: (() => {
          const stateResolved = resolveDailySkuComponents(
            (r.amzSCDailyStateComponents || []).map(x => ({ state: x.state, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, return_rev: x.return_rev, cancel_rev: x.cancel_rev })),
            buildRollingRateMap(r.amzSCStateComponentRateMature || [], CHANNEL_COMPONENTS.amazonSCGeo, x => x.state),
            CHANNEL_COMPONENTS.amazonSCGeo,
            x => x.state,
          )
          const resolvedByState = {}
          stateResolved.forEach(x => { resolvedByState[x.sku] = (resolvedByState[x.sku] || 0) + x.totalReturnRev })
          return (r.amzSCStates || []).map(x => ({ state: x.ship_state, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, rtoOrders: parseInt(x.rto_orders)||0, returnRev: resolvedByState[x.ship_state] ?? (parseFloat(x.return_rev)||0) }))
        })(),
        statePrevMap: Object.fromEntries((r.amzSCStatesPrev||[]).map(x => [x.ship_state, parseFloat(x.rev)||0])),
        cityPrevMap: Object.fromEntries((r.amzSCCitiesPrev||[]).map(x => [x.city, parseFloat(x.rev)||0])),
        stateTotal: (r.amzSCStates||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        cityTotal: (r.amzSCCities||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        skus: (r.amzSCSKUs || []).map(x => ({ sku: x.sku, asin: x.asin, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0 })),
        daily: (r.amzSCDaily || []).map(x => ({ date: x.date, type: x.fulfillment_channel === 'Amazon' ? 'FBA' : 'MFN', orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        returnRate: (() => {
          const nc = r.amzSCNetCalc?.[0] || {}
          const totalRev = parseFloat(nc.gross_inc_gst) || 0
          const returnedRev = parseFloat(nc.return_rev) || 0
          const pct = totalRev > 0 ? Math.round(returnedRev / totalRev * 1000) / 10 : 0
          return { pct, daily: [], rollOrders: totalRev, rollReturned: returnedRev }
        })(),
        // Mature-window (today-44d to today-14d) return rate, replicated from Shopify's
        // shReturnRateMature pattern — confirmed 2026-10-19 safe to reuse unchanged since Amazon
        // SC's Order_Status also carries genuine separate Cancelled/RTO/CIR/Return values (see
        // amzSCReturnRateMature query comment). Used for the Provisional Return% shown alongside
        // this channel's own live-range returnRate above, never replacing it.
        returnRateMature: buildReturnRateMature(r.amzSCReturnRateMature),
        regionRows: (r.amzSCRegion || []).map(x => ({ region: x.region, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
        tierRows: (r.amzSCTier || []).map(x => ({ tier: parseInt(x.city_tier)||x.city_tier, label: x.tier_label, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
        topStates: (r.amzSCStates || []).slice(0, 6).map(x => ({ name: x.ship_state, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: 0 })),
        // Resolved per-City Return Revenue (NEW, additive, 2026-10-22) — same engine as states above.
        cities: (() => {
          const cityResolved = resolveDailySkuComponents(
            (r.amzSCDailyCityComponents || []).map(x => ({ city: x.city, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, return_rev: x.return_rev, cancel_rev: x.cancel_rev })),
            buildRollingRateMap(r.amzSCCityComponentRateMature || [], CHANNEL_COMPONENTS.amazonSCGeo, x => x.city),
            CHANNEL_COMPONENTS.amazonSCGeo,
            x => x.city,
          )
          const resolvedByCity = {}
          cityResolved.forEach(x => { resolvedByCity[x.sku] = (resolvedByCity[x.sku] || 0) + x.totalReturnRev })
          return (r.amzSCCities || []).map(x => ({ city: x.city, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, rtoOrders: parseInt(x.rto_orders)||0, returnRev: resolvedByCity[x.city] ?? (parseFloat(x.return_rev)||0) }))
        })(),
        // cancelRev/rtoRev/cirRev/returnRev below are overridden from amzSCResolvedByCatSubCat/
        // amzSCResolvedBySku (built above from the SAME resolveDailySkuComponents() output as
        // resolvedDailySKU) — confirmed bug fix 2026-10-22, same class of fix as D2C/EBO. No
        // FBA/MFN split exists in the resolved source, so each row's resolved share is this row's
        // own gross ÷ the SKU's (catChannel: Category's) total gross across both channels.
        catChannel: (() => {
          const map = {}
          const catGrossByCh = {}
          ;(r.amzSCCatChannel || []).forEach(x => { catGrossByCh[x.Category] = (catGrossByCh[x.Category] || 0) + (parseFloat(x.rev) || 0) })
          ;(r.amzSCCatChannel || []).forEach(x => {
            if (!map[x.Category]) map[x.Category] = {}
            const resolved = amzSCResolvedByCatSubCat[x.Category]
            const rowRev = parseFloat(x.rev) || 0
            const share = resolved && catGrossByCh[x.Category] > 0 ? rowRev / catGrossByCh[x.Category] : 0
            // returnedUnits added from resolved.returnUnits*share (confirmed 2026-10-22, same
            // per-component resolved-units pattern as revenue) — the field netRevenueOf() reads
            // for COGS netUnits, same proportional distribution as the revenue fields above.
            map[x.Category][x.ch] = { rev: rowRev, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, returnedUnits: resolved ? resolved.returnUnits*share : 0, orders: parseInt(x.orders)||0, cancelRev: resolved ? resolved.cancelRev*share : (parseFloat(x.cancel_rev)||0), rtoRev: resolved ? resolved.rtoRev*share : (parseFloat(x.rto_rev)||0), cirRev: resolved ? resolved.cirRev*share : (parseFloat(x.cir_rev)||0), exchRev: parseFloat(x.exch_rev)||0, returnRev: resolved ? resolved.returnRev*share : (parseFloat(x.return_rev)||0) }
          })
          return map
        })(),
        subCatChannel: (() => {
          const map = {}
          const subCatGrossByCh = {}
          ;(r.amzSCSubCatChannel || []).forEach(x => { const k = `${x.Category}::${x.SubCategory}`; subCatGrossByCh[k] = (subCatGrossByCh[k] || 0) + (parseFloat(x.rev) || 0) })
          ;(r.amzSCSubCatChannel || []).forEach(x => {
            if (!map[x.Category]) map[x.Category] = {}
            if (!map[x.Category][x.SubCategory]) map[x.Category][x.SubCategory] = {}
            const key = `${x.Category}::${x.SubCategory}`
            const resolved = amzSCResolvedByCatSubCat[key]
            const rowRev = parseFloat(x.rev) || 0
            const share = resolved && subCatGrossByCh[key] > 0 ? rowRev / subCatGrossByCh[key] : 0
            // returnedUnits overridden from resolved.returnUnits*share (confirmed 2026-10-22, same
            // per-component resolved-units pattern as revenue) instead of the raw returned_units
            // count, so COGS/GM stays consistent with the resolved Return%/Net Revenue.
            map[x.Category][x.SubCategory][x.ch] = { rev: rowRev, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, returnedUnits: resolved ? resolved.returnUnits*share : (parseInt(x.returned_units)||0), orders: parseInt(x.orders)||0, cancelRev: resolved ? resolved.cancelRev*share : (parseFloat(x.cancel_rev)||0), rtoRev: resolved ? resolved.rtoRev*share : (parseFloat(x.rto_rev)||0), cirRev: resolved ? resolved.cirRev*share : (parseFloat(x.cir_rev)||0), exchRev: parseFloat(x.exch_rev)||0, returnRev: resolved ? resolved.returnRev*share : (parseFloat(x.return_rev)||0) }
          })
          return map
        })(),
        skuChannel: (() => {
          const map = {}
          const skuGrossByCh = {}
          ;(r.amzSCSKUChannel || []).forEach(x => { skuGrossByCh[x.sku] = (skuGrossByCh[x.sku] || 0) + (parseFloat(x.rev) || 0) })
          ;(r.amzSCSKUChannel || []).forEach(x => {
            if (!map[x.Category]) map[x.Category] = {}
            if (!map[x.Category][x.SubCategory]) map[x.Category][x.SubCategory] = {}
            if (!map[x.Category][x.SubCategory][x.sku]) map[x.Category][x.SubCategory][x.sku] = {}
            const resolved = amzSCResolvedBySku[x.sku]
            const rowRev = parseFloat(x.rev) || 0
            const share = resolved && skuGrossByCh[x.sku] > 0 ? rowRev / skuGrossByCh[x.sku] : 0
            // returnedUnits overridden from resolved.returnUnits*share — same pattern as catChannel/
            // subCatChannel above (confirmed 2026-10-22).
            map[x.Category][x.SubCategory][x.sku][x.ch] = { rev: rowRev, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, returnedUnits: resolved ? resolved.returnUnits*share : (parseInt(x.returned_units)||0), orders: parseInt(x.orders)||0, cancelRev: resolved ? resolved.cancelRev*share : (parseFloat(x.cancel_rev)||0), rtoRev: resolved ? resolved.rtoRev*share : (parseFloat(x.rto_rev)||0), cirRev: resolved ? resolved.cirRev*share : (parseFloat(x.cir_rev)||0), exchRev: parseFloat(x.exch_rev)||0, returnRev: resolved ? resolved.returnRev*share : (parseFloat(x.return_rev)||0) }
          })
          return map
        })(),
        dailyCat: (r.amzSCDailyCat || []).map(x => ({ date: x.date, category: x.category, subcategory: x.subcategory, ch: x.ch, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        catPrevMap: Object.fromEntries((r.amzSCCatChannelPrev||[]).map(x => [x.Category, parseFloat(x.rev)||0])),
        subCatPrevMap: (r.amzSCSubCatChannelPrev||[]).reduce((m,x) => { m[`${x.Category}::${x.SubCategory}`] = parseFloat(x.rev)||0; return m }, {}),
        skuPrevMap: (r.amzSCSKUChannelPrev||[]).reduce((m,x) => { if (!m[x.Category]) m[x.Category] = {}; if (!m[x.Category][x.SubCategory]) m[x.Category][x.SubCategory] = {}; m[x.Category][x.SubCategory][x.sku] = parseFloat(x.rev)||0; return m }, {}),
        // Day-wise S&D rate card — see RATE_COVERAGE_FLOOR/rollingStart/rollingEnd comment above
        // for why this replaced the old "orders older than 30 days = fully real, newer = fully
        // estimated" split. For each (OrderDate, Category, SubCategory): if enough of that day's
        // orders already have a settlement match (coverage ≥ RATE_COVERAGE_FLOOR), trust that
        // day's own real rate and "gross it up" — apply it to the FULL day's net revenue, not
        // just the matched slice, on the assumption the unsettled residual behaves like the
        // settled majority. Below the floor (freshly placed orders, ~0% settled yet), borrow the
        // rolling-window rate instead. sndBySku is the final per-SKU total, summed across every
        // (date, category, subcategory) bucket that SKU appears in within the selected range.
        // Computed once as {sndBySku, dailyPnLBySku} and destructured below into two response
        // fields — sndBySku (whole-range, for the Financial View table) and dailyPnLBySku
        // (date-keyed, for the PnL trend chart's day-wise SnD%/CM1% lines).
        ...(() => {
          const netRevOf = row => {
            const gross = parseFloat(row.gross) || 0
            const excRev = parseFloat(row.exc_rev) || 0
            const totalReturnRev = (parseFloat(row.cancel_rev)||0) + (parseFloat(row.rto_rev)||0) + (parseFloat(row.cir_rev)||0) + (parseFloat(row.return_rev)||0)
            const gstRatio = gross > 0 ? Math.max(0, (gross - excRev) / gross) : 0
            return Math.max(gross - totalReturnRev, 0) * (1 - gstRatio)
          }
          const sndOf = row => -((parseFloat(row.logistics)||0) + (parseFloat(row.storage)||0) + (parseFloat(row.fulfilment_selling)||0) + (parseFloat(row.other)||0))

          // Rolling-window rate per (Category, SubCategory), falling back to a Seller-Central-
          // wide blended rate ('ALL') for any SubCategory with no volume in that window.
          const rollingNetBySubcat = {}
          ;(r.amzSCRollingNetRevenue || []).forEach(x => { rollingNetBySubcat[`${x.category}::${x.subcategory}`] = netRevOf(x) })
          const rollingSndBySubcat = {}
          ;(r.amzSCRollingRate || []).forEach(x => { rollingSndBySubcat[`${x.category}::${x.subcategory}`] = sndOf(x) })
          let allRollingNet = 0, allRollingSnd = 0
          Object.entries(rollingNetBySubcat).forEach(([key, net]) => { allRollingNet += net; allRollingSnd += rollingSndBySubcat[key] || 0 })
          const allRollingPct = allRollingNet > 0 ? allRollingSnd / allRollingNet : 0
          const rollingPctFor = key => {
            const net = rollingNetBySubcat[key]
            return net > 0 ? (rollingSndBySubcat[key] || 0) / net : allRollingPct
          }

          // This day/category/subcategory's own coverage% and real rate, from the settled slice.
          const dailySettled = {}
          ;(r.amzSCDailySettlement || []).forEach(x => {
            const key = `${x.order_date}::${x.category}::${x.subcategory}`
            dailySettled[key] = { snd: sndOf(x), matchedNet: netRevOf({ gross: x.matched_gross, exc_rev: x.matched_exc_rev, cancel_rev: x.matched_cancel_rev, rto_rev: x.matched_rto_rev, cir_rev: x.matched_cir_rev, return_rev: x.matched_return_rev }) }
          })

          // Full-day net revenue per (date, category, subcategory), used both as the coverage
          // denominator and as what the chosen rate (day's own, or rolling) gets grossed up
          // against — rolled up from the per-SKU rows below.
          const dailyTotalNet = {}
          const rows = r.amzSCDailyNetBySKU || []
          rows.forEach(x => {
            const key = `${x.order_date}::${x.category}::${x.subcategory}`
            dailyTotalNet[key] = (dailyTotalNet[key] || 0) + netRevOf(x)
          })

          const pctFor = key => {
            const settled = dailySettled[key]
            const totalNet = dailyTotalNet[key] || 0
            const coverage = settled && totalNet > 0 ? settled.matchedNet / totalNet : 0
            if (coverage >= RATE_COVERAGE_FLOOR && settled.matchedNet > 0) return settled.snd / settled.matchedNet
            return rollingPctFor(key.split('::').slice(1).join('::'))
          }

          const sndBySku = {}
          rows.forEach(x => {
            const key = `${x.order_date}::${x.category}::${x.subcategory}`
            const net = netRevOf(x)
            sndBySku[x.sku] = (sndBySku[x.sku] || 0) + net * pctFor(key)
          })

          // MFN (self-ship) logistics/fulfilment cost — Amazon's settlement report has no fee
          // for these orders at all (Amazon isn't involved in fulfilment), so the settlement-
          // based S&D above always reads zero for MFN SKUs. Filled in here from the same weight-
          // slab rate card Shopify uses, applied outcome-specific: a plain delivered/dispatched/
          // still-in-transit (null status) order only ever incurs the forward leg + fulfilment
          // prep; RTO adds the rto_logistics leg (shipped out AND came back); Return/CIR (a
          // completed delivery the customer sent back) adds the reverse_logistics leg instead;
          // Cancelled assumes packing already happened before cancellation was known, so it's
          // charged fulfilment cost only, with no logistics leg since it never actually shipped.
          const slabs = loadSndRateSlabs()
          ;(r.amzSCMFNOrderWeights || []).forEach(x => {
            const rate = rateForWeight(slabs, parseFloat(x.order_weight) || 0)
            if (!rate) return
            const status = x.order_status || ''
            let cost = rate.fulfilment
            if (status === 'RTO') cost += rate.forward + rate.rto
            else if (status === 'Return' || status === 'CIR') cost += rate.forward + rate.reverse
            else if (status !== 'Cancelled') cost += rate.forward
            const share = parseFloat(x.weight_share) || 0
            sndBySku[x.sku] = (sndBySku[x.sku] || 0) + share * cost
          })

          // Stock-movement cost (mother warehouse → FBA/3PL regional warehouse), ₹4/kg, per
          // ORDER LINE ITEM — unlike the pooled per-order weight above, each SKU line here gets
          // its own slab independently (a 2-SKU order with 1.5kg + 2.5kg lines is charged for a
          // 2kg slab AND a 3kg slab separately, not one combined slab for the whole order).
          // Applies to both FBA and MFN since both involve a warehouse transfer.
          const STOCK_MOVEMENT_RATE_PER_KG = 4
          ;(r.amzSCLineItemWeights || []).forEach(x => {
            const lineWeightGm = parseFloat(x.line_weight) || 0
            if (lineWeightGm <= 0) return
            const rate = rateForWeight(slabs, lineWeightGm)
            if (!rate) return
            const slabKg = rate.weightGm / 1000
            sndBySku[x.sku] = (sndBySku[x.sku] || 0) + slabKg * STOCK_MOVEMENT_RATE_PER_KG
          })

          // Day-wise per-SKU SnD, same 3-part composition as sndBySku above (settlement gross-up
          // + MFN weight-slab + stock-movement) but keyed by date too, not just SKU — feeds the
          // PnL trend chart's day-wise SnD%/CM1% lines. Kept separate from sndBySku (which stays
          // whole-range, for the Financial View table) rather than replacing it, since the table
          // doesn't need date granularity and this would only add overhead there.
          const dailySndBySku = {}
          const addDaily = (date, sku, amount) => {
            const key = `${date}::${sku}`
            dailySndBySku[key] = (dailySndBySku[key] || 0) + amount
          }
          rows.forEach(x => { addDaily(x.order_date, x.sku, netRevOf(x) * pctFor(`${x.order_date}::${x.category}::${x.subcategory}`)) })
          ;(r.amzSCMFNOrderWeights || []).forEach(x => {
            const rate = rateForWeight(slabs, parseFloat(x.order_weight) || 0)
            if (!rate) return
            const status = x.order_status || ''
            let cost = rate.fulfilment
            if (status === 'RTO') cost += rate.forward + rate.rto
            else if (status === 'Return' || status === 'CIR') cost += rate.forward + rate.reverse
            else if (status !== 'Cancelled') cost += rate.forward
            addDaily(x.order_date, x.sku, (parseFloat(x.weight_share) || 0) * cost)
          })
          ;(r.amzSCLineItemWeights || []).forEach(x => {
            const lineWeightGm = parseFloat(x.line_weight) || 0
            if (lineWeightGm <= 0) return
            const rate = rateForWeight(slabs, lineWeightGm)
            if (!rate) return
            addDaily(x.order_date, x.sku, (rate.weightGm / 1000) * STOCK_MOVEMENT_RATE_PER_KG)
          })
          // Rolled up to {date, sku, gross, excRev, net, totalReturnRev, units, returnedUnits,
          // snd} — units/returnedUnits let the frontend derive netUnits for COGS (same formula
          // as PnLFinancialTable's mapRow), gross/excRev/net/totalReturnRev feed the trend
          // chart's revenue/returns/ROAS lines, snd feeds the SnD%/CM1% lines.
          // totalReturnRev below now comes from amzSCResolvedForMaps (the SAME per-(sku,day)
          // resolved engine as resolvedDailySKU/catChannel/subCatChannel/skuChannel above), keyed
          // by (date, sku) — NOT this row's own raw cancel_rev/rto_rev/cir_rev/return_rev columns,
          // confirmed bug fix 2026-10-22: same stale-formula class as Flipkart's dailyPnLBySku bug
          // (bypassed the resolved engine's 15-day immature-window substitution entirely), here
          // understating recent-day returns instead of overstating them — feeds the Financial
          // Table's Amazon SC SKU rows and the trend chart's day-wise Returns/Net Revenue line.
          const amzSCResolvedByDateSku = {}
          amzSCResolvedForMaps.forEach(row => { amzSCResolvedByDateSku[`${row.date}::${row.sku}`] = row.totalReturnRev })
          const dailyBySkuMap = {}
          rows.forEach(x => {
            const key = `${x.order_date}::${x.sku}`
            if (!dailyBySkuMap[key]) dailyBySkuMap[key] = { date: x.order_date, sku: x.sku, gross: 0, excRev: 0, net: 0, totalReturnRev: 0, units: 0, returnedUnits: 0 }
            const totalReturnRev = amzSCResolvedByDateSku[key] ?? ((parseFloat(x.cancel_rev)||0) + (parseFloat(x.rto_rev)||0) + (parseFloat(x.cir_rev)||0) + (parseFloat(x.return_rev)||0))
            const gross = parseFloat(x.gross) || 0
            const excRev = parseFloat(x.exc_rev) || 0
            const gstRatio = gross > 0 ? Math.max(0, (gross - excRev) / gross) : 0
            const net = Math.max(gross - totalReturnRev, 0) * (1 - gstRatio)
            dailyBySkuMap[key].gross += gross
            dailyBySkuMap[key].excRev += excRev
            dailyBySkuMap[key].net += net
            dailyBySkuMap[key].totalReturnRev += totalReturnRev
            dailyBySkuMap[key].units += parseInt(x.units) || 0
            dailyBySkuMap[key].returnedUnits += parseInt(x.returned_units) || 0
          })
          const dailyPnLBySku = Object.entries(dailyBySkuMap).map(([key, v]) => ({ ...v, snd: dailySndBySku[key] || 0 }))

          return { sndBySku, dailyPnLBySku }
        })(),
        // ── Resolved per-component Return Revenue/Net Revenue, SKU x day grain (NEW, additive,
        // 2026-10-22) — same engine as Shopify/D2C's resolvedDailySKU: mature days use real
        // per-day RTO/Return/CIR/Cancelled revenue, immature days (last 15 days) substitute each
        // SKU's own rolling 30-day-window rate per component. Amazon Seller Central has no
        // Exchange status (confirmed live 2026-10-22), so all 4 tracked components count toward
        // Total Return Revenue/%. Purely additive — amzSCDailyNetBySKU/dailyPnLBySku/sndBySku
        // above are untouched.
        resolvedDailySKU: amzSCResolvedForMaps,
      },
      amzVCMatrix: {
        // returnRev below overridden from amzVCResolvedByCatSubCat/amzVCResolvedBySku (built above
        // from the SAME resolveDailySkuComponents() output as amzVC.resolvedDailySKU) — confirmed
        // bug fix 2026-10-22, same class of fix as Amazon SC/D2C/EBO above.
        catData: (() => {
          const map = {}
          ;(r.amzVCCat || []).forEach(x => { const resolved = amzVCResolvedByCatSubCat[x.Category]; map[x.Category] = { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, orders: parseInt(x.orders)||0, returnRev: resolved?.returnRev ?? 0 } })
          return map
        })(),
        subCatData: (() => {
          const map = {}
          ;(r.amzVCSubCat || []).forEach(x => {
            if (!map[x.Category]) map[x.Category] = {}
            const resolved = amzVCResolvedByCatSubCat[`${x.Category}::${x.SubCategory}`]
            // returnedUnits overridden from resolved.returnUnits (confirmed 2026-10-22, same
            // per-component resolved-units pattern as revenue).
            map[x.Category][x.SubCategory] = { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, orders: parseInt(x.orders)||0, returnedUnits: resolved?.returnUnits ?? (parseInt(x.returned_units)||0), returnRev: resolved?.returnRev ?? (parseFloat(x.return_rev)||0) }
          })
          return map
        })(),
        skuData: (() => {
          const map = {}
          ;(r.amzVCSKU || []).forEach(x => {
            if (!map[x.Category]) map[x.Category] = {}
            if (!map[x.Category][x.SubCategory]) map[x.Category][x.SubCategory] = {}
            const resolved = amzVCResolvedBySku[x.sku]
            map[x.Category][x.SubCategory][x.sku] = { rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, orders: parseInt(x.orders)||0, returnedUnits: resolved?.returnUnits ?? (parseInt(x.returned_units)||0), returnRev: resolved?.returnRev ?? (parseFloat(x.return_rev)||0) }
          })
          return map
        })(),
        dailyCat: (r.amzVCDailyCat || []).map(x => ({ date: x.date, category: x.category, subcategory: x.subcategory, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        catPrevMap: Object.fromEntries((r.amzVCCatPrev||[]).map(x => [x.Category, parseFloat(x.rev)||0])),
        subCatPrevMap: (r.amzVCSubCatPrev||[]).reduce((m,x) => { m[`${x.Category}::${x.SubCategory}`] = parseFloat(x.rev)||0; return m }, {}),
        skuPrevMap: (r.amzVCSKUPrev||[]).reduce((m,x) => { if (!m[x.Category]) m[x.Category] = {}; if (!m[x.Category][x.SubCategory]) m[x.Category][x.SubCategory] = {}; m[x.Category][x.SubCategory][x.sku] = parseFloat(x.rev)||0; return m }, {}),
        // Vendor Central S&D — stock movement only: ₹10/kg on the row's total weight, rounded up
        // to the weight slab (rateForWeight). Each row is one (OrderDate, Category, SubCategory,
        // SKU) bucket. The ASP-slab margin% (Old/BAU/Event) was removed 2026-12-21 (Suraj): the
        // fact table's VC selling price is now the PO rate, so the margin is already out of
        // revenue. Rows with no sales units/gross still get no SnD, as before.
        // Computed once as {sndBySku, dailyPnLBySku} and destructured into both response fields
        // — sndBySku (whole-range) and dailyPnLBySku (date-keyed, for the trend chart's day-wise
        // SnD%/CM1% lines, same purpose as Seller Central's dailyPnLBySku above). Net Revenue now
        // subtracts real returns (totalReturnRev, from Order_Status='Return' rows) the same way
        // every other channel does — (gross − totalReturnRev) × (1 − gstRatio) — no longer just
        // gross-ex-GST. SnD only applies when the row has real sales (Return rows get zero SnD —
        // confirmed with user: the sale that would have incurred the cost didn't happen).
        ...(() => {
          const weightSlabs = loadSndRateSlabs()
          const STOCK_MOVEMENT_RATE_PER_KG = PO_CHANNEL_STOCK_MOVEMENT_PER_KG
          const sndBySku = {}
          const dailyPnLBySku = []
          // returnRev below now comes from amzVCResolvedForMaps (the SAME per-(sku,day) resolved
          // engine as resolvedDailySKU/catData/subCatData/skuData above), keyed by (date, sku) —
          // NOT this row's own raw vcReturnsSelectFragment()-based return_rev column, confirmed bug
          // fix 2026-10-22: same stale-formula class as Flipkart/Amazon SC's dailyPnLBySku bugs
          // (bypassed the resolved engine's 15-day immature-window substitution entirely).
          const amzVCResolvedByDateSku = {}
          amzVCResolvedForMaps.forEach(row => { amzVCResolvedByDateSku[`${row.date}::${row.sku}`] = row.totalReturnRev })
          ;(r.amzVCDailySKU || []).forEach(x => {
            const units = parseFloat(x.units) || 0
            const gross = parseFloat(x.gross) || 0
            const excRev = parseFloat(x.exc_rev) || 0
            const returnRev = amzVCResolvedByDateSku[`${x.order_date}::${x.sku}`] ?? (parseFloat(x.return_rev) || 0)
            const returnedUnits = parseInt(x.returned_units) || 0
            const salesUnits = units - returnedUnits
            const salesGross = gross - returnRev
            const gstRatio = gross > 0 ? Math.max(0, (gross - excRev) / gross) : 0
            const net = Math.max(gross - returnRev, 0) * (1 - gstRatio)

            let snd = 0
            // Same gate as before (sales units AND sales gross > 0). A row with units but a
            // null gross (e.g. FR-UCWSC-MB1 on 2026-07-04) still stays in dailyPnLBySku below so
            // Units KPI and trend agree; it just carries no SnD.
            if (salesUnits > 0 && salesGross > 0) {
              const weightGm = parseFloat(x.total_weight) || 0
              if (weightGm > 0) {
                const wRate = rateForWeight(weightSlabs, weightGm)
                if (wRate) snd += (wRate.weightGm / 1000) * STOCK_MOVEMENT_RATE_PER_KG
              }
              sndBySku[x.sku] = (sndBySku[x.sku] || 0) + snd
            }
            if (units > 0 || gross > 0) {
              dailyPnLBySku.push({ date: x.order_date, sku: x.sku, gross, excRev, net, totalReturnRev: returnRev, units, returnedUnits, snd })
            }
          })
          // Pure-return days (a SKU's return posted on a day with zero sales for that SKU) never
          // appear in r.amzVCDailySKU at all — that query only returns rows with real sale activity
          // — so amzVCResolvedForMaps (built from amzVCDailySKUComponents, which DOES carry these
          // zero-gross rows) has ~10.8K more (date,sku) rows than dailyPnLBySku for a typical range,
          // worth ~₹1.7L of totalReturnRev (confirmed live 2026-10-22). Patched in here so the trend
          // chart's day-wise Returns line doesn't silently drop real, already-resolved return
          // revenue just because the day had no matching sale.
          const coveredKeys = new Set(dailyPnLBySku.map(d => `${d.date}::${d.sku}`))
          amzVCResolvedForMaps.forEach(row => {
            const key = `${row.date}::${row.sku}`
            if (coveredKeys.has(key) || row.gross > 0) return
            dailyPnLBySku.push({ date: row.date, sku: row.sku, gross: 0, excRev: 0, net: -row.totalReturnRev, totalReturnRev: row.totalReturnRev, units: 0, returnedUnits: 0, snd: 0 })
          })
          return { sndBySku, dailyPnLBySku }
        })(),
      },
      amzVC: {
        // ── Resolved per-component Return Revenue/Net Revenue, SKU x day grain (NEW, additive,
        // 2026-10-22) — Amazon Vendor Central has only a Return status, single-component
        // resolution, same engine as CRED/Firstcry.
        resolvedDailySKU: amzVCResolvedForMaps,
        prevRev: parseFloat((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Vendor Central')?.rev) || 0,
        prevExcRev: parseFloat((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Vendor Central')?.exc_rev) || 0,
        prevUnits: parseInt((r.prevAmzSC || []).find(x => x.SubChannel === 'Amazon Vendor Central')?.units) || 0,
        // returnRev = Order_Status='Return' revenue (SellingPrice_Inc_GST) for this account — the
        // canonical, revenue-based return figure (matches computeNetRevenueMeasures's return_rev
        // and chMap['Amazon'].netRev's vcReturnRev above). `returns` (a line-item COUNT) is kept
        // for any consumer still displaying a raw returned-order count, but Returns% must ALWAYS
        // be derived as returnRev ÷ orderedRev (revenue ÷ revenue) — never returns ÷ units, which
        // divides a line-item count by an unrelated unit sum (the confirmed Sales-tab VC bug).
        accounts: (r.amzVCAccounts || []).map(x => ({ prevOrderedRev: (() => { const p = (r.amzVCAccountsPrev || []).find(y => y.vendor_account === x.vendor_account); return p ? parseFloat(p.ordered_rev) || 0 : null })(), account: x.vendor_account, orderedUnits: parseInt(x.ordered_units)||0, orderedRev: parseFloat(x.ordered_rev)||0, orderedExcRev: parseFloat(x.ordered_exc_rev)||0, shippedUnits: parseInt(x.shipped_units)||0, shippedRev: parseFloat(x.shipped_rev)||0, returns: parseInt(x.returns)||0, returnRev: parseFloat(x.return_rev)||0 })),
        daily: (() => {
          const realDaily = (r.amzVCDaily || []).map(x => ({ date: x.date, orderedUnits: parseInt(x.ordered_units)||0, orderedRev: parseFloat(x.ordered_rev)||0, shippedUnits: parseInt(x.shipped_units)||0, returnedOrders: 0, estimated: false }))
          const vcDates = realDaily.map(x => x.date).sort()
          const latestVCDate = vcDates[vcDates.length - 1]
          const estimatedVC = []
          if (latestVCDate && latestVCDate < end) {
            const last7 = realDaily.slice(-7)
            const avgRev = Math.round(last7.reduce((s, d) => s + d.orderedRev, 0) / last7.length)
            const avgUnits = Math.round(last7.reduce((s, d) => s + d.orderedUnits, 0) / last7.length)
            const cur = new Date(latestVCDate), end_ = new Date(end)
            cur.setDate(cur.getDate() + 1)
            while (cur <= end_) {
              const d = cur.toISOString().slice(0, 10)
              estimatedVC.push({ date: d, orderedRev: avgRev, orderedUnits: avgUnits, shippedUnits: 0, returnedOrders: 0, estimated: true })
              cur.setDate(cur.getDate() + 1)
            }
          }
          return [...realDaily, ...estimatedVC]
        })(),
        latestVCDate: (() => { const dates = (r.amzVCDaily || []).map(x => x.date).sort(); return dates[dates.length-1] || null })(),
        asins: (r.amzVCASINs || []).map(x => ({ asin: x.asin, sku: x.sku || '—', orderedUnits: parseInt(x.ordered_units)||0, orderedRev: parseFloat(x.ordered_rev)||0, shippedUnits: parseInt(x.shipped_units)||0, returns: parseInt(x.returns)||0 })),
      },
      // amzIntl payload block removed 2026-10-19 — confirmed dead alongside its 11 source queries
      // above (`grep -rn "amzIntl" src/` = 0 matches anywhere in the frontend). See git history
      // for the removed object if ever needed again.
      flipkart: {
        // ── Resolved per-component Return Revenue/Net Revenue, SKU x day grain (NEW, additive,
        // 2026-10-22) — same engine as Shopify/Amazon SC. Flipkart's own Order_Status vocabulary
        // includes RTO/Return/CIR/Cancelled (confirmed against fkReturnRateMature's existing
        // Order_Status IN ('Return','RTO') check); no Exchange status for this channel. Purely
        // additive — fkDailyCat/netCalc/totals below are untouched.
        resolvedDailySKU: fkResolvedForMaps,
        prevRev: parseFloat(r.prevFk?.[0]?.rev) || 0,
        prevExcRev: parseFloat(r.prevFk?.[0]?.exc_rev) || 0,
        prevOrders: parseInt(r.prevFk?.[0]?.orders) || 0,
        prevUnits: parseInt(r.prevFk?.[0]?.units) || 0,
        prevFbfRev: parseFloat(r.prevFk?.[0]?.fbf_rev) || 0,
        prevNonFbfRev: parseFloat(r.prevFk?.[0]?.nonfbf_rev) || 0,
        prevCancelOrders: parseInt(r.prevFk?.[0]?.cancel_orders) || 0,
        prevReturnRev: parseFloat(r.prevFk?.[0]?.return_rev) || 0,
        prevDeliveredRev: parseFloat(r.prevFk?.[0]?.delivered_rev) || 0,
        prevDaily: prevDailyByChannelMap['Flipkart'] || [],
        totals: fkBlock.patchedTotals,
        // Shared measures layer — Flipkart combines Return+RTO as one figure (no separate RTO
        // status, per fkNetCalc's note), so it's passed as return_rev with rto_rev: 0.
        netCalc: (() => {
          const all = fkBlock.patchedTotals.reduce((a, t) => ({ rev: a.rev + t.rev, excRev: a.excRev + t.excRev, cancelRev: a.cancelRev + (t.cancelRev||0), returnRev: a.returnRev + (t.totalReturnRev||0) }), { rev: 0, excRev: 0, cancelRev: 0, returnRev: 0 })
          const m = computeNetRevenueMeasures({ gross_inc_gst: all.rev, gross_exc_gst: all.excRev, cancel_rev: all.cancelRev, return_rev: all.returnRev, rto_rev: 0, cir_rev: 0 })
          return { gross: m.grossIncGst, cancelRev: m.cancelRev, returnRev: m.returnRev, netRev: m.netRevenueExcGst, gstRatio: m.grossIncGst > 0 ? (m.grossIncGst - m.grossExcGst) / m.grossIncGst : 0 }
        })(),
        estTotalRev: fkBlock.estTotalRev, estTotalExcRev: fkBlock.estTotalExcRev, estTotalOrders: fkBlock.estTotalOrders, estTotalUnits: fkBlock.estTotalUnits,
        daily: fkBlock.daily,
        // fkBlock.latestFkDate checked FIRST (confirmed bug fix 2026-10-22, "the last sync was
        // happened [mid-day].. what it's considering is that we have the data till 18th") — it's
        // partial-sync-aware (walks back past any tail day whose revenue is <40% of its trailing
        // 7-day average), unlike fkLatestDate, which is a raw MAX(OrderDate) over the whole table
        // (used only to shift fkStart/fkEnd for future-dated ranges) and would still show the
        // partial day itself as "the latest real date" even though its value on screen is now the
        // estimated replacement, not the real one.
        latestRealDate: fkBlock.latestFkDate || fkLatestDate || null,
        estimatedDays: fkBlock.estimatedDays,
        dataShifted: fkStart !== start,
        status: (r.fkStatus || []).map(x => ({ status: x.status, sub: x.sub, orders: parseInt(x.orders)||0 })),
        skus: (r.fkSKUs || []).map(x => ({ sku: x.sku, sub: x.sub, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0 })),
        returnRate: (() => {
          const rows = r.fkReturnRate || []
          const all = { deliveredRev: 0, returnRev: 0 }
          const bySubMap = {}
          rows.forEach(x => {
            const d = parseFloat(x.total_rev)||0, rt = parseFloat(x.return_rev)||0
            all.deliveredRev += d; all.returnRev += rt
            bySubMap[x.sub] = { deliveredRev: d, returnRev: rt, pct: d > 0 ? rt/d*100 : 0 }
          })
          return { all: { ...all, pct: all.deliveredRev > 0 ? all.returnRev/all.deliveredRev*100 : 0 }, bySub: bySubMap }
        })(),
        // Mature-window (today-44d to today-14d) return rate, Flipkart's own return_rev/total_rev
        // formula (see fkReturnRateMature query + buildFkReturnRateMature comment) — used for the
        // Provisional Return % shown alongside the live returnRate above, never replacing it.
        returnRateMature: buildFkReturnRateMature(r.fkReturnRateMature),
        categories: (r.fkCategories || []).map(x => ({ category: x.category, sub: x.sub, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0, excRev: parseFloat(x.exc_rev)||0, returns: parseInt(x.returns)||0, returnRev: parseFloat(x.return_rev)||0, deliveredRev: parseFloat(x.delivered_rev)||0 })),
        // Resolved per-State/City Return Revenue (NEW, additive, 2026-10-22) — fkStates/fkCities
        // are grouped by (state, sub)/(city, state, sub), but the resolved rate is computed at the
        // combined state/city grain (no FBF/NON-FBF split); since the frontend sums returnRev
        // ACROSS sub rows per state/city anyway (stateMap[x.state].returnRev += ...), the full
        // resolved total is placed on each state/city's FIRST row only and 0 on the rest, so the
        // frontend's own sum still lands on the correct resolved total without double-counting.
        states: (() => {
          const stateResolved = resolveDailySkuComponents(
            (r.fkDailyStateComponents || []).map(x => ({ state: x.state, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, return_rev: x.return_rev, cancel_rev: x.cancel_rev })),
            buildRollingRateMap(r.fkStateComponentRateMature || [], CHANNEL_COMPONENTS.flipkartGeo, x => x.state),
            CHANNEL_COMPONENTS.flipkartGeo,
            x => x.state,
          )
          const resolvedByState = {}
          stateResolved.forEach(x => { resolvedByState[x.sku] = (resolvedByState[x.sku] || 0) + x.totalReturnRev })
          const seenState = new Set()
          return (r.fkStates || []).map(x => {
            const state = (!x.state || x.state.trim() === '-' || x.state.trim() === '') ? 'Others' : x.state
            const first = !seenState.has(state); seenState.add(state)
            return { state, sub: x.sub, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, returnRev: first ? (resolvedByState[state] ?? (parseFloat(x.return_rev)||0)) : 0, deliveredRev: parseFloat(x.delivered_rev)||0 }
          })
        })(),
        cities: (() => {
          const cityResolved = resolveDailySkuComponents(
            (r.fkDailyCityComponents2 || []).map(x => ({ cityKey: `${x.city}::${x.state}`, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, return_rev: x.return_rev, cancel_rev: x.cancel_rev })),
            buildRollingRateMap((r.fkCityComponentRateMature || []).map(x => ({ ...x, cityKey: `${x.city}::${x.state}` })), CHANNEL_COMPONENTS.flipkartGeo, x => x.cityKey),
            CHANNEL_COMPONENTS.flipkartGeo,
            x => x.cityKey,
          )
          const resolvedByCity = {}
          cityResolved.forEach(x => { resolvedByCity[x.sku] = (resolvedByCity[x.sku] || 0) + x.totalReturnRev })
          const seenCity = new Set()
          return (r.fkCities || []).map(x => {
            const key = `${x.city}::${x.state}`
            const first = !seenCity.has(key); seenCity.add(key)
            return { city: x.city, state: x.state, sub: x.sub, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, returnRev: first ? (resolvedByCity[key] ?? (parseFloat(x.return_rev)||0)) : 0, deliveredRev: parseFloat(x.delivered_rev)||0 }
          })
        })(),
        statePrevMap: (r.fkStatesPrev||[]).reduce((m,x) => { const k = `${(!x.state||x.state.trim()==='-'||x.state.trim()==='')?'Others':x.state}::${x.sub}`; m[k] = (m[k]||0) + (parseFloat(x.rev)||0); return m }, {}),
        cityPrevMap: (r.fkCitiesPrev||[]).reduce((m,x) => { const k = `${x.city}::${x.sub}`; m[k] = (m[k]||0) + (parseFloat(x.rev)||0); return m }, {}),
        stateTotalMap: (r.fkStates||[]).reduce((m,x) => { m[x.sub] = (m[x.sub]||0)+(parseFloat(x.rev)||0); return m }, {}),
        cityTotalMap: (r.fkCities||[]).reduce((m,x) => { m[x.sub] = (m[x.sub]||0)+(parseFloat(x.rev)||0); return m }, {}),
        catPrevMap: (r.fkCatPrev||[]).reduce((m,x) => { const k = `${x.category}::${x.sub}`; m[k] = (m[k]||0)+(parseFloat(x.rev)||0); return m }, {}),
        subCatPrevMap: (r.fkSubCatPrev||[]).reduce((m,x) => { const k = `${x.category}::${x.subcategory}::${x.sub}`; m[k] = (m[k]||0)+(parseFloat(x.rev)||0); return m }, {}),
        skuPrevMap: (r.fkSKUPrev||[]).reduce((m,x) => { const k = `${x.category}::${x.subcategory}::${x.sku}::${x.sub}`; m[k] = (m[k]||0)+(parseFloat(x.rev)||0); return m }, {}),
        regions: (r.fkRegions || []).map(x => ({ region: x.region, sub: x.sub, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })),
        // Distributed proportionally by each (subcategory, sub) row's own revenue share of its
        // fulfilment type's real total (2026-10-22, confirmed bug fix) — Sales tab's fk.totals
        // already gets patched with fkBlock's "estimated missing recent days" amount (Flipkart's
        // feed lags a few days; estimated from a 7-day rolling average), but this subCategories
        // array never received the same patch, so PnL's Category/SubCategory tables (which derive
        // from this array, not fk.totals) silently undercounted Flipkart's recent revenue by up to
        // ~10.5% in live testing. No per-category estimate detail exists, so the patch is spread by
        // revenue share rather than fabricated per-category data — keeps PnL's grand total tied
        // exactly to Sales tab's fk.totals while leaving relative category proportions unchanged.
        // returnRev below overridden from fkResolvedByCatSubCat (built above, same resolved engine
        // as resolvedDailySKU) — confirmed bug fix 2026-10-22. subCategories keeps its FBF/NON-FBF
        // `sub` split, which the resolved source doesn't carry, so the Category::SubCategory
        // resolved total is distributed across its `sub` rows by each row's own revenue share
        // (same pattern as Amazon SC's FBA/MFN distribution above).
        // cancelRev added (2026-10-22, confirmed bug fix) — fkSubCatData in PnLPage.jsx previously
        // computed its OWN independent cancelRev as `rev - deliveredRev`, a stale pre-resolved-
        // engine formula that produced a 6x-inflated Cancellation figure (confirmed live: ₹39.3L
        // vs the resolved engine's real ₹6.39L), silently feeding Returns%/Net Revenue even after
        // returnRev itself was fixed. Exposed here from fkResolvedByCatSubCat so PnL can read it
        // directly instead of recomputing from deliveredRev.
        subCategories: (() => {
          const rows = (r.fkSubCategory || []).map(x => ({ category: x.category, subcategory: x.subcategory, sub: x.sub, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, units: parseInt(x.units)||0, returns: parseInt(x.returns)||0, returnRev: parseFloat(x.return_rev)||0, deliveredRev: parseFloat(x.delivered_rev)||0 }))
          const subRevTotal = rows.reduce((m, x) => { m[x.sub] = (m[x.sub] || 0) + x.rev; return m }, {})
          const subCatRevTotal = rows.reduce((m, x) => { const k = `${x.category}::${x.subcategory}`; m[k] = (m[k] || 0) + x.rev; return m }, {})
          // cancelUnits/returnUnits added from fkResolvedByCatSubCat (confirmed 2026-10-22, same
          // per-component resolved-units pattern as revenue — shares the same `share` scaling).
          return rows.map(x => {
            const est = fkBlock.estBySub[x.sub === 'FBF' ? 'FBF' : 'NON-FBF']?.rev || 0
            const estEx = fkBlock.estBySub[x.sub === 'FBF' ? 'FBF' : 'NON-FBF']?.excRev || 0
            const subCatKey = `${x.category}::${x.subcategory}`
            const resolved = fkResolvedByCatSubCat[subCatKey]
            const share = resolved && subCatRevTotal[subCatKey] > 0 ? x.rev / subCatRevTotal[subCatKey] : 0
            const returnRev = resolved ? resolved.returnRev * share : x.returnRev
            const cancelRev = resolved ? resolved.cancelRev * share : Math.max(x.rev - x.deliveredRev, 0)
            const returnUnits = resolved ? resolved.returnUnits * share : 0
            const cancelUnits = resolved ? resolved.cancelUnits * share : 0
            if (est <= 0 || !subRevTotal[x.sub]) return { ...x, returnRev, cancelRev, returnUnits, cancelUnits }
            const estShare = x.rev / subRevTotal[x.sub]
            return { ...x, rev: x.rev + est * estShare, excRev: x.excRev + estEx * estShare, returnRev, cancelRev, returnUnits, cancelUnits }
          })
        })(),
        dailyCat: (r.fkDailyCat || []).map(x => ({ date: x.date, category: x.category, subcategory: x.subcategory, sub: x.sub, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        // returnUnits/cancelUnits added from fkResolvedBySku (confirmed 2026-10-22, same
        // per-component resolved-units pattern as revenue).
        skuMatrix: (() => {
          const map = {}
          ;(r.fkSKUMatrix || []).forEach(x => {
            const cat = x.category || 'Others', sc = x.subcategory || 'Others', sku = x.sku, sub = x.sub
            if (!map[cat]) map[cat] = {}
            if (!map[cat][sc]) map[cat][sc] = {}
            if (!map[cat][sc][sku]) map[cat][sc][sku] = { rev: 0, excRev: 0, units: 0, orders: 0, cancelRev: fkResolvedBySku[sku]?.cancelRev ?? 0, returnRev: fkResolvedBySku[sku]?.returnRev ?? 0, returnUnits: fkResolvedBySku[sku]?.returnUnits ?? 0, cancelUnits: fkResolvedBySku[sku]?.cancelUnits ?? 0 }
            map[cat][sc][sku].rev += parseFloat(x.rev)||0
            map[cat][sc][sku].excRev += parseFloat(x.exc_rev)||0
            map[cat][sc][sku].units += parseInt(x.units)||0
            map[cat][sc][sku].orders += parseInt(x.orders)||0
          })
          return map
        })(),
        // Flipkart SnD (Sales & Distribution) — see scripts/generate-flipkart-snd-ratecard.mjs
        // for full methodology/provenance. Precomputed monthly rate card (Flipkart's own
        // settlement-side fee + Frido's own fulfilment/Stocko cost, verified against real data
        // at ~24.88% all-in on Net Revenue for Mar-Jun 2026), applied here per (month, category,
        // subcategory, fulfillmentType) via resolveFkRate()'s 3-rung fallback chain — never
        // fabricates a rate; a SKU/month with no coverage anywhere in the chain is simply left
        // uncosted (sndBySku has no entry for it), same null-guard behavior as Amazon's sndBySku.
        ...(() => {
          const ratecard = loadFkSndRatecard()
          const rows = r.fkSKUMatrixDaily || []

          // totalReturnRev below now comes from fkResolvedForMaps (the SAME per-(sku,day) resolved
          // engine as resolvedDailySKU/skuMatrix/subCategories above), keyed by (date, sku) — NOT
          // this row's own raw cancel_rev/return_rev (FulfilmentStatus='Cancelled' + Order_Status
          // IN ('Return','RTO')), confirmed bug fix 2026-10-22: this was the SAME stale formula
          // class that inflated fkSubCatData's Cancellation figure 6x, just at the SKU/day grain —
          // feeds fkSkuData's Financial Table rows AND the trend chart's day-wise Returns line.
          const fkResolvedByDateSku = {}
          const fkResolvedUnitsByDateSku = {}
          fkResolvedForMaps.forEach(row => {
            const key = `${row.date}::${row.sku}`
            fkResolvedByDateSku[key] = row.totalReturnRev
            fkResolvedUnitsByDateSku[key] = row.resolvedReturnUnits
          })

          const netRevOf = (row, totalReturnRev) => {
            const gross = parseFloat(row.gross) || 0
            const excRev = parseFloat(row.exc_rev) || 0
            const gstRatio = gross > 0 ? Math.max(0, (gross - excRev) / gross) : 0
            return Math.max(gross - totalReturnRev, 0) * (1 - gstRatio)
          }

          // fkSKUMatrixDaily groups by (order_date, category, subcategory, sku, sub) — sub being
          // FBF/NON-FBF — so a (date, sku) can have 2 rows here, but fkResolvedByDateSku's lookup is
          // already the FULL resolved total for that (date, sku), not per-sub. Distributing it by
          // each row's own gross share (computed first, below) avoids adding the full amount twice
          // — confirmed bug fix 2026-10-22: this exact double-count (no share applied at all)
          // overstated Flipkart's day-wise Returns by ~₹7-15L depending on date range, the same
          // double-counting class as D2C's catMap/subCatMap bug fixed earlier this session.
          const dateSkuGross = {}
          rows.forEach(x => { const key = `${x.order_date}::${x.sku}`; dateSkuGross[key] = (dateSkuGross[key] || 0) + (parseFloat(x.gross) || 0) })

          const sndBySku = {}
          const dailyBySkuMap = {}
          rows.forEach(x => {
            const month = (x.order_date || '').slice(0, 7)
            const resolved = resolveFkRate(ratecard, month, x.category, x.subcategory, x.sub)
            const key = `${x.order_date}::${x.sku}`
            const fullResolved = fkResolvedByDateSku[key]
            const rowGross = parseFloat(x.gross) || 0
            const share = fullResolved != null && dateSkuGross[key] > 0 ? rowGross / dateSkuGross[key] : 0
            const totalReturnRev = fullResolved != null ? fullResolved * share : ((parseFloat(x.cancel_rev) || 0) + (parseFloat(x.return_rev) || 0))
            // returnedUnits distributed by the same share as totalReturnRev above (confirmed
            // 2026-10-22, per-component resolved units) — was still reading the raw returned_units
            // SQL column, same stale-pattern class as totalReturnRev's bug.
            const fullResolvedUnits = fkResolvedUnitsByDateSku[key]
            const returnedUnits = fullResolvedUnits != null ? fullResolvedUnits * share : (parseInt(x.returned_units) || 0)
            const net = netRevOf(x, totalReturnRev)
            const snd = resolved.pct != null ? net * (resolved.pct / 100) : 0

            if (resolved.pct != null) sndBySku[x.sku] = (sndBySku[x.sku] || 0) + snd

            if (!dailyBySkuMap[key]) dailyBySkuMap[key] = { date: x.order_date, sku: x.sku, gross: 0, excRev: 0, net: 0, totalReturnRev: 0, units: 0, returnedUnits: 0, snd: 0 }
            dailyBySkuMap[key].gross += rowGross
            dailyBySkuMap[key].excRev += parseFloat(x.exc_rev) || 0
            dailyBySkuMap[key].net += net
            dailyBySkuMap[key].totalReturnRev += totalReturnRev
            dailyBySkuMap[key].units += parseInt(x.units) || 0
            dailyBySkuMap[key].returnedUnits += returnedUnits
            if (resolved.pct != null) dailyBySkuMap[key].snd += snd
          })

          return { sndBySku, dailyPnLBySku: Object.values(dailyBySkuMap) }
        })(),
      },
      cred: {
        // ── Resolved per-component Return Revenue/Net Revenue, SKU x day grain (NEW, additive,
        // 2026-10-22) — CRED has only a Return status, so this is a single-component resolution.
        resolvedDailySKU: crResolvedForMaps,
        // Shared measures layer — same formula as Shopify/EBO/Amazon SC/All tab.
        netCalc: (() => {
          const m = computeNetRevenueMeasures(r.crTotals?.[0] || {})
          return { gross: m.grossIncGst, excRev: m.grossExcGst, cancelRev: m.cancelRev, returnRev: m.returnRev, cirRev: m.cirRev, rtoRev: m.rtoRev, netRev: m.netRevenueExcGst, gstCollected: m.gstAmount }
        })(),
        prevNetCalc: (() => { const m = computeNetRevenueMeasures(r.prevCr?.[0] || {}); return { netRev: m.netRevenueExcGst, gstCollected: m.gstAmount } })(),
        prevRev: parseFloat(r.prevCr?.[0]?.rev) || 0,
        prevExcRev: parseFloat(r.prevCr?.[0]?.exc_rev) || 0,
        prevOrders: parseInt(r.prevCr?.[0]?.orders) || 0,
        prevUnits: parseInt(r.prevCr?.[0]?.units) || 0,
        prevSkus: parseInt(r.prevCr?.[0]?.skus) || 0,
        prevCities: parseInt(r.prevCr?.[0]?.cities) || 0,
        prevDaily: prevDailyByChannelMap['CRED'] || [],
        totals: r.crTotals?.[0] ? { orders: parseInt(r.crTotals[0].orders)||0, units: parseInt(r.crTotals[0].units)||0, rev: parseFloat(r.crTotals[0].rev)||0, excRev: parseFloat(r.crTotals[0].exc_rev)||0, skus: parseInt(r.crTotals[0].skus)||0, cities: parseInt(r.crTotals[0].cities)||0, days: parseInt(r.crTotals[0].days)||0 } : {},
        daily: (r.crDaily || []).map(x => ({ date: x.date, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        skus: (r.crSKUs || []).map(x => ({ sku: x.sku, name: x.sku_name, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0 })),
        // cancelRev/returnRev below overridden from crResolvedByCatSubCat/crResolvedBySku (built
        // above, same resolved engine as resolvedDailySKU) — confirmed bug fix 2026-10-22. rtoRev/
        // cirRev stay on the raw query (CRED genuinely has no RTO/CIR status — CHANNEL_COMPONENTS.
        // cred only tracks return+cancel — so these are always 0 either way).
        categories: (r.crCategories || []).map(x => { const resolved = crResolvedByCatSubCat[x.category]; return { category: x.category, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, cancelRev: resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0), rtoRev: parseFloat(x.rto_rev)||0, cirRev: parseFloat(x.cir_rev)||0, returnRev: resolved?.returnRev ?? (parseFloat(x.return_rev)||0), cancelUnits: resolved?.cancelUnits ?? 0, returnUnits: resolved?.returnUnits ?? 0 } }),
        subCategories: (r.crSubCategories || []).map(x => { const resolved = crResolvedByCatSubCat[`${x.category}::${x.subcategory}`]; return { category: x.category, subcategory: x.subcategory, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, cancelRev: resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0), rtoRev: parseFloat(x.rto_rev)||0, cirRev: parseFloat(x.cir_rev)||0, returnRev: resolved?.returnRev ?? (parseFloat(x.return_rev)||0), cancelUnits: resolved?.cancelUnits ?? 0, returnUnits: resolved?.returnUnits ?? 0 } }),
        catPrevMap: Object.fromEntries((r.crCatPrev || []).map(x => [x.category, parseFloat(x.rev)||0])),
        subCatPrevMap: (r.crSubCatPrev || []).reduce((m,x) => { m[`${x.category}::${x.subcategory}`] = parseFloat(x.rev)||0; return m }, {}),
        skuMatrix: (() => { const m = {}; (r.crSKUMatrix||[]).forEach(x => { const cat=x.category||'Others', sc=x.subcategory||'Others', sku=x.sku; const resolved = crResolvedBySku[sku]; if(!m[cat])m[cat]={}; if(!m[cat][sc])m[cat][sc]={}; m[cat][sc][sku]={rev:parseFloat(x.rev)||0,excRev:parseFloat(x.exc_rev)||0,units:parseInt(x.units)||0,orders:parseInt(x.orders)||0,cancelRev:resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0),rtoRev:parseFloat(x.rto_rev)||0,cirRev:parseFloat(x.cir_rev)||0,returnRev:resolved?.returnRev ?? (parseFloat(x.return_rev)||0),cancelUnits:resolved?.cancelUnits ?? 0,returnUnits:resolved?.returnUnits ?? 0} }); return m })(),
        states: (r.crStates || []).map(x => ({ state: x.state, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, returnRev: parseFloat(x.return_rev)||0 })),
        statePrevMap: Object.fromEntries((r.crStatesPrev || []).map(x => [x.state, parseFloat(x.rev)||0])),
        stateTotal: (r.crStates||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        cityTotal: (r.crCities||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        status: (r.crStatus || []).map(x => ({ status: x.status, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })),
        cities: (r.crCities || []).map(x => ({ city: x.city, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, returnRev: parseFloat(x.return_rev)||0 })),
        cityPrevMap: Object.fromEntries((r.crCitiesPrev || []).map(x => [x.city, parseFloat(x.rev)||0])),
        regionRows: (r.crRegion || []).map(x => ({ name: x.region, region: x.region, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
        tierRows: (r.crTier || []).map(x => ({ name: `Tier ${x.city_tier}`, tier: parseInt(x.city_tier)||x.city_tier, label: x.tier_label, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
      },
      // International (Channel='International') — Amazon International + Shopify International
      // sub-brands, unified under one Channel by the 2026-08 schema change. Same shared measures
      // layer + simple single-Channel query pattern as CRED — see PnL "International" tab.
      international: {
        netCalc: (() => {
          const m = computeNetRevenueMeasures(r.intlTotals?.[0] || {})
          return { gross: m.grossIncGst, excRev: m.grossExcGst, cancelRev: m.cancelRev, returnRev: m.returnRev, cirRev: m.cirRev, rtoRev: m.rtoRev, netRev: m.netRevenueExcGst, gstCollected: m.gstAmount }
        })(),
        prevNetCalc: (() => { const m = computeNetRevenueMeasures(r.prevIntlNetCalc?.[0] || {}); return { netRev: m.netRevenueExcGst, gstCollected: m.gstAmount } })(),
        prevRev: parseFloat(r.prevIntl?.[0]?.rev) || 0,
        prevExcRev: parseFloat(r.prevIntl?.[0]?.exc_rev) || 0,
        prevOrders: parseInt(r.prevIntl?.[0]?.orders) || 0,
        prevUnits: parseInt(r.prevIntl?.[0]?.units) || 0,
        prevDaily: prevDailyByChannelMap['International'] || [],
        totals: r.intlTotals?.[0] ? { orders: parseInt(r.intlTotals[0].orders)||0, units: parseInt(r.intlTotals[0].units)||0, rev: parseFloat(r.intlTotals[0].rev)||0, excRev: parseFloat(r.intlTotals[0].exc_rev)||0, skus: parseInt(r.intlTotals[0].skus)||0, cities: parseInt(r.intlTotals[0].cities)||0, days: parseInt(r.intlTotals[0].days)||0, chMapSplit: true } : {},
        daily: (r.intlDaily || []).map(x => ({ date: x.date, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        categories: (r.intlCategories || []).map(x => ({ category: x.category, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        subCategories: (r.intlSubCategories || []).map(x => ({ category: x.category, subcategory: x.subcategory, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, returnRev: parseFloat(x.return_rev)||0 })),
        catPrevMap: Object.fromEntries((r.intlCatPrev || []).map(x => [x.category, parseFloat(x.rev)||0])),
        subCatPrevMap: (r.intlSubCatPrev || []).reduce((m,x) => { m[`${x.category}::${x.subcategory}`] = parseFloat(x.rev)||0; return m }, {}),
        skuMatrix: (() => { const m = {}; (r.intlSKUMatrix||[]).forEach(x => { const cat=x.category||'Others', sc=x.subcategory||'Others', sku=x.sku; if(!m[cat])m[cat]={}; if(!m[cat][sc])m[cat][sc]={}; m[cat][sc][sku]={rev:parseFloat(x.rev)||0,excRev:parseFloat(x.exc_rev)||0,units:parseInt(x.units)||0,orders:parseInt(x.orders)||0} }); return m })(),
      },
      firstcry: firstcryObject(r, 'Firstcry'),
      ...Object.fromEntries(MIRROR_MARKETS.map(m => [m.id, firstcryObject(asFirstcryRows(r, m), m.channel)])),
      zepto: {
        prevRev: parseFloat((r.prevBl||[]).find(x=>x.Channel==='Zepto')?.rev) || 0,
        prevExcRev: parseFloat((r.prevBl||[]).find(x=>x.Channel==='Zepto')?.exc_rev) || 0,
        prevUnits: parseInt((r.prevBl||[]).find(x=>x.Channel==='Zepto')?.units) || 0,
        prevSkus: parseInt((r.prevBl||[]).find(x=>x.Channel==='Zepto')?.skus) || 0,
        prevCities: parseInt((r.prevBl||[]).find(x=>x.Channel==='Zepto')?.cities) || 0,
        prevOrders: parseInt((r.prevBl||[]).find(x=>x.Channel==='Zepto')?.orders) || 0,
        prevDaily: prevDailyByChannelMap['Zepto'] || [],
        totals: r.zpTotals?.[0] ? { units: parseInt(r.zpTotals[0].units)||0, orders: parseInt(r.zpTotals[0].orders)||0, rev: parseFloat(r.zpTotals[0].rev)||0, excRev: parseFloat(r.zpTotals[0].exc_rev)||0, skus: parseInt(r.zpTotals[0].skus)||0, cities: parseInt(r.zpTotals[0].cities)||0, days: parseInt(r.zpTotals[0].days)||0 } : {},
        daily: (r.zpDaily || []).map(x => ({ date: x.date, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        categories: (r.zpCategories || []).map(x => ({ category: x.category, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, skus: parseInt(x.skus)||0 })),
        subCategories: (r.zpSubCategories || []).map(x => ({ category: x.category, subcategory: x.subcategory, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        skus: (r.zpSKUs || []).map(x => ({ itemId: x.item_id, name: x.item_name, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, cities: parseInt(x.cities)||0 })),
        skuMatrix: (() => { const m = {}; (r.zpSKUMatrix||[]).forEach(x => { const cat=x.category||'Others', sc=x.subcategory||'Others', sku=x.sku; if(!m[cat])m[cat]={}; if(!m[cat][sc])m[cat][sc]={}; if(!m[cat][sc][sku])m[cat][sc][sku]={rev:0,excRev:0,units:0}; m[cat][sc][sku].rev+=parseFloat(x.rev)||0; m[cat][sc][sku].excRev+=parseFloat(x.exc_rev)||0; m[cat][sc][sku].units+=parseInt(x.units)||0 }); return m })(),
        cities: (r.zpCities || []).map(x => ({ city: x.city_name, region: x.region || '', cityTier: x.city_tier || '', units: parseInt(x.units)||0, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, skus: parseInt(x.skus)||0 })),
        states: (r.zpStates || []).map(x => ({ state: x.state?.charAt(0).toUpperCase()+x.state?.slice(1).toLowerCase(), units: parseInt(x.units)||0, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })),
        statePrevMap: (r.zpStatesPrev||[]).reduce((m,x) => { const s = x.state?.charAt(0).toUpperCase()+x.state?.slice(1).toLowerCase(); m[s] = parseFloat(x.rev)||0; return m }, {}),
        cityPrevMap: (r.zpCitiesPrev||[]).reduce((m,x) => { m[x.city_name] = parseFloat(x.rev)||0; return m }, {}),
        stateTotal: (r.zpStates||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        cityTotal: (r.zpCities||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        catPrevMap: (r.zpSKUPrev||[]).reduce((m,x) => { m[x.category] = (m[x.category]||0)+(parseFloat(x.rev)||0); return m }, {}),
        subCatPrevMap: (r.zpSKUPrev||[]).reduce((m,x) => { const k=`${x.category}::${x.subcategory}`; m[k]=(m[k]||0)+(parseFloat(x.rev)||0); return m }, {}),
        skuPrevMap: (() => { const m = {}; (r.zpSKUPrev||[]).forEach(x => { if(!m[x.category])m[x.category]={}; if(!m[x.category][x.subcategory])m[x.category][x.subcategory]={}; m[x.category][x.subcategory][x.sku]=(m[x.category][x.subcategory][x.sku]||0)+(parseFloat(x.rev)||0) }); return m })(),
        ...computeQcSnd(r.zpDailySKU),
      },
      instamart: {
        prevRev: parseFloat((r.prevBl||[]).find(x=>x.Channel==='Instamart')?.rev) || 0,
        prevExcRev: parseFloat((r.prevBl||[]).find(x=>x.Channel==='Instamart')?.exc_rev) || 0,
        prevUnits: parseInt((r.prevBl||[]).find(x=>x.Channel==='Instamart')?.units) || 0,
        prevSkus: parseInt((r.prevBl||[]).find(x=>x.Channel==='Instamart')?.skus) || 0,
        prevCities: parseInt((r.prevBl||[]).find(x=>x.Channel==='Instamart')?.cities) || 0,
        prevOrders: parseInt((r.prevBl||[]).find(x=>x.Channel==='Instamart')?.orders) || 0,
        prevDaily: prevDailyByChannelMap['Instamart'] || [],
        totals: r.inTotals?.[0] ? { units: parseInt(r.inTotals[0].units)||0, rev: parseFloat(r.inTotals[0].rev)||0, excRev: parseFloat(r.inTotals[0].exc_rev)||0, skus: parseInt(r.inTotals[0].skus)||0, cities: parseInt(r.inTotals[0].cities)||0, days: parseInt(r.inTotals[0].days)||0, orders: parseInt(r.inTotals[0].orders)||0 } : {},
        daily: (r.inDaily || []).map(x => ({ date: x.date, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        categories: (r.inCategories || []).map(x => ({ category: x.category, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, skus: parseInt(x.skus)||0 })),
        subCategories: (r.inSubCategories || []).map(x => ({ category: x.category, subcategory: x.subcategory, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        skus: (r.inSKUs || []).map(x => ({ itemId: x.item_id, name: x.item_name, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, cities: parseInt(x.cities)||0 })),
        skuMatrix: (() => { const m = {}; (r.inSKUMatrix||[]).forEach(x => { const cat=x.category||'Others', sc=x.subcategory||'Others', sku=x.sku; if(!m[cat])m[cat]={}; if(!m[cat][sc])m[cat][sc]={}; if(!m[cat][sc][sku])m[cat][sc][sku]={rev:0,excRev:0,units:0}; m[cat][sc][sku].rev+=parseFloat(x.rev)||0; m[cat][sc][sku].excRev+=parseFloat(x.exc_rev)||0; m[cat][sc][sku].units+=parseInt(x.units)||0 }); return m })(),
        cities: (r.inCities || []).map(x => ({ city: x.city_name, region: x.region || '', cityTier: x.city_tier || '', units: parseInt(x.units)||0, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, skus: parseInt(x.skus)||0 })),
        states: (r.inStates || []).map(x => ({ state: x.state?.charAt(0).toUpperCase()+x.state?.slice(1).toLowerCase(), units: parseInt(x.units)||0, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })),
        statePrevMap: (r.inStatesPrev||[]).reduce((m,x) => { const s = x.state?.charAt(0).toUpperCase()+x.state?.slice(1).toLowerCase(); m[s] = parseFloat(x.rev)||0; return m }, {}),
        cityPrevMap: (r.inCitiesPrev||[]).reduce((m,x) => { m[x.city_name] = parseFloat(x.rev)||0; return m }, {}),
        stateTotal: (r.inStates||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        cityTotal: (r.inCities||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        catPrevMap: (r.inSKUPrev||[]).reduce((m,x) => { m[x.category] = (m[x.category]||0)+(parseFloat(x.rev)||0); return m }, {}),
        subCatPrevMap: (r.inSKUPrev||[]).reduce((m,x) => { const k=`${x.category}::${x.subcategory}`; m[k]=(m[k]||0)+(parseFloat(x.rev)||0); return m }, {}),
        skuPrevMap: (() => { const m = {}; (r.inSKUPrev||[]).forEach(x => { if(!m[x.category])m[x.category]={}; if(!m[x.category][x.subcategory])m[x.category][x.subcategory]={}; m[x.category][x.subcategory][x.sku]=(m[x.category][x.subcategory][x.sku]||0)+(parseFloat(x.rev)||0) }); return m })(),
        ...computeQcSnd(r.inDailySKU),
      },
      myntra: {
        // ── Resolved per-component Return Revenue/Net Revenue, SKU x day grain (NEW, additive,
        // 2026-10-22) — same engine as other channels. Purely additive.
        resolvedDailySKU: mnResolvedForMaps,
        // Shared measures layer — same formula as Shopify/EBO/Amazon SC/All tab. Overrides the
        // old "excRev shown directly as net" approach (platform data isn't actually net-of-returns).
        netCalc: (() => {
          const m = computeNetRevenueMeasures(r.mnTotals?.[0] || {})
          return { gross: m.grossIncGst, excRev: m.grossExcGst, cancelRev: m.cancelRev, returnRev: m.returnRev, cirRev: m.cirRev, rtoRev: m.rtoRev, netRev: m.netRevenueExcGst, gstCollected: m.gstAmount }
        })(),
        prevNetCalc: (() => { const m = computeNetRevenueMeasures(r.prevMn?.[0] || {}); return { netRev: m.netRevenueExcGst, gstCollected: m.gstAmount } })(),
        prevRev: parseFloat(r.prevMn?.[0]?.rev) || 0,
        prevExcRev: parseFloat(r.prevMn?.[0]?.exc_rev) || 0,
        prevOrders: parseInt(r.prevMn?.[0]?.orders) || 0,
        prevDaily: prevDailyByChannelMap['Myntra'] || [],
        // rev/excRev/orders/units patched with mnBlock's estimated-recent-days amount (Myntra's
        // feed lags behind BigQuery sync the same way Flipkart's does) — confirmed 2026-10-22, same
        // "estimate what we can, never fabricate what we can't" mechanism as Flipkart's fkBlock.
        totals: r.mnTotals?.[0] ? { orders: (parseInt(r.mnTotals[0].orders)||0) + mnBlock.estTotalOrders, units: (parseInt(r.mnTotals[0].units)||0) + mnBlock.estTotalUnits, rev: (parseFloat(r.mnTotals[0].rev)||0) + mnBlock.estTotalRev, excRev: (parseFloat(r.mnTotals[0].exc_rev)||0) + mnBlock.estTotalExcRev, skus: parseInt(r.mnTotals[0].skus)||0, cities: parseInt(r.mnTotals[0].cities)||0, days: parseInt(r.mnTotals[0].days)||0, returnRev: parseFloat(r.mnTotals[0].return_rev)||0, returnOrders: parseInt(r.mnTotals[0].return_orders)||0 } : {},
        // Mature-window (today-44d to today-14d) return rate, replicated from Shopify's pattern
        // (confirmed 2026-10-19) — mnReturnPct's own live-range formula already matches
        // netRevenueReturnPct exactly, so the shared fragment/aggregator applies unchanged.
        returnRateMature: buildReturnRateMature(r.mnReturnRateMature),
        daily: mnBlock.daily,
        estimatedDays: mnBlock.estimatedDays,
        estTotalExcRev: mnBlock.estTotalExcRev,
        latestRealDate: mnBlock.latestMnDate,
        status: (r.mnStatus || []).map(x => ({ status: x.status, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })),
        // cancelRev/rtoRev/cirRev/returnRev added from mnResolvedByCatSubCat (built above, keyed by
        // bare Category here — confirmed bug fix 2026-10-22, this field set didn't exist before).
        // rev/excRev also patched with mnBlock's estimated-recent-days amount, distributed across
        // categories by each one's own revenue share — same proportional-share mechanism as
        // Flipkart's subCategories patch, so this array's total ties to mnBlock.estTotalRev exactly.
        categories: (() => {
          const rows = (r.mnCategories || []).map(x => ({ category: x.category, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 }))
          const catRevTotal = rows.reduce((s, x) => s + x.rev, 0)
          return rows.map(x => {
            const resolved = mnResolvedByCatSubCat[x.category]
            const share = catRevTotal > 0 ? x.rev / catRevTotal : 0
            return { ...x, rev: x.rev + mnBlock.estTotalRev * share, excRev: x.excRev + mnBlock.estTotalExcRev * share, cancelRev: resolved?.cancelRev ?? 0, rtoRev: resolved?.rtoRev ?? 0, cirRev: resolved?.cirRev ?? 0, returnRev: resolved?.returnRev ?? 0, cancelUnits: resolved?.cancelUnits ?? 0, rtoUnits: resolved?.rtoUnits ?? 0, cirUnits: resolved?.cirUnits ?? 0, returnUnits: resolved?.returnUnits ?? 0 }
          })
        })(),
        // cancelRev/rtoRev/cirRev/returnRev below overridden from mnResolvedByCatSubCat (built
        // above from the same resolved engine as resolvedDailySKU) — confirmed bug fix 2026-10-22.
        // rev/excRev distributed with mnBlock's estimate the same way categories above are.
        subCategories: (() => {
          const rows = (r.mnSubCategories || []).map(x => ({ category: x.category, subcategory: x.subcategory, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, cancel_rev: x.cancel_rev, rto_rev: x.rto_rev, cir_rev: x.cir_rev, return_rev: x.return_rev }))
          const subCatRevTotal = rows.reduce((s, x) => s + x.rev, 0)
          return rows.map(x => {
            const resolved = mnResolvedByCatSubCat[`${x.category}::${x.subcategory}`]
            const share = subCatRevTotal > 0 ? x.rev / subCatRevTotal : 0
            return { category: x.category, subcategory: x.subcategory, orders: x.orders, units: x.units, rev: x.rev + mnBlock.estTotalRev * share, excRev: x.excRev + mnBlock.estTotalExcRev * share, cancelRev: resolved?.cancelRev ?? (parseFloat(x.cancel_rev)||0), rtoRev: resolved?.rtoRev ?? (parseFloat(x.rto_rev)||0), cirRev: resolved?.cirRev ?? (parseFloat(x.cir_rev)||0), returnRev: resolved?.returnRev ?? (parseFloat(x.return_rev)||0), cancelUnits: resolved?.cancelUnits ?? 0, rtoUnits: resolved?.rtoUnits ?? 0, cirUnits: resolved?.cirUnits ?? 0, returnUnits: resolved?.returnUnits ?? 0 }
          })
        })(),
        catPrevMap: Object.fromEntries((r.mnCatPrev || []).map(x => [x.category, parseFloat(x.rev)||0])),
        subCatPrevMap: (r.mnSubCatPrev || []).reduce((m,x) => { m[`${x.category}::${x.subcategory}`] = parseFloat(x.rev)||0; return m }, {}),
        // cancelRev/rtoRev/cirRev/returnRev added from mnResolvedBySku (built above, same resolved
        // engine as resolvedDailySKU/subCategories) — confirmed bug fix 2026-10-22, now that
        // mnSKUMatrix groups by MasterSKU (same identity) instead of ChannelSKUCode.
        skuMatrix: (() => { const m = {}; (r.mnSKUMatrix||[]).forEach(x => { const cat=x.category||'Others', sc=x.subcategory||'Others', sku=x.sku; const resolved = mnResolvedBySku[sku]; if(!m[cat])m[cat]={}; if(!m[cat][sc])m[cat][sc]={}; m[cat][sc][sku]={rev:parseFloat(x.rev)||0,excRev:parseFloat(x.exc_rev)||0,units:parseInt(x.units)||0,orders:parseInt(x.orders)||0,cancelRev:resolved?.cancelRev ?? 0,rtoRev:resolved?.rtoRev ?? 0,cirRev:resolved?.cirRev ?? 0,returnRev:resolved?.returnRev ?? 0,cancelUnits:resolved?.cancelUnits ?? 0,rtoUnits:resolved?.rtoUnits ?? 0,cirUnits:resolved?.cirUnits ?? 0,returnUnits:resolved?.returnUnits ?? 0} }); return m })(),
        skus: (r.mnSKUs || []).map(x => ({ sku: x.sku, category: x.category || '', orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        // Resolved per-State Return Revenue (NEW, additive, 2026-10-22) — same engine as other
        // channels' geography fixes.
        states: (() => {
          const stateResolved = resolveDailySkuComponents(
            (r.mnDailyStateComponents || []).map(x => ({ state: x.state, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, return_rev: x.return_rev, cancel_rev: x.cancel_rev })),
            buildRollingRateMap(r.mnStateComponentRateMature || [], CHANNEL_COMPONENTS.myntraGeo, x => x.state),
            CHANNEL_COMPONENTS.myntraGeo,
            x => x.state,
          )
          const resolvedByState = {}
          stateResolved.forEach(x => { resolvedByState[x.sku] = (resolvedByState[x.sku] || 0) + x.totalReturnRev })
          return (r.mnStates || []).map(x => ({ state: x.state, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, returnRev: resolvedByState[x.state] ?? (parseFloat(x.return_rev)||0) }))
        })(),
        statePrevMap: Object.fromEntries((r.mnStatesPrev || []).map(x => [x.state, parseFloat(x.rev)||0])),
        stateTotal: (r.mnStates||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        cityTotal: (r.mnCities||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        // Resolved per-City Return Revenue (NEW, additive, 2026-10-22) — same engine as states above.
        cities: (() => {
          const cityResolved = resolveDailySkuComponents(
            (r.mnDailyCityComponents || []).map(x => ({ city: x.city, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, return_rev: x.return_rev, cancel_rev: x.cancel_rev })),
            buildRollingRateMap(r.mnCityComponentRateMature || [], CHANNEL_COMPONENTS.myntraGeo, x => x.city),
            CHANNEL_COMPONENTS.myntraGeo,
            x => x.city,
          )
          const resolvedByCity = {}
          cityResolved.forEach(x => { resolvedByCity[x.sku] = (resolvedByCity[x.sku] || 0) + x.totalReturnRev })
          return (r.mnCities || []).map(x => ({ city: x.city, region: x.region || '', cityTier: x.city_tier || '', orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, returnRev: resolvedByCity[x.city] ?? (parseFloat(x.return_rev)||0) }))
        })(),
        cityPrevMap: Object.fromEntries((r.mnCitiesPrev || []).map(x => [x.city, parseFloat(x.rev)||0])),
      },
      blinkit: {
        prevRev: parseFloat((r.prevBl||[]).find(x=>x.Channel==='Blinkit')?.rev) || 0,
        prevExcRev: parseFloat((r.prevBl||[]).find(x=>x.Channel==='Blinkit')?.exc_rev) || 0,
        prevUnits: parseInt((r.prevBl||[]).find(x=>x.Channel==='Blinkit')?.units) || 0,
        prevSkus: parseInt((r.prevBl||[]).find(x=>x.Channel==='Blinkit')?.skus) || 0,
        prevCities: parseInt((r.prevBl||[]).find(x=>x.Channel==='Blinkit')?.cities) || 0,
        prevOrders: parseInt((r.prevBl||[]).find(x=>x.Channel==='Blinkit')?.orders) || 0,
        totals: r.blTotals?.[0] ? { units: parseInt(r.blTotals[0].units)||0, rev: parseFloat(r.blTotals[0].rev)||0, excRev: parseFloat(r.blTotals[0].exc_rev)||0, skus: parseInt(r.blTotals[0].skus)||0, cities: parseInt(r.blTotals[0].cities)||0, days: parseInt(r.blTotals[0].days)||0, orders: parseInt(r.blTotals[0].orders)||0 } : {},
        daily: (r.blDaily || []).map(x => ({ date: x.date, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        categories: (r.blCategories || []).map(x => ({ category: x.category, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, skus: parseInt(x.skus)||0 })),
        subCategories: (r.blSubCategories || []).map(x => ({ category: x.category, subcategory: x.subcategory, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        skus: (r.blSKUs || []).map(x => ({ itemId: x.item_id, name: x.item_name, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, mrp: parseFloat(x.mrp)||0, cities: parseInt(x.cities)||0 })),
        skuMatrix: (() => { const m = {}; (r.blSKUMatrix||[]).forEach(x => { const cat=x.category||'Others', sc=x.subcategory||'Others', sku=x.sku; if(!m[cat])m[cat]={}; if(!m[cat][sc])m[cat][sc]={}; if(!m[cat][sc][sku])m[cat][sc][sku]={rev:0,excRev:0,units:0}; m[cat][sc][sku].rev+=parseFloat(x.rev)||0; m[cat][sc][sku].excRev+=parseFloat(x.exc_rev)||0; m[cat][sc][sku].units+=parseInt(x.units)||0 }); return m })(),
        cities: (r.blCities || []).map(x => ({ city: x.city_name, region: x.region || '', cityTier: x.city_tier || '', units: parseInt(x.units)||0, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, skus: parseInt(x.skus)||0 })),
        states: (r.blStates || []).map(x => ({ state: x.state?.charAt(0).toUpperCase()+x.state?.slice(1).toLowerCase(), units: parseInt(x.units)||0, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })),
        statePrevMap: (r.blStatesPrev||[]).reduce((m,x) => { const s = x.state?.charAt(0).toUpperCase()+x.state?.slice(1).toLowerCase(); m[s] = parseFloat(x.rev)||0; return m }, {}),
        cityPrevMap: (r.blCitiesPrev||[]).reduce((m,x) => { m[x.city_name] = parseFloat(x.rev)||0; return m }, {}),
        stateTotal: (r.blStates||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        cityTotal: (r.blCities||[]).reduce((s,x)=>s+(parseFloat(x.rev)||0),0),
        catPrevMap: (r.blSKUPrev||[]).reduce((m,x) => { m[x.category] = (m[x.category]||0)+(parseFloat(x.rev)||0); return m }, {}),
        subCatPrevMap: (r.blSKUPrev||[]).reduce((m,x) => { const k=`${x.category}::${x.subcategory}`; m[k]=(m[k]||0)+(parseFloat(x.rev)||0); return m }, {}),
        skuPrevMap: (() => { const m = {}; (r.blSKUPrev||[]).forEach(x => { if(!m[x.category])m[x.category]={}; if(!m[x.category][x.subcategory])m[x.category][x.subcategory]={}; m[x.category][x.subcategory][x.sku]=(m[x.category][x.subcategory][x.sku]||0)+(parseFloat(x.rev)||0) }); return m })(),
        ...computeQcSnd(r.blDailySKU),
      },
      offline: {
        // ── Resolved per-component Return Revenue/Net Revenue, SKU x day grain (NEW, additive,
        // 2026-10-22) — offline_sales' own single component is Credit Note (its own vocabulary,
        // no RTO/CIR/Return/Cancelled lifecycle). Field renamed credit_note_rev -> creditNote_rev
        // to match CHANNEL_COMPONENTS.offline's key, since the query groups Sales-vs-Credit-Note
        // directly rather than via per-status columns like every other channel's query does.
        resolvedDailySKU: resolveDailySkuComponents(
          (r.offDailySKUComponents || []).map(x => ({ sku: x.sku, order_date: x.order_date, gross_inc_gst: x.gross_inc_gst, creditNote_rev: x.credit_note_rev })),
          buildRollingRateMap((r.offComponentRateMature || []).map(x => ({ sku: x.sku, gross_inc_gst: x.gross_inc_gst, creditNote_rev: x.credit_note_rev })), CHANNEL_COMPONENTS.offline),
          CHANNEL_COMPONENTS.offline,
        ),
        // Mature-window (today-44d to today-14d) Credit Note % — new metric, replicated from the
        // same pattern as the other channels' returnRateMature (confirmed 2026-10-19), using
        // Offline's own Sales-vs-Credit-Note vocabulary since it has no RTO/CIR/Return lifecycle.
        creditNoteRateMature: buildOfflineCreditNoteRateMature(r.offlineCreditNoteRateMature),
        totalsBySub: (r.offlineTotals || []).map(x => ({ subChannel: x.SubChannel, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, grossUnits: parseInt(x.gross_units)||0, revSales: parseFloat(x.rev_sales)||0, excRevSales: parseFloat(x.exc_rev_sales)||0, cnRev: parseFloat(x.cn_rev)||0, cnExcRev: parseFloat(x.cn_exc_rev)||0, cnOrders: parseInt(x.cn_orders)||0, cnUnits: parseInt(x.cn_units)||0 })),
        prevBySub: (r.prevOffline || []).map(x => ({ subChannel: x.SubChannel, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, grossUnits: parseInt(x.gross_units)||0, revSales: parseFloat(x.rev_sales)||0, excRevSales: parseFloat(x.exc_rev_sales)||0, cnRev: parseFloat(x.cn_rev)||0, cnExcRev: parseFloat(x.cn_exc_rev)||0, cnOrders: parseInt(x.cn_orders)||0, cnUnits: parseInt(x.cn_units)||0 })),
        prevDaily: (r.prevOfflineDaily || []).map(x => ({ date: x.date, subChannel: x.SubChannel, rev: parseFloat(x.rev) || 0 })),
        daily: (r.offlineDaily || []).map(x => ({ date: x.date, subChannel: x.SubChannel, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, cnRev: parseFloat(x.cn_rev)||0, cnExcRev: parseFloat(x.cn_exc_rev)||0 })),
        // Category/Sub-category/Super Category grain of the daily trend (see offlineDailyCat's own
        // comment for why this is a separate query from offlineDaily above) — lets the Offline P&L
        // trend chart respect all 3 filters instead of only the KPIs/bridge/tables.
        dailyCat: (r.offlineDailyCat || []).map(x => ({ date: x.date, subChannel: x.SubChannel, category: x.Category || 'Others', subCategory: x.SubCategory || 'Others', categoryFinance: x.category_finance || 'Others', units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, cnRev: parseFloat(x.cn_rev)||0, cnExcRev: parseFloat(x.cn_exc_rev)||0 })),
        subChannelRows: (r.offlineSubChannel || []).map(x => ({ subChannel: x.SubChannel, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, grossUnits: parseInt(x.gross_units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0 })),
        categoryRows: (r.offlineCategory || []).map(x => ({ subChannel: x.SubChannel, category: x.Category || 'Others', rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, grossUnits: parseInt(x.gross_units)||0, cnRev: parseFloat(x.cn_rev)||0 })),
        subCategoryRows: (r.offlineSubCategory || []).map(x => ({ subChannel: x.SubChannel, category: x.Category || 'Others', subCategory: x.SubCategory || 'Others', categoryFinance: x.category_finance || 'Others', rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, grossUnits: parseInt(x.gross_units)||0, cnRev: parseFloat(x.cn_rev)||0, cnExcRev: parseFloat(x.cn_exc_rev)||0 })),
        // Previous-period Category/Sub-category/Super Category breakdown — lets the Offline Sales
        // P&L tab's "vs previous period" KPI comparison stay category-filter-aware (see
        // PnLPage.jsx's offPrevTotalsBySubFiltered) instead of always falling back to whole-channel
        // prevGross/prevExcRev/prevOrders when a filter is active.
        prevSubCategoryRows: (r.prevOfflineSubCategory || []).map(x => ({ subChannel: x.SubChannel, category: x.Category || 'Others', subCategory: x.SubCategory || 'Others', categoryFinance: x.category_finance || 'Others', rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, cnRev: parseFloat(x.cn_rev)||0, cnExcRev: parseFloat(x.cn_exc_rev)||0 })),
        skuRows: (r.offlineSKU || []).map(x => ({ subChannel: x.SubChannel, category: x.Category || 'Others', subCategory: x.SubCategory || 'Others', categoryFinance: x.category_finance || 'Others', sku: x.sku, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, grossUnits: parseInt(x.gross_units)||0, weightGms: parseFloat(x.weight_gms)||0, unitWeightGms: parseFloat(x.unit_weight_gms)||0 })),
        partyRows: (r.offlineParty || []).map(x => ({ subChannel: x.SubChannel, party: x.party, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, grossUnits: parseInt(x.gross_units)||0, cnRev: parseFloat(x.cn_rev)||0 })),
        partySkuRows: (r.offlinePartySku || []).map(x => ({ subChannel: x.SubChannel, party: x.party, sku: x.sku, category: x.category || 'Others', subCategory: x.sub_category || 'Others', categoryFinance: x.category_finance || 'Others', rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, orders: parseInt(x.orders)||0, units: parseInt(x.units)||0, grossUnits: parseInt(x.gross_units)||0, cnRev: parseFloat(x.cn_rev)||0, cnExcRev: parseFloat(x.cn_exc_rev)||0 })),
        // One row per OrderId × SKU line — the "Biggest fixes" popup's invoice-level export only (see offlineInvoiceLines in the queries above).
        invoiceLines: (r.offlineInvoiceLines || []).map(x => ({ orderId: x.order_id, date: x.date, subChannel: x.SubChannel, party: x.party, sku: x.sku, category: x.category || 'Others', subCategory: x.sub_category || 'Others', units: parseInt(x.units)||0, rev: parseFloat(x.rev)||0, excRev: parseFloat(x.exc_rev)||0, cnRev: parseFloat(x.cn_rev)||0 })),
        stateRows: (r.offlineState || []).filter(x => x.state).map(x => ({ subChannel: x.SubChannel, state: x.state, rev: parseFloat(x.rev)||0, orders: parseInt(x.orders)||0, cities: parseInt(x.cities)||0 })),
        cityRows: (r.offlineCity || []).map(x => ({ subChannel: x.SubChannel, city: x.city, state: x.state || '', region: x.region || '', orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0 })).filter(x => x.city),
        catPrevRows: (r.offCatPrev || []).map(x => ({ subChannel: x.SubChannel, category: x.category, rev: parseFloat(x.rev)||0 })),
        subCatPrevRows: (r.offSubCatPrev || []).map(x => ({ subChannel: x.SubChannel, category: x.category, subcategory: x.subcategory, rev: parseFloat(x.rev)||0 })),
        statePrevRows: (r.offStatesPrev || []).filter(x => x.state).map(x => ({ subChannel: x.SubChannel, state: x.state, rev: parseFloat(x.rev)||0 })),
        cityPrevRows: (r.offCitiesPrev || []).map(x => ({ subChannel: x.SubChannel, city: x.city, rev: parseFloat(x.rev)||0 })).filter(x => x.city),
        stateTotalRows: (() => { const m = {}; (r.offlineState||[]).forEach(x => { m[x.SubChannel] = (m[x.SubChannel]||0)+(parseFloat(x.rev)||0) }); return Object.entries(m).map(([subChannel,total])=>({subChannel,total})) })(),
        cityTotalRows: (() => { const m = {}; (r.offlineCity||[]).forEach(x => { m[x.SubChannel] = (m[x.SubChannel]||0)+(parseFloat(x.rev)||0) }); return Object.entries(m).map(([subChannel,total])=>({subChannel,total})) })(),
        regionRows: (r.offlineRegion || []).map(x => ({ subChannel: x.SubChannel, region: x.region, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
        tierRows: (r.offlineTier || []).map(x => ({ subChannel: x.SubChannel, tier: parseInt(x.city_tier)||x.city_tier, label: x.tier_label, orders: parseInt(x.orders)||0, rev: parseFloat(x.rev)||0, units: parseInt(x.units)||0 })),
      },
      ads: {
        totals: (r.adsTotals || []).map(x => ({ platform: x.platform, spend: parseFloat(x.spend)||0, revenue: parseFloat(x.revenue)||0, impressions: parseFloat(x.impressions)||0, clicks: parseFloat(x.clicks)||0, orders: parseFloat(x.orders)||0, ctr: parseFloat(x.ctr)||0, cpc: parseFloat(x.cpc)||0, roas: parseFloat(x.roas)||0 })),
        // Flipkart's data feed lags recent days — chMap['Flipkart'].excRev (feeding the Net
        // Revenue KPI) includes a 7-day-trailing-average estimate for those missing days, but
        // the category/product breakdown below only sums rows actually present in the sales
        // table. Exposed here so the frontend can add the same estimate into Flipkart's
        // "Others" bucket, keeping the KPI and the breakdown tables' totals consistent.
        flipkartEstRev: fkBlock.estTotalExcRev || 0, // ex-GST (D3)
        daily: (r.adsDaily || []).map(x => ({ date: x.date, platform: x.platform, spend: parseFloat(x.spend)||0, revenue: parseFloat(x.revenue)||0, impressions: parseFloat(x.impressions)||0, clicks: parseFloat(x.clicks)||0 })),
        channelDailyExcRev: (() => {
          const map = {}
          ;(r.channelDailyExcRev || []).forEach(x => {
            if (!map[x.Channel]) map[x.Channel] = {}
            map[x.Channel][x.date] = parseFloat(x.exc_rev) || 0
          })
          return map
        })(),
        channelSalesOrders: (() => {
          const m = {}
          ;(r.byChannel || []).forEach(x => { m[x.Channel] = parseInt(x.orders) || 0 })
          return m
        })(),
        // Powers the Ads trend chart's category/sub-category slicer (see adsDailyByCategory /
        // salesDailyByCategory above). Left as raw normalized rows — the frontend aggregates by
        // date after filtering to the selected category/sub-category and current platform tab.
        adsDailyByCategory: (r.adsDailyByCategory || []).map(x => ({ date: x.date, platform: x.platform, category: x.category, subCategory: x.sub_category || null, spend: parseFloat(x.spend) || 0, impressions: parseFloat(x.impressions) || 0, clicks: parseFloat(x.clicks) || 0, orders: parseFloat(x.orders) || 0 })),
        salesDailyByCategory: (r.salesDailyByCategory || []).map(x => ({ date: x.date, platform: x.platform, category: x.category, subCategory: x.sub_category || null, revenue: parseFloat(x.revenue) || 0 })),
        byAdType: (r.adsByAdType || []).map(x => ({ platform: x.platform, adType: x.ad_type, spend: parseFloat(x.spend)||0, revenue: parseFloat(x.revenue)||0, impressions: parseFloat(x.impressions)||0, clicks: parseFloat(x.clicks)||0, orders: parseFloat(x.orders)||0, ctr: parseFloat(x.ctr)||0, cpc: parseFloat(x.cpc)||0, roas: parseFloat(x.roas)||0 })),
        campaigns: (r.adsCampaigns || []).map(mapAdsCampaign),
        byCategory: (r.adsByCategory || []).map(x => ({ platform: x.platform, category: x.category, spend: parseFloat(x.spend)||0, revenue: parseFloat(x.revenue)||0, impressions: parseFloat(x.impressions)||0, clicks: parseFloat(x.clicks)||0, orders: parseFloat(x.orders)||0, roas: parseFloat(x.roas)||0 })),
        bySku: (r.adsBySku || []).map(x => ({ platform: x.platform, category: x.category, sku: x.product_name, spend: parseFloat(x.spend)||0, revenue: parseFloat(x.revenue)||0, impressions: parseFloat(x.impressions)||0, clicks: parseFloat(x.clicks)||0, orders: parseFloat(x.orders)||0, roas: parseFloat(x.roas)||0 })),
        categoryBreakdown: (() => {
          const salesRows = r.salesCategoryOrders || []
          const adsTotals = r.adsTotals || []
          const metaSpend = parseFloat(adsTotals.find(t => t.platform === 'Meta')?.spend) || 0
          const googleSpend = parseFloat(adsTotals.find(t => t.platform === 'Google')?.spend) || 0
          const shopifyAdSpend = metaSpend + googleSpend
          const metaShare = shopifyAdSpend > 0 ? metaSpend / shopifyAdSpend : 0.5
          const googleShare = shopifyAdSpend > 0 ? googleSpend / shopifyAdSpend : 0.5

          const shopifySales = salesRows.filter(s => s.platform === 'Shopify')

          // Build ad spend lookup by platform → category → spend/clicks/impressions
          const adsCB = r.adsCategoryBreakdown || []
          // ad spend by platform+category (for category table)
          const adCatMap = {}
          adsCB.forEach(x => {
            const key = `${x.platform}||${(x.category || 'Others').trim()}`
            if (!adCatMap[key]) adCatMap[key] = { spend: 0, clicks: 0, impressions: 0 }
            adCatMap[key].spend += parseFloat(x.spend) || 0
            adCatMap[key].clicks += parseFloat(x.clicks) || 0
            adCatMap[key].impressions += parseFloat(x.impressions) || 0
          })
          // ad spend by platform+subCategory (for product table) — every row from adsCategoryBreakdown
          // is already resolved down to a specific sub-category/product regardless of the original
          // target_type (product/category/all), since category- and all-level spend is now split
          // across matched sub-categories by revenue share before this point.
          const adProdMap = {}
          adsCB.filter(x => x.product_name).forEach(x => {
            const key = `${x.platform}||${x.product_name.trim()}`
            if (!adProdMap[key]) adProdMap[key] = { spend: 0, clicks: 0, impressions: 0, category: x.category || 'Others' }
            adProdMap[key].spend += parseFloat(x.spend) || 0
            adProdMap[key].clicks += parseFloat(x.clicks) || 0
            adProdMap[key].impressions += parseFloat(x.impressions) || 0
          })

          // CATEGORY TABLE: built from sales, revenue = full category sales, spend from ads
          // For D2C (Meta+Google) use Shopify sales split by spend share
          const catSalesMap = {}
          shopifySales.forEach(s => {
            const cat = (s.category || 'Others').trim()
            if (!catSalesMap[cat]) catSalesMap[cat] = { revenue: 0, orders: 0 }
            catSalesMap[cat].revenue += parseFloat(s.revenue) || 0
            catSalesMap[cat].orders += parseFloat(s.orders) || 0
          })

          const categoryRows = Object.entries(catSalesMap).map(([cat, sales]) => {
            const metaAd = adCatMap[`Meta||${cat}`] || {}
            const googleAd = adCatMap[`Google||${cat}`] || {}
            const spend = (metaAd.spend || 0) + (googleAd.spend || 0)
            const clicks = (metaAd.clicks || 0) + (googleAd.clicks || 0)
            const impressions = (metaAd.impressions || 0) + (googleAd.impressions || 0)
            return { platform: 'D2C', category: cat, subCategory: null, spend, clicks, impressions, salesRevenue: Math.round(sales.revenue), orders: Math.round(sales.orders) }
          })

          // PRODUCT TABLE: built from sales subcategories, revenue = full subcat sales, spend from ads
          const subCatSalesMap = {}
          shopifySales.forEach(s => {
            const subCat = (s.sub_category || '').trim()
            const cat = (s.category || 'Others').trim()
            const key = subCat || `__nosubcat__${cat}`
            if (!subCatSalesMap[key]) subCatSalesMap[key] = { subCategory: subCat || null, category: cat, revenue: 0, orders: 0 }
            subCatSalesMap[key].revenue += parseFloat(s.revenue) || 0
            subCatSalesMap[key].orders += parseFloat(s.orders) || 0
          })

          // Track which subCats are matched by ads
          const matchedSubCats = new Set()
          // Sales rows with no sub-category (blank/unmapped SKUs) still carry real revenue —
          // fold them into Others instead of dropping them, so this table's total matches the
          // category table's total (and the Net Revenue KPI) rather than silently running short.
          let noSubCatRevenue = 0, noSubCatOrders = 0
          const productRows = Object.values(subCatSalesMap).map(s => {
            const subCat = s.subCategory
            if (!subCat) { noSubCatRevenue += s.revenue; noSubCatOrders += s.orders; return null }
            const metaKey = `Meta||${subCat}`
            const googleKey = `Google||${subCat}`
            const metaAd = adProdMap[metaKey] || {}
            const googleAd = adProdMap[googleKey] || {}
            const spend = (metaAd.spend || 0) + (googleAd.spend || 0)
            const clicks = (metaAd.clicks || 0) + (googleAd.clicks || 0)
            const impressions = (metaAd.impressions || 0) + (googleAd.impressions || 0)
            if (spend > 0) matchedSubCats.add(subCat)
            return { platform: 'D2C', category: s.category, subCategory: subCat, spend, clicks, impressions, salesRevenue: Math.round(s.revenue), orders: Math.round(s.orders) }
          }).filter(Boolean)

          // Others: subCats with sales but no ad spend, plus no-sub-category revenue — aggregate into one Others row
          const othersRevenue = productRows.filter(r => r.spend === 0).reduce((s, r) => s + r.salesRevenue, 0) + Math.round(noSubCatRevenue)
          const othersOrders = productRows.filter(r => r.spend === 0).reduce((s, r) => s + r.orders, 0) + Math.round(noSubCatOrders)
          const advertisedProducts = productRows.filter(r => r.spend > 0)
          if (othersRevenue > 0) {
            advertisedProducts.push({ platform: 'D2C', category: 'Others', subCategory: 'Others', spend: 0, clicks: 0, impressions: 0, salesRevenue: othersRevenue, orders: othersOrders })
          }

          // MARKETPLACE PLATFORMS: build category+product rows per platform
          const mktPlatforms = ['Amazon', 'Flipkart', 'Myntra', 'Zepto', 'Instamart', 'Blinkit']
          mktPlatforms.forEach(plat => {
            const platSales = salesRows.filter(s => s.platform === plat)
            if (!platSales.length) return

            // Category rows for this platform
            const platCatSales = {}
            platSales.forEach(s => {
              const cat = (s.category || 'Others').trim()
              if (!platCatSales[cat]) platCatSales[cat] = { revenue: 0, orders: 0 }
              platCatSales[cat].revenue += parseFloat(s.revenue) || 0
              platCatSales[cat].orders += parseFloat(s.orders) || 0
            })
            Object.entries(platCatSales).forEach(([cat, sales]) => {
              const adEntry = adCatMap[`${plat}||${cat}`] || {}
              categoryRows.push({ platform: plat, category: cat, subCategory: null, spend: adEntry.spend || 0, clicks: adEntry.clicks || 0, impressions: adEntry.impressions || 0, salesRevenue: Math.round(sales.revenue), orders: Math.round(sales.orders) })
            })
            // Flipkart's data feed lags recent days — the Net Revenue KPI includes a
            // trailing-average estimate for those missing days (see chMap['Flipkart'] patch
            // above); add the same estimate here as an uncategorized row so this table's total
            // stays consistent with the KPI instead of silently running short.
            if (plat === 'Flipkart' && fkBlock.estTotalRev > 0) {
              categoryRows.push({ platform: plat, category: 'Others (est.)', subCategory: null, spend: 0, clicks: 0, impressions: 0, salesRevenue: Math.round(fkBlock.estTotalExcRev), orders: 0 })
            }

            // Product rows for this platform
            const platSubCatSales = {}
            let platNoSubCatRev = 0, platNoSubCatOrders = 0
            platSales.forEach(s => {
              const subCat = (s.sub_category || '').trim()
              const cat = (s.category || 'Others').trim()
              if (!subCat) { platNoSubCatRev += parseFloat(s.revenue) || 0; platNoSubCatOrders += parseFloat(s.orders) || 0; return }
              if (!platSubCatSales[subCat]) platSubCatSales[subCat] = { category: cat, revenue: 0, orders: 0 }
              platSubCatSales[subCat].revenue += parseFloat(s.revenue) || 0
              platSubCatSales[subCat].orders += parseFloat(s.orders) || 0
            })
            // No-sub-category revenue (blank/unmapped SKUs) folds into Others below, same as D2C.
            let platOthersRev = platNoSubCatRev, platOthersOrders = platNoSubCatOrders
            Object.entries(platSubCatSales).forEach(([subCat, s]) => {
              const adEntry = adProdMap[`${plat}||${subCat}`] || {}
              if (adEntry.spend > 0) {
                advertisedProducts.push({ platform: plat, category: s.category, subCategory: subCat, spend: adEntry.spend || 0, clicks: adEntry.clicks || 0, impressions: adEntry.impressions || 0, salesRevenue: Math.round(s.revenue), orders: Math.round(s.orders) })
              } else {
                platOthersRev += s.revenue
                platOthersOrders += s.orders
              }
            })
            if (platOthersRev > 0) {
              advertisedProducts.push({ platform: plat, category: 'Others', subCategory: 'Others', spend: 0, clicks: 0, impressions: 0, salesRevenue: Math.round(platOthersRev), orders: Math.round(platOthersOrders) })
            }
            // Same Flipkart lag-estimate reconciliation as the category table above.
            if (plat === 'Flipkart' && fkBlock.estTotalRev > 0) {
              advertisedProducts.push({ platform: plat, category: 'Others (est.)', subCategory: 'Others (est.)', spend: 0, clicks: 0, impressions: 0, salesRevenue: Math.round(fkBlock.estTotalExcRev), orders: 0 })
            }
          })

          // Reconcile: any platform+category (or platform+subCategory) with ad spend but no matching
          // sales row in this period would otherwise be silently dropped, since categoryRows/
          // advertisedProducts are built by iterating SALES data and looking up ad spend — not the
          // other way around. Add zero-sales rows for these so every rupee of ad spend still shows up.
          const d2cCatKeys = new Set(categoryRows.filter(r => r.platform === 'D2C').map(r => r.category))
          const mktCatKeys = new Set()
          categoryRows.filter(r => r.platform !== 'D2C').forEach(r => mktCatKeys.add(`${r.platform}||${r.category}`))
          Object.entries(adCatMap).forEach(([key, ad]) => {
            if (!ad.spend) return
            const [plat, cat] = key.split('||')
            if (plat === 'Meta' || plat === 'Google') {
              if (!d2cCatKeys.has(cat)) {
                d2cCatKeys.add(cat)
                categoryRows.push({ platform: 'D2C', category: cat, subCategory: null, spend: (adCatMap[`Meta||${cat}`]?.spend || 0) + (adCatMap[`Google||${cat}`]?.spend || 0), clicks: (adCatMap[`Meta||${cat}`]?.clicks || 0) + (adCatMap[`Google||${cat}`]?.clicks || 0), impressions: (adCatMap[`Meta||${cat}`]?.impressions || 0) + (adCatMap[`Google||${cat}`]?.impressions || 0), salesRevenue: 0, orders: 0 })
              }
            } else if (mktPlatforms.includes(plat) && !mktCatKeys.has(key)) {
              mktCatKeys.add(key)
              categoryRows.push({ platform: plat, category: cat, subCategory: null, spend: ad.spend || 0, clicks: ad.clicks || 0, impressions: ad.impressions || 0, salesRevenue: 0, orders: 0 })
            }
          })
          const d2cSubCatKeys = new Set(advertisedProducts.filter(r => r.platform === 'D2C').map(r => r.subCategory))
          const mktSubCatKeys = new Set()
          advertisedProducts.filter(r => r.platform !== 'D2C').forEach(r => mktSubCatKeys.add(`${r.platform}||${r.subCategory}`))
          Object.entries(adProdMap).forEach(([key, ad]) => {
            if (!ad.spend) return
            const [plat, subCat] = key.split('||')
            if (plat === 'Meta' || plat === 'Google') {
              if (!d2cSubCatKeys.has(subCat)) {
                d2cSubCatKeys.add(subCat)
                advertisedProducts.push({ platform: 'D2C', category: ad.category || 'Others', subCategory: subCat, spend: (adProdMap[`Meta||${subCat}`]?.spend || 0) + (adProdMap[`Google||${subCat}`]?.spend || 0), clicks: (adProdMap[`Meta||${subCat}`]?.clicks || 0) + (adProdMap[`Google||${subCat}`]?.clicks || 0), impressions: (adProdMap[`Meta||${subCat}`]?.impressions || 0) + (adProdMap[`Google||${subCat}`]?.impressions || 0), salesRevenue: 0, orders: 0 })
              }
            } else if (mktPlatforms.includes(plat) && !mktSubCatKeys.has(key)) {
              mktSubCatKeys.add(key)
              advertisedProducts.push({ platform: plat, category: ad.category || 'Others', subCategory: subCat, spend: ad.spend || 0, clicks: ad.clicks || 0, impressions: ad.impressions || 0, salesRevenue: 0, orders: 0 })
            }
          })

          return { categoryRows, productRows: advertisedProducts }
        })(),
        // Consolidated Spend Detail table (Ads tab, "All" sub-tab only) — one row per
        // category+sub-category, summed across every platform, with gross/net revenue and
        // returns/cancellations broken out (unlike categoryBreakdown above, which is
        // platform-split and gross-revenue-only). Net Revenue uses the same
        // (gross − cancel − return/RTO − CIR) × (1 − GST ratio) formula used throughout
        // the rest of the app (chMap, Shopify/Flipkart tabs, etc).
        // Category/product spend+revenue breakdown, buildable for "all platforms" or scoped to
        // one platform (or a set, e.g. D2C = Meta+Google) so every Ads sub-tab can render the
        // exact same table component. Ad spend drives both category and product rows (not sales
        // data) so every rupee of spend is represented even when it has no sales-side match —
        // a sales-driven join would silently drop unmatched spend, which is what originally
        // caused By Product spend to undercount the true total.
        allSpendDetail: buildSpendDetail(null),
        spendDetailByPlatform: Object.fromEntries(
          ['Meta', 'Google', 'D2C', 'Amazon', 'Flipkart', 'Myntra', 'Zepto', 'Instamart', 'Blinkit'].map(p => [p, buildSpendDetail(p)])
        ),
        zeroOrder: (r.adsZeroOrder || []).map(x => ({ platform: x.platform, product: x.product, campaign: x.campaign_name, spend: parseFloat(x.spend)||0, orders: parseFloat(x.orders)||0, clicks: parseFloat(x.clicks)||0, impressions: parseFloat(x.impressions)||0, ctr: parseFloat(x.ctr)||0, cpc: parseFloat(x.cpc)||0 })),
        prevTotals: (r.prevAdsTotals || []).reduce((m, x) => { m[x.platform] = { spend: parseFloat(x.spend)||0, revenue: parseFloat(x.revenue)||0, impressions: parseFloat(x.impressions)||0, clicks: parseFloat(x.clicks)||0 }; return m }, {}),
        // prevAdsCategoryBreakdown query dropped — it duplicated the full ~3s attribution
        // pipeline just to power WoW% badges on the per-platform Category/Product tables.
        // Those badges now simply show no delta (prevCategoryBreakdown is empty) rather than
        // paying that cost on every request.
        prevCategoryBreakdown: [],
        nCusts: parseInt(r.shopifyNewCusts?.[0]?.n_custs) || 0,
        repeatCusts: parseInt(r.shopifyNewCusts?.[0]?.repeat_custs) || 0,
      },
    }

    // ── Overall ("All") Sales tab reconciliation to the resolved engine (NEW, 2026-10-22) ──
    // chMap[channel].netRev above was computed from each channel's raw/live netCalc-style query
    // (shNetCalc, amzSCNetCalc, Flipkart's fkBlock.patchedTotals, Myntra/EBO/CRED/Firstcry's
    // generic byChannel aggregation) — none of them resolved via the rolling-30-day engine, so the
    // Overall tab's Net Revenue/Return% KPIs silently disagreed with each channel's own tab (same
    // class of bug just fixed for D2C's Sales-vs-PnL mismatch, and for PnL's EBO/Amazon/Flipkart/
    // Myntra/CRED/Firstcry tabs). Each channel's own resolvedDailySKU (already computed above, same
    // single source every tab now reads) is summed here and used to override chMap[channel].netRev/
    // grossRev — "no duplicacy", confirmed 2026-10-22: Overall must use the same resolved numbers
    // every per-channel tab shows, not recompute its own.
    ;(() => {
      const resolvedByChannel = {
        Shopify: payload.shopify?.resolvedDailySKU,
        Amazon: (payload.amzSC?.resolvedDailySKU || []).concat(payload.amzVC?.resolvedDailySKU || []),
        Flipkart: payload.flipkart?.resolvedDailySKU,
        Myntra: payload.myntra?.resolvedDailySKU,
        EBO: payload.ebo?.resolvedDailySKU,
        CRED: payload.cred?.resolvedDailySKU,
        Firstcry: payload.firstcry?.resolvedDailySKU,
        ...Object.fromEntries(MIRROR_MARKETS.map(m => [m.channel, payload[m.id]?.resolvedDailySKU])),
      }
      Object.entries(resolvedByChannel).forEach(([ch, rows]) => {
        if (!rows || !rows.length || !chMap[ch]) return
        const gross = rows.reduce((s, x) => s + (x.gross || 0), 0)
        const returnRev = rows.reduce((s, x) => s + (x.totalReturnRev || 0), 0)
        if (gross <= 0) return
        // chMap[ch].excRev already holds this channel's real exc-GST total (set by the per-channel
        // override blocks above, or the generic byChannel loop) — reuse it for the GST ratio rather
        // than recomputing, same whole-range-GST-ratio formula every resolved-engine consumer uses.
        // chMap.Shopify is India only since B1 (International has its own chMap key), same basis as `gross` here.
        const excForRatio = chMap[ch].excRev || 0
        const gstRatio = 1 - (excForRatio / gross)
        chMap[ch].netRev = (gross - returnRev) * (1 - gstRatio)
        chMap[ch].returnRev = returnRev
      })
      // D2C net = MyFrido net + Mobility net (Mobility uses the manager-defined whitelist), so the Sales headline, the Sub-channels table,
      // Overview and the Overall net all agree (option C, docs/responsive/D2C_NET_RECONCILIATION.md). One shared helper: api/_d2cNet.js.
      applyD2cSubChannelNet(chMap, payload.shopify, payload.subChannelMap)
      // International (own chMap key since B1) has no resolvedDailySKU coverage and no tracked returns: its net stays
      // its ex-GST revenue, as set by addLegacyIntlToChMap, so nothing is re-added here.
      payload.netRevenueCalc = Object.values(chMap).reduce((s, v) => s + (v.netRev || 0), 0)
      payload.rtoRev = (resolvedByChannel.Shopify || []).concat(resolvedByChannel.Amazon, resolvedByChannel.Myntra, resolvedByChannel.EBO).reduce((s, x) => s + (x.components?.rto?.rev || 0), 0)
      payload.cirRev = (resolvedByChannel.Shopify || []).concat(resolvedByChannel.Myntra, resolvedByChannel.EBO).reduce((s, x) => s + (x.components?.cir?.rev || 0), 0)
      payload.cancellRev = Object.values(resolvedByChannel).flat().reduce((s, x) => s + (x?.components?.cancel?.rev || 0), 0)
      // 'Return'-status component (Amazon/Flipkart/Myntra/EBO/CRED/Firstcry) — AllTab's
      // returnNumeratorRev = cancellRev + rtoRev + returnRev + cirRev reads this field directly.
      // Offline's Credit Notes (chMap.offline_sales.returnRev, set above) are added on too — a
      // credit note is a real return for the company, same as an e-commerce RTO/CIR/Cancelled/
      // Return (confirmed 2026-10-22).
      payload.returnRev = resolvedByChannel.Amazon.concat(resolvedByChannel.Flipkart, resolvedByChannel.Myntra, resolvedByChannel.EBO, resolvedByChannel.CRED, resolvedByChannel.Firstcry, ...MIRROR_CHANNELS.map(c => resolvedByChannel[c])).reduce((s, x) => s + (x?.components?.return?.rev || 0), 0) + (chMap['offline_sales']?.returnRev || 0)
      payload.rtoRevDirect = payload.rtoRev

      // ── Cross-channel catMap/subCatMap (Overview's "Product Performance" table AND the Overall
      // Sales tab's own "Category Revenue Matrix · All Channels" table — both read data.catMap/
      // data.subCatMap directly, confirmed 2026-10-22) — these were still built from r.byCategory/
      // r.bySubCategory, a single ALL-CHANNEL raw query with no Channel filter, never touched by any
      // of the per-channel resolved-engine fixes above. Overridden here by summing every channel's
      // own resolvedDailySKU (same single source every per-channel tab/PnL now reads) grouped by
      // (Category, SubCategory) — "no duplicacy": this cross-channel view must use the exact same
      // resolved totals as every individual channel tab, not its own independent aggregation.
      const crossChResolved = Object.values(resolvedByChannel).flat().filter(Boolean)
        .concat(payload.offline?.resolvedDailySKU || [])
      const crossChByCatSubCat = {} // 'Category' or 'Category::SubCategory' -> {cancelRev, rtoRev, cirRev, returnRev}
      crossChResolved.forEach(row => {
        const cat = row.category || 'Others', sc = row.subCategory || 'Others'
        ;[cat, `${cat}::${sc}`].forEach(key => {
          const e = crossChByCatSubCat[key] || (crossChByCatSubCat[key] = { cancelRev: 0, rtoRev: 0, cirRev: 0, returnRev: 0 })
          e.cancelRev += row.components?.cancel?.rev || 0
          e.rtoRev += row.components?.rto?.rev || 0
          e.cirRev += row.components?.cir?.rev || 0
          e.returnRev += row.components?.return?.rev || 0
        })
      })
      Object.entries(catMap).forEach(([cat, v]) => {
        const resolved = crossChByCatSubCat[cat]
        if (!resolved) return
        v.cancelRev = resolved.cancelRev; v.rtoRev = resolved.rtoRev; v.cirRev = resolved.cirRev; v.returnRev = resolved.returnRev
      })
      Object.entries(subCatMap).forEach(([key, v]) => {
        const resolved = crossChByCatSubCat[key]
        if (!resolved) return
        v.cancelRev = resolved.cancelRev; v.rtoRev = resolved.rtoRev; v.cirRev = resolved.cirRev; v.returnRev = resolved.returnRev
      })
    })()

    // Additional Spend KPI — D2C additional spends from markting_spend (Supabase),
    // prorated day-wise by actual D2C sales when the selected range is a partial month.
    try {
      const db = getPool()
      // Find which months overlap with the selected date range
      const selStart = new Date(start), selEnd = new Date(end)
      // Build set of month keys (YYYY-MM) covered by [start, end]
      const months = []
      const cur = new Date(selStart.getFullYear(), selStart.getMonth(), 1)
      while (cur <= selEnd) {
        months.push(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}`)
        cur.setMonth(cur.getMonth() + 1)
      }

      // Fetch D2C additional product spends for those months
      const placeholders = months.map((_, i) => `$${i + 1}`).join(',')
      const { rows: spendRows } = await db.query(
        `SELECT month_year, SUM(total_spend_ex_gst::numeric) AS total_spend
         FROM markting_spend
         WHERE channeltomap = 'D2C'
           AND is_additional_spend = 'yes'
           AND marketing_spend_to_be_mapped_for = 'product'
           AND TO_CHAR(month_year::timestamp, 'YYYY-MM') IN (${placeholders})
         GROUP BY month_year`,
        months
      )

      if (spendRows.length === 0) {
        payload.ads.additionalSpend = null
      } else {
        // For each month, prorate the spend by the fraction of D2C sales in the selected date range
        // Fetch daily D2C (Shopify) sales for all relevant months from BQ
        const monthStart = `${months[0]}-01`
        const lastMonth = months[months.length - 1]
        const lastDay = new Date(parseInt(lastMonth.split('-')[0]), parseInt(lastMonth.split('-')[1]), 0)
        const monthEnd = lastDay.toISOString().slice(0, 10)

        // Fetch daily total D2C revenue AND daily product-level D2C revenue for full month(s)
        const [[dailySalesRows], [dailyProductRows]] = await Promise.all([
          bq.query({
            query: `SELECT CAST(OrderDate AS STRING) AS date, SUM(SellingPrice_Inc_GST) AS rev
                    FROM \`frido-429506.production.fact_all_platform_sales_report\`
                    WHERE OrderDate BETWEEN '${monthStart}' AND '${monthEnd}'
                      AND Channel = 'Shopify' AND SubChannel != 'Shopify International'
                      AND LOWER(COALESCE(FinancialStatus,'')) NOT LIKE '%refund%'
                    GROUP BY date ORDER BY date`
          }),
          bq.query({
            query: `SELECT CAST(OrderDate AS STRING) AS date,
                           COALESCE(SubCategory, Category, 'Other') AS subCategory,
                           SUM(SellingPrice_Inc_GST) AS rev
                    FROM \`frido-429506.production.fact_all_platform_sales_report\`
                    WHERE OrderDate BETWEEN '${monthStart}' AND '${monthEnd}'
                      AND Channel = 'Shopify' AND SubChannel != 'Shopify International'
                      AND LOWER(COALESCE(FinancialStatus,'')) NOT LIKE '%refund%'
                    GROUP BY date, subCategory`
          })
        ])

        // Build day→totalRev map and month→totalRev map
        const dayRevMap = {}
        const monthRevMap = {}
        for (const row of dailySalesRows) {
          const d = row.date?.value || row.date
          const rev = parseFloat(row.rev) || 0
          dayRevMap[d] = rev
          const mk = d.slice(0, 7)
          monthRevMap[mk] = (monthRevMap[mk] || 0) + rev
        }

        // Build day→subCategory→rev map
        const dayProductRevMap = {} // { date: { subCategory: rev } }
        for (const row of dailyProductRows) {
          const d = row.date?.value || row.date
          const sc = row.subCategory
          const rev = parseFloat(row.rev) || 0
          if (!dayProductRevMap[d]) dayProductRevMap[d] = {}
          dayProductRevMap[d][sc] = (dayProductRevMap[d][sc] || 0) + rev
        }

        // For each month's spend, allocate day-wise then split by product within each day
        // Result: { subCategory: { date: allocatedSpend } } — full month(s)
        const productDaySpend = {} // { subCategory: { date: spend } }

        let additionalSpend = 0
        for (const sr of spendRows) {
          const mk = String(sr.month_year).slice(0, 7) // YYYY-MM (avoid UTC offset shift)
          const monthTotal = parseFloat(sr.total_spend) || 0
          if (monthTotal === 0) continue

          const monthRevTotal = monthRevMap[mk] || 0

          // Enumerate all days in this month
          const [mY, mM] = mk.split('-').map(Number)
          const daysInMonth = new Date(mY, mM, 0).getDate()

          for (let d = 1; d <= daysInMonth; d++) {
            const dateStr = `${mk}-${String(d).padStart(2, '0')}`
            const dayTotalRev = dayRevMap[dateStr] || 0

            // Day's share of monthly spend
            let daySpend
            if (monthRevTotal > 0) {
              daySpend = monthTotal * (dayTotalRev / monthRevTotal)
            } else {
              // Fallback: equal daily split when no sales data
              daySpend = monthTotal / daysInMonth
            }

            if (daySpend === 0) continue

            // Split day's spend across products by their revenue on that day
            const dayProds = dayProductRevMap[dateStr] || {}
            const dayProdTotal = Object.values(dayProds).reduce((s, v) => s + v, 0)

            if (dayProdTotal > 0) {
              for (const [sc, scRev] of Object.entries(dayProds)) {
                if (!productDaySpend[sc]) productDaySpend[sc] = {}
                productDaySpend[sc][dateStr] = (productDaySpend[sc][dateStr] || 0) + daySpend * (scRev / dayProdTotal)
              }
            }
            // If no product breakdown for this day, skip (spend is unattributable)
          }

          // KPI: sum day spend within selected range for this month
          if (monthRevTotal > 0) {
            let rangeRev = 0
            for (const [day, rev] of Object.entries(dayRevMap)) {
              if (day >= start && day <= end && day.startsWith(mk)) rangeRev += rev
            }
            additionalSpend += monthTotal * (rangeRev / monthRevTotal)
          } else {
            const rangeStart = selStart > new Date(`${mk}-01`) ? selStart : new Date(`${mk}-01`)
            const rangeEnd = selEnd < new Date(mY, mM, 0) ? selEnd : new Date(mY, mM, 0)
            const daysInRange = Math.max(0, Math.round((rangeEnd - rangeStart) / 86400000) + 1)
            additionalSpend += monthTotal * (daysInRange / daysInMonth)
          }
        }

        payload.ads.additionalSpend = Math.round(additionalSpend)
        // productDaySpend: { subCategory: { date: spend } } — frontend slices by date range
        payload.ads.additionalSpendByProduct = productDaySpend
      }
    } catch (e) {
      console.error('[additionalSpend]', e.message)
      payload.ads.additionalSpend = null
    }

    // CRED tab data — sales + additional spend (same day-wise proration logic as D2C)
    try {
      const credMonths = []
      const credCur = new Date(new Date(start).getFullYear(), new Date(start).getMonth(), 1)
      const credEnd = new Date(end)
      while (credCur <= credEnd) {
        credMonths.push(`${credCur.getFullYear()}-${String(credCur.getMonth() + 1).padStart(2, '0')}`)
        credCur.setMonth(credCur.getMonth() + 1)
      }
      const credMonthStart = `${credMonths[0]}-01`
      const credLastMonth = credMonths[credMonths.length - 1]
      const credLastDay = new Date(parseInt(credLastMonth.split('-')[0]), parseInt(credLastMonth.split('-')[1]), 0)
      const credMonthEnd = credLastDay.toISOString().slice(0, 10)

      // Postgres additional-spend lookup — isolated in its own try/catch so a Postgres
      // connection failure (the pool is otherwise unused by active routes, per CLAUDE.md, and
      // has been observed to throw) degrades to "no additional spend" instead of wiping out
      // CRED's entire BigQuery-sourced totals/daily/category data below, which previously all
      // lived in the SAME try block and were silently zeroed by an unrelated DB error.
      let credSpendRows = []
      try {
        const db = getPool()
        const credPlaceholders = credMonths.map((_, i) => `$${i + 1}`).join(',')
        const result = await db.query(
          `SELECT month_year, SUM(total_spend_ex_gst::numeric) AS total_spend
           FROM markting_spend
           WHERE channeltomap = 'CRED'
             AND is_additional_spend = 'yes'
             AND marketing_spend_to_be_mapped_for = 'product'
             AND TO_CHAR(month_year::timestamp, 'YYYY-MM') IN (${credPlaceholders})
           GROUP BY month_year`, credMonths)
        credSpendRows = result.rows
      } catch (dbErr) {
        console.error('[cred additional-spend Postgres query failed, continuing without it]', dbErr.message)
      }

      const [[credDailyRows], [credDailyProdRows]] = await Promise.all([
        bq.query({
          query: `SELECT CAST(OrderDate AS STRING) AS date,
                         SUM(SellingPrice_Inc_GST) AS rev,
                         SUM(SellingPrice_Exc_GST) AS excRev,
                         COUNT(DISTINCT OrderId) AS orders,
                         SUM(ItemQty) AS units
                  FROM \`frido-429506.production.fact_all_platform_sales_report\`
                  WHERE OrderDate BETWEEN '${start}' AND '${end}'
                    AND Channel = 'CRED'
                    AND LOWER(COALESCE(FinancialStatus,'')) NOT LIKE '%refund%'
                  GROUP BY date ORDER BY date`
        }),
        bq.query({
          query: `SELECT CAST(OrderDate AS STRING) AS date,
                         COALESCE(SubCategory, Category, 'Other') AS subCategory,
                         COALESCE(Category, 'Other') AS category,
                         SUM(SellingPrice_Inc_GST) AS rev,
                         SUM(SellingPrice_Exc_GST) AS excRev,
                         COUNT(DISTINCT OrderId) AS orders,
                         SUM(ItemQty) AS units
                  FROM \`frido-429506.production.fact_all_platform_sales_report\`
                  WHERE OrderDate BETWEEN '${credMonthStart}' AND '${credMonthEnd}'
                    AND Channel = 'CRED'
                    AND LOWER(COALESCE(FinancialStatus,'')) NOT LIKE '%refund%'
                  GROUP BY date, subCategory, category`
        })
      ])

      // Build daily totals for selected range
      const credDaily = credDailyRows.map(r => ({
        date: r.date?.value || r.date,
        rev: parseFloat(r.rev) || 0,
        excRev: parseFloat(r.excRev) || 0,
        orders: parseInt(r.orders) || 0,
        units: parseInt(r.units) || 0,
      }))

      // Build day→rev map for full month (for proration)
      const credDayRevMap = {}
      const credMonthRevMap = {}
      for (const r of credDailyProdRows) {
        const d = r.date?.value || r.date
        const rev = parseFloat(r.rev) || 0
        credDayRevMap[d] = (credDayRevMap[d] || 0) + rev
        const mk = d.slice(0, 7)
        credMonthRevMap[mk] = (credMonthRevMap[mk] || 0) + rev
      }

      // Build day→subCategory→rev map for full month
      const credDayProdRevMap = {}
      for (const r of credDailyProdRows) {
        const d = r.date?.value || r.date
        const sc = r.subCategory
        if (!credDayProdRevMap[d]) credDayProdRevMap[d] = {}
        if (!credDayProdRevMap[d][sc]) credDayProdRevMap[d][sc] = { rev: 0, excRev: 0, orders: 0, units: 0, category: r.category || 'Other' }
        credDayProdRevMap[d][sc].rev += parseFloat(r.rev) || 0
        credDayProdRevMap[d][sc].excRev += parseFloat(r.excRev) || 0
        credDayProdRevMap[d][sc].orders += parseInt(r.orders) || 0
        credDayProdRevMap[d][sc].units += parseInt(r.units) || 0
      }

      // Aggregate by product for selected range
      const credProductMap = {}
      for (const r of credDailyProdRows) {
        const d = r.date?.value || r.date
        if (d < start || d > end) continue
        const sc = r.subCategory
        if (!credProductMap[sc]) credProductMap[sc] = { subCategory: sc, category: r.category || 'Other', rev: 0, excRev: 0, orders: 0, units: 0 }
        credProductMap[sc].rev += parseFloat(r.rev) || 0
        credProductMap[sc].excRev += parseFloat(r.excRev) || 0
        credProductMap[sc].orders += parseInt(r.orders) || 0
        credProductMap[sc].units += parseInt(r.units) || 0
      }
      const credByProduct = Object.values(credProductMap).sort((a, b) => b.rev - a.rev)

      // Aggregate by category
      const credCatMap = {}
      for (const p of credByProduct) {
        if (!credCatMap[p.category]) credCatMap[p.category] = { category: p.category, rev: 0, excRev: 0, orders: 0, units: 0 }
        credCatMap[p.category].rev += p.rev
        credCatMap[p.category].excRev += p.excRev
        credCatMap[p.category].orders += p.orders
        credCatMap[p.category].units += p.units
      }
      const credByCategory = Object.values(credCatMap).sort((a, b) => b.rev - a.rev)

      // Totals for selected range
      const credTotals = credDaily.reduce((acc, r) => ({
        rev: acc.rev + r.rev, excRev: acc.excRev + r.excRev,
        orders: acc.orders + r.orders, units: acc.units + r.units
      }), { rev: 0, excRev: 0, orders: 0, units: 0 })

      // Additional spend + product day spend (same logic as D2C)
      let credAdditionalSpend = null
      const credAdditionalSpendByProduct = {}

      if (credSpendRows.length > 0) {
        let totalCredSpend = 0
        for (const sr of credSpendRows) {
          const mk = String(sr.month_year).slice(0, 7)
          const monthTotal = parseFloat(sr.total_spend) || 0
          if (monthTotal === 0) continue
          const monthRevTotal = credMonthRevMap[mk] || 0
          const [mY, mM] = mk.split('-').map(Number)
          const daysInMonth = new Date(mY, mM, 0).getDate()

          for (let d = 1; d <= daysInMonth; d++) {
            const dateStr = `${mk}-${String(d).padStart(2, '0')}`
            const dayTotal = credDayRevMap[dateStr] || 0
            const daySpend = monthRevTotal > 0 ? monthTotal * (dayTotal / monthRevTotal) : monthTotal / daysInMonth
            if (daySpend === 0) continue
            const dayProds = credDayProdRevMap[dateStr] || {}
            const dayProdTotal = Object.values(dayProds).reduce((s, v) => s + v.rev, 0)
            if (dayProdTotal > 0) {
              for (const [sc, pData] of Object.entries(dayProds)) {
                if (!credAdditionalSpendByProduct[sc]) credAdditionalSpendByProduct[sc] = {}
                credAdditionalSpendByProduct[sc][dateStr] = (credAdditionalSpendByProduct[sc][dateStr] || 0) + daySpend * (pData.rev / dayProdTotal)
              }
            }
          }

          if (monthRevTotal > 0) {
            let rangeRev = 0
            for (const [day, rev] of Object.entries(credDayRevMap)) {
              if (day >= start && day <= end && day.startsWith(mk)) rangeRev += rev
            }
            totalCredSpend += monthTotal * (rangeRev / monthRevTotal)
          } else {
            const selS = new Date(start), selE = new Date(end)
            const rangeStart = selS > new Date(`${mk}-01`) ? selS : new Date(`${mk}-01`)
            const rangeEnd = selE < new Date(mY, mM, 0) ? selE : new Date(mY, mM, 0)
            const daysInRange = Math.max(0, Math.round((rangeEnd - rangeStart) / 86400000) + 1)
            totalCredSpend += monthTotal * (daysInRange / daysInMonth)
          }
        }
        credAdditionalSpend = Math.round(totalCredSpend)
      }

      // Build dailyByCategory for trend chart category/sub-cat filtering
      const credDailyByCategory = credDailyProdRows
        .filter(r => { const d = r.date?.value || r.date; return d >= start && d <= end })
        .map(r => ({
          date: r.date?.value || r.date,
          category: r.category || 'Other',
          subCategory: r.subCategory,
          rev: parseFloat(r.rev) || 0,
          spend: 0,
        }))

      // Merge onto the richer payload.cred object already built above (netCalc, subCategories
      // with real returnRev, skuMatrix, states/cities, etc.) — this used to be a flat
      // reassignment (`payload.cred = {...}`) that silently DISCARDED all of that (netCalc in
      // particular), so the Sales tab's CRED "Net Revenue" KPI fell back to raw un-netted excRev
      // on every request, and PnL's CRED Financial View never had real category-level returns.
      // additionalSpend/additionalSpendByProduct/dailyByCategory are the only fields unique to
      // this block; totals/daily/byCategory/byProduct here are a legacy duplicate of
      // crTotals/crDaily/crCategories/crSubCategories above and are kept only where the earlier
      // block didn't already compute the same shape, to avoid silently overwriting a possibly
      // more accurate source with a less complete one.
      payload.cred = {
        ...payload.cred,
        daily: credDaily,
        byCategory: credByCategory,
        byProduct: credByProduct,
        dailyByCategory: credDailyByCategory,
        additionalSpend: credAdditionalSpend,
        additionalSpendByProduct: credAdditionalSpendByProduct,
      }
    } catch (e) {
      console.error('[cred]', e.message)
      // Preserve the richer payload.cred object built earlier (netCalc, subCategories, etc.) —
      // only fall back to empty additionalSpend/daily fields, not the whole channel object.
      payload.cred = { ...payload.cred, daily: payload.cred?.daily || [], dailyByCategory: payload.cred?.dailyByCategory || [], byCategory: payload.cred?.byCategory || [], byProduct: payload.cred?.byProduct || [], additionalSpend: null, additionalSpendByProduct: {} }
    }

    // Merge additionalSpendByProduct into pnlAdSpendMap so PnL Financial View
    // includes additional spend in marketing spend column + ratios
    try {
      const addlByProd = payload.ads?.additionalSpendByProduct || {}
      if (Object.keys(addlByProd).length > 0 && payload.pnlAdSpendMap) {
        const mergedMap = { ...payload.pnlAdSpendMap }
        for (const [sc, dayMap] of Object.entries(addlByProd)) {
          let rangeSpend = 0
          for (const [date, spend] of Object.entries(dayMap)) {
            if (date >= start && date <= end) rangeSpend += spend
          }
          if (rangeSpend > 0) mergedMap[sc] = (mergedMap[sc] || 0) + rangeSpend
        }
        payload.pnlAdSpendMap = mergedMap
        // Also update pnlRawAdSpend total
        const addlTotal = payload.ads?.additionalSpend || 0
        if (addlTotal > 0) payload.pnlRawAdSpend = (payload.pnlRawAdSpend || 0) + addlTotal
      }
    } catch (e) { console.error('[pnlAdSpendMerge]', e.message) }

    // Sub-category first order date map — loaded from static file (no BQ query)
    payload.subCatFirstOrderMap = loadSubCatFirstOrder()

    // Staged loading: a recognised phase returns only its own response fields (see api/_bqPhases.js).
    // 'fast' also carries an empty placeholder ([] / {} / 0 / null) for every field it doesn't own, so
    // the page can render (and show per-section loaders) without any component reading undefined;
    // detail phases carry only their own fields, and the frontend merges them into the fast object
    // two levels deep (top-level key, or channelObject.field) — fast + every detail group rebuilds
    // the full response.
    if (phaseDef) {
      const phasePayload = pickPhaseFields(payload, phaseDef)
      if (!liveRange) setInCache(cacheKey, phasePayload)
      res.setHeader('X-Cache', 'MISS')
      timer.finish(res)
      return res.json(phasePayload)
    }

    if (!liveRange) setInCache(cacheKey, payload)
    res.setHeader('X-Cache', 'MISS')
    timer.finish(res)
    res.json(payload)

    // Pre-warm D2C sub-channel cache entries in the background, AFTER the response is sent, so
    // the user's own request is never delayed by this. Only fires for a plain Sales-tab request
    // (no subChannel/channel/phase already set — i.e. the "Overall" D2C view) — switching to
    // MyFrido/Mobility re-runs this same handler with subChannel set, which today is always a
    // guaranteed cache miss (~12-17s), since subChannel is part of both the fetch effect's deps
    // and the client/server cache key (confirmed 2026-10-19). Firing these 2 variants here means
    // that by the time a user actually clicks the D2C toggle, the request is very likely already
    // a cache hit. Does not touch any query logic or returned numbers — purely opportunistic.
    if (!subChannel && !activeChannel && !phase) {
      for (const sc of ['MyFrido', 'Mobility']) {
        const prewarmBody = { ...req.body, subChannel: sc }
        const prewarmKey = getCacheKey(prewarmBody)
        if (!liveRange && getFromCache(prewarmKey)) continue
        handler({ method: 'POST', body: prewarmBody, headers: req.headers, query: req.query }, {
          setHeader() {}, status() { return this }, json() {}, end() {},
        }).catch(e => console.error('[api/bq] prewarm failed', sc, e.message))
      }
    }
  } catch (err) {
    console.error('[api/bq]', err.message)
    timer.finish(res)
    res.status(500).json({ error: err.message })
  }
}
