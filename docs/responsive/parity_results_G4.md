# Parity results, group G4 (Inventory, Customer, Support, Agent Activity, shared phone kit)

Branch `fix/mobile-parity`, phone / tablet only (< 1024 px). Desktop at 1366 is pixel-identical (20 pages, see Visual QA).
Commits (G4): 5d4bd036 + 7ffef89e (shared kit), 39db1aa5 (Inventory), 97451176 (Customer, Support, Inward, OOS), e5a897ba, 80ffdc74 and the last ship-from alignment commit (polish).

## 1. Items

| Item | Result | What changed |
|---|---|---|
| M8 partial day | fixed (unit-tested; not seen on screen, see 5) | `MasterTrendCard`: average guide line leaves today out, last point drawn faded and dashed with a hollow dot, scrub label "today, partial" (daily grain, range reaching today IST). `StackedDailyBars`: bar keyed today is faded + note "Faded bar: today, partial day". Uses `shell/partialDay.js` (`partialIndex`, `withoutPartial`, `istTodayStr`). No best / worst day text exists on phone. |
| M32 Momentum | fixed | last 3 vs first 3 days via the desktop `momentum3` (today left out), sub "Last 3 vs first 3 days a -> b", desktop definition. |
| M33 Sales type | fixed | B2C / PO / B2B by units, one decimal (`salesTypeUnits`), "50.8% B2C, 25.8% B2B, 23.4% PO". |
| M34 Where orders ship from | fixed | new `ShipFromCard` (nearest-warehouse %, avoidable long hauls, stock-placement gap, outcome bar, top 5 of each fix list). Same `salesModel.js` functions as desktop. Phone now loads the Health snapshot on the Sales tab (`InventoryPage` `useStaticInv` also for `invMobile`). |
| M35 Ready-to-ship cover | fixed | tile "Ready-to-ship cover 12 days" (RTD ÷ total avg sale); new additive `MasterTrendCard` prop `fillLast` makes the odd last tile fill its row. |
| M36 Website vs warehouse | fixed | new `WebsiteVsWarehouse` (both lists, `stockOutRows` 3+ D2C units rule, top 5 + "Show all N"). |
| M37 Repeat revenue change | fixed | change in points (also Acquisition rate and M1 retention, as desktop). |
| M38 Revenue, last 12 months | fixed | tile, segment sheet, card text. |
| M39 Support tiles | fixed | added Tickets per day, Avg resolution time, Callers answered, Pending beyond SLA; "Chat agent FRT" renamed "First response". Same expressions as `SupportHeadV2`. |
| N1 chart colours | fixed | single bars #2f7a55, stacked bars take the green ramp (2 and 3 series use spaced shades so they can be told apart), bucket rows use the 5-shade ramp, MiniBars, Inventory cost "Excess" blue removed. Red / amber stay for status. |
| N2 all-dash sort chips | fixed | `liveSorts` hides a sort chip whose values are "—" on every row (Ranked list and full-screen list). |
| N11 Inward | partly | Vendor master: Status (Active / Inactive), last-GRN age in the row, Units / GRN and Status in the sheet. Main vendor not added (needs the vendor master index on the phone card): waiting for OK. |
| N12 Customer tab names | fixed | Purchase behaviour, Segments & RFM, Spend & discounts (chips scroll sideways, the active chip may sit partly off the left edge; see 5). |
| N13 OOS | fixed | wording already matched; "Loss until restock" tile added. |

Skipped by decision: M31 Courier allocation phone page, N4 Top movers, N5 Needs attention (G1/G3), all desktop-only patterns (S-a..S-h).

## 2. Baseline rows (G4), before -> after

| # | Metric | Desktop | Before | After |
|---|---|---|---|---|
| 39 | Inventory Health: total inventory | 10,25,699 | 10.26L match | match |
| 40 | Days of inventory | 57 | 57 match | match |
| 41 | Ready-to-ship cover (days) | 12 | not shown | 12 match |
| 42 | Website vs warehouse, live no / critical stock | 51 | not shown | 51 match |
| 43 | PNQ allocation % (drill-down) | 121% | match | match |
| 44 | Sales & allocation Momentum | -44% | -29% MISMATCH | -44% match |
| 45 | Fill rate | 38% | match | match |
| 46 | B2C share of units | 50.8% | 77 MISMATCH | 50.8% match |
| 47 | PNQ shipped units (drill-down) | 73,381 | match | match |
| 57 | Customers | 69,943 | match | match |
| 58 | Repeat revenue % change (points) | ▼ 1.5 pts | ▼3.9% MISMATCH | ▼1.5 pts match |
| 59 | CAC | ₹613 | match | match |
| 60 | Revenue, last 12 months (Segments & RFM) | ₹341.10 Cr | match | ₹341.10 Cr match (tile now says "Revenue, 12 mo", full name in the info) |
| 61 | Win-back customers (Segments & RFM) | 10.94 L | match | 10,94,094 match |
| 62 | Hibernating customers (drill-down) | 9.54 L | match | 9,53,803 match |
| 63 | Tickets per day | 2,745 | match | match |
| 64 | Avg resolution time | 27.1h | not shown | 27.1h match |
| 65 | Callers answered | 95.8% | match | match |
| 66 | First response (chat) | 42.8m | match | 42.8m match |
| 67 | Pending > 8 days (Pending sub-tab) | 1,294 | match | match |

Run with `node .parity/check_g4.mjs --port 5390 --only I,C,U` (a copy of `check.mjs` with the phone tab names / tile labels updated; reader logic unchanged). 20 of 20 match for these sections. Raw: `.parity/after_g4.json` (first run, before the reader update) and the re-run of the changed rows.

## 3. Coverage checklist, G4 rows

| Page | Tab / sub-tab | Drill-down / sheet | Matches desktop? | Result |
|---|---|---|---|---|
| Overview | main | trend card guide line | yes for M8 (kit) | fixed (M8); the rest is G1 |
| Sales | Overall | trend card | yes for M8 | fixed (M8 only; rest G1) |
| Inventory | Health | warehouse sheet, stock explorer, ageing | yes | fixed (M35, M36) |
| Inventory | Health > Out-of-stock loss | OOS SKU sheet | yes | fixed (N13: Loss until restock) |
| Inventory | Health > Inventory cost, Historical inventory | month sheets | not measurable (needs Supabase mock) | fixed (blue removed, N1); numbers verify when API reachable |
| Inventory | Sales & allocation | location sheet, movers, daily sales | yes | fixed (M32, M33, M34, M8) |
| Inventory | Inward | vendor / SKU lists | partly | fixed partly (N11); Main vendor waiting for OK |
| Customer | Intelligence Overview | rule list | yes | fixed (M37) |
| Customer | Acquisition / Retention / Behaviour / Segments / Discounts | segment sheet, cohort | yes | fixed (M38, N12, points changes, N1 colours) |
| Customer | Support Overview, Volume, Speed & SLA, Calls, Demand, Pending, Detailed KPIs | heatmap, pending lists, TTR sheet | yes | fixed (M39, N1) |
| Customer | Agent Activity (Voice / Chat / ORM / Email) | agent sheet | not comparable: `/api/agent-activity` is not served by the cached API (both layouts "Couldn't load this card") | skip (no number or wording changed; payload fields shared with desktop; verify when API reachable) |
| All | filter sheets, header, date picker, bell | | phone-specific | skip (desktop patterns) |

## 4. Visual QA

Screens captured at 390, 360, 768, 1366, loaded, before (base `46cc7f45`) and after: Inventory Health, Sales & allocation, Inward; Customer Overview, Acquisition, Retention, Behaviour, Segments, Discounts; Support Overview, Volume, Speed & SLA, Calls, Demand, Pending, Detailed KPIs; Agent Activity (error card); plus Sales Overall, Logistics Performance and Ads Overall (they use the shared kit). Loading (first paint) shots at 390 / 360 / 768 for Inventory x3, Customer x2, Support. Shots are in `.parity/g4/{before,after,loading}` (not committed).

| Screen | 390 | 360 | 768 | 1366 | Result |
|---|---|---|---|---|---|
| Inventory Health | OK | OK | OK | identical | fixed: duplicate "top 5 by" lines removed; tile row fills (fillLast) |
| Inventory Sales & allocation | OK | OK | OK | identical | fixed: ship-from tiles aligned, no scary text while the snapshot loads |
| Inventory Inward | OK | OK | OK | identical | OK (2 px text change in vendor sheet only) |
| Customer Overview / Retention / Behaviour | OK | OK | OK | identical | OK |
| Customer Acquisition / Discounts | OK | OK | OK | identical | fixed: stacked New vs repeat shades were indistinguishable (#1f5a3d / #2f7a55), now spaced |
| Customer Segments | OK | OK | OK | identical | tab chips scroll; at 360 the active chip "Segments & RFM" sits next to a partly cut "Purchase behaviour" (normal scroll strip); "WIN-BACK CUSTOM..." tile label truncated (existing, label kept equal to desktop) |
| Support (7 sections) | OK | OK | OK | identical | OK, 12 tiles in a 2-column grid, even |
| Agent Activity | error card | same | same | identical | unchanged |
| Sales Overall, Logistics, Ads (kit) | colour-only differences | | | identical | OK (Logistics diff also contains G3's own work) |

Horizontal scroll: none on any screen at any width (checked `scrollWidth - innerWidth = 0`). Pixel diff vs `fix/mobile-skeletons`: phone diffs only where intended (new cards / tiles, colours, labels); Sales Overall and Agent Activity identical; desktop 1366: 20 of 20 pages identical.

## 5. Not verified / waiting for OK

- M8 partial-day drawing was not seen on screen: the cached API has no data for 12 Dec and the date picker keeps 1-11 Dec, so no range ends today. Unit tests cover the index, the average and the bar rule (`src/responsive/parityKit.test.js`); please look at a range ending today after the first live deploy.
- N11 "Main vendor" on the Inward phone lists: needs `mainVendorIndex` on the Inward phone cards; not built.
- Website vs warehouse, phone with a Status filter set from the Overview alert rows: the list uses the already filtered feed (the desktop uses the unfiltered feed); minor.
- Inventory cost / Historical inventory numbers and Agent Activity cannot be compared in the cached environment.
- M31 Courier allocation phone page, N4 Top movers, N5 Needs attention: decided not to build (owner), listed for OK.
- `.parity/check_g4.mjs` is committed (e5a897ba) besides `check.mjs`; drop it if you prefer one script.

## 6. NavAI

Phone-only presentation; no endpoint, metric or definition changes. Nothing for NavAI; no canary redeploy.
