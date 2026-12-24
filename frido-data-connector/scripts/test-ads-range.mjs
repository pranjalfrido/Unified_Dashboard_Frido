// Item B11 (24 Dec 2026): "Total ad spend last 90 days" gives ONE total + the platform breakdown, the same number on the
// dashboard Ask page and WhatsApp, and the same number the Ads page shows for that range (it slices the same ads-data.json).
// Before: the agent said "₹27.72 Cr across all platforms, plus ₹92.51 L in D2C additional spend" for "26 Sep – 24 Dec".
// Pinned page files of 24 Dec 00:33 UTC (9e21a951). Offline, no BigQuery.
//   node scripts/test-ads-range.mjs
import { execSync } from 'child_process';
const { fastAnswer, adsRangeAnswer } = await import('../lib/fastLane.js');
const { buildSnapshot, SNAPSHOT_FILES } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { toWhatsApp } = await import('../lib/waFormat.js');
const { formatRupees } = await import('../lib/format.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date('2026-12-24T01:00:00Z');
const snap = buildSnapshot(readFiles({ rev: '9e21a951' }), { builtAt: now.toISOString() });
const ads = JSON.parse(execSync('git show 9e21a951:public/ads-data.json', { maxBuffer: 64 << 20 }).toString());

// the Ads page's own slice (src/App.jsx injectAdsFromCache): Σ ads.daily spend per platform over the range
const page = (s, e) => { const by = {}; for (const r of ads.ads.daily) if (r.date >= s && r.date <= e) by[r.platform] = (by[r.platform] || 0) + (r.spend || 0); return by; };
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

ok(SNAPSHOT_FILES.includes('ads-data') && snap.adsDaily?.rows?.length === ads.ads.daily.length, 'ads-data is a snapshot source with every daily row');

{
  const a = fastAnswer(snap, 'Total ad spend last 90 days', { now });
  ok(a.ok, `90 days answered by the lane (${a.reason})`);
  ok(a.range?.start === ads.rollingStart && a.range?.end === ads.rollingEnd, `last 90 days = the page's window ${ads.rollingStart}..${ads.rollingEnd} (${JSON.stringify(a.range)})`);
  const want = page(ads.rollingStart, ads.rollingEnd);
  ok(a.entry.v === sum(want), `total = page total to the rupee (${a.entry.v} vs ${sum(want)})`);
  ok(a.entry.rows.every(([p, v]) => want[p] === v) && a.entry.rows.length === Object.keys(want).length, 'every platform row = page');
  const head = a.text.split('\n')[0];
  ok(head.startsWith(`**${formatRupees(sum(want))}**`) && (head.match(/₹/g) || []).length === 1, `one total in the headline (${head})`);
  ok(/25 Sep – 23 Dec 2026/.test(head), `dates are the data's days, not 26 Sep – 24 Dec (${head})`);
  ok(!/additional|plus/i.test(a.text), 'no second "plus additional spend" number');
  ok(/\| Meta \| ₹21\.60 Cr \|/.test(a.text) && /\| Instamart \|/.test(a.text), 'platform breakdown table');
  ok(/Source: Ads > Overall/.test(a.text), 'source = Ads > Overall');
  const wa = toWhatsApp(a.text, { question: 'Total ad spend last 90 days' });
  const waText = Array.isArray(wa) ? wa.join('\n') : (wa.text || String(wa));
  ok(waText.includes('₹27.72 Cr') && /Meta/.test(waText), `WhatsApp keeps the same total and the breakdown (${waText.slice(0, 120)})`);
  ok(!/\|/.test(waText), 'WhatsApp has no markdown table pipes');
}
{
  const a = fastAnswer(snap, 'ad spend last 7 days', { now });
  ok(a.ok && a.range.start === '2026-12-17' && a.range.end === '2026-12-23' && a.entry.v === sum(page('2026-12-17', '2026-12-23')), 'last 7 days = 17–23 Dec, page total');
  const o = fastAnswer(snap, 'ad spend from 1 oct to 31 oct', { now });
  ok(o.ok && o.entry.v === sum(page('2026-10-01', '2026-10-31')), 'a custom range inside the file = page total');
}
{
  const m = fastAnswer(snap, 'total ad spend this month', { now });
  ok(m.ok && !/\|ads-daily$/.test(m.key) && /all platforms \+ CRED marketing/.test(m.text), 'a month the snapshot holds keeps its own entry (platform + CRED)');
  const far = fastAnswer(snap, 'ad spend last 120 days', { now });
  ok(!far.ok && /outside the Ads daily file/.test(far.reason), 'a range starting before the file goes to the agent');
  const stale = adsRangeAnswer(snap, { start: '2026-12-01', end: '2026-12-10' }, '', new Date('2026-12-25T06:00:00Z'));
  ok(!stale.ok && /stale/.test(stale.reason), 'an old ads file declines');
  const noIdx = fastAnswer({ ...snap, adsDaily: null }, 'Total ad spend last 90 days', { now });
  ok(!noIdx.ok, 'no ads file → agent (no guess)');
  const d2c = fastAnswer(snap, 'D2C ad spend last 90 days', { now });
  ok(!d2c.ok || !/\|ads-daily$/.test(d2c.key || ''), 'a D2C-only ask is not answered with the all-platform total');
}

console.log(`test-ads-range: ${n} passed, ${fails.length} failed`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fails.length ? 1 : 0);
