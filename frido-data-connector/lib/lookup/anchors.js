// Id → date window for record lookups (24 Dec 2026). Order numbers and most courier AWBs are issued in sequence, so the
// day an id was created can be read off knowledge/lookup-anchors.json (scripts/build-lookup-anchors.mjs: per id series, the
// lowest and highest number seen each day). The lookup then reads only those partitions (a few MB instead of GBs).
// Ids from series that are not sequential (or unknown, e.g. Amazon 123-1234567-1234567) get no window → the caller's
// default window, widened only when nothing is found. Newer ids than the file covers are kept current by refreshTail(), a
// small read of the days since the file was built (cached 12 h).
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
let DOC = null;
function doc() {
  if (DOC) return DOC;
  try { DOC = JSON.parse(readFileSync(path.join(here, '..', '..', 'knowledge', 'lookup-anchors.json'), 'utf8')); }
  catch { DOC = { base: '2024-01-01', orders: {}, awbs: {} }; }
  return DOC;
}
export function _setAnchors(d) { DOC = d; tail = { at: 0, orders: {}, awbs: {} }; }

const MAX_SPAN = 21;            // days; a wider match means the series is not sequential enough to trust
const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const dayNo = iso => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${doc().base}T00:00:00Z`)) / 864e5);
const isoOf = n => new Date(Date.parse(`${doc().base}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// "#MF2240012345" → { key: 'MF|10|224|', v: '2240012345' }; "77330644484" → { key: '|11|773|', v }; Amazon dashes → null
export function series(id, kind = 'orders') {
  const core = String(id || '').trim().toUpperCase().replace(/^#/, '');
  if (/_EX/.test(core)) return null;            // an exchange order is dated later than its base number
  const m = /^([A-Z]*)(\d{4,})([A-Z]*)$/.exec(core);
  if (!m) return null;
  const p = doc().prefix?.[kind] || 3;
  return { key: `${m[1]}|${m[2].length}|${m[2].slice(0, p)}|${m[3]}`, v: m[2] };
}

let tail = { at: 0, orders: {}, awbs: {} };   // series rows for the days after the file was built
const rowsFor = (kind, key) => [...(doc()[kind]?.[key] || []), ...(tail[kind]?.[key] || [])];

// → { from, to, how: 'anchor' } | null
export function windowFor(kind, id, today = istToday()) {
  const s = series(id, kind);
  if (!s) return null;
  const rows = rowsFor(kind, s.key);
  if (!rows.length) return null;
  const t = dayNo(today);
  const hit = rows.filter(([, lo, hi]) => lo <= s.v && s.v <= hi).map(r => r[0]);
  let a, b;
  if (hit.length) { a = Math.min(...hit); b = Math.max(...hit); }
  else {
    const before = rows.filter(r => r[2] < s.v).map(r => r[0]);
    const after = rows.filter(r => r[1] > s.v).map(r => r[0]);
    if (!before.length) return null;                       // older than anything we know
    a = Math.max(...before);
    b = after.length ? Math.min(...after) : t;             // newer than the file: up to today
  }
  if (b - a > MAX_SPAN) return null;
  return { from: isoOf(a - 1), to: isoOf(Math.min(t, b + 1)), how: 'anchor' };
}

// Add the days after the file was built (cheap: only those partitions). deps.bq('anchorTailOrders' | 'anchorTailAwbs', { from })
// → rows { k, d, lo, hi }. Runs at most every 12 h per instance; failures are ignored (windows then run to today).
let inflight = null;
export function refreshTail(deps, now = Date.now()) {
  if (!deps?.bq || inflight || now - tail.at < 12 * 3600e3) return inflight;
  const built = doc().built || doc().base;
  const from = isoOf(dayNo(built) - 2);
  if (dayNo(istToday()) - dayNo(built) < 1) { tail.at = now; return null; }
  inflight = Promise.all(['Orders', 'Awbs'].map(k => deps.bq(`anchorTail${k}`, { from }).catch(() => [])))
    .then(([o, a]) => {
      const pack = rows => { const m = {}; for (const r of rows) (m[r.k] ||= []).push([dayNo(String(r.d).slice(0, 10)), String(r.lo), String(r.hi)]); return m; };
      tail = { at: Date.now(), orders: pack(o), awbs: pack(a) };
    })
    .finally(() => { inflight = null; });
  return inflight;
}
export const anchorsBuilt = () => doc().built || null;
