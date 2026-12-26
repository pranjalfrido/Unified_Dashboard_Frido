// The ONE commit whose public/*.json the offline tests read (public/ is rewritten hourly by the cache job, so reading the
// working copy makes every expected number drift). e3617ea6 = navai/lookups as live on 00156-gos: pnl-data 1-18 Dec 2026,
// pnl-data-lastmonth Nov 2026 (hourly cache of 19 Dec), and the snapshot inputs of that day.
// To move the tests to newer data: change this id, rerun the suite, and update the expected numbers it reports.
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
export const PIN = 'e3617ea6';
const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
// file at commit as text, cached in the OS temp folder
export function gitFile(commit, file) {
  const dir = path.join(os.tmpdir(), 'navai-pnl-fixtures');
  const f = path.join(dir, `${commit.slice(0, 12)}-${file.replace(/[\\/]/g, '_')}`);
  if (!existsSync(f)) { mkdirSync(dir, { recursive: true }); writeFileSync(f, execFileSync('git', ['show', `${commit}:${file}`], { cwd: repo, maxBuffer: 1 << 29 })); }
  return readFileSync(f, 'utf8');
}
export const pinnedPublic = name => gitFile(PIN, `public/${name}`);
