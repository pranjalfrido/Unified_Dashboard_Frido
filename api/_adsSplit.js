// Multi-product ad campaigns — spend split (Dec 2026).
//
// The campaign master (ads_campaign_mapping.master_campaign_mapping_sheet_all_platforms) keeps ONE
// row per campaign. A campaign that advertises several products lists them in product_name
// separated by ", " (and their categories in `category`, same order). The model copies those
// lists into fact_all_platform_ads_report unchanged, so every total-only query (spend, KPIs,
// trends, CAC, P&L raw totals) is untouched by this. Only queries that break spend down by
// product / category need the list resolved into products — they read `ads_split` instead of the
// fact table via withAdsSplit().
//
// ads_split has the fact table's columns. Rows are passed through unchanged, except
// target_type='product' rows whose product_name contains a comma, which become one row per listed
// product with spend / impressions / clicks / orders / revenue multiplied by a weight that sums to
// exactly 1 per source row (so every total is preserved):
//   1. Amazon Sponsored Products / Display — the row's own ASIN (channel_product_id) resolves to
//      its sub-category through the product-id map + item master; if that sub-category is one of
//      the listed products it gets the whole row (exact, no estimate).
//   2. Otherwise daily sales share — each listed product's sales (excl. GST) that day on the same
//      channel (Meta/Google -> Shopify, every other platform -> its own channel) over the listed
//      products' total that day;
//   3. none of them sold that day -> the same ratio over the last 7 days (that day + 6 before);
//   4. still nothing -> equal split.
// Category comes from the list's matching position (the mapping sheet), falling back to the item
// master. Category- and all-targeted rows are not touched here.

const FACT = '`frido-429506.production.fact_all_platform_ads_report`'
const IM = '`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master`'
const PIDMAP = '`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping`'
const SALES = '`frido-429506.production.fact_all_platform_sales_report`'
const COLS = 'report_date, platform, ad_type, account_id, account_name, campaign_id, campaign_name, product_name, category, target_type, ad_group_name, channel_product_id, impressions, clicks, spend, orders, revenue, ctr, cpc, cpm, roas'
const IS_MULTI = "COALESCE(target_type = 'product' AND STRPOS(product_name, ',') > 0, FALSE)"
const SKU_KEY = col => `REGEXP_REPLACE(UPPER(TRIM(${col})), r'[^A-Z0-9-]', '')`
const SALES_CH = col => `CASE WHEN ${col} IN ('Meta','Google') THEN 'Shopify' ELSE ${col} END`

const isoDate = d => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) throw new Error(`adsSplit: bad date ${d}`)
  return d
}

// The CTE list (no leading WITH) ending in `ads_split`.
export function adsSplitCTEs(start, end) {
  const s = isoDate(start), e = isoDate(end)
  return `_as_src AS (SELECT ${COLS} FROM ${FACT} WHERE report_date BETWEEN '${s}' AND '${e}'),
_as_multi AS (SELECT *, FARM_FINGERPRINT(TO_JSON_STRING(STRUCT(report_date, platform, ad_type, account_id, account_name, campaign_id, campaign_name, product_name, category, target_type, ad_group_name, channel_product_id))) AS _rid FROM (SELECT report_date, platform, ad_type, account_id, account_name, campaign_id, campaign_name, product_name, category, target_type, ad_group_name, channel_product_id, SUM(impressions) AS impressions, SUM(clicks) AS clicks, SUM(spend) AS spend, SUM(orders) AS orders, SUM(revenue) AS revenue, ANY_VALUE(ctr) AS ctr, ANY_VALUE(cpc) AS cpc, ANY_VALUE(cpm) AS cpm, ANY_VALUE(roas) AS roas FROM _as_src WHERE ${IS_MULTI} GROUP BY report_date, platform, ad_type, account_id, account_name, campaign_id, campaign_name, product_name, category, target_type, ad_group_name, channel_product_id)),
_as_subcat AS (SELECT LOWER(TRIM(Sub_category)) AS subk, ANY_VALUE(TRIM(Category_Name)) AS cat FROM ${IM} WHERE Sub_category IS NOT NULL AND TRIM(Sub_category) != '' GROUP BY subk),
_as_items AS (SELECT m._rid, TRIM(p) AS item, LOWER(TRIM(p)) AS subk, COALESCE(NULLIF(TRIM(SPLIT(COALESCE(m.category, ''), ',')[SAFE_OFFSET(off)]), ''), sc.cat) AS item_cat FROM _as_multi m CROSS JOIN UNNEST(SPLIT(m.product_name, ',')) AS p WITH OFFSET off LEFT JOIN _as_subcat sc ON sc.subk = LOWER(TRIM(p)) WHERE TRIM(p) != ''),
_as_im AS (SELECT ${SKU_KEY('Product_Code')} AS sku_key, ANY_VALUE(LOWER(TRIM(Sub_category))) AS subk FROM ${IM} WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != '' GROUP BY sku_key),
_as_need AS (SELECT DISTINCT subk FROM _as_items),
_as_sales AS (SELECT s.Channel AS ch, s.OrderDate AS d, im.subk, GREATEST(SUM(s.SellingPrice_Exc_GST), 0) AS rev FROM ${SALES} s JOIN _as_im im ON ${SKU_KEY('s.masterskucode')} = im.sku_key JOIN _as_need n ON n.subk = im.subk WHERE s.OrderDate BETWEEN DATE_SUB(DATE '${s}', INTERVAL 6 DAY) AND '${e}' AND s.Country = 'India' AND s.Channel IN ('Amazon','Flipkart','Shopify','Zepto','Instamart','Myntra','Blinkit') AND NOT (s.Channel = 'Shopify' AND s.OrderId LIKE '%_EX%') GROUP BY ch, d, subk),
_as_pid AS (SELECT productid, ANY_VALUE(IF(masterskucode IS NULL OR TRIM(masterskucode) IN ('', 'not found'), sellerskucode, masterskucode)) AS sku FROM ${PIDMAP} WHERE channelname LIKE 'Amazon%' GROUP BY productid),
_as_hit AS (SELECT DISTINCT m._rid, im.subk AS hit_subk FROM _as_multi m JOIN _as_pid p ON p.productid = m.channel_product_id JOIN _as_im im ON ${SKU_KEY('p.sku')} = im.sku_key JOIN _as_items i ON i._rid = m._rid AND i.subk = im.subk WHERE m.platform = 'Amazon' AND m.ad_type IN ('Sponsored Products', 'Sponsored Display')),
_as_rev AS (SELECT i._rid, i.item, i.subk, i.item_cat, SUM(IF(sl.d = m.report_date, sl.rev, 0)) AS day_rev, SUM(COALESCE(sl.rev, 0)) AS wk_rev FROM _as_items i JOIN _as_multi m ON m._rid = i._rid LEFT JOIN _as_sales sl ON sl.ch = ${SALES_CH('m.platform')} AND sl.subk = i.subk AND sl.d BETWEEN DATE_SUB(m.report_date, INTERVAL 6 DAY) AND m.report_date GROUP BY i._rid, i.item, i.subk, i.item_cat),
_as_wt AS (SELECT r._rid, r.item, r.item_cat, CASE WHEN h._rid IS NOT NULL THEN IF(r.subk = h.hit_subk, 1, 0) WHEN SUM(r.day_rev) OVER w > 0 THEN r.day_rev / SUM(r.day_rev) OVER w WHEN SUM(r.wk_rev) OVER w > 0 THEN r.wk_rev / SUM(r.wk_rev) OVER w ELSE 1 / COUNT(*) OVER w END AS wt FROM _as_rev r LEFT JOIN (SELECT _rid, ANY_VALUE(hit_subk) AS hit_subk FROM _as_hit GROUP BY _rid) h ON h._rid = r._rid WINDOW w AS (PARTITION BY r._rid)),
ads_split AS (SELECT ${COLS} FROM _as_src WHERE NOT ${IS_MULTI} UNION ALL SELECT m.report_date, m.platform, m.ad_type, m.account_id, m.account_name, m.campaign_id, m.campaign_name, w.item AS product_name, w.item_cat AS category, m.target_type, m.ad_group_name, m.channel_product_id, m.impressions * w.wt AS impressions, m.clicks * w.wt AS clicks, m.spend * w.wt AS spend, m.orders * w.wt AS orders, m.revenue * w.wt AS revenue, m.ctr, m.cpc, m.cpm, m.roas FROM _as_multi m JOIN _as_wt w ON w._rid = m._rid)`
}

// Point a query at ads_split instead of the fact table. The query's own date filter still
// applies; start/end only bound the split's scan (pass the same window the query uses).
export function withAdsSplit(sql, start, end) {
  if (!sql.includes(FACT)) throw new Error('withAdsSplit: query does not read the ads fact table')
  const body = sql.split(FACT).join('ads_split')
  const ctes = adsSplitCTEs(start, end)
  return /^\s*WITH\s/i.test(body) ? body.replace(/^\s*WITH\s/i, `WITH ${ctes}, `) : `WITH ${ctes} ${body}`
}
