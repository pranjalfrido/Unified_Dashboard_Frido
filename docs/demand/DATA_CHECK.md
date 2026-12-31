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
