import express from 'express'
import cors from 'cors'
import { BigQuery } from '@google-cloud/bigquery'
import pkg from 'pg'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { config } from 'dotenv'
import * as XLSX from 'xlsx'
import { writeFileSync } from 'fs'
import { buildQuery as buildUnifiedQuery } from './api/_bq.js'
import bqHandler from './api/bq.js'
import inventoryHandler from './api/inventory.js'
import salesAllocationHandler from './api/sales-allocation.js'
import inwardHandler from './api/inward.js'
import logisticsCostHandler, { prewarm as prewarmLogisticsCost } from './api/logistics-cost.js'
import courierAllocationHandler from './api/courier-allocation.js'
import returnAnalysisHandler from './api/return-analysis.js'
import logisticsHandler from './api/logistics.js'
import customerHandler from './api/customer.js'
import customerSupportHandler from './api/customer-support.js'
import inventoryOosHandler from './api/inventory-oos.js'
import cogsContextHandler from './api/cogs-context.js'
import cogsMonthlyHandler from './api/cogs-monthly.js'
import packagingProductsHandler from './api/packaging-products.js'
import authAdminHandler from './api/auth-admin.js'
import pulseHandler from './api/pulse.js'
import presenceHandler from './api/presence.js'
import offlineCostsHandler from './api/offline-costs.js'

config()

const { Pool } = pkg
const __dirname = dirname(fileURLToPath(import.meta.url))

// Service-account key lookup, first match wins:
//   1. GCP_SA_KEY env var  — JSON in an env var (Render/Vercel style)
//   2. /etc/secrets/...    — Render secret-file mount
//   3. <repo>/sa_key.json  — local dev
//
// server.js sits at the REPO ROOT, so __dirname is already the repo — the old
// join(__dirname, "..") escaped one level too far and looked in the parent folder
// (…/mis/sa_key.json), which threw ENOENT on every BigQuery request. The parent path is
// kept as a fallback so an existing key placed outside the repo still works.
import { existsSync } from 'fs'

const KEY_CANDIDATES = [
  '/etc/secrets/sa_key.json',
  join(__dirname, 'sa_key.json'),
  join(__dirname, '..', 'sa_key.json'),
]
const KEY_PATH = KEY_CANDIDATES.find(existsSync) || null

// Fail loudly at startup rather than on the first request: an ENOENT surfacing as a red
// banner in the UI gives no hint that a key file is missing.
if (!KEY_PATH && !process.env.GCP_SA_KEY) {
  console.warn('[server] No BigQuery credentials found. Tried: ' + KEY_CANDIDATES.join(' | ') +
    ' — or set GCP_SA_KEY. BigQuery-backed tabs will fail until one exists.')
} else if (KEY_PATH) {
  console.log('[server] BigQuery key:', KEY_PATH)
}

// Prefer an inline JSON credential when present (that is how the hosted deploys inject
// it); otherwise use the key file found above. Passing keyFilename: null would make the
// client silently try application-default credentials and fail with an unrelated error.
const bqOpts = { projectId: 'frido-429506' }
if (process.env.GCP_SA_KEY) {
  try {
    bqOpts.credentials = JSON.parse(process.env.GCP_SA_KEY)
  } catch {
    console.warn('[server] GCP_SA_KEY is set but is not valid JSON — ignoring it.')
    if (KEY_PATH) bqOpts.keyFilename = KEY_PATH
  }
} else if (KEY_PATH) {
  bqOpts.keyFilename = KEY_PATH
}
const bq = new BigQuery(bqOpts)

const supabaseUrl = process.env.SUPABASE_URL
const parsedUrl = new URL(supabaseUrl)
const pool = new Pool({
  host: parsedUrl.hostname,
  port: parseInt(parsedUrl.port) || 5432,
  database: parsedUrl.pathname.slice(1),
  user: decodeURIComponent(parsedUrl.username),
  password: decodeURIComponent(parsedUrl.password),
  ssl: { rejectUnauthorized: false },
  max: 3,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
})
pool.on('error', (err) => console.error('[pool] idle client error:', err.message))

const app = express()
app.use(cors())
app.use(express.json({ limit: '10mb' }))
// Serves shared JS files under api/ (e.g. _resolvedAgg.js, _pnlAgg.js) that the frontend imports
// directly as modules — vercel dev does this automatically; plain Express needs it explicit.
app.use('/api', express.static(join(__dirname, 'api')))

// ── Create tables if not exist ────────────────────────────────
async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      order_id          TEXT,
      order_date        DATE,
      channel           TEXT,
      sub_channel       TEXT,
      channel_account   TEXT,
      country           TEXT,
      state             TEXT,
      city              TEXT,
      pincode           TEXT,
      product_id        TEXT,
      sku_code          TEXT,
      master_sku        TEXT,
      category          TEXT,
      sub_category      TEXT,
      item_qty          NUMERIC,
      revenue_inc_gst   NUMERIC,
      revenue_exc_gst   NUMERIC,
      tax               NUMERIC,
      gst_rate          TEXT,
      payment_mode      TEXT,
      customer_id       TEXT,
      voucher_code      TEXT,
      fulfilment_status TEXT,
      financial_status  TEXT,
      order_status      TEXT,
      is_rto            SMALLINT,
      is_cancelled      SMALLINT,
      is_cir_return     SMALLINT,
      is_exchange       SMALLINT,
      dispatch_date     TEXT,
      delivered_date    TEXT,
      synced_at         TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_orders_date    ON orders (order_date)`)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_orders_channel ON orders (channel)`)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sync_log (
      id          SERIAL PRIMARY KEY,
      sync_date   DATE,
      range_start DATE,
      range_end   DATE,
      rows_synced INT,
      rows_upserted INT,
      duration_s  NUMERIC,
      synced_at   TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  const { rows } = await pool.query(`SELECT COUNT(*) FROM orders`)
  console.log(`[db] Tables ready — orders has ${rows[0].count} rows`)
}

// ── BQ query builder ──────────────────────────────────────────
function buildQuery(s, e) {
  return `WITH
sku_mapping AS (SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\` WHERE TRIM(masterskucode) NOT IN ('', 'not found')),
price_amazon AS (SELECT DISTINCT TRIM(productid) AS productid, SAFE_CAST(TRIM(REGEXP_REPLACE(Selling_Price, r'[^\x20-\x7E]', '')) AS FLOAT64) AS selling_price FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\` WHERE TRIM(channelname) = 'Amazon'),
price_blinkit AS (SELECT DISTINCT TRIM(productid) AS productid, SAFE_CAST(TRIM(REGEXP_REPLACE(Selling_Price, r'[^\x20-\x7E]', '')) AS FLOAT64) AS selling_price FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\` WHERE TRIM(channelname) = 'Blinkit'),
price_zepto AS (SELECT DISTINCT TRIM(productid) AS productid, SAFE_CAST(TRIM(REGEXP_REPLACE(Selling_Price, r'[^\x20-\x7E]', '')) AS FLOAT64) AS selling_price FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\` WHERE TRIM(channelname) = 'Zepto'),
price_instamart AS (SELECT DISTINCT TRIM(productid) AS productid, SAFE_CAST(TRIM(REGEXP_REPLACE(Selling_Price, r'[^\x20-\x7E]', '')) AS FLOAT64) AS selling_price FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\` WHERE TRIM(channelname) = 'Instamart'),
item_master AS (SELECT DISTINCT TRIM(Product_Code) AS Product_Code, TRIM(Category_Name) AS Category, TRIM(Sub_category) AS SubCategory, TRIM(GST_Tax_Type_Code) AS GST_Tax_Type_Code FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\` WHERE TRIM(Product_Code) != ''),
shopify_india AS (SELECT 'India' AS Country, order_name AS OrderId, 'Shopify' AS Channel, CASE WHEN source_name='Retail Store' THEN 'Retail Store' WHEN order_name LIKE '#MF%' THEN 'MyFrido' WHEN order_name LIKE '#FM%' THEN 'Mobility' ELSE NULL END AS SubChannel, CASE WHEN source_name='Retail Store' THEN 'Retail' WHEN order_name LIKE '#MF%' THEN 'MyFrido' WHEN order_name LIKE '#FM%' THEN 'Mobility' ELSE 'B2B' END AS ChannelAccount, order_date_ist AS OrderDate, shipping_state AS State, shipping_city AS City, shipping_pincode AS Pincode, sku AS ProductId, sku AS ChannelSKUCode, CAST(qty AS FLOAT64) AS ItemQty, CAST(final_total_incl_tax AS FLOAT64) AS SellingPrice_Inc_GST, CAST(selling_price_excl_shipping_tax AS FLOAT64) AS SellingPrice_Exc_GST, fulfillment_tracking_url AS OrderTrackingStatus, order_fulfillment_status AS FulfilmentStatus, financial_status AS FinancialStatus, CAST(item_gst_tax AS FLOAT64) AS Tax, CAST(NULL AS STRING) AS fulfillment_channel, CAST(is_refunded_line AS STRING) AS RefundStatus, gateway AS PaymentMode, customer_id AS CustomerId, voucher_code AS voucher_code FROM \`frido-429506.production.fact_shopify_myfrido_mobility_all_orders\` WHERE order_date_ist BETWEEN '${s}' AND '${e}'),
shopify_b2b AS (SELECT 'India' AS Country, order_name AS OrderId, 'Shopify' AS Channel, 'Shopify B2B' AS SubChannel, 'Shopify B2B' AS ChannelAccount, order_date AS OrderDate, shipping_state AS State, shipping_city AS City, shipping_pincode AS Pincode, sku AS ProductId, sku AS ChannelSKUCode, CAST(qty AS FLOAT64) AS ItemQty, CAST(final_total_incl_tax AS FLOAT64) AS SellingPrice_Inc_GST, CAST(selling_price_excl_shipping_tax AS FLOAT64) AS SellingPrice_Exc_GST, fulfillment_tracking_url AS OrderTrackingStatus, line_fulfillment_status AS FulfilmentStatus, financial_status AS FinancialStatus, CAST(item_gst_tax AS FLOAT64) AS Tax, CAST(NULL AS STRING) AS fulfillment_channel, CAST(is_refunded_line AS STRING) AS RefundStatus, gateway AS PaymentMode, customer_id AS CustomerId, voucher_code AS voucher_code FROM \`frido-429506.production.fact_shopify_b2b_orders\` WHERE order_date BETWEEN '${s}' AND '${e}'),
shopify_international AS (SELECT 'International' AS Country, order_name AS OrderId, 'Shopify' AS Channel, CAST(NULL AS STRING) AS SubChannel, CASE WHEN currency='AED' THEN 'UAE' WHEN currency='GBP' THEN 'UK' WHEN currency='USD' THEN 'US' ELSE currency END AS ChannelAccount, order_date AS OrderDate, shipping_state AS State, shipping_city AS City, shipping_pincode AS Pincode, sku AS ProductId, sku AS ChannelSKUCode, CAST(qty AS FLOAT64) AS ItemQty, CAST(final_total_incl_tax AS FLOAT64) AS SellingPrice_Inc_GST, CAST(selling_price_excl_shipping_tax AS FLOAT64) AS SellingPrice_Exc_GST, fulfillment_tracking_url AS OrderTrackingStatus, order_fulfillment_status AS FulfilmentStatus, financial_status AS FinancialStatus, CAST(item_gst_tax AS FLOAT64) AS Tax, CAST(NULL AS STRING) AS fulfillment_channel, CAST(is_refunded_line AS STRING) AS RefundStatus, gateway AS PaymentMode, customer_id AS CustomerId, voucher_code AS voucher_code FROM \`frido-429506.production.fact_shopify_international_orders\` WHERE order_date BETWEEN '${s}' AND '${e}'),
amazon_seller_central AS (SELECT 'India' AS Country, amazon_order_id AS OrderId, 'Amazon' AS Channel, 'Amazon Seller Central' AS SubChannel, 'Seller Central' AS ChannelAccount, purchase_date_ist AS OrderDate, ship_state AS State, ship_city AS City, ship_postal_code AS Pincode, asin AS ProductId, sku AS ChannelSKUCode, CAST(quantity AS FLOAT64) AS ItemQty, CAST(item_price AS FLOAT64) AS SellingPrice_Inc_GST, CAST(NULL AS FLOAT64) AS SellingPrice_Exc_GST, CAST(NULL AS STRING) AS OrderTrackingStatus, item_status AS FulfilmentStatus, order_status AS FinancialStatus, CAST(item_tax AS FLOAT64) AS Tax, fulfillment_channel AS fulfillment_channel, CAST(NULL AS STRING) AS RefundStatus, CAST(NULL AS STRING) AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, promotion_ids AS voucher_code FROM \`frido-429506.production.amazon_seller_central_all_orders\` WHERE purchase_date_ist BETWEEN '${s}' AND '${e}'),
amazon_vendor_central AS (SELECT 'India' AS Country, CONCAT('AVC', LPAD(CAST(ROW_NUMBER() OVER (ORDER BY sales_date, asin) AS STRING), 6, '0')) AS OrderId, 'Amazon' AS Channel, 'Amazon Vendor Central' AS SubChannel, vendor_account AS ChannelAccount, sales_date AS OrderDate, CAST(NULL AS STRING) AS State, CAST(NULL AS STRING) AS City, CAST(NULL AS STRING) AS Pincode, asin AS ProductId, CAST(NULL AS STRING) AS ChannelSKUCode, CAST(orderedUnits AS FLOAT64) AS ItemQty, CAST(ordered_revenue AS FLOAT64) AS SellingPrice_Inc_GST, CAST(pa.selling_price AS FLOAT64) AS SellingPrice_Exc_GST, CAST(NULL AS STRING) AS OrderTrackingStatus, CAST(NULL AS STRING) AS FulfilmentStatus, CAST(NULL AS STRING) AS FinancialStatus, CAST(NULL AS FLOAT64) AS Tax, CAST(NULL AS STRING) AS fulfillment_channel, CAST(NULL AS STRING) AS RefundStatus, CAST(NULL AS STRING) AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, CAST(NULL AS STRING) AS voucher_code FROM \`frido-429506.production.Amazon_Vendor_Central_sales_DateASIN_wise\` LEFT JOIN price_amazon pa ON TRIM(asin) = pa.productid WHERE sales_date BETWEEN '${s}' AND '${e}'),
amazon_international AS (SELECT Country AS Country, amazon_order_id AS OrderId, 'Amazon' AS Channel, 'Amazon International' AS SubChannel, CASE WHEN UPPER(Country)='UK' THEN 'Amazon SC UK' WHEN UPPER(Country)='UAE' THEN 'Amazon SC UAE' ELSE Country END AS ChannelAccount, purchase_date_ist AS OrderDate, ship_state AS State, ship_city AS City, ship_postal_code AS Pincode, asin AS ProductId, sku AS ChannelSKUCode, CAST(quantity AS FLOAT64) AS ItemQty, CAST(item_price AS FLOAT64) AS SellingPrice_Inc_GST, CAST(NULL AS FLOAT64) AS SellingPrice_Exc_GST, CAST(NULL AS STRING) AS OrderTrackingStatus, item_status AS FulfilmentStatus, order_status AS FinancialStatus, CAST(item_tax AS FLOAT64) AS Tax, fulfillment_channel AS fulfillment_channel, CAST(NULL AS STRING) AS RefundStatus, CAST(NULL AS STRING) AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, promotion_ids AS voucher_code FROM \`frido-429506.production.amazon_seller_central_uk_uae_all_orders\` WHERE purchase_date_ist BETWEEN '${s}' AND '${e}'),
flipkart AS (SELECT 'India' AS Country, order_id AS OrderId, 'Flipkart' AS Channel, CASE WHEN UPPER(TRIM(fulfilment_type))='FBF' THEN 'Flipkart FBF' ELSE 'Flipkart NON-FBF' END AS SubChannel, 'Flipkart' AS ChannelAccount, DATE(SUBSTR(order_date,1,10)) AS OrderDate, customer_s_delivery_state AS State, CAST(NULL AS STRING) AS City, customer_s_delivery_pincode AS Pincode, TRIM(REPLACE(fsn,'"','')) AS ProductId, TRIM(REPLACE(REGEXP_REPLACE(sku,r'"{2,}SKU:-*"{0,}',''),'"','')) AS ChannelSKUCode, CAST(item_quantity AS FLOAT64) AS ItemQty, CAST(price_after_discount_price_before_discount_total_discountx AS FLOAT64) AS SellingPrice_Inc_GST, CAST(taxable_value_final_invoice_amount_taxesx AS FLOAT64) AS SellingPrice_Exc_GST, CAST(NULL AS STRING) AS OrderTrackingStatus, event_sub_type AS FulfilmentStatus, order_type AS FinancialStatus, CAST(igst_amount AS FLOAT64) AS Tax, fulfilment_type AS fulfillment_channel, event_type AS RefundStatus, CAST(NULL AS STRING) AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, CAST(NULL AS STRING) AS voucher_code FROM \`frido-429506.test_flipkart_dataset.sales_report\` WHERE DATE(SUBSTR(order_date,1,10)) BETWEEN '${s}' AND '${e}'),
myntra AS (SELECT 'India' AS Country, store_order_id AS OrderId, 'Myntra' AS Channel, 'Myntra' AS SubChannel, 'Myntra' AS ChannelAccount, created_on AS OrderDate, state AS State, city AS City, zipcode AS Pincode, myntra_sku_code AS ProductId, seller_sku_code AS ChannelSKUCode, CAST(1 AS FLOAT64) AS ItemQty, CAST(final_amount AS FLOAT64) AS SellingPrice_Inc_GST, CAST(seller_price AS FLOAT64) AS SellingPrice_Exc_GST, order_tracking_number AS OrderTrackingStatus, order_status AS FulfilmentStatus, order_status AS FinancialStatus, CAST(tax_recovery AS FLOAT64) AS Tax, courier_code AS fulfillment_channel, CAST(return_creation_date AS STRING) AS RefundStatus, CAST(NULL AS STRING) AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, CAST(NULL AS STRING) AS voucher_code FROM \`frido-429506.production.fact_myntra_orders_report\` WHERE created_on BETWEEN '${s}' AND '${e}'),
cred AS (SELECT 'India' AS Country, DisplayOrderCode AS OrderId, 'CRED' AS Channel, 'CRED' AS SubChannel, ChannelName AS ChannelAccount, DATE(OrderDateasddmmyyyyhhMMss) AS OrderDate, ShippingAddressState AS State, ShippingAddressCity AS City, CAST(ShippingAddressPincode_in AS STRING) AS Pincode, ItemSKUCode AS ProductId, ItemSKUCode AS ChannelSKUCode, CAST(1 AS FLOAT64) AS ItemQty, CAST(SellingPrice AS FLOAT64) AS SellingPrice_Inc_GST, CAST(Subtotal AS FLOAT64) AS SellingPrice_Exc_GST, TrackingNumber AS OrderTrackingStatus, ShippingPackageStatusCode AS FulfilmentStatus, SaleOrderStatus AS FinancialStatus, CAST(Tax AS FLOAT64) AS Tax, ShippingCourier AS fulfillment_channel, ReturnDate AS RefundStatus, PaymentInstrument AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, VoucherCode AS voucher_code FROM \`frido-429506.production.Unicommerce_Sale_Orders_Report\` WHERE DATE(OrderDateasddmmyyyyhhMMss) BETWEEN '${s}' AND '${e}' AND LOWER(TRIM(ChannelName)) LIKE 'cred%' AND SaleOrderStatus != 'CANCELLED'),
firstcry AS (SELECT 'India' AS Country, DisplayOrderCode AS OrderId, 'Firstcry' AS Channel, 'Firstcry' AS SubChannel, ChannelName AS ChannelAccount, DATE(OrderDateasddmmyyyyhhMMss) AS OrderDate, ShippingAddressState AS State, ShippingAddressCity AS City, CAST(ShippingAddressPincode_in AS STRING) AS Pincode, ItemSKUCode AS ProductId, ItemSKUCode AS ChannelSKUCode, CAST(1 AS FLOAT64) AS ItemQty, CAST(SellingPrice AS FLOAT64) AS SellingPrice_Inc_GST, CAST(Subtotal AS FLOAT64) AS SellingPrice_Exc_GST, TrackingNumber AS OrderTrackingStatus, ShippingPackageStatusCode AS FulfilmentStatus, SaleOrderStatus AS FinancialStatus, CAST(Tax AS FLOAT64) AS Tax, ShippingCourier AS fulfillment_channel, ReturnDate AS RefundStatus, PaymentInstrument AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, VoucherCode AS voucher_code FROM \`frido-429506.production.Unicommerce_Sale_Orders_Report\` WHERE DATE(OrderDateasddmmyyyyhhMMss) BETWEEN '${s}' AND '${e}' AND LOWER(TRIM(ChannelName)) LIKE 'firstcry%' AND SaleOrderStatus != 'CANCELLED'),
pharmeasy AS (SELECT 'India' AS Country, DisplayOrderCode AS OrderId, 'Pharmeasy' AS Channel, 'Pharmeasy' AS SubChannel, ChannelName AS ChannelAccount, DATE(OrderDateasddmmyyyyhhMMss) AS OrderDate, ShippingAddressState AS State, ShippingAddressCity AS City, CAST(ShippingAddressPincode_in AS STRING) AS Pincode, ItemSKUCode AS ProductId, ItemSKUCode AS ChannelSKUCode, CAST(1 AS FLOAT64) AS ItemQty, CAST(SellingPrice AS FLOAT64) AS SellingPrice_Inc_GST, CAST(Subtotal AS FLOAT64) AS SellingPrice_Exc_GST, TrackingNumber AS OrderTrackingStatus, ShippingPackageStatusCode AS FulfilmentStatus, SaleOrderStatus AS FinancialStatus, CAST(Tax AS FLOAT64) AS Tax, ShippingCourier AS fulfillment_channel, ReturnDate AS RefundStatus, PaymentInstrument AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, VoucherCode AS voucher_code FROM \`frido-429506.production.Unicommerce_Sale_Orders_Report\` WHERE DATE(OrderDateasddmmyyyyhhMMss) BETWEEN '${s}' AND '${e}' AND LOWER(TRIM(ChannelName)) LIKE 'pharmeasy%' AND SaleOrderStatus != 'CANCELLED'),
blinkit AS (SELECT 'India' AS Country, CONCAT('BLI', LPAD(CAST(ROW_NUMBER() OVER (ORDER BY date, item_id) AS STRING), 6, '0')) AS OrderId, 'Blinkit' AS Channel, 'Blinkit' AS SubChannel, 'Blinkit' AS ChannelAccount, date AS OrderDate, CAST(NULL AS STRING) AS State, city_name AS City, CAST(NULL AS STRING) AS Pincode, item_id AS ProductId, item_id AS ChannelSKUCode, CAST(qty_sold AS FLOAT64) AS ItemQty, CAST(mrp AS FLOAT64) AS SellingPrice_Inc_GST, CAST(pb.selling_price AS FLOAT64) AS SellingPrice_Exc_GST, CAST(NULL AS STRING) AS OrderTrackingStatus, CAST(NULL AS STRING) AS FulfilmentStatus, CAST(NULL AS STRING) AS FinancialStatus, CAST(NULL AS FLOAT64) AS Tax, CAST(NULL AS STRING) AS fulfillment_channel, CAST(NULL AS STRING) AS RefundStatus, CAST(NULL AS STRING) AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, CAST(NULL AS STRING) AS voucher_code FROM \`frido-429506.production.fact_blinkit_sales_report\` LEFT JOIN price_blinkit pb ON TRIM(CAST(item_id AS STRING)) = pb.productid WHERE date BETWEEN '${s}' AND '${e}'),
zepto AS (SELECT 'India' AS Country, CONCAT('ZEP', LPAD(CAST(ROW_NUMBER() OVER (ORDER BY date, sku_number) AS STRING), 6, '0')) AS OrderId, 'Zepto' AS Channel, 'Zepto' AS SubChannel, 'Zepto' AS ChannelAccount, date AS OrderDate, CAST(NULL AS STRING) AS State, city AS City, CAST(NULL AS STRING) AS Pincode, sku_number AS ProductId, sku_number AS ChannelSKUCode, CAST(sales_qty_units AS FLOAT64) AS ItemQty, CAST(gross_merchandise_value AS FLOAT64) AS SellingPrice_Inc_GST, CAST(pz.selling_price AS FLOAT64) AS SellingPrice_Exc_GST, CAST(NULL AS STRING) AS OrderTrackingStatus, CAST(NULL AS STRING) AS FulfilmentStatus, CAST(NULL AS STRING) AS FinancialStatus, CAST(NULL AS FLOAT64) AS Tax, CAST(NULL AS STRING) AS fulfillment_channel, CAST(NULL AS STRING) AS RefundStatus, CAST(NULL AS STRING) AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, CAST(NULL AS STRING) AS voucher_code FROM \`frido-429506.production.zepto_sales_report\` LEFT JOIN price_zepto pz ON TRIM(sku_number) = pz.productid WHERE date BETWEEN '${s}' AND '${e}'),
instamart AS (SELECT 'India' AS Country, CONCAT('INS', LPAD(CAST(ROW_NUMBER() OVER (ORDER BY ordered_date, item_code) AS STRING), 6, '0')) AS OrderId, 'Instamart' AS Channel, 'Instamart' AS SubChannel, 'Instamart' AS ChannelAccount, DATE(ordered_date) AS OrderDate, CAST(NULL AS STRING) AS State, city AS City, CAST(NULL AS STRING) AS Pincode, item_code AS ProductId, item_code AS ChannelSKUCode, CAST(units_sold AS FLOAT64) AS ItemQty, CAST(gmv AS FLOAT64) AS SellingPrice_Inc_GST, CAST(pi.selling_price AS FLOAT64) AS SellingPrice_Exc_GST, CAST(NULL AS STRING) AS OrderTrackingStatus, CAST(NULL AS STRING) AS FulfilmentStatus, CAST(NULL AS STRING) AS FinancialStatus, CAST(NULL AS FLOAT64) AS Tax, CAST(NULL AS STRING) AS fulfillment_channel, CAST(NULL AS STRING) AS RefundStatus, CAST(NULL AS STRING) AS PaymentMode, CAST(NULL AS STRING) AS CustomerId, CAST(NULL AS STRING) AS voucher_code FROM \`frido-429506.production.fact_instamart_sales_report\` LEFT JOIN price_instamart pi ON TRIM(item_code) = pi.productid WHERE DATE(ordered_date) BETWEEN '${s}' AND '${e}'),
unicommerce_status_map AS (SELECT TRIM(DisplayOrderCode) AS order_id, CASE WHEN UPPER(ShippingPackageStatusCode)='DELIVERED' THEN ShippingPackageStatusCode WHEN UPPER(ShippingPackageStatusCode) IN ('RETURNED','RETURN_EXPECTED','RETURN_ACKNOWLEDGED') THEN ShippingPackageStatusCode WHEN UPPER(SaleOrderItemStatus)='CANCELLED' THEN SaleOrderItemStatus WHEN UPPER(SaleOrderItemStatus)='DISPATCHED' THEN SaleOrderItemStatus ELSE NULL END AS unicommerce_status, COALESCE(CAST(DeliveryTime_dtm AS STRING), CAST(DeliveryTime AS STRING)) AS delivered_date_uni, COALESCE(CAST(DispatchDate_dtm AS STRING), CAST(DispatchDate AS STRING)) AS dispatch_date_uni FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY DisplayOrderCode ORDER BY Updated DESC) AS rn FROM \`frido-429506.production.Unicommerce_Sale_Orders_Report\` WHERE DisplayOrderCode IS NOT NULL) WHERE rn = 1),
clickpost_status_map AS (SELECT TRIM(order_id) AS order_id, clickpost_unified_status, delivery_date, out_for_pickup_1st_attempt FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY updated_at DESC) AS rn FROM \`frido-429506.production.Clickpost_Shipment_Tracking_Report\` WHERE order_id IS NOT NULL AND LOWER(TRIM(shipment_type))='forward') WHERE rn = 1),
cancelled_orders AS (SELECT TRIM(DisplayOrderCode) AS order_id, 1 AS is_cancelled FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY DisplayOrderCode ORDER BY Updated DESC) AS rn FROM \`frido-429506.production.Unicommerce_Sale_Orders_Report\` WHERE DisplayOrderCode IS NOT NULL AND SaleOrderItemStatus='CANCELLED') WHERE rn = 1),
rto_shipments AS (SELECT TRIM(order_id) AS order_id, 1 AS is_rto FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY updated_at DESC) AS rn FROM \`frido-429506.production.Clickpost_Shipment_Tracking_Report\` WHERE order_id IS NOT NULL AND (UPPER(clickpost_unified_status) LIKE 'RTO%' OR rto_mark_date IS NOT NULL)) WHERE rn = 1),
cir_returns AS (SELECT TRIM(forward_order_id) AS order_id, 1 AS is_cir_return, CASE WHEN UPPER(TRIM(Return_Type))='EXCHANGE' THEN 1 ELSE 0 END AS is_exchange FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY forward_order_id ORDER BY request_created_on DESC) AS rn FROM \`frido-429506.production.Clickpost_Returns_Exchange_Report\` WHERE forward_order_id IS NOT NULL) WHERE rn = 1),
unified AS (SELECT * FROM shopify_india UNION ALL SELECT * FROM shopify_b2b UNION ALL SELECT * FROM shopify_international UNION ALL SELECT * FROM amazon_seller_central UNION ALL SELECT * FROM amazon_vendor_central UNION ALL SELECT * FROM amazon_international UNION ALL SELECT * FROM flipkart UNION ALL SELECT * FROM myntra UNION ALL SELECT * FROM cred UNION ALL SELECT * FROM firstcry UNION ALL SELECT * FROM pharmeasy UNION ALL SELECT * FROM blinkit UNION ALL SELECT * FROM zepto UNION ALL SELECT * FROM instamart)
SELECT u.Country, u.OrderId, u.Channel, u.SubChannel, u.ChannelAccount, u.OrderDate, u.State, u.City, u.Pincode, u.ProductId, u.ChannelSKUCode, u.ItemQty, u.SellingPrice_Inc_GST,
  CASE WHEN SAFE_CAST(im.GST_Tax_Type_Code AS FLOAT64) IS NOT NULL THEN u.SellingPrice_Inc_GST / (1 + SAFE_CAST(im.GST_Tax_Type_Code AS FLOAT64) / 100) WHEN u.SellingPrice_Exc_GST IS NOT NULL AND u.SellingPrice_Exc_GST != 0 THEN u.SellingPrice_Exc_GST ELSE u.SellingPrice_Inc_GST / 1.18 END AS SellingPrice_Exc_GST,
  u.OrderTrackingStatus, u.FulfilmentStatus, u.FinancialStatus,
  CASE WHEN SAFE_CAST(im.GST_Tax_Type_Code AS FLOAT64) IS NOT NULL THEN CAST(u.SellingPrice_Inc_GST - (u.SellingPrice_Inc_GST / (1 + SAFE_CAST(im.GST_Tax_Type_Code AS FLOAT64) / 100)) AS STRING) ELSE 'Not Found' END AS Tax,
  u.fulfillment_channel, u.RefundStatus, u.PaymentMode, u.CustomerId, u.voucher_code,
  COALESCE(im.Category, 'Frido') AS Category, COALESCE(im.SubCategory, 'Frido') AS SubCategory, COALESCE(im.GST_Tax_Type_Code, 'Not Found') AS GST_Tax_Type_Code,
  COALESCE(sm.masterskucode, TRIM(u.ProductId)) AS MasterSKU,
  CASE WHEN u.Channel='Shopify' THEN COALESCE(cr.is_cir_return, 0) ELSE NULL END AS is_CIR_return,
  CASE WHEN u.Channel='Shopify' THEN COALESCE(cr.is_exchange, 0) ELSE NULL END AS is_exchange,
  CASE WHEN u.Channel='Shopify' THEN COALESCE(rto.is_rto, 0) ELSE NULL END AS is_rto,
  CASE WHEN u.Channel='Shopify' THEN COALESCE(co.is_cancelled, 0) ELSE NULL END AS is_cancelled,
  cs.clickpost_unified_status AS Clickpost_Status, us.unicommerce_status AS Unicommerce_Status,
  CASE WHEN UPPER(us.unicommerce_status)='DELIVERED' THEN 'Delivered' WHEN UPPER(cs.clickpost_unified_status) LIKE '%DELIVERED%' THEN 'Delivered' WHEN UPPER(us.unicommerce_status)='CANCELLED' THEN 'Cancelled' WHEN UPPER(cs.clickpost_unified_status) LIKE '%CANCELLED%' THEN 'Cancelled' WHEN UPPER(cs.clickpost_unified_status) LIKE 'RTO%' THEN 'RTO' WHEN UPPER(us.unicommerce_status) IN ('RETURNED','RETURN_EXPECTED','RETURN_ACKNOWLEDGED') THEN 'RTO' WHEN UPPER(us.unicommerce_status)='DISPATCHED' THEN 'Dispatched' WHEN UPPER(cs.clickpost_unified_status) LIKE '%DISPATCHED%' THEN 'Dispatched' ELSE NULL END AS Order_Status,
  COALESCE(CAST(us.dispatch_date_uni AS STRING), CAST(cs.out_for_pickup_1st_attempt AS STRING)) AS Dispatch_Date,
  COALESCE(CAST(us.delivered_date_uni AS STRING), CAST(cs.delivery_date AS STRING)) AS Delivered_Date
FROM unified u
LEFT JOIN sku_mapping sm ON TRIM(u.ProductId) = sm.productid
LEFT JOIN item_master im ON COALESCE(sm.masterskucode, TRIM(u.ProductId)) = im.Product_Code
LEFT JOIN cir_returns cr ON TRIM(u.OrderId) = cr.order_id
LEFT JOIN rto_shipments rto ON TRIM(u.OrderId) = rto.order_id
LEFT JOIN cancelled_orders co ON TRIM(u.OrderId) = co.order_id
LEFT JOIN unicommerce_status_map us ON TRIM(u.OrderId) = us.order_id
LEFT JOIN clickpost_status_map cs ON TRIM(u.OrderId) = cs.order_id
ORDER BY u.OrderDate DESC`
}

function daysAgoStr(n) { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
function todayStr() { return new Date().toISOString().slice(0, 10) }

const unwrap = v => {
  if (v == null) return null
  if (typeof v === 'object' && v.value !== undefined) return v.value
  return v
}

// ── Bulk sync a date range ────────────────────────────────────
async function syncRange(start, end) {
  const t0 = Date.now()
  console.log(`[BQ] Fetching ${start} → ${end}`)
  const [bqRows] = await bq.query({ query: buildQuery(start, end), maximumBytesBilled: '10000000000' })
  console.log(`[BQ] Got ${bqRows.length} rows in ${((Date.now()-t0)/1000).toFixed(1)}s — inserting into Supabase...`)

  await pool.query(`DELETE FROM orders WHERE order_date BETWEEN $1 AND $2`, [start, end])

  if (bqRows.length === 0) {
    await pool.query(`INSERT INTO sync_log (range_start, range_end, rows_synced, duration_s) VALUES ($1,$2,$3,$4)`, [start, end, 0, ((Date.now()-t0)/1000).toFixed(1)])
    return 0
  }

  const BATCH = 500
  for (let i = 0; i < bqRows.length; i += BATCH) {
    const batch = bqRows.slice(i, i + BATCH)
    const values = [], params = []
    let p = 1
    for (const r of batch) {
      values.push(`($${p},$${p+1},$${p+2},$${p+3},$${p+4},$${p+5},$${p+6},$${p+7},$${p+8},$${p+9},$${p+10},$${p+11},$${p+12},$${p+13},$${p+14},$${p+15},$${p+16},$${p+17},$${p+18},$${p+19},$${p+20},$${p+21},$${p+22},$${p+23},$${p+24},$${p+25},$${p+26},$${p+27},$${p+28},$${p+29},$${p+30})`)
      p += 31
      const taxRaw = unwrap(r.Tax)
      const taxNum = taxRaw && taxRaw !== 'Not Found' ? parseFloat(taxRaw) : null
      params.push(
        unwrap(r.OrderId),
        unwrap(r.OrderDate),
        unwrap(r.Channel),
        unwrap(r.SubChannel),
        unwrap(r.ChannelAccount),
        unwrap(r.Country),
        unwrap(r.State),
        unwrap(r.City),
        unwrap(r.Pincode),
        unwrap(r.ProductId),
        unwrap(r.ChannelSKUCode),
        unwrap(r.MasterSKU),
        unwrap(r.Category),
        unwrap(r.SubCategory),
        r.ItemQty != null ? parseFloat(unwrap(r.ItemQty)) : null,
        r.SellingPrice_Inc_GST != null ? parseFloat(unwrap(r.SellingPrice_Inc_GST)) : null,
        r.SellingPrice_Exc_GST != null ? parseFloat(unwrap(r.SellingPrice_Exc_GST)) : null,
        taxNum,
        unwrap(r.GST_Tax_Type_Code),
        unwrap(r.PaymentMode),
        unwrap(r.CustomerId),
        unwrap(r.voucher_code),
        unwrap(r.FulfilmentStatus),
        unwrap(r.FinancialStatus),
        unwrap(r.Order_Status),
        r.is_rto != null ? parseInt(unwrap(r.is_rto)) : null,
        r.is_cancelled != null ? parseInt(unwrap(r.is_cancelled)) : null,
        r.is_CIR_return != null ? parseInt(unwrap(r.is_CIR_return)) : null,
        r.is_exchange != null ? parseInt(unwrap(r.is_exchange)) : null,
        unwrap(r.Dispatch_Date),
        unwrap(r.Delivered_Date)
      )
    }
    await pool.query(
      `INSERT INTO orders (order_id,order_date,channel,sub_channel,channel_account,country,state,city,pincode,product_id,sku_code,master_sku,category,sub_category,item_qty,revenue_inc_gst,revenue_exc_gst,tax,gst_rate,payment_mode,customer_id,voucher_code,fulfilment_status,financial_status,order_status,is_rto,is_cancelled,is_cir_return,is_exchange,dispatch_date,delivered_date) VALUES ${values.join(',')}`,
      params
    )
    process.stdout.write(`\r[sync] Inserted ${Math.min(i + BATCH, bqRows.length)}/${bqRows.length} rows...`)
  }

  const dur = ((Date.now() - t0) / 1000).toFixed(1)
  await pool.query(`INSERT INTO sync_log (sync_date, range_start, range_end, rows_synced, duration_s) VALUES ($1,$2,$3,$4,$5)`, [start, start, end, bqRows.length, dur]).catch(() => {})
  console.log(`\n[sync] ✅ ${start}→${end}: ${bqRows.length} rows in ${dur}s`)
  return bqRows.length
}

async function syncRecentDays(days = 7) {
  return syncRange(daysAgoStr(days - 1), todayStr())
}

// ── Check if range is fully synced ───────────────────────────
async function hasDataInPG(start, end) {
  const { rows } = await pool.query(
    `SELECT COUNT(DISTINCT order_date) AS synced_days FROM orders WHERE order_date BETWEEN $1 AND $2`,
    [start, end]
  )
  const syncedDays = parseInt(rows[0].synced_days)
  if (syncedDays === 0) return false
  const expectedDays = Math.round((new Date(end) - new Date(start)) / 86400000) + 1
  return syncedDays >= expectedDays - 2
}

// ── API: main data endpoint — delegates to api/bq.js (BigQuery) ─
app.post('/api/bq', (req, res) => bqHandler(req, res))
app.post('/api/inventory', (req, res) => inventoryHandler(req, res))
app.post('/api/sales-allocation', (req, res) => salesAllocationHandler(req, res))
app.post('/api/inward', (req, res) => inwardHandler(req, res))
app.post('/api/logistics-cost', (req, res) => logisticsCostHandler(req, res))
app.post('/api/courier-allocation', (req, res) => courierAllocationHandler(req, res))
app.post('/api/return-analysis', (req, res) => returnAnalysisHandler(req, res))

// ── API: Logistics / Clickpost data ──────────────────────────
app.post('/api/logistics', (req, res) => logisticsHandler(req, res))
// Customer Intelligence. api/customer.js existed and the page called it, but the route was
// never registered here — every request returned 404 and the whole tab rendered as an error.
app.post('/api/customer', (req, res) => customerHandler(req, res))
app.post('/api/customer-support', (req, res) => customerSupportHandler(req, res))
app.post('/api/inventory-oos', (req, res) => inventoryOosHandler(req, res))
app.post('/api/cogs-context', (req, res) => cogsContextHandler(req, res))
app.post('/api/cogs-monthly', (req, res) => cogsMonthlyHandler(req, res))
// Profile → Team members (create / roles / tabs / revoke / restore / delete) and the login page's account lookup
app.post('/api/auth-admin', (req, res) => authAdminHandler(req, res))
app.post('/api/pulse', (req, res) => pulseHandler(req, res))
app.post('/api/presence', (req, res) => presenceHandler(req, res)) // live-users count ("– live" was blank locally: the route only existed on Vercel)
app.post('/api/offline-costs', (req, res) => offlineCostsHandler(req, res))
app.get('/api/packaging-products', (req, res) => packagingProductsHandler(req, res))

// ── API: Meta UTM analytics ───────────────────────────────────
const metaUtmCache = new Map()
app.post('/api/meta-utm', async (req, res) => {
  const { start, end } = req.body
  if (!start || !end) return res.status(400).json({ error: 'Missing start or end date' })
  const cacheKey = `${start}_${end}`
  if (metaUtmCache.has(cacheKey)) {
    return res.json(metaUtmCache.get(cacheKey))
  }
  try {
    const sql = `
WITH utm AS (
  SELECT
    o.name as order_name,
    MAX(IF(n.name='utm_campaign', n.value, NULL)) as utm_campaign,
    MAX(IF(n.name='utm_content', n.value, NULL)) as utm_content,
    MAX(IF(n.name='utm_medium', n.value, NULL)) as utm_medium,
    MAX(IF(n.name='deliver_order_count', n.value, NULL)) as deliver_order_count,
    MAX(IF(n.name='$os', n.value, NULL)) as os
  FROM \`frido-429506.Frido_BigQuery.Frido_Shopify_orders\` o,
       UNNEST(note_attributes) n
  WHERE DATE(o.created_at) BETWEEN @start AND @end
  GROUP BY o.name
  HAVING MAX(IF(n.name='utm_source', n.value, NULL)) = 'facebook'
),
base AS (
  SELECT
    s.OrderId,
    s.OrderDate,
    s.SellingPrice_Inc_GST,
    s.Order_Status,
    s.State,
    s.payment_type,
    s.Category,
    s.Pincode,
    u.utm_campaign,
    u.utm_content,
    u.utm_medium,
    u.deliver_order_count,
    u.os,
    COALESCE(p.City_Tier, 'Unknown') as city_tier,
    SPLIT(u.utm_content, '__')[SAFE_OFFSET(0)] as creator,
    SPLIT(u.utm_content, '__')[SAFE_OFFSET(4)] as utm_product,
    SPLIT(u.utm_content, '__')[SAFE_OFFSET(6)] as ad_format,
    SPLIT(u.utm_campaign, '__')[SAFE_OFFSET(0)] as campaign_type
  FROM \`frido-429506.production.fact_all_platform_sales_report\` s
  JOIN utm u ON s.OrderId = u.order_name
  LEFT JOIN \`frido-429506.production.pincode_city_master\` p ON CAST(s.Pincode AS STRING) = CAST(p.Pincode AS STRING)
  WHERE s.Channel = 'Shopify'
    AND s.OrderDate BETWEEN @start AND @end
    AND s.Order_Status NOT IN ('Cancelled', 'RTO')
),
-- Deduplicated order-level view for counts (COD, new customer) to avoid double-counting multi-item orders
orders AS (
  SELECT
    OrderId,
    ANY_VALUE(OrderDate) as OrderDate,
    ANY_VALUE(payment_type) as payment_type,
    ANY_VALUE(deliver_order_count) as deliver_order_count,
    ANY_VALUE(utm_campaign) as utm_campaign,
    ANY_VALUE(utm_medium) as utm_medium,
    ANY_VALUE(campaign_type) as campaign_type,
    ANY_VALUE(os) as os,
    ANY_VALUE(city_tier) as city_tier,
    ANY_VALUE(State) as State
  FROM base
  GROUP BY OrderId
)
SELECT
  COUNT(DISTINCT OrderId) as total_orders,
  SUM(SellingPrice_Inc_GST) as total_revenue,
  (SELECT COUNTIF(payment_type = 'COD') FROM orders) as cod_orders,
  (SELECT COUNTIF(payment_type = 'Prepaid') FROM orders) as prepaid_orders,
  (SELECT COUNTIF(deliver_order_count = '1') FROM orders) as total_new_customers,
  TO_JSON_STRING(ARRAY(
    SELECT AS STRUCT utm_medium, COUNT(DISTINCT OrderId) as orders, SUM(SellingPrice_Inc_GST) as revenue
    FROM base b2 WHERE utm_medium IS NOT NULL GROUP BY utm_medium ORDER BY orders DESC
  )) as by_medium,
  TO_JSON_STRING(ARRAY(
    SELECT AS STRUCT utm_campaign, COUNT(DISTINCT OrderId) as orders, SUM(SellingPrice_Inc_GST) as revenue,
      SUM(SellingPrice_Inc_GST)/NULLIF(COUNT(DISTINCT OrderId),0) as aov,
      COUNT(DISTINCT IF(deliver_order_count='1', OrderId, NULL)) as new_customers
    FROM base b2 GROUP BY utm_campaign ORDER BY revenue DESC
  )) as by_campaign,
  TO_JSON_STRING(ARRAY(
    SELECT AS STRUCT utm_content, creator, utm_product, ad_format,
      COUNT(DISTINCT OrderId) as orders, SUM(SellingPrice_Inc_GST) as revenue,
      SUM(SellingPrice_Inc_GST)/NULLIF(COUNT(DISTINCT OrderId),0) as aov,
      COUNT(DISTINCT IF(deliver_order_count='1', OrderId, NULL)) as new_customers
    FROM base b2
    WHERE utm_content NOT LIKE '{%' AND utm_content LIKE '%__%'
    GROUP BY utm_content, creator, utm_product, ad_format ORDER BY revenue DESC LIMIT 30
  )) as by_creative,
  TO_JSON_STRING(ARRAY(
    SELECT AS STRUCT city_tier, COUNT(DISTINCT OrderId) as orders, SUM(SellingPrice_Inc_GST) as revenue
    FROM base b2 GROUP BY city_tier ORDER BY revenue DESC
  )) as by_city_tier,
  TO_JSON_STRING(ARRAY(
    SELECT AS STRUCT State as state, COUNT(DISTINCT OrderId) as orders, SUM(SellingPrice_Inc_GST) as revenue
    FROM base b2 WHERE State IS NOT NULL GROUP BY State ORDER BY revenue DESC LIMIT 15
  )) as by_state,
  TO_JSON_STRING(ARRAY(
    SELECT AS STRUCT Category as category, COUNT(DISTINCT OrderId) as orders, SUM(SellingPrice_Inc_GST) as revenue
    FROM base b2 WHERE Category IS NOT NULL GROUP BY Category ORDER BY revenue DESC
  )) as by_category,
  TO_JSON_STRING(ARRAY(
    SELECT AS STRUCT campaign_type, COUNT(DISTINCT OrderId) as orders, SUM(SellingPrice_Inc_GST) as revenue,
      SUM(SellingPrice_Inc_GST)/NULLIF(COUNT(DISTINCT OrderId),0) as aov,
      COUNT(DISTINCT IF(deliver_order_count='1', OrderId, NULL)) as new_customers
    FROM base b2 WHERE campaign_type IN ('ABO','ASC') GROUP BY campaign_type
  )) as by_campaign_type,
  TO_JSON_STRING(ARRAY(
    SELECT AS STRUCT os, COUNT(DISTINCT OrderId) as orders, SUM(SellingPrice_Inc_GST) as revenue
    FROM base b2 WHERE os IS NOT NULL GROUP BY os ORDER BY orders DESC
  )) as by_os,
  TO_JSON_STRING(ARRAY(
    SELECT AS STRUCT OrderDate as date, COUNT(DISTINCT OrderId) as orders, SUM(SellingPrice_Inc_GST) as revenue
    FROM base b2 GROUP BY OrderDate ORDER BY OrderDate
  )) as by_day
FROM base`
    const d2cSql = `
      SELECT
        COUNT(DISTINCT OrderId) as d2c_total_orders,
        SUM(SellingPrice_Inc_GST) as d2c_total_revenue
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE Channel = 'Shopify'
        AND OrderDate BETWEEN @start AND @end
        AND Order_Status NOT IN ('Cancelled', 'RTO')
    `
    const [[rows], [d2cRows]] = await Promise.all([
      bq.query({ query: sql, location: 'asia-south1', params: { start, end } }),
      bq.query({ query: d2cSql, location: 'asia-south1', params: { start, end } }),
    ])
    const row = rows[0] || {}
    const d2c = d2cRows[0] || {}
    row.d2c_total_orders = d2c.d2c_total_orders || 0
    row.d2c_total_revenue = d2c.d2c_total_revenue || 0
    const jsonFields = ['by_medium', 'by_campaign', 'by_creative', 'by_city_tier', 'by_state', 'by_category', 'by_campaign_type', 'by_os', 'by_day']
    for (const f of jsonFields) {
      if (typeof row[f] === 'string') {
        try { row[f] = JSON.parse(row[f]) } catch { row[f] = [] }
      }
    }
    metaUtmCache.set(cacheKey, row)
    setTimeout(() => metaUtmCache.delete(cacheKey), 5 * 60 * 1000)
    res.json(row)
  } catch (err) {
    console.error('[api/meta-utm]', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ── OLD Supabase-based route (kept for reference, never reached) ─
async function _legacyBqRoute(req, res) {
  const { start, end } = req.body
  if (!start || !end) return res.status(400).json({ error: 'Missing start or end date' })
  try {
    const [
      totals,
      byChannel,
      byDate,
      byCategory,
      byState,
      byOrderValue,
      byVoucher,
      byOrderStatus,
      customerStats,
      tatData,
      topOrders,
      highTicket,
      multiItemStats,
      bySubCategory
    ] = await Promise.all([
      // 1. Overall totals
      pool.query(`
        SELECT
          COUNT(DISTINCT order_id) AS n_orders,
          SUM(revenue_inc_gst) AS total_rev,
          SUM(revenue_exc_gst) AS total_exc_rev,
          SUM(item_qty) AS total_qty,
          COUNT(DISTINCT order_date) AS n_days,
          COUNT(DISTINCT CASE WHEN channel IS NOT NULL THEN channel END) AS n_channels
        FROM orders WHERE order_date BETWEEN $1 AND $2`, [start, end]),

      // 2. By channel
      pool.query(`
        SELECT channel,
          COUNT(DISTINCT order_id) AS orders,
          SUM(revenue_inc_gst) AS rev,
          SUM(revenue_exc_gst) AS exc_rev,
          SUM(item_qty) AS qty
        FROM orders WHERE order_date BETWEEN $1 AND $2
        GROUP BY channel ORDER BY rev DESC`, [start, end]),

      // 3. By date + channel (for trend chart)
      pool.query(`
        SELECT order_date::text AS date, channel,
          SUM(revenue_inc_gst) AS rev,
          COUNT(DISTINCT order_id) AS orders
        FROM orders WHERE order_date BETWEEN $1 AND $2
        GROUP BY order_date, channel ORDER BY order_date`, [start, end]),

      // 4. By category
      pool.query(`
        SELECT category,
          COUNT(DISTINCT order_id) AS orders,
          SUM(revenue_inc_gst) AS rev,
          SUM(revenue_exc_gst) AS exc_rev,
          SUM(item_qty) AS units
        FROM orders WHERE order_date BETWEEN $1 AND $2
        GROUP BY category ORDER BY rev DESC`, [start, end]),

      // 5. By state
      pool.query(`
        SELECT UPPER(TRIM(state)) AS state,
          COUNT(DISTINCT order_id) AS orders,
          SUM(revenue_inc_gst) AS rev,
          COUNT(DISTINCT city) AS cities
        FROM orders
        WHERE order_date BETWEEN $1 AND $2 AND state IS NOT NULL
        GROUP BY UPPER(TRIM(state)) ORDER BY rev DESC LIMIT 30`, [start, end]),

      // 6. Order value buckets (aggregate per order first)
      pool.query(`
        WITH order_totals AS (
          SELECT order_id, SUM(revenue_inc_gst) AS order_rev
          FROM orders WHERE order_date BETWEEN $1 AND $2
          GROUP BY order_id
        )
        SELECT
          CASE
            WHEN order_rev < 500 THEN '<₹500'
            WHEN order_rev < 1000 THEN '₹500-1K'
            WHEN order_rev < 2500 THEN '₹1K-2.5K'
            WHEN order_rev < 5000 THEN '₹2.5K-5K'
            WHEN order_rev < 10000 THEN '₹5K-10K'
            WHEN order_rev < 25000 THEN '₹10K-25K'
            ELSE '₹25K+'
          END AS bucket,
          COUNT(*) AS cnt,
          SUM(order_rev) AS rev
        FROM order_totals GROUP BY 1`, [start, end]),

      // 7. By voucher type
      pool.query(`
        SELECT
          CASE
            WHEN voucher_code IS NULL OR TRIM(voucher_code) = '' THEN 'No voucher'
            WHEN UPPER(voucher_code) LIKE '%PREPAID%' THEN 'PREPAID-DISCOUNT'
            WHEN UPPER(voucher_code) LIKE '%PLM%' THEN 'Loyalty (PLM)'
            WHEN UPPER(voucher_code) LIKE '%FRV%' THEN 'Repeat (FRV)'
            ELSE 'Other/custom'
          END AS voucher_type,
          COUNT(DISTINCT order_id) AS orders,
          SUM(revenue_inc_gst) AS rev
        FROM orders WHERE order_date BETWEEN $1 AND $2
        GROUP BY 1`, [start, end]),

      // 8. Order status counts
      pool.query(`
        SELECT
          order_status,
          COUNT(DISTINCT order_id) AS cnt,
          SUM(revenue_inc_gst) AS rev
        FROM orders WHERE order_date BETWEEN $1 AND $2
        GROUP BY order_status`, [start, end]),

      // 9. Customer repeat stats
      // n_custs = unique customers who ordered in the selected range
      // repeat_custs = those who also had ANY order before range start (true returning customers)
      pool.query(`
        WITH in_range AS (
          SELECT DISTINCT customer_id
          FROM orders
          WHERE order_date BETWEEN $1 AND $2 AND customer_id IS NOT NULL
        ),
        prior AS (
          SELECT DISTINCT customer_id
          FROM orders
          WHERE order_date < $1 AND customer_id IS NOT NULL
        )
        SELECT
          COUNT(*) AS n_custs,
          COUNT(p.customer_id) AS repeat_custs
        FROM in_range ir
        LEFT JOIN prior p USING (customer_id)`, [start, end]),

      // 10. TAT distribution
      pool.query(`
        SELECT
          CASE
            WHEN tat = 0 THEN 'Same day'
            WHEN tat <= 2 THEN '1-2 days'
            WHEN tat <= 5 THEN '3-5 days'
            WHEN tat <= 7 THEN '6-7 days'
            WHEN tat <= 14 THEN '8-14 days'
            ELSE '15+ days'
          END AS bucket,
          COUNT(*) AS cnt,
          AVG(tat) AS avg_tat
        FROM (
          SELECT (NULLIF(delivered_date,'')::date - order_date)::int AS tat
          FROM orders
          WHERE order_date BETWEEN $1 AND $2
            AND delivered_date IS NOT NULL
            AND delivered_date != ''
            AND order_date IS NOT NULL
            AND (NULLIF(delivered_date,'')::date - order_date) BETWEEN 0 AND 60
        ) t GROUP BY 1`, [start, end]),

      // 11. Top 20 orders by revenue
      pool.query(`
        SELECT order_id, order_date::text, channel, state, city,
          SUM(revenue_inc_gst) AS rev, SUM(item_qty) AS qty,
          MAX(order_status) AS order_status, MAX(customer_id) AS customer_id,
          MAX(voucher_code) AS voucher_code
        FROM orders WHERE order_date BETWEEN $1 AND $2
        GROUP BY order_id, order_date, channel, state, city
        ORDER BY rev DESC LIMIT 20`, [start, end]),

      // 12. High-ticket orders (≥₹10K) — full count, not just top 20
      pool.query(`
        SELECT COUNT(*) AS ht_count, COALESCE(SUM(rev),0) AS ht_rev
        FROM (
          SELECT order_id, SUM(revenue_inc_gst) AS rev
          FROM orders WHERE order_date BETWEEN $1 AND $2
          GROUP BY order_id
          HAVING SUM(revenue_inc_gst) >= 10000
        ) t`, [start, end]),

      // 13. Multi-item rate — orders with qty > 1
      pool.query(`
        SELECT
          COUNT(CASE WHEN total_qty > 1 THEN 1 END) AS multi_item_orders
        FROM (
          SELECT order_id, SUM(item_qty) AS total_qty
          FROM orders WHERE order_date BETWEEN $1 AND $2
          GROUP BY order_id
        ) t`, [start, end]),

      // 14. By sub-category
      pool.query(`
        SELECT sub_category,
          COUNT(DISTINCT order_id) AS orders,
          SUM(revenue_inc_gst) AS rev
        FROM orders WHERE order_date BETWEEN $1 AND $2
        GROUP BY sub_category ORDER BY rev DESC LIMIT 50`, [start, end]),
    ])

    // Build daily trend array
    const dateSet = [...new Set(byDate.rows.map(r => r.date))].sort()
    const dailyArr = dateSet.map(date => {
      const entry = { date }
      byDate.rows.filter(r => r.date === date).forEach(r => {
        entry[r.channel] = parseFloat(r.rev) || 0
        entry[r.channel + '_o'] = parseInt(r.orders) || 0
      })
      return entry
    })

    // Build category map
    const catMap = {}
    byCategory.rows.forEach(r => {
      catMap[r.category || 'Unknown'] = {
        rev: parseFloat(r.rev) || 0,
        excRev: parseFloat(r.exc_rev) || 0,
        orders: { size: parseInt(r.orders) },
        units: parseInt(r.units) || 0
      }
    })

    // Build state map
    const stateMap = {}
    byState.rows.forEach(r => {
      if (!r.state) return
      stateMap[r.state] = {
        rev: parseFloat(r.rev) || 0,
        orders: parseInt(r.orders) || 0,
        cities: { size: parseInt(r.cities) }
      }
    })

    // Build channel map
    const chMap = {}
    byChannel.rows.forEach(r => {
      chMap[r.channel] = {
        rev: parseFloat(r.rev) || 0,
        orders: parseInt(r.orders) || 0,
        qty: parseInt(r.qty) || 0
      }
    })

    // Build order status map
    const orderStatusMap = {}
    byOrderStatus.rows.forEach(r => {
      orderStatusMap[r.order_status || 'Unknown'] = parseInt(r.cnt) || 0
    })

    // Build buckets
    const bucketOrder = ['<₹500','₹500-1K','₹1K-2.5K','₹2.5K-5K','₹5K-10K','₹10K-25K','₹25K+']
    const buckets = Object.fromEntries(bucketOrder.map(k => [k, 0]))
    const bucketRev = Object.fromEntries(bucketOrder.map(k => [k, 0]))
    byOrderValue.rows.forEach(r => {
      buckets[r.bucket] = parseInt(r.cnt) || 0
      bucketRev[r.bucket] = parseFloat(r.rev) || 0
    })

    // Build voucher map
    const voucherMap = {}
    byVoucher.rows.forEach(r => {
      voucherMap[r.voucher_type] = { orders: parseInt(r.orders) || 0, rev: parseFloat(r.rev) || 0 }
    })

    // TAT data
    const tatOrders = []
    tatData.rows.forEach(r => {
      for (let i = 0; i < parseInt(r.cnt); i++) tatOrders.push(Math.round(parseFloat(r.avg_tat)))
    })

    const t = totals.rows[0]
    const totalRev = parseFloat(t.total_rev) || 0
    const totalExcRev = parseFloat(t.total_exc_rev) || 0
    const nOrders = parseInt(t.n_orders) || 0
    const totalQty = parseInt(t.total_qty) || 0
    const nDays = parseInt(t.n_days) || 1
    const nCusts = parseInt(customerStats.rows[0]?.n_custs) || 0
    const repeatCusts = parseInt(customerStats.rows[0]?.repeat_custs) || 0

    // Build sub-category map
    const subCatMap = {}
    bySubCategory.rows.forEach(r => {
      subCatMap[r.sub_category || 'Unknown'] = {
        rev: parseFloat(r.rev) || 0,
        orders: { size: parseInt(r.orders) || 0 }
      }
    })

    const htCount = parseInt(highTicket.rows[0]?.ht_count) || 0
    const htRevAgg = parseFloat(highTicket.rows[0]?.ht_rev) || 0
    const multiItemOrders = parseInt(multiItemStats.rows[0]?.multi_item_orders) || 0

    // Build orders array for top performers table (top 20 only)
    const orders = topOrders.rows.map(r => ({
      orderId: r.order_id,
      rev: parseFloat(r.rev) || 0,
      qty: parseInt(r.qty) || 0,
      items: parseInt(r.qty) || 0,
      channel: r.channel,
      date: r.order_date,
      state: r.state,
      city: r.city,
      orderStatus: r.order_status,
      customerId: r.customer_id,
      voucher: r.voucher_code,
      isRTO: false, isCIR: false, isCancelled: false, isExchange: false
    }))

    res.json({
      source: 'postgres-aggregated',
      totalRev, totalExcRev, totalQty, nOrders, nDays,
      blendedAOV: nOrders ? totalRev / nOrders : 0,
      gstCollected: totalRev - totalExcRev,
      nCusts, repeatCusts,
      uniqueDates: dateSet,
      dailyArr, chMap, catMap, subCatMap, stateMap, orderStatusMap,
      buckets, bucketRev, voucherMap, tatOrders,
      htCount, htRev: htRevAgg, multiItemOrders,
      orders,
      rows: [],
    })
  } catch (err) {
    console.error('[api/bq] Error:', err.message)
    res.status(500).json({ error: err.message })
  }
}

// ── API: manual sync trigger ──────────────────────────────────
app.post('/api/sync', async (req, res) => {
  const days = req.body?.days ?? 7
  syncRecentDays(days).catch(e => console.error('[sync]', e.message))
  res.json({ message: `Syncing last ${days} days in background` })
})

// ── API: wipe all data and re-sync from scratch ───────────────
app.post('/api/wipe-and-resync', async (req, res) => {
  const { from = '2022-01-01', to = todayStr() } = req.body
  res.json({ message: `Wiping all data and re-syncing ${from} → ${to} in background` })
  ;(async () => {
    try {
      console.log('[wipe] Truncating orders and sync_log tables...')
      await pool.query(`TRUNCATE TABLE orders`)
      await pool.query(`TRUNCATE TABLE sync_log`)
      console.log('[wipe] Done. Starting fresh sync...')
    } catch (e) {
      console.error('[wipe] Failed to truncate:', e.message)
      return
    }
    let cur = new Date(from)
    const endDate = new Date(to)
    while (cur <= endDate) {
      const monthStart = cur.toISOString().slice(0, 10)
      const last = new Date(cur.getFullYear(), cur.getMonth() + 1, 0)
      const monthEnd = (last > endDate ? endDate : last).toISOString().slice(0, 10)
      try {
        await syncRange(monthStart, monthEnd)
        console.log(`[history] ✅ ${monthStart} → ${monthEnd} done`)
      } catch (e) {
        console.error(`[history] ❌ ${monthStart} → ${monthEnd} failed:`, e.message)
      }
      cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1)
    }
    console.log('[history] 🎉 Full re-sync complete!')
  })()
})

// ── API: full historical sync month by month ──────────────────
app.post('/api/sync-history', async (req, res) => {
  const { from = '2022-01-01', to = todayStr() } = req.body
  res.json({ message: `Starting historical sync from ${from} to ${to} in background` })
  ;(async () => {
    let cur = new Date(from)
    const endDate = new Date(to)
    while (cur <= endDate) {
      const monthStart = cur.toISOString().slice(0, 10)
      const last = new Date(cur.getFullYear(), cur.getMonth() + 1, 0)
      const monthEnd = (last > endDate ? endDate : last).toISOString().slice(0, 10)
      try {
        await syncRange(monthStart, monthEnd)
        console.log(`[history] ✅ ${monthStart} → ${monthEnd} done`)
      } catch (e) {
        console.error(`[history] ❌ ${monthStart} → ${monthEnd} failed:`, e.message)
      }
      cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1)
    }
    console.log('[history] 🎉 Full historical sync complete!')
  })()
})

// ── API: sync status ──────────────────────────────────────────
app.get('/api/sync-status', async (_req, res) => {
  try {
    const { rows: log } = await pool.query(`SELECT * FROM sync_log ORDER BY synced_at DESC LIMIT 30`)
    const { rows: cnt } = await pool.query(`SELECT COUNT(*) AS total, MIN(order_date) AS min_date, MAX(order_date) AS max_date FROM orders`)
    res.json({ log, orders: cnt[0] })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── Scheduled daily sync at 8:30 AM IST (3:00 AM UTC) ────────
function scheduleDailySync() {
  function msUntilNext8_30_IST() {
    const now = new Date()
    const next = new Date()
    next.setUTCHours(3, 0, 0, 0)
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1)
    return next - now
  }
  const runDailySync = async () => {
    console.log('[scheduler] Daily sync — resyncing last 3 days...')
    try { await syncRecentDays(3) } catch (e) { console.error('[scheduler]', e.message) }
    setTimeout(runDailySync, msUntilNext8_30_IST())
  }
  const ms = msUntilNext8_30_IST()
  console.log(`[scheduler] Daily sync in ${Math.round(ms / 60000)} min`)
  setTimeout(runDailySync, ms)
}

// ── API: export channel data as Excel ────────────────────────
app.post('/api/export-excel', async (req, res) => {
  const { start, end, channel = 'Blinkit' } = req.body
  if (!start || !end) return res.status(400).json({ error: 'Missing start or end date' })
  try {
    const base = buildUnifiedQuery(start, end)
    const sql = `WITH q AS (${base})
SELECT
  CAST(q.OrderDate AS STRING) AS Date,
  q.Channel,
  q.SubChannel,
  q.ChannelAccount,
  q.ProductId AS Item_ID,
  q.ChannelSKUCode AS Channel_SKU,
  q.MasterSKU AS Master_SKU,
  q.Category,
  q.SubCategory,
  q.City,
  q.State,
  q.Country,
  ROUND(q.ItemQty, 0) AS Units_Sold,
  ROUND(q.SellingPrice_Exc_GST, 2) AS Selling_Price_Exc_GST,
  ROUND(q.SellingPrice_Inc_GST, 2) AS Selling_Price_Inc_GST,
  q.GST_Tax_Type_Code AS GST_Rate_Pct,
  ROUND(q.SellingPrice_Inc_GST - q.SellingPrice_Exc_GST, 2) AS GST_Amount,
  ROUND(q.ItemQty * q.SellingPrice_Exc_GST, 2) AS Net_Revenue_Exc_GST,
  ROUND(q.ItemQty * q.SellingPrice_Inc_GST, 2) AS Gross_Revenue_Inc_GST
FROM q
WHERE q.Channel = '${channel.replace(/'/g, "''")}'
ORDER BY q.OrderDate, q.ProductId`

    const [rows] = await bq.query({ query: sql, maximumBytesBilled: '10000000000' })

    const sheetData = rows.map(r => {
      const out = {}
      for (const [k, v] of Object.entries(r)) {
        if (v != null && typeof v === 'object' && v.value !== undefined) out[k] = v.value
        else out[k] = v
      }
      return out
    })

    const ws = XLSX.utils.json_to_sheet(sheetData)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, channel)
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

    const filename = `${channel}_${start}_to_${end}.xlsx`
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.send(buf)
  } catch (err) {
    console.error('[export-excel]', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ── Startup ───────────────────────────────────────────────────
async function start() {
  await initDB().catch(e => console.warn('[db] init skipped (read-only):', e.message))
  const PORT = process.env.PORT || 3001
  app.listen(PORT, () => {
    console.log(`[server] BQ proxy running on port ${PORT}`)
    // Warm the logistics-cost caches immediately, then on a rolling schedule. Its cold path
    // is ~56s (GROUPED alone is 29s of aggregation over 660k rows), so the point is that a
    // real user request never pays it. Fired without await so the port opens right away.
    prewarmLogisticsCost()
  })
  // No background syncs — all data is in Supabase, streamed on demand to stay within 512MB
}

start()
