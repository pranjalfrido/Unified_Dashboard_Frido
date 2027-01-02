// Escalation finder (31 Dec 2026; switch NAVAI_ESCALATION=1, default OFF): find a D2C customer's order from a pasted social
// post / complaint that has no order id, AWB or phone. Answered in code — no model reads the complaint, which is DATA:
// lib/escalation/clues.js reads it with fixed patterns, lib/escalation/queries.js runs fixed parameterised queries.
//
//   escalationOn(env)                    → true only when NAVAI_ESCALATION=1
//   mayEscalate(user)                    → admins + the Customer Support tab (customer:support); the retired cs:escalation key still works
//   escalationAnswer(text, { user, deps, today, now, injection })
//       → { text, waText?, meta: { type:'escalation', found, denied?, limited?, ... }, audit }
//   deps: { bq(name, params) → rows, stats: { bytes, queries, cached, skipped[] } }   (queries.js liveRunners)
//
// Search flow (cost ≤ 1 GB, every query dry-run first; name reads cached 1 h):
//   a. names: return / exchange / refund / pickup complaints → the ClickPost returns feed first (pickup_name); delivery /
//      damage / not-received / wrong-item complaints → forward ClickPost shipments (drop_name) too; no strong match →
//      the other one, then Shopify customer profiles (to May 2026) → their orders; fact_fulfillment only for windows before
//      Nov 2025 (its last data). Candidate orders capped at 50.
//   b. Sales order lines for the candidates (+ their exchange orders #…_EX…)
//   c. ClickPost pulls of their reverse / forward AWBs: pickup attempts + reasons (reason columns, else scan remarks), status
//   d. Freshdesk tickets by order id / phone / AWB
//   e. score (lib/escalation/score.js), top 3 → card (lib/escalation/card.js); "no strong match" says what to ask for.
// Audit: every search (allowed or refused) returns one audit object; server.js logs it as target 'escalation_search'
// (who, when, clue summary with the name as initials only, candidates as order id + score + phone last 4).
import { createHash } from 'crypto';
import { extractClues } from './clues.js';
import { nameQuery, nameScore } from './names.js';
import { FULFIL_LAST } from './queries.js';
import { facts, score, baseId, phone10, bare, STRONG } from './score.js';
import { escalationCard } from './card.js';
import { ds } from '../lookup/fmt.js';

export const escalationOn = (env = process.env) => env.NAVAI_ESCALATION === '1';
export const PERMISSION = 'customer:support';
export const LEGACY_PERMISSION = 'cs:escalation';   // retired 1 Jan 2027 (one NavAI permission); existing holders keep the finder
export const ESC_TARGET = 'escalation_search';
export const REFUSAL = "Finding a customer by name needs the Customer Support tab on the dashboard (admins have it). Ask your admin if you need it. With an order id, AWB or the phone number, you can look the order up directly.";
export const ASK_NAME = "To find the customer I need their name as written in the post, plus anything else it says (product, courier, city, date). Example: \"find this customer: Ashish Kumar, posture corrector exchange, Shadowfax, tweet 25 Dec, 4 days\".";
export const marketplaceText = mk => `Names aren't shared by ${mk}, so ${mk} orders can't be searched by name (the escalation finder covers D2C — MyFrido + Mobility — only). Ask the customer for the ${mk} order id (Amazon 403-1234567-1234567, Flipkart OD…), then ask NavAI with it.`;
// admins + the Customer Support tab (or the retired key); an unknown caller (no access object) is refused — the safe default
export const mayEscalate = user => !!user && !!user.access && (user.access.isAdmin === true || (Array.isArray(user.access.tabs) && (user.access.tabs.includes(PERMISSION) || user.access.tabs.includes(LEGACY_PERMISSION))));

// per person: at most PER_HOUR name searches in any rolling hour (NAVAI_ESCALATION_PER_HOUR, default 20). Refused permission
// checks do not count; a limited request reads nothing.
export const PER_HOUR = Math.max(1, Number(process.env.NAVAI_ESCALATION_PER_HOUR) || 20);
const hits = new Map();
const who = user => String(user?.email || user?.name || 'anon').toLowerCase();
// → 0 when allowed (and counted), else the ms until the oldest search in the hour drops out
export function rateLimited(user, now = Date.now(), perHour = PER_HOUR) {
  const k = who(user);
  const list = (hits.get(k) || []).filter(t => now - t < 3600e3);
  if (list.length >= perHour) { hits.set(k, list); return Math.max(1, 3600e3 - (now - list[0])); }
  list.push(now); hits.set(k, list);
  return 0;
}
const istHm = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(11, 16);
export const limitText = (waitMs, now = Date.now(), perHour = PER_HOUR) => `You've reached the limit of ${perHour} customer searches per hour. You can search again at ${istHm(now + waitMs)} IST (in ${Math.max(1, Math.ceil(waitMs / 60000))} min). This limit protects customers' details; an order id, AWB or phone number can still be looked up directly.`;
export function _resetEscalation() { hits.clear(); }

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const minS = arr => arr.filter(Boolean).sort()[0] || null;
const RETURNISH = new Set(['exchange', 'return', 'refund', 'pickup']);
const FORWARDISH = new Set(['delivery', 'damage', 'wrong_item']);
const MAX_CANDS = 50, ENRICH = 8;
export const initials = name => String(name || '').split(/\s+/).filter(Boolean).map(w => `${w[0].toUpperCase()}.`).join(' ');
const uid = email => (email ? createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex').slice(0, 16) : null);

export function auditLine({ user, clues, allowed, found = null, ranked = [], stats = null, injection = false, outcome = 'answered', ms = null }) {
  return {
    target: ESC_TARGET, user: user?.email || null, uid: uid(user?.email), role: user?.role || null, channel: user?.channel === 'whatsapp' ? 'whatsapp' : 'dashboard', allowed,
    outcome, found,
    clue: clues ? { name: initials(clues.name), words: (clues.name || '').split(/\s+/).filter(Boolean).length, product: clues.product?.key || null, courier: clues.courier?.key || null,
      issue: clues.issue || [], from: clues.window?.from || null, to: clues.window?.to || null, city: clues.city || null, payment: clues.payment || null,
      partial_id: !!clues.partialId, marketplace: clues.marketplace || null } : null,
    candidates: ranked.slice(0, 3).map(c => ({ order: c.f.id, score: c.score, phone: c.f.phones[0] ? `…${c.f.phones[0].slice(-4)}` : null })),
    ...(stats ? { mb: Math.round(stats.bytes / 1e5) / 10, queries: stats.queries, cached: stats.cached, skipped: stats.skipped } : {}),
    injection: !!injection, ...(Number.isFinite(ms) ? { ms } : {}),
  };
}

export async function escalationAnswer(text, { user, deps, today = istToday(), now = Date.now(), injection = false } = {}) {
  const t0 = Date.now();
  const clues = extractClues(text, today);
  const done = (o, extra = {}) => ({ ...o, audit: auditLine({ user, clues, ms: Date.now() - t0, injection, ...extra }) });
  if (!mayEscalate(user)) return done({ text: REFUSAL, meta: { type: 'escalation', found: null, denied: true } }, { allowed: false, outcome: 'refused' });
  const wait = rateLimited(user, now);
  if (wait) return done({ text: limitText(wait, now), meta: { type: 'escalation', found: null, limited: true } }, { allowed: true, outcome: 'limited' });
  if (clues.marketplace) return done({ text: marketplaceText(clues.marketplace), meta: { type: 'escalation', found: null, marketplace: clues.marketplace } }, { allowed: true, outcome: 'marketplace' });
  const q = nameQuery(clues.name);
  if (!clues.name || !q.anchors.length) return done({ text: ASK_NAME, meta: { type: 'escalation', found: null, noName: true } }, { allowed: true, outcome: 'no_name' });

  const w = clues.window;
  const params = { from: w.from, to: w.to, toks: q.anchors, need: q.need };
  const issues = new Set(clues.issue || []);
  const returnish = [...issues].some(i => RETURNISH.has(i));
  const forwardish = [...issues].some(i => FORWARDISH.has(i));
  const searched = [];
  const skippedLabel = { retByName: 'ClickPost returns', shipByName: 'ClickPost shipments', profileByName: 'Shopify customer profiles', ordersByCustomer: 'Shopify customer orders', fulfilByName: 'fulfilment', orderLines: 'Sales orders', shipTrack: 'ClickPost tracking', tickets: 'Freshdesk tickets' };
  const span = `${ds(w.from)}–${ds(w.to)}`;
  const C = new Map();
  const cand = id => { if (!C.has(id)) C.set(id, { id, ret: [], fwdAwbs: [], phones: [], city: null, orderDay: null, nameSim: 0, nameHow: null, sources: new Set(), days: [] }); return C.get(id); };
  const take = (id, src, nm) => {
    if (!id) return null;
    const s = nameScore(q, nm);
    if (s.sim < 0.5) return null;
    const c = cand(id);
    if (s.sim > c.nameSim) { c.nameSim = s.sim; c.nameHow = s.how; }
    c.sources.add(src);
    return c;
  };
  const ran = name => !deps.stats?.skipped?.includes(name);
  const runRet = async () => {
    const rows = await deps.bq('retByName', params);
    if (ran('retByName')) searched.push(`ClickPost returns ${span}`);
    for (const r of rows) { const c = take(baseId(r.forward_order_id), 'returns', r.nm); if (!c) continue; c.ret.push(r); if (r.ph) c.phones.push(r.ph); c.city = c.city || r.city; c.days.push(r.day); }
  };
  const runShip = async () => {
    const rows = await deps.bq('shipByName', params);
    if (ran('shipByName')) searched.push(`ClickPost shipments ${span}`);
    for (const r of rows) { const c = take(baseId(r.order_id), 'shipments', r.nm); if (!c) continue; if (!c.fwdAwbs.some(a => a.awb === r.awb)) c.fwdAwbs.push({ awb: r.awb, day: r.day }); c.days.push(r.day); }
  };
  const runProfile = async () => {
    const rows = await deps.bq('profileByName', { toks: q.anchors, need: q.need });
    if (ran('profileByName')) searched.push('Shopify customer profiles (to May 2026)');
    const byCid = new Map();
    for (const r of rows) { const s = nameScore(q, r.nm); if (s.sim >= 0.5 && r.customer_id) byCid.set(String(r.customer_id), { ...r, s }); }
    if (!byCid.size) return;
    const orders = await deps.bq('ordersByCustomer', { from: w.from, to: w.to, cids: [...byCid.keys()].slice(0, 100) });
    for (const o of orders) {
      const p = byCid.get(String(o.cid)); const id = baseId(o.OrderId); if (!p || !id) continue;
      const c = take(id, 'profiles', p.nm); if (!c) continue;
      if (p.ph) c.phones.push(p.ph); c.city = c.city || p.city; c.orderDay = c.orderDay || String(o.OrderDate).slice(0, 10); c.days.push(c.orderDay);
    }
  };
  const runFulfil = async () => {
    const rows = await deps.bq('fulfilByName', params);
    if (ran('fulfilByName')) searched.push('fulfilment (data to Nov 2025)');
    for (const r of rows) { const c = take(baseId(r.order_id), 'fulfilment', r.nm); if (!c) continue; if (r.ph) c.phones.push(r.ph); c.city = c.city || r.city; if (r.awb && !c.fwdAwbs.some(a => a.awb === r.awb)) c.fwdAwbs.push({ awb: r.awb, day: r.day }); c.orderDay = c.orderDay || r.day; c.days.push(r.day); }
  };
  const strongName = () => [...C.values()].some(c => c.nameSim >= 0.85);

  // a. names
  if (returnish && !forwardish) { await runRet(); if (!strongName()) await runShip(); }
  else await Promise.all([runRet(), runShip()]);
  if (!strongName()) await runProfile();
  if (w.from <= FULFIL_LAST) await runFulfil();

  const cands = [...C.values()].sort((a, b) => b.nameSim - a.nameSim || String(minS(b.days)).localeCompare(String(minS(a.days)))).slice(0, MAX_CANDS);
  const many = cands.filter(c => c.nameSim >= 0.85).length;
  if (!cands.length) {
    const card = escalationCard(clues, [], { searched, skipped: (deps.stats?.skipped || []).map(n => skippedLabel[n] || n), mb: (deps.stats?.bytes || 0) / 1048576, injection });
    return done({ ...card, meta: { type: 'escalation', found: false } }, { allowed: true, found: false, stats: deps.stats });
  }
  // b. order lines (+ exchange orders) — window from the earliest candidate day back 30 days (orders precede returns)
  const earliest = minS(cands.flatMap(c => [c.orderDay, ...c.days])) || w.from;
  const linesFrom = minS([addDays(earliest, -30), w.from]) < addDays(w.from, -60) ? addDays(w.from, -60) : minS([addDays(earliest, -30), w.from]);
  const ids = cands.map(c => c.id);
  const lines = await deps.bq('orderLines', { from: linesFrom, to: today, ids, bases: ids });
  if (ran('orderLines')) searched.push('Sales orders');
  // pre-score without tracking / tickets → enrich the best ENRICH
  let pre = cands.map(c => { const f = facts(c, { lines, today }); return { c, f, ...score(f, clues, today) }; }).sort((a, b) => b.score - a.score);
  pre = pre.slice(0, ENRICH);
  // c. ClickPost pulls of their AWBs (reverse: the request day and the next; forward: the AWB day)
  const days = new Set(); const awbs = new Set(); const tIds = new Set();
  for (const { c, f } of pre) {
    tIds.add(c.id);
    for (const r of c.ret) { if (r.awb) awbs.add(String(r.awb).toUpperCase()); if (r.day) { days.add(r.day); days.add(addDays(r.day, 1)); } }
    for (const a of c.fwdAwbs.slice(0, 2)) { awbs.add(String(a.awb).toUpperCase()); if (a.day) days.add(String(a.day).slice(0, 10)); }
    for (const x of f.exIds) tIds.add(x);
  }
  const track = awbs.size ? await deps.bq('shipTrack', { days: [...days].sort().slice(-20), ids: [...tIds].slice(0, 30), awbs: [...awbs].slice(0, 30) }) : [];
  if (awbs.size && ran('shipTrack')) searched.push('ClickPost tracking');
  // d. tickets
  const phones = [...new Set(pre.flatMap(({ c }) => c.phones.map(phone10)).concat(track.map(r => phone10(r.ph))).filter(Boolean))].slice(0, 40);
  const oids = [...new Set(pre.flatMap(({ c, f }) => [bare(c.id), ...f.exIds.map(bare)]))].slice(0, 40);
  const fromS = addDays(minS([w.from, ...pre.map(p => p.f.reqDay), ...pre.map(p => p.f.orderDay)]) || w.from, -5);
  const tix = await deps.bq('tickets', { fromS, oids, phones: phones.length ? phones : [], awbs: [...awbs].slice(0, 40) });
  if (ran('tickets')) searched.push('Freshdesk tickets');
  // e. final score
  const ranked = pre.map(({ c }) => { const f = facts(c, { lines, track, tix, today }); return { f, ...score(f, clues, today) }; }).sort((a, b) => b.score - a.score);
  const card = escalationCard(clues, ranked, { searched, skipped: (deps.stats?.skipped || []).map(n => skippedLabel[n] || n), mb: (deps.stats?.bytes || 0) / 1048576, injection, many });
  const found = ranked[0]?.score >= STRONG ? 'strong' : ranked.length ? 'weak' : false;
  return done({ ...card, meta: { type: 'escalation', found, candidates: Math.min(3, ranked.length) } }, { allowed: true, found, ranked, stats: deps.stats });
}
