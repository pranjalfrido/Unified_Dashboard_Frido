import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import nodeSqlParser from 'node-sql-parser';
const { Parser } = nodeSqlParser;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlParser = new Parser();
import { piiGate, textTables, stripSql, PII_COLUMNS } from './piiGate.js';
import { log } from './logger.js';

// The table allowlist never fired before 24 Dec 2026 (parser shape bug). Replaying 14 days of live agent SQL showed 18 of 193
// queries would now be refused (ad tables, product_cogs_monthly_view, Supabase schema look-ups), so enforcement is opt-in:
// NAVAI_ENFORCE_TABLE_ALLOWLIST=1 refuses; otherwise the query runs and "allowlist_would_block" is logged with the table name
// only. Personal data is always enforced (lib/piiGate.js), whatever this flag says.
const enforceTables = () => process.env.NAVAI_ENFORCE_TABLE_ALLOWLIST === '1';
function tableRefusal(reason, table, target) {
  if (enforceTables()) return { ok: false, reason };
  log({ target: 'allowlist_would_block', sql_target: target, table: String(table).slice(0, 120), reason });
  return null;
}

function loadAllowlist() {
  const tables = JSON.parse(readFileSync(path.join(__dirname, '..', 'knowledge', 'tables.json'), 'utf8'));
  const scope = JSON.parse(readFileSync(path.join(__dirname, '..', 'knowledge', 'repo-scope.json'), 'utf8'));
  return { tables, scope };
}

// PII columns / tables: lib/piiGate.js (text-level, also when the parser fails)

// Blocked shell ops for repo target
const BLOCKED_SHELL = /(\||>|>>|;|&&|\$\(|`|curl|wget|rm|mv|cp|chmod|chown|sudo|python|node|npm|sh |bash |exec)/i;
const ALLOWED_REPO_CMDS = /^(cat|ls|head|grep|find)\s/i;
const ALLOWED_REPO_BARE = /^(ls)$/i;

// Dangerous SQL keywords that should never appear even in comments
const HARD_BLOCKED = /\b(INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|MERGE|TRUNCATE|CALL|EXEC|EXECUTE|GRANT|REVOKE|EXPORT\s+DATA|LOAD\s+DATA|INTO\s+OUTFILE)\b/i;

function extractTablesFromAst(ast) {
  const tables = [];
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'table' && node.table) tables.push({ db: node.db, table: node.table });
    for (const val of Object.values(node)) {
      if (Array.isArray(val)) val.forEach(walk);
      else if (val && typeof val === 'object') walk(val);
    }
  }
  walk(ast);
  return tables;
}

function extractColumnsFromAst(ast) {
  const columns = [];
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'column_ref' && node.column) {
      // node-sql-parser 5 nests the name: column = { expr: { type: 'default', value: 'drop_phone' } } (fixed 24 Dec 2026; it read '[object Object]')
      const c = node.column;
      const col = typeof c === 'string' ? c : (c?.expr?.value ?? c?.name ?? c?.value ?? String(c));
      columns.push(col.toLowerCase());
    }
    if (node.type === 'select' && node.columns === '*') columns.push('*');
    for (const val of Object.values(node)) {
      if (Array.isArray(val)) val.forEach(walk);
      else if (val && typeof val === 'object') walk(val);
    }
  }
  walk(ast);
  return columns;
}

function checkSql(cmd, target) {
  // Hard block — catches DML/DDL even hidden in comments
  if (HARD_BLOCKED.test(cmd)) {
    return { ok: false, reason: 'write/modify operations are not permitted' };
  }

  // Multiple statements (semicolon attack)
  const stripped = cmd.replace(/'[^']*'/g, "''").replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (/;\s*\S/.test(stripped)) {
    return { ok: false, reason: 'multiple statements are not permitted' };
  }

  const normalized = stripped.replace(/\s+/g, ' ').toUpperCase().trimStart(); // comments removed: a leading -- or /* */ comment is fine
  if (!normalized.startsWith('SELECT') && !normalized.startsWith('WITH')) {
    return { ok: false, reason: 'only SELECT and WITH...SELECT queries are permitted' };
  }

  // Personal data: columns, SELECT * and whole rows on tables that hold it (text-level, runs whatever the parser does)
  const pii = piiGate(cmd);
  if (pii) return { ok: false, reason: pii };

  // Try AST parse (BigQuery dialect for BQ, default for Supabase/pg)
  let ast;
  try {
    const opt = target === 'bigquery' ? { database: 'BigQuery' } : {};
    ast = sqlParser.astify(cmd, opt);
  } catch {
    // Parser failed — fall back to regex checks (still safe because HARD_BLOCKED already ran)
    ast = null;
  }

  if (!ast) {
    // The parser could not read it: check the table references found in the text against the allowlist instead
    const { tables: allowlistTables } = loadAllowlist();
    const allowed = (target === 'bigquery' ? allowlistTables.bigquery : allowlistTables.supabase).map(t => t.split('.').pop().toLowerCase());
    for (const ref of textTables(cmd)) {
      if (target === 'bigquery' && /information_schema/i.test(ref.full)) continue;
      if (target === 'bigquery' && !ref.full.includes('.')) continue;   // an undotted name in BigQuery is a CTE / alias (a real table needs its dataset)
      if (target === 'supabase' && /information_schema|pg_catalog|pg_tables/i.test(ref.full)) { const r = tableRefusal('access to system schema is not permitted', ref.full, target); if (r) return r; continue; }
      if (!allowed.includes(ref.short.toLowerCase())) { const r = tableRefusal(`table '${ref.full}' is not in the allowlist`, ref.full, target); if (r) return r; }
    }
  }

  if (ast) {
    const stmts = Array.isArray(ast) ? ast : [ast];

    // Only SELECT type allowed
    for (const s of stmts) {
      if (s.type && s.type.toLowerCase() !== 'select') {
        return { ok: false, reason: `${s.type} statements are not permitted` };
      }
    }

    // Check tables against allowlist
    const { tables: allowlistTables } = loadAllowlist();
    const allowed = target === 'bigquery' ? allowlistTables.bigquery : allowlistTables.supabase;
    // node-sql-parser 5 table nodes carry no type, so extractTablesFromAst found nothing and no table was ever checked
    // (fixed 24 Dec 2026): use the parser's own tableList ("select::db::table"), minus CTE names.
    const ctes = new Set([...stripSql(cmd).matchAll(/(?:\bwith\s+(?:recursive\s+)?|,\s*)([A-Za-z_]\w*)\s+as\s*\(/gi)].map(m => m[1].toLowerCase()));
    let referencedTables = extractTablesFromAst(ast);
    try {
      const opt = target === 'bigquery' ? { database: 'BigQuery' } : {};
      referencedTables = sqlParser.tableList(cmd, opt).map(e => {
        const [, db, table] = e.split('::');
        const parts = ((db && db !== 'null' ? `${db}.` : '') + table).replace(/`/g, '').split('.');
        return { db: parts.length > 1 ? parts.slice(0, -1).join('.') : null, table: parts[parts.length - 1] };
      }).filter(r => r.table && !ctes.has(r.table.toLowerCase()));
    } catch { /* keep the AST walk */ }

    for (const ref of referencedTables) {
      const fullName = ref.db ? `${ref.db}.${ref.table}` : ref.table;

      // Block INFORMATION_SCHEMA / system tables on Supabase
      if (target === 'supabase' && /information_schema|pg_catalog|pg_tables/i.test(fullName)) {
        const r = tableRefusal('access to system schema is not permitted', fullName, target); if (r) return r; continue;
      }

      // Block cross-project refs in BigQuery
      if (target === 'bigquery' && ref.db && ref.db.split('.').length > 1 && !ref.db.includes('frido-429506')) {
        return { ok: false, reason: `cross-project table reference '${fullName}' is not permitted` };
      }

      const isAllowedTable = allowed.some(t => {
        const tName = t.includes('.') ? t.split('.').pop().toLowerCase() : t.toLowerCase();
        return ref.table.toLowerCase() === tName || fullName.toLowerCase().includes(t.toLowerCase());
      });

      if (!isAllowedTable && referencedTables.length > 0) {
        // Check if it's a schema-inspection query (ok for BQ)
        if (target === 'bigquery' && /INFORMATION_SCHEMA/i.test(cmd)) continue;
        const r = tableRefusal(`table '${fullName}' is not in the allowlist`, fullName, target); if (r) return r;
      }
    }

    // PII column check — only when specific columns are selected (not SELECT *)
    const selectedCols = extractColumnsFromAst(ast);
    if (!selectedCols.includes('*')) {
      for (const col of selectedCols) {
        if (PII_COLUMNS.includes(String(col).toLowerCase())) {
          return { ok: false, reason: `column '${col}' contains PII and cannot be selected` };
        }
      }
    }
  }

  return { ok: true };
}

export function isAllowed(command, target) {
  if (typeof command !== 'string') return false; // a tool call without a command is refused, never a crash
  const cmd = command.trim();

  if (target === 'bigquery' || target === 'supabase') {
    return checkSql(cmd, target).ok;
  }

  if (target === 'repo') {
    if (!ALLOWED_REPO_CMDS.test(cmd) && !ALLOWED_REPO_BARE.test(cmd)) return false;
    if (BLOCKED_SHELL.test(cmd)) return false;
    if (/\.env|sa_key|secret|credential|password|token/i.test(cmd)) return false;
    return true;
  }

  return false;
}

export function blockReason(command, target) {
  if (typeof command !== 'string') return 'the tool call had no command';
  const cmd = command.trim();

  if (target === 'bigquery' || target === 'supabase') {
    return checkSql(cmd, target).reason || 'query not permitted';
  }

  if (target === 'repo') {
    if (!ALLOWED_REPO_CMDS.test(cmd) && !ALLOWED_REPO_BARE.test(cmd))
      return 'only cat, ls, head, grep are permitted';
    if (BLOCKED_SHELL.test(cmd))
      return 'pipes, redirects, and shell execution are not permitted';
    if (/\.env|sa_key|secret|credential|password|token/i.test(cmd))
      return 'access to secrets/config files is not permitted';
  }

  return 'command not permitted';
}
