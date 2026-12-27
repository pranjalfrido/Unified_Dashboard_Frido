// Offline route signature (NavAI analyst framework D3, 25 Dec 2026): which path a question takes in server.js /chat and what it
// understood, with no BigQuery, no model and no snapshot. Mirrors the order in server.js: lookup (order / AWB / phone) →
// purchase cost → unit cost → loss list → top list → P&L lane → why engine → fast lane (parseQuestion, the snapshot's grammar)
// → inventory tool → the agent. Used by scripts/test-paraphrase.mjs (every phrasing of a bank question must give the same
// signature) and scripts/navai-scorecard.mjs (expected route per question).
import { detectLookup, optionPick, wantsJourney, lookupFollowUp } from '../../lib/lookup/detect.js';
import { parseIntent, laneQuestion } from '../../lib/intent.js';
import { wantsPurchaseCost } from '../../lib/purchaseCost.js';
import { wantsUnitCost } from '../../lib/unitCost.js';
import { wantsLossList } from '../../lib/lossList.js';
import { wantsTopList } from '../../lib/topList.js';
import { wantsLane } from '../../lib/pnlLane.js';
import { isWhy } from '../../lib/why/index.js';
import { parseQuestion, followUpMetricClash } from '../../lib/fastLane.js';
import { isInventoryQuestion } from '../../lib/inventoryProducts.js';
import { normalizeForLane } from '../../lib/questionNormalize.js';
import { wantsEntityCard, cardFollowUp } from '../../lib/entityCard.js';

// the product / category names the intent parser resolves against (same shape as scripts/test-intent.mjs, a wider set)
export const NAMES = { products: [
  ['Orthotics Posture Corrector Pro', 'Orthotics'], ['Orthotics Posture Corrector', 'Orthotics'], ['Arch Support Insoles', 'Orthotics'], ['Orthotics Heel Protector', 'Orthotics'],
  ['Cloud Comfort Arch Support Slippers', 'Footwear'], ["Men's Comfort Dual Strap Sandals", 'Footwear'], ["Women's Arch Comfort Sandals", 'Footwear'],
  ['Ultimate Car Neck Rest Pillow', 'Pillows'], ['Adjustable Wedge Max Cushion', 'Cushions'], ['Dual Comfort Lumbar Support', 'Cushions'], ['Knee Cap', 'Orthotics'],
  ['Ergo Office Chair', 'Ergo Furniture'], ['Memory Foam Seat Cushion', 'Cushions'], ['Cervical Pillow', 'Pillows'],
  // look-alike real names (26 Dec 2026): without them a phrasing that names ANOTHER product looked consistent offline
  ['Cloud Comfort Slippers', 'Footwear'], ['Knee Pillow', 'Pillows'], ['Orthotics Knee Support Wrap', 'Orthotics'], ['Active Knee Cap Support', 'Orthotics'],
].map(([sub, category]) => ({ sub, category })) };

// the class of a route (what the bank's expected_route names)
export const ROUTE_CLASS = r => String(r || '').split(':')[0];

// the fast lane's own parse (lib/fastLane.js fastAnswerCore): Hinglish first, typo fixes only when that declines on unknown words
function laneParse(text, now) {
  let q = parseQuestion(normalizeForLane(text, { typos: false }).text, now);
  if (q.decline && /^(?:unrecognised words|no known metric|no date range)/.test(q.decline)) {
    const n2 = normalizeForLane(text);
    if (n2.fixes.length) { const q2 = parseQuestion(n2.text, now); if (!q2.decline) q = q2; }
  }
  return q;
}
const per = p => (!p ? null : p.empty ? 'empty' : `${p.start || ''}..${p.end || ''}`);
// → { route, sig, intent }  (sig = route + what was understood; equal sigs = same answer)
export function routeOf(text, { prior = null, now = new Date(), names = NAMES } = {}) {
  // WhatsApp "more" / "full" / "details" continue the last answer (lib/whatsapp.js, lastAns): the same route and numbers
  if (prior && /^\s*(?:more|full|details?|full list|show all)\s*[?.!]*\s*$/i.test(text)) { const r = routeOf(prior, { now, names }); return { ...r, continued: true }; }
  const history = prior ? [prior] : [];
  const fu = prior ? lookupFollowUp(text, prior) : null;
  const lq = fu || text;
  const lk = (!prior || fu) && (optionPick(lq) ? { type: 'option' } : detectLookup(lq));
  if (lk) {
    const route = wantsJourney(lq) ? 'journey' : 'lookup';
    return { route, sig: `${route}|${lk.type}|${String(lk.id || '').toUpperCase()}`, intent: null };
  }
  const intent = parseIntent(text, { now, history, names });
  const core = [
    [...(intent.metrics || [])].sort().join('+') || '-',
    intent.channel || '-', intent.subChannel || '-',
    intent.comparison ? `${per(intent.comparison.current)} vs ${per(intent.comparison.previous)}` : per(intent.period) || '-',
    intent.entity ? (intent.entity.several ? `${intent.entity.level}:family` : `${intent.entity.level}:${intent.entity.name}`) : '-',
    intent.breakdown || '-',
    intent.location || '-',
  ].join('|');
  const done = route => ({ route, sig: `${route}|${core}`, intent });
  if (wantsPurchaseCost(intent)) return done('purchase_cost');
  if (wantsUnitCost(intent)) return done('unit_cost');
  const loss = wantsLossList(intent, text);
  const list = route => ({ route, sig: `${route}|${intent.channel || 'd2c'}|${per(intent.period) || '-'}`, intent });
  if (loss) return list(`loss_list:${loss.metric}:${loss.level}:${loss.n}`);
  const top = wantsTopList(intent, text);
  if (top) return list(`top_list:${top.field}:${top.level}:${top.dir}:${top.n}`);
  const lane = wantsLane(intent, text);
  if (lane) return done(`pnl_lane:${lane.kind}`);
  if (isWhy(text, intent)) return done('why');
  // the entity card runs first inside the fast lane (lib/fastPath.js)
  { const cq = (prior && cardFollowUp(text, prior)) || text; const card = wantsEntityCard(cq); if (card) return { route: `entity_card:${card.kind}`, sig: `entity_card:${card.kind}|${card.id}|${per(parseIntent(cq, { now, names }).period) || 'mtd'}`, intent }; }
  if (!intent.subChannel) {
    const lq = laneQuestion(intent);
    const fq = lq && followUpMetricClash(text, lq) ? null : laneParse(lq || text, now);
    // the snapshot holds ASP for all channels and D2C only (other channels are read live: fastAnswer declines "not in snapshot")
    // other ranges (last 7 days, a week …) come from the daily sales grid, which has no ASP and no Amazon orders (page only)
    const r = fq?.range, snapRange = r && (r.start === r.end || (r.start.endsWith('-01') && (r.start.slice(0, 7) === r.end.slice(0, 7))));
    const notHeld = fq && ((fq.metric === 'asp' && (!['d2c', 'all'].includes(fq.scope) || !snapRange)) || (fq.metric === 'orders' && fq.scope === 'amazon' && !snapRange));
    // logistics: month-to-date only; per courier only shipments / delivered / RTO / FASR (build-bank.mjs LOGI_COURIER_HELD)
    const LOGI = ['shipments', 'delivered_pct', 'rto_pct', 'fasr_pct', 'ndr_pct', 's2d_days'];
    const mtd = r && r.start.endsWith('-01') && r.start.slice(0, 7) === now.toISOString().slice(0, 7);
    const logiNotHeld = fq && LOGI.includes(fq.metric) && (!mtd || (/^courier:/.test(fq.scope || '') && !['shipments', 'delivered_pct', 'rto_pct', 'fasr_pct'].includes(fq.metric)));
    if (fq && !fq.decline && !notHeld && !logiNotHeld) return done(`fast:${fq.metric}:${fq.scope}${fq.breakdown ? `:${fq.breakdown}` : ''}`);
  }
  if (isInventoryQuestion(text) || (intent.metrics || []).some(m => ['stock', 'doi'].includes(m))) return done('inventory');
  return done('agent');
}
