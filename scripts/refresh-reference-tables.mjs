// Runs hourly in GitHub Actions (precompute-inventory.yml) — rebuilds two small, precomputed
// reference tables so buildQuery() (api/_bq.js) can read them with a cheap table scan instead of
// re-deriving item_master / pincode_master / city_name_master from the raw source tables on every
// one of the ~300 queries api/bq.js fires per request. Same GROUP BY / dedup / normalization logic
// as the inline CTEs in api/_bq.js's buildQuery() — keep both in sync if either changes.
//
// Source tables are ~2 MB each; these precomputed tables are the same size (same row count, just
// pre-aggregated), so a scan of them costs a small fraction of what re-deriving from the 55-column
// raw table did each time. Refreshed every hour by this same workflow that already runs hourly, so
// a change to the raw Frido_Item_Master__frido_item_sku_master or pincode_city_master tables shows
// up here within at most ~1 hour (next hourly run).

import { BigQuery } from '@google-cloud/bigquery'
import { writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'

function getBQ() {
  if (process.env.GCP_SA_KEY) {
    const keyPath = join(tmpdir(), 'sa_key.json')
    writeFileSync(keyPath, process.env.GCP_SA_KEY)
    return new BigQuery({ keyFilename: keyPath, projectId: 'frido-429506' })
  }
  return new BigQuery({ keyFilename: join(dirname(fileURLToPath(import.meta.url)), '..', 'sa_key.json'), projectId: 'frido-429506' })
}

const bq = getBQ()

async function run(label, sql) {
  const t0 = Date.now()
  const [job] = await bq.createQueryJob({ query: sql })
  await job.getQueryResults()
  const [metadata] = await job.getMetadata()
  const bytes = Number(metadata.statistics?.query?.totalBytesProcessed || 0)
  console.log(`✓ ${label}: ${((Date.now() - t0) / 1000).toFixed(1)}s, ${(bytes / 1024 / 1024).toFixed(2)} MB scanned`)
}

// item_master — same logic as buildQuery()'s item_master CTE (api/_bq.js lines ~517-550).
await run('item_master_cache', `
CREATE OR REPLACE TABLE \`frido-429506.production.item_master_cache\` AS
SELECT
  REGEXP_REPLACE(UPPER(TRIM(Product_Code)), r'[^A-Z0-9-]', '') AS sku_key,
  CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(Category_Name) END AS Category_Name,
  CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(Sub_category) END AS Sub_category,
  SAFE_CAST(NULLIF(TRIM(ANY_VALUE(GST_Tax_Type_Code)), '') AS FLOAT64) AS GST_Rate,
  SAFE_CAST(NULLIF(TRIM(ANY_VALUE(Weight_gms)), '') AS FLOAT64) AS Weight_gms,
  SAFE_DIVIDE(
    SAFE_CAST(NULLIF(TRIM(ANY_VALUE(Length_mm)), '') AS FLOAT64) / 10
      * SAFE_CAST(NULLIF(TRIM(ANY_VALUE(Width_mm)), '') AS FLOAT64) / 10
      * SAFE_CAST(NULLIF(TRIM(ANY_VALUE(Height_mm)), '') AS FLOAT64) / 10,
    5000
  ) * 1000 AS Volumetric_Weight_gms
FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != ''
GROUP BY sku_key
`)

// pincode_master — same logic as buildQuery()'s pincode_master CTE (api/_bq.js lines ~502-505).
await run('pincode_master_cache', `
CREATE OR REPLACE TABLE \`frido-429506.production.pincode_master_cache\` AS
SELECT DISTINCT CAST(Pincode AS STRING) AS pincode, City_L1, City_L2, State, Region, City_Tier, Tier_Label, Is_Metro_City
FROM \`frido-429506.production.pincode_city_master\`
`)

// city_name_master — same logic as buildQuery()'s city_name_master CTE (api/_bq.js lines ~506-516).
await run('city_name_master_cache', `
CREATE OR REPLACE TABLE \`frido-429506.production.city_name_master_cache\` AS
SELECT City_L1, ANY_VALUE(City_L2) AS City_L2, ANY_VALUE(State) AS State, ANY_VALUE(Region) AS Region,
       ANY_VALUE(City_Tier) AS City_Tier, ANY_VALUE(Tier_Label) AS Tier_Label, ANY_VALUE(Is_Metro_City) AS Is_Metro_City
FROM \`frido-429506.production.pincode_city_master\`
GROUP BY City_L1
`)

console.log('✓ Reference-table cache refresh complete')
