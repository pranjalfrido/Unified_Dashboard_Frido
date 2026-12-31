// scripts/navai-weekly-review.mjs (track C, item 21): the weekly review report, offline on a synthetic log export
// (scripts/fixtures/weekly-review-logs.jsonl — made-up people and numbers). No network, no gcloud.
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { parseLogExport, normalizeEntry, lastDays, buildWeeklyReview, shapeKey, maskUser, cleanQ, questionEvents, pairWithQuestions } from './navai-weekly-review.mjs';

let bad = 0; const check = (n, c, x = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' -> ' + x : ''}`); if (!c) bad++; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, 'fixtures', 'weekly-review-logs.jsonl');
const text = readFileSync(FIX, 'utf8');
const glossary = JSON.parse(readFileSync(path.join(HERE, '..', 'knowledge', 'glossary.json'), 'utf8'));

// parsing
const rows = parseLogExport(text);
check('JSONL: Cloud Logging entries → payload + timestamp; non-connector and broken lines skipped', rows.length === text.trim().split('\n').length - 2 && rows.every(r => r.target && r.ts));
check('a JSON array export (gcloud --format=json) parses the same', parseLogExport(JSON.stringify(text.trim().split('\n').slice(0, -1).map(l => JSON.parse(l)))).length === rows.length);
check('a plain connector line ({ts,target}) is read as is', normalizeEntry({ ts: '2026-12-01T00:00:00Z', target: 'navai_missed', q: 'x' })?.q === 'x' && normalizeEntry({ textPayload: 'hi' }) === null);
check('--days keeps the last N days ending at the newest line (the 20-day-old line drops)', lastDays(rows, 7).length === rows.length - 1 && !lastDays(rows, 7).some(r => /very old/.test(r.q || '')));

// helpers
check('maskUser: first letter + domain; cleanQ scrubs emails / phones', maskUser('asha.test@example.com') === 'a…@example.com' && cleanQ('mail ravi@x.com 9876543210') === 'mail [email] [phone]');
check('shapeKey collapses channel / period / numbers', shapeKey('amazon sales growth by category last week') === shapeKey('Flipkart sales growth by category yesterday') && shapeKey('D2C sales growth by category Nov 2026') === shapeKey('myntra sales growth by category last 15 days') && shapeKey('stock of PCP') !== shapeKey('amazon sales growth by category last week'), shapeKey('amazon sales growth by category last week'));
{
  const ev = questionEvents(rows);
  const paired = pairWithQuestions(rows.filter(r => r.target === 'chat_usage'), ev);
  check('chat_usage pairs with the WhatsApp question of the same user (dashboard usage stays unpaired)', paired.filter(p => p.ev).length === 7 && paired.filter(p => !p.ev).length === 1 && paired.find(p => p.line.inr === 45.76)?.ev?.q === 'why did Myntra slow in Nov');
}

// the report
const md = buildWeeklyReview(rows, { today: '2026-12-31', source: 'fixture', glossary });
const sec = h => { const i = md.indexOf(h); if (i < 0) return ''; const j = md.indexOf('\n## ', i + 1); return md.slice(i, j < 0 ? undefined : j); };
check('admin-only header; no answer text copied', /\*\*Admin only\.\*\*/.test(md) && !/ROAS 2\.1x/.test(md));
check('emails masked everywhere: no full email of a user or in a question', !/[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z]{2,}/i.test(md.replace(/[a-z]…@[a-z0-9.-]+/gi, '')), (md.match(/[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z]{2,}/gi) || []).join(','));
check('a raw phone / email in a WhatsApp question is scrubbed in the report', /send stock report to \[email\] or \[phone\]/.test(md) && !/9876543210/.test(md));
check('summary counts: 4 missed, 1 👎, 2 slow (+1 dashboard without text), spend over 8 answers', /\| 4 \| 1 \| 2 \(\+1 without text\) \|/.test(md) && /over 8 answers/.test(md) && /\| 1 \(₹12\.32\) \|/.test(md));
check('grouped by theme: missed NDR question under logistics, counted 3 times once', /### logistics[\s\S]*?\| NDR by pincode for Bluedart last week \| 3 \|/.test(md));
check('👎 under ads / marketing with its note; 👍 not listed as a problem', /### ads \/ marketing[\s\S]*?ROAS on Amazon last week \| 1 \| whatsapp \| fast \| wrong period/.test(md) && !/stock of PCP \|/.test(sec('## Top missed')));
check('slow: the 32 s Myntra answer listed once (not twice from its timing line)', (sec('## Top missed').match(/why did Myntra slow in Nov \| 1 \| whatsapp \| agent \| max 32\.0 s/g) || []).length === 1);
check('costly: the ₹45.76 answer is the top costly row', /why did Myntra slow in Nov \| 1 \| whatsapp \| agent \| ₹45\.76/.test(md));
const und = sec('## Understanding');
check('corrections → proposed aliases; a glossary alias is marked as already there', /\| stok \| stock \| 2 \| no — proposed \|/.test(und) && /\| pcp \| posture corrector pro \| 1 \| yes \|/.test(und));
check('low confidence (< 0.7 or level low) → proposed phrasings with the reading; a confident reading is not listed', /pcp ka stok kitna \| 1 \| posture corrector pro stock \| 0\.42/.test(und) && /bikri kitni hui amz pe/.test(und) && !/D2C sales yesterday/.test(und));
check('router rewrites and decline reasons are counted (numbers in reasons collapsed)', /d2c net revenue this month \| 2/.test(und) && /stale: pnl-data is # h old/.test(und));
const lanes = sec('## Proposed new verified lanes');
check('agent path ≥ 5 times → one proposed lane with 6 asks by 2 people and examples', /<channel> sales growth by category <period> \| 6 \| 2 \| sales/.test(lanes) && /amazon sales growth by category last week/.test(lanes));
check('below the threshold → not proposed; fast-lane answers never counted', !/why did myntra/i.test(lanes) && !/gross revenue last month/i.test(lanes));
check('--min-agent 7 → no lane proposed', /No shape reached 7/.test(buildWeeklyReview(rows, { minAgent: 7, glossary })));
check('lane usage and access refusals (person masked)', /chat_product_windows \| 2 \| 1/.test(md) && /n…@example\.com \| 1/.test(md));
check('proposals are only listed: the script never writes the glossary or the understanding CSV', !/writeFileSync\([^)]*glossary|writeFileSync\([^)]*understanding/.test(readFileSync(path.join(HERE, 'navai-weekly-review.mjs'), 'utf8')));
check('an empty export gives a valid report', /Nothing to review/.test(buildWeeklyReview([], {})) && /No understanding lines/.test(buildWeeklyReview([], {})));

// the CLI end to end on the fixture (writes into a temp folder)
{
  const dir = mkdtempSync(path.join(tmpdir(), 'navai-wr-'));
  const out = path.join(dir, 'review.md');
  execFileSync(process.execPath, [path.join(HERE, 'navai-weekly-review.mjs'), FIX, '--out', out, '--days', '7'], { encoding: 'utf8' });
  const got = existsSync(out) ? readFileSync(out, 'utf8') : '';
  check('CLI writes the markdown report to --out', /# NavAI weekly review/.test(got) && /Proposed new verified lanes/.test(got));
  let failed = false; try { execFileSync(process.execPath, [path.join(HERE, 'navai-weekly-review.mjs')], { stdio: 'pipe' }); } catch { failed = true; }
  check('CLI without a file prints usage and exits non-zero', failed);
}
console.log(bad ? `\n${bad} failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
