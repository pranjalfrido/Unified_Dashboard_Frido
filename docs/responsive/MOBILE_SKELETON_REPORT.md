# Mobile loading skeletons (phone and tablet, below 1024 px)

Branch `fix/mobile-skeletons`, from main at abf3cf8c (PR #168). Phone and tablet only. Desktop is untouched: every change is gated by `isPhoneShell()` / `useBreakpoint().isDesktop`.

## What changed

- One shared kit: `src/shell/Skeleton.jsx` (same component as desktop) with a phone variant (`m`).
  - Phone shapes: 2-column tile grid (4 on tablet), chart area, 5 list rows, segment pills, and a "hero" card that has the measured loaded height (556 px phone master trend, 419 px tablet) so the loaded card does not jump.
  - Same states as desktop: soft shimmer (off under `prefers-reduced-motion`), "Still loading. Large range" after 8 s under the card, "Couldn't load this card" + Try again on that card only.
  - Page shells: `MPageSkeleton`, `MSkeletonStack`, `MCardState`, `MListLoading`, `MLoadingLine`, `MReloadVeil`.
  - Header, tabs, filters and date picker render at once; each card fills on its own.
- Reloads (date, filter, toggle, pill change) keep the old content and show a sweep veil below the header (`MReloadVeil`, used by `LoadingOverlay` on phone). The blurred ring spinner is not used on phone.
- Test helper: `setPhoneShell` / `isPhoneShell` in `src/shell/seriesPalette.js`, set by `App.jsx`.
- Failures that used to be a red text line or a global banner are now per-card errors with Try again on Overview (logistics, customer, inventory blocks), Inventory (cost, OOS, history, inward), Customer support (detailed card), Return analysis, Ads (6-month card), P&L Product cost sheets, CN received, Courier allocation, Agent activity.
- NavAI: UI only, no endpoint or metric change, so NavAI needs no update and no canary redeploy.

## Checklist: page / tab / trigger -> skeleton

| Page | Tab / view | Trigger | Skeleton |
|---|---|---|---|
| Overview | main | first load, date change, filter | yes (hero + lists; veil on reload) |
| Overview | logistics / customer / inventory blocks | their own fetch fails | yes (per-card error + retry) |
| Sales | Overall, D2C, EBO, Amazon, Flipkart, Blinkit etc. | first load, date, filters, pills | yes |
| Sales | detail sections (staged /api/bq) | scroll into view | yes (`DetailGate`, phone branch) |
| Sales | Return analysis (D2C) | first load, reload, error | yes |
| P&L | channel P&L | first load, date, channel | yes |
| P&L | Product cost (Overall, Domestic, Import, Packaging) | first load, switch tab | yes |
| P&L | SKU sheet, review sheet, data-health sheet, footer gaps | open sheet | yes (`MListLoading`) |
| Ads | overall, per channel | first load, date | yes |
| Ads | Last 6 months card | load / error | yes |
| Inventory | Health | first load, filters | yes |
| Inventory | Sales and allocation | first load | yes |
| Inventory | Inward | first load, reload | yes |
| Inventory | OOS loss entry row and sheet | open | yes |
| Inventory | Cost card, Historical inventory | load / error | yes |
| Logistics | Performance analytics | first load, filters | yes |
| Logistics | Cost analytics (B2C, B2B, FTL/PTL, 3PL) | first load, tab, date | yes |
| Logistics | Courier allocation | first load (30 to 60 s note) | yes |
| Logistics | CN received | first load | yes (verified by unit test and code path; local capture only reaches the error card) |
| Logistics | Performance "Reverse" tab | n/a | no, the tab does not exist on phone |
| Customer | Intelligence (Overview, Acquisition, Retention, Behaviour, Segments, Discounts) | first load, tab, date | yes |
| Customer | Support, detailed card | first load, open | yes |
| Customer | Agent activity | first load, error | yes |
| Customer | map | open | yes ("Loading map" skeleton) |
| COGS | ledger | first load | yes |
| COGS / Packaging BOM | load failure | error | no, stays a status banner (not a card) |
| Packaging BOM | first load | first load | yes |
| Profile | activity, team, tabs | first load | yes |
| Live users sheet | open | open | yes |
| Notifications, Feedback, CN module, Logistics ledger | list | open | yes (via `LoadingLine`) |
| Documents | launcher | n/a | no, static launcher cards, nothing loads |
| NavAI | chat | reply | no, typing dots belong to chat |
| Purchase ledger | embed | open | no, content is an iframe |
| Boot screen | sign-in | app start | no, no layout exists yet |
| In-house product cost | text | n/a | no, static text |

Inline value shimmers (`src/responsive/Skeleton.jsx`) are kept inside cards as in-card placeholders.

## Screenshots

`docs/responsive/mobile_skeleton_shots/` (throttled: each API call held 12 s, shot at 2.5 s, 390 px). `pair_*.png` is main on the left and this branch on the right for 16 pages. Extras: `x_still_loading_8s`, `x_error_card` (every request 500: one card shows the error), `x_tablet_768_loading` and `_before`.

## Pixel diffs (cached API on 3020, fake clock 12 Dec 2026 10:00 IST, DPR 1.5)

Loaded state, main vs this branch, 41 routes x 390 / 360 / 768 x admin and asha (246 images): 228 identical, 18 different.

- 3 routes (Agent activity, CN received, Courier allocation) differ only because the local read-only API has no route for them, so both trees capture an error state. Main shows red text, the branch shows the new error card. That is the intended change, not a loaded-state difference.
- `ads/CRED` (3 images): about 1,150 pixels of a chart line under the bottom nav. Main compared with main on re-runs gives the same difference on a random subset, so it is chart-animation noise, not this branch.
- No other loaded-state differences.

Desktop 1366, admin, new layout and old layout (84 images): differences were small chart-curve pixels (3PL, FTL/PTL, Inward, Sales allocation, Import, Packaging) and the Profile team block (main caught in its loading state, branch already loaded). They move between runs and none sits on a changed file (the desktop Profile code is unchanged), so they are timing and animation noise. No layout shift anywhere. Data files are the same in both trees (same commit).

## Tests, lint, build

- `npx vitest run`: 843 passed, 3 failed. The same 3 fail on main (`navaiPnlConsistency.test.js` x2, `sales/desktop/subTabs.test.js` x1). New tests in `src/shell/skeleton.test.js` (phone shapes, phone-shell flag, veil, reduced motion).
- `npm run build`: passes.
- ESLint on touched files: no file worse than at main.

## Not verified

- CN received loading state in a browser (Supabase is blocked in the local setup); covered by unit test and code reading.
- Real-network timing on a physical phone.
