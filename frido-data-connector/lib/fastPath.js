// Server glue for the fast lane (NAVAI_FAST=1; off by default, and then nothing here runs).
// The snapshot is built inside the connector (lib/snapshotLive.js: on start-up and hourly, from the dashboard's static files).
// NAVAI_SNAPSHOT_URL (optional, an alternative) reads a ready-made snapshot file instead. Checks the asking user's page
// access for the metric, and answers a single simple metric question with no model call.
// Optional NAVAI_ROUTER=haiku: one Haiku call to re-word a declined question (lib/router.js).
import { entityCardAnswer, cardFollowUp } from './entityCard.js';
import { fastAnswer, parseQuestion, metricDomain } from './fastLane.js';
import { routeWithHaiku } from './router.js';
import { checkEndpoint } from './pageAccess.js';
import { dashAuth } from './dashboardApi.js';
import { nowInstant, istDates } from './dates.js';
import { getGrid, refreshGrid, GRID_MAX_BYTES, setGridRunner, gridRunner, currentGrid } from './salesGrid.js';
import { getSnapshot } from './snapshotLive.js';
import { inventoryAnswer, isInventoryQuestion, mayBeInventoryChat, resolveInventoryAsk, isTransferQuestion, transferAnswer } from './inventoryProducts.js';
import { maxAgeHours } from './snapshot.js';
import { staleOf, indexFreshness, staleStockText, staleStockWa } from './stockFresh.js';
import { cachedSkuNames } from './productMatch.js';
import { agent2On } from './agent2.js';
import { bareChannelOf, bareChannelCard } from './agent2Cards.js';
import { returnReasonAnswer } from './agent2Returns.js';
import { mayReadAds } from './pageAccess.js';
// a definition / how-is-it-calculated question (English + Hinglish)
export const DEFINITION_Q = /\b(?:how (?:is|do (?:you|we)|does) .*(?:calculat|comput|worked? out|measur|defin)|how to calculate|kaise (?:nikal|calculate|banta|nikalte|compute)|formula|definition|define|meaning of|kya (?:hota|matlab)|matlab kya|what (?:is|does) (?:the )?(?:doi|days of inventory|dead stock|critical|low stock|days of cover)(?: mean)?\??$)/i;

// Daily sales grid (lib/salesGrid.js): the server configures the BigQuery runner once at start-up (configureSalesGrid) and the
// grid loads in the background; tests never configure it, so no test can run a live query. A question that needs the grid
// waits at most GRID_WAIT_MS for it (the hard time budget) and otherwise goes to the agent, whose long-range /api/bq call is
// refused and answered from the grid or as a partial answer (lib/dashboardApi.js longRangeGuard).
export const GRID_WAIT_MS = 4000;
export function configureSalesGrid({ getBQ } = {}) {
  if (!getBQ) return;
  setGridRunner(async sql => { const [rows] = await getBQ().query({ query: sql, maximumBytesBilled: GRID_MAX_BYTES, jobTimeoutMs: 60000 }); return rows; });
  refreshGrid({ runQuery: gridRunner(), yesterday: istDates().yesterday });
}
export async function salesGrid({ now = nowInstant(), waitMs = GRID_WAIT_MS } = {}) { return getGrid({ runQuery: gridRunner(), yesterday: istDates(now).yesterday, waitMs }); }

const TTL_MS = 10 * 60 * 1000, FAIL_TTL_MS = 2 * 60 * 1000;
let snapCache = { at: 0, snap: null, ok: false };

export const fastLaneOn = () => process.env.NAVAI_FAST === '1';
export const routerOn = () => fastLaneOn() && process.env.NAVAI_ROUTER === 'haiku';

export async function loadSnapshot({ fetchImpl = fetch } = {}) {
  if (snapCache.test) return snapCache.snap;
  if (!process.env.NAVAI_SNAPSHOT_URL) return getSnapshot();
  const age = Date.now() - snapCache.at;
  if (age < (snapCache.ok ? TTL_MS : FAIL_TTL_MS)) return snapCache.snap;
  const url = process.env.NAVAI_SNAPSHOT_URL;
  try {
    const r = await fetchImpl(url, { headers: dashAuth(), signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`snapshot ${r.status}`);
    const snap = await r.json();
    snapCache = { at: Date.now(), snap, ok: true };
  } catch { snapCache = { at: Date.now(), snap: snapCache.snap, ok: false }; } // keep the last good copy; fastAnswer checks freshness
  return snapCache.snap;
}
export function _setSnapshotForTest(snap) { snapCache = { at: snap ? Date.now() : 0, snap, ok: !!snap, test: !!snap }; }

// The endpoint the live agent would read for this metric: the same page permission applies.
function accessFor(metric) {
  if (metric === 'total_ad_spend') return ['bq', { paths: ['ads.totals'] }];
  const d = metricDomain(metric);
  if (d === 'logistics') return ['logistics-data-forward', {}];
  if (d === 'inventory') return ['inv-data-7d', {}];
  if (d === 'd2c') return [/^(roas|cac|repeat|ltv|new_customers)/.test(metric) ? 'customer' : 'return-analysis', {}];
  return ['bq', {}];
}

// → null (go to the agent) or { text, meta }. Never throws.
export async function tryFastLane({ text, messages = null, user, attachments = [], anthropic, T, now = nowInstant(), noRouter = false }) {
  if (!fastLaneOn() || attachments.length || !text || text.length > 300) return null;
  try {
    // cause 1 (NAVAI_AGENT2): return reasons of a channel with no period summary: which channels have reasons, in code (no numbers)
    if (agent2On()) {
      const rr = returnReasonAnswer(text);
      if (rr) {
        if (!checkEndpoint(user, 'bq', {}).ok && !checkEndpoint(user, 'return-analysis', {}).ok) { T?.set('fast_lane', 'no page access'); return { declined: 'no page access' }; }
        T?.set('fast_lane', `answered: return reasons coverage (${rr.channel})`);
        return { text: rr.text, meta: { metric: 'return_reason_coverage', scope: rr.channel, key: `return_reasons|${rr.channel}`, source: null, asOf: null } };
      }
    }
    const snap = await loadSnapshot();
    T?.mark('fast_snapshot');
    if (!snap) return null;
    // cause 2 (NAVAI_AGENT2): a bare channel question as the chat's first message ("Amazon?") → yesterday / MTD / last month card
    const userTurns = (messages || []).filter(m => m?.role === 'user').length;
    const bare = agent2On() && userTurns <= 1 ? bareChannelOf(text) : null;
    if (bare) {
      const see = w => (w === 'sales' ? checkEndpoint(user, 'bq', {}).ok && checkEndpoint(user, 'bq', { paths: [bare] }).ok
        : w === 'cm2' ? checkEndpoint(user, 'pnl-data', {}).ok : w === 'roas' ? mayReadAds(user) : false);
      if (!see('sales')) { T?.set('fast_lane', 'no page access'); return { declined: 'no page access' }; }
      const card = bareChannelCard(snap, bare, { now, grid: currentGrid(), canSee: see });
      if (card.ok) {
        T?.set('fast_lane', `answered: bare channel card (${bare})`);
        return { text: card.text, waText: card.waText, meta: { metric: 'channel_glance_card', scope: bare, key: `channel_glance|${bare}`, source: 'pnl-data', asOf: null } };
      }
      T?.set('fast_lane', `bare channel: ${card.reason}`);
    }
    // Product / SKU / warehouse stock (item 15): answered from the snapshot's per-SKU index. A product inventory question the
    // lane cannot answer (several unrelated matches, a size that fits 0 or 2+ SKUs) goes to the agent; it never gets the company total.
    // Transfer quantity (21 Dec 2026): need = days × destination avg sale − destination stock, computed here (no model call).
    if (snap.inventory && isTransferQuestion(text)) {
      const fresh = (now.getTime() - new Date(snap.inventory.asOf).getTime()) / 3600e3 <= maxAgeHours('inv-data-7d');
      // NAVAI_STOCK_FRESH: stale stock data (older than 3 h by its own load time) is answered with the stale line, not declined
      const st = staleOf(indexFreshness(snap.inventory, now));
      const tr = st || fresh ? transferAnswer(snap.inventory, text, { names: cachedSkuNames(), now }) : { ok: false, reason: 'stale stock file' };
      if (tr.ok) {
        if (!checkEndpoint(user, 'inv-data-7d', {}).ok) { T?.set('fast_lane', 'no page access'); return { declined: 'no page access' }; }
        T?.set('fast_lane', `answered: ${tr.kind}`);
        return { text: tr.text, meta: { metric: `inventory_${tr.kind}`, scope: 'product', key: tr.kind, source: 'inv-data-7d', asOf: snap.inventory.asOf } };
      }
      if (tr.product) { T?.set('fast_lane', `transfer: ${tr.reason}`); return { declined: `transfer: ${tr.reason}` }; }
    }
    // A follow-up in a stock chat ("Orthotics Posture Corrector Pro", "in BLR", "SKU wise", "show all SKUs" after a stock answer)
    // is a stock question too: the chat's topic decides (lib/inventoryProducts.js resolveInventoryAsk).
    const chat = messages?.length ? messages : [{ role: 'user', content: text }];
    const ask = snap.inventory && mayBeInventoryChat(chat) ? resolveInventoryAsk(chat, snap.inventory, { names: cachedSkuNames() }) : null;
    const invQ = ask?.text || (isInventoryQuestion(text) ? text : null);
    if (snap.inventory && invQ) {
      const fresh = (now.getTime() - new Date(snap.inventory.asOf).getTime()) / 3600e3 <= maxAgeHours('inv-data-7d');
      const st = staleOf(indexFreshness(snap.inventory, now));
      // NAVAI_STOCK_FRESH (QA 2 Jan 2027): "DOI kaise nikalte ho" / "how is DOI calculated" asks for the formula, not a stock number:
      // while stock is stale it goes to the agent (which explains it and, by the stale note, quotes no stock number)
      if (st && DEFINITION_Q.test(text)) { T?.set('fast_lane', 'definition question (stale stock): agent'); return { declined: 'definition question' }; }
      const inv = st || fresh ? inventoryAnswer(snap.inventory, invQ, { names: cachedSkuNames(), now }) : { ok: false, product: true, reason: 'stale stock file' };
      if (inv.ok) {
        if (!checkEndpoint(user, 'inv-data-7d', {}).ok) { T?.set('fast_lane', 'no page access'); return { declined: 'no page access' }; }
        T?.set('fast_lane', `answered: inventory ${inv.kind}${ask?.followUp ? ' (follow-up)' : ''}`);
        return { text: inv.text, meta: { metric: `inventory_${inv.kind}`, scope: 'product', key: inv.kind, source: 'inv-data-7d', asOf: snap.inventory.asOf, followUp: !!ask?.followUp } };
      }
      if (inv.product) { T?.set('fast_lane', `inventory: ${inv.reason}`); return { declined: `inventory: ${inv.reason}` }; }
    }
    // "How is Bluedart / Amazon doing?" — the entity card (lib/entityCard.js, analyst framework D1): attention, numbers with
    // comparisons, likely reason, action, sources; its own WhatsApp form
    const prevUser = (messages || []).filter(m => m?.role === 'user').slice(-2, -1).map(m => String(m.content ?? m.text ?? ''))[0] || '';
    // every number on the card is checked against the person's access, not only the card's main metric (permission audit 26 Dec 2026)
    const canSee = m => { const [ep, args] = accessFor(m); return checkEndpoint(user, ep, args).ok; };
    const card = entityCardAnswer(snap, cardFollowUp(text, prevUser) || text, { now, canSee });
    if (card.ok) {
      const [ep, args] = accessFor(card.metric);
      if (!checkEndpoint(user, ep, args).ok) { T?.set('fast_lane', 'no page access'); return { declined: 'no page access' }; }
      T?.set('fast_lane', `answered: ${card.kind} card`);
      return { text: card.text, waText: card.waText, meta: { metric: `${card.kind}_card`, scope: card.scope, range: card.range, key: `${card.kind}_card|${card.scope}`, source: card.entry?.source || null, asOf: card.entry?.asOf || null } };
    }
    let a = fastAnswer(snap, text, { now, compareGrid: currentGrid() });
    if (!a.ok && a.needsGrid) {
      const grid = await salesGrid({ now });
      T?.mark('sales_grid');
      a = grid ? fastAnswer(snap, text, { now, grid, compareGrid: grid }) : { ...a, reason: `${a.reason}; grid not ready in ${GRID_WAIT_MS / 1000} s` };
    }
    let routed = null;
    if (!a.ok && routerOn() && !noRouter && anthropic && /^(no known metric|unrecognised words)/.test(a.reason)) {
      T?.label('router');
      const r = await routeWithHaiku(anthropic, text);
      T?.mark('router');
      routed = { ok: r.ok, reason: r.reason, canonical: r.canonical, ms: r.ms, usage: r.usage };
      if (r.ok) a = fastAnswer(snap, r.canonical, { now });
    }
    T?.set('fast_lane', a.ok ? 'answered' : a.reason);
    // NAVAI_STOCK_FRESH: an Inventory Health metric (DOI, critical / low SKUs, dead stock) declined because the stock file is stale
    if (!a.ok && /^stale: inv-data-/.test(a.reason || '')) {
      const st = staleOf(indexFreshness(snap.inventory || { asOf: snap.sources?.['inv-data-7d']?.asOf }, now));
      if (st) {
        if (!checkEndpoint(user, 'inv-data-7d', {}).ok) { T?.set('fast_lane', 'no page access'); return { declined: 'no page access', routed }; }
        T?.set('fast_lane', 'answered: inventory stale');
        return { text: staleStockText(st), waText: staleStockWa(st), meta: { metric: 'inventory_stale', scope: 'company', key: 'inventory_stale', source: 'inv-data-7d', asOf: st.since, routed } };
      }
    }
    if (!a.ok) return { declined: a.reason, routed };
    const [endpoint, args] = accessFor(a.metric);
    if (!checkEndpoint(user, endpoint, args).ok) { T?.set('fast_lane', 'no page access'); return { declined: 'no page access', routed }; }
    return { text: a.text, meta: { metric: a.metric, scope: a.scope, range: a.range || null, key: a.key, source: a.entry.source, asOf: a.entry.asOf, routed } };
  } catch (e) { return { declined: `error: ${String(e.message).slice(0, 80)}` }; }
}

export { parseQuestion };
