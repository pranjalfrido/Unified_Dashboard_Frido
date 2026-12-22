# Courier allocation, phone view (fix/mobile-courier-allocation)

Compare link: _(the coordinator fills this in)_
Preview link: _(the coordinator fills this in)_

Built from `courier_alloc_handoff/COURIER_ALLOC_MOBILE_PROMPT.md` and the mockup (`.html` + `.png`), on top of fix/mobile-parity (8c73d737). Phone and tablet only (below 1024 px, and phone landscape); desktop is untouched.

## Summary
1. New `src/allocation/CourierAllocMobile.jsx` plus `allocMobileModel.js` (pure view-models, 28 unit tests with the desktop data) and `src/allocation/mobile/` (Overview, Rules, Pincodes, Standards, Account, rule sheet, full-screen lists).
2. All five views (Overview, Rules, Pincodes, Standards, Account full screen), each for Forward and Return pickups; header, chips, underline sub-tabs, filter sheet, ⋯ menu, rule sheet (Copy pincodes / Copy rule), contract sheet, "Show all" lists with search and sort.
3. Read-only. Same files as desktop (`public/alloc/*.json`), same filters, same numbers (table below). Same access gate as desktop (App's `hasCostAccess`); the desktop has no finer keys, so none are added.
4. Per-card skeleton and per-card "Couldn't load this card" + Try again; the existing phone skeleton kit is used for the first load.
5. Number format: totals in Cr / L / K (₹12.4 L, ₹1.86 Cr, 66.1 K), per-unit values in whole rupees (₹98 a parcel), one format per column.
6. One routing change in `src/CourierAllocationPage.jsx`: the default export is a small wrapper that renders the phone view below 1024 px and the unchanged old page otherwise (the old page body is renamed `CourierAllocationOld`; a plain early return would break the hook order). Desktop new layout does not go through this file. 1366 px: full-page screenshot of `/logistics/courier_allocation` pixel-identical (0 differing pixels) against a throwaway worktree of 8c73d737.

## Mockup vs build (compact shots in `courier_alloc_shots/`, mockup left, build at 390 right)
| Screen | File | Matches | Differs |
|---|---|---|---|
| 1 Overview | `1_overview_mockup_vs_build.jpg` | header, chips, sub-tabs, master card (hero, 12 bars, account mix, 4 tiles), What stands out, What to change this week, Alerts, Account health | window average line is the real sentence; no bottom-nav tile highlight difference |
| 2 Rules | `2_rules_mockup_vs_build.jpg` | Proposed rules with chips, Needs a courier OK first, row effect + cost | extra card "Recommended courier changes" (in the prompt, not drawn in the mockup) |
| 2b Rule sheet | `2b_rule_sheet_mockup_vs_build.jpg` | title, from → to · warehouse · Sure/Likely, Today vs Suggested, 2×2 effects, Why, ClickPost rule, buttons, read-only note | Today/Suggested show today's share and the change, not absolute returns % / days / ₹ (not in the data); sheet scrolls on a short screen |
| 3 Pincodes | `3_pincodes_mockup_vs_build.jpg` | check box, toggles, tiles, rule link, Better with another courier, Why parcels come back, wrong warehouse + "What to do" | "Against the standard" row is "Against normal returns" (Problem / Normal pill) |
| 4 Standards | `4_standards_mockup_vs_build.jpg` | segment toggle, good/acceptable/replace bars + legend, Rate card, Volume discounts with marker, Contracts | Pickup tab has no bands in the data |
| 5 Account | `5_account_mockup_vs_build.jpg` | back, hero + change, 12 bars (hatched part month), 4 tiles, Could get more parcels, Rules that move parcels away | change shown in the sub-line (kit summary mode has no ▲▼ slot) |

Other shots: `rev_390.jpg` (Return pickups, 4 tabs), `fwd_360.jpg`, `fwd_768.jpg`, `sheets_lists_360.jpg` (rule, filter, contract sheets, Alerts and Rules lists), `first_load_390.jpg`, `tab_loading_and_error_390.jpg`. Every screen, sheet and list was also captured at 390, 360 and 768 (loaded; loading for first load and per tab; error for rules, pincodes, standards); no horizontal scroll at any width.

## Number check (phone 390 vs desktop 1366, same data, no filters)
| Item | Desktop | Phone | Same? |
|---|---|---|---|
| Headline: forward parcels a month | 2.20 L | 2.20 L | yes |
| Tiles: COD returns / Prepaid returns / Same-day pickup / Local share | 24.0% / 2.1% / 78% / 33% | 24.0% / 2.1% / 78% / 33% | yes |
| Proposal 1 (Delhi → rest of India, up to 2 kg) | 14 fewer returns · ₹5.4k cheaper | −14 returns · −₹5.4 K | yes (format) |
| Proposal 2 (Bengaluru → North-East & J&K) | 3 fewer returns · ₹1.0k | −3.3 returns · −₹1.0 K | yes (phone keeps one decimal below 10) |
| Proposal 3 (Pune → same region) | 105 fewer returns · ₹1.29 L | −105 returns | yes; ₹ in the sheet |
| Week total | 6 changes | 6 changes · −134 returns · −₹1.5 L | yes (₹1.46 L on desktop, ₹1.5 L in the phone's one-decimal L) |
| Pincode group 1 (far warehouse) | 19 near Delhi, 334 / 373 | 19 near Delhi, 334/mo, +373 returns/yr | yes |
| Pincode group 2 | 29 near Delhi, 1,349 / 368 | 29 near Delhi, 1.3 K/mo, +368 | yes (1,349 = 1.3 K) |
| Courier 1 Bluedart B2C (rate card / invoice / gap) | ₹103.2 / ₹98.2 / −4.8% | ₹103 / ₹98 / −4.8% | yes (whole rupees) |
| Courier 2 Bluedart Air | ₹69.3 / ₹66.7 / −3.8% | ₹69 / ₹67 / −3.8% | yes |
| Courier 3 ElasticRun SDD/NDD | ₹60.8 / ₹60.9 / +0.1% | ₹61 / ₹61 / +0.1% | yes |
| Contract 1 Urbanbolt | Jan 2027, fuel 10% | ends Jan 2027 · Fuel 10% | yes |
| Account Bluedart B2C | 88.5 K a month (data), COD 23.8%, invoiced ₹98.2 | 88.5 K, 23.8%, ₹98 | yes |

Two decimals of L / one of K are the only rounding changes (owner format rule); the underlying numbers are the same fields. Account page on desktop could not be opened by the script (click target), so its values were read from the same account file with the desktop formatters.

## Visual QA
| Check | 390 | 360 | 768 |
|---|---|---|---|
| Horizontal page scroll | none | none | none |
| Text cut off / overlapping | none (long names clamp to 2 lines, chip rows scroll) | none | none |
| Skeleton per card / per-card error + Try again | yes | yes | yes |
| Tap targets (rows, buttons) | ≥ 44 px | ≥ 44 px | ≥ 44 px |
| Input font size | 16 px | 16 px | 16 px |
| No inner scroll (page body) | yes | yes | yes |

## MOBILE_DESIGN_SYSTEM §5 checklist
- [x] Uses MobilePageHeader (App's bottom bar stays; App's own page bar is hidden for this page, see kit gaps)
- [x] All filters through FilterSheet
- [x] Top of page = MasterTrendCard (summary mode: Overview, Return pickups overview, Account)
- [x] Lists mapped per §3; no donuts, no wide tables
- [x] Palette, type scale, glow, borders per §1 (greens; red only for bad; amber only for Watch / Likely / Medium / Waiting)
- [x] No resize on touch; no horizontal page scroll (chip rows scroll sideways inside a card, like the kit)
- [x] Numbers identical to desktop
- [x] Laptop 1366 unchanged (0 differing pixels)
- [x] Screenshots at 390 / 360 / 768 (SE and Pixel are covered by 360 / 390; phone landscape not captured)

## Tests, build, lint
`npx vitest run`: 101 files, 856 passed, 9 skipped (one earlier run showed 4 unhandled "errors" with no failing test while other servers were busy; the re-run was clean). `npm run build` passes. ESLint on `src/allocation` and `CourierAllocationPage.jsx`: no errors.

## Kit gaps for after
1. App draws its own phone bar for this page (title "Courier Allocation" + back). The view hides it with a style rule for `.topnav[data-page="courier-allocation"]`. Proper fix: App returns null for this page on phone (like Pulse) or feeds the header through a control object; that also brings back Notifications and Live users in ⋯.
2. MasterTrendCard summary mode has no ▲/▼ slot (Account view uses `deltaText`).
3. No shared Good / Watch / Replace pill, good-acceptable-replace stacked bar, progress bar with marker, or hatched month bars; local versions are in `allocation/mobile/Parts.jsx`.
4. HeaderMonthPill has a "Billing months" label, so the window pill is a local button with its own label.
5. Account view is not on the browser history stack (sheets and full-screen lists are); Android Back leaves the page.

## Waiting for OK
- Today vs Suggested tiles: the data has no absolute returns % / days / ₹ per parcel for a rule, only today's courier share and the change per moved parcel. Built that way instead of inventing values.
- "Against the standard" on Pincodes: no per-pincode standard band exists; shown as "Against normal returns" with Problem / Normal.
- Pickup tab of "How each courier measures up": no good/replace bands in the data; bar plus Replace only below 60% (the desktop's red line).
- Good / Watch / Replace for an account: Replace at 20% of volume rated replace (desktop's red line), Watch at half of that or on the desktop's other red rules. Confirm these lines.
- Sure / Likely: Sure = How sure High, Likely = Medium and Low. The filter sheet keeps High / Medium / Low like desktop. Alert chips High / Medium / Low stand for desktop Critical / Watch / Info.
- Left out of the phone view (not in the mockup or prompt): desktop's "What stands out" on Pincodes and Standards, the zone × weight standards grid, the "If proposals go live" volume-discount note, per-card exports.
- Return pickups: accounts are not tappable and reverse rules have no Copy buttons (same as desktop).
- Not changed (outside scope): App.jsx, shared kit files.
