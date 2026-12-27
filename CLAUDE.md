# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # start Vite dev server (frontend only)
npm run build      # production build → dist/
npm run lint       # ESLint
npm run preview    # preview production build locally
```

Local dev with API: `vercel dev` is broken on Windows (v68+ uses vlt which fails to unpack builders). Use `dev-server.mjs` instead:

```bash
node dev-server.mjs   # API server on port 3001 (matches vite.config.js proxy target)
npm run dev           # Vite on port 5173 — proxies /api/* to localhost:3001
```

Required `.env.local` entries for local dev:
```
VITE_API_URL=http://localhost:3001
VITE_FEEDBACK_LOCAL=1   # enables local user picker (no Supabase auth needed)
```

`VITE_FEEDBACK_LOCAL=1` shows a local user picker (Test Admin / Asha Verma / Rohan Mehta) instead of the real login. `dev-server.mjs` skips routes starting with `_` — those are static JS modules imported directly by the frontend and served by Vite, not API handlers.

## Architecture

### Overview
Full-stack React + Vercel Serverless. Frontend is a single-page React app (Vite). Backend is Vercel serverless functions in `api/`. Most data comes from BigQuery; the Inventory Health tab uses a pre-computed static JSON file served from Vercel CDN (see below).

### Data Flow
```
Browser → POST /api/<tab> → Vercel Serverless Function → BigQuery → JSON response → React state
```

Each dashboard tab has its own API endpoint. The frontend sends `{ start, end, ...filters }` in the POST body. The API runs one BigQuery query (often with many CTEs) and returns pre-aggregated JSON.

### API files (`api/`)
- `_bq.js` — BigQuery client singleton (`getBQ()`) + `buildQuery()` which constructs the base CTE for the sales fact table with all filter logic. **All sales/ads queries go through this.**
- `_db.js` — Postgres pool (currently unused by active routes)
- `_adsSplit.js` — `withAdsSplit()`: campaigns mapped to several products (comma list in the campaign master's product_name) are split per product — Amazon SP/SD by the row's ASIN, otherwise by that day's sales share on the same channel (7-day, then equal fallback). Also `adsDailyByCategorySQL` / `adsCategoryBreakdownSQL`: ONE day-grain product attribution (category-targeted spend spread over the category's products by daily sales share on the same channel, 7-day then 30-day fallback) shared by the API, the static ads cache and therefore the Ads tab's browser-built tables and the P&L — keep any change in this file so every path stays identical. Total-only queries read the fact table directly. Checks: `scripts/ads-split/` (attrib-check, consistency, invariants, cache-check).
- `_inventory_shared.js` — Pure JS utility functions for inventory calculations (DOI, stock status, dead stock). No BQ calls.
- `bq.js` — Sales & Ads tab. Sends courier/shipmentType/category filters to BQ; zone/payment/state/city are filtered client-side in `App.jsx`.
- `logistics.js` — Single massive BQ query with ~28 CTEs. Date filter uses `DATE(created_at)`. The `all_channels` CTE was removed — channels now come from `base` to avoid a second full table scan. Supports `mode` dispatch: `{ mode: 'ops_funnel' }` early-returns to `_opsFunnel.js` handler (stays within 12-function Vercel limit).
- `_opsFunnel.js` — Ops Funnel card for Logistics → Performance tab. 12-CTE query: order funnel (OrderDate anchor, forward AWBs any date), shipment status funnel, in-transit breakdown, returns/exchanges, CS KPIs. Self-ship filter: Channel IN ('Shopify','Amazon','Retail','offline_sales'). Column gotchas in `Clickpost_Returns_Exchange_Report`: `clickpost_unified_status`, `Return_Type` (PascalCase), `refund_status` PascalCase values, `created_at` is a string (SUBSTR not DATE). CS table: `resolution_time_hrs` (already hours).
- `inventory.js` — 9 parallel Supabase queries (verified 2026-10-29 by direct count of the `Promise.all` destructure / `cachedQuery(...)` call sites — this line previously said 6, which was stale). All 9 source tables are synced from BigQuery to Supabase hourly by `export_to_supabase.mjs`. Normally this endpoint is NOT called by the frontend — `public/inv-data.json` (pre-computed static JSON, served from CDN) is used instead. This endpoint is the fallback when the static file is missing or older than 2 hours.
- `inward.js`, `returns.js`, `customer.js`, `sales-allocation.js` — Each fires one BQ query.
- `inward.js` `{ mode: 'incoming' }` — Inventory → Incoming (open purchase orders). SQL + rules in `api/_inward_core.js` (`INCOMING_SQL`): PO copies per warehouse / carton lot / `-RTD` are folded into one order line (base PO + SKU); received = `unicommerce_grn_refined`; carton SKUs (`_RAW_PO<n>`) get a pending qty only when a piece-level copy confirms cartons × n. Vendors via `vendor_mapping` (trimmed, case-insensitive name); Internal excluded, unmapped vendors kept as "Unmapped". Same call also returns `booked` (POs booked per day × warehouse × source, `INCOMING_BOOKED_SQL`) and `vendorPerf` (12-month fill rate, `INCOMING_VENDOR_PERF_SQL`); page roll-ups in `src/inventory/incomingModel.js`.
- `admin.js` — Admin/sync utilities.

### BigQuery tables (project: `frido-429506`)
| Dataset | Key tables |
|---------|-----------|
| `production` | `fact_all_platform_sales_report`, `Clickpost_Shipment_Tracking_Report`, `Aggregated_uniware_sales_report`, `fact_shopify_inventory` |
| `sharepoint_to_gcp` | `Frido_Item_Master__frido_item_sku_master`, `Frido_Item_Master__productid_sku_mapping` |
| `Frido_BigQuery` | `Frido_Unicommerce_3_Inventory_Snapshot_Inventory_Snapshot` |

### Frontend (`src/`)
- `App.jsx` — **Monolithic file** containing all page components: `LogisticsPage`, sales/ads/overview pages, date picker, routing logic. Very large — search for `function <PageName>Page` to navigate.
- `InventoryPage.jsx` — Inventory tab, imports from `src/inventory/`.
- `src/inventory/` — Inventory sub-components: `InventoryHealthPage.jsx`, `SalesAllocationPage.jsx`, `InwardPage.jsx`, `theme.jsx` (dark theme palette `IC`).
- `components.jsx` — Shared chart/UI components (KPICard, DataTable, chart wrappers around Recharts).
- `utils.js` — Theme constants (`C`), formatters (`fmt`, `fmtN`, `fmtBig`, `pct`), `processData()`, `detectAlerts()`, `exportCSV()`.

### Auth / Secrets
- **Local**: Place `sa_key.json` (GCP service account) at repo root. `_bq.js` loads it automatically.
- **Vercel**: Set `GCP_SA_KEY` env var (JSON string). `_bq.js` writes it to a temp file at runtime.
- `VITE_API_URL` — set in Vercel env for the deployed frontend to point at the right API origin.

### Deployment
Deployed on Vercel Hobby plan. `vercel.json` sets `maxDuration: 300` for all `api/*.js` functions but Hobby plan caps at 60s. BQ queries that take >60s will timeout on Hobby. The function limit on Hobby is 12 — all sync/admin routes are merged into `admin.js` to stay under this limit.

### Performance notes
- Logistics slicer filters for **courier, shipmentType, sddNdd, category** trigger a BQ re-fetch (accurate KPIs). Filters for **zone, payment, state, city** are applied client-side from cached response data.
- Inventory Health fetches `public/inv-data.json` from Vercel CDN (~100-200ms). A GitHub Actions cron (`.github/workflows/precompute-inventory.yml`) runs hourly: syncs BQ→Supabase via `export_to_supabase.mjs`, then runs `scripts/generate-inv-cache.mjs` to regenerate `public/inv-data.json` and commits it. All slicer filters (category, location, stock status, etc.) are applied client-side — no re-fetch on filter change.
- GST rate lookups must use `GST_Tax_Type_Code` from the item master, not other GST columns.

### NavAI sync rule
The NavAI connector lives in `frido-data-connector/` on `main` (merged from `feature/pulse-tools`). Start all connector work from `origin/main` in a new worktree; no long-lived connector branch.

Whenever a page, an `api/*.js` endpoint, or any metric logic (avg sale, DOI, OOS loss, COGS, returns, cancellations, logistics, ads/CAC, customers) is added or changed, list what NavAI must update: `frido-data-connector/knowledge/ENDPOINT_MAP.md`, `PULSE_PLAYBOOK.md` / `PULSE_METRICS.md` wording (in `frido-data-connector/knowledge/`, mirrored in `docs/`), any logic copied into the connector (`frido-data-connector/lib/`: P&L tool, OOS SQL, CN tool), `frido-data-connector/knowledge/repo-scope.json`, and test questions (`docs/pulse_test_set.csv`). Then remind Suraj that NavAI needs a canary redeploy. Merging to `main` does not redeploy the connector; Cloud Run changes only by a manual `gcloud` deploy.
