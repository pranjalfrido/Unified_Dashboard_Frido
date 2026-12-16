# Release checks after the rebase (4 Dec 2026)

Both branches were rebased on the latest `origin/main` (`9b8fd8a1`, 4 Dec 04:13 UTC). It added 27 commits: two
merged PRs (#100 P&L mobile wording, #101 returns 12-month filters) and the hourly data caches. Both rebases were
clean, with no conflicts. Nothing was pushed.

| Branch | Backup (before the rebase) | Now |
|---|---|---|
| `feat/product-cost-analysis` | `backup/product-cost-pre-rebase-2026-12-04` | 43 commits on `9b8fd8a1` |
| `fix/purchase-date-ist` | `backup/purchase-date-ist-pre-rebase-2026-12-04` | 1 commit (`d5c270d9`) on `9b8fd8a1` |

## Checks (after the rebase)
| Check | `feat/product-cost-analysis` | `fix/purchase-date-ist` |
|---|---|---|
| Unit tests | **241 / 241** (19 files) | **112 / 112** (10 files) |
| Build | pass | pass |
| Lint, changed files | clean. `App.jsx`: 379 problems, the same as `origin/main` (379). | only `public/*.html` changed (not linted) |
| Middleware permission check (`scripts/security/check-permissions.mjs`) | **ALL PASS (48 routes / files)** | — |
| 45-user before / after access (production read again, read-only; before = `origin/main`'s `api/_permissionMap.js` and P&L rules) | **0 differences, 0 gains, 0 losses** (45 users × 66 requests + the app's rules) | — |
| Network log (Domestic-only / channel-only / inventory-only / admin) | channel-only, inventory-only and admin identical to `origin/main`; Domestic-only sends only presence, feedback and product-cost | — |

## P&L before / after, 1–30 Nov 2026 (Overall, D2C, Amazon)
- **Before** = `origin/main` (`9b8fd8a1`); **after** = this branch. Same browser, same data.
- Every ₹ and % on each page was compared:
  - **Overall: 1,003 figures, identical**;
  - **D2C: 2,648, identical**;
  - **Amazon: 2,183, identical**.

| Channel, 1–30 Nov 2026 | Gross inc GST | Net revenue | Returns | COGS | Gross margin | SnD | CM1 | Mktg spend | ROAS | CM2 |
|---|---|---|---|---|---|---|---|---|---|---|
| Overall | ₹60.94 Cr (▼14.7%) | ₹44.11 Cr (72.4%) | ₹4.46 Cr (7.3%) | not available on Overall yet (as on main: "In progress") | — | — | — | — | — | — |
| D2C | ₹32.33 Cr (▼1.6%) | ₹22.92 Cr (70.9%) | ₹6.47 Cr (20.0%) | ₹10.79 Cr (47.1%) | ₹12.13 Cr (52.9%) | ₹4.40 Cr (19.2%) | ₹7.73 Cr (33.7%) | ₹7.34 Cr (32.0%) | 3.91× | ₹39.17 L (1.7%) |
| Amazon | ₹16.56 Cr (▼22.3%) | ₹11.66 Cr (70.4%) | ₹3.44 Cr (20.8%) | ₹5.51 Cr (47.2%) | ₹6.16 Cr (52.8%) | ₹3.40 Cr (29.2%) | ₹2.75 Cr (23.6%) | ₹1.30 Cr (11.1%) | 11.34× | ₹1.45 Cr (12.5%) |

**Data and BigQuery bytes**
- **Data:** the live production data for November is `public/pnl-data-lastmonth.json` (Nov 1–30). The production
  pipeline built it from BigQuery at **04:13 UTC today** (`9b8fd8a1`). COGS came from `product_cogs_monthly` (Supabase,
  read-only SELECT, the route's own code).
- **This run billed 0 BigQuery bytes:** the page reads that file for a full past month and sends no `/api/bq` query.
- **Decision taken without Suraj:** I did not force a separate live `/api/bq` fan-out (~290 queries).
  - The branch changes none of the P&L query code: `api/bq.js`, `_bq.js`, `_bqPhases.js`, `_adsSplit.js`,
    `cogs-monthly.js`, `cat-daily.js`, `PnLPage.jsx`, `pnlUtils.js` and `public/` are all identical to main.
  - A live run would feed the same numbers to both sides and only add cost.
  - Running it locally would also need the service-account key copied next to this worktree, which the standing
    rules forbid.

## Packaging tab (11 Dec 2026, branch `feat/pc-packaging-tab` on `e094e228`): not pushed
Details: [`PACKAGING_TAB_REPORT.md`](PACKAGING_TAB_REPORT.md).

| Check | Result |
|---|---|
| Unit tests | **367 / 367** (29 files; new `packagingTab.test.js` 18, `packagingTabUi.test.js` 8; `reviewSignoff.test.js` updated for option B) |
| Build | pass |
| Lint | 575 errors = `main` 575 (none added) |
| Middleware permissions | **ALL PASS (52)** |
| NavAI page-access checks | all pass (+5 Packaging-key checks) |
| Overall / Domestic / Import / In-house before vs after (saved snapshot) | **identical** (summaries, every month's rows, gaps) |
| Channel-wise P&L | 0 lines changed in its files |
| Spend reconciliation, packaging ₹/unit vs other tabs | OK · 0 mismatches |
| Access, 54 users | only the 3 admins gain Packaging; everyone else unchanged |
| Phone 360/390/430 | no sideways scroll, 0 taps < 44 px, 0 text < 12 px, 0 KPI tile texts cut |
| Response size (packaging summary) | 912 KB |

Review fixes (11 Dec): Bought vs used on one window (new BigQuery `salesRange` query, ~38 MB, cached 6 h), sign-off option B (unsigned months only), short phone KPI wording, import packaging evidence (`import-bom-packaging.csv`). 2nd round (11 Dec): one approved BigQuery read filled the real "Used" numbers (2 Oct – 30 Nov, 36.7 MB billed). `salesRange` now takes `@start`/`@end` as DATE parameters (end = last packaging-ledger date, no CURRENT_DATE()), runs only from the Packaging tab, is capped at 1 GB and logs one `[bq]` line with bytes billed (`packagingBq.test.js`). After release: open the Packaging tab once and check the Vercel log shows `[bq] … "query":"salesRange"` with `bytesBilled` ≈ 37 MB (0 on a cache hit), and that opening Overall / Domestic / Import shows no such line.
