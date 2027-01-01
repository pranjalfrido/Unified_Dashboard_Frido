// Escalation finder (NAVAI_ESCALATION=1): the fixed, parameterised queries. No free-form SQL; the pasted complaint never
// reaches SQL text — only normalised name words (letters a–z) and dates, as query parameters.
//
// Sources (checked 31 Dec 2026, read-only; Step 0 report):
//   rawRet   Frido_BigQuery.Frido_Clickpost_Returns_partitioned_by_created — D2C returns / exchanges; pickup_name = the customer.
//            Partitioned by request day: a 3-week name search reads ~35 MB. (production.Clickpost_Returns_Exchange_Report is the
//            same feed, unpartitioned, and keeps the request-time status only.)
//   rawShip  Frido_BigQuery.Frido_Clickpost_partitioned_by_created — every ClickPost shipment (forward + reverse), one row per AWB
//            per pull; drop_name = the customer on forward shipments. Partitioned by AWB day, clustered by order_id:
//            name keys over 60 days ~280 MB (4 columns); the tracking detail by order id + AWB + day is a few MB.
//   profile  production.dim_customer_profile — Shopify customers (first / last name → customer_id). NOT refreshed since
//            10 May 2026: it finds customers whose first order is older than that (repeat buyers). ~150 MB, unpartitioned.
//   fulfil   production.fact_fulfillment — customer_name per order, but its last row is from Nov 2025: read only when the
//            search window reaches back before FULFIL_LAST.
//   fact     production.fact_all_platform_sales_report — order lines (SKU, product, value, payment, status) + exchange orders
//            (#MF…_EX…). Partitioned by OrderDate.
//   tickets  Frido_BigQuery.Frido_freshdesk_unified — by order id (in Order_ID), phone or AWB. ~140 MB (unpartitioned).
//            The ticket Subject holds the caller's full phone number: it is NEVER selected.
// Shopify's own orders table (production.fact_shopify_myfrido_mobility_all_orders, 6.9 GB, unpartitioned) has no name column
// and is not read.
//
// Cost: ≤ 1 GB per search (BUDGET). Every query is dry-run first (free); a query that would cross the budget is skipped and
// the card says which source was not searched. Name reads are cached for 1 h (CACHE_MS), so asking again costs nothing.
import { BigQuery } from '@google-cloud/bigquery';
import { typedParams } from '../bigquery.js';
import { normSql } from './names.js';

const T = {
  rawRet: '`frido-429506.Frido_BigQuery.Frido_Clickpost_Returns_partitioned_by_created`',
  rawShip: '`frido-429506.Frido_BigQuery.Frido_Clickpost_partitioned_by_created`',
  profile: '`frido-429506.production.dim_customer_profile`',
  fulfil: '`frido-429506.production.fact_fulfillment`',
  fact: '`frido-429506.production.fact_all_platform_sales_report`',
  fd: '`frido-429506.Frido_BigQuery.Frido_freshdesk_unified`',
};
export const FULFIL_LAST = '2025-11-05';
export const PROFILE_LAST = '2026-05-10';
// @toks = normalised anchor words; @need = how many of them must match (lib/escalation/names.js nameQuery)
export const NAME_MATCH = col => `(SELECT COUNT(DISTINCT t) FROM UNNEST(SPLIT(${normSql(col)}, ' ')) AS w, UNNEST(@toks) AS t
      WHERE w = t OR (LENGTH(t) >= 5 AND LENGTH(w) >= 4 AND EDIT_DISTANCE(w, t) <= 1)
         OR (LENGTH(t) >= 4 AND LENGTH(w) >= 4 AND (STARTS_WITH(w, t) OR STARTS_WITH(t, w)))) >= @need`;
const D2C = col => `REGEXP_CONTAINS(IFNULL(${col}, ''), r'^#?(?:MF|FM)\\d')`;
const NOT_REVERSE = "(rvp_reason IS NULL OR rvp_reason IN ('', 'None', 'nan'))";

export const SQL = {
  retByName: `SELECT awb, forward_order_id, forward_awb, courier_partner, pickup_name AS nm, pickup_phone AS ph, pickup_city AS city, pickup_pincode AS pin,
      return_sku, item_description, return_reason, sub_reason, return_status, clickpost_unified_status, request_created_on, created_at,
      shipment_picked_up_on, exchange_order_id, requested_refund_mode, forward_order_delivered_date, order_type, refund_status, refunded_amount, closed_on,
      CAST(partition_date AS STRING) AS day
    FROM ${T.rawRet}
    WHERE partition_date BETWEEN @from AND @to AND ${D2C('forward_order_id')} AND ${NAME_MATCH('pickup_name')}
    QUALIFY ROW_NUMBER() OVER (PARTITION BY awb ORDER BY data_date DESC, ingested_at DESC) = 1
    ORDER BY day DESC, awb
    LIMIT 1000`,
  // forward shipments: keys only (4 columns keep the 60-day read under ~300 MB); detail comes from shipTrack
  shipByName: `SELECT DISTINCT awb, order_id, drop_name AS nm, CAST(partition_date AS STRING) AS day
    FROM ${T.rawShip}
    WHERE partition_date BETWEEN @from AND @to AND ${NOT_REVERSE} AND ${D2C('order_id')} AND ${NAME_MATCH('drop_name')}
    ORDER BY day DESC, awb
    LIMIT 2000`,
  profileByName: `SELECT customer_id, CONCAT(IFNULL(first_name, ''), ' ', IFNULL(last_name, '')) AS nm, phone AS ph, city, pincode AS pin
    FROM ${T.profile}
    WHERE ${NAME_MATCH("CONCAT(IFNULL(first_name, ''), ' ', IFNULL(last_name, ''))")}
    ORDER BY customer_id
    LIMIT 1000`,
  ordersByCustomer: `SELECT DISTINCT OrderId, CAST(OrderDate AS STRING) AS OrderDate, CAST(CustomerId AS STRING) AS cid
    FROM ${T.fact}
    WHERE OrderDate BETWEEN @from AND @to AND Channel = 'Shopify' AND CAST(CustomerId AS STRING) IN UNNEST(@cids) AND NOT REGEXP_CONTAINS(OrderId, r'_EX')
    ORDER BY OrderDate DESC, OrderId
    LIMIT 300`,
  fulfilByName: `SELECT order_id, awb, customer_name AS nm, customer_phone AS ph, drop_city AS city, CAST(drop_pincode AS STRING) AS pin, sku, courier_partner,
      CAST(DATE(order_creation_date) AS STRING) AS day
    FROM ${T.fulfil}
    WHERE DATE(order_creation_date) BETWEEN @from AND @to AND ${D2C('order_id')} AND ${NAME_MATCH('customer_name')}
    ORDER BY day DESC, order_id
    LIMIT 1000`,
  orderLines: `SELECT OrderId, SubChannel, CAST(OrderDate AS STRING) AS OrderDate, masterskucode, SubCategory, ItemQty, SellingPrice_Inc_GST, payment_type,
      Order_Status, Clickpost_Status, Unicommerce_Status, RefundStatus, CAST(Dispatch_Date AS STRING) AS Dispatch_Date,
      CAST(Delivered_Date AS STRING) AS Delivered_Date, CAST(Cancelled_At AS STRING) AS Cancelled_At, City, Pincode
    FROM ${T.fact}
    WHERE OrderDate BETWEEN @from AND @to AND Channel = 'Shopify'
      AND (OrderId IN UNNEST(@ids) OR EXISTS (SELECT 1 FROM UNNEST(@bases) AS b WHERE STARTS_WITH(OrderId, CONCAT(b, '_EX'))))
    LIMIT 400`,
  // every pull of the candidates' AWBs (forward + reverse): the latest pull = status, the others = the scan remarks
  // (failed-pickup reasons when the reason columns are empty). order_id is the cluster key → a few MB per day.
  shipTrack: `SELECT awb, order_id, courier_partner, clickpost_unified_status AS st, created_at, pickup_date, delivery_date, rto_mark_date,
      out_for_pickup_1st_attempt, out_for_pickup_2nd_attempt, out_for_pickup_3rd_attempt, out_for_pickup_attempts,
      reason_for_first_failed_pickup, remark_of_first_failed_pickup, time_stamp_of_first_failed_pickup,
      reason_for_last_failed_pickup, remark_of_last_pickup, time_stamp_of_last_failed_pickup,
      out_for_delivery_attempts, out_for_delivery_1st_attempt, out_for_delivery_2nd_attempt, out_for_delivery_3rd_attempt,
      reason_for_last_failed_delivery, remark_of_last_failed_delivery, expected_date_of_delivery_max, latest_remark, latest_timestamp,
      current_location, drop_phone AS ph, drop_city AS city, drop_pincode AS pin, product_sku_code, payment_mode,
      IF(rvp_reason IS NOT NULL AND rvp_reason NOT IN ('', 'None', 'nan'), 'Reverse', 'Forward') AS shipment_type,
      CAST(data_date AS STRING) AS data_date, CAST(partition_date AS STRING) AS day
    FROM ${T.rawShip}
    WHERE partition_date IN UNNEST(@days) AND order_id IN UNNEST(@ids) AND awb IN UNNEST(@awbs)
    LIMIT 3000`,
  tickets: `SELECT Ticket_ID AS id, Status AS status, Created_Time AS created, Source AS source, Disposition AS disposition, Sub_Category AS topic,
      Is_Escalated AS escalated, Escalation_Status AS esc_status, REPLACE(IFNULL(Order_ID, ''), '#', '') AS oid,
      RIGHT(REGEXP_REPLACE(COALESCE(Customer_Phone, Mobile_Phone, ''), r'\\D', ''), 10) AS p, UPPER(TRIM(IFNULL(AWB_Tracking_Number, ''))) AS awb
    FROM ${T.fd}
    WHERE Created_Time >= @fromS
      AND (EXISTS (SELECT 1 FROM UNNEST(@oids) AS o WHERE STRPOS(IFNULL(Order_ID, ''), o) > 0)
        OR RIGHT(REGEXP_REPLACE(COALESCE(Customer_Phone, Mobile_Phone, ''), r'\\D', ''), 10) IN UNNEST(@phones)
        OR UPPER(TRIM(IFNULL(AWB_Tracking_Number, ''))) IN UNNEST(@awbs))
    LIMIT 300`,
};
// the name reads (the "Shopify candidate read"): cached 1 h per (query, parameters)
export const CACHED = new Set(['retByName', 'shipByName', 'profileByName', 'fulfilByName', 'ordersByCustomer']);
export const BUDGET = 1024 ** 3;           // bytes per search
export const MIN_BILL = 10 * 1024 ** 2;    // BigQuery bills at least 10 MB per query
export const CACHE_MS = 60 * 60 * 1000;
export const JOB_TIMEOUT_MS = 12000;
const cache = new Map();                   // key → { at, rows }
export function _resetEscalationCache() { cache.clear(); }
export const cacheKey = (name, params) => `${name}|${JSON.stringify(params, Object.keys(params).sort())}`;
export function cacheGet(name, params, now = Date.now()) {
  if (!CACHED.has(name)) return null;
  const hit = cache.get(cacheKey(name, params));
  if (hit && now - hit.at < CACHE_MS) return hit.rows;
  return null;
}
export function cachePut(name, params, rows, now = Date.now()) {
  if (!CACHED.has(name)) return;
  if (cache.size > 300) { const oldest = [...cache].sort((a, b) => a[1].at - b[1].at).slice(0, 100); for (const [k] of oldest) cache.delete(k); }
  cache.set(cacheKey(name, params), { at: now, rows });
}

const DATE_KEYS = new Set(['from', 'to']);
const INT_KEYS = new Set(['need']);
// Live runner for one search: bq(name, params) → rows ([] when skipped for budget). stats: bytes, queries, cached, skipped[].
export function liveRunners({ getBQ, budget = BUDGET }) {
  const stats = { bytes: 0, queries: 0, cached: 0, skipped: [] };
  const prep = params => {
    const types = {};
    const out = { ...params };
    for (const [k, v] of Object.entries(params)) {
      if (k === 'days') { out.days = (v || []).map(d => BigQuery.date(d)); types.days = ['DATE']; continue; }
      if (Array.isArray(v) && !v.length) types[k] = ['STRING'];
      else if (DATE_KEYS.has(k)) types[k] = 'DATE';
      else if (INT_KEYS.has(k)) types[k] = 'INT64';
    }
    return { params: typedParams(out, types), types };
  };
  return {
    stats,
    bq: async (name, params) => {
      const query = SQL[name];
      if (!query) throw new Error(`unknown escalation query ${name}`);
      const hit = cacheGet(name, params);
      if (hit) { stats.cached++; return hit; }
      const left = budget - stats.bytes;
      const p = prep(params);
      const base = { query, params: p.params, ...(Object.keys(p.types).length ? { types: p.types } : {}) };
      const [dry] = await getBQ().createQueryJob({ ...base, dryRun: true });
      const est = Math.max(MIN_BILL, Number(dry?.metadata?.statistics?.totalBytesProcessed || 0));
      if (est > left) { stats.skipped.push(name); return []; }
      const [job] = await getBQ().createQueryJob({ ...base, maximumBytesBilled: String(Math.max(MIN_BILL, Math.floor(left))), jobTimeoutMs: JOB_TIMEOUT_MS, useQueryCache: true });
      const [rows, , res] = await job.getQueryResults({ autoPaginate: false, maxResults: 3000 });   // ≥ every LIMIT above
      stats.bytes += Math.max(MIN_BILL, Number(res?.totalBytesProcessed || 0)); stats.queries++;
      const out = (rows || []).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v && typeof v === 'object' && 'value' in v ? v.value : v])));
      cachePut(name, params, out);
      return out;
    },
  };
}
