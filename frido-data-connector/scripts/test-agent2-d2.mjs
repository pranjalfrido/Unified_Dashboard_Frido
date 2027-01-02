// NAVAI_AGENT2 part D2 (2 Jan 2027): cause 5 (one revenue definition per chat), cause 6 (tidy-up), the "not available while
// quoting a number" correction pass, and that server.js calls them only behind NAVAI_AGENT2. No network, no BigQuery.
import { readFileSync } from 'node:fs';
import { revenueDefOf, chatRevenueDef, revenueDefNote, revenueLabelFix, tidyAnswer, naContradictions, runNaCorrection, correctionFits, msgText } from '../lib/agent2Answer.js';
import { agent2On } from '../lib/agent2.js';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`OK   ${name}`); } else { fail++; console.log(`FAIL ${name}${detail ? ` -> ${detail}` : ''}`); } };
const eq = (a, b, name) => check(name, JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
const U = t => ({ role: 'user', content: t }), A = t => ({ role: 'assistant', content: t });
const nums = s => (String(s).match(/-?\d[\d,]*(?:\.\d+)?/g) || []).map(x => x.replace(/,/g, '')).sort();

// ── switch ──
check('switch off by default', !agent2On({}) && !agent2On({ NAVAI_AGENT2: '0' }) && agent2On({ NAVAI_AGENT2: '1' }));
{
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const calls = ['revenueDefNote(', 'runNaCorrection(', 'revenueLabelFix(', 'tidyAnswer('];
  for (const c of calls) {
    const i = src.indexOf(c, src.indexOf('lib/agent2Answer.js') + 40);
    const before = src.slice(Math.max(0, i - 900), i);
    check(`server.js: ${c.slice(0, -1)} runs only behind agent2On()`, i > 0 && /if \(agent2On\(\)/.test(before));
  }
}

// ── cause 5 ──
eq(['gross revenue', 'Gross sales last week', 'GMV', 'net revenue', 'net sales', 'D2C net revenue MTD', 'gross vs net revenue', 'gross margin of D2C', 'revenue yesterday', 'net units'].map(revenueDefOf),
  ['gross', 'gross', 'gross', 'net', 'net', 'net', null, null, null, null], 'revenueDefOf: gross / net / ambiguous / not about revenue');
eq(chatRevenueDef([U('D2C net revenue last month'), A('**Net revenue ₹1.2 Cr**'), U('and amazon?')]), { def: 'net', from: 'earlier_question' }, 'chat def from an earlier question');
eq(chatRevenueDef([U('D2C sales'), A('**Gross revenue ₹3.4 Cr** for Dec'), U('amazon?')]), { def: 'gross', from: 'earlier_answer' }, 'chat def from the earlier answer label');
eq(chatRevenueDef([U('net revenue'), A('x'), U('now gross revenue'), A('y'), U('flipkart revenue')]).def, 'gross', 'the latest named definition wins');
eq(chatRevenueDef([{ role: 'user', content: [{ type: 'text', text: 'net revenue for D2C' }] }, U('amazon revenue?')]).def, 'net', 'array content read');
check('note: revenue follow-up naming neither gets the chat def', /Revenue in this chat = net revenue.*"Net revenue"/.test(revenueDefNote('amazon revenue last week?', [U('D2C net revenue MTD'), A('**Net revenue ₹1 Cr**'), U('amazon revenue last week?')]) || ''));
check('note: none when the question names a definition', revenueDefNote('amazon gross revenue?', [U('D2C net revenue'), A('x'), U('amazon gross revenue?')]) === null);
check('note: none for a non-revenue question', revenueDefNote('stock of nasal strip?', [U('net revenue'), A('x'), U('stock of nasal strip?')]) === null);
check('note: none on the first question', revenueDefNote('revenue last month?', [U('revenue last month?')]) === null);
{
  const r = revenueLabelFix('**Revenue ₹2.3 Cr** in Dec, up 4%.', { question: 'amazon revenue dec', messages: [U('amazon revenue dec')], toolTexts: ['Amazon gross revenue 2.3 Cr (grossRev)'] });
  eq([r.fix, r.text], ['labelled', '**Gross revenue ₹2.3 Cr** in Dec, up 4%.'], 'unlabelled figure gets the only definition the tools returned');
  const r2 = revenueLabelFix('Revenue ₹2.3 Cr in Dec.', { question: 'revenue dec', messages: [U('revenue dec')], toolTexts: ['gross revenue 2.3 Cr', 'net revenue 1.9 Cr'] });
  eq(r2.fix, null, 'both definitions in the tools: no guess');
  const r3 = revenueLabelFix('**Net revenue ₹1.9 Cr** for Amazon in Dec.', { question: 'amazon?', messages: [U('D2C gross revenue dec'), A('**Gross revenue ₹3 Cr**'), U('amazon?')], toolTexts: [] });
  check('switched definition without being asked: one line says so', r3.fix === 'flagged_switch' && /This is net revenue; earlier in this chat: gross revenue/.test(r3.text) && r3.text.startsWith('**Net revenue ₹1.9 Cr**'));
  const r4 = revenueLabelFix('**Net revenue ₹1.9 Cr** for Amazon.', { question: 'amazon net revenue', messages: [U('D2C gross revenue'), A('x'), U('amazon net revenue')], toolTexts: [] });
  eq(r4.fix, null, 'named switch is not flagged');
  const tbl = '| Channel | Revenue |\n| --- | --- |\n| Amazon | ₹2 Cr |';
  eq(revenueLabelFix(tbl, { question: 'rev', messages: [U('rev')], toolTexts: ['gross revenue'] }).text, tbl, 'table header never relabelled');
}

// ── cause 6 ──
{
  const a = [
    '**Gross revenue ₹2.3 Cr** for D2C in Dec, up 4% vs Nov.',
    '**Gross revenue ₹2.3 Cr** for D2C in Dec, up 4% vs Nov.',
    'Let me check the daily data for that.',
    '',
    '',
    '',
    '| Day | Gross |',
    '| --- | ---: |',
    '| 1 Dec | ₹8 L |',
    '| 1 Dec | ₹8 L |',
    'Orders 12,345 (+3%).',
    'You don\'t have access to the P&L tab, so CM2 is not shown.',
    'Let me know if you would like a SKU breakdown!',
    'Ask for details for the full breakdown.',
  ].join('\n');
  const t = tidyAnswer(a);
  check('tidy: duplicate line, tool talk, stray prompt and blank lines removed', t.text.split('**Gross revenue').length === 2 && !/Let me check/.test(t.text) && !/Let me know/.test(t.text) && !/\n{3,}/.test(t.text), t.fixes.join(','));
  check('tidy: both identical table rows kept (table rows are never touched)', t.text.split('| 1 Dec | ₹8 L |').length === 3);
  check('tidy: permission notice kept', t.text.includes("You don't have access to the P&L tab"));
  check('tidy: "Ask for details" line kept', t.text.includes('Ask for details for the full breakdown.'));
  eq([...new Set(nums(t.text))].sort(), [...new Set(nums(a))].sort(), 'tidy: every number kept');
  check('tidy: reports its fixes', ['dup_line', 'tool_talk', 'stray_prompt', 'blank_lines'].every(f => t.fixes.includes(f)), t.fixes.join(','));
  const h = tidyAnswer('## D2C revenue Dec ₹2.3 Cr\n**D2C revenue Dec ₹2.3 Cr**\nDown in week 2.');
  const h3 = tidyAnswer('**D2C gross revenue Dec ₹2.3 Cr, up 4%**\n## Gross revenue D2C Dec ₹2.3 Cr up 4%\nDown in week 2.');
  check('tidy: a reworded repeat headline is dropped (dup_headline)', h3.fixes.includes('dup_headline'), h3.text);
  check('tidy: a second headline repeating the first is dropped', (h.fixes.includes('dup_headline') || h.fixes.includes('dup_line')) && h.text.split('2.3').length === 2, h.text);
  const h2 = tidyAnswer('## D2C revenue ₹2.3 Cr\n**Amazon revenue ₹1.1 Cr**');
  check('tidy: a second headline with new numbers is kept', h2.text.includes('₹1.1 Cr'));
  const stray = 'Would you like me to compare with Nov? Nov was ₹2.1 Cr.';
  check('tidy: a prompt line holding a number is kept', tidyAnswer(stray).text === stray);
  const perm = 'Would you like access? Ask your admin for the P&L tab.';
  check('tidy: a permission line is kept even when it reads like a prompt', tidyAnswer(perm).text === perm);
  const code = '```\nlet me check\nlet me check\n```';
  eq(tidyAnswer(code).text, code, 'tidy: code fences untouched');
  const clean = '**Units 1,234** in Dec.\n\n| A | B |\n| --- | --- |\n| x | 1 |';
  eq(tidyAnswer(clean), { text: clean, fixes: [] }, 'tidy: a clean answer is unchanged');
  eq(tidyAnswer(''), { text: '', fixes: [] }, 'tidy: empty answer');
}

// ── "not available" while quoting a number ──
{
  const bad = '**Amazon ASP ₹812** in Dec, down 3%.\n\nAmazon ASP is not available for Dec in the data.';
  const c = naContradictions(bad);
  check('contradiction found (same metric + channel)', c.length === 1 && c[0].metric === 'asp' && c[0].channel === 'amazon', JSON.stringify(c));
  eq(naContradictions('**Amazon ASP ₹812** in Dec.\n\nBlinkit return % is not available (no return data).').length, 0, 'different metric: no contradiction');
  eq(naContradictions('**Flipkart units 1,200** in Dec.\n\nAmazon units are not available yet for Dec.').length, 0, 'different channel: no contradiction');
  eq(naContradictions('Revenue ₹2 Cr. COGS is not available for Dec.').length, 0, 'unrelated NA claim: none');
  check('NA sentence quoting its own number', naContradictions('CM2 of ₹1.2 L is not available for Myntra.').length === 1);

  const mock = (reply, calls) => async prompt => { calls.push(prompt); return reply; };
  const calls = [];
  const r = await runNaCorrection(bad, { fits: true, create: mock('**Amazon ASP ₹812** in Dec, down 3%.', calls) });
  check('correction: one model call, fixed answer kept', r.fixed && calls.length === 1 && r.text === '**Amazon ASP ₹812** in Dec, down 3%.' && /not available but also quotes a number/.test(calls[0]));
  const calls2 = [];
  const r2 = await runNaCorrection(bad, { fits: true, create: mock(bad, calls2) });
  check('correction: a reply that is still contradictory is not used', !r2.fixed && r2.tried && r2.text === bad && calls2.length === 1);
  const calls3 = [];
  const r3 = await runNaCorrection(bad, { fits: false, create: mock('x', calls3) });
  check('correction: no call when it does not fit the cost cap', !r3.tried && calls3.length === 0 && r3.text === bad);
  const calls4 = [];
  const r4 = await runNaCorrection('**D2C units 1,234** in Dec.', { fits: true, create: mock('x', calls4) });
  check('correction: no call when nothing contradicts', !r4.tried && calls4.length === 0);
  const r5 = await runNaCorrection(bad, { fits: true, create: async () => { throw new Error('boom'); } });
  check('correction: a failed call keeps the answer', r5.text === bad && !r5.fixed);
  const withTable = `${bad}\n\n| Month | ASP |\n| --- | --- |\n| Dec | ₹812 |`;
  const r6 = await runNaCorrection(withTable, { fits: true, create: async () => '**Amazon ASP ₹812** in Dec.' });
  check('correction: a reply that drops a table row is not used', !r6.fixed && r6.text === withTable);
  check('cost guard: fits under the cap, not over', correctionFits({ usdSoFar: 0.1, steps: 2, limits: { capInr: 30, inrPerUsd: 88 } }) && !correctionFits({ usdSoFar: 0.3, steps: 1, limits: { capInr: 30, inrPerUsd: 88 } }));
}
eq(msgText({ content: [{ type: 'text', text: 'a' }, { type: 'image' }, { type: 'text', text: 'b' }] }), 'a b', 'msgText reads text parts');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
