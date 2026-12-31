// Agent SQL resilience + "never show SQL, column names or error text" (31 Dec 2026). Golden case: the live WhatsApp miss
// "Last 15 days drr on amazon for nasal strip and nasal strip pro" — the agent's SQL used Sub_Category (the column is SubCategory),
// BigQuery refused it and the person saw the error. Offline: a schema fixture, no BigQuery.
import fs from 'node:fs';
import { buildSchema, fixColumns, fixFromError, columnsNote, describeRequest, describeText, tableRefs, schemaSql, technicalColumns, _setSchemaForTest, currentSchema, refreshSchema, setSchemaRunner, SCHEMA_DATASETS } from '../lib/sqlSchema.js';
import { stripTechnical, COULDNT, setTechnicalColumns } from '../lib/techText.js';
import { sqlGuard, MAX_SQL, MAX_SQL_ERRORS } from '../lib/sqlGuard.js';
import { guardSql } from '../lib/bigquery.js';
import { toWhatsApp } from '../lib/waFormat.js';

let n = 0, bad = 0;
const ok = (c, name, extra = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${extra ? ` :: ${String(extra).slice(0, 400)}` : ''}`); } };

const FACT = ['Country', 'OrderId', 'Channel', 'SubChannel', 'ChannelAccount', 'OrderDate', 'State', 'City', 'ProductId', 'ChannelSKUCode', 'ItemQty', 'SellingPrice_Inc_GST', 'SellingPrice_Exc_GST', 'masterskucode', 'Category', 'SubCategory', 'Order_Status', 'payment_type', 'Dispatch_Date', 'Delivered_Date'];
const MASTER = ['Product_Code', 'Name', 'Sub_category', 'Category_Name', 'GST_Tax_Type_Code', 'Weight_gms'];
const rows = [...FACT.map(c => ({ table_schema: 'production', table_name: 'fact_all_platform_sales_report', column_name: c, data_type: 'STRING' })),
  ...MASTER.map(c => ({ table_schema: 'sharepoint_to_gcp', table_name: 'Frido_Item_Master__frido_item_sku_master', column_name: c, data_type: 'STRING' })),
  { table_schema: 'production', table_name: 'other_table', column_name: 'sub_category_name', data_type: 'STRING' }, { table_schema: 'production', table_name: 'other_table', column_name: 'SubCategoryName', data_type: 'STRING' }];
const schema = buildSchema(rows);

// the agent's exact SQL from the live log (30 Dec 2026 18:53 UTC)
const LIVE_SQL = `
SELECT
  Sub_Category AS product,
  SUM(ItemQty) AS units,
  COUNT(DISTINCT OrderDate) AS days_with_data,
  ROUND(SUM(ItemQty) / 15.0, 2) AS drr_units_per_day,
  SUM(SellingPrice_Inc_GST) AS gross_revenue_inc_gst
FROM \`frido-429506.production.fact_all_platform_sales_report\`
WHERE OrderDate BETWEEN '2026-12-17' AND '2026-12-31'
  AND Channel = 'Amazon'
  AND masterskucode IN ('FR-NSP-15', 'FR-NSP-30', 'FR-NS-15', 'FR-NS-30')
  AND NOT (OrderId LIKE '%_EX%')
GROUP BY Sub_Category
ORDER BY Sub_Category
`;
const LIVE_ERR = 'Unrecognized name: Sub_Category; Did you mean SubCategory? at [3:3]';

// ── 1. cached schema ─────────────────────────────────────────────────────────────────────────────────────────────────
ok(/INFORMATION_SCHEMA\.COLUMNS/.test(schemaSql()) && SCHEMA_DATASETS.every(d => schemaSql().includes(`'${d}'`)), '1a one INFORMATION_SCHEMA query for the agent\'s datasets');
ok((() => { try { guardSql(schemaSql()); return true; } catch { return false; } })(), '1b the schema query passes the read-only guard');
ok(schema.get('production.fact_all_platform_sales_report').cols.length === FACT.length, '1c columns per table');
ok(JSON.stringify(tableRefs(LIVE_SQL)) === '["production.fact_all_platform_sales_report"]' && tableRefs('SELECT a FROM production.x t JOIN `p.sharepoint_to_gcp.y` m ON 1=1').length === 2, '1d tables a query reads (backticked or bare)');
{
  // the store: a runner set by the server, refreshed daily, never in tests unless set; failure keeps the last schema
  _setSchemaForTest(null);
  setSchemaRunner(async () => rows);
  const sc = await refreshSchema({ force: true });
  ok(sc && sc.size === 3 && currentSchema() === sc, '1e refreshSchema loads through the runner');
  setSchemaRunner(async () => { throw new Error('boom'); });
  const again = await refreshSchema({ force: true });
  ok(again === sc, '1f a failed refresh keeps the last good schema');
  setSchemaRunner(null);
}

// ── 2. before the query runs: Sub_Category → SubCategory ─────────────────────────────────────────────────────────────
{
  const fx = fixColumns(LIVE_SQL, schema);
  ok(JSON.stringify(fx.fixes) === '[{"from":"Sub_Category","to":"SubCategory"}]', '2a the live SQL: Sub_Category corrected to SubCategory', JSON.stringify(fx.fixes));
  ok(!/Sub_Category/.test(fx.sql) && (fx.sql.match(/SubCategory/g) || []).length === 3, '2b every use corrected (SELECT, GROUP BY, ORDER BY)');
  ok(/AS product,/.test(fx.sql) && /drr_units_per_day/.test(fx.sql) && /'%_EX%'/.test(fx.sql) && /'FR-NSP-15'/.test(fx.sql), '2c aliases, strings and SKU codes untouched');
  ok(fixColumns(fx.sql, schema).fixes.length === 0, '2d a correct query is left as it is');
  const ali = fixColumns("SELECT order_date, SUM(itemqty) AS sub_category FROM `production.fact_all_platform_sales_report` GROUP BY order_date ORDER BY sub_category", schema);
  ok(/SELECT OrderDate/.test(ali.sql) && /GROUP BY OrderDate/.test(ali.sql) && /AS sub_category/.test(ali.sql) && /ORDER BY sub_category/.test(ali.sql) && /SUM\(itemqty\)/.test(ali.sql), '2e order_date → OrderDate; an alias of the query (sub_category) is never renamed; case-only differences stay (BigQuery ignores case)', ali.sql);
  const amb = fixColumns('SELECT sub_category_name FROM production.other_table', schema);
  ok(amb.fixes.length === 0, '2f two real columns could match → nothing guessed');
  const join = fixColumns('SELECT m.SubCategory, SUM(u.ItemQty) FROM `production.fact_all_platform_sales_report` u JOIN `sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master` m ON m.Product_Code = u.masterskucode GROUP BY 1', schema);
  ok(join.fixes.length === 0, '2g a join: a column of either table is known');
  ok(fixColumns('SELECT Sub_Category FROM unknown_ds.unknown_table', schema).fixes.length === 0, '2h unknown table → no change');
  ok(fixColumns(LIVE_SQL, null).fixes.length === 0, '2i no schema loaded → no change (never blocks)');
}

// ── 3. after an error: BigQuery's own hint, at most twice ───────────────────────────────────────────────────────────
{
  const f = fixFromError(LIVE_SQL, LIVE_ERR, null);
  ok(f && f.from === 'Sub_Category' && f.to === 'SubCategory' && !/Sub_Category/.test(f.sql), '3a "Did you mean SubCategory?" applied (even without the schema)');
  const g = fixFromError('SELECT order_dt FROM `production.fact_all_platform_sales_report`', 'Unrecognized name: order_dt at [1:8]', schema);
  ok(g === null, '3b no hint and no one-match column → no guess');
  const h = fixFromError('SELECT Order_status FROM `production.fact_all_platform_sales_report`', 'Unrecognized name: Order_statu at [1:8]', schema);
  ok(h === null, '3c a name that is not in the query → null');
  const k = fixFromError('SELECT orderdate_ FROM `production.fact_all_platform_sales_report`', 'Unrecognized name: orderdate_ at [1:8]', schema);
  ok(k && k.to === 'OrderDate', '3d no hint: the one column that matches ignoring case and underscores');
  ok(fixFromError(LIVE_SQL, 'Syntax error: Unexpected keyword FROM at [9:1]', schema) === null, '3e other errors are not "fixed"');
  const note = columnsNote(LIVE_SQL, schema);
  ok(/^Columns of production\.fact_all_platform_sales_report: Country, OrderId, Channel, SubChannel/.test(note) && /SubCategory/.test(note), '3f the model gets the table\'s real columns on a failure');
  const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(/async function runBigQueryFixed\(sql\)/.test(server) && /attempt < 2 \? fixFromError\(q, err\?\.message, getSchema\(\)\)/.test(server) && /!isAllowed\(f\.sql, 'bigquery'\)/.test(server), '3g the executor re-runs at most twice with the fix, each fix through the safety check');
  ok(/const fx = fixColumns\(command, getSchema\(\)\)/.test(server) && /result = r\.result; command = r\.sql/.test(server), '3h columns are checked before the query runs');
  ok(/columnsNote\(err\.lastSql \|\| command, getSchema\(\)\)/.test(server) && /at most 2 more tries for this question/.test(server) && /I couldn\\'t get that right now/.test(server), '3i a failure tells the model the columns and the retry rule');
  ok(/sqlErrors\+\+; sqlCount = Math\.max\(0, sqlCount - 1\)/.test(server) && /sqlGuard\(command, \{ question: chatQuestion, sqlCount, sqlErrors \}\)/.test(server), '3j failed queries counted separately in the loop');
  ok(/setSchemaRunner\(/.test(server) && /refreshSchema\(\)/.test(server), '3k the server loads the schema at start (refreshed daily on use)');
}

// ── 4. retry cap ─────────────────────────────────────────────────────────────────────────────────────────────────────
ok(MAX_SQL_ERRORS === 3, '4a first try + 2 retries');
ok(sqlGuard('SELECT 1 FROM x', { sqlCount: 0, sqlErrors: 2 }) === null, '4b two failures: one more try allowed');
const stop = sqlGuard('SELECT 1 FROM x', { sqlCount: 0, sqlErrors: 3 });
ok(/^Not run: 3 data queries already failed/.test(stop || '') && /dashboard_api/.test(stop) && /I couldn't get that right now/.test(stop) && /Never show SQL, column names or error text/.test(stop), '4c three failures: no more SQL; dashboard data or "I couldn\'t get that right now"', stop);
ok(/^Not run: 3 data queries already ran/.test(sqlGuard('SELECT 1', { sqlCount: MAX_SQL }) || ''), '4d the query allowance itself unchanged');

// ── 5. DESCRIBE from the cache ───────────────────────────────────────────────────────────────────────────────────────
ok(describeRequest('DESCRIBE production.fact_all_platform_sales_report') === 'production.fact_all_platform_sales_report' && describeRequest('show columns from `frido-429506.production.fact_all_platform_sales_report`') === 'production.fact_all_platform_sales_report' && describeRequest('SELECT 1') === null, '5a DESCRIBE / SHOW COLUMNS recognised');
ok(/^production\.fact_all_platform_sales_report \(20 columns, from the cached schema\):\nCountry STRING/.test(describeText(schema, 'production.fact_all_platform_sales_report')), '5b answered from the cache');
ok(/^No table production\.fact_sales/.test(describeText(schema, 'production.fact_sales')) && /Similar: production\.fact_all_platform_sales_report/.test(describeText(schema, 'production.fact_sales')), '5c unknown table → similar names');
{
  const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(/const ref = describeRequest\(command\);/.test(server) && server.indexOf('describeRequest(command)') > server.indexOf('const sqlOk = checkRawSql(user);'), '5d DESCRIBE only for people allowed to run SQL');
}

// ── 6. users never see SQL, column names or error text ───────────────────────────────────────────────────────────────
{
  // the live answer (242 chars) quoted the BigQuery error; recreated in its shape
  const liveAnswer = "I couldn't fetch the DRR: the query failed with `Unrecognized name: Sub_Category; Did you mean SubCategory? at [3:3]`. Let me know if you'd like me to retry.";
  ok(stripTechnical(liveAnswer) === COULDNT, '6a the live error answer → "I couldn\'t get that right now"', stripTechnical(liveAnswer));
  const wa = toWhatsApp(liveAnswer).text;
  ok(!/Unrecognized|Sub_Category|SubCategory|\[3:3\]/.test(wa) && wa.replace(/^\*/, '').startsWith("I couldn't get that right now"), '6b ...and on WhatsApp', wa);
  const mixed = '**₹12.40 L gross revenue** · Amazon · Dec 2026\n\nNote: one query failed (ref: ab12cd34): Unrecognized name: SubCategory_x at [2:3]\n\nSource: Sales.';
  const m = stripTechnical(mixed);
  ok(/₹12\.40 L/.test(m) && !/ref: |Unrecognized|\[2:3\]/.test(m), '6c a good answer keeps its numbers; only the error line goes', m);
  const sqlBlock = 'Here is the result: **865 units**.\n\n```sql\nSELECT SubCategory, SUM(ItemQty) FROM `frido-429506.production.fact_all_platform_sales_report` GROUP BY 1\n```\n\nSource: Sales.';
  const s = stripTechnical(sqlBlock);
  ok(/865 units/.test(s) && !/SELECT|frido-429506|```/.test(s), '6d a SQL code block is removed', s);
  const inline = 'Units come from `SUM(ItemQty)` filtered on `masterskucode` and `SellingPrice_Inc_GST` is gross revenue.\nTable: `frido-429506.production.fact_all_platform_sales_report`.';
  const t = stripTechnical(inline);
  ok(!/ItemQty|masterskucode|SellingPrice_Inc_GST|frido-429506/.test(t) && /\bSKU\b/.test(t) && /gross revenue \(incl\. GST\)/.test(t), '6e raw column and table names become plain words', t);
  const inlineSql = 'I ran `SELECT SUM(ItemQty) FROM sales WHERE Channel = "Amazon"` and got **865 units**.';
  ok(!/SELECT/.test(stripTechnical(inlineSql)) && /865 units/.test(stripTechnical(inlineSql)), '6f inline SQL removed, the number kept', stripTechnical(inlineSql));
  const pg = 'ERROR:  column "sub_category" does not exist\nLINE 1: select sub_category from x';
  ok(stripTechnical(pg) === COULDNT, '6g a Postgres error alone → COULDNT');
  const http = 'Both P&L endpoints are returning 401 (login required) right now.\n- `pnl` tool → 401 from `/api/bq`\n\n**What you can do:** open P&L → D2C → Nov 2026.';
  ok(!/401|\/api\//.test(stripTechnical(http)), '6h HTTP status / internal endpoint text removed', stripTechnical(http));
  // never touches ordinary answers: every saved real answer without technical text is unchanged
  const saved = JSON.parse(fs.readFileSync(new URL('./fixtures/wa-parity-answers.json', import.meta.url), 'utf8'));
  const changed = saved.filter(x => stripTechnical(x.text) !== x.text).map(x => x.question);
  ok(changed.length === 2 && changed.every(q => /negative CM2|MyFrido revenue change/.test(q)), '6i of 53 saved real answers only the 2 that leak a 401 / SQL note change', JSON.stringify(changed));
  const plain = ['**DRR 57.7 units / day · ₹35.08 K / day** · Nasal Strip Pro + Nasal Strips · Amazon · last 15 days (16–30 Dec 2026)', 'Orders from Amazon SC in Dec — FR-NSP-15 sold 120 units.', 'Sub-category: Nasal Strips · Source: Sales → category / sub-category table.', 'Select a channel from the list: D2C, Amazon.', 'Stock from inv_snapshot as of 23 Dec.'];
  ok(plain.every(p => stripTechnical(p) === p), '6j product names, SKU codes, "Sub-category", "select … from" in plain English untouched');
  setTechnicalColumns(technicalColumns(schema, ['frido-429506.production.fact_all_platform_sales_report']));
  ok(stripTechnical('Grouped by ChannelSKUCode.') === 'Grouped by channel SKU.' && stripTechnical('Uses Delivered_Date.') === 'Uses delivery date.', '6k schema-derived technical columns humanised too');
  const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(/let text = canonicalRupees\(stripTechnical\(obj\.text\)\);/.test(server) && /waText: canonicalRupees\(stripTechnical\(obj\.waText\)\)/.test(server), '6l every answer (agent and lanes, text and WhatsApp form) passes the guard before it is sent');
  ok(!/Data that failed: \$\{/.test(server) && /Some of the data could not be read right now\./.test(server), '6m the "last table" fallback no longer lists raw failure text');
  const waSrc = fs.readFileSync(new URL('../lib/waFormat.js', import.meta.url), 'utf8');
  ok(/markdown = stripTechnical\(stripInternal\(markdown\)\)/.test(waSrc), '6n WhatsApp formatting applies it as well');
}

console.log(`test-sql-resilience: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
