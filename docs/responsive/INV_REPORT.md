# Inventory desktop revamp — report

Branch `revamp/desktop`, local commits only (nothing pushed, `main` still `d10c324c`).
Pages: Health, Sales & allocation, Inward, and the Out-of-stock (OOS) loss view opened from Health.
Shown only on desktop (1024 px and up) and only with the admin "Use new layout" switch on. Phone/tablet pages are untouched.

## 1. What was built

- **Frame**: one header and sub-tab bar (Health · Sales & allocation · Inward), date range in the tab bar for Sales and Inward, refresh, "as of" line, same filters as before.
- **Health**: headline, KPI tiles, warehouse health cards (7 cards, wrap to two rows at 1024), "What stands out" (6 lines), Website vs warehouse, Inventory detail table (sort, search, Columns show/hide/reset, drag to reorder, row expand to per-location rows, Export), Product cost card, Location pivot, Slow-moving and Dead-stock tables.
- **Out-of-stock loss**: opens from Health (button, and from a "What stands out" line), "‹ Health" goes back. KPI tiles, category and ageing bars (click to filter, chip to clear), SKU table with Total row, Export.
- **Sales & allocation**: KPI row, trend (Daily/Weekly/Monthly), Where orders ship from (flow card + matrix), Channels and Categories (Units/Revenue), Top products (SKU / Sub-category / Category), Movers, matrix (Day/Week/Month), exports.
- **Inward**: KPI tiles, inward vs sales chart, source split (click to filter), Vendors table with vendor drill-down, By SKU / By sub-category, Reference lists, exports.
- **Insight lines**: one rules file, `src/inventory/inventoryInsightRules.js` (+ `salesInsightRules.js`, `inwardInsightRules.js`). Every line is built from numbers already on the page; a line is dropped when its base is too small (guards below).
- No new SQL or API calls. `api/inventory.js`, `api/_inventory_shared.js`, `api/sales-allocation.js`, `api/inward.js`, `api/inventory-oos.js`, `api/cogs-monthly` and the static files are unchanged.

## 2. Checks

| Check | Result |
|---|---|
| `vitest` (whole suite) | 525 pass, 1 fails: the known `pnlAccess` count test. Inventory: 12 tests pass (new `insights.test.js` covers dedupe, even line counts, OOS hide/even) |
| `eslint` on the new folders and rule files | clean. `src/InventoryPage.jsx` has 7 problems, identical to those at `e343f91e` |
| `vite build` | passes |
| Console errors | none on any tab at any width |
| Page `scrollWidth` == window width | yes, all 4 tabs at 1024 / 1280 / 1440 / 1920, rail and expanded sidebar |
| Tables scroll sideways | not from 1280 up. At 1024 the Sales table strip scrolls (allowed at 1024) |
| 7 warehouse cards at 1024 | wrap to two rows |
| Equal-height cards in a row | yes |
| Click-through | every control passed: Health pills, avg-sale window 7/15/30d, OOS open/back, RTD level toggle, Columns menu, drag reorder, search, sort, row expand, cost chips, pivot, slow/dead, all Health exports (inventory detail 150 lines, location-wise 32,341, slow 1,976, dead 496); OOS category/ageing filter, chip, sort, export (135 lines); Sales grain, Units/Revenue switches, top-products modes, movers toggles, matrix grain, date presets and compare, exports; Inward source filter, grain, Filters, vendor drill, SKU/sub-category, reference lists, vendor search, date range popover, exports |
| Cost card | cannot load locally (needs Supabase, `cogs-monthly` 503): the error state shows. Not verified with data |
| Mobile / tablet guard | see section 5 |

Screenshots (in `C:\wt-revamp-baseline\desktop\`): `inv_<tab>_<width>_<rail|exp>.png` for tab health/sales/inward/oos and width 1024/1280/1440/1920, and `inv_compare_<tab>_vs_mockup.png` at 1440 (built left, mockup right).

## 3. Parity, old layout vs new layout, same cached data

| Scenario | Result |
|---|---|
| Health 7d: detail total row | identical: 4620 SKUs, 2,26,084 / 6,68,990 / 92,698 / 9,87,772 / 10,518, 69d |
| Health: slow moving, dead stock | 179/179 and 52/52 rows identical, except where avg sale is 0: new shows "no sale" instead of a days number (v5 rule) |
| Health: pivot | grand and row totals same; compact L/K with the exact value on hover |
| Health: website tables | same values, `0` shown as `—` |
| Sales 7d (Units) | matrix 12/12 rows identical. Old per-warehouse share % is now the "Shipped" row of the flow matrix (56,574 / 28,512 / 5,685 / 3,897 / 2,881 / 2,354 of 1,00,071) |
| Inward MTD | vendor master 178 rows: same values (date format differs); Vendors 50/50 and SKU 621/621 old rows found in new; new adds Share, Units per GRN |
| OOS | 134/134 old rows in new; new adds Total row and "Loss until restock ₹62.22 L" |
| Sales: a range outside the saved file | Last 15 days works through the new layout (27 Nov – 11 Dec, compare 12 – 26 Nov) |
| Not compared automatically | Health 30d / Location+Status filter, Sales 1–10 Dec and Inward last month: the old calendar could not be automated. The new layout was checked on the same ranges (Inward last month 1–30 Nov: 6,72,184 units) |

## 4. Every insight line (real cached data, fake clock 12 Dec 2026)

**Health, 7-day window**
- 6 of 7 warehouses are in Excess; KOL holds the most cover at 113 days.
- PNQ (138%), GGN (138%) ship more than the orders placed near them; MUM (54%), KOL (60%), CHN (2%) ship less than the orders placed near them. The healthy band is 90–110%.
- Dead stock is led by Active Sports Socks, Orthotics Toe Separator, Nasal Strips: 76,628 units across the top 3 sub-categories.
- 62 SKUs are live on the website with no or critical stock (largest seller FR-ASIR-L1). See Website vs warehouse below.
- 871 SKUs show "Stock out" on the website while the warehouse has stock.
- 134 selling SKUs are out of stock: ₹93.05 L of sales lost so far and ₹5.56 L each day. Open out-of-stock loss ›
- Callout (Warehouse health): Over-shipping PNQ 138%, GGN 138% · Under-served BLR 79%, MUM 54%, KOL 60%, HYD 72%, CHN 2% · Most cover KOL 113 days

**Health, 30-day window**
- 4 of 7 warehouses are in Excess; KOL holds the most cover at 95 days.
- PNQ (156%) ship more than the orders placed near them; MUM (42%), KOL (70%), CHN (12%) ship less than the orders placed near them. The healthy band is 90–110%.
- Dead stock line (same as 7d), then: 71 SKUs are live on the website with no or critical stock (largest seller FR-ASIR-L1). See Website vs warehouse below.
- 820 SKUs show "Stock out" on the website while the warehouse has stock.
- 134 selling SKUs are out of stock: ₹93.05 L … (same as 7d).
- Callout: Over-shipping PNQ 156%, GGN 119% · Under-served BLR 90%, MUM 42%, KOL 70%, CHN 12% · Most cover KOL 95 days

**Out-of-stock loss**
- Footwear and Ergo Furniture account for 75% of the loss so far.
- 32 SKUs have been out for over 30 days and carry 53% of the loss.
- The loss is ₹5.56 L each day; the largest single SKU is FR-3DPPC-B1 at ₹55.3K a day.
- The top 5 SKUs by selling price carry 10% of the daily loss.

**Sales & allocation, 5–11 Dec**
- Only 47% of units ship from the nearest warehouse. 22,451 units (22%) went far even though the nearest warehouse had ready stock (stock as of the 12 Dec snapshot): a routing fix, not a stock problem.
- Pune and Gurugram swap volume: 11,923 Pune-region units came from Gurugram and 11,532 Gurugram-region units from Pune in the period.
- 26,563 units went far because the nearest warehouse had none; Cloud Comfort Arch Support Slippers alone is 3,525 (Pune region, shipped from Gurugram).
- Momentum is −38%: from 18,373 units on 5 Dec to 11,476 on 11 Dec, after a 23,519 peak on 7 Dec.
- Cloud Comfort Arch Support Slippers jumped from 660 to 1,773 units a day (▲169%); Cloud Comfort Slippers 68 → 685.
- Shopify is 57.9% of units; Amazon 16.7%, B2B 15.6%.
- Callouts: Where orders ship from, No local stock: GGN region 6,317 of 25,554 · PNQ 5,812 · BLR 3,878. Categories, Largest: Footwear 27.0% · Orthotics 22.3%

**Sales & allocation, Last 15 days (27 Nov – 11 Dec)**
- Only 42% of units ship from the nearest warehouse. 74,784 units (27%) went far even though the nearest warehouse had ready stock (…): a routing fix, not a stock problem.
- Pune and Gurugram swap volume: 25,876 Pune-region units came from Gurugram and 29,230 Gurugram-region units from Pune in the period.
- 75,715 units went far because the nearest warehouse had none; Cloud Comfort Arch Support Slippers alone is 7,581 (Pune region, shipped from Gurugram).
- Momentum is −27%: from 15,624 units on 27 Nov to 11,476 on 11 Dec, after a 31,077 peak on 30 Nov.
- Same riser line as above; Shopify is 63.9% of units; B2B 18.1%, Amazon 10.5%.

**Inward, 1–12 Dec (month to date)**
- Inward fell 31.7% to 2,03,493 units and is matching sales (0.98×): stock is holding, not building.
- Three vendors bring 42% of units: M-Fab 40,677, Frido Production Unit 29,661, Jiangsu Vbosi Sports Technology Co. 15,900.
- 18,957 units (9%) from 10 GRNs have no source type: the vendor mapping needs those vendors.
- Rejection is 0.1% (150 units).

**Inward, last month (1–30 Nov)**
- Inward fell 5.8% to 6,72,184 units and is ahead of sales (1.59×): stock is building.
- Three vendors bring 35% of units: Frido Production Unit 86,398, M-Fab 83,290, TALAWADE_INHOUSE 67,268.
- 54,369 units (8%) from 8 GRNs have no source type: the vendor mapping needs those vendors.
- Rejection is 0.1% (392 units).

**Inward, single day 12 Dec**: 4 lines (rose 64.2% to 18,297 units, 1.20×; three vendors bring 66%; 5,055 units (28%) from 2 GRNs have no source type; rejection 0.1%).

**Guards.** Lines are hidden, not shown wrongly: Inward percentage change is hidden when the base is under 100 units or the change is over 300%; Sales momentum and risers need at least 100 base units (riser/mover floor 20 units); OOS lines hide when there is no loss; the number of lines on each card is always even, so the two columns stay level (`insights.test.js`). On the cached data the base was never under 100, so a guard firing was shown only in the unit tests, not in the browser.

Known wording nit: when a vendor name ends in a comma ("Guanzhou New design Biotechnology Co.,") the line reads "Co., 5,055" — name comes as-is from the vendor master.

## 5. Mobile and tablet guard

Run of `.revamp-guard.sh inv` (new layout code vs `e343f91e`, six pages, six phone/tablet sizes): **all 6 Inventory captures are byte-identical** (360, 375, 390, 412, 768, 844x390). 21 of 36 captures identical overall. The 15 that differ are Overview and Sales (all sizes, known earlier redesign), `logistics/768` and `pnl/412` (byte-identical to the previous approved run, so earlier accepted work) and `customer/768` (a re-run matches the previous approved capture byte for byte, so it was capture noise).

## 6. Speed (production build, same bundle, old layout vs new layout)

Production build, one bundle, fake clock 12 Dec 10:00 IST, 3 runs each, median shown. "Old" = switch off, "New" = switch on. Time until the page's key numbers are on screen.

| Page | Old cold / warm | New cold / warm | Verdict |
|---|---|---|---|
| Health | 2.8 s / 2.8 s | 0.9 s / 0.9 s | faster |
| Inward | 4.3 s / 4.4 s | 1.0 s / 1.0 s | faster |
| OOS | 4.5 s / 4.6 s | 1.2 s / 1.2 s | faster |
| Sales | 2.8 s / 2.8 s | 3.0 s / 3.0 s | first numbers (KPIs) at the same time; the flow card, which needs the 6 MB Health snapshot, fills in about 0.15 s later |

Why Sales was slower at first (3.4 s): it fetched the Health snapshot together with the sales file. Fix `aa238a57`: the snapshot is requested only once the sales file has arrived. The remaining ~0.2 s is the extra Health snapshot parse that the old Sales page never did (it is needed for "stock at the nearest warehouse"). Not fully removed; decide if acceptable. Old-page times were measured on the same new bundle, not a separate pre-change build.

## 7. Remaining differences from the mockup (compare images)

- **Health**: headline shows exact units ("9,87,772") where the mockup rounds ("9.88 L"); KPI tiles have no small change chips; "What stands out" has six points with different wording and order than the mockup; Detail table drag-resize of columns is not restored (reorder and Columns show/hide are).
- **Sales**: mockup default is Units, built default is Revenue for Channels and Categories (as the brief says); the "vs" label in the tab bar appears only while compare is on.
- **Inward**: the chart has no right-hand axis; source rows show exact units; vendor names are shown in full.
- **OOS**: category and ageing cards have no "Most" / "Oldest" callouts; ageing is block-style bars, not vertical bars with an axis; no change chips on KPI tiles; no "so far" chip.

## 8. NavAI

Label-only additions (docs, no connector code): item 50 in `docs/PULSE_METRICS.md` and `frido-data-connector/knowledge/PULSE_METRICS.md` (new sub-tab names, "Where orders ship from", Ready-to-ship cover, Website vs warehouse, OOS short headers, Loss until restock, Inward Main vendor / Units / GRN / Status Active). No metric logic changed, no endpoint changed. `ENDPOINT_MAP.md`, `repo-scope.json`, `lib/` and `pulse_test_set.csv` need no change. After this reaches `main`, remind Suraj: NavAI only changes with a manual canary redeploy.

## 9. Questions for Suraj

1. **Inward, Main vendor**: it is the vendor with the most lifetime units of that SKU or sub-category in the vendor master (last-inward vendor if none), not limited to the date range. OK?
2. **Inward, Vendors total row** shows the distinct SKU count (620), not a sum of rows. OK?
3. **Inward ratios**: "0.98×" (built) or "0.99x" (mockup)?
4. **Health loads the OOS file on open** (same cached promise the OOS view uses; the API is called only if stale) so the last "What stands out" line can show. OK?
5. **Health status filter** hides warehouse cards whose own status is not selected, and the Website vs warehouse lists follow the status filter. Intended?
6. **Header Refresh** reloads with the current avg-sale window. OK?
7. **Detail table drag-resize** of column widths is not restored. Needed?
8. **Sales**: Channels/Categories default Revenue (mockup shows Units). "Top channel" ranks by revenue while insight lines use units. Stock at the nearest warehouse is checked at that warehouse alone (reproduces the mockup numbers). A range outside the saved file falls back to per-warehouse totals with a note. Revenue delta shows "—" when the previous period is unavailable. OK?
9. **Cost card** could not be checked with real data locally. Please look at it once on a review deploy.
10. **Old calendar** parity for Sales 1–10 Dec and Inward last month was not automated; the new layout gives the same totals as the saved responses, but please eyeball one range in the old layout.

---

# Round 2 (Suraj's answers and fixes F1–F10)

## Answers applied

| # | Answer | Done |
|---|---|---|
| 1 | Main vendor = most units within the selected range, lifetime only when no GRN in range | **see "Open" below** |
| 2 | Keep "0.98×" | kept |
| 3 | OOS file loaded after Health's first paint | Health asks for it from an idle callback (fallback 600 ms timer), no longer in the first render; the OOS view still loads at once when opened |
| 4 | Sales +0.2 s accepted | measured +0.25–0.3 s (table below) |
| 5 | Warehouse cards follow Status filter; Website vs warehouse lists unfiltered | lists and the "What stands out" website lines now ignore the Status filter (still follow category / sub-category / product); warehouse cards unchanged |

## Fixes, before / after

| Fix | Before | After |
|---|---|---|
| F1 Sales gutter | cards touched the sidebar (no page wrapper) | same `iv-wrap` padding as Health / Inward / OOS; first card starts at x = 264 at 1280 (sidebar 240 + 24) on Sales and Health alike |
| F2 "Stock out" with stock | rule "Stock out and total > 0 and not Out of Stock/Critical": **871** | rule "Stock out AND stock status Sufficient or Excess": **105** (72 Sufficient + 33 Excess), same in the list, the insight line and `website_stockout_with_stock.csv` (106 lines with header). Unit test added |
| F3 Warehouse cards | "RTD 1.19 / L" broke across lines | values and unit never split (nowrap); RTD and RAW stack on two lines when the card is narrow |
| F4 Momentum chip | chip with only "▼" | chip removed (value already carries the sign); no empty chip anywhere (checked: 0 empty `iv-delta`) |
| F5 Top products vs Biggest movers | unequal heights, blank gap | rows of Top products = as many as fit beside the movers card (min 10; 15 at 1280, 16 at 1440), both cards the same height (688 = 688, also after SKU level and Fallers), footers pinned to the bottom; "Show all" / "Show top N" work (16 → 238 → 16) |
| F6 OOS SKU table | 3-line cells, truncated headers | headers "Days out / Daily sale / ASP / Loss so far / Loss / day / OOS since / Sales window / Last sale"; Sales window = one date line + "n units sold" below; OOS since = one date line + reason below; Category narrower; at 1280 no header truncated, only the sub-category name under the SKU (and 7 long window cells) ellipsize, with full text on hover; rows are 2 lines max |
| F7 Website column | "Stock ou…" | column wider, "Stock out" in full, no truncated cell |
| F8 Insight bases | "Shopify is 57.9% of units; Amazon 16.7%, B2B 15.6%." | "Shopify is 57.9% of units (72.3% of revenue); next by units: Amazon 16.7%, B2B 15.6%." The revenue part appears only when revenue exists |
| F9 OOS ageing | block fills | standard bar chart (same chart kit as the other tabs) with value labels, a clickable bucket row below ("31-60 d · 22 SKUs" filters; chip + Clear work), "Most" and "Oldest" callouts; category card has its "Most" callout |
| F10 Drag-resize | missing | drag the right edge of a header cell; the table keeps filling its card (other columns give way); "Reset columns" resets order, visibility and widths (verified: Category-to-RTD edge 66 → 118 px) |
| Also | Detail DOI showed "—d" when empty | shows "—" |

## P1 parity: old layout vs new layout, same cached data

Method: same data files, fake clock chosen so the page's own default range is the one asked for (no calendar clicking). Range notes: Inward 1–30 Nov = month to date with the clock on 30 Nov. Sales: the default 7 days on the clock of 11 Dec is **4–10 Dec** (not 1–10 Dec; the old layout cannot be set to 1–10 Dec without its calendar). Health 30d and one Location + Status filter (PNQ + Critical).

| Scenario | KPIs / totals | Tables (old rows found in new / new in old) |
|---|---|---|
| Inward 1–30 Nov | headline "Inward fell 5.8% to 6,72,184 units"; vendors 79, SKUs 1,364, vendor master 169 | Vendors 79/79 · SKU 1,364/1,364 · vendor master 146/169 (the 23 differ only by date text "30 Nov 26" vs "30 Nov") |
| Sales 4–10 Dec | same units / revenue; matrix 12/12 rows identical | old per-warehouse share % replaced by the flow matrix "Shipped" row; new-only numbers belong to the new flow / movers cards |
| Health 30d | detail total row identical; DOI/avg sale re-based on 30 days | slow-moving 172/172, dead stock 46/46, pivot 12/12; detail is windowed (only rows in view exist) so the check is by row sample: 71/71 avg-sale list found |
| Health 30d? PNQ + Critical | filtered detail 26/26 rows both ways | pivot 12/12, slow-moving 179/179, dead 52/52 |

Sample rows (taken from the compare run): Inward SKU `FR-OPC-L1 · Orthotics Posture Corrector · M-Fab · GRNs 21 · inward 21,700 · stock 27,539 · avg sale 384 · 70d`; vendor `Frido Production Unit · Inhouse · 201 GRNs · 86,398 units · 177 SKUs`; Health 30d sub-category rows all 172 matched; Health filter `FR-ASIR-L1 · Arch Support Insoles · RTD 126 · RAW 0 · Total 126 · avg sale 14 · Critical`.

Differences that are intended: Website vs warehouse lists no longer follow the Status filter (answer 5), so with a Status filter they differ from the old page.

## Round 2 checks

- Screenshots re-captured at 1024 / 1280 / 1440 / 1920, rail and expanded, all four tabs: page `scrollWidth` = window width in all 32; no console errors; the only inner scroll is the Sales table strip at 1024 with the sidebar open (allowed). The four `inv_compare_*` images were re-built and viewed.
- Click test of touched controls, all pass: Status toggle keeps all counts, website lists ignore the filter, website export (106 lines), Reset columns, Top-products Show all / Show top, height equality after level and Fallers switch, OOS bucket filter (22 rows) + Clear, OOS category filter (59 rows).
- vitest: only the known `pnlAccess` failure (526 pass). ESLint: no new problems (`InventoryHealthPage.jsx` 9 and `OosLossView.jsx` 3 are the same counts as before this work). Build passes.
- Speed, production build, median of 3, old layout vs new layout on the same bundle (time until key numbers show):

| Page | Old cold / warm | New cold / warm |
|---|---|---|
| Health | 3.0 s / 3.0 s | 0.95 s / 0.9 s |
| Sales | 2.9 s / 2.9 s | 3.2 s / 3.1 s (+0.25–0.3 s, the Health snapshot for the flow card) |
| Inward | 4.5 s / 4.5 s | 1.05 s / 1.05 s |
| OOS | 4.6 s / 4.6 s | 1.3 s / 1.3 s |

  Not worse than last time (Health 0.9 → 0.95, Sales 3.0 → 3.2, OOS 1.2 → 1.3: the new rows and chart cost about 0.1 s).
- Mobile / tablet guard: 24 of 36 captures byte-identical to `e343f91e`, all 6 Inventory sizes included. The 12 that differ are Overview and Sales at all six sizes (known earlier redesign). Customer 768 matches again; Logistics 768 and P&L 412 now match too.

## Open

- **Answer 1 (Main vendor within the range) is not built.** The Inward "Main vendor" still uses lifetime units. Reason: it needs the per-vendor units for each SKU inside the range, and the page only has the range's totals per vendor and per SKU, not the SKU-by-vendor split. Doing it would need a new query or API field, which the rules forbid. Question: keep lifetime, or allow one new field in `api/inward.js`?
- OOS ageing bars are one colour; the mockup colours the two oldest buckets red.
- The Product cost card is still unchecked with real data (needs Supabase).

---

# Round 3

| | Before | After |
|---|---|---|
| R1 headline at 1280 | "Stock by form" / Sales type / Source / Loss-by-days box dropped below the headline on all four tabs below 1440 px | box sits on the right from 1100 px up on Health, Sales, Inward and OOS (checked at 1280 rail and expanded); stacks only below 1100 px (so at 1024) |
| R2 warehouse cards | 7th card's "● Sufficient" touched the card edge at 1280 | below 1440 px the card shows name + status dot only, the word on hover (title); 1440 and up show the word. Checked all 7 cards at 1024 / 1280 / 1440 / 1920, rail and expanded: nothing outside its card |
| R3 OOS ageing colours | one green | 1-7 d, 8-15 d, 16-30 d in three greens; 31-60 d and 60+ d in the mockup's two reds |

Also: Inward column is now "Main vendor (lifetime)" (tooltip "Vendor with the most units for this SKU across all GRNs"; CSV header too, PULSE_METRICS item 50 wording updated); "Main vendor within the date range (needs one field in `api/inward.js`)" added to `RELEASE_NOTES.md` follow-ups; `api/inward.js` untouched. Sales is about 0.3 s slower than the old layout (accepted by Suraj). Page width equals window width at 1024 / 1280 / 1440 / 1920 on all four tabs.
