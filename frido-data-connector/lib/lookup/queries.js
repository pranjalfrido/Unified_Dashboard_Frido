import { typedParams } from '../bigquery.js';

// Record-level lookups: ONE fixed, parameterised query per lookup step (no free-form SQL, no string building with the id).
// Docs: C:\temp\NAVAI_LOOKUPS.md / knowledge/ENDPOINT_MAP.md Group 6.
// Cost (24 Dec 2026, second round): order and AWB lookups read under 100 MB each. Every table they touch is read by a DATE
// WINDOW on its partition column; the window comes from the id itself (lib/lookup/anchors.js: order numbers and most AWBs
// are issued in sequence) or a short default, widened only when nothing is found (lib/lookup/index.js LADDER).
//   orders     production.fact_all_platform_sales_report  (Sales; partitioned by OrderDate) — payment / refund status too
//   shipments  Frido_BigQuery.Frido_Clickpost_partitioned_by_created — the raw ClickPost feed the Logistics report
//              (production.Clickpost_Shipment_Tracking_Report, 4 GB, unpartitioned) is built from; partitioned by AWB
//              creation day, one row per AWB per daily snapshot → we take the latest snapshot. Checked 24 Dec on 10,440
//              shipments: status, delivery date, attempts, weight identical; EDD identical where both set; forward / reverse
//              = rvp_reason set (identical to the report's shipment_type). Zone is not in the feed (the report derives
//              zone_by_frido) → the courier-bill zone from Supabase when billed.
//              Two steps: keys (awb + day, reading only the id columns over the window), then the detail of ONE day.
//   returns    Frido_BigQuery.Frido_Clickpost_Returns_partitioned_by_created (returns feed; partitioned by return creation day)
//   tickets    production.cs_dashboard_unified  (Customer → Support; partitioned by event_date, clustered record_type)
//   GRN / PO   production.unicommerce_grn_refined (Inventory → Inward)
//   freight / zone  public.logistics_invoices_b2c (Supabase) · CN  public.cn_lost_damage (Supabase)
// Only the columns an answer shows are read (never addresses or names; phone / email only for the ticket join, never shown
// unmasked: lib/lookup/mask.js). Every query has a LIMIT and a bytes cap.
const T = {
  fact: '`frido-429506.production.fact_all_platform_sales_report`',
  ship: '`frido-429506.production.Clickpost_Shipment_Tracking_Report`',
  rawShip: '`frido-429506.Frido_BigQuery.Frido_Clickpost_partitioned_by_created`',
  rawRet: '`frido-429506.Frido_BigQuery.Frido_Clickpost_Returns_partitioned_by_created`',
  shop: '`frido-429506.production.fact_shopify_myfrido_mobility_all_orders`',
  cs: '`frido-429506.production.cs_dashboard_unified`',
  grn: '`frido-429506.production.unicommerce_grn_refined`',
  fulfil: '`frido-429506.production.fact_fulfillment`',
  uc: '`frido-429506.production.Unicommerce_Sale_Orders_Report`',
  fba: '`frido-429506.Frido_BigQuery.Frido_AmazonSeller_FBAAmazonFulfilledShipmentsReport`',
  myntra: '`frido-429506.production.fact_myntra_orders_report`',
  amzFlat: '`frido-429506.production.AmazonSeller_FlatFileReturnsReport`',
  amzFba: '`frido-429506.production.AmazonSeller_FBAReturnsReport`',
};
const DAYS = 800;   // customer history searched
// id series key, same as scripts/build-lookup-anchors.mjs (prefix 3)
const KEY = col => `CONCAT(REGEXP_EXTRACT(${col}, r'^#?([A-Z]*)'), '|', CAST(LENGTH(REGEXP_EXTRACT(${col}, r'^#?[A-Z]*(\\d+)')) AS STRING), '|',
  SUBSTR(REGEXP_EXTRACT(${col}, r'^#?[A-Z]*(\\d+)'), 1, 3), '|', IFNULL(REGEXP_EXTRACT(${col}, r'^#?[A-Z]*\\d+([A-Z]*)$'), ''))`;
const DIG = col => `REGEXP_EXTRACT(${col}, r'^#?[A-Z]*(\\d+)')`;

export const SQL = {
  orderLines: `SELECT OrderId, Channel, SubChannel, CAST(OrderDate AS STRING) AS OrderDate, masterskucode, SubCategory, ItemQty, SellingPrice_Inc_GST,
      payment_type, Order_Status, Clickpost_Status, Unicommerce_Status, FulfilmentStatus, FinancialStatus, RefundStatus, Customer_Return_Reason,
      Customer_Sub_Reason, Dispatch_Date, Delivered_Date, CAST(Cancelled_At AS STRING) AS Cancelled_At, City, State, Pincode, CAST(CustomerId AS STRING) AS CustomerId
    FROM ${T.fact}
    WHERE OrderDate BETWEEN @from AND @to
      AND (OrderId IN UNNEST(@ids) OR (@base != '' AND STARTS_WITH(OrderId, CONCAT(@base, '_EX'))))
    LIMIT 200`,
  // a wide window first finds the order's day(s) reading two columns (90 days ≈ 29 MB, not 254 MB for the full row)
  orderDays: `SELECT DISTINCT CAST(OrderDate AS STRING) AS d
    FROM ${T.fact}
    WHERE OrderDate BETWEEN @from AND @to
      AND (OrderId IN UNNEST(@ids) OR (@base != '' AND STARTS_WITH(OrderId, CONCAT(@base, '_EX'))))
    ORDER BY d LIMIT 5`,
  shipKeysByOrder: `SELECT DISTINCT awb, order_id, CAST(partition_date AS STRING) AS day
    FROM ${T.rawShip}
    WHERE partition_date BETWEEN @from AND @to AND order_id IN UNNEST(@ids)
    LIMIT 20`,
  // by AWB, keys read only awb (selecting order_id too nearly doubles it: 14 days 23 → 40 MB)
  shipKeysByAwb: `SELECT DISTINCT awb, CAST(partition_date AS STRING) AS day
    FROM ${T.rawShip}
    WHERE partition_date BETWEEN @from AND @to AND awb IN UNNEST(@awbs)
    LIMIT 20`,
  // an AWB older than the default window: one all-time probe of the report table on two columns (~204 MB), cheaper than
  // 90 days of the raw feed (~238 MB) or 400 days (~1 GB); then the detail comes from the raw feed for that day
  awbDay: `SELECT awb, order_id, CAST(DATE(created_at) AS STRING) AS day
    FROM ${T.ship}
    WHERE awb IN UNNEST(@awbs)
    LIMIT 20`,
  // 23 Dec 2026 (canary 00154: a Bluedart AWB from 18 Dec answered "No record found"): before "not found", every table that
  // stores a tracking number is searched with NO date window, in one query reading only the id columns and one date column
  // per table (awbWhere). The hit's own table is then read for that one AWB (awbDetail*; the raw ClickPost feed by partition).
  // Ids are compared upper-cased and trimmed; the variants come from lib/lookup/index.js awbVariants.
  // stage 1 (~330 MB billed): ClickPost report (all dates) + fulfilment (every aggregator) + ClickPost returns + Unicommerce + Myntra + Shopify
  awbWhere: `SELECT src, id, day FROM (
      SELECT 'clickpost' AS src, awb AS id, SUBSTR(created_at, 1, 10) AS day FROM ${T.ship} WHERE UPPER(TRIM(awb)) IN UNNEST(@awbs) OR UPPER(TRIM(rto_awb)) IN UNNEST(@awbs)
      UNION ALL SELECT 'fulfillment', awb, CAST(DATE(fulfillment_creation_date) AS STRING) FROM ${T.fulfil} WHERE UPPER(TRIM(awb)) IN UNNEST(@awbs) OR UPPER(TRIM(rto_awb)) IN UNNEST(@awbs)
      UNION ALL SELECT 'clickpost_returns', awb, CAST(partition_date AS STRING) FROM ${T.rawRet} WHERE UPPER(TRIM(awb)) IN UNNEST(@awbs) OR UPPER(TRIM(forward_awb)) IN UNNEST(@awbs)
      UNION ALL SELECT 'unicommerce', TrackingNumber, CAST(DATE(OrderDate) AS STRING) FROM ${T.uc} WHERE UPPER(TRIM(TrackingNumber)) IN UNNEST(@awbs)
      UNION ALL SELECT 'myntra', order_tracking_number, CAST(created_on AS STRING) FROM ${T.myntra} WHERE UPPER(TRIM(order_tracking_number)) IN UNNEST(@awbs)
      UNION ALL SELECT 'shopify', waybill, CAST(order_date_ist AS STRING) FROM ${T.shop} WHERE UPPER(TRIM(waybill)) IN UNNEST(@awbs)
    ) LIMIT 50`,
  // stage 2, only when stage 1 found nothing (~900 MB): every partition of the raw ClickPost feed (AWB + RTO AWB) + Amazon FBA
  awbWhereDeep: `SELECT src, id, day FROM (
      SELECT 'clickpost' AS src, awb AS id, CAST(partition_date AS STRING) AS day FROM ${T.rawShip} WHERE UPPER(TRIM(awb)) IN UNNEST(@awbs) OR UPPER(TRIM(rto_awb)) IN UNNEST(@awbs)
      UNION ALL SELECT 'amazon_fba', tracking_number, SUBSTR(shipment_date, 1, 10) FROM ${T.fba} WHERE UPPER(TRIM(tracking_number)) IN UNNEST(@awbs)
    ) LIMIT 50`,
  // the raw ClickPost keys of one AWB around a known day (also finds it when stored with spaces / lower case)
  shipKeysNear: `SELECT DISTINCT awb, order_id, CAST(partition_date AS STRING) AS day
    FROM ${T.rawShip}
    WHERE partition_date BETWEEN @from AND @to AND (UPPER(TRIM(awb)) IN UNNEST(@awbs) OR UPPER(TRIM(rto_awb)) IN UNNEST(@awbs))
    LIMIT 20`,
  // detail of an AWB found only outside ClickPost (one AWB; read only when awbWhere found it there)
  awbDetailFulfil: `SELECT awb, rto_awb, order_id, sales_channel AS channel, courier_partner AS courier, unified_status AS status, CAST(DATE(fulfillment_creation_date) AS STRING) AS created,
      CAST(DATE(pickup_date) AS STRING) AS picked, CAST(actual_delivery_date AS STRING) AS delivered, CAST(DATE(rto_mark_date) AS STRING) AS rto_marked
    FROM ${T.fulfil} WHERE UPPER(TRIM(awb)) IN UNNEST(@awbs) OR UPPER(TRIM(rto_awb)) IN UNNEST(@awbs)
    ORDER BY updated_at DESC LIMIT 1`,
  awbDetailUc: `SELECT TrackingNumber AS awb, DisplayOrderCode AS order_id, ChannelName AS channel, ShippingCourier AS courier, COALESCE(ShippingTrackingStatus, ShippingPackageStatusCode, SaleOrderItemStatus) AS status,
      CAST(DATE(OrderDate) AS STRING) AS created, CAST(DATE(DispatchDate_dtm) AS STRING) AS picked, CAST(DATE(DeliveryTime_dtm) AS STRING) AS delivered, CAST(DATE(ReturnDate_dtm) AS STRING) AS rto_marked
    FROM ${T.uc} WHERE UPPER(TRIM(TrackingNumber)) IN UNNEST(@awbs) LIMIT 1`,
  awbDetailMyntra: `SELECT order_tracking_number AS awb, order_release_id AS order_id, 'Myntra' AS channel, courier_code AS courier, order_status AS status, CAST(created_on AS STRING) AS created,
      CAST(shipped_on AS STRING) AS picked, CAST(delivered_on AS STRING) AS delivered, CAST(rto_creation_date AS STRING) AS rto_marked
    FROM ${T.myntra} WHERE UPPER(TRIM(order_tracking_number)) IN UNNEST(@awbs) LIMIT 1`,
  awbDetailShop: `SELECT waybill AS awb, order_name AS order_id, 'Shopify' AS channel, CAST(NULL AS STRING) AS courier, fulfillment_shipment_status AS status, CAST(order_date_ist AS STRING) AS created,
      CAST(NULL AS STRING) AS picked, CAST(NULL AS STRING) AS delivered, CAST(NULL AS STRING) AS rto_marked
    FROM ${T.shop} WHERE UPPER(TRIM(waybill)) IN UNNEST(@awbs) LIMIT 1`,
  awbDetailFba: `SELECT tracking_number AS awb, amazon_order_id AS order_id, 'Amazon (FBA)' AS channel, carrier AS courier, 'Shipped by Amazon (FBA)' AS status, SUBSTR(purchase_date, 1, 10) AS created,
      SUBSTR(shipment_date, 1, 10) AS picked, CAST(NULL AS STRING) AS delivered, CAST(NULL AS STRING) AS rto_marked
    FROM ${T.fba} WHERE UPPER(TRIM(tracking_number)) IN UNNEST(@awbs) LIMIT 1`,
  shipDetail: `SELECT awb, order_id, courier_partner, clickpost_unified_status, created_at, pickup_date, delivery_date, rto_mark_date, rto_awb,
      out_for_delivery_attempts, out_for_delivery_1st_attempt, out_for_delivery_2nd_attempt, out_for_delivery_3rd_attempt,
      out_for_delivery_4th_attempt, out_for_delivery_5th_attempt, reason_for_last_failed_delivery, time_stamp_of_last_failed_delivery,
      remark_of_last_failed_delivery, expected_delivery_date_by_courier_partner, expected_date_of_delivery_max, destination_hub_in_scan_time,
      shipment_weight, payment_mode, cod_value, invoice_number, from_warehouse, drop_city, drop_pincode, drop_state, latest_remark,
      latest_timestamp, current_location, order_date, drop_phone, drop_email, CAST(data_date AS STRING) AS data_date,
      IF(rvp_reason IS NOT NULL AND rvp_reason NOT IN ('', 'None', 'nan'), 'Reverse', 'Forward') AS shipment_type
    FROM ${T.rawShip}
    WHERE partition_date = @day AND order_id IN UNNEST(@ids) AND awb IN UNNEST(@awbs)   -- order_id = the cluster key: an old partition 47 → 12 MB
    QUALIFY ROW_NUMBER() OVER (PARTITION BY awb ORDER BY data_date DESC, latest_timestamp DESC, ingested_at DESC) = 1
    LIMIT 20`,
  shipDetailByAwb: `SELECT awb, order_id, courier_partner, clickpost_unified_status, created_at, pickup_date, delivery_date, rto_mark_date, rto_awb,
      out_for_delivery_attempts, out_for_delivery_1st_attempt, out_for_delivery_2nd_attempt, out_for_delivery_3rd_attempt,
      out_for_delivery_4th_attempt, out_for_delivery_5th_attempt, reason_for_last_failed_delivery, time_stamp_of_last_failed_delivery,
      remark_of_last_failed_delivery, expected_delivery_date_by_courier_partner, expected_date_of_delivery_max, destination_hub_in_scan_time,
      shipment_weight, payment_mode, cod_value, invoice_number, from_warehouse, drop_city, drop_pincode, drop_state, latest_remark,
      latest_timestamp, current_location, order_date, drop_phone, drop_email, CAST(data_date AS STRING) AS data_date,
      IF(rvp_reason IS NOT NULL AND rvp_reason NOT IN ('', 'None', 'nan'), 'Reverse', 'Forward') AS shipment_type
    FROM ${T.rawShip}
    WHERE partition_date = @day AND awb IN UNNEST(@awbs)
    QUALIFY ROW_NUMBER() OVER (PARTITION BY awb ORDER BY data_date DESC, latest_timestamp DESC, ingested_at DESC) = 1
    LIMIT 20`,
  shipments: `SELECT awb, order_id, reference_number, courier_partner, clickpost_unified_status, created_at, pickup_date, delivery_date, rto_mark_date, rto_awb,
      out_for_delivery_attempts, out_for_delivery_1st_attempt, out_for_delivery_2nd_attempt, out_for_delivery_3rd_attempt,
      reason_for_last_failed_delivery, time_stamp_of_last_failed_delivery, expected_delivery_date_by_courier_partner, expected_date_of_delivery_max,
      zone_by_frido, zone, shipment_weight, payment_mode, cod_value, invoice_number, invoice_date, invoice_value, from_warehouse, channel_name,
      drop_city, drop_pincode, drop_state, latest_timestamp, latest_remark, shipment_type, product_sku_code, items_quantity, drop_phone, drop_email
    FROM ${T.ship}
    WHERE awb IN UNNEST(@ids) OR order_id IN UNNEST(@ids) OR reference_number IN UNNEST(@ids) OR invoice_number IN UNNEST(@ids)
    LIMIT 20`,
  returns: `SELECT awb, forward_order_id, forward_awb, courier_partner, created_at, pickup_date, return_status, clickpost_unified_status,
      return_reason, sub_reason, customer_comment, return_sku, return_quantity, request_created_on, approved_on, shipment_picked_up_on, closed_on,
      rejection_reason, refund_status, refundable_amount, refunded_amount, refund_method, refund_initiated_on, refund_processed_on, exchange_order_id,
      latest_timestamp
    FROM ${T.rawRet}
    WHERE partition_date BETWEEN @from AND @to
      AND (forward_order_id IN UNNEST(@ids) OR forward_awb IN UNNEST(@awbs) OR awb IN UNNEST(@awbs))
    QUALIFY ROW_NUMBER() OVER (PARTITION BY awb ORDER BY data_date DESC, latest_timestamp DESC, ingested_at DESC) = 1
    LIMIT 20`,
  // every pull of one AWB (the raw feed keeps a row per AWB per pull, several a day): the scan history of the journey view and
  // each failed attempt's own remark. One partition (the AWB creation day), ~15 MB.
  shipHistory: `SELECT CAST(data_date AS STRING) AS data_date, clickpost_unified_status AS status, latest_timestamp AS scan_at, latest_remark AS remark, current_location AS loc
    FROM ${T.rawShip}
    WHERE partition_date = @day AND awb IN UNNEST(@awbs)
    ORDER BY scan_at
    LIMIT 400`,
  // new vs repeat customer on the order card: the customer's D2C orders over 400 days (~140 MB; only with Customer access)
  customerOrderCount: `SELECT COUNT(DISTINCT OrderId) AS n, CAST(MIN(OrderDate) AS STRING) AS first
    FROM ${T.fact}
    WHERE OrderDate BETWEEN @from AND @to AND Channel = 'Shopify' AND CAST(CustomerId AS STRING) = @cid AND NOT REGEXP_CONTAINS(OrderId, r'_EX')
    LIMIT 1`,
  // Amazon returns (reason, status, refund; FBA: Amazon's grading + customer comment). Both reports are small (~7 MB), unpartitioned.
  amazonReturns: `SELECT src, order_id, requested, reason, status, resolution, refunded, disposition, comment FROM (
      SELECT 'flat' AS src, Order_ID AS order_id, CAST(Return_request_date AS STRING) AS requested, CAST(Return_Reason AS STRING) AS reason,
        CAST(Return_request_status AS STRING) AS status, CAST(Resolution AS STRING) AS resolution, CAST(Refunded_Amount AS STRING) AS refunded,
        CAST(NULL AS STRING) AS disposition, CAST(NULL AS STRING) AS comment
      FROM ${T.amzFlat} WHERE Order_ID IN UNNEST(@ids)
      UNION ALL
      SELECT 'fba', order_id, CAST(return_date AS STRING), reason, status, CAST(NULL AS STRING), CAST(NULL AS STRING), detailed_disposition, customer_comments
      FROM ${T.amzFba} WHERE order_id IN UNNEST(@ids)
    ) ORDER BY requested DESC LIMIT 20`,
  ticket: `SELECT ticket_id, source, channel, group_name, status, ticket_type, disposition, sub_category, sub_category_2, CAST(event_ts AS STRING) AS created,
      CAST(resolved_ts AS STRING) AS resolved, is_resolved, is_escalation, sla_status, ttr_hours, customer_key
    FROM ${T.cs}
    WHERE record_type = 'ticket' AND ticket_id = @id AND event_date >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL ${DAYS} DAY)
    ORDER BY event_ts DESC
    LIMIT 3`,
  ticketsByCustomer: `SELECT ticket_id, source, status, ticket_type, disposition, sub_category, CAST(event_ts AS STRING) AS created, is_resolved
    FROM ${T.cs}
    WHERE record_type = 'ticket' AND customer_key IN UNNEST(@keys) AND event_date BETWEEN @from AND @to
    ORDER BY event_ts DESC
    LIMIT 10`,
  customerIds: `SELECT DISTINCT customer_id
    FROM ${T.shop}
    WHERE customer_id IS NOT NULL AND ((@phone != '' AND ENDS_WITH(phone, @phone)) OR (@email != '' AND LOWER(customer_email) = @email))
    LIMIT 5`,
  customerOrders: `SELECT OrderId, CAST(MIN(OrderDate) AS STRING) AS OrderDate, ANY_VALUE(Channel) AS Channel, ANY_VALUE(Order_Status) AS Order_Status,
      SUM(SellingPrice_Inc_GST) AS value, SUM(ItemQty) AS units, ANY_VALUE(City) AS City
    FROM ${T.fact}
    WHERE OrderDate >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL ${DAYS} DAY) AND Channel = 'Shopify'
      AND CAST(CustomerId AS STRING) IN UNNEST(@cids) AND NOT REGEXP_CONTAINS(OrderId, r'_EX')
    GROUP BY OrderId
    ORDER BY OrderDate DESC
    LIMIT 200`,
  skuOrders: `SELECT OrderId, CAST(OrderDate AS STRING) AS OrderDate, Channel, ItemQty, SellingPrice_Inc_GST, Order_Status, City
    FROM ${T.fact}
    WHERE OrderDate >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 90 DAY) AND UPPER(masterskucode) = @sku
    ORDER BY OrderDate DESC
    LIMIT @n`,
  grn: `SELECT GRNCode, GRNDate, Facility, VendorName, POCode, PODate, GRNInvoiceNo, ItemSkuCode, ItemTypeName, QuantityReceived, QuantityRejected,
      ValuesofGoodsReceivedwithtaxes, RejectionReason, GrnitemStatus
    FROM ${T.grn}
    WHERE GRNCode = @id OR POCode = @id OR GRNInvoiceNo = @id
    LIMIT 300`,
  // when the orders table was last rebuilt (metadata only, no bytes billed) → "not synced yet" answers
  ordersRefreshed: `SELECT CAST(TIMESTAMP_MILLIS(last_modified_time) AS STRING) AS t FROM \`frido-429506.production.__TABLES__\` WHERE table_id = @table LIMIT 1`,
  // the days after knowledge/lookup-anchors.json was built (lib/lookup/anchors.js refreshTail; id columns only)
  anchorTailOrders: `SELECT ${KEY('id')} AS k, CAST(d AS STRING) AS d, APPROX_QUANTILES(${DIG('id')}, 50)[OFFSET(1)] AS lo, APPROX_QUANTILES(${DIG('id')}, 50)[OFFSET(49)] AS hi
    FROM (SELECT DISTINCT UPPER(OrderId) AS id, OrderDate AS d FROM ${T.fact}
          WHERE OrderDate >= @from AND REGEXP_CONTAINS(UPPER(OrderId), r'^#?[A-Z]*\\d{4,}[A-Z]*$'))
    GROUP BY 1, 2 HAVING COUNT(*) >= 2
    LIMIT 20000`,
  anchorTailAwbs: `SELECT ${KEY('id')} AS k, CAST(d AS STRING) AS d, APPROX_QUANTILES(${DIG('id')}, 50)[OFFSET(1)] AS lo, APPROX_QUANTILES(${DIG('id')}, 50)[OFFSET(49)] AS hi
    FROM (SELECT DISTINCT UPPER(awb) AS id, partition_date AS d FROM ${T.rawShip}
          WHERE partition_date >= @from AND REGEXP_CONTAINS(UPPER(awb), r'^[A-Z]*\\d{6,}[A-Z]*$'))
    GROUP BY 1, 2 HAVING COUNT(*) >= 2
    LIMIT 20000`,
};
// Supabase (pg, $1 params)
export const PG = {
  freight: 'SELECT courier_name, month_year, zone, charged_weight_courier, total_cost FROM public.logistics_invoices_b2c WHERE awb_number = $1 LIMIT 5',
  cnByAwb: 'SELECT awb, reason, month, expected_cn, cn_received_amt, cn_number FROM public.cn_lost_damage WHERE awb = $1 AND is_active LIMIT 5',
  zone: 'SELECT zone FROM public.logistics_invoices_b2c WHERE awb_number = $1 AND zone IS NOT NULL LIMIT 1',
  cnByNumber: 'SELECT awb, reason, month, expected_cn, cn_received_amt, cn_number FROM public.cn_lost_damage WHERE cn_number = $1 AND is_active LIMIT 20',
};
export const BYTES_CAP = String(2 * 1024 ** 3);   // per query; the widest (invoice no → ClickPost report) reads ~1.4 GB
export const JOB_TIMEOUT_MS = 8000;

// Live runners (server.js), one set per request. bq(name, params) → rows; pg(name, params) → rows. Only names from SQL / PG
// run. stats.bytes adds up the bytes BigQuery processed for this lookup (logged as mb; billing rounds each query up to 10 MB).
const DATE_PARAMS = new Set(['from', 'to', 'day']);
export function liveRunners({ getBQ, queryParams }) {
  const stats = { bytes: 0, queries: 0 };
  return {
    stats,
    bq: async (name, params) => {
      const query = SQL[name];
      if (!query) throw new Error(`unknown lookup query ${name}`);
      // empty arrays need a declared type; LIMIT @n is an INT64; window bounds are DATEs (so partitions prune)
      const types = Object.fromEntries(Object.entries(params)
        .filter(([k, v]) => (Array.isArray(v) && !v.length) || k === 'n' || DATE_PARAMS.has(k))
        .map(([k, v]) => [k, Array.isArray(v) ? ['STRING'] : k === 'n' ? 'INT64' : 'DATE']));
      const [job] = await getBQ().createQueryJob({ query, params: typedParams(params, types), ...(Object.keys(types).length ? { types } : {}), maximumBytesBilled: BYTES_CAP, jobTimeoutMs: JOB_TIMEOUT_MS, useQueryCache: true });
      const [rows, , res] = await job.getQueryResults({ autoPaginate: false, maxResults: 1000 });
      stats.bytes += Number(res?.totalBytesProcessed || 0); stats.queries++;
      return (rows || []).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v && typeof v === 'object' && 'value' in v ? v.value : v])));
    },
    pg: async (name, params) => {
      const sql = PG[name];
      if (!sql) throw new Error(`unknown lookup query ${name}`);
      return queryParams(sql, params);
    },
  };
}
