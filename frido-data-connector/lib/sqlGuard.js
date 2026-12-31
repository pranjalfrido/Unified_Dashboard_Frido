// Ad-hoc SQL guard for the agent loop (Suraj, 20 Dec 2026, items 13 and 23). Pure, unit-tested in scripts/test-sql-guard.mjs.
//
//   sqlGuard(sql, { question, sqlCount })  -> null (run it) or a message the model gets instead of a result.
//
// 1. Returns, RTO, CIR, cancellation and exchange at channel / company / component level are page numbers: Return Analysis
//    (dashboard_api return-analysis, D2C) and the Sales returns block (dashboard_api bq). A query that recomputes them is
//    refused. SQL stays allowed for a cut the pages do not have (by SKU, product, state, city, pincode, reason, order).
// 2. At most MAX_SQL ad-hoc queries per question (the FR-OPC-M1 → BLR answer ran 7 and still gave no quantity).
export const MAX_SQL = 3;
// 3. A failed query does not use up MAX_SQL, but at most MAX_SQL_ERRORS fail per question (the first try + 2 fixes, 31 Dec 2026): then
//    no more SQL; the answer comes from dashboard data or says "I couldn't get that right now" (never the error text).
export const MAX_SQL_ERRORS = 3;
export const SQL_ERRORS_STOP = `Not run: ${MAX_SQL_ERRORS} data queries already failed for this question. Do not write more SQL. Answer from the dashboard data you already have or can read with dashboard_api; if that does not cover it, reply exactly: "I couldn't get that right now. Please try again in a minute." Never show SQL, column names or error text.`;
const RETURNS_Q = /\b(?:returns?|rto|cir|cancell?ations?|cancel(?:led)?|exchanges?)\b/i;
const RETURNS_SQL = /\bOrder_Status\b[\s\S]*\b(?:RTO|CIR|Return|Cancelled|Exchange)\b/i;
const FINE_CUT = /\b(?:masterskucode|sku|sku_code|product_code|sub_?category|category_name|product_name|title|state|city|pincode|pin_code|reason|order_?id|awb|customer)\b/i;
export function sqlGuard(sql, opts = {}) {
  const s = String(sql || '');
  if ((opts.sqlErrors || 0) >= MAX_SQL_ERRORS) return SQL_ERRORS_STOP;
  if ((opts.sqlCount || 0) >= MAX_SQL) {
    return `Not run: ${MAX_SQL} data queries already ran for this question. Answer now with the numbers you have. If the number asked for cannot be computed from them, say in one line what is missing (never finish without either the number or that line).`;
  }
  if (RETURNS_Q.test(String(opts.question || '')) && RETURNS_SQL.test(s)) {
    const groupBy = (/\bGROUP\s+BY\b([\s\S]*?)(?:\bORDER\b|\bLIMIT\b|\bHAVING\b|\)|$)/i.exec(s) || [])[1] || '';
    const select = (/\bSELECT\b([\s\S]*?)\bFROM\b/i.exec(s) || [])[1] || '';
    if (!FINE_CUT.test(groupBy) && !FINE_CUT.test(select)) {
      return 'Not run: return %, RTO, CIR, cancellation and exchange (total, by component or by channel) are page numbers. Use dashboard_api "return-analysis" {start,end} for D2C (actual statuses) and dashboard_api "bq" (Sales returns block) for the Sales tile. Write SQL only for a cut the pages do not have (by SKU, product, state, city, pincode, reason).';
    }
  }
  return null;
}
