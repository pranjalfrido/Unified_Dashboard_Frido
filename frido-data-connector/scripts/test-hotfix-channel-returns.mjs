// Hotfix (2 Jan 2027, NAVAI_HOTFIX_LISTS=1): every channel's Return % from NavAI = the Overview channel table / Sales channel tab
// (lib/channelReturns.js), D2C included. Live 00207 answered "D2C return % last month" with the Return Analysis actual-status figure
// (17.32%) while the Overview D2C row showed 21.14% (Dec 2026, same gross); every other channel already matched. Also: the
// channel figure is never the company-wide headline. Offline: a small payload shaped like the December files (no BigQuery).
//   node scripts/test-hotfix-channel-returns.mjs
import process from 'node:process';
import { channelReturns } from '../lib/channelReturns.js';
import { buildSnapshot } from '../lib/snapshot.js';
import { fastAnswer, parseQuestion } from '../lib/fastLane.js';

let n = 0; const fails = [];
const ok = (c, m, d = '') => { if (c) n++; else fails.push(`${m}${d ? ` :: ${d}` : ''}`); };
const now = new Date('2027-01-02T08:30:00Z');   // 14:00 IST, "last month" = Dec 2026
const S = '2026-12-01', E = '2026-12-31', asOf = '2027-01-02T08:28:28Z';
// December 2026 shape (₹ scaled to lakh-ish round numbers, same %s as the live files): Overview D2C 21.14%, Flipkart 37.88%,
// Myntra 33.25%, Amazon 7.81%, EBO 5.73%, Offline 3.49%; company-wide headline 15.91%; Return Analysis D2C 17.32% (actual statuses)
const data = {
  mtdStart: S, mtdEnd: E, asOf, totalRev: 100000, cancellRev: 3000, rtoRevDirect: 9000, returnRev: 2000, cirRev: 1910,
  shopify: { resolvedDailySKU: [{ gross: 35128, totalReturnRev: 7426, subChannel: 'myfrido' }, { gross: 20, totalReturnRev: 0, subChannel: 'shopify international' }] },
  amzSC: { resolvedDailySKU: [{ gross: 11945, totalReturnRev: 933 }] }, amzVC: { resolvedDailySKU: [] },
  flipkart: { resolvedDailySKU: [{ gross: 1261, totalReturnRev: 477.66 }] },
  myntra: { resolvedDailySKU: [{ gross: 1477, totalReturnRev: 491.1 }] },
  ebo: { resolvedDailySKU: [{ gross: 4349, totalReturnRev: 249.2 }] },
  chMap: { offline_sales: { rev: 5005, returnRev: 174.7 }, Flipkart: { rev: 1302, returnRev: 477.66 } },
};
const ra = { asOf, views: { [JSON.stringify({ start: S, end: E })]: { kpis: { returnPct: 17.32, rtoPct: 10.1, cirPct: 2.2, cancelPct: 5.02, rtoRev: 3548, cirRev: 773, cancelRev: 1763 } } } };
const snap = buildSnapshot({ 'pnl-data-lastmonth': data, 'return-analysis-data': ra });
const cr = channelReturns(data);
const company = (3000 + 9000 + 2000 + 1910) / 100000 * 100;
const first = t => { const m = String(t || '').match(/-?\d+(?:\.\d+)?%/); return m ? parseFloat(m[0]) : null; };
const CH = [['D2C', 'd2c'], ['Amazon', 'amazon'], ['Flipkart', 'flipkart'], ['Myntra', 'myntra'], ['EBO', 'ebo'], ['Offline', 'offline']];
const QS = c => [`${c} return % last month`, `${c} returns % in december`, `what was ${c} return rate last month`, `${c.toUpperCase()} RETURN PERCENTAGE LAST MONTH`];

const run = on => { if (on) process.env.NAVAI_HOTFIX_LISTS = '1'; else delete process.env.NAVAI_HOTFIX_LISTS; };

// ── switch on: every channel, four wordings, = the Overview channel table; never the company-wide figure ──
run(true);
for (const [name, sc] of CH) {
  const want = +cr[sc].pct.toFixed(2);
  for (const q of QS(name)) {
    const a = fastAnswer(snap, q, { now });
    const got = first(a.text);
    ok(a.ok && got != null && Math.abs(got - want) < 0.006, `on: "${q}" = Overview ${want}%`, `${got} · ${String(a.text || a.reason).split('\n')[0].slice(0, 110)}`);
    ok(!(got != null && Math.abs(got - company) < 0.006), `on: "${q}" is not the company-wide ${company.toFixed(2)}%`);
  }
}
ok(Math.abs(cr.d2c.pct - 21.14) < 0.01 && Math.abs(cr.flipkart.pct - 37.88) < 0.01, 'fixture: D2C 21.14%, Flipkart 37.88% (the page\'s December numbers)', `${cr.d2c.pct} ${cr.flipkart.pct}`);
const d2c = fastAnswer(snap, 'D2C return % last month', { now });
ok(/Overview channel table|Sales → channel tab/.test(d2c.text) && /₹/.test(d2c.text), 'on: D2C answer names the Overview / Sales channel source and gives the ₹', d2c.text?.split('\n').slice(-2).join(' / '));
// the Return Analysis number when it is asked for by name (components RTO / CIR / cancel)
for (const q of ['D2C return analysis last month', 'D2C overall return rate (RTO + CIR + cancellations) last month']) {
  const a = fastAnswer(snap, q, { now });
  ok(!a.ok || Math.abs(first(a.text) - 17.32) < 0.006, `on: "${q}" stays the Return Analysis figure (or goes to the agent)`, String(a.text || a.reason).split('\n')[0].slice(0, 110));
}
// by channel: the table = channelReturns, every row
const all = fastAnswer(snap, 'return % by channel last month', { now });
for (const [name, sc] of CH) {
  const row = (all.text || '').split('\n').find(l => l.startsWith(`| ${name} |`));
  ok(row && Math.abs(first(row) - cr[sc].pct) < 0.006, `on: by-channel table row ${name} = Overview`, row);
}
// parse level: D2C → returns_pct / d2c
const p = parseQuestion('d2c return % last month', now);
ok(p.metric === 'returns_pct' && p.scope === 'd2c', 'on: parse D2C return % → returns_pct / d2c', JSON.stringify(p));

// ── switch off: today's behaviour (D2C = Return Analysis figure), other channels unchanged ──
run(false);
const off = fastAnswer(snap, 'D2C return % last month', { now });
ok(Math.abs(first(off.text) - 17.32) < 0.006, 'off: D2C return % unchanged (Return Analysis figure, as live 00207)', off.text?.split('\n')[0]);
const offFk = fastAnswer(snap, 'Flipkart return % last month', { now });
ok(Math.abs(first(offFk.text) - 37.88) < 0.006, 'off: Flipkart unchanged (Overview 37.88%)', offFk.text?.split('\n')[0]);

if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-hotfix-channel-returns: ${fails.length} FAILED of ${n + fails.length}`); process.exit(1); }
console.log(`test-hotfix-channel-returns: ${n} checks passed (6 channels × 4 wordings = Overview, never company-wide; D2C fixed; switch off unchanged)`);
