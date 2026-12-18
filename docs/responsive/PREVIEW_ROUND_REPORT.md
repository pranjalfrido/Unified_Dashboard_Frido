# Preview round report (final check)

Branch `revamp/desktop`, local commits only (nothing pushed), no `api/*` change, no live BigQuery (cached data only), nothing on main. Phone and tablet (< 1024 px) are pixel-identical to the baseline (see section 3). Everything below was re-measured on the final HEAD; the per-agent notes are kept unchanged in the Appendix at the end.

## Summary (10 lines)

1. **Done:** every item A1-A10, B1-B2, C1-C6, D1-D4, E1-E8, F1-F3, G Performance 1-5, G Cost 1-10, G11, H Intelligence 1-3 and Support 1-4 is built on desktop (tick list, section 2). 0 numbers changed except the new figures that were asked for (section 4).
2. **Checks:** 161 charts on 65 pages: card height before = during = after hover on all of them; colours = palette greens + slate + semantic red / amber + neutrals (the only exception is the computed green ramp of the state map tiles); fonts = Inter only; gutters 24 / 32 and vertical gaps 16 everywhere; phone 390 / 360 and tablet 768 (flag off and on): 0 changed pixels on 112 of the 114 files that have a `before` (the other two are the known baseline-noise files, Overview tablet 2,786 px and Support phone 360 flag 3,588 px), and 231 of 246 files of pages without a `before` bit-identical to a pristine `ed980165` worktree (the other 15 are anti-aliasing noise that the same pristine code shows between two Vite instances); tests 617 + 1 new pass, build ok, no new ESLint error.
3. **Fixed in this final check (4 commits):** Courier allocation "What stands out" now adds a spare point instead of dropping one (A7); Customer Intelligence overview headline 531.6 -> 499.6 px (A2); Inventory cost detail and Out-of-stock SKU detail were 10,458 / 4,874 px tall cards, now an inner scroll with sticky header and total (A3); small text links in Support and Courier allocation no longer underlined (A9).
4. **Needs Suraj (environment, not code):** add the database variable (`SUPABASE_URL` or `NEON_URL`, whichever `api/_db.js` reads) to the **Vercel Preview** scope. Its absence explains D1 "Cost sheet couldn't be loaded", F1 "API error 500", F3 Inward Avg sale / DOI / Stock now = "-" and F2b region Avoidable / No stock = "-" (one root cause, section 5). The code now shows the stale snapshot with a note instead of an error (F1).
5. **Needs Suraj (decision):** courier allocation data files are now fetched with the login token (fixes the preview "HTTP 401"); for non-admins `api/_permissionMap.js` needs a rule, suggested `[/^\/alloc\/.+\.json$/, [COST], 'Courier allocation page data (nightly job)']`; without it only admins can open the page (api files are off limits for this round).
6. **Headline cards still above 500 px at 1366:** Logistics Performance Forward / Reverse 552.7 (hero + two tile groups + status box + chart + legend; lower means dropping a figure), Sales Returns 548.3 and Product cost Overall / Import 506.6 (not asked in A2; first card of those pages). All others are 496-499.6 or lower: Overview 499.8, Customer overview 499.6, P&L Overall 497.4, Inward 496.7, Cost Overview 497.6, Sales 484.5, Ads 475.8 / 492.3, Support 460.7, Health 255.9. At 1440 and above the charts keep their taller size and the cards are 540-680 px (the 500 limit was asked for the 1366 laptop).
7. **Not reproducible:** Support "Agent leaderboard" (H Support 3): the card renders unconditionally on local data at 1366 and 1920 (5 agents); it can only be missing if the whole support payload failed on the preview. Please send the screenshot if it is still missing. "Interactions 24" was removed from the Support headline (a partial-day count before 11:00 IST: 24 instead of about 2,600); it is still in the channel mix, the chart labels and Detailed KPIs.
8. **Kept / differs from the ask:** Cost date control stays a month-range picker (Cost works in billing months), restyled to the shared pill; the Cost "Where the money goes" card is one card with a Zone / Leg switch, so its height changes by about 120 px when you switch (the Zone view has the "What this says" box); "Last 6 months" (Ads) and the Cost tables lost the printed bar labels in favour of the hover tooltip.
9. **Visible figure / wording changes:** Support headline reordered (Service health row + Load row, Interactions / sparkline / channel total / MCR left the lead; "Pending beyond SLA" added); Overview Marketing gets "Ad spend % of sales" (= 1 / ROAS) and Customers gets "LTV : CAC" (moved up); D2C sub-channels get "vs previous"; "What stands out" got added points on Customer Overview / Acquisition / Retention / Support Daily / Cost Overview / Sales and allocation / Courier allocation account pages (list in section 4).
10. **NavAI:** no figure definition changed; wording to mirror is listed in section 9; a manual canary redeploy of the connector is needed only after this reaches main (merging does not redeploy it).

## 1. Final state

Local commits since `ed980165` (newest first):

- `739ab1ee` fix(inventory): cap Inventory cost detail and OOS SKU detail with an inner scroll, sticky header and total (A3)
- `cd6220f8` fix(customer): Intelligence overview headline 499.6 px at 1366 (A2) by a shorter trend chart on the two-group card
- `c81864d5` fix(desktop): no underline on text links in Support and Courier allocation (A9)
- `9ab55dac` fix(alloc): What stands out adds a spare point instead of dropping one (A7)
- `e779c6b1` docs(preview-round): T1 report and crops
- `1aec3b2f` feat(preview-round): T1 P&L headline <=500, rupee-bar labels centred, product table without bars, fixed columns, frozen first columns
- `6ba5db38` feat(preview-round): T1 Overview 4 KPIs per card, Sales products cap, D2C sub-channel vs previous
- `005c4815` docs(preview-round): T2 Ads, Inventory report, crops, stale-snapshot test
- `50195c70` feat(preview-round): T2 Inventory stale-snapshot fallback note, split flow card, headline <=500, What stands out adds a spare point instead of dropping
- `ecc86388` feat(preview-round): T2 Ads grouped Last 6 months, plain vs-prev text, split sections only D2C/Amazon, CRED empty state, headline <=500
- `163c0c04` feat(preview-round): T3 Logistics performance + cost desktop polish
- `9e5cfd26` feat(preview-round): T3 Reverse stale-cache fix, allocation data auth, report
- `b314fb7f` docs(preview-round): T4 Customer notes and crops
- `9909e8ae` feat(preview-round): T4 Support headline for the CS manager, drivers Show all
- `4d7f355c` feat(preview-round): T4 Customer even What-stands-out points, pill switch
- `c4d1c2f3` feat(preview-round): A4 one green theme, A5 one font, A6 strips to info, A8 plain dots
- `43c7417f` feat(preview-round): A1 hover tooltips, A2 headline compaction, A9, A10
- `270ecfe9` copy(alloc): inactive open-ended contracts "decide keep or close"; volume-discount tooltip month from meta; NavAI item 51; release step for month-named CSV headers

Servers used for all captures: Vite 5240 (this worktree), cached data server 3020, product-cost mock 3001; the pristine comparison used a temporary worktree of `ed980165` (removed afterwards).

## 2. Tick list (every item, status and evidence)

Legend: DONE = built and verified; DONE* = done with a note; ENV = needs an environment / decision from Suraj; N/R = not reproducible.

### A. Global

| Item | Status | Evidence |
|---|---|---|
| A1 Hover never changes a card | DONE | Cause: the shared trend chart's `.st-tip` had no CSS outside Overview, so the tooltip was an in-flow block (+20 px). Now absolute. Hover table, section 6: 161 charts / 65 pages, all heights equal (max change 0.0 px), 150 floating tooltips, 8 native-title only, 3 with no hover detail by design, 0 outside viewport |
| A2 Headline cards <= 500 px at 1366 | DONE* | Table in section 7.1. Remaining > 500: Logistics Performance 552.7 (figure removal needed), Sales Returns 548.3, Product cost Overall / Import 506.6 (not in the ask) |
| A3 Tall cards capped | DONE* | Sales Products + Categories inner scroll 538 px (was 798), Detail 480; Inventory "Where orders ship from" 1,430 split into four <= 484; P&L product table body 340; Support drivers top 8; **this round:** Inventory cost detail (10,458 px -> 692) and OOS SKU detail (4,874 -> 691) scroll inside the card with sticky header and total. Still tall by design: Inventory detail (windowed rows, 1,982), Support Detailed KPIs (1,335, a KPI catalogue), Ads products table 779, Cost B2C category detail 823, Customer Purchase 804, Courier rule proposals 750 |
| A4 One green theme | DONE | Theme scan, section 8: palette `#1f5a3d #2f7a55 #5e9a78 #8fb8a0 #c4dccd`, slate from the 6th series, semantic red / amber, neutrals. Only exception: state-map tile ramp (one computed green hue) |
| A5 One font | DONE | Font scan: `Inter` only (111,372 text nodes) |
| A6 Strips -> info icon | DONE | Support 11:00 strip, P&L "Partial" strip, P&L margin note moved into the headline ⓘ; the cost-sheet alert is one amber line inside the headline card |
| A7 "What stands out" always even | DONE | Every page that has the card now has an even count (list in section 4). Courier allocation pages switched from drop-the-weakest to add-a-spare this round (account pages gain "parcels in 12 months" point, e.g. Delhivery 2 -> 4); unit test over every account file |
| A8 Plain dots | DONE | FO / PI / CO badges are 8 px dots on every Sales channel tab and the Overview channel table |
| A9 No underline | DONE | Ads big number / selected KPI (earlier); this round the small "Show all", "Logistics ›", "Return Analysis ›" and "Open rule proposals" links lost the underline (shown on hover only). Underline scan of 73 pages: no underlined text left |
| A10 Delta beside the number | DONE* | Sales, Overview (not in the narrow card), P&L, Logistics, Support, Customer tiles. Ads and Cost tiles keep pill + sub text on one row (placing the pill beside the number wrapped 6 of 6 tiles at 1366) |

### B. Overview

| Item | Status | Evidence |
|---|---|---|
| B1 hover heights | DONE | In hover table (overview 1 chart, equal) |
| B2 Ad spend % of sales + LTV : CAC | DONE | Marketing card: Ad spend, ROAS, CAC, **Ad spend % of sales 19.2%** (= 1 / ROAS 5.20x; change in points vs previous: 0.5 pt); Customers card: Customers, New, Repeat, **LTV : CAC 3.7x** with target in the tooltip. Both cards 406 px |

### C. Sales

| Item | Status | Evidence |
|---|---|---|
| C1 Hover tooltip | DONE | hover table |
| C2 Headline <= 500 | DONE | 484.5 at 1366 on Overall and every channel tab |
| C3 Products and categories | DONE | Category mix and Best sellers 538 px with inner scroll |
| C4 D2C sub-channel vs previous | DONE | MyFrido +12.0 %, Mobility +50.2 % (test data); rows with no previous revenue show "-" |
| C5 FO / PI / CO badges | DONE | dots only (A8) |
| C6 Offline | DONE | headline 484.5 at 1366 and 1280; tall cards only Products / Detail (capped) |

### D. P&L

| Item | Status | Evidence |
|---|---|---|
| D1 Cost-sheet alert | ENV | Alert logic unchanged and correct: `/api/cogs-monthly` failed on the preview. Cause in section 5 (Preview has no database variable). Now one small amber line inside the headline |
| D2 Headline <= 500 | DONE | Overall 497.4, channel tabs 484 / 460 / 442 |
| D3 "Where each rupee goes" labels | DONE | Cause: Sales `.sv2 .sb` bar rule leaked onto the P&L caption; now centred full column width |
| D4 Product P&L table | DONE | bars removed, fixed right-aligned numeric columns, frozen Category + Product at 1280, sticky header, body capped 340 |

### E. Ads (Overall, D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED)

| Item | Status | Evidence |
|---|---|---|
| E1 No underline | DONE | underline scan: none on any Ads tab |
| E2 Colours | DONE | theme scan on all 9 tabs |
| E3 Campaigns "vs prev" | DONE | plain green / red text (the campaign table is empty in the local cache, headers checked) |
| E4 Products "vs prev" and "ROAS vs prev" columns | DONE* | Columns already existed and are filled on every tab (D2C 225 products, Amazon 224 ...); "-" where a product had no previous spend. Same style as E3. If the preview showed them empty, the previous-period request had not returned yet |
| E5 Platforms table + daily-by-platform only where meaningful | DONE | Overall (by channel), D2C (Meta, Google), Amazon (SP, SD, SB); hidden elsewhere with their CSV entry |
| E6 Last 6 months | DONE | grouped spend + revenue bars, max 34 px, hatched projection, floating tooltip (spend, revenue, ROAS, change); card height unchanged on hover |
| E7 CRED | DONE | shorter note, empty heading gone, Last 6 months shows CRED revenue |
| E8 Flipkart / Myntra "days with revenue not loaded" | DONE* | banner replaced by one inline line under the chart legend; the local cache has no pending days so it was checked by code and CSS only |

### F. Inventory

| Item | Status | Evidence |
|---|---|---|
| F1 Health "API error 500" | ENV + hardened | Cause in section 5. New layout: when the live fallback fails and a stale snapshot exists, the page shows it with "Showing data from <time> (live refresh failed)" (tested with the snapshot made 25 h old and `/api/inventory` answering 500: Health, Sales and allocation, Inward all show the snapshot) |
| F2 Sales and allocation | DONE | headline 485.9; "Where orders ship from" split in four cards; region Local / Avoidable / No stock are computed from the stock snapshot (they show "-" only without it, F2b = F1 cause; with no snapshot the card now says why); Top products / Biggest movers equal height |
| F3 Inward Avg sale / DOI / Stock now | ENV | same root cause as F1 (needs the Health data); no Inward code change needed; populated with the stale snapshot too |

### G. Logistics

| Item | Status | Evidence |
|---|---|---|
| Perf 1 font | DONE | card titles 15.5 / 700 (the headings had no weight) |
| Perf 2 courier watch strip one line | DONE | `.xg-one` nowrap + ellipsis |
| Perf 3 Weight slab | DONE | table + chart (shipments bars, RTO % line), same numbers |
| Perf 4 NDR tiles | DONE | % beside the number |
| Perf 5 Reverse shows reverse data | DONE | Cause G5 in section 5: stale-data fallback ignored the direction; fixed (stored with shipmentType + paymentMode). Reverse now shows Reverse numbers at all four sizes |
| Cost 1 headline | DONE | 457 / 497.6 |
| Cost 2 sub-tabs | DONE | shared pill strip |
| Cost 3 date control | DONE* | kept month-range picker (billing months), restyled |
| Cost 4 trend greens | DONE | palette |
| Cost 5 Category detail | DONE | "What this says" removed, table on one line >= 1360 |
| Cost 6 Like-for-like filters | DONE | four dropdowns |
| Cost 7 Where the money goes | DONE* | one card, Zone / Leg switch; height differs about 120 px between the two views |
| Cost 8 Rate card exposure | DONE | 5 px column padding, no clipped columns, equal heights |
| Cost 9 / 10 tables | DONE | first column left, numbers right-aligned, text columns left, on every sub-tab |
| G11 Courier allocation "HTTP 401" | DONE + decision | Cause: `allocData.js` used a plain `fetch` while the middleware answers 401 to any data file without the login token. Now `authFetch`. Non-admins need a permission rule (summary 5) |

### H. Customer

| Item | Status | Evidence |
|---|---|---|
| Intelligence 1 even points | DONE | section 4 |
| Intelligence 2 Acquisition trend colour | DONE | palette green `#5e9a78` |
| Intelligence 3 Intelligence / Support switch | DONE | standard pill tabs |
| Support 1 headline | DONE* | Service health row + Load row + chart with channel mix beside it; 460.7 px (was 893.6 before the previous round). "Interactions 24" removed from the lead (summary 7) |
| Support 2 drivers | DONE | top 8 + Show all (12) |
| Support 3 Agent leaderboard | N/R | cause section 5 |
| Support 4 11:00 IST strip | DONE | in the Service health ⓘ; the seven section jumps land at 128 px, below the 100 px sticky bar |

## 3. Phone and tablet

Method: `capture.mjs` phone 390x844, 360x780, tablet 768x1024, new-layout flag off and on; `.laptop/_pdiff_all.py` (pixel count of changed pixels).

| comparison | files | result |
|---|---|---|
| now vs `before` (all pages that exist there: 32 pages incl. Courier allocation 4, Customer 6, Support 7) | 114 | **0 changed pixels on 112**; the two baseline-noise files: Overview tablet 768 = 2,786 px and Support phone 360 flag-on = 3,588 px (both also differ between two captures of the unchanged baseline, as recorded in the earlier rounds) |
| first pass, before the re-capture | 114 | 4 further files showed 68-2,572 px (Ads overall tablet flag, Overview phone 390, Alloc overview tablet flag, Customer Retention tablet flag); every one was re-captured alone on a quiet machine and is **0** |
| pages without `before` (Ads 8 channels, OOS loss, Sales 11 channels + Returns + MyFrido / Mobility / Seller / Vendor Central, P&L 12 channels, Product cost 4 sub-tabs): now vs a pristine worktree of `ed980165` (same capture tool, own Vite port, removed afterwards) | 246 | 231 bit-identical; 15 differ only at text anti-aliasing level (max blurred difference 11 of 255, no moved element, no changed colour). **Proof they are not code:** the same pristine code served by a second Vite instance (port 5242) differs from the first instance (5241) on the same files with the same pixel counts (5 of the 30 files re-checked: 1,538 / 1,623 / 1,918 / 1,140 / 1,125 px), and a pristine vs now re-capture reproduces the same server-dependent pattern. The pristine control (Overview, all six variants) reproduces `before` exactly (the known tablet 2,786 aside) |

Why this is expected: every edit of this round is desktop-gated (`@media (min-width:1024px)`, `v2on` / `isDesktopNL()` components, `.app-shell.nl` rules inside a 1024 px media query); the only shared files touched are `App.jsx` (stale-cache key, no rendering) and `index.css` (desktop media block).


## 4. Numbers check (visible text numbers, before vs after)

Method: `.laptop/_numcmp.py` compares the sorted numeric tokens of every page's text at each size: `before` (original baseline), `after_ed980165` (end of the previous round) and the pristine `ed980165` code for the pages that have no `before`. **No unexplained difference.** All differences:

Previous round (`after_ed980165`) vs now, 1280 / 1366 / 1440 / 1920 (identical lists at every size unless stated):

| page | difference | reason |
|---|---|---|
| Ads Overall | "Last 6 months": old bar value labels, "Aug · ▲ 31%" axis labels and the per-channel legend removed; new axis ticks (Rs 20 / 40 / 60 / 80 Cr), Spend / Revenue legend | E6 grouped chart; the same figures are in the hover tooltip and the by-channel table |
| Customer Overview, Acquisition, Retention | one added "What stands out" point each (46,808 / 23,135 / 6.3%; Rs 613 / Rs 620 / 1.1%; 5.0% / 1.9%) | A7 / H1 even points |
| Inventory Sales and allocation | two added points (3D Eye Mask 112 -> 5,709 ▲4997%, Cloud Comfort 1,803 -> 3,899; Travel Neck Pillow Without Case 11,199 -> 419 ▼96%); card captions and the Units / Revenue switch labels repeat on the four split cards | A7 spare points; A3 split |
| Inventory Health at 1920 only | two rows of the windowed Inventory detail table (rows 49 / 50 of the visible window) | the table renders only the rows in view and the count varies per run (5, 9, 7 in three captures of the same code); the current capture is identical on a re-run; totals "50 of 4,630 rows" unchanged |
| Logistics Cost B2C | "Cost by leg" card text (Forward 89.6%, Reverse 6.6%, RTO 3.8%, Rs 2.38 Cr ...) hidden behind the Zone / Leg switch (same figures in the Leg view); Category detail "What this says" lines (Rs 168.19, Rs 52.98 L, 36.6%) removed; like-for-like chip values moved into dropdowns | G Cost 7, 5 and 6 as asked |
| Logistics Cost Overview | added point "FTL/PTL freight is 20.7% of total logistics cost (Rs 84.73 L)" | A7 |
| Logistics Cost FTL/PTL (1280) | token "2026" | chart axis label that fits at 1280 now |
| Logistics Performance Forward / Reverse | labels and axis ticks of the new Weight slab chart (slab names 0-500g ... 50kg+, ticks 0-60k and 0%-8%); at 1280 / 1440 the old Reverse capture showed the Forward answer (cache collision) and now shows Reverse | G Perf 3, G5 |
| Overview | "3x" (LTV target text) removed from the tile, now in the tooltip; new "19.2%" and "0.5" (Ad spend % of sales and its change) | B2 |
| P&L Overall | strips moved to the headline ⓘ; the alert no longer prints "(40% / 50%)" | A6 |
| P&L Product cost Overall | clock text of the mock ("Calculated ...") | mock data, unrelated |
| Sales D2C | 12.0% and 50.2% | C4 (MyFrido, Mobility vs previous) |
| Support (all seven tabs) | removed 2,603, 3,010, 13.5%, MCR 35.2%, one 915 tasks, drivers rows 9-12 (496, 507, 553, 568 and their per-100 values), "00 / 11" (11:00 strip); added Pending beyond SLA 1,124 of 5,870, pending and calls points (782 / 342, 93.6%, 3.9 pts) | H Support 1, 2, 4 (reorder, Show all, strip into ⓘ) |

Pages without a `before` (every Sales / P&L / Ads channel tab, Returns, Product cost sub-tabs, OOS loss): now vs a pristine `ed980165` capture at 1366:

| pages | difference | reason |
|---|---|---|
| Ads channel tabs | Platforms / Daily-by-platform tables hidden outside Overall, D2C, Amazon (e.g. Blinkit 49 tokens); Last 6 months labels as above; CRED loses the one-row Platforms table (Rs 55,049 sales, 68 orders stay in the headline) and gains the revenue-only Last 6 months | E5, E6, E7 |
| P&L channel tabs | tokens `2`, `Rs 100` (strip legend), `40%`, `50%` (alert text), "Gross ▾ ▼" -> "Gross ▼"; Offline: the credit-note allocation note (Rs 7.25 L) is now inside the headline ⓘ | D4, A6 |
| P&L Product cost Domestic / Import / Packaging | clock text of the mock | unrelated |
| Sales channel tabs (Cred, Firstcry, Flipkart, Instamart, Myntra, Zepto) | region share legend shows "−91%" etc. | the previous-period request answers after the capture settles on some runs; the same code (previous-round capture `a4`) shows them, the `ed980165` capture does not: timing, not code |
| Sales D2C MyFrido / Mobility | 12.0%, 50.2% | C4 |
| Sales Returns, Sales other channels, Amazon SC / VC, OOS loss | none |  |

Versus `before` (the original baseline, 1366): the differences are those of the earlier rounds (Overview, Ads, Logistics, Customer, Support redesigns); none was introduced by this round.


"What stands out" counts on the final data (all even): Overview / Sales / P&L / Ads have none. Customer Overview 4, Acquisition 2, Retention 6, Purchase 4, Segments 4, Spend 4; Support (every tab, Daily) 6; Inventory Health 6, Sales and allocation 6, Inward 4, OOS loss 4; Logistics Performance Forward 4, Reverse 4; Cost Overview 4, B2C 4, FTL/PTL 2, 3PL 2; Courier allocation Overview 6, Pincodes 4, Standards 4, every account page 4 (Delhivery was 2, now 4).

Points **added** in this preview round (A7, shown on the frozen data): Customer Overview "New customers fell 6.3% to 46,808, 23,135 returning."; Acquisition "CAC is Rs 613, down 1.1% on the previous period (Rs 620)."; Retention "Average retention is 5.0% after month 1 and 1.9% after month 6."; Support Daily six points (partial-day, contacts per order, chat reply, SLA, pending over 8 days, calls answered); Cost Overview "FTL/PTL freight is 20.7% of total logistics cost (Rs 84.73 L)."; Sales and allocation two (3D Eye Mask riser, Travel Neck Pillow Without Case faller); Courier allocation account pages "N parcels in 12 months, x% COD" when a page would otherwise show an odd count; spares for Overview / Pincodes / Standards pages exist but did not fire on this data.

## 5. Causes found (read-only investigation `C:\wt-revamp-baseline\laptop\investigation\causes.md`, condensed)

- **D1 P&L "Cost sheet couldn't be loaded":** `src/pnl/cogsLoad.js` -> `/api/cogs-monthly`; any error or empty rows = failed (same rule as main). The function needs `SUPABASE_URL` (Postgres string) and reads `public.product_cogs_monthly`. The other P&L data comes from BigQuery / static files, so only this block fails. Most likely the Preview environment lacks the variable (or the database refuses the preview). Check the Vercel log line `{"route":"cogs-monthly","status":...}`; a 403 would instead mean a non-admin without the cost permission.
- **F1 Inventory Health "API error 500":** the message exists only in `useStaticInv`'s fallback. The static `inv-data-*.json` on a feature-branch preview is older than the 2-hour rule (the hourly bot commits never reach a feature branch), so the page calls `/api/inventory`, which needs the same database variable (`api/_db.js`) and answers 500 without it. `api/inventory.js` is unchanged vs main.
- **F3 Inward Avg sale / DOI / Stock now:** the v2 table joins `stockIndex(invData)`; with F1 failing `invData` is null, so the join gives "-". Same join as main.
- **F2b Sales and allocation Local / Avoidable / No stock:** computed in the browser from sales rows + the Health stock snapshot (`buildFlow(rows, healthIndex(invData))`); "-" only when the snapshot is null (F1).
- **G11:** see item above (plain `fetch` vs middleware 401; Vite dev has no middleware, so it worked locally).
- **G5 Reverse:** server cache key and SQL are correct (shipmentType is in both); the client's stale-data fallback matched the date range only, so after a failed live fetch Reverse could show the saved Forward answer; COD / Prepaid raw data also leaked between directions. Both fixed (`src/logisticsStale.js`, 5 tests).
- **H Support 3 Agent leaderboard:** `AgentCard` is rendered unconditionally as the last card of Demand; present in `ed980165` and HEAD. Cannot be absent unless the support payload itself failed (the page then shows "Couldn't load support data" and no sections) or the card was below the fold. Need Suraj's screenshot.
- **Preview environment, one list:** Preview scope is missing the database variable (D1, F1, F2b, F3); the preview was built from `ed980165`, whose `public/inv-data-*.json` are older than 2 hours (F1); the data files need the login token (G11).

## 6. Hover test (A1), `node .laptop/hover_test.mjs` and `--extra`, 1366x768

`C:\wt-revamp-baseline\laptop\hover_test.json` (89 charts, 32 pages) and `hover_test_extra.json` (72 charts, 41 pages). Card height and page-body height before hover = during = after, tolerance 0.5 px.

Totals: **65 pages, 161 charts: 161 height-equal, 150 floating tooltip, 8 native title tooltip only, 3 no hover detail (Product cost trend lines: every value is printed), 0 outside the viewport.**

| page | charts | height equal | floating tooltip | native title only | no hover detail | max change px |
|---|---|---|---|---|---|---|
| overview | 1 | 1 | 1 | 0 | 0 | 0 |
| sales_overall | 2 | 2 | 2 | 0 | 0 | 0 |
| pnl_channelwise_overall | 2 | 2 | 2 | 0 | 0 | 0 |
| pnl_productcost_overall | 1 | 1 | 0 | 0 | 1 | 0 |
| sales_channel_shopify | 3 | 3 | 3 | 0 | 0 | 0 |
| ads_overall | 3 | 3 | 3 | 0 | 0 | 0 |
| inventory_sales_allocation | 1 | 1 | 1 | 0 | 0 | 0 |
| inventory_inward | 1 | 1 | 1 | 0 | 0 | 0 |
| logistics_perf_forward | 2 | 2 | 2 | 0 | 0 | 0 |
| logistics_cost_overview | 2 | 2 | 2 | 0 | 0 | 0 |
| logistics_perf_reverse | 2 | 2 | 2 | 0 | 0 | 0 |
| customer_intel_overview | 1 | 1 | 1 | 0 | 0 | 0 |
| logistics_cost_b2c | 6 | 6 | 6 | 0 | 0 | 0 |
| customer_intel_acquisition | 6 | 6 | 6 | 0 | 0 | 0 |
| customer_intel_retention | 3 | 3 | 3 | 0 | 0 | 0 |
| logistics_cost_ftlptl | 7 | 7 | 7 | 0 | 0 | 0 |
| customer_intel_purchase | 3 | 3 | 3 | 0 | 0 | 0 |
| customer_intel_segments_rfm | 1 | 1 | 1 | 0 | 0 | 0 |
| logistics_cost_3pl | 5 | 5 | 5 | 0 | 0 | 0 |
| customer_intel_spend_discounts | 2 | 2 | 2 | 0 | 0 | 0 |
| support_overview | 5 | 5 | 5 | 0 | 0 | 0 |
| support_volume | 5 | 5 | 5 | 0 | 0 | 0 |
| support_speed_sla | 5 | 5 | 5 | 0 | 0 | 0 |
| support_calls | 5 | 5 | 5 | 0 | 0 | 0 |
| support_demand | 5 | 5 | 5 | 0 | 0 | 0 |
| support_pending | 5 | 5 | 5 | 0 | 0 | 0 |
| support_detailed_kpis | 5 | 5 | 5 | 0 | 0 | 0 |
| sales_ch_amazon | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_ch_ebo | 3 | 3 | 3 | 0 | 0 | 0 |
| sales_ch_flipkart | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_ch_blinkit | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_ch_cred | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_ch_firstcry | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_ch_instamart | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_ch_zepto | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_ch_myntra | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_ch_offline | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_returns | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_shopify_myfrido | 3 | 3 | 3 | 0 | 0 | 0 |
| sales_shopify_mobility | 3 | 3 | 3 | 0 | 0 | 0 |
| sales_amazon_sc | 2 | 2 | 2 | 0 | 0 | 0 |
| sales_amazon_vc | 1 | 1 | 1 | 0 | 0 | 0 |
| pnl_ch_shopify | 2 | 2 | 1 | 1 | 0 | 0 |
| pnl_ch_ebo | 2 | 2 | 1 | 1 | 0 | 0 |
| pnl_ch_amazon | 2 | 2 | 1 | 1 | 0 | 0 |
| pnl_ch_flipkart | 2 | 2 | 1 | 1 | 0 | 0 |
| pnl_ch_cred | 1 | 1 | 1 | 0 | 0 | 0 |
| pnl_ch_blinkit | 2 | 2 | 1 | 1 | 0 | 0 |
| pnl_ch_firstcry | 1 | 1 | 1 | 0 | 0 | 0 |
| pnl_ch_instamart | 2 | 2 | 1 | 1 | 0 | 0 |
| pnl_ch_zepto | 2 | 2 | 1 | 1 | 0 | 0 |
| pnl_ch_myntra | 1 | 1 | 1 | 0 | 0 | 0 |
| pnl_ch_international | 1 | 1 | 1 | 0 | 0 | 0 |
| pnl_ch_offline | 2 | 2 | 1 | 1 | 0 | 0 |
| pnl_productcost_domestic | 1 | 1 | 0 | 0 | 1 | 0 |
| pnl_productcost_import | 1 | 1 | 0 | 0 | 1 | 0 |
| ads_ch_d2c | 3 | 3 | 3 | 0 | 0 | 0 |
| ads_ch_amazon | 3 | 3 | 3 | 0 | 0 | 0 |
| ads_ch_myntra | 2 | 2 | 2 | 0 | 0 | 0 |
| ads_ch_flipkart | 2 | 2 | 2 | 0 | 0 | 0 |
| ads_ch_zepto | 2 | 2 | 2 | 0 | 0 | 0 |
| ads_ch_blinkit | 2 | 2 | 2 | 0 | 0 | 0 |
| ads_ch_cred | 1 | 1 | 1 | 0 | 0 | 0 |
| ads_ch_instamart | 2 | 2 | 2 | 0 | 0 | 0 |
| inventory_oos_loss | 1 | 1 | 1 | 0 | 0 | 0 |

## 7. Measurements (`.laptop/measure.mjs` through `capture.mjs`, set `C:\wt-revamp-baseline\laptop\after`)

Flags: gutters left / right within 2 px of 24 (below 1440) or 32 (1440 and up); minimum vertical gap 16 (>= 15.5); headline height (limit 500 at 1366); max bottom-empty <= 60; overflow = elements that spill without being a table scroller or ellipsis (count of all in brackets).

### 7.1 Out-of-limit values and why

At **1366x768** (the laptop the limits were set for):

| value out of limit | pages | reason |
|---|---|---|
| headline > 500 | Logistics Performance Forward / Reverse 552.7 | minimum without removing a figure (hero, two tile groups, status box, chart, legend) |
| headline > 500 | Sales Returns 548.3; Product cost Overall and Import 506.6 | not in the A2 list: these are the first wide card of the page, not a headline card; left |
| bottom-empty > 60 | Logistics Performance Reverse (178) | the Reverse cache answer has a short courier table next to a taller chart; existed in every earlier capture |
| bottom-empty > 60 | Product cost Import (1280 only) and Packaging | mock-data empty states (the product-cost mock has no ledger rows for these tabs) |
| gutter off | Product cost In-house | a single centred card on the mock (243 / 243) |
| overflow (not a table scroller) | Ads overall 2, Alloc standards 4, Inventory Health 2, Sales D2C / EBO / Flipkart / MyFrido / Mobility / Returns 2-6, Logistics Performance 4-5 | all present in the previous round or earlier with the same counts (checked against `before`, `after_ed980165` and a pristine `ed980165` capture): 13 px ROAS bar track, underline glyph elements, a 30 px wider Inventory detail table, Sales revenue tile label, the "→" arrows of the NDR flow (positioned at right: -13 px on purpose) |
| flagged `API-ERR` by the script | Ads Flipkart / Myntra, P&L Offline, Sales Firstcry / Flipkart / Instamart | false positive: the script's pattern matches the number 503 in the data; the pages render normally |

At **1280x720** the same set plus: Courier allocation Overview 1, Customer Segments & RFM 2, OOS loss 15 (the "stock" sub-label of the OOS-since cell, 7 px; same count in the earlier sweep), Sales Returns 4 (all previously reported). At **1920x1080** the headline heights are 539-680 px by design (charts keep their taller size from 1440 up); gutters 32 and vertical gaps 16 hold on every page.

Gutters: 24 (1280 / 1366) and 32 (1440 / 1920) on every page except the In-house mock page. Minimum vertical gap: 16 (15.9-16.1) on every page. No page has horizontal scroll.

#### Headline card height (px), per page and size

| page | original baseline | previous round | now 1366 | now 1280 | now 1440 | now 1920 | note |
|---|---|---|---|---|---|---|---|
| ads_ch_amazon | - | - | 492.3 | 494.5 | 592.3 | 591.8 |  |
| ads_ch_blinkit | - | - | 492.3 | 494.5 | 592.3 | 591.8 |  |
| ads_ch_cred | - | - | 300.0 | 300.0 | 304.0 | 310.0 |  |
| ads_ch_d2c | - | - | 492.3 | 511.8 | 592.3 | 591.8 |  |
| ads_ch_flipkart | - | - | 492.3 | 494.5 | 592.3 | 591.8 |  |
| ads_ch_instamart | - | - | 492.3 | 494.5 | 592.3 | 591.8 |  |
| ads_ch_myntra | - | - | 492.3 | 494.5 | 592.3 | 591.8 |  |
| ads_ch_zepto | - | - | 492.3 | 494.5 | 575.8 | 591.8 |  |
| ads_overall | 651.3 | 539.3 | 475.8 | 475.8 | 575.8 | 591.8 |  |
| alloc_overview | 416.2 | 416.2 | 416.2 | 414.4 | 415.5 | 415.5 |  |
| alloc_pincodes | 472.3 | 464.3 | 464.3 | 496.2 | 468.3 | 452.9 |  |
| alloc_rule_proposals | 254.2 | 246.2 | 246.2 | 281.6 | 250.2 | 232.8 |  |
| alloc_standards_cost | 410.0 | 402.0 | 402.0 | 402.0 | 396.0 | 396.0 |  |
| customer_intel_acquisition | 856.3 | 474.2 | 448.9 | 466.5 | 517.3 | 522.4 |  |
| customer_intel_overview | 990.8 | 558.4 | 499.6 | 515.5 | 620.7 | 626.4 | fixed this round (was 531.6) |
| customer_intel_purchase | 449.0 | 252.2 | 215.7 | 238.8 | 221.3 | 226.4 |  |
| customer_intel_retention | 424.8 | 227.9 | 215.7 | 227.0 | 221.3 | 226.4 |  |
| customer_intel_segments_rfm | 448.3 | 238.4 | 238.4 | 236.8 | 227.3 | 232.4 |  |
| customer_intel_spend_discounts | 790.3 | 493.4 | 468.2 | 466.5 | 536.5 | 541.7 |  |
| inventory_health | 331.6 | 255.9 | 255.9 | 254.3 | 261.4 | 262.0 |  |
| inventory_inward | 755.8 | 536.7 | 496.7 | 495.0 | 538.2 | 514.5 |  |
| inventory_oos_loss | - | - | 314.2 | 312.5 | 319.7 | 320.3 |  |
| inventory_sales_allocation | 696.3 | 525.9 | 485.9 | 481.7 | 512.3 | 493.2 |  |
| logistics_cost_3pl | 610.6 | 505.8 | 438.1 | 455.1 | 508.9 | 508.9 |  |
| logistics_cost_b2c | 610.6 | 505.8 | 457.3 | 455.1 | 526.5 | 526.5 |  |
| logistics_cost_ftlptl | 634.6 | 529.8 | 457.3 | 475.4 | 526.5 | 526.5 |  |
| logistics_cost_overview | 662.8 | 553.8 | 497.6 | 495.4 | 566.8 | 546.5 |  |
| logistics_perf_forward | 820.3 | 558.2 | 552.7 | 552.7 | 636.7 | 636.7 | > 500: minimum without removing a figure |
| logistics_perf_reverse | 820.3 | 558.2 | 552.7 | 552.7 | 636.7 | 636.7 | > 500: same card |
| overview | 595.3 | 549.8 | 499.8 | 512.7 | 567.6 | 541.4 |  |
| pnl_ch_amazon | - | - | 484.3 | 494.3 | 564.1 | 543.0 |  |
| pnl_ch_blinkit | - | - | 484.3 | 494.3 | 564.1 | 543.0 |  |
| pnl_ch_cred | - | - | 460.1 | 468.4 | 541.9 | 527.7 |  |
| pnl_ch_ebo | - | - | 441.6 | 474.0 | 521.4 | 527.7 |  |
| pnl_ch_firstcry | - | - | 460.1 | 468.4 | 494.1 | 527.7 |  |
| pnl_ch_flipkart | - | - | 484.3 | 494.3 | 564.1 | 543.0 |  |
| pnl_ch_instamart | - | - | 484.3 | 494.3 | 564.1 | 543.0 |  |
| pnl_ch_international | - | - | 42.5 | 42.5 | 42.5 | 42.5 | no headline card (empty state) |
| pnl_ch_myntra | - | - | 460.1 | 468.4 | 541.9 | 527.7 |  |
| pnl_ch_offline | - | - | 441.6 | 451.5 | 521.4 | 527.7 |  |
| pnl_ch_shopify | - | - | 484.3 | 494.3 | 564.1 | 543.0 |  |
| pnl_ch_zepto | - | - | 484.3 | 494.3 | 564.1 | 543.0 |  |
| pnl_channelwise_overall | 61.0 | 61.0 | 497.4 | 529.9 | 573.2 | 574.6 |  |
| pnl_productcost_domestic | - | - | 482.6 | 467.6 | 494.5 | 564.5 |  |
| pnl_productcost_import | - | - | 506.6 | 491.6 | 518.5 | 564.5 | > 500: same, mock data |
| pnl_productcost_inhouse | - | - | 293.8 | 293.8 | - | - | single small card |
| pnl_productcost_overall | 516.8 | 506.6 | 506.6 | 491.6 | 518.5 | 588.5 | > 500: first card of the Product cost page (not a headline) |
| pnl_productcost_packaging | - | - | 69.3 | 69.3 | 69.3 | 69.3 | single small card |
| sales_amazon_sc | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_amazon_vc | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_amazon | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_blinkit | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_cred | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_ebo | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_firstcry | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_flipkart | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_instamart | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_international | - | - | 143.0 | 143.0 | 143.0 | 123.5 | no headline card (empty state) |
| sales_ch_myntra | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_offline | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_ch_zepto | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_channel_shopify | 562.0 | 534.0 | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_overall | 584.0 | 556.0 | 484.5 | 482.5 | 550.3 | 541.4 |  |
| sales_returns | - | - | 548.3 | 546.5 | 614.7 | 615.9 | > 500: not in the A2 list (first card of Return analysis) |
| sales_shopify_mobility | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| sales_shopify_myfrido | - | - | 484.5 | 482.5 | 550.3 | 540.4 |  |
| support_calls | 893.6 | 558.2 | 460.7 | 483.9 | 538.7 | 538.7 |  |
| support_demand | 893.6 | 558.2 | 460.7 | 483.9 | 538.7 | 538.7 |  |
| support_detailed_kpis | 893.6 | 558.2 | 460.7 | 483.9 | 538.7 | 538.7 |  |
| support_overview | 893.6 | 558.2 | 460.7 | 483.9 | 538.7 | 538.7 |  |
| support_pending | 893.6 | 558.2 | 460.7 | 483.9 | 538.7 | 538.7 |  |
| support_speed_sla | 893.6 | 558.2 | 460.7 | 483.9 | 538.7 | 538.7 |  |
| support_volume | 893.6 | 558.2 | 460.7 | 483.9 | 538.7 | 538.7 |  |

### 7.2 Tables

Per page, three sizes. Cell columns: gutter left / right, minimum vertical gap, headline height, max bottom-empty, overflow real (all).


#### 1366x768

| page | gutter L/R | min v-gap | headline | max bottom-empty | overflow real(all) | flags |
|---|---|---|---|---|---|---|
| ads_ch_amazon | 24/24 | 15.9 | 492.3 | 4.3 | 0(0) |  |
| ads_ch_blinkit | 24/24 | 16 | 492.3 | 4.8 | 0(0) |  |
| ads_ch_cred | 24/24 | 15.9 | 300 | 12.8 | 0(0) |  |
| ads_ch_d2c | 24/24 | 15.9 | 492.3 | 4.3 | 0(0) |  |
| ads_ch_flipkart | 24/24 | 15.9 | 492.3 | 4.3 | 0(0) | API-ERR |
| ads_ch_instamart | 24/24 | 15.9 | 492.3 | 4.8 | 0(0) |  |
| ads_ch_myntra | 24/24 | 16 | 492.3 | 4.3 | 0(0) | API-ERR |
| ads_ch_zepto | 24/24 | 16 | 492.3 | 4.8 | 0(0) |  |
| ads_overall | 24/24 | 15.9 | 475.8 | 4.3 | 2(2) | OVERFLOW |
| alloc_overview | 24/24 | 16 | 416.2 | 14.8 | 0(1) |  |
| alloc_pincodes | 24/24 | 16 | 464.3 | 14.8 | 0(0) |  |
| alloc_rule_proposals | 24/24 | 16 | 246.2 | 2 | 0(0) |  |
| alloc_standards_cost | 24/24 | 16 | 402 | 14.8 | 4(4) | OVERFLOW |
| customer_intel_acquisition | 24/24 | 15.9 | 448.9 | 11.2 | 0(5) |  |
| customer_intel_overview | 24/24 | 15.9 | 499.6 | 15.3 | 0(14) |  |
| customer_intel_purchase | 24/24 | 15.9 | 215.7 | 29.5 | 0(16) |  |
| customer_intel_retention | 24/24 | 15.9 | 215.7 | 11.2 | 0(4) |  |
| customer_intel_segments_rfm | 24/24 | 15.9 | 238.4 | 21 | 0(4) |  |
| customer_intel_spend_discounts | 24/24 | 15.9 | 468.2 | 11.2 | 0(5) |  |
| inventory_health | 24/24 | 15.9 | 255.9 | 15.5 | 2(8) | OVERFLOW |
| inventory_inward | 24/24 | 15.9 | 496.7 | 15.5 | 0(7) |  |
| inventory_oos_loss | 24/24 | 15.9 | 314.2 | 15.5 | 0(5) |  |
| inventory_sales_allocation | 24/24 | 15.9 | 485.9 | 15.5 | 0(5) |  |
| logistics_cost_3pl | 24/24 | 16 | 438.1 | 16 | 0(0) |  |
| logistics_cost_b2c | 24/24 | 16 | 457.3 | 11 | 0(0) |  |
| logistics_cost_ftlptl | 24/24 | 16 | 457.3 | 15.5 | 0(0) |  |
| logistics_cost_overview | 24/24 | 16 | 497.6 | 11 | 0(0) |  |
| logistics_perf_forward | 24/24 | 15.9 | 552.7 | 34.3 | 4(5) | OVERFLOW HEAD>500 |
| logistics_perf_reverse | 24/24 | 16 | 552.7 | 178 | 4(5) | EMPTY>60 OVERFLOW HEAD>500 |
| overview | 24/24 | 16 | 499.8 | 8.3 | 0(2) |  |
| pnl_ch_amazon | 24/24 | 15.9 | 484.3 | 7.4 | 0(21) |  |
| pnl_ch_blinkit | 24/24 | 15.9 | 484.3 | 7.4 | 0(19) |  |
| pnl_ch_cred | 24/24 | 15.9 | 460.1 | 5.3 | 0(13) |  |
| pnl_ch_ebo | 24/24 | 15.9 | 441.6 | 5.3 | 0(21) |  |
| pnl_ch_firstcry | 24/24 | 15.9 | 460.1 | 5.3 | 0(13) |  |
| pnl_ch_flipkart | 24/24 | 15.9 | 484.3 | 7.4 | 0(21) |  |
| pnl_ch_instamart | 24/24 | 15.9 | 484.3 | 7.4 | 0(19) |  |
| pnl_ch_international | 24/24 | 15.9 | 42.5 | 6 | 0(9) |  |
| pnl_ch_myntra | 24/24 | 15.9 | 460.1 | 5.3 | 0(13) |  |
| pnl_ch_offline | 24/24 | 15.9 | 441.6 | 5.3 | 0(17) | API-ERR |
| pnl_ch_shopify | 24/24 | 15.9 | 484.3 | 5.3 | 0(21) |  |
| pnl_ch_zepto | 24/24 | 15.9 | 484.3 | 7.4 | 0(19) |  |
| pnl_channelwise_overall | 24/24 | 16 | 497.4 | 5.3 | 0(11) |  |
| pnl_productcost_domestic | 24/24 | 15.9 | 482.6 | 25.1 | 0(1) |  |
| pnl_productcost_import | 24/24 | 15.9 | 506.6 | 202 | 0(1) | EMPTY>60 HEAD>500 |
| pnl_productcost_inhouse | 243/243 | None | 293.8 | 2 | 0(0) | GUTTER |
| pnl_productcost_overall | 24/24 | 15.9 | 506.6 | 15.3 | 0(1) | HEAD>500 |
| pnl_productcost_packaging | 24/24 | 15.9 | 69.3 | 294 | 0(0) | EMPTY>60 |
| sales_amazon_sc | 24/24 | 16 | 484.5 | 16 | 0(3) |  |
| sales_amazon_vc | 24/24 | 15.9 | 484.5 | 10.4 | 0(0) |  |
| sales_ch_amazon | 24/24 | 16 | 484.5 | 16 | 0(3) |  |
| sales_ch_blinkit | 24/24 | 16 | 484.5 | 20.5 | 0(0) |  |
| sales_ch_cred | 24/24 | 15.9 | 484.5 | 16 | 0(1) |  |
| sales_ch_ebo | 24/24 | 15.9 | 484.5 | 16 | 5(13) | OVERFLOW |
| sales_ch_firstcry | 24/24 | 15.9 | 484.5 | 16 | 0(0) | API-ERR |
| sales_ch_flipkart | 24/24 | 16 | 484.5 | 16 | 1(1) | OVERFLOW API-ERR |
| sales_ch_instamart | 24/24 | 15.9 | 484.5 | 16 | 0(0) | API-ERR |
| sales_ch_international | 24/24 | None | 143 | 2.5 | 0(0) |  |
| sales_ch_myntra | 24/24 | 15.9 | 484.5 | 16 | 0(0) |  |
| sales_ch_offline | 24/24 | 15.9 | 484.5 | 16 | 0(6) |  |
| sales_ch_zepto | 24/24 | 15.9 | 484.5 | 16 | 0(0) |  |
| sales_channel_shopify | 24/24 | 15.9 | 484.5 | 16 | 2(15) | OVERFLOW |
| sales_overall | 24/24 | 15.9 | 484.5 | 16 | 0(6) |  |
| sales_returns | 24/24 | 15.9 | 548.3 | 34 | 4(6) | OVERFLOW HEAD>500 |
| sales_shopify_mobility | 24/24 | 15.9 | 484.5 | 16 | 2(16) | OVERFLOW |
| sales_shopify_myfrido | 24/24 | 15.9 | 484.5 | 16 | 3(14) | OVERFLOW |
| support_calls | 24/24 | 15.9 | 460.7 | 20.3 | 0(5) |  |
| support_demand | 24/24 | 15.9 | 460.7 | 20.3 | 0(5) |  |
| support_detailed_kpis | 24/24 | 15.9 | 460.7 | 20.3 | 0(5) |  |
| support_overview | 24/24 | 15.9 | 460.7 | 20.3 | 0(5) |  |
| support_pending | 24/24 | 15.9 | 460.7 | 20.3 | 0(5) |  |
| support_speed_sla | 24/24 | 15.9 | 460.7 | 20.3 | 0(5) |  |
| support_volume | 24/24 | 15.9 | 460.7 | 20.3 | 0(5) |  |

#### 1920x1080

| page | gutter L/R | min v-gap | headline | max bottom-empty | overflow real(all) | flags |
|---|---|---|---|---|---|---|
| ads_ch_amazon | 32/32 | 15.9 | 591.8 | 4.8 | 0(0) | HEAD>500 |
| ads_ch_blinkit | 32/32 | 15.9 | 591.8 | 4.8 | 0(0) | HEAD>500 |
| ads_ch_cred | 32/32 | 15.9 | 310 | 12.8 | 0(0) |  |
| ads_ch_d2c | 32/32 | 15.9 | 591.8 | 4.8 | 0(0) | HEAD>500 |
| ads_ch_flipkart | 32/32 | 15.9 | 591.8 | 4.8 | 0(0) | HEAD>500 API-ERR |
| ads_ch_instamart | 32/32 | 15.9 | 591.8 | 4.8 | 0(0) | HEAD>500 |
| ads_ch_myntra | 32/32 | 15.9 | 591.8 | 4.8 | 0(0) | HEAD>500 API-ERR |
| ads_ch_zepto | 32/32 | 15.9 | 591.8 | 4.8 | 0(0) | HEAD>500 |
| ads_overall | 32/32 | 16 | 591.8 | 4.8 | 2(2) | OVERFLOW HEAD>500 |
| alloc_overview | 32/32 | 16 | 415.5 | 22 | 0(0) |  |
| alloc_pincodes | 32/32 | 15.9 | 452.9 | 14.8 | 0(0) |  |
| alloc_rule_proposals | 32/32 | 16 | 232.8 | 2 | 0(0) |  |
| alloc_standards_cost | 32/32 | 16 | 396 | 14.8 | 4(4) | OVERFLOW |
| customer_intel_acquisition | 32/32 | 15.9 | 522.4 | 11.2 | 0(5) | HEAD>500 |
| customer_intel_overview | 32/32 | 16 | 626.4 | 15.3 | 0(14) | HEAD>500 |
| customer_intel_purchase | 32/32 | 16 | 226.4 | 13 | 0(16) |  |
| customer_intel_retention | 32/32 | 15.9 | 226.4 | 11.2 | 0(4) |  |
| customer_intel_segments_rfm | 32/32 | 15.9 | 232.4 | 21 | 0(4) |  |
| customer_intel_spend_discounts | 32/32 | 15.9 | 541.7 | 11.2 | 0(5) | HEAD>500 |
| inventory_health | 32/32 | 15.9 | 262 | 15.5 | 0(6) |  |
| inventory_inward | 32/32 | 16 | 514.5 | 15.5 | 0(7) | HEAD>500 |
| inventory_oos_loss | 32/32 | 15.9 | 320.3 | 15.5 | 0(5) |  |
| inventory_sales_allocation | 32/32 | 15.9 | 493.2 | 15.5 | 0(5) |  |
| logistics_cost_3pl | 32/32 | 16 | 508.9 | 16 | 0(0) | HEAD>500 |
| logistics_cost_b2c | 32/32 | 16 | 526.5 | 11 | 0(0) | HEAD>500 |
| logistics_cost_ftlptl | 32/32 | 16 | 526.5 | 15.5 | 0(0) | HEAD>500 |
| logistics_cost_overview | 32/32 | 16 | 546.5 | 12.5 | 0(0) | HEAD>500 |
| logistics_perf_forward | 32/32 | 15.9 | 636.7 | 34.3 | 4(5) | OVERFLOW HEAD>500 |
| logistics_perf_reverse | 32/32 | 15.9 | 636.7 | 174 | 4(5) | EMPTY>60 OVERFLOW HEAD>500 |
| overview | 32/32 | 16 | 541.4 | 8.4 | 0(2) | HEAD>500 |
| pnl_ch_amazon | 32/32 | 15.9 | 543 | 7.4 | 0(21) | HEAD>500 |
| pnl_ch_blinkit | 32/32 | 15.9 | 543 | 7.4 | 0(19) | HEAD>500 |
| pnl_ch_cred | 32/32 | 15.9 | 527.7 | 5.3 | 0(13) | HEAD>500 |
| pnl_ch_ebo | 32/32 | 15.9 | 527.7 | 5.3 | 0(21) | HEAD>500 |
| pnl_ch_firstcry | 32/32 | 15.9 | 527.7 | 5.3 | 0(13) | HEAD>500 |
| pnl_ch_flipkart | 32/32 | 15.9 | 543 | 7.4 | 0(21) | HEAD>500 |
| pnl_ch_instamart | 32/32 | 16 | 543 | 7.4 | 0(19) | HEAD>500 |
| pnl_ch_international | 32/32 | 15.9 | 42.5 | 6 | 0(9) |  |
| pnl_ch_myntra | 32/32 | 15.9 | 527.7 | 5.3 | 0(13) | HEAD>500 |
| pnl_ch_offline | 32/32 | 15.9 | 527.7 | 5.3 | 0(17) | HEAD>500 API-ERR |
| pnl_ch_shopify | 32/32 | 15.9 | 543 | 5.3 | 0(21) | HEAD>500 |
| pnl_ch_zepto | 32/32 | 16 | 543 | 7.4 | 0(19) | HEAD>500 |
| pnl_channelwise_overall | 32/32 | 16 | 574.6 | 5.3 | 0(11) | HEAD>500 |
| pnl_productcost_domestic | 32/32 | 15.9 | 564.5 | 25.1 | 0(1) | HEAD>500 |
| pnl_productcost_import | 32/32 | 15.9 | 564.5 | 202 | 0(1) | EMPTY>60 HEAD>500 |
| pnl_productcost_inhouse | 520/520 | None | None | 2 | 0(0) | GUTTER |
| pnl_productcost_overall | 32/32 | 15.9 | 588.5 | 15.3 | 0(1) | HEAD>500 |
| pnl_productcost_packaging | 32/32 | 15.9 | 69.3 | 294 | 0(0) | EMPTY>60 |
| sales_amazon_sc | 32/32 | 16 | 540.4 | 16 | 0(3) | HEAD>500 |
| sales_amazon_vc | 32/32 | 15.9 | 540.4 | 10.4 | 0(0) | HEAD>500 |
| sales_ch_amazon | 32/32 | 16 | 540.4 | 16 | 0(3) | HEAD>500 |
| sales_ch_blinkit | 32/32 | 16 | 540.4 | 20.5 | 0(0) | HEAD>500 |
| sales_ch_cred | 32/32 | 15.9 | 540.4 | 16 | 0(1) | HEAD>500 |
| sales_ch_ebo | 32/32 | 15.9 | 540.4 | 16 | 0(0) | HEAD>500 |
| sales_ch_firstcry | 32/32 | 15.9 | 540.4 | 16 | 0(0) | HEAD>500 API-ERR |
| sales_ch_flipkart | 32/32 | 16 | 540.4 | 16 | 0(0) | HEAD>500 API-ERR |
| sales_ch_instamart | 32/32 | 15.9 | 540.4 | 16 | 0(0) | HEAD>500 API-ERR |
| sales_ch_international | 32/32 | None | 123.5 | 2.5 | 0(0) |  |
| sales_ch_myntra | 32/32 | 15.9 | 540.4 | 16 | 0(0) | HEAD>500 |
| sales_ch_offline | 32/32 | 15.9 | 540.4 | 16 | 0(5) | HEAD>500 |
| sales_ch_zepto | 32/32 | 15.9 | 540.4 | 16 | 0(0) | HEAD>500 |
| sales_channel_shopify | 32/32 | 15.9 | 540.4 | 16 | 0(6) | HEAD>500 |
| sales_overall | 32/32 | 16 | 541.4 | 16 | 0(6) | HEAD>500 |
| sales_returns | 32/32 | 15.9 | 615.9 | 16 | 0(3) | HEAD>500 |
| sales_shopify_mobility | 32/32 | 15.9 | 540.4 | 16 | 0(6) | HEAD>500 |
| sales_shopify_myfrido | 32/32 | 15.9 | 540.4 | 16 | 0(6) | HEAD>500 |
| support_calls | 32/32 | 16 | 538.7 | 15.5 | 0(5) | HEAD>500 |
| support_demand | 32/32 | 16 | 538.7 | 15.5 | 0(5) | HEAD>500 |
| support_detailed_kpis | 32/32 | 16 | 538.7 | 15.5 | 0(5) | HEAD>500 |
| support_overview | 32/32 | 16 | 538.7 | 15.5 | 0(5) | HEAD>500 |
| support_pending | 32/32 | 16 | 538.7 | 15.5 | 0(5) | HEAD>500 |
| support_speed_sla | 32/32 | 16 | 538.7 | 15.5 | 0(5) | HEAD>500 |
| support_volume | 32/32 | 16 | 538.7 | 15.5 | 0(5) | HEAD>500 |

#### 1280x720

| page | gutter L/R | min v-gap | headline | max bottom-empty | overflow real(all) | flags |
|---|---|---|---|---|---|---|
| ads_ch_amazon | 24/24 | 15.9 | 494.5 | 4.3 | 0(0) |  |
| ads_ch_blinkit | 24/24 | 16 | 494.5 | 4.3 | 0(0) |  |
| ads_ch_cred | 24/24 | 15.9 | 300 | 12.8 | 0(0) |  |
| ads_ch_d2c | 24/24 | 16 | 511.8 | 4.3 | 0(0) | HEAD>500 |
| ads_ch_flipkart | 24/24 | 15.9 | 494.5 | 4.3 | 0(0) | API-ERR |
| ads_ch_instamart | 24/24 | 15.9 | 494.5 | 4.3 | 0(0) |  |
| ads_ch_myntra | 24/24 | 16 | 494.5 | 4.3 | 0(0) | API-ERR |
| ads_ch_zepto | 24/24 | 16 | 494.5 | 4.3 | 0(0) |  |
| ads_overall | 24/24 | 16 | 475.8 | 4.3 | 2(2) | OVERFLOW |
| alloc_overview | 24/24 | 16 | 414.4 | 14.8 | 1(1) | OVERFLOW |
| alloc_pincodes | 24/24 | 15.9 | 496.2 | 14.8 | 0(0) |  |
| alloc_rule_proposals | 24/24 | 16 | 281.6 | 20 | 0(2) |  |
| alloc_standards_cost | 24/24 | 16 | 402 | 14.8 | 4(4) | OVERFLOW |
| customer_intel_acquisition | 24/24 | 15.9 | 466.5 | 11.2 | 0(5) |  |
| customer_intel_overview | 24/24 | 15.9 | 515.5 | 15.3 | 0(14) | HEAD>500 |
| customer_intel_purchase | 24/24 | 15.9 | 238.8 | 13.1 | 0(17) |  |
| customer_intel_retention | 24/24 | 15.9 | 227 | 11.2 | 0(4) |  |
| customer_intel_segments_rfm | 24/24 | 15.9 | 236.8 | 21.6 | 2(23) | OVERFLOW |
| customer_intel_spend_discounts | 24/24 | 16 | 466.5 | 11.2 | 0(6) |  |
| inventory_health | 24/24 | 15.9 | 254.3 | 15.5 | 1(8) | OVERFLOW |
| inventory_inward | 24/24 | 16 | 495 | 15.5 | 0(8) |  |
| inventory_oos_loss | 24/24 | 15.9 | 312.5 | 15.5 | 15(34) | OVERFLOW |
| inventory_sales_allocation | 24/24 | 15.9 | 481.7 | 15.5 | 0(5) |  |
| logistics_cost_3pl | 24/24 | 16 | 455.1 | 16 | 0(0) |  |
| logistics_cost_b2c | 24/24 | 16 | 455.1 | 11 | 0(0) |  |
| logistics_cost_ftlptl | 24/24 | 16 | 475.4 | 15.5 | 0(0) |  |
| logistics_cost_overview | 24/24 | 16 | 495.4 | 12 | 0(0) |  |
| logistics_perf_forward | 24/24 | 15.9 | 552.7 | 35.3 | 4(5) | OVERFLOW HEAD>500 |
| logistics_perf_reverse | 24/24 | 16 | 552.7 | 178 | 4(5) | EMPTY>60 OVERFLOW HEAD>500 |
| overview | 24/24 | 16 | 512.7 | 8.3 | 0(2) | HEAD>500 |
| pnl_ch_amazon | 24/24 | 15.9 | 494.3 | 7.4 | 0(21) |  |
| pnl_ch_blinkit | 24/24 | 15.9 | 494.3 | 7.4 | 0(19) |  |
| pnl_ch_cred | 24/24 | 16 | 468.4 | 5.3 | 0(13) |  |
| pnl_ch_ebo | 24/24 | 15.9 | 474 | 5.3 | 0(21) |  |
| pnl_ch_firstcry | 24/24 | 16 | 468.4 | 5.3 | 0(13) |  |
| pnl_ch_flipkart | 24/24 | 15.9 | 494.3 | 7.4 | 0(21) |  |
| pnl_ch_instamart | 24/24 | 15.9 | 494.3 | 7.4 | 0(19) |  |
| pnl_ch_international | 24/24 | 16 | 42.5 | 6 | 0(9) |  |
| pnl_ch_myntra | 24/24 | 16 | 468.4 | 5.3 | 0(13) |  |
| pnl_ch_offline | 24/24 | 15.9 | 451.5 | 5.3 | 0(17) | API-ERR |
| pnl_ch_shopify | 24/24 | 15.9 | 494.3 | 5.3 | 0(21) |  |
| pnl_ch_zepto | 24/24 | 15.9 | 494.3 | 7.4 | 0(19) |  |
| pnl_channelwise_overall | 24/24 | 15.9 | 529.9 | 5.3 | 0(11) | HEAD>500 |
| pnl_productcost_domestic | 24/24 | 15.9 | 467.6 | 16.4 | 0(1) |  |
| pnl_productcost_import | 24/24 | 15.9 | 491.6 | 202 | 0(1) | EMPTY>60 |
| pnl_productcost_inhouse | 200/200 | None | 293.8 | 2 | 0(0) | GUTTER |
| pnl_productcost_overall | 24/24 | 15.9 | 491.6 | 15.3 | 0(1) |  |
| pnl_productcost_packaging | 24/24 | 15.9 | 69.3 | 294 | 1(1) | EMPTY>60 OVERFLOW |
| sales_amazon_sc | 24/24 | 15.9 | 482.5 | 16 | 0(3) |  |
| sales_amazon_vc | 24/24 | 15.9 | 482.5 | 10.4 | 0(0) |  |
| sales_ch_amazon | 24/24 | 15.9 | 482.5 | 16 | 0(3) |  |
| sales_ch_blinkit | 24/24 | 15.9 | 482.5 | 20.5 | 0(0) |  |
| sales_ch_cred | 24/24 | 15.9 | 482.5 | 16 | 0(1) |  |
| sales_ch_ebo | 24/24 | 15.9 | 482.5 | 16 | 6(14) | OVERFLOW |
| sales_ch_firstcry | 24/24 | 15.9 | 482.5 | 16 | 0(0) | API-ERR |
| sales_ch_flipkart | 24/24 | 15.9 | 482.5 | 11 | 0(0) | API-ERR |
| sales_ch_instamart | 24/24 | 15.9 | 482.5 | 16 | 0(0) | API-ERR |
| sales_ch_international | 24/24 | None | 143 | 2.5 | 0(0) |  |
| sales_ch_myntra | 24/24 | 15.9 | 482.5 | 16 | 0(0) |  |
| sales_ch_offline | 24/24 | 15.9 | 482.5 | 16 | 0(9) |  |
| sales_ch_zepto | 24/24 | 15.9 | 482.5 | 16 | 0(0) |  |
| sales_channel_shopify | 24/24 | 15.9 | 482.5 | 16 | 3(15) | OVERFLOW |
| sales_overall | 24/24 | 15.9 | 482.5 | 16 | 0(6) |  |
| sales_returns | 24/24 | 16 | 546.5 | 34 | 4(6) | OVERFLOW HEAD>500 |
| sales_shopify_mobility | 24/24 | 15.9 | 482.5 | 16 | 3(16) | OVERFLOW |
| sales_shopify_myfrido | 24/24 | 15.9 | 482.5 | 16 | 4(14) | OVERFLOW |
| support_calls | 24/24 | 16 | 483.9 | 20.3 | 0(9) |  |
| support_demand | 24/24 | 16 | 483.9 | 20.3 | 0(9) |  |
| support_detailed_kpis | 24/24 | 16 | 483.9 | 20.3 | 0(9) |  |
| support_overview | 24/24 | 16 | 483.9 | 20.3 | 0(9) |  |
| support_pending | 24/24 | 16 | 483.9 | 20.3 | 0(9) |  |
| support_speed_sla | 24/24 | 16 | 483.9 | 20.3 | 0(9) |  |
| support_volume | 24/24 | 16 | 483.9 | 20.3 | 0(9) |  |

#### FLAGGED SUMMARY


## 8. Theme and font scan (1366, 73 pages)

`node .laptop/theme_scan.mjs --tag fin` and `--extra --tag fin`, report `.laptop/theme_report.py fin`: fonts `Inter` only; colours: no chart mark, legend dot, bar or in-cell bar outside palette greens, slate, semantic red / amber and neutrals. Only exception reported by the scan: the sales state-map tile fills (intensity ramp of one green, by design). Underline scan (`.laptop/_underline_scan.mjs`): no underlined text on any page after the A9 fix (before it: Support 8 small links per tab, Courier allocation 1).

## 9. NavAI

CLAUDE.md rule: list what NavAI must update. Assessment (nothing changes a figure definition or an `api/*` endpoint):

- `frido-data-connector/knowledge/ENDPOINT_MAP.md` item 49 (Customer label notes) mentions "Interactions" as the Support headline term; add: the Support headline now leads with Service health (first response time of the chat agent, resolution rate FCR, pending beyond SLA = parent + child open over 8 days, escalation rate, calls answered) and Load (unique customers, ITO, ITU, tasks per order, tasks per unit); "Interactions" is in the channel mix and Detailed KPIs, no longer the headline number (it is partial before 11:00 IST). Mention that MCR is only in Detailed KPIs.
- `PULSE_METRICS.md` (+ `docs/` mirror): add **Ad spend % of sales = ad spend / ex-GST sales of the channels that run ads = 1 / ROAS** (Overview Marketing card; previous period = previous ad spend / previous ex-GST sales of the same channels; CRED excluded because the payload has no previous CRED spend), and note that LTV : CAC on Overview uses the Customer page field `kpis.ltvCac` (target 3x). D2C sub-channel "vs previous" is the existing previous-period revenue; Cost / Courier allocation "What stands out" wording is generated text, not a metric.
- `frido-data-connector/lib/` (P&L tool, OOS SQL, CN tool): no copied logic changed. `repo-scope.json`: no new endpoint. `docs/pulse_test_set.csv`: add two test questions ("What is ad spend as % of sales last month?" -> 1 / ROAS; "What is pending beyond SLA in support?" -> parent + child open over 8 days).
- Reminder: merging to main does **not** redeploy the connector. A manual `gcloud` canary redeploy is only needed after this branch is released to main and only if the two wording items above are added.

## 10. Not done / limits

- Logistics Performance headline stays 552.7 px at 1366 (A2): the hero, two tile groups, status box, chart and legend are all figures; lower needs a figure removed.
- Sales Returns first card 548.3 px and Product cost Overall / Import 506.6 px are not in the A2 list; left.
- Support Agent leaderboard could not be reproduced (summary 7).
- Remaining tall cards listed under A3 are tables of record (windowed Inventory detail, Detailed KPIs); capping them would break the windowing / the section jump.
- The preview-only failures (D1, F1, F3, F2b) cannot be verified locally: they depend on the Vercel Preview environment.
- No push, no PR, no main merge, no deploy.

## 11. Crops (old left, new right; `docs/responsive/preview_round_crops/`)

- A2 Overview headline: ![a2_overview](preview_round_crops/a2_overview.png)
- A2 Sales headline: ![a2_sales_overall](preview_round_crops/a2_sales_overall.png)
- A2 P&L headline: ![a2_pnl_channelwise_overall](preview_round_crops/a2_pnl_channelwise_overall.png)
- A2 Ads headline: ![a2_ads_overall](preview_round_crops/a2_ads_overall.png)
- A2 Cost overview headline: ![a2_logistics_cost_overview](preview_round_crops/a2_logistics_cost_overview.png)
- A2 Performance headline: ![a2_logistics_perf_forward](preview_round_crops/a2_logistics_perf_forward.png)
- Final: Customer overview headline 531.6 -> 499.6 (A2): ![f_customer_overview_head](preview_round_crops/f_customer_overview_head.png)
- Final: OOS SKU detail card, 4,874 px -> 691 px with inner scroll (A3): ![f_oos_sku_detail](preview_round_crops/f_oos_sku_detail.png)
- Final: Support links without underline (A9): ![f_support_links](preview_round_crops/f_support_links.png)
- B2 Overview Ad spend % of sales + LTV : CAC: ![t1_overview_ad_customers](preview_round_crops/t1_overview_ad_customers.png)
- C4 D2C sub-channel vs previous: ![t1_sales_d2c_subchannels](preview_round_crops/t1_sales_d2c_subchannels.png)
- C3 Products and categories: ![t1_sales_products_categories](preview_round_crops/t1_sales_products_categories.png)
- D2 P&L headline: ![t1_pnl_headline](preview_round_crops/t1_pnl_headline.png)
- D3 Where each rupee goes: ![t1_pnl_rupee_bars](preview_round_crops/t1_pnl_rupee_bars.png)
- D4 Product P&L table: ![t1_pnl_product_table](preview_round_crops/t1_pnl_product_table.png)
- Ads headline: ![t2_ads_headline_overall](preview_round_crops/t2_ads_headline_overall.png)
- E6 Last 6 months: ![t2_ads_last6_amazon](preview_round_crops/t2_ads_last6_amazon.png)
- F2 Sales and allocation headline: ![t2_inv_sales_headline](preview_round_crops/t2_inv_sales_headline.png)
- F1 stale snapshot note: ![t2_stale_note_health](preview_round_crops/t2_stale_note_health.png)
- G Perf 3 Weight slab: ![t3_perf_weight](preview_round_crops/t3_perf_weight.png)
- G Cost 2 sub-tab strip: ![t3_cost_head_strip](preview_round_crops/t3_cost_head_strip.png)
- G Cost 7 Zone / Leg: ![t3_cost_zone_leg](preview_round_crops/t3_cost_zone_leg.png)
- G Cost 7 Leg view: ![t3_cost_leg_view](preview_round_crops/t3_cost_leg_view.png)
- G Cost 5 Category detail: ![t3_cost_category](preview_round_crops/t3_cost_category.png)
- G11 Courier allocation loads (after): ![t3_alloc_overview_after](preview_round_crops/t3_alloc_overview_after.png)
- Support headline before: ![t4_support_head_before](preview_round_crops/t4_support_head_before.png)
- Support headline after: ![t4_support_head_after](preview_round_crops/t4_support_head_after.png)
- H Intelligence 2 Acquisition trend colour: ![t4_intel_acquisition_after](preview_round_crops/t4_intel_acquisition_after.png)
- A4 Zepto single-channel colour: ![A4_ads_ch_zepto_after](preview_round_crops/A4_ads_ch_zepto_after.png)
- A8 / A4 Myntra dots: ![A4_sales_ch_myntra_after](preview_round_crops/A4_sales_ch_myntra_after.png)

---

# Appendix: notes of the earlier agents (unchanged)



### A-global (hover, headline)

Rules A1, A2, A9, A10. Local commits on `revamp/desktop`, nothing pushed. No BigQuery was used (cached local data only); no `api/*` change. Phone and tablet code paths untouched (all edits are in desktop-only components or `@media (min-width:1024px)` blocks).

#### A1. Hover never changes a card's height
- Cause found: the shared trend `Chart` (`src/overview/desktop/SalesTrend.jsx`) draws its hover tooltip in a `.st-tip` box, but the `.st-tip` / `.st-chart` styles only lived in the Overview `SalesTrend` block. Everywhere else the chart is drawn (Overview headline, Sales overall + every channel headline, Sales Returns, P&L headline) the tooltip had no CSS, so it was a plain block under the chart and the card grew about 20 px (1.5 cm) while hovering. Fix: the chart now carries its own tooltip CSS (`position:absolute; pointer-events:none`, kept inside the chart width, nowrap). One fix covers all those cards.
- Other charts already used floating tooltips (Ads `av2-tip`, recharts tooltips, Inventory history, Where-gross-revenue map). Two charts only had browser `<title>` tooltips (Logistics Cost monthly chart, P&L Margin-vs-size dots): both now have a styled floating tooltip (`.xgc-tip`, `.dottip`), absolute, pointer-events none, clamped inside the chart box. The P&L channel Margin matrix (`MarginMatrix`, shared with the phone layout) keeps its native `<title>` tooltips: they never touch the layout and the phone must stay identical.
- Two chart types have no hover detail at all (every value is printed on the chart): P&L Product cost trend line and Ads "Last 6 months". Nothing can grow there.
- Test `.laptop/hover_test.mjs` (1366x768, every page of the capture list plus the extra list: channels, returns, product-cost sub-tabs, OOS loss). For each chart it measures every outermost card and the page body before, while hovering (5x2 grid plus the centres of the chart's own interactive children) and after leaving; records equality (+-0.5 px) and whether a floating tooltip appeared and stayed in the viewport. Before the fix: Overview and Sales overall headline charts changed by 20 px. After: **164 charts on 64 pages, all equal (max change 0.0 px), 145 with a floating tooltip, 8 with a native title tooltip only, 11 with no hover detail by design (printed values), 0 tooltips outside the viewport.** Raw data: `C:\wt-revamp-baseline\laptop\hover_test.json` (capture list, 88 charts / 27 pages) and `hover_test_extra.json` (76 charts / 37 pages).

| page | charts | height equal (±0.5 px) | floating tooltip | native title only | max change px |
|---|---|---|---|---|---|
| overview | 1 | 1 | 1 | 0 | 0 |
| sales_overall | 2 | 2 | 2 | 0 | 0 |
| pnl_productcost_overall | 1 | 1 | 0 | 0 | 0 |
| pnl_channelwise_overall | 2 | 2 | 2 | 0 | 0 |
| sales_channel_shopify | 3 | 3 | 3 | 0 | 0 |
| ads_overall | 3 | 3 | 2 | 0 | 0 |
| logistics_perf_forward | 1 | 1 | 1 | 0 | 0 |
| inventory_sales_allocation | 1 | 1 | 1 | 0 | 0 |
| inventory_inward | 1 | 1 | 1 | 0 | 0 |
| logistics_perf_reverse | 1 | 1 | 1 | 0 | 0 |
| customer_intel_overview | 1 | 1 | 1 | 0 | 0 |
| logistics_cost_overview | 2 | 2 | 2 | 0 | 0 |
| support_overview | 5 | 5 | 5 | 0 | 0 |
| customer_intel_acquisition | 6 | 6 | 6 | 0 | 0 |
| logistics_cost_b2c | 7 | 7 | 7 | 0 | 0 |
| customer_intel_retention | 3 | 3 | 3 | 0 | 0 |
| support_volume | 5 | 5 | 5 | 0 | 0 |
| customer_intel_purchase | 3 | 3 | 3 | 0 | 0 |
| customer_intel_segments_rfm | 1 | 1 | 1 | 0 | 0 |
| support_speed_sla | 5 | 5 | 5 | 0 | 0 |
| logistics_cost_ftlptl | 7 | 7 | 7 | 0 | 0 |
| customer_intel_spend_discounts | 2 | 2 | 2 | 0 | 0 |
| support_calls | 5 | 5 | 5 | 0 | 0 |
| logistics_cost_3pl | 5 | 5 | 5 | 0 | 0 |
| support_demand | 5 | 5 | 5 | 0 | 0 |
| support_pending | 5 | 5 | 5 | 0 | 0 |
| support_detailed_kpis | 5 | 5 | 5 | 0 | 0 |
| sales_ch_flipkart | 2 | 2 | 2 | 0 | 0 |
| sales_ch_amazon | 2 | 2 | 2 | 0 | 0 |
| sales_ch_ebo | 3 | 3 | 3 | 0 | 0 |
| sales_ch_blinkit | 2 | 2 | 2 | 0 | 0 |
| sales_ch_cred | 2 | 2 | 2 | 0 | 0 |
| sales_ch_firstcry | 2 | 2 | 2 | 0 | 0 |
| sales_ch_instamart | 2 | 2 | 2 | 0 | 0 |
| sales_ch_zepto | 2 | 2 | 2 | 0 | 0 |
| sales_ch_myntra | 2 | 2 | 2 | 0 | 0 |
| sales_returns | 2 | 2 | 2 | 0 | 0 |
| sales_ch_offline | 2 | 2 | 2 | 0 | 0 |
| sales_shopify_myfrido | 3 | 3 | 3 | 0 | 0 |
| sales_shopify_mobility | 3 | 3 | 3 | 0 | 0 |
| pnl_ch_shopify | 2 | 2 | 1 | 1 | 0 |
| sales_amazon_sc | 2 | 2 | 2 | 0 | 0 |
| sales_amazon_vc | 1 | 1 | 1 | 0 | 0 |
| pnl_ch_ebo | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_amazon | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_flipkart | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_blinkit | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_cred | 1 | 1 | 1 | 0 | 0 |
| pnl_ch_firstcry | 1 | 1 | 1 | 0 | 0 |
| pnl_ch_instamart | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_zepto | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_myntra | 1 | 1 | 1 | 0 | 0 |
| pnl_ch_international | 1 | 1 | 1 | 0 | 0 |
| pnl_productcost_domestic | 1 | 1 | 0 | 0 | 0 |
| pnl_ch_offline | 2 | 2 | 1 | 1 | 0 |
| pnl_productcost_import | 1 | 1 | 0 | 0 | 0 |
| ads_ch_amazon | 3 | 3 | 2 | 0 | 0 |
| ads_ch_flipkart | 3 | 3 | 2 | 0 | 0 |
| ads_ch_d2c | 3 | 3 | 2 | 0 | 0 |
| ads_ch_myntra | 3 | 3 | 2 | 0 | 0 |
| ads_ch_zepto | 3 | 3 | 2 | 0 | 0 |
| ads_ch_blinkit | 3 | 3 | 2 | 0 | 0 |
| ads_ch_instamart | 3 | 3 | 2 | 0 | 0 |
| inventory_oos_loss | 1 | 1 | 1 | 0 | 0 |

#### A2. Headline cards shorter (1366x768, px; old = previous round, limit asked <= 500)

| Page | Before | After | Note |
|---|---|---|---|
| Overview | 549.8 | 499.8 | pill beside number cannot fit in the narrow card (right column), so deltas stay under the value; saved by chart 200 px, tighter tile rows, "6 channels" lines on one line |
| Sales overall | 556.0 | 484.5 | pace box 2 text lines + bar, pill beside number |
| Sales every channel (D2C shown; all channels use the same card) | 534.0 | 484.5 | same |
| P&L overall | about 588 | 520.2 | Room-for-ads box is the floor (bar + two notes); minimum without removing a sentence |
| Logistics Cost overview | 553.8 | 497.6 | legend rows, chart 176 px below 1440 |
| Logistics Cost B2C / FTL-PTL / 3PL | 505.8 / 529.8 / 505.8 | 457.3 / 457.3 / 438.1 | |
| Ads overall | 539.3 | 515.8 | pace box compacted; tiles keep pill + sub on one row (3 rows already) |
| Customer overview | 558.4 | 531.6 | tiles: pill beside number |
| Customer Acquisition / Spend | 474.2 / 493.4 | 448.9 / 468.2 | |
| Logistics Performance (Forward / Reverse) | 558.2 | 552.7 | minimum: hero + two tile groups + status box + chart + legend, no figure may go |
| Support (all 7 tabs) | 558.2 | 548.7 | same reason |
| Inventory Inward / Sales and allocation | 536.7 / 525.9 | unchanged | already compacted in the fix round; the Source box sets the height |

Not reached <= 500 (minimum reported, because getting lower would mean removing a figure or a sentence): P&L 520, Ads 516, Customer overview 532, Inward 537, Sales and allocation 526, Logistics Performance 553, Support 549. Charts: 200 px below 1440 px on Overview, Sales and P&L (was 220 / 230); Cost 176 px; others were already <= 200. Chart heights at 1440 and above are unchanged.
- Top-right box (Sales / Overview card): December pace is now a header line + a thin bar + one comparison line (was header, bar, two wrapped lines). P&L Room-for-ads box is wider (clamp 360-570 px) so its notes use fewer lines. Cost Spend-split box legend tightened.
- Crops (old left, new right): `docs/responsive/preview_round_crops/a2_*.png`.

#### A9. Underline
Ads big number and the selected Ads KPI value no longer get `text-decoration: underline` (selected state keeps the green label). No other tab had one (checked all `underline` rules in desktop CSS: only hover-underlines on links).

#### A10. Delta beside the number
- Sales / Overview headline tiles and P&L headline tiles: delta pill next to the value (was on its own line), "was ..." line below. Tiles wrap back to the old stacked layout only when value + pill do not fit (Overview card, narrow).
- Logistics Performance and Support tiles (`.xg-kgrp .xc-kpi`) and Customer Intelligence tiles (`.xu-kpi`): pill beside the number, sub text on its own line (3 rows before and after, so no height gain, but consistent).
- Logistics Performance NDR flow tiles: the % sits beside the number (`.xg-fl`).
- Ads and Cost tiles keep pill + sub on one row (already 3 rows; putting the pill beside the number made 6 of 6 tiles wrap at 1366).

#### Verification
- Gutters 24 (32 at 1920) unchanged on every page and size; vertical gaps 16 (changes of 0.1 px only); max bottom-empty and overflow counts equal or lower than the previous round on all four sizes (the only "bottom-empty 178" is Logistics Performance Reverse, present before, data/cache artefact).
- Phone and tablet (390x844, 360x780, 768x1024, flag off and on) vs `before`: 114 files, 0 changed pixels except the known noise Overview tablet 2786 and Support phone360 flag 3588.
- Numbers (before = previous round text, after = this round) at 1280, 1366, 1440, 1920: no change except the P&L Product cost mock "Calculated ..." clock text, and Logistics Performance Reverse at 1280 / 1440 (the local cache answered the Reverse request with the Forward file in the old capture and with the real Reverse file now: same cache-key collision as item i of the fix round; 1366 and 1920 are identical).
- `npx vitest run` 58 files / 604 tests pass; `npm run build` ok; ESLint clean on every touched file.
- NavAI: layout only, nothing to update.

### A-global 2 (theme, font, badges, strips)

Local commit on `revamp/desktop`. Cached data only, no BigQuery, no `api/*` change. Phone / tablet untouched (all edits are v2 desktop components, `.app-shell.nl` rules or `v2on` / `isDesktopNL()` gated).

#### A4. One green theme
- `src/shell/seriesPalette.js`: `SERIES` = `#1f5a3d #2f7a55 #5e9a78 #8fb8a0 #c4dccd`, then slate `#6b7c86 #95a3ab #3f4d55` (only from the 6th series). `TOTAL_NEUTRAL` is now `#c4dccd` (lightest green; Logistics Cost monthly Total bars, lines on top are B2C `#1f5a3d`, FTL/PTL `#2f7a55`, 3PL `#5e9a78`). Single series bars and lines are `#1f5a3d`. Sand / brown / yellow / grey entries are gone.
- Greens `#a8c9b3 #7fae91 #7fb094 #dfe9e3` in every desktop kit (customer, inventory, support, cost, courier allocation, overview, OOS, health) replaced by palette values.
- Ads: channel dots / bars follow palette order (D2C, Amazon, Flipkart, Myntra, Blinkit = greens; Zepto, Instamart, CRED = slate shades; Other = slate). On a single-channel tab (`setAdsSolo`) chart, legend and table dot are all `#1f5a3d`, so Zepto "Last 6 months" is no longer brown/slate. Highest / lowest day bars and the projection hatch are palette greens. Channel table dot matches the chart colour.
- Logistics Cost: Total bars green, drift chart "rest" lines slate (top 5 greens), B2C line / dots / legend square use the palette (were teal `#175a4a`). 3PL, FTL/PTL, B2C charts read from the palette.
- Customer Acquisition trend line (was yellow) = palette green; Inward "Sales units" line and Import source = palette; P&L product bar ("Where each rupee goes") = greens; Sales What-sold / Where cards, Return-analysis buckets (were teal) = palette; Overview logistics outcomes / right column / new-vs-repeat = palette (Lost/damaged is dark red, Cancelled amber: semantic).
- Legacy teal `#1f6f5c` / `#175a4a` legend squares and in-cell bars inside new-layout pages are caught by one `.app-shell.nl` rule in `index.css`; margin-matrix dots (shared with phone) by `.app-shell.nl circle[fill=...]`.
- Colour scan (`.laptop/theme_scan.mjs` + `.laptop/theme_report.py`; every capture-list page and every extra page: 73 pages at 1366x768, Ads on all 8 channel tabs): collects fill / stroke of chart marks, legend dots, thin bars. Final result: **every colour is in {palette, slate shades, semantic red / amber / status green, neutrals}**, except the map / heat-tile green ramps (Sales "Where" state tiles, computed intensity of one green hue, kept by design). Before this round the same scan found 40+ off-palette colours incl. `#c8a96a`, `#8c7651`, `#d8c9a0`, `#9cc4ad`, `#2bb3a3`, `#b4bdb8`, `#d5dbd7`, `#cfd6d2`, `#b9c2bd`, `#d9b45a`.
- Left as semantic on purpose: red / amber / status green dots and bars (watchlists, return limits, growth up / down bars, P&L bridge cost steps, TAT buckets), margin heat cells.

#### A5. One font
- Family scan (computed font-family of every visible text node, 73 pages): only `Inter` remains. Found and fixed: `Plus Jakarta Sans` on Product cost pages (inline `TK.display`; now `.app-shell.nl [style*="Plus Jakarta Sans"]` to Inter), `JetBrains Mono` SKU text on P&L channel product table (now `var(--font)`), `"Inter Variable"` first in the Courier allocation stack (now `'Inter'`).
- Logistics Performance "What stands out" and everything below: cause was `h3` without a font-weight (the app resets headings to 400) in `.xg-ch h3` (card titles, 15.5 px / 400) and `.xg-stcard h3` (16 px / 400), while every other page uses 15.5 px / 700 / -0.01em. Fixed both. Same defect found and fixed in Logistics Cost (`.xgc-say h3` was 16 px / 400, `.xgc-pth h3` 15.5 / 400) and the Product cost in-house heading.
- Scale scan (size x weight): card titles 15.5 / 700, section headings 17 / 700, KPI numbers fluid (21.9, 23.2, 35.5, 46.4 px clamp values, left), body 12-13 px. No remaining title-sized text below weight 600 except the `⋯` glyph and the International sales page title line (16 / 400, not touched).

#### A6. Strips
- Customer Support: "Yesterday's support data loads at 11:00 IST" strip removed from the desktop page; the text now sits in the headline "Interactions" ⓘ (also still in the What-stands-out watch line when it applies). Phone / legacy pages keep their strip.
- P&L Overall: "Partial: COGS, margins and marketing aren't complete..." strip moved into the headline "Gross revenue" ⓘ. The "Cost sheet couldn't be loaded" alert (logic unchanged, cogs loader untouched) is now one small amber line inside the headline card (`h.banner`, no box). P&L channel tabs: the same alert uses that line; the static `marginInfo` note moved into the headline ⓘ.
- Other standing strips found (kept, they are data / status, not static info): P&L "In progress" note and "estimated days" notes, Ads "◌ pending" foot line, Customer / Inventory freshness chips.

#### A8. Badges
- Sales category / entity tables (`EntityTable`, shared by every channel tab: the "FO / PI / CO" two-letter badges) and the Overview channels table no-logo fallback now show an 8 px dot (`#1f5a3d`, slate for muted rows). Ads category / platform tables lost their one-letter fallback badge (the palette dot is already there). Not changed: Logistics Cost courier initials badge (shared with phone) and the Overview "±" adjustment row.

#### Verification
- Phone 390 / 360 and tablet 768, flag off and on (114 files) vs previous captures: 0 changed pixels except the two known noise files (Overview tablet 2786, Support phone360 flag 3588). Cost 3PL phone390 now 0.
- Numbers (`.laptop/_numcheck_a4.py`, 1366 and 1920): only differences are Support "00 / 11" tokens (the removed 11:00 strip text) and the Product cost "calculated" timestamp.
- Tests 604 passed, `npm run build` ok, ESLint: no new findings (existing unused-var errors in LogisticsCostPage, SupportDesktopV2 `SecHead`, PerfSectionsV2 `cell` are older).
- Crops: `docs/responsive/preview_round_crops/A4_*`.

### T4 Customer

Local commits on `revamp/desktop`. Cached data only, no BigQuery, no `api/*` change. Phone/tablet untouched (v2 components, `.app-shell.nl`, desktop header only).

#### H1 / A7. "What stands out" always even
- `INTEL_RULES.maxLines` and `SUPPORT_INSIGHT_RULES.maxLines` 5 -> 6. If the (deduped, capped) count is odd, the first "next-best" point from a per-tab `extras` list is added (same dedupe, never repeats a line shown); nothing is ever dropped. Support: dedupe now runs BEFORE the cap (before, the page dedupe ran after the cap, so Daily lost the pending line and the calls line and showed 4 by luck).
- Points added on the frozen 1-11 Dec view (Intelligence) and the 11 Dec Daily view (Support):
  - Overview (3 -> 4): "New customers fell 6.3% to 46,808, 23,135 returning." (the other extras are Repeat rate and ROAS vs previous period)
  - Acquisition (1 -> 2): "CAC is ₹613, down 1.1% on the previous period (₹620)." (then New customers change, best weekday)
  - Retention (5 -> 6): "Average retention is 5.0% after month 1 and 1.9% after month 6." (the "1 / 6" tokens in the number diff)
  - Purchase, Segments, Spend were already even (4); extras exist for them (exactly twice buyers, top-revenue segment, full-price share) for other date ranges.
  - Support: Weekly / Monthly were 2 (even); Daily is now 6 (partial-day, contacts per order, chat reply, SLA, pending over 8 days, calls answered) instead of 4. Extras if odd: interactions change, escalation level, FCR level, calls answered, pending, chat reply inside target.
- Tests: `customerInsights.test.js` (even on every tab at two "today" dates, extras never repeat, never drops, Support dedupe-before-cap).

#### H2 / H3
- Acquisition trend line is `#5e9a78` (palette green) in the capture and colour scan.
- Intelligence / Support switch now uses the standard pill tabs (`ScrollTabs` CSS `.st2 .stab`, exported as `SCROLLTABS_CSS`; selected pill green). Desktop header only.

#### H-S1. Support headline
- Before: big "Interactions", sparkline, channel mix box, Load row, Resolution row, chart. After: **Service health** row (First response time = chat agent FRT, Resolution rate (FCR), Pending beyond SLA, Escalation rate, Calls answered) + **Load** row (Unique customers, ITO, ITU, Tasks/order, Tasks/unit) + chart with the channel mix box beside it. Same tile pattern (delta chip beside the number). "Unique customers" is no longer chart-linked, so it has no green selected fill; the channel mix box is the 'by channel' chart selector (green outline when selected).
- **What "Interactions 24" meant:** the count of Freshdesk tickets (parent + blank, spam included) of the latest period. In the Daily view that is yesterday, and before 11:00 IST yesterday's data is only partially loaded (the support table rebuilds at 11:00), so the number is a partial-day count (24 instead of ~2,600) and its delta is meaningless. A number that is wrong for part of every morning is not a headline, so it was removed from the lead. Still reachable: channel mix total (4 channels), bar labels of the chart, "Interactions" row in Detailed KPIs, ITO/ITU tiles, What-stands-out lines. The 11:00 IST explanation (A6) now sits in the Service health ⓘ.
- MCR left the headline (kept in Detailed KPIs, "Contact resolution"). "Pending beyond SLA" = the watchlist's pending rule (parent + child open over 8 days; value and "of N pending" identical to the watchlist tile).
- Headline height at 1280 / 1366 / 1440 / 1920: 571.9 / 548.7 / 677.7 / 677.7 -> 483.9 / 460.7 / 538.7 / 538.7.

#### H-S2
- Top volume drivers shows the top 8 with "Show all" (12), so the Volume pair is about 560 px instead of 720; the watchlist tiles lost their forced 96 px minimum (height now follows content). Hidden rows are reachable via Show all and the Detailed KPIs "Volume drivers" table.

#### H-S3. Agent leaderboard
Not reproducible. On local data it renders at 1366 and 1920 (5 agents, 316 / 340 px high, not clipped by any overflow / display / visibility on its ancestors); it is the last card of Demand and nothing I added caps it. No code change for it. The data-driven guard remains the only way it can vanish (`data && latest`: error banner or still loading).
#### H-S4
11:00 IST strip is in the ⓘ (verified); all seven section jumps land at 128 px, below the 100 px sticky bar, at 1366 and 1920.

#### Verification
- Gutters 24 / 32, vertical gaps 16 (the 53 px gap is the section heading, as before), max bottom-empty and overflow counts equal; hover test: Customer overview, Acquisition, Support all equal (12 charts); colour scan: only palette + semantic; fonts: Inter only.
- Phone 390/360 and tablet 768, flag off and on (25 Customer files) vs `before`: 0 changed pixels except the known noise Support phone360 flag 3588.
- Numbers (a4 = previous round vs now, 1366): Intelligence only the clock "01 -> 00" and the added points above. Support: removed headline figures 2,603, 3,010, 13.5%, MCR 35.2% (+0.1), one 915 tasks, and drivers rows 9-12 (496, 507, 553, 568 and their %, "per 100 orders" values) now behind Show all; added Pending beyond SLA 1,124 / 5,870, the pending and calls "What stands out" lines (782 / 342, 93.6%, 3.9 pts).
- `npx vitest run` 59 files / 617 tests pass; `npm run build` ok; ESLint clean on touched files.
- Not done: Customer overview headline stays 531.6 at 1366 (A2 target 500) - would need a figure removed. NavAI: Support headline tiles / stands-out counts are display only, nothing to update.
- Crops: `docs/responsive/preview_round_crops/t4_*`.

### T3 Logistics, Courier allocation

Local commits on `revamp/desktop`, cached data only, no BigQuery, no `api/*` change. Desktop only (`.app-shell.nl` / `v2on` / `isDesktopNL()`); phone and tablet untouched.

#### Performance
- G1 font: "What stands out" and the sections below use the same 15.5 / 700 titles (verified in the font scan: only Inter).
- G2 courier watch strip ("Watch ... · Best ..."): one line (`.xg-call.xg-one`, nowrap + ellipsis, no min-height, 2 px / 8 px margins). `Callout` got an opt-in `line` prop; the TAT cards keep their two-line callouts.
- G3 Weight slab: the empty full-width table card is now table (left) + chart (right): bars = shipments (or value, follows the Qty / Value switch) `#1f5a3d`, RTO % line red `#b5483b` on a second axis, tooltip as the other charts. Same numbers; chart added only.
- G4 NDR tiles: % beside the number (A10), verified.
- G5 Reverse (App.jsx `fetchLogistics`): (1) `logistics_stale_v3` now stores `shipmentType` and `paymentMode` and the fallback is matched on date range + shipment type + payment mode (`src/logisticsStale.js`, 5 vitest cases; copies saved before the fields existed count as "all"); (2) `rawCodData` / `rawPrepaidData` are reset when the direction changes (`lastDirRef`). Same inputs behave as before. Reverse now shows reverse data at 1280 / 1366 / 1440 / 1920 (the old 1280 / 1440 captures showed Forward numbers). Not touched: the first-render `staleData` state (line ~551) still seeds from localStorage regardless of direction; it is only used while `rawData` is null.
- Headline height 552.7 at 1366 (was 558.2; the minimum without removing a figure; A2 target 500 not reachable).

#### Cost
- G-C1 headline 457 / 498 (B2C-FTL / Overview) at 1366, unchanged from the A2 round (checked).
- G-C2 sub-tabs (Overview / B2C / FTL/PTL / 3PL) now use the shared `ScrollTabs` strip with `.stab` pills (green selected pill, white pills with border), same as Sales / Ads / Performance. `CostStrip` right-hand buttons keep their place.
- G-C3 date control: Cost works in billing months, so it keeps `MonthRangePicker` (same semantics). In the standard header (`.dh2 .dctl`) the month pill is now restyled to the shared look: no border / fill of its own, mint left half, 13 / 600 text, calendar icon, no dropdown arrow; the "N mo" chip stays (it carries information the date picker has no equivalent for). Because the rule is in `DesktopHeaderV2`, Product cost (same picker) gets the same look.
- G-C4 Monthly trend greens verified (palette).
- G-C5 Category detail: "What this says" removed (`categoryLines` import dropped; the function stays in `costInsights.js`); at >= 1360 px the 11-column table no longer wraps (one line per row, right-aligned numbers).
- G-C6 Like-for-like filters: the chip rows are replaced by four `SearchSelect` dropdowns (All zones / All weights / All legs / All slabs), the same component as the Cost filter panel; same state (`lflZones`, `lflBands`, `lflLegs`, `lflSlab`). Phone / tablet keep their chips.
- G-C7 "Where the money goes": ONE card with a Zone / Leg pill switch in the header (sub-category dropdown stays beside it for Zone). The card is full width with chart on the left and table on the right (nothing to pair it with, so "same height as neighbour" became "no empty space"). Switching changes the card height by about 120 px (the Zone view has the "What this says" box); Leg view shows the donut + table.
- G-C8 Rate card exposure: tables of 7+ columns use 5 px column padding so the right-hand columns are no longer clipped; the two cards keep the equal-height rule.
- G-C9 / G-C10 tables (every table in `.xgc-flow` cards, all sub-tabs incl. 3PL and FTL/PTL): first column left, numeric (centre-aligned in source) columns right-aligned with 8 px padding, text columns (Transporter, Lane, Vehicle, Vehicle No., Type) left. Done by CSS on the `text-align` the table already sets, plus `align` left on those five text columns in v2 only.
- A7 "What stands out": Performance Forward 4, Reverse 4, Cost B2C 4, FTL/PTL 2, 3PL 2 were already even. **Cost Overview had 3**: added the next-largest segment through the same rule config (`overviewLines`, loop over the remaining segments by size until even; same `fmt` / `pct`): "FTL/PTL freight is 20.7% of total logistics cost (₹84.73L)." (local data). Courier allocation Overview 6, Pincodes 4, Standards 4 even; Rule proposals has no such card.

#### Courier allocation
- G-11: `allocData.js` loads with `authFetch(BASE + name, { cache: 'no-cache' })` (same fetcher `loadDataFile` uses, adds the Supabase Bearer token; local Vite dev without middleware works as before). All four tabs load with no HTTP 401.
- **For Suraj / lead (not done, `api/_permissionMap.js` is off limits):** non-admins need a FILE_RULES entry for `/alloc/*.json` (unmatched = admin-only). Suggested: `[/^\/alloc\/.+\.json$/, [COST], ...]` — Suraj's decision on who may see the page.

#### Verification
- Sizes 1280 / 1366 / 1440 / 1920: gutters 24 / 32; vertical gaps 16 (heading gaps 52-67 as before; the largest gap on Cost B2C fell from 202 to 114); bottom-empty max 37 (Performance Forward), 178 Reverse (data artefact, as before), others <= 22; overflow counts equal or lower.
- Hover test: 24 charts on my pages, 0 unequal, 0 without tooltip, 0 outside viewport.
- Theme / font scan: only Inter; colours are palette + semantic red / amber / status green / neutrals.
- Phone 390x844, 360x780, tablet 768x1024, flag off and on: 36 files vs `before`, 36 identical (0 changed pixels).
- Numbers: Performance Forward only chart-axis ticks added; Reverse same plus axis ticks (and the Forward-vs-Reverse cache collision no longer present at 1280 / 1440); Cost B2C: only the hidden "Cost by leg" card text moves behind the Zone / Leg switch (same figures appear in the Leg view); Cost Overview: the added point above; FTL/PTL, 3PL, alloc: no differences.
- `npx vitest run` 59 files / 617 tests pass; `npm run build` ok; ESLint clean on touched files except the older `cell` unused variable in `PerfSectionsV2.jsx` (and the existing App.jsx / LogisticsCostPage.jsx findings, count unchanged).
- Crops: `docs/responsive/preview_round_crops/t3_*` (before left, after right; alloc after only because before showed HTTP 401 on preview).
- NavAI: layout only for the pages; the extra Cost Overview "What stands out" line is the only wording change (`PULSE_METRICS.md` mirrors need nothing; no metric logic changed). No NavAI redeploy needed.

### T2 Ads, Inventory

Local commits on `revamp/desktop`. Cached data only (no BigQuery, no Supabase), no `api/*` change. Phone / tablet code untouched: every edit is in desktop-only v2 components, `@media (min-width:1024px)` CSS, or behind `v2on` (Inventory). Before-set for numbers / sizes = `C:\wt-revamp-baseline\laptop\a4` (HEAD of the previous round); after = `t2f`; phone / tablet after = `t2s`.

#### Ads (every channel: Overall, D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED)
- E1 no underline: verified, none (A9 fix holds on all 9 tabs).
- E2 colours: theme scan (`.laptop/theme_scan.mjs`, tag t2, 13 pages incl. all Ads tabs): only palette greens, slate, semantic red / amber and neutrals; fonts: Inter only.
- E3 Campaigns "vs prev": the coloured pill (background bar) is now plain right-aligned text, green or red (`.av2 table.camp .dl`). Same for the Products table so both match.
- E4 Products "vs prev" and "ROAS vs prev": the two columns already exist in the code (`ProductsTable`, same `prevByProd` / `prevByCat` source as the campaigns table, previous period from `adsPrevByProd` in App.jsx) and are filled in every capture (D2C 225 products, Amazon 224, Zepto 16 ...). Nothing was missing in the code; where a product has no previous spend the cell shows "—". If the preview showed them missing, the likely reasons are a narrow window (the table scrolls sideways under 760 px of content) or the previous-period request not yet loaded. Not changed beyond the plain-text style (E3). The campaigns table is empty in the local cache for every channel (no campaign file cached), so its columns could only be checked by headers, not by values.
- E5 "Platforms" table and "Daily spend by platform" now exist only on Overall (as Channels / by channel), D2C (Meta, Google) and Amazon (SP, SD, SB). Hidden on Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED. The "Platforms (CSV)" export entry is hidden with them. The "Spend and return" heading stays (watchlist follows).
- E6 "Last 6 months": one grouped pair per month, spend `#1f5a3d` + revenue ex GST `#8fb8a0`, bars at most 34 px (measured at 1920), hatched projection for the running month on both bars. Hover tooltip floats (card height unchanged: hover test 0.0 px change on all 9 tabs) with spend, revenue, ROAS and spend change vs the month before. The Spend / Revenue / ROAS switch now only drives the per-channel table below the chart (Overall only; the channel tabs have no table). The old value labels above the bars and the "▲ n%" axis labels are gone from the chart (the figures are in the tooltip / table).
- E7 CRED: the headline note is shorter and says when no spend is entered for the month; the empty "Spend and return" heading is gone; the Last 6 months card now shows on CRED too (CRED sales per month from the same monthly request; the page did not load it for CRED, the component loads it itself, `useAdsMonthly(isCred)`, session-cached). CRED spend is one manual figure and is not charted. Bars show revenue only; if there were no sales in the 6 months the card says so.
- E8 Flipkart / Myntra "N days with revenue not loaded yet": the amber banner strip above the page is replaced by one small inline line under the chart legend ("◌ N days with revenue not loaded yet ... · ○ marks them on the chart"). The local cache has no pending days for Flipkart (no note renders in the captures), so this was checked by code reading and CSS only.
- A2 headline at 1366: Overall 515.8 -> 475.8; every channel tab 532.3 -> 492.3 (chart 164 px below 1440, chart-head margins 8 / 2). At 1280 channels 494.5, D2C 511.8 (its KPI sub-text wraps one more line; minimum without shortening a figure). 1440+ unchanged (chart 260 px as before).

#### Inventory
- F1 hardening (new layout only): `useStaticInv(..., keepStale = v2on)` keeps the stale `inv-data-*d.json`; if the live `/api/inventory` fallback fails and a stale snapshot exists, the page shows it with "Showing data from <time> (live refresh failed)" (small amber line under the tab bar) instead of "API error 500". With the new layout off the code path is the old one. Test `.laptop/t2_stale.mjs`: snapshot made 25 h old + `/api/inventory` answered 500: Health, Sales & allocation and Inward all show the snapshot and the note, no error (crop `t2_stale_note_health.png`). Cause (environment, not code): the preview's static `inv-data-*.json` is older than 2 h (the hourly bot commits never reach a feature-branch preview), so the page falls to `/api/inventory`, which needs the Postgres URL (`SUPABASE_URL`); the preview environment lacks it or cannot reach the DB, so it answers 500. Durable fix = add that variable to the Vercel Preview scope (or merge main so the files are fresh).
- F2 Sales & allocation: headline 525.9 -> 485.9 (chart 160 px below 1440). "By region" Local / Avoidable / No stock are computed by `buildFlow` and show with data (PNQ 17,680 avoidable, 12,390 no stock ...; also with the stale snapshot in the F1 test): no hidden condition, they were dashes only because the stock snapshot was null (F1). With no snapshot the card now says why. Top products / Biggest movers: equal height at 1366 (451 / 451, equalizer already present; Show all keeps both capped).
- A3: the 1,430 px "Where orders ship from" card is split into four cards, none above 484 px at 1366: Where orders ship from (summary, 314), Who shipped to whom (422), By region (394), Long hauls to fix (484). Same content and numbers; two section captions renamed.
- F3 Inward "SKUs received" Avg sale / DOI / Stock now: they read the same `invData`; they populate with the local data and, with F1, from the stale snapshot too (stale test, Inward shows the table with the note, no error). No Inward code change needed.
- A2: Inward 536.7 -> 496.7, Sales & allocation 525.9 -> 485.9 (`.iv-headcard .iv-chart` 160 px at 1024-1439). Health 255.9 unchanged.
- A7 "What stands out": new `evenFill` (`inventoryInsightRules.js`) adds the strongest spare point when the count is odd instead of dropping one (drops only when no spare exists). Spares come from the same page data with the same guards, wording in the rule config (`SPARE_TEXT`, `SALES_INSIGHT_RULES.spare`). Pages: Sales & allocation (added, was 4 points, now 6): "Travel Neck Pillow Without Case fell from 11,199 to 419 units a day (▼96%)." and the existing riser line (3D Eye Mask 112 -> 5,709) is no longer dropped. Health, Inward and Out-of-stock loss already had an even count with this data; their spares (coolest / warmest warehouse cover, Out of Stock or Critical SKUs; largest vendor / source; biggest loss SKU / average days out) are covered by a unit test only. Allocation and Customer pages use the old `evenLines` (not touched, other agents).

#### Verification
- Sizes 1280 / 1366 / 1440 / 1920 (`t2f`): gutters 24 (32 at 1440+, 1920) on every page, vertical gaps 16 (15.9-16.1), no horizontal scroll, max bottom-empty unchanged, overflow counts equal or lower (Blinkit / Instamart 2 -> 1).
- Hover test (1366): 23 charts on 13 pages, all equal (0.0 px), all with a floating tooltip (`t2_hover_main.json`, `t2_hover_extra.json`).
- Phone / tablet (390x844, 360x780, 768x1024, flag off and on): Ads overall + Inventory Health / Sales / Inward, 24 files vs `before`: 0 changed pixels. The Ads channel tabs and OOS loss have no `before` set on phone / tablet (extra pages); they use `AdsMobileView` / the mobile Inventory views, which this round does not touch (CRED monthly loader is inside the desktop component).
- Numbers (1366, a4 vs t2f): Health, Inward, OOS loss identical. Ads: only removals / additions in E5 (hidden Platforms and Daily-by-platform sections), E6 (chart labels / axis), E7, E8; Sales & allocation: the two added "What stands out" points, the four split-card captions and the Units / Revenue switches repeated on each card. No figure changed.
- `npx vitest run` 59 files / 617 tests pass (new test for `evenFill`); `npm run build` ok; ESLint clean on touched files except the older `InventoryPage.jsx` findings (5 errors, same as HEAD).
- Crops: `docs/responsive/preview_round_crops/t2_*` (before left, after right).
- NavAI: layout only; the Sales & allocation "What stands out" can now show up to six points (the new spare rules): nothing in the connector copies this text.


### T1 Overview, Sales, P&L

Local commits on `revamp/desktop`. Cached data only (no BigQuery), no `api/*` change, phone/tablet code untouched (desktop-only components / `.app-shell.nl` CSS). Captures: before = previous round `a4` set (copied to `laptop/t1base`), after = `laptop/t1fin` (1366 all Sales/P&L channel tabs + Overview; 1280/1440/1920 for Overview, Sales overall, D2C, Offline, Myntra, P&L overall, Amazon, D2C).

| Item | Status |
|---|---|
| B1 hover heights (Overview, Sales overall, D2C, P&L overall) | `.laptop/hover_test.mjs`: 8 charts, all equal (0.0 px), all floating tooltips, none outside viewport |
| B2 Ad spend and customers: 4 KPIs per card | Marketing: Ad spend, ROAS, CAC, new **Ad spend % of sales**. Customers: Customers, New customers, Repeat rate, **LTV : CAC** (moved up from the second row; target text now in the tile tooltip). Cards equal height (406 px at 1366, was 387/361) |
| C1 hover tooltip | verified (see B1; Sales channel tabs in the earlier A1 table, unchanged) |
| C2 Sales headline <= 500 | 484.5 at 1366 on Overall and every channel tab; Offline at 1280 was 507 (pace box wrapped to 3 lines) now one comparison line |
| C3 Products and categories | Category mix + Best sellers: inner scroll (max 456 px body, sticky table head), both 538 px (was 798) on Overall and every channel; Detail table cap 480 px (card 546, was 608 at 1440) |
| C4 D2C sub-channel vs previous | filled from the previous period's `subChannelMap.rev` (already in the fast Sales payload; `chSummary(prev).subRev`). Rows with no previous revenue keep "—". New figures: MyFrido +12.0%, Mobility +50.2% on the test data |
| C5 FO/PI/CO badges | verified gone on Myntra (and all channel tabs, dot only) |
| C6 Offline | headline 484.5 at 1366; 1280 fixed (see C2); tall cards: only Products/Detail (capped) |
| D1 cost-sheet alert | unchanged logic; renders as the small amber line inside the headline |
| D2 P&L headline <= 500 | 1366: Overall 545 -> 497, channel tabs 532 -> 484 (D2C/Amazon/Flipkart/Blinkit/Instamart/Zepto), 508 -> 460 (CRED/Firstcry/Myntra), 490 -> 442 (EBO/Offline). Cause: chart 156 px below 1440 (was 200), tile bottom padding 10 -> 6. The amber alert line (preview environment only) is included in these numbers. 1440+ unchanged (about 565-575) |
| D3 "Where each rupee goes" label boxes | root cause: Sales `.sv2 .sb` (100x6 grey bar rule) leaked onto the P&L `.sb` caption; now flex centred, full column width |
| D4 Product P&L table | bars removed (strip + legend + `stripOf`); Category 120 px, Product flexible (min 170, ellipsis + title), numeric columns fixed and right-aligned (Gross 88, Net 76, Returns 80, COGS 64, GM/S&D/CM1/Ads 52, ROAS 64, CM2 60, Flags 84); fits 1366 (table 1014 vs 1038 px), at 1280 it scrolls sideways inside the card with Category + Product frozen. Header now sticky (an inline `position:relative` in the shared `Th` used to win). Card capped: body 340 px (card 532, was 672). "Gross ▾ ▼" double arrow now "Gross ▼". Only on channel tabs: P&L Overall has no product table (it shows the 11-channel comparison, capped to 372 px body, card 558 vs 732) |
| A7 What stands out | none of Overview, Sales, P&L has a "What stands out" card (Overview = Needs attention, P&L = Margin watchlist), so no point added |

#### Numbers (1366, before vs after text tokens)
Only differences: Overview `3x` (LTV : CAC "target >= 3x" subtitle, now in the tooltip), new `19.2%` and `0.5` (Ad spend % of sales and its change in points; 19.2% = ad spend 3.48 Cr / ex-GST sales of the channels that run ads, = 1 / ROAS 5.20); Overview ROAS tile subtitle "ex-GST sales / spend" removed (text, in tooltip + info); every P&L channel tab lost the strip legend (`2`, `Rs100`); the three D2C pages gained `12.0%` and `50.2%` (C4). Ad spend % of sales previous period = prev ad spend / prev ex-GST sales of the same channels (Ads page rule, CRED excluded because the payload has no previous CRED spend). LTV:CAC uses the Customer page field `kpis.ltvCac` as before.

#### Verification
Gutters 24 (32 at 1920), no page overflow, bottom-empty <= 16 (Sales) / <= 8 (P&L, Overview). Phone 390/360 and tablet 768, flag off and on, for Overview, Sales overall, D2C and P&L overall vs `before`: 0 changed pixels except the known Overview tablet 2786. Theme scan clean (only the known map-tile green ramp), fonts Inter only. vitest 617 pass, build ok, ESLint clean on touched files. Crops: `preview_round_crops/t1_*.png` (top = before, bottom = after). Note: running `hover_test.mjs --pages` overwrites the shared `hover_test.json` with the subset.
NavAI: layout plus one derived figure (Ad spend % of sales = 1 / ROAS), nothing to update beyond that.
