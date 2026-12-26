// Item 14 (20 Dec 2026): dashboard_api results cached per endpoint + params; bq for 1 h, others 30 min; size-bounded LRU;
// identical requests in flight share one download. Uses a fake global fetch (no network).
import { fetchEndpoint, cacheKey, BQ_TTL_MS, _cacheStats, _clearCacheForTest } from '../lib/dashboardApi.js';
let bad = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && extra ? ' -> ' + extra : ''}`); if (!ok) bad++; };

let calls = 0, delay = 0, size = 1000;
globalThis.fetch = async (url, opts) => {
  calls++;
  if (delay) await new Promise(r => setTimeout(r, delay));
  const body = JSON.stringify({ url: String(url), body: opts?.body || null, pad: 'x'.repeat(size) });
  return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) };
};
const realNow = Date.now;
const at = ms => { Date.now = () => realNow() + ms; };

check('key: params order does not matter', cacheKey('bq', { start: 'a', end: 'b' }) === cacheKey('bq', { end: 'b', start: 'a' }));
check('key: empty values dropped', cacheKey('bq', { start: 'a', end: 'b', channel: '', courier: [], x: null }) === cacheKey('bq', { start: 'a', end: 'b' }));
check('key: different range → different key', cacheKey('bq', { start: '2026-11-01', end: '2026-11-30' }) !== cacheKey('bq', { start: '2026-12-01', end: '2026-12-20' }));
check('key: nested params kept (old key dropped nested keys)', cacheKey('logistics', { start: 'a', f: { courier: 'X' } }) !== cacheKey('logistics', { start: 'a', f: { courier: 'Y' } }));

_clearCacheForTest(); calls = 0;
const nov = { start: '2026-11-01', end: '2026-11-30' };
const a1 = await fetchEndpoint('bq', nov);
const a2 = await fetchEndpoint('bq', { end: '2026-11-30', start: '2026-11-01' });
check('bq: second identical request is served from cache', calls === 1 && !a1.cached && a2.cached, `calls ${calls}`);
at(50 * 60000); const a3 = await fetchEndpoint('bq', nov);
check('bq: still cached after 50 min (1 h TTL)', calls === 1 && a3.cached && a3.ageMin === 50, `calls ${calls} age ${a3.ageMin}`);
at(61 * 60000); const a4 = await fetchEndpoint('bq', nov);
check('bq: fetched again after 61 min', calls === 2 && !a4.cached && BQ_TTL_MS === 3600000);
Date.now = realNow;

_clearCacheForTest(); calls = 0;
await fetchEndpoint('customer', nov);
at(35 * 60000); const c2 = await fetchEndpoint('customer', nov); Date.now = realNow;
check('other endpoints: 30 min TTL (fetched again at 35 min)', calls === 2 && !c2.cached);

_clearCacheForTest(); calls = 0; delay = 40;
const [p1, p2, p3] = await Promise.all([fetchEndpoint('bq', nov), fetchEndpoint('bq', nov), fetchEndpoint('bq', nov)]);
check('3 identical requests at once → one download', calls === 1 && [p1, p2, p3].filter(x => x.shared).length === 2, `calls ${calls}`);
delay = 0;

// Size bound: 120 MB default (was 300 until 25 Dec); with 48 MB payloads only 2 fit, the oldest goes first; a hit refreshes an entry's place.
_clearCacheForTest(); calls = 0; size = 48 * 1048576;
await fetchEndpoint('bq', { start: '2026-10-01', end: '2026-10-31' });   // A
await fetchEndpoint('bq', nov);                                         // B
await fetchEndpoint('bq', { start: '2026-10-01', end: '2026-10-31' });   // hit A → A newest
await fetchEndpoint('bq', { start: '2026-12-01', end: '2026-12-20' });   // C → evicts B (oldest), keeps A
const st = _cacheStats();
check('size bound: within 120 MB, least recently used evicted', st.bytes <= 120 * 1048576 && st.entries === 2 && st.keys.some(k => k.includes('2026-10-01')) && !st.keys.some(k => k.includes('2026-11-01')), JSON.stringify(st.keys));
size = 1000; _clearCacheForTest();

console.log(bad ? `\n${bad} problem(s)` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
