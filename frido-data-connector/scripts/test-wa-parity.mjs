// WhatsApp = dashboard NavAI: every number WhatsApp sends must be a number the dashboard answer itself gives (same value),
// and nothing the dashboard headline / never-cut tables give may be missing. WhatsApp answers come from the same /chat
// pipeline (server.js chatInProcess → handleChat), so the only place numbers could drift is the layout (lib/waFormat.js);
// this checks the layout on real dashboard answers:
//   - 53 saved live /chat answers (canary5, canary8, why canary, product canaries 1/3/4, first canary): fixtures/wa-parity-answers.json
//   - P&L-lane answers built here by the real lane code on the saved P&L payloads (fixtures/pnl-offline.mjs; no network)
// Checks per answer: (1) every number in the WhatsApp text is in the dashboard answer; (2) every number in the dashboard
// headline is in the WhatsApp text; (3) every number in a P&L / comparison / two-column table is in the WhatsApp text;
// (4) the "full" reply carries every number of the answer. Mismatches are listed.
//   node scripts/test-wa-parity.mjs [--show]
import './fixtures/pnl-offline.mjs';
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';
import { readFileSync } from 'fs';
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent } = await import('../lib/intent.js');
const { pnlLaneAnswer } = await import('../lib/pnlLane.js');
const { toWhatsApp, fullMessages, tablesOf, tableKind } = await import('../lib/waFormat.js');
// the dashboard text as it is sent: server.js runs every answer through stripTechnical first (31 Dec 2026: no SQL, column names or error text)
const { stripTechnical } = await import('../lib/techText.js');

const SHOW = process.argv.includes('--show');
const saved = JSON.parse(readFileSync(new URL('./fixtures/wa-parity-answers.json', import.meta.url), 'utf8'));

// P&L lane answers on the saved payloads (the same code the dashboard /chat runs for these questions)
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
const deps = { getSummary, access: () => ({ ok: true }), status: () => () => {}, cogsNote: async () => 'Nov 2026 uses its own per-SKU cost (actual)' };
const now = new Date(process.env.PULSE_NOW);
const nov = (await getSummary('shopify', '2026-11-01', '2026-11-30')).summary;
const names = { products: nov.fvRows.filter(r => r.sc).map(r => ({ sub: r.sc, category: r.cat })), categories: [...new Set(nov.fvRows.map(r => r.cat).filter(Boolean))] };
const LANE_QS = [
  ['Full D2C P&L last month'], ['D2C CM2 last month'], ['Amazon CM1 last month'], ['D2C P&L this month vs last month'],
  ['Posture corrector pro D2C CM2 last month'], ['Top 10 D2C products by CM2 last month'], ['Footwear CM1 Amazon last month'],
  ['D2C ROAS last month'], ['Insoles CM2 this month vs last month'], ['Which D2C products have negative CM2 last month?'],
  ['Posture corrector pro D2C ROAS last month', 'and CM2?'],
];
const answers = saved.map(o => ({ id: o.id, question: o.question, text: o.text }));
const skipped = [];
for (const turns of LANE_QS) {
  const q = turns.at(-1), history = turns.slice(0, -1);
  try {
    const r = await pnlLaneAnswer(parseIntent(q, { now, history, names }), q, deps);
    if (r?.text) answers.push({ id: `pnl-lane:${turns.join(' → ')}`, question: q, text: r.text });
    else skipped.push(`${q}: not the P&L lane`);
  } catch (e) { if (e.skip) skipped.push(`${q}: ${e.message}`); else throw e; }
}

// numbers: "₹1,01,469" / "40.1%" / "3.4x" / "−5.6 pp" → "101469" / "40.1" / "3.4" / "5.6"; dates and times count too (a wrong
// date is a wrong number). Formatter-made counts ("+N more", list ranks "1.") and the link are left out of WhatsApp's side.
const nums = s => new Set((String(s).replace(/https?:\/\/\S+/g, '').match(/\d[\d,]*(?:\.\d+)?/g) || []).map(n => n.replace(/,/g, '').replace(/^0+(?=\d)/, '')));
const waNums = t => nums(t.split('\n').filter(l => !/^\+\d+ more — reply 'more'$/.test(l)).map(l => l.replace(/^\d{1,3}\.\s/, '')).join('\n'));
const mism = [];
let checks = 0;
for (const a0 of answers) {
  const a = { ...a0, text: stripTechnical(a0.text) };
  const w = toWhatsApp(a.text, { question: a.question || '' });
  const dash = nums(a.text);
  const extra = [...waNums(w.text)].filter(n => !dash.has(n));
  checks++; if (extra.length) mism.push(`${a.id}: WhatsApp has numbers not in the dashboard answer: ${extra.join(', ')}`);
  const first = a.text.split('\n').find(l => l.trim() && !/^\s*\|/.test(l)) || '';
  const lost = [...nums(first)].filter(n => !nums(w.text).has(n));
  checks++; if (lost.length) mism.push(`${a.id}: headline numbers missing on WhatsApp: ${lost.join(', ')}`);
  const lines = a.text.replace(/\r/g, '').split('\n');
  for (const t of tablesOf(lines)) {
    if (!['pnl', 'compare', 'kv'].includes(tableKind(t))) continue;
    // a P&L line's "100%" (the base line, e.g. net = 100% of net) is left out on purpose (spec: no "% of net revenue 100%")
    const tn = nums(lines.slice(t.start + 2, t.end).join('\n').replace(tableKind(t) === 'pnl' ? /\b100(?:\.0+)?\s?%/g : /$^/, ''));
    const miss = [...tn].filter(n => !nums(w.text).has(n));
    checks++; if (miss.length) mism.push(`${a.id}: ${tableKind(t)} table numbers missing (tables are never cut): ${miss.join(', ')}`);
  }
  const full = nums(fullMessages(a.text, { question: a.question || '' }).join('\n'));
  const fmiss = [...nums(a.text.replace(/\|\s*100(?:\.0+)?\s?%\s*\|/g, '| |'))].filter(n => !full.has(n));
  checks++; if (fmiss.length) mism.push(`${a.id}: "full" reply misses: ${fmiss.slice(0, 12).join(', ')}`);
  checks++; if (w.text.length > 3900) mism.push(`${a.id}: ${w.text.length} chars`);
  if (SHOW) console.log(`\n===== ${a.id} | ${a.question} | ${w.text.length} chars | ${w.kinds.join(',')}\n${w.text}`);
}
const lane = answers.filter(a => a.id.startsWith('pnl-lane:')).length;
if (skipped.length) console.log(`skipped (no saved data): ${skipped.join(' | ')}`);
if (mism.length) { console.log(mism.map(m => `MISMATCH ${m}`).join('\n')); console.log(`test-wa-parity: ${mism.length} mismatches in ${answers.length} answers (${checks} checks)`); process.exit(1); }
console.log(`test-wa-parity: ${answers.length} answers (${saved.length} saved live + ${lane} P&L lane), ${checks} checks, 0 mismatches`);
process.exit(0);
