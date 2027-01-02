import { BigQuery } from '@google-cloud/bigquery'
import pkg from 'pg'
const { Pool } = pkg

const bq = new BigQuery({ keyFilename: './sa_key.json', projectId: 'frido-429506' })
// The Supabase connection string comes only from the environment (GitHub secret SUPABASE_URL in
// .github/workflows/precompute-inventory.yml; .env locally). Never write it into this file.
const connectionString = process.env.SUPABASE_URL
if (!connectionString) {
  console.error('export_to_supabase: SUPABASE_URL is not set. Set the SUPABASE_URL secret (GitHub) or SUPABASE_URL in .env (local) to the Supabase pooler connection string.')
  process.exit(1)
}
const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
  max: 3,
})

async function bulkLoad(db, tableName, rows, cols, params, batchSize = 500) {
  await db.query(`TRUNCATE ${tableName}`)
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize)
    const n = cols.length
    const values = batch.map((_, j) => `(${cols.map((_, k) => `$${j*n+k+1}`).join(',')})`).join(',')
    const flat = batch.flatMap(params)
    await db.query(`INSERT INTO ${tableName} VALUES ${values} ON CONFLICT DO NOTHING`, flat)
    console.log(`  ${tableName}: ${Math.min(i+batchSize, rows.length)}/${rows.length}`)
  }
  console.log(`${tableName} loaded ✅`)
}

async function run() {
  const db = await pool.connect()
  try {
    console.log('Creating tables...')
    await db.query(`
      CREATE TABLE IF NOT EXISTS item_master (
        product_code TEXT PRIMARY KEY,
        category_name TEXT, sub_category TEXT, lead_time TEXT,
        product_source TEXT, sku_first_sales_date TEXT, type TEXT,
        name TEXT
      )`)
    // name: sku_master.Name — added 2026-10-15 so Tally-product-name -> SKU joins (via sku_mapping)
    // can also show the product's real name, not just category/sub_category.
    await db.query(`ALTER TABLE item_master ADD COLUMN IF NOT EXISTS name TEXT`)
    await db.query(`
      CREATE TABLE IF NOT EXISTS sku_mapping (
        productid TEXT PRIMARY KEY, masterskucode TEXT
      )`)
    await db.query(`
      CREATE TABLE IF NOT EXISTS inv_snapshot (
        item_sku_code TEXT, facility TEXT, updated TIMESTAMPTZ, inventory FLOAT, inventory_blocked FLOAT,
        PRIMARY KEY (item_sku_code, facility)
      )`)
    // rtd_invt/raw_invt/raw_blocked_invt: Vadgaon_OPS's shelf-substring-based RTD/Raw split
    // (0 for every other facility, which keeps using computeRowInventory's pack-qty heuristic
    // instead) — added after inv_snapshot's original creation, so migrate existing deployments.
    await db.query(`ALTER TABLE inv_snapshot ADD COLUMN IF NOT EXISTS rtd_invt FLOAT`)
    await db.query(`ALTER TABLE inv_snapshot ADD COLUMN IF NOT EXISTS raw_invt FLOAT`)
    await db.query(`ALTER TABLE inv_snapshot ADD COLUMN IF NOT EXISTS raw_blocked_invt FLOAT`)
    await db.query(`
      CREATE TABLE IF NOT EXISTS sales_window (
        id SERIAL PRIMARY KEY,
        final_sku TEXT, facility TEXT, state TEXT, channel TEXT, order_date DATE, qty FLOAT
      )`)
    await db.query(`
      CREATE TABLE IF NOT EXISTS sales_90d (
        final_sku TEXT PRIMARY KEY, last_sale_date DATE, qty_90d FLOAT
      )`)
    await db.query(`
      CREATE TABLE IF NOT EXISTS shopify_inv (
        sku TEXT PRIMARY KEY, available FLOAT
      )`)
    await db.query(`
      CREATE TABLE IF NOT EXISTS facility_master (
        facility TEXT PRIMARY KEY, facility2 TEXT, location TEXT,
        fcs_status_for_invt TEXT, facility_type TEXT, store_location TEXT
      )`)
    await db.query(`
      CREATE TABLE IF NOT EXISTS state_region_nearest_wh (
        shipping_address_state TEXT PRIMARY KEY, region TEXT, nearest_wh TEXT
      )`)
    await db.query(`
      CREATE TABLE IF NOT EXISTS uc_channel_desc (
        uniware_channels TEXT PRIMARY KEY, unified_channel TEXT, unified_channel2 TEXT,
        channel_description TEXT, flex_location TEXT
      )`)
    // Packaging SKU master — synced from the Sheet-backed BigQuery table (all columns arrive as
    // STRING since it's a Sheet import; numeric fields are cast on read by the consuming page/API,
    // not here, since the sheet is still being actively filled in and values may be blank).
    await db.query(`
      CREATE TABLE IF NOT EXISTS packaging_sku_master (
        packaging_sku TEXT PRIMARY KEY, packaging_type TEXT, packaging_name TEXT,
        length_cm TEXT, breadth_cm TEXT, height_cm TEXT, vol_weight_gm TEXT,
        cost_per_unit TEXT, vendor TEXT, is_active TEXT, linked_product TEXT, uom TEXT
      )`)
    console.log('Tables created ✅')

    // Fetch all from BQ in parallel
    console.log('Fetching from BQ in parallel...')
    const [
      [itemRows], [skuRows], [invRows], [salesRows], [last90Rows], [shopifyRows],
      [facilityRows], [regionRows], [channelRows], [packagingSkuRows],
    ] = await Promise.all([
      bq.query({ query: `SELECT Product_Code, Category_Name, Sub_category, Lead_Time, Product_Source, SKU_First_Sales_Date, Type, Name FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\` WHERE Type IS NULL OR UPPER(TRIM(Type)) != 'BUNDLE'` }),
      bq.query({ query: `SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\` WHERE TRIM(masterskucode) NOT IN ('', 'not found')` }),
      bq.query({ query: `SELECT ItemSkuCode, Facility, MAX(Updated) AS Updated, SUM(Inventory) AS Inventory, SUM(InventoryBlocked) AS InventoryBlocked, SUM(RtdInvt) AS RtdInvt, SUM(RawInvt) AS RawInvt, SUM(RawBlockedInvt) AS RawBlockedInvt FROM \`frido-429506.production.shelfwise_inventory_corrected\` GROUP BY ItemSkuCode, Facility` }),
      bq.query({ query: `SELECT final_sku, Facility, state, channel, order_date, qty FROM \`frido-429506.production.inventory_sales_window\`` }),
      bq.query({ query: `SELECT final_sku, last_sale_date, qty_90d FROM \`frido-429506.production.inventory_sales_90d\`` }),
      bq.query({ query: `SELECT sku, available FROM \`frido-429506.production.inventory_shopify_hourly\`` }),
      bq.query({ query: `SELECT Facility, Facility2, Location, FCs_Status_for_Invt, FacilityType, Store_Location FROM \`frido-429506.inventory_sales_allocation.facility_master\`` }),
      bq.query({ query: `SELECT shipping_address_state, region, nearest_wh FROM \`frido-429506.inventory_sales_allocation.state_region_nearest_wh\`` }),
      bq.query({ query: `SELECT uniware_channels, unified_channel, unified_channel2, channel_description, Flex_Location FROM \`frido-429506.inventory_sales_allocation.uc_channel_desc\`` }),
      bq.query({ query: `SELECT packaging_sku, packaging_type, packaging_name, length_cm, breadth_cm, height_cm, vol_weight_gm, cost_per_unit, vendor, isActive, linked_product, UOM FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__packaging_sku_master\` WHERE packaging_sku IS NOT NULL AND TRIM(packaging_sku) != ''` }),
    ])
    console.log(`Fetched: item_master=${itemRows.length}, sku_mapping=${skuRows.length}, inv_snapshot=${invRows.length}, sales_window=${salesRows.length}, sales_90d=${last90Rows.length}, shopify=${shopifyRows.length}, facility_master=${facilityRows.length}, state_region=${regionRows.length}, channel_desc=${channelRows.length}, packaging_sku_master=${packagingSkuRows.length}`)

    await bulkLoad(db, 'item_master', itemRows, ['a','b','c','d','e','f','g','h'],
      r => [r.Product_Code||null, r.Category_Name||null, r.Sub_category||null, String(r.Lead_Time??''), r.Product_Source||null, r.SKU_First_Sales_Date||null, r.Type||null, r.Name||null])

    await bulkLoad(db, 'sku_mapping', skuRows, ['a','b'],
      r => [r.productid||null, r.masterskucode||null])

    await bulkLoad(db, 'inv_snapshot', invRows, ['a','b','c','d','e','f','g','h'],
      r => [r.ItemSkuCode||null, r.Facility||null, r.Updated?.value||r.Updated||null, r.Inventory??null, r.InventoryBlocked??null, r.RtdInvt??null, r.RawInvt??null, r.RawBlockedInvt??null], 1000)

    await db.query('TRUNCATE sales_window RESTART IDENTITY')
    for (let i = 0; i < salesRows.length; i += 1000) {
      const batch = salesRows.slice(i, i + 1000)
      const values = batch.map((_, j) => `($${j*5+1},$${j*5+2},$${j*5+3},$${j*5+4},$${j*5+5})`).join(',')
      const flat = batch.flatMap(r => [r.final_sku||null, r.Facility||null, r.state||null, r.channel||null, r.order_date?.value||r.order_date||null])
      await db.query(`INSERT INTO sales_window(final_sku,facility,state,channel,order_date) VALUES ${values}`, flat)
      console.log(`  sales_window: ${Math.min(i+1000, salesRows.length)}/${salesRows.length}`)
    }
    // qty column — add separately since it was omitted above; redo properly:
    await db.query('TRUNCATE sales_window RESTART IDENTITY')
    for (let i = 0; i < salesRows.length; i += 1000) {
      const batch = salesRows.slice(i, i + 1000)
      const values = batch.map((_, j) => `($${j*6+1},$${j*6+2},$${j*6+3},$${j*6+4},$${j*6+5},$${j*6+6})`).join(',')
      const flat = batch.flatMap(r => [r.final_sku||null, r.Facility||null, r.state||null, r.channel||null, r.order_date?.value||r.order_date||null, r.qty??null])
      await db.query(`INSERT INTO sales_window(final_sku,facility,state,channel,order_date,qty) VALUES ${values}`, flat)
      console.log(`  sales_window: ${Math.min(i+1000, salesRows.length)}/${salesRows.length}`)
    }
    console.log('sales_window loaded ✅')

    await bulkLoad(db, 'sales_90d', last90Rows, ['a','b','c'],
      r => [r.final_sku||null, r.last_sale_date?.value||r.last_sale_date||null, r.qty_90d??null])

    await bulkLoad(db, 'shopify_inv', shopifyRows, ['a','b'],
      r => [r.sku||null, r.available??null])

    await bulkLoad(db, 'facility_master', facilityRows, ['a','b','c','d','e','f'],
      r => [r.Facility||null, r.Facility2||null, r.Location||null, r.FCs_Status_for_Invt||null, r.FacilityType||null, r.Store_Location||null])

    await bulkLoad(db, 'state_region_nearest_wh', regionRows, ['a','b','c'],
      r => [r.shipping_address_state||null, r.region||null, r.nearest_wh||null])

    await bulkLoad(db, 'uc_channel_desc', channelRows, ['a','b','c','d','e'],
      r => [r.uniware_channels||null, r.unified_channel||null, r.unified_channel2||null, r.channel_description||null, r.Flex_Location||null])

    // Dedupe by packaging_sku (sheet currently has ~31 duplicate SKU rows, confirmed 2026-10-11,
    // user is cleaning these up separately) — keep the LAST occurrence so a later row in the sheet
    // (presumably the more recent edit) wins rather than silently failing the PK insert.
    const packagingSkuMap = new Map()
    for (const r of packagingSkuRows) {
      const sku = (r.packaging_sku || '').trim()
      if (sku) packagingSkuMap.set(sku, r)
    }
    const dedupedPackagingSkuRows = [...packagingSkuMap.values()]
    if (dedupedPackagingSkuRows.length !== packagingSkuRows.length) {
      console.log(`  packaging_sku_master: ${packagingSkuRows.length - dedupedPackagingSkuRows.length} duplicate SKU row(s) collapsed`)
    }
    await bulkLoad(db, 'packaging_sku_master', dedupedPackagingSkuRows, ['a','b','c','d','e','f','g','h','i','j','k','l'],
      r => [r.packaging_sku.trim(), r.packaging_type||null, r.packaging_name||null, r.length_cm||null, r.breadth_cm||null, r.height_cm||null, r.vol_weight_gm||null, r.cost_per_unit||null, r.vendor||null, r.isActive||null, r.linked_product||null, r.UOM||null])

    console.log('\n✅ All done!')
  } finally {
    db.release()
    await pool.end()
  }
}

run().catch(e => { console.error('❌ Error:', e.message); process.exit(1) })
