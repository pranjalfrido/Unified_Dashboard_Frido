// P&L cache, prefetched months (31 Dec 2026, after canary 00190-rih: the daily prefetch read the D2C months at 08:00 but the
// 1 h live lifetime dropped them by mid-morning, so the CM2 trend went cold and timed out). Prefetched whole months live 26 h and
// are not pushed out by ordinary entries; ordinary callers keep the 1 h lifetime. Stub run(), no BigQuery.
//   node scripts/test-pnl-prefetch-cache.mjs
import { pnlCacheGet, pnlCachePut, PREFETCH_MS, _resetPnlCache } from '../lib/pnlCache.js';
import { getPnlSummary } from '../lib/pnlTool.js';

let n = 0, bad = 0;
const ok = (c, m, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? ` :: ${x}` : ''}`); } };
const H = 3600000, t0 = Date.parse('2026-12-31T02:30:00Z');

_resetPnlCache();
pnlCachePut('shopify', '2026-11-01', '2026-11-30', { summary: { net: 1 }, source: 'prefetch' }, t0);
pnlCachePut('amazon', '2026-11-01', '2026-11-30', { summary: { net: 2 }, source: 'live' }, t0);
ok(PREFETCH_MS === 26 * H, 'prefetched months live 26 h');
ok(pnlCacheGet('shopify', '2026-11-01', '2026-11-30', t0 + 5 * H)?.summary?.net === 1, 'prefetched month still there 5 h later (was dropped after 1 h)');
ok(pnlCacheGet('amazon', '2026-11-01', '2026-11-30', t0 + 2 * H) === null, 'an ordinary live entry still expires after 1 h');
ok(pnlCacheGet('shopify', '2026-11-01', '2026-11-30', t0 + 27 * H) === null, 'prefetched month expires after 26 h');

// eviction: 6 prefetched months survive 40 ordinary entries
_resetPnlCache();
for (let m = 6; m <= 11; m++) pnlCachePut('shopify', `2026-${String(m).padStart(2, '0')}-01`, 'x', { summary: { m }, source: 'prefetch' }, t0);
for (let i = 0; i < 40; i++) pnlCachePut('amazon', `d${i}`, 'x', { summary: { i }, source: 'live' }, t0);
ok([6, 7, 8, 9, 10, 11].every(m => pnlCacheGet('shopify', `2026-${String(m).padStart(2, '0')}-01`, 'x', t0 + H / 2)), 'prefetched months are not pushed out by 40 ordinary entries');
ok(pnlCacheGet('amazon', 'd39', 'x', t0 + H / 2) && !pnlCacheGet('amazon', 'd0', 'x', t0 + H / 2), 'ordinary entries keep their own most-recent 24');
// the prefetch part is capped too (12): the oldest prefetched entry goes first
for (let i = 0; i < 14; i++) pnlCachePut('flipkart', `p${i}`, 'x', { summary: { i }, source: 'prefetch' }, t0);
ok(pnlCacheGet('flipkart', 'p13', 'x', t0 + H) && !pnlCacheGet('shopify', '2026-06-01', 'x', t0 + H), 'prefetched entries capped at 12 (oldest out first)');

// getPnlSummary keep: 'prefetch' stores for the day; a live hit is turned into a prefetch entry; ordinary calls unchanged
_resetPnlCache();
let runs = 0;
const run = async () => { runs++; return { net: 42 }; };
await getPnlSummary('shopify', '2026-10-01', '2026-10-31', { run, keep: 'prefetch' });
ok(runs === 1 && pnlCacheGet('shopify', '2026-10-01', '2026-10-31', Date.now() + 5 * H)?.summary?.net === 42, 'keep: prefetch → kept beyond 1 h');
await getPnlSummary('amazon', '2026-10-01', '2026-10-31', { run });
ok(pnlCacheGet('amazon', '2026-10-01', '2026-10-31', Date.now() + 2 * H) === null, 'ordinary getPnlSummary still 1 h');
await getPnlSummary('flipkart', '2026-10-01', '2026-10-31', { run });
await getPnlSummary('flipkart', '2026-10-01', '2026-10-31', { run, keep: 'prefetch' });
ok(runs === 3 && pnlCacheGet('flipkart', '2026-10-01', '2026-10-31', Date.now() + 5 * H)?.summary?.net === 42, 'a live hit read by the prefetch becomes a day entry (no second render)');
const again = await getPnlSummary('shopify', '2026-10-01', '2026-10-31', { run });
ok(runs === 3 && again.summary.net === 42 && again.source === 'cache', 'the analyst / pnl tool read hits the prefetched month');

console.log(`test-pnl-prefetch-cache: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
