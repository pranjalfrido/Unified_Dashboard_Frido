// Golden "why" set (navai/why): ≥ 5 questions per Navigator page, expected top drivers and numbers from the saved data.
//   node scripts/why-golden.mjs build [out.csv]   runs every question offline (saved files, no BigQuery) and writes the CSV
//                                                 (default: docs/navai_golden_why.csv; copy to C:\temp\NAVAI_GOLDEN_WHY.csv for review)
//   import { gradeAnswer, readGolden, SEEDS }     used by scripts/test-why-golden.mjs
// Columns: page, question, expected top drivers, expected numbers, notes, team_correction (blank: for the team).
// notes carries "periods=<cur start>..<cur end> vs <prev start>..<prev end>" — the periods the question resolves to on the
// saved data (a live run resolves them from today's date: grade a live answer against a row rebuilt for its own periods).
import './fixtures/pnl-offline.mjs';
import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const GOLDEN = path.join(here, '..', '..', 'docs', 'navai_golden_why.csv');

const DEC = ['2026-12-01', '2026-12-18'], NOV18 = ['2026-11-01', '2026-11-18'], NOV = ['2026-11-01', '2026-11-30'], OCT = ['2026-10-01', '2026-10-31'], NOVL = ['2026-11-12', '2026-11-30'];
const S = (page, question, cur, prev, notes = '') => ({ page, question, cur, prev, notes });
export const SEEDS = [
  // P&L
  S('P&L', 'Why did D2C S&D % increase in Nov', NOV, OCT, 'live 00125 regression: Oct must read 19.1%, never 5.0%'),
  S('P&L', 'Why did D2C CM2 fall in Nov?', NOV, OCT, 'premise wrong: CM2 rose'),
  S('P&L', 'Why did D2C COGS % rise in Nov', NOV, OCT, 'premise wrong: COGS % fell'),
  S('P&L', 'Why did Amazon CM1 % fall in Nov', NOV, OCT, 'premise wrong: CM1 % rose'),
  S('P&L', 'Why did D2C net revenue drop in Nov', NOV, OCT),
  S('P&L', 'Why did Flipkart SnD % change in Nov', NOV, OCT),
  S('P&L', 'Why did D2C returns % go up in Nov', NOV, OCT),
  S('P&L', 'Why did D2C ROAS fall in Nov', NOV, OCT),
  S('P&L', 'Why did D2C CM2 % change in December so far vs November', DEC, NOV18),
  // Sales (lib/periodCompare.js)
  S('Sales', 'Why did D2C revenue fall in the first 18 days of December vs November', DEC, NOV18),
  S('Sales', 'Why did D2C orders drop this week vs last week', ['2026-12-08', '2026-12-14'], ['2026-12-01', '2026-12-07']),
  S('Sales', 'Why did Amazon sales change in December so far vs November', DEC, NOV18),
  S('Sales', 'Why did MyFrido revenue change in December so far vs November', DEC, NOV18),
  S('Sales', 'Why did Flipkart revenue change in December so far vs November', DEC, NOV18),
  // Ads
  S('Ads', 'Why did ad spend on Meta increase in Nov', NOV, OCT, 'premise wrong: Meta spend fell'),
  S('Ads', 'Why did total ad spend across platforms fall in Nov', NOV, OCT),
  S('Ads', 'Why did ROAS on ads drop in Nov', NOV, OCT),
  S('Ads', 'Why did CPC go up in Nov', NOV, OCT, 'premise wrong: CPC fell'),
  S('Ads', 'Why did CTR change in Nov', NOV, OCT),
  S('Ads', 'Why did Google ad spend change in December so far vs November', DEC, NOV18),
  // Customers
  S('Customers', 'Why did CAC go up this month?', DEC, NOV, 'saved Customers views: 1–18 Dec and all of Nov'),
  S('Customers', 'Why did new customers drop this month?', DEC, NOV, 'whole Nov vs 18 days: the count is not like for like (the answer must say so)'),
  S('Customers', 'Why did the repeat rate rise this month?', DEC, NOV),
  S('Customers', 'Why did LTV to CAC change this month?', DEC, NOV),
  S('Customers', 'Why did CAC fall this month?', DEC, NOV, 'premise wrong: CAC rose'),
  // Returns (D2C Return Analysis)
  S('Returns', 'Why did CIR % drop this month', DEC, NOV),
  S('Returns', 'Why did the cancellation rate go up this month', DEC, NOV),
  S('Returns', 'Why did the D2C return rate in return analysis fall this month', DEC, NOV),
  S('Returns', 'Why did customer-initiated returns change this month', DEC, NOV),
  S('Returns', 'Why did CIR % rise this month', DEC, NOV, 'premise wrong: CIR % fell'),
  // Logistics
  S('Logistics', 'Why did RTO % rise this month?', DEC, NOVL, 'premise wrong; current period not final (16.3% still open)'),
  S('Logistics', 'Why did NDR increase this month', DEC, NOVL, 'premise wrong'),
  S('Logistics', 'Why did FASR change this month', DEC, NOVL),
  S('Logistics', 'Why did delivered % drop this month', DEC, NOVL),
  S('Logistics', 'Why did transit time (S2D) change this month', DEC, NOVL),
  S('Logistics', 'Why did RTO % go up in Nov?', NOV, OCT, 'premise wrong; Nov not final (24.6% open)'),
  // Inventory (no stored history: the answer says what is missing, no causes)
  S('Inventory', 'Why did DOI fall this week', ['2026-12-15', '2026-12-21'], ['2026-12-08', '2026-12-14']),
  S('Inventory', 'Why did stock go down this week', ['2026-12-15', '2026-12-21'], ['2026-12-08', '2026-12-14']),
  S('Inventory', 'Why did OOS loss go up this month', DEC, NOV18),
  S('Inventory', 'Why did inward drop this month', DEC, NOV18),
  S('Inventory', 'Why did DOI rise for the posture corrector this week', ['2026-12-15', '2026-12-21'], ['2026-12-08', '2026-12-14']),
  // Ops / other pages with no period history
  S('Ops', 'Why did pending tickets go up this week', ['2026-12-15', '2026-12-21'], ['2026-12-08', '2026-12-14']),
  S('Ops', 'Why did ticket pendency rise today', ['2026-12-22', '2026-12-22'], ['2026-12-21', '2026-12-21']),
  S('Ops', 'Why did shipment pendency increase this week', ['2026-12-15', '2026-12-21'], ['2026-12-08', '2026-12-14']),
  S('Ops', 'Why did pickup pending go up this week', ['2026-12-15', '2026-12-21'], ['2026-12-08', '2026-12-14']),
  S('Ops', 'Why did conversion rate drop this month', DEC, NOV18, 'CVR is not on any page'),
];

// one grading phrase per check (case-insensitive substring of a good answer)
export const PHRASE = {
  ratio_split: 'net revenue', product_mix: 'mix', snd_per_unit: 'per unit', returns_outcomes: 'return', asp_shift: 'ASP', fixed_rate_parts: 'shipping',
  top_products: null, daily_swing: 'day', unit_cost: 'per unit', estimated_cost: 'estimated', cm_bridge: 'COGS', spend_split: 'ad spend', roas_split: 'spend',
  net_bridge: 'gross', volume_rate: 'units', maturity: 'still', courier_mix_rate: 'courier', payment_mix_rate: 'COD', zone_mix_rate: 'zone', zero_attempt: 'attempt',
  ndr_link: 'NDR', rto_reasons: 'reason', in_transit_share: 'still', courier_volume: 'courier', payment_volume: 'COD', platform_split: 'platform', clicks_cpc: 'CPC',
  category_spend: 'product', platform_mix_rate: 'Meta', cac_split: 'new customers', spend_platforms: 'Meta', new_vs_repeat: 'returning', orders_aov: 'AOV',
  ltv_change: 'LTV', component_split: 'RTO', category_mix_rate: 'mix', reasons: 'reason',
};

// ── grading ──
const UNIT = { Cr: 1e7, L: 1e5, K: 1e3 };
// numbers in a text: { v, kind: 'inr' | 'pct' | 'pp' | 'x' | 'n' }
export function numbersIn(text) {
  const out = [];
  const t = String(text).replace(/−/g, '-');
  for (const m of t.matchAll(/([+-]?)₹\s?(\d[\d,]*(?:\.\d+)?)\s?(Cr|L|K)?/g)) out.push({ v: Number(`${m[1]}${m[2].replace(/,/g, '')}`) * (UNIT[m[3]] || 1), kind: 'inr' });
  for (const m of t.matchAll(/([+-]?\d+(?:\.\d+)?)\s?pp\b/g)) out.push({ v: Number(m[1]), kind: 'pp' });
  for (const m of t.matchAll(/([+-]?\d+(?:\.\d+)?)%/g)) out.push({ v: Number(m[1]), kind: 'pct' });
  for (const m of t.matchAll(/([+-]?\d+(?:\.\d+)?)x\b/g)) out.push({ v: Number(m[1]), kind: 'x' });
  return out;
}
const close = (a, b) => {
  if (a.kind !== b.kind && !(a.kind === 'pp' && b.kind === 'pct')) return false;
  if (a.kind === 'inr') return Math.abs(Math.abs(a.v) - Math.abs(b.v)) <= Math.max(0.006 * Math.abs(b.v), 1);
  return Math.abs(Math.abs(a.v) - Math.abs(b.v)) <= (a.kind === 'x' ? 0.011 : 0.051);
};
const GENERIC = /\b(?:festive|festival|diwali|season(?:al|ality)?|competitor|competition|market conditions|courier (?:issues|problems|delays)|weather|macro)\b/i;

// answer (text) vs golden row → { pass, drivers: [hit/miss], numbers: [hit/miss], generic: bool, premise: bool }
export function gradeAnswer(answer, row) {
  const a = String(answer || '');
  const drivers = String(row.expected_top_drivers || '').split(';').map(s => s.trim()).filter(Boolean);
  const nums = String(row.expected_numbers || '').split(';').map(s => s.trim()).filter(Boolean);
  const found = numbersIn(a);
  const dHit = drivers.map(d => (d.toLowerCase() === "can't tell" ? /can'?t (?:tell|be explained)|not (?:in|available in) the data|no (?:stored )?history/i.test(a) : a.toLowerCase().includes(d.toLowerCase())));
  const nHit = nums.map(s => { const want = numbersIn(s)[0]; return want ? found.some(f => close(f, want)) : a.includes(s); });
  const premiseWrong = /premise wrong/i.test(row.notes || '');
  const premiseOk = !premiseWrong || /\b(?:actually|in fact|did not|didn't|not (?:rise|fall|increase|decrease|go up|drop)|rather than|instead|but it (?:rose|fell)|it (?:rose|fell|went (?:up|down)))\b/i.test(a);
  const generic = GENERIC.test(a) && !GENERIC.test(row.expected_top_drivers || '');
  const dScore = drivers.length ? dHit.filter(Boolean).length / drivers.length : 1, nScore = nums.length ? nHit.filter(Boolean).length / nums.length : 1;
  return { pass: dScore >= 0.67 && nScore >= 0.67 && premiseOk && !generic, dScore, nScore, drivers: drivers.map((d, i) => `${dHit[i] ? '✓' : '✗'} ${d}`), numbers: nums.map((d, i) => `${nHit[i] ? '✓' : '✗'} ${d}`), premiseOk, generic };
}

// ── CSV ──
const q = v => (/[",\n]/.test(String(v ?? '')) ? `"${String(v ?? '').replace(/"/g, '""')}"` : String(v ?? ''));
export function readGolden(file = GOLDEN) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const rows = []; let row = [], cur = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') inQ = false; else cur += c; continue; }
    if (c === '"') inQ = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x !== '')) rows.push(row); row = []; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...body] = rows;
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.trim().replace(/ /g, '_'), r[i] ?? ''])));
}
export const periodsOf = row => { const m = /periods=(\d{4}-\d\d-\d\d)\.\.(\d{4}-\d\d-\d\d) vs (\d{4}-\d\d-\d\d)\.\.(\d{4}-\d\d-\d\d)/.exec(row.notes || ''); return m ? { current: { start: m[1], end: m[2] }, previous: { start: m[3], end: m[4] } } : null; };

// ── the engine on one seed, offline (also used by the test) ──
export async function runSeed(seed) {
  const { whyDeps } = await import('./fixtures/why-offline.mjs');
  const { whyPrerun } = await import('../lib/why/index.js');
  const { parseIntent } = await import('../lib/intent.js');
  const NOW = new Date('2026-12-23T06:00:00Z');
  const it = parseIntent(seed.question, { now: NOW });
  it.comparison = { current: { start: seed.cur[0], end: seed.cur[1] }, previous: { start: seed.prev[0], end: seed.prev[1] }, implied: true };
  const r = await whyPrerun(it, seed.question, whyDeps());
  if (r) return { kind: r.meta.kind, text: r.text, meta: r.meta, question: seed.question };
  // sales: lib/periodCompare.js on the saved Sales files
  const pc = await import('../lib/periodCompare.js');
  const { loadSaved } = await import('./fixtures/pnl-offline.mjs');
  if (!pc.salesDailyCoverage()?.first) for (const f of ['pnl-data-lastmonth', 'pnl-data']) pc.captureSalesDaily(f, loadSaved(f));
  const out = pc.periodCompare({ scope: pc.scopeOf(seed.question), current: { start: seed.cur[0], end: seed.cur[1] }, previous: { start: seed.prev[0], end: seed.prev[1] } }, { today: '2026-12-23' });
  return { kind: out.ok ? 'period_compare' : 'none', text: out.text, meta: {}, question: seed.question };
}

// expected drivers / numbers from the engine's own output on the saved data
export function expectFrom(res) {
  if (res.kind === 'why_cant_tell' || res.kind === 'none') return { drivers: "can't tell", numbers: '' };
  if (res.kind === 'period_compare') {
    const want = /\borders?\b/i.test(res.question || '') ? 'orders' : 'gross_revenue';
    const row = res.text.split('\n').find(l => l.startsWith(`${want}\t`));
    const cells = row ? row.split('\t').slice(1) : [];
    const nums = [cells[0], cells[1], cells[3]].filter(Boolean).map(c => c.replace(/ \(raw [^)]*\)/, '').trim());
    return { drivers: 'units; mix', numbers: nums.join('; ') };
  }
  const change = /CHANGE: .*? ((?:₹|−|-)?[\d.,]+(?: ?(?:Cr|L|K))?(?:%|x| days)?) \([^)]*\) → ((?:₹|−|-)?[\d.,]+(?: ?(?:Cr|L|K))?(?:%|x| days)?) \(/.exec(res.text);
  const nums = change ? [change[1], change[2]] : [];
  const drivers = (res.meta.shown || []).slice(0, 3).map(c => (c === 'ratio_split' && res.meta.node === 'pnl.returns_pct' ? 'gross' : PHRASE[c])).filter(Boolean);
  return { drivers: [...new Set(drivers)].join('; '), numbers: nums.join('; ') };
}

if (process.argv[2] === 'build') {
  const out = process.argv[3] || GOLDEN;
  const lines = ['page,question,expected top drivers,expected numbers,notes,team_correction'];
  for (const s of SEEDS) {
    const res = await runSeed(s);
    const e = expectFrom(res);
    const notes = [`periods=${s.cur[0]}..${s.cur[1]} vs ${s.prev[0]}..${s.prev[1]}`, `engine=${res.kind}${res.meta?.node ? `:${res.meta.node}` : ''}`, s.notes].filter(Boolean).join('; ');
    lines.push([s.page, s.question, e.drivers, e.numbers, notes, ''].map(q).join(','));
    console.log(`${s.page.padEnd(10)} ${res.kind.padEnd(15)} ${s.question}`);
  }
  writeFileSync(out, `${lines.join('\n')}\n`);
  console.log(`\n${SEEDS.length} rows → ${out}`);
  process.exit(0);
}
