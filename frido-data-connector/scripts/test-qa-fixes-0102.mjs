// QA fixes from the causes canary run (2 Jan 2027, 00212 vs live 00210, same conversations):
//  1. "abhi ka drr" (Hinglish "current DRR") went to the agent, which once answered with a return-% table. With NAVAI_HOTFIX_LISTS=1
//     "abhi / abhi ka / abhi ki / abhi ke" = "current", next to "drr" when it is there, so the lane answers the 7-day rate.
//  2. "DOI kaise nikalte ho" (how is DOI calculated) got the stale-stock line while stock is stale (NAVAI_STOCK_FRESH). A definition
//     question now skips the stale inventory lane and goes to the agent, which explains the formula and quotes no stock number.
// Offline (no BigQuery, no server).   node scripts/test-qa-fixes-0102.mjs
import process from 'node:process';
import { readFileSync } from 'node:fs';
import { normalizeForLane } from '../lib/questionNormalize.js';
import { parseQuestion } from '../lib/fastLane.js';
import { DEFINITION_Q } from '../lib/fastPath.js';

let n = 0; const fails = [];
const ok = (c, m, d = '') => { if (c) n++; else fails.push(`${m}${d ? ` :: ${d}` : ''}`); };
const now = new Date('2027-01-02T08:30:00Z');   // 14:00 IST: current = 26 Dec 2026 – 1 Jan 2027 (7 days)
const lane = q => { const nq = normalizeForLane(q); return { text: nq.text, p: parseQuestion(nq.text, now) }; };

// ── 1. abhi = current (switch on) ──
process.env.NAVAI_HOTFIX_LISTS = '1';
const DRR = [['abhi ka drr', 'all'], ['drr abhi', 'all'], ['abhi ka DRR kya hai', 'all'], ['ABHI KA DRR', 'all'], ['abhi ki drr batao', 'all'], ['abhi d2c ka drr', 'd2c'], ['amazon ka drr abhi', 'amazon']];
for (const [q, scope] of DRR) {
  const { text, p } = lane(q);
  ok(p.metric === 'drr' && p.scope === scope && p.range?.start === '2026-12-26' && p.range?.end === '2027-01-01', `on: "${q}" = current DRR (${scope}, last 7 days)`, `${text} → ${JSON.stringify(p).slice(0, 120)}`);
}
ok(lane('current drr').p.range?.start === '2026-12-26', 'on: "current drr" unchanged (7 days)');
ok(lane('drr').p.range?.kind === 'mtd', 'on: bare "drr" unchanged (this month till yesterday)');
ok(!/current/.test(lane('abhishek sales last month').text), 'on: "abhishek" is not "abhi"');

// ── switch off: today's behaviour ──
delete process.env.NAVAI_HOTFIX_LISTS;
ok(!!lane('abhi ka drr').p.decline, 'off: "abhi ka drr" still declines (goes to the agent, as live)', JSON.stringify(lane('abhi ka drr').p));
ok(!!lane('drr abhi').p.decline, 'off: "drr abhi" still declines');

// ── 2. definition questions ──
const DEF = ['DOI kaise nikalte ho', 'doi kaise calculate hota hai', 'how is DOI calculated', 'How do you calculate days of inventory', 'what is DOI?', 'DOI matlab kya', 'DOI kya hota hai', 'definition of dead stock', 'formula for DOI', 'what does critical mean'];
for (const q of DEF) ok(DEFINITION_Q.test(q), `definition: "${q}"`);
const STOCK = ['posture corrector stock', 'DOI of PCP', 'what is the DOI of posture corrector', 'company DOI', 'kitna stock hai PCP ka BLR mein', 'Critical and low SKUs', 'How much FR-OPC-M1 should we send to BLR to cover 40 days?', 'which SKUs are out of stock', 'DOI last week'];
for (const q of STOCK) ok(!DEFINITION_Q.test(q), `stock question stays with the lane: "${q}"`);
// the skip only runs when stock is stale (st) — with fresh stock, or the switch off, the inventory lane answers as before
const src = readFileSync(new URL('../lib/fastPath.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
ok(/if \(st && DEFINITION_Q\.test\(text\)\) \{[^\n]*declined: 'definition question'/.test(src), 'the definition skip is gated by the stale flag (st = staleOf(...): NAVAI_STOCK_FRESH on and stock stale)');

if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-qa-fixes-0102: ${fails.length} FAILED of ${n + fails.length}`); process.exit(1); }
console.log(`test-qa-fixes-0102: ${n} checks passed (abhi = current DRR, definition questions skip the stale stock lane; off = unchanged)`);
