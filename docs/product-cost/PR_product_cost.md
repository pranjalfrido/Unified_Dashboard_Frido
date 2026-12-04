# P&L → Product Cost Analysis (preview), per-source access, background-request gating

Branch `feat/product-cost-analysis` → `main`. 47 commits on `origin/main` `2d1a8cf4` (rebased 4 Dec 2026, after the date fix #102), 55 files.
**Display only:** the P&L still uses `product_cogs_monthly`; nothing here changes a P&L number, and the P&L
before/after below is identical.

## What changed
**New page, P&L → Product Cost Analysis** (`/pnl/product-cost/<overall|domestic|import|inhouse>`):
- COGS per SKU from the uploaded purchase ledgers: domestic, import landed cost (goods + duty + freight + CHA, linked
  to shipments by rule L1/L2/L3), packaging BOM and the direct-expense band.
- Sections: KPI tiles, needs attention, the SKU cost explorer (sub-category → SKU), cost movement, vendor savings,
  import shipments and duty, data health, and the SKU drawer.
- Laptop and phone (below 1024 px, own layout). A "Preview · not used in P&L yet" strip on every view.
- **API:** `api/product-cost.js` (+ `_productCostCalc.js`, `_importCostCalc.js`). It reads the three purchase-ledger
  tables with the caller's own login (RLS), and three BigQuery results (mapping, item master, 60-day sales) with a
  6-hour cache.
- **Config:** `src/config/cogsBands.js`, `importCost.js`, `productCostVendors.js` (Suraj's decisions, 2–3 Dec).

**P&L header on the phone:** the title opens a "Switch to" menu listing the P&L pages the person can open
(`src/pnl/pnlPages.js`, shared with the sidebar flyout). Channel-wise P&L is otherwise unchanged.

**Access** (Profile → Team members → chips):
- P&L Analytics is now its own card with two sub-sections: **Channel-wise P&L** (13 keys, unchanged) and **Product
  Cost Analysis**, with new keys `pnl:product-cost:overall | domestic | import | inhouse`.
- **Enforced in `api/_permissionMap.js`:** `/api/product-cost` needs the key of the requested source; Data health
  lists are admin only. The channel P&L routes now use `pnl-channel`, so a Product Cost key never opens channel P&L
  data.
- `api/product-cost.js` checks the same rule itself, and leaves Data health out for non-admins.
- **Front end:** only the pages and source tabs the person can open are shown.
- No existing user gains or loses anything (45 users checked against production, read-only).

**Background requests** (`src/fetchGate.js`):
- The first-load sales query and the alerts bell are sent only to people who can open a page that uses them.
- A refused request (403) never shows the red banner.
- Channel-only, inventory-only and admin request lists are identical to main.

**Shared components** got optional props only, so other pages are unchanged:
- `MobilePageHeader`: `switcher`, `chip.dim`;
- `KpiTile` / `MasterTrendCard`: `deltaText`;
- `SearchableMultiSelect`: `selectedText`.

## How it was checked
Details: `docs/product-cost/RELEASE_CHECKS.md`, `docs/PNL_ACCESS_REPORT.md`, `docs/PRODUCT_COST_REPORT.md`.

| Check | Result |
|---|---|
| Unit tests | 241 / 241 |
| Build, lint (changed files) | pass; no new lint problems. `App.jsx` 379, `ProfilePage.jsx` 7, `inventory/theme.jsx` 9, `profileShared.js` 1: the same as main. |
| Middleware permission check | ALL PASS (48 routes / files), incl. Product Cost per source |
| 45 real users, before / after access (read-only, in memory) | 0 differences |
| P&L before / after, 1–30 Nov 2026, Overall / D2C / Amazon | 1,003 / 2,648 / 2,183 figures identical |
| Network log as Domestic-only, channel-only, inventory-only, admin | only allowed requests; the last three identical to main |
| Laptop pages (Product Cost, admin) vs the approved build | pixel-identical; phone checklist 70 / 70 |

## How to revert
- **Code:** `git revert -m 1 <merge commit>` and deploy. No database migration is part of this PR.
  - `docs/product-cost/ledger-rls.sql` is **not applied** by it.
- **Access:** nobody holds a `pnl:product-cost:*` key today. If keys were granted after the merge, a revert leaves
  those rows in `user_permissions` unused; delete them only if wanted.
- **`api/_permissionMap.js`:** a revert restores `pnl*`.

## What to watch after the deploy
- **Vercel logs for `/api/product-cost`:**
  - response time: the first load per source is the slow one (the 10-minute cache warms); later loads are cached;
  - 4.5 MB response limit: summaries are end-month only;
  - memory.
- **Would-deny log** (`/api/permission-denials`, admins): no new denials on `/api/bq`, `pnl-data*.json`,
  `cogs-monthly`, `cat-daily` for channel P&L users (`pnl-channel` must match their keys).
- **BigQuery:** `/api/product-cost` adds ~36 MB per 6 hours per server instance (three cached reads).
- **Repo is private:** a datateam-authored merge deploys with the next bot cache commit, or redeploy manually.

## Before granting anyone a Product Cost key
1. **NavAI:** the connector must not count `pnl:product-cost:*` as channel P&L access.
   - Branch `fix/navai-product-cost-access` (not deployed).
   - Merge it, then do a canary redeploy of NavAI; merging alone does not redeploy the connector.
2. **Ledger RLS:** review and apply `docs/product-cost/ledger-rls.sql`, then `ledger-rls-step2.sql`.
   - Step 1 revokes anon `EXECUTE` on the upload RPCs. Its anon-read part already holds in production (checked
     4 Dec).
   - Today **every logged-in user** can read all three ledgers through the Supabase API (policy "Authenticated users
     can read", and the `FOR ALL` write policy also covers reads).
   - After step 2, only active admins and Product Cost key holders can read them. Writes and the RPCs are unchanged.
   - This is not needed for the page to work: admins read every row either way.

## Open items (from the report)
- `DUTY_EXEMPT_SKUS` (wheelchairs) to confirm.
- Mapping fixes: FR-CNCBCW-B1, AWS shoes, FR-SRM-R1.
- Five Toe Socks June shipment charges.
- The March 2026 import export.
- Date fix: done. #102 went live 4 Dec 06:36:58 UTC; the three ledgers were restored with the Tally dates (every
  stored voucher checked against the Tally exports), and `PARSER_DATE_FIX_AT = '2026-12-04T06:36:58Z'`, so no row is
  shifted.
