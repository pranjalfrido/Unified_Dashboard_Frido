import { BigQuery } from '@google-cloud/bigquery';
import { readFileSync } from 'fs';
import { createRequire } from 'module';

let _bq;
export function getBQ() {
  if (_bq) return _bq;
  const keyPath = process.env.GCP_SA_KEY_FILE;
  const keyJson = process.env.GCP_SA_KEY;
  if (keyJson) {
    const key = JSON.parse(keyJson);
    _bq = new BigQuery({ projectId: key.project_id, credentials: key });
  } else if (keyPath) {
    const key = JSON.parse(readFileSync(keyPath, 'utf8'));
    _bq = new BigQuery({ projectId: key.project_id, keyFilename: keyPath });
  } else {
    throw new Error('No BigQuery credentials: set GCP_SA_KEY or GCP_SA_KEY_FILE');
  }
  return _bq;
}

// Typed query parameters (25 Dec 2026). @google-cloud/bigquery 7.9 sends a parameter declared `types: { d: 'DATE' }` whose value
// is a plain 'YYYY-MM-DD' string as NULL, so `OrderDate BETWEEN @from AND @to` matched nothing and every record lookup answered
// "No record found" (live 00166: an #MF… order placed 9 Dec returned 0 rows on every window). Every DATE / TIMESTAMP
// parameter goes through here: an ISO string becomes BigQuery.date() / BigQuery.timestamp(); other values are left as they are.
export function typedParams(params = {}, types = {}) {
  const out = { ...params };
  for (const [k, t] of Object.entries(types || {})) {
    const v = out[k];
    if (typeof v !== 'string') continue;
    if (t === 'DATE' && /^\d{4}-\d{2}-\d{2}$/.test(v)) out[k] = BigQuery.date(v);
    else if (t === 'TIMESTAMP' && !Number.isNaN(Date.parse(v))) out[k] = BigQuery.timestamp(v);
  }
  return out;
}

const MAX_BYTES_BILLED = 5 * 1024 * 1024 * 1024; // 5 GB cap per query

// Text-level guard, independent of lib/safety.js so it still holds if a caller skips that check:
// exactly one statement, and it must be a SELECT or a WITH ... SELECT.
const BLOCKED_KEYWORDS = /\b(INSERT|UPDATE|DELETE|MERGE|CREATE|DROP|ALTER|TRUNCATE)\b/i;

export function guardSql(sql) {
  // Drop string literals and comments so a ';' or keyword inside them doesn't count.
  const code = String(sql)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/#[^\n]*/g, ' ')
    .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`/g, "''")
    .trim();
  if (/;\s*\S/.test(code)) throw new Error('Blocked: multiple statements are not permitted.');
  if (!/^\(*\s*(SELECT|WITH)\b/i.test(code)) throw new Error('Blocked: only SELECT or WITH ... SELECT queries are permitted.');
  const bad = code.match(BLOCKED_KEYWORDS);
  if (bad) throw new Error(`Blocked: ${bad[1].toUpperCase()} is not permitted.`);
}

export async function runBigQuery(sql) {
  guardSql(sql);
  const bq = getBQ();

  // Dry run: BigQuery itself reports the statement type. Reject anything but a plain SELECT
  // (a multi-statement script reports SCRIPT). Nothing is executed or billed.
  const [dry] = await bq.createQueryJob({ query: sql, dryRun: true, useLegacySql: false });
  const stmtType = dry.metadata?.statistics?.query?.statementType;
  if (stmtType !== 'SELECT') {
    throw new Error(`Blocked: statement type ${stmtType || 'unknown'} is not permitted (SELECT only).`);
  }

  const [job] = await bq.createQueryJob({
    query: sql,
    maximumBytesBilled: String(MAX_BYTES_BILLED),
    useLegacySql: false,
  });
  const [rows] = await job.getQueryResults();
  if (rows.length === 0) return 'No rows returned.';
  // Return as pretty table string (first 500 rows)
  const capped = rows.slice(0, 500);
  const headers = Object.keys(capped[0]);
  const lines = [
    headers.join('\t'),
    ...capped.map(r => headers.map(h => {
      const v = r[h];
      if (v === null || v === undefined) return 'NULL';
      if (typeof v === 'object' && v.value !== undefined) return v.value; // BigQuery date/numeric
      return String(v);
    }).join('\t')),
  ];
  if (rows.length > 500) lines.push(`\n[Showing 500 of ${rows.length} rows]`);
  return lines.join('\n');
}
