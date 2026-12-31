// Users never see SQL, column names or error text (31 Dec 2026). Live WhatsApp miss: "Last 15 days drr on amazon for nasal strip
// and nasal strip pro" was answered with the BigQuery error ("Unrecognized name: Sub_Category; Did you mean SubCategory?").
// Every answer (agent, lanes, WhatsApp) passes through stripTechnical just before it is sent:
//   * a code block holding SQL, and a line with an inline SELECT … FROM, are removed; a `project.dataset.table` name too;
//   * a line carrying error text (BigQuery / Postgres errors, "Query failed (ref: …)", "at [3:3]", "Did you mean X?") is removed;
//   * a raw column name (SellingPrice_Inc_GST, masterskucode, Order_Status …) becomes plain words ("gross revenue (incl. GST)");
//   * if an error was removed and nothing with a number is left, the answer is COULDNT (never the error, never a guess).
// Admins' separate "SQL" button on the dashboard (the response's `sql` field) is not answer text and is not touched here.
export const COULDNT = "I couldn't get that right now. Please try again in a minute.";

const ERR_RE = /\b(?:Unrecognized name|Syntax error|Query failed|query error|Not found: (?:Table|Dataset|Column|Project)|Access Denied|Permission denied|Invalid (?:query|table|column|value|cast)|No matching signature|Function not found|Name \w+ not found inside|Could not cast|division by zero|Resources exceeded|exceeded (?:the )?(?:limit|quota)|maximumBytesBilled|bytes billed|BigQuery (?:error|returned)|SQL (?:error|query failed)|ERROR:\s|PG::|relation "[^"]+" does not exist|column "[^"]+" does not exist|duplicate column|ambiguous column)\b|\bDid you mean [A-Za-z_]\w*\?|\bat \[\d+:\d+\]|^\s*LINE \d+:|\(ref: [a-z0-9]{6,10}\)|\bthe (?:query|SQL|tool) (?:failed|errored|returned an error)\b|\b(?:endpoint|api|request)\b[^\n]{0,40}\breturned\b[^\n]{0,12}\b[45]\d\d\b|\b[45]\d\d \((?:login required|unauthori[sz]ed|forbidden|internal server error|bad request)\)|(?:\b(?:returned|returning|returns|got|gave)|→)\s*(?:an?\s+)?(?:HTTP\s+)?[45]\d\d\b|\b[45]\d\d\s+(?:from|on|at)\s+`?\/api\/|`\/api\/[\w-]+`|\bstatic file\b[^\n]{0,20}\b[45]\d\d\b/i;
const SQL_LINE = /\bSELECT\b[\s\S]{0,300}?\bFROM\b|\bGROUP BY\b|\bWHERE\s+\w+\s*(?:=|IN\b|BETWEEN\b|LIKE\b)|\bINFORMATION_SCHEMA\b/;
// a piece of code is SQL only with both SELECT and FROM (or GROUP BY / WHERE x =): "stock from inv_snapshot" in a Source line is not SQL
const SQL_WORDS = /\bselect\b[\s\S]{0,400}?\bfrom\b|\bGROUP BY\b|\bWHERE\s+\w+\s*(?:=|IN\b|BETWEEN\b|LIKE\b)/i;
const TABLE_REF = /`?\bfrido-429506\.[\w-]+(?:\.[\w$-]+)?`?|`(?:production|sharepoint_to_gcp|Frido_BigQuery|inventory_sales_allocation|Development)\.[\w$-]+`|\b(?:production|sharepoint_to_gcp|Frido_BigQuery)\.[A-Za-z]\w*_\w+\b/g;

// Raw column names people should never read, with the words used instead.
export const COLUMN_WORDS = {
  SellingPrice_Inc_GST: 'gross revenue (incl. GST)', SellingPrice_Exc_GST: 'gross revenue ex GST', ItemQty: 'units', OrderId: 'order id',
  OrderDate: 'order date', Order_Status: 'order status', masterskucode: 'SKU', MasterSKU: 'SKU', ChannelSKUCode: 'channel SKU', ProductId: 'product id',
  SubCategory: 'product', Sub_category: 'product', Sub_Category: 'product', Category_Name: 'category', Product_Code: 'SKU', SubChannel: 'sub-channel',
  ChannelAccount: 'channel account', FulfilmentStatus: 'fulfilment status', FinancialStatus: 'payment status', OrderTrackingStatus: 'tracking status',
  payment_type: 'payment mode', PaymentMode: 'payment mode', fulfillment_channel: 'fulfilment channel', RefundStatus: 'refund status',
  Clickpost_Status: 'courier status', Unicommerce_Status: 'warehouse status', Dispatch_Date: 'dispatch date', Delivered_Date: 'delivery date',
  GST_Tax_Type_Code: 'GST rate', Weight_gms: 'weight', CustomerId: 'customer id', voucher_code: 'voucher code', Channel_Group: 'channel group',
  Category_Finance: 'finance category', SubCategory_Finance: 'finance sub-category', created_at: 'created date', awb_number: 'AWB',
};
const humanize = w => w.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').toLowerCase().replace(/\binc gst\b/, 'incl. GST').replace(/\bexc gst\b/, 'ex GST').trim();
let extraCols = new Set();
// more technical column names (lib/sqlSchema.js technicalColumns of the allow-listed tables), set by the server when the schema loads
export const setTechnicalColumns = set => { extraCols = new Set([...(set || [])].filter(c => !(c in COLUMN_WORDS))); };

export function stripTechnical(text) {
  const s0 = String(text ?? '');
  if (!s0) return s0;
  let s = s0, removedError = false;
  // code blocks with SQL (or any fenced block mentioning a query error)
  s = s.replace(/```[a-z]*\n?([\s\S]*?)```/gi, (all, body) => (SQL_WORDS.test(body) || ERR_RE.test(body) ? (ERR_RE.test(body) && (removedError = true), '') : all));
  // inline code spans holding SQL or a table name
  s = s.replace(/`([^`\n]+)`/g, (all, body) => (SQL_WORDS.test(body) ? '' : all));
  const lines = s.split('\n').filter(l => {
    if (ERR_RE.test(l)) { removedError = true; return false; }
    if (SQL_LINE.test(l)) return false;
    return true;
  });
  // a lead-in whose lines were all removed ("Here's what I tried:") goes too
  const kept = lines.filter((l, i) => !(/^\s*(?:here'?s what i tried|what i tried|i tried|tried|attempts?)\s*:\s*$/i.test(l) && !(lines[i + 1] || '').trim()));
  s = kept.join('\n').replace(TABLE_REF, 'the sales data');
  // column names → words (backticked or bare)
  const names = [...Object.keys(COLUMN_WORDS), ...extraCols];
  if (names.length) {
    const re = new RegExp(`\`?(?<![\\w-])(${names.map(n => n.replace(/[$]/g, '\\$')).sort((a, b) => b.length - a.length).join('|')})(?![\\w-])\`?`, 'g');
    s = s.replace(re, (all, w) => COLUMN_WORDS[w] || humanize(w));
  }
  s = s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (s === s0.trim()) return s0;
  if (removedError && !/\d/.test(s.replace(/Source:[^\n]*/g, ''))) return COULDNT;
  return /[a-z0-9]/i.test(s) ? s : COULDNT;
}
export const hasTechnical = text => stripTechnical(text) !== String(text ?? '');
