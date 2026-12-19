// Haiku router (NAVAI_ROUTER=haiku, only with NAVAI_FAST=1): when the strict fast-lane parser declines a question only
// because of its wording, one small Haiku call maps it onto the snapshot's metric catalogue. The mapping is turned
// back into a canonical question and parsed again by the same strict parser, so Haiku never produces a number and
// never widens what the fast lane can answer (a product, a filter, a second metric still go to the agent).
import { METRICS, CHANNEL_LABEL } from './snapshot.js';
import { CANON } from './fastLane.js';

export const HAIKU = process.env.NAVAI_ROUTER_MODEL || 'claude-haiku-5-5';

const CATALOGUE = Object.entries(METRICS).map(([id, m]) => `${id}: ${m.label} (${m.page})`).join('\n');
const SYSTEM = `You route questions for a company dashboard assistant. Map the question onto ONE metric from this catalogue, or say none.
${CATALOGUE}
Channels: ${Object.keys(CHANNEL_LABEL).filter(c => c !== 'all').join(', ')}. Couriers: bluedart, delhivery, shadowfax, xpressbees, ekart, dtdc.
Reply with JSON only, no prose: {"metric": "<id or null>", "channel": "<channel or null>", "courier": "<courier or null>", "period": "<the period in plain words, e.g. last month, this month, yesterday, 12 Dec 2026, Nov 2026, or null>", "extra": "<any product, category, SKU, state, city, payment type, comparison, breakdown, reason or second metric in the question, else empty>"}
Use metric null when the question is about anything not in the catalogue. Never guess a period that is not in the question.`;

// Returns { ok, canonical?, raw?, reason?, usage?, ms }
export async function routeWithHaiku(anthropic, text) {
  const t0 = Date.now();
  let resp;
  try {
    resp = await anthropic.messages.create({
      model: HAIKU,
      max_tokens: 200,
      thinking: { type: 'disabled' },
      system: SYSTEM,
      messages: [{ role: 'user', content: String(text).slice(0, 500) }],
    });
  } catch (e) { return { ok: false, reason: `router call failed: ${String(e.message).slice(0, 120)}`, ms: Date.now() - t0 }; }
  const raw = (resp.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
  const out = { raw, usage: resp.usage, ms: Date.now() - t0 };
  let j;
  try { j = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return { ...out, ok: false, reason: 'router reply not JSON' }; }
  return { ...out, ...canonicalFromRoute(j) };
}

// Pure: route JSON → canonical question for the strict parser (exported for tests).
export function canonicalFromRoute(j) {
  if (!j || !j.metric || !CANON[j.metric]) return { ok: false, reason: 'router: no catalogue metric' };
  if (j.extra && String(j.extra).trim()) return { ok: false, reason: `router: question has more (${String(j.extra).slice(0, 60)})` };
  if (!j.period && !['doi', 'critical_low_skus', 'dead_stock_units'].includes(j.metric)) return { ok: false, reason: 'router: no period' };
  const scope = [j.courier, j.channel].filter(x => x && x !== 'all').join(' ');
  return { ok: true, canonical: [scope, CANON[j.metric], j.period || ''].filter(Boolean).join(' ') };
}
