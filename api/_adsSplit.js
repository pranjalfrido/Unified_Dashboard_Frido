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

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Product attribution at DAY grain (Dec 2026) — the ONE rule every product / category view of ad
// spend uses, so the Ads tab (live API path AND the 90-day static-cache path, which re-slices
// daily rows in the browser) and the P&L all agree for any date range:
//   product rows   -> their sub-category; category = the row's category when that (category,
//                     sub-category) pair exists in the item master, else the sub-category's main
//                     category. Unknown sub-category -> unattributed.
//   category rows  -> spread over that category's sub-categories by each one's sales (excl. GST)
//                     that day on the same channel; none that day -> last 7 days; none -> last 30
//                     days; still none -> unattributed. (Trailing windows only, so a day's split
//                     never depends on the date range being viewed.)
//   all / blank / unattributed -> basis 'unattributed' (the Ads tab's "not linked to a product"
//                     line; the P&L spreads it by revenue share as before).
// ads_attr: report_date, platform, basis ('product' | 'category' | 'unattributed'), category,
// sub_category, spend, impressions, clicks, orders, revenue. Sums back exactly to the fact table.
export function adsAttribCTEs(start, end) {
  const s = isoDate(start), e = isoDate(end)
  return `${adsSplitCTEs(s, e)},
_at_imrows AS (SELECT LOWER(TRIM(Category_Name)) AS catk, TRIM(Category_Name) AS cat, LOWER(TRIM(Sub_category)) AS subk, TRIM(Sub_category) AS sub FROM ${IM} WHERE Sub_category IS NOT NULL AND Category_Name IS NOT NULL AND TRIM(Sub_category) != '' AND TRIM(Category_Name) != ''),
_at_pairs AS (SELECT DISTINCT catk, subk FROM _at_imrows),
_at_catname AS (SELECT catk, ANY_VALUE(cat) AS cat FROM _at_imrows GROUP BY catk),
_at_subname AS (SELECT subk, ANY_VALUE(sub) AS sub, APPROX_TOP_COUNT(catk, 1)[OFFSET(0)].value AS main_catk FROM _at_imrows GROUP BY subk),
_at_prod AS (SELECT a.report_date, a.platform, LOWER(TRIM(a.product_name)) AS subk, TRIM(a.product_name) AS sub, LOWER(TRIM(a.category)) AS rcatk, TRIM(a.category) AS rcat, a.spend, a.impressions, a.clicks, a.orders, a.revenue FROM ads_split a WHERE COALESCE(a.target_type = 'product', FALSE)),
_at_prod_res AS (SELECT p.report_date, p.platform, IF(sn.subk IS NULL, 'unattributed', 'product') AS basis, IF(sn.subk IS NULL, NULL, IF(pr.catk IS NOT NULL, p.rcat, mc.cat)) AS category, IF(sn.subk IS NULL, NULL, p.sub) AS sub_category, p.spend, p.impressions, p.clicks, p.orders, p.revenue FROM _at_prod p LEFT JOIN _at_subname sn ON sn.subk = p.subk LEFT JOIN _at_pairs pr ON pr.catk = p.rcatk AND pr.subk = p.subk LEFT JOIN _at_catname mc ON mc.catk = sn.main_catk),
_at_cr AS (SELECT a.report_date, a.platform, ${SALES_CH('a.platform')} AS ch, LOWER(TRIM(a.product_name)) AS catk, SUM(a.spend) AS spend, SUM(a.impressions) AS impressions, SUM(a.clicks) AS clicks, SUM(a.orders) AS orders, SUM(a.revenue) AS revenue FROM ads_split a WHERE COALESCE(a.target_type = 'category', FALSE) GROUP BY a.report_date, a.platform, ch, catk),
_at_imsku AS (SELECT ${SKU_KEY('Product_Code')} AS sku_key, ANY_VALUE(LOWER(TRIM(Category_Name))) AS catk, ANY_VALUE(LOWER(TRIM(Sub_category))) AS subk FROM ${IM} WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != '' AND Sub_category IS NOT NULL AND TRIM(Sub_category) != '' AND Category_Name IS NOT NULL AND TRIM(Category_Name) != '' GROUP BY sku_key),
_at_cs AS (SELECT s.Channel AS ch, s.OrderDate AS d, im.catk, im.subk, GREATEST(SUM(s.SellingPrice_Exc_GST), 0) AS rev FROM ${SALES} s JOIN _at_imsku im ON ${SKU_KEY('s.masterskucode')} = im.sku_key WHERE s.OrderDate BETWEEN DATE_SUB(DATE '${s}', INTERVAL 29 DAY) AND '${e}' AND s.Country = 'India' AND s.Channel IN ('Amazon','Flipkart','Shopify','Zepto','Instamart','Myntra','Blinkit') AND NOT (s.Channel = 'Shopify' AND s.OrderId LIKE '%_EX%') AND im.catk IN (SELECT catk FROM _at_cr) GROUP BY ch, d, catk, subk),
_at_cc AS (SELECT r.report_date, r.platform, r.catk, c.subk, SUM(IF(c.d = r.report_date, c.rev, 0)) AS dr, SUM(IF(c.d >= DATE_SUB(r.report_date, INTERVAL 6 DAY), c.rev, 0)) AS wr, SUM(c.rev) AS mr FROM _at_cr r JOIN _at_cs c ON c.ch = r.ch AND c.catk = r.catk AND c.d BETWEEN DATE_SUB(r.report_date, INTERVAL 29 DAY) AND r.report_date GROUP BY r.report_date, r.platform, r.catk, c.subk),
_at_cw AS (SELECT report_date, platform, catk, subk, CASE WHEN SUM(dr) OVER w > 0 THEN dr / SUM(dr) OVER w WHEN SUM(wr) OVER w > 0 THEN wr / SUM(wr) OVER w WHEN SUM(mr) OVER w > 0 THEN mr / SUM(mr) OVER w ELSE 0 END AS wt FROM _at_cc WINDOW w AS (PARTITION BY report_date, platform, catk)),
_at_cat_res AS (SELECT r.report_date, r.platform, IF(w.wt IS NULL, 'unattributed', 'category') AS basis, IF(w.wt IS NULL, NULL, cn.cat) AS category, IF(w.wt IS NULL, NULL, sn.sub) AS sub_category, r.spend * COALESCE(w.wt, 1) AS spend, r.impressions * COALESCE(w.wt, 1) AS impressions, r.clicks * COALESCE(w.wt, 1) AS clicks, r.orders * COALESCE(w.wt, 1) AS orders, r.revenue * COALESCE(w.wt, 1) AS revenue FROM _at_cr r LEFT JOIN (SELECT * FROM _at_cw WHERE wt > 0) w ON w.report_date = r.report_date AND w.platform = r.platform AND w.catk = r.catk LEFT JOIN _at_catname cn ON cn.catk = r.catk LEFT JOIN _at_subname sn ON sn.subk = w.subk),
_at_rest AS (SELECT a.report_date, a.platform, 'unattributed' AS basis, CAST(NULL AS STRING) AS category, CAST(NULL AS STRING) AS sub_category, a.spend, a.impressions, a.clicks, a.orders, a.revenue FROM ads_split a WHERE NOT COALESCE(a.target_type IN ('product', 'category'), FALSE)),
ads_attr AS (SELECT report_date, platform, basis, IF(LOWER(category) LIKE '%spare%', 'Others', category) AS category, IF(LOWER(category) LIKE '%spare%', 'Others', sub_category) AS sub_category, spend, impressions, clicks, orders, revenue FROM (SELECT * FROM _at_prod_res UNION ALL SELECT * FROM _at_cat_res UNION ALL SELECT * FROM _at_rest))`
}

// Daily ad spend by category / sub-category (Ads trend slicer, the Ads tab's cached category &
// product tables, P&L daily spend lines). Unattributed spend: category 'Others', no sub-category.
// Spend keeps paise: category spend is spread over many product rows, and whole-rupee rounding per
// row would make a day's rows drift a few rupees off the day's real total.
export function adsDailyByCategorySQL(start, end) {
  return `WITH ${adsAttribCTEs(start, end)} SELECT CAST(report_date AS STRING) AS date, platform, COALESCE(category, 'Others') AS category, sub_category, ROUND(SUM(spend),2) AS spend, ROUND(SUM(impressions),0) AS impressions, ROUND(SUM(clicks),0) AS clicks, ROUND(SUM(orders),0) AS orders FROM ads_attr WHERE report_date BETWEEN '${isoDate(start)}' AND '${isoDate(end)}' GROUP BY date, platform, category, sub_category`
}

// Ad spend by product over the range (Ads tab live category & product tables, P&L per-product
// marketing spend). product / category rows = the same day-grain attribution summed over the
// range (identical to summing adsDailyByCategory); unattributed spend is spread over every
// sub-category by its revenue share on that channel for the range (target_type 'all' — the Ads
// tab shows it as one "not linked to a product" line; the P&L allocates it), exactly as before —
// except that a channel with no sales yet in the range (Flipkart/Myntra report late) now keeps that
// spend as one unspread row instead of silently dropping it.
export function adsCategoryBreakdownSQL(start, end) {
  const s = isoDate(start), e = isoDate(end)
  return `WITH ${adsAttribCTEs(s, e)},
im AS (SELECT DISTINCT LOWER(TRIM(Category_Name)) AS cat_key, CASE WHEN LOWER(TRIM(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE Category_Name END AS Category_Name, LOWER(TRIM(Sub_category)) AS subcat_key, CASE WHEN LOWER(TRIM(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE Sub_category END AS Sub_category FROM ${IM} WHERE Sub_category IS NOT NULL AND Category_Name IS NOT NULL AND TRIM(Sub_category) != '' AND TRIM(Category_Name) != ''),
sales_rev_raw AS (SELECT s.Channel AS sales_platform, LOWER(TRIM(s.Category)) AS cat_key, LOWER(TRIM(s.SubCategory)) AS subcat_key, SUM(s.SellingPrice_Exc_GST) AS revenue FROM ${SALES} s WHERE s.OrderDate BETWEEN '${s}' AND '${e}' AND s.Channel IN ('Amazon','Flipkart','Shopify','Zepto','Instamart','Myntra','Blinkit') AND s.Country = 'India' AND NOT (s.Channel = 'Shopify' AND s.OrderId LIKE '%_EX%') GROUP BY sales_platform, cat_key, subcat_key),
sales_rev AS (SELECT sr.* FROM sales_rev_raw sr JOIN im ON im.cat_key = sr.cat_key AND im.subcat_key = sr.subcat_key),
platform_total_rev AS (SELECT sales_platform, SUM(revenue) AS total_rev FROM sales_rev GROUP BY sales_platform),
attributed AS (SELECT platform, basis AS target_type, sub_category AS product_name, category, spend FROM ads_attr WHERE basis IN ('product', 'category')),
all_bucket AS (SELECT platform, ${SALES_CH('platform')} AS sales_platform, SUM(spend) AS spend FROM ads_attr WHERE basis = 'unattributed' GROUP BY platform, sales_platform),
all_attributed AS (SELECT ab.platform, 'all' AS target_type, im.Sub_category AS product_name, im.Category_Name AS category, ab.spend * SAFE_DIVIDE(COALESCE(sr.revenue,0), NULLIF(ptr.total_rev,0)) AS spend FROM all_bucket ab JOIN im ON TRUE LEFT JOIN sales_rev sr ON sr.sales_platform = ab.sales_platform AND sr.subcat_key = im.subcat_key AND sr.cat_key = im.cat_key LEFT JOIN platform_total_rev ptr ON ptr.sales_platform = ab.sales_platform WHERE ptr.total_rev > 0),
all_unspread AS (SELECT ab.platform, 'all' AS target_type, CAST(NULL AS STRING) AS product_name, CAST(NULL AS STRING) AS category, ab.spend FROM all_bucket ab LEFT JOIN platform_total_rev ptr ON ptr.sales_platform = ab.sales_platform WHERE COALESCE(ptr.total_rev, 0) <= 0),
combined AS (SELECT * FROM attributed UNION ALL SELECT * FROM all_attributed UNION ALL SELECT * FROM all_unspread)
SELECT platform, target_type, product_name, category, SUM(spend) AS spend, 0 AS orders, 0 AS revenue, 0 AS clicks, 0 AS impressions, 0 AS ctr, 0 AS cpc, 0 AS roas FROM combined GROUP BY platform, target_type, product_name, category ORDER BY platform, spend DESC LIMIT 20000`
}
