// Stale stock guard (NAVAI_STOCK_FRESH=1, off by default; 2 Jan 2027). The Unicommerce feed stopped on 31 Dec 21:14 IST and the
// dashboard's stock collapsed to near zero; NavAI kept quoting it. Every stock answer now checks the stock data's OWN freshness:
// the file's stockFreshness flag (dashboard fix/inventory-stale-safety: { stale, staleSince, thresholdHours }) when present, and
// always its latest load time (lastSnapshotUpdated; never the file's write time asOf) against now (PULSE_NOW-aware). Stale =
// older than 3 h, the same rule as the dashboard's src/inventory/stockFreshness.js (copied here, not imported). A stale stock
// answer quotes no stock number: "Inventory data is stale since 31 Dec 21:14 IST — numbers may be wrong" + the last good time.
import { nowInstant, istTime } from './dates.js';

export const STOCK_STALE_HOURS = 3;
export const stockFreshOn = (env = process.env) => env.NAVAI_STOCK_FRESH === '1';

const ms = v => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : null; };
const nowMs = now => (now instanceof Date ? now.getTime() : typeof now === 'number' ? now : Date.parse(now));

// { known, stale, since (ISO), hours, time ("31 Dec 21:14 IST") } from a last-load time and an optional flag from the file.
export function freshness({ last, flag = null } = {}, now = nowInstant()) {
  const t = ms(last) ?? ms(flag?.staleSince);
  if (t == null) return { known: false, stale: false, since: null, hours: null, time: null };
  const hours = Math.round(((nowMs(now) - t) / 3600e3) * 10) / 10;
  const limit = Number(flag?.thresholdHours) || STOCK_STALE_HOURS;
  const since = new Date(t).toISOString();
  return { known: true, stale: flag?.stale === true || hours > limit, since, hours, time: istTime(since) };
}
// a raw dashboard file (inv-data-7d/15d/30d, /api/inventory): its latest load is lastSnapshotUpdated (asOf is the file time)
export const fileFreshness = (data, now) => freshness({ last: data?.lastSnapshotUpdated || null, flag: data?.stockFreshness || null }, now);
// the per-SKU index (lib/inventoryProducts.js buildInventoryIndex / the snapshot's copy): asOf = the stock's latest load
export const indexFreshness = (idx, now) => freshness({ last: idx?.asOf || null, flag: idx?.stockFreshness || null }, now);

export function staleStockText(f) {
  return `Inventory data is stale since ${f.time} — numbers may be wrong.\n` +
    `The last good stock load was ${f.time}; the Unicommerce feed has not loaded since, so I am not quoting stock, DOI or out-of-stock numbers. The Inventory page shows that load with a stale warning.`;
}
export const staleStockWa = f => `Inventory data is stale since ${f.time} — numbers may be wrong. Last good load: ${f.time}.`;

// What the agent is told when the stock data is stale (system note + in place of the numbers in a tool result).
export function staleStockNote(f) {
  return `[Stock data is STALE since ${f.time}: the Unicommerce feed has not loaded for ${Math.floor(f.hours)} hours. Do not quote any stock, units in hand, DOI, days of cover, out-of-stock, critical/low or dead-stock number, and do not reason from stock (e.g. "it sold less because it was out of stock"). For any stock question answer exactly: "Inventory data is stale since ${f.time} — numbers may be wrong." and add that the last good load was ${f.time}.]`;
}

// → null when the guard is off or the data is fresh/unknown; else the freshness (stale).
export function staleOf(f, env = process.env) { return stockFreshOn(env) && f?.stale ? f : null; }

// The agent's system block when the stock data is stale (server.js, next to the knowledge blocks): only for someone who may open
// Inventory (no point telling others), from the snapshot's per-SKU index (its asOf = the stock's latest load). null otherwise.
export function staleStockBlock(idx, { canSeeStock = false, now = nowInstant(), env = process.env } = {}) {
  if (!stockFreshOn(env) || !canSeeStock || !idx) return null;
  const f = indexFreshness(idx, now);
  return f.stale ? { type: 'text', text: staleStockNote(f) } : null;
}
