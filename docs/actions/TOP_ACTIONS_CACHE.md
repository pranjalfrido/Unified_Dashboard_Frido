# Overview "Top actions" from the hourly cache

Review item 2 (24 Dec 2026): the Overview Top actions must not depend on which pages were opened. They used to merge cards that pages published to a session store; that merge is gone from Top actions (pages still publish, harmlessly).

## What is built

`node scripts/generate-actions-summary.mjs` (reads `public/*.json`, writes `public/actions-summary.json`; no SQL, no network, no credentials) runs the **same pure rule builders the pages use** on the cache files the hourly job already wrote, so the numbers on a card match the page it links to.

File shape: `{ asOf, generatedAt, actions: [...], coverage: { included: [page...], missing: { page: reason }, notes: { page: text } } }`.
Each action is the builder's own object (`id, page, severity, problem, why, action, owner, impactInr, perm, nav`) plus `_from` (page key) and `_range` (what it was computed on; when the source file is more than 3 h old at build time the label says `cache of 22 Dec 13:52 IST`). The button is reduced to a link to the page (export buttons hold row functions and cannot be stored). `asOf` = the `asOf` of `sales-data.json`.

## What each cache file feeds

| Page key | Cache file(s) | Builder |
|---|---|---|
| inventory-health | `inv-data-7d.json` (+ `oos-data.json` for the OOS-based cards) | `buildHealthActions` (locations via `warehouseRows`, dead stock without Spare Parts) |
| website | `inv-data-7d.json` | `buildWebsiteActions` (Regular-facility stock, no filters) |
| inventory-oos | `oos-data.json` (latest view, stocked SKUs) | `buildOosActions` |
| logistics | `logistics-data-forward.json` (the page's default), else `logistics-data.json` | `buildPerfActions` |
| customer | `customer-data.json` (view with the latest end) | `customerActionCtx` + `buildCustomerActions` |
| sales-returns | `return-analysis-data.json` (latest view) | `buildReturnAnalysisActions` |
| sales | `sales-data.json`, `inv-data-7d.json` | `salesActionsFor` (moved verbatim to `src/sales/salesActionsFor.js`, re-exported from `useSalesActions.js`, so Node can load it) |
| courier-allocation | `alloc/overview.json`, `alloc/cost.json`, `alloc/meta.json`, `alloc/rules_fwd.json` | `buildAllocActions` |

Cards that appear on two pages with one id (Health and OOS share `inv-oos-reorder`): the first page in the table wins.

## Not in the cache (listed in `coverage.missing`, cards stay on their own page)

| Page | Why |
|---|---|
| customer-support | Support tickets are read live from the support API. |
| ads | The cards read a model the page builds in the browser (campaign status, break-even per product from the P&L snapshot). |
| pnl, pnl-product-cost | Margin rows / Product Cost facts are assembled in the browser from the P&L snapshot plus the COGS and S&D sheets. |
| logistics-cost | The cards read aggregates (courier, lane, like-for-like) the page computes in the browser from `logistics-cost-data.json` for the chosen months. |
| inventory-inward | Reads the `/api/inward` answer for a chosen range; `inward-data.json` has a different layout. |
| inventory-incoming | Late open POs come from a live request. |
| inventory-sales | Flows the page derives in the browser from `sales-alloc-data.json` for the chosen range. |

A page whose build throws is added to `missing` with the error; the file is still written. `coverage.notes.sales`: channel-drop and SKU-mover cards need the previous period's own sales response, so the file carries only the current-period sales cards; the Overview adds the rest live (and, when it computes its own sales cards, ignores the file's `sales` cards).

## How the Overview reads it (`src/overview/desktop/useTopActions.js`, `src/actions/summaryActions.js`)

1. Load `/api/actions-summary` (`authFetch`, no-store) once per page load; the server returns only this person's cards.
2. Use it only if its `asOf` is not more than 6 h older than the Overview's sales data `asOf` (or than now when the data has none); a missing file, failed load or old file means the live cards only, no error.
3. Drop cards of pages in `coverage.missing`; merge with the Overview's own live cards (sales, stock, Needs attention). Same id in both: the live one wins.
4. Access filtering on read: `topActions(list, 5, can, topPerOwner)` keeps a card only if the person holds one of its `perm` keys.
5. Rank by severity, then ₹ impact, at most 2 cards per owner team (`ACTION_RULES.topPerOwner`).

Desktop (`OverviewDesktopV2.jsx`) and phone (`App.jsx`, `topActionsM`) call the same `useTopActions` with the same arguments, so both show the same cards in the same order (test: `src/actions/actionsSummary.test.js`).

Server access (24 Dec review): the raw file `public/actions-summary.json` is **admin only** in `api/_permissionMap.js`, exactly like `alerts-data.json`: no session gets 401 from the middleware, a non-admin is refused, only the server (cron secret) and admins can read it. The browser never reads it. It reads **`/api/actions-summary`** (`api/actions-summary.js`, route key `overview`), which checks the session (no token: 401, bad token: 401, inactive: 403), reads the file server-side from the CDN with the cron secret, keeps only the cards whose `perm` key the person holds (admins: all; a card without `perm`: everyone) and answers `no-store`. A missing or broken file answers 503 and the Overview then shows its own live cards. Tests: `src/actionsSummaryApi.test.js`.
Why the file is still committed: the function cannot read the hourly job's runner disk, and Vercel serves only what is in the repo, so the hourly job commits it like every other cache file (`scripts/commit-data-cache.mjs`, only when its content changed). It lives under `public/` only because that is where the job writes and the middleware gates; nobody but an admin can fetch it from the site.

## Refresh

`.github/workflows/precompute-inventory.yml`: step "Build Top actions summary" runs after the last cache-generating step and before the commit step, `continue-on-error: true`. `scripts/commit-data-cache.mjs` lists `actions-summary.json` in `DATA_FILES` (committed only when its content changed apart from timestamps). The generated file is not committed by hand.

## Run it

```
node scripts/generate-actions-summary.mjs [--public public] [--out public/actions-summary.json]
```
It prints the count per page, the included pages and the missing pages. `buildSummary(files, { now })` is exported for tests.
