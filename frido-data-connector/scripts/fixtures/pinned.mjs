// Pinned hourly data for tests: the dashboard's hourly bot rewrites public/*.json and api/data/*.json every hour, so a
// test that reads the working-tree copy breaks at every month rollover or feed outage (2 Jan 2027: MTD files rolled to
// January, stock collapsed in the 31 Dec Unicommerce outage). Tests read these files through here instead:
//   1. scripts/fixtures/<name>.json if committed (small trimmed fixtures), else
//   2. the file as it was at PIN (a main commit where every data test passed), via `git show`, cached in the OS temp folder.
// The files are 8–56 MB, so they are not copied into the repo; the commit is on main and stays in history.
// PIN_NOW is the clock that matches PIN's data (a little after its asOf), for tests that need "now".
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PIN = '98cad8c0a';                    // chore: update static data cache, 31 Dec 2026 11:34 UTC (before the 15:44 UTC feed stop)
export const PIN_NOW = '2026-12-31T12:00:00Z';     // 31 Dec 17:30 IST
const here = dirname(fileURLToPath(import.meta.url));
const cacheDir = join(tmpdir(), `navai-pinned-${PIN}`);

// rel = repo path, e.g. 'public/pnl-data.json' or 'api/data/inv-history-trend.json'. Returns the text.
export function pinnedText(rel) {
  const local = join(here, rel.split('/').pop());
  if (existsSync(local)) return readFileSync(local, 'utf8');
  const cached = join(cacheDir, rel.replace(/[\\/]/g, '__'));
  if (existsSync(cached)) return readFileSync(cached, 'utf8');
  const text = execFileSync('git', ['show', `${PIN}:${rel}`], { cwd: here, encoding: 'utf8', maxBuffer: 256 << 20 });
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cached, text);
  return text;
}
export const pinnedJson = rel => JSON.parse(pinnedText(rel));
// public/<name>.json
export const pinnedPublic = name => pinnedJson(`public/${name}.json`);
// a path on disk holding the pinned copy (for code that takes a file name)
export function pinnedPath(rel) { pinnedText(rel); const local = join(here, rel.split('/').pop()); return existsSync(local) ? local : join(cacheDir, rel.replace(/[\\/]/g, '__')); }
