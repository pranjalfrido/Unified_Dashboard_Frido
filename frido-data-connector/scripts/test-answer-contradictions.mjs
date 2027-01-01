// Answer checker: contradictory numbers in one sentence (lib/answerChecker.js fixContradictions, NAVAI_CHECKER=1).
// Golden: the "wow" answer of canary 00191-qes ("Orders also nearly grew 24% (+91.2%)"). Pure, no model, no BigQuery.
//   node scripts/test-answer-contradictions.mjs
import fs from 'node:fs';
import { fixContradictions as F, checkAnswer } from '../lib/answerChecker.js';
import { ensureChangeLine } from '../lib/changeLine.js';
import { toWhatsApp } from '../lib/waFormat.js';
import { claimCheck } from '../lib/answerFix.js';

let n = 0, bad = 0;
const ok = (c, m, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? ` :: ${String(x).slice(0, 700)}` : ''}`); } };

// ── golden: the wow answer, verbatim from canary 00191-qes (31 Dec 2026), and the tool line it came from ──
const WOW = `**D2C gross revenue ₹9.79 Cr · 21–27 Dec 2026 (Mon–Sun) vs ₹6.36 Cr · 14–20 Dec 2026 (Mon–Sun) · +54.0% (+₹3.43 Cr)**

The jump was almost entirely volume-driven: units grew 83.6% (+₹5.32 Cr volume effect), while ASP fell from ₹1,270 to ₹1,065 (−₹1.88 Cr price/mix effect). Orders also nearly grew 24% (+91.2%), with AOV dropping from ₹1,765 to ₹1,421.

**Top 3 contributors:**
| Product | Category | Change | % of previous period |
|---|---|---|---|
| Orthotics Posture Corrector | Orthotics | +₹1.01 Cr | +15.9% |
| Orthopaedic Heating Belt | Personal Care | +₹31.56 L | +5.0% |
| Ultimate Car Neck Rest Pillow | Pillows | +₹19.68 L | +3.1% |

Source: Sales page · D2C · 21–27 Dec 2026 vs 14–20 Dec 2026 · Sales page daily data as of 31 Dec 2026 05:28 IST`;
const EVID = 'PERIOD COMPARE d2c 2026-12-21..2026-12-27 vs 2026-12-14..2026-12-20\ngross ₹9.79 Cr vs ₹6.36 Cr (+54.0%)\nunits 91,452 vs 49,812 (+83.6%)\norders 68,895 vs 36,034 (+91.2%)\nAOV ₹1,421 vs ₹1,765';
{
  const r = F(WOW, EVID);
  ok(/Orders also grew 91\.2%, with AOV dropping from ₹1,765 to ₹1,421\./.test(r.text), 'golden wow: "nearly grew 24% (+91.2%)" → "grew 91.2%" (the computed value)', r.text);
  ok(!/24%/.test(r.text) && !/nearly grew/.test(r.text), 'golden wow: the wrong figure and its "nearly" are gone');
  ok(r.fixes.length === 1 && r.fixes[0].rule === 'pct_vs_pct' && r.fixes[0].from === '24%' && r.fixes[0].to === '91.2%', 'golden wow: exactly one fix, logged with from / to', JSON.stringify(r.fixes));
  ok(r.text.replace('Orders also grew 91.2%', 'Orders also nearly grew 24% (+91.2%)') === WOW, 'golden wow: nothing else in the answer changes');
  ok(F(r.text, EVID).fixes.length === 0, 'golden wow: idempotent');
  // the whole path for this answer: contradiction fixed, then the change line, then WhatsApp
  const full = ensureChangeLine(r.text);
  const wa = toWhatsApp(full, { baseUrl: 'https://frido-navigator.vercel.app' }).text;
  ok(/D2C gross revenue: ₹6\.36 Cr → ₹9\.79 Cr \(▲ \+54\.0%\)/.test(wa) && /Orders also grew 91\.2%/.test(wa) && !/24%/.test(wa), 'golden wow on WhatsApp: change line + corrected orders sentence', wa);
}

// evidence decides between the two figures; with none, the bracketed (precise) figure
ok(F('Orders grew 91.2% (+24%) week on week.', 'orders +91.2%').text === 'Orders grew 91.2% week on week.', 'the figure in the tool results wins even when it is the one in words');
ok(F('Orders grew 24% (+91.2%).', '').text === 'Orders grew 91.2%.', 'no evidence: the bracketed figure');
ok(F('Revenue fell 12% (−8.9%) last month.', 'revenue −8.9%').text === 'Revenue fell 8.9% last month.', 'down: sign kept');
ok(F('Revenue grew 5% (−8.9%) last month.', 'revenue −8.9%').text === 'Revenue fell 8.9% last month.', 'verb direction follows the computed sign');
// pattern 2: words vs the sentence's own values
ok(F('units grew 12% (41,162 → 50,079) on the week.').text === 'units grew 21.7% (41,162 → 50,079) on the week.', '"grew X% (A → B)": X from the values');
ok(F('revenue rose 40% (₹6.36 Cr → ₹9.79 Cr).').text === 'revenue grew 53.9% (₹6.36 Cr → ₹9.79 Cr).', '₹ Cr values');
// pattern 3: arrow with a wrong change
ok(F('AOV ₹1,765 → ₹1,421 (▲ 5%)').text === 'AOV ₹1,765 → ₹1,421 (▼ −19.5%)', '"A → B (▲ X%)": change from the values, arrow flipped');
// consistent / unrelated sentences are never touched
for (const t of ['units grew 83.6% (+₹5.32 Cr volume effect)', 'units grew 21.7% (41,162 → 50,079)', 'AOV ₹1,765 → ₹1,421 (▼ 19.5%)', 'gross ₹6.36 Cr → ₹9.79 Cr (▲ +54.0%)', 'revenue fell 8.9% (−8.9%)', 'D2C revenue up 54.0% (+₹3.43 Cr)', 'returns rose 1.9 pp (19.5% → 21.4%)', 'RTO 9.1% → 7.0% (▼ 2.1 pp)', 'CM2 % 3.4% → 3.7% (▲ 0.3 pp)', 'grew 12% (vs 18% last year)', 'Orders grew 91% (+91.2%)', 'revenue grew 54% (+54.0%) — rounding', 'fell 3% (from 10% share)', 'Posture Corrector +15.9% (+₹1.01 Cr)'])
  ok(F(t, EVID).fixes.length === 0, `untouched: "${t}"`);
// checkAnswer is unchanged by this (contradictions are fixed before it, in code)
ok(checkAnswer({ reading: null, answer: 'Orders grew 91.2%.' }).ok, 'checkAnswer still passes a clean answer');

// root cause on canary 00194-lib: the model wrote "Orders nearly doubled (+91.2%), but AOV fell ₹1,765 → ₹1,421"; the existing
// claim check judged "doubled" on the AOV pair (1.24×) and wrote "grew 24%". Now only the claim's own clause counts.
{
  const c = claimCheck('Orders nearly doubled (+91.2%), but AOV fell ₹1,765 → ₹1,421.');
  ok(c.fixes.length === 0 && /nearly doubled \(\+91\.2%\)/.test(c.text), 'golden 00194: "doubled (+91.2%)" is not judged on the AOV pair in the next clause', c.text);
  ok(claimCheck('Orders nearly doubled (36,039 → 68,922) with AOV dropping ₹1,765 → ₹1,421.').fixes.length === 0, 'doubled with its own pair (1.91×): kept');
  ok(claimCheck('Orders doubled, while AOV fell ₹1,765 → ₹1,421.').fixes.length === 0, 'no numbers in the claim\'s clause: left alone (no guessing from another clause)');
  ok(/grew 50%/.test(claimCheck('Spend doubled from ₹4.00 L to ₹6.00 L.').text), 'a wrong "doubled" on its own values is still fixed');
  ok(/grew 24%/.test(claimCheck('Orders doubled (+24%), but AOV fell.').text), 'a wrong "doubled" against its own % is fixed');
  ok(claimCheck('Returns halved (−48%) since Oct.').fixes.length === 0, 'halved with its own −48%: kept');
  // and whatever path writes "grew 24% (+91.2%)", the late pass corrects it before sending
  ok(F('Orders nearly grew 24% (+91.2%), but AOV fell ₹1,765 → ₹1,421.', EVID).text === 'Orders grew 91.2%, but AOV fell ₹1,765 → ₹1,421.', 'the canary 00194 sentence itself is corrected by the contradiction fix');
}
{
  const src0 = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const late = src0.indexOf("T.count('checker_contradiction_fixed_late')"), send = src0.indexOf('out.send(200, { text: finalText, sql: usedSql,');
  ok(late > 0 && send > late && send - late < 600 && /if \(checkerOn\(\) && finalText\) \{ try \{ const cx = fixContradictions\(finalText, toolTexts\.join/.test(src0.slice(late - 400, late)), 'server: a last contradiction pass right before the agent answer is sent (after every code fix)');
}

// server: runs first in the checker block, on the agent answer, with the tool results as evidence; behind NAVAI_CHECKER
const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const i = src.indexOf("const cx = fixContradictions(finalText, toolTexts.join('\\n'));");
ok(i > 0 && src.lastIndexOf('if (checkerOn() && finalText && !hardStop) {', i) > i - 300 && i < src.indexOf('let ck = checkAnswer({ reading: ckReading, answer: finalText, check: shadowCheck });'), 'server: behind NAVAI_CHECKER, before the checker rewrite, evidence = tool results');

console.log(`test-answer-contradictions: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
