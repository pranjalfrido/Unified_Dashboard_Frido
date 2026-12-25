// 25 Dec 2026: canary 00170-fed hit "JavaScript heap out of memory" twice after ~800 scorecard turns. The P&L payload cache
// (lib/pnlHeadless.js) kept every date range forever; the dashboard API cache allowed 300 MB of JSON text (several × that
// once parsed) on a ~1 GB heap. Both caches are now bounded; this checks the bounds offline (no network).
import { readFileSync } from 'fs';
import { rememberPayload, _payloadCacheKeys, PAYLOAD_MAX } from '../lib/pnlHeadless.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const t0 = 1_000_000_000_000;
for (let i = 0; i < 40; i++) rememberPayload(`2026-${String(1 + (i % 12)).padStart(2, '0')}-01|r${i}`, { big: i }, t0 + i * 1000);
ok(_payloadCacheKeys().length === PAYLOAD_MAX, `P&L payload cache keeps at most ${PAYLOAD_MAX} ranges (${_payloadCacheKeys().length})`);
ok(_payloadCacheKeys().at(-1).endsWith('|r39') && !_payloadCacheKeys().some(k => k.endsWith('|r0')), 'newest kept, oldest dropped');
rememberPayload('2026-11-01|2026-11-30', { x: 1 }, t0 + 31 * 60 * 1000 + 40000);
ok(_payloadCacheKeys().length === 1 && _payloadCacheKeys()[0] === '2026-11-01|2026-11-30', 'expired ranges (30 min) are removed on the next write');
rememberPayload('a', 1, t0 + 40 * 60 * 1000); rememberPayload('2026-11-01|2026-11-30', { x: 2 }, t0 + 40 * 60 * 1000 + 1);
ok(_payloadCacheKeys().at(-1) === '2026-11-01|2026-11-30' && _payloadCacheKeys().length === 2, 're-storing a range moves it to the back, no duplicate');
const PH = readFileSync(new URL('../lib/pnlHeadless.js', import.meta.url), 'utf8');
ok(/rememberPayload\(key, data\);/.test(PH) && !/payloadCache\.set\(key, \{ at: Date\.now\(\), data \}\)/.test(PH), 'loadPayload stores through the bounded helper');
const DA = readFileSync(new URL('../lib/dashboardApi.js', import.meta.url), 'utf8');
ok(/NAVAI_CACHE_MB\) \|\| 120\)/.test(DA), 'dashboard API cache default cap is 120 MB of JSON text');

if (fails.length) { console.error(`\n${fails.length} FAILED:\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`test-memory-caches: ${n} checks passed`);
