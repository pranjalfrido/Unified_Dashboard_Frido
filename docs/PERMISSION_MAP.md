# Page permissions on the server

Generated from `api/_permissionMap.js` by `node scripts/security/gen-permission-map.mjs`. Edit the map, then regenerate. `middleware.js` applies it after the token and active-user checks.

- A person passes with **any one** listed key. **Admins pass everything.** `sales*` means the key `sales` or any `sales:...` key.
- `any` = any permission at all (data every screen loads, filtered per person in the browser). `self` = the route checks the caller itself. `admin` = admins only.
- A route or file that is not in this table is **admin only** (new things start closed).
- Unchanged and checked before this map: cron / scheduler secret, `x-navai-secret` (NavAI applies the asking person's own access), GitHub Actions precompute (cron secret), `auth-admin`, `pulse`.
- `PERMISSION_ENFORCE`: `log` (default) never blocks and records would-be denials (Vercel log line + `/api/permission-denials`, admin only); `enforce` answers 403 `{"error":"No access to this data"}`.

## API routes

| Route | Allowed keys | Used by |
|---|---|---|
| `/api/bq` | `overview`, `sales*`, `ads*`, `pnl-channel` | Overview, Sales, Ads, P&L. Decided by the request body (phase), see PHASE_RULES |
| `/api/logistics` | `overview`, `logistics` | Overview logistics tile, Logistics > Performance |
| `/api/returns` | `logistics` | Logistics > Performance returns block |
| `/api/logistics-cost` | `logistics:cost*` | Cost Analytics (read + CSV export). fileClaim / updateClaim / invalidate: admin only (see ACTION_RULES) |
| `/api/courier-allocation` | `logistics:courier-alloc` | Courier allocation (own key, granted independently of Cost Analytics) |
| `/api/inventory` | `inventory*` | Inventory Health (live fallback when inv-data.json is stale). mode: history (Historical inventory) is admin only, see MODE_RULES |
| `/api/inventory-oos` | `inventory*` | Inventory > OOS loss |
| `/api/inward` | `inventory*` | Inventory > Inward (also checks inventory:inward itself) |
| `/api/sales-allocation` | `inventory*` | Inventory > Sales & Allocation |
| `/api/demand-plan` | `inventory:demand`, `inventory:demand:marketing` | Inventory > Demand planning (nightly per-SKU summary + per-product history). Own keys (Demand planning; Demand planning – Marketing plan, which serves the same read-only summary for marketing users), not the generic Inventory ones; admins always. Cost and CM1/CM2 fields are removed on the server for people without Inventory cost / P&L access |
| `/api/cogs-monthly` | `pnl-channel`, `ads*`, `inventory:cost`, `inventory:inward` | P&L (COGS), Ads (breakeven ROAS needs real COGS), Inventory > Cost detail (inventory:cost), Inward value (inventory:inward) |
| `/api/cogs-context` | `documents*` | Documents > COGS ledger |
| `/api/packaging-products` | `documents*` | Documents > Packaging BOM |
| `/api/cat-daily` | `sales*`, `pnl-channel`, `ads*` | Category / SKU daily expand in Sales, P&L, Ads tables |
| `/api/customer` | `overview:customers`, `customer` | Overview customers section (overview:customers), Customer Intelligence |
| `/api/customer-support` | `customer:support` | Customer Support |
| `/api/agent-activity` | `customer:agent-activity` | Customer > Agent Activity (CS KRA scores). Was missing from this map, so enforce would have shut it for everyone but admins |
| `/api/actions-summary` | `overview` | Overview Top actions: the hourly cross-page cards, trimmed on the server to the person's access keys (no session: 401) |
| `/api/targets` | `pnl-channel` | Overview net revenue target card + Target plan page: month targets in rupees, for any P&L channel tab only (the retired overview:targets key grants nothing since 2 Jan 2027; also checks the Overview Sales section itself). No session: 401 |
| `/api/return-analysis` | `overview`, `sales*` | Overview, Sales > return analysis |
| `/api/email-controls` | `admin` | Scheduler pause / resume (also checks admin itself) |
| `/api/permission-denials` | `admin` | Would-be denial log (also checks admin itself) |
| `/api/alerts` | `any` | Alerts bell: returns only the alerts for pages / channels the person can open (admins get all) |
| `/api/feedback` | `self` | Checks the caller itself |
| `/api/presence` | `self` | Checks the caller itself (list is admin only) |
| `/api/pulse` | `self` | NavAI: asked person's own permissions are applied inside (api/pulse.js) |
| `/api/auth-admin` | `self` | Checks the caller itself (open to the login wall by design) |
| `/api/product-cost` | `admin` | P&L > Product Cost Analysis: decided by body.source, key pnl:product-cost:<source> (pcSpecsFor); Data health lists (action gaps) admin only. The route checks the same itself |
| `/api/push` | `self` | Web push: subscribe/unsubscribe/prefs/test — route verifies active user itself |
| `/api/push-admin` | `admin` | Push admin panel: stats, subscribers, trigger send, config — admin only |
| `/api/push-cron` | `admin` | Push cron sender: called by Vercel Cron (CRON_SECRET) or push-admin trigger — not user-facing |

### Actions decided by the request body

| Route | Action | Allowed keys |
|---|---|---|
| `/api/logistics-cost` | `fileClaim` | `admin` |
| `/api/logistics-cost` | `updateClaim` | `admin` |
| `/api/logistics-cost` | `invalidate` | `admin` |
| `/api/inventory` | `mode: "history"` | `admin` |

### `/api/bq` by request body

| Request | Allowed keys |
|---|---|
| `phase: "fast"` | `overview`, `sales*`, `ads*`, `pnl-channel` |
| `phase: "sales_detail"` | `overview`, `sales*` |
| `phase: "ads_detail"` | `ads*` |
| `phase: "pnl_margin"` | `ads*`, `pnl-channel` |
| `phase: "pnl_detail"` | `pnl-channel` |
| `phase: "d2c_hourly"` | `overview`, `sales*` |
| `phase: "intl_sales"` | `sales`, `sales:international` |
| `adsMonthly` | `ads*` |
| no phase (the full response, which includes the whole P&L) or an unknown phase | `pnl-channel` |

There is no separate "manage" key in the permission tree for Cost Analytics, and the app never calls these three actions from the browser, so they are admin only.

## Files in public/

| File | Allowed keys | Used by |
|---|---|---|
| `^/pnl-data(-lastmonth)?\.json$` | `pnl-channel` | Full P&L payload (COGS, margins, costs): P&L only. Others read sales-data*.json |
| `^/sales-data(-lastmonth)?-noads\.json$` | `overview`, `sales*`, `ads*`, `pnl-channel` | Sales cut without ad-spend fields: Overview, Sales read it before calling /api/bq (src/salesCutFile.js picks it for people without ad rights) |
| `^/sales-data(-lastmonth)?\.json$` | `overview:ads`, `ads*`, `pnl-channel` | Sales cut of the same query (no P&L detail) WITH the ad-spend fields: needs ad rights (overview:ads, an Ads page or a P&L channel key), the same rule as /api/bq (api/_overviewGate.js). Others read sales-data*-noads.json |
| `/ads-data.json` | `overview:ads`, `ads*` | Ads cache (Ads page, Overview ad-spend section) |
| `/ads-be-data.json` | `pnl-channel` | Ads breakeven results taken from the P&L snapshot (CM1-based): same people as pnl-data*.json |
| `/alerts-data.json` | `admin` | Raw alerts input, read by /api/alerts (server) only |
| `/alerts-phase2.json` | `admin` | Raw alerts input, read by /api/alerts (server) only |
| `/weekly-review.json` | `admin` | Weekly review data file (built weekly-review.yml); no page reads it yet |
| `/cogs-data.json` | `pnl-channel`, `ads*`, `inventory:cost`, `inventory:inward` | COGS rate card (no page reads it directly any more; /api/cogs-monthly is the source) |
| `/snd-rates.json` | `pnl-channel` | P&L shipping-and-delivery rates |
| `/flipkart-snd-ratecard.json` | `pnl-channel` | P&L Flipkart rate card |
| `/data-status.json` | `any` | As-of time of every hourly data file (timestamps only, no business data); the app overlays them on the data files it loads |
| `/india-states.json` | `any` | Map outlines (no business data) |
| `/india-districts-full.json` | `any` | Map outlines (no business data) |
| `/inv-data-7d.json` | `overview:inventory`, `inventory*` | Overview inventory snapshot (overview:inventory), Inventory |
| `^/inv-data(-\d+d)?\.json$` | `inventory*` | Inventory Health snapshots |
| `/customer-data.json` | `overview:customers`, `customer` | Pre-built /api/customer answers (this month, last month): same keys as the route |
| `/oos-data.json` | `inventory*` | Pre-built /api/inventory-oos answer: same keys as the route |
| `/actions-summary.json` | `admin` | Raw Overview Top actions input (every page's cards), read by /api/actions-summary (server) only, which returns the cards this person may see |
| `/return-analysis-data.json` | `overview`, `sales*` | Pre-built /api/return-analysis answers (this month, last month): same keys as the route |
| `/inward-data.json` | `inventory*` | Inventory > Inward |
| `/logistics-cost-data.json` | `logistics:cost*` | Cost Analytics cache |
| `^/alloc/.+\.json$` | `logistics:courier-alloc` | Courier allocation page data (nightly job, public/alloc/*.json incl. accounts/): same key as /api/courier-allocation |
| `/logistics-data.json` | `overview`, `logistics` | Logistics cache (Overview tile + Performance) |
| `^/logistics-data-[a-z-]+\.json$` | `logistics` | Logistics > Performance forward / reverse / COD / prepaid cuts |
| `/sales-alloc-data.json` | `overview:inventory`, `inventory*` | Overview inventory snapshot (overview:inventory), Inventory > Sales & Allocation |
| `^/purchase-parser-(domestic|import|packaging)\.html$` | `documents*` | Documents > Purchase Ledger parser pages (loaded with the login token) |
| `/subcat-first-order.json` | `admin` | Server-side input of api/bq.js |
| `/vc-event-calendar.json` | `admin` | Server-side input of api/bq.js |
| `/vc-margin-rates.json` | `admin` | Server-side input of api/bq.js |

Any other file that needs a login (`.json`, `.bak`, `.csv`, ... see `middleware.js` `needsLogin`) is admin only.
