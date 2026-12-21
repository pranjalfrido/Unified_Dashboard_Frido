# Polish part B (Logistics, charts) - items 2, 3, 5, 6, 9

Branch `fix/post-revamp-polish`. Desktop / new layout only (>= 1024 px). Phone and tablet code paths are untouched (every change is behind `v2on`, `nlTrend`, `isDesktopNL()` or lives in desktop-only files). Checked on the cached API (port 3020), fake clock 12 Dec 2026, admin login.

## Item 2 - Logistics > Performance > Delivery tiles

Order now: **RTO %, FASR %, RASR %, Multi-att del, Total attempted** (the Z-RTO tile is gone from this row; Z-RTO is still in the courier table and on phone).

- RTO % = `rto` / `total_shipments`, change = change of the rate vs the previous period (a rise is red, same rule as the FASR / RASR tiles). Sub line: "6,231 of 98,423 shipments".
- Reverse tab: reverse shipments are never RTO (RTO % is 0.0%), so the first tile there is **Failed pickup %** = `cancelled` / `total_shipments` (rise is red). The other four tiles are the same, with reverse wording in their (i) texts.
- All five (i) texts rewritten (forward and reverse wording).
- Files: `src/logistics/perfV2/PerfHeadV2.jsx`. Phone (`PerfMobile.jsx`) not touched.
- NavAI knowledge wording updated: `frido-data-connector/knowledge/PULSE_METRICS.md` item 60 and its mirror `docs/PULSE_METRICS.md`; `frido-data-connector/knowledge/ENDPOINT_MAP.md` (Logistics Performance line).

## Item 3 - Courier-wise breakdown (and its pivots)

Standard detail-table style (`.dtx` look) applied to Courier, Zone, Facility, Month and the Tier / COD / Prepaid narrowing, with the drill-down rows:
- regular-weight dark-grey numbers, right-aligned; first column left, bold name; muted uppercase headers;
- one decimal on every % and every days figure (`DP = v2on ? 1 : 2`; the 2-decimal view stays off-desktop);
- group headers (Volume / Outcome % / Avg days) in the muted style (small, grey, no fill);
- bold Total row (sticky bottom), sticky header, sticky first column, solid backgrounds, no zebra / gold hover;
- **one colour rule**: RTO % above the table's Total row is red. All other colours (green/amber/red on Month, red Total RTO, TAT thresholds) are gone. Applied identically to every pivot by `markRto()` in `CourierTableStyle.jsx` (marks `data-bad`, CSS turns it red). Explained in the card's (i).
- Pivot pills (Tier I-III, COD, Prepaid, Courier / Zone / Facility / Month) now use the standard `.fpill` pill style; separators are thin dividers.
- New: card-header **View all** (shared `ViewAllModal`, rows read from the rendered table, Total shown as the modal note) and the shared **Export** (reads the table as shown).
- Bug found and fixed on the way: the Courier Total row showed `0.0d` for Process / O2D / RTO TAT on Reverse (weighted average of nothing); now `—`.
- Files: `src/logistics/perfV2/CourierTableStyle.jsx` (new: CSS + `CwtBox`), `src/App.jsx` (Courier-wise Breakdown block only: wrapper, pills, header, DP, 100.0%).

## Item 5 - charts

Theme (single bars #2f7a55 / hover #1f5a3d; bars under lines #5e9a78 + #1f5a3d + #6b7c86; stacked keep the 5-shade ramp).

Changed:
1. Cost > B2C "B2C courier cost, per month" (CostHeadline hand-drawn chart, bar mode) was #1f5a3d -> #2f7a55, hover #1f5a3d. Same fix is in the shared `CostChart`, so the same single-series bar charts on **FTL/PTL "Freight spend, per month"** and **3PL "Warehousing spend, per month"** (also #1f5a3d before) changed. Stacked "Spend by type" (Overview) unchanged.
2. Logistics > Performance headline chart: RTO % was drawn as `rto x 10` on the 0-100 % axis of Delivered % (percent against percent at a hidden scale). RTO % now has its own red axis on the far right (0 to auto); Delivered % keeps 0-100 %. Tooltip shows real percents. Forward and Reverse.
3. Cost charts: axis labels 10.5 / 11.5 px -> 11 px, legends 10.5 / 11 / 11.5 -> 12 px (the Performance chart standard).

Audit (1366 px sweep of every desktop page + route, `.laptop/scan.mjs chartsInPage`, plus a grep of every `<Bar>`): no other single-series bar in Logistics / Inventory / Ads / Overview still uses #1f5a3d or the faded tint as its main series. **Outside my files (not edited, parent please take):** Sales > Return analysis "Cancellations by days after order" is a single bar in #1f5a3d (`sales_returns` in the sweep). Customer support "Answered vs missed by hour" uses #c9826f for the "missed" bar (status colour, OK). Note: the scanner's axis text read empty on Recharts 3, so the % mixing audit was done in code: the only chart mixing % with count / rupee on one axis was the Performance headline (fixed above); Cost B2B "FTL share %" already has its own 0-100 axis, claim % has its own axis, 3PL "% of spend / % of units" are both %.

## Item 6 - line-gap bug (Cost > B2C "Freight spend and unit cost")

Reproduced at 6M, no filter and with each courier filter (Ekart, Shadowfax, Urbanbolt, ElasticRun, Bluedart, Delhivery), full card captured.

Cause (confirmed): the "6M" window was the courier's last **six months that have rows**, not the last six calendar months. With a filter the series skips every month the courier did not bill, so Ekart showed Jan, Feb, Mar, Apr, **Oct**, Nov side by side (Apr next to Oct) and the lines ran across five missing months as if nothing was missing. Unfiltered Jun-Nov was fine. A second path (months with a row but 0 shipments or 0 billed weight were drawn as 0, dropping the line to the axis) is guarded by the parent's `trendChartRows` (null instead of 0) + `connectNulls`; this cached data has no such row, so only the window defect could be reproduced.

Fix (desktop layout only, `nlTrend = v2 && !costMobile`): window = last N **calendar months of the ledger**; months where the filter has no invoice are empty slots (no bar, no point), lines bridge them (`connectNulls`), tooltip says "no invoices for this selection". The table twin lists only the months that have data. Verified: every line is one unbroken path with one dot per month that has a value (all: 6 / 6; Ekart 2 of 6 slots; Urbanbolt 4; others 6). The part-invoiced month (Nov) is hatched.

Older shared charts, behind `isDesktopNL()`: `App.jsx` Performance `trendData` rto / delivered % now `null` (was 0) on a day with no shipments; `components.jsx` three multi-line charts get `connectNulls`. Legacy / phone values unchanged.

## Item 9 - Logistics Cost

- **Unpriced invoices (FTL/PTL)**: full-width banner and the `node -r dotenv ... build-b2b-variance.mjs` text removed on desktop (the old banner stays for the old layout). One card-level note inside the headline card: "N invoice lines (₹X) are uploaded but not priced yet. Figures update after pricing." Lanes, transporters, vehicle types, top transporter share and top-3 lane share show "—" when there are none (no "across 0 lanes"). vs-previous chip is hidden while any line is unpriced. Verified by rewriting the response (17 lines, ₹9,18,700): note shown, chip gone. The cached data has no unpriced lines, so the live page shows no note today.
- **3PL**: same pattern for sites billed but not matched to shipment volume ("N sites (₹X) billed but not matched to shipment volume yet. Per-unit figures exclude them and update after matching."), vs-previous hidden while any exist. None in the cached Oct data.
- **B2C**: the API does not return an unpriced-line count (the SQL counts `frido_total_cost IS NULL` but only for a data check, not in the payload), so no note can be shown yet. Needs a read-only field in `api/logistics-cost.js`; not done (not in my file scope, and cannot be verified on cached data).
- **Partial month**: rule in `src/logistics/costV2/costPartial.js` (+ test): a month after the last fully invoiced one (the 15th rule: on 12 Dec, Nov and Dec) is part-invoiced. Hatched (diagonal stripes, dashed outline, "part-invoiced") in every Cost chart: Overview stacked + trend, B2C trend + drift, FTL/PTL spend + trend + transporter trend, 3PL spend + trend + warehouse trend. Left out of every "What stands out" / callout and every vs-previous figure (B2C MoM / YoY, Overview total change, FTL MoM, 3PL cost and rate change, drift, trend callouts). Default month was already the last fully invoiced month (Oct on 12 Dec).
- **Subtitles**: removed "both ledgers bill in rupees, so one axis is fair", "a gap means no invoice was raised that period"; reworded "the comparable unit rate - ...", "cost per unit against spend - the rate is what the chart is for", "per-unit costs are per SITE - ...", "the ranking the contracts should be judged on", "a taller spend bar means ...". Axis 11 px, legend 12 px.
- Files: `src/LogisticsCostPage.jsx`, `src/logistics/costV2/{CostV2Bits.jsx, costV2Css.js, costPartial.js(+test), costHatch.js}`.

### Pricing step (draft only, not wired)

`scripts/build-b2b-variance.mjs` prices every `public.logistics_invoices_b2b` trip against the rate-card workbook and **writes `public.b2b_trip_priced`** (builds `b2b_trip_priced_new`, indexes, swaps by rename in one transaction; trips the card cannot price are kept with NULL rate + gap reason). The page counts a ledger line as unpriced when its `month_year` has no row in `b2b_trip_priced`.
- Where it should run: (a) the nightly gated block of `.github/workflows/precompute-inventory.yml`, as a step **before** "Rebuild logistics cost aggregates" / "Generate static logistics cost JSON" (it only needs `SUPABASE_URL`; the cache build then picks the new table up the same night); (b) optionally right after a B2B upload from the Logistics ledger page (`LogisticsLedgerPage.jsx`) by a small `action` in `api/logistics-cost.js`, but it takes minutes (statement timeout 300 s) so a function call is a poor fit - nightly + a manual "run now" is safer.
- Blocker: the rate card is read from a local xlsx (`B2B_RATE_CARD` or `../Jopadevi & Reliable Rate Card (4).xlsx`), which does not exist on the Actions runner. It has to be committed (or put in storage) and its path passed as `B2B_RATE_CARD`.
- Make it cheap and safe: run only when `logistics_invoices_b2b` has a month missing from `b2b_trip_priced` (same staleness idea as `refresh-cost-aggregates-if-stale.mjs`); keep it non-fatal (`continue-on-error`) so a missing card never blocks the other caches.

## Assumptions and open points

- "Standard chart size" = Performance chart: axis 11 px, legend 12 px.
- Partial month = after the last full billing month by the existing 15th rule, not a per-ledger completeness measurement.
- Reverse "RTO %" replaced by Failed pickup % (reverse never has RTO); confirm wording.
- B2C unpriced note needs an API field (see above). The Sales single-bar #1f5a3d is outside my files.

## NavAI must update

`frido-data-connector/knowledge/ENDPOINT_MAP.md` and `PULSE_METRICS.md` (done, wording only, mirrored in `docs/PULSE_METRICS.md`); `docs/pulse_test_set.csv`: add questions "what is RTO % this period vs last" (RTO / total_shipments, rate change) and "Reverse failed pickup %"; `PULSE_PLAYBOOK` unchanged. No connector code touched. Reminder: NavAI needs a canary redeploy (merging does not redeploy the connector).
