import { getBQ } from './_bq.js'

const TTL_MS = 5 * 60 * 1000
const CACHE_MAX = 12
const cache = new Map()

// unified_status mapping (kept identical to logistics.js so the two datasets agree).
const UNIFIED_STATUS_CASE = `
    CASE
      WHEN c.clickpost_unified_status = 'Delivered' THEN 'Delivered'
      WHEN c.clickpost_unified_status IN (
        'RTO-Delivered','RTO-OutForDelivery','RTO-InTransit','RTO-PickedUp',
        'RTO-OriginCityIn','RTO-DestinationCityIn','RTO-DestinationHubIn','RTO-DestinationHubOut'
      ) THEN 'RTO'
      WHEN c.clickpost_unified_status IN ('NoStatusExist') AND LOWER(c.latest_remark) LIKE '%rto%' THEN 'RTO'
      WHEN c.clickpost_unified_status IN ('PickupFailed','OutForPickup','PickupPending','OrderPlaced') THEN 'Pickup Pending'
      WHEN c.clickpost_unified_status IN (
        'InTransit','OutForDelivery','FailedDelivery','PickedUp',
        'OriginCityIn','OriginCityOut','DestinationHubIn','DestinationHubOut',
        'ShipmentDelayed','ShipmentHeld','ContactCustomerCare'
      ) THEN 'Intransit'
      WHEN c.clickpost_unified_status = 'Cancelled' THEN 'Cancelled'
      WHEN c.clickpost_unified_status IN ('Lost','Damaged') THEN 'Lost'
      WHEN c.clickpost_unified_status = 'Reshipped' THEN 'Reshipped'
      WHEN c.clickpost_unified_status = 'NotServiceable' THEN 'Non-Serviceable'
      ELSE 'Others'
    END`

export function OPS_FUNNEL_SQL(start, end) {
  return `
-- ── Order funnel: sourced purely from Clickpost (same as the KPI card) ───────
-- One row per unique order_id, latest forward AWB status, AWB created in range.
-- This matches the KPI card's universe exactly (DATE(created_at) filter).
WITH cp_base AS (
  SELECT
    TRIM(c.order_id)             AS order_id,
    c.awb,
    ${UNIFIED_STATUS_CASE}       AS unified_status,
    c.clickpost_unified_status   AS raw_status
  FROM \`frido-429506.production.Clickpost_Shipment_Tracking_Report\` c
  WHERE LOWER(TRIM(c.shipment_type)) = 'forward'
    AND DATE(c.created_at) BETWEEN '${start}' AND '${end}'
    AND c.order_id IS NOT NULL AND TRIM(c.order_id) != ''
  QUALIFY ROW_NUMBER() OVER (PARTITION BY c.awb ORDER BY c.created_at) = 1
),
-- One row per order: pick the latest-status AWB
cp_orders AS (
  SELECT order_id, unified_status, raw_status
  FROM cp_base
  QUALIFY ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY
    CASE unified_status
      WHEN 'Delivered' THEN 1 WHEN 'RTO' THEN 2 WHEN 'Intransit' THEN 3
      WHEN 'Pickup Pending' THEN 4 WHEN 'Cancelled' THEN 5 ELSE 6
    END
  ) = 1
),

-- ── Order funnel aggregate ────────────────────────────────────────────────────
order_funnel AS (
  SELECT
    COUNT(DISTINCT order_id)                               AS total_orders,
    COUNTIF(unified_status = 'Delivered')                  AS delivered,
    COUNTIF(unified_status = 'RTO')                        AS rto,
    COUNTIF(unified_status IN ('Intransit','Pickup Pending')) AS in_transit,
    COUNTIF(unified_status = 'Cancelled')                  AS cancelled,
    COUNTIF(unified_status IN ('Lost','Non-Serviceable','Reshipped','Others')) AS other
  FROM cp_orders
),

-- ── In-transit raw-status breakdown ──────────────────────────────────────────
intransit_breakdown AS (
  SELECT raw_status, COUNT(*) AS cnt
  FROM cp_orders
  WHERE unified_status IN ('Intransit','Pickup Pending')
  GROUP BY 1
  ORDER BY 2 DESC
),

-- ── Courier breakdown ─────────────────────────────────────────────────────────
cp_with_courier AS (
  SELECT
    TRIM(c.order_id)                                              AS order_id,
    COALESCE(NULLIF(TRIM(c.courier_partner), ''), 'Unknown')      AS courier,
    COALESCE(NULLIF(TRIM(c.payment_mode), ''), 'Unknown')         AS payment_mode,
    ${UNIFIED_STATUS_CASE}                                        AS unified_status,
    SAFE_CAST(c.out_for_delivery_attempts AS INT64)               AS ofd_attempts,
    SAFE.PARSE_TIMESTAMP('%Y-%m-%d %H:%M:%S', SUBSTR(c.pickup_date, 1, 19))   AS pickup_ts,
    SAFE.PARSE_TIMESTAMP('%Y-%m-%d %H:%M:%S', SUBSTR(c.delivery_date, 1, 19)) AS delivery_ts,
    SAFE.PARSE_DATE('%Y-%m-%d', SUBSTR(c.expected_delivery_date_by_courier_partner, 1, 10)) AS edd,
    DATE(c.delivery_date)                                         AS delivery_date_d
  FROM \`frido-429506.production.Clickpost_Shipment_Tracking_Report\` c
  WHERE LOWER(TRIM(c.shipment_type)) = 'forward'
    AND DATE(c.created_at) BETWEEN '${start}' AND '${end}'
    AND c.order_id IS NOT NULL AND TRIM(c.order_id) != ''
  QUALIFY ROW_NUMBER() OVER (PARTITION BY TRIM(c.order_id) ORDER BY
    CASE ${UNIFIED_STATUS_CASE}
      WHEN 'Delivered' THEN 1 WHEN 'RTO' THEN 2 WHEN 'Intransit' THEN 3
      WHEN 'Pickup Pending' THEN 4 WHEN 'Cancelled' THEN 5 ELSE 6
    END
  ) = 1
),
courier_breakdown AS (
  SELECT
    courier,
    COUNT(DISTINCT order_id)                                                    AS total,
    COUNTIF(unified_status = 'Delivered')                                       AS delivered,
    COUNTIF(unified_status = 'RTO')                                             AS rto,
    COUNTIF(ofd_attempts >= 2)                                                  AS ndr_count,
    COUNTIF(
      delivery_date_d IS NOT NULL AND edd IS NOT NULL AND delivery_date_d > edd
    )                                                                           AS edd_breach,
    ROUND(AVG(IF(
      pickup_ts IS NOT NULL AND delivery_ts IS NOT NULL
      AND TIMESTAMP_DIFF(delivery_ts, pickup_ts, MINUTE) BETWEEN 0 AND 28800,
      TIMESTAMP_DIFF(delivery_ts, pickup_ts, MINUTE) / 1440.0, NULL
    )), 1)                                                                      AS avg_transit_days
  FROM cp_with_courier
  GROUP BY 1
  ORDER BY 2 DESC
  LIMIT 15
),

-- ── COD vs Prepaid ───────────────────────────────────────────────────────────
cod_prepaid AS (
  SELECT
    CASE
      WHEN LOWER(payment_mode) LIKE '%cod%' OR LOWER(payment_mode) LIKE '%cash%' THEN 'COD'
      ELSE 'Prepaid'
    END AS payment_type,
    COUNT(DISTINCT order_id)                                                    AS total,
    COUNTIF(unified_status = 'Delivered')                                       AS delivered,
    COUNTIF(unified_status = 'RTO')                                             AS rto,
    COUNTIF(ofd_attempts >= 2)                                                  AS ndr_count,
    COUNTIF(
      delivery_date_d IS NOT NULL AND edd IS NOT NULL AND delivery_date_d > edd
    )                                                                           AS edd_breach,
    ROUND(AVG(IF(
      pickup_ts IS NOT NULL AND delivery_ts IS NOT NULL
      AND TIMESTAMP_DIFF(delivery_ts, pickup_ts, MINUTE) BETWEEN 0 AND 28800,
      TIMESTAMP_DIFF(delivery_ts, pickup_ts, MINUTE) / 1440.0, NULL
    )), 1)                                                                      AS avg_transit_days
  FROM cp_with_courier
  GROUP BY 1
),

-- ── 6. Returns (Clickpost_Returns_Exchange_Report, Return_Type = 'Return') ──
-- picked_up: statuses matching api/returns.js (Delivered/PickedUp/InTransit/OutForDelivery/ShipmentDelayed).
-- refund_status: PascalCase values (Processed / Initiated / Queued / Failed).
-- created_at is a string column; use SUBSTR for the date filter.
returns_funnel AS (
  SELECT
    COUNT(*)                                                                     AS requested,
    COUNTIF(clickpost_unified_status IN (
      'Delivered','PickedUp','InTransit','OutForDelivery','ShipmentDelayed'
    ))                                                                           AS picked_up,
    COUNTIF(refund_status = 'Processed')                                         AS refund_processed,
    COUNTIF(refund_status IN ('Initiated','Queued'))                             AS refund_initiated
  FROM \`frido-429506.production.Clickpost_Returns_Exchange_Report\`
  WHERE Return_Type = 'Return'
    AND SUBSTR(created_at, 1, 10) BETWEEN '${start}' AND '${end}'
),
return_reasons AS (
  SELECT
    COALESCE(NULLIF(TRIM(return_reason), ''), 'Unknown') AS reason,
    COUNT(*) AS cnt
  FROM \`frido-429506.production.Clickpost_Returns_Exchange_Report\`
  WHERE Return_Type = 'Return'
    AND SUBSTR(created_at, 1, 10) BETWEEN '${start}' AND '${end}'
  GROUP BY 1
  ORDER BY 2 DESC
  LIMIT 20
),

-- ── 7. Exchanges ─────────────────────────────────────────────────────────────
-- forward_order_id = the original order that was exchanged (100% populated).
-- The replacement order appears in fact_all_platform where Order_Status='Exchange'
-- and OrderId matches forward_order_id. We join to get the replacement's latest
-- forward AWB and check if it was delivered.
exchange_funnel AS (
  SELECT
    COUNT(*)  AS requested
  FROM \`frido-429506.production.Clickpost_Returns_Exchange_Report\`
  WHERE Return_Type = 'Exchange'
    AND SUBSTR(created_at, 1, 10) BETWEEN '${start}' AND '${end}'
),
exchange_replacement AS (
  SELECT
    COUNT(DISTINCT r.forward_order_id)                                              AS linked_requests,
    COUNT(DISTINCT IF(cp.clickpost_unified_status = 'Delivered',
      r.forward_order_id, NULL))                                                    AS replacement_delivered
  FROM \`frido-429506.production.Clickpost_Returns_Exchange_Report\` r
  JOIN \`frido-429506.production.fact_all_platform_sales_report\` f
    ON TRIM(f.OrderId) = TRIM(r.forward_order_id)
    AND f.Order_Status = 'Exchange'
  LEFT JOIN (
    SELECT TRIM(order_id) AS order_id, clickpost_unified_status
    FROM \`frido-429506.production.Clickpost_Shipment_Tracking_Report\`
    WHERE LOWER(TRIM(shipment_type)) = 'forward'
      AND order_id IS NOT NULL AND TRIM(order_id) != ''
    QUALIFY ROW_NUMBER() OVER (PARTITION BY TRIM(order_id) ORDER BY created_at DESC) = 1
  ) cp ON cp.order_id = TRIM(f.OrderId)
  WHERE r.Return_Type = 'Exchange'
    AND SUBSTR(r.created_at, 1, 10) BETWEEN '${start}' AND '${end}'
    AND r.forward_order_id IS NOT NULL AND TRIM(r.forward_order_id) != ''
),
exchange_reasons AS (
  SELECT
    COALESCE(NULLIF(TRIM(return_reason), ''), 'Unknown') AS reason,
    COUNT(*) AS cnt
  FROM \`frido-429506.production.Clickpost_Returns_Exchange_Report\`
  WHERE Return_Type = 'Exchange'
    AND SUBSTR(created_at, 1, 10) BETWEEN '${start}' AND '${end}'
  GROUP BY 1
  ORDER BY 2 DESC
  LIMIT 20
),
exchange_status AS (
  SELECT
    COALESCE(NULLIF(TRIM(clickpost_unified_status), ''), 'Unknown') AS status,
    COUNT(*) AS cnt
  FROM \`frido-429506.production.Clickpost_Returns_Exchange_Report\`
  WHERE Return_Type = 'Exchange'
    AND SUBSTR(created_at, 1, 10) BETWEEN '${start}' AND '${end}'
  GROUP BY 1
  ORDER BY 2 DESC
  LIMIT 15
),

-- ── 8. Customer Support (cs_dashboard_unified) ───────────────────────────────
-- frt_bh_seconds: first-response time in business-hours seconds (already BH).
-- resolution_time_hrs: already in hours (per CLAUDE.md gotcha).
-- Coverage = rows where frt_bh_seconds is populated and > 0.
-- "View all" categories returned up to 30 entries.
cs_kpis AS (
  SELECT
    COUNT(*)                                                              AS total_interactions,
    COUNTIF(frt_bh_seconds IS NOT NULL AND frt_bh_seconds > 0)           AS frt_coverage,
    ROUND(AVG(IF(frt_bh_seconds IS NOT NULL AND frt_bh_seconds > 0,
      frt_bh_seconds / 60.0, NULL)), 1)                                  AS avg_frt_min,
    ROUND(AVG(IF(resolution_time_hrs IS NOT NULL AND resolution_time_hrs > 0,
      resolution_time_hrs, NULL)), 1)                                     AS avg_resolution_hr,
    ROUND(AVG(IF(channel = 'Chat' AND frt_bh_seconds IS NOT NULL AND frt_bh_seconds > 0,
      frt_bh_seconds / 60.0, NULL)), 1)                                  AS avg_frt_chat_min,
    ROUND(AVG(IF(channel = 'Email' AND frt_bh_seconds IS NOT NULL AND frt_bh_seconds > 0,
      frt_bh_seconds / 60.0, NULL)), 1)                                  AS avg_frt_email_min,
    COUNTIF(channel = 'Chat')                                             AS n_chat,
    COUNTIF(channel = 'Email')                                            AS n_email,
    COUNTIF(LOWER(channel) LIKE '%inbound%' OR LOWER(channel) LIKE '%voice%') AS n_inbound
  FROM \`frido-429506.production.cs_dashboard_unified\`
  WHERE record_type = 'ticket'
    AND association_type = 'Child'
    AND is_interaction = TRUE
    AND event_date BETWEEN '${start}' AND '${end}'
),
cs_channels AS (
  SELECT
    COALESCE(NULLIF(TRIM(channel), ''), 'Unknown') AS channel,
    COUNT(*) AS cnt
  FROM \`frido-429506.production.cs_dashboard_unified\`
  WHERE record_type = 'ticket'
    AND association_type = 'Child'
    AND is_interaction = TRUE
    AND event_date BETWEEN '${start}' AND '${end}'
  GROUP BY 1
  ORDER BY 2 DESC
  LIMIT 10
),
cs_categories AS (
  SELECT
    COALESCE(NULLIF(TRIM(disposition), ''), '(blank)') AS category,
    COUNT(*) AS cnt
  FROM \`frido-429506.production.cs_dashboard_unified\`
  WHERE record_type = 'ticket'
    AND association_type = 'Child'
    AND is_interaction = TRUE
    AND event_date BETWEEN '${start}' AND '${end}'
  GROUP BY 1
  ORDER BY 2 DESC
  LIMIT 30
)

SELECT
  TO_JSON_STRING((SELECT AS STRUCT * FROM order_funnel))                               AS order_funnel,
  TO_JSON_STRING(ARRAY(SELECT AS STRUCT * FROM intransit_breakdown))                   AS intransit_breakdown,
  TO_JSON_STRING(ARRAY(SELECT AS STRUCT * FROM courier_breakdown))                     AS courier_breakdown,
  TO_JSON_STRING(ARRAY(SELECT AS STRUCT * FROM cod_prepaid))                           AS cod_prepaid,
  TO_JSON_STRING((SELECT AS STRUCT * FROM returns_funnel))                             AS returns_funnel,
  TO_JSON_STRING(ARRAY(SELECT AS STRUCT * FROM return_reasons))                        AS return_reasons,
  TO_JSON_STRING((SELECT AS STRUCT * FROM exchange_funnel))                            AS exchange_funnel,
  TO_JSON_STRING((SELECT AS STRUCT * FROM exchange_replacement))                       AS exchange_replacement,
  TO_JSON_STRING(ARRAY(SELECT AS STRUCT * FROM exchange_reasons))                      AS exchange_reasons,
  TO_JSON_STRING(ARRAY(SELECT AS STRUCT * FROM exchange_status))                       AS exchange_status,
  TO_JSON_STRING((SELECT AS STRUCT * FROM cs_kpis))                                   AS cs_kpis,
  TO_JSON_STRING(ARRAY(SELECT AS STRUCT * FROM cs_channels))                           AS cs_channels,
  TO_JSON_STRING(ARRAY(SELECT AS STRUCT * FROM cs_categories))                        AS cs_categories
`
}

export async function opsFunnelHandler(req, res) {
  const { start, end } = req.body
  if (!start || !end) return res.status(400).json({ error: 'Missing start or end' })

  const ck = `ops_funnel|${start}|${end}`
  const hit = cache.get(ck)
  if (hit && !req.body?.refresh && Date.now() - hit.at < TTL_MS) {
    res.setHeader('X-Cache', 'HIT')
    return res.json(hit.body)
  }

  try {
    const bq = getBQ()
    const [rows] = await bq.query({ query: OPS_FUNNEL_SQL(start, end), maximumBytesBilled: '10000000000' })
    if (!rows.length) {
      cache.set(ck, { at: Date.now(), body: {} })
      return res.json({})
    }
    const r = rows[0]
    const body = {
      orderFunnel:        JSON.parse(r.order_funnel),
      intransitBreakdown: JSON.parse(r.intransit_breakdown),
      courierBreakdown:   JSON.parse(r.courier_breakdown),
      codPrepaid:         JSON.parse(r.cod_prepaid),
      returnsFunnel:      JSON.parse(r.returns_funnel),
      returnReasons:      JSON.parse(r.return_reasons),
      exchangeFunnel:      JSON.parse(r.exchange_funnel),
      exchangeReplacement: JSON.parse(r.exchange_replacement),
      exchangeReasons:     JSON.parse(r.exchange_reasons),
      exchangeStatus:      JSON.parse(r.exchange_status),
      csKpis:             JSON.parse(r.cs_kpis),
      csChannels:         JSON.parse(r.cs_channels),
      csCategories:       JSON.parse(r.cs_categories),
    }
    cache.set(ck, { at: Date.now(), body })
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
    res.setHeader('X-Cache', 'MISS')
    return res.json(body)
  } catch (e) {
    console.error('[ops_funnel]', e.message)
    return res.status(500).json({ error: e.message })
  }
}
