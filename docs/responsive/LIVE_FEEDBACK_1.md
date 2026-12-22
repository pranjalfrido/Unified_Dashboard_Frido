# Live feedback 1 (items 1 to 4)

Branch `fix/live-feedback-1` from main 6c8a29b3. Item 5 (stale numbers after a date / filter change) is NOT in this branch: it moved to the H2 agent (`fix/live-feedback-2`). Nothing here touches loading / skeleton / stale-data logic.

## Summary

1. **Even KPI tiles.** Overview 7 -> 8 (added Avg net/day, built by the same function as Sales: `dailyNetTile` in `src/sales/salesParityMobile.js`). Sales Overall 9 -> 10 (added Units). The same sweep fixed every other odd tile grid found (table below). A script (`.hf/shoot.mjs --mode tiles`, untracked) counts the tiles of every 2-column grid per page at 390.
2. **One status colour per metric.** One function, `statusFor(key, value, ctx)` in `src/config/metricTargets.js` (`metricStatus` and `desktopStatus` are now the same function). It reads the approved desktop limits (`DESKTOP_METRIC_TARGETS`, 12 Dec 2026) and falls back to `METRIC_TARGETS` for keys the desktop table lacks; direction-aware (`lowerIsBetter`). `ctx.channel` makes Return % read against that channel's own limit (`returnPctByChannel`), as the desktop channel cards already did. Root cause of the bug: the phone Overview used the old `METRIC_TARGETS.returnPct` (amber 8, red 15) while desktop and Sales Overall used 19.5 / 22; 16.5 % was red on one and green on the other.
3. **Courier allocation on phone.** Third Logistics sub-tab (Performance · Cost · Courier allocation) on the Performance, Cost and Courier allocation headers, plus the "All pages" launcher (it was already listed under Tools; same gate). Permission = the desktop gate (`hasCostAccess`: `logistics:cost` or `logistics:cost:all|b2c|b2b`; server `/alloc/*.json` and `/api/courier-allocation` need the same). Admin sees it. Logic lives in `src/responsive/logisticsTabs.js` (also now the single `hasCostAccess` used by App).
4. **Admin on phone Overview.** See "Item 4" below: I could NOT reproduce the bug (admin gets all five sections on phone and desktop, local test login). The phone and the desktop receive the same `ovSections` object from the same function. I added the role-row tests and the server admin test; the one risk I found on the server is listed under "Waiting for OK".

## Item 1: tile counts per grid (390, 2-column grids)

Each number is the tile count of one grid on that page (the first is the master card).

| Screen (390) | 2-column tile grids before | after | odd left |
|---|---|---|---|
| ads_Amazon | 8 | 8 | none |
| ads_Blinkit | 8 | 8 | none |
| ads_CRED | 5 | 6 | none |
| ads_D2C | 8 | 8 | none |
| ads_Flipkart | 8 | 8 | none |
| ads_Instamart | 8 | 8 | none |
| ads_Myntra | 8 | 8 | none |
| ads_Zepto | 8 | 8 | none |
| ads_all | 8 | 8 | none |
| agent | - | - | none |
| alloc | 4 | 4 | none |
| cn_received | - | - | none |
| cost_3pl | 8, 8 | 8, 8 | none |
| cost_b2c | 6 | 6 | none |
| cost_ftl | 8 | 8 | none |
| cost_overview | 6 | 6 | none |
| cust_Acquisition | 6 | 6 | none |
| cust_Purchasebehaviour | 4, 4 | 4, 4 | none |
| cust_Retention | 4 | 4 | none |
| cust_SegmentsRFM | 4 | 4 | none |
| cust_Spenddiscounts | 6 | 6 | none |
| cust_overview | 8 | 8 | none |
| inv_health | 7 | 8 | none |
| inv_inward | 6 | 6 | none |
| inv_sa | 6, 3 | 6, 3 | 3 [STOCK-PLACEMENT GAP] |
| logi_fwd | 10 | 10 | none |
| logi_rev | 10 | 10 | none |
| overview | 7, 4, 4, 4 | 8, 4, 4, 4 | none |
| pc_domestic | - | - | none |
| pc_import | - | - | none |
| pc_inhouse | - | - | none |
| pc_overall | - | - | none |
| pc_packaging | - | - | none |
| pnl_all | 8 | 8 | none |
| pnl_amazon | 10, 4 | 10, 4 | none |
| pnl_amz_vc | 8, 4 | 8, 4 | none |
| pnl_blinkit | 10, 4 | 10, 4 | none |
| pnl_cred | 6 | 6 | none |
| pnl_ebo | 8, 4 | 8, 4 | none |
| pnl_firstcry | 6 | 6 | none |
| pnl_flipkart | 10, 4 | 10, 4 | none |
| pnl_instamart | 10, 4 | 10, 4 | none |
| pnl_international | 4 | 4 | none |
| pnl_myntra | 6 | 6 | none |
| pnl_off_stockist | - | 8, 4 | none |
| pnl_offline | 8, 4 | 8, 4 | none |
| pnl_shopify | 10, 4 | 10, 4 | none |
| pnl_zepto | 10, 4 | 10, 4 | none |
| sales_all | 9 | 10 | none |
| sales_amazon | 9 | 10 | none |
| sales_amz_sc | 9 | 10 | none |
| sales_amz_vc | 7 | 8 | none |
| sales_blinkit | 7 | 8 | none |
| sales_cred | 8 | 8 | none |
| sales_ebo | 11 | 12 | none |
| sales_firstcry | 8 | 8 | none |
| sales_flipkart | 10 | 10 | none |
| sales_instamart | 7 | 8 | none |
| sales_international | - | - | none |
| sales_mobility | 11 | 12 | none |
| sales_myfrido | 11 | 12 | none |
| sales_myntra | 9 | 10 | none |
| sales_offline | 9 | 10 | none |
| sales_offline_B2B | 9 | 10 | none |
| sales_offline_MTGT | 9 | 10 | none |
| sales_offline_Miscellaneous | 9 | 10 | none |
| sales_offline_Stockist | 9 | 10 | none |
| sales_returns | 6 | 6 | none |
| sales_shopify | 11 | 12 | none |
| sales_zepto | 7 | 8 | none |
| support_Calls | 12 | 12 | none |
| support_Demand | 12 | 12 | none |
| support_DetailedKPIs | 12 | 12 | none |
| support_Pending | 12 | 12 | none |
| support_SpeedSLA | 12 | 12 | none |
| support_Volume | 12 | 12 | none |
| support_overview | 12 | 12 | none |

`inv_sa` 3 = one full-width tile + two half tiles (intended). 3-column grids (Overview State of the business, P&L Sim tiles, Logistics TAT) hold 3 tiles = one full row; left as designed. Tablet (768) uses 4 columns for any count (rule in `MasterTrendCard`): unchanged.

Metric added per page (always an existing desktop metric):

| Page | Added | Source |
|---|---|---|
| Overview | Avg net/day | same function as Sales (`dailyNetTile`), value = net revenue / days |
| Sales Overall, D2C (and sub-channels MyFrido / Mobility), EBO, Amazon Overall, Seller Central, Vendor Central, Blinkit, Instamart, Zepto, Myntra, Offline (all four sub-tabs) | Units | headline model total units (`headlineModel` totals, same as Overview Units) |
| Ads, CRED | ROAS | desktop CRED tab shows ROAS: revenue ex GST / the monthly CRED spend |
| Inventory Health | Dead stock (units) | desktop Dead stock list, summed |

Pages unchanged (already even): Flipkart 10, CRED 8, Firstcry 8, P&L, Logistics, Customer, Support, Inward, Courier allocation.

## Item 2: status audit

| Page | Metric | Before | After |
|---|---|---|---|
| Overview phone, hero tile | Return % | old table 8 / 15 (red at 16.5 %) | `statusFor` 19.5 / 22 (green at 16.5 %), same as desktop |
| Overview phone, Channel scorecard | Return % per channel | global 8 / 15 | per-channel limit (`returnPctByChannel`), same as desktop channel cards |
| Overview phone, Logistics & Ops tiles | delivery %, RTO %, NDR, SLA ... | no colour (no target in old table) | desktop targets (they now colour like the desktop) |
| Overview phone, State of business | stockout risk SKUs, repeat rate | stockout: no colour; repeat: n/a | desktop targets, as the desktop |
| Sales Overall, D2C, EBO, Amazon (all views), Flipkart, CRED, Firstcry, Myntra (phone tiles) | Return % | global 8 / 15 | `statusFor` with the channel context (Sales Overall: overall limits) |
| Sales (old desktop layout, Myntra / CRED / Firstcry accent) | Return % | hard-coded > 15 / > 20 dark red | `statusFor` with the channel |
| Overview legacy desktop (hero stat, channel table, product table) | Return % | hard-coded 15 / 8 colours | `statusFor` |
| Overview desktop, Sales desktop, product rows | Return % | already the desktop table | unchanged (now the same function) |
| Inventory Health | DOI tile | `doi <= 15` = red, ad hoc | unchanged: no DOI target exists in either table (see waiting for OK) |
| Old Logistics page (legacy KPI) | RTO % > 15 red | own rule on a different basis (all shipments) | unchanged (see waiting for OK) |

Cross-page test: `src/liveFeedback1.test.js` (same metric + value gives the same colour through `metricStatus`, `desktopStatus`, `statusFor`, product-row `returnStatus`, channel status; no hard-coded Return % thresholds left in `App.jsx`).

## Item 3: Courier allocation on phone

- Sub-tab strip fits at 360: tab right edges 107 / 180 / 332 px of 360 (no scroll).
- Both ways: Performance -> Courier allocation -> Cost, and the browser Back walks back through the same tabs (checked); launcher (All pages > Tools > Courier Allocation) opens it with the strip showing the third tab active; Back from there returns to the previous page.
- Permission check (unit test): admin / null tabs = all three; `logistics` only = Performance only; any Cost key = Cost + Courier allocation; others none; equals the server rule for `/api/courier-allocation`.
- On the Courier allocation page the strip is row 1 and its own Overview / Rules / Pincodes / Standards row moved to the second level (same pattern as Logistics Cost); the header is one row taller.

## Item 4: Overview access table, phone and desktop

Checked in the browser (`?as=asha&tabs=...` test logins, phone 390 and desktop 1366, section present = Y) and in unit tests (`src/liveFeedback1.test.js`, `src/overview/sectionAccess.test.js`).

| Role row | Sales | Ads (Marketing) | Customers | Inventory | Logistics | Phone | Desktop |
|---|---|---|---|---|---|---|---|
| admin | Y | Y | Y | Y | Y | Y | Y |
| overview only | Y | - | - | - | Y | as expected | as expected |
| overview + overview:ads | Y | Y | - | - | Y | as expected | as expected |
| overview + overview:customers | Y | - | Y | - | Y | as expected | as expected |
| overview + inventory (page key) | Y | - | - | Y | Y | as expected | as expected |
| overview + overview:inventory | Y | - | - | Y | Y | as expected | as expected |
| all four overview keys | Y | Y | Y | Y | Y | as expected | as expected |
| sales:all only (no overview) | - | - | - | - | - | none | Sales page only |

Server: admin receives the whole `/api/bq` payload (ads, pnlAdSpendMap, pnlRawAdSpend, cred spend, no `adsWithheld`): unit test with a fake admin profile. Non-admin without ad rights still gets it stripped (existing tests).

Finding: with the local test admin (and a real-shaped admin whose `allowedTabs` is the explicit list) the phone Overview shows Marketing and the Customers / Inventory block. Phone and desktop use the same `overviewSectionsFor({ isAdmin, tabs })`. I found no phone-only check. The code path that could still hide Ad spend / Customers for a real admin is on the server side: `api/_overviewGate.js` and `middleware.js` treat a person as admin only when `is_active === true AND is_admin === true`. An admin whose `user_profiles.is_active` is null / false, or whose profile read fails, gets the ad fields stripped (fail closed) while the app (which checks only `is_admin`) still draws the Marketing card (then empty). That would hit desktop and phone alike; it needs a look at that one person's `user_profiles` row. Not changed (security rule).

## Visual QA (390 / 360 / 768 / 1366, DPR 1.5 mobile shots in `docs/responsive/live_feedback_1_shots/`)

| Screen | 390 | 360 | 768 | 1366 | Result |
|---|---|---|---|---|---|
| Overview | 8 tiles, green Return dot | ok | ok | no change | pass |
| Sales Overall, D2C, EBO, Amazon, Amazon VC, Blinkit, Myntra, Offline | even, no orphan | ok | ok | no change | pass (see note) |
| Ads CRED | 6 tiles | ok | ok | no change | pass |
| Inventory Health | 8 tiles | label "Ready-to-ship cover" is cut at 360 (existing, not from this change) | ok | no change | pass |
| Logistics Performance / Cost | 3 sub-tabs | fits (right edge 332 of 360) | ok | no change | pass |
| Courier allocation | 3 sub-tabs + own row | ok | ok | no change | pass |
| Launcher (All pages) | Courier Allocation listed | ok | n/a | n/a | pass |

Pixel diff vs a throwaway worktree of 6c8a29b3: phone / tablet differences are only the tile areas (rows of added tiles, dots), the Logistics header strip and the Courier allocation header. 1366 differences were two timing differences between two runs (Inventory page data loading, Shopify region deltas arriving later), not code changes; every other 1366 page is 0 px.
Note: on Blinkit, Instamart, Zepto and Amazon Vendor Central the data holds Orders = Units (units are used as orders), so the new Units tile repeats the Orders number. Flagged below.

## Checks

- `npx vitest run`: 106 files, 964 passed, 9 skipped (existing skips), 0 failed (new file `src/liveFeedback1.test.js`, 27 tests).
- `npm run build`: ok.
- eslint on changed files: no new problems against the base (same rule counts per file; the repo has many existing ones).

## Waiting for OK

1. Blinkit, Instamart, Zepto, Amazon VC: Units tile equals Orders (by data). Keep, or replace Units by another desktop metric for those channels?
2. Admin `is_active` rule on the server (see item 4 finding): check that admin's `user_profiles` row; no code change made.
3. Inventory Health DOI colour (`doi <= 15` red) and the old Logistics page RTO > 15 red have no entry in the target tables: add targets to put them under `statusFor`?
4. Phone Logistics Ops tiles now show dots (desktop targets apply to them): confirm you want the dots on phone.
5. Inventory Health tile label "Ready-to-ship cover" is cut at 360 (existing).

## NavAI note

No metric definition, endpoint or API changed. The status rules (Return % colour bars) are a UI colour only; the limits themselves are unchanged (`DESKTOP_METRIC_TARGETS` / `returnPctByChannel`, and the old phone table stays in the file as the fallback for keys the desktop table lacks). NavAI reads none of it: no connector, knowledge or test-set change and no canary redeploy needed for this branch. (Dead stock, Units, Avg net/day and CRED ROAS tiles show values that already exist on the desktop pages.)
