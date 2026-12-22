# Logistics polish, round C: courier map, service-type toggle, brand-grouped courier table

Branch fix/logistics-polish (base f4a86545 = main with the four earlier branches). Compare link: _(coordinator fills)_. Preview link: _(coordinator fills)_.

## Summary (8 lines)

1. `src/logistics/courierMap.js`: every ClickPost account -> brand, label, Standard or SDD/NDD, rule; owner rules applied as written; full table in `COURIER_MAP.md`.
2. Toggle "All / Standard / SDD/NDD" in the Performance header row (desktop, next to Filters) and in the phone Filters sheet ("Service type"); default All; shown in the Filtered strip.
3. Mechanism: the existing `sddNdd` API filter is reused (it re-fetches, so every number on the page is exact), now using the account-level rule. If the API is not reachable the cached All file is filtered by courier group and the strip says "(by courier, approx.)".
4. Courier-wise breakdown (Courier view, desktop and phone): bold brand rows (all accounts added up) that open into indented accounts; Expand all / Collapse all; Total row; View all and Export carry both levels with a Level column.
5. API additive: `byAccount` (one row per ClickPost account) and `serviceFilter`; dry run +61 MB per run (1.172 GB -> 1.233 GB).
6. Courier allocation account lists show Standard / SDD/NDD from the same map (3 text spots, no layout change).
7. Blitz is in the data as "Blitz (Formerly Grow Simplee)": 1 forward prepaid shipment, 1-21 Dec 2026 (details in COURIER_MAP.md).
8. Not built (waiting for OK): brand grouping on the other courier pivots, SDD/NDD same-day / next-day delivery %, live (non-fixture) test of the new API path, 2-year account volumes.

## Mechanism chosen for the toggle

Options: (a) derive client-side from account rows, (b) reuse the existing `sddNdd` re-fetch. The Performance payload has ~28 pivots keyed by courier group, none by account, so (a) cannot be exact for mixed brands (Bluedart B2C + Bluedart Air). Chose (b): `sddNdd` = 'Standard' | 'SDD/NDD' is sent to `/api/logistics`; the server filters every CTE by the account-level rule (`SDD_NDD_SQL`, same rule as `courierMap.js`), so tiles, chart, status, What stands out, breakdown, TAT, NDR and the rest are exact by construction. The page does no second filtering of a server-filtered answer (`serviceFilter` echo). Cached static files hold All only, so Standard / SDD/NDD always go to the API (same cost as any other filter change: one run for the period and one for the previous period). The old sidebar "Shipment Type" (Regular / SDD/NDD) is replaced by the header toggle in the new layout; 'Regular' still works as an alias of Standard.

Where the toggle matters when there is no account level (cached payloads, COD / Prepaid / Tier views): brand rows are built from courier groups (Delhivery and Delhivery NDD still merge into Delhivery) and filtered by the same map at courier level.

## Dry-run sizes (BigQuery, no data read)

| Query | Bytes processed |
|---|---:|
| Performance query before (current main) | 1,172,162,058 (1.17 GB) |
| Performance query now (with `byAccount`, `service_type`) | 1,233,190,814 (1.23 GB) |
| Added per run | +61,028,756 (+61 MB, +5.2%), under the 100 MB limit, additive |
| Same query with sddNdd = SDD/NDD | 1,233,190,814 |
| 2-year account listing (not run, see COURIER_MAP.md) | 281,188,401 (281 MB) one-off, waiting for OK |

## Courier map summary (full table: COURIER_MAP.md)

25 ClickPost accounts seen in the last 12 months (10 active, 15 inactive) plus 19 reverse / B2B accounts from the contracts list. SDD/NDD: Bluedart Air, Bluedart Air (COD), Delhivery NDD (express), Delhivery Hyperlocal, Delhivery Express T2, Swift NDD, Shadowfax Large (name has NDD), ElasticRun (both), Skye Air, Urban Bolt, Blitz. Standard: Bluedart B2C and the rest of Bluedart, Delhivery surface / heavy / misc / reverse, Shadowfax forward ("test") and reverse, Swift forward / mobility / reverse, Ekart, Safexpress (4), Shiprocket, Zippee, WareIQ, Self Reverse. Doubtful (need your OK): Safexpress (the letters "express" sit inside the brand name, treated as Standard), `test` (Shadowfax forward, 147k parcels), `Shadofax_NDD_Large`, `Delhivery_HLD`, `Delhivery` (misc), Zippee, Shiprocket-Shopify, Self Reverse.

## Blitz

Found as courier "Blitz (Formerly Grow Simplee)": 1 shipment (forward, prepaid, Rs 1,000, Bangalore / Kolar, pickup pending) in the Performance data 1-21 Dec 2026. Not in the 12-month account list (created after the 16 Dec fixture), not in the Jan-Nov ledger, not in the previous period. Older ClickPost history (before Dec 2025) not checked (query ready, not run).

## Number cross-check (cached Performance payload, 1-20 Dec 2026, courier-group level)

All = Standard + SDD/NDD for every additive metric; brand total = sum of its accounts (unit tests `courierGroup.test.js`, `brandTable.test.js`, which also run the table below on the cached file).

forward
| Metric | All | Standard | SDD/NDD | Standard + SDD/NDD | match |
|---|---:|---:|---:|---:|---|
| Shipments | 156761 | 117633 | 39128 | 156761 | yes |
| Delivered | 116904 | 85055 | 31849 | 116904 | yes |
| RTO | 9618 | 7876 | 1742 | 9618 | yes |
| FASR numerator (d1) | 104658 | 75806 | 28852 | 104658 | yes |
| OFD attempted (FASR denom.) | 130569 | 96300 | 34269 | 130569 | yes |

reverse
| Metric | All | Standard | SDD/NDD | Standard + SDD/NDD | match |
|---|---:|---:|---:|---:|---|
| Shipments | 31214 | 31214 | 0 | 31214 | yes |
| Delivered | 17159 | 17159 | 0 | 17159 | yes |
| RTO | 0 | 0 | 0 | 0 | yes |
| FASR numerator (d1) | 13466 | 13466 | 0 | 13466 | yes |
| OFD attempted (FASR denom.) | 13759 | 13759 | 0 | 13759 | yes |

Reverse: SDD/NDD has no reverse shipments, so Standard = All and the SDD/NDD view shows empty. Rates on brand rows come from the summed counts (test: brand RTO % = 8.5% from 85 / 1,000, not the 6.25% mean of 10% and 2.5%); day averages are weighted by shipments.

## Visual QA (screens in `logistics_polish_shotsC/`, fixture data, see note)

Capture: cached API on 3020, fake clock 12 Dec 2026 10:00 IST, own Vite on 5550. The cached payload has no accounts, so the capture script (`.lc/fixture.mjs`, untracked) splits each courier group into its accounts in proportion to the 12-month account volumes and scales counts for Standard / SDD/NDD. Layout and flow QA only: the account split in the screenshots is NOT real data.

| Screen | Widths | Result |
|---|---|---|
| Performance, All, brand rows collapsed / expanded (Forward) | 1366, 1280x720 @1.5 | OK: bold brand rows with account count, accounts indented regular, Total row |
| Performance, Standard, expanded | 1366, 1280x720 | OK: only Standard accounts, brand totals of those |
| Performance, SDD/NDD, expanded + full page | 1366, 1280x720 | OK: Bluedart Air / Air (COD), Delhivery NDD / Hyperlocal, ElasticRun, Skye Air; strip chip shown |
| Performance, Reverse (All) | 1366, 1280x720 | OK |
| View all modal (Level + Service type columns) | 1366, 1280x720 | OK after fixing the Total note and number format |
| Performance loading skeleton, toggle visible | 1366, 1280x720 | OK |
| Phone: All collapsed / expanded, Standard, SDD/NDD, Reverse, loading | 390, 360, 768 | OK: no horizontal scroll, fixed row heights, chips in Filtered strip |

Found and fixed while looking: View all total line showed "Total: Total"; modal numbers unformatted; letter badge on single-account brands in the new layout; Filtered strip chips printed a stray colon (existing quirk, fixed for all chips); a brand with one differently named account (Standard view of Bluedart) was not expandable; `brandTable.js` was saved in the wrong encoding and broke the build (fixed, build passes).
Note: the 1366 courier table scrolls sideways (14 columns), unchanged from before.

Screens not intended to change, pixel diff against throwaway worktree f4a86545 (C:\wt-logi-baseC, port 5551, removed after): Overview 1366/390, Sales 1366/390, Logistics Cost 1366/390, Inventory health 1366/390 identical (inv 390: 244 px of live data); Courier allocation differs only by the other agent's window chip in the header (not mine) and the account type text.

## Checks

* `npx vitest run`: 997 pass, 9 skipped; the only failures are in `src/allocation/allocHistory.test.js` (a file I did not touch; it passes alone and fails only under full-suite load, 2 timing assertions).
* `npm run build`: passes.
* eslint on changed files: no new errors (`App.jsx` 349 errors before and after; all new files clean).

## NavAI

Nothing NavAI reads changes shape: `byAccount` and `serviceFilter` are new fields on `/api/logistics`; no existing field was removed or renamed. One definition changed: when `sddNdd` is sent, SDD/NDD now also covers Air / Express / Hyperlocal accounts (Bluedart Air etc.) and Standard is the remainder; before it was only Delhivery NDD (AWB 5448), Skye Air, Urbane Bolt, ElasticRun. NavAI would need: `frido-data-connector/knowledge/ENDPOINT_MAP.md` (sddNdd wording + new fields), PULSE_PLAYBOOK / PULSE_METRICS wording if it quotes "SDD/NDD", `repo-scope.json`, a test question in `docs/pulse_test_set.csv` ("RTO % of SDD/NDD vs Standard"). NavAI needs a canary redeploy (merging does not redeploy it).

## Waiting for OK

1. Run the 2-year account listing (281 MB, read-only) to finish COURIER_MAP volumes and the Blitz history check.
2. Confirm the doubtful accounts above (especially Safexpress, `test`, Shadowfax Large).
3. SDD/NDD "delivered same day / next day %": order and delivery dates exist per shipment, but the payload has no such counts; needs additive KPI columns in the query (small) and tiles. Not built.
4. Brand grouping on the other courier lists (TAT by courier, pickup / RTO ageing, NDR by courier, daily / weekly / monthly courier tables, phone NDR list): they honour the toggle but still list courier groups (Delhivery and Delhivery NDD separate). Needs account keys added to those CTEs (more bytes) or a client merge by brand; not built to stay within the round.
5. With a View-by drill (Courier plus Zone / Facility / Month) the Courier-wise table stays flat by courier group, as before.
6. Live check of the new API path: only dry-run validated (no live BigQuery allowed); first live run should compare Standard + SDD/NDD with All.
7. Cron-written cached files (`public/logistics-data*.json`) will carry `byAccount` after their next regeneration; until then the grouping falls back to courier groups.

---

# Round 2 (22 Dec 2026): owner decisions, 2-year listing, same / next-day delivery, brand grouping everywhere

## Summary (6 lines)

1. Courier map decisions applied: Safexpress (4 accounts) = Standard (brand name, flag removed); `test` = Standard, shown "Shadowfax (forward · test)"; Shadofax_NDD_Large and Delhivery_HLD = SDD/NDD. Tests and `COURIER_MAP.md` updated.
2. One-time 2-year account listing run (dry run 281,308,735 bytes, actual same, cap 400 MB): 48 accounts, 4.0M shipments; `courier_accounts_2y.csv` + COURIER_MAP volumes. Blitz: 1 shipment ever (21 Dec 2026), no Grow Simplee history.
3. SDD/NDD "Delivered same day %" / "Delivered next day %": additive query columns (`delivered_same_day`, `delivered_next_day`) in `kpis`, `byCourier`, `byAccount`; tiles (desktop + phone) and Courier-wise columns, SDD/NDD view only. Extra cost: 0 bytes (dry run 1,233,667,422 before and after).
4. Brand grouping (bold brand row, expandable accounts, Expand/Collapse all, Total, View all / Export with Level) on every other courier list: TAT by courier (pickup, in-transit), RTO ageing and RTO delivery ageing, NDR, daily / weekly / monthly courier tables, and the Courier-wise View-by drill; desktop and phone.
5. Nightly alloc step: owner accepted all four deviations (recorded). NavAI docs updated (docs only). Live check step added to RELEASE_CHECKLIST.
6. Live confirmation "Standard + SDD/NDD = All" on real data is STILL OPEN (needs the next cron run on the preview).

## Courier map changes
See `COURIER_MAP.md` (decisions table). Code: `courierMap.js` `OWNER_DECISIONS` (test, Shadofax_NDD_Large, Delhivery_HLD) and the Safexpress brand rule; label of `test` changed; new accounts from the listing labelled (Shipyaari SDD/NDD, Delhivery Express T1, Bluedart MPS one box, Blitz SDD/NDD) and a Shipyaari brand rule. Still flagged and left as mapped: Delhivery (misc), Zippee, Shiprocket-Shopify, Self Reverse. SQL (`SDD_NDD_SQL`) needed no change: it already gives the same verdicts (`delhivery_hld` explicit, Safexpress not matched by the whole-word rule, `test` has no match).

## 2-year listing
Dry run 281,308,735 bytes (limit 400 MB), run once with `--maximum_bytes_billed 400000000`: same 281 MB. Read only, not in any workflow. Result `courier_accounts_2y.csv` (account code, display name, brand, service type, rule, first / last month, status, shipments 2y). Earliest month shows Dec 2024 = the window start for accounts that predate it. **Blitz history:** only account `Blitz SDD/NDD` (partner "Blitz (Formerly Grow Simplee)"), 1 forward shipment on 21 Dec 2026; no other Blitz / Grow Simplee spelling in the account, partner or type columns.

## Same-day / next-day definition and dry-run delta
Delivered same day % = shipments with status Delivered whose delivery date equals the order date, divided by delivered shipments; next day % = delivery date = order date + 1 day, over delivered (not cumulative, so same + next <= 100%). Uses the page's existing `order_date` and `delivery_date` (date part of the ClickPost strings, the same fields as Avg O2D), so it is consistent with the page's IST dates. Denominator = delivered shipments (shipments with a delivered status but no delivery date count in the denominator, not the numerator). Shown only in the SDD/NDD view, Forward; hidden for All, Standard and Reverse (no SDD/NDD reverse). Brand rows and the Total row come from summed counts (unit tests in `brandTable.test.js`). Dry run: 1,233,667,422 bytes before and after (+0, the date columns were already read; limit was +100 MB).

## Brand grouping coverage
| List | Desktop | Phone | Level of "accounts" |
|---|---|---|---|
| Courier-wise breakdown (Courier view) | yes (Round 1) | yes | ClickPost account when `byAccount` exists, else courier group |
| Courier-wise with a View-by drill (zone / facility / month) | yes: brand opens into its zones / facilities / months (all its courier groups added up) | yes | brand level only: the drill sources have no account |
| TAT: order pickup time, in-transit time (by courier) | yes | yes | courier group |
| RTO ageing, RTO delivery ageing | yes | yes | courier group |
| NDR courier-wise | yes | yes | courier group |
| Daily / weekly / monthly courier tables | yes (with Total row) | n/a (phone has no such table) | courier group |
| Pickup ageing | hidden in the page today (not shown), unchanged | n/a | |
Not changed: the old (non-new-layout) pivots, which are behind the layout switch and not shown on the live page.

These lists group at courier-group level (Delhivery + Delhivery NDD under Delhivery) through the courier map, because the payload keys those CTEs by courier group, not account. So Bluedart Air is not separable from Bluedart B2C inside TAT / ageing / NDR (only in the Courier-wise breakdown). The real fix is to add `account` to those CTEs as new additive `...ByAccount` arrays: it costs 0 extra scanned bytes (account is already read) but grows the payload (about 45 accounts x days for the period tables) and needs a payload-size decision, so it is listed under "waiting for OK". The Standard / SDD/NDD toggle is honoured because the API (or the page's courier-group filter for cached files) already filters every list.

## Cross-check, All = Standard + SDD/NDD
Counts (shipments, delivered, RTO, FASR numerator, FASR denominator) on the cached 1-20 Dec payload are unchanged from Round C above (all match). New columns: cannot be checked on cached files (they do not carry the columns yet); the QA fixture builds them per account, and unit tests assert brand = sum of accounts and rate = summed counts. Live confirmation is open (RELEASE_CHECKLIST, "After release").

## Visual QA (screens in `logistics_polish_shotsD/`, fixture data)
Same capture setup as Round C (cached API 3020, fake clock 12 Dec 2026 10:00 IST, own Vite 5580). The cached payload has no accounts or same / next-day counts, so `.lc/fixture.mjs` (untracked) splits groups into accounts and invents same / next-day shares: layout QA only, the numbers in these shots are NOT real. Shots: Performance All / Standard / SDD/NDD (expanded), Reverse, View all modal, loading, at 1366 and 1280x720 DPR 1.5; phone 390 / 360 / 768 All, SDD/NDD (tiles, scorecard), NDR, loading. Pixel diff of unaffected pages against a throwaway worktree of 81129d40 (port 5581, removed after): see the result line in the final report.

## Checks
`npx vitest run`: all pass (109 files). `npm run build`: passes. eslint: new files clean, `App.jsx` 349 errors before and after.

## Waiting for OK
1. Account-level arrays for TAT / ageing / NDR / period tables (`...ByAccount`, +0 bytes scanned, larger payload).
2. Live check of Standard + SDD/NDD = All and of the new same / next-day columns (needs live BigQuery / next cron).
3. Same / next-day columns for the All view (mixed brands such as Bluedart would need a per-account split of the denominator).
4. Export of drill rows (the export lists brands and accounts; the drill rows are what is on screen only).
5. Still flagged: Delhivery (misc), Zippee, Shiprocket-Shopify, Self Reverse (Standard as mapped).

## NavAI (docs done, no deploy)
Updated: `frido-data-connector/knowledge/ENDPOINT_MAP.md` (sddNdd wording, `byAccount`, `serviceFilter`, same / next-day fields), PULSE_METRICS and PULSE_PLAYBOOK in both `frido-data-connector/knowledge/` and `docs/`, `repo-scope.json` (courierMap.js, courierGroup.js, brandList.js, brandTable.js, COURIER_MAP.md), `docs/pulse_test_set.csv` (rows 177-179). `frido-data-connector/lib` copies no logistics logic (only page labels): nothing to change there. NavAI needs a canary redeploy (merging does not redeploy it).
