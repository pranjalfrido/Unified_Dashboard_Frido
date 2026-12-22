# ROUND 5, part A (agent A): items 1, 2, 3, 4, 7

Branch revamp/desktop, local commits only (the lead pushes). All checks use the cached data server (port 3020), fake clock 12 Dec 2026 10:00 IST, 1366 wide (DPR 1.5 for the crops). Nothing was run against BigQuery except two `--dry_run` size checks.

## Item 1: "View all / Show all N" opens a modal

One shared component: `src/shell/ViewAllModal.jsx` (+ `src/shell/useViewAll.js` for the open / close state and focus return to the opener). Centred dialog, title + count, search box, sortable columns (click a header: first click = biggest first for numbers / A-Z for text, second = reverse, third = original order), sticky header, shared `ExportButton` (CSV / Excel of what is shown, i.e. after search and sort), close on Esc, click outside or the x button. Tab stays inside the dialog; focus goes back to the control that opened it. Cells can still render rich content (pills, links) while sort / search / export use the plain value. Optional row click (used where a row opens a detail view).

The card keeps its fixed height in every place: it shows its top rows and a "Show all N" / "View all N" link; the link no longer expands the card. `tests`: `.laptop/viewall_check.mjs` opens six of the modals at 1366 and checks card height before / after (equal to 0.6 px), centred, search, sortable headers, sticky header, Export, Esc / outside / x. All six passed.

Places changed (desktop, new layout only; phone / tablet / old layout keep their current behaviour):

| # | Page / card | File |
|---|---|---|
| 1 | Inventory > Health > Website vs warehouse: "View all 70" (live with no or critical stock) | src/inventory/desktop/health/HealthDesktopV2.jsx |
| 2 | Inventory > Health > Website vs warehouse: "View all 105" (stock out with stock in the warehouse) | same |
| 3 | Inventory > Health > History card, Trend view: "Show all N sub-categories / SKUs" (was a full-card sub-view with a Back link) | src/inventory/desktop/history/HistoryCardV2.jsx |
| 4 | Same card, Product view: "All N SKUs" (SKUs in this sub-category) | same |
| 5 | Same card, Stock on a date view: "Show all N" | same |
| 6 | Inventory > Inward: every table with "Top N of M · Show all" (Vendors, etc.) | src/inventory/desktop/inward/IwTable.jsx |
| 7 | Inventory > Sales & allocation: Top products "Show all" | src/inventory/desktop/sales/SalesDesktopV2.jsx |
| 8 | Same: Biggest movers "Show all" | same |
| 9 | Same: Where orders ship from, Avoidable list and Stock-to-place list ("Show more (25)" is now "Show all N") | src/inventory/desktop/sales/SalesFlowCard.jsx |
| 10 | Overview > Marketing: platforms "Show all N" | src/overview/desktop/MarketingCustomers.jsx |
| 11 | Overview > Top sub-categories "Show all N" | src/overview/desktop/ProductsStates.jsx |
| 12 | Overview > Top states "Show all N" (follows the Revenue / Growth ranking) | same |
| 13 | Overview > Needs attention "Show all N" | src/overview/desktop/NeedsAttention.jsx |
| 14 | Sales > D2C > Return analysis > By product "Show all N" | src/sales/desktop/ReturnAnalysisV2.jsx (RTable) |
| 15 | Return analysis > Where to act first "Show all N" | same |
| 16 | Sales (channel pages with the returns card) > Why customers return "Show all N reasons" | src/sales/desktop/ReturnsCard.jsx |
| 17 | Customer > Support > Volume > Top volume drivers "Show all" | src/customer/support/SupportSectionsV2.jsx |
| 18 | Customer > Support > Pending: Parent tickets and Child tickets "Show all" | same |
| 19 | Logistics > Courier allocation > Pincodes > Shipped from the wrong warehouse "Show all N groups" | src/allocation/CourierAllocDesktop.jsx |
| 20 | Logistics > Cost > CN received: Top partners, and Month by format (new desktop layout only, through `isDesktopNL()`; phone / tablet / old layout expand as before) | src/cn/CnReceivedPage.jsx |

The automatic card Export button (`src/shell/TableExportAuto.jsx`) used to press "Show all N", read the expanded table and put it back. It now presses the link, reads the modal's table and closes the modal with Esc (old expanding toggles still work).

Looked at and NOT changed, with the reason:
- Product cost (P&L) "Show all N" (pcDesk.jsx, ProductCostImport.jsx, ProductCostPackaging.jsx): they already open the existing right-hand drawer with the full list; they never expand a card.
- Sales > Top movers "View all movers": already a centred modal (`Modal` in src/sales/desktop/ui.jsx) with search, sort and paging; left alone, same look and behaviour.
- NavAI chat tables "Show all N rows" (src/ask/PulseTable.jsx): a table inside a chat bubble, not a dashboard card; left as is.
- Old-layout (flag off) components: src/inventory/history/HistoryDesktop.jsx, src/inventory/InwardPage.jsx, src/ads/AdsSections.jsx ShareCard. The new-layout rule applies only to the new layout.
- Ads, Logistics Performance / Cost, Customer Intelligence, P&L tables on desktop: no "Show all" link on any of them (full tables, or scroll inside the card), nothing to convert.
- Phone / tablet lists (src/*/mobile, src/responsive/FullScreenList): unchanged.

## Item 2: stock-out filter (3+ D2C units in the last 12 months)

Rule built (page side, one function `stockOutRows` in `src/inventory/desktop/health/healthInsights.js`): the table "Stock out on the website with stock in the warehouse", its count, its modal, its Export and the "What stands out" line all use SKUs whose `d2cUnits365 >= 3`. Subtitle and the ⓘ now read "SKUs with 3+ D2C units sold in the last 12 months" when the filter is active. The modal also shows a "D2C units, 12 mo" column.

The per-SKU 12-month D2C figure is NOT in the payload: `public/inv-data*.json` carries only the 7 / 15 / 30 day window (`sales_window`) and `qty_90d` (all channels). The cache job reads Supabase tables that `export_to_supabase.mjs` fills hourly from BigQuery; there is no 365-day D2C table.

Dry run (read-only, `bq query --dry_run`, project frido-429506):

```sql
SELECT masterskucode AS final_sku, SUM(ItemQty) AS units
FROM `frido-429506.production.fact_all_platform_sales_report`
WHERE Channel = 'Shopify' AND SubChannel IN ('MyFrido', 'Mobility')   -- D2C per api/_bq.js; International is Channel = 'International', so excluded
  AND OrderDate BETWEEN DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 365 DAY) AND DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 1 DAY)
  AND masterskucode IS NOT NULL
GROUP BY masterskucode
```

Result: **196 MB** scanned per run (about 197.6 MB if cancelled orders are also excluded with `Cancelled_At IS NULL`). That is above the 100 MB limit, so the data job is **waiting for OK** (see below). The table is partitioned by OrderDate, but 12 months is most of it, so a date filter does not shrink the scan.

What is built now (safe, no data job): the page rule above. While the cache has no `d2cUnits365` the page keeps showing every current row (105) and the card says "the 3+ D2C units in 12 months filter starts with the next data refresh" (and the ⓘ says the same). Nothing is hidden and nothing is invented.

Count before / after: 105 -> **cannot be computed offline** (no 12-month D2C units per SKU in any cached file; the 90-day figure is all channels and would be a fake answer). Mechanics once the field exists: of the 105 SKUs (stock status Sufficient / Excess, website Stock Out), the page keeps those with d2cUnits365 >= 3; a SKU with no D2C sale in the year counts as 0 and drops out. Unit test covers 3 (in), 2 / 0 / missing (out).

Draft of the data job (waiting for OK, not applied, not run):
1. `export_to_supabase.mjs`: add `CREATE TABLE IF NOT EXISTS sales_d2c_365(final_sku text primary key, units int)`, run the SQL above once a day (not hourly: 196 MB x 24 = 4.7 GB a day, vs 196 MB), TRUNCATE + INSERT, like `sales_90d`.
2. `scripts/generate-inv-cache.mjs`: read it (`SELECT final_sku, units FROM sales_d2c_365`, wrapped in try / catch so a missing table leaves the field absent), sum per `resolveMasterSkuKey(final_sku)` key and write `d2cUnits365` on every SKU row of the 7d / 15d / 30d payloads (additive: no existing number changes).
3. Cheaper alternative to ask Suraj about: add the 365-day D2C units to a table the job already scans (`production.inventory_sales_window`), so no extra BigQuery scan.

## Item 3: cost sheet / COGS errors on the preview

Both errors come from the same endpoint, `api/cogs-monthly.js` (POST `/api/cogs-monthly`). P&L: `src/pnl/cogsLoad.js` (any non-200 or empty rows = "Cost sheet couldn't be loaded"). Inventory: `src/inventory/InventoryCostTable.jsx` and `src/inventory/useInward.js` ("Could not load COGS (cogs-monthly 500)").

Environment variable NAMES the code reads (read from `api/*.js` and `middleware.js`; values not opened):

| Name | Used by | Production | Preview |
|---|---|---|---|
| `SUPABASE_URL` (the Postgres connection string, not the project URL) | `api/cogs-monthly.js` (the only database variable it needs); `api/_db.js` reads `NEON_URL` first, then `SUPABASE_URL` (Inventory live fallback `/api/inventory`) | Set (live main loads the cost sheet today, the table `product_cogs_monthly` has been served from it since 18 Oct) | **Not set, most likely** (see below) |
| `SUPABASE_PROJECT_URL` or `VITE_SUPABASE_URL`, `SUPABASE_ANON_KEY` or `VITE_SUPABASE_ANON_KEY`, `CRON_SECRET`, `NAVAI_API_SECRET`, `PERMISSION_ENFORCE` | `middleware.js` (the login wall in front of every `/api` call and data file) | Set (the dashboard logs in on main) | The preview page logs in, so these are set; if they were missing the answer would be 401, not 500 |
| `SUPABASE_SECRET_KEY` | `api/_auth.js`, Pulse, admin routes | Set | unknown |
| `GCP_SA_KEY` | BigQuery routes (`api/_bq.js`) | Set | The sales / P&L numbers load on the preview, so it is set |

Honest limit: what is set for Preview cannot be read from the repo (it lives in Vercel > Settings > Environment Variables) and I did not open any secret. What the code proves: a missing `SUPABASE_URL` throws `SUPABASE_URL not configured` and the handler answers **500** with that text; no other path in `cogs-monthly.js` gives a 500 except a database connection error (retry, then stale cache, then 500). The earlier Preview rounds (PREVIEW_ROUND_REPORT.md D1 / F1) reached the same conclusion. Auth problems would show as 401 / 403, a code bug would also fail on main, and there is no cache file involved (the route reads Supabase directly; `public/cogs-data.json` is no longer used).

How to confirm in one look: Vercel > the preview deployment > Logs > the line `{"route":"cogs-monthly","status":500,"error":"SUPABASE_URL not configured"}`. If it says another error (`ECONNREFUSED`, `password authentication failed`, timeout), the variable exists but is wrong or the database refuses the preview, which is a different fix.

Will live main load them? Yes, as long as Production keeps `SUPABASE_URL`. Nothing in these commits changes `api/cogs-monthly.js`, `api/_db.js`, `middleware.js` or `vercel.json`.

What Suraj must add to Preview: `SUPABASE_URL` (same value as Production; it is the Postgres connection string for the pooler). Optionally `NEON_URL` is NOT needed (it is only an override that `api/_db.js` prefers when present). After adding it, redeploy the preview (env changes apply to new deployments only). That one variable fixes the P&L cost sheet note, the Inventory "Could not load COGS" message, Inward Avg sale / DOI / Stock now, and the `/api/inventory` live fallback.

## Item 4: "est." pills removed

The amber "est." chip on the P&L headline tiles (Gross margin, CM1, CM2 when the cost sheet failed) is gone: `src/pnl/desktop/PnLHeadlineV2.jsx` (the one shared tile renderer used by Overall, every channel tab, sub-tabs and Product P&L headline) plus the `est:` flag in `PnLOverallV2.jsx`. The single card-level banner "Cost sheet couldn't be loaded: COGS and margins are estimates from ASP..." stays (Overall and every channel tab). The "~" marks in the Product P&L table cells and its "COGS estimated" filter are different things (a per-row marker, not a tile pill) and were left. Test updated (`PnLHeadlineV2.test.js`: the pill must not render). Phone P&L never had the pill.

## Item 7: focus ring only for keyboard use

Cause: the Round 4 rule drew the ring from `:focus-visible` only, but a ring still appeared after a mouse click in real Chrome in cases a click-only test does not hit: focus moved by script after a click (modal / list close, route change), window re-focus after Alt-Tab (Chrome marks the previously focused element focus-visible), components with their own `outline` rules. Fix at the root, desktop new layout only (`:root:has(.app-shell.nl)`, min-width 1024):
- `src/focusModality.js` (loaded from `src/main.jsx`): `<html data-kbd>` is set on a key press and removed on any mouse / touch / pen press.
- `src/index.css`: without `data-kbd`, `outline:none !important` on every focused non-text element, so no component ring can show after a mouse action. With `data-kbd` (Tab, arrows) the existing green ring rules apply unchanged. Text fields keep their own field focus style.
- Phone / tablet: the rule is inside `@media (min-width:1024px)` and needs `.app-shell.nl`, so nothing changes there; the JS only toggles an attribute with no styling on phone.
- Check script: `.laptop/focus_check.mjs` (mouse clicks on a sample of buttons, links, tabs, selects, summaries and table headers on 12 pages assert no outline / ring in computed style; Tab stops assert a ring; Tab then mouse click on "View all" and on sidebar "Customer", and mouse close of the modal, assert no ring).

## NavAI sync (CLAUDE.md rule)

- Stock-out definition: the Inventory Health "Website vs warehouse" stock-out list will, after the cache job change (waiting for OK), count only SKUs with 3+ D2C (MyFrido + Mobility) units in the last 12 months. NavAI has no live tool for this list (Health reads `public/inv-data*.json`); `frido-data-connector/knowledge/PULSE_METRICS.md` item 50 / `docs/PULSE_METRICS.md` item 50 describe "Website vs warehouse" and should get one added sentence when the job lands. Not edited now because the number does not change until then.
- "est." pill: no NavAI wording refers to it; the card-level cost-sheet note is unchanged.
- No `api/*.js`, no `frido-data-connector/lib/` change. No metric value changes, so NavAI needs no canary redeploy for part A.

## Waiting for OK

1. Item 2 data job (new daily D2C 365-day table + generator field): 196 MB per run, above the 100 MB limit. Draft above. Needs Suraj's yes (and, if wanted, his pick of the cheaper variant 3).
2. Item 3: `SUPABASE_URL` for the Preview scope in Vercel (a settings change; I do not touch Vercel settings).
