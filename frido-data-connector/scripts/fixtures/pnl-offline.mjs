// Runs the P&L page bundle (vendor/pnl) OFFLINE on a saved pnl-data file, for tests: the page's two network reads are
// served from the repo's saved files — /snd-rates.json from public/snd-rates.json, /api/cogs-monthly from public/cogs-data.json
// (each SKU's current cost for every month of the range). The numbers are therefore the page's own numbers for that
// input; they match the live drawer only as far as those saved files match the live cost sheet.
// Import this module BEFORE lib/pnlHeadless.js (it replaces globalThis.fetch, which pnlHeadless captures on load).
import { readFileSync } from 'fs';
import path from 'path';
import { PIN, gitFile } from './pin.mjs';
export { PIN };
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
// PNL_FIXTURE_PUBLIC: another folder holding the same four files (scripts/compare-pnl-vendor.mjs points it at main's current copies).
export const PUBLIC = process.env.PNL_FIXTURE_PUBLIC || path.join(here, '..', '..', '..', 'public');
// public/ is rewritten every hour by the cache job, so by default the four inputs are read from ONE pinned commit
// (scripts/fixtures/pin.mjs: pnl-data = 1-18 Dec 2026, pnl-data-lastmonth = Nov, plus that day's snd-rates and cogs-data).
// Every expected number in the tests is from these files. PNL_FIXTURE_PUBLIC=<dir> reads a folder instead.
const readPublic = name => process.env.PNL_FIXTURE_PUBLIC ? readFileSync(path.join(PUBLIC, name), 'utf8') : gitFile(PIN, `public/${name}`);
const snd = JSON.parse(readPublic('snd-rates.json'));
const cogs = JSON.parse(readPublic('cogs-data.json'));
const months = (a, b) => { const out = []; let [y, m] = a.slice(0, 7).split('-').map(Number); const [y2, m2] = b.slice(0, 7).split('-').map(Number); while (y < y2 || (y === y2 && m <= m2)) { out.push(`${y}-${String(m).padStart(2, '0')}-01`); m++; if (m > 12) { m = 1; y++; } } return out; };
const json = v => new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } });
const real = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.endsWith('/snd-rates.json')) return json(snd);
  if (u.endsWith('/api/cogs-monthly')) {
    const { startMonth, endMonth } = JSON.parse(opts.body || '{}');
    const rows = [];
    for (const month of months(startMonth, endMonth)) for (const [sku, v] of Object.entries(cogs)) if (v.cogs != null) rows.push({ sku, month, cogs: v.cogs, category: v.category, subCategory: v.subCategory, cogsSource: 'actual' });
    return json({ rows });
  }
  if (/frido-navigator|^\//.test(u)) return new Response('offline test', { status: 503 });
  return real(url, opts);
};
export function loadSaved(name) { return JSON.parse(readPublic(`${name}.json`)); }

// Saved payloads by range, for the lane / registry tests: the worktree's two files plus three hourly-cache commits of the
// same files from git history (each the page's input as it was saved that day). git show is run once per commit and kept in
// the OS temp folder. Returns null when git or the commit is not there (the caller skips that case and says so).
export const SAVED = [
  { name: 'pnl-data', start: '2026-12-01', end: '2026-12-18' },
  { name: 'pnl-data-lastmonth', start: '2026-11-01', end: '2026-11-30' },
  { git: '16f002a564bf03eb9291e72c826e0ae48ec7fea3', file: 'public/pnl-data.json', start: '2026-11-01', end: '2026-11-18' },
  { git: 'b47a2db80479db63ef3c7a4a6bff21c5abc9ff41', file: 'public/pnl-data-lastmonth.json', start: '2026-10-01', end: '2026-10-31' },
  { git: '2667eb28f46f87233a52075428d390df41e869f2', file: 'public/pnl-data-lastmonth.json', start: '2026-09-01', end: '2026-09-30' },
];
const payloads = new Map();
export function savedPayload(start, end) {
  const s = SAVED.find(x => x.start === start && x.end === end);
  if (!s) return null;
  const key = `${start}|${end}`;
  if (payloads.has(key)) return payloads.get(key);
  let data = null;
  if (s.name) data = loadSaved(s.name);
  else {
    try { data = JSON.parse(gitFile(s.git, s.file)); } catch { data = null; }
  }
  if (data && (data.mtdStart !== start || data.mtdEnd !== end)) throw new Error(`saved payload ${key} holds ${data.mtdStart}..${data.mtdEnd}`);
  payloads.set(key, data);
  return data;
}
