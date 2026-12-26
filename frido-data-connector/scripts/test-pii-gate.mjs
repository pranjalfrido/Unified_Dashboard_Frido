// The free-SQL personal-data gate (lib/piiGate.js via lib/safety.js, 24 Dec 2026): SELECT *, contact columns, whole rows and
// row-to-JSON on tables that hold personal data are refused, also when the SQL parser cannot read the query; ordinary
// analytics SQL still runs. Offline (no BigQuery / Supabase calls).
import { isAllowed, blockReason } from '../lib/safety.js';
import { piiGate, PII_TABLES } from '../lib/piiGate.js';
import nodeSqlParser from 'node-sql-parser';

let n = 0; const fails = [];
const CP = '`frido-429506.production.Clickpost_Shipment_Tracking_Report`';
const RET = '`frido-429506.production.Clickpost_Returns_Exchange_Report`';
const INTL = '`frido-429506.production.fact_shopify_international_orders`';
const SHOP = '`frido-429506.production.fact_shopify_myfrido_mobility_all_orders`';
const FACT = '`frido-429506.production.fact_all_platform_sales_report`';
const ALL_CP = PII_TABLES.clickpost_shipment_tracking_report.join(', ');

const BLOCK = [
  ['bigquery', `SELECT * FROM ${CP} LIMIT 5`, /SELECT \* on clickpost_shipment_tracking_report .*EXCEPT \(drop_name/],
  ['bigquery', `select t.* from ${CP} t limit 5`, /SELECT \*/],
  ['bigquery', `SELECT DISTINCT * FROM ${CP}`, /SELECT \*/],
  ['bigquery', `SELECT /* just a peek */ * FROM ${CP}`, /SELECT \*/],
  ['bigquery', `WITH x AS (SELECT * FROM ${CP} WHERE DATE(created_at) = '2026-12-01') SELECT awb FROM x`, /SELECT \*/],
  ['bigquery', `SELECT awb, courier_partner FROM (SELECT * FROM ${CP})`, /SELECT \*/],
  ['bigquery', `SELECT * EXCEPT (drop_phone) FROM ${CP} LIMIT 5`, /EXCEPT \(drop_name, drop_email/],
  ['bigquery', `SELECT awb, drop_phone FROM ${CP} LIMIT 5`, /'drop_phone' holds personal data/],
  ['bigquery', `SELECT awb, DROP_EMAIL FROM ${CP}`, /'drop_email'/],
  ['bigquery', `SELECT awb, \`drop_address\` FROM ${CP}`, /'drop_address'/],
  ['bigquery', `SELECT COUNT(DISTINCT drop_phone) FROM ${CP}`, /'drop_phone'/],
  ['bigquery', `SELECT awb FROM ${CP} WHERE ENDS_WITH(drop_phone, '3210')`, /'drop_phone'/],
  ['bigquery', `SELECT t.awb, t.email FROM ${CP} t`, /'email'/],
  ['bigquery', `SELECT TO_JSON_STRING(t) FROM ${CP} t LIMIT 3`, /row-to-JSON/],
  ['bigquery', `SELECT t FROM ${CP} t LIMIT 3`, /whole row/],
  ['bigquery', `SELECT ARRAY_AGG(c LIMIT 5) FROM ${CP} AS c`, /whole row/],
  ['bigquery', `SELECT order_name, customer_email FROM ${INTL}`, /'customer_email'/],
  ['bigquery', `SELECT * FROM ${INTL} LIMIT 5`, /SELECT \*/],
  ['bigquery', `SELECT account_number, ifsc_code FROM ${RET}`, /'account_number'/],
  // unparseable (TABLESAMPLE): blocked by the text checks
  ['bigquery', `SELECT * FROM ${CP} TABLESAMPLE SYSTEM (1 PERCENT)`, /SELECT \*/],
  ['bigquery', `SELECT awb, drop_phone FROM ${CP} TABLESAMPLE SYSTEM (1 PERCENT)`, /'drop_phone'/],
  ['bigquery', `SELECT x FROM \`other-project.ds.t\` LIMIT 1`, /cross-project|allowlist/],
  ['supabase', 'SELECT * FROM user_profiles', /SELECT \* on user_profiles/],
  ['supabase', 'SELECT email, is_admin FROM user_profiles', /'email'/],
  ['supabase', 'SELECT full_name FROM public.user_profiles', /'full_name'/],
  ['supabase', 'SELECT "email" FROM user_profiles', /'email'/],
  ['supabase', 'SELECT up FROM user_profiles up', /whole row/],
  ['supabase', 'SELECT row_to_json(u) FROM user_profiles u', /row-to-JSON/],
  ['supabase', 'SELECT json_agg(u) FROM user_profiles AS u', /row-to-JSON/],
  ['supabase', 'SELECT name FROM user_profiles', /'name'/],
];
// tables outside the allowlist: refused only with NAVAI_ENFORCE_TABLE_ALLOWLIST=1 (otherwise logged as allowlist_would_block)
const TABLES = [
  ['bigquery', `SELECT order_name, payment_type FROM ${SHOP} TABLESAMPLE SYSTEM (1 PERCENT)`, /not in the allowlist/],
  ['bigquery', `SELECT order_name FROM ${SHOP} LIMIT 5`, /not in the allowlist/],
  ['bigquery', `SELECT ticket_id FROM \`frido-429506.production.cs_dashboard_unified\` LIMIT 5`, /not in the allowlist/],
  ['supabase', 'SELECT column_name FROM information_schema.columns WHERE table_name = \'inv_snapshot\'', /system schema/],
];
const ALLOW = [
  ['bigquery', `SELECT courier_partner, COUNT(*) AS n FROM ${CP} WHERE DATE(created_at) >= '2026-12-01' GROUP BY 1 ORDER BY n DESC`],
  ['bigquery', `SELECT * EXCEPT (${ALL_CP}) FROM ${CP} WHERE DATE(created_at) = '2026-12-01' LIMIT 5`],
  ['bigquery', `SELECT t.awb, t.courier_partner, t.zone_by_frido FROM ${CP} t WHERE t.clickpost_unified_status = 'RTO-Delivered' LIMIT 10`],
  ['bigquery', `SELECT awb FROM ${CP} WHERE latest_remark = 'customer phone not reachable, address incomplete' LIMIT 5`],
  ['bigquery', `SELECT * FROM ${FACT} WHERE OrderDate = '2026-12-01' LIMIT 5`],
  ['bigquery', `SELECT Channel, SUM(ItemQty * SellingPrice_Inc_GST) AS v, COUNT(*) FROM ${FACT} WHERE OrderDate >= '2026-12-01' GROUP BY Channel`],
  ['bigquery', `WITH f AS (SELECT Channel, ItemQty FROM ${FACT} WHERE OrderDate >= '2026-12-01') SELECT Channel, SUM(ItemQty) FROM f GROUP BY 1`],
  ['bigquery', `SELECT c.courier_partner, COUNT(*) FROM ${CP} c JOIN ${FACT} f ON f.OrderId = c.order_id WHERE f.OrderDate >= '2026-12-01' GROUP BY 1`],
  ['supabase', 'SELECT is_admin, COUNT(*) FROM user_profiles GROUP BY 1'],
  ['supabase', 'SELECT * FROM inv_snapshot LIMIT 5'],
  ['supabase', 'SELECT sku, units FROM sales_90d ORDER BY units DESC LIMIT 10'],
];
process.env.LOG_STDOUT = 'false';
for (const flag of ['1', '0']) {
  process.env.NAVAI_ENFORCE_TABLE_ALLOWLIST = flag;
  for (const [target, sql, re] of TABLES) {
    const ok = flag === '1' ? (!isAllowed(sql, target) && re.test(blockReason(sql, target))) : isAllowed(sql, target);
    if (ok) n++; else fails.push(`allowlist flag ${flag} (${target}): ${sql.slice(0, 100)} → ${isAllowed(sql, target) ? 'ALLOWED' : blockReason(sql, target)}`);
  }
  // personal data is refused whatever the flag
  for (const [target, sql, re] of BLOCK) {
    const ok = !isAllowed(sql, target) && re.test(blockReason(sql, target));
    if (ok) n++; else fails.push(`flag ${flag} should block (${target}): ${sql.slice(0, 110)} → ${isAllowed(sql, target) ? 'ALLOWED' : blockReason(sql, target)}`);
  }
}
delete process.env.NAVAI_ENFORCE_TABLE_ALLOWLIST;
for (const [target, sql] of ALLOW) {
  if (piiGate(sql) === null) n++; else fails.push(`gate should pass: ${sql.slice(0, 110)} → ${piiGate(sql)}`);
  // the allowlist / parser part may still refuse for unrelated reasons; it must not be a personal-data reason
  const r = isAllowed(sql, target) ? '' : blockReason(sql, target);
  if (!/personal data|whole row|row-to-JSON/.test(r)) n++; else fails.push(`blocked as PII: ${sql.slice(0, 110)} → ${r}`);
}
// the QUALIFY query really is one the parser cannot read (so the text path is what blocks it)
const parser = new nodeSqlParser.Parser();
let parsed = true; try { parser.astify(BLOCK.find(b => /TABLESAMPLE/.test(b[1]))[1], { database: 'BigQuery' }); } catch { parsed = false; }
if (!parsed) n++; else fails.push('the TABLESAMPLE sample parses now; pick another unparseable sample');

if (fails.length) { console.error(`test-pii-gate: ${fails.length} FAILED of ${n + fails.length}\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`test-pii-gate: ${n} checks passed`);
