## Summary

A new desktop layout (screens 1024 px and wider) for every page, plus the number-definition and data fixes that were found while building it. **The new layout is opt-in per user (Profile > "Use new layout", default OFF).** With the switch off, desktop renders as `main` does today; phone and tablet are unchanged (pixel-checked). Nothing is switched on for anyone by this merge.

Why: one consistent shell (sidebar, header, filters, notes, export, skeletons) and denser, clearer pages on laptops, without touching the phone and tablet views that are already live.

This PR also contains a few number changes that apply to **everyone** (listed in section 3). They are definition fixes, not layout.

## 1. What changed by page (new layout unless stated)

- **Overview:** new header and headline card, channel scorecard, "What stands out", Customers and Inventory-snapshot tiles with per-card "Couldn't load this card" + Try again.
- **Sales:** Overall and every channel tab use one template (headline, table, movers, category / best sellers, location, category-by-day). D2C MyFrido / Mobility and Offline sub-tabs narrow every card. Return % tile on every channel; Offline Credit notes tile. **Return analysis** redesigned (Total return % = Cancel + RTO + CIR, Exchange separate, Retained revenue, cancellation timing when `Cancelled_At` exists).
- **P&L:** new headline and Financial view, Product P&L (S&D pill, "Not on Mobility list" rows), Product cost (Domestic, Import, In-house, Packaging; SKU explorer group rows).
- **Ads:** Overall and channel tabs with Orders / Cost per order / Breakeven ROAS, watchlist, campaigns, By product with **Net revenue and Net ROAS columns (new layout only)**.
- **Inventory:** Health (stock-out card now uses 12-month D2C units, ready-to-ship cover, Website vs warehouse, history), Sales & allocation (Momentum 3-vs-3, Where orders ship from), Inward, History.
- **Logistics:** Performance (Forward / Reverse, FASR / RASR delta = rate change) and Cost (B2C, FTL/PTL, 3PL); **Courier allocation** (new page: Overview, Rule proposals, Pincodes, Standards & cost; reads static files `public/alloc/*.json`).
- **Customer:** Intelligence, Support (default month to date) and **Agent Activity** (main's new tab, with sidebar entry, skeletons, per-card errors, View all modal).
- **CN received, Documents, Inbox, NavAI, Profile:** same content in the new shell; Profile gets "Use new layout" and display size controls (admin).
- **Shared shell:** grouped sidebar (rail at 1280 px and below, Ctrl/Cmd+B), header, display scale, Filters drawer, Notes (i), Export menu, View all modal, skeletons, focus ring, partial-day marking ("today, partial"), new logo/favicon (global).

## 2. Rollout (Option A)

Opt-in per user, default off, stored per browser as `localStorage nav.newLayout.<userId>`. Flag off = main on desktop (pixel-diffed at 1366 and 1920 against main; three leaks found and fixed: the category-matrix Export button, the EBO header Export, and the Ads By product Net revenue / Net ROAS columns, which now render only in the new layout). Intended global differences with the flag off: logo/favicon, Profile controls, the number changes in section 3.

## 3. Number-definition changes (apply to everyone)

| Change | Before -> after |
|---|---|
| **D2C net, option C:** D2C net = MyFrido net + Mobility net (Mobility = manager whitelist net); P&L follows through the same helper `api/_d2cNet.js` | Sales 1-19 Dec 2026: Overall net 26.2406 -> 25.9464 Cr; D2C 12.8916 -> 12.5974 Cr. P&L cache 1-15 Dec: D2C 11.0431 -> 10.7717 Cr; Overall 21.9401 -> 21.6687 Cr. November: D2C 22.6163 -> 22.5694 Cr. Gross, return %, other channels unchanged. Details: `PNL_D2C_NET_OPTION_C.md` |
| **Mobility whitelist guard:** a Mobility product not on the whitelist keeps its gross, net 0, labelled "Not on Mobility list" + pill | Two products on the cached range (gross Rs 34,000 and Rs 21,999); see `MOBILITY_WHITELIST_GUARD.md` |
| **FASR / RASR tile delta** = change of the rate (relative %), not of delivery count (desktop; phone keeps the count-based delta, documented) | see `ROUND4_AUDIT_REPORT.md` |
| **Return % tiles:** Cancel % + RTO % + CIR %; Myntra uses main's resolved Returns %; Blinkit / Instamart / Zepto / International "Not available" | see `RELEASE_NOTES.md` |
| **B1 International out of D2C:** International is its own channel (`src/intlSplit.js`, `api/_intlSplit.js`); Overall unchanged | D2C no longer counts International (about -Rs 4,215 for 1-11 Dec); see `B1_APPLIED_REPORT.md` |
| **Credit notes in offline net** (credit-note date); previous-period offline fixed | previous-period Offline change -22.1% -> +1.0% on the 16 Dec cache; see `OFFLINE_CN_REPORT.md` |
| **Momentum** (Inventory Sales & allocation) = last 3 days vs first 3 days | single-day swing removed |
| **Orders = units where no order data** (Amazon Vendor Central, Blinkit, Zepto, Instamart): Orders and AOV | Overall orders 1-11 Dec 1,17,363 -> 1,32,905; see `ORDER_COUNT_CORRECTION.md` |
| **Partial day:** today (IST) is marked and left out of best / lowest / vs-average / What stands out; Support and Agent Activity default to month to date (previous full month on the 1st) | totals unchanged |

## 4. Data / cache changes

- `api/bq.js` **CACHE_VERSION 16**: additive per-D2C-sub-channel fields (`prevBySub`, `prevDailyBySub`, `catPrevBySub`, `subCatPrevBySub`, `skuPrevBySub`, `stateMapBySub`, `cityRowsBySub`, `regionRowsBySub`, `tierRowsBySub`).
- `src/dataCache.js` **DATA_CACHE_VERSION v1 -> v2**: clears saved browser copies once (inventory files gained fields).
- **New nightly 12-month D2C query** (`scripts/inv-d2c365.mjs`, 197.6 MB per run, nightly only, never per request): adds `d2cUnits365` per SKU and `d2cUnits365AsOf` to `inv-data-7d/15d/30d.json`. The stock-out table shows every row (105 on the 12 Dec cache) until the first nightly run fills it.
- **Ads cache E2 fields** (net revenue parts, about +19 MB per run).
- **Return analysis:** reads `Cancelled_At` when present (`cancelTimingAvailable`), `return-analysis` CACHE_VERSION 13.
- Courier allocation reads `public/alloc/*.json`; its nightly build step is written (`docs/alloc/NIGHTLY_STEP.md`) but **not wired into a workflow** in this PR.

## 5. Risks

- Caches built before the merge keep the old numbers until the jobs rerun (D2C net option C, sub-channel fields, ads net revenue, `d2cUnits365`): the app corrects what it can on load and shows labelled placeholders for the rest.
- Support / Agent Activity default is now month to date (main's behaviour kept).
- `SUPABASE_URL` is missing on the Vercel Preview scope (`/api/cogs-monthly` returns 500 on previews).
- NavAI is not redeployed by this merge: its P&L tool shows the old D2C net until the bundle is rebuilt and a canary is deployed (docs updated in this PR).
- Large diff (new layout, new `src/allocation/`, `public/alloc/`, `scripts/alloc/`, docs). API files changed: see `git diff origin/main --stat -- api`.
- **Needs owner decision:** the "Use new layout" switch is shown to admins only (`profile.is_admin`, `src/ProfilePage.jsx`); wider opt-in needs a separate change.

## 6. Rollback

`git revert -m 1 <merge sha>`, then rerun the cache jobs (hourly workflow `Precompute Inventory Cache` with `refresh_cost`) so cache files match the old code. Individual users can also just leave the switch off. Browser data cache version change is harmless on revert.

## 7. Test plan / checks

- `npm test`: 84 files, 783 passed, 5 skipped (tests pinned to the 1-15 Dec cache skip when that window is not on disk).
- `npm run build`: passes (exit 0).
- ESLint (src + api, per file vs `origin/main`): src + api: 504 errors / 62 warnings vs 508 / 62 on `origin/main`; no file has more errors or warnings than on main (`src/App.jsx` 349 / 29 vs 353 / 29).
- Pixel diffs: phone 390 and 360 and tablet 768, flag off and on, vs main head: identical apart from known capture noise. Desktop flag off vs main at 1366 and 1920: identical except the intended items in section 2 (Ads 1366 re-checked after the column gate: only logo and number-driven tiles differ).
- Reports: `docs/responsive/RELEASE_NOTES.md`, `RELEASE_CHECKLIST.md`, `ROUND5_REPORT.md`, `MAIN_COMMITS_IN_NEW_LAYOUT.md`, `LAPTOP_POLISH_REPORT.md`, `PNL_D2C_NET_OPTION_C.md`, `MOBILITY_WHITELIST_GUARD.md`, `OFFLINE_CN_REPORT.md`, `ORDER_COUNT_CORRECTION.md`; after-merge steps: `POST_MERGE_RUNBOOK.md`.
- NavAI docs updated here (docs only): `ENDPOINT_MAP.md`, `repo-scope.json`, `docs/pulse_test_set.csv` (rows 161-173), PULSE_METRICS 65-68, PULSE_PLAYBOOK. NavAI needs a P&L bundle rebuild and a canary redeploy after merge.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
