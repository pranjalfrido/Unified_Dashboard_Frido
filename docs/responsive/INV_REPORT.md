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
