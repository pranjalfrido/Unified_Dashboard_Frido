// Route identity (analyst batch golden rule, 31 Dec 2026): every question in docs/pulse_test_set.csv must still route to the same
// lane as on the base commit (632592f90 = live 00185-gev + window analytics). The route signature of a question is everything the
// /chat lane order decides on before the agent: the gate's areas, lookup detection, the allocation / windows / product sales /
// purchase cost / unit cost / top list / P&L lane predicates, and the parsed intent. The fixture was written from the base code
// (WRITE_ROUTES=1 regenerates it — only ever from the base). Also checks server.js keeps the lane order and that the new
// understanding / analyst steps sit after the fast lane and behind their flags (default off). Offline, fixed clock.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseIntent, intentLog } from '../lib/intent.js';
import { areasFor } from '../lib/permGate.js';
import { detectLookup, optionPick } from '../lib/lookup/detect.js';
import { wantsAllocation } from '../lib/salesAllocLane.js';
import { wantsProductWindows } from '../lib/productWindows.js';
import { wantsProductSales } from '../lib/productSales.js';
import { wantsPurchaseCost } from '../lib/purchaseCost.js';
import { wantsUnitCost } from '../lib/unitCost.js';
import { wantsTopList } from '../lib/topList.js';
import { wantsLane } from '../lib/pnlLane.js';
import { windowSpec } from '../lib/windowSpec.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const FIX = path.join(here, 'fixtures', 'route-identity.json');
const NOW = new Date('2026-12-31T06:00:00Z');
let n = 0, bad = 0;
const ok = (c, name, extra = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${extra ? ` :: ${String(extra).slice(0, 600)}` : ''}`); } };

function readCsv(file) {
  const csv = fs.readFileSync(file, 'utf8'); const rows = []; let cur = '', q = false, row = [];
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (q) { if (c === '"' && csv[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.slice(1).filter(r => r.length > 2);
}

const safe = f => { try { const v = f(); return v === undefined ? null : v; } catch (e) { return `ERR ${String(e?.message || e).slice(0, 60)}`; } };
export function routeOf(q) {
  const intent = safe(() => parseIntent(q, { now: NOW, history: [], names: null }));
  const it = typeof intent === 'object' ? intent : null;
  const lk = safe(() => detectLookup(q));
  return {
    areas: safe(() => areasFor(q, it)),
    lookup: lk && typeof lk === 'object' ? lk.type : lk,
    option: !!safe(() => optionPick(q)),
    allocation: !!safe(() => wantsAllocation(q)),
    windows: !!(it && safe(() => wantsProductWindows(it, q))),
    windowSpec: safe(() => windowSpec(q)),
    productSales: !!(it && safe(() => wantsProductSales(it, q))),
    purchaseCost: !!(it && safe(() => wantsPurchaseCost(it))),
    unitCost: !!(it && safe(() => wantsUnitCost(it))),
    topList: !!(it && safe(() => wantsTopList(it, q))),
    pnlLane: !!(it && safe(() => wantsLane(it, q))),
    intent: it ? JSON.parse(JSON.stringify(intentLog(it))) : intent,
  };
}

const rows = readCsv(path.join(root, '..', 'docs', 'pulse_test_set.csv'));
const qs = rows.map(r => [r[0], r[2]]).filter(([, q]) => q);
const now = Object.fromEntries(qs.map(([id, q]) => [id, routeOf(q)]));
if (process.env.WRITE_ROUTES === '1') {
  fs.writeFileSync(FIX, JSON.stringify(now, null, 1) + '\n');
  console.log(`wrote ${Object.keys(now).length} route signatures`);
} else {
  const base = JSON.parse(fs.readFileSync(FIX, 'utf8'));
  let same = 0;
  for (const [id, q] of qs) {
    if (!base[id]) continue; // rows added after the base are covered by their own tests
    const a = JSON.stringify(base[id]), b = JSON.stringify(now[id]);
    if (a === b) same++; else ok(false, `row ${id} routes differently: ${q}`, `base ${a}\n     now  ${b}`);
  }
  ok(same >= 459, `all base question-bank rows route identically (${same})`);
}

// lane order in server.js: gate → lookups → allocation → windows → product sales → … → fast lane → understanding → analyst → agent
const src = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const at = s => src.indexOf(s);
const order = [
  ['gate', 'const gate = gateQuestion(user, lastUserMsg, intent);'],
  ['allocation', 'wantsAllocation(lastUserMsg)'],
  ['windows', 'wantsProductWindows(intent, lastUserMsg)'],
  ['fast lane', 'await tryFastLane('],
  ['choose model', 'const choice = chooseModel(lastUserMsg, lastAttached);'],
];
for (let i = 1; i < order.length; i++) ok(at(order[i - 1][1]) > 0 && at(order[i - 1][1]) < at(order[i][1]), `server.js: ${order[i - 1][0]} before ${order[i][0]}`);
const u = at('if (understandOn() && !flow');
ok(u > at('await tryFastLane(') && u < at('const choice = chooseModel('), 'understanding step sits after the fast lane, before the agent');
ok(/export const understandOn = \(env = process\.env\) => env\.NAVAI_UNDERSTAND === '1'/.test(fs.readFileSync(path.join(root, 'lib', 'understand', 'step.js'), 'utf8')), 'understanding flag defaults off');
// analyst: one closure, called EARLY only for clear analysis (strongAnalysis) right after the windows lane, and LATE after understanding
const early = at('if (analystOn() && strongAnalysis(lastUserMsg) && await analystLane(null)) return;');
ok(early > at('wantsProductWindows(intent, lastUserMsg)') && early < at('wantsProductSales(intent, lastUserMsg)') && early < at('await tryFastLane('), 'early analyst call: after windows, before product sales / P&L / fast lane');
const late = at('if (await analystLane(uReading)) return;');
ok(late > u && late < at('const choice = chooseModel('), 'late analyst call: after understanding, before the agent');
ok(/if \(analystTried \|\| !analystOn\(\)/.test(src) && /analystTried = true;/.test(src), 'analyst runs at most once per message, behind its flag');
const eng = fs.readFileSync(path.join(root, 'lib', 'analyst', 'engine.js'), 'utf8');
ok(/STRONG_TASKS = new Set\(\['oos_days', 'seasonality', 'relationship', 'trend'\]\)/.test(eng), 'only OOS days / seasonality / relationship / trend run ahead of the lanes');

console.log(`test-route-identity: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
