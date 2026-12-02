#!/usr/bin/env node
// SQL-level proof for adsAttribCTEs (api/_adsSplit.js):
//  1. ads_attr sums back to the fact table for every date x platform (spend/impr/clicks/orders/revenue)
//  2. every product/category-basis row is a real (category, sub-category) pair of the item master
//  3. a day's attribution does not depend on the viewed range (inner window vs a wider window)
//  4. adsCategoryBreakdownSQL product+category rows == adsDailyByCategorySQL summed (same rule)
//   SA_KEY_PATH=... node scripts/ads-split/attrib-check.mjs [inner_start:inner_end outer_start:outer_end]
import { createRequire } from 'module'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(join(ROOT, 'package.json'))
const { BigQuery } = require('@google-cloud/bigquery')
const M = await import(pathToFileURL(join(ROOT, 'api', '_adsSplit.js')).href)
const bq = new BigQuery({ keyFilename: process.env.SA_KEY_PATH, projectId: 'frido-429506' })
const F = '`frido-429506.production.fact_all_platform_ads_report`', IM = '`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master`'
const [inner, outer] = (process.argv.length > 3 ? process.argv.slice(2, 4) : ['2026-10-01:2026-10-31', '2026-09-03:2026-12-01']).map(a => a.split(':'))
const q = async (sql) => (await bq.query({ query: sql }))[0]
let ok = true
const say = (good, msg) => { console.log(`${good ? 'OK  ' : 'FAIL'} ${msg}`); ok = ok && good }

for (const [s, e] of [inner, outer]) {
  const [r] = await q(`WITH ${M.adsAttribCTEs(s, e)},
    a AS (SELECT report_date d, platform p, SUM(spend) sp, SUM(impressions) im, SUM(clicks) cl, SUM(orders) od, SUM(revenue) rv FROM ads_attr GROUP BY 1,2),
    b AS (SELECT report_date d, platform p, SUM(spend) sp, SUM(impressions) im, SUM(clicks) cl, SUM(orders) od, SUM(revenue) rv FROM ${F} WHERE report_date BETWEEN '${s}' AND '${e}' GROUP BY 1,2)
    SELECT COUNT(*) n, COUNTIF(a.d IS NULL OR b.d IS NULL) miss, COUNTIF(ABS(IFNULL(a.sp,0)-IFNULL(b.sp,0))>0.001 OR ABS(IFNULL(a.im,0)-IFNULL(b.im,0))>0.001 OR ABS(IFNULL(a.cl,0)-IFNULL(b.cl,0))>0.001 OR ABS(IFNULL(a.od,0)-IFNULL(b.od,0))>0.001 OR ABS(IFNULL(a.rv,0)-IFNULL(b.rv,0))>0.001) bad, SUM(a.sp) asp, SUM(b.sp) bsp
    FROM a FULL JOIN b ON a.d=b.d AND a.p=b.p`)
  say(!r.miss && !r.bad, `${s}..${e} conservation: ${r.n} date x platform, ${r.bad} off, spend ${Math.round(r.asp)} vs fact ${Math.round(r.bsp)}`)
  const [v] = await q(`WITH ${M.adsAttribCTEs(s, e)}, pairs AS (SELECT DISTINCT IF(LOWER(TRIM(Category_Name)) LIKE '%spare%','others',LOWER(TRIM(Category_Name))) c, IF(LOWER(TRIM(Category_Name)) LIKE '%spare%','others',LOWER(TRIM(Sub_category))) s FROM ${IM} WHERE TRIM(IFNULL(Sub_category,''))!='' AND TRIM(IFNULL(Category_Name,''))!='')
    SELECT COUNTIF(basis!='unattributed' AND (LOWER(category), LOWER(sub_category)) NOT IN (SELECT AS STRUCT c, s FROM pairs)) badpair,
      ROUND(SUM(IF(basis='product',spend,0))) prod, ROUND(SUM(IF(basis='category',spend,0))) cat, ROUND(SUM(IF(basis='unattributed',spend,0))) unattr FROM ads_attr`)
  say(!v.badpair, `${s}..${e} item-master pairs: ${v.badpair} rows not a real pair; product ${v.prod}, category-spread ${v.cat}, unattributed ${v.unattr}`)
}
// 3. range independence
const [ri] = await q(`WITH x AS (${M.adsDailyByCategorySQL(inner[0], inner[1]).replace(/ROUND\((SUM\([a-z]+\)),0\)/g, '$1')}),
  y AS (SELECT * FROM (${M.adsDailyByCategorySQL(outer[0], outer[1]).replace(/ROUND\((SUM\([a-z]+\)),0\)/g, '$1')}) WHERE date BETWEEN '${inner[0]}' AND '${inner[1]}')
  SELECT COUNT(*) n, COUNTIF(x.date IS NULL OR y.date IS NULL OR ABS(x.spend - y.spend) > 0.001) bad FROM x FULL JOIN y ON x.date=y.date AND x.platform=y.platform AND x.category=y.category AND x.sub_category IS NOT DISTINCT FROM y.sub_category`)
say(!ri.bad, `range independence: ${inner.join('..')} viewed alone vs inside ${outer.join('..')}: ${ri.n} rows, ${ri.bad} differ`)
// 4. breakdown == daily summed (product/category rows)
const [bd] = await q(`WITH d AS (SELECT platform, category, sub_category, SUM(spend) sp FROM (${M.adsDailyByCategorySQL(inner[0], inner[1]).replace(/ROUND\((SUM\([a-z]+\)),0\)/g, '$1')}) WHERE sub_category IS NOT NULL GROUP BY 1,2,3),
  b AS (SELECT platform, category, product_name sub_category, SUM(spend) sp FROM (${M.adsCategoryBreakdownSQL(inner[0], inner[1])}) WHERE target_type != 'all' GROUP BY 1,2,3)
  SELECT COUNT(*) n, COUNTIF(d.sp IS NULL OR b.sp IS NULL OR ABS(d.sp-b.sp)>0.001) bad, SUM(d.sp) dsp, SUM(b.sp) bsp FROM d FULL JOIN b ON d.platform=b.platform AND d.category=b.category AND d.sub_category=b.sub_category`)
say(!bd.bad, `breakdown vs daily (${inner.join('..')}): ${bd.n} platform x product rows, ${bd.bad} differ, ${Math.round(bd.dsp)} vs ${Math.round(bd.bsp)}`)
console.log(ok ? 'RESULT: ATTRIBUTION OK' : 'RESULT: FAILURES ABOVE')
