# Demand planning: data checks

## Open POs: source and comparison with Inventory > POs (31 Dec 2026)

### Which source feeds inbound
- Open PO (`openPo`, `openPoEta`, `openPoRaw`) comes ONLY from `production.Unicommerce_Purchase_Orders` (queries `po` and `po_lines`): `PendingQuantity` of lines with status APPROVED / CREATED / AMENDED, `UnitPrice > 1`, created in the last 180 days; the ETA is the earliest `DeliveryDate` of the valid lines.
- The stock snapshot's `OpenPurchase` column is read into the `stock_now` query (`open_po`) and summed into an internal `openPo` field, but that field is NOT used anywhere in the output (the payload field is `poSplit.openPo`). The two sources are never added together. Checked in `scripts/generate-demand-plan.mjs` (stockNow s.openPo is dead; line `openPo: poSplit.openPo`). `putaway` (received, not yet shelved) comes from the snapshot and is added separately in "inbound = putaway + open PO"; that is a different quantity.
- Result: inbound = one source (PO table, with ETA). No code change needed for the "never summed" rule.

### Comparison with the Inventory > POs page
The POs page (`/api/inward` mode `incoming`, `INCOMING_SQL` in `api/_inward_core.js`) reads the same table but with different rules. I ran that exact query read-only (0.07 GB) and compared per SKU with `summary.json.gz` (as of 29 Dec) and the snapshot `OpenPurchase` of 30 Dec. Page figure = ordered pieces minus GRN received per base PO + SKU, lines whose carton unit is "unclear" have no quantity on the page and are not counted here.

| SKU | Demand payload openPo | POs page pending | Snapshot OpenPurchase (not used) | Reason for the difference |
|---|---|---|---|---|
| FR-MDSCS-OLG-8 (many POs) | 4,765 (24 lines) | 748 (8 lines; 3 more lines have no qty, unit unclear) | 3,193 | Demand adds every copy of one order: `POAM2627/000390`, its `-1` copy and three `-RTD` copies (560 each at different ETAs) are all summed. The page counts one order line per base PO and takes ordered minus GRN received. |
| FR-HC-L | 4,830 | 83 | 73 | `POAM2627/001204` still shows 4,826 pending in the PO table, but the page shows 0 pending (GRN received covers the order, status "received in full, PO open"). Demand uses the PO table pending as is. |
| FR-INS-W | 1,111 | 360 | 910 | Demand includes 3 `RTDMHN-...` transfer POs (469 units), a 280-unit line already received on `001204`, and `POOPS` lines; the page excludes internal vendors and received quantities. Only `POAM2627/001966` (360, ETA 2027-01-31) matches. |
| FR-UNFP-M (several POs) | 5,748 (10 lines) | 58,532 (13 lines, 9 unclear) | 12,546 | The page takes the ordered quantity per line (max over copies) incl. very large lines; demand drops lines flagged suspect (placeholder / above max(2,000, 3 x 12-month units)). The page has no such check. |
| FR-BFSS-CG-S1 | 240 | 240 | 102 | Match. |
| FR-UCSC-B (snapshot differs) | 0 | 3,910 (5 in-house production POs) | 2,014 | In-house production POs have a unit price of 1 or less, which the demand query excludes (`UnitPrice > 1`); the page includes them. |

Whole-file comparison (SKUs with an open PO on either side, 2,362 SKUs): demand total 2,036,000 units, POs page 2,140,963, snapshot OpenPurchase 2,105,251; exactly equal on only 236 SKUs. Of 459 SKUs with a quantity on both sides (no unclear lines), demand is higher on 289, lower on 90, equal on 80. 917 SKUs have inbound only in the demand file and 151 only on the page.

### Why they differ (the demand file is the looser one)
1. Copies of one order are summed. One vendor order is entered once per destination facility, as `-RTD` and as `-1 ... -99` copies; the POs page counts it once (largest copy), demand adds all copies. This is the main reason for over-counting.
2. GRN already received is not subtracted. `PendingQuantity` in the PO table is not reduced for stock already received (page: ordered minus GRN from `unicommerce_grn_refined`).
3. Statuses and age: demand uses APPROVED + CREATED + AMENDED created within 180 days; the page uses APPROVED only, since 1 Apr 2025, so older still-open POs show on the page only.
4. Vendor / price filters: demand excludes `UnitPrice <= 1` (in-house production POs); the page excludes internal vendors, Vadgaon traceability and PKG SKUs, which demand does not.
5. Carton SKUs (`_RAW_PO<n>`): the page converts cartons to pieces and hides unclear lines; demand uses the raw pending quantity.
6. Suspect lines: demand drops placeholder / implausible quantities; the page does not.

### Recommendation (not applied, numbers unchanged)
Demand inbound is OVERSTATED where one order has several copies (up to about 6x on some SKUs), which makes Available, order quantity and "Can support push" optimistic. Proposed fix: take inbound per SKU from the same line rules as Inventory > POs (one line per base PO + SKU, ordered minus GRN, APPROVED only, internal vendors out) and keep the suspect-quantity check and ETA. This changes demand numbers, so it needs the owner's go.

## r9 - Marketing: measured last push wins (31 Dec 2026)

Rule: where a SKU has a measured last push (units/day in its last ad-push window vs the 28 in-stock non-sale days before it) that result is the uplift used. At 1.1x or less the card says "Last push didn't lift sales": never suggested (also not via the excess-stock path), with-push = base, no extra revenue, ranked last in All, shown in CSV (last_push_lift, note). The estimated uplift (sub-category pool, capped 2.5x; default 1.5x) is used only for SKUs with no measured push. Numbers below: current payload (asOf 2026-12-29), plan month Jan 2027, old logic = same data with the last-push result ignored (script .parity/r9_d2_before_after.mjs).

| | Before | After |
|---|---|---|
| SKUs suggested to push | 844 | 664 |
| Extra revenue potential of the suggested list (selling price) | Rs 17.36 Cr | Rs 12.28 Cr |
| SKUs using a measured last push as uplift | 0 | 1,020 |
| SKUs with last push <= 1.1x ("didn't lift") | not flagged | 579 (26 of 297 products have every SKU in this state) |

250 SKUs left the suggested list (238 of them because the last push did not lift sales, 12 because a measured last push of 1.10-1.15x is below the 1.15x response bar); 70 SKUs joined it (their measured last push is higher than the sub-category estimate used before). 927 SKUs use a different uplift than before.

Examples (last push result, old estimate and old revenue potential):
- FR-AMEC-G1 (AeroMesh Ergo Chair): 1.05x; was suggested at 1.66x (sub-category), Rs 4.14 L potential, now none.
- Arch Support Insoles FR-ASI-L / -M / -S / FR-ASIR-M1: 1.00x / 0.99x / 0.70x / 1.03x; were suggested at 1.19x (sub-category).
- Women's Arch Support Wedge Sandals (CB-4, CB-5, CB-6, SC-4 ...): 0.64x / 0.60x / 0.50x / 0.50x; had their own 1.3-1.8x on/off estimate.
- Cold & Hot Therapy Cap: PNK1 0.87x and PPL1 1.05x now show no lift (uplift 1.0, no revenue); BLU1 (1.45x) uses its measured 1.45x; BPN1, SGR1, VBG1 have no measured push and keep the 2.27x sub-category estimate.
- Maternity Pillow: BBLU1 0.76x, BPNK1 0.73x, Bundle 0.95x / 0.87x, Bundle Plus 0.98x / 0.80x all no lift; Plus BB1 1.59x and BP1 1.16x use their measured values and stay suggested.

## r9 - covers (31 Dec 2026)

Before: Trends, growth, YoY and seasonality left out the whole category "Covers" (TRENDS_EXCLUDE_CATEGORIES) on top of the not-for-sale SKUs, so covers sold as products (Mattress Protector) were missing from demand totals. After: only the per-SKU not-for-sale rule (isNonPushable in src/config/metricTargets.js: spare / replacement covers, SKU codes with -COVER, joystick covers, spare parts) takes a SKU out. Ordering, ranking and Marketing already used that per-SKU rule, so they do not change. Lists from the current payload (units = last 90 days, all demand channels):

Excluded (not for sale: 24 SKUs in the Covers category / cover-named, 7,075 units)

| Sub-category | SKUs | Units 90 d | SKU codes |
|---|---|---|---|
| Cervical Butterfly Pillow Cover | 3 | 1 | FR-CBP-B1-COVER, FR-CBP-BE1-COVER, FR-CBP-G1-COVER |
| Deep Sleep Pillow Cover | 3 | 1,853 | FR-DSFPC-G1-Cover, FR-DSFPC-W1-Cover, FR-UNFP-M-CC1-Cover |
| Joystick Cover AC-FNN01 | 1 | 0 | FR-IMP-JSC |
| Latex Pillow Cover | 2 | 861 | FR-LP-CC-1-Cover, FR-LP-OCC-1-Cover |
| Wedge Plus Cushion Cover | 13 | 4,360 | FR-ULWC-PL-CC1-Cover, FR-WED-PL-COVER-WG, WED-PL-COVER-B1, WED-PL-COVER-BP, WED-PL-COVER-CB, WED-PL-COVER-LC, WED-PL-COVER-SG, WED-PL-COVER-SLGY, WED-PL-COVER-TB, WED-PL-COVER-W, WED-PL-COVER-WHGY, WED-PL-COVER-YC, FR-WED-PL-COVER-W |
| Mattress Protector | 2 | 0 | FR-MP-BE-72X72-Cover, FR-MP-GY-72X72-Cover |

Kept in demand (category Covers, for sale: 72 SKUs, 6,983 units)

| Sub-category | SKUs | Units 90 d | SKU codes |
|---|---|---|---|
| Mattress Protector | 36 | 6,543 | FR-MP-BE-36X72, FR-MP-BE-36X78, FR-MP-BE-48X72, FR-MP-BE-60X72, FR-MP-BE-60X75, FR-MP-BE-60X78, FR-MP-BE-72X72, FR-MP-BE-72X75, FR-MP-BE-72X78, FR-MP-GY-36X72, FR-MP-GY-36X78, FR-MP-GY-48X72, FR-MP-GY-60X72, FR-MP-GY-60X75, FR-MP-GY-60X78, FR-MP-GY-72X72, FR-MP-GY-72X75, FR-MP-GY-72X78, FR-MP-M-36X72, FR-MP-M-36X78, FR-MP-M-48X72, FR-MP-M-60X72, FR-MP-M-60X75, FR-MP-M-60X78, FR-MP-M-72X72, FR-MP-M-72X75, FR-MP-M-72X78, FR-MP-NB-36X72, FR-MP-NB-36X78, FR-MP-NB-48X72, FR-MP-NB-60X72, FR-MP-NB-60X75, FR-MP-NB-60X78, FR-MP-NB-72X72, FR-MP-NB-72X75, FR-MP-NB-72X78 |
| Mattress Protector - Bamboo Terry Fabric | 36 | 440 | FR-MPB-RB-72X36, FR-MPB-RB-72X48, FR-MPB-RB-72X60, FR-MPB-RB-72X72, FR-MPB-RB-75X60, FR-MPB-RB-75X72, FR-MPB-RB-78X36, FR-MPB-RB-78X60, FR-MPB-RB-78X72, FR-MPB-SG-72X36, FR-MPB-SG-72X48, FR-MPB-SG-72X60, FR-MPB-SG-72X72, FR-MPB-SG-75X60, FR-MPB-SG-75X72, FR-MPB-SG-78X36, FR-MPB-SG-78X60, FR-MPB-SG-78X72, FR-MPB-TB-72X36, FR-MPB-TB-72X48, FR-MPB-TB-72X60, FR-MPB-TB-72X72, FR-MPB-TB-75X60, FR-MPB-TB-75X72, FR-MPB-TB-78X36, FR-MPB-TB-78X60, FR-MPB-TB-78X72, FR-MPB-WH-72X36, FR-MPB-WH-72X48, FR-MPB-WH-72X60, FR-MPB-WH-72X72, FR-MPB-WH-75X60, FR-MPB-WH-75X72, FR-MPB-WH-78X36, FR-MPB-WH-78X60, FR-MPB-WH-78X72 |

Note for review: the Wedge Plus Cushion Cover, Deep Sleep Pillow Cover and Latex Pillow Cover SKUs sell heavily on Amazon / Flipkart / D2C (about 7,070 units in 90 days) but stay excluded: they are the replacement covers Suraj listed as not for sale on 26 Dec. If any of them is really a product sold on its own, remove its sub-category from the not-for-sale rule. The SKUs in the page counts change only after the next regeneration (the payload in the repo is from before this change); the lead must re-check this list then.

## r9 - seasonality frozen monthly (31 Dec 2026)

Seasonal factors are written to api/data/demand/seasonality-frozen.json.gz (stamp frozenFor = month of the data) and reused for the whole month; see HOW_IT_WORKS section 16. The file does not exist yet: the first generator run creates it (nothing frozen is faked here). After that run, summary.seasonFrozenFor must equal the as-of month, and a second run in the same month must print "reusing the factors frozen for YYYY-MM" and give identical seasonality numbers.


## r9 - slow and dead, run-out, last GRN, open POs (31 Dec 2026, agent D1)

### Slow and dead (rule changed)
- Rule now: **Dead = stock > 0 and no sale in 90 days (or never sold), SKU level, nothing else.** A new launch whose last sale is older than 90 days keeps the old grace (`newProductDays`). **Slow = the Inventory Health sub-category is listed (sub-category stock > 50 units, not a spare part, sub-category cover > 45 days or unsold) AND the SKU's own cover (stock / its 30-day sales per day) > 45 days.** Cover alone can no longer make a SKU Dead (before, a sub-category cover over 200 days labelled every SKU in it Dead, even ones that sold yesterday). Code: `classifySlowDead` in `scripts/demandPure.mjs`, used by the generator.
- Product row (sub-category roll-up on the Slow & dead tab): Dead only when every listed variant is Dead AND no variant of the product (also the ones without stock) sold in the last 90 days; otherwise Slow. Last sale = latest sale over ALL variants of the product; Cover = listed stock / listed 30-day sales per day (same rate as the class). Before, status was by units (Dead if dead units >= slow units), Cover was the smallest variant doi (an unsold variant's doi is its stock count, hence "16 d") and last sale was the latest of the listed variants only.
- Before / after on the current payload (as of 29 Dec; after = same payload data re-classified by `.parity/r9d1_slowdead.mjs`; the 30-day rate is backed out of `doi`, so the numbers are close, not exact; the regenerated payload gives the exact ones):

| SKUs with stock | Dead | Slow | not listed |
|---|---|---|---|
| Before | 1,058 | 1,169 | 571 |
| After | 554 | 1,312 | 932 |

  Moves: Dead to Slow 459, Dead to not listed 45 (sold recently and own cover under 45 days), Slow to not listed 325 (own cover under 45 days), not listed to Slow 9, unchanged: 554 Dead, 844 Slow. SKUs shown Dead although sold in the last 90 days: 504 before, 0 after. Stock units: Dead 83,567 to 16,956; Slow 264,525 to 299,466.
  Products (sub-categories) on the tab: 154 before, 158 after (4 products not listed before now show as Slow). Status moves: Dead to Slow 56, Dead stays Dead 20, Slow stays Slow 78, new Slow 4.
  Aqua Barefoot Shoe - Men's: before Dead (last sale 29 Dec, cover 16 d); after Slow, 3 dead + 12 slow variants, last sale 29 Dec. Women's: before Dead, after Slow.
- List of moved SKUs: `.parity/r9d1_slowdead_moved.json`.

### One run-out calculation
- `runOutDays = max(0, stock + putaway - backlog) / planning rate` (`runOutDays` in `src/demand/plan.js`). The run-out date, the Cover figure and the stock-out gap (days without stock before an order placed today arrives) all use it. Before there were three: run-out date used (stock - backlog) (no putaway), Cover used (stock + putaway) (no backlog), the gap used all three. Open POs are inbound, not in it (the gap logic adds them).
- Product level (`productRunOut` in `src/demand/product.js`) = sum over variants with a rate of max(0, stock + putaway - backlog) divided by the sum of their rates; it feeds the product status line, the Cover tile on the product page, Summary "top critical" and the Critical tab. Before, the status line showed the EARLIEST variant's run-out date (one empty variant made it "today") and the Cover tile used stock / sum of the Normal rates, a different rate.
- Before / after (current payload, as of 29 Dec; `.parity/r9d1_runout.mjs`):

| Product | Stock | Plan rate/day | Run-out before | Cover tile before | Run-out after | Cover after |
|---|---|---|---|---|---|---|
| ErgoLuxe Executive Chair | 113 | 10.06 | 29 Dec (earliest variant) | 8.4 d | 9 Jan | 11.3 d |
| Orthotics Posture Corrector Pro | 29,647 | 921 | 14 Jan | 26.9 d | 31 Jan | 33.5 d |
| Active Knee Cap Support | 8,762 | 365 | 29 Dec | 21.7 d | 23 Jan | 25.0 d |
| Vajra Gaming Chair | 4 | 1.37 | 29 Dec | 3.1 d | 31 Dec | 2.9 d |
| Upright Rollator Walker | 0 | 0 | none | 0 d | none | none (out of stock) |

### Last GRN
- Inventory > Inward reads `production.unicommerce_grn_refined`, GRN date = first 10 characters of `GRNDate`, from 1 Apr 2025, without PKG SKUs, the Vadgaon traceability facility, invoices marked WRONG and Internal vendors, quantity x the "RAW PO<n>" pack size, and its last-inward column is the SUM of the SKU's lines on the latest GRN date (`LAST_SKU_SQL`). The demand generator read `production.Unicommerce_GRN_Report` and kept ONE line (the largest) of the latest date, so a receipt booked as several partial lines showed only one of them ("9 May - 10 units" for ErgoLuxe FR-EEC-B1 / FR-EEC-T1).
- Fixed in `SQL_GRN` (same table and filters as Inward, summed per SKU and date); a product's last GRN is the sum over its SKUs on the latest date (`productLastGrn`, generator `history.lastGrn`). The new SQL has NOT been run (no BigQuery in this round): the lead must dry-run it and regenerate; the ErgoLuxe quantity will then be the day's total. PENDING: after-numbers for last GRN.

### r9 - open POs
- Method change: the generator now runs the Inventory > POs query itself (`INCOMING_SQL` from `api/_inward_core.js`, no more own SQL) and `incomingPoLines` (`scripts/demandPure.mjs`) turns its rows into lines: one row per base PO code + SKU (copies of an order count once, ordered = the largest copy), open = an APPROVED copy with pending > 0, pending = ordered - GRN received (floored at 0), carton lines with unclear unit have no quantity (as on the page), PO created since 1 Apr 2025, internal vendors / Vadgaon traceability / PKG left out. The suspect-quantity check (placeholder / above max(2,000, 3 x 12-month units)) still runs afterwards and moves such lines to `openPoRaw` / the PO badge, so for a SKU with suspect lines `openPoRaw` is what equals the page. Before this, status APPROVED + CREATED + AMENDED, `PendingQuantity` as it stands, every copy summed, `UnitPrice > 1`, last 180 days.
- Per-line status: a line is open only through its APPROVED copy; CREATED / AMENDED copies and closed (COMPLETE) lines do not add inbound. Where one PO + SKU appears twice, the latest-raised row wins.
- Before / after, 5 SKUs from the 31 Dec comparison (before = demand payload 29 Dec; after = Inventory > POs page figure measured on 31 Dec with the same query, which the new generator reproduces by construction. PENDING: the lead confirms these after regenerating the payload):

| SKU | Before (payload openPo) | After (expected = POs page pending) |
|---|---|---|
| FR-MDSCS-OLG-8 | 4,765 | 748 |
| FR-HC-L | 4,830 | 83 |
| FR-INS-W | 1,111 | 360 |
| FR-UNFP-M | 5,748 (valid) | 58,532 raw on the page; the suspect check keeps the valid part in `openPo`, the rest in `openPoRaw` |
| FR-BFSS-CG-S1 | 240 | 240 |
| FR-UCSC-B (in-house, price <= 1) | 0 | 3,910 |

- Whole file before: 2,036,053 open PO units on 2,066 SKUs (page 2,140,963 on the page's rules). After total: PENDING regeneration.
- Tests: `src/demand/r9data.test.js` (line dedupe, pending = ordered - received, carton rule, identical numbers to `buildIncomingPayload` on the same rows).

## r9 – stock history from Historical inventory (31 Dec 2026)

### How Inventory Health's "Historical inventory" gets its data
- Route: `/api/inventory` with `mode=history` (kind trend / product / date / long), `api/_inventoryHistory.js`, admin only. The default Trend answer comes from `api/data/inv-history-trend.json` (hourly `scripts/generate-inv-history-trend.mjs`), everything else from BigQuery.
- Table: `frido-429506.production.inventory_daily_page`, one row per `inventory_date` x `facility` x `master_sku`, plus one zero row with `facility` NULL for every item-master SKU with no stock that day. Written by `scripts/inventory-daily-page.mjs` (hourly for the current day, backfill for older days) from `production.inventory_daily_snapshot` through `rollupInventory` (`api/_inventory_shared.js`).
- Columns read: `inventory_date`, `facility`, `master_sku`, `rtd`, `raw`, `raw_blocked` (also `location`, `category`, `sub_category`, `snapshot_cutoff`). Stock of a SKU on a day = SUM over rows with `facility IS NOT NULL` of `IFNULL(rtd,0) + IFNULL(raw,0) + IFNULL(raw_blocked,0)` (`TOT`); the SKU query keeps `HAVING st != 0` and Health counts a day with stock when that total is > 0.
- Facility filter: Regular + Live facilities only (`isStockFacility`: facility master `FCs_Status_for_Invt = 'Live'` and `FacilityType = Regular`), applied when the page is built, so the page already contains only those. Pseudo SKUs and codes not in the item master (or bundle / combo / uncategorised) are dropped at build.
- Blocked / putaway: `raw_blocked` (blocked stock) IS part of the total; RTD is available stock only; putaway-pending is NOT in the page (it is not stock). For the shelf-split facilities (Vadgaon_OPS, Frido_Sudhawadi, Vadgaon_Mobility) RTD / RAW / RAW-blocked come pre-computed from the shelf columns.
- Pack size: applied at build time in `computeRowInventory`: raw SKUs (`_RAW_PO<n>` and the raw facility) multiply available and blocked cartons by the pack quantity `n`. The page columns are real units, no multiplier at read time.
- Key: `master_sku` = `normSku(master code)` (upper case, spaces and underscores removed) = the generator's `norm_sku`, resolved to the item the same way as sales.
- Date range: `HISTORY_START = 2026-10-20` (first day of the page; V5 itself began 16 Oct, the backfill starts 20 Oct) to today. 29-30 Nov 2026 are known gaps (V5 and the hourly job were down): no rows, so UNKNOWN, not out of stock (`KNOWN_GAPS` in `inventory-daily-page.mjs`).
- Verified from the data: `MIN(inventory_date) = 2026-10-20`, 70 days with rows up to 30 Dec (20 Oct-30 Dec = 72 days minus the 2 gap days), 4,772 SKUs. `STOCK_HISTORY_START = '2026-10-20'` in the generator; every run reads the table's first day and adds a warning when it differs.

### What the generator does now
- `SQL_STOCK_PAGE` (per master SKU, the day offsets with total > 0; dry run 0.037 GB) + `SQL_STOCK_DAYS` (calendar of days with rows; 0.012 GB). Total 0.049 GB (before: the stock-run base plus ~0.35 GB nightly, 2.8 GB for a full read). No writes, no new SQL objects.
- Stock status per day is tri-state (1 in stock, 0 known out, -1 unknown). Unknown days: with a sale = in stock for rates; without a sale = left out of Now / Normal / Best / sigma / trimmed mean / window stats / push baselines / YoY / seasonality; no sold-while-out-of-stock, lost units or backlog. Best rate, seasonality and YoY keep using the older sales.
- `inStockDays90`, `oosDays90`, `stockKnownDays90` per SKU; Trends "Days in stock" = known in-stock days / known days (70 on 30 Dec); history weeks get `unkDays`. See PAYLOAD_SCHEMA.md.

### Check: in-stock days over the last 60 days (1 Nov - 30 Dec 2026) vs the page (Health's query)
Health side = the `sc` / product query of `_inventoryHistory.js` run straight on `inventory_daily_page` (days with total != 0; 0 negative totals, so != 0 and > 0 agree). The window has 60 calendar days, 58 with page rows (29-30 Nov have none).

| SKU | Health in-stock days | Generator (new payload) in-stock / out / unknown |
|---|---|---|
| FR-EEC-A1 (ErgoLuxe Executive Chair, Auburn) | 58 | 58 / 0 / 2 |
| FR-EEC-T1 (ErgoLuxe Executive Chair, Tan) | 55 | 55 / 3 / 2 |
| FR-3DPPC-T1 (3D Posture Plus Ergonomic Chair, Tan) | 54 | 54 / 4 / 2 |
| FR-AMEC-G1 (AeroMesh Ergo Chair, Grey) | 47 | 47 / 11 / 2 |
| FR-SRM-R1 (Smart Recliner Mattress) | 53 | 53 / 5 / 2 |

All 5 match exactly. Extended to every SKU in the payload: 3,064 of 3,064 SKUs match the page (in-stock days over the same 60 days). Scripts: `generate-demand-plan.mjs --dump-stock60`.

### Before / after (before = payload from the lead's last run, `.parity/r9_before_stock_summary.json.gz`; after = regenerated with the new stock history, same sales / PO / GRN data from the r9 cache)
- 3,064 SKUs compared. Changed: status 471, ABC 0 / XYZ 471, lifecycle 1,006, why-below-normal 885, slow / dead 0. Rates (more than 0.005/day): Now 322, Normal 1,861, Best 1,872, Forecast 1,856.
- Status counts before -> after: Critical 225 -> 255, Overdue 258 -> 351, Order now 200 -> 225, Order soon 40 -> 53, Watch 127 -> 279, OK 559 -> 497, Overstock 1,316 -> 1,065, Not for sale 339 (same).
- Order quantity (planner defaults, as of 30 Dec): total 309,201 -> 336,630 units; 670 SKUs change. Top 10 changes (SKU, name, order qty before -> after, forecast rate/day):
  1. FR-SGI-G-S1, Frido Silicone Gel Insole S - Grey: 9 -> 2,518 (0.11 -> 0.94)
  2. FR-WS-GR-L1, Frido Winter Socks Grey - L: 0 -> 2,407 (0 -> 20.06)
  3. FR-WS-GN-L1, Frido Winter Socks Green - L: 0 -> 1,422 (0 -> 11.86)
  4. FR-SEM-B1, Frido Eye Mask - Black: 0 -> 867 (0 -> 7.35)
  5. FR-IMP-CRB-P1, Frido Cramp Relief Belt - Pink: 0 -> 784 (0 -> 6.57)
  6. FR-OTS-BLU, Frido Orthotics Toe Seperator - Blue: 626 -> 1,334 (5.35 -> 11.23)
  7. FR-GG-M-B1, Frido Gym Gloves - M - Black: 0 -> 480 (0 -> 2.87)
  8. FR-WS-Y-XL1, Frido Winter Socks Yellow XL: 0 -> 415 (0 -> 3.47)
  9. FR-OHPP-BE-S1, Frido Orthopaedic Heel Pad Pro S - Beige: 0 -> 355 (0 -> 2.99)
  10. FR-IMP-BGBM-6060-SG1, Frido Bear Grip Bath Mat 600x600 Slate Grey: 984 -> 1,320 (10.47 -> 13.27)
- Why they move: (a) on the old source (UC table) these SKUs were "in stock" every day, so quiet days counted as zero demand; the page shows zero stock on the known days (FR-WS-GR-L1: stock 0 on all 70 known days, yet sold up to 35/day in Nov = sold while out of stock), so the rate comes from the days it actually sold. (b) The rule "an unknown day without a sale is left out" removes the quiet days of the pre-20-Oct past from the rate, so for slow SKUs the Normal rate is now per selling day (FR-SGI-G-S1 Normal 0.07 -> 1.03; its sigma 0.8 -> 303 because one bulk order sits among the sale days). This is the rule as specified; it lifts slow movers. Alternative to consider: take Now / Normal from known days only when a SKU has >= 45 known eligible days.
- Last 90 days totals: sold while out of stock 5,250 -> 6,640 units, lost units 16,256 -> 26,693, backlog (30 d) 2,217 -> 2,066.
- Growth: Days in stock 87.2% (of 90 days) -> 90.4% (of 70 known days). YoY total 76.5% -> 85.3%, like-for-like -9.6% -> -7.3% (mix flag now on); last 30 days LFL -15.7% -> -16.2%.
- Frozen factors: the seasonal factors (`seasonality`, `seasonalityYoY`, `seasonalityByProduct`, `productHistory`) stay as frozen for 2026-12 (no `--refreeze`), so they still reflect the old stock logic until the first run of January (or a `--refreeze`); `trend12ByProduct` is now derived from the frozen product list so the two never disagree.

### Mismatch to know about (not changed)
- Current stock (`stock`, `putaway`, `openPo`, warehouse split) still comes from `historical_inventory_till_date_UC` (`SQL_NOW`), not from the page. On 30 Dec, 2,544 SKUs have stock in both; 563 SKUs have stock only in the UC table and 131 only in the page. Example: FR-WS-GR-L1 shows stock 1 (UC) while the page shows 0 on every known day. Switching `SQL_NOW` to the page's last day would make status, cover and history one source; not done in this round.
- Pre-existing, unrelated: 3 tests in `src/demand/trends.test.js` (Sales-page units / revenue, 2 to 100 units off) fail on the cached sales-page query, identically before and after this change.

## r10 - trends vs Sales page
- The 3 failing tests compared the payload with a hand snapshot of the Sales-tab SQL taken 30 Dec. The generator uses the same buildQuery (all channels, all statuses, order date, ItemQty), so there is no logic difference.
- A live read-only re-run of the Sales SQL on 31 Dec (0.28 GB) for Dec 2024 - Nov 2025 gives Pillows 737,453 and Cushions 426,681 - equal to the payload. The old snapshot was 2 units lower (all: 2,491,687 vs 2,491,689; Pillows 737,451 vs 737,453) because rows in that closed window were corrected upstream after 30 Dec.
- Cushions: payload this-year revenue 657,973,265 vs snapshot 657,973,165 (+100) - same cause. Snapshot in trends.test.js refreshed; units and revenue now match the Sales page exactly. No generator change.

## r10 - unknown-day rule, current stock from the page, order-qty flags (31 Dec 2026, agent R)

Payload used for these numbers: regenerated from the r9 cache with the r10 code (`--cache .parity/r9_cache`-copy, only the 3 new stock queries hit BigQuery: asof 0.002 GB, stock now 0.001 GB, putaway 0.012 GB; dry run first). Planner numbers are `planSku` with default controls on `today = 31 Dec` (sum of order qty over Critical / Overdue / Order now, the "To order now" tile). The reference r7 payload is commit 0e34957ce.

### New unknown-day rule (per SKU, `KNOWN_DAYS_MIN = 45`)
- A SKU with >= 45 KNOWN in-stock days since 20 Oct 2026 is in "known" mode: Now, Normal, Best, windows and sigma use known days only. An unknown day is left out completely, also one with a sale (r9 left out unknown zero-sale days but kept unknown sale days, which biased the rate upwards: FR-SGI-G-S1 Normal 1.03 and sigma 303 came from one old big-sale day).
- Every other SKU is in "legacy" mode: before 20 Oct and on the gap days 29-30 Nov a day without sales counts as a normal in-stock day with zero demand (the pre-r9 behaviour). In both modes no sold-while-out-of-stock, lost sales or backlog is inferred on an unknown day (those only come from KNOWN zero-stock days).
- Sigma (safety stock) is the standard deviation of exactly the days the Normal rate is built from (`rateDayIdx(elig, ...)`), so rate and sigma always agree. SKU fields: `rateMode` ('known' | 'legacy'), `knownInStockDays`; `summary.rateModes` = { knownDaysMin: 45, known: 2405, legacy: 508 }.
- Scope: the mode rule applies ONLY to the current planning rates (Now, Normal, Best, sigma, rolling windows). Everything that looks back before 20 Oct (YoY, growth, seasonality, trend12, per-SKU YoY, weekly rate series / elasticity / XYZ, push uplift, history weeks) treats every unknown day as an in-stock day (zero demand when nothing sold), no backlog / lost sales: `dayTypesHist` in the generator. Compared with r9: Orthotics YoY total 1.39 to 1.32 (rateLast 2,010 to 1,876, SKUs in both 42 to 45), Insoles -0.252 to -0.248, Pillows 0.227 to 0.230, growth.last30VsLY -0.162 to -0.129; Mobility total 3.81 to 5.69 (small base: rateLast 39.7 to 22.0).
- Normal rate changed by more than 5 % for about 2,000 of the 2,839 SKUs in both payloads versus r9 (1,742 down, 268 up); sum of all Normal rates r7 13,867, r9 14,814, r10 13,958 units/day.

### To-order total, r7 to r10 (units, Critical + Overdue + Order now)
| Step | Units | SKUs |
|---|---|---|
| r7 payload as shipped | 142,589 | 452 |
| r9 payload | 332,147 | 831 |
| r10 payload | 189,771 | 563 |

Split of r7 to r10 (+47,182 units), switching one input group at a time from r7's values to r10's on the r10 payload (order matters because the inputs interact; single-input results are listed too):
| Input group | Units after the step | Change |
|---|---|---|
| r7 inputs on the r10 shell (rates, open PO, stock all from r7) | 139,733 | -2,856 vs r7 (SKU set, lead times, prices; not an input group) |
| + rate rule (new Now / Normal / sigma) | 158,981 | **+19,248 rate change** |
| + open-PO rule (APPROVED only, ordered - received, one line per PO) | 274,995 | **+116,014 open-PO change** |
| + stock source (inventory_daily_page, 31 Dec) | 189,771 | **-85,224 stock change** |

Single input only (everything else r7): rate 158,981; open PO 259,213; stock 95,630. Open PO and stock interact strongly: a PO that is now fully received shows as less open PO and more stock at the same time (FR-OHP-BK-S1: open PO 19,751 and putaway 10,747 in r7; open PO 0 and stock 10,765 in r10). Taken together (open PO + stock) they change the total by +30,790 units. r9 to r10: -142,376 (the new rate rule -> back to about r7 levels, plus the page stock).

### FR-SGI-G-S1 (silicone gel insole, S grey)
| | r7 | r9 | r10 |
|---|---|---|---|
| Now / Normal / Forecast | 0.87 / 0.07 / 0.11 | 0.87 / 1.03 / 0.94 | 0.87 / 0.33 / 0.53 |
| Sigma | 0.8 | 302.95 | 1.04 |
| Stock | 9 | 8 | 5 |
| Order qty | 7 | 2,518 | 59 |
Mode known (70 known in-stock days). r10 Normal is 0.33 against r7 0.07 (r7 used the old stock-run table, so which days it counted as in stock differs; not traced further); the order is 59 instead of 2,518. It is still flagged by the quantity rule (59 > 5 x 7 and >= 20 units), listed in `summary.flags.list` (not in the top 25 below), with normal rates.

### Top 10 order-qty changes
r7 to r10 (largest absolute change; most are SKUs whose r7 order was 0 because r7 had a large open PO that is now received (open PO 0, stock up) or that the POs page no longer counts):
| SKU | r7 | r10 |
|---|---|---|
| FR-OHP-BK-S1 | 0 | 9,937 |
| FR-OHP-BK-L1 | 0 | 7,169 |
| FR-IMP-EHP1 | 0 | 6,252 |
| FR-OPC-M1 | 0 | 5,573 |
| FR-NSP-15 | 4,928 | 0 |
| FR-UCZP-R1 | 0 | 4,581 |
| FR-CHTC-BLU1 | 4,029 | 0 |
| FR-OHP-BG-S1 | 0 | 3,322 |
| FR-FAS-BL-M1 | 0 | 2,986 |
| FR-OHP-GN-S1 | 0 | 2,995 |

r9 to r10:
| SKU | r9 | r10 |
|---|---|---|
| FR-OHP-BK-L1 | 23,000 | 7,169 |
| FR-OHP-BK-S1 | 22,900 | 9,937 |
| FR-IMP-EHP1 | 12,000 | 6,252 |
| FR-OHP-GN-S1 | 9,900 | 2,995 |
| FR-OHP-BG-S1 | 8,400 | 3,322 |
| FR-OHP-BG-L1 | 6,300 | 423 |
| FR-OHP-GN-L1 | 5,900 | 0 |
| FR-NSP-15 | 4,580 | 0 |
| FR-CHTC-BLU1 | 4,102 | 0 |
| FR-OPCS-W1 | 2,785 | 188 |
(FR-OPC-M1 6,015 to 5,631 is the next one.) The heel protector SKUs stay large because they sell 100-200 units a day on a 120-day target (lead time 60 d) and their stock is mostly raw (PNQ raw 10,700 units, counted as stock by the page and by Inventory Health).

## r10 - order-qty sanity flags
Rule (flag, never change): order qty > 5x its r7 value (and >= 20 units), or max(Now, Forecast) > 3x Normal (Normal > 0). The payload carries them as `summary.flags` = { rule, ref: 'r7' | null, n, list: [{ sku, f: ['qty'|'rate'], q, q7, now, normal, fc, mode }] } (the order qty is the planner's own number; `q7` only exists when the generator is run with `--ref-orders <file>` { SKU: qty }; a nightly run without it flags rates only). This run: **249 SKUs flagged** (132 quantity, 118 rate, 1 both); 178 of them in known mode, 71 in legacy mode.
- 117 of the 132 quantity flags have r7 qty 0: r7 had open POs / stock that covered the demand (r7 also counted CREATED / AMENDED POs), so the 5x test against 0 flags any order of 20+ units. Their rates are normal (Now about equal to Normal). They are not rate problems; the cause is the PO and stock inputs listed above. Only 15 quantity flags have an r7 quantity above 0.
- The rate flags are mostly very slow SKUs (Normal 0.01-0.2 units/day, Now 0.1-0.4); 53 of the 118 have a rate of at least 0.5 units a day or an order.

**Quantity flags (132 SKUs; top 25 by quantity).**

| SKU | Product | r7 qty | r10 qty | Now / Normal / Forecast | Mode |
|---|---|---|---|---|---|
| FR-OHP-BK-S1 | Orthotics Heel Protector | 0 | 9,937 | 187.1 / 200.72 / 172.67 | known |
| FR-OHP-BK-L1 | Orthotics Heel Protector | 0 | 7,169 | 200.5 / 215.77 / 185.34 | known |
| FR-IMP-EHP1 | Orthopaedic Heating Belt | 0 | 6,252 | 102.23 / 97.23 / 93.17 | known |
| FR-OPC-M1 | Orthotics Posture Corrector | 0 | 5,573 | 563 / 505.51 / 475.75 | known |
| FR-UCZP-R1 | Ultimate Cozy Pillow | 0 | 4,581 | 219.5 / 282.79 / 248.72 | known |
| FR-OHP-BG-S1 | Orthotics Heel Protector | 0 | 3,322 | 104.83 / 120.26 / 100.22 | known |
| FR-OHP-GN-S1 | Orthotics Heel Protector | 0 | 2,995 | 130.33 / 140.21 / 120.45 | known |
| FR-FAS-BL-M1 | Foot Alignment Socks | 0 | 2,986 | 127.43 / 108.18 / 113.07 | known |
| FR-ASIR-M1 | Arch Support Insoles | 0 | 1,697 | 53.9 / 51.31 / 51.89 | known |
| FR-INS-M | Dual Gel Insoles | 0 | 1,568 | 129.1 / 123.49 / 124.57 | known |
| FR-FAS-MR-M1 | Foot Alignment Socks | 0 | 1,447 | 41.43 / 37.74 / 38 | known |
| FR-FAS-LG-M1 | Foot Alignment Socks | 0 | 1,211 | 35.53 / 29.77 / 31.34 | known |
| FR-TNP-WC-W1 | Travel Neck Pillow Without Case | 0 | 1,034 | 90.93 / 69.67 / 79.52 | known |
| FR-KW-BLK-XXL1 | Orthotics Knee Support Wrap | 0 | 850 | 26.9 / 24.67 / 22.96 | known |
| FR-TNP-WC-BG1 | Travel Neck Pillow Without Case | 0 | 758 | 60.93 / 43.56 / 51.74 | known |
| FR-FTS-NU1 | Five Toe Socks - Solid | 0 | 752 | 26.6 / 18.62 / 21.7 | known |
| FR-ASIR-L1 | Arch Support Insoles | 0 | 751 | 66.03 / 61.38 / 62.84 | known |
| FR-IMP-BGBM-6060-SG1 | Anti-Slip Bath Mat | 0 | 736 | 10.37 / 6.85 / 8.54 | known |
| FR-MP-BUN-BPNK1 | Maternity Pillow - Bundle | 0 | 729 | 19.2 / 19.49 / 19.16 | known |
| FR-FAS-BL-L1 | Foot Alignment Socks | 0 | 715 | 57.23 / 52.67 / 52.74 | known |
| FR-FAS-RB-M1 | Foot Alignment Socks | 0 | 635 | 24.13 / 21.97 / 22.13 | known |
| FR-FAS-LG-L1 | Foot Alignment Socks | 0 | 603 | 22.83 / 18.33 / 19.76 | known |
| FR-ASI-L | Arch Support Insoles | 0 | 560 | 34.4 / 30.85 / 32.18 | known |
| FR-KW-BLK-XL1 | Orthotics Knee Support Wrap | 0 | 523 | 37.3 / 37.9 / 33.48 | known |
| FR-IMP-BGBM-8040-WB1 | Anti-Slip Bath Mat | 0 | 506 | 5.2 / 3.62 / 4.39 | known |

**Rate flags (118 SKUs; 53 with rate >= 0.5 units/day or an order; first 25 by ratio).**

| SKU | Product | r7 qty | r10 qty | Now / Normal / Forecast | Mode |
|---|---|---|---|---|---|
| FR-GG-XL-B1 | Orthotics Comfort Gym Gloves | 0 | 6 | 0.23 / 0.01 / 0.02 | legacy |
| ASS-SAS100-TSC | Spare Parts | 16 | 3 | 0.23 / 0.01 / 0.02 | legacy |
| FR-ACS-M-MUY-8 | Active Casual Sneakers | 0 | 5 | 0.23 / 0.01 / 0.02 | legacy |
| FR-KS-NG-QL-4Y6Y | Kids Socks | 15 | 3 | 0.23 / 0.01 / 0.02 | legacy |
| FR-IMP-SAJC | Joystick Converter (Self-to-Attendant) AC-DNN01 | 2 | 5 | 0.13 / 0.01 / 0.02 | legacy |
| FR-ACS-M-MUY-7 | Active Casual Sneakers | 0 | 2 | 0.13 / 0.01 / 0.02 | legacy |
| FR-ACS-M-OWH-6 | Active Casual Sneakers | 39 | 5 | 0.37 / 0.03 / 0.04 | legacy |
| FR-CBS-WB | Ultimate Wedge Cushion | 44 | 15 | 0.83 / 0.07 / 0.11 | legacy |
| FR-ACS-W-OWH-7 | Active Casual Sneakers | 46 | 7 | 0.47 / 0.04 / 0.06 | legacy |
| FR-ACS-M-MUY-9 | Active Casual Sneakers | 17 | 5 | 0.33 / 0.03 / 0.04 | legacy |
| FR-ACS-M-CBK-7 | Active Casual Sneakers | 0 | 8 | 0.43 / 0.04 / 0.06 | legacy |
| FR-ACS-M-OLG-6 | Active Casual Sneakers | 0 | 8 | 0.43 / 0.04 / 0.06 | legacy |
| ASS-AG-AC | Spare Parts | 108 | 6 | 0.37 / 0.04 / 0.07 | legacy |
| FR-IMP-HDFW-W-B1 | Heavy Duty Foldable Wheelchair - Wide | 47 | 42 | 0.87 / 0.1 / 0.15 | legacy |
| FR-ACS-W-OLG-5 | Active Casual Sneakers | 49 | 5 | 0.33 / 0.04 / 0.06 | legacy |
| FR-CAP-BLU1 | Cradle Arm Pillow | 62 | 6 | 0.57 / 0.07 / 0.11 | legacy |
| FR-ACS-M-AQB-8 | Active Casual Sneakers | 48 | 19 | 1.1 / 0.18 / 0.25 | legacy |
| FR-ACS-M-OWH-7 | Active Casual Sneakers | 0 | 11 | 0.6 / 0.1 / 0.13 | legacy |
| FR-ACS-M-OWH-12 | Active Casual Sneakers | 54 | 13 | 0.73 / 0.13 / 0.17 | legacy |
| FR-ACS-W-OWH-4 | Active Casual Sneakers | 13 | 9 | 0.6 / 0.11 / 0.15 | legacy |
| FR-ACS-M-AQB-13 | Active Casual Sneakers | 45 | 14 | 0.7 / 0.13 / 0.17 | legacy |
| FR-ACS-W-AQB-6 | Active Casual Sneakers | 5 | 5 | 0.2 / 0.04 / 0.06 | legacy |
| FR-IMP-EESD-W-BWH1 | Ergoluxe Electric Standing Desk | 7 | 14 | 0.4 / 0.08 / 0.1 | legacy |
| FR-ACS-M-AQB-12 | Active Casual Sneakers | 43 | 12 | 0.53 / 0.11 / 0.15 | legacy |
| ASS-A2000-CW | Spare Parts | 174 | 21 | 0.9 / 0.19 / 0.32 | legacy |

Full list: `summary.flags.list` in the payload.

## r10 - current stock from the same page as the stock history
- `SQL_NOW` now reads `production.inventory_daily_page`: latest day in the table (31 Dec 2026 on this run), per master SKU and facility, rtd + raw + raw_blocked over rows with a facility. That is the rule of the stock history (`SQL_STOCK_PAGE`), so "stock now" and the in-stock history can no longer disagree. The old UC-table stock query is gone; `summary.stockAsOf` = end of that page day and the header line reads "Data as of <build time> · stock <date>" (`src/demand/ui/freshness.js`).
- Putaway is NOT in the page, so `putaway` still comes from `historical_inventory_till_date_UC` for the same day (new query `SQL_PUTAWAY`, putaway only, never stock). Open POs come from the POs query (the old `open_po` column of SQL_NOW was unused).
- One page day later than the history: the history runs to the as-of date (30 Dec: last COMPLETE sales day), stock now is the page's latest day (31 Dec). The two agree on every SKU for the same day (see the page query below).
- Mismatch SKUs resolved. r9 (UC stock vs the page's last history day 30 Dec): 563 SKUs with stock only in UC, 131 only in the page. r10 stock (page 31 Dec) vs the same 30 Dec page day: 33 and 9 (a one-day difference: stock arriving / going out between 30 and 31 Dec); on the same day the difference is 0 by construction.
- Population: 2,913 SKUs (r9 3,064): 225 SKUs that only had stock in UC left the plan, 74 only in the page joined. SKUs present in both: 2,839, of which 1,914 have a different stock number than in r9 (different source and a day later).
- 5-SKU check, payload stock (31 Dec) against the page query that Inventory Health > Historical inventory runs (read-only bq, 0.002 GB), same day; in-stock days from the history (`inStockDays90` of 70 known days):
| SKU | Payload stock 31 Dec | Page 31 Dec (rtd + raw + raw_blocked) | Page 30 Dec | In stock now | In-stock days of 70 known |
|---|---|---|---|---|---|
| FR-OHP-BK-S1 | 10,765 | 10,765 (24 + 10,700 + 41) | 10,784 | yes | 70 |
| FR-SGI-G-S1 | 5 | 5 | 5 | yes | 70 |
| FR-NSP-15 | 7,691 | 7,691 (1,285 + 5,625 + 781) | 7,762 | yes | 70 |
| FR-OPC-M1 | 11,187 | 11,187 (1,096 + 6,668 + 3,423) | 11,815 | yes | 70 |
| FR-IMP-EHP1 | 4,933 | 4,933 (408 + 4,520 + 5) | 4,929 | yes | 69 (1 known out-of-stock day) |
- Inventory Health's own current-stock file `public/inv-data.json` in this branch is the 28 Jul 2026 copy (the hourly job commits it on main only), so it cannot be compared today; the Historical inventory page shares this table and rule. Compare in the browser: Inventory > Health, filter each SKU, Total inventory should equal the Payload column (Health uses the hourly Supabase snapshot, which can be a few hours older than the page's day).
- Previous UC stock for the same SKUs on 31 Dec: FR-OHP-BK-S1 245 (page 10,765): the UC table does not show the 10,700 raw units the page has from 30 Dec (cause not traced); this is the largest example of the 563 / 131 difference.

## r10 - last 5 GRN rows, ErgoLuxe Executive Chair (to compare with Inventory > Inward)
Run read-only with the Inward page's own query (`GRN_SQL` from `api/_inward_core.js`: `production.unicommerce_grn_refined`, GRN date from 1 Apr 2025, no PKG codes, no myfrido-Vadgaon_Traceability, no invoice marked WRONG, Internal vendors dropped, quantity x the RAW PO pack size), dates 1 Apr 2025 to 31 Dec 2026, last 5 rows per SKU (0.04 GB, dry run first). GRN no = `GRNCode`. Qty is `SUM(QuantityReceived x pack)` for the SKU on that GRN. FR-EEC-BE1 (Beige) and FR-EEC-TB1 (Teal Black) have no GRN rows in the Inward data.

| SKU | GRN date | GRN no | Qty (x pack) | Vendor (Inward page name) | Facility |
|---|---|---|---|---|---|
| FR-EEC-A1 | 2026-05-30 | G0359 | 60 | Anji County Yuhang Furniture Co. Ltd | Frido_Sudhawadi |
| FR-EEC-A1 | 2026-05-21 | G0286 | 69 | Anji County Yuhang Furniture Co. Ltd | Frido_Sudhawadi |
| FR-EEC-A1 | 2026-02-04 | G7854 | 189 | Anji County Yuhang Furniture Co Ltd | myfrido-Vadgaon_ITEM |
| FR-EEC-A1 | 2026-01-22 | G7578 | 110 | Anji County Yuhang Furniture Co Ltd | myfrido-Vadgaon_ITEM |
| FR-EEC-A1 | 2025-12-12 | G6644 | 62 | Anji County Yuhang Furniture Co Ltd | myfrido-Vadgaon_ITEM |
| FR-EEC-B1 | 2026-05-30 | G0359 | 105 | Anji County Yuhang Furniture Co. Ltd | Frido_Sudhawadi |
| FR-EEC-B1 | 2026-05-21 | G0286 | 266 | Anji County Yuhang Furniture Co. Ltd | Frido_Sudhawadi |
| FR-EEC-B1 | 2026-02-04 | G7854 | 293 | Anji County Yuhang Furniture Co Ltd | myfrido-Vadgaon_ITEM |
| FR-EEC-B1 | 2026-01-22 | G7578 | 124 | Anji County Yuhang Furniture Co Ltd | myfrido-Vadgaon_ITEM |
| FR-EEC-B1 | 2025-12-12 | G6644 | 85 | Anji County Yuhang Furniture Co Ltd | myfrido-Vadgaon_ITEM |
| FR-EEC-T1 | 2026-12-23 | G0010 | 1 | Vadgaon_Mobility | Vadgaon_Mobility |
| FR-EEC-T1 | 2026-05-30 | G0359 | 310 | Anji County Yuhang Furniture Co. Ltd | Frido_Sudhawadi |
| FR-EEC-T1 | 2026-05-21 | G0286 | 332 | Anji County Yuhang Furniture Co. Ltd | Frido_Sudhawadi |
| FR-EEC-T1 | 2026-02-04 | G7854 | 465 | Anji County Yuhang Furniture Co Ltd | myfrido-Vadgaon_ITEM |
| FR-EEC-T1 | 2026-01-22 | G7578 | 98 | Anji County Yuhang Furniture Co Ltd | myfrido-Vadgaon_ITEM |

"Last GRN 23 Dec - 1 unit" on the product page is the latest date over all variants: FR-EEC-T1 (Tan), GRN G0010 at Vadgaon_Mobility, vendor "Vadgaon_Mobility" (not in vendor_mapping, so it shows as Unmapped on the Inward page, not Internal), 1 unit. The previous receipts are 30 May (G0359, 60 + 105 + 310 = 475 units across A1 / B1 / T1) and 21 May (G0286, 69 + 266 + 332 = 667). The generator sums every line of a SKU on the latest date, as the Inward page does per GRN.

## r11 - open POs: APPROVED + AMENDED counted, CREATED is a draft (31 Dec 2026)

**Rule.** Same query as Inventory > POs (api/_inward_core.js INCOMING_SQL, unchanged), run in the generator as a patched copy: one row per base PO code + SKU (copies of one order - per-facility entries, -RTD, -1..-99 - are one line, so a PO with both an AMENDED and an APPROVED copy is counted once). A line is open when it has an APPROVED or AMENDED copy with pending > 0 (status shown = latest live copy, AMENDED first on a same-day tie). pending = ordered - GRN received (net), > 0. A line whose only open copies are CREATED is a draft: not in `openPo`, its pending units go to `draftPo`. The Inventory > POs page itself still counts APPROVED only; the difference is deliberate (AMENDED = a live PO that was edited).

**Bug found and fixed on the way.** The `bq` CLI returns booleans as strings. `incomingPoLines` tested `if (r.ct)`, so the string `'false'` was truthy: every plain (non-carton) PO line was treated as an "unclear carton" and dropped. The r10 payload (generated with `--cli`) therefore had almost no open PO (sum 351k units, essentially the carton lines that happen to agree). Fixed (`r.ct === true || r.ct === 'true'`, test added). The real Node client returns real booleans, so a payload built with the client was never affected; any payload built with `--cli` before r11 was.

**To-order total** (Critical + Overdue + Order now, default controls, today 31 Dec 2026, same replay as r10):

| | units | SKUs |
|---|---|---|
| r7 | 142,589 | 452 |
| r10 (CLI payload, open PO understated by the bug) | 189,771 | 563 |
| r11 | **137,018** | 434 |

r10 to r11: -52,753 units. Almost all of it is the bug fix (APPROVED only, bug fixed: 137,873); counting AMENDED lines adds open PO and lowers the order by a further 855. Open PO units over all SKUs: r10 351,052; r11 2,027,285 (APPROVED + 286 AMENDED lines worth 43,037 units; suspect placeholder lines excluded as before). Draft (CREATED) units: 78 in 5 SKUs only (most CREATED rows are internal-transfer vendors, which the POs page excludes). 165 SKUs change order quantity r10 to r11; biggest: FR-IMP-EHP1 6,252 to 0, FR-OPC-M1 5,573 to 0, FR-UCZP-R1 4,581 to 0, FR-FAS-BL-M1 2,986 to 0, FR-UCNP-B1 1,732 to 0.

### r11 – POs behind the order jumps

SKUs whose order went up vs r7: the 8 you named plus the next ones from my comparison (order up vs r7 and r7 open PO at least 500 units above r11). r7 counted the PO table's own PendingQuantity (APPROVED + CREATED + AMENDED, last 180 days, NOT net of GRN, internal-transfer vendors included); r10/r11 use the POs page line (net of GRN, internal vendors out, carton units checked). Rows marked "no" are open in the raw PO table but are not an open line on the POs page. Counted lines are listed first (largest 12), then the largest uncounted ones.

**FR-OHP-BK-S1** - Frido Orthotics Heel Protector - Black - S: openPo now 172 (live lines 4), draft 0, stock 10765

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POOPS0308 | APPROVED | 3500 | 3400 | 100 | 2026-09-18 | 2026-09-25 | YES |
| AMIBT/2627/263 | APPROVED | 34 | 0 | 34 | 2026-06-17 | 2026-06-30 | YES |
| AMIBT/2627/261 | APPROVED | 30 | 0 | 30 | 2026-06-17 | 2026-06-30 | YES |
| DSKORPO0002 | APPROVED | 8 | 0 | 8 | 2026-06-24 | 2026-07-12 | YES |
| XH20260522 | APPROVED | 7900 |  | 7819 | 2026-07-14 | 2026-07-15 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0856 | APPROVED | 6700 |  | 6633 | 2026-07-29 | 2026-07-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0775 | APPROVED | 5200 |  | 5148 | 2026-07-22 | 2026-07-24 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260522-FY8 | APPROVED | 5000 |  | 4950 | 2026-06-29 | 2026-07-01 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429-FY1 | APPROVED | 2500 |  | 4469 | 2026-06-11 | 2026-06-25 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429FY11 | APPROVED | 3500 |  | 3465 | 2026-06-06 | 2026-06-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260330FY1B | APPROVED | 1600 |  | 1584 | 2026-05-27 | 2026-05-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260330FY1AXHLY20250912P1F | APPROVED | 1400 |  | 1386 | 2026-05-20 | 2026-05-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |

(+24 more lines: 1338 units pending)

**FR-OHP-BK-L1** - Frido Orthotics Heel Protector - Black - L: openPo now 94 (live lines 3), draft 0, stock 15040

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| AMIBT/2627/263 | APPROVED | 40 | 0 | 40 | 2026-06-17 | 2026-06-30 | YES |
| AMIBT/2627/261 | APPROVED | 38 | 0 | 38 | 2026-06-17 | 2026-06-30 | YES |
| DSKORPO0002 | APPROVED | 16 | 0 | 16 | 2026-06-24 | 2026-07-12 | YES |
| POAM2627-0856 | APPROVED | 7800 |  | 7722 | 2026-07-29 | 2026-07-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0775 | APPROVED | 7600 |  | 7524 | 2026-07-22 | 2026-07-24 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429-FY1 | APPROVED | 3500 |  | 7440 | 2026-06-11 | 2026-06-25 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260522-FY8 | APPROVED | 6100 |  | 6039 | 2026-06-29 | 2026-07-01 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260522 | APPROVED | 4200 |  | 4158 | 2026-07-14 | 2026-07-15 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| xh | APPROVED | 4200 |  | 4133 | 2026-06-22 | 2026-06-23 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429FY11 | APPROVED | 3500 |  | 3465 | 2026-06-06 | 2026-06-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260330FY1B | APPROVED | 2500 |  | 2475 | 2026-05-27 | 2026-05-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |

(+26 more lines: 2684 units pending)

**FR-IMP-EHP1** - Frido Electric Heating Pad: openPo now 15000 (live lines 1), draft 0, stock 4933

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POOPS4145 | APPROVED | 15000 | 0 | 15000 | 2026-12-17 | 2027-03-17 | YES |
| INHOUSE-PRODUCTION-JUNE2026 | APPROVED | 1000 |  | 1020 | 2026-06-02 | 2026-07-01 | no (internal transfer vendor Frido_Production_Unit) |
| vas_GGN_141026_po | APPROVED | 120 |  | 3 | 2026-10-14 | 2026-10-16 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POOPS4481 | APPROVED | 1 |  | 1 | 2026-12-29 | 2026-12-31 | no (internal transfer vendor VADGAON_INTERNAL) |

**FR-OPC-M1** - Frido Orthotics Posture Corrector M: openPo now 46321 (live lines 10), draft 0, stock 11187

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627/001676 | APPROVED | 42395 | 0 | 42395 | 2026-11-14 | 2027-01-15 | YES |
| POAM2627/001420 | APPROVED | 63545 | 59817 | 3728 | 2026-10-05 | 2026-11-30 | YES |
| AMIBT/2627/263 | APPROVED | 86 | 0 | 86 | 2026-06-17 | 2026-06-30 | YES |
| AMIBT/2627/261 | APPROVED | 56 | 0 | 56 | 2026-06-17 | 2026-06-30 | YES |
| PO0004 | APPROVED | 32 | 11 | 21 | 2026-06-11 | 2026-06-30 | YES |
| DSKORPO0002 | APPROVED | 16 | 0 | 16 | 2026-06-24 | 2026-07-12 | YES |
| PO0001 | APPROVED | 56 | 42 | 14 | 2026-06-10 | 2026-06-30 | YES |
| DSGOLPO0002 | APPROVED | 56 | 54 | 2 | 2026-06-24 | 2026-07-12 | YES |
| DSVADPO0002 | APPROVED | 34 | 32 | 2 | 2026-06-24 | 2026-07-12 | YES |
| DSCHAPO0005 | APPROVED | 32 | 31 | 1 | 2026-06-24 | 2026-07-12 | YES |
| POAM2526/000550 | APPROVED | 43000 |  | 12372 | 2025-09-09 | 2026-09-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| VAS_KOL_281226-1_PO | APPROVED | 1320 |  | 2554 | 2026-12-28 | 2027-01-03 | no (internal transfer vendor AAJ_KOL_INTERNAL) |
| POAM2627/000408 | APPROVED | 3120 |  | 2442 | 2026-05-15 | 2026-07-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/001102 | APPROVED | 2000 |  | 2025 | 2026-08-22 | 2026-10-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| OPC_OPPC_PO_1 | APPROVED | 2070 |  | 1950 | 2026-11-27 | 2026-12-31 | no (internal transfer vendor AAJ_KOL_INTERNAL) |
| VAS_BLR_021226-1_2_PO | APPROVED | 1100 |  | 1100 | 2026-12-02 | 2026-12-31 | no (internal transfer vendor BLR_INTERNAL) |
| POOPS1709 | APPROVED | 720 |  | 720 | 2026-10-14 | 2026-10-31 | no (internal transfer vendor VADGAON_INTERNAL) |
| 14th_aug_vas_To_RTD_1st | AMENDED | 500 |  | 500 | 2025-08-14 | 2025-08-28 | no (internal transfer vendor DELHI_INTERNAL) |

(+38 more lines: 1747 units pending)

**FR-UCZP-R1** - Frido Ultimate Cozy Pillow: openPo now 10160 (live lines 3), draft 0, stock 4881

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627/001589 | APPROVED | 12000 | 6980 | 5020 | 2026-10-26 | 2026-12-31 | YES |
| POOPS1520 | APPROVED | 10000 | 5360 | 4640 | 2026-10-10 | 2026-12-31 | YES |
| POAM2627/001975 | APPROVED | 500 | 0 | 500 | 2026-12-26 | 2027-03-31 | YES |
| POAM2526/000542 | APPROVED | 30000 |  | 6325 | 2025-09-09 | 2026-09-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/001772 | APPROVED | 3200 |  | 3200 | 2026-11-30 | 2027-01-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2526/000167 | APPROVED | 2500 |  | 2498 | 2025-05-13 | 2025-05-14 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/000601 | APPROVED | 2000 |  | 800 | 2026-09-11 | 2026-09-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POOPS2095 | APPROVED | 240 |  | 240 | 2026-10-22 | 2026-11-30 | no (internal transfer vendor VADGAON_INTERNAL) |
| POAM2627/001261 | APPROVED | 300 |  | 237 | 2026-09-23 | 2026-11-01 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| VAS_KOL_281226-1_PO | APPROVED | 120 |  | 228 | 2026-12-28 | 2027-01-03 | no (internal transfer vendor AAJ_KOL_INTERNAL) |
| PORTD28673 | APPROVED | 150 |  | 150 | 2026-03-31 | 2026-04-30 | no (internal transfer vendor VADGAON_INTERNAL) |

(+34 more lines: 810 units pending)

**FR-OHP-BG-S1** - Frido Orthotics Heel Protector - Beige - S: openPo now 200 (live lines 1), draft 0, stock 8684

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POOPS4455 | APPROVED | 5000 | 4800 | 200 | 2026-12-28 | 2026-12-29 | YES |
| POAM2627-0775 | APPROVED | 5900 |  | 5841 | 2026-07-22 | 2026-07-24 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260522-FY8 | APPROVED | 4200 |  | 4158 | 2026-06-29 | 2026-07-01 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0856 | APPROVED | 3900 |  | 3861 | 2026-07-29 | 2026-07-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429-FY1 | APPROVED | 1200 |  | 2879 | 2026-06-11 | 2026-06-25 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260522 | APPROVED | 2300 |  | 2277 | 2026-07-14 | 2026-07-15 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429FY11 | APPROVED | 1100 |  | 1089 | 2026-06-06 | 2026-06-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260330FY1B | APPROVED | 900 |  | 891 | 2026-05-27 | 2026-05-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260330FY1AXHLY20250912P1F | APPROVED | 600 |  | 594 | 2026-05-20 | 2026-05-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |

(+8 more lines: 412 units pending)

**FR-OHP-GN-S1** - Frido Orthotics Heel Protector - Green - S: openPo now 218 (live lines 4), draft 0, stock 11414

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POOPS1812 | APPROVED | 4200 | 4100 | 100 | 2026-10-15 | 2026-10-16 | YES |
| POOPS3251 | APPROVED | 8000 | 7900 | 100 | 2026-11-19 | 2026-11-20 | YES |
| AMIBT/2627/261 | APPROVED | 14 | 0 | 14 | 2026-06-17 | 2026-06-30 | YES |
| DSKORPO0002 | APPROVED | 4 | 0 | 4 | 2026-06-24 | 2026-07-12 | YES |
| XH20260522 | APPROVED | 3100 |  | 5147 | 2026-07-14 | 2026-07-15 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260522-FY8 | APPROVED | 4800 |  | 4752 | 2026-06-29 | 2026-07-01 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0856 | APPROVED | 4000 |  | 3960 | 2026-07-29 | 2026-07-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429-FY1 | APPROVED | 1800 |  | 3576 | 2026-06-11 | 2026-06-25 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0775 | APPROVED | 3500 |  | 3465 | 2026-07-22 | 2026-07-24 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429FY11 | APPROVED | 2400 |  | 2376 | 2026-06-06 | 2026-06-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260330FY1B | APPROVED | 1300 |  | 1287 | 2026-05-27 | 2026-05-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260330FY1AXHLY20250912P1F | APPROVED | 950 |  | 941 | 2026-05-20 | 2026-05-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |

(+19 more lines: 1351 units pending)

**FR-FAS-BL-M1** - Frido Foot Alignment Socks-Black-M: openPo now 7112 (live lines 2), draft 0, stock 1400

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627/001934 | APPROVED | 6692 | 0 | 6692 | 2026-12-22 | 2027-02-28 | YES |
| POAM2627/001114 | APPROVED | 7500 | 7080 | 420 | 2026-08-24 | 2026-11-15 | YES |
| POAM2627/001635 | APPROVED | 3887 |  | 3767 | 2026-11-02 | 2026-12-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/000770 | APPROVED | 300 |  | 313 | 2026-08-19 | 2026-10-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POOPS3112 | APPROVED | 500 |  | 300 | 2026-11-16 | 2026-11-30 | no (internal transfer vendor VADGAON_INTERNAL) |
| POOPS2960 | CREATED | 240 |  | 240 | 2026-11-12 | 2026-11-30 | no (draft) |
| POOPS4398 | APPROVED | 2 |  | 2 | 2026-12-26 | 2026-12-28 | no (internal transfer vendor VADGAON_INTERNAL) |

**FR-OKCS-GRY-L1** - Frido Orthotics Knee Cap Support Grey-L: openPo now 0 (live lines 0), draft 0, stock 45

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| VB20260529091 | APPROVED | 1000 |  | 990 | 2026-07-08 | 2026-07-09 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| VB2026040219AIR2 | APPROVED | 500 |  | 495 | 2026-06-20 | 2026-06-21 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| VB2026040219SEA | APPROVED | 400 |  | 392 | 2026-07-02 | 2026-07-03 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| flex_virtual | APPROVED | 400 |  | 100 | 2026-07-03 | 2026-07-07 | no (internal transfer vendor VADGAON_INTERNAL) |
| PORTD28436 | APPROVED | 8 |  | 8 | 2026-03-23 | 2026-03-31 | no (internal transfer vendor VADGAON_INTERNAL) |
| PO0008 | APPROVED | 5 |  | 5 | 2026-10-26 | 2026-10-27 | no (internal transfer vendor Store_Internal) |
| POOPS4481 | APPROVED | 2 |  | 2 | 2026-12-29 | 2026-12-31 | no (internal transfer vendor VADGAON_INTERNAL) |
| RTDMHN-2627N4243 | APPROVED | 2 |  | 2 | 2026-07-16 | 2026-07-31 | no (internal transfer vendor VADGAON_INTERNAL) |

(+2 more lines: 2 units pending)

**FR-SKSC-B1-M1** - Frido Sports Knee Cap - M: openPo now 0 (live lines 0), draft 0, stock 55

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627-0720 | AMENDED | 500 |  | 500 | 2026-07-16 | 2026-07-18 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0731 | APPROVED | 500 |  | 495 | 2026-07-17 | 2026-07-18 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0986 | APPROVED | 500 |  | 495 | 2026-08-12 | 2026-08-13 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| VAS_GGN_040926st | APPROVED | 10 |  | 10 | 2026-09-04 | 2026-09-11 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| RTDMHN-2627N2599 | APPROVED | 7 |  | 7 | 2026-06-19 | 2026-06-30 | no (internal transfer vendor VADGAON_INTERNAL) |
| POOPS3894 | APPROVED | 3 |  | 3 | 2026-12-08 | 2026-12-10 | no (internal transfer vendor VADGAON_INTERNAL) |
| PO0011 | APPROVED | 1 |  | 1 | 2026-10-26 | 2026-10-27 | no (internal transfer vendor Store_Internal) |
| POOPS4481 | APPROVED | 1 |  | 1 | 2026-12-29 | 2026-12-31 | no (internal transfer vendor VADGAON_INTERNAL) |

(+1 more lines: 1 units pending)

**FR-OKCS-BLU-L1** - Frido Orthotics Knee Cap Support Blue-L: openPo now 0 (live lines 0), draft 0, stock 102

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| VB20260529091 | APPROVED | 1000 |  | 990 | 2026-07-08 | 2026-07-09 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| VB2026040219AIR2 | APPROVED | 500 |  | 495 | 2026-06-20 | 2026-06-21 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| VB2026040219SEA | APPROVED | 500 |  | 450 | 2026-07-02 | 2026-07-03 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| flex_virtual | APPROVED | 500 |  | 300 | 2026-07-03 | 2026-07-07 | no (internal transfer vendor VADGAON_INTERNAL) |
| PORTD22519 | CREATED | 59 |  | 59 | 2025-06-23 | 2025-06-30 | no (draft) |
| RTDMHN-2627N4243 | APPROVED | 10 |  | 10 | 2026-07-16 | 2026-07-31 | no (internal transfer vendor VADGAON_INTERNAL) |
| POOPS0273 | CREATED | 6 |  | 6 | 2026-09-18 | 2026-09-30 | no (draft) |
| GGNPO0101 | AMENDED | 2 |  | 2 | 2026-01-09 | 2026-01-30 | no (internal transfer vendor DELHI_INTERNAL) |

(+2 more lines: 3 units pending)

**FR-SKSC-B1-L1** - Frido Sports Knee Cap - L: openPo now 0 (live lines 0), draft 0, stock 1079

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627-0720 | AMENDED | 500 |  | 500 | 2026-07-16 | 2026-07-18 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0731 | APPROVED | 500 |  | 495 | 2026-07-17 | 2026-07-18 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0986 | APPROVED | 500 |  | 495 | 2026-08-12 | 2026-08-13 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| RTDMHN-2627N2599 | APPROVED | 10 |  | 10 | 2026-06-19 | 2026-06-30 | no (internal transfer vendor VADGAON_INTERNAL) |
| PO0016 | APPROVED | 3 |  | 3 | 2026-09-19 | 2026-09-20 | no (internal transfer vendor Store_Internal) |
| POOPS3894 | APPROVED | 2 |  | 2 | 2026-12-08 | 2026-12-10 | no (internal transfer vendor VADGAON_INTERNAL) |
| POOPS4398 | APPROVED | 2 |  | 2 | 2026-12-26 | 2026-12-28 | no (internal transfer vendor VADGAON_INTERNAL) |
| POOPS4481 | APPROVED | 2 |  | 2 | 2026-12-29 | 2026-12-31 | no (internal transfer vendor VADGAON_INTERNAL) |

(+1 more lines: 1 units pending)

**FR-INS-M** - Insoles Men - Dual Gel: openPo now 1040 (live lines 1), draft 0, stock 2722

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627/001966 | APPROVED | 2160 | 1120 | 1040 | 2026-12-24 | 2027-01-31 | YES |
| POAM2526/000856 | APPROVED | 15000 |  | 11280 | 2025-10-08 | 2026-03-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2425/000065 | APPROVED | 3000 |  | 3000 | 2024-06-06 | 2024-06-07 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/0000526 | APPROVED | 5842 |  | 1680 | 2026-06-01 | 2026-07-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/001204 | APPROVED | 3320 |  | 1320 | 2026-09-15 | 2026-10-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/000695 | APPROVED | 8000 |  | 1000 | 2026-06-22 | 2026-10-11 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2526/000165 | APPROVED | 420 |  | 420 | 2025-05-13 | 2025-05-14 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POOPS2033 | APPROVED | 340 |  | 340 | 2026-10-21 | 2026-10-31 | no (internal transfer vendor VADGAON_INTERNAL) |
| PO0003 | APPROVED | 300 |  | 200 | 2026-09-04 | 2026-09-06 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |

(+21 more lines: 460 units pending)

**FR-OHP-BG-L1** - Frido Orthotics Heel Protector - Beige - L: openPo now 0 (live lines 0), draft 0, stock 9131

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| XH20260522-FY8 | APPROVED | 4500 |  | 4448 | 2026-06-29 | 2026-07-01 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260522 | APPROVED | 4100 |  | 4059 | 2026-07-14 | 2026-07-15 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0775 | APPROVED | 3300 |  | 3267 | 2026-07-22 | 2026-07-24 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0856 | APPROVED | 3100 |  | 3069 | 2026-07-29 | 2026-07-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429-FY1 | APPROVED | 1200 |  | 2978 | 2026-06-11 | 2026-06-25 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260429FY11 | APPROVED | 1000 |  | 990 | 2026-06-06 | 2026-06-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| XH20260330FY1B | APPROVED | 900 |  | 891 | 2026-05-27 | 2026-05-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| xh | APPROVED | 800 |  | 784 | 2026-06-22 | 2026-06-23 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |

(+14 more lines: 939 units pending)

**FR-SKSC-B1-XXXL1** - Frido Sports Knee Cap - XXXL: openPo now 0 (live lines 0), draft 0, stock 199

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627-0986 | APPROVED | 500 |  | 495 | 2026-08-12 | 2026-08-13 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0731 | APPROVED | 300 |  | 297 | 2026-07-17 | 2026-07-18 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| PO0011 | APPROVED | 1 |  | 1 | 2026-10-26 | 2026-10-27 | no (internal transfer vendor Store_Internal) |
| POOPS4481 | APPROVED | 1 |  | 1 | 2026-12-29 | 2026-12-31 | no (internal transfer vendor VADGAON_INTERNAL) |

**FR-SKSC-B1-XL1** - Frido Sports Knee Cap - XL: openPo now 0 (live lines 0), draft 0, stock 1010

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627-0720 | AMENDED | 500 |  | 500 | 2026-07-16 | 2026-07-18 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0731 | APPROVED | 500 |  | 495 | 2026-07-17 | 2026-07-18 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627-0986 | APPROVED | 500 |  | 495 | 2026-08-12 | 2026-08-13 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| PO0011 | APPROVED | 1 |  | 1 | 2026-10-26 | 2026-10-27 | no (internal transfer vendor Store_Internal) |

**FR-OKCS-BLK-L1** - Frido Orthotics Knee Cap Support Black-L: openPo now 0 (live lines 0), draft 0, stock 1373

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| VB20260529091 | APPROVED | 2000 |  | 1980 | 2026-07-08 | 2026-07-09 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| VB2026040219AIR2 | APPROVED | 500 |  | 495 | 2026-06-20 | 2026-06-21 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POOPS0273 | CREATED | 8 |  | 8 | 2026-09-18 | 2026-09-30 | no (draft) |
| RTDMHN-2627N4243 | APPROVED | 6 |  | 6 | 2026-07-16 | 2026-07-31 | no (internal transfer vendor VADGAON_INTERNAL) |
| SO03488-PO | APPROVED | 100 |  | 3 | 2026-05-30 | 2026-05-31 | no (internal transfer vendor CHN_INTERNAL) |
| PORTD28436 | APPROVED | 2 |  | 2 | 2026-03-23 | 2026-03-31 | no (internal transfer vendor VADGAON_INTERNAL) |
| 25-261185 | APPROVED | 2 |  | 1 | 2025-11-28 | 2025-11-30 | no (internal transfer vendor VADGAON_INTERNAL) |
| POOPS4481 | APPROVED | 1 |  | 1 | 2026-12-29 | 2026-12-31 | no (internal transfer vendor VADGAON_INTERNAL) |

(+2 more lines: 2 units pending)

**FR-OBKCS-PG-L1** - Frido Orthotics Bamboo Knee Cap�Support�- Pale Grey-L: openPo now 0 (live lines 0), draft 0, stock 26

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627/000822 | APPROVED | 1000 |  | 1240 | 2026-07-11 | 2026-11-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/001135 | APPROVED | 1800 |  | 1021 | 2026-08-26 | 2026-11-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| VAS_BLR_281126-1_2_PO | APPROVED | 225 |  | 225 | 2026-11-28 | 2026-12-31 | no (internal transfer vendor BLR_INTERNAL) |
| POOPS1747 | CREATED | 4 |  | 4 | 2026-10-14 | 2026-10-31 | no (draft) |
| PO0011 | APPROVED | 1 |  | 1 | 2026-10-26 | 2026-10-27 | no (internal transfer vendor Store_Internal) |
| POOPS4481 | APPROVED | 1 |  | 1 | 2026-12-29 | 2026-12-31 | no (internal transfer vendor VADGAON_INTERNAL) |
| POOPS4484 | APPROVED | 1 |  | 1 | 2026-12-29 | 2026-12-31 | no (internal transfer vendor VADGAON_INTERNAL) |

**FR-OBKCS-PG-XXL1** - Frido Orthotics Bamboo Knee Cap�Support�- Pale Grey-XXL: openPo now 0 (live lines 0), draft 0, stock 9

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627/001135 | APPROVED | 800 |  | 589 | 2026-08-26 | 2026-11-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/000822 | APPROVED | 500 |  | 508 | 2026-07-11 | 2026-11-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| vas_GGN_231026_po | APPROVED | 72 |  | 22 | 2026-10-23 | 2026-10-25 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POOPS1747 | CREATED | 2 |  | 2 | 2026-10-14 | 2026-10-31 | no (draft) |
| PO0011 | APPROVED | 1 |  | 1 | 2026-10-26 | 2026-10-27 | no (internal transfer vendor Store_Internal) |
| POAM2627/000747 | APPROVED | 200 |  | 1 | 2026-06-27 | 2026-07-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |

**FR-ASIR-S1** - Frido Arch Support Insoles Rigid- Small: openPo now 16 (live lines 1), draft 0, stock 238

| PO code | Status | Ordered | Received | Pending | Created | Expected | Counts now |
|---|---|---|---|---|---|---|---|
| POAM2627/001790 | APPROVED | 112 | 96 | 16 | 2026-12-02 | 2027-01-31 | YES |
| POAM2526/000771 | APPROVED | 9000 |  | 9000 | 2025-09-10 | 2026-09-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2526/000856 | APPROVED | 2000 |  | 1744 | 2025-10-08 | 2026-03-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2526/000547 | APPROVED | 2733 |  | 653 | 2025-09-09 | 2026-09-30 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2526/000218 | APPROVED | 600 |  | 600 | 2025-05-30 | 2026-03-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| POAM2627/000695 | APPROVED | 1448 |  | 557 | 2026-06-22 | 2026-10-11 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| 25-260696 | APPROVED | 221 |  | 221 | 2025-09-15 | 2025-09-30 | no (internal transfer vendor VADGAON_INTERNAL) |
| POAM2627/001204 | APPROVED | 128 |  | 128 | 2026-09-15 | 2026-10-31 | no (not an open line on Inventory > POs: GRN-received net, unclear carton unit, or SKU outside the master; the raw PO-table Pending is not net of GRN) |
| vasorder_SO01087 | AMENDED | 64 |  | 64 | 2025-05-26 | 2025-05-29 | no (internal transfer vendor DELHI_INTERNAL) |

(+9 more lines: 74 units pending)

Reading: FR-IMP-EHP1, FR-OPC-M1, FR-UCZP-R1 and FR-FAS-BL-M1 order 0 now, because their big import POs (POOPS4145 15,000; POAM2627/001676 42,395; POAM2627/001589 5,020 pending ...) are counted again. The OHP heel-protector SKUs (BK-S1, BK-L1, BG-S1, GN-S1) still order: their r7 open PO (12k-20k) was gross PO-table pending from import carton lines that the GRN has since received, so r7 overstated it; they have 9k-15k in stock but a high rate, so the plan still orders.

## r11 - last GRN = last vendor GRN

The Last GRN now excludes internal transfers: vendor_type Internal, or a vendor whose name equals an own facility (every Facility / Facility2 in api/data/facility_master.json, e.g. Vadgaon_Mobility, Frido_Sudhawadi). Same table and other filters as the Inward page (unicommerce_grn_refined, from 2025-04-01, no PKG, no Vadgaon_Traceability, no WRONG invoice, pack size). The Inward page keeps its own rule (Internal vendor type only), so it can still show a transfer from an own facility whose vendor name is unmapped: deliberate difference. 18 SKUs change last GRN (date or qty) vs r10.

ErgoLuxe Executive Chair, last vendor GRN rows per SKU (vendor Anji County Yuhang Furniture; `_RAW` rows count to the finished SKU):

| SKU | GRN date | GRN no | Qty | Facility | PO |
|---|---|---|---|---|---|
| FR-EEC-T1_RAW | 2026-05-30 | G0359 | 310 | Frido_Sudhawadi | 7732-7 |
| FR-EEC-T1_RAW | 2026-05-21 | G0286 | 332 | Frido_Sudhawadi | YH-7732-6 |
| FR-EEC-T1 | 2026-02-04 | G7854 | 465 | myfrido-Vadgaon_ITEM | YH-7732-4-1 |
| FR-EEC-T1 | 2026-01-22 | G7578 | 98 | myfrido-Vadgaon_ITEM | YH-7732-4-2 |
| FR-EEC-T1 | 2025-12-12 | G6644 | 108 | myfrido-Vadgaon_ITEM | YH-7732-3 |
| FR-EEC-B1_RAW | 2026-05-30 | G0359 | 105 | Frido_Sudhawadi | 7732-7 |
| FR-EEC-B1_RAW | 2026-05-21 | G0286 | 266 | Frido_Sudhawadi | YH-7732-6 |
| FR-EEC-B1 | 2026-02-04 | G7854 | 293 | myfrido-Vadgaon_ITEM | YH-7732-4-1 |
| FR-EEC-B1 | 2026-01-22 | G7578 | 124 | myfrido-Vadgaon_ITEM | YH-7732-4-2 |
| FR-EEC-A1_RAW | 2026-05-30 | G0359 | 60 | Frido_Sudhawadi | 7732-7 |
| FR-EEC-A1_RAW | 2026-05-21 | G0286 | 69 | Frido_Sudhawadi | YH-7732-6 |
| FR-EEC-A1 | 2026-02-04 | G7854 | 189 | myfrido-Vadgaon_ITEM | YH-7732-4-1 |
| FR-EEC-A1 | 2026-01-22 | G7578 | 110 | myfrido-Vadgaon_ITEM | YH-7732-4-2 |

(BE1 and TB1 have no vendor GRN.) The r10 "23 Dec, 1 unit" was GRN G0010 from vendor Vadgaon_Mobility (= the facility Vadgaon_Mobility; the vendor is not in vendor_mapping, so it passed the Internal test), PO MR00008. Now the product shows 30 May 2026, 475 units (T1 310 + B1 105 + A1 60).

## r11 - SKU universe (3,064 in r9, 2,913 in r10, 3,178 now)

The 225 SKUs in r9 but not in r10 (r10 planned a SKU only if it sold on a demand channel in the last 365 days or had stock on the daily page): 215 had stock only in the old Unicommerce table and never sold, 6 sold in the last 90 days only on non-demand channels (B2B / international), 4 had no sale for 90+ days and no stock on the page.

New rule (r11): a SKU is planned when it sold on ANY channel in the last 90 days, or sold on a demand channel in the last 365 days, or has stock on the page, or has an open PO (valid line, pending > 0), and it is a finished item (bundles / combos, coupon codes and codes outside the item master are not planned; summary.warnings says: 73 sold SKU codes not planned = 42 bundles, 31 not in the item master). A SKU with no row in the stock table gets stock 0 and `notInStockTable: true`.

Result: **3,178 SKUs** (r10 2,913, r9 3,064). Re-added vs r10: 265 = 14 sold <=90d + open PO (with stock row), 4 sold <=90d, no PO (with stock row), 7 sold <=90d, no PO, not in stock table, 1 sold <=90d + PO not in stock table, 2 sold >90d + PO, 142 never sold + open PO not in the stock table, 95 never sold + open PO with a stock row. `notInStockTable` = 256 SKUs (no row in the stock table for the latest day): 94 sold in the last 90 days, 149 have an open PO (4 are both), 17 only have older sales (within 365 days). vs r9 still out: 147 (143 stock only in the old UC table and never sold, 4 no sale for 90+ days), none of them sold in 90 days or has an open PO or page stock; 72 of the 215 never-sold r9 SKUs are back because of an open PO.

## r12 - BGBM reconciliation (Anti-Slip Bath Mat, 31 Dec 2026)
Product = the four SKUs FR-IMP-BGBM-6060-WB1 / 6060-SG1 / 8040-WB1 / 8040-SG1 (Frido Bear Grip Bath Mat). Data: sales = demand channels per day (D2C, Amazon, Flipkart, QC, Mkt, EBO), as-of 30 Dec 2026;
stock = `production.inventory_daily_page`, rtd + raw + raw_blocked summed over facility rows (one tiny read-only query, 37 MB). **The page only starts 20 Oct 2026, so every day before it is UNKNOWN stock** (29-30 Nov has no page data either).
Full 120-day daily table (units, stock, known in / out / unknown, sale-event flag) for the four SKUs: `docs/demand/bgbm_daily_120d.csv` (480 rows). I re-computed the page's Now / Normal from these inputs and they match the payload to the cent (trace below is therefore exact).

### How the page computed Now / Normal / Best (before r12)
- All four SKUs: rateMode **known** (known in-stock days 70 / 63 / 70 / 70, rule: >= 45). Known mode uses only known days: unknown days (before 20 Oct, 29-30 Nov) are left out, also those with a sale.
- A day is "in stock" when SKU stock on the page is **> 0, even 1 unit** (the Health rule). A zero-sale day with 1-9 units therefore counted as an in-stock day with ZERO demand.
- Now = mean of the last 30 eligible non-sale days = 16 Nov - 23 Dec (24-30 Dec are sale-event days and are excluded; 29-30 Nov is a gap). Normal = trimmed mean of the last 90 eligible non-sale days = every known non-sale day since 20 Oct (47 / 41 / 47 / 47 days).
- Best (old) = 80th percentile of rolling **15-day** windows (>= 10 eligible days) over known days only, so it could not see anything before 20 Oct.

### Facts per SKU (20 Oct - 30 Dec, known days)
| SKU | units sold | known in-stock days (stock > 0) | in-stock days with ZERO sales | of those, stock < 10 units | stock now / open PO |
|---|---|---|---|---|---|
| 6060-WB1 | 2,262 | 70 | 0 | 0 | 2,693 / 4,200 |
| 6060-SG1 | 520 | 63 | 17 | 12 | 284 / 1,667 |
| 8040-WB1 | 447 | 70 | 25 | 20 | 8 / 2,325 |
| 8040-SG1 | 109 | 70 | 38 | 0 | 54 / 5,300 |
Zero-sale days inside the page windows: Now window (30 days) 0 / 1 / 9 / 18; Normal window (90 days) 0 / 9 / 15 / 27 (6 of the 9 in 8040-WB1's Now window had 1-9 units in stock).
Stock pattern worth knowing: 8040-WB1 sat at 1 unit from 12 Nov to 11 Dec; 6060-SG1 at 4-7 units 27 Oct - 11 Nov; **8040-SG1 had 28-100 units from 20 Oct to 11 Dec and sold 0-5 a day (it sold 140-250 a day in early Sept)**: the page counts raw_blocked stock, so this looks like unsellable / blocked stock or a listing problem, not demand. Worth a check by the team.

### (a) page rates vs (b) Suraj's method vs (c) share
| SKU | page Now / Normal / Best / Forecast (before) | rule used | (b) Suraj best 30-day window, units / known in-stock days (incl. sale days) | (b') same, sale-event days excluded | (c) share of product sales on days the SKU was in stock |
|---|---|---|---|---|---|
| 6060-WB1 | 16.17 / 28.74 / 79.15 / 22.39 | known (70 d) | 51.0 (20 Oct - 18 Nov, 1,531 u / 30 d) | 19.7 (10 Nov - 9 Dec, 21 d) | 68.2 % |
| 6060-SG1 | 10.37 / 6.85 / 11.27 / 8.54 | known (63 d) | 12.7 (17 Nov - 16 Dec, 356 u / 28 d) | 11.8 (22 d) | 17.5 % |
| 8040-WB1 | 5.20 / 3.62 / 7.67 / 4.39 | known (70 d) | 10.7 (23 Oct - 21 Nov, 321 u / 30 d) | 5.13 (1-30 Dec, 23 d) | 14.0 % |
| 8040-SG1 | 1.13 / 0.92 / 2.67 / 1.03 | known (70 d) | 2.07 (23 Oct - 21 Nov, 62 u / 30 d) | 1.46 (22 d) | 3.4 % |
(c) shares do not add to 100 % because each SKU's denominator is a different set of days (the days it was in stock).

### Why the page rates differ from (b), per SKU
- **6060-WB1**: (b) 51 is the Diwali-sale window (20 Oct - 18 Nov includes the sale-event days) - the page leaves sale days out of Now / Normal / Best, so the comparable figure is (b') 19.7, which is exactly the page's best-30-day reference (w30 19.67). Normal 28.74 is the mean of the 47 non-sale days since 20 Oct, which still include the high late-Oct days (90-100 a day), so it is above Now (16.2). Old Best 79 came from the 15-day windows 16-30 Oct (window-edge, short windows).
- **6060-SG1**: Now 10.37 = last 30 eligible days (1 zero-sale day). Normal 6.85 is lower because the 90-day window starts 23 Oct when the SKU had 4-7 units and 9 zero-sale days (4 of them with < 10 units): those looked like in-stock zero-demand days. (b) 12.7 / (b') 11.8 only looks at the single best 30 days (17 Nov - 16 Dec), so it is naturally above Normal.
- **8040-WB1**: stock was 1 unit for weeks; 25 zero-sale "in-stock" days (20 of them with < 10 units) were counted as zero demand, so Normal 3.62 / Now 5.2 are diluted. (b) 10.7 is the 23 Oct - 21 Nov window while it had 150+ units.
- **8040-SG1**: the SKU is "in stock" on all 70 days but sells almost nothing (38 zero-sale days with 28-100 units): that is a sell-through problem, not a stock-out, so the page rate (Normal 0.92) matches its recent real sales and (b) 2.07 is only slightly higher.
- Old Best differs from (b) for every SKU because it used 15-day windows (not 30) over known days only; the r12 Best (below) uses 30-day windows over 12 months.

### What r12 changes for these four SKUs
All four keep their OWN rate (effective known in-stock days 70 / 51 / 50 / 70 >= 45), so the product split is not used here; the change is the tiny-stock rule (a stocked zero-sale day with fewer units than one typical sale day of the SKU = likely out of stock, never zero demand) and the new Best / Peak.
| SKU | Now / Normal / Forecast before | after | Best / Peak (before -> after) | effective in-stock days | order qty (default, replay 31 Dec) |
|---|---|---|---|---|---|
| 6060-WB1 | 16.17 / 28.74 / 22.39 | 16.17 / 28.74 / 22.39 | 79.15 -> 35.22 / peak 50.9 (20 Aug - 18 Sep) | 70 | 0 -> 0 |
| 6060-SG1 | 10.37 / 6.85 / 8.54 | 10.37 / 7.84 / 8.97 | 11.27 -> 33.62 / peak 48.4 (13 Aug - 11 Sep) | 51 (12 tiny days dropped) | 0 -> 0 |
| 8040-WB1 | 5.20 / 3.62 / 4.39 | 8.63 / 5.23 / 6.90 | 7.67 -> 37.24 / peak 86.2 (8 Aug - 6 Sep) | 50 (20 tiny days dropped) | 0 -> 0 |
| 8040-SG1 | 1.13 / 0.92 / 1.03 | unchanged | 2.67 -> 28.87 / peak 205.6 (11 Aug - 9 Sep) | 70 | 0 -> 0 |
Best / Peak sit far above (b) because the 12-month look-back now sees Aug-Sep 2026 (before the page starts, windows qualify when >= 80 % of days had sales: 8040-SG1 sold 140-250 a day then). All four orders stay 0 under the default Forecast rate (stock + open PO cover the lead time + cover); under the Best method 8040-WB1 would order 2,123 and 6060-SG1 2,079 (before 0 / 0).

### r12 - effect on the order totals (replay of the planner, default controls, today 2026-12-31)
Total to order = Critical + Overdue + Order now: **137,018 units / 434 SKUs (main payload) -> 136,490 / 449 SKUs** (Forecast rate, the default). Best-rate method (user picks Best): **300,421 -> 350,474 units** (608 -> 617 SKUs).
Rate modes now: 2,348 SKUs on their own rate, 830 SKUs on a share of the product rate (SKUs with < 45 effective known in-stock days). 516 SKUs changed Forecast, 228 changed default order qty. Sanity flags (same rule): 145 (was 187 in the main payload).
Top 20 SKUs by change in default order qty (before -> after; forecast rate; best rate; rate source):
| SKU | name | Forecast | Best | order qty | source |
|---|---|---|---|---|---|
| FR-HEP-BK1 | Hush Ear Plug - Black | 9.86 -> 5.19 | 18.8 -> 8.12 | 1,187 -> 626 | split |
| FR-HEP-GR1 | Hush Ear Plug - Grey | 9.03 -> 5.36 | 14.91 -> 7.11 | 1,086 -> 646 | split |
| FR-OTSP-AR1 | Orthotics Toe Separator Pro - Active | 11.56 -> 14.2 | 38.33 -> 18.91 | 140 -> 456 | own |
| FR-FTS-IL-LXL1 | Five Toe Socks - Indigo Lime - LXL | 2.12 -> 4.58 | 9.92 -> 8.44 | 253 -> 548 | own |
| FR-OTS-BLU | Orthotics Toe Separator - Blue | 9.83 -> 7.83 | 30.98 -> 7.17 | 1,169 -> 929 | split |
| FR-FTS-CA-LXL1 | Five Toe Socks - Carbon Ash - LXL | 3.89 -> 1.94 | 8 -> 7.22 | 467 -> 233 | split |
| FR-HEP-OR1 | Hush Ear Plug - Orange | 3.96 -> 2.24 | 6.85 -> 3.56 | 477 -> 270 | split |
| FR-OTSP-BH1 | Orthotics Toe Separator Pro - Blue H | 22.95 -> 21.32 | 43.64 -> 34.01 | 411 -> 216 | split |
| FR-HEP-PN1 | Hush Ear Plug - Pink | 2.82 -> 1.5 | 5.42 -> 2.23 | 338 -> 179 | split |
| FR-OKCS-BLK-XXL1 | Active Knee Cap Support Black XXL | 0.52 -> 1.83 | 0.97 -> 11.43 | 46 -> 203 | split |
| FR-SEM-P1 | Eye Mask - Pink | 2.03 -> 0.74 | 4.47 -> 2 | 233 -> 78 | split |
| FR-OHPP-TP-L1 | Orthopaedic Heel Pad Pro L - Transparent | 3.29 -> 2.15 | 5.2 -> 4.92 | 397 -> 260 | split |
| FR-OKCS-GRY-XXL1 | Active Knee Cap Support Grey XXL | 0.67 -> 1.73 | 1.36 -> 5.8 | 76 -> 202 | split |
| FR-HEP-BL1 | Hush Ear Plug - Blue | 2.95 -> 1.99 | 4.49 -> 2.52 | 322 -> 207 | split |
| FR-OKCS-PNK-M1 | Orthotics Knee Cap Support - Pink | 9.67 -> 10.39 | 13.53 -> 11.54 | 1,130 -> 1,216 | own |
| FR-OKCS-BLU-XXL1 | Active Knee Cap Support Blue XXL | 0.91 -> 1.61 | 1.24 -> 11.63 | 105 -> 189 | split |
| FR-CCS-06-NB1 | Cloud Comfort Slippers - Navy Blue - 6 | 1.61 -> 4.06 | 11.91 -> 10.76 | 66 -> 146 | own |
| FR-EEC-BE1 | ErgoLuxe Executive Chair Beige | 0.73 -> 1.38 | 1.62 -> 0 | 74 -> 152 | split |
| FR-AS-CG-L1 | Active Socks - Charcoal Grey - L1 | 1.4 -> 0.98 | 11.8 -> 0.07 | 110 -> 42 | split |
| MK-ULT-L-B1 | Ultimate Face Mask - L | 0 -> 1.72 | 0 -> 2.21 | 25 -> 93 | split |
Top changes under the Best method (order qty): FR-OHP-GN-L1 1,360 -> 10,312; FR-OHP-BK-L1 14,650 -> 39,128; FR-OHP-BK-S1 18,669 -> 30,004; FR-OHP-BG-L1 4,209 -> 9,903; FR-INS-M 696 -> 5,224; MK-ULT-L-B 254 -> 3,533; FR-CHTC-BLU1 0 -> 3,182; FR-OTS-BLU 3,707 -> 850; FR-IMP-BGBM-6060-WB1 2,601 -> 0.
Identity check: for the 33 multi-SKU products where every SKU is on the split, the sum of the SKU Normal / Best rates equals the product rate (0 products off). With a mix of own and split SKUs the product total = own rates + the split SKUs' shares.
(The numbers above replay the planner of the committed plan.js; with the in-progress plan.js of the same branch the totals are 137,546 -> 137,018 and Best 301,126 -> 350,487.)
Scripts: `.parity/r12_a_recon*.mjs`, `.parity/r12_a_cmp.mjs`; cached query `stock_qty_r12` (0.037 GB).

## r13 – sellable stock for demand (31 Dec 2026)
**Rule.** For DEMAND a day is in stock only with SELLABLE stock: SUM(rtd + raw) over the SKU's facility rows > 0. `raw_blocked` is excluded: a day with only blocked stock is a KNOWN out-of-stock day. `production.inventory_daily_page` has exactly three stock columns (`rtd`, `raw`, `raw_blocked`); `raw_blocked` (RawBlockedInvt = blocked quantity, PKG / RTN / QC shelves, see `api/_inventory_shared.js` rollupInventory) is the only blocked / unsellable bucket, so it is the only one excluded. Applied to: the per-day in-stock status (`stock_page_r13`), the tiny-stock rule (units are now sellable units: `stock_qty_r13`), stock now and stock by warehouse (`stock_now_r13`, so cover / run-out / orders no longer count unsellable units), and the new payload fields `blockedStock` (raw_blocked on the stock-now day, summed over facility rows, 0 when none), `blockedOnlyDays90` (known days of the last 90 with sellable 0 and blocked > 0). New queries 0.032 + 0.001 + 0.037 GB (cached under the `_r13` names).
**Inventory Health is UNCHANGED** (rtd + raw + raw_blocked, `api/_inventoryHistory.js`): Health answers "how much stock do we hold", demand answers "could it sell". The two numbers therefore differ by design for SKUs with blocked stock: payload `stock` = Health's total minus blocked.
**Not in sellable stock:** `raw_blocked` only. Nothing else in the page is clearly blocked (no quarantine / damaged column).
### Effect, whole plan (3,176 SKUs, as-of 30 Dec, stock 31 Dec)
- SKUs with at least one blocked-only day in the last 90: **343**, **2,535 such days in total** (max 58 days for one SKU; 61 SKUs have 14+). Their known in-stock days drop by exactly those days (one-for-one; no other SKU changes). 1,027 SKUs hold blocked stock now (74,033 units); 21 SKUs have blocked stock and NO sellable stock.
- Rate modes: own 2,348 -> 2,321, split 830 -> 855 (SKUs that fall below 45 effective in-stock days), legacy 262 -> 276. Two SKUs (FR-ABSW-DSB-3, FR-ABSW-SFW-5: 16 units each, no sales, only blocked now) left the plan.
- Forecast changed on 223 SKUs, default order qty on 306. Sanity flags 145 -> 177 (more orders above 5x the r7 reference).
- Five-SKU check (r9 compared against Health's rule): payload stock now = Health total minus blocked. FR-OHP-BK-S1 stock 9,709 (44 blocked; in-stock days 70 -> 66, 4 blocked-only days); FR-SGI-G-S1 5 (0; 70); FR-NSP-15 6,875 (784 blocked; 70); FR-OPC-M1 8,662 (3,043 blocked; 70); FR-IMP-EHP1 4,908 (3 blocked; in-stock days 69 -> 63, 6 blocked-only days). **343 SKUs now differ from Health's in-stock days, all because of blocked-only days.** (The page's 31 Dec partition also moved since the r11 stock cache: 557 SKUs have a different Health-rule total than in the r12 payload, net -46 units; the table below separates that.)
### To-order total (Critical + Overdue + Order now, default controls, replay of plan.js, today 2026-12-31)
- r12 payload 137,018 units / 450 SKUs; same payload with today's page stock (Health rule, nothing else changed) 140,214 / 448; **r13 (sellable stock + new in-stock days) 151,443 units / 485 SKUs**. So about +3,196 comes from the page moving during 31 Dec and about +11,229 from excluding blocked stock and the new in-stock days; the rate changes alone are small (the 223 Forecast changes net about -800).
- Best-rate method: 350,487 / 618 -> 353,457 / 613 (page drift) -> **373,868 / 657**.
- Planned order units by status (r13, default): Critical 100,998, Overdue 17,597, Order now 32,848 (Order soon 1,121 and OK 2,082 are not part of the total).
### Top 20 order-qty changes, r12 stock (Health rule, today's page) -> r13 sellable stock
These are almost all stock-now effects: the rate did not change, the SKU holds blocked units that no longer count as cover (Cloud Comfort Arch Support Slippers hold 1,000+ blocked units each).
| SKU | name | stock (Health rule) -> sellable | blocked | blocked-only days (90) | Forecast | order qty | source |
|---|---|---|---|---|---|---|---|
| FR-CCASS-08-CG1 | Cloud Comfort Arch Support Slippers -  | 1128 -> 438 | 690 | 0 | 30.16 -> 30.16 | 0 -> 649 | own |
| FR-NSP-15 | Nasal Strip Pro - Pack of 15 | 7659 -> 6875 | 784 | 0 | 62.48 -> 62.48 | 0 -> 622 | own |
| FR-CCASS-07-NB1 | Cloud Comfort Arch Support Slippers -  | 1328 -> 770 | 558 | 0 | 57.93 -> 57.93 | 668 -> 1226 | own |
| FR-CCASS-09-CB1 | Cloud Comfort Arch Support Slippers -  | 4500 -> 3320 | 1180 | 0 | 100.51 -> 100.51 | 0 -> 467 | own |
| FR-FTS-NU1 | Five Toe Socks - Nude Beige | 1854 -> 1423 | 431 | 0 | 21.7 -> 21.7 | 646 -> 1077 | own |
| FR-CCASS-06-OG1 | Cloud Comfort Arch Support Slippers -  | 361 -> 10 | 351 | 0 | 27.86 -> 27.86 | 370 -> 721 | own |
| FR-FTS-NB1 | Five Toe Socks - Universal Size / Navy | 385 -> 117 | 268 | 2 | 24.99 -> 24.99 | 2606 -> 2914 | own |
| FR-OHP-BK-L1 | Orthotics Heel Protector - Black - L | 13770 -> 13722 | 48 | 15 | 185.34 -> 185.34 | 8345 -> 8653 | own |
| FR-ASPI-L1 | Arch Sports Insole - Large | 875 -> 604 | 271 | 0 | 94.68 -> 94.68 | 1267 -> 1538 | own |
| FR-CCASS-07-CG1 | Cloud Comfort Arch Support Slippers -  | 365 -> 106 | 259 | 0 | 32.11 -> 32.11 | 681 -> 940 | own |
| FR-CCASS-05-CG1 | Cloud Comfort Arch Support Slippers -  | 71 -> 0 | 71 | 8 | 24.38 -> 24.38 | 743 -> 1001 | own |
| FR-CCASS-06-NB1 | Cloud Comfort Arch Support Slippers -  | 282 -> 66 | 216 | 0 | 66.32 -> 66.32 | 2169 -> 2385 | own |
| FR-OKCS-CB-M1 | Orthotics Knee Cap Support - Core Blac | 400 -> 192 | 208 | 18 | 16.54 -> 16.54 | 1581 -> 1789 | own |
| FR-CCASS-05-NB1 | Cloud Comfort Arch Support Slippers -  | 90 -> 5 | 85 | 4 | 43.51 -> 43.51 | 1539 -> 1732 | own |
| FR-CCASS-09-NB1 | Cloud Comfort Arch Support Slippers -  | 1570 -> 1123 | 447 | 0 | 37.1 -> 37.1 | 0 -> 180 | own |
| FR-ACSL-CB-8 | Arch Comfort Slides-Core Black UK-8 | 251 -> 79 | 172 | 0 | 7.21 -> 7.21 | 24 -> 196 | own |
| FR-OPCS-W1 | Orthotics Posture Corrector Seat - Whi | 3672 -> 3520 | 152 | 0 | 32.16 -> 32.16 | 187 -> 339 | own |
| FR-CCASS-09-CG1 | Cloud Comfort Arch Support Slippers -  | 374 -> 228 | 146 | 0 | 22.49 -> 22.49 | 418 -> 564 | own |

### Top 20 Forecast-rate changes (r12 payload -> r13)
Rate changes come from SKUs whose in-stock days changed (blocked-only days) and, for split SKUs, from the product share. Order qty is r12 payload -> r13 (includes the stock effect above).
| SKU | name | blocked-only days (90) | Forecast | Best | order qty | source |
|---|---|---|---|---|---|---|
| FR-CBP-B1 | Cervical Butterfly Pillow-Blue | 7 | 3.1 -> 5.19 | 22.89 -> 22.89 | 0 -> 0 | own |
| FR-CBP-G1 | Cervical Butterfly Pillow-Grey | 17 | 2.91 -> 4.67 | 21.37 -> 17.92 | 0 -> 0 | split |
| FR-ACSL-NB-8 | Arch Comfort Slides-Navy Blue UK-8 | 0 | 5.09 -> 6.59 | 6.31 -> 7.33 | 0 -> 0 | own |
| FR-WACS-RG-7 | Women's Arch Comfort Sandals - Rose Gold | 3 | 9.68 -> 10.82 | 13.37 -> 13.37 | 0 -> 45 | own |
| FR-MDSCS-CB-8 | Men's�Dual�Strap�Comfort Sandal � Camel  | 0 | 4.71 -> 5.79 | 9.31 -> 9.31 | 0 -> 0 | own |
| FR-PACS-BR-8 | Puneri Arch Comfort Sandal-Brown-UK 8 | 7 | 2.73 -> 1.69 | 3.22 -> 3.41 | 0 -> 0 | split |
| FR-WACS-DS-7 | Women's Arch Comfort Sandals - Dark Silv | 0 | 6.04 -> 7.05 | 7.13 -> 8 | 0 -> 0 | own |
| FR-CCS-DS-39 | Women's Cloud Comfort Sandal- Dark Silve | 4 | 2.63 -> 1.64 | 7.85 -> 4.34 | 0 -> 0 | split |
| FR-CCS-05-CG1 | Cloud Comfort Slippers - Cloud Grey-5 | 1 | 0.69 -> 1.65 | 6.04 -> 6.04 | 0 -> 0 | own |
| FR-IMP-BGBM-8040-WB1 | Bear Grip Bath Mat – 800×400 mm – Warm B | 31 | 6.9 -> 5.96 | 37.24 -> 36.28 | 0 -> 0 | split |
| FR-CCS-06-NB1 | Cloud Comfort Slippers - Navy Blue-6 | 47 | 4.06 -> 3.12 | 10.76 -> 6.87 | 146 -> 116 | split |
| FR-BLCLV-BL-S1 | Balaclava Black-S | 1 | 1.67 -> 0.83 | 2.43 -> 0.95 | 0 -> 0 | split |
| FR-IMP-BR | Bed rail | 58 | 0.08 -> 0.88 | 0.13 -> 1.3 | 0 -> 0 | split |
| FR-ACS-AQB-8 | Active Casual sneakers - Aqua Blue UK-8 | 5 | 2.24 -> 3.04 | 4.05 -> 4.35 | 65 -> 115 | own |
| FR-MTSCS-WBR-6 | Men's Comfort Triple Strap Sandals - War | 25 | 0.4 -> 1.17 | 0.66 -> 1.44 | 11 -> 48 | split |
| FR-WACS-DS-8 | Women's Arch Comfort Sandals - Dark Silv | 0 | 4.6 -> 5.34 | 6.33 -> 6.35 | 0 -> 0 | own |
| FR-CCASS-06-SP1 | Cloud Comfort Arch Support Slippers - So | 18 | 11.39 -> 12.08 | 32.95 -> 32.95 | 0 -> 0 | own |
| FR-MTSCS-CBK-7 | Men's Comfort Triple Strap Sandals - Cla | 17 | 1.22 -> 1.85 | 1.29 -> 1.71 | 49 -> 80 | split |
| FR-FAS-BL-S1 | Foot Alignment Socks-Black-S | 4 | 11.64 -> 12.24 | 11.25 -> 11.97 | 0 -> 0 | own |
| FR-WCCS-TL-DS-6 | Women's Cloud Comfort Sandal- Toeless -  | 9 | 0.41 -> 1 | 4.01 -> 4.01 | 0 -> 0 | own |

### BGBM reconciliation (r13: sellable stock) - Anti-Slip Bath Mat, re-run 31 Dec 2026
Daily table (last 120 days: units, sellable stock, blocked stock, known in / out / "out(blocked only)" / unknown, sale-event flag): `docs/demand/bgbm_daily_120d.csv` (columns now `sellable_stock`, `blocked_stock`). Suraj's method (b) is recomputed with SELLABLE in-stock days (best 30-day window, units / known sellable in-stock days; (b') the same with sale-event days left out).
Now / Normal / Best / Peak / Forecast, before (r12 payload) -> after (r13):
| SKU | before Now / Normal / Best / Peak / Forecast | after Now / Normal / Best / Peak / Forecast | Suraj 30-day peak DRR (b) / (b') | sellable in-stock days of 70 / blocked-only days | stock now (sellable) | order qty (default Forecast, replay today 31 Dec) | rate source |
|---|---|---|---|---|---|---|---|
| 6060-WB1 | 16.17 / 28.74 / 35.22 / 50.9 / 22.39 | 16.17 / 28.74 / 35.22 / 50.9 / 22.39 | 51.03 (window incl. sale days) / 19.67 (no sale days) | 70 of 70 (70 on the Health rule) / 0 | 2680 + 6 blocked | 0 -> 0 (Watch -> Watch); Best method 0 | own |
| 6060-SG1 | 10.37 / 7.84 / 33.62 / 48.41 / 8.97 | 10.37 / 7.84 / 33.62 / 48.41 / 8.97 | 12.71 (window incl. sale days) / 11.82 (no sale days) | 63 of 70 (63 on the Health rule) / 0 | 231 + 52 blocked | 0 -> 0 (Critical -> Critical); Best method 2132 | own |
| 8040-WB1 | 8.63 / 5.23 / 37.24 / 86.23 / 6.9 | 6.06 / 5.9 / 36.28 / 86.23 / 5.96 | 5.33 (window incl. sale days) / n/a (no sale days) | 39 of 70 (70 on the Health rule) / 31 | 5 + 1 blocked | 0 -> 0 (Critical -> Critical); Best method 2023 | split |
| 8040-SG1 | 1.13 / 0.92 / 28.87 / 205.6 / 1.03 | 1.17 / 1.32 / 28.87 / 205.6 / 1.21 | 1.85 (window incl. sale days) / 1.45 (no sale days) | 65 of 70 (70 on the Health rule) / 5 | 30 + 24 blocked | 0 -> 0 (Critical -> Critical); Best method 0 | own |
How to read it:
- **8040-WB1** had stock on 70 of 70 days on the Health rule, but 31 of them were blocked-only (day count 70 -> 39 sellable; 35 effective after the tiny-stock rule): below 45 days, so its rate is now a SHARE of the product rate (split) instead of its own diluted rate: Now 8.63 -> 6.06, Normal 5.23 -> 5.9, Forecast 6.9 -> 5.96. Suraj's 30-day peak (b) is now 5.33 (1-30 Dec); with sale-event days left out no 30-day window has 21 sellable in-stock days.
- **8040-SG1** had 5 blocked-only days and 10 tiny-stock days (effective in-stock days 70 -> 55, own rate kept): Normal 0.92 -> 1.32, Forecast 1.03 -> 1.21. It held blocked stock on 48 of 70 days (24 units now), which explains why it looked "in stock" but sold almost nothing (the r12 note).
- **6060-SG1** and **6060-WB1** keep their rates (no blocked-only days); sellable stock now 231 (52 blocked) and 2,680 (6 blocked).
- All four orders stay 0 under the default Forecast rate (stock + open PO cover the lead time + cover); under the Best method 6060-SG1 would order 2,132 and 8040-WB1 2,023.
- Peak / Best are unchanged except 8040-WB1 Best 37.24 -> 36.28 (split share): the Aug - Sep windows have no known stock days and are judged by their sale days.
Scripts: `.parity/r13_a_recon3.mjs`, `.parity/r13_a_cmp.mjs`-style replay (`r12_a_cmp.mjs` on `.parity/r13_a_out`), `.parity/r13_a_decomp.mjs`.

## r15 - BGBM best sales window (Anti-Slip Bath Mat, 31 Dec 2026)
Method (Suraj): window rate = units in the window / in-stock days in the window, over every rolling 7 / 15 / 30-day window of the last 12 months; qualifies with >= 5 / 10 / 20 in-stock days; Best = the highest. In-stock day = known sellable stock (RTD + RAW, blocked excluded, tiny-stock rule kept), a known out-of-stock day that still sold, or ANY day before the stock data starts (20 Oct 2026; days before the SKU's first sale are not counted). Sales = demand channels (D2C, Amazon, Flipkart, QC, Mkt, EBO). Sale-event days are INCLUDED by default; the "excluded" columns drop them (days and units).

| SKU | Suraj 30-day | Page Best 30-day (sale days in) | window | in-stock days | 7-day | 15-day | 30-day sale days excluded (window, days) | 7 / 15-day excl. |
|---|---|---|---|---|---|---|---|---|
| 6060-WB1 | ~60.9 | **56.63** | 12 Oct - 10 Nov | 30 | 89.86 (11-17 Sep) | 78.73 (18 Oct - 1 Nov) | 63.10 (12 Oct - 10 Nov, 20 d) | 89.86 / 81.08 |
| 6060-SG1 | ~51.3 | **46.67** | 15 Aug - 13 Sep | 30 | 65.14 (5-11 Sep) | 52.80 (29 Aug - 12 Sep) | 48.41 (13 Aug - 11 Sep, 27 d) | 65.14 / 52.80 |
| 8040-WB1 | ~83.6 | **80.57** | 14 Aug - 12 Sep | 30 | 175.14 (19-25 Aug) | 115.27 (12-26 Aug) | 93.80 (28 Jul - 26 Aug, 20 d) | 175.14 / 148.10 |
| 8040-SG1 | ~187.3 | **180.77** | 13 Aug - 11 Sep | 30 | 342.14 (24-30 Aug) | 255.60 (23 Aug - 6 Sep) | 205.60 (11 Aug - 9 Sep, 25 d) | 342.14 / 255.60 |
Product (all four summed, any SKU in stock): 7-day 522.57 (21-27 Aug), 15-day 421.00 (20 Aug - 3 Sep), 30-day 345.77 (16 Aug - 14 Sep); excluding sale days 30-day 369.95 (8 Aug - 6 Sep, 22 d).

Why the page is 1-7 % below Suraj's figures: the windows are the same (Aug-Sep for three SKUs, 12 Oct - 10 Nov for 6060-WB1) and all 30 days count as in stock (before 20 Oct there is no stock data, so no day can be dropped). I re-ran the same windows on the raw sales table: adding the B2B and International channels (which the demand plan leaves out, as it plans domestic demand channels) gives 59.3 / 50.9 / 81.6 / 183.4 against Suraj's 60.9 / 51.3 / 83.6 / 187.3, so the channel scope explains most of the gap; the last 1-2 % (e.g. 6060-WB1 59.3 vs 60.9) is probably order-date / cancellation handling in the sheet (not reproducible from the demand table). Sale days are not a cause (they are included here); excluding them gives a higher figure only because sale days are removed from the denominator, not from a different window. Blocked stock and the tiny-stock rule do not change these four windows (they sit before 20 Oct or in the high-stock part of the period). 8040-SG1's Best (180.8) versus a current Now of 1.17 is exactly the case the Investigate chip catches (stock sits there but nothing sells), and it is why its Best-30 order is large (0 -> 16,363) when the plan is run on Best.
Scripts: `.parity/r15_g_bg.mjs`, `.parity/r15_g_sur.mjs` (channel check).

## Double-encoded item-master names (2 Jan 2027)

Found 2 Jan 2027 on the cached Demand planning payload (as of 2026-12-31): **459 SKUs** have an item-master name where UTF-8 text was read as Windows-1252.

| Kind | SKUs | What it means |
|---|---|---|
| dash | 12 | dash/quote character double-encoded (â€“): repaired exactly on screens and in CSVs |
| lost | 428 | the character was already lost (ï¿½): screens show a dash or nothing; the item master itself must be corrected |
| other | 19 | non-breaking space double-encoded (Â): repaired exactly |

The screens and every CSV already repair these with `fixText` (src/demand/format.js). From 2 Jan the generator (scripts/generate-demand-plan.mjs) applies the same `fixText`, so the next payload run carries the repaired name. The source problem is in the Frido item master (Item Master SKU name column): please re-save these names as UTF-8, especially the "lost" group, where the original character cannot be recovered.

| SKU | Product (screen name) | Source | Name in the payload | Repaired name | Kind |
|---|---|---|---|---|---|
| FR-IMP-BGBM-6060-SG1 | Anti-Slip Bath Mat | Import | Frido Bear Grip Bath Mat â€“ 600Ã—600 mm â€“ Slate Grey | Frido Bear Grip Bath Mat – 600×600 mm – Slate Grey | dash |
| FR-IMP-BGBM-6060-WB1 | Anti-Slip Bath Mat | Import | Frido Bear Grip Bath Mat â€“ 600Ã—600 mm â€“ Warm Beige | Frido Bear Grip Bath Mat – 600×600 mm – Warm Beige | dash |
| FR-IMP-BGBM-8040-SG1 | Anti-Slip Bath Mat | Import | Frido Bear Grip Bath Mat â€“ 800Ã—400 mm â€“ Slate Grey | Frido Bear Grip Bath Mat – 800×400 mm – Slate Grey | dash |
| FR-IMP-BGBM-8040-WB1 | Anti-Slip Bath Mat | Import | Frido Bear Grip Bath Mat â€“ 800Ã—400 mm â€“ Warm Beige | Frido Bear Grip Bath Mat – 800×400 mm – Warm Beige | dash |
| FR-KP-G1 | Knee Pillow | In-house | Frido Knee Pillow â€“ Grey | Frido Knee Pillow – Grey | dash |
| FR-KP-OW1 | Knee Pillow | In-house | Frido Knee Pillow â€“ Off White | Frido Knee Pillow – Off White | dash |
| FR-LEP-WG1 | Leg Elevation Pillow | In-house | Frido Leg elevation Pillow â€“ White and Grey | Frido Leg elevation Pillow – White and Grey | dash |
| FR-IMP-PEW | Prime Electric Wheelchair | Import | Frido Prime Electric Wheelchair â€“ Standard Battery | Frido Prime Electric Wheelchair – Standard Battery | dash |
| FR-SSC-B1 | Slim Seat Cushion | Domestic | Frido Slim Seat Cushion â€“ Black | Frido Slim Seat Cushion – Black | dash |
| FR-SSC-BG1 | Slim Seat Cushion | Domestic | Frido Slim Seat Cushion â€“ Beige | Frido Slim Seat Cushion – Beige | dash |
| FR-TNP-OG1 | Travel Neck Pillow | In-house | Frido Travel Neck Pillow â€“ Olive Green | Frido Travel Neck Pillow – Olive Green | dash |
| FR-ULMT-CC-72X36 | Ultimate Mattress Topper - Cooling Cover | In-house | Frido UltimateÂ MattressÂ Topper - Cooling Cover Single 72" x 36"â€‚ | Frido Ultimate Mattress Topper - Cooling Cover Single 72" x 36"â€‚ | dash |
| FR-ACS-CHW-10 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Suede White UK-10 | FridoActiveCasualsneakers- Suede White UK-10 | lost |
| FR-ACS-CHW-11 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Suede White UK-11 | FridoActiveCasualsneakers- Suede White UK-11 | lost |
| FR-ACS-CHW-12 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Suede White UK-12 | FridoActiveCasualsneakers- Suede White UK-12 | lost |
| FR-ACS-CHW-13 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Suede White UK-13 | FridoActiveCasualsneakers- Suede White UK-13 | lost |
| FR-ACS-CHW-6 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Suede White UK-6 | FridoActiveCasualsneakers- Suede White UK-6 | lost |
| FR-ACS-CHW-7 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Suede White UK-7 | FridoActiveCasualsneakers- Suede White UK-7 | lost |
| FR-ACS-CHW-8 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Suede White UK-8 | FridoActiveCasualsneakers- Suede White UK-8 | lost |
| FR-ACS-CHW-9 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Suede White UK-9 | FridoActiveCasualsneakers- Suede White UK-9 | lost |
| FR-ACS-CTN-10 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Coffee Tan UK-10 | FridoActiveCasualsneakers- Coffee Tan UK-10 | lost |
| FR-ACS-CTN-11 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Coffee Tan UK-11 | FridoActiveCasualsneakers- Coffee Tan UK-11 | lost |
| FR-ACS-CTN-12 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Coffee Tan UK-12 | FridoActiveCasualsneakers- Coffee Tan UK-12 | lost |
| FR-ACS-CTN-13 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Coffee Tan UK-13 | FridoActiveCasualsneakers- Coffee Tan UK-13 | lost |
| FR-ACS-CTN-6 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Coffee Tan UK-6 | FridoActiveCasualsneakers- Coffee Tan UK-6 | lost |
| FR-ACS-CTN-7 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Coffee Tan UK-7 | FridoActiveCasualsneakers- Coffee Tan UK-7 | lost |
| FR-ACS-CTN-8 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Coffee Tan UK-8 | FridoActiveCasualsneakers- Coffee Tan UK-8 | lost |
| FR-ACS-CTN-9 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Coffee Tan UK-9 | FridoActiveCasualsneakers- Coffee Tan UK-9 | lost |
| FR-ACS-SLGY-10 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Slate Grey UK-10 | FridoActiveCasualsneakers- Slate Grey UK-10 | lost |
| FR-ACS-SLGY-11 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Slate Grey UK-11 | FridoActiveCasualsneakers- Slate Grey UK-11 | lost |
| FR-ACS-SLGY-12 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Slate Grey UK-12 | FridoActiveCasualsneakers- Slate Grey UK-12 | lost |
| FR-ACS-SLGY-13 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Slate Grey UK-13 | FridoActiveCasualsneakers- Slate Grey UK-13 | lost |
| FR-ACS-SLGY-6 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Slate Grey UK-6 | FridoActiveCasualsneakers- Slate Grey UK-6 | lost |
| FR-ACS-SLGY-7 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Slate Grey UK-7 | FridoActiveCasualsneakers- Slate Grey UK-7 | lost |
| FR-ACS-SLGY-8 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Slate Grey UK-8 | FridoActiveCasualsneakers- Slate Grey UK-8 | lost |
| FR-ACS-SLGY-9 | Active Casual Sneakers | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Slate Grey UK-9 | FridoActiveCasualsneakers- Slate Grey UK-9 | lost |
| FR-ACS-LBK-10 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Black UK-10 | FridoActiveCasualsneakers- Leather Black UK-10 | lost |
| FR-ACS-LBK-11 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Black UK-11 | FridoActiveCasualsneakers- Leather Black UK-11 | lost |
| FR-ACS-LBK-12 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Black UK-12 | FridoActiveCasualsneakers- Leather Black UK-12 | lost |
| FR-ACS-LBK-13 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Black UK-13 | FridoActiveCasualsneakers- Leather Black UK-13 | lost |
| FR-ACS-LBK-6 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Black UK-6 | FridoActiveCasualsneakers- Leather Black UK-6 | lost |
| FR-ACS-LBK-7 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Black UK-7 | FridoActiveCasualsneakers- Leather Black UK-7 | lost |
| FR-ACS-LBK-8 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Black UK-8 | FridoActiveCasualsneakers- Leather Black UK-8 | lost |
| FR-ACS-LBK-9 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Black UK-9 | FridoActiveCasualsneakers- Leather Black UK-9 | lost |
| FR-ACS-LBR-10 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Brown UK-10 | FridoActiveCasualsneakers- Leather Brown UK-10 | lost |
| FR-ACS-LBR-11 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Brown UK-11 | FridoActiveCasualsneakers- Leather Brown UK-11 | lost |
| FR-ACS-LBR-12 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Brown UK-12 | FridoActiveCasualsneakers- Leather Brown UK-12 | lost |
| FR-ACS-LBR-13 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Brown UK-13 | FridoActiveCasualsneakers- Leather Brown UK-13 | lost |
| FR-ACS-LBR-6 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Brown UK-6 | FridoActiveCasualsneakers- Leather Brown UK-6 | lost |
| FR-ACS-LBR-7 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Brown UK-7 | FridoActiveCasualsneakers- Leather Brown UK-7 | lost |
| FR-ACS-LBR-8 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Brown UK-8 | FridoActiveCasualsneakers- Leather Brown UK-8 | lost |
| FR-ACS-LBR-9 | Active Casual Sneakers - Leather - Men's | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Leather Brown UK-9 | FridoActiveCasualsneakers- Leather Brown UK-9 | lost |
| FR-ACS-AQB-M-COM-6 | Active Casual Sneakers Combo | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Aqua Blue Pack Of-6-7x10 (1,2,2,1) | FridoActiveCasualsneakers- Aqua Blue Pack Of-6-7x10 (1,2,2,1) | lost |
| FR-ACS-BLK-M-COM-6 | Active Casual Sneakers Combo | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Charcoal Black Pack Of-6-7x10 (1,2,2,1) | FridoActiveCasualsneakers- Charcoal Black Pack Of-6-7x10 (1,2,2,1) | lost |
| FR-ACS-MUY-M-COM-6 | Active Casual Sneakers Combo | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Mustered yellow Pack Of-6-7x10 (1,2,2,1) | FridoActiveCasualsneakers- Mustered yellow Pack Of-6-7x10 (1,2,2,1) | lost |
| FR-ACS-OLG-M-COM-6 | Active Casual Sneakers Combo | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Olive green Pack Of-6-7x10 (1,2,2,1) | FridoActiveCasualsneakers- Olive green Pack Of-6-7x10 (1,2,2,1) | lost |
| FR-ACS-OWH-M-COM-6 | Active Casual Sneakers Combo | Domestic | Fridoï¿½Activeï¿½Casualï¿½sneakersï¿½- Off White Pack Of-6-7x10 (1,2,2,1) | FridoActiveCasualsneakers- Off White Pack Of-6-7x10 (1,2,2,1) | lost |
| FR-OKCS-CB-L1 | Active Knee Cap Support | Import | Frido Orthotics Knee Cap Support ï¿½ Core Black | Frido Orthotics Knee Cap Support – Core Black | lost |
| FR-OKCS-CB-XL1 | Active Knee Cap Support | Import | Frido Orthotics Knee Cap Support ï¿½ Core Black | Frido Orthotics Knee Cap Support – Core Black | lost |
| FR-OKCS-PNK-L1 | Active Knee Cap Support | Import | Frido Orthotics Knee Cap Support  ï¿½ Pink | Frido Orthotics Knee Cap Support  – Pink | lost |
| FR-AS-AL-CB-L1 | Active Socks | Domestic | Frido Active Socks - Ankle Lengthï¿½ - Core Black ï¿½ L | Frido Active Socks - Ankle Length - Core Black – L | lost |
| FR-AS-AL-CB-M1 | Active Socks | Domestic | Frido Active Socks - Ankle Lengthï¿½ - Core Black - M | Frido Active Socks - Ankle Length - Core Black - M | lost |
| FR-AS-AL-CB-S1 | Active Socks | Domestic | Frido Active Socks - Ankle Lengthï¿½ - Core Black - S | Frido Active Socks - Ankle Length - Core Black - S | lost |
| FR-AS-AL-CG-L1 | Active Socks | Domestic | Frido Active Socks - Ankle Lengthï¿½ - Charcoal Grey ï¿½ L | Frido Active Socks - Ankle Length - Charcoal Grey – L | lost |
| FR-AS-AL-CG-M1 | Active Socks | Domestic | Frido Active Socks - Ankle Lengthï¿½ - Charcoal Grey - M | Frido Active Socks - Ankle Length - Charcoal Grey - M | lost |
| FR-AS-AL-NG-L1 | Active Socks | Domestic | Frido Active Socks - Ankle Length - Neon Green ï¿½ L | Frido Active Socks - Ankle Length - Neon Green – L | lost |
| FR-AWMC-BP1 | Adjustable Wedge Max Cushion | In-house | Frido Adjustable Wedge Max Cushionï¿½- Blush Pilnk | Frido Adjustable Wedge Max Cushion- Blush Pilnk | lost |
| FR-AWMC-CB1 | Adjustable Wedge Max Cushion | In-house | Frido Adjustable Wedge Max Cushionï¿½- Coffee Brown | Frido Adjustable Wedge Max Cushion- Coffee Brown | lost |
| FR-AWMC-GR1 | Adjustable Wedge Max Cushion | In-house | Frido Adjustable Wedge Max Cushionï¿½- Slate Grey | Frido Adjustable Wedge Max Cushion- Slate Grey | lost |
| FR-AWMC-LC1 | Adjustable Wedge Max Cushion | In-house | Frido Adjustable Wedge Max Cushionï¿½- Light Caramel | Frido Adjustable Wedge Max Cushion- Light Caramel | lost |
| FR-AWMC-MY1 | Adjustable Wedge Max Cushion | In-house | Frido Adjustable Wedge Max Cushionï¿½- Mustard Yellow | Frido Adjustable Wedge Max Cushion- Mustard Yellow | lost |
| FR-AWMC-SG1 | Adjustable Wedge Max Cushion | In-house | Frido Adjustable Wedge Max Cushionï¿½- Sage Green | Frido Adjustable Wedge Max Cushion- Sage Green | lost |
| FR-AWMC-TB1 | Adjustable Wedge Max Cushion | In-house | Frido Adjustable Wedge Max Cushionï¿½- Teal Blue | Frido Adjustable Wedge Max Cushion- Teal Blue | lost |
| FR-ABSW-CPN-3 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Coral Pink-EU36 | Frido Aqua Barefoot Shoe Women's-Coral Pink-EU36 | lost |
| FR-ABSW-CPN-4 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Coral Pink-EU37 | Frido Aqua Barefoot Shoe Women's-Coral Pink-EU37 | lost |
| FR-ABSW-CPN-5 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Coral Pink-EU38 | Frido Aqua Barefoot Shoe Women's-Coral Pink-EU38 | lost |
| FR-ABSW-CPN-6 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Coral Pink-EU39 | Frido Aqua Barefoot Shoe Women's-Coral Pink-EU39 | lost |
| FR-ABSW-CPN-7 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Coral Pink-EU40 | Frido Aqua Barefoot Shoe Women's-Coral Pink-EU40 | lost |
| FR-ABSW-CPN-8 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Coral Pink-EU41 | Frido Aqua Barefoot Shoe Women's-Coral Pink-EU41 | lost |
| FR-ABSW-DSB-4 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Deep Sea Black-EU37 | Frido Aqua Barefoot Shoe Women's-Deep Sea Black-EU37 | lost |
| FR-ABSW-DSB-5 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Deep Sea Black-EU38 | Frido Aqua Barefoot Shoe Women's-Deep Sea Black-EU38 | lost |
| FR-ABSW-DSB-6 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Deep Sea Black-EU39 | Frido Aqua Barefoot Shoe Women's-Deep Sea Black-EU39 | lost |
| FR-ABSW-DSB-7 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Deep Sea Black-EU40 | Frido Aqua Barefoot Shoe Women's-Deep Sea Black-EU40 | lost |
| FR-ABSW-DSB-8 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Deep Sea Black-EU41 | Frido Aqua Barefoot Shoe Women's-Deep Sea Black-EU41 | lost |
| FR-ABSW-SFW-3 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Sea Foam White-EU36 | Frido Aqua Barefoot Shoe Women's-Sea Foam White-EU36 | lost |
| FR-ABSW-SFW-4 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Sea Foam White-EU37 | Frido Aqua Barefoot Shoe Women's-Sea Foam White-EU37 | lost |
| FR-ABSW-SFW-6 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Sea Foam White-EU39 | Frido Aqua Barefoot Shoe Women's-Sea Foam White-EU39 | lost |
| FR-ABSW-SFW-7 | Aqua Barefoot Shoe - Women's | Domestic | Frido Aqua Barefoot Shoe Womenï¿½s-Sea Foam White-EU40 | Frido Aqua Barefoot Shoe Women's-Sea Foam White-EU40 | lost |
| FR-TSB-CU1 | Arc Slide Transfer Board | Import | Frido Transfer Board - Curvedï¿½ | Frido Transfer Board - Curved | lost |
| FR-ACSL-W-LC-3 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Lilac UK-3 | Frido Arch Comfort Slides-Women's-Lilac UK-3 | lost |
| FR-ACSL-W-LC-4 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Lilac UK-4 | Frido Arch Comfort Slides-Women's-Lilac UK-4 | lost |
| FR-ACSL-W-LC-5 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Lilac UK-5 | Frido Arch Comfort Slides-Women's-Lilac UK-5 | lost |
| FR-ACSL-W-LC-6 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Lilac UK-6 | Frido Arch Comfort Slides-Women's-Lilac UK-6 | lost |
| FR-ACSL-W-LC-7 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Lilac UK-7 | Frido Arch Comfort Slides-Women's-Lilac UK-7 | lost |
| FR-ACSL-W-LC-8 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Lilac UK-8 | Frido Arch Comfort Slides-Women's-Lilac UK-8 | lost |
| FR-ACSL-W-PP-3 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Peach Pink UK-3 | Frido Arch Comfort Slides-Women's-Peach Pink UK-3 | lost |
| FR-ACSL-W-PP-4 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Peach Pink UK-4 | Frido Arch Comfort Slides-Women's-Peach Pink UK-4 | lost |
| FR-ACSL-W-PP-5 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Peach Pink UK-5 | Frido Arch Comfort Slides-Women's-Peach Pink UK-5 | lost |
| FR-ACSL-W-PP-6 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Peach Pink UK-6 | Frido Arch Comfort Slides-Women's-Peach Pink UK-6 | lost |
| FR-ACSL-W-PP-7 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Peach Pink UK-7 | Frido Arch Comfort Slides-Women's-Peach Pink UK-7 | lost |
| FR-ACSL-W-PP-8 | Arch Comfort Slides | Domestic | Frido Arch Comfort Slides-Womenï¿½s-Peach Pink UK-8 | Frido Arch Comfort Slides-Women's-Peach Pink UK-8 | lost |
| FR-BBS-0-6-TT1 | Baby Shoes | Domestic | Frido Baby Shoes -ï¿½ Toffee Tan - 0 - 6 Months | Frido Baby Shoes - Toffee Tan - 0 - 6 Months | lost |
| FR-BRFTS-M-ACW-10 | Barefoot Shoes - Men's | Domestic | Frido Barefoot Shoes - Men's - Activeï¿½White UK-10 | Frido Barefoot Shoes - Men's - ActiveWhite UK-10 | lost |
| FR-BRFTS-M-ACW-11 | Barefoot Shoes - Men's | Domestic | Frido Barefoot Shoes - Men's - Activeï¿½White UK-11 | Frido Barefoot Shoes - Men's - ActiveWhite UK-11 | lost |
| FR-BRFTS-M-ACW-12 | Barefoot Shoes - Men's | Domestic | Frido Barefoot Shoes - Men's - Activeï¿½White UK-12 | Frido Barefoot Shoes - Men's - ActiveWhite UK-12 | lost |
| FR-BRFTS-M-ACW-6 | Barefoot Shoes - Men's | Domestic | Frido Barefoot Shoes - Men's - Activeï¿½White UK-6 | Frido Barefoot Shoes - Men's - ActiveWhite UK-6 | lost |
| FR-BRFTS-M-ACW-7 | Barefoot Shoes - Men's | Domestic | Frido Barefoot Shoes - Men's - Activeï¿½White UK-7 | Frido Barefoot Shoes - Men's - ActiveWhite UK-7 | lost |
| FR-BRFTS-M-ACW-8 | Barefoot Shoes - Men's | Domestic | Frido Barefoot Shoes - Men's - Activeï¿½White UK-8 | Frido Barefoot Shoes - Men's - ActiveWhite UK-8 | lost |
| FR-BRFTS-M-ACW-9 | Barefoot Shoes - Men's | Domestic | Frido Barefoot Shoes - Men's - Activeï¿½White UK-9 | Frido Barefoot Shoes - Men's - ActiveWhite UK-9 | lost |
| FR-BRFTS-W-ACW-3 | Barefoot Shoes - Women's | Domestic | Frido Barefoot Shoes - Women's - Activeï¿½White UK-3 | Frido Barefoot Shoes - Women's - ActiveWhite UK-3 | lost |
| FR-BRFTS-W-ACW-4 | Barefoot Shoes - Women's | Domestic | Frido Barefoot Shoes - Women's - Activeï¿½White UK-4 | Frido Barefoot Shoes - Women's - ActiveWhite UK-4 | lost |
| FR-BRFTS-W-ACW-5 | Barefoot Shoes - Women's | Domestic | Frido Barefoot Shoes - Women's - Activeï¿½White UK-5 | Frido Barefoot Shoes - Women's - ActiveWhite UK-5 | lost |
| FR-BRFTS-W-ACW-6 | Barefoot Shoes - Women's | Domestic | Frido Barefoot Shoes - Women's - Activeï¿½White UK-6 | Frido Barefoot Shoes - Women's - ActiveWhite UK-6 | lost |
| FR-BRFTS-W-ACW-7 | Barefoot Shoes - Women's | Domestic | Frido Barefoot Shoes - Women's - Activeï¿½White UK-7 | Frido Barefoot Shoes - Women's - ActiveWhite UK-7 | lost |
| FR-BRFTS-W-ACW-8 | Barefoot Shoes - Women's | Domestic | Frido Barefoot Shoes - Women's - Activeï¿½White UK-8 | Frido Barefoot Shoes - Women's - ActiveWhite UK-8 | lost |
| FR-CHTC-BLU1 | Cold & Hot Therapy Cap | Import | Frido Cold & Hot Therapy Cap ï¿½ Blue | Frido Cold & Hot Therapy Cap – Blue | lost |
| FR-CHTC-PNK1 | Cold & Hot Therapy Cap | Import | Frido Cold & Hot Therapy Cap ï¿½ Pink | Frido Cold & Hot Therapy Cap – Pink | lost |
| FR-CHTC-PPL1 | Cold & Hot Therapy Cap | Import | Frido Cold & Hot Therapy Cap ï¿½ Purple | Frido Cold & Hot Therapy Cap – Purple | lost |
| FR-MFSLU-AF-BL-10 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Black UK 10 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Black UK 10 | lost |
| FR-MFSLU-AF-BL-11 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Black UK 11 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Black UK 11 | lost |
| FR-MFSLU-AF-BL-12 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Black UK 12 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Black UK 12 | lost |
| FR-MFSLU-AF-BL-13 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Black UK 13 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Black UK 13 | lost |
| FR-MFSLU-AF-BL-6 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Black UK 6 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Black UK 6 | lost |
| FR-MFSLU-AF-BL-7 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Black UK 7 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Black UK 7 | lost |
| FR-MFSLU-AF-BL-8 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Black UK 8 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Black UK 8 | lost |
| FR-MFSLU-AF-BL-9 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Black UK 9 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Black UK 9 | lost |
| FR-MFSLU-AF-BR-10 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Brown UK 10 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Brown UK 10 | lost |
| FR-MFSLU-AF-BR-11 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Brown UK 11 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Brown UK 11 | lost |
| FR-MFSLU-AF-BR-12 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Brown UK 12 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Brown UK 12 | lost |
| FR-MFSLU-AF-BR-13 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Brown UK 13 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Brown UK 13 | lost |
| FR-MFSLU-AF-BR-6 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Brown UK 6 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Brown UK 6 | lost |
| FR-MFSLU-AF-BR-7 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Brown UK 7 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Brown UK 7 | lost |
| FR-MFSLU-AF-BR-8 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Brown UK 8 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Brown UK 8 | lost |
| FR-MFSLU-AF-BR-9 | Comfort Formal Shoes with Arch | Domestic | Frido Menï¿½s Formal Shoes Lace ups(Arch Footbed) - Brown UK 9 | Frido Men's Formal Shoes Lace ups(Arch Footbed) - Brown UK 9 | lost |
| FR-IMP-EESD-W-ABL1 | Ergoluxe Electric Standing Desk | Import | Frido Ergoluxe Electric Standing Desk - Wideï¿½- All Black | Frido Ergoluxe Electric Standing Desk - Wide- All Black | lost |
| FR-IMP-EESD-W-AWH1 | Ergoluxe Electric Standing Desk | Import | Frido Ergoluxe Electric Standing Desk - Wideï¿½- All White | Frido Ergoluxe Electric Standing Desk - Wide- All White | lost |
| FR-IMP-EESD-W-BBL1 | Ergoluxe Electric Standing Desk | Import | Frido Ergoluxe Electric Standing Desk - Wideï¿½- Brown and Black | Frido Ergoluxe Electric Standing Desk - Wide- Brown and Black | lost |
| FR-IMP-EESD-W-BWH1 | Ergoluxe Electric Standing Desk | Import | Frido Ergoluxe Electric Standing Desk - Wideï¿½- Brown and White | Frido Ergoluxe Electric Standing Desk - Wide- Brown and White | lost |
| FR-EEC-A1 | ErgoLuxe Executive Chair | Import | Frido ErgoLuxe Executive Chair ï¿½ Auburn | Frido ErgoLuxe Executive Chair – Auburn | lost |
| FR-EEC-B1 | ErgoLuxe Executive Chair | Import | Frido ErgoLuxe Executive Chair ï¿½ Black | Frido ErgoLuxe Executive Chair – Black | lost |
| FR-EEC-T1 | ErgoLuxe Executive Chair | Import | Frido ErgoLuxe Executive Chair ï¿½ Tan | Frido ErgoLuxe Executive Chair – Tan | lost |
| FR-IMP-EMA-D-W-2-10 | Ergoluxe Monitor Arm - Dual | Import | Frido ErgoLuxe Monitor Arm - Dual -Whiteï¿½- 2-10kgï¿½ | Frido ErgoLuxe Monitor Arm - Dual -White- 2-10kg | lost |
| FR-IMP-MA-LM | Ergoluxe Monitor Arm - Laptop Mount Attachment | Import | Fridoï¿½Monitor Arm - Laptop Mount | FridoMonitor Arm - Laptop Mount | lost |
| FR-FRS-WH3 | Formal Socks Pack of 3 | Domestic | Frido Formalï¿½Socks White - Pack of 3 | Frido FormalSocks White - Pack of 3 | lost |
| FR-FRS-WH5 | Formal Socks Pack of 5 | Domestic | Frido Formalï¿½Socks White - Pack of 5 | Frido FormalSocks White - Pack of 5 | lost |
| FR-KLBS-ASB-24 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blu-7 | Frido Kid's Leather Barefoot Sneaker-Ash Blu-7 | lost |
| FR-KLBS-ASB-25 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-8 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-8 | lost |
| FR-KLBS-ASB-26 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-8.5 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-8.5 | lost |
| FR-KLBS-ASB-27 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-9 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-9 | lost |
| FR-KLBS-ASB-28 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-10 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-10 | lost |
| FR-KLBS-ASB-29 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-11 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-11 | lost |
| FR-KLBS-ASB-30 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-11.5 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-11.5 | lost |
| FR-KLBS-ASB-31 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-12 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-12 | lost |
| FR-KLBS-ASB-32 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-13 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-13 | lost |
| FR-KLBS-ASB-33 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-1 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-1 | lost |
| FR-KLBS-ASB-34 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Ash Blue-1.5 | Frido Kid's Leather Barefoot Sneaker-Ash Blue-1.5 | lost |
| FR-KLBS-MUY-24 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-7 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-7 | lost |
| FR-KLBS-MUY-25 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-8 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-8 | lost |
| FR-KLBS-MUY-26 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-8.5 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-8.5 | lost |
| FR-KLBS-MUY-27 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-9 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-9 | lost |
| FR-KLBS-MUY-28 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-10 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-10 | lost |
| FR-KLBS-MUY-29 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-11 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-11 | lost |
| FR-KLBS-MUY-30 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-11.5 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-11.5 | lost |
| FR-KLBS-MUY-31 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-12 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-12 | lost |
| FR-KLBS-MUY-32 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-13 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-13 | lost |
| FR-KLBS-MUY-33 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-1 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-1 | lost |
| FR-KLBS-MUY-34 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Mustard Yellow-1.5 | Frido Kid's Leather Barefoot Sneaker-Mustard Yellow-1.5 | lost |
| FR-KLBS-OLG-24 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-7 | Frido Kid's Leather Barefoot Sneaker-Olive Green-7 | lost |
| FR-KLBS-OLG-25 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-8 | Frido Kid's Leather Barefoot Sneaker-Olive Green-8 | lost |
| FR-KLBS-OLG-26 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-8.5 | Frido Kid's Leather Barefoot Sneaker-Olive Green-8.5 | lost |
| FR-KLBS-OLG-27 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-9 | Frido Kid's Leather Barefoot Sneaker-Olive Green-9 | lost |
| FR-KLBS-OLG-28 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-10 | Frido Kid's Leather Barefoot Sneaker-Olive Green-10 | lost |
| FR-KLBS-OLG-29 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-11 | Frido Kid's Leather Barefoot Sneaker-Olive Green-11 | lost |
| FR-KLBS-OLG-30 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-11.5 | Frido Kid's Leather Barefoot Sneaker-Olive Green-11.5 | lost |
| FR-KLBS-OLG-31 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-12 | Frido Kid's Leather Barefoot Sneaker-Olive Green-12 | lost |
| FR-KLBS-OLG-32 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-13 | Frido Kid's Leather Barefoot Sneaker-Olive Green-13 | lost |
| FR-KLBS-OLG-33 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-1 | Frido Kid's Leather Barefoot Sneaker-Olive Green-1 | lost |
| FR-KLBS-OLG-34 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Olive Green-1.5 | Frido Kid's Leather Barefoot Sneaker-Olive Green-1.5 | lost |
| FR-KLBS-PNK-24 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-7 | Frido Kid's Leather Barefoot Sneaker-Pink-7 | lost |
| FR-KLBS-PNK-25 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-8 | Frido Kid's Leather Barefoot Sneaker-Pink-8 | lost |
| FR-KLBS-PNK-26 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-8.5 | Frido Kid's Leather Barefoot Sneaker-Pink-8.5 | lost |
| FR-KLBS-PNK-27 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-9 | Frido Kid's Leather Barefoot Sneaker-Pink-9 | lost |
| FR-KLBS-PNK-28 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-10 | Frido Kid's Leather Barefoot Sneaker-Pink-10 | lost |
| FR-KLBS-PNK-29 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-11 | Frido Kid's Leather Barefoot Sneaker-Pink-11 | lost |
| FR-KLBS-PNK-30 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-11.5 | Frido Kid's Leather Barefoot Sneaker-Pink-11.5 | lost |
| FR-KLBS-PNK-31 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-12 | Frido Kid's Leather Barefoot Sneaker-Pink-12 | lost |
| FR-KLBS-PNK-32 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-13 | Frido Kid's Leather Barefoot Sneaker-Pink-13 | lost |
| FR-KLBS-PNK-33 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-1 | Frido Kid's Leather Barefoot Sneaker-Pink-1 | lost |
| FR-KLBS-PNK-34 | Kid's Leather Barefoot Sneaker | Domestic | Frido Kidï¿½s Leather Barefoot Sneaker-Pink-1.5 | Frido Kid's Leather Barefoot Sneaker-Pink-1.5 | lost |
| FR-LEP-BE1 | Leg Elevation Pillow | In-house | Frido Leg Elevation Pillow ï¿½ ï¿½Beige | Frido Leg Elevation Pillow – Beige | lost |
| FR-LEP-BL1 | Leg Elevation Pillow | In-house | Frido Leg Elevation Pillow ï¿½ ï¿½Black | Frido Leg Elevation Pillow – Black | lost |
| FR-LEP-BLU1 | Leg Elevation Pillow | In-house | Frido Leg Elevation Pillow ï¿½ ï¿½Blue | Frido Leg Elevation Pillow – Blue | lost |
| FR-LEP-BR1 | Leg Elevation Pillow | In-house | Frido Leg Elevation Pillow ï¿½ ï¿½Brown | Frido Leg Elevation Pillow – Brown | lost |
| FR-LEP-GRN1 | Leg Elevation Pillow | In-house | Frido Leg Elevationï¿½Pillow ï¿½ ï¿½Green | Frido Leg ElevationPillow – Green | lost |
| FR-LEP-GRY1 | Leg Elevation Pillow | In-house | Frido Leg Elevation Pillow ï¿½ ï¿½Grey | Frido Leg Elevation Pillow – Grey | lost |
| FR-LEP-P1 | Leg Elevation Pillow | In-house | Frido Leg Elevationï¿½Pillow ï¿½ ï¿½Pink | Frido Leg ElevationPillow – Pink | lost |
| FR-LEP-Y1 | Leg Elevation Pillow | In-house | Frido Leg Elevation Pillow ï¿½ ï¿½Yellow | Frido Leg Elevation Pillow – Yellow | lost |
| FR-MP-BUNPL-BB1 | Maternity Pillow Bundle Plus | Domestic | Frido Maternity Pillow Bundle Plusï¿½- Baby Blue | Frido Maternity Pillow Bundle Plus- Baby Blue | lost |
| FR-MP-BUNPL-BP1 | Maternity Pillow Bundle Plus | Domestic | Frido Maternity Pillow Bundle Plusï¿½- Baby Pink | Frido Maternity Pillow Bundle Plus- Baby Pink | lost |
| FR-MP-PL-BB1 | Maternity Pillow Plus | Domestic | Frido Maternity Pillow Plusï¿½- Baby Blue | Frido Maternity Pillow Plus- Baby Blue | lost |
| FR-MP-PL-BP1 | Maternity Pillow Plus | Domestic | Frido Maternity Pillow Plusï¿½- Baby Pink | Frido Maternity Pillow Plus- Baby Pink | lost |
| FR-MP-BE-36X78 | Mattress Protector | In-house | Frido Mattress ProtectorBeigeï¿½- 36 x 78 | Frido Mattress ProtectorBeige- 36 x 78 | lost |
| FR-MP-BE-60X78 | Mattress Protector | In-house | Frido Mattress ProtectorBeigeï¿½- 60 x 78 | Frido Mattress ProtectorBeige- 60 x 78 | lost |
| FR-MP-GY-36X78 | Mattress Protector | In-house | Frido Mattress ProtectorGreyï¿½- 36 x 78 | Frido Mattress ProtectorGrey- 36 x 78 | lost |
| FR-MP-GY-60X78 | Mattress Protector | In-house | Frido Mattress ProtectorGreyï¿½- 60 x 78 | Frido Mattress ProtectorGrey- 60 x 78 | lost |
| FR-MP-GY-72X78 | Mattress Protector | In-house | Frido Mattress ProtectorGreyï¿½- 72 x 78 | Frido Mattress ProtectorGrey- 72 x 78 | lost |
| FR-MP-M-36X78 | Mattress Protector | In-house | Frido Mattress ProtectorMaroonï¿½- 36 x 78 | Frido Mattress ProtectorMaroon- 36 x 78 | lost |
| FR-MP-M-60X78 | Mattress Protector | In-house | Frido Mattress ProtectorMaroonï¿½- 60 x 78 | Frido Mattress ProtectorMaroon- 60 x 78 | lost |
| FR-MP-M-72X78 | Mattress Protector | In-house | Frido Mattress ProtectorMaroonï¿½- 72 x 78 | Frido Mattress ProtectorMaroon- 72 x 78 | lost |
| FR-MP-NB-36X78 | Mattress Protector | In-house | Frido Mattress ProtectorNavy Blueï¿½- 36 x 78 | Frido Mattress ProtectorNavy Blue- 36 x 78 | lost |
| FR-MP-NB-60X78 | Mattress Protector | In-house | Frido Mattress ProtectorNavy Blueï¿½- 60 x 78 | Frido Mattress ProtectorNavy Blue- 60 x 78 | lost |
| FR-CCS-M-SG-40 | Men's Cloud Comfort Sandal | Domestic | Fridoï¿½Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Menï¿½-ï¿½Slate Greyï¿½UK-6ï¿½ | FridoCloudComfortSandal-Men-Slate GreyUK-6 | lost |
| FR-CCS-M-SG-41 | Men's Cloud Comfort Sandal | Domestic | Fridoï¿½Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Menï¿½- Slate Greyï¿½UK-7 | FridoCloudComfortSandal-Men- Slate GreyUK-7 | lost |
| FR-CCS-M-SG-42 | Men's Cloud Comfort Sandal | Domestic | Fridoï¿½Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Menï¿½- Slate Greyï¿½UK-8 | FridoCloudComfortSandal-Men- Slate GreyUK-8 | lost |
| FR-CCS-M-SG-43 | Men's Cloud Comfort Sandal | Domestic | Fridoï¿½Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Menï¿½- Slate Greyï¿½UK-9 | FridoCloudComfortSandal-Men- Slate GreyUK-9 | lost |
| FR-CCS-M-SG-44 | Men's Cloud Comfort Sandal | Domestic | Fridoï¿½Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Menï¿½- Slate Greyï¿½UK-10 | FridoCloudComfortSandal-Men- Slate GreyUK-10 | lost |
| FR-CCS-M-SG-45 | Men's Cloud Comfort Sandal | Domestic | Fridoï¿½Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Menï¿½- Slate Greyï¿½UK-11 | FridoCloudComfortSandal-Men- Slate GreyUK-11 | lost |
| FR-CCS-M-SG-46 | Men's Cloud Comfort Sandal | Domestic | Fridoï¿½Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Menï¿½- Slate Greyï¿½UK-12ï¿½ | FridoCloudComfortSandal-Men- Slate GreyUK-12 | lost |
| FR-CCS-M-SG-COM-6 | Men's Cloud Comfort Sandal Combo | Domestic | Frido mens Cloud Comfort Sandal Slate Greyï¿½ Pack Of-6-7x10 (1,2,2,1) | Frido mens Cloud Comfort Sandal Slate Grey Pack Of-6-7x10 (1,2,2,1) | lost |
| FR-CCSWL-W-8 | Men's Cloud Comfort Shoes - Slip Ons | Domestic | Fridoï¿½ Cloud Comfort Shoes - Without lace - White - 8 | Frido Cloud Comfort Shoes - Without lace - White - 8 | lost |
| FR-MDSCS-AG-10 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Army GreyUK -10 | Frido Men'sDualStrapComfort Sandal – Army GreyUK -10 | lost |
| FR-MDSCS-AG-11 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Army GreyUK -11 | Frido Men'sDualStrapComfort Sandal – Army GreyUK -11 | lost |
| FR-MDSCS-AG-12 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Army GreyUK -12 | Frido Men'sDualStrapComfort Sandal – Army GreyUK -12 | lost |
| FR-MDSCS-AG-6 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Army GreyUK -6 | Frido Men'sDualStrapComfort Sandal – Army GreyUK -6 | lost |
| FR-MDSCS-AG-7 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Army GreyUK -7 | Frido Men'sDualStrapComfort Sandal – Army GreyUK -7 | lost |
| FR-MDSCS-AG-8 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Army GreyUK -8 | Frido Men'sDualStrapComfort Sandal – Army GreyUK -8 | lost |
| FR-MDSCS-AG-9 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Army GreyUK -9 | Frido Men'sDualStrapComfort Sandal – Army GreyUK -9 | lost |
| FR-MDSCS-CB-10 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Camel BrownUK -10 | Frido Men'sDualStrapComfort Sandal – Camel BrownUK -10 | lost |
| FR-MDSCS-CB-11 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Camel BrownUK -11 | Frido Men'sDualStrapComfort Sandal – Camel BrownUK -11 | lost |
| FR-MDSCS-CB-12 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Camel BrownUK -12 | Frido Men'sDualStrapComfort Sandal – Camel BrownUK -12 | lost |
| FR-MDSCS-CB-6 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Camel BrownUK -6 | Frido Men'sDualStrapComfort Sandal – Camel BrownUK -6 | lost |
| FR-MDSCS-CB-7 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Camel BrownUK -7 | Frido Men'sDualStrapComfort Sandal – Camel BrownUK -7 | lost |
| FR-MDSCS-CB-8 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Camel BrownUK -8 | Frido Men'sDualStrapComfort Sandal – Camel BrownUK -8 | lost |
| FR-MDSCS-CB-9 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Camel BrownUK -9 | Frido Men'sDualStrapComfort Sandal – Camel BrownUK -9 | lost |
| FR-MDSCS-CBK-10 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Classic Black UKï¿½ 10 | Frido Men's Dual Strap Comfort Sandal – Classic Black UK 10 | lost |
| FR-MDSCS-CBK-11 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Classic Black UKï¿½ 11 | Frido Men's Dual Strap Comfort Sandal – Classic Black UK 11 | lost |
| FR-MDSCS-CBK-12 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Classic Black UKï¿½ 12 | Frido Men's Dual Strap Comfort Sandal – Classic Black UK 12 | lost |
| FR-MDSCS-CBK-6 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Classic Black UKï¿½ 6 | Frido Men's Dual Strap Comfort Sandal – Classic Black UK 6 | lost |
| FR-MDSCS-CBK-7 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Classic Black UKï¿½ 7 | Frido Men's Dual Strap Comfort Sandal – Classic Black UK 7 | lost |
| FR-MDSCS-CBK-8 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Classic Black UKï¿½ 8 | Frido Men's Dual Strap Comfort Sandal – Classic Black UK 8 | lost |
| FR-MDSCS-CBK-9 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Classic Black UKï¿½ 9 | Frido Men's Dual Strap Comfort Sandal – Classic Black UK 9 | lost |
| FR-MDSCS-CGR-10 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Cloudy Grey UKï¿½ 10 | Frido Men's Dual Strap Comfort Sandal – Cloudy Grey UK 10 | lost |
| FR-MDSCS-CGR-11 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Cloudy Grey UKï¿½ 11 | Frido Men's Dual Strap Comfort Sandal – Cloudy Grey UK 11 | lost |
| FR-MDSCS-CGR-12 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Cloudy Grey UKï¿½ 12 | Frido Men's Dual Strap Comfort Sandal – Cloudy Grey UK 12 | lost |
| FR-MDSCS-CGR-6 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Cloudy Grey UKï¿½ 6 | Frido Men's Dual Strap Comfort Sandal – Cloudy Grey UK 6 | lost |
| FR-MDSCS-CGR-7 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Cloudy Grey UKï¿½ 7 | Frido Men's Dual Strap Comfort Sandal – Cloudy Grey UK 7 | lost |
| FR-MDSCS-CGR-8 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Cloudy Grey UKï¿½ | Frido Men's Dual Strap Comfort Sandal – Cloudy Grey UK | lost |
| FR-MDSCS-CGR-9 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Cloudy Grey UKï¿½ 9 | Frido Men's Dual Strap Comfort Sandal – Cloudy Grey UK 9 | lost |
| FR-MDSCS-DB-10 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Denim BlueUK -10 | Frido Men'sDualStrapComfort Sandal – Denim BlueUK -10 | lost |
| FR-MDSCS-DB-11 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Denim BlueUK -11 | Frido Men'sDualStrapComfort Sandal – Denim BlueUK -11 | lost |
| FR-MDSCS-DB-12 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Denim BlueUK -12 | Frido Men'sDualStrapComfort Sandal – Denim BlueUK -12 | lost |
| FR-MDSCS-DB-6 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Denim BlueUK - 6 | Frido Men'sDualStrapComfort Sandal – Denim BlueUK - 6 | lost |
| FR-MDSCS-DB-7 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Denim BlueUK -7 | Frido Men'sDualStrapComfort Sandal – Denim BlueUK -7 | lost |
| FR-MDSCS-DB-8 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Denim BlueUK -8 | Frido Men'sDualStrapComfort Sandal – Denim BlueUK -8 | lost |
| FR-MDSCS-DB-9 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men'sï¿½Dualï¿½Strapï¿½Comfort Sandal ï¿½ Denim BlueUK -9 | Frido Men'sDualStrapComfort Sandal – Denim BlueUK -9 | lost |
| FR-MDSCS-OLG-10 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Olive Green UKï¿½ 10 | Frido Men's Dual Strap Comfort Sandal – Olive Green UK 10 | lost |
| FR-MDSCS-OLG-11 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Olive Green UKï¿½ 11 | Frido Men's Dual Strap Comfort Sandal – Olive Green UK 11 | lost |
| FR-MDSCS-OLG-12 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Olive Green UKï¿½ 12 | Frido Men's Dual Strap Comfort Sandal – Olive Green UK 12 | lost |
| FR-MDSCS-OLG-6 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Olive Green UKï¿½ 6 | Frido Men's Dual Strap Comfort Sandal – Olive Green UK 6 | lost |
| FR-MDSCS-OLG-7 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Olive Green UKï¿½ 7 | Frido Men's Dual Strap Comfort Sandal – Olive Green UK 7 | lost |
| FR-MDSCS-OLG-8 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Olive Green UKï¿½ 8 | Frido Men's Dual Strap Comfort Sandal – Olive Green UK 8 | lost |
| FR-MDSCS-OLG-9 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Olive Green UKï¿½ 9 | Frido Men's Dual Strap Comfort Sandal – Olive Green UK 9 | lost |
| FR-MDSCS-WBR-10 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Warm Brown UKï¿½ 10 | Frido Men's Dual Strap Comfort Sandal – Warm Brown UK 10 | lost |
| FR-MDSCS-WBR-11 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Warm Brown UKï¿½ 11 | Frido Men's Dual Strap Comfort Sandal – Warm Brown UK 11 | lost |
| FR-MDSCS-WBR-12 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Warm Brown UKï¿½ 12 | Frido Men's Dual Strap Comfort Sandal – Warm Brown UK 12 | lost |
| FR-MDSCS-WBR-6 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Warm Brown UKï¿½ 6 | Frido Men's Dual Strap Comfort Sandal – Warm Brown UK 6 | lost |
| FR-MDSCS-WBR-7 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Warm Brown UKï¿½ 7 | Frido Men's Dual Strap Comfort Sandal – Warm Brown UK 7 | lost |
| FR-MDSCS-WBR-8 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Warm Brown UKï¿½ 8 | Frido Men's Dual Strap Comfort Sandal – Warm Brown UK 8 | lost |
| FR-MDSCS-WBR-9 | Men's Comfort Dual Strap Sandals | Domestic | Frido Men's Dual Strap Comfort Sandal ï¿½ Warm Brown UKï¿½ 9 | Frido Men's Dual Strap Comfort Sandal – Warm Brown UK 9 | lost |
| FR-MODSS-010-B1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Black-10UK | Frido Men?s orthotics Dual Strap Sandals - Black-10UK | lost |
| FR-MODSS-010-BR1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Brown-10UK | Frido Men?s orthotics Dual Strap Sandals - Brown-10UK | lost |
| FR-MODSS-011-B1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Black-11UK | Frido Men?s orthotics Dual Strap Sandals - Black-11UK | lost |
| FR-MODSS-011-BR1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Brown-11UK | Frido Men?s orthotics Dual Strap Sandals - Brown-11UK | lost |
| FR-MODSS-012-B1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Black-12UK | Frido Men?s orthotics Dual Strap Sandals - Black-12UK | lost |
| FR-MODSS-012-BR1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Brown-12UK | Frido Men?s orthotics Dual Strap Sandals - Brown-12UK | lost |
| FR-MODSS-05-BR1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Menï¿½s orthoticsÂ  Dual Strap Sandals - Brown-5UK | Frido Men's orthotics  Dual Strap Sandals - Brown-5UK | lost |
| FR-MODSS-06-B1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Black-6UK | Frido Men?s orthotics Dual Strap Sandals - Black-6UK | lost |
| FR-MODSS-06-BR1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Brown-6UK | Frido Men?s orthotics Dual Strap Sandals - Brown-6UK | lost |
| FR-MODSS-07-B1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Black-7UK | Frido Men?s orthotics Dual Strap Sandals - Black-7UK | lost |
| FR-MODSS-07-BR1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Brown-7UK | Frido Men?s orthotics Dual Strap Sandals - Brown-7UK | lost |
| FR-MODSS-08-B1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Black-8UK | Frido Men?s orthotics Dual Strap Sandals - Black-8UK | lost |
| FR-MODSS-08-BR1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Brown-8UK | Frido Men?s orthotics Dual Strap Sandals - Brown-8UK | lost |
| FR-MODSS-09-B1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Black-9UK | Frido Men?s orthotics Dual Strap Sandals - Black-9UK | lost |
| FR-MODSS-09-BR1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Brown-9UK | Frido Men?s orthotics Dual Strap Sandals - Brown-9UK | lost |
| FR-MODSS-10-B1 | Men's Orthotics Dual Strap Sandals | Domestic | Frido Men?s orthoticsï¿½ Dual Strap Sandals - Black-10UK | Frido Men?s orthotics Dual Strap Sandals - Black-10UK | lost |
| FR-MOTRS-010-B1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Men?s orthoticsï¿½ Toe Ring Sandals - Black-10UK | Frido Men?s orthotics Toe Ring Sandals - Black-10UK | lost |
| FR-MOTRS-010-BR1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Menï¿½s orthoticsÂ  Toe Ring Sandals - Brown-10UK | Frido Men's orthotics  Toe Ring Sandals - Brown-10UK | lost |
| FR-MOTRS-011-B1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Men?s orthoticsï¿½ Toe Ring Sandals - Black-11UK | Frido Men?s orthotics Toe Ring Sandals - Black-11UK | lost |
| FR-MOTRS-011-BR1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Menï¿½s orthoticsÂ  Toe Ring Sandals - Brown-11UK | Frido Men's orthotics  Toe Ring Sandals - Brown-11UK | lost |
| FR-MOTRS-012-B1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Menï¿½s orthoticsÂ  Toe Ring Sandals - Black-12UK | Frido Men's orthotics  Toe Ring Sandals - Black-12UK | lost |
| FR-MOTRS-012-BR1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Menï¿½s orthoticsÂ  Toe Ring Sandals - Brown-12UK | Frido Men's orthotics  Toe Ring Sandals - Brown-12UK | lost |
| FR-MOTRS-06-B1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Men?s orthoticsï¿½ Toe Ring Sandals - Black-6UK | Frido Men?s orthotics Toe Ring Sandals - Black-6UK | lost |
| FR-MOTRS-06-BR1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Menï¿½s orthoticsÂ  Toe Ring Sandals - Brown-6UK | Frido Men's orthotics  Toe Ring Sandals - Brown-6UK | lost |
| FR-MOTRS-07-B1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Men?s orthoticsï¿½ Toe Ring Sandals - Black-7UK | Frido Men?s orthotics Toe Ring Sandals - Black-7UK | lost |
| FR-MOTRS-07-BR1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Menï¿½s orthoticsÂ  Toe Ring Sandals - Brown-7UK | Frido Men's orthotics  Toe Ring Sandals - Brown-7UK | lost |
| FR-MOTRS-08-B1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Men?s orthoticsï¿½ Toe Ring Sandals - Black-8UK | Frido Men?s orthotics Toe Ring Sandals - Black-8UK | lost |
| FR-MOTRS-08-BR1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Menï¿½s orthoticsÂ  Toe Ring Sandals - Brown-8UK | Frido Men's orthotics  Toe Ring Sandals - Brown-8UK | lost |
| FR-MOTRS-09-B1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Men?s orthoticsï¿½Toe Ring Sandals - Black-9UK | Frido Men?s orthoticsToe Ring Sandals - Black-9UK | lost |
| FR-MOTRS-09-BR1 | Men's Orthotics Toe Ring Sandals | Domestic | Frido Men?s orthoticsï¿½ Toe Ring Sandals - Brown-9UK | Frido Men?s orthotics Toe Ring Sandals - Brown-9UK | lost |
| FR-OBKCS-PG-L1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Pale Grey-L | Frido Orthotics Bamboo Knee CapSupport- Pale Grey-L | lost |
| FR-OBKCS-PG-M1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Pale Grey-M | Frido Orthotics Bamboo Knee CapSupport- Pale Grey-M | lost |
| FR-OBKCS-PG-S1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Pale Grey-S | Frido Orthotics Bamboo Knee CapSupport- Pale Grey-S | lost |
| FR-OBKCS-PG-XL1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Pale Grey-XL | Frido Orthotics Bamboo Knee CapSupport- Pale Grey-XL | lost |
| FR-OBKCS-PG-XXL1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Pale Grey-XXL | Frido Orthotics Bamboo Knee CapSupport- Pale Grey-XXL | lost |
| FR-OBKCS-WG-L1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Willow Greem-L | Frido Orthotics Bamboo Knee CapSupport- Willow Greem-L | lost |
| FR-OBKCS-WG-M1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Willow Greem-M | Frido Orthotics Bamboo Knee CapSupport- Willow Greem-M | lost |
| FR-OBKCS-WG-S1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Willow Greem-S | Frido Orthotics Bamboo Knee CapSupport- Willow Greem-S | lost |
| FR-OBKCS-WG-XL1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Willow Greem-XL | Frido Orthotics Bamboo Knee CapSupport- Willow Greem-XL | lost |
| FR-OBKCS-WG-XXL1 | Orthotics Bamboo Knee Cap | Domestic | Frido Orthotics Bamboo Knee Capï¿½Supportï¿½- Willow Greem-XXL | Frido Orthotics Bamboo Knee CapSupport- Willow Greem-XXL | lost |
| FR-GG-L-B1 | Orthotics Comfort Gym Gloves | Import | Frido Gymï¿½ Gloves - Lï¿½- Black | Frido Gym Gloves - L- Black | lost |
| FR-GG-L-G1 | Orthotics Comfort Gym Gloves | Import | Frido Gymï¿½ Gloves - Lï¿½- Grey | Frido Gym Gloves - L- Grey | lost |
| FR-GG-L-P1 | Orthotics Comfort Gym Gloves | Import | Frido Gymï¿½ Gloves - Lï¿½- Pink | Frido Gym Gloves - L- Pink | lost |
| FR-GG-M-B1 | Orthotics Comfort Gym Gloves | Import | Frido Gymï¿½ Gloves - M - Black | Frido Gym Gloves - M - Black | lost |
| FR-GG-M-G1 | Orthotics Comfort Gym Gloves | Import | Frido Gymï¿½ Gloves - M - Grey | Frido Gym Gloves - M - Grey | lost |
| FR-GG-M-P1 | Orthotics Comfort Gym Gloves | Import | Frido Gymï¿½ Gloves - M - Pink | Frido Gym Gloves - M - Pink | lost |
| FR-GG-XL-B1 | Orthotics Comfort Gym Gloves | Import | Frido Gymï¿½ Gloves - XLï¿½- Black | Frido Gym Gloves - XL- Black | lost |
| FR-GG-XL-G1 | Orthotics Comfort Gym Gloves | Import | Frido Gymï¿½ Gloves - XL - Grey | Frido Gym Gloves - XL - Grey | lost |
| FR-GG-XL-P1 | Orthotics Comfort Gym Gloves | Import | Frido Gymï¿½ Gloves - XL - Pink | Frido Gym Gloves - XL - Pink | lost |
| FR-KW-BLK-L1 | Orthotics Knee Support Wrap | Domestic | Frido Knee Wrap - Lï¿½- Black | Frido Knee Wrap - L- Black | lost |
| FR-KW-BLK-M1 | Orthotics Knee Support Wrap | Domestic | Frido Knee Wrap - Mï¿½- Black | Frido Knee Wrap - M- Black | lost |
| FR-KW-BLK-XL1 | Orthotics Knee Support Wrap | Domestic | Frido Knee Wrap - XLï¿½- Black | Frido Knee Wrap - XL- Black | lost |
| FR-KW-BLK-XXL1 | Orthotics Knee Support Wrap | Domestic | Frido Knee Wrap -ï¿½XXLï¿½- Black | Frido Knee Wrap -XXL- Black | lost |
| FR-KW-BLK-XXXL1 | Orthotics Knee Support Wrap | Domestic | Frido Knee Wrap - XXXLï¿½- Black | Frido Knee Wrap - XXXL- Black | lost |
| FR-KW-WHT-S1 | Orthotics Knee Support Wrap | Domestic | Frido Kneeï¿½Wrapï¿½- S - White | Frido KneeWrap- S - White | lost |
| FR-KW-WHT-XXXL1 | Orthotics Knee Support Wrap | Domestic | Frido Kneeï¿½Wrapï¿½- XXXL - White | Frido KneeWrap- XXXL - White | lost |
| FR-UCWSC-CR1 | Premium Car Wedge Seat Cushion | In-house | Frido Ultimate Car Wedge Seat Cushion -ï¿½Crimson Royale | Frido Ultimate Car Wedge Seat Cushion -Crimson Royale | lost |
| FR-SGI-TP-S1 | Silicone Gel Insole | Import | Frido Silicone Gel Insole ï¿½ S - Transparent | Frido Silicone Gel Insole – S - Transparent | lost |
| FR-FFS-FG-SB | Spare Parts | Domestic | FPA/FPS/SAS100 / Frido GOSafety Beltï¿½ | FPA/FPS/SAS100 / Frido GOSafety Belt | lost |
| FR-MS-AC | Spare Parts | Domestic | MAC/SAC Armrest Cushionï¿½ | MAC/SAC Armrest Cushion | lost |
| FR-TL-CW1 | Spare Parts | Domestic | Frido Transfer lift - Castor wheelï¿½ | Frido Transfer lift - Castor wheel | lost |
| SP-RBMT-COVER | Spare Parts | Domestic | Recliner Bed Mattress coverï¿½ | Recliner Bed Mattress cover | lost |
| FR-ULMT-72X36-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 72X36 ï¿½ without cover | Frido Ultimate Mattress Topper- 72X36 – without cover | lost |
| FR-ULMT-72X42-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 72X42 ï¿½ without cover | Frido Ultimate Mattress Topper- 72X42 – without cover | lost |
| FR-ULMT-72X48-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 72X48 ï¿½ without cover | Frido Ultimate Mattress Topper- 72X48 – without cover | lost |
| FR-ULMT-72X60-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 72X60 ï¿½ without cover | Frido Ultimate Mattress Topper- 72X60 – without cover | lost |
| FR-ULMT-72X66-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 72X66 ï¿½ without cover | Frido Ultimate Mattress Topper- 72X66 – without cover | lost |
| FR-ULMT-72X72-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 72X72 ï¿½ without cover | Frido Ultimate Mattress Topper- 72X72 – without cover | lost |
| FR-ULMT-75X36-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 75X36 ï¿½ without cover | Frido Ultimate Mattress Topper- 75X36 – without cover | lost |
| FR-ULMT-75X42-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 75X42 ï¿½ without cover | Frido Ultimate Mattress Topper- 75X42 – without cover | lost |
| FR-ULMT-75X48-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 75X48 ï¿½ without cover | Frido Ultimate Mattress Topper- 75X48 – without cover | lost |
| FR-ULMT-75X60-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 75X60 ï¿½ without cover | Frido Ultimate Mattress Topper- 75X60 – without cover | lost |
| FR-ULMT-75X66-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 75X66 ï¿½ without cover | Frido Ultimate Mattress Topper- 75X66 – without cover | lost |
| FR-ULMT-75X72-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 75X72 ï¿½ without cover | Frido Ultimate Mattress Topper- 75X72 – without cover | lost |
| FR-ULMT-78X36-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 78X36 ï¿½ without cover | Frido Ultimate Mattress Topper- 78X36 – without cover | lost |
| FR-ULMT-78X42-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 78X42 ï¿½ without cover | Frido Ultimate Mattress Topper- 78X42 – without cover | lost |
| FR-ULMT-78X48-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 78X48 ï¿½ without cover | Frido Ultimate Mattress Topper- 78X48 – without cover | lost |
| FR-ULMT-78X60-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 78X60 ï¿½ without cover | Frido Ultimate Mattress Topper- 78X60 – without cover | lost |
| FR-ULMT-78X66-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 78X66 ï¿½ without cover | Frido Ultimate Mattress Topper- 78X66 – without cover | lost |
| FR-ULMT-78X72-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 78X72 ï¿½ without cover | Frido Ultimate Mattress Topper- 78X72 – without cover | lost |
| FR-ULMT-84X36-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 84X36 ï¿½ without cover | Frido Ultimate Mattress Topper- 84X36 – without cover | lost |
| FR-ULMT-84X42-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 84X42 ï¿½ without cover | Frido Ultimate Mattress Topper- 84X42 – without cover | lost |
| FR-ULMT-84X48-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 84X48 ï¿½ without cover | Frido Ultimate Mattress Topper- 84X48 – without cover | lost |
| FR-ULMT-84X60-WC1 | Ultimate Mattress Topper - Standard cover | In-house | Frido Ultimate Mattress Topper- 84X60 ï¿½ without cover | Frido Ultimate Mattress Topper- 84X60 – without cover | lost |
| FR-CCS-RG-36 | Women's Cloud Comfort Sandal | Domestic | Frido Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Rose Gold-UK-3 | Frido CloudComfortSandal-Rose Gold-UK-3 | lost |
| FR-CCS-RG-40 | Women's Cloud Comfort Sandal | Domestic | Frido Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Rose ï¿½Gold-UK-7 | Frido CloudComfortSandal-Rose Gold-UK-7 | lost |
| FR-CCS-RG-41 | Women's Cloud Comfort Sandal | Domestic | Frido Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Rose ï¿½Gold-UK-8 | Frido CloudComfortSandal-Rose Gold-UK-8 | lost |
| FR-CCS-RG-42 | Women's Cloud Comfort Sandal | Domestic | Frido Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Rose ï¿½Gold-UK-9 | Frido CloudComfortSandal-Rose Gold-UK-9 | lost |
| FR-CCS-RG-43 | Women's Cloud Comfort Sandal | Domestic | Frido Cloudï¿½Comfortï¿½Sandalï¿½-ï¿½Rose ï¿½Gold-UK-10 | Frido CloudComfortSandal-Rose Gold-UK-10 | lost |
| FR-CCS-TU-37 | Women's Cloud Comfort Sandal | Domestic | Frido Cloud Comfort Sandal -ï¿½Taupe UK-4 | Frido Cloud Comfort Sandal -Taupe UK-4 | lost |
| FR-CCS-TU-38 | Women's Cloud Comfort Sandal | Domestic | Frido Cloud Comfort Sandal-ï¿½Taupe UK-5 | Frido Cloud Comfort Sandal-Taupe UK-5 | lost |
| FR-CCS-TU-39 | Women's Cloud Comfort Sandal | Domestic | Frido Cloud Comfort Sandal-ï¿½Taupe UK-6 | Frido Cloud Comfort Sandal-Taupe UK-6 | lost |
| FR-CCS-TU-40 | Women's Cloud Comfort Sandal | Domestic | Frido Cloud Comfort Sandal-ï¿½Taupe UK-7 | Frido Cloud Comfort Sandal-Taupe UK-7 | lost |
| FR-CCS-TU-41 | Women's Cloud Comfort Sandal | Domestic | Frido Cloud Comfort Sandal-ï¿½Taupe UK-8 | Frido Cloud Comfort Sandal-Taupe UK-8 | lost |
| FR-CCS-TU-42 | Women's Cloud Comfort Sandal | Domestic | Frido Cloud Comfort Sandal-ï¿½Taupe UK-9 | Frido Cloud Comfort Sandal-Taupe UK-9 | lost |
| FR-CCS-TU-43 | Women's Cloud Comfort Sandal | Domestic | Frido Cloud Comfort Sandal-ï¿½Taupe UK-10 | Frido Cloud Comfort Sandal-Taupe UK-10 | lost |
| FR-WCCS-TL-DS-3 | Women's Cloud Comfort Sandal - Toeless | Domestic | Frido Women'sï¿½Cloudï¿½Comfortï¿½Sandals - Toeless - Dark Silver-36 | Frido Women'sCloudComfortSandals - Toeless - Dark Silver-36 | lost |
| FR-WCCS-TL-P-3 | Women's Cloud Comfort Sandal - Toeless | Domestic | Frido Women'sï¿½Cloudï¿½Comfortï¿½Sandals - Toeless - Peach-36 | Frido Women'sCloudComfortSandals - Toeless - Peach-36 | lost |
| FR-WCCS-TL-T-3 | Women's Cloud Comfort Sandal - Toeless | Domestic | Frido Women'sï¿½Cloudï¿½Comfortï¿½Sandals - Toeless - Tan-36 | Frido Women'sCloudComfortSandals - Toeless - Tan-36 | lost |
| FR-WCCLS-B-3 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Black UK3 | Frido Women's Cloud Comfort laceup Shoes - Black UK3 | lost |
| FR-WCCLS-B-4 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Black UK4 | Frido Women's Cloud Comfort laceup Shoes - Black UK4 | lost |
| FR-WCCLS-B-5 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Black UK5 | Frido Women's Cloud Comfort laceup Shoes - Black UK5 | lost |
| FR-WCCLS-B-6 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Black UK6 | Frido Women's Cloud Comfort laceup Shoes - Black UK6 | lost |
| FR-WCCLS-B-7 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Black UK7 | Frido Women's Cloud Comfort laceup Shoes - Black UK7 | lost |
| FR-WCCLS-B-8 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Black UK8 | Frido Women's Cloud Comfort laceup Shoes - Black UK8 | lost |
| FR-WCCLS-L-3 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Lavender UK3 | Frido Women's Cloud Comfort laceup Shoes - Lavender UK3 | lost |
| FR-WCCLS-L-4 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Lavender UK4 | Frido Women's Cloud Comfort laceup Shoes - Lavender UK4 | lost |
| FR-WCCLS-L-5 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Lavender UK5 | Frido Women's Cloud Comfort laceup Shoes - Lavender UK5 | lost |
| FR-WCCLS-L-6 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Lavender UK6 | Frido Women's Cloud Comfort laceup Shoes - Lavender UK6 | lost |
| FR-WCCLS-L-7 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Lavender UK7 | Frido Women's Cloud Comfort laceup Shoes - Lavender UK7 | lost |
| FR-WCCLS-L-8 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Lavender UK8 | Frido Women's Cloud Comfort laceup Shoes - Lavender UK8 | lost |
| FR-WCCLS-P-3 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Pink UK3 | Frido Women's Cloud Comfort laceup Shoes - Pink UK3 | lost |
| FR-WCCLS-P-4 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Pink UK4 | Frido Women's Cloud Comfort laceup Shoes - Pink UK4 | lost |
| FR-WCCLS-P-5 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Pink UK5 | Frido Women's Cloud Comfort laceup Shoes - Pink UK5 | lost |
| FR-WCCLS-P-6 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Pink UK6 | Frido Women's Cloud Comfort laceup Shoes - Pink UK6 | lost |
| FR-WCCLS-P-7 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Pink UK7 | Frido Women's Cloud Comfort laceup Shoes - Pink UK7 | lost |
| FR-WCCLS-P-8 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - Pink UK8 | Frido Women's Cloud Comfort laceup Shoes - Pink UK8 | lost |
| FR-WCCLS-W-3 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - White UK3 | Frido Women's Cloud Comfort laceup Shoes - White UK3 | lost |
| FR-WCCLS-W-4 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - White UK4 | Frido Women's Cloud Comfort laceup Shoes - White UK4 | lost |
| FR-WCCLS-W-5 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - White UK5 | Frido Women's Cloud Comfort laceup Shoes - White UK5 | lost |
| FR-WCCLS-W-6 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - White UK6 | Frido Women's Cloud Comfort laceup Shoes - White UK6 | lost |
| FR-WCCLS-W-7 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - White UK7 | Frido Women's Cloud Comfort laceup Shoes - White UK7 | lost |
| FR-WCCLS-W-8 | Women's Cloud Comfort Shoes - Lace ups | Domestic | Frido Women's Cloud Comfort laceupï¿½ Shoes - White UK8 | Frido Women's Cloud Comfort laceup Shoes - White UK8 | lost |
| FR-WCFS-BF-10 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Berry Fuschia-43 | FridoWomen'sComfort FlatSandals- Berry Fuschia-43 | lost |
| FR-WCFS-BF-3 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Berry Fuschia-36 | FridoWomen'sComfort FlatSandals- Berry Fuschia-36 | lost |
| FR-WCFS-BF-4 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Berry Fuschia-37 | FridoWomen'sComfort FlatSandals- Berry Fuschia-37 | lost |
| FR-WCFS-BF-5 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Berry Fuschia-38 | FridoWomen'sComfort FlatSandals- Berry Fuschia-38 | lost |
| FR-WCFS-BF-6 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Berry Fuschia-39 | FridoWomen'sComfort FlatSandals- Berry Fuschia-39 | lost |
| FR-WCFS-BF-7 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Berry Fuschia-40 | FridoWomen'sComfort FlatSandals- Berry Fuschia-40 | lost |
| FR-WCFS-BF-8 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Berry Fuschia-41 | FridoWomen'sComfort FlatSandals- Berry Fuschia-41 | lost |
| FR-WCFS-BF-9 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Berry Fuschia-42 | FridoWomen'sComfort FlatSandals- Berry Fuschia-42 | lost |
| FR-WCFS-BN-10 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Black Noir-43 | FridoWomen'sComfort FlatSandals- Black Noir-43 | lost |
| FR-WCFS-BN-3 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Black Noir-36 | FridoWomen'sComfort FlatSandals- Black Noir-36 | lost |
| FR-WCFS-BN-4 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Black Noir-37 | FridoWomen'sComfort FlatSandals- Black Noir-37 | lost |
| FR-WCFS-BN-5 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Black Noir-38 | FridoWomen'sComfort FlatSandals- Black Noir-38 | lost |
| FR-WCFS-BN-6 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Black Noir-39 | FridoWomen'sComfort FlatSandals- Black Noir-39 | lost |
| FR-WCFS-BN-7 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Black Noir-40 | FridoWomen'sComfort FlatSandals- Black Noir-40 | lost |
| FR-WCFS-BN-8 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Black Noir-41 | FridoWomen'sComfort FlatSandals- Black Noir-41 | lost |
| FR-WCFS-BN-9 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Black Noir-42 | FridoWomen'sComfort FlatSandals- Black Noir-42 | lost |
| FR-WCFS-CB-10 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Caramel Beige-43 | FridoWomen'sComfort FlatSandals- Caramel Beige-43 | lost |
| FR-WCFS-CB-3 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Caramel Beige-36 | FridoWomen'sComfort FlatSandals- Caramel Beige-36 | lost |
| FR-WCFS-CB-4 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Caramel Beige-37 | FridoWomen'sComfort FlatSandals- Caramel Beige-37 | lost |
| FR-WCFS-CB-5 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Caramel Beige-38 | FridoWomen'sComfort FlatSandals- Caramel Beige-38 | lost |
| FR-WCFS-CB-6 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Caramel Beige-39 | FridoWomen'sComfort FlatSandals- Caramel Beige-39 | lost |
| FR-WCFS-CB-7 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Caramel Beige-40 | FridoWomen'sComfort FlatSandals- Caramel Beige-40 | lost |
| FR-WCFS-CB-8 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Caramel Beige-41 | FridoWomen'sComfort FlatSandals- Caramel Beige-41 | lost |
| FR-WCFS-CB-9 | Women's Comfort Flat Sandal | Domestic | Fridoï¿½Women'sï¿½Comfort Flatï¿½Sandalsï¿½- Caramel Beige-42 | FridoWomen'sComfort FlatSandals- Caramel Beige-42 | lost |
| FR-WECFS-CB-10 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Coffee Brown-10 | Frido Women'sEthnicComfort Flat Sandal - Coffee Brown-10 | lost |
| FR-WECFS-CB-3 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Coffee Brown-3 | Frido Women'sEthnicComfort Flat Sandal - Coffee Brown-3 | lost |
| FR-WECFS-CB-4 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Coffee Brown-4 | Frido Women'sEthnicComfort Flat Sandal - Coffee Brown-4 | lost |
| FR-WECFS-CB-5 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Coffee Brown-5 | Frido Women'sEthnicComfort Flat Sandal - Coffee Brown-5 | lost |
| FR-WECFS-CB-6 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Coffee Brown-6 | Frido Women'sEthnicComfort Flat Sandal - Coffee Brown-6 | lost |
| FR-WECFS-CB-7 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Coffee Brown-7 | Frido Women'sEthnicComfort Flat Sandal - Coffee Brown-7 | lost |
| FR-WECFS-CB-8 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Coffee Brown-8 | Frido Women'sEthnicComfort Flat Sandal - Coffee Brown-8 | lost |
| FR-WECFS-CB-9 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Coffee Brown-9 | Frido Women'sEthnicComfort Flat Sandal - Coffee Brown-9 | lost |
| FR-WECFS-FG-10 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Forest Green-10 | Frido Women'sEthnicComfort Flat Sandal - Forest Green-10 | lost |
| FR-WECFS-FG-3 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Forest Green-3 | Frido Women'sEthnicComfort Flat Sandal - Forest Green-3 | lost |
| FR-WECFS-FG-4 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Forest Green-4 | Frido Women'sEthnicComfort Flat Sandal - Forest Green-4 | lost |
| FR-WECFS-FG-5 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Forest Green-5 | Frido Women'sEthnicComfort Flat Sandal - Forest Green-5 | lost |
| FR-WECFS-FG-6 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Forest Green-6 | Frido Women'sEthnicComfort Flat Sandal - Forest Green-6 | lost |
| FR-WECFS-FG-7 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Forest Green-7 | Frido Women'sEthnicComfort Flat Sandal - Forest Green-7 | lost |
| FR-WECFS-FG-8 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Forest Green-8 | Frido Women'sEthnicComfort Flat Sandal - Forest Green-8 | lost |
| FR-WECFS-FG-9 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Forest Green-9 | Frido Women'sEthnicComfort Flat Sandal - Forest Green-9 | lost |
| FR-WECFS-MM-10 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Mocca Mousse-10 | Frido Women'sEthnicComfort Flat Sandal - Mocca Mousse-10 | lost |
| FR-WECFS-MM-3 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Mocca Mousse-3 | Frido Women'sEthnicComfort Flat Sandal - Mocca Mousse-3 | lost |
| FR-WECFS-MM-4 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Mocca Mousse-4 | Frido Women'sEthnicComfort Flat Sandal - Mocca Mousse-4 | lost |
| FR-WECFS-MM-5 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Mocca Mousse-5 | Frido Women'sEthnicComfort Flat Sandal - Mocca Mousse-5 | lost |
| FR-WECFS-MM-6 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Mocca Mousse-6 | Frido Women'sEthnicComfort Flat Sandal - Mocca Mousse-6 | lost |
| FR-WECFS-MM-7 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Mocca Mousse-7 | Frido Women'sEthnicComfort Flat Sandal - Mocca Mousse-7 | lost |
| FR-WECFS-MM-8 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Mocca Mousse-8 | Frido Women'sEthnicComfort Flat Sandal - Mocca Mousse-8 | lost |
| FR-WECFS-MM-9 | Women's Ethnic Comfort Flat Sandal | Domestic | Frido Women'sï¿½Ethnicï¿½Comfort Flat Sandal - Mocca Mousse-9 | Frido Women'sEthnicComfort Flat Sandal - Mocca Mousse-9 | lost |
| FR-BBS-0-6-BBBLA1 | Baby Shoes | Domestic | FridoÂ BabyÂ Shoes -Â  Baa Baa Black - 0 - 6 Months | Frido Baby Shoes -  Baa Baa Black - 0 - 6 Months | other |
| FR-BBS-12-18-BBBLA1 | Baby Shoes | Domestic | FridoÂ BabyÂ Shoes -Â  Baa Baa Black - 12 - 18 Months | Frido Baby Shoes -  Baa Baa Black - 12 - 18 Months | other |
| FR-BBS-18-24-BBBLA1 | Baby Shoes | Domestic | FridoÂ BabyÂ Shoes -Baa Baa Black - 18 - 24 Months | Frido Baby Shoes -Baa Baa Black - 18 - 24 Months | other |
| FR-BBS-6-9-BBBLA1 | Baby Shoes | Domestic | FridoÂ BabyÂ Shoes -Â  Baa Baa Black - 6 - 9 Months | Frido Baby Shoes -  Baa Baa Black - 6 - 9 Months | other |
| FR-BBS-9-12-BBBLA1 | Baby Shoes | Domestic | FridoÂ BabyÂ Shoes -Â  Baa Baa Black - 9 - 12 Months | Frido Baby Shoes -  Baa Baa Black - 9 - 12 Months | other |
| FR-IMP-CMS-B | Cruise Mobility Scooter | Import | Frido Cruise Mobility Scooter SC-DNN01Â - Black | Frido Cruise Mobility Scooter SC-DNN01 - Black | other |
| FR-IMP-CMS-T | Cruise Mobility Scooter | Import | Frido Cruise Mobility Scooter SC-DNN01Â (Turquoise) | Frido Cruise Mobility Scooter SC-DNN01 (Turquoise) | other |
| FR-IMP-CMS-Y | Cruise Mobility Scooter | Import | Frido Cruise Mobility Scooter SC-DNN01Â - Yellow | Frido Cruise Mobility Scooter SC-DNN01 - Yellow | other |
| FR-KW-BLK-S1 | Orthotics Knee Support Wrap | Domestic | FridoÂ KneeÂ WrapÂ - S - Black | Frido Knee Wrap - S - Black | other |
| FR-UOVSS-010-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-10UK | Frido Unisex orthotics  V-Strap Sandals - Black-10UK | other |
| FR-UOVSS-011-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-11UK | Frido Unisex orthotics  V-Strap Sandals - Black-11UK | other |
| FR-UOVSS-012-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-12UK | Frido Unisex orthotics  V-Strap Sandals - Black-12UK | other |
| FR-UOVSS-03-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-3UK | Frido Unisex orthotics  V-Strap Sandals - Black-3UK | other |
| FR-UOVSS-04-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-4UK | Frido Unisex orthotics  V-Strap Sandals - Black-4UK | other |
| FR-UOVSS-05-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-5UK | Frido Unisex orthotics  V-Strap Sandals - Black-5UK | other |
| FR-UOVSS-06-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-6UK | Frido Unisex orthotics  V-Strap Sandals - Black-6UK | other |
| FR-UOVSS-07-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-7UK | Frido Unisex orthotics  V-Strap Sandals - Black-7UK | other |
| FR-UOVSS-08-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-8UK | Frido Unisex orthotics  V-Strap Sandals - Black-8UK | other |
| FR-UOVSS-09-B1 | Unisex Orthotics V-Strap Sandals | Domestic | Frido Unisex orthoticsÂ  V-Strap Sandals - Black-9UK | Frido Unisex orthotics  V-Strap Sandals - Black-9UK | other |
