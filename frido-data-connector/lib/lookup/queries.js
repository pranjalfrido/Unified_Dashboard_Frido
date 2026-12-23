// Record-level lookups: ONE fixed, parameterised query per lookup step (no free-form SQL, no string building with the id).
// The tables are the ones the dashboard pages read (docs: C:\temp\NAVAI_LOOKUPS.md / knowledge/ENDPOINT_MAP.md "Lookups"):
//   orders     production.fact_all_platform_sales_report      (Sales pages; partitioned by OrderDate → last 800 days only)
//   shipments  production.Clickpost_Shipment_Tracking_Report  (Logistics → Performance; one row per AWB, latest state)
//   returns    production.Clickpost_Returns_Exchange_Report   (Sales → Return Analysis / Returns)
//   refunds    production.fact_shopify_myfrido_mobility_all_orders (D2C order lines: refunds, payment, contact for the ticket join)
//   tickets    production.cs_dashboard_unified                (Customer → Support; partitioned by event_date, clustered record_type)
//   GRN / PO   production.unicommerce_grn_refined             (Inventory → Inward)
//   freight    public.logistics_invoices_b2c (Supabase)       (Logistics → Cost → B2C)
//   CN         public.cn_lost_damage (Supabase)               (Documents → Logistics credit notes)
// Only the columns an answer shows are read (never addresses or names; phone / email only where a join needs them, and they
// never leave this module unmasked: lib/lookup/mask.js). Every query has a LIMIT and a bytes cap.
const T = {
  fact: '`frido-429506.production.fact_all_platform_sales_report`',
  ship: '`frido-429506.production.Clickpost_Shipment_Tracking_Report`',
  ret: '`frido-429506.production.Clickpost_Returns_Exchange_Report`',
  shop: '`frido-429506.production.fact_shopify_myfrido_mobility_all_orders`',
  cs: '`frido-429506.production.cs_dashboard_unified`',
  grn: '`frido-429506.production.unicommerce_grn_refined`',
};
const DAYS = 800;   // order history searched (the fact table is partitioned by OrderDate)

export const SQL = {
  orderLines: `SELECT OrderId, Channel, SubChannel, CAST(OrderDate AS STRING) AS OrderDate, masterskucode, SubCategory, ItemQty, SellingPrice_Inc_GST,
      payment_type, Order_Status, Clickpost_Status, Unicommerce_Status, FulfilmentStatus, FinancialStatus, Customer_Return_Reason, Customer_Sub_Reason,
      Dispatch_Date, Delivered_Date, CAST(Cancelled_At AS STRING) AS Cancelled_At, City, State, Pincode, CAST(CustomerId AS STRING) AS CustomerId
    FROM ${T.fact}
    WHERE OrderDate >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL ${DAYS} DAY)
      AND (OrderId IN UNNEST(@ids) OR (@base != '' AND STARTS_WITH(OrderId, CONCAT(@base, '_EX'))))
    LIMIT 200`,
  shipments: `SELECT awb, order_id, reference_number, courier_partner, clickpost_unified_status, created_at, pickup_date, delivery_date, rto_mark_date, rto_awb,
      out_for_delivery_attempts, out_for_delivery_1st_attempt, out_for_delivery_2nd_attempt, out_for_delivery_3rd_attempt,
      reason_for_last_failed_delivery, time_stamp_of_last_failed_delivery, expected_delivery_date_by_courier_partner, expected_date_of_delivery_max,
      zone_by_frido, zone, shipment_weight, payment_mode, cod_value, invoice_number, invoice_date, invoice_value, from_warehouse, channel_name,
      drop_city, drop_pincode, drop_state, latest_timestamp, latest_remark, shipment_type, product_sku_code, items_quantity, drop_phone, drop_email
    FROM ${T.ship}
    WHERE awb IN UNNEST(@ids) OR order_id IN UNNEST(@ids) OR reference_number IN UNNEST(@ids) OR invoice_number IN UNNEST(@ids)
    LIMIT 20`,
  returns: `SELECT awb, forward_order_id, forward_awb, courier_partner, created_at, pickup_date, return_status, clickpost_unified_status, Return_Type,
      return_reason, sub_reason, return_sku, return_quantity, refund_status, refunded_amount, refund_method, refund_processed_on, exchange_order_id, latest_timestamp
    FROM ${T.ret}
    WHERE forward_order_id IN UNNEST(@ids) OR forward_awb IN UNNEST(@awbs) OR awb IN UNNEST(@awbs)
    LIMIT 20`,
  shopifyOrder: `SELECT order_name, CAST(order_date_ist AS STRING) AS order_date, financial_status, cancel_reason, payment_type, gateway,
      SUM(refunded_total_incl_tax) AS refunded, MAX(refunds_processed_at) AS refunds_processed_at, ANY_VALUE(refund_transaction_status) AS refund_status,
      ANY_VALUE(phone) AS phone, ANY_VALUE(customer_email) AS email, ANY_VALUE(waybill) AS waybill, ANY_VALUE(store_name) AS store_name
    FROM ${T.shop}
    WHERE order_name IN UNNEST(@ids)
    GROUP BY 1, 2, 3, 4, 5, 6
    LIMIT 5`,
  ticket: `SELECT ticket_id, source, channel, group_name, status, ticket_type, disposition, sub_category, sub_category_2, CAST(event_ts AS STRING) AS created,
      CAST(resolved_ts AS STRING) AS resolved, is_resolved, is_escalation, sla_status, ttr_hours, customer_key
    FROM ${T.cs}
    WHERE record_type = 'ticket' AND ticket_id = @id AND event_date >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL ${DAYS} DAY)
    ORDER BY event_ts DESC
    LIMIT 3`,
  ticketsByCustomer: `SELECT ticket_id, source, status, ticket_type, disposition, sub_category, CAST(event_ts AS STRING) AS created, is_resolved
    FROM ${T.cs}
    WHERE record_type = 'ticket' AND customer_key IN UNNEST(@keys) AND event_date >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL ${DAYS} DAY)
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
};
// Supabase (pg, $1 params)
export const PG = {
  freight: 'SELECT courier_name, month_year, zone, charged_weight_courier, total_cost FROM public.logistics_invoices_b2c WHERE awb_number = $1 LIMIT 5',
  cnByAwb: 'SELECT awb, reason, month, expected_cn, cn_received_amt, cn_number FROM public.cn_lost_damage WHERE awb = $1 AND is_active LIMIT 5',
  cnByNumber: 'SELECT awb, reason, month, expected_cn, cn_received_amt, cn_number FROM public.cn_lost_damage WHERE cn_number = $1 AND is_active LIMIT 20',
};
export const BYTES_CAP = String(8 * 1024 ** 3);   // per query; the widest (ClickPost by id) reads ~1 GB
export const JOB_TIMEOUT_MS = 8000;

// Live runners (server.js). bq(name, params) → rows; pg(name, params) → rows. Only names from SQL / PG run.
export function liveRunners({ getBQ, queryParams }) {
  return {
    bq: async (name, params) => {
      const query = SQL[name];
      if (!query) throw new Error(`unknown lookup query ${name}`);
      // empty arrays need a declared type; LIMIT @n is an INT64
      const types = Object.fromEntries(Object.entries(params).filter(([k, v]) => (Array.isArray(v) && !v.length) || k === 'n').map(([k, v]) => [k, Array.isArray(v) ? ['STRING'] : 'INT64']));
      const [rows] = await getBQ().query({ query, params, ...(Object.keys(types).length ? { types } : {}), maximumBytesBilled: BYTES_CAP, jobTimeoutMs: JOB_TIMEOUT_MS, useQueryCache: true });
      return rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v && typeof v === 'object' && 'value' in v ? v.value : v])));
    },
    pg: async (name, params) => {
      const sql = PG[name];
      if (!sql) throw new Error(`unknown lookup query ${name}`);
      return queryParams(sql, params);
    },
  };
}
