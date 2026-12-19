// Build the NavAI metric snapshot from the dashboard's static files (no BigQuery, no credentials).
//   node scripts/build-navai-snapshot.mjs [--dir ../public] [--rev <git commit>] [--prev old-snapshot.json] [--out navai-snapshot.json]
// --dir  folder holding the dashboard's public/*.json (default: the repo's public/)
// --rev  read the files from a git commit instead (git show <rev>:public/<file>.json), e.g. to rebuild a past day
// --prev an earlier snapshot: its closed-month entries are kept (the logistics file only holds month to date)
// Prints a one-line summary per source (as-of time, range) and the entry count.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildSnapshot } from '../lib/snapshot.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
export const SNAPSHOT_FILES = ['pnl-data', 'pnl-data-lastmonth', 'logistics-data-forward', 'customer-data', 'return-analysis-data', 'inv-data-7d'];

export function readFiles({ dir, rev } = {}) {
  const out = {};
  for (const f of SNAPSHOT_FILES) {
    try {
      const txt = rev
        ? execFileSync('git', ['-C', repo, 'show', `${rev}:public/${f}.json`], { maxBuffer: 512 * 1024 * 1024, encoding: 'utf8' })
        : fs.readFileSync(path.join(dir || path.join(repo, 'public'), `${f}.json`), 'utf8');
      out[f] = JSON.parse(txt);
    } catch (e) { out[f] = null; console.error(`missing ${f}: ${String(e.message).split('\n')[0]}`); }
  }
  return out;
}

function arg(name, def) { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const t0 = Date.now();
  const files = readFiles({ dir: arg('dir'), rev: arg('rev') });
  const prevPath = arg('prev');
  const prev = prevPath && fs.existsSync(prevPath) ? JSON.parse(fs.readFileSync(prevPath, 'utf8')) : null;
  const snap = buildSnapshot(files, { prev });
  const out = arg('out', 'navai-snapshot.json');
  fs.writeFileSync(out, JSON.stringify(snap));
  for (const [k, s] of Object.entries(snap.sources)) console.log(`${k.padEnd(22)} ${s.missing ? 'MISSING' : `asOf ${s.asOf} ${s.range || (s.ranges || []).join(', ')}`}`);
  console.log(`${snap.count} entries (${snap.carried} carried from --prev) → ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${Date.now() - t0} ms)`);
}
