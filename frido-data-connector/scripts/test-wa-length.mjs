// Item C16 (24 Dec 2026): the main WhatsApp answer aims at ~900 chars — headline, the key line, top 5 rows, source, link.
// Prose is cut first; tables and lines that qualify a number are never cut, so a table answer may run a little over.
// Definition-only footnotes ("ROAS = …", "% columns are of net revenue") are left out on WhatsApp (item C15); "details"
// sends everything. Checked on the 53 saved live answers (scripts/fixtures/wa-parity-answers.json). Offline.
//   node scripts/test-wa-length.mjs
import { readFileSync } from 'fs';
const { toWhatsApp, fullMessages, MAX_CHARS } = await import('../lib/waFormat.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const j = JSON.parse(readFileSync(new URL('./fixtures/wa-parity-answers.json', import.meta.url), 'utf8'));
const arr = Array.isArray(j) ? j : (j.answers || Object.values(j));

ok(MAX_CHARS === 900, 'target is 900 chars');
let over = 0;
for (const a of arr) {
  const md = a.markdown || a.answer || a.text, q = a.q || a.question || '';
  const w = toWhatsApp(md, { question: q });
  if (w.text.length > MAX_CHARS) over++;
  ok(w.text.length <= 1100, `"${q.slice(0, 50)}" ≤ ~900 (tables only may run over): ${w.text.length}`);
  ok(w.text.startsWith('*'), `"${q.slice(0, 40)}" headline first`);
  ok(!/^ROAS = |% columns are of net revenue/m.test(w.text), `"${q.slice(0, 40)}" no definition footnote`);
  const full = fullMessages(md, { question: q }).join('\n');
  if (/ROAS = gross ex GST ÷ ad spend/.test(md)) ok(/ROAS = gross ex GST/.test(full), `"${q.slice(0, 40)}" "details" keeps the definitions`);
}
console.log(`  ${over} of ${arr.length} saved answers over ${MAX_CHARS} (table answers)`);
{
  const prose = Array.from({ length: 12 }, (_, i) => `Point ${i + 1}: something long enough to matter for the reader here, with detail and context.`);
  const md = ['**D2C gross revenue ₹1.86 Cr** · 15 Dec 2026.', '', ...prose, '', 'Source: Overview / Sales · data to 23 Dec.'].join('\n');
  const w = toWhatsApp(md, { question: 'q' });
  ok(w.text.length <= MAX_CHARS + 60 && /Reply 'details' for the full answer\./.test(w.text), `prose cut → says how to get the rest (${w.text.length})`);
  ok(fullMessages(md, {}).join('\n').includes('Point 12'), '"details" has every line');
  const short = toWhatsApp('**₹1.86 Cr** · D2C · 15 Dec 2026.\n\nROAS = gross ex GST ÷ ad spend.\n\nSource: Sales.', {});
  ok(!/details/.test(short.text), 'only a definition dropped → no "details" line');
}

console.log(`test-wa-length: ${n} passed, ${fails.length} failed`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fails.length ? 1 : 0);
