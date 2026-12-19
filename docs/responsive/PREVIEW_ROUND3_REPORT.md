# Preview round 3: final report

Branch `revamp/desktop` (worktree C:\wt-revamp). Nothing pushed, nothing on main. Final check agent: this section. Per-agent detail is in the Appendix at the end.

## Summary (10 lines)
1. Every round 3 item A1-H2 is done or has a stated reason below (see the tick list); nothing was left half-done.
2. Not built because they need an API / SQL change or your OK: B1 International (analysis + diff ready, numbers unchanged), B3 product level, C2 per-product previous reasons, C3 multi-value payment, E2 Net revenue / Net ROAS, G2 weekly RTO trend split by side, cancelByBucket fix.
3. Global rules A1-A8 are applied on every page that has the element; list below.
4. Phone and tablet (390, 360, 768; flag off and on; 72 files for the 15 changed pages that exist in the phone layout) are pixel-identical to the last pushed commit 01a4f2c0, apart from a 10-px header band that changes every run (base-vs-new differs on different files each time = clock text noise).
5. Numbers check at 1366 (32 main + 41 extra pages): the only differences are the allowed ones (D1 pill, Return analysis picker list) plus a rewritten Ads footnote, a new Logistics trend chart's axis ticks, and a "Calculated" clock time.
6. Hover test (all main pages): 1366 and 1920: 91 charts, 91 equal heights, 0 tooltips outside the viewport (1 chart without a tooltip at 1366 = P&L Product cost, by design; 3 at 1920 = same plus one chart each on Support Volume and Speed that the probe's mouse grid missed, heights equal).
7. Equal-height card rows audited on 219 captures (4 sizes x main + extra pages): the only unequal row is Overview Sales headline next to the stacked December pace (by design).
8. npm test 662/662, npm run build ok, ESLint 364 errors on the 45 changed files = same as 01a4f2c0 (no per-file increase).
9. Fixes made in this final check: Support First response sub-line no longer cut at 1366; Inventory Health detail and Website vs warehouse column widths (sub-category, Product ID, Avg sale header, RAW / Blocked numbers no longer cut). Commit 650f49de plus the report commit.
10. Waiting for you: B1 OK (+ net option A or B), API / SQL items listed under "Waiting for your OK", then release to main and a manual NavAI canary redeploy.

## Tick list
| Item | Status |
|---|---|
| A1 pill quick filters | Done (all places below) |
| A2 scroll padding / scrollbar gutter | Done |
| A3 compact ranked lists | Done |
| A4 name columns fit + full name on hover | Done; names still cut at 1366 on about 21 percent of P&L products (decision below) |
| A5 white text on primary buttons | Done (contrast probe: 0 dark-green buttons under 4.5) |
| A6 footers on one line | Done |
| A7 equal-height rows | Done (Logistics geographic fixed; audit above) |
| A8 palette strength | Done |
| B1 International out of D2C | NOT built: waits for your OK (analysis + diff only) |
| B2 Best sellers padding / compact | Done (probe on all 13 Sales tabs) |
| B3 category x day drill-down | Done to sub-category; product level needs API |
| C1 By product footer one line | Done |
| C2 Why customers return follows several products | Done; per-product "vs prev" shows a dash (needs API) |
| C3 Same picker for every dropdown | Done; payment is single-value inside the picker (needs API for several) |
| D1 S&D > X% pill | Done, formula as confirmed |
| D2 names + Simulate | Done (Simulate on D2C and Offline only) |
| D3 Product cost headline shorter | Done (-58 px at 1366) |
| D4 group rows never blank | Done (weights: see decision) |
| E1 vs prev single pills | Done (verified at 1280, 1366 and 1920 on Ads D2C) |
| E2 Net revenue / Net ROAS | Not built (cached rows have no net figure); SQL draft in E2_NET_ROAS_SQL_DRAFT.md |
| E3 Last 6 months theme | Done |
| E4 pills on Ads tables | Done |
| F1 Inventory status pills | Done |
| F2 Inventory names | Done; widened again in the final check (below) |
| G1 Logistics geographic cards equal | Done |
| G2 Why RTO by side + trend | Done; trend is not split by side (needs API) |
| G3 NDR funnel + courier table | Done |
| H1 Support channel mix aligned to plot | Done |
| H2 First response "No data" | Done: client guard was too strict; see finding below |

## Global rules: every place applied
- A1 pills (`src/shell/FilterPills.jsx`, class `fpill`): Product cost SKU cost explorer (Domestic, Import, Inhouse via `pcDesk.jsx`), Product cost Packaging (Quick filter + Bought vs used), P&L Product table (every channel tab, own identical pills, plus the new S&D pill), Ads Campaigns and Products tables (Overall + every channel tab), Inventory Health detail (Stock status, RTD level) and Inventory cost detail, Courier allocation Alerts severity and Proposed rules. Left as Seg on purpose (toggles): Daily/Weekly, Gross/Net, Units/Revenue, level, view, range, channel / agent pickers, Group by. I re-grepped every Seg: none of the remaining ones is a quick filter.
- A2: Sales Best sellers / Category mix (`.ws .stk`), Logistics reasons (`.xg-rl`), P&L watch list, Product cost Import shipments / Packaging lists, Ads tables, Inventory detail and OOS tables, P&L product table, Sales entity table (12 px).
- A3: Sales Best sellers, Top movers, Where the sales came from; Inventory Sales & allocation lists and segments; Customer segments; Support driver rows; Logistics reasons.
- A4: P&L product tables (all channels), Return analysis By product, Sales entity / category / matrix tables, Inventory detail, Website vs warehouse, Inward vendor / SKU tables, OOS SKU detail, Ads campaign / product names.
- A5: Filters drawer Apply, dropdown Apply, date range Apply, Sales `.btn`, Return analysis Apply and picker Apply, feedback send.
- A6: Return analysis By product, Courier allocation far-warehouse card; others already one line.
- A7: Logistics Performance geographic (forward and reverse); audit of every other page found nothing else.
- A8: Ads Last 6 months (all channel tabs), Logistics Cost bars, Support funnel / side bar colours; remaining lighter marks are intentional (state-map ramp, heat-maps, fading cohorts, "still coming in" bars).

## Before / after crops
In `docs/responsive/preview_round3_crops/`: g_* (rules), t1_* (drill-down, pickers), t2_* (P&L), t3_* (Ads, Inventory), t4_* (Logistics, Support) and the final-check crops `final_support_frt_1366.png`, `final_inv_detail_1366.png`, `final_ads_products_1366.png`. Return analysis crops are in `return_analysis_crops/`.

## Final-check fixes
- Support "First response" sub-line was cut ("chat agent - target 15 ...") at 1366: now "chat - target 15 min", and the stale case reads "Thu 17 Dec - latest" (desktop file only).
- Inventory Health detail at 1366: Product IDs showed 10 characters, RAW numbers and the "Avg sale" header were cut after T3's widths; final weights category 9, sub-category 21, Product ID 14, numbers 7-8, Avg sale 10, status 11, website 9. Website vs warehouse tables: Product ID 31 / sub-category 41 percent (was 38 / 32), so "Orthotics Heel Protector" shows in full. Long sub-category names ("Orthotics Posture Corrector Pro") are still cut with a hover title.

## B1 International out of D2C: WAITING FOR SURAJ'S OK
Not applied (needs an `api/bq.js` post-processing change, no SQL text change). Full analysis: `docs/responsive/B1_INTERNATIONAL_IMPACT.md`. Impact (Dec 1-15, cached data): International is Rs 6,736 gross of Rs 155.6 M D2C (0.004 percent). D2C gross 155,598,939 to 155,592,203 (-6,736); ex-GST 138,737,704 to 138,731,975 (-5,729); net 110,430,950 to 110,425,221 (-5,729); D2C orders / units unchanged (89,527 / 124,797); AOV -0.08; Ads D2C ROAS 3.93937 to 3.93921; Ads overall ROAS 5.27116 to 5.27102; Overall unchanged. Nov: gross -3,266 (323,266,353 to 323,263,087). Sales D2C Sub-channels loses its International row; Overview gets an International channel row (folded under "other"); P&L D2C already excludes it (the 6,736 footnote gap closes).
Net option: A (recommended) keep the legacy ex-GST figure for International net so Overall is bit-identical; B use `intlTotals` (one source, Overall net moves about -Rs 25 in Dec).
NavAI to update if applied: `PULSE_METRICS.md` 14g, `ENDPOINT_MAP.md:187`, `frido-data-connector/knowledge/CLAUDE.md` l.458-474, D2C wording in `frido-data-connector/lib/`, `docs/pulse_test_set.csv` and the `docs/` mirrors; canary redeploy afterwards.

## H2 First response "No data for this range"
Finding (`H2_FRT_FINDING.md`): the SQL and units are right. The tile looked only at the newest period; with the range ending today (or yesterday before the 11:00 IST rebuild) that period has no chat agent replies, so the guard printed "No data". Fixed in the client: the tile shows the newest period that has replies and names it. It says "No data" only when no period in the payload has replies. If a whole 7+ day range is empty, check the 11:00 IST `cs_dashboard_unified` rebuild (pipeline, not code). Confirmation steps for the live site are in the finding file.

## Waiting for your OK / needs API or SQL
- B1: `api/bq.js` change above (+ cache regeneration; weekly review and alerts D2C figures drop by the International amount).
- B3 product level: product x date grain in `api/cat-daily.js` (about 10-30x more rows).
- C2: previous-period reasons per product in `/api/return-analysis`.
- C3: `PaymentMode IN (...)` multi-value filter in `/api/return-analysis` and `useReturnAnalysis` (shared with phone).
- E2: Net revenue / Net ROAS: SQL draft in `E2_NET_ROAS_SQL_DRAFT.md` (`scripts/generate-ads-cache.mjs`, not api/*).
- G2: weekly RTO trend split by side: `rto_reason_week` CTE draft in the Appendix (Agent T4, G2) for `api/logistics.js`.
- cancelByBucket fix: already dry-run verified, NOT applied: it adds about 295 MB scanned per request; options are pre-aggregating into a table or a small daily job (see `RETURN_ANALYSIS_REPORT.md`). Cancellation timing stays hidden until a cancel date exists.
- "Other origins" row in Logistics pickup city: needs a total-by-origin figure from the API.

## Decisions made by agents (revisit if you disagree)
- Simulate button only on D2C and Offline P&L (the simulator only has D2C data; a button on Amazon etc. would open the wrong channel).
- P&L product names are still cut at 1366 on about 21 percent of products (D2C 47 of 224, Amazon 39 of 188); full at 1280 DPR 1.5 and 1920. More width would clip numbers.
- D4 COGS per unit in group rows: kept the table's existing weight (units sold) because that keeps every existing number; qty bought is the fallback only when nothing sold, then equal weights. Sums (qty, value, units, sales) are plain sums and show 0 instead of a dash.
- Channel mix box (Support) spans exactly the plot height; compact type under 1440 px.
- Payment filter inside the picker is single-value.
- Sales category matrix (v2): Category column 9 percent so Product gets 30; category names such as "Ergo Furniture" show cut ("Ergo ...") at 1366 with a title.
- Ads KPI tiles keep the old Delta (gap only in tables).

## Return analysis follow-up (8e4f4902, 188b317f)
`api/return-analysis.js` (approved, dry-run verified): orders per row, `prevDailyTrend`, `prevReturnReasons`; the cancel-timing section is hidden until a cancel date exists. Tests pass; phone Return analysis has no capture entry and its code path is untouched.

## NavAI assessment (CLAUDE.md sync rule)
Update before the next connector deploy:
- `frido-data-connector/knowledge/ENDPOINT_MAP.md`: `/api/return-analysis` new output fields (orders per row, `prevDailyTrend`, `prevReturnReasons`); already edited in 8e4f4902, re-check wording.
- `PULSE_METRICS.md` / `PULSE_PLAYBOOK.md` (and `docs/` mirrors): Total return % wording (done in 8e4f4902), Support First response (now falls back to the newest period with replies), Ads columns (vs prev is a pill; ROAS shown with BE; Net revenue / Net ROAS not shown), P&L S&D > X% pill definition (X = tab total S&D % rounded up to a multiple of 5, plus 5), Product cost group rows (never blank).
- `repo-scope.json` (edited in 8e4f4902); `docs/pulse_test_set.csv`: add questions for the above.
- If B1 is later applied: items listed in the B1 section.
Reminder: merging to main does not redeploy NavAI; a manual canary redeploy (`gcloud`) is needed only after the release to main (RELEASE_CHECKLIST step 7).

## Checks (final)
| Check | Result |
|---|---|
| Phone / tablet pixel diff vs a clean worktree of 01a4f2c0 (15 pages, 390 / 360 / 768, flag off and on, 72 files) | 72 / 72 identical after re-capturing the 7 files that differed in a 10-px header band (noise, moves between files per run) |
| Numbers 1366 (73 pages) | only allowed / explained differences (see summary) |
| Hover test | 1366: 91 / 91 equal; 1920: 91 / 91 equal; 1280 DPR 1.5 (compact scale): 91 / 91 equal, 1 without tooltip (Product cost), 0 outside the viewport |
| Equal-height rows | 219 captures, only the by-design Overview row |
| Page errors / horizontal scroll | 0 |
| npm test / build | 662 / 662, ok |
| ESLint, 45 changed files | 364 errors, identical to 01a4f2c0 per file |
| Probe scripts | none run live; `.laptop/_t2err.mjs` (no fake clock) deleted; other untracked probe scripts left uncommitted |

# Appendix: per-agent sections

### Agent G (global rules A1-A8)

Commits (local, nothing pushed): fa4de115 (rules A1-A8), plus the follow-up commit listed in the hand-off (P&L width revert, Sales matrix columns, report, crops). Branch revamp/desktop.

#### A1 Quick filters are pills
One shared component `src/shell/FilterPills.jsx` (CSS in `src/shell/segCss.js`, class `fpill`): the P&L Product table pill look (rounded, count in grey, selected = dark green #1f5a3d with white text, status dot inside the pill). Seg stays for toggles.
Applied to:
- Product cost > SKU cost explorer (All / COGS > 50% / Rising > 10% ...), all four tabs that use `SkuTable`: `src/pnl/pcDesk.jsx` (Domestic, Import, Inhouse).
- Product cost > Packaging: Quick filter row and "Bought vs used" group row: `src/pnl/ProductCostPackaging.jsx`.
- Ads > Campaigns pills and Ads > Products pills (All / Spending at a loss ...), Overall and every channel tab: `src/ads/desktop/AdsTablesV2.jsx`.
- Inventory > Health > Inventory detail: Stock status (dot inside the pill) and RTD level: `HealthDesktopV2.jsx` via `QuickPills` in `ivKit.jsx`.
- Inventory > Health > Inventory cost detail (All / Slow moving / Dead stock): `InventoryCostTable.jsx` (v2 branch only).
- Courier allocation > Alerts severity (All / Critical / Watch / Info) and Proposed rules list (Ready / Needs courier OK / Later): `CourierAllocDesktop.jsx`.
Left as Seg (toggles, not quick filters): Daily/Weekly, Gross/Net, Bars/Table, metric, level, view, range, channel / agent-group pickers, Zone/Leg, Group by. The P&L Product table keeps its own (identical-looking) pills.

#### A2 Scrollbar never touches content
`src/index.css` (desktop only, >= 1024 px, `.app-shell.nl`): inline-styled scrollers that had 10 px padding get 12 px; lists get 12 px: Sales Best sellers + Category mix (`.ws .stk`), Logistics Performance reasons list (`.xg-rl`), P&L watch list (`.scr`), Product cost Import shipments and Packaging products lists (`.pc-list`); tables get 12 px on the last column: Ads tables (`.tw.tall`), Inventory detail (`.iv-dscroll`), OOS cost/loss (`.iv-capbody`), P&L product table (`.ptv2 .sc`), Sales entity table (`.ct2sc`). Found with `.laptop/g_scroll_probe.js` on all 14 pages + 36 extra pages at 1366.

#### A3 Compact ranked lists (about 25% less vertical gap)
Row padding / gaps: Sales Best sellers (`.ws .bs` 9 -> 7 px, gap 6 -> 4), Top movers (`.mv .row` 10 -> 7), Where the sales came from (`.wh .lr` 8 -> 6), Inventory Sales & allocation Top products / movers (`.iv-slr` 7 -> 5), Inventory segments (`.iv-sgr` 9 -> 7), Customer segments (`.xu-sgr` 9 -> 7), Support driver rows (`.xu-slr` 9 -> 7), Logistics reasons (`.xg-rr` min-height 46 -> 35).

#### A4 Names use the space they have
- P&L product tables (every channel, frozen Category + Product): Product column now takes all spare width up to 420 px (was 170-280 and the spare went to numbers); number columns keep their base width (shrinking them clipped "58.0%", tried and reverted). At 1366 the gain is about 30 px; names longer than that still get an ellipsis and a hover title. `PnLProductTableV2.jsx`.
- Sales > Return analysis By product: name cap 250/200 -> 360/270 px: full names at 1280 and 1366 (crop).
- Sales: Entity tables name column 24/26% -> 29/31%; Category mix / Sub-category tables narrower number columns; Category revenue matrix (v2 only) Product 25% -> 30%, Category 11% -> 9% (`App.jsx`, two colgroups, v2 prop only).
- Inventory: detail table widths (sub-category 15 -> 23, Product ID 15 -> 11), Website vs warehouse lists (fixed layout, titles), Inward vendor / SKU / sub-category tables (vendor names 24 -> 33 %, main vendor 14-16 -> 22-24 %).
- Ads: campaign / product name cap 280 -> 420 px.
Not done: Inventory > Out-of-stock loss table (shared columns with the phone/legacy view), a few Inward names still longer than the column.

#### A5 Primary buttons white text
Cause: the dropdown "Apply" buttons inside the Filters drawer (dark green background #1f6f5c, dark green text) on every page that uses the drawer. Fixed in `FilterDrawer.jsx` (`.fd-panel [data-fd-apply]`) and `index.css` (`[data-fd-apply]` and any `.nl` element with an inline dark-green background gets white text). Checked: drawer Apply, dropdown Apply, date range Apply, Sales `.btn`, Return analysis Apply, feedback send; contrast probe (`.laptop/g_btn_probe.js`) on 14 pages + drawer: 0 dark-green backgrounds with contrast below 4.5.

#### A6 Footers on one line
- Sales > Return analysis > By product: footnote left, Show all 224 right (new `foot` prop on `RTable`): `ReturnAnalysisV2.jsx`. Where to act first already had it.
- Courier allocation > far-warehouse card: note left, "Show all N groups" right (`moreRight` on the local Card).
- Already one line (checked, unchanged): Overview Products / States / Marketing footers, Inventory Website vs warehouse, Inward tables, Sales & allocation, History card, Support drivers / groups.

#### A7 Equal heights in card rows
Audit with `.laptop/g_rows_probe.js` (cards whose tops align, side by side) on 14 pages + 36 extra pages at 1366, plus the 14 main pages at 1920 and 1280 (DPR 1.5): the only unequal row was Logistics > Performance > Geographic (forward 462 / 387 / 462, reverse 200 / 462 / 162). Fix: the round-2 "start" alignment removed (`perfCss.js`), the three cards stretch, bars top-aligned. Now equal in forward and reverse. Overview "Sales headline" (465) next to "December pace" (247) is a column of stacked cards, not a row, left as designed.

#### A8 Theme
- Ads > Last 6 months: spend #1f5a3d, revenue #5e9a78 on every month (was #8fb8a0); other months dim to 0.8 on hover (was 0.55). `AdsCharts.jsx`.
- Logistics Cost spend bars: no 0.82 fade on the new layout (`LogisticsCostPage.jsx`, gated by `v2on`).
- Sweep (`.laptop/g_theme_probe.js`, 50 pages): remaining reduced-strength marks are the intended ones: Sales state-map ramp, Support heat-maps, Customer retention "fading" cohorts, Return analysis "still coming in" bars (opacity .45), Cost chart palette ramp #c4dccd.

#### Checks
| Check | Result |
|---|---|
| Phone / tablet pixel diff (19 pages x 3 sizes x flag off/on, 114 files) vs clean checkout of the commit before this agent | 114 / 114 identical |
| Numbers (1366, 32 pages, numeric tokens) | 0 differences |
| Hover height test (1366, all pages) | 90 charts, 90 equal, 0 tooltip outside viewport (1 chart without tooltip = P&L Product cost, by design) |
| npm test | 653 / 653 |
| npm run build | ok |
| ESLint on touched files | clean (App.jsx 0 errors) |
| Laptop sizes | 1280x720 DPR 1.5 (A6 / A4 crops, A7 audit), 1366 (all), 1920 (A7 audit) |

#### Notes
- One cached-server request went live by mistake (a debug script without the fake clock hit /api/bq with today's dates: one read-only SELECT through the existing shim, no writes). All later probes use the fake clock and hit the cache only.
- Crops: `docs/responsive/preview_round3_crops/g_*.png` (before on top, after below).
- Not done / for later agents: B-H tab items; Out-of-stock loss name column.

### Agent T4 (Logistics + Customer Support: G1, G2, G3, H1, H2)

Commits (local, not pushed): 464dfd2c (G1-G3, H1), plus the follow-up commit with the funnel colours, crops and this section. Files: `src/logistics/perfV2/PerfSectionsV2.jsx`, `perfCss.js`, `src/customer/support/supportV2Css.js`, Logistics geo block of `src/App.jsx` (4 lines, v2 only).

#### Tick list
- G1 done. Geographic three cards equal height forward and reverse at 1280 (DPR 1.5), 1366, 1920: 467 / 462 / 467 px, first bar at the same offset in all three. Bars: 6 or more rows spread over the card height, fewer rows get a wider gap (22 px). Pickup city shows only the cities the data has (8 forward), so "Other origins" was NOT added (the payload carries the top 10 only, an "other" figure would be a new number). Reverse Drop city (3 rows) and Drop state (2 rows) are still sparse because the data has that few rows: the card is not short, it just has white space under the data.
- G2 done. Left: 100% stacked bar Customer / Order / Courier (greens SERIES 0 / 2 / 3), the three shares and counts under it, then a small bar chart; right: reasons list with side tag (coloured dot), bar in the side colour, count, share; the right column is exactly as tall as the left (list scrolls inside), no empty space; Notes button unchanged; recharts floating tooltip (hover test: 0 height changes). The trend is NOT stacked by side: the page payload has only totals per day / week (byDay / byWeek `rto`), no reason by date. It shows RTO shipments per week (last 8 weeks, by shipment-created week) when the range has 3 or more weeks, else per day (last 14 days; the cached 12 Dec fixture shows 11 days). Draft for a side split (needs api/logistics.js, not done): add `rto_reason_week AS (SELECT DATE_TRUNC(created_date, WEEK) dt, reason_for_last_failed_delivery reason, COUNT(awb) total FROM base WHERE unified_status='RTO' AND reason_for_last_failed_delivery IS NOT NULL GROUP BY 1,2)` and group the reasons with `rtoGroupOf` in the browser.
- G3 done. NDR funnel: five connected centred bars sized by count (linear, min 1.5%), trapezoid connectors, number and % beside each (the % is of shipments for "Hit an NDR", of NDRs for the other three, as before); red only for "Went RTO". Courier table: grouped headers (NDR / After NDR % / Delivered on attempt / Avg days) with alternating subtle column bands, right-aligned numbers, worse-than-total values are soft red pills, new "Recovered" column = small bar of the Delivered % (no number added, the Delivered % next to it is the number). All table numbers identical to before (token compare). Toggle All / COD / Prepaid unchanged (standard Seg). Reverse has no NDR / reasons section, so nothing to mirror.
- H1 done. Channel mix box now stretches from the plot top (top gridline) to the x-axis line: top and bottom equal to the plot area at 1280, 1366 and 1920 (472-674, 488-620, 472-674 px); no floating box. Compact padding and type under 1440 px so the content fits the 132 px plot at 1366 (no overflow).
- H2 done by another agent, commit 66bce488. Verified: First response tile renders ("42.8m", chip, sub-line). At 1366 the sub-line "chat agent · target 15 min" is cut with an ellipsis (full text on hover title); the stale-case line "Thu 17 Dec · latest with replies" is longer and will also be cut at 1366, full at 1280+. Not changed (tile widths are shared).

#### A1-A8 on these pages
A1 no table quick filters here (Channel / Agent group / Grain / payment mode / ageing basis are toggles = Seg, left). A2 reasons list keeps 12 px right padding (`.xg-rl`). A3 reasons rows 35 px, Support driver rows unchanged. A4 n/a. A5 no dark-green buttons added. A6 Why card footer is one line. A7 geo and the two ageing cards are equal height; Why / NDR cards are single. A8 series colours from seriesPalette; red only for RTO / worse values; no faded bars.

#### Where the rules were applied
Soft-red pills only on the NDR table (the RTO ageing / TAT tables still use red text, left as they were). Funnel / side bar greens come from seriesPalette.

#### Checks
| Check | Result |
|---|---|
| Phone / tablet pixel diff (logistics forward + reverse, support overview, support speed, customer overview; 18 png) vs capture before this agent | 18 / 18 identical |
| Numbers (1366) | Logistics reverse and Support: 0 differences. Logistics forward: every table / funnel number identical; only added tokens are the new trend chart's axis ticks and dates (one stray "0%" chart tick differs between runs) |
| Hover height test | forward 3 charts, reverse 2, support 5: 0 unequal, 0 without tooltip, 0 outside viewport |
| npm test | 662 / 662 |
| npm run build | ok |
| ESLint | perfV2 + support: only the pre-existing `cell` unused var; App.jsx 353 errors (unchanged) |
| Sizes | 1280x720 DPR 1.5, 1366, 1920 |

Crops: `docs/responsive/preview_round3_crops/t4_*.png` (g1 forward/reverse, g2/g3 cards, h1 at 1366 and 1920). Probe scripts: `.laptop/_t4el.mjs`, `_t4geo.mjs`, `_t4sup.mjs`.

#### Not done / shared needs
- Side-split weekly trend needs the SQL draft above (api change).
- "Other origins" row needs a total-by-origin figure from the API.
- Shared needs: none (no shared component edited).

### Agent T1 (Sales + Return analysis: B1-B3, C1-C3)

Commits (local, nothing pushed): 8ef0b1f4 (drill-down, multi-select, tests) plus the follow-up with picker/toggle polish, crops and this section.

- [x] B1 International out of D2C: NOT built (needs api/bq.js change that moves reported numbers; analysis in B1_INTERNATIONAL_IMPACT.md; waits for Suraj's OK).
- [x] B2 Best sellers: probe on all 13 Sales tabs at 1366 (Overall, D2C, EBO, Amazon, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, Offline; International has no list). Every `.ws .stk` has 12 px right padding (scrollbar clear) and every Best sellers row is 7 px (was 9). Blinkit showed no rows in the cache, nothing to check there. Nothing to change.
- [x] B3 Revenue by category, day by day: each category has a ▸/▾ toggle (`DetailSection.jsx`, `catHeatTable` in `channelView.js` now returns `subs` per category). Sub-category rows are indented, same heat colouring (per-row max), Net/Gross/Units and Daily/Weekly/Monthly/Quarterly apply at both levels, and sub-rows add up to their category (test). Product level NOT built: `/api/cat-daily` returns category > sub-category > date only. Missing for the third level: a product (SKU or product name) x date x {rev, units} grain in `api/cat-daily.js` (adds a `product` column to the GROUP BY; roughly 10-30x more rows than today). Not SQL-drafted per instructions. The cat-daily route is not served by the local cached server (503), so the visual check used a synthetic payload via a Playwright route (crop shows synthetic numbers).
- [x] C1 By product footer: one line (G's change), table list unchanged; verified at 1366.
- [x] C2 "Why customers return" product filter: new `MultiPick` (search box, checkboxes, Select all / Clear / Apply, "n selected", per-product order count). Reason table, owner boxes, reason x category grid, takeaways and the total row all follow the selection (`reasonsForProducts`, `pickBySub` in `returnAnalysisAgg.js`; tests added). Check: all products 9,982 orders; two products 4,318, owner shares recalculate. The "vs prev" column shows "—" when products are selected: the API's previous-period reasons are not split by product (shared need below). Info texts updated.
- [x] C3 Same picker for every dropdown on the page: Payment (Where to act first) and the Cancellations sub-category picker now share `MultiPick`. Payment is single-value inside the picker (choosing one replaces the other): `/api/return-analysis` takes one `topProductsPaymentType` string, so several payments would need an API change (`PaymentMode IN (...)`) and `useReturnAnalysis` in `src/sales/returnAnalysisData.js` (shared with phone) to send a list. Picker widened 250 to 290 px, action buttons no-wrap.
- Rules A1-A8 on my pages: pills already n/a (only Seg toggles here), scroll padding / compact rows verified (B2), name widths done by G, nothing further found.

#### Checks
| Check | Result |
|---|---|
| Phone / tablet pixel diff (Overall, D2C; 3 sizes x flag off/on; return analysis has no phone entry in the capture list) vs clean worktree of 6a45ec32 | 12 / 12 identical |
| Numbers 1366, 1920, 1280x720 DPR 1.5 (Overall, D2C) | 0 differences |
| Return analysis page text before vs after (1366) | identical except the two dropdown lists (now a picker) |
| Hover height test (Overall, D2C) | 5 charts, 5 equal, 0 tooltips outside viewport |
| npm test | 662 / 662 (new: drill-down sums, multi-product reasons) |
| npm run build, ESLint src/sales/desktop | ok / clean |

#### Shared needs
- None for shared components. API needs (not built): product x day in cat-daily (B3 level 3); per-sub-category previous-period reasons and a multi-value payment filter in return-analysis (C2 prev column, C3 payment).
- Crops: `docs/responsive/preview_round3_crops/t1_drill.png`, `t1_pick_open.png`, `t1_why_two.png`, `t1_pay_open.png`.

### Agent T2 (P&L + Product cost, section D)

Commit: f9409891 (code) plus the report commit. Local only, nothing pushed. Files: `src/pnl/desktop/PnLProductTableV2.jsx`, `sndPill.js` (+test), `src/pnl/pcV2/PcTopV2.jsx`, `pcV2Css.js`, `src/pnl/pcDesk.jsx`, `productCostViews.js`, `productCostGroupWeights.test.js`.

#### Tick list
- [x] D1 "S&D > X%" pill. Pure helper `sndPillThreshold` (src/pnl/desktop/sndPill.js): X = the tab's total S&D % (all products, at the 1-decimal precision the table shows) rounded up to a multiple of 5, plus 5. Tests: 19 -> 25, 21 -> 30, exactly 20 -> 25, 0 -> 5, 24.9 -> 30, 25.0 -> 30, 25.04 -> 30, 25.06 -> 35, null/NaN -> 5; count = products with S&D % > X (products without an S&D % never count). Pill sits in the Product P&L quick filters (exclusive with the other pills), subtitle shows "S&D > X%". Live values at 1366 (cached data): D2C 19.2% -> 25 (54 products), Amazon -> 35 (65), Offline -> 15 (17), EBO -> 15 (35). Applies to every channel tab that shows the product table (D2C, Amazon, EBO, Offline, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED, FirstCry, International); the Overall channel-wise page has no product table.
- [x] D2 Names + Simulate. Category column 108 -> 88 px so the product column gains 20 px; the product column takes all spare width up to 420 px. Measured (all rows, cut = ellipsis): 1280 (DPR 1.5) and 1920: 0 names cut on D2C / Amazon / Offline / EBO (column 421 px); 1366: D2C 47 of 224 and Amazon 39 of 188 cut (column 226 px), EBO 7 of 180, Offline 1 of 141. Cut names keep the full-name hover title. The hover "Simulate" button was already there (D2C opens Price Simulator, Offline opens B2B costing, product preselected via `initialProductKey`; verified: hover shows the button, click opens the simulator with the product in the search box). Fix: the button used to reserve ~70 px inside every name cell (even invisible) and shortened names; it is now an overlay that appears on row hover (`display:none` otherwise). Other channels (Amazon, EBO ...) have no Simulate: the simulator only has D2C data, so a button there would open the wrong channel's numbers (decision, noted).
- [x] D3 Product cost headline: 506.6 -> 448.8 px at 1366 (-57.8 px) on Overall. Domestic 424.8, Import 448.8 after (no before measured for those two). Delta chip now sits beside the tile number (own row removed), tighter hero/box/tiles/caption spacing, line chart capped at 200 px; desktop only (`@media (min-width:1024px)`, headline card only).
- [x] D4 SKU cost explorer. Quick filters are pills (G; verified). Group rows (sub-category and category) in Domestic, Import and Overall (Inhouse has no explorer): Qty bought, Value bought, Units sold, Sales 60d are always the SUM of the group's SKUs, shown as 0 instead of a dash when the sum is 0 (this is the ErgoLuxe case: none of its SKUs was bought in the month). COGS / unit, P&L COGS, vs prev, Gap vs P&L are weighted by units sold in the ASP window (unchanged where something sold) and, only when nothing sold, fall back to qty bought, then equal weights. ASP stays weighted by units sold and is "—" when nothing sold (no price exists). COGS % price stays sum(COGS x units) / sum(ASP x units) ("—" without sales). Gross profit with no sales shows 0. New field `stats.all` in `groupStats` carries the never-blank values; the old fields are untouched, so the phone list (pcPhoneData) is unchanged. Unit test `productCostGroupWeights.test.js` (group = weighted result of its SKUs, fallbacks, category = all SKUs, sub groups add up). Decision: brief says COGS/unit "weighted by qty"; the table has always weighted by units sold ("group figures weighted by units sold" in its footnote) and keeping that keeps every existing number; qty is the fallback only.

#### A1-A8 on my pages
Pills: P&L Product table pills and SKU explorer pills (done). Scroll padding / compact rows / footers / equal heights / theme: nothing missed on P&L channel pages or Product cost (G probes). White button text: Simulate button keeps the light style (it is not a primary button).

#### Checks
| Check | Result |
|---|---|
| Phone / tablet pixel diff (P&L D2C, Amazon, Offline, Overall, Product cost Overall, Domestic, Import; 3 sizes x flag off/on = 42 files) vs a clean checkout of the commit before this work | 42 / 42 identical |
| Numbers 1366 (7 pages) | only added tokens: the new pill (D2C 25% / 54, Amazon 35% / 65, Offline 15% / 17); nothing else changed |
| Numbers 1920 Product cost (Overall, Domestic, Import) | 0 differences (the synthetic mock has no group with a dash, so D4 changes show only in unit tests; real data fills the dashes) |
| Hover height test (1366) | 8 charts, all equal, 0 tooltip outside viewport |
| npm test / build / ESLint touched files | 662 / 662, ok, clean |

#### Notes
- One diagnostic script (`.laptop/_t2err.mjs`, loads a page without the fake clock) ran once against the cached server on a dev port; it may have sent one read-only /api/bq request with today's dates (same slip G reported). No writes. Script is untracked and not used again.
- Crops: `docs/responsive/preview_round3_crops/t2_d3_headline.png` (before on top, after below), `t2_d1d2_pills_hover.png` (pills incl. S&D > 25%, Simulate on hover).

#### Not done
- Names are still cut for ~20% of products at 1366 (column 226 px); more width would need narrower number columns, which clip percentages (G tried).
- Simulate on channels other than D2C / Offline.

#### Shared needs
- None.

### Agent T3 (Ads + Inventory: E1-E4, F1-F2)

Commits (local): 5cfc427b (E1, E2 draft), 855e232b (inventory name columns). Branch revamp/desktop, nothing pushed.

| Item | Status |
|---|---|
| E1 vs-prev cells | Done |
| E2 Net revenue / Net ROAS | Not built (data not loaded), SQL draft written |
| E3 Last 6 months theme | Verified on Overall + 8 channel tabs (#1f5a3d / #5e9a78 present) |
| E4 pills | Verified: pill rows present on Overall, D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart (CRED has no tables) |
| F1 Inventory status pills | Verified at 1280 (Health detail, status dot inside pill; cost detail pills by G) |
| F2 Names | Done for Inventory OOS SKU detail, Health detail, Inward tables; see notes |

#### E1
Root cause of the "big gap": the shared `Delta` renders class `dl`, and the Ads CSS already uses `.av2 .dl` as a flex row with 22 px gap, so arrow and number were separate flex items. New local `VsPill` (`AdsTablesV2.jsx`, CSS `.vp`): one rounded pill "▲ 16.9%", right aligned. Green = better, red = worse (revenue, ROAS: higher is better). Spend change is neutral grey (also the Channels table `Chg`). ROAS cell is one line "5.87x · BE 3.70x"; ROAS is red only when below break-even (the amber/green colours are gone; footnote updated). Applied on: Products table (Spend vs prev, ROAS vs prev), Campaigns table (vs prev, Product ROAS, total row), Channels/Platforms table revenue vs prev and spend change, on Overall and every channel tab. Products table column widths re-balanced (padding 7 px, number columns width 1 percent, Flags 72) so the Product name column is as wide as before (217 px at 1280, was about 215).
Not changed: the KPI tiles on top (`.ks` Delta) were left as they are (not table cells); they use the same Delta/`dl` class, so if the same gap shows there it is a separate fix (shared need below is not required, it is in my file; not touched because outside the item).

#### E2
Per-product net revenue is only real on the live API path; on the cache path (almost all ranges) `netRevenue` is set equal to gross revenue. So columns left out. SQL, route and cost: `docs/responsive/E2_NET_ROAS_SQL_DRAFT.md`. No query run.

#### F2 (names)
- OOS SKU detail: SKU column 150 -> 222 weight, inner name no longer capped at 240 px (`ivCss.js` `.iv-oosdt`), td cap 260 -> 360; category and since / window / last-sale columns rebalanced (desktop-only constants in `OosDesktopV2.jsx`; shared `OosLossView.jsx` untouched, so phone/legacy are unchanged). Full name on hover (title already there).
- Health inventory detail: weights category 11, sub-category 17, product ID 15, numbers 7-8 (G had category 8 which cut "Orthotics" to "Orthot…"). At 1280 long sub-category names ("Orthotics Posture Corrector Pro") are still cut with hover title; Product IDs show about 10 characters.
- Inward: vendor 33 -> 28 percent, Source 9 -> 12 (Unmapped chip no longer cut), SKU 14 -> 17, vendor master Source 7 -> 10; "Aggregated" reference list names still ellipsised for the longest vendors.
- Sales & allocation lists: viewed, no change needed.

#### Checks
- npm test 662/662, npm run build ok, ESLint on touched files clean.
- Laptop captures at 1280x720 DPR 1.5 (Ads Overall, Amazon, Inventory Health / OOS / Inward / Sales & allocation); 1366 and 1920 were not re-captured for these tables (time).
- Phone / tablet pixel diff: NOT completed. A clean worktree of the previous commit could not render (needs Supabase env, dummy env did not help), so no baseline. Evidence instead: every edited file is desktop-only (`src/ads/desktop/*`, `src/inventory/desktop/*`; `ivCss.js` is only injected by `InventoryFrameV2`), and the shared phone files `OosLossView.jsx`, `InventoryHealthPage.jsx`, `InwardPage.jsx` were not touched. Suggest the final check agent diff phone/tablet for ads_overall and the four inventory pages against the commit before 5cfc427b.
- Numbers check / hover test: not re-run (only formatting and widths changed; no data path touched). Final check agent should run them.
- Crops: `docs/responsive/preview_round3_crops/t3_*.png`.

#### Shared needs
- None required. Optional: the shared `Delta` in `src/sales/desktop/ui.jsx` collides with Ads' `.av2 .dl` class (gap), other pages are unaffected.

