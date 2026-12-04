# Product Cost Analysis: report (Phase 0–2, review round, redesign, go-live)

Branch `feat/product-cost-analysis` (worktree `C:/wt-product-cost`), from `origin/main` at `5f1ee625`. Local commits only: nothing pushed or merged. Prompt: `docs/PRODUCT_COST_PROMPT.md`.

## BigQuery cost (3 Dec 2026): approved and built
**Built:**
- The 60-day sales query uses a date literal, `salesWindowStart()` = UTC `CURRENT_DATE() − 60`, which is the same window as before.
- The three BigQuery results have their own 6-hour cache (`BQ_TTL_MS`, store `bqCache`), apart from the 10-minute Supabase cache.
- `cached()` now stores the in-flight promise, so concurrent requests share one load. A failed load is dropped so the next request retries.
- `bqSource.load` is the swap point for local tools.

**Checks (0 BigQuery bytes):** all run on `_pc_tools/bq-fixture.json`.
- That file holds today's three results: 17,130 mapping rows, 4,895 item-master rows and 2,347 sales SKUs, saved once at 11:53 IST, about 36 MB billed. `_pc_tools/bqfixture.mjs` loads it for every tool.
- The local API shim now runs **without** a BigQuery key, so any stray query fails instead of billing.

| Check | Result |
|---|---|
| Tests | 169 / 169 (3 new in `src/pnl/productCostBq.test.js`: UTC date matches `CURRENT_DATE() − 60`, including just after midnight IST; no `CURRENT_DATE` in the SQL; one shared in-flight load; cached 6 h; a failure is retried) |
| Browser checks | 38 / 38 |
| Layout checks | 23 / 23 |
| 10-SKU check | identical to the review-round table |
| Build, lint | pass, clean |

The P&L compare was not re-run: P&L doesn't use this API, and the harness serves P&L from static files.

**Trade-off:** a server instance can show 60-day sales up to 6 hours old. The mapping and item master change about once a day.

### The analysis and proposal (as approved)
What follows is the analysis and proposal as approved; it was written before the change above. Method:
- 3 read-only queries on `region-asia-south1.INFORMATION_SCHEMA.JOBS_BY_PROJECT` for 3 Dec from 00:00 IST, run at about 11:45 IST.
- Free dry runs and table-metadata reads.
- Scripts: `_pc_tools/bqcost*.mjs`.

### 1. What used today's quota
**Total billed 3 Dec 00:00 – ~11:45 IST: 1,276 GiB.**

**When the quota ran out:** the quota hit is the project-wide custom `QueryUsagePerDay`. The first `quotaExceeded` errors came at 10:00–11:00 IST, for every account (dashboard SA, dev-analytics SA, dbt, Pranjal, Tushar, Suraj).

**Which code used it.** The 4 biggest queries were 755 GiB, 59% of the total.

| Query / code | Account | Jobs | Billed |
|---|---|---|---|
| `latest_shipment_rows` (not in this repo; another app) | `frido-dev-analytics-dashboard` SA | 2 (09:30 IST) | **265 GiB** |
| `shelfwise_inventory_corrected` rebuild, `scripts/refresh_inventory_snapshot_hourly.mjs` (hourly workflow) | `for-quickcomm-automation` (= `sa_key.json`, shared by the dashboard, the crons and local runs) | 12, hourly | **258 GiB** (21.5 GiB each) |
| Logistics base query, `api/logistics.js` / `scripts/generate-logistics-cache.mjs` | same | 226, about 19 at :07 every hour | **213 GiB** |
| dbt models (`fact_all_platform…`, Clickpost, Unicommerce…) | `dbt-user` | 54 | 175 GiB |
| `fact_shopify_inventory` rebuild | Tushar | 12, hourly | 85 GiB |
| Sales base with `pincode_master` CTE, `api/_bq.js` `buildQuery` (`/api/bq` and the caches) | `for-quickcomm-automation` | 22,646 (20,158 BQ cache hits) | 82 GiB |
| OOS loss (`api/data/inventory_oos.sql`) | same | 11 | 22 GiB |
| Suraj's scheduled CTAS (putaway, Amazon spend, GRN, PO…) | Suraj | 27 | 28 GiB |
| **Product cost, `api/product-cost.js`** | `for-quickcomm-automation` (local shim only; not deployed) | 128 (42 cold loads × 3) | **1.26 GiB (0.1%)** |

By account, `for-quickcomm-automation` used about 646 GiB, of which:
- 262 GiB were the hourly table rebuilds;
- most of the rest was the hourly caches and dashboard queries.

The dashboard, the GitHub crons and local runs all use this one service account, so production dashboard traffic can't be told apart from the crons by account. The query text and the hourly :01 / :07 pattern show that most of it is the crons.

**My testing today:**
- **Product-cost API:** 42 cold loads billed 1.26 GiB. The mapping and item-master queries were all BQ cache hits, so free. The 60-day sales query was billed about 30 MB on every cold load, because `CURRENT_DATE()` stops BigQuery from caching it. The last 4 failed with `quotaExceeded` at 11:xx.
- **Browser checks and P&L comparisons:** they ran on the no-login harness, where P&L reads the static `pnl-data*.json` and the shim refuses every other `/api` call. They did not query BigQuery.

### 2. Product-cost queries: dry runs
| Query (`loadShared`) | Scanned | Table |
|---|---|---|
| Tally-name → SKU mapping (2 columns) | 0.7 MB | 1.4 MB, 17,130 rows, changes about daily |
| Item master (5 columns, `GROUP BY sku_key`) | 0.5 MB | 2.1 MB, 5,019 rows |
| Last 60 days of sales (5 columns, `OrderDate` partition-pruned) | **35.6 MB** | 2,810 MB, 7.7 M rows, rewritten once a day by dbt |

On-demand billing charges at least 10 MB for each table a query reads. So a cold load is billed about **56 MB** when none of the three hits the BQ cache, and about **36 MB** when only the sales query misses. That second case is what happened every time today.

**Queries per tab load (cold cache):** the three run once together, under one cache key (`shared`). This is the same for Overall, Domestic and Import; In-house runs none. Warm instance (within 10 min): 0. Every other read on the page goes to Supabase, not BigQuery.

The queries are already narrow: only the needed columns, and the sales read is partition-pruned (35.6 MB of 2,810 MB). There is little left to gain from columns or partitions. The cost comes from repeating the query: there is no result cache, and the server cache lasts only 10 minutes.

### 3. Proposal: cut product-cost's BigQuery cost by 10× or more
Neither change alters any number.

1. **Fixed date in the 60-day query.** Compute the start date in JS as the same UTC `CURRENT_DATE() − 60` and send it as a literal, `OrderDate >= DATE '2026-10-04'`, so the window stays identical.
   - The query text is then the same all day, so BigQuery's free result cache serves every repeat until the fact table changes (once a day, last change 2 Dec 04:56 UTC).
   - Effect: one billed run of about 36 MB per day instead of one per cold load.
2. **A separate 6-hour cache for the three BigQuery results.**
   - Key `bq-shared`, kept apart from the 10-minute Supabase ledger cache so freshly uploaded ledgers still show within 10 minutes.
   - Concurrent requests share the same in-flight promise, so 3 tabs loading at once send one set of queries, not three.
   - The mapping and item master change about once a day and the 60-day sales once a day, so 6 hours loses nothing.
3. **Not recommended:**
   - Reading from `production.inventory_sales_window` (11.6 MB) or `inventory_sales_90d` (0.1 MB). Neither has ex-GST revenue or the same status filter, so the numbers would change.
   - A static precompute in the hourly cron: 24 runs a day would cost more than on-demand.

**Expected:**
- Today's 42 cold loads: from 1.26 GiB to about 36–56 MB, roughly **25–35× less**.
- Normal use: at most one billed run a day per query (about 56 MB/day worst case), plus 0 for every cached repeat.
- Tests: an added unit test that the literal date equals `CURRENT_DATE() − 60` (UTC); the 10-SKU check and P&L compare re-run on cached/mock data only.

**Context:** even a 100× cut here saves about 1 GiB/day. The quota is used up by the hourly `shelfwise_inventory_corrected` rebuild (21.5 GiB × 12), the hourly logistics cache queries (213 GiB) and the other app's `latest_shipment_rows` query (265 GiB in 2 jobs). Cutting those is outside this branch; I can size them if you want.

**Testing rule from 3 Dec:** browser checks and P&L comparisons use cached or mock data unless Suraj says otherwise.
- The harness already keeps P&L on static files.
- For product cost, the local shim will read the three BigQuery results from a saved local file (`_pc_tools/`, untracked, saved once from today's results) instead of querying BigQuery. That way a full check run costs 0 bytes.

## Go-live checklist (3 Dec 2026)
Branch `feat/product-cost-analysis`, **rebased on `origin/main` `0f7dab04`** (3 Dec). Local only, not pushed. The pre-rebase state is kept as `backup/product-cost-pre-rebase-2026-12-03`. The date-fix branch `fix/purchase-date-ist` is separate (see the steps below).

### Existing files changed
Everything else on the branch is a new file.

| File | Diff | Why |
|---|---|---|
| `src/App.jsx` | +84 −9 | P&L flyout in the sidebar (Channel-wise P&L / Product Cost Analysis, shown only with `pnl:product-cost`); `/pnl/product-cost/<sub>` routing (`parseUrl` `sub2`, `goTo`); `ProductCostPage` render; top-bar month picker and phone header (source tabs, month pill, filter icon) for the page via `pcCtrl`; the top-bar date picker is hidden on this page. |
| `src/permissionTree.js` | +3 −0 | `pnl:product-cost` permission key under P&L. |

- **Unchanged vs main:** `src/pnl/PnLPage.jsx` (Channel-wise P&L is pixel-identical); every uploader; `api/cogs-monthly.js`; `api/_permissionMap.js`; `vite.config.js`; `vercel.json`.
- **New API route:** `api/product-cost.js`. The project is on Vercel Pro, so the 12-function cap doesn't apply.

### Config settings and current values
| Setting | File | Value | Meaning |
|---|---|---|---|
| `IMPORT_INCLUDE_JOURNALS` | `src/config/importCost.js` | `true` | CHA / Freight Journal vouchers count as landed cost |
| `DUTY_EXEMPT_SKUS` | `src/config/importCost.js` | `[]` (empty) | Confirmed duty-exempt SKUs; a shipment of only these is final, not "charges pending" |
| `LINK_MAX_DAYS` | `src/config/importCost.js` | `7` | L2: charge dated 0–7 days after the goods |
| `FLAG_CHARGE_PCT` | `src/config/importCost.js` | `0.6` | Flag a link whose charge is over 60% of the goods it covers |
| `IMPORT_FIRST_MONTH` | `src/config/importCost.js` | `'2026-04'` | First month shown; earlier shipments are used for linking (L3) and carry-forward only |
| `EXCLUDED_VENDORS` | `src/config/productCostVendors.js` | `[]` (empty) | Vendors left out of product cost (besides names containing "stockist") |
| `COGS_BANDS` | `src/config/cogsBands.js` | 8 / 8 / 8 / 7 / 6 / 3 / 1.5 % (≤₹500 … >₹25K) | Direct-expense band on goods + packaging per unit |
| `PARSER_DATE_FIX_AT` | `api/product-cost.js` | `'2026-12-04T06:36:58Z'` | Rows inserted from the date-fix deploy on are used as stored; all three ledgers were restored with Tally dates at 06:42 UTC on 4 Dec, so no row is shifted |
| `TTL_MS` | `api/product-cost.js` | 10 min | Server cache of the loaded data and calculations |
| First month offered | `src/pnl/ProductCostPage.jsx` (`FIRST_MONTH`) | `'2026-04'` | Start of the month picker |

### Access
- Admins, plus any user with `pnl:product-cost`.
- In production, `/api/product-cost` is **admin-only** until a rule for it is added to `api/_permissionMap.js`, because the middleware blocks any `/api` route without a rule. That is a one-line change and your call.
- The route reads Supabase with the caller's own login. A read-only check of the RLS policies (3 Dec) confirms `authenticated` can `SELECT` all six tables it reads (`purchase_ledger_domestic` / `_import` / `_packaging`, `packaging_sku_master`, `packaging_bom`, `product_cogs_monthly`), so no new grant is needed.
- **Security (draft SQL ready, not applied: `docs/product-cost/ledger-rls.sql`, see the Polish round):** besides anon reads, the three `replace_voucher_lines_*` RPCs are `SECURITY DEFINER` and executable by `anon`, so ledger lines can be rewritten without a login. Apply the SQL before or with go-live.
- **Found while checking (not changed):** the `anon` role can also `SELECT` the three purchase-ledger tables ("Anon can read purchase_ledger_*" policies, `qual = true`). That is pre-existing and unrelated to this page. Worth closing if those tables shouldn't be readable without a login.

### Date fix: steps to deploy and set `PARSER_DATE_FIX_AT`
Branch `fix/purchase-date-ist` (worktree `C:/wt-date-fix`, commit `236f32ce`, from `origin/main` `0f7dab04`) applies `docs/product-cost/phase0-parser-date-fix.patch`. It touches the three purchase uploaders only:

| File | Diff |
|---|---|
| domestic | +4 −1 |
| import | +5 −2 |
| packaging | +4 −1 |

The import part was applied 3-way because the import parser moved in PR #98. No `toISOString().slice(0,10)` is left. Not pushed.

1. **Choose how to treat the rows already stored** (all are one day early). Do this at the same time as the deploy, because `replace_voucher_lines_*` delete by date + voucher no, and a re-upload after the fix would otherwise add a second copy of every voucher.
   - **(a)** Clear the three tables and re-upload every Tally export after the deploy. This is the cleanest option; backups first, as on 2 Dec.
   - **(b)** Shift the stored dates +1 day once, in SQL, in the same window as the deploy: `UPDATE purchase_ledger_domestic SET date = date + 1;` and the same for `_import` and `_packaging`. That's a write, so it needs your OK. If you use (b), set `PARSER_DATE_FIX_AT` to a time **before** the oldest `inserted_at`, so that no row is shifted again.
2. Merge `fix/purchase-date-ist` and let Vercel deploy. The repo is private: a datateam-authored merge deploys with the next bot cache commit, or you redeploy manually.
3. **With option (a):** set `PARSER_DATE_FIX_AT` in `api/product-cost.js` to the deploy time, in ISO UTC, e.g. `'2026-12-05T06:30:00Z'`. Rows uploaded from then on are used as stored; older rows keep the +1 day. Once everything has been re-uploaded after the deploy, the shift no longer applies to any row.
4. **Check:** upload one known Tally export (e.g. 1–15 Sep domestic). The page's purchase lines for a voucher should show the Tally date, and the "Partial (to …)" month label should match the export's last date.

### Before merging this branch
- [ ] Decide on the `api/_permissionMap.js` rule (non-admins).
- [ ] Fill `DUTY_EXEMPT_SKUS` once the wheelchairs are confirmed duty-exempt.
- [ ] Fix the mapping issues in the Redesign section (FR-CNCBCW-B1, AWS shoes, FR-SRM-R1); check the Five Toe Socks June shipment.
- [ ] Upload the March 2026 import export (links ₹14.15 L of early-April charges, L3).
- [ ] Review and apply `docs/product-cost/ledger-rls.sql` (anon reads + anon RPC writes), then run its checks.
- [ ] NavAI: no change needed. It doesn't read this page; the P&L and `product_cogs_monthly` are unchanged.

### Checks on the rebased branch (3 Dec, after rebasing on `0f7dab04`)
| Check | Result |
|---|---|
| `npm test` | 164 / 164 |
| `npm run build` | passes |
| Lint | product-cost files clean; `src/App.jsx`: 352 errors / 27 warnings, the same counts as `origin/main` (none added). *Corrected 3 Dec: this line first said "incl. `src/App.jsx` clean", which was wrong.* |
| P&L Nov 2026, `origin/main` `0f7dab04` vs branch | figures identical (Overall 1,002, D2C 2,647, Amazon 2,183) and screenshots pixel-identical |
| Browser, local harness (no login, read-only) | **38 / 38** |

The browser checks covered laptop 1366 and phone 375 in Chromium and WebKit:
- every sub-tab loads with no page errors and scrolls to Gaps;
- gap cards and SKU rows open the drawer;
- another month loads on demand;
- the phone SKU bottom sheet opens;
- the Import reconciliation equals `SUM(gross_total_rs)` for all 7 ledgers (✓ 0.00);
- the P&L flyout shows both sub-pages.

## Flags
- **Vercel function limit:** not reached. The project is on the Pro plan, which has no 12-function cap; there were already 24 API routes, and `api/product-cost.js` makes 25.
- **Uploader date bug confirmed (Phase 0).** All 2,313 domestic vouchers are stored one day early. The fix is proposed as a patch only. The COGS calculation corrects the dates itself.
- **The new COGS is a lot lower than the P&L's current COGS for most SKUs** (often 11–27%; 2–5× on a few). Product rate matches your October manual file on 13 of 14 SKUs. The likely cause is packaging: the BOM covers only 26 product codes, while the current ledger seems to include packaging. See the 15-SKU check.

## Decisions taken without Suraj
I took the option that changes no existing file or number in each case.
1. **Date correction.** No uploader fix is live, so every stored purchase date (domestic and packaging) is moved +1 day in the calculation. `PARSER_DATE_FIX_AT` in `api/product-cost.js` is `null`. Once the uploader fix ships, set it to the deploy time: rows uploaded after that are then used as stored. Stored rows are never rewritten.
   - The packaging ledger uses the same parser code, so it gets the same correction. Only domestic was checked against a Tally export.
2. **Supabase is read with the caller's own login.** This is the authenticated role, with the same read rights the uploader pages use. The service role has no grants on the purchase-ledger and packaging tables, so this needs no new grant. The route only reads.
3. **Name → SKU matching.** An exact (trimmed) Tally name is tried first, then the normalised name (same `normalize()` as `build_product_cost_v2_TMP.cjs`). The mapping sheet has a few duplicate spellings that point at different SKUs; normalising first would have made 16 names ambiguous, and exact-first leaves 2.
   - "Frido Ultimate Cozy Classic Pillow" → FR-UCZP-CL-R1 for products, FR-UCZP-CL-PKG for packaging (your rule).
   - **"Wedge Plus Cushion Box"** → two packaging SKUs (FR-ULWC-PL-M-PKG / FR-ULWC-PL-PKG). Its purchases are **left out** and listed in Gaps.
4. **Packaging cost before a packaging SKU's first purchase.** In months before the packaging ledger first shows it, the master `cost_per_unit` is used (basis "master fallback"). The alternative was "missing", but master is what the rule uses for "never bought".
5. **Packaging line with no cost anywhere:** counted as ₹0 and the row is flagged "Packaging: cost missing" (none today among costed rows).
6. **Permission key.** `pnl:product-cost` is added under P&L in `src/permissionTree.js`; admins always have it.
   - In production, `/api/product-cost` is admin-only because the middleware blocks any `/api` route with no rule in `api/_permissionMap.js`, a file I didn't touch. So **granting the key to a non-admin has no effect yet**: that needs one line in `_permissionMap.js`, which is your call.
   - Side effect: Profile → Team "N of M tabs" counts one more P&L tab.
7. **Default range:** Apr 2026 → the latest *complete* month with domestic data (Aug 2026). Sep 2026 only runs to 15 Sep, so it is marked partial and shown only when picked (see "Fixes before Phase 2").
8. **Sales-based numbers** (weights, ASP, revenue rankings) use the last 60 days of `fact_all_platform_sales_report`, `SellingPrice_Exc_GST`, excluding Cancelled / RTO / Return / CIR. That's the same window and statuses as `api/cogs-context.js`, ex-GST.
9. **Unmapped domestic names (the covers):** left out of COGS and listed in Gaps, as you asked.
10. **Local preview** uses its own Vite config (`_pc_tools/vite.pc.config.mjs`, not committed). `vite.config.js`'s `/api` proxy also catches the frontend's own `api/_*.js` imports in dev, so `npm run dev` shows a blank page unless something serves port 3001. That problem is already on main; I didn't change `vite.config.js`.

## Phase 0: the date issue
**Finding: confirmed.** I compared every voucher in the original Tally export (`Purchase gst -2.xls`, "Purchase- GST- Goods", 1-Apr-26 to 15-Sep-26) with `purchase_ledger_domestic`:

| | Vouchers |
|---|---|
| In the Tally export | 2,313 |
| Found in Supabase (same voucher type + number) | 2,313 |
| Stored date = Tally date − 1 day | **2,313 (100%)** |
| Stored date = Tally date | 0 |

Examples (first 20 checked; all follow this pattern):

| Voucher | Type | Tally | Stored |
|---|---|---|---|
| MSP/26-27/00001 | Purchase | 2026-04-01 | 2026-03-31 |
| WAGH/096/25-26 | Purchase | 2026-04-01 | 2026-03-31 |
| GST/01/26-27 | Purchase | 2026-04-01 | 2026-03-31 |
| JV2526/287744 | Journal | 2026-04-02 | 2026-04-01 |
| PAN/01/2026-27 | Purchase | 2026-04-02 | 2026-04-01 |
| WAGH/097/26-27 | Purchase | 2026-04-03 | 2026-04-02 |

**Cause.** All three parsers (`public/purchase-parser-domestic|packaging|import.html`) save the date as `r[0].toISOString().slice(0,10)`. The parser builds the date at local midnight. In IST (+05:30) local midnight is 18:30 UTC the previous day, so `toISOString()` returns the day before. The Excel download is right because it uses the local date parts.

**Proposed fix (not applied):** `docs/product-cost/phase0-parser-date-fix.patch`. It adds `ymd(d)`, which formats the local date as a plain `YYYY-MM-DD`, and uses it in place of `toISOString()` at the 4 save points (domestic 1, packaging 1, import 2). `git apply --check` passes.

**Test of the fix**, run with the parser's own SheetJS read + `snapDate` on the real Tally file:

| Machine time zone | Current code matches Tally | Proposed fix matches Tally |
|---|---|---|
| IST (this PC) | 0 / 2,313 | **2,313 / 2,313** |
| UTC | 2,313 / 2,313 | 2,313 / 2,313 |

After the fix ships, existing rows stay one day early until they are re-uploaded. The COGS calc handles both cases via `PARSER_DATE_FIX_AT` (decision 1).

## What was built
New files:

| File | What |
|---|---|
| `src/config/cogsBands.js` | Direct-expense bands (8/8/8/7/6/3/1.5%), edge → lower band; shared by API and UI |
| `api/_productCostCalc.js` | The calculation: pure functions, no I/O |
| `api/product-cost.js` | Read-only endpoint, details below |
| `src/pnl/ProductCostPage.jsx` | The page: laptop sections 1–6 and 8–11, phone card list |
| `src/pnl/ProductCostDetail.jsx` | Build-up waterfall + row drill-down: (a) purchase lines, (b) BOM lines with cost source, (c) 6-month trend |
| `src/pnl/productCostViews.js` | Filtering, KPIs, composition, movement, margin, new-vs-current, packaging-by-sub-category |
| `src/pnl/PnlSubPageSwitch.jsx` | "Channel-wise P&L / Product Cost Analysis" switch |
| `src/pnl/productCost.test.js` | 13 tests of every Phase 1 rule |
| `docs/product-cost/phase0-parser-date-fix.patch` | The proposed uploader fix (not applied) |
| `docs/PRODUCT_COST_REPORT.md` | This report |

`api/product-cost.js` in more detail:
- **Access:** admin, or the `pnl:product-cost` key, checked server-side. No writes, no new table.
- **Cache:** 10 minutes.
- **Body:** `{ startMonth, endMonth, source }`. `source: import | inhouse` answers "not available yet"; `{ action: 'detail', sku, month }` returns one SKU's drill-down.
- **Runs only when the page is opened:** never on P&L load or preload.

**Existing files changed (only the three allowed):**

| File | Change | Why |
|---|---|---|
| `src/App.jsx` (+17 / −4) | Imports `ProductCostPage`. Adds `canProductCost` (admin or key). `/pnl/product-cost` renders the new page; a non-admin opening that URL gets their normal P&L. Passes `canProductCost` / `onProductCost` to `PnLPage` and `Topnav`. On the phone header: back to P&L on the new page, and a "Product Cost Analysis" item in the P&L ⋯ menu (only for those who can open it). | Route + entry points |
| `src/pnl/PnLPage.jsx` (+4 / −1) | Two optional props. On laptop, the sub-page switch is shown above the channel tabs **only when `canProductCost`**. | Sub-page switch |
| `src/permissionTree.js` (+3) | New leaf `pnl:product-cost` under P&L | Permission key |
| `src/App.jsx` (fix 2, +1 / −1) | The laptop top bar's date picker condition also skips `/pnl/product-cost` | The header picker did nothing on this page |

`api/cogs-monthly.js`, every P&L calculation, the uploaders, `product_cogs_monthly` and the database are untouched.

### Rules as implemented
1. Only `voucher_type = 'Purchase'` lines with qty > 0. Debit Note (461 lines), Credit Note (20) and Journal (6) are ignored; so are qty 0 / blank.
2. **Product rate** per master SKU per month = Σ value excl. GST ÷ Σ qty, all mapped Tally names and vendors combined, on the corrected date.
   - A month with no purchase carries the last rate ("Carried from <month>").
   - Before the first purchase there is no cost.
3. **Packaging rate** per packaging SKU per month: the same from `purchase_ledger_packaging`, carried forward. If it has never been bought, the `packaging_sku_master.cost_per_unit` is used ("master fallback"). If neither exists, it is missing. **The BOM cost override is ignored.**
4. **Product packaging** = Σ BOM `qty_per_unit` × packaging rate. A SKU with no BOM gets ₹0, flagged "No BOM".
5. **Band** is picked on product + packaging. **COGS = (product + packaging) × (1 + band %)**.
6. **Basis** is shown on every row: Ledger <month> · Carried from <month> · Packaging: ledger / carried / master fallback / cost missing · No BOM.

## Checks

| Check | Result |
|---|---|
| `npm run build` | passes |
| `npm test` | **125 / 125** (11 files, incl. 13 new) |
| `npm run lint` | no new errors. New files: 0. Changed files have the same count as main: `App.jsx` 352 = 352, `PnLPage.jsx` 7 = 7, `permissionTree.js` 0 = 0 (all already on main) |
| Page (Playwright, temp admin + temp member, both deleted) | **33 / 33**: switch → `/pnl/product-cost`; all sections present; Import / In-house say "not available yet"; row → drill-down (purchase lines, BOM, trend); Gaps opens; phone 375 in Chromium + WebKit (card list, no sideways scroll, tap → detail sheet); no page errors; **member: no switch, `/pnl/product-cost` shows their normal P&L, API → 403** |
| Existing URLs | `/pnl/all`, `/pnl/shopify`, `/pnl/amazon` open exactly as before; mobile P&L unchanged (the ⋯ gets one extra item for admins only) |

### P&L before vs after (to the rupee)
- **Builds compared:** main (`5f1ee625`, built unchanged) vs this branch.
- **Setup:** same admin, same API, same date range.
- **Method:** every ₹ and % figure on the page is read in order and compared one by one.

| Page | Range | Figures compared | Identical |
|---|---|---|---|
| P&L Overall | 1–2 Dec 2026 (default) | 998 | ✅ all |
| P&L D2C | 1–2 Dec 2026 | 1,980 | ✅ all |
| P&L Amazon | 1–2 Dec 2026 | 1,183 | ✅ all |
| P&L Overall | 1–30 Nov 2026 | 1,004 | ✅ all |
| P&L D2C | 1–30 Nov 2026 | 2,662 | ✅ all |
| P&L Amazon | 1–30 Nov 2026 | 2,198 | ✅ all |

November headline figures, the same on main and branch:

| | Gross revenue | Net revenue | COGS | CM1 | CM2 |
|---|---|---|---|---|---|
| Overall | ₹60.62 Cr | ₹44.20 Cr | Not available (in progress) | Not available | Not available |
| D2C | ₹32.33 Cr | ₹23.03 Cr | ₹10.84 Cr | ₹7.79 Cr | ₹45.33 L |
| Amazon | ₹16.26 Cr | ₹11.65 Cr | ₹5.49 Cr | ₹2.76 Cr | ₹1.47 Cr |

## 15-SKU check
- **Months:** July/August 2026, when `product_cogs_monthly` has real values (it only has them for Jun–Sep; Apr/May are copied back from June).
- **October file:** `COGS_Product_Cost_Verification_2026-10-16.xlsx` holds product cost only (no packaging, no direct expense), so it is compared with the **product rate**. The current P&L COGS is compared with **COGS**.
- **Bands:** no domestic product costs above ₹10,000 (the dearest is the Ergoluxe Studio Chair at ₹9,400). So the ₹10K–25K and > ₹25K bands only apply to imports, in Phase 2.

| # | Why picked | SKU | Month | Basis | Product rate | Packaging | Band | COGS | Oct product cost | Δ vs Oct | Current P&L COGS | Δ vs current |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | band ₹0–500 | FR-OPC-M1 | 2026-07 | ledger | ₹104 | ₹0 (no BOM) | 8% | ₹112.32 | ₹104 | 0.0% | ₹154.08 | −27.1% |
| 2 | band ₹500–1,000 | FR-ORSP-L1 | 2026-07 | ledger | ₹524.73 | ₹0 (no BOM) | 8% | ₹566.71 | ₹524.73 | 0.0% | ₹672.18 | −15.7% |
| 3 | band ₹1,000–2,000 | FR-ULMT-72X36-WC1 | 2026-07 | ledger | ₹1,404 | ₹0 (no BOM) | 8% | ₹1,516.32 | ₹1,404 | 0.0% | ₹1,799.41 | −15.7% |
| 4 | band ₹2,000–5,000 | FR-ULMT78X72X2 | 2026-07 | ledger | ₹3,978 | ₹0 (no BOM) | 7% | ₹4,256.46 | ₹3,978 | 0.0% | ₹2,518.89 | +69.0% |
| 5 | band ₹5,000–10,000 | FR-3DPPC-T1 | 2026-07 | ledger | ₹6,680 | ₹0 (no BOM) | 6% | ₹7,080.80 | ₹6,680 | 0.0% | ₹7,726.66 | −8.4% |
| 6 | carried forward | FR-ULMT-78X72-WC1 | 2026-07 | carried from 2026-06 | ₹3,042 | ₹0 (no BOM) | 7% | ₹3,254.94 | ₹1,950 | +56.0% | ₹3,179.06 | +2.4% |
| 7 | packaging: master fallback | FR-UCNP-P-BL1 | 2026-08 | ledger | ₹243.22 | ₹37.13 (master) | 8% | ₹302.78 | ₹243.22 | 0.0% | ₹296.20 | +2.2% |
| 8 | packaging: master fallback | FR-UCNP-P-BE1 | 2026-08 | ledger | ₹243.61 | ₹37.13 (master) | 8% | ₹303.20 | ₹243.61 | 0.0% | ₹296.20 | +2.4% |
| 9 | packaging from ledger (BOM) | FR-UCNP-GB1 | 2026-07 | carried from 2026-04 | ₹47 | ₹35.63 (ledger, carried) | 8% | ₹89.24 | — | — | ₹233.61 | −61.8% |
| 10 | no BOM, top seller | FR-OPPC-L1 | 2026-07 | ledger | ₹126.50 | ₹0 (no BOM) | 8% | ₹136.62 | ₹126.51 | −0.0% | ₹170.96 | −20.1% |
| 11 | no BOM, top seller | FR-UCWSC-B1 | 2026-07 | ledger | ₹266.93 | ₹0 (no BOM) | 8% | ₹288.29 | ₹266.64 | +0.1% | ₹356.93 | −19.2% |
| 12 | no BOM, top seller | FR-OPC-L1 | 2026-07 | ledger | ₹110.94 | ₹0 (no BOM) | 8% | ₹119.81 | ₹110.95 | −0.0% | ₹160.95 | −25.6% |
| 13 | no BOM, top seller | FR-UCBU-B1 | 2026-07 | ledger | ₹324.44 | ₹0 (no BOM) | 8% | ₹350.40 | ₹324.44 | 0.0% | ₹393.70 | −11.0% |
| 14 | no BOM, top seller | FR-OPPC-M1 | 2026-07 | ledger | ₹117.70 | ₹0 (no BOM) | 8% | ₹127.12 | ₹117.70 | 0.0% | ₹160.81 | −21.0% |
| 15 | no BOM, top seller | FR-TNP-CB1 | 2026-07 | ledger | ₹215.60 | ₹0 (no BOM) | 8% | ₹232.85 | ₹220.26 | −2.1% | ₹447.54 | −48.0% |

**Every difference over 5%, explained**
- **vs your October file (product rate):** the only one is **#6 FR-ULMT-78X72-WC1 (+56%)**, caused by the date shift.
  - Its only "July" purchase is stored as 31 Jul, which is really **1 Aug** in Tally.
  - October used the stored date, so it counted that purchase (₹1,950) in July.
  - With the corrected date, July has no purchase and carries June's ₹3,042. Without the correction the rate is ₹1,950, exactly October's.
  - **Please also check this SKU's mapping.** FR-ULMT-78X72-WC1 is fed by both "Frido Ultimate Mattress Topper - 78X72 **without cover**" (June, ₹3,042/unit) and "Ultimate Mattress Topper **Cover Only** - 78 X 72" (stored 31 Jul, ₹1,950/unit). These look like two different items mapped to one SKU in the mapping sheet.
  - All other SKUs match October within 0–2.1%.
- **vs the current P&L COGS (`product_cogs_monthly`)**
  - This ledger comes from the finance sheet `SKU_COGS_Monthly.xlsx`: one COGS number per SKU for Jun–Sep, with no breakdown. So its method can't be read from the repo. None of these SKUs is imported, so import cost doesn't explain the gaps.
  - **#1, #12, #14, #10 (posture correctors, −20% to −27%; current = 1.37–1.48× the product rate) and #15 (Travel Neck Pillow, −48%; current = 2.08×)**
    - Most likely the current ledger includes packaging the new calc doesn't have yet. These SKUs have no BOM.
    - Their packaging purchases are large: "Travel Neck Hard Case Pouch" ₹1.1 Cr, "Frido Orthotics PRO Posture Corrector Packaging" ₹44 L.
    - Once their BOMs are entered, the gap should mostly close.
  - **#2, #3, #11, #13 (−11% to −20%; 1.21–1.34×):** same pattern. No BOM yet; packaging and other costs are probably in the current figure.
  - **#5 FR-3DPPC-T1 (−8.4%; 1.16×):** a chair with no BOM. Smaller gap, probably packaging.
  - **#4 FR-ULMT78X72X2 (+69%):** goes the other way. New ₹4,256 (July purchase at ₹3,978 + 7%) vs current ₹2,519. The current ledger itself moves to ₹3,987 in August, so its July figure looks out of date.
  - **#9 FR-UCNP-GB1 (−62%; 4.97×):** the product rate is ₹47, from a single April purchase. **Please check this mapping**: the ₹47 Tally line may be a part (e.g. a cover), not the finished pillow. Its packaging (₹35.63) comes from the BOM and the packaging ledger as designed.
  - **#6, #7, #8:** within 5% of the current ledger.

## Gaps today (Apr–Sep 2026)

| Gap | Count |
|---|---|
| Unmapped Tally names, domestic (left out of COGS; mostly covers) | 142 names, about ₹3.3 Cr over Apr–Sep (5–10% of each month's purchase spend) |
| Unmapped Tally names, packaging | 89 |
| SKUs sold in the last 60 days with no domestic cost (imported, in-house, or never bought) | 1,054 |
| Sold product SKUs with no packaging BOM | 2,330 (BOM exists for 26 codes) |
| Packaging SKUs bought but not in the packaging master | 49 |
| Packaging SKUs with no ledger and no master cost | 68 (mostly stickers, cards, foam) |
| Names mapped to two SKUs | 2 |

Each list downloads to Excel from the page (Gaps, collapsed, admins only).

## Notes
- **Response and timing:** the endpoint returns about 3.3 MB of JSON (Vercel compresses it; the cap is 4.5 MB). The first call takes about 12–15 s (BigQuery mapping + item master + 60-day sales); cached calls take about 0.4 s.
- **Unnecessary P&L request:** `/pnl/product-cost` still triggers the P&L data load the app does for any `/pnl` URL. It isn't used on this page; skipping it would mean a bigger change to `App.jsx`'s data loading, so I left it.
- **Live users:** local test sessions sent presence heartbeats to production through the proxy. The temp users were deleted afterwards, so their presence rows went with them.

## Fixes before Phase 2 (2 Dec 2026)

| # | Fix | Where |
|---|---|---|
| 0 | **The page didn't scroll.** Each page supplies its own scroll container (`.page-scroll` inside a full-height flex column); Channel-wise P&L has one, Product Cost had none, so the content was clipped and only the SKU table's inner box scrolled. It now wraps itself like Channel-wise P&L. The shared layout is unchanged. | `ProductCostPage.jsx` only |
| 1 | **Partial months.** A month whose data stops before month-end is marked "partial (to 15 Sep)" on the tiles, the chart, the month pickers and the table. Its tiles show no ▲/▼ ("Not compared: partial month"); the Δ% column shows "—"; Cost movement says "Not compared". Months after the data are marked "no purchase data". The page opens on the **latest complete month** (Aug 2026). | `_productCostCalc.js` (`coverage`, `latestCompleteMonth`), `product-cost.js` (default end month), page |
| 2 | **Header date picker** is hidden on Product Cost Analysis; the page has its own From / To months. It stays on Channel-wise P&L. | `App.jsx` (one condition in the laptop top bar) |
| 3 | **Open gaps tile** shows the count by type: Unmapped names 231 · Sold, no cost 1,054 · No BOM 2,330 · Packaging, no cost 68 · Two SKUs 2. | page |
| 4 | **Packaging coverage.** Under COGS composition: "Packaging BOM covers 15 of 2,345 SKUs sold (last 60 days)". In Gaps, no-BOM SKUs are grouped by sub-category and ranked by last-60-day revenue, so the top sub-categories come first. The download has one row per SKU with the sub-category's rank. | `_productCostCalc.js` (`bomSold`), page |

The label says "to 15 Sep", not "to 14 Sep". The stored last date is 14 Sep, but that is the one-day-early value; Tally's export runs to 15 Sep.

**Checks after the fixes**
- `npm run build` passes; `npm test` 130 / 130.
  - New: `src/pnl/ProductCostPage.test.js` renders the page in jsdom. It checks that the page sits in its own full-height `.page-scroll` with every section down to Gaps inside it (Gaps is the last section), plus the gaps split, BOM coverage, no-BOM grouping, and partial labels with no ▲/▼.
  - Also 2 new tests for coverage / `bomSold` in `productCost.test.js`.
- No new lint errors (`App.jsx` 352 = main).
- **Browser checks (Playwright, temp admin, deleted after): 36 / 36.**
  - **Laptop 1366, Chromium + WebKit:** Gaps is reached by mouse wheel, by trackpad-size wheel steps (including over the SKU table), by PageDown and by End; Tab + Enter opens Gaps. It opens on Aug 26; the header date picker is hidden here. Picking Sep shows "partial (to 15 Sep)" with no ▲/▼, the chart labels it "(partial)", the BOM coverage line shows, and the gaps tile shows the split.
  - **Channel-wise P&L (D2C)** still scrolls to the bottom by wheel on main and on the branch. On the branch the page is 49 px taller for admins because of the sub-page switch. Its date picker is still there.
  - **Phone 375, Chromium + WebKit:** the container scrolls to the Gaps summary, and it is set up for touch exactly like Channel-wise P&L (`overflow-y: auto`, `touch-action: auto`, no ancestor blocking touch). Headless Chromium's synthetic swipe doesn't move any `.page-scroll`, not even Channel-wise P&L's, so a literal swipe can't be automated here.
- P&L before vs after re-run for Nov 2026: Overall 1,004, D2C 2,662, Amazon 2,198 figures, all identical on main and branch.

## Fresh domestic ledger + stockist buy-backs (2 Dec 2026)
- **Fresh upload.** `purchase_ledger_domestic` was cleared, with a backup in the main folder (`purchase_ledger_domestic_BACKUP_before_clear_2026-12-02.json`, 11,246 rows). It was then re-uploaded from `Purchase ledger -ap-nov26.xls`, covering 1 Apr – 30 Nov 2026: 17,670 lines, 3,729 vouchers, ₹83.70 Cr.
  - Checked voucher by voucher against the file, every Purchase voucher matches. The exceptions are 2 with a ₹200–261 round-off difference.
  - The parser left out 2 Journal vouchers of 30 Nov with no product lines (₹28.13 L).
  - Dates are again stored one day early; the calculation corrects them.
- **Stockist buy-backs are left out of product cost** (approved).
  - **Why:** a full review of all 86 vendors found exactly 2 whose rates run about 1.9× other vendors' for the same SKU: M/s Shriram Agencies_Stockist and Amit Agencies- Superstockist. They are also the only vendors with Frido's own FRP… voucher numbers. Their bills are stock bought back at near-selling prices, and with only 1–16 units in a month they set the whole month's rate (e.g. Travel Neck Pillow ₹800 vs factory ₹275).
  - **Rule:** checked on every calculation, so new uploads are covered. A Purchase voucher is excluded when the vendor name contains "stockist" (so "Superstockist" too) **or** the voucher number starts with "FRP".
  - **Today it excludes:** 3 vouchers, 45 lines, ₹3.16 L (FRP2526/015969, FRP2526/014769, FRP2526/014765).
  - **Where it shows:** they are listed in Gaps ("Stockist buy-backs (excluded…)"), shown as a separate bar in Source mix, and the ledger itself is unchanged.
  - **Effect:** affected SKUs use factory purchases only. E.g. Travel Neck Pillow Nov COGS ₹297 (was ₹864), Cuddle Pillow ₹990 (was ₹1,729), Wedge Plus ₹524 (was ₹1,268).
  - **Limit:** a stockist with neither "stockist" in its name nor FRP numbering would not be excluded. It would still appear in the unusual-rate list below.
- **New Gaps list: purchase lines at an unusual rate.** These are lines priced over 2× or under half the median rate of all the SKU's lines (SKUs with 3+ lines). They are **not excluded**, so real price changes stay in. Today 9 lines:
  - **A likely typing error:** Butterfly Pillow Cover at ₹550 vs ₹175 (voucher 3004, 11 Nov), which is why FR-CBP-G1-COVER still shows ₹594.
  - **Likely mapping issues:** Adjustable Wedge Max covers ₹480 (Silver Panacea) vs ₹120 (Restin); "Bare Foam - Travel Neck Pillow" ₹110 mapped to the finished pillow; "Mattress Topper Cover Only" mapped to a topper SKU; a "Lumbo Sacral Belt Without Case" line.
- `api/product-cost.js` retries a Supabase read once when Supabase briefly answers "Could not query the database for the schema cache".
- `npm test` 133 / 133 (+3 tests: buy-backs excluded and carried forward, excluded spend counted separately, outlier flag).

## Run the preview
From `C:/wt-product-cost`: `bash _pc_tools/start.sh`. It starts the API on port 3201 (`/api/product-cost` from this branch, every other `/api` proxied to production) and the app on **http://127.0.0.1:5201**. Credentials are read from the main project folder as environment variables and not copied. The local tools in `_pc_tools/` are not committed.

Open **P&L → Product Cost Analysis** (laptop), or go straight to http://127.0.0.1:5201/pnl/product-cost. On a phone-sized window use P&L ⋯ → Product Cost Analysis.


---

# Phase 2: Import (3 Dec 2026)

Commits on `feat/product-cost-analysis`: `c6feedaf` (calculation + API + tests), `fabc90a7` (4 sub-tabs, Import tab, Overall), plus the report / phone fix commit. Local only, not pushed.

## Decisions taken without Suraj
Each time I picked the option that changes no existing file, number or data.
1. **"Charges pending" = a shipment with no duty linked** (your rule, applied literally). That makes every wheelchair shipment with zero duty "pending" (12 shipments, mostly J&J / Free Way / Foshan Dahao wheelchairs). Their COGS shows as provisional. Once you confirm they're duty-exempt, a list of exempt SKUs can mark them final.
2. **Flag (>60%) is measured against the goods of the products the voucher covers** on the linked shipment(s), not the whole invoice. This is stricter, and it's the measure used in the review Excel. 6 links flagged.
3. **Reconciliation and linking quality cover every uploaded row, all months**, so the page total equals the uploaded total. Shipments, KPIs and charts follow the picked month range.
4. **Overall default end month** = the earlier of the two sources' latest complete month. Import data stops at 1 Nov (a single invoice), so Overall and Import open on **Oct 2026**. Domestic still opens on Nov 2026.
5. **Overall blend when a month has no purchase from either source:** the last blended month is carried forward. A month with only one source uses that source's numbers.
6. **Response size (Vercel's 4.5 MB limit):** Overall rows leave out empty fields and the previous-month fields that the page can rebuild from the row before (`hydratePrev`, unit-tested). Overall Apr–Nov is 4.1 MB, Import 0.6 MB. Domestic was not touched (4.4 MB, already close to the limit).
7. **No test users and no Supabase writes.** For the browser checks I ran the app locally with a stand-in Supabase client (`_pc_tools/mock-supabase.js`, not committed): a fake local admin session, writes ignored, reads replayed in a `BEGIN READ ONLY` Postgres transaction. Access rules are checked with unit tests on `checkAccess` instead.
8. **Shared UI pieces** moved out of `ProductCostPage.jsx` into `productCostUi.jsx` / `productCostFmt.js`, so the Import tab can reuse them (needed for fast-refresh lint). The Domestic layout and numbers are unchanged.
9. **Recliner parts and other unmapped import names** are left out of COGS and listed in Gaps (as you asked). Zero-duty SKUs are kept as they are and listed in Gaps.

## Main findings
1. **"Journals excluded" removes all freight and CHA from August on.** Freight / CHA by voucher type (₹ lakh, by corrected date):

   | Month | Freight: Purchase | Freight: Journal | CHA: Purchase | CHA: Journal |
   |---|---|---|---|---|
   | Apr | 12.6 | – | 3.0 | – |
   | May | 55.7 | – | 7.9 | – |
   | Jun | 59.1 | – | 10.5 | – |
   | Jul | 10.8 | 73.4 | 0.8 | 15.2 |
   | Aug | – | 37.7 | – | 47.5 |
   | Sep | – | 17.0 | – | 9.5 |
   | Oct | – | 39.4 | – | 35.6 |
   | Nov | – | – | – | 1.3 |

   - From July, Tally books forwarder bills (Alpha KKC, Pentagon, Express Cargo…) as Journals, not Purchases.
   - None of the 1,140 Journal lines has a Purchase twin.
   - With the current setting, landed cost from Aug 2026 is goods + duty only. Freight + CHA show 0.0% in Oct.
   - **Recommend switching `IMPORT_INCLUDE_JOURNALS` to `true`** (one line in `src/config/importCost.js`). The page and the tests already handle both settings.
2. **Import ledger reconciles to the paisa.** Linked (L1 + L2 + L3) + unallocated = uploaded on every ledger. The browser check read the page's table and compared it with `SUM(gross_total_rs)` from Supabase: all 7 ledgers match.
   - Unallocated: ₹13.92 L, all early-April charges whose shipments are before 1 Apr, plus ₹0.33 L for a product not on the linked shipment.
   - Uploading the March import export links the ₹13.92 L automatically (L3). Nothing needs changing in code.
3. **The October manual numbers double-counted duty** on several SKUs (details below). The new landed cost is lower for those SKUs, and the difference is explained.
4. **Only 1 SKU was bought both domestic and import** in Apr–Oct (FR-OKCS-GRY-M1: domestic ₹87.74 vs import landed ₹227.02). So Overall ≈ Domestic + Import side by side.
   - Unit check: 9,860 domestic-only and 948 import-only Overall rows equal their own tab's COGS exactly.
5. **Unmapped import names:** 83 names, ₹3.35 Cr goods. Recliner parts, samples, the 3D foot scanner, KS-12SE, the Portable Standing Desk Pro, wheelchair spare parts. All listed in Gaps.
6. **6 flagged links (kept, please check):**

   | Voucher | Charge ÷ goods |
   |---|---|
   | AI/MU/1090 CHA | 336% |
   | AI/MU/1090 Freight | 270% |
   | EFL-BOM-00159124 Freight | 119% |
   | AI/MU/1064 Freight | 74% |
   | 1118263821000251 Freight | 62% |
   | FRP2526/013298 Custom Duty | 61% |

## What was built
- **`src/config/importCost.js`** holds every setting in one place: `IMPORT_INCLUDE_JOURNALS = false`, the 7-day window, the 60% flag, the first month, ledger names.
- **`api/_importCostCalc.js`** (pure functions):
  - `prepareImport`: journals handled per the setting, then the same `buildResolver` (BigQuery `productid_sku_mapping`), `correctedDate` (+1 day, `PARSER_DATE_FIX_AT`) and item master as domestic.
  - `linkCharges`: L1 / L2 / L3, one duty bill per product per shipment, CHA / Freight may stack, never beyond 7 days, qty split, flags.
  - `computeImport`: monthly SKU landed rate by goods date, carried forward. Packaging BOM + packaging rate (shared `packagingContext`). `cogsOf`: band picked on goods + packaging and applied to goods + packaging only.
  - `computeOverall` (blend), `detailImport`, `detailOverall`.
- **`api/_productCostCalc.js`**: the packaging code moved into `packagingContext`, and `cogsOf` was added. **Domestic output is byte-identical before and after**: 4,520,631-character JSON compared, Apr–Nov.
- **`api/product-cost.js`**:
  - `source` = `domestic | import | overall | inhouse`. Each source loads only its own ledger; the Overall tab needs both.
  - The drill-down (`action: 'detail'`) is loaded on demand.
  - `checkAccess` takes an injectable client for unit tests. Same access rules as Phase 1.
- **Page:** `/pnl/product-cost/overall | domestic | import | inhouse`. `/pnl/product-cost` (or an unknown sub-tab) opens Overall.
  - The sub-tab switch replaces the old source chips.
  - App.jsx changes are routing only: `parseUrl` passes `sub2` for product-cost, `goTo` builds the URL, and the `sub` / `onSub` props.
- **Import tab (`ProductCostImport.jsx`)**, sections in order:
  - Journal banner (₹ freight and CHA excluded).
  - 7 KPI tiles.
  - Landed cost by month (stacked goods / duty / freight / CHA).
  - COGS build-up.
  - SKU cost table with every requested column, Excel download, and a drill-down. The drill-down shows each shipment with $ × rate, goods / duty / freight / CHA, status, and every linked voucher with rule, days apart, ₹ to this SKU and flag. Then BOM and the 6-month trend.
  - Shipments (status complete / charges pending / flagged).
  - Duty and charges by sub-category.
  - Exchange rate: rate per invoice, plus this month vs last month with ₹ impact.
  - Linking quality + reconciliation.
  - Gaps: unmapped names, unlinked charges with reason, flagged links, zero-duty SKUs, charges pending, partly linked vouchers, no BOM, names on two SKUs.
- **Overall tab:** the Domestic layout across both sources. It adds:
  - a Source column (Domestic / Import / Both), a "Landed extras" column and a provisional marker;
  - import bars in the source mix, and import duty + freight / CHA in the composition;
  - vendors from both sources;
  - "Same SKU bought domestic and import" with both rates and the gap;
  - the import gaps.
- **In-house tab:** "not available yet" placeholder, with no API call.

## Checks
| Check | Result |
|---|---|
| `npm test` | **161 / 161** pass. New tests cover L1, L2, the 7-day limit, one duty bill per product, CHA stacking, L3, early-April reason, flag, partly linked vouchers, journals on and off, landed / band / COGS, carry-forward, provisional, unmapped, reconciliation, Overall blend, `hydratePrev`, both-sources list, 6 access cases, and the 4 sub-tabs (each fetches only its own source; Import sections down to Gaps; journal banner; In-house makes no call). |
| `npm run build` | passes |
| Lint (changed files) | clean. `npm run lint` still reports the same errors in files I didn't touch (`api/bq.js`, `api/_auth.js`, `ScenarioHistory.jsx`, …), all already on main. |
| Domestic before vs after refactor | byte-identical |
| Import totals on page = uploaded | 7 / 7 ledgers to the paisa (browser vs SQL) |
| P&L Nov 2026, before (main `d10c324c`) vs after | **identical**: Overall 1,002, D2C 2,648, Amazon 2,184 ₹ / % figures |
| Laptop 1366: every sub-tab scrolls to Gaps | Overall, Domestic and Import pass (mouse wheel); In-house is one screen. Import drill-down works. No page errors. |
| Phone 375, Chromium + WebKit | 14 / 14: every sub-tab scrolls to Gaps (mouse wheel), /pnl/product-cost opens Overall, Import drill-down (bottom sheet) shows shipments + vouchers, no page errors. The first run failed on Overall / Domestic because the phone Gaps card had no `id`; fixed and re-run. |

The P&L comparison and screenshots ran on the local harness. Its only artefact is a red "API error 503" banner: the harness serves `/api/product-cost` only, so the app's other background calls fail locally. It's the same on both builds and doesn't appear with a real login.

### 10 imported SKUs vs the October manual numbers
October = `oct_cost.json` (output of `build_product_cost_v2_TMP.cjs`), which is landed product cost per SKU-month (no packaging or band).

| SKU | Month | Oct ₹ | New landed ₹ | Δ | With Journals | Δ | New COGS | P&L COGS now | Δ |
|---|---|---|---|---|---|---|---|---|---|
| FR-OHP-BK-L1 | Jul | 305.46 | 216.12 | −29.2% | 249.59 | −18.3% | 229.92 | 290.93 | −21.0% |
| FR-IMP-PEW | May | 26,061.96 | 26,061.96 | 0.0% | same | 0.0% | 26,440.65 | 30,900.83 (carried) | −14.4% |
| FR-OHP-BK-S1 | Jul | 282.47 | 215.58 | −23.7% | 237.51 | −15.9% | 229.33 | 290.93 | −21.2% |
| FR-IMP-CXEW | May | 59,796.11 | 59,796.11 | 0.0% | same | 0.0% | 60,658.04 | 61,024.03 (carried) | −0.6% |
| FR-IMP-EHP1 | Aug | 1,040.82 | 659.06 | −36.7% | 779.74 | −25.1% | 700.81 | 925.27 | −24.3% |
| FR-IMP-FEW | Aug | 18,363.69 | 17,884.80 | −2.6% | 18,363.69 | **0.0%** | 18,421.34 | 23,806.18 | −22.6% |
| FR-IMP-CFEW | Aug | 65,942.12 | 62,791.20 | −4.8% | 65,942.12 | **0.0%** | 63,733.07 | 69,049.43 | −7.7% |
| FR-OHP-GN-L1 | Jul | 287.87 | 215.56 | −25.1% | 245.13 | −14.8% | 229.31 | 290.93 | −21.2% |
| FR-IMP-TW | Jun | 5,722.50 | 4,969.03 | −13.2% | 4,969.03 | −13.2% | 5,294.28 | 5,948.94 | −11.0% |
| FR-IMP-HDRW | Aug | 28,171.70 | 27,313.20 | −3.0% | 28,171.70 | **0.0%** | 27,722.90 | 34,307.42 | −19.2% |

Every difference over 5%, explained:
- **Heel protectors (OHP-BK/GN) and EHP1: October double-counted duty.**
  - The October allocation (`cost_ledger_allocations_v2.json`) gave the Jul OHP-BK-L1 goods lines **two** Bills of Entry: one by exact date and a second by "nearest date". Custom Duty came to ₹69.52 / unit, which is 40% of goods.
  - The new rule allows one Custom Duty / SWS bill per product per shipment, giving ₹43.69 / unit (25.3% of goods, the normal rate).
  - EHP1 is the same: October duty ₹249.62 / unit (48% of goods) vs ₹137.29 now.
  - After that, the rest of the gap is the excluded Journal freight / CHA. The "With Journals" column shows its size.
- **Wheelchairs FEW, CFEW, HDRW:** the whole difference is the excluded Journal freight / CHA. With Journals included they match October exactly (0.0%).
- **FR-IMP-TW (−13.2%, with or without Journals):** October's "nearest date" step put ₹4.73 L of CHA (a Journal) on this June shipment. October had no 7-day limit and no one-bill rule. The new rules link that voucher elsewhere or not at all, so October's CHA here was ₹792 / unit vs ₹39 now.
- **COGS vs the P&L's current COGS** (`product_cogs_monthly`): the current ledger was built from the October numbers (double duty, Journals in, no packaging / band split). The differences follow the rows above.
  - PEW and CXEW are "carried_forward" rows in the current ledger, so they are not this month's purchase. PEW: −14.4%.

## For Suraj to decide
1. `IMPORT_INCLUDE_JOURNALS`: recommend `true` (finding 1).
2. Confirm the zero-duty wheelchair SKUs are duty-exempt (Gaps → Zero-duty SKUs). Then they can be marked final instead of "charges pending".
3. Recliner parts (≈ ₹2.5 Cr): add their cost into the finished recliner SKU, or leave them out (as now).
4. Upload the March 2026 import export (all 7 ledgers) to link the ₹13.92 L of early-April charges.
5. Check the 6 flagged links (mostly air freight).

## NavAI sync (CLAUDE.md rule)
Nothing in NavAI reads this page yet; the P&L and `product_cogs_monthly` are unchanged. If NavAI should answer product-cost questions later, it needs:
- `frido-data-connector/knowledge/ENDPOINT_MAP.md`: `/api/product-cost` with `source` + `action: 'detail'`;
- `PULSE_METRICS.md` / `PULSE_PLAYBOOK.md`: landed cost, L1 / L2 / L3, the journals setting, the blend;
- `repo-scope.json`: the new files;
- test questions in `docs/pulse_test_set.csv`.

That would need a canary redeploy of NavAI. No redeploy is needed for this change.

## Run the preview (Phase 2)
- **With your login:** `http://127.0.0.1:5201/pnl/product-cost` (API shim on 3201; the shim serves `/api/product-cost` from this branch with your token).
- **No login (local harness, read-only):** `http://127.0.0.1:5203/pnl/product-cost`. Ignore the red 503 banner; only Product Cost is served there.


## Phase 2 review round (3 Dec 2026)
Your 4 review points, on the same branch. Local commits only, not pushed. The Phase 2 sections above describe the state before this round. Where they differ, this section is current.

### Decisions taken without Suraj
1. **The summary carries the end month's rows only** (not the month before as well). The month before is fetched right after, for the KPI comparisons; its ▲/▼ appear a moment later. This keeps the biggest single response (Overall) at about 2.2 MB even at 24 months.
2. **Gaps lists load when Gaps is opened.** Until then, the tile and the section title show the counts, which the summary sends.
3. **Filter choices** (categories, sub-categories) come from the server for every SKU in the range, so a month that hasn't loaded yet doesn't shorten the lists.
4. **The vendor exclusion list is matched on the vendor name as in Tally,** ignoring case and extra spaces. It starts empty.
5. **"Charges pending" with exempt SKUs:** a shipment with no duty is final only when *every* mapped SKU on it is in `DUTY_EXEMPT_SKUS`. With the list empty, nothing changes today: 12 shipments are pending, as before.
6. **The "Journal ₹ left out" column** in the reconciliation table only shows when Journals are excluded.

### 1. Journals included
- `IMPORT_INCLUDE_JOURNALS = true` in `src/config/importCost.js`. The banner is gone; the Import tab shows "Includes forwarder Journals (CHA / Freight booked as Journal vouchers)" in small text. If the setting goes back to `false`, the banner with the ₹ left out returns.
- **Linking with Journals:**
  - Freight: ₹3.06 Cr uploaded = L1 ₹2.83 Cr + L2 ₹18.4 L + unallocated ₹3.9 L.
  - CHA: ₹1.31 Cr = L1 ₹1.25 Cr + L2 ₹4.8 L + unallocated ₹1.3 L.
  - All 7 ledgers reconcile to the paisa. The browser check compared the page's table with `SUM(gross_total_rs)`: 7 / 7.
  - Unallocated: ₹14.15 L (shipments before 1 Apr) + ₹0.41 L (product not on the linked shipment).
- **Landed ÷ goods by month:**

  | Apr | May | Jun | Jul | Aug | Sep | Oct |
  |---|---|---|---|---|---|---|
  | 1.397 | 1.286 | 1.246 | 1.417 | 1.302 | 1.221 | 1.317 |

  October freight + CHA is ₹75.0 L, 18.1% of goods. With Journals excluded it was 0%.
- **Flagged links: 15** (up from 6, as the Journal bills now link). Mostly air freight or small invoices:

  | Voucher | Charge ÷ goods |
  |---|---|
  | CHA AI/MU/1090 | 336% |
  | CHA JV2627/2247 | 301% |
  | Freight JV2627/3523 | 283% |
  | Freight AI/MU/1090 | 270% |
  | CHA JV2627/2240 | 145% |
  | Freight 1118263821003231 | 133% |
  | Freight EFL-BOM-00159124 | 119% |
  | Freight AI/MU/1117 | 76% |
  | Freight JV2627/3465 | 74% |
  | Freight AI/MU/1064 | 74% |
  | Freight JV2627/3462 | 71% |
  | CHA JV2627/3525 | 71% |
  | Freight 1118263821000251 | 62% |
  | Custom Duty FRP2526/013298 | 61% |
  | Freight JV2627/2440 | 61% |

**10-SKU check re-run (Journals included):**

| SKU | Month | Oct ₹ | New landed ₹ | Δ | Journals excluded | Δ | New COGS | P&L COGS now | Δ |
|---|---|---|---|---|---|---|---|---|---|
| FR-OHP-BK-L1 | Jul | 305.46 | 249.59 | −18.3% | 216.12 | −29.2% | 263.39 | 290.93 | −9.5% |
| FR-IMP-PEW | May | 26,061.96 | 26,061.96 | **0.0%** | 26,061.96 | 0.0% | 26,440.65 | 30,900.83 (carried) | −14.4% |
| FR-OHP-BK-S1 | Jul | 282.47 | 237.51 | −15.9% | 215.58 | −23.7% | 251.27 | 290.93 | −13.6% |
| FR-IMP-CXEW | May | 59,796.11 | 59,796.11 | **0.0%** | 59,796.11 | 0.0% | 60,658.04 | 61,024.03 (carried) | −0.6% |
| FR-IMP-EHP1 | Aug | 1,040.82 | 779.74 | −25.1% | 659.06 | −36.7% | 821.48 | 925.27 | −11.2% |
| FR-IMP-FEW | Aug | 18,363.69 | 18,363.69 | **0.0%** | 17,884.80 | −2.6% | 18,900.23 | 23,806.18 | −20.6% |
| FR-IMP-CFEW | Aug | 65,942.12 | 65,942.12 | **0.0%** | 62,791.20 | −4.8% | 66,883.99 | 69,049.43 | −3.1% |
| FR-OHP-GN-L1 | Jul | 287.87 | 245.13 | −14.8% | 215.56 | −25.1% | 258.88 | 290.93 | −11.0% |
| FR-IMP-TW | Jun | 5,722.50 | 4,969.03 | −13.2% | 4,969.03 | −13.2% | 5,294.28 | 5,948.94 | −11.0% |
| FR-IMP-HDRW | Aug | 28,171.70 | 28,171.70 | **0.0%** | 27,313.20 | −3.0% | 28,581.40 | 34,307.42 | −16.7% |

- **5 of 10 now match October exactly** (PEW, CXEW, FEW, CFEW, HDRW).
- **Every difference over 5%, explained:**
  - **Heel protectors (OHP-BK-L1, BK-S1, GN-L1): −15 to −18%.** October put two Bills of Entry on the July shipment (exact date + nearest date): Custom Duty ₹69.52 / unit (40% of goods) vs ₹43.69 / unit now (25.3%). The rest matches: goods ₹172.43, and freight + CHA now included.
  - **EHP1: −25.1%.** Same double Bill of Entry: October duty ₹249.62 / unit (48% of goods) vs ₹137.29 now.
  - **TW: −13.2%.** October's nearest-date step put ₹4.73 L of CHA (a Journal) on this June shipment with no 7-day limit (₹792 / unit vs ₹39 now). Under the 7-day rule and the duty / CHA rules, that voucher belongs elsewhere.
- **COGS vs `product_cogs_monthly`:**
  - The current ledger was built from the October numbers, so it carries the same double duty, plus no packaging / band split.
  - **PEW** (−14.4%) and **CXEW** (−0.6%): the current ledger has carried-forward rows there, not that month's purchase.
  - **FEW** (−20.6%) and **HDRW** (−16.7%): the current ledger is above the October landed cost itself (₹23,806 vs ₹18,364; ₹34,307 vs ₹28,172). So the current P&L COGS for these two isn't October landed + band; it comes from an older or different source. Worth a look before the P&L switches to the new COGS.

### 2. Stockist rule
- **The rule now:** a domestic purchase is left out when the vendor name contains "stockist", or when the vendor is in `EXCLUDED_VENDORS` in the new **`src/config/productCostVendors.js`** (editable, empty for now). The "voucher no starts with FRP" condition is gone.
- **Gaps on Domestic and Overall:**
  - a new list **"Excluded vendors: ₹ left out of product cost per vendor"**, with vouchers, lines, qty, ₹ and last purchase per vendor;
  - the voucher-level list stays below it.
- **Vouchers that change status: none.**
  - Only 3 domestic Purchase vouchers use FRP… numbering, and all 3 come from vendors whose name contains "stockist", so they're still excluded.
  - FRP2526/013298 is an import Custom Duty voucher. The stockist rule never applied to the import ledger, so it was always linked as duty. It's one of the flagged links: 61% of the goods it covers.
  - Domestic numbers are unchanged by this rule change.

### 3. Response size
**What changed:**
- The summary carries **the end month's SKU rows only**.
- Other months' rows come from `action: 'rows'`, one month per request, when picked in the SKU table or for the KPI comparison.
- **Excel "all months"** fetches the missing months one by one and builds the file in the browser.
- **Gaps lists** come from `action: 'gaps'` when Gaps is opened; the summary sends counts only.
- The **drill-down** stays on demand.
- The Overall rows' "previous month rebuilt on the page" trick is no longer needed and was removed.

**Size per response, Apr–Nov:**

| Tab | Summary (on open) | One month's rows | Gaps lists |
|---|---|---|---|
| Domestic | 1.15 MB (was 4.4 MB) | 0.61 MB avg, 0.89 MB max | 0.72 MB |
| Import | 0.19 MB (was 0.6 MB) | 0.07 MB avg, 0.10 MB max | 0.08 MB |
| Overall | 1.23 MB (was 4.1 MB) | 0.64 MB avg, 0.94 MB max | 0.74 MB |

**24-month estimate.** A month's rows hold every SKU ever bought, since rates carry forward. Domestic rows per month went 469 (Apr) → 1,236 (Jul) → 1,777 (Nov). Growth is slowing; the Aug–Nov average was about +120 a month. Extending that straight line to month 24 gives about 3,700 rows at about 0.51 KB each (row + SKU info), so about 1.9 MB of rows per month.

| Tab | Summary at 24 months | One month's rows | Gaps |
|---|---|---|---|
| Domestic | ≈ 2.1 MB | ≈ 1.9 MB | ≈ 1 MB (unmapped names grow slowly) |
| Overall | ≈ 2.2 MB | ≈ 2.0 MB | ≈ 1 MB |
| Import | ≈ 0.35 MB (shipments and invoices grow ≈ 8 KB a month) | ≈ 0.2 MB | ≈ 0.1 MB |

All of these stay under 4.5 MB. The estimate assumes the SKU count keeps growing as it did Aug–Nov. If it doubled, the largest response would still be about 4 MB, and the next step would be to stop sending carried-forward rows for SKUs not sold in the last 60 days.

### 4. Zero-duty SKUs: exempt column
- `DUTY_EXEMPT_SKUS` in `src/config/importCost.js` (empty for now).
- Gaps → Import → Zero-duty SKUs has an **"Exempt (confirmed)"** column (Yes / No), also in the Excel download.
- When every mapped SKU on a no-duty shipment is listed, the shipment is final rather than "charges pending". Its rows lose the Provisional marker, and it drops out of the pending list.
- Today: 22 zero-duty SKUs, 0 confirmed, 12 shipments pending.

### Checks (this round)
| Check | Result |
|---|---|
| `npm test` | **164 / 164**. New tests: Journals on by default and off when set; exempt shipment final + Gaps column; FRP voucher from a non-stockist vendor kept; ₹ per excluded vendor; summary carries one month of rows + gap counts and no lists. Updated: the Import tab shows "Includes forwarder Journals" and no "Journals excluded". |
| `npm run build` | passes |
| Lint (changed files) | clean |
| Browser (local harness, no login, read-only) | **34 / 34** |
| Laptop 1366 + phone 375 (Chromium, WebKit) | every sub-tab scrolls to Gaps; Import drill-down works; no page errors |
| On-demand loading (laptop, Domestic / Import / Overall) | Gaps lists load when opened; another month (Jun 26) loads when picked |
| Import page totals = uploaded, Journals included | 7 / 7 ledgers to the paisa |
| P&L before / after | not re-run. No P&L file, `App.jsx` or shared code changed this round; only Product Cost files did. The Phase 2 comparison (identical) stands. |

### NavAI sync (CLAUDE.md rule)
No change for NavAI: it doesn't read this page, and the P&L / `product_cogs_monthly` are unchanged. If product cost is added to NavAI later, its endpoint map needs the new actions (`rows`, `gaps`) and the vendor exclusion and Journals settings.


## Redesign (3 Dec 2026)
Prompt: `docs/PRODUCT_COST_REDESIGN_PROMPT.md`. Display and layout only; the only data change is the display-name fix (§8). Commits (local, not pushed):
- `7da0f371` flyout + Overall / Domestic / Import laptop
- `0113cf63` Import + Domestic check, drawer fix
- `60e3d760` mobile
- plus the report commit

Screenshots are in `docs/product-cost/screens/` (main folder). They were taken on the no-login local harness, so they all show a red "API error 503" banner: the harness serves only `/api/product-cost`. With a real login the banner doesn't appear and the page starts about 60 px higher.

### Decisions taken without Suraj
1. **Month range in the top bar** uses the existing `MonthRangePicker` (presets Latest / Last 3 / Last 6 / FY to date / All, plus custom). Any pick is treated as a range from its first to its last month. One range is shared by all four sub-tabs. With nothing picked, each tab ends on its own latest complete month: Domestic Nov 26, Import and Overall Oct 26.
2. **KPI sparklines** are the page's own KPI formulas computed month by month on the server, **without** the category / vendor filters. The headline values do follow the filters. That keeps the sparklines cheap (one series per tab).
3. **"Data health" ₹ at stake** = purchase ₹ not in COGS: unmapped domestic + packaging + import names, plus import charges not linked. Revenue-type gaps (sold with no cost, no BOM) have their own gap cards with "revenue 60d", and aren't added to this figure because they're a different kind of ₹.
4. **Cost colours:** spend, COGS and COGS % up = red, down = green. SKUs costed and value mapped up = green.
5. **Cost movement causes:** Rate / Vendor / Duty / Packaging / Band. The page can't tell **FX** apart, because the SKU rows don't carry the $ price or the rate. FX shows in the Import tab's exchange-rate card and in Needs attention instead.
6. **"Dom + Imp" tag** in Vendor opportunities: the Overall vendor list already includes import vendors (at landed rate), so a SKU bought both ways appears there with the tag. The separate one-row card is gone.
7. **Packaging card:** the two lists ("missing a BOM by revenue" and "top packaging items") are stacked, not side by side, so neither is cut off and the card fills the row next to Vendors.
8. **Column choices** (the SKU explorer's Columns menu) are remembered per browser (`localStorage`), per tab.
9. **Gap lists** open in the right drawer on laptop and in a full-screen list on phones. They load when the first card is clicked.
10. **Phone breakpoint < 1024 px** (as the prompt says), so tablets in portrait get the phone layout. The phone keeps the 4 source tabs in the green header, with the month pill and a filter icon. The quick-filter chips sit above the SKU list.
11. **Channel-wise P&L:** `src/pnl/PnLPage.jsx` is back to exactly main's version (the 49 px switch row and its props are gone). `PnlSubPageSwitch.jsx` is deleted.

### What moved where
| Before | Now |
|---|---|
| "Channel-wise P&L / Product Cost Analysis" switch on the page | **P&L flyout in the sidebar** (same as Logistics / Customer); P&L stays highlighted on `/pnl/product-cost/*`; phones keep the header ‹ P&L and ⋯ entry |
| From / To selects on the page | **Month-range picker in the top bar** (laptop); month pill in the green header (phone) |
| Native `<select>` filters + "cost basis" dropdown | App `Dropdown`s (Category, Sub-category, Vendor) + search + "Filtered: … ✕ Clear"; cost basis became the quick-filter chips |
| Long yellow preview banner | "Preview · not used in P&L ⓘ" pill next to the title (full text in the popover) |
| 6 tiles incl. a 7-line gap breakdown | **KPI strip**: 6 equal tiles with sparkline + delta; Data health = ₹ at stake, click → Gaps |
| Source mix + COGS composition (two cards) | **Where the money goes**: one card, toggle Spend by source / COGS composition by month |
| (none) | **Needs attention**: up to 6 auto-generated lines, each clicks into a chip, card or the drawer |
| SKU cost table, "Show more", inline drill-down | **SKU cost explorer**: chips, Columns chooser, 25 per page, sticky header, Excel (all months); row → **right drawer** |
| Standalone COGS build-up section | Drawer: one labelled stacked bar |
| Standalone Margin check section | COGS % of price column + "COGS > 50%" chip + margin line in the drawer |
| Cost movement (two tables) | One card with an Increases / Decreases toggle and a cause chip |
| Vendor analysis (4 lists) | **Vendor opportunities** (compact rows, expand for all vendors) + **Vendors** (top-10 bar + single-vendor risk) |
| Packaging (3 tables) | **Packaging**: BOM coverage headline (% of revenue), missing-BOM sub-categories, top packaging items |
| New vs current COGS (open) | Collapsed, one-line summary; open: diverging bars + biggest gaps with a "check mapping" tag over ±200% |
| Gaps: long inline lists | **Gap cards sorted by ₹** (count, ₹, where to fix) → list in the drawer (search, sort, pages, download) |
| Import: linking table section | A "Reconciled to Tally ✓ · L1 / L2 / L3 % · unallocated ₹" card in Gaps → drawer |
| Import: shipments, sub-category and exchange-rate sections | Row 4: **Shipments** (click → drawer with lines + linked vouchers) / **Duty & charges by sub-category** with the exchange-rate trend |

**Removed as duplicates:** the standalone COGS build-up, Margin check, the "Same SKU bought domestic and import" card, the Source mix "not available" chips (In-house is now in the chart tooltip), the Packaging % of COGS by sub-category table (BOM coverage is too low for it to mean anything yet), and the second copy of the gap counts in the tile.

**Shared, not duplicated:** Overall and Domestic are the same component. Import uses the same header, filters, KPI strip, Needs attention, SKU explorer, drawer and gap cards. The SKU detail is the same component in the laptop drawer and the phone sheet.

### Server additions (display only)
In `/api/product-cost`, none of which changes any number:
- `kpiSeries` (KPI formulas per month), `gapCards` (₹ and "where to fix" per gap type), `noBomBySub` (top 10);
- `bomSold.revenue` / `revenueWithBom`, `singleVendorTotal`;
- `action: 'shipment'` for the Import shipment drawer;
- `cleanNames` (§8 display fix).

### §8 Data fixes
**Fixed (display only):** names with "ï¿½" or "�" now show "–" (e.g. "ErgoLuxe Executive Chair – Tan"). Garbled UTF-8 dashes and apostrophes ("â€"", "â€™") show "–" / "'". The stored names are unchanged.

**Report only. These look like mapping or data errors:**

- **FR-CNCBCW-B1** (Car Neck + Car Back + Car Wedge, Black): COGS ₹2,999.57 = **134.5%** of the ₹2,229.87 selling price; current P&L ₹983.75 (+204.9%). It's fed by 2 Tally names:
  - "Frido Leather Car Comfort Bundle - Black" (Srilakshmi Exports, Phoenix Fashions; 200 units at ₹2,807.50)
  - "Frido Leather Car Comfort Bundle - Beige" (Phoenix Fashions; 100 at ₹2,795.00)

  The **Leather** bundle (and a Beige one) is mapped to the Black fabric 3-piece SKU, so the mapping is probably wrong.
- **FR-AWS-M-8-B1 / FR-AWS-M-9-B1** (Active Walking shoe, Men's, Black 42 / 43): COGS ₹1,261.44 vs current ₹121.64 (**+937%**). Each is fed by its own size name: "Frido Active Walking shoe - Men's - Black - 42" / "- 43" (Shufab, ₹1,168.00 each). Every Black size (40–46) buys at ₹1,168. **Blue, Olive and White** of the same sizes buy at **₹230**, and their current P&L COGS is ₹1,271.68 (−80.5%). The current P&L has 42 / 43 Black at ₹121.64, so it's out of line with both the Black and the other colours. Check Tally first: ₹1,168 for Black vs ₹230 for the other colours, from the same vendor, looks like a rate or qty entry error. Then check the current ledger.
- **FR-AWS-M-10-* / 11-***: Black ₹1,261.44 vs current ₹1,271.68 (−0.8%). Blue / Olive / White ₹248.40 vs current ₹1,271.68 (−80.5%). Same Tally pattern as above.
- **Five Toe Socks, Carbon Ash (FR-FTS-CA-SM1 / FR-FTS-CA-LXL1):** this one is import, not mapping. The Jun 26 shipment SX26050701 (Haining Shanxin Sock) has only **20 units** of each size, at goods ₹118.40 / unit. The charges linked to it come to **₹788.99 / unit**, so landed = ₹916.87 vs current P&L ₹155.51 (**+489.6%**). A whole consignment's CHA / freight landed on a 20-pair sample line. The May shipment (1,480 units) gives ₹174.96. Worth checking which vouchers belong to that small invoice. The Import tab drawer lists them.
- **FR-SRM-R1** (Smart Recliner Mattress): COGS ₹334.80 vs current ₹15,301.08 (**−97.8%**). Its only Tally name is "Frido Smart Recliner Mattress **Covers**" (Restin Designers, 622 at ₹296.33). Covers are mapped to the mattress SKU, so the mattress itself has no purchase. Same pattern as the recliner / seat-cover component question.

### Checks
| Check | Result |
|---|---|
| `npm test` | **164 / 164**. The page tests were rewritten for the new layout: 4 source tabs, default Overall, each tab fetches its own source, the month range is handed to the top bar, every section is present in order with Gaps last, the old sections are gone, gap cards → drawer, quick chips filter the table, row → drawer, Import sections + Journals note, In-house makes no call. |
| `npm run build` | passes |
| Lint (changed files) | clean. `npm run lint` still shows the errors already on main in files I didn't touch. |
| P&L Nov 2026, before (main `d10c324c`) vs after | **identical**: Overall 1,002, D2C 2,648, Amazon 2,184 figures |
| Channel-wise P&L look | **pixel-identical** to main at 1366×860 (PIL diff: none) on Overall, D2C, Amazon (`screens/pnl-nov-*.png`) |
| Equal card heights per row (1366 and 1920) | KPI 104 px × 6; money / attention 300 / 300; movement / vendor opportunities 633 / 633; vendors / packaging 563 / 563; Import shipments / sub-category 430 / 430 |
| First screen at 1366×768 | KPIs + Where the money goes + Needs attention fully visible, and the SKU explorer header starts at 647 px, inside the first screen even with the harness banner |
| Phone 375 | every tab renders the header tabs, trend card, Needs attention, chips, SKU list and gap cards; no page errors |
| Flyout | P&L hover shows Channel-wise P&L / Product Cost Analysis, active item highlighted (`screens/flyout-*.png`) |

The screenshots were reviewed against the prompt. Three things were fixed before committing:
- Row 2 overflowed its fixed height.
- KPI values wrapped, and one label was cut off.
- The drawer was wider than its panel, and the Packaging card was half empty with clipped text.


## Polish round (3 Dec 2026)
Commit `afad30ea` (local, not pushed). Display only; no number changed.

### Decisions taken without Suraj
1. **Needs attention** measures its rows and shows only the ones that fit the card completely, at most 5; the rest are under "+N more" (opens all items in the drawer). The row was raised from 300 to **330 px** so 5 typical lines fit at 1366 and 1920. The KPIs, chart and Needs attention still fit the first screen at 1366×768. The BOM line now names only the top sub-category, so it stays at two lines.
2. **Scope:** KPI tiles and Needs attention both use the **end month of the picked range**. Every attention line and every gap card says what it counts over: e.g. "Oct 26", "Apr 26 – Oct 26", "all uploaded months", "sold in the last 60 days", "picked months". The Cost movement and New vs current cards follow the SKU table's month and say which month.
3. **Import counts:**
   - The tile is now "Shipments with flagged links". It counts shipments, which is what it always counted; the sub-line gives the all-months link count (15).
   - Needs attention uses the same end-month numbers as the tiles: pending 5 = 5, flagged shipments 3 = 3.
   - The all-months lists (15 flagged links, 12 pending in the range) open from the line, and their drawer and card say "all uploaded months" / "picked months".
4. **Neutral deltas:** purchase spend, goods spend and SKUs costed show a grey delta. Coloured (red = worse): COGS / unit, COGS % of price, landed ÷ goods, duty %, freight + CHA %, value mapped (green = up). The phone uses the same rules.
5. **Source tabs:** the same full-width `.sales-tabs` bar as every other page (4 equal tabs, underline on the active one, 13 px). The page title and the "Preview · not used in P&L ⓘ" pill moved to the start of the filter row. The range text that sat at the end of the filter row is gone, because the range is in the top bar.
6. **Drawer tables** wrap instead of scrolling sideways:
   - Linked vouchers: 4 columns (ledger · voucher · date · flag / rule · days / to this SKU / voucher ₹).
   - Purchase lines: 4 (date · voucher / vendor · Tally name / qty × rate / value).
   - BOM: 4.
   - Reconciliation: 5 (L1 / L2 / L3 and voucher counts stacked).
   - Gap lists: text wraps, numbers stay on one line.

   Uploaded totals in the reconciliation drawer are shown to the paisa.
7. **Phone:** header title "Product Cost" (the "P&L" sub-label is gone, which is what cut it to "Product Cost P"). No Preview pill in the header. Short tile labels: Spend, COGS/unit Δ, COGS % price, SKUs, Mapped, Data health; Import: Goods, Landed ÷ goods, Duty %, Frt + CHA %, Pending, Flagged.

### Security draft (not applied): `docs/product-cost/ledger-rls.sql`
A read-only check of `pg_policies`, grants and functions found two openings.

1. **Anonymous reads:** policies "Anon can read purchase_ledger_domestic / _import / _packaging" (`USING (true)`) plus a table `SELECT` grant to `anon`. Anyone with the public anon key can read every purchase line.
2. **Anonymous writes (more serious):** `replace_voucher_lines_domestic / _import / _packaging` are `SECURITY DEFINER`, owned by `postgres` (so they bypass RLS), and executable by `anon` through `PUBLIC`. The anon key is embedded in `public/purchase-parser-*.html`, so anyone could delete and re-insert ledger lines without logging in.

**What the SQL does:**
- drops the three anon policies and revokes anon `SELECT`, keeping RLS on with the existing authenticated-only policies;
- revokes `EXECUTE` on the three RPCs from `PUBLIC` / `anon` and grants it to `authenticated`;
- includes read-only checks to run afterwards and an undo block.

**Why the pages keep working:**
- **Product Cost** reads with the caller's own login (`authenticated`), and the authenticated `SELECT` policy stays.
- **The uploaders** only call the three RPCs, from a same-origin iframe. Their Supabase client uses the same project URL as the dashboard, so it shares the stored session (`sb-dkvxaekxyqjjxcjoidqz-auth-token`) and runs as `authenticated`.
- **Nothing else reads these tables.** A grep of `api/`, `src/`, `scripts/`, `frido-data-connector/` and `public/` found no other reader, and `service_role` has no `SELECT` grant on them today.

**How this was checked:** by reading the code and the catalog. The SQL was **not** run, not even inside a rolled-back transaction (no writes to Supabase). After applying it, run the checks at the end of the file and upload one small export on each uploader tab.

### Checks (this round)
| Check | Result |
|---|---|
| `npm test` | **166 / 166**. New: full-width `.stab` tabs, neutral spend delta, scope labels on attention lines and gap cards; Needs attention shows 5 and "+2 more" opens all 7 in the drawer. |
| `npm run build` | passes |
| Lint | the product-cost files (api, `src/pnl/ProductCost*`, `pc*`, `use*`, tests, config) are clean. `src/App.jsx` has **352 errors / 27 warnings, the same counts as `origin/main`'s `App.jsx`**: none added by this branch. The go-live checklist earlier said "`App.jsx` clean". That was wrong (I misread an empty output line), and it is corrected below. |
| Layout checks (1366×768): `_pc_tools/p6check.mjs` | **23 / 23**. |
| Browser checks: `_pc_tools/p5browser.mjs` | **38 / 38**: laptop 1366 + phone 375 (Chromium, WebKit), every tab to Gaps, drawers, month on demand, Import reconciliation = `SUM(gross_total_rs)` to the paisa (7 / 7), flyout, no page errors. |
| P&L Nov 2026, `origin/main` `0f7dab04` vs branch | identical (Overall 1,002, D2C 2,647, Amazon 2,183 figures), screenshots pixel-identical. |
| Screenshots | re-taken: `docs/product-cost/screens/` (1366, 1920, 375; first screen and full page per tab; flyout; SKU drawers per tab; reconciliation drawer; P&L before / after). |

What `p6check.mjs` covered:
- 4 equal full-width tabs on every tab;
- Needs attention shows 5 rows, all inside the card, and "+N more" opens every item;
- spend / volume deltas are neutral;
- the SKU drawer and all 14 / 9 / 9 gap and reconciliation drawers fit their width (no table wider than the drawer, no hidden column);
- Import attention = tiles (pending 5 = 5, flagged 3 = 3);
- phone: the header reads "Product Cost" and isn't cut, short labels are used, and there's no Preview pill.

## UI rebuild to the approved mockup (3 Dec 2026)
Spec: `docs/PRODUCT_COST_UI_PROMPT.md`; mockup: `docs/product-cost/mockup/product-cost-mockup.dc.html`.

**Commits:** local only, not pushed.

| Commit | What |
|---|---|
| `dee7ef83` | Overall |
| `71a73e98` | Domestic fit |
| `86771f0f` | Import |
| `684448e5` | Phone tokens |

**Scope:** display and layout only. No calculation, data, API or P&L change.

**Checks: no live BigQuery.** The local API reads `_pc_tools/bq-fixture.json` and runs without a BigQuery key.

### What changed
- **Top bar** (`App.jsx`, product-cost only):
  - Breadcrumb "P&L / Product Cost Analysis".
  - The amber "Preview · not used in P&L" pill; its popover has the full note.
  - "Calculated <date, time>" and the month-range picker.
- **Second bar:**
  - Source tabs with their SKU count; the active tab is bold with a 3 px green underline.
  - Category / Sub-category / Vendor dropdowns and the search box.
  - **Download Excel** as the green button at the very end of the bar (it was in the SKU card).
  - It wraps on narrow screens.
- **KPI strip:** 6 tiles. Uppercase label; 26 px value in Plus Jakarta Sans with tabular figures; delta pill on the value line; grey caption; 7-month sparkline.
- **Row 2 (2fr + 1fr):**
  - "Where the money goes": Spend by source / Cost build-up, CSS stacked bars in green shades plus beige for "not in COGS", total above each bar.
  - Needs attention: up to 5 lines (headline, grey sub-line, value), "All N" opens the rest.
  - The two cards end level.
- **SKU cost explorer:**
  - Mockup columns, with flags under the SKU ("carried from May", "provisional", "check mapping").
  - Sticky header; the table scrolls inside its card (max 560 px); 50 rows per page; green filled chips.
  - The column chooser is kept.
- **Cost movement + Vendor savings:**
  - Two-line rows; each list scrolls inside its card (max 340 px, top 10), and "Show all" opens the drawer.
  - Vendor savings shows the ₹ total as its headline. Its drawer has a "Vendor spend" tab: the vendor list and single-vendor SKUs that used to be the Vendors card.
- **Data health:**
  - "₹X of purchases not in COGS" in the title.
  - Up to 8 cards sorted by ₹ (label, value + count, scope, "Fix in …" in green); the 8th is "N more", opening the rest in a drawer.
- **Import:**
  - Its own KPIs; landed cost by month (goods / duty / freight / CHA in green shades, plus beige for unmapped goods).
  - Shipments and Duty by sub-category as two equal scrolling cards, then Cost movement and Import vendors.
  - The reconciliation card is inside Data health.
- **Phone (< 1024 px):** same layout as before; page background, cards, titles, chips and Data health cards use the same tokens.
- **Removed from the first view:** the Vendors bar chart, the Packaging card, the New vs current card and Import's exchange-rate chart. Packaging gaps stay in Data health; vendor spend moved to the Vendor savings drawer.
- **Scrollbars:** every inner scroll area uses the global 3 px green scrollbar (`src/index.css`). No component sets its own.

### Decisions taken without Suraj
1. **Tab counts:** each tab shows its SKU count once it has been opened in the session. Each tab only loads its own source, so fetching the others just for a count would triple the load.
2. **KPI value size:** 26 px, scaled down to a minimum of 22 px below about 1490 px wide (`clamp(22px, 1.75vw, 26px)`), so the delta pill stays on the value line at 1366. A pill that still doesn't fit wraps under the value, and the tiles stay equal height.
3. **KPI columns:** from 1280 to 1439 px the 6 tiles are forced into one row (auto-fit gave 5 + 1); below 1280 they go 3 + 3, as the spec asks.
4. **Needs attention lines:** each headline is capped at 2 lines and each sub-line at 1, with the full text on hover. This keeps row 2 on the first screen at 1366×768 on every tab.
5. **"Cost build-up":** bars show shares (100% stacked), with no ₹ total above the bars, since a share has no total. The legend lists only the parts that are present.
6. **"Not in COGS" bar segment** = unmapped domestic + unmapped import + stockist buy-backs, as in the mockup legend.
7. **Import "Vendor savings":** the Import endpoint has no multi-vendor savings list, and computing one would be a calculation change. The slot shows **Import vendors by landed cost**, with a note pointing to the Overall tab for savings.
8. **Import SKU table:** "Landed / unit" replaces the Source column. Goods rate, duty and freight + CHA per unit are in the column chooser.
9. **New vs current COGS card removed:** it isn't in the mockup. The per-SKU gap is the "Gap" column plus the "Big gap vs P&L" chip.
10. **Exchange-rate chart removed** from Import; the exchange-rate line stays in Needs attention.
11. **Data health scope** (e.g. "all uploaded months") is a small line in each card, so cards say what they count over, as before.
12. **SKU table width:** column minimums were tightened so the table fits without sideways scroll from about 1300 px. At 1280 it scrolls sideways inside its box, which the spec allows.
13. **Phone chip strip:** it keeps its hidden scrollbar (swipe strip, pre-existing). It isn't one of the inner lists.
14. **Phone "Gaps" card** renamed "Data health" to match the laptop.

### Checks
| Check | Result |
|---|---|
| Layout, `_pc_tools/ui/check.mjs`: Overall, Domestic, Import at 1920×1080, 1536×864, 1366×768 and 1280×720 | **95 / 95** (Overall 33, Import 33 in full runs; Overall + Domestic 62 in a combined re-run after the last fix). Each run checks: no horizontal page scroll; equal card heights per row; SKU table scrolls in its card with a sticky header; both lists scroll in their cards (max 340 px); Download Excel is the last item of the second bar; 6 KPI tiles (one row at 1366+); at 1366×768 and 1920×1080 the first screen shows the whole of row 2; no page errors. |
| Phone 375 (Overall, Import) | loads, no horizontal scroll, no page errors |
| Tests | **170 / 170** (page tests rewritten for the new layout: tabs with counts, KPI tiles, Download Excel last, sticky header, scrolling lists, Needs attention 5 + "All N", breadcrumb + Calculated) |
| Build | passes |
| Lint, changed files | product-cost files clean; `src/App.jsx` 352 errors / 27 warnings, same as `origin/main` (none added) |
| P&L Nov 2026, `origin/main` vs branch (static data) | identical: Overall 1,002, D2C 2,647, Amazon 2,183 figures |
| Screenshots | `docs/product-cost/screens/ui-<tab>-<width>-first.png` / `-full.png`: 1920 and 1366 first screen + full page, 1536 and 1280 first screen, 375 phone |

**Not re-run:** the older browser scripts `_pc_tools/p5browser.mjs` and `p6check.mjs` look for the old markup (table rows, `.kpi-card`, `.stab`). `_pc_tools/ui/check.mjs` replaces them for this layout.

## Fix round + grouped explorer, ASP, Value bought, units and gross profit (3 Dec 2026)
**Commits:** `17aa048e` (loading skeleton, KPI fit, Data health titles, unmapped sub-category) and the commit for this section. Local only, not pushed.

**BigQuery:**
- **Checks:** no live BigQuery. Every check used `_pc_tools/bq-fixture.json`.
- **One live run, as approved, to refresh that file:** **35.65 MB billed.** The sales query was 35.6 MB, the same as before: the 30-day figures are conditional sums in the same scan, with no second query. The mapping and item-master queries were BigQuery cache hits, billed 0.
- **Unchanged:** the fixed date literals and the 6-hour cache.

### Items 1–6
1. **Screenshots after data loads:**
   - Every screenshot and layout check now waits for real SKU or group rows, and refuses to save while the skeleton is visible (up to 3 tries).
   - `ui-overall-1920-full.png` was re-taken with data.
2. **Loading skeleton:**
   - Laptop and phone both show the real layout as grey placeholders: 6 KPI tiles, chart bars, Needs attention lines, chips, table rows. It uses the app's shared `Skeleton` (`.m-skeleton` shimmer, the same as the other pages' loading states).
   - Screenshot: `ui-loading-1366.png`.
3. **KPI tiles:**
   - Value + pill stay on one line, and no label or caption is cut, at 1280 and 1366 (checked by `_pc_tools/ui/check.mjs`).
   - How: value size `clamp(19px, 1.6vw, 26px)`, a smaller pill, side padding 12 px, and shorter captions with the full text in a tooltip.
   - The Import tile "Shipments with flagged links" is now **"Flagged shipments"**; its all-months link count is in the tooltip and in Data health.
4. **Names:**
   - Every product name is the SKU-master `Name` exactly as stored, in the SKU table, Needs attention, Cost movement, Vendor savings and the drawer. No Tally name is used, and no name is built.
   - Odd names such as "AC - Frido Ultimate Mattress Topper - Queen / 75" x 60"" and "… Corrector - L Orthotics" are stored that way in the SKU master.
   - 68 such names are listed in `docs/product-cost/item-master-name-issues.csv` (main folder) for fixing at source. 13 of them are word-for-word the same as a Tally name in the SKU mapping.
   - The earlier approved repair of the broken "ï¿½" character is kept; it is the only change made to a stored name.
5. **Import, Duty and charges by sub-category:** "(unmapped names)" is left out (it is in Data health).
6. **Data health:**
   - Card titles wrap to 2 lines.
   - The last card is "N more gap types · Smaller amounts · open for the list".
   - At most 4 cards per row, so 8 cards show as 2 rows of 4.

### 7. SKU cost explorer: grouped view
- **View toggle:** Sub-category · SKU, default Sub-category. Category was removed from the toggle in item 13; the Category dropdown in the second bar stays as the filter.
- **Rows:** sub-category rows expand to their SKUs (chevron, indented), with "Expand all / Collapse all".
  - Group row grey line: "N SKUs · Category"; badge "N > 50%" when any.
  - SKU rows: the SKU-master name, then "SKU code · Category › Sub-category · flags".
- **Group figures** (`groupStats`, unit-tested):
  - Sums: Qty and Value bought, Units sold, Sales 60d, Gross profit.
  - Weighted by units sold in each SKU's ASP window: COGS / unit, ASP, P&L COGS, the cost-split bar.
  - COGS % price = Σ COGS × units ÷ Σ ASP × units.
  - vs prev = Σ(COGS − prev) × units ÷ Σ prev × units. Gap the same against P&L COGS.
- **Filters:** quick-filter chips and search filter the SKUs first, so each group shows only its matching SKUs and its counts follow.
- **Sorting:** within each level (groups by their group figure, SKUs within a group by theirs).
- **Download Excel** (green, second bar) **exports the current view:**
  - every sub-category row, plus every SKU row with its category and sub-category, whether expanded or not;
  - in SKU view, one row per SKU.
  - The previous all-months export is kept as a small "All months (Excel)" link under the table.

### 8. ASP column and COGS % of price
- **ASP** = last 30 days' revenue ex-GST ÷ units, with the same excluded statuses as before (Cancelled, RTO, Return, CIR). It falls back to 60 days when fewer than 10 units sold in 30 days, marked with a small "60d" tag. It sits right after COGS / unit.
- **COGS % of price** now uses this same ASP everywhere: the table, the KPI tile, the margin check / "COGS > 50%" chip, the drawer and the KPI sparkline. So the two always agree.
  - **This is a number change**, as you asked. It was 60-day revenue ÷ 60-day units; it is now the 30-day ASP with the 60-day fallback.
- **Top 20 SKUs by sales, Overall, Oct 26:**

| SKU | SKU-master name | Units 30d | ASP old (60d) | ASP new | COGS % old | COGS % new | Change |
|---|---|---|---|---|---|---|---|
| FR-EEC-T1 | Frido ErgoLuxe Executive Chair – Tan | 256 | ₹26612 | ₹27445 | 44.8% | 43.4% | −1.4 pts |
| FR-OPC-M1 | Frido Orthotics Posture Corrector M | 14910 | ₹525 | ₹523 | 22.1% | 22.2% | +0.1 pts |
| FR-OPPC-L1 | Frido Orthotics Pro Posture Corrector - L Orthotics | 10252 | ₹750 | ₹755 | 17.8% | 17.6% | −0.1 pts |
| FR-UCWSC-B1 | Frido Ultimate Car Wedge Seat Cushion - Black | 8662 | ₹914 | ₹930 | 31.6% | 31.1% | −0.5 pts |
| FR-CNCBCW-B1 | Frido Car Neck Black Car Back Black Car Wedge Black | 1846 | ₹2230 | ₹2111 | 134.5% | 142.1% | +7.6 pts |
| FR-OPC-L1 | Frido Orthotics Posture Corrector-L | 9904 | ₹523 | ₹523 | 23.6% | 23.6% | +0.0 pts |
| FR-EEC-B1 | Frido ErgoLuxe Executive Chair – Black | 159 | ₹26873 | ₹27104 | 44.3% | 44.0% | −0.4 pts |
| FR-UCBU-B1 | Frido Ultimate Car Backrest Cushion Black | 5460 | ₹952 | ₹954 | 36.1% | 36.0% | −0.1 pts |
| FR-OPPC-M1 | Frido Orthotics Pro Posture Corrector - M | 7538 | ₹748 | ₹754 | 17.0% | 16.9% | −0.1 pts |
| FR-TNP-CB1 | Frido Travel Neck Pillow Core Black | 2578 | ₹771 | ₹887 | 36.2% | 31.4% | −4.8 pts |
| FR-UCZP-R1 | Frido Ultimate Cozy Pillow | 5425 | ₹501 | ₹531 | 38.6% | 36.4% | −2.1 pts |
| FR-OHP-BK-L1 | Frido Orthotics Heel Protector - Black - L | 5563 | ₹530 | ₹554 | 50.3% | 48.0% | −2.2 pts |
| FR-OPPC-XL1 | Frido Orthotics Pro Posture Corrector - XL | 4381 | ₹739 | ₹751 | 19.8% | 19.5% | −0.3 pts |
| FR-IMP-EHP1 | Frido Electric Heating Pad | 650 | ₹2072 | ₹2084 | 32.9% | 32.7% | −0.2 pts |
| FR-OHP-BK-S1 | Frido Orthotics Heel Protector - Black - S | 5320 | ₹542 | ₹557 | 47.7% | 46.4% | −1.3 pts |
| FR-ULWC-PL-WG1 | Frido Ultimate Wedge Plus Cushion- White & Gray | 1459 | ₹1389 | ₹1521 | 46.0% | 42.0% | −4.0 pts |
| FR-3DPPC-T1 | Frido 3D Posture Plus Ergonomic Chair-Tan | 141 | ₹13942 | ₹15023 | 56.1% | 52.1% | −4.0 pts |
| FR-OPCS-W1 | Frido Orthotics Posture Corrector Seat - White | 973 | ₹2338 | ₹2417 | 28.0% | 27.1% | −0.9 pts |
| FR-OPC-S1 | Frido Orthotics Posture Corrector - S | 5129 | ₹532 | ₹530 | 21.0% | 21.1% | +0.1 pts |
| FR-TNP-SB1 | Frido Travel Neck Pillow Sapphire Blue | 2042 | ₹791 | ₹920 | 37.6% | 32.3% | −5.3 pts |
- Most move by under a point. Where the last 30 days sold at a clearly different price than the 60-day average, the change is larger:
  - Travel Neck Pillow (Core Black / Sapphire Blue): −4.8 / −5.3 pts.
  - Car Comfort Bundle: +7.6 pts.

### 9. No pagination
- **SKU table:** the pager is gone. Every row lives in the card's own scroll box (max 560 px, sticky header, the app's 3 px scrollbar), like Inventory → Inventory Detail.
  - The card title shows the count ("1,922 SKUs · N sub-categories").
  - Rows render progressively as the box scrolls: 120 at first, then more near the end. There are no buttons and no page numbers.
- **Data health lists in the drawer:** the pager is gone too. Each list has its own scroll box with a sticky header, rendered the same way.
- **Excel:** still exports every row.
- **Old components:** the old components that held the other pager were unused and are removed (`pcParts.jsx` keeps only Tag, Drawer and the gap list).

### 12. Value bought
- **The column:** right after Qty bought, at every level. It is the purchase ₹ in the table's selected month:
  - domestic at purchase value ex-GST;
  - import at landed value (goods + duty + freight + CHA);
  - stockist buy-backs and unmapped names stay out, as in COGS.
- **Format:** "—" when nothing was bought that month; ₹ L / Cr formatting; sortable; in the Excel export.
- **Totals row:** a sticky row under the header shows total Qty bought, Value bought, Units sold and Gross profit for the rows shown, following filters, chips and search.
- **Check vs the "Purchase spend" KPI** (end month, no filters):

| Tab | Value bought total | KPI basis (mapped, not-in-COGS excluded) | Difference |
|---|---|---|---|
| Domestic (Nov 26) | ₹7.9965 Cr | ₹7.9965 Cr | ₹0.64 (rounding) |
| Overall (Oct 26) | ₹19.18 Cr | ₹19.28 Cr | −₹10.02 L |
| Import (Oct 26) | ₹4.78 Cr | ₹4.88 Cr (Overall's import part) | −₹10.02 L |

- **Why Overall and Import differ by ₹10.02 L:**
  - The chart and KPI split each month's import charges between mapped and unmapped goods pro rata to goods value: landed × mapped goods ÷ all goods (`computeOverall`, `spendByMonth`).
  - The SKU rows carry the charges actually linked to each SKU's lines.
  - Both are existing calculations and neither was changed. Value bought follows the SKU rows, so the column adds up down the table.

### 13. View toggle
- Sub-category · SKU only.
- Sub-category rows show their category in the grey line; SKU rows keep "SKU code · Category › Sub-category".
- Tests and Excel updated.

### 14. Value bought "—"
- When nothing was bought that month, the cell shows "—", not ₹0. That covers SKU and group rows and the totals row.

### 17. Units sold (60d) and Gross profit (60d)
- **No new BigQuery:** both use the 60-day units and revenue the sales query already returns.
- **Units sold:** directly before Sales 60d.
- **Gross profit:** directly after it, = Sales 60d − COGS / unit × units sold (60d), red when negative. Group rows are sums; the totals row shows both.
- Sortable, in the Excel export, and unit-tested at SKU and group level.
- **Check** (end month, all SKUs):

| Tab | Gross profit total | Sales 60d − COGS of units sold |
|---|---|---|
| Overall (Oct 26) | ₹41.80 Cr | ₹70.03 Cr − ₹28.24 Cr = ₹41.80 Cr |
| Domestic (Nov 26) | ₹33.52 Cr | ₹54.72 Cr − ₹21.20 Cr = ₹33.52 Cr |
| Import (Oct 26) | ₹8.30 Cr | ₹15.42 Cr − ₹7.12 Cr = ₹8.30 Cr |

### Decisions taken without Suraj (this round)
1. **Gross profit** uses this month's COGS / unit for all 60-day units, as specified. It is a recent-cost view, not booked COGS.
2. **Width:**
   - At 1920 every default column shows without sideways scroll.
   - Below 1536 px, Cost split, P&L COGS and Gap vs P&L start hidden (Columns chooser), and the product column's minimum is 176 px instead of 200. This keeps Import, the widest tab, within 1366.
   - The user's own column choice is remembered (`pc.cols4.<tab>`).
3. **Your two versions of item 17:** I followed the second, shorter one (Units sold + Gross profit). The first also had Margin / unit and Cost impact / month; say if you want those too.
4. **Download Excel** exports the current view; the old all-months export stays as a small link under the table.

### Checks (this round)
| Check | Result |
|---|---|
| Tests | **181 / 181**. New: ASP rule (30 / 60 / none); COGS % KPI and margin check on the same ASP and weights; group figures; value bought per tab basis; units sold and gross profit at SKU and group level; Sub-category view, Expand / Collapse all, chips inside groups; Excel export of the current view; no pager; loading skeleton; sales query 30-day sums in one scan. |
| Build | passes |
| Lint, changed files | clean (14 product-cost files). `src/App.jsx` and `src/pnl/PnLPage.jsx` unchanged this round. |
| Layout, `_pc_tools/ui/check.mjs` (Overall, Domestic, Import × 1920, 1366) | **80 / 80**. Each run checks: data loaded first; no horizontal page scroll; equal card heights; SKU table in its own box with sticky header and no sideways scroll; no column title cut; lists scroll in their cards; Download Excel last; KPI value + pill on one line, nothing cut; Data health text not cut; no pager anywhere; row 2 on the first screen at 1366×768 and 1920×1080. |
| Scroll, `_pc_tools/ui/scrollcheck.mjs` (Overall, Domestic, Import × 1920, 1366) | **30 / 30**. Each run checks: SKU view scrolls to its last row (1,922 / 1,777 / 162 of 1,922 / 1,777 / 162); Sub-category view with Expand all scrolls to its last row; the largest Data health list in the drawer scrolls to its last row (2,329 of 2,329 on Overall and Domestic); no pager in the drawer. |
| Smoothness while scrolling the full SKU table (headless Chromium, software rendering) | Typical frame 16.7 ms (60 fps); 95th percentile 16.8–33.3 ms. One frame of about 200–270 ms when the next batch of 120 rows is added (Overall and Domestic only; Import ≤ 50 ms). Rows are memoised, so a batch renders only its new rows; this cut the worst frame from ~730 ms. Smaller batches (60) were tried and were worse (more frequent pauses), so 120 stays. |
| P&L | not re-run: nothing the P&L page uses changed this round (only product-cost files). Last run: identical to main. |
| Screenshots | `docs/product-cost/screens/` (main folder): `ui-<tab>-1920-first/full.png`, `ui-<tab>-1366-first/full.png`, `ui-overall-<1920/1366>-subcategory-expanded.png` (every group expanded to its SKUs), `ui-loading-1366.png`. All taken after the data loaded. |

## Round 4: Source by range, no product names, grouped lists, spend tile, slicers (3 Dec 2026)

Answers from Suraj: keep the "ï¿½" fix; item 17 stays as Units sold + Gross profit only.

### 11. Source at group level, by the top-bar month range
- Source = every source a SKU was bought from in the picked months, in the fixed order Dom, Imp, In-house ("Dom, Imp"). The server sends `srcRange` ({ sku: 'D' | 'I' | 'DI' }, over every month of the range, ~39 KB) with the summary; `boughtCode` / `srcRangeOf` / `sourceOf` / `groupSourceOf` in `productCostViews.js`.
- No purchase in the range: the source of the rate in use, in grey, "Imp carried". Sub-category rows: union of their SKUs' bought sources; "carried" only when none of them was bought.
- Sorts (bought before carried), filters (new "All sources / Dom / Imp / Dom, Imp / Carried" dropdown in the table header, Overall) and exports ("Dom, Imp", "Imp (carried)").
- Range check on the fixture data: Apr – Oct: Dom 1,760, Imp 161, Dom + Imp 1, carried 0. Sep – Oct: Dom 1,358, Imp 79, Dom carried 403, Imp carried 82.
- Unit tests: single, both (across months and in one month), carried only, range change, groups.

### 15. No SKU-master product name anywhere
- SKU rows: SKU code in bold; grey line "Sub-category · Category" + flags. Sub-category rows: name, grey "N SKUs · Category". Drawer: SKU code, "Sub-category · Category" under it.
- Also: Needs attention, Cost movement, Vendor savings (and Vendor spend's single-vendor list), Import vendors, Data health lists (Sold no cost, No BOM, Zero duty now show SKU + sub-category / category; unlinked charges show the SKU when there is one), phone view, tooltips, Excel exports (current view and all months; the "Name" column is gone).
- Search matches SKU code, sub-category and category.
- Names still shown where there is no SKU: unmapped Tally names, packaging items, names mapped to two SKUs, and the Tally name on purchase lines in the drawer. These are Tally / packaging names, not SKU-master names.
- Unit test: every tab rendered with groups expanded and every card at both levels, the SKU drawer, every Data health list and "Show all" drawer, and both Excel exports contain none of the fixture's SKU-master names.

### 16. Cost movement, Vendor savings, Import vendors: Sub-category · SKU (default Sub-category)
- Cost movement, sub-category: COGS / unit vs the month before, weighted by units sold (the ASP window's units, as the table's group rows; equal weights when none sold), only SKUs with a cost in both months. Each row: "N SKUs · Category" (SKUs that moved), prev → now, the most common cause, Δ%. Click: its SKUs in the drawer, each opening the SKU build-up.
- Vendor savings, sub-category: ₹ saving summed, "N SKUs with 2+ vendors · Category · best <vendor>" (the best-rate vendor carrying the most ₹ saving), lowest – highest rate over its SKUs. Click: its SKUs with their vendor breakdown.
- Import vendors (Import tab), sub-category: landed value bought in the table month by each row's main vendor, vendor count, top vendor; SKU level: SKU, vendor, units, value. "Vendor list" opens every import vendor of the range (the previous list).
- Every row scrolls in the card (progressive, no pager); "Show all" opens the full list in the drawer at the selected level.
- **Server change:** the server cut Vendor savings at the top 200 SKUs (`multiVendor.slice(0, 200)`). With sub-category totals and filters that understated the saving, so the full list is sent now: Overall 427 SKUs, ₹2.464 Cr (was ₹2.435 Cr over the top 200); Domestic 507 SKUs, ₹2.581 Cr (was ₹2.533 Cr). The response grows to 1.44 MB / 1.39 MB (limit 4.5 MB).

### 18. Purchase spend KPI on the Value bought basis
- `kpis().spend` = Σ Value bought of the end month's rows (domestic at purchase value, import landed with the charges linked to each SKU), so the tile equals the SKU table's total row for the end month with no filters. The sparkline uses the same basis (server `kpiSeries`).

| | Old tile (charges spread pro rata) | New tile | Table total, end month |
|---|---|---|---|
| Overall, Oct 26 | ₹19.2799 Cr | ₹19.1797 Cr | ₹19.1797 Cr |
| Domestic, Nov 26 | ₹7.9965 Cr | ₹7.9965 Cr | ₹7.9965 Cr |

- The "Where the money goes" chart keeps the old basis when no filter is on (it also shows purchases not in COGS); its Oct bar is ₹10 L above the tile, as explained in the previous round. Import's "Goods spend" tile is goods only and is unchanged.

### 19. Filters: Inventory Health's SearchableMultiSelect
- Category, Sub-category, Vendor use `SearchableMultiSelect` from `src/inventory/theme.jsx` unchanged (search, scrolling list, checkboxes, Select all on the search results, Clear, Apply), at Inventory Health's slicer size 122 × 30, on one line with search and Download Excel last at 1280–1920.
- Sub-category choices follow the picked categories (picking categories drops sub-categories outside them); vendor choices are the tab's vendors (Overall 116, Domestic 80, Import 38).
- Whole page: KPIs, both charts and KPI sparklines (every month's filtered rows are loaded once, the same request as the all-months Excel), Needs attention, SKU table, Cost movement, Vendor savings / Import vendors, Shipments, Duty by sub-category, Data health (gap types tied to a SKU are recounted; types with no SKU stay and say "not filtered (no SKU)"). "Filtered: Category: Pillows ✕ … Clear" strip under the bar. The phone filter sheet is multi-select too.
- Browser check (`_pc_tools/ui/filtercheck.mjs`, 1366 and 1920): 13 / 13. Pillows: 1,922 → 65 SKUs, Purchase spend ₹19.18 Cr → ₹1.67 Cr, sub-category choices 203 → 23; Clear restores every number.

### Decisions taken without Suraj (round 4)
- The Source column stays on Overall only (on Domestic / Import every row has that tab's source).
- "Filters" for Source = a Source dropdown in the SKU table header, not a fourth slicer, so the second bar still fits at 1366.
- The slicer button shows "Category" (= all), the single name, or "Category · 2 selected": the shared component's own wording. I did not change the component (it belongs to Inventory Health). At 122 px "Category · 2 selected" is cut to "Category · 2 …".
- Purchases not mapped to a SKU can't follow a category / vendor filter: under a filter the charts show SKU-mapped purchases only and say so; "Value mapped" and "Not in COGS" stay unfiltered and say so.
- Import vendors at sub-category / SKU level uses the table month and each row's main vendor (the server has no per-SKU vendor split for import over the range).
- The wide table defaults (Cost split, P&L COGS, Gap shown) now start at 1680 px, not 1536: at 1536 the table needed sideways scroll (since the round-3 columns). Hidden columns stay in Columns.

### Checks (round 4)
| Check | Result |
|---|---|
| Tests | **198 / 198** (new: 13 unit tests in `productCostRound4.test.js`; page tests for naming, slicers, Source, list toggles) |
| Build / lint (changed files) | pass / clean |
| Layout `check.mjs`, 3 tabs × 1920, 1536, 1366, 1280 | **169 / 169** (adds: three slicers 122 × 30 on one line, second bar one row) |
| Scroll `scrollcheck.mjs`, 3 tabs × 1920, 1366 | **42 / 42** (adds Cost movement / Vendor savings / Import vendors at SKU level scrolling to the last row in the card) |
| Filters `filtercheck.mjs`, 1366 and 1920 | **13 / 13** each |
| BigQuery | none (fixture) |
| NavAI | no change needed: the connector has no Product Cost endpoint, metric or test question |
| Screenshots | `docs/product-cost/screens/`: `ui-<tab>-<1920/1536/1366/1280>-first.png`, `ui-<tab>-<1920/1366>-full.png`, `ui-<tab>-375-first.png`, `ui-overall-<1920/1366>-subcategory-expanded.png`, `ui-overall-<1920/1366>-filtered.png`, `ui-loading-1366.png` |

## Final polish (3 Dec 2026)

### 1. "Where the money goes" on the Value bought basis
- The bars' mapped part (Domestic + Import) now uses the SKU table's basis: domestic at purchase value, import landed with the charges linked to each SKU. The server sends `boughtByMonth` ([{ m, domestic, import, total }], from every row of the range; `boughtSplit` / `boughtByMonth` in `productCostViews.js`). "Not in COGS" (unmapped, buy-backs) is unchanged and still stacked on top when no filter is on.

| Overall, Oct 26 | ₹ |
|---|---|
| Chart bar, mapped part (Domestic ₹14.3964 Cr + Import ₹4.7833 Cr) | **₹19.1797 Cr** |
| Purchase spend tile | **₹19.1797 Cr** |
| SKU table total row, Value bought | **₹19.1797 Cr** |
| (Before this change, the bar's mapped part was ₹19.2799 Cr) | |

- Domestic, Nov 26: bar ₹7.9965 Cr = tile ₹7.9965 Cr = table ₹7.9965 Cr (unchanged: domestic has no linked charges).
- Browser check: the October bar's tooltip reads Domestic ₹14.40 Cr + Import (landed) ₹4.78 Cr = ₹19.18 Cr = the tile.

### 2. Filter button width
- `SearchableMultiSelect` gets `width={172}` from this page (height 30). The shared component and Inventory Health are unchanged. 156 px and 164 px were tried first: at 156 the label was visibly cut ("Category · 2 select…"), and at 164 it was 1 px short. 172 leaves 135 px for a 121 px label.
- To keep one line at 1366, the search box is narrower (124 px) with the placeholder "SKU or category" (it was cut before); its accessible label still says "Search SKU, sub-category or category".
- Checked at 1920, 1536, 1366 and 1280: one line, Download Excel last. "Sub-category · 2 selected" (about 145 px) still ends in "…" at this width; only Category was asked for.

### 3. SKU table total row
- Sales 60d total added: Σ Sales 60d of the SKUs shown (filters, chips and search applied), next to Units sold and Gross profit.

### 4. Tiles a filter can't reach
- With a filter on, Value mapped and Not in COGS have a grey value, a grey change pill, a small "not filtered" tag and the caption "All purchases". The tag's tooltip explains why: purchases not mapped to a SKU have no category or vendor. With no filter, the tiles look as before.

### Checks (final polish)
| Check | Result |
|---|---|
| Tests | **199 / 199** (new: bar split adds up to Value bought and the end-month bar = the tile; Sales 60d total; "not filtered" tags only on those two tiles, greyed; slicer width 172) |
| Build / lint (changed files) | pass / clean |
| Layout `check.mjs`, 3 tabs × 1920, 1536, 1366, 1280 | **169 / 169** (slicers 172 × 30, one line, second bar one row) |
| Scroll `scrollcheck.mjs`, 3 tabs × 1920, 1366 | **42 / 42** |
| Filters `filtercheck.mjs`, 1366 and 1920 | **18 / 18** each (adds: end-month bar = tile; two "not filtered" tiles greyed; "Category · 2 selected" fits, measured from the real text width; search placeholder not cut; one line with two picks) |
| BigQuery | none (fixture) |
| Screenshots | re-taken: `ui-<tab>-<1920/1366>-first/full.png`, `ui-overall-<1920/1366>-filtered.png` (Pillows + Combo), `ui-<tab>-<1536/1280>-first.png`, `ui-overall-<1920/1366>-subcategory-expanded.png` |

## Phone view (4 Dec 2026)

Built per docs/PRODUCT_COST_MOBILE_PROMPT.md and the mockups `mobile-1…4`, below 1024 px. Display only: no calculation changed, fixture data, no BigQuery, nothing written anywhere, not pushed. Commits on `feat/product-cost-analysis` (local): `e240d532` header · `e4297346` shared KPI computation · `8463580e` Overall · `31438e82` Domestic / Import / In-house + laptop label + tests · this report.

### What was built
1. **P&L header, both P&L pages.** The title is the page switcher: "P&L ▾  Overall" and "Product Cost ▾  Overall". Tapping the title opens a small "Switch to" menu under it (icon, name, one-line description, ✓ on the current page; one tap switches).
   - Built from one list, `src/pnl/pnlPages.js`, which the desktop sidebar flyout now also uses (same labels, so no visual change). Users who can open only one P&L page see no ▾.
   - `MobilePageHeader` gets an optional `switcher` prop; without it, nothing changes.
   - Channel-wise P&L at 390 px, compared with main: "P&L" and everything right of it (date pill, ⋯, channel chips) are pixel-identical. Only the ▾ is new, and "Overall" moves right to make room. The "Product Cost Analysis" item is removed from its ⋯ menu.
   - Product Cost header: compact month pill ("Apr–Oct"), filter icon with count, ⋯, and source chips Overall · Domestic · Import · In-house. In-house is faded but can still be tapped. The "Filtered:" strip appears under the header when a filter is on.
2. **Overall / Domestic**, top to bottom:
   - Amber "Preview · Not used in P&L yet" strip; tap for the full note.
   - MasterTrendCard: Purchase spend hero with Δ, monthly trend, and 6 tiles (Spend, COGS/unit Δ, COGS % price, SKUs costed, Mapped, Not in COGS). Tapping a tile switches the chart. With a filter on, Mapped and Not in COGS show "not filtered" with a greyed value.
   - Needs attention: top 4 lines, and "All N" opens a sheet with every line.
   - SKU cost card:
     - search button and a Sub-category / SKU toggle;
     - grey tiles: Value bought, Sales 60d, Gross profit;
     - chips: All, COGS > 50%, Rising, No BOM, and Source ▾ (Overall only);
     - top 7 rows, then "Show all N" opens a full-screen list with search, sort chips, filter chips and a total bar.
   - Tapping a sub-category opens a sheet: 6 stat tiles, a COGS build-up bar per unit with a legend, then its SKUs. Tapping a SKU opens the SKU sheet: the same tiles plus the laptop drawer's content (build-up, margin, purchase lines or shipments, BOM, trend), with "‹ back" to the sub-category.
   - Cost movement: Increases / Decreases, a small "Sub-category ▾" level picker, top 4 rows, and "Show all".
   - Vendor savings: ₹ total in the header, top 3 rows, and "Show all". A row opens its SKUs with every vendor's rate.
   - Data health: "₹ not in COGS" in the header, the 4 largest gap types as cards, and "All N gap types". A gap type opens its item list.
3. **Import** uses the same layout, with:
   - Goods spend as the hero and the laptop's 6 tiles;
   - Shipments (top 4 with status chips; a row opens the shipment's linked vouchers);
   - Duty by sub-category as CompactRankRows.
4. **In-house:** a placeholder card.
5. **Filters:** Category, Sub-category, Vendor and Source (Overall) are all set in FilterSheet + FilterPicker (search, Select all / Clear, picks pinned on top). Sub-category choices follow the picked categories.
6. **Tablets (769–1023 px)** keep the laptop top bar, which has the month range, as Inventory does. The source toggle, a Filters button and the strip sit in a bar at the top of the page.
7. **Laptop fix:** with 2+ sub-categories picked, the Sub-category filter button now reads "Sub-cat · 2" on this page only.
8. **Numbers come from the laptop's own code.** The KPI tiles and Needs attention lines were moved, unchanged, out of the laptop views into `src/pnl/pcSummary.js`. Laptop and phone both call it. List rows use the same helpers as the laptop table (`groupTree`/`groupStats`, `movementBySub`, `savingsBySub`) with the same default order (sales 60 days, highest first).

### Numbers: phone = laptop (same month, no filters; harness, fixture data)
| Tab | 6 KPIs (phone = laptop) | Top 5 sub-category rows (order, name, Sales 60d) |
|---|---|---|
| Overall | ₹19.18 Cr · +0.3% · 38.3% · 1,922 · 93.4% · ₹10.25 Cr | identical: Cloud Comfort Arch Support Slippers ₹6.21 Cr, Orthotics Posture Corrector Pro ₹3.66 Cr, Men's Comfort Dual Strap Sandals ₹3.49 Cr, … |
| Domestic | ₹8.00 Cr · +0.2% · 36.5% · 1,777 · 89.4% · ₹6.75 Cr | identical |
| Import | ₹4.15 Cr · 1.317× · 13.7% · 18.1% · 5 · 3 | identical: ErgoLuxe Executive Chair ₹2.83 Cr, Orthotics Heel Protector ₹2.73 Cr, Active Knee Cap Support ₹85.3 L, … |

The phone tests also check this on the test fixtures. They render the same page at 390 px and at 1366 px and compare the tile values and the top rows.

### MOBILE_DESIGN_SYSTEM.md §5 checklist
- [x] Uses `MobilePageHeader` (with the new switcher) and `MobileBottomNav`.
- [x] All filters go through `FilterSheet` (Category, Sub-category, Vendor, Source); the strip shows the active ones.
- [x] Top of the page is `MasterTrendCard`.
- [x] Lists are mapped per §3: record lists use top N + `FullScreenList`; the duty breakdown uses `CompactRankRow`; no donuts and no wide tables in the page flow.
- [x] Palette and type follow §1 (`C.m` tokens, shared components; selected tile = soft glow; amber only for status: Preview, COGS 40–50%, pending). Exception: grey tile labels are in sentence case (see decision 7).
- [x] No resize on touch; no inner scroll box; no sideways page scroll (checked automatically at all six sizes).
- [x] Numbers identical to the laptop (table above).
- [x] Laptop 1366 and 1920 unchanged (first screens pixel-identical; see Checks).
- [x] Screenshots at iPhone SE, iPhone 14, Pixel 7, small Android, landscape and iPad portrait.

### Checks
| Check | Result |
|---|---|
| Phone checklist `mcheck.mjs` | **54 / 54**. Six sizes (390×844 all 3 tabs; 375×667, 412×915, 360×740, 844×390, 820×1180 Overall), each checked for: no sideways scroll, no vertical scroll box in the page, text ≥ 11 px, buttons ≥ 36 px, tapping tiles doesn't resize the card, no page errors. Plus phone = laptop numbers for 3 tabs. |
| Laptop pixel diff vs the pre-task commit `c1813a30` (served side by side, same session) | **First screens 8 / 8 identical** (4 tabs × 1366 and 1920). Full-page shots are identical when both pages have loaded. When they differ, one side caught the loading skeleton: the full-page capture resizes the window, the page reloads, and this happens in both trees (checked by eye). Every full page was identical at least once. |
| Channel-wise P&L phone header vs main | Identical apart from the ▾ and "Overall" shifted right (region checks: x 0–50 and x 120–390 = 0 px difference). |
| Layout `check.mjs` (laptop) | **169 / 169** |
| Scroll `scrollcheck.mjs` (laptop, 3 tabs × 1366 / 1920) | **42 / 42** |
| Filters `filtercheck.mjs`, 1366 and 1920 | **19 / 19** each; new check: "Sub-cat · 2" shown and not cut |
| Tests | **208 / 208** (9 new in `productCostMobile.test.js`) |
| Build / lint (changed files) | pass / clean (App.jsx: 379 problems before and after, none new; inventory/theme.jsx: the same 9 existing ones) |
| BigQuery / Supabase | none / no writes |

### Screenshots (main folder, `docs/product-cost/screens/`, prefix `m-`)
- `m-<overall|domestic|import|inhouse>-390-first.png`, plus `-390-scrolled.png` (except In-house, which is one card).
- `m-overall-<375x667|412x915|360x740|844x390|820x1180>-first.png` and `-scrolled.png`.
- `m-overall-390-sheet-sub.png`, `-sheet-sku.png`, `-filtersheet.png`, `-fullscreen.png`, `-switch.png` (Product Cost "Switch to" open).
- `m-pnl-channel-390-switch-open.png`, `m-pnl-channel-390-closed.png`, and `m-pnl-channel-390-main-before.png` (main, for comparison).

The local preview's API serves only `/api/product-cost`, so the app's own sales request fails and shows an "API error 503" banner there. The real app doesn't show it, and the phone screenshots hide it. For the same reason, the channel P&L shots show that banner below the header; only the header is being compared.

### Decisions taken without Suraj
1. **"Sub-cat · 2":** the shared `SearchableMultiSelect` always adds " selected", so I gave it one optional prop, `selectedText`. Without it, the text is exactly as before, so Inventory Health and other pages are unchanged; a unit test checks the default text. Only Product Cost passes it.
2. **Row component:** the SKU cost, movement, savings and shipment rows use the Inventory cost pattern (own row + `FullScreenList` `renderRow` + `BottomSheet`), not `MobileRankedList`. Its `RankedRow` has a rank number and bar, which doesn't match the mockup's three-line rows.
3. **No dashed previous-period line:** the previous period for Apr–Oct 2026 would be Sep 2025–Mar 2026, and there is no purchase data before April 2026.
4. **Import tiles:** the laptop's 6 tiles (Goods, Landed ÷ goods, Duty %, Freight + CHA %, Pending, Flagged). The spec also lists "SKUs", but the laptop has no SKUs tile on Import and the grid must stay even.
5. **Non-% changes:** "SKUs costed" shows ▲193 (the laptop's +193) and "Not in COGS" shows "14 gaps". For this, `KpiTile` / `MasterTrendCard` get an optional `deltaText` (other pages unchanged).
6. **Month pill:** shortened to "Apr–Oct" on this page (year dropped when both months are in the same year) so "Product Cost ▾  Overall" fits. Other ranges keep the usual format.
7. **Grey tile labels:** sentence case ("Value bought", "Units sold 60d") so they aren't cut at 360 px; uppercase didn't fit three across.
8. **Paise kept:** ₹/unit values keep paise as on the laptop (₹294.49); the mockup had rounded them.
9. **Tablets (769–1023 px)** keep the laptop top bar (as Inventory), with a source / filter bar on the page. At 820 px, that top bar's "Preview" pill sits under the "live" pill. This was already the case before and was not changed.
10. **Import Data health** on the phone has no reconciliation card (its content is a wide table); the gap types are all there.
11. **Phone ⋯ menu:** the Preview note plus Send feedback. Excel download stays on the laptop.
12. **Switching to P&L** from Product Cost goes to `/pnl/all`, as the old ‹ back button did.
13. **Tap targets in two shared components** are unchanged because they are the same on every phone page: the trend card's ⓘ / ⋯ (28–30 px) and `SegmentToggle` tabs (32 px inside a 36 px group).

### Left / follow-ups
- The SKU sheet shows the laptop drawer's purchase-lines table, which wraps a lot at 390 px; it is readable but tight. A phone layout for it (one line per purchase) would be a small follow-up.
- Chip rows scroll sideways when they don't fit (e.g. "Source ▾" at 390 px), as on Inventory.
- NavAI: nothing to update. The connector has no Product Cost reference and no metric logic changed; the P&L header change is display only.

### Phone polish round (4 Dec 2026)
Display only, fixture / read-only harness, no BigQuery, nothing written, not pushed. Laptop unchanged.

1. **SKU cost rows** (page list, "Show all" list, and the SKU list in the sub-category sheet) now have three lines:
   - name in bold (up to 2 lines) with Sales 60d in bold on the right;
   - "N SKUs · Category · Source" in grey (SKU level: "Sub-category · Source") with the COGS % pill on the right;
   - "COGS ₹x · ASP ₹y · ±z% vs Sep" across the full row width, never cut (checked at all six sizes).
   - The per-row "sales 60d" label is gone, and ₹ on these rows is whole rupees (₹294, ₹811). The card subtitle, the tiles and the totals are unchanged.
2. **SKU sheet header:** the SKU code, then one grey line "‹ Category › Sub-category · Source · Nov 26". The sub-category shortens with … when the line doesn't fit (checked at 360 and 390), and it is no longer shown twice. Opened from a sub-category or movement sheet, the line is the back link.
3. **Purchase lines and import shipments as phone rows:**
   - Purchase line: date · voucher / vendor / Tally name (grey, max 2 lines); value in bold and "336 × ₹270" on the right.
   - Import shipment: invoice · date / vendor / status chip; landed ₹/unit and goods on the right.
   - Tapping a shipment opens its charge vouchers below it (ledger; voucher · rule · days; ₹ to this SKU), with the qty, $ × rate, duty, freight and CHA line above them.
   - The packaging BOM uses the same row style. No laptop table is left on the SKU sheet.
4. **Build-up:**
   - chips for the cost basis ("Ledger Nov 26" / "Carried from May 26"), "No BOM" and the band, then the bar and its legend;
   - one line "P&L COGS today ₹315.88 · −8.1%" (the laptop's Current P&L COGS figure);
   - "Margin: …" sentence dropped.
5. **SKU codes never break inside a code**, in Needs attention lines, list rows and sheets (each code is kept on one line).

**Decisions taken without Suraj**
- On purchase lines the bold value is on top and "qty × rate" below it, the same order as every other row (bold value first).
- A purchase rate keeps paise only when it has them (₹270, ₹269.50). The "whole rupees" rule applies to the SKU cost rows, and the sheets' stat tiles keep paise as on the laptop.
- The path line is a back link only when there is a sheet to go back to. Opened from a list or Needs attention, it is plain grey text without the ‹.
- The sub-category's "N > 50%" note is no longer on the row's grey line, because the line is "N SKUs · Category · Source" as asked. The COGS > 50% chip still filters those.
- The SKU sheet's "Last 60 days: units · revenue" line is dropped. Units sold is a tile, and revenue is the Sales 60d on the row.
- A packaging basis other than ledger (carried, master, missing) shows as an amber chip, because it was in the laptop heading.
- Line 3's % change uses a true minus (−1.6%), as on the P&L COGS line.
- The laptop drawer's fetch code moved to `src/pnl/pcDetailApi.js` so the phone sheet can use it; the drawer is pixel-identical (see Checks).

**Checks**
| Check | Result |
|---|---|
| Phone checklist `mcheck.mjs` (six sizes) | **70 / 70**. New checks: line 3 never cut, and SKU codes never broken across lines. |
| Re-takes + sheet checks `m2shot.mjs`, 390×844 and 360×740 | **17 / 17** each: no sideways scroll in sheets; path on one line inside the sheet; sub-category once; no "Margin:"; no tables; back link works; no page errors |
| Laptop before (`c1813a30`) vs after, `lapcmp.mjs` | **10 / 10 pixel-identical**: 4 tabs × 1366 / 1920 first screens, plus the domestic and import SKU drawers at 1366 |
| Tests | **212 / 212** (4 new phone tests: row lines, SKU sheet path and purchase lines, import shipment rows + charges, code wrap) |
| Build / lint (changed files) | pass / clean |

**Screenshots** (main folder `docs/product-cost/screens/`, each at `-390` and `-360`):
- `m-skucost`: the SKU cost card;
- `m-sheet-sub`: the sub-category sheet, and `m-sheet-sub-skus` scrolled to its SKUs;
- `m-sheet-sku-dom-top` / `m-sheet-sku-dom-lines`: the domestic SKU sheet, top and scrolled to purchase lines;
- `m-sheet-sku-imp-top` / `m-sheet-sku-imp-ships`: the import SKU sheet, top and scrolled to shipments, with one opened.

These replace the older `m-overall-390-sheet-sku.png`, which shows the previous layout.

### Final phone polish (4 Dec 2026)
1. **SKU sheet 6-month COGS trend** is now a phone chart in the build-up colours:
   - goods dark green, duty mid green, freight + CHA light green, packaging pale green, direct exp amber-gold;
   - no blue, no axes or grid, whole-rupee COGS above each column, month labels under them (11 px);
   - legend only for the parts present.

   The laptop drawer keeps its own chart. The other phone charts (trend card, build-up bar) already use the greens.
2. **Purchase lines:** when every line has the same Tally name, it is shown once in grey under the heading and dropped from the rows. When the names differ, each row keeps its own.
3. **Whole rupees** in the build-up legend (Freight + CHA ₹294), in the sub-category and SKU sheets. Purchase rates keep paise only when they have them.
4. **Header below 375 px:** the grey view label next to "Product Cost ▾" is hidden, because the chip row shows it. `ProductCostPage` passes `narrow` to the header, so the shared header component is unchanged.

**Decision:** the stat tiles (COGS / unit, ASP) and "P&L COGS today" keep paise, as on the laptop tiles. Only the build-up legend values were rounded.

**Checks**
- **Phone checklist:** 70/70.
- **Re-takes + sheet checks:** 17/17 at both 390 and 360.
- **Laptop vs `c1813a30`:** 10/10 pixel-identical. The first run of overall-1920 caught the KPI loading race on the after side; the re-run was identical.
- **Tests:** 213/213.
- **Build / lint:** pass / clean; App.jsx still 379 problems, none new.

**Screenshots:**
- `m-sheet-sku-dom-lines` and `m-sheet-sku-dom-trend`, `m-sheet-sku-imp-ships` and `m-sheet-sku-imp-trend` (each `-390` / `-360`);
- `m-overall-360x740-first.png` (no view label), and `m-overall-375x667-first.png` (label shown).
