# Courier allocation, phone view (fix/mobile-courier-allocation)

Compare link: _(the coordinator fills this in)_
Preview link: _(the coordinator fills this in)_

Built from `courier_alloc_handoff/COURIER_ALLOC_MOBILE_PROMPT.md` and the mockup (`.html` + `.png`), on top of fix/mobile-parity (8c73d737). Phone and tablet only (below 1024 px, and phone landscape); desktop is untouched.

## Summary
1. New `src/allocation/CourierAllocMobile.jsx` plus `allocMobileModel.js` (pure view-models, 28 unit tests with the desktop data) and `src/allocation/mobile/` (Overview, Rules, Pincodes, Standards, Account, rule sheet, full-screen lists).
2. All five views (Overview, Rules, Pincodes, Standards, Account full screen), each for Forward and Return pickups; header, chips, underline sub-tabs, filter sheet, ⋯ menu, rule sheet (Copy pincodes / Copy rule), contract sheet, "Show all" lists with search and sort.
3. Read-only. Same files as desktop (`public/alloc/*.json`), same filters, same numbers (table below). Same access gate as desktop (App's `hasCostAccess`); the desktop has no finer keys, so none are added.
4. Per-card skeleton and per-card "Couldn't load this card" + Try again; the existing phone skeleton kit is used for the first load.
5. Labels are the desktop's own: How sure = High / Medium / Low (`sureClass`), alert severity = Critical / Watch / Info (`SEV`), account flags = the desktop's red lines only (`rtoRed`, `pickupRed`, `replaceRed`). No phone-only Good / Watch / Replace, Sure / Likely or High / Medium / Low-for-severity.
6. Number format: totals in Cr / L / K (₹12.4 L, ₹1.86 Cr, 66.1 K), per-unit values in whole rupees (₹98 a parcel), one format per column.
7. One routing change in `src/CourierAllocationPage.jsx`: the default export is a small wrapper that renders the phone view below 1024 px and the unchanged old page otherwise (the old page body is renamed `CourierAllocationOld`; a plain early return would break the hook order). Desktop new layout does not go through this file. 1366 px: full-page screenshot of `/logistics/courier_allocation` pixel-identical (0 differing pixels) against a throwaway worktree of 8c73d737 (re-run 22 Dec after the changes below: still 0, two runs).
8. The page draws its own phone header below 1024 px (no style hack): see "App.jsx change". Android / browser Back closes the Account view (and a sheet or Show-all list above it) before leaving the page.

## Mockup vs build (compact shots in `courier_alloc_shots/`, mockup left, build at 390 right)
| Screen | File | Matches | Differs |
|---|---|---|---|
| 1 Overview | `1_overview_mockup_vs_build.jpg` | header, chips, sub-tabs, master card (hero, 12 bars, account mix, 4 tiles), What stands out, What to change this week, Alerts (Critical / Watch / Info), Account health (red "N% replace" pill only where the desktop draws it red) | window average line is the real sentence; no bottom-nav tile highlight difference |
| 2 Rules | `2_rules_mockup_vs_build.jpg` | Proposed rules with chips (All / High / Medium / Low / COD / Prepaid), Needs a courier OK first, row effect + cost | extra card "Recommended courier changes" (in the prompt, not drawn in the mockup) |
| 2b Rule sheet | `2b_rule_sheet_mockup_vs_build.jpg` | title, from → to · warehouse · High / Medium / Low, Today vs Suggested (caption "Change per parcel moved"), 2×2 effects, Why, ClickPost rule, buttons, read-only note | Today/Suggested show today's share and the change per parcel moved, not absolute returns % / days / ₹ (not in the data; owner approved 22 Dec); sheet scrolls on a short screen |
| 3 Pincodes | `3_pincodes_mockup_vs_build.jpg` | check box, toggles, tiles, rule link, Better with another courier, Why parcels come back, wrong warehouse + "What to do" | "Against the standard" row is "Against normal returns" (Problem / Normal pill; owner approved) |
| 4 Standards | `4_standards_mockup_vs_build.jpg` | segment toggle, good/acceptable/replace bars + legend, Rate card, Volume discounts with marker, Contracts | Pickup tab has no bands in the data (owner approved: measure without bands, red only below the desktop's 60% line) |
| 5 Account | `5_account_mockup_vs_build.jpg` | back, hero + change, 12 bars (hatched part month), 4 tiles, Could get more parcels, Rules that move parcels away | change shown in the sub-line (kit summary mode has no ▲▼ slot) |

Shots refreshed 22 Dec (390 / 360 / 768 loaded; loading re-captured for Overview, Rules, Standards, Account; per-tab loading / error shots `tab_loading_and_error_390.jpg` and `first_load_390.jpg` are from the earlier run, their header and cards did not change). Other shots: `rev_390.jpg` (Return pickups, 4 tabs), `fwd_360.jpg`, `fwd_768.jpg`, `sheets_lists_360.jpg` (rule, filter, contract sheets, Alerts and Rules lists), `first_load_390.jpg`, `tab_loading_and_error_390.jpg`. Every screen, sheet and list was also captured at 390, 360 and 768 (loaded; loading for first load and per tab; error for rules, pincodes, standards); no horizontal scroll at any width.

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
- [x] Uses MobilePageHeader (App's bottom bar stays; App no longer draws its own page bar for this page, see App.jsx change)
- [x] All filters through FilterSheet
- [x] Top of page = MasterTrendCard (summary mode: Overview, Return pickups overview, Account)
- [x] Lists mapped per §3; no donuts, no wide tables
- [x] Palette, type scale, glow, borders per §1 (greens; red only for bad; amber only for Watch alerts and Waiting)
- [x] No resize on touch; no horizontal page scroll (chip rows scroll sideways inside a card, like the kit)
- [x] Numbers identical to desktop
- [x] Laptop 1366 unchanged (0 differing pixels)
- [x] Screenshots at 390 / 360 / 768 (SE and Pixel are covered by 360 / 390; phone landscape not captured)

## Tests, build, lint
`npx vitest run`: 102 files, 919 passed, 9 skipped (22 Dec). `npm run build` passes. ESLint on `src/allocation`, `CourierAllocationPage.jsx`, `src/shell/phoneHeaderExtras.js`: 0 errors, 0 warnings; `src/App.jsx` unchanged at 349 errors / 29 warnings (all pre-existing).

## App.jsx change (the only shared-file edit)
- `src/App.jsx`, `Topnav`: `ownsHeader = page === 'courier-allocation' && (width < 1024 || phone landscape)`. When true, Topnav returns only the Alerts and Live-users sheets (no header), the same way `page === 'ask'` (Pulse) returns null. A small effect publishes Notifications (count, open) and, for admins, "Live users (N)" through the new `src/shell/phoneHeaderExtras.js` (tiny external store); the page reads them with `usePhoneHeaderExtras()` and puts them in its own ⋯ menu (Notifications first, Live users after the page items, Send feedback is built into MobilePageHeader). Checked in the browser at 390 and 768: ⋯ shows Notifications (0), Data window, Live users, Export, Send feedback.
- The injected `.topnav[data-page="courier-allocation"]` style is gone. Diff: +19 lines in App.jsx (import, `ownsHeader` + effect, one early return), eslint count unchanged (349 errors / 29 warnings before and after, all pre-existing).

## Back button
- `src/allocation/allocHistory.js`: opening the Account view pushes a history entry (`caAccount`); popstate closes it; the ‹ button calls `history.back()` so the stack stays consistent; closing any other way drops the entry. Sheets (BottomSheet) and Show-all lists (FullScreenList) already push their own entries and stack above it, so Back closes the top layer first. Opening an account from a Show-all list first pops the list's entry (`afterListClosed`), so the list's entry is not left behind.
- Tests: `allocHistory.test.js` (jsdom, 5 cases: Back closes account and stays on the page; ‹ goes through history; other close drops the entry; sheet on top closes first, then the account; account from a list). Browser script (390, Playwright `page.goBack()`): Overview, open account, Back: back on Overview, still `/logistics/courier_allocation`. ‹: same. Rules tab, open rule sheet, Back: sheet closed, still on Rules. Account, open rule sheet inside it, Back: sheet closes, account stays; Back again: account closes. Show all accounts list, tap an account, Back: account closes, page stays (the list does not come back; Back goes to the screen under it, Overview). All 13 checks PASS.

## Kit gaps for after (also in RELEASE_CHECKLIST.md, "After release")
1. Move the local pill, good/acceptable/replace stacked bar, progress bar with marker and hatched month bars (`src/allocation/mobile/Parts.jsx`) into the shared phone kit (`src/responsive`).
2. Add a delta slot (▲/▼) to MasterTrendCard summary mode (Account view uses `deltaText`) and a multi-line sub clamp to CompactRankRow.
3. HeaderMonthPill has a "Billing months" label, so the window pill is a local button with its own label.

## Owner decisions (22 Dec) and what remains
- Approved as built: per-parcel Today vs Suggested tiles (now captioned "Change per parcel moved"), "Against normal returns" with Problem / Normal, Pickup measure without bands.
- Good / Watch / Replace, Sure / Likely, alert chips: removed as phone-only; now the desktop's own labels and functions (see Summary 5). Tests: `phone and desktop flag the same accounts, same labels` runs every active account through the phone model and the desktop's `rtoRed` / `pickupRed` / `replaceRed`, checks `How sure` labels / tones against `sureClass`, `ALERT_LABEL` equals `SEV`, and `alertRows` equals the desktop's `overviewAlerts`.
- Left out of the phone view (not in the mockup or prompt): desktop's "What stands out" on Pincodes and Standards, the zone × weight standards grid, the "If proposals go live" volume-discount note, per-card exports.
- Return pickups: accounts are not tappable and reverse rules have no Copy buttons (same as desktop).
- Mockup mismatches left: none beyond the table above (all approved). Phone landscape not captured.

## Visual QA error states (22 Dec 2026)

Shots: `docs/responsive/courier_alloc_shots2/` (script `.ca/err4.mjs`: the allocation JSON file is aborted or held for 90 s through request interception; source unchanged). Horizontal overflow: 0 px everywhere at 390, 360, 768.

| Screen | 390 | 360 | 768 |
|---|---|---|---|
| First load fails (overview/meta) | OK (header + "Couldn't load this card" + Try again) | OK | OK |
| First load slow (skeleton) | OK | OK | OK |
| Forward Rules fails | OK | OK | OK |
| Forward Pincodes fails | OK (two stacked identical cards, see below) | OK | OK |
| Forward Standards fails | OK | OK | OK |
| Account view: file fails / slow | OK (back arrow, two error cards, rules list still shown) / OK | OK | OK |
| Return pickups Overview and Rules fail | OK | OK | OK |
| Return Pincodes, Standards | loaded (they do not read the failed files) | same | same |
| Return Rules slow (skeleton) | OK | OK | OK |
| Forward Overview with cost.json failing | loaded (does not need it) | same | same |
| ⋯ menu, Data window sheet, Filters sheet (loaded) | OK | OK | OK |

Nothing changed in the source. Left: where two files fail on one tab (Pincodes) the two error cards read the same ("Couldn't load this card") because the shared skeleton kit has no per-card title; each has its own Try again.
