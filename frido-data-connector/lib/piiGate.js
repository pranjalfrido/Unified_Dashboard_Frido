// PII gate for the agent's free SQL (24 Dec 2026). It works on the SQL TEXT (strings and comments removed), so it holds
// even when node-sql-parser cannot parse a BigQuery query (before this, a parse failure skipped every column and table check).
//
// Rules, for any query that names a table holding personal data (PII_TABLES):
//   1. no personal-data column may appear anywhere (select, where, join, group, function argument);
//   2. no SELECT * / alias.* unless it is `* EXCEPT (...)` listing every personal-data column of those tables
//      (BigQuery column filter); otherwise the reason tells the model which columns to leave out;
//   3. no whole-row value (`SELECT t FROM table t`, TO_JSON_STRING(t), ROW_TO_JSON(t), json_agg(t) …).
// Rule 1 also applies to the generic contact column names (PII_COLUMNS) on every table.
// The column lists come from INFORMATION_SCHEMA (BigQuery, 24 Dec 2026) and the Supabase migrations; lookup-only tables are
// listed too, so a later allowlist edit cannot expose them by accident.

const CLICKPOST_CONTACT = ['drop_name', 'drop_phone', 'drop_email', 'drop_address', 'pickup_name', 'pickup_phone', 'pickup_address'];
export const PII_TABLES = {
  clickpost_shipment_tracking_report: [...CLICKPOST_CONTACT, 'email', 'return_name', 'return_phone', 'return_address'],
  clickpost_returns_exchange_report: [...CLICKPOST_CONTACT, 'customer_email', 'customer_comment', 'customer_uploaded_image_link', 'forward_image_url',
    'account_number', 'account_name', 'ifsc_code', 'bank_name', 'vpa_id', 'comments'],
  fact_shopify_international_orders: ['customer_email'],
  fact_shopify_myfrido_mobility_all_orders: ['phone', 'customer_email'],
  cs_dashboard_unified: ['customer_key', 'caller_id'],
  user_profiles: ['email', 'full_name', 'name', 'approved_by'],
};

// Contact column names blocked on every table.
export const PII_COLUMNS = [
  'customer_name', 'customer_email', 'customer_phone', 'phone', 'mobile', 'contact', 'address', 'email',
  'buyer_name', 'buyer_phone', 'buyer_email', 'shipping_address', 'billing_address',
  'drop_phone', 'drop_email', 'drop_name', 'drop_address', 'pickup_phone', 'pickup_email', 'pickup_name', 'pickup_address',
  'return_name', 'return_phone', 'return_address', 'customer_key', 'caller_id', 'full_name',
  'account_number', 'ifsc_code', 'vpa_id',
];

const ROW_FUNCS = /\b(to_json_string|to_json|to_jsonb|row_to_json|json_agg|jsonb_agg|json_object_agg|jsonb_object_agg|hstore)\s*\(/;
const NOT_ALIAS = new Set(['where', 'join', 'left', 'right', 'inner', 'outer', 'full', 'cross', 'on', 'using', 'group', 'order', 'limit', 'having',
  'qualify', 'window', 'union', 'intersect', 'except', 'for', 'tablesample', 'natural', 'lateral', 'unnest', 'as', 'with', 'select', 'offset']);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Strings and comments out, in one left-to-right pass (an apostrophe inside a -- comment or a "--" inside a string is
// handled right). String literals become '' (an id or a word inside a string is not a column); pg "identifiers" and
// BigQuery `names` are kept as names.
export function stripSql(sql) {
  const s = String(sql || '');
  let out = '';
  for (let i = 0; i < s.length;) {
    const c = s[i], d = s[i + 1];
    if (c === '-' && d === '-') { const e = s.indexOf('\n', i); out += ' '; i = e < 0 ? s.length : e; continue; }
    if (c === '/' && d === '*') { const e = s.indexOf('*/', i + 2); out += ' '; i = e < 0 ? s.length : e + 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < s.length) {
        if (s[j] === '\\') { j += 2; continue; }
        if (s[j] === c) { if (s[j + 1] === c) { j += 2; continue; } break; }
        j++;
      }
      const body = s.slice(i + 1, j);
      out += c === '"' && /^[A-Za-z_]\w*$/.test(body) ? body : "''";
      i = j + 1; continue;
    }
    if (c === '`') { const e = s.indexOf('`', i + 1); const end = e < 0 ? s.length : e + 1; out += s.slice(i, end); i = end; continue; }
    out += c; i++;
  }
  return out;
}

// → null | reason
export function piiGate(sql) {
  const text = stripSql(sql).toLowerCase();
  const tables = Object.keys(PII_TABLES).filter(t => new RegExp(`\\b${t}\\b`).test(text));
  const tableCols = [...new Set(tables.flatMap(t => PII_TABLES[t]))];

  // 2. stars (COUNT(*) is not a star select)
  const starRe = /(?:\bselect\s+(?:distinct\s+|all\s+|as\s+struct\s+|as\s+value\s+)?|,\s*)((?:[`\w]+\.)*)\*(\s*except\s*\(([^)]*)\))?/g;
  const excepts = [];
  if (tables.length) {
    for (const m of text.matchAll(starRe)) {
      const listed = (m[3] || '').split(',').map(s => s.trim().replace(/`/g, '').split('.').pop()).filter(Boolean);
      excepts.push(m[0]);
      const missing = tableCols.filter(c => !listed.includes(c));
      if (missing.length) {
        return `SELECT * on ${tables.join(', ')} would return personal data. List only the columns you need, or use SELECT * EXCEPT (${missing.join(', ')})`;
      }
    }
  }
  // 1. columns (the EXCEPT lists themselves are allowed to name them)
  let scan = text;
  for (const e of excepts) scan = scan.replace(e, ' ');
  for (const c of [...new Set([...PII_COLUMNS, ...tableCols])]) {
    if (new RegExp(`(?<![\\w$])${esc(c)}(?![\\w$])`).test(scan)) {
      return `column '${c}' holds personal data (contact, name, address or bank details) and cannot be read`;
    }
  }
  if (!tables.length) return null;
  // 3. whole rows
  if (ROW_FUNCS.test(scan)) return `row-to-JSON functions are not allowed on ${tables.join(', ')} (they would return personal data)`;
  for (const t of tables) {
    const aliasRe = new RegExp(`\\b(?:from|join)\\s+[\`"]?(?:[\\w-]+\\.){0,2}${t}[\`"]?(?:\\s+(?:as\\s+)?([a-z_]\\w*))?`, 'g');
    const decls = [...scan.matchAll(aliasRe)];
    const spans = decls.map(m => [m.index, m.index + m[0].length]);
    const names = new Set([t, ...decls.map(m => m[1]).filter(a => a && !NOT_ALIAS.has(a))]);
    for (const n of names) {
      for (const u of scan.matchAll(new RegExp(`(?<![\\w$.])${esc(n)}(?![\\w$])(?!\\s*\\.)`, 'g'))) {
        if (spans.some(([a, b]) => u.index >= a && u.index < b)) continue;   // the table reference / alias declaration itself
        return `a whole row of ${t} cannot be selected (it holds personal data); list the columns you need`;
      }
    }
  }
  return null;
}

// Table references found in the text (used when the parser fails): backticked / dotted names after FROM / JOIN / a comma
// in a FROM list, minus CTE names and UNNEST. → [{ full, short }]
export function textTables(sql) {
  const text = stripSql(sql);
  const ctes = new Set([...text.matchAll(/(?:\bwith\s+(?:recursive\s+)?|,\s*)([A-Za-z_]\w*)\s+as\s*\(/gi)].map(m => m[1].toLowerCase()));
  const out = [];
  const add = raw => {
    const full = raw.replace(/[`"]/g, '');
    const short = full.split('.').pop();
    if (!short || ctes.has(short.toLowerCase()) || /^unnest$/i.test(short)) return;
    out.push({ full, short });
  };
  for (const m of text.matchAll(/`([^`]+\.[^`]+)`/g)) add(m[1]);
  for (const m of text.matchAll(/\b(?:from|join)\s+([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*){0,2})\b(?!\s*\()/gi)) add(m[1]);
  return out;
}
