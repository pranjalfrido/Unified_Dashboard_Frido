# Logistics desktop revamp: report (mockup v6 / interactions v5 notes)

Branch `revamp/desktop`, worktree `C:\wt-revamp`, local commits only. `main` is still `d10c324c`; nothing was pushed, merged or opened as a PR. No SQL, API or static-file change. The phone view is untouched.
The mockup copied into the repo is v6 (`docs/responsive/mockups/logistics_desktop_mockup.html`). v6 differs from v5 only in having no search box; Performance has none (today's page has no AWB/order lookup).

## 1. What was built

### Performance (new layout, behind "Use new layout")
Files: `src/logistics/perfV2/` (`PerfHeadV2.jsx`, `PerfSectionsV2.jsx`, `perfInsights.js`, `perfInsightRules.js`, `perfShort.js`, `perfFmt.js`, `perfCss.js`) plus the wiring in `src/App.jsx` (`LogisticsPage v2`, header, `LSectionTitle` class names).
- **Frame:** sidebar sub-items, header "Logistics › Performance analytics" with the date control and Refresh, Forward / Reverse pills, one Filters popover (today's filter panel: courier, direction, shipment type, geography, category, weight), Export (4 CSVs built from the loaded data: courier breakdown, TAT buckets, RTO reasons, NDR). **No search box** (v6).
- **Headline:** big Total shipments with ▲/▼, one-line context, Shipment status single bar with "66.8% delivered", Delivery row (5 tiles) and Speed row (5 tiles) with ⓘ on every tile, 0.0% change is grey, green when a time falls. One full-width chart: bars = shipments (#1f5a3d), Delivered %, dashed red RTO % (×10 scale, legend says so; tooltip shows the real %). Clicking a Speed tile switches to the TAT lines (greens only). One Daily / Weekly / Monthly dropdown. "Monthly Trend" cards are gone in the new layout.
- **"What stands out" card:** 2–4 highlights, computed.
- **Courier performance:** today's table, restyled; short single-line headers (Share, Delivered, RTO, Cancel, FASR, RASR, EDD miss, Process, Pickup, S2D, O2D, RTO TAT) with the full name as hover title; courier logos hidden (names only); a one-line callout (Watch / Best, or Failed pickups / Slowest / Best on Reverse).
- **TAT buckets:** four cards, one green bar per row (share in the fastest bucket) + small grey numbers, red only outside the target band (same bands as today), Bars / Table toggle per card, Total row, callout line of fixed 2-line height.
- **Weight:** one compact table with group headers (Volume / Outcome / Speed / Problems), Qty / Value toggle, red where worse than average, Total row = headline.
- **RTO ageing / delivery ageing:** plain tables with a "share of RTO, by days" header, same courier rows on both ("—" where empty), red only on outliers, date-basis toggle (Order / Shipment / Pickup), Total row.
- **Why shipments go RTO:** customer / order / courier-side totals, "What to act on" (computed), ranked list of all reasons with group tag, bar, count, % in a fixed-height scrolling list.
- **NDR:** flow strip (Shipments → Hit an NDR → Delivered later / Went RTO / Still open), callout, grouped-header table, All / COD / Prepaid, red where worse than the total, Total row.
- **Geographic:** today's three bar lists, restyled (already green).
- **States:** today's loading overlay / error handling are kept; the page shows the Filters popover and Export only when data is loaded.

### Insights (must-have 1)
Every bullet and callout is computed from the loaded data (same arrays the tables read), so it follows the date range, Forward/Reverse and every filter, and a line hides when there is nothing to say. All thresholds (min share, point changes, TAT bands, ageing outliers, RTO-side grouping, "What to act on" actions with their trigger %) are in **one file: `src/logistics/perfV2/perfInsightRules.js`**; sentence templates are in `perfInsights.js`. Reverse has its own highlights and callouts (pickup done %, cancelled before pickup, failed pickups, slowest / best courier).

### Cost, Courier Allocation, CN Received
Built by a parallel agent, commit `020ee621`, notes in `docs/responsive/LOGI_COST_NOTES.md` (files `src/logistics/costV2/`, rules in `costInsightRules.js`). Header, strip, headline per tab, KPI rows, partner tables with Total rows equal to the headline, insights, one chart colour, CN received / Allocation entry points. Courier Allocation and CN Received only got the new header/frame; their content is today's.

## 2. Parity (numbers identical to today's page), Performance
Method: same data (`public/logistics-data-*.json` through a local data server), clock fixed to 12 Dec 2026 (MTD = 1–11 Dec), old layout vs new layout in the same build.
| Check | Result |
|---|---|
| Forward: every KPI tile value, badge and sub-line (10 tiles + total) | identical |
| Reverse: same | identical |
| Forward and Reverse: every `<table>` text of the shared sections | identical (courier breakdown) |
| TAT buckets, all 4 cards: every number in the old section is in the new one | 0 missing (Forward and Reverse) |
| Geographic | 0 missing |
| Weight slabs | all values present; the only "missing" tokens are the old chart's axis ticks and slab labels |
| RTO ageing, delivery ageing | all values present; the old 8–10 and 10+ columns are shown as one "8D+" column (their sum, e.g. 9.6% + 0.1% → 9.7%) |
| NDR | all values present (only an axis tick missing) |
| Not run: Last Month, geo filter, Cost Oct/Sep parity table by me | Last Month and geo-filter parity were **not** run for Performance (the saved files only have MTD windows locally and a geo filter reloads `/api/logistics`); Cost parity was run by the parallel agent (see its notes) |
Totals in the new weight, ageing and NDR tables equal the headline figures. Where a slab total differs from the headline (Unknown-weight shipments are in no slab) the Total row shows the headline and says so.

## 3. Checks
- Layout widths 1024 / 1280 / 1440 / 1920, rail and expanded, Forward and Reverse: page width = window width everywhere; from 1280 up **no table scrolls sideways**; at 1024 only the courier table scrolls inside its card (allowed). No console errors.
- Click-through (all passed): Forward/Reverse pills, Filters popover open / courier chip / Clear / outside-click close, all 4 Export CSV downloads, Daily/Weekly/Monthly, every Speed tile (switch and back), ⓘ popovers, collapse/expand of every section, courier views (Tier I–III, COD, Prepaid, Zone, Facility, Month, Courier), RTO ageing date basis, NDR All/COD/Prepaid, weight Qty/Value, TAT Bars/Table on all four cards.
- `npx vitest run`: 489 pass, 1 known failure (`pnlAccess`, same as before). `eslint src/logistics/perfV2`: clean. `vite build`: ok.
- Mobile guard (`.revamp-guard.sh logi`): Logistics phone captures identical to the control at all sizes; the only differences are the already-accepted Overview and Sales ones. (Inventory 412×915 differed once; a re-capture was byte-identical to the control, so that was a flaky capture.)
- Speed, production build, Logistics Performance, time to the headline number / to the NDR table (3 runs each): old cold 644–689 ms / 844–934 ms, warm 802–842 / 906–1059; new cold 675–724 / 829–939, warm 752–781 / 887–916. 24 requests old vs 23 new, ~5.8 MB both. **Not slower.**
- Screenshots in `C:\wt-revamp-baseline\desktop\`: `logi_performance_<forward|reverse>_<1024|1280|1440|1920>_<rail|exp>.png`, `logi_compare_performance_<forward|reverse>_vs_mockup.png` (built left, mockup right; the mockup's Reverse tab is shorter), and the Cost set `logi_cost_*` / `logi_compare_cost_*`.

### Differences from the mockup (Performance)
- Sidebar sub-item labels still read "Performance Analytics" / "Cost Analytics" (mockup: "Performance" / "Cost"); not renamed.
- Courier-wise breakdown has no group-header row (Volume / Outcome % / Avg days) and no in-card callout; the callout line sits just above the card. Headers are short with hover titles.
- Section headings keep today's capitalisation ("Courier Performance"), without the grey sub-notes.
- RTO reasons: no All / COD / Prepaid toggle (the reasons data has no payment split); 15 reasons in the data vs 14 in the mockup.
- On Reverse there are no RTO ageing tables (no RTOs), the "Why RTO" card says there is no data.
- Weight table: NDR and COD-share columns of the mockup are not in the weight-slab data, so they are hidden (as the brief says).
- The shipments-status bar groups In transit + pickup pending (29.4%) as before.

## 4. Item 1: Ads breakeven, lighter (commit `4ab0a1aa`)
- The P&L snapshot generator step now also writes a small `public/ads-be-data.json` (per channel and per product breakeven, same numbers); Ads reads that instead of the full `pnl-data*.json`. No new SQL, same source. 6-hour local copy kept for Overall and added for the channel tabs. File access is P&L-people only (`api/_permissionMap.js`); the workflow step is non-fatal.
- F5 table re-run: Ads text on Overall and all 6 channel tabs, both windows (Dec MTD, Nov Last Month): **0 differing lines** vs the old path; D2C breakeven 3.74x (Dec) / 3.79x (Nov), still equal to P&L on every channel.
- Speed (production build): Ads Overall cold 952/3988 ms, 12 calls, 36 MB (old) → 952/1317 ms, 8 calls, 31.7 MB (new); warm 974/1856 → 929/1368. Ads D2C cold 1030/3945 → 945/1216.
- Not verifiable locally: the GitHub Actions step itself; real-COGS values (the local file used the ASP fallback, so it was **not committed**). First hourly run on main must be checked.

## 5. Item 2: Product Cost real-data parity — NOT DONE
`navigator_handoff\pc\real_product_cost_apr_oct.json` is **not in the folder** (the folder holds only the mockups and prompts; also searched OneDrive to 5 levels). The only parity done is the earlier one on the synthetic payload (identical). Please save the file and I will run the old-vs-new comparison (tiles, Needs attention, SKU total, 12 SKU rows, plus a single-source user) read-only.

## 6. Item 4: release checklist
`docs/responsive/RELEASE_NOTES.md` pre-release list now has: merge main into `revamp/desktop` at release time, then restyle the Packaging tab into the Product Cost frame (and the Ads breakeven-file check).

## 7. Questions for Suraj
1. Product Cost fixture is missing (item 2): where should it be?
2. Cost: FTL/PTL tab headline ₹75.54 L vs Overview ₹84.73 L (old layout does the same; left as is). Which is the single figure?
3. Cost: add an "Uncategorised" row so the category total equals the headline?
4. Cost header: add a reload button (today's page has none)?
5. Rename sidebar sub-items to "Performance" / "Cost"?
6. Performance parity for Last Month and a geo filter, and the Cost live path (`/api/logistics-cost`), Courier Allocation and CN Received data, could not be checked locally (Supabase / no saved window). Please check once on a deploy.
7. "What to act on" actions (RTO reasons) are generic wording in `perfInsightRules.js`; please edit the text if ops wants different advice.

## 8. NavAI
No metric was added, renamed or recalculated, so no NavAI change. (CLAUDE.md rule: nothing to redeploy; merging to main does not redeploy the connector anyway.)
