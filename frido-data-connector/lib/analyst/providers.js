// Analyst mode, the live series providers (phase 2, 31 Dec 2026). Built per request by server.js; every call still goes through
// lib/analyst/series.js getSeries() (access check, span / row caps, access-keyed cache) — never called directly.
//   sales:  channel-level → the daily sales grid (no query); with products → one BigQuery read of the product rows by day
//           (the windows lane's SQL, ≤ 3 GB billed cap; ~0.3 GB for 180 days)
//   ads:    the dashboard's Ads file (rolling ~90 days, daily by platform × category)
//   stock:  Inventory history (production.inventory_daily_page, since 20 Oct 2026) for the product's SKUs
// P&L monthly, returns by reason, logistics per courier and tickets are not connected yet: the analyst declines and the agent
// answers as today.
import { windowsSql, stockSql } from '../productWindows.js';
import { scopeOfRow } from '../salesGrid.js';

const num = v => Number(v?.value ?? v) || 0;
const str = v => String(v?.value ?? v ?? '');

// stockFresh (NAVAI_STOCK_FRESH): async () => the stock data's freshness (lib/stockFresh.js); when stale, the stock history
// after its last good load is left out (those days were rebuilt from a dead feed and read as stock-outs).
export function makeProviders({ run, grid, fetchAds, catalog, stockFresh } = {}) {
  const skusOf = items => {
    const out = [];
    for (const it of items || []) {
      if (it.kind === 'sku') out.push(it.label);
      else for (const p of catalog?.products || []) if ((it.kind === 'sub' && p.sub === it.label) || (it.kind === 'cat' && p.category === it.label)) out.push(...p.skus.map(s => s.code));
    }
    return [...new Set(out)].slice(0, 500);
  };
  return {
    sales: async ({ start, end, items = [], scopes = [] }) => {
      if (!items.length) {
        const g = typeof grid === 'function' ? grid() : grid;
        if (!g?.days) throw new Error('daily sales not ready');
        const rows = [];
        for (const [d, m] of g.days) { if (d < start || d > end) continue; for (const [scope, x] of m) if (!scopes.length || scopes.includes(scope)) rows.push({ d, scope, units: x[3], rev: x[0] }); }
        return { rows, source: 'Sales (daily grid)' };
      }
      if (!run) throw new Error('no query runner');
      const q = windowsSql({ start, end, items });
      const rows = (await run(q)).map(r => ({ d: str(r.d), scope: scopeOfRow(str(r.Channel), str(r.SubChannel)), item: str(r.item), sku: str(r.MasterSKU), units: num(r.units), rev: num(r.rev) }));
      return { rows: scopes.length ? rows.filter(r => scopes.includes(r.scope)) : rows, source: 'Sales (product rows by day)' };
    },
    ads: async ({ start, end }) => {
      const f = fetchAds ? await fetchAds() : null;
      if (!f?.rows) throw new Error('ads file not available');
      return { rows: f.rows.filter(r => r.date >= start && r.date <= end), source: 'Ads file' };
    },
    stock: async ({ start, end, items = [] }) => {
      const skus = skusOf(items);
      if (!skus.length) throw new Error('no SKUs for this product');
      if (!run) throw new Error('no query runner');
      const rows = (await run(stockSql({ start, end, skus }))).map(r => ({ d: str(r.d), sku: str(r.master_sku), rtd: num(r.rtd) }));
      const f = stockFresh ? await stockFresh().catch(() => null) : null;
      if (f?.stale && f.since) {
        const lastGood = new Date(Date.parse(f.since) + 5.5 * 3600e3).toISOString().slice(0, 10);   // IST day of the last good load
        return { rows: rows.filter(r => r.d <= lastGood), source: `Inventory history (stock data stale since ${f.time}: days after ${lastGood} left out)` };
      }
      return { rows, source: 'Inventory history' };
    },
  };
}

// cost tiers (₹ per answer) for analyst questions the agent answers: normal ₹30 (unchanged), analyst ₹100, heavy ₹200 for
// admins / founders. Only used when NAVAI_ANALYST=1 and the question is an analyst shape.
export function analystCap(user, { heavy = false } = {}, env = process.env) {
  const founder = String(env.NAVAI_FOUNDER_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean).includes(String(user?.email || '').toLowerCase());
  if (heavy && (user?.access?.isAdmin || founder)) return 200;
  return 100;
}
