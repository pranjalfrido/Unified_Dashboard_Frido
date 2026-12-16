# Inventory v7 round — merge + courier wording (agent M part)

*(The Inventory history card (v7.5) section is appended below by the next agent.)*

## Merge (origin/main → revamp/desktop)

- `origin/main` at merge time: **e478d204e6635e8164a0b2149794807743e962ce** (504 commits ahead of d10c324c; includes #148 rollupInventory, #149 inventory_daily_page, #150 Historical inventory section, #151 daily history check, packaging tab work, hourly data-cache commits).
- Merged locally with a merge commit (`0d94660b`), no rebase. Nothing pushed; local `main` still d10c324c.
- Conflicts (4 files) and resolutions:

| File | Conflict | Resolution |
|---|---|---|
| `.gitignore` | both sides added blocks | kept both (our `.alloc_work/`, `.alloc_cache/` + main's `scripts/`, `inv-data*.json`, `inv_8am.json`, `scripts/test-output/`) |
| `src/App.jsx` | `<InventoryPage …>` props | main's new `isAdmin` prop added to our line (kept `v2`, `onStatus`) |
| `src/InventoryPage.jsx` | signature + Health page line | signature has both `v2, onStatus` and `isAdmin`; `<InventoryHealthPage … isAdmin={isAdmin} … v2=…>` |
| `src/inventory/InventoryHealthPage.jsx` | imports; `Inner`/page signatures; props | kept both imports (our `HealthDesktopV2`, `fmtUnitsShort` + main's lazy `HistoryDesktop/HistoryMobile`, `LazyOnView`); `isAdmin` + `v2` on both components |

- **History hook for the new layout:** `InventoryHealthPage` builds `historyNode` (main's existing `HistoryDesktop`, admin only) and passes it to `HealthDesktopV2` (`m.historyNode`), rendered above the cost card. Until the v7.5 card replaces it, new layout shows main's history section; old layout / phone / tablet unchanged (main's code paths).
- Phone/tablet code paths: every phone/tablet file is as on origin/main (no conflict touched them).
- Test fix: `src/customer/customerInsights.test.js` read `public/customer-data.json`, which the hourly job rolls forward (now 1–15 Dec) so 6 tests failed after the merge. Pinned it to a frozen copy `src/customer/fixtures/customer-data-2026-12-12.json` (the file the tests were written against).

### Checks after the merge
- `vite build`: passes. `vitest`: all pass after the fixture pin (the old `pnlAccess` failure no longer fails — main fixed it). ESLint: no new problems (InventoryPage.jsx 5 errors/2 warnings, InventoryHealthPage.jsx 5/4 — identical counts on pre-merge and origin/main versions; `src/inventory/desktop` clean).
- **Phone/tablet captures** (6 pages × 6 sizes = 36) merged tree vs a **clean origin/main checkout** (temp worktree **`C:\wt-main-v7`**, node_modules junction, left in place): **31 identical, 5 differ by 0–37 pixels** (header strip text only: customer 390/768, logistics 844×390, overview 390, sales 390). A re-capture of customer 390/768 on the merged tree is byte-identical to main → anti-aliasing noise, not a change. Captures: `C:\wt-revamp-baseline\mobile_v7_merged` / `mobile_v7_main`.
- **Parity on cached data, merged vs pre-merge** (second temp worktree `C:\wt-pre-v7` = bd94b06e with merged `public/` copied in, so only *code* differs): page text compared old layout and new layout for Overview, Sales, P&L, Ads, Logistics Performance, Logistics Cost, Customer, Customer Support, Inventory Health, Inventory Sales & allocation, Inventory Inward, Courier allocation → **identical in all 12 pages × 2 layouts**. Nothing a revamped page shows changed because of main's changes. Main's `src` changes touch only Inventory Health (history section), Product Cost packaging, mobile header bits and permissions — none feed those pages' numbers.
  - Limits: Cost, Customer, Support and Inward show their local error/loading state in this harness (no live API / Supabase), so for those pages "identical" means the same state; main did not change any of their source files (checked via `git diff --stat`), so parity cannot have moved.
- Courier allocation page numbers: unchanged after merge (page text identical to pre-merge).

## Courier wording (no logic changes)
- Contracts (Standards & cost → Contracts): inactive with an end date → "Inactive since …: decide renew or close" (Urbanbolt, end 2027-01); open-ended → "Inactive since …: decide whether to keep the account" (Swift, SkyAir, Shiprocket). `CourierAllocDesktop.jsx`.
- Rate table, volume-discount-missing reason (Shadowfax case) now ends "…volume discount is not on it: check for credit notes, else send to invoice audit"; other "send to invoice audit" lines unchanged. `allocInsightRules.js`, `alloc.test.js` updated (10 tests pass).
- NavAI: item 51 in `docs/PULSE_METRICS.md` and `frido-data-connector/knowledge/PULSE_METRICS.md` → "last full month's parcels" (was "current Nov parcels") + the invoice-audit and contract wording. Labels only; canary redeploy at release.
- "SepNov" / "Nov" CSV column names left as they are.

## Questions for Suraj
1. Temp worktrees left for you to delete when you like: `C:\wt-main-v7` (clean origin/main) and `C:\wt-pre-v7` (bd94b06e + merged public/). Both have a `node_modules` junction to `C:\wt-revamp\node_modules` — remove the junction first (`rmdir`), do not recursive-delete through it.
2. Until the v7.5 history card lands, the new layout shows main's own history section (old styling) — fine as a stop-gap?
