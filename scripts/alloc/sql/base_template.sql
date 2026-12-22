SELECT
  /* Base extract, one row per AWB. Status/slab/category rules copied from api/courier-allocation.js and api/logistics.js */
  c.awb, c.courier_partner, c.account_code,
  LOWER(TRIM(c.shipment_type)) AS shipment_type,
  CASE WHEN UPPER(TRIM(c.payment_mode)) = 'COD' THEN 'COD' ELSE 'Prepaid' END AS pay,
  TRIM(c.pickup_pincode) AS ppin, UPPER(TRIM(c.pickup_city)) AS pickup_city, c.pickup_state, c.pickup_name,
  TRIM(c.drop_pincode) AS pin, UPPER(TRIM(c.drop_city)) AS drop_city, UPPER(TRIM(c.drop_state)) AS drop_state,
  SAFE_CAST(REGEXP_REPLACE(TRIM(c.shipment_weight), r'[^0-9.]', '') AS FLOAT64) AS weight_g,
  c.clickpost_unified_status AS cp_status,
  CASE
    WHEN c.clickpost_unified_status = 'Delivered' THEN 'Delivered'
    WHEN c.clickpost_unified_status = 'NoStatusExist' AND LOWER(c.latest_remark) LIKE '%delivered%' THEN 'Delivered'
    WHEN c.clickpost_unified_status LIKE 'RTO%' THEN 'RTO'
    WHEN c.clickpost_unified_status = 'NoStatusExist' AND LOWER(c.latest_remark) LIKE '%rto%' THEN 'RTO'
    WHEN c.clickpost_unified_status = 'Lost' THEN 'Lost'
    WHEN c.clickpost_unified_status = 'Damaged' THEN 'Damaged'
    WHEN c.clickpost_unified_status = 'Cancelled' THEN 'Cancelled'
    ELSE 'Open' END AS st,
  SAFE.PARSE_TIMESTAMP('%Y-%m-%d %H:%M:%S', SUBSTR(c.created_at, 1, 19)) AS created_ts,
  SAFE.PARSE_TIMESTAMP('%Y-%m-%d %H:%M:%S', SUBSTR(c.pickup_date, 1, 19)) AS pickup_ts,
  SAFE.PARSE_TIMESTAMP('%Y-%m-%d %H:%M:%S', SUBSTR(c.out_for_delivery_1st_attempt, 1, 19)) AS ofd1_ts,
  SAFE.PARSE_TIMESTAMP('%Y-%m-%d %H:%M:%S', SUBSTR(c.delivery_date, 1, 19)) AS delivery_ts,
  SAFE.PARSE_DATE('%Y-%m-%d', SUBSTR(c.rto_mark_date, 1, 10)) AS rto_mark_date,
  SAFE.PARSE_DATE('%Y-%m-%d', SUBSTR(c.latest_timestamp, 1, 10)) AS latest_ts_date,
  SAFE.PARSE_DATE('%Y-%m-%d', SUBSTR(c.expected_delivery_date_by_courier_partner, 1, 10)) AS edd,
  SAFE.PARSE_DATE('%Y-%m-%d', SUBSTR(c.order_date, 1, 10)) AS order_date,
  SAFE_CAST(c.out_for_delivery_attempts AS INT64) AS ofd_attempts,
  SAFE_CAST(c.out_for_pickup_attempts AS INT64) AS ofp_attempts,
  c.reason_for_last_failed_delivery AS ndr_reason,
  SAFE_CAST(c.invoice_value AS FLOAT64) AS invoice_value,
  c.zone_by_frido, c.channel_name, c.Return_Type AS return_type, c.rvp_reason,
  LEFT(c.awb, 4) AS awb4,
  COALESCE(im.Category_Name, 'Others') AS category
FROM `frido-429506.production.Clickpost_Shipment_Tracking_Report` c
LEFT JOIN `frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping` skm
  ON TRIM(c.product_sku_code) = TRIM(skm.productid)
LEFT JOIN `frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master` im
  ON TRIM(skm.masterskucode) = TRIM(im.Product_Code)
WHERE SUBSTR(c.created_at, 1, 7) = '__MONTH__'
QUALIFY ROW_NUMBER() OVER (PARTITION BY c.awb ORDER BY c.created_at) = 1
