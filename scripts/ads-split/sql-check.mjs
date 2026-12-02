#!/usr/bin/env node
// SQL-level proof for api/_adsSplit.js: for each window, ads_split vs the fact table must agree on
// spend / impressions / clicks / orders / revenue for every date x platform x campaign (no
// rounding here — exact to 0.001), and no comma-list product rows may remain.
//   SA_KEY_PATH=... node scripts/ads-split/sql-check.mjs [start:end ...]
import { createRequire } from 'module'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(join(ROOT, 'package.json'))
const { BigQuery } = require('@google-cloud/bigquery')
const { adsSplitCTEs } = await import(pathToFileURL(join(ROOT, 'api', '_adsSplit.js')).href)
const bq = new BigQuery({ keyFilename: process.env.SA_KEY_PATH, projectId: 'frido-429506' })
const F='`frido-429506.production.fact_all_platform_ads_report`'
const args = process.argv.slice(2).map(a => a.split(':'))
for (const [s,e] of (args.length ? args : [['2026-12-01','2026-12-01'],['2026-11-01','2026-11-30'],['2026-09-01','2026-11-30'],['2026-06-01','2026-12-01']])) {
  const q = `WITH ${adsSplitCTEs(s,e)},
  a AS (SELECT report_date, platform, campaign_name, SUM(spend) sp, SUM(impressions) im, SUM(clicks) cl, SUM(orders) od, SUM(revenue) rv FROM ads_split GROUP BY 1,2,3),
  b AS (SELECT report_date, platform, campaign_name, SUM(spend) sp, SUM(impressions) im, SUM(clicks) cl, SUM(orders) od, SUM(revenue) rv FROM ${F} WHERE report_date BETWEEN '${s}' AND '${e}' GROUP BY 1,2,3)
  SELECT COUNT(*) n, COUNTIF(a.report_date IS NULL OR b.report_date IS NULL) missing,
    COUNTIF(ABS(COALESCE(a.sp,0)-COALESCE(b.sp,0))>0.001 OR ABS(COALESCE(a.im,0)-COALESCE(b.im,0))>0.001 OR ABS(COALESCE(a.cl,0)-COALESCE(b.cl,0))>0.001 OR ABS(COALESCE(a.od,0)-COALESCE(b.od,0))>0.001 OR ABS(COALESCE(a.rv,0)-COALESCE(b.rv,0))>0.001) mism,
    ROUND(SUM(a.sp),2) split_sp, ROUND(SUM(b.sp),2) fact_sp, ROUND(MAX(ABS(COALESCE(a.sp,0)-COALESCE(b.sp,0))),6) max_diff
  FROM a FULL JOIN b ON a.report_date=b.report_date AND a.platform=b.platform AND a.campaign_name IS NOT DISTINCT FROM b.campaign_name`
  const q2 = `WITH ${adsSplitCTEs(s,e)} SELECT COUNTIF(STRPOS(product_name, ',')>0 AND target_type='product') left_multi, ROUND(SUM(IF(campaign_name IN (SELECT campaign_name FROM _as_multi), spend, 0))) multi_spend, (SELECT COUNT(*) FROM _as_multi) multi_rows, (SELECT COUNT(DISTINCT _rid) FROM _as_hit) asin_hits FROM ads_split`
  try { const t=Date.now(); const [r]=await bq.query(q); const [r2]=await bq.query(q2); console.log(s,e,JSON.stringify(r[0]),JSON.stringify(r2[0]), (Date.now()-t)+'ms') } catch(err){ console.log(s,e,'ERR',err.message) }
}
