// Ranked product / category lists (lib/topList.js, item D17, 24 Dec 2026). Golden case: canary 00160 "Top 10 D2C products by
// gross revenue last month" took 18–42 s on the agent and said "the P&L product breakdown is sorted by CM1, not gross revenue".
// Now: the P&L page's own Financial View rows (page bundle run OFFLINE on the pinned files, scripts/fixtures/pnl-offline.mjs),
// sorted by the asked metric in code, no model call. Every rank is checked against the page rows.
//   node scripts/test-top-list.mjs [--show]
import './fixtures/pnl-offline.mjs';
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent } = await import('../lib/intent.js');
const { topListAnswer, wantsTopList } = await import('../lib/topList.js');
const { wantsLossList } = await import('../lib/lossList.js');
const { valuesOf } = await import('../lib/pnlProduct.js');
const { formatRupees } = await import('../lib/format.js');
const { toWhatsApp } = await import('../lib/waFormat.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const SHOW = process.argv.includes('--show');
const cache = new Map();
const getSummary = async (tab, start, end) => {
  const k = `${tab}|${start}|${end}`;
  if (!cache.has(k)) { const data = savedPayload(start, end); cache.set(k, runPnl({ tab, start, end, data }).then(summary => ({ summary, asOf: data.asOf, source: 'saved' }))); }
  return cache.get(k);
};
const deps = { getSummary, access: () => ({ ok: true }), status: () => () => {} };
const now = new Date(process.env.PULSE_NOW);
const nov = (await getSummary('shopify', '2026-11-01', '2026-11-30')).summary;
const names = { products: nov.fvRows.filter(r => r.sc).map(r => ({ sub: r.sc, category: r.cat })), categories: [...new Set(nov.fvRows.map(r => r.cat).filter(Boolean))] };
const P = q => parseIntent(q, { now, names });
const ask = async q => { const t0 = Date.now(); const r = await topListAnswer(P(q), q, deps); if (SHOW) console.log(`\n### ${q} (${Date.now() - t0} ms)\n${r?.text}`); return r; };
const rowsOf = t => t.split('\n').filter(l => /^\| \d+ \|/.test(l)).map(l => l.split('|').map(x => x.trim()).filter(Boolean));

// 1. golden
{
  const q = 'Top 10 D2C products by gross revenue last month';
  const t0 = Date.now();
  const r = await ask(q);
  const ms = Date.now() - t0;
  ok(r?.text, 'golden answered in code');
  const want = nov.fvRows.filter(r => r.sc).map(r => ({ name: r.sc, v: valuesOf([r]).gross })).sort((a, b) => b.v - a.v).slice(0, 10);
  const rows = rowsOf(r.text);
  ok(rows.length === 10 && rows.every((x, i) => x[1] === want[i].name), `golden: the page's top 10 by gross, in order (${rows.map(x => x[1]).slice(0, 3)} vs ${want.map(x => x.name).slice(0, 3)})`);
  ok(rows.every((x, i) => x[3] === formatRupees(want[i].v)), 'golden: the gross column = page rows to the rupee label');
  const head = r.text.split('\n')[0];
  ok(/^\*\*Top 10 D2C products by gross revenue · Nov 2026\*\* — together ₹/.test(head) && /% of all D2C products\)/.test(head), `golden: headline names gross revenue + together + share (${head})`);
  ok(!/sorted by CM1|CM1, not/i.test(r.text), 'golden: never "sorted by CM1"');
  ok(/\| # \| Product \| Category \| Gross revenue \| Net revenue \| CM2 % \|/.test(r.text), 'golden: asked metric is the first number column');
  ok(ms < 5000, `golden: < 5 s offline (${ms} ms)`);
  const wa = toWhatsApp(r.text, { question: q });
  const waText = Array.isArray(wa) ? wa.join('\n') : (wa.text || String(wa));
  ok(waText.includes(rows[0][1]) && waText.includes(rows[0][3]), 'WhatsApp keeps the #1 product and its gross');
}
// 2. other metrics / directions / levels
{
  const r = await ask('bottom 5 D2C products by CM2 last month');
  const rows = rowsOf(r.text);
  const want = nov.fvRows.filter(r => r.sc).map(r => ({ name: r.sc, v: valuesOf([r]).cm2 })).filter(x => x.v != null).sort((a, b) => a.v - b.v).slice(0, 5);
  ok(rows.length === 5 && rows.every((x, i) => x[1] === want[i].name), `bottom 5 by CM2 ascending (${rows.map(x => x[1])})`);
  const roas = await ask('top 5 D2C products by ROAS last month');
  const rr = rowsOf(roas.text).map(x => Number(x[3].replace('x', '')));
  ok(rr.length === 5 && rr.every((v, i) => i === 0 || v <= rr[i - 1]), 'ROAS ranked high to low');
  ok(/left out of a ROAS ranking/.test(roas.text) && !/together/.test(roas.text.split('\n')[0]), 'ROAS: small rows left out and said; no "together" sum of a ratio');
  const cat = await ask('top 3 D2C categories by net revenue last month');
  ok(cat && /\| # \| Category \| Net revenue \| CM2 % \|/.test(cat.text) && rowsOf(cat.text).length === 3, 'category level with the net revenue column');
  const units = await ask('top 5 D2C products by units last month');
  ok(units && /by units/.test(units.text), 'units ranking');
}
// 3. what it leaves alone
{
  const none = ['top 10 products by gross revenue last month',     // no channel + sales metric: all channels = Sales page
    'which products grew most last month vs oct', 'top 10 loss products d2c', 'why are D2C products down', 'D2C gross revenue last month',
    'top 10 skus by stock', 'Posture corrector pro D2C ROAS last month'];
  for (const q of none) ok(!wantsTopList(P(q), q), `not a top list: "${q}"`);
  ok(wantsLossList(P('top 10 loss products d2c'), 'top 10 loss products d2c'), 'loss lists stay with lib/lossList.js');
  const m = wantsTopList(P('top 10 products by CM2 last month'), 'top 10 products by CM2 last month');
  ok(m?.channel === 'd2c' && m.defaultedChannel, 'a margin list with no channel = D2C, said');
  const d = wantsTopList(P('best selling D2C products last month'), 'best selling D2C products last month');
  ok(d?.field === 'gross' && d.dir === 'desc' && d.n === 10, `"best selling" = top 10 by gross (${JSON.stringify(d)})`);
}

console.log(`test-top-list: ${n} passed, ${fails.length} failed`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fails.length ? 1 : 0);
