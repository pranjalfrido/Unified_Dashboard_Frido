// "Why did <metric> change" engine (navai/why, behind NAVAI_WHY=1). Before the first model call, for a why-question with a
// comparison (explicit, or implied: lib/intent.js WHY_CHANGE → previous period, like for like):
//   1. the metric's driver-tree node (lib/why/tree.js nodeFor)
//   2. both periods from the page's own source (lib/why/engines.js)
//   3. the premise: did the metric move the way the question says? (a false premise is said first)
//   4. every check of the metric's playbook (lib/why/playbooks.js), ranked by how much of the change each explains
//   5. one text block for the model: the top 3–5 findings with their numbers, the checks that showed nothing, and what the
//      data cannot tell ("can't tell from the data: …"). The model narrates only that; it names no other cause.
// Metrics whose engine is 'sales' stay with lib/periodCompare.js (already computed in code); metrics with no engine (stock
// history, pendency …) get a block that says what is missing, so the model does not guess.
import { NODES, PLAYBOOKS, nodeFor, DIRECTION } from './tree.js';
import { LOADERS, PLATFORM_WORDS } from './engines.js';
import { CHECKS, measure, fmtUnit, fmtDelta } from './playbooks.js';
import { premise } from './variance.js';
import { periodName } from '../pnlProduct.js';
import { WHY_CHANGE } from '../intent.js';

export const whyEnabled = (env = process.env) => env.NAVAI_WHY === '1';
const SHOW = 5;
const CH = { d2c: 'D2C', amazon: 'Amazon', flipkart: 'Flipkart', ebo: 'EBO', offline: 'Offline', blinkit: 'Blinkit', zepto: 'Zepto', instamart: 'Instamart', cred: 'CRED', firstcry: 'Firstcry', myntra: 'Myntra' };
const SOURCE = { pnl: c => `P&L → ${CH[c.channel] || c.channel} tab (the page's own code on both periods)`, logistics: () => 'Logistics → Performance, forward shipments (by AWB creation date, today\'s status)', ads: () => 'Ads page daily data (spend by platform; ROAS = channel sales ex GST ÷ spend)', customers: () => 'Customers page (D2C)', returns: () => 'Sales → D2C Return Analysis' };
const TOL = { pct: 0.05, x: 0.01, days: 0.05 };

export function isWhy(question, intent) {
  // "rto up why" / "cm2 kam kyu": a question that ends in why is a why too (25 Dec 2026, question bank)
  const q = String(question || '');
  return !!(intent?.whyChange || WHY_CHANGE.test(q) || /^\s*why\b/i.test(q) || /\b(?:up|down|increased?|fell|dropped|badha|gira)\s+(?:why|kyu|kyun|kyon)\b/i.test(q) || /\b(?:why|kyu|kyun|kyon)\s*\?*\s*$/i.test(q));
}

// → { text, meta } | null (not a why-question, or the sales path handles it)
export async function whyPrerun(intent, question, deps) {
  if (!intent || !isWhy(question, intent)) return null;
  const id = nodeFor(intent, question);
  if (!id) return null;
  const node = NODES[id];
  if (node.engine === 'sales') return null;                       // lib/periodCompare.js computes it (volume / price / mix)
  const scope = scopeLabel(intent, node, id, question);
  if (!node.engine) return cantTell(id, node, scope, node.missing || 'this metric is not in the data NavAI reads');
  const cmp = intent.comparison;
  if (!cmp?.current || !cmp?.previous) return null;
  let loaded;
  try { loaded = await LOADERS[node.engine]({ intent, current: cmp.current, previous: cmp.previous, question, nodeId: id }, deps); }
  catch (e) { loaded = { ok: false, missing: `the ${node.page} data for ${periodName(cmp.current.start, cmp.current.end)} or ${periodName(cmp.previous.start, cmp.previous.end)} could not be read (${String(e.message || e).slice(0, 120)})` }; }
  if (!loaded.ok) return cantTell(id, node, scope, loaded.missing, cmp);
  const ctx = loaded.ctx;
  const { v0, v1 } = measure(ctx, id);
  if (v0 == null || v1 == null) return cantTell(id, node, scope, `${node.label} for ${v1 == null ? 'the current' : 'the previous'} period (the page shows no value)`, cmp);
  const delta = v1 - v0;
  const tol = TOL[node.unit] ?? Math.abs(v0) * 0.005;
  const dir = DIRECTION(question);
  const prem = premise(dir, delta, tol);

  const results = [];
  for (const cid of PLAYBOOKS[id] || []) {
    const c = CHECKS[cid];
    if (!c) continue;
    let r = null;
    try { r = c.run(ctx, id); } catch (e) { r = { missing: `${c.label} (check failed: ${e.message})` }; }
    if (r) results.push({ id: cid, label: c.label, ...r });
  }
  const found = results.filter(r => !r.missing && r.text).sort((a, b) => Math.abs(b.score || 0) - Math.abs(a.score || 0));
  const shown = found.slice(0, Math.max(3, Math.min(SHOW, found.length)));
  const rest = found.slice(shown.length);
  const missing = [...results.filter(r => r.missing).map(r => r.missing), ...(node.missing ? [node.missing] : [])];

  const curName = periodName(cmp.current.start, cmp.current.end), prevName = periodName(cmp.previous.start, cmp.previous.end);
  const lines = [
    `WHY ENGINE — ${node.label}, ${scope}, ${curName} vs ${prevName}${sameDays(cmp) ? ' (like for like: same number of days)' : ''}. Source: ${SOURCE[node.engine](ctx)}. Every number below is computed in code from that data.`,
    `CHANGE: ${node.label} ${fmtUnit(node.unit, v0)} (${prevName}) → ${fmtUnit(node.unit, v1)} (${curName}), ${fmtDelta(node.unit, delta)}.`,
    premiseLine(prem, dir, node, v0, v1, prevName, curName),
    `TOP FINDINGS (ranked by how much of the change each explains; ${found.length} checks ran):`,
    ...shown.map((r, i) => `${i + 1}. ${r.label}: ${r.text}.`),
    rest.length ? `ALSO CHECKED (smaller or no effect): ${rest.map(r => `${r.label} — ${r.text}`).join(' | ')}` : '',
    missing.length ? `CAN'T TELL FROM THE DATA: ${[...new Set(missing)].join(' · ')}` : '',
    'HOW TO ANSWER: line 1 = the metric, scope, both periods and the change (or that the premise is wrong). Then the top 3–5 findings above in this order, each with its numbers. Name no cause that is not in these findings — no general reasons (season, festivals, competition, courier problems, demand) unless a finding shows it. If the user asks about something listed under CAN\'T TELL, say so in those words.',
  ].filter(Boolean);
  return { text: lines.join('\n'), meta: { kind: 'why', node: id, engine: node.engine, premise: prem.moved, ok: prem.ok, checks: results.length, shown: shown.map(r => r.id) } };
}

const nDays = p => Math.round((Date.parse(p.end) - Date.parse(p.start)) / 864e5) + 1;
const sameDays = c => nDays(c.current) === nDays(c.previous) && !(c.current.start.endsWith('-01') && c.previous.start.endsWith('-01') && c.current.end.slice(8) >= '28');

function premiseLine(prem, dir, node, v0, v1, prevName, curName) {
  if (prem.moved === 'flat') return `PREMISE: ${node.label} did not really move (${fmtUnit(node.unit, v0)} → ${fmtUnit(node.unit, v1)}). Say that first; then explain what kept it flat.`;
  if (dir === 'change' || prem.ok) return `PREMISE: confirmed — it ${prem.moved === 'up' ? 'rose' : 'fell'}.`;
  return `PREMISE WRONG: the question says it ${dir === 'up' ? 'rose' : 'fell'}, but it ${prem.moved === 'up' ? 'ROSE' : 'FELL'} (${fmtUnit(node.unit, v0)} in ${prevName} → ${fmtUnit(node.unit, v1)} in ${curName}). Start the answer by correcting this, then explain the actual move.`;
}

function scopeLabel(intent, node, id, question) {
  if (node.engine === 'pnl') return intent.entity && ['product', 'category'].includes(intent.entity.level) ? `${intent.entity.name} (${CH[intent.channel || 'd2c']})` : CH[intent.channel || 'd2c'] || intent.channel;
  if (node.engine === 'customers' || node.engine === 'returns') return 'D2C';
  if (node.engine === 'logistics') return 'all couriers, forward';
  if (node.engine === 'ads') return (id !== 'ads.roas' && PLATFORM_WORDS.find(([re]) => re.test(question))?.[1]) || 'all platforms';
  return node.page;
}

function cantTell(id, node, scope, missing, cmp) {
  const when = cmp ? ` (${periodName(cmp.current.start, cmp.current.end)} vs ${periodName(cmp.previous.start, cmp.previous.end)})` : '';
  return {
    text: [
      `WHY ENGINE — ${node.label}, ${scope}${when}: can't be explained from the data NavAI reads.`,
      `CAN'T TELL FROM THE DATA: ${missing}.`,
      `How it is built (for context only): ${node.formula}.`,
      'HOW TO ANSWER: say plainly that the change can\'t be explained from the data, and what is missing (the line above). Give the current value only if a tool returns it. Do not list possible causes.',
    ].join('\n'),
    meta: { kind: 'why_cant_tell', node: id },
  };
}
