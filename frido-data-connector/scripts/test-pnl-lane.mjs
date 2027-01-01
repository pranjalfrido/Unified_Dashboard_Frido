// The P&L lane (lib/pnlLane.js + lib/pnlProduct.js, 22 Dec 2026) on the P&L page's OWN numbers: the page bundle runs offline
// on saved pnl-data files (scripts/fixtures/pnl-offline.mjs), and every answer is checked against the page's Financial View
// row / Total row / KPI strip for the same input. Includes both reported live failures (22 Dec) as regressions.
import './fixtures/pnl-offline.mjs';
import assert from 'node:assert/strict';
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';   // the saved files' day: MTD = 1–18 Dec, last month = Nov
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent } = await import('../lib/intent.js');
const { pnlLaneAnswer, pnlComparePrerun, wantsLane } = await import('../lib/pnlLane.js');
const { headlineGuard } = await import('../lib/intent.js');
const { keyColumns } = await import('../lib/tableHints.js');

let n = 0; const fails = []; const skipped = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const eq2 = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)}`);
const summaries = new Map();
async function getSummary(tab, start, end) {
  const k = `${tab}|${start}|${end}`;
  if (!summaries.has(k)) {
    const data = savedPayload(start, end);
    if (!data) throw Object.assign(new Error(`no saved payload for ${start}..${end}`), { skip: true });
    summaries.set(k, runPnl({ tab, start, end, data }).then(summary => ({ summary, asOf: data.asOf, source: 'saved' })));
  }
  return summaries.get(k);
}
const deps = { getSummary, access: () => ({ ok: true }), status: () => () => {} };
const now = new Date(process.env.PULSE_NOW);
const d2cNov = (await getSummary('shopify', '2026-11-01', '2026-11-30')).summary;
const names = { products: d2cNov.fvRows.filter(r => r.sc).map(r => ({ sub: r.sc, category: r.cat })), categories: [...new Set(d2cNov.fvRows.map(r => r.cat).filter(Boolean))] };
const P = (q, history = []) => parseIntent(q, { now, history, names });
const ask = async (q, history = []) => { try { return await pnlLaneAnswer(P(q, history), q, deps); } catch (e) { if (e.skip) { skipped.push(`${q}: ${e.message}`); return 'skip'; } throw e; } };
const SHOW = process.argv.includes('--show');
const show = (q, r) => { if (SHOW) console.log(`\n### ${q}\n${r?.text}\n${JSON.stringify(r?.tableKeys)}`); };

const { formatRupees, indianInt } = await import('../lib/format.js');
const R = n => formatRupees(n), PC = n => `${n.toFixed(1)}%`, X = n => `${n.toFixed(2)}x`;
const row = async (tab, s, e, sc) => (await getSummary(tab, s, e)).summary.fvRows.find(r => r.sc === sc);
// a table row's cells by column name: col(text, 'Oct 2026', 'CM2 %') (the first table whose header has that column)
const col = (text, label, name) => { const lines = text.split('\n'); const hi = lines.findIndex(l => l.startsWith('| ') && l.split(' | ').map(c => c.replace(/[|*]/g, '').trim()).includes(name)); if (hi < 0) return null; const hs = lines[hi].split(' | ').map(c => c.replace(/[|*]/g, '').trim()); const c = cell(lines.slice(hi).join('\n'), label); return c ? c[hs.indexOf(name) - 1] : null; };
const cell = (text, label) => { const m = new RegExp(`^\\| \\**${label.replace(/[%()]/g, '\\$&')}\\** \\| (.*) \\|$`, 'm').exec(text); return m ? m[1].split(' | ').map(c => c.replace(/\*/g, '').trim()) : null; };
const has = (text, ...parts) => parts.every(p => text.includes(p));

// ── (a) REGRESSION 22 Dec: "Posture corrector pro D2C ROAS last month" = the product drawer, ROAS headline, no 90-day file,
//    no company total. Drawer (live, Nov 2026): units 27,698 · ASP ₹907 · ₹2.51 Cr · net ₹1.63 Cr · returns 23.6% · COGS 21.6% ·
//    GM 78.4% · SnD 18.5% · CM1 59.9% · ROAS 2.67× · breakeven 2.19× · CM2 10.9%.
const qa = 'Posture corrector pro D2C ROAS last month';
{
  const r = await ask(qa); show(qa, r);
  ok(wantsLane(P(qa), qa)?.kind === 'product', '(a) goes to the P&L lane as one product');
  ok(r.text.startsWith('**ROAS 2.67x** · Orthotics Posture Corrector Pro · D2C · Nov 2026'), `(a) headline is ROAS: ${r.text.split('\n')[0]}`);
  for (const [label, want] of [['Units', '27,698'], ['ASP', '₹907'], ['Gross revenue', '₹2.51 Cr'], ['Net revenue', '₹1.63 Cr'], ['Returns %', '23.6%'], ['COGS %', '21.6%'], ['GM %', '78.4%'], ['SnD %', '18.5%'], ['CM1 %', '59.9%'], ['ROAS', '2.67x'], ['CM2 %', '11.0%']])   // CM2 11.0% on this 19 Dec saved file with the page code of 23 Dec (re-vendor aae5c05d); 10.9% on main's 22 Dec file = the live drawer
    ok(cell(r.text, label)?.[0] === want, `(a) ${label} = drawer ${want} (got ${cell(r.text, label)?.[0]})`);
  // breakeven ROAS = gross ex GST ÷ CM1 = 2.18x on the 19 Dec saved file; the live drawer showed 2.19x (data moved since 19 Dec)
  const pr = await row('shopify', '2026-11-01', '2026-11-30', 'Orthotics Posture Corrector Pro');
  ok(cell(r.text, 'Breakeven ROAS')?.[0] === X(pr.excRev / pr.cm1), '(a) breakeven ROAS = excRev ÷ CM1 of the page row');
  ok(!/9\.01 Cr|90[- ]day|Total/i.test(r.text), '(a) no 90-day file, no Total row');
  eq2(r.tableKeys, ['Value'], '(a) phone key column');
  ok(headlineGuard(r.text, P(qa)).fixed === null, '(a) the headline guard leaves the lane answer alone');
  // follow-ups reuse the product: "and CM2?", "Amazon?", "last 3 months"
  const h = [qa];
  const c2 = await ask('and CM2?', h); show('and CM2?', c2);
  ok(c2.text.startsWith(`**CM2 % ${PC(pr.cm2Pct)}** · Orthotics Posture Corrector Pro · D2C · Nov 2026`), `"and CM2?": ${c2.text.split('\n')[0]}`);
  const am = await ask('Amazon?', [...h, 'and CM2?']); show('Amazon?', am);
  const ar = await row('amazon', '2026-11-01', '2026-11-30', 'Orthotics Posture Corrector Pro');
  ok(ar ? am.text.startsWith(`**CM2 % ${PC(ar.cm2Pct)}** · Orthotics Posture Corrector Pro · Amazon · Nov 2026`) : /No Amazon P&L row/.test(am.text), `"Amazon?": ${am.text.split('\n')[0]}`);
  const m3 = await ask('last 3 months', [...h, 'and CM2?']); show('last 3 months', m3);
  if (m3 !== 'skip') {
    for (const [mon, s, e] of [['Sep 2026', '2026-09-01', '2026-09-30'], ['Oct 2026', '2026-10-01', '2026-10-31'], ['Nov 2026', '2026-11-01', '2026-11-30']]) {
      // the 20 Oct saved Sep payload is an older shape the page code misreads (D2C net ₹1.77 Cr vs Sales ₹22.6 Cr): blank + note (23 Dec 2026)
      let x = null; try { x = await row('shopify', s, e, 'Orthotics Posture Corrector Pro'); } catch (err) { if (err?.code !== 'PNL_MISREAD') throw err; }
      const c = cell(m3.text, mon);
      if (!x) { ok(c && c.every(v => v === '—') && new RegExp(`${mon}: can't be read from the data`).test(m3.text), `"last 3 months" ${mon} misread payload = blank row + note (${c})`); continue; }
      const got = [col(m3.text, mon, 'CM2 %'), col(m3.text, mon, 'CM2')];
      ok(got[1] === R(x.cm2) && got[0] === (x.cm2Pct == null ? '—' : PC(x.cm2Pct)), `"last 3 months" ${mon} = page row (${got})`);
    }
  }
}

// ── (a2) 25 Dec 2026, one rule: "last N months" = the N complete months; this month to date as a separate, labelled row only
//    when it has data (here the saved Nov payload stands in for 1–14 Dec), never in the headline
{
  const q = 'Posture corrector pro D2C CM2 last 3 months';
  const dates = { month_start: '2026-12-01', yesterday: '2026-12-14' };
  const withMtd = { ...deps, dates, getSummary: (tab, s, e) => (s === '2026-12-01' ? getSummary(tab, '2026-11-01', '2026-11-30') : getSummary(tab, s, e)) };
  let r = null; try { r = await pnlLaneAnswer(P(q), q, withMtd); } catch (e) { if (!e.skip) throw e; skipped.push(`${q}: ${e.message}`); }
  if (r) {
    show(q, r);
    ok(/^\| Sep 2026 \|/m.test(r.text) && /^\| Nov 2026 \|/m.test(r.text) && !/^\| Dec 2026 \|/m.test(r.text), '(a2) the 3 complete months Sep–Nov');
    ok(/^\| 1–14 Dec 2026 \(month to date\) \|/m.test(r.text) && /The last 3 complete months; 1–14 Dec 2026 is month to date, shown separately \(not in the combined figure\)\./.test(r.text), `(a2) MTD row apart + note: ${r.text}`);
    ok(!/Dec/.test(r.text.split('\n')[0]), '(a2) the headline compares complete months only');
    const empty = { ...deps, dates, getSummary: async (tab, s, e) => (s === '2026-12-01' ? { summary: { fvRows: [] }, asOf: null, source: 'saved' } : getSummary(tab, s, e)) };
    const r2 = await pnlLaneAnswer(P(q), q, empty);
    ok(!/month to date/.test(r2.text), '(a2) no MTD row when this month has no data');
  }
}

// ── (b) REGRESSION 22 Dec: "Last month and current month D2C P&L variance" — no permission stop, like for like (1–18 Dec vs
//    1–18 Nov, not full Nov vs MTD), headline about the P&L (CM2 % + net revenue), no "top of N", phone keys Current · Change.
const qb = 'Last month and current month D2C P&L variance';
{
  const r = await ask(qb); show(qb, r);
  const k = (await getSummary('shopify', '2026-12-01', '2026-12-18')).summary, kp = (await getSummary('shopify', '2026-11-01', '2026-11-18')).summary;
  ok(has(r.text, '| Metric | 1–18 Dec 2026 | 1–18 Nov 2026 | Change |', 'Like for like: the same 18 complete days'), '(b) like for like 18 v 18 days');
  ok(!/top of|\| Nov 2026 \||30 days|full Nov/i.test(r.text), '(b) no "top of N", no full-November column');
  ok(r.text.startsWith(`**CM2 % ${PC(k.kpi.cm2Pct)}** (1–18 Dec 2026) vs ${PC(kp.kpi.cm2Pct)} (1–18 Nov 2026)`), `(b) headline = CM2 % from the page KPIs: ${r.text.split('\n')[0]}`);
  ok(cell(r.text, 'Net revenue')?.slice(0, 2).join('|') === `${R(k.net)}|${R(kp.net)}`, '(b) net revenue both periods = page');
  ok(cell(r.text, 'ROAS')?.slice(0, 2).join('|') === `${X(k.kpi.roas)}|${X(kp.kpi.roas)}`, '(b) ROAS both periods = page KPI');
  ok(/Dec full-month projection at the current run-rate: net revenue ₹/.test(r.text) && /not a dashboard figure/.test(r.text), '(b) projection line, labelled');
  eq2(r.tableKeys, [{ key: '1–18 Dec 2026', show: ['1–18 Dec 2026', 'Change'] }], '(b) phone shows Metric · Current · Change');
  eq2(keyColumns(qb, r.text), [{ key: '1–18 Dec 2026', show: ['1–18 Dec 2026', 'Change'] }], '(b) the table hint finds the same columns');
  const d = await ask('Do it', [qb]); show('Do it', d);
  ok(d.text === r.text, '(b) "Do it" after the stopped answer = the full compare');
  ok(headlineGuard(r.text, P(qb)).fixed === null, '(b) headline guard leaves it alone');
}

// ── more products / categories / channels / metrics (fix 3: ≥5) ──
{
  // a category on Amazon: the page's Total-row formula over that category's rows
  const q = 'Footwear CM1 Amazon last month', r = await ask(q); show(q, r);
  const rows = (await getSummary('amazon', '2026-11-01', '2026-11-30')).summary.fvRows.filter(x => x.cat === 'Footwear');
  const S = f => rows.reduce((a, x) => a + (x[f] || 0), 0);
  ok(cell(r.text, 'Gross revenue')?.[0] === R(S('gross')) && cell(r.text, 'ROAS')?.[0] === X(S('excRev') / S('spend')) && cell(r.text, 'CM2')?.[0] === R(S('cm1') - S('spend')), `${q}: category sums`);
  ok(r.text.startsWith('**CM1 %') && /Footwear \(category\) · Amazon · Nov 2026/.test(r.text), `${q}: headline`);
}
{
  // the top Amazon product by gross, ROAS this month
  const top = [...(await getSummary('amazon', '2026-12-01', '2026-12-18')).summary.fvRows].sort((a, b) => b.gross - a.gross)[0];
  const q = `${top.sc} amazon roas this month`, r = await ask(q); show(q, r);
  ok(r.text.startsWith(`**ROAS ${X(top.roas)}** · ${top.sc} · Amazon · 1–18 Dec 2026`), `${q}: ${r.text.split('\n')[0]}`);
}
{
  // family (31 Dec 2026 rule: 2–4 products of ONE type): "slipper" = 2 slippers; the Total row is these rows only (never the channel total)
  const q = 'slipper roas d2c last month', r = await ask(q); show(q, r);
  const rows = (await getSummary('shopify', '2026-11-01', '2026-11-30')).summary.fvRows.filter(x => /slippers/i.test(x.sc));
  ok(rows.length >= 2 && cell(r.text, 'Total')?.[0] === X(rows.reduce((a, x) => a + x.excRev, 0) / rows.reduce((a, x) => a + x.spend, 0)), `${q}: family Total = ΣexcRev ÷ Σspend of ${rows.length} rows`);
  ok(/^Covers: Cloud Comfort Slippers, Cloud Comfort Arch Support Slippers$/m.test(r.text), `${q}: one Covers line`);
  // "posture corrector" = 3 correctors + a Posture Corrector SEAT (another product type) → not answered here: "which one?" is asked
  const q2 = 'posture corrector roas d2c last month';
  ok(await ask(q2) === null, `${q2}: mixed product types → the lane steps aside (the question is asked)`);
  ok(await ask('knee cm2 d2c last month') === null, 'knee: 7 products of 5 types → the lane steps aside');
  ok(rows.every(x => r.text.includes(`| ${x.sc} | ${X(x.roas)} |`)), `${q}: each product row = page`);
}
{
  // category compare, channel defaulted to D2C (noted)
  const q = 'insoles cm2 this month vs last month', r = await ask(q); show(q, r);
  ok(/Channel not named: showing D2C/.test(r.text) && /Insoles \(category\) · D2C/.test(r.text) && r.text.startsWith('**CM2 %'), `${q}: ${r.text.split('\n')[0]}`);
}
{
  // channel level, P&L-only metric: Amazon CM2 last month = the page's KPI
  const q = 'Amazon CM2 last month', r = await ask(q); show(q, r);
  const k = (await getSummary('amazon', '2026-11-01', '2026-11-30')).summary;
  ok(r.text.startsWith(`**CM2 % ${PC(k.kpi.cm2Pct)}** · Amazon · Nov 2026`), `${q}: ${r.text.split('\n')[0]}`);
}
{
  const q = 'Flipkart gross margin this month', r = await ask(q); show(q, r);
  const k = (await getSummary('flipkart', '2026-12-01', '2026-12-18')).summary;
  ok(r.text.startsWith(`**GM % ${PC(k.kpi.gmPct ?? k.gmPct)}** · Flipkart · 1–18 Dec 2026`), `${q}: ${r.text.split('\n')[0]}`);
}
{
  // a D2C product with no Amazon row → says so (never another file's number)
  const am = new Set((await getSummary('amazon', '2026-11-01', '2026-11-30')).summary.fvRows.map(x => x.sc));
  const only = d2cNov.fvRows.filter(x => x.sc && !am.has(x.sc) && !names.products.some(p => p.sub !== x.sc && p.sub.toLowerCase().includes(x.sc.toLowerCase()))).sort((a, b) => b.gross - a.gross)[0];
  if (only) { const q = `${only.sc} ROAS on amazon last month`, r = await ask(q); show(q, r); ok(r.meta?.kind === 'pnl_no_row' && /No Amazon P&L row/.test(r.text), `${q}: no-row message`); }
}
// what the lane leaves to the agent (the agent gets the parsed question + the same sources)
for (const q of ['why did D2C CM2 fall vs last month', 'top 10 products by ROAS on D2C last month', 'D2C revenue last month', 'posture corrector pro units last month', 'D2C CM2 by product last month'])
  ok(wantsLane(P(q), q) === null, `agent path: ${q}`);
ok(wantsLane({ metrics: ['roas'], entity: { level: 'product', several: true, names: Array.from({ length: 12 }, (_, i) => `P${i}`) }, channel: 'd2c', period: {}, periodType: 'closed_month' }, 'x') === null, '10+ matching products: the agent asks which (true ambiguity)');
{
  const q = 'why did D2C CM2 rise vs last month';
  const pre = await pnlComparePrerun(P(q), q, deps);
  ok(pre && /\| Metric \| 1–18 Dec 2026 \| 1–18 Nov 2026 \| Change \|/.test(pre.text), 'agent "why" compare gets the like-for-like P&L table pre-run');
}
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); process.exit(1); }
console.log(`test-pnl-lane: ${n} checks passed${skipped.length ? ` (${skipped.length} skipped: ${skipped.join('; ')})` : ''}`);
process.exit(0);
