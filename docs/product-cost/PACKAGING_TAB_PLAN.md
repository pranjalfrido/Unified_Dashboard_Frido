# Product Cost Analysis: "Packaging" tab: plan

Branch `feat/pc-packaging-tab` (worktree `C:/wt-pc-pkg`, from `origin/main` e094e228). Not pushed. Read-only data.

## 0. Rules I build to
- No writes anywhere (BigQuery, Supabase, production). No `sa_key.json` / `.env` / credential file opened or copied.
- Overall / Domestic / Import / In-house tabs and Channel-wise P&L: **numbers unchanged**. Checked by running those
  sources before/after on the same data and comparing every row (must be identical).
- One packaging rate logic: the tab calls the existing `packagingContext` / `monthly` / `rateSeries` in
  `api/_productCostCalc.js` (what `api/product-cost.js` uses today: packaging-ledger weighted rate carried forward →
  `packaging_sku_master.cost_per_unit` → missing; BOM override ignored). No second copy.

## 1. Tab + access
- Source id `packaging`, label "Packaging", after In-house: desktop tab bar (`PC_TABS`), phone source chips and the
  title switcher ("Product Cost ▾ Packaging"), URL `/pnl/product-cost/packaging`.
- New key `pnl:product-cost:packaging` in `api/_permissionMap.js`, `src/permissionTree.js` (Access page → P&L
  Analytics → Product Cost Analysis → "Packaging"). Admins see it; anyone else only once the key is ticked.
- **No one gains or loses access:**
  - the old single key `pnl:product-cost` keeps standing for the *original four* sources only (today it would
    silently become five if `packaging` were just added to `PC_SOURCES`); a separate `PC_LEGACY_SOURCES` list fixes that;
  - `pcSpecsFor({ source: 'packaging' })` → `['pnl:product-cost:packaging']` only (no legacy key);
  - "Channel-wise P&L" is unaffected (the `pnl-channel` rule already ignores every `pnl:product-cost…` key).
- Access diff: every existing user's key set run through the old and the new rules (app: `productCostSources`;
  server: `isAllowed(pcSpecsFor(…))`) → table of who could open what before / after. **Needs the user list — see Q1.**

## 2. API (same route, `source: 'packaging'`)
`runProductCost` gets a `packaging` branch that loads only the shared data (packaging ledger, master, BOM, mapping,
item master, 60-day sales) — no domestic/import ledger. Per SKU goods rate (for "% of goods") comes from the **Overall**
calculation already cached (same numbers the other tabs show). A new pure module `api/_packagingTab.js` builds:

| Section | Content | Source |
|---|---|---|
| a. KPIs | packaging spend (period, mapped + unmapped), avg packaging cost per unit sold (60D, sales-weighted), packaging % of goods cost (sales-weighted), packaging SKUs bought (period), ₹ priced from master only | ledger lines (prepareLines), `packagingFor` |
| b. Materials | one row per packaging SKU: type, name, qty, value (period), current-month rate, previous-month rate, % change, vendors, last bought, source (Ledger / Master), used in N products | `monthly` + `rateSeries` (the existing ones) |
| c. Rate movement | top increases / decreases end month vs previous; monthly trend per SKU | same series |
| d. Cost by product | Sub-category / SKU toggle (codes only, never SKU-master names), packaging ₹/unit, % of goods, components, units sold 60D, > 30% flag | `packagingFor` (the end month) |
| e. Bought vs used | per packaging SKU: BOM-implied use = units sold (last 60 days) × qty_per_unit vs qty bought **dated inside the same 60 days**; difference, %; share of sales with no BOM | sales60, BOM, ledger by date |
| f. Vendor spend | value + share per vendor (period); same packaging SKU from 2+ vendors at different rates highlighted | ledger lines |
| g. Data health (admins + reviewers) | the packaging gap lists **moved** here (see Q2) | existing `bookingChecks` etc. |

Response: summary only (≈ 330 materials × ≤ 12 monthly rates + one row per product code for the end month); trend
per SKU is sent compact (`[[m, rate]]`). Size is measured and reported; target well under 1 MB.

## 3. Desktop / laptop (1920 and 1366)
Same frame as the other tabs (`DeskFrame`, `SecondBar`, `DCard`, `KpiTiles`, scroll tables, search box,
`SearchableMultiSelect`, Download Excel). Filters for this tab: Packaging type, Vendor (+ search). Layout:
KPI tiles → Materials table (full width) → Rate movement + Vendor spend (2 columns) → Cost by product (full width) →
Bought vs used (full width) → Data health. Each table has its own Excel download; the bar's Download Excel exports
the Materials table.

## 4. Phone (360 / 390 / 430)
Per `MOBILE_DESIGN_SYSTEM.md` and the existing Product Cost phone screens: title switcher, source chip "Packaging",
filters in the same filter sheet (period, packaging type, vendor), KPI 2-column tiles (#f4f3ef), card tables with
sticky first column and sideways scroll inside the card, search in the card header, Sub-category / SKU toggle,
rate movement as a compact list → bottom sheet with the monthly trend, Data health admin-only and collapsed.
≥ 44 px tap targets, ≥ 12 px text, no page-level horizontal scroll (checked by script at each width).

## 5. Checks
- Unit tests on small fixtures for every section (`src/pnl/packagingTab.test.js`).
- Reconciliation: packaging spend = packaging ledger total for the period (Purchase lines, qty > 0) minus what the
  existing rules already leave out (debit-note re-bookings, review exclusions) — listed; per SKU packaging ₹/unit
  = the `pack` value the Domestic / Import tabs use for that SKU and month (every SKU compared, mismatches listed).
  **Needs a copy of the ledgers — see Q3.**
- Other tabs unchanged: before/after rows identical for Overall / Domestic / Import.
- Response size measured.
- Screenshots 360 / 390 / 430 phone, 1366 laptop, 1920 desktop → `docs/product-cost/PACKAGING_TAB_REPORT.md`.

## Open questions
1. **Access diff needs the user list.** Without opening `.env` I can't read `user_permissions`. I can prove the rule
   for every key combination (no combination gains or loses), and list real users only if you give me a copy.
2. **Data health: move or copy?** Moving the packaging checks off Overall / Domestic changes what admins see there
   (no numbers change). Copy keeps both.
3. **Data for the reconciliation and screenshots.** No saved copy of the purchase ledgers exists; earlier checks read
   Supabase live through `.env`, which is now ruled out. `_pc_tools/bq-fixture.json` covers only the BigQuery side.
