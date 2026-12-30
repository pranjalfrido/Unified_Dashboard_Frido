// Agent SQL resilience (31 Dec 2026). Live WhatsApp miss: the agent wrote `Sub_Category` (the column is SubCategory), BigQuery
// refused it, the cost cap ended the loop and the person saw "Unrecognized name: Sub_Category; Did you mean SubCategory?".
//
//   * A cached schema: every column of the datasets the agent may query, from INFORMATION_SCHEMA (one query, refreshed daily,
//     never in tests — the runner is set by the server). ~25 k columns, held in memory.
//   * Before a query runs: a column name that is not in the tables it reads but matches exactly one of their columns once case
//     and underscores are ignored (Sub_Category → SubCategory, order_date → OrderDate) is corrected (fixColumns).
//   * After an error: BigQuery's own "Did you mean X?" (or the same one-match rule) is applied and the query re-run, at most
//     twice, before the model ever sees an error (fixFromError). What still fails goes to the model with the table's real
//     columns (columnsNote) and the rule: fix and retry at most twice, else answer from dashboard data or say "I couldn't get
//     that right now" (lib/sqlGuard.js MAX_SQL_ERRORS). Users never see SQL, column names or error text (lib/techText.js).
//   * "DESCRIBE dataset.table" from the model is answered from the cache (no query, no cost): the way to read an unfamiliar
//     table's columns before querying it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
// the allow-listed BigQuery tables (knowledge/tables.json), for technicalColumns
export function allowlistedTables() { try { return JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'knowledge', 'tables.json'), 'utf8')).bigquery || []; } catch { return []; } }
export const SCHEMA_DATASETS = ['production', 'sharepoint_to_gcp', 'Frido_BigQuery', 'inventory_sales_allocation'];
export const SCHEMA_TTL_H = 24;
export const SCHEMA_PROJECT = 'frido-429506';
export const schemaSql = () => `SELECT table_schema, table_name, column_name, data_type FROM \`${SCHEMA_PROJECT}.region-asia-south1.INFORMATION_SCHEMA.COLUMNS\` WHERE table_schema IN (${SCHEMA_DATASETS.map(d => `'${d}'`).join(', ')}) ORDER BY table_schema, table_name, ordinal_position`;

// rows → Map('dataset.table' lower-case → { name, cols: [{ name, type }] })
export function buildSchema(rows) {
  const m = new Map();
  for (const r of rows || []) {
    const name = `${r.table_schema}.${r.table_name}`;
    const k = name.toLowerCase();
    let t = m.get(k); if (!t) { t = { name, cols: [] }; m.set(k, t); }
    t.cols.push({ name: r.column_name, type: r.data_type || '' });
  }
  return m;
}

// ── store ──
let state = { schema: null, at: 0, loading: null, error: null, errAt: 0 };
let runner = null;
export const setSchemaRunner = fn => { runner = fn || null; };
export function _setSchemaForTest(rows) { state = { schema: rows ? buildSchema(rows) : null, at: rows ? Date.now() : 0, loading: null, error: null, errAt: 0 }; }
export const currentSchema = () => state.schema;
export const schemaStatus = () => ({ ready: !!state.schema, tables: state.schema?.size || 0, at: state.at || null, error: state.error });
// Never throws; keeps the last good schema on failure; no retry within 10 minutes of a failure.
export function refreshSchema({ now = Date.now(), force = false } = {}) {
  if (state.loading) return state.loading;
  if (!force && state.schema && now - state.at < SCHEMA_TTL_H * 3600e3) return Promise.resolve(state.schema);
  if (!runner || (state.error && now - state.errAt < 10 * 60e3)) return Promise.resolve(state.schema);
  const t0 = Date.now();
  state.loading = (async () => {
    try {
      const rows = await runner(schemaSql());
      const schema = buildSchema(rows);
      state = { schema, at: Date.now(), loading: null, error: null, errAt: 0 };
      console.log(JSON.stringify({ target: 'sql_schema', ok: true, tables: schema.size, columns: rows.length, ms: Date.now() - t0 }));
      return schema;
    } catch (e) {
      state = { ...state, loading: null, error: String(e?.message || e).slice(0, 120), errAt: Date.now() };
      console.error(JSON.stringify({ target: 'sql_schema', ok: false, error: state.error, ms: Date.now() - t0 }));
      return state.schema;
    }
  })();
  return state.loading;
}
// The schema now (a stale one triggers a background refresh; never waits).
export function getSchema() { if (runner && (!state.schema || Date.now() - state.at > SCHEMA_TTL_H * 3600e3)) refreshSchema(); return state.schema; }

// ── SQL text helpers ──
// Splits SQL into code and non-code (strings, backticks, comments) pieces, so names are only ever changed in code.
function pieces(sql) {
  const out = [];
  const re = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`[^`]*`|--[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\//g;
  let last = 0, m;
  while ((m = re.exec(sql))) { if (m.index > last) out.push({ code: true, s: sql.slice(last, m.index) }); out.push({ code: false, s: m[0] }); last = m.index + m[0].length; }
  if (last < sql.length) out.push({ code: true, s: sql.slice(last) });
  return out;
}
// Tables a query reads: `project.dataset.table`, `dataset.table`, or bare dataset.table after FROM / JOIN.
export function tableRefs(sql) {
  const out = new Set();
  const s = String(sql || '');
  for (const m of s.matchAll(/`([\w-]+\.)?([\w-]+)\.([\w$-]+)`/g)) out.add(`${m[2]}.${m[3]}`);
  for (const m of s.matchAll(/\b(?:FROM|JOIN)\s+(?:([\w-]+)\.)?(\w+)\.(\w+)\b/gi)) out.add(`${m[2]}.${m[3]}`);
  return [...out];
}
export const columnsOf = (schema, ref) => schema?.get(String(ref).toLowerCase())?.cols || null;
const norm = s => String(s).toLowerCase().replace(/_/g, '');
const KEYWORDS = new Set(('select from where group by order as and or not in between like is null case when then else end sum count distinct round limit on join left right inner outer full cross unnest with union all asc desc having over partition interval day week month quarter year date datetime timestamp time current_date current_timestamp true false cast safe_cast safe_divide string int64 float64 numeric bignumeric bool extract if ifnull coalesce nullif concat lower upper trim format_date date_trunc date_sub date_add date_diff min max avg any_value array struct exists qualify row_number rank dense_rank lag lead window rows range preceding following unbounded current row using except replace offset ordinal').split(/\s+/));
// Names the query itself defines: CTEs, column aliases (AS x), table aliases (FROM t x / JOIN t AS x).
function definedNames(sql) {
  const s = pieces(sql).map(p => (p.code ? p.s : p.s.startsWith('`') ? ' `t` ' : " '' ")).join('');
  const out = new Set();
  for (const m of s.matchAll(/\bAS\s+([A-Za-z_]\w*)/gi)) out.add(m[1].toLowerCase());
  for (const m of s.matchAll(/(?:\bWITH|,)\s*([A-Za-z_]\w*)\s+AS\s*\(/gi)) out.add(m[1].toLowerCase());
  for (const m of s.matchAll(/\b(?:FROM|JOIN)\s+(?:`t`|[\w.-]+)\s+(?:AS\s+)?([A-Za-z_]\w*)/gi)) if (!KEYWORDS.has(m[1].toLowerCase())) out.add(m[1].toLowerCase());
  return out;
}
function columnIndex(schema, refs) {
  const exact = new Set(), byNorm = new Map(), names = new Set();
  for (const r of refs) {
    const cols = columnsOf(schema, r);
    if (!cols) continue;
    for (const p of r.toLowerCase().split('.')) names.add(p);
    for (const c of cols) { exact.add(c.name.toLowerCase()); const k = norm(c.name); const set = byNorm.get(k) || new Set(); set.add(c.name); byNorm.set(k, set); }
  }
  return { exact, byNorm, names, known: exact.size > 0 };
}
// Correct column names that match exactly one real column once case and underscores are ignored. → { sql, fixes: [{ from, to }] }
export function fixColumns(sql, schema) {
  const s = String(sql || '');
  const refs = tableRefs(s);
  const idx = columnIndex(schema, refs);
  if (!idx.known) return { sql: s, fixes: [] };
  const defined = definedNames(s);
  const fixes = new Map();
  const out = pieces(s).map(p => (!p.code ? p.s : p.s.replace(/(?<![\w$])([A-Za-z_][A-Za-z0-9_]*)(?![\w$])(\s*\()?/g, (all, w, call) => {
    const lw = w.toLowerCase();
    if (call || KEYWORDS.has(lw) || idx.exact.has(lw) || defined.has(lw) || idx.names.has(lw)) return all;
    const hit = idx.byNorm.get(norm(w));
    if (!hit || hit.size !== 1) return all;
    const to = [...hit][0];
    fixes.set(w, to);
    return to;
  }))).join('');
  return { sql: out, fixes: [...fixes].map(([from, to]) => ({ from, to })) };
}
// Replace a whole-word name in code only.
function replaceName(sql, from, to) {
  const re = new RegExp(`(?<![\\w$])${from.replace(/[$]/g, '\\$')}(?![\\w$])`, 'g');
  return pieces(sql).map(p => (p.code ? p.s.replace(re, to) : p.s)).join('');
}
// A BigQuery error → the query with the fix applied, or null. "Unrecognized name: X; Did you mean Y?", "Unrecognized name: X",
// "Name X not found inside t".
export function fixFromError(sql, message, schema) {
  const msg = String(message || '');
  let m = /Unrecognized name: ([A-Za-z_]\w*)(?:; Did you mean ([A-Za-z_]\w*)\?)?/.exec(msg) || /Name ([A-Za-z_]\w*) not found inside \w+(?:; Did you mean ([A-Za-z_]\w*)\?)?/.exec(msg);
  if (!m) return null;
  const bad = m[1];
  let to = m[2] || null;
  if (!to) {
    const idx = columnIndex(schema, tableRefs(sql));
    const hit = idx.byNorm.get(norm(bad));
    if (hit?.size === 1) to = [...hit][0];
  }
  if (!to || to === bad) return null;
  const fixed = replaceName(sql, bad, to);
  return fixed === sql ? null : { sql: fixed, from: bad, to };
}
// The real columns of the tables a failed query reads (for the model's retry). '' when none are known.
export function columnsNote(sql, schema, max = 80) {
  const parts = [];
  for (const r of tableRefs(sql)) {
    const cols = columnsOf(schema, r);
    if (cols) parts.push(`Columns of ${schema.get(r.toLowerCase()).name}: ${cols.slice(0, max).map(c => c.name).join(', ')}${cols.length > max ? `, … (${cols.length - max} more)` : ''}`);
  }
  return parts.join('\n');
}
// "DESCRIBE production.fact_x", "SHOW COLUMNS FROM `frido-429506.production.fact_x`", "COLUMNS production.fact_x" → 'production.fact_x'
export function describeRequest(command) {
  const m = /^\s*(?:describe|desc|show\s+columns\s+(?:from|in)|columns(?:\s+of)?)\s+`?(?:[\w-]+\.)?([\w-]+\.[\w$-]+)`?\s*;?\s*$/i.exec(String(command || ''));
  return m ? m[1] : null;
}
export function describeText(schema, ref) {
  const t = schema?.get(String(ref).toLowerCase());
  if (!schema) return 'The table list is still loading; try the query, and on an error you will get the real column names.';
  if (!t) {
    // similar = shares the most name parts (fact_sales ~ fact_all_platform_sales_report)
    const parts = new Set(String(ref).split('.').pop().toLowerCase().split(/[_\W]+/).filter(p => p.length >= 3));
    const score = x => x.name.split('.').pop().toLowerCase().split(/[_\W]+/).filter(p => parts.has(p)).length;
    const near = [...schema.values()].map(x => ({ x, s: score(x) })).filter(o => o.s > 0).sort((a, b) => b.s - a.s || a.x.name.length - b.x.name.length).slice(0, 5).map(o => o.x.name);
    return `No table ${ref} in ${SCHEMA_DATASETS.join(', ')}.${near.length ? ` Similar: ${near.join(', ')}.` : ''}`;
  }
  return `${t.name} (${t.cols.length} columns, from the cached schema):\n${t.cols.map(c => `${c.name} ${c.type}`).join('\n')}`;
}
// Technical column names of the tables the agent uses most (lib/techText.js keeps them out of answers): names with an
// underscore or an inner capital, from the cached schema of the allow-listed tables.
export function technicalColumns(schema, tables = []) {
  const out = new Set();
  for (const t of tables) for (const c of columnsOf(schema, String(t).split('.').slice(-2).join('.')) || []) if (/_|[a-z][A-Z]/.test(c.name) && c.name.length >= 6) out.add(c.name);
  return out;
}
