# Product Cost Analysis: Phase 0 + Phase 1 (Domestic) report

Branch `feat/product-cost-analysis` (worktree `C:/wt-product-cost`), from `origin/main` at `5f1ee625`. Local commits only: nothing pushed or merged. Prompt: `docs/PRODUCT_COST_PROMPT.md`.

## Flags
- **Vercel function limit:** not reached. The project is on the Pro plan, which has no 12-function cap; there were already 24 API routes, and `api/product-cost.js` makes 25.
- **Uploader date bug confirmed (Phase 0).** All 2,313 domestic vouchers are stored one day early. The fix is proposed as a patch only. The COGS calculation corrects the dates itself.
- **The new COGS is a lot lower than the P&L's current COGS for most SKUs** (often 11–27%; 2–5× on a few). Product rate matches your October manual file on 13 of 14 SKUs. The likely cause is packaging: the BOM covers only 26 product codes, while the current ledger seems to include packaging. See the 15-SKU check.

## Decisions taken without Suraj
I took the option that changes no existing file or number in each case.
1. **Date correction.** No uploader fix is live, so every stored purchase date (domestic and packaging) is moved +1 day in the calculation. `PARSER_DATE_FIX_AT` in `api/product-cost.js` is `null`. Once the uploader fix ships, set it to the deploy time: rows uploaded after that are then used as stored. Stored rows are never rewritten.
   - The packaging ledger uses the same parser code, so it gets the same correction. Only domestic was checked against a Tally export.
2. **Supabase is read with the caller's own login.** This is the authenticated role, with the same read rights the uploader pages use. The service role has no grants on the purchase-ledger and packaging tables, so this needs no new grant. The route only reads.
3. **Name → SKU matching.** An exact (trimmed) Tally name is tried first, then the normalised name (same `normalize()` as `build_product_cost_v2_TMP.cjs`). The mapping sheet has a few duplicate spellings that point at different SKUs; normalising first would have made 16 names ambiguous, and exact-first leaves 2.
   - "Frido Ultimate Cozy Classic Pillow" → FR-UCZP-CL-R1 for products, FR-UCZP-CL-PKG for packaging (your rule).
   - **"Wedge Plus Cushion Box"** → two packaging SKUs (FR-ULWC-PL-M-PKG / FR-ULWC-PL-PKG). Its purchases are **left out** and listed in Gaps.
4. **Packaging cost before a packaging SKU's first purchase.** In months before the packaging ledger first shows it, the master `cost_per_unit` is used (basis "master fallback"). The alternative was "missing", but master is what the rule uses for "never bought".
5. **Packaging line with no cost anywhere:** counted as ₹0 and the row is flagged "Packaging: cost missing" (none today among costed rows).
6. **Permission key.** `pnl:product-cost` is added under P&L in `src/permissionTree.js`; admins always have it.
   - In production, `/api/product-cost` is admin-only because the middleware blocks any `/api` route with no rule in `api/_permissionMap.js`, a file I didn't touch. So **granting the key to a non-admin has no effect yet**: that needs one line in `_permissionMap.js`, which is your call.
   - Side effect: Profile → Team "N of M tabs" counts one more P&L tab.
7. **Default range:** Apr 2026 → the latest *complete* month with domestic data (Aug 2026). Sep 2026 only runs to 15 Sep, so it is marked partial and shown only when picked (see "Fixes before Phase 2").
8. **Sales-based numbers** (weights, ASP, revenue rankings) use the last 60 days of `fact_all_platform_sales_report`, `SellingPrice_Exc_GST`, excluding Cancelled / RTO / Return / CIR. That's the same window and statuses as `api/cogs-context.js`, ex-GST.
9. **Unmapped domestic names (the covers):** left out of COGS and listed in Gaps, as you asked.
10. **Local preview** uses its own Vite config (`_pc_tools/vite.pc.config.mjs`, not committed). `vite.config.js`'s `/api` proxy also catches the frontend's own `api/_*.js` imports in dev, so `npm run dev` shows a blank page unless something serves port 3001. That problem is already on main; I didn't change `vite.config.js`.

## Phase 0: the date issue
**Finding: confirmed.** I compared every voucher in the original Tally export (`Purchase gst -2.xls`, "Purchase- GST- Goods", 1-Apr-26 to 15-Sep-26) with `purchase_ledger_domestic`:

| | Vouchers |
|---|---|
| In the Tally export | 2,313 |
| Found in Supabase (same voucher type + number) | 2,313 |
| Stored date = Tally date − 1 day | **2,313 (100%)** |
| Stored date = Tally date | 0 |

Examples (first 20 checked; all follow this pattern):

| Voucher | Type | Tally | Stored |
|---|---|---|---|
| MSP/26-27/00001 | Purchase | 2026-04-01 | 2026-03-31 |
| WAGH/096/25-26 | Purchase | 2026-04-01 | 2026-03-31 |
| GST/01/26-27 | Purchase | 2026-04-01 | 2026-03-31 |
| JV2526/287744 | Journal | 2026-04-02 | 2026-04-01 |
| PAN/01/2026-27 | Purchase | 2026-04-02 | 2026-04-01 |
| WAGH/097/26-27 | Purchase | 2026-04-03 | 2026-04-02 |

**Cause.** All three parsers (`public/purchase-parser-domestic|packaging|import.html`) save the date as `r[0].toISOString().slice(0,10)`. The parser builds the date at local midnight. In IST (+05:30) local midnight is 18:30 UTC the previous day, so `toISOString()` returns the day before. The Excel download is right because it uses the local date parts.

**Proposed fix (not applied):** `docs/product-cost/phase0-parser-date-fix.patch`. It adds `ymd(d)`, which formats the local date as a plain `YYYY-MM-DD`, and uses it in place of `toISOString()` at the 4 save points (domestic 1, packaging 1, import 2). `git apply --check` passes.

**Test of the fix**, run with the parser's own SheetJS read + `snapDate` on the real Tally file:

| Machine time zone | Current code matches Tally | Proposed fix matches Tally |
|---|---|---|
| IST (this PC) | 0 / 2,313 | **2,313 / 2,313** |
| UTC | 2,313 / 2,313 | 2,313 / 2,313 |

After the fix ships, existing rows stay one day early until they are re-uploaded. The COGS calc handles both cases via `PARSER_DATE_FIX_AT` (decision 1).

## What was built
New files:

| File | What |
|---|---|
| `src/config/cogsBands.js` | Direct-expense bands (8/8/8/7/6/3/1.5%), edge → lower band; shared by API and UI |
| `api/_productCostCalc.js` | The calculation: pure functions, no I/O |
| `api/product-cost.js` | Read-only endpoint, details below |
| `src/pnl/ProductCostPage.jsx` | The page: laptop sections 1–6 and 8–11, phone card list |
| `src/pnl/ProductCostDetail.jsx` | Build-up waterfall + row drill-down: (a) purchase lines, (b) BOM lines with cost source, (c) 6-month trend |
| `src/pnl/productCostViews.js` | Filtering, KPIs, composition, movement, margin, new-vs-current, packaging-by-sub-category |
| `src/pnl/PnlSubPageSwitch.jsx` | "Channel-wise P&L / Product Cost Analysis" switch |
| `src/pnl/productCost.test.js` | 13 tests of every Phase 1 rule |
| `docs/product-cost/phase0-parser-date-fix.patch` | The proposed uploader fix (not applied) |
| `docs/PRODUCT_COST_REPORT.md` | This report |

`api/product-cost.js` in more detail:
- **Access:** admin, or the `pnl:product-cost` key, checked server-side. No writes, no new table.
- **Cache:** 10 minutes.
- **Body:** `{ startMonth, endMonth, source }`. `source: import | inhouse` answers "not available yet"; `{ action: 'detail', sku, month }` returns one SKU's drill-down.
- **Runs only when the page is opened:** never on P&L load or preload.

**Existing files changed (only the three allowed):**

| File | Change | Why |
|---|---|---|
| `src/App.jsx` (+17 / −4) | Imports `ProductCostPage`. Adds `canProductCost` (admin or key). `/pnl/product-cost` renders the new page; a non-admin opening that URL gets their normal P&L. Passes `canProductCost` / `onProductCost` to `PnLPage` and `Topnav`. On the phone header: back to P&L on the new page, and a "Product Cost Analysis" item in the P&L ⋯ menu (only for those who can open it). | Route + entry points |
| `src/pnl/PnLPage.jsx` (+4 / −1) | Two optional props. On laptop, the sub-page switch is shown above the channel tabs **only when `canProductCost`**. | Sub-page switch |
| `src/permissionTree.js` (+3) | New leaf `pnl:product-cost` under P&L | Permission key |
| `src/App.jsx` (fix 2, +1 / −1) | The laptop top bar's date picker condition also skips `/pnl/product-cost` | The header picker did nothing on this page |

`api/cogs-monthly.js`, every P&L calculation, the uploaders, `product_cogs_monthly` and the database are untouched.

### Rules as implemented
1. Only `voucher_type = 'Purchase'` lines with qty > 0. Debit Note (461 lines), Credit Note (20) and Journal (6) are ignored; so are qty 0 / blank.
2. **Product rate** per master SKU per month = Σ value excl. GST ÷ Σ qty, all mapped Tally names and vendors combined, on the corrected date.
   - A month with no purchase carries the last rate ("Carried from <month>").
   - Before the first purchase there is no cost.
3. **Packaging rate** per packaging SKU per month: the same from `purchase_ledger_packaging`, carried forward. If it has never been bought, the `packaging_sku_master.cost_per_unit` is used ("master fallback"). If neither exists, it is missing. **The BOM cost override is ignored.**
4. **Product packaging** = Σ BOM `qty_per_unit` × packaging rate. A SKU with no BOM gets ₹0, flagged "No BOM".
5. **Band** is picked on product + packaging. **COGS = (product + packaging) × (1 + band %)**.
6. **Basis** is shown on every row: Ledger <month> · Carried from <month> · Packaging: ledger / carried / master fallback / cost missing · No BOM.

## Checks

| Check | Result |
|---|---|
| `npm run build` | passes |
| `npm test` | **125 / 125** (11 files, incl. 13 new) |
| `npm run lint` | no new errors. New files: 0. Changed files have the same count as main: `App.jsx` 352 = 352, `PnLPage.jsx` 7 = 7, `permissionTree.js` 0 = 0 (all already on main) |
| Page (Playwright, temp admin + temp member, both deleted) | **33 / 33**: switch → `/pnl/product-cost`; all sections present; Import / In-house say "not available yet"; row → drill-down (purchase lines, BOM, trend); Gaps opens; phone 375 in Chromium + WebKit (card list, no sideways scroll, tap → detail sheet); no page errors; **member: no switch, `/pnl/product-cost` shows their normal P&L, API → 403** |
| Existing URLs | `/pnl/all`, `/pnl/shopify`, `/pnl/amazon` open exactly as before; mobile P&L unchanged (the ⋯ gets one extra item for admins only) |

### P&L before vs after (to the rupee)
- **Builds compared:** main (`5f1ee625`, built unchanged) vs this branch.
- **Setup:** same admin, same API, same date range.
- **Method:** every ₹ and % figure on the page is read in order and compared one by one.

| Page | Range | Figures compared | Identical |
|---|---|---|---|
| P&L Overall | 1–2 Dec 2026 (default) | 998 | ✅ all |
| P&L D2C | 1–2 Dec 2026 | 1,980 | ✅ all |
| P&L Amazon | 1–2 Dec 2026 | 1,183 | ✅ all |
| P&L Overall | 1–30 Nov 2026 | 1,004 | ✅ all |
| P&L D2C | 1–30 Nov 2026 | 2,662 | ✅ all |
| P&L Amazon | 1–30 Nov 2026 | 2,198 | ✅ all |

November headline figures, the same on main and branch:

| | Gross revenue | Net revenue | COGS | CM1 | CM2 |
|---|---|---|---|---|---|
| Overall | ₹60.62 Cr | ₹44.20 Cr | Not available (in progress) | Not available | Not available |
| D2C | ₹32.33 Cr | ₹23.03 Cr | ₹10.84 Cr | ₹7.79 Cr | ₹45.33 L |
| Amazon | ₹16.26 Cr | ₹11.65 Cr | ₹5.49 Cr | ₹2.76 Cr | ₹1.47 Cr |

## 15-SKU check
- **Months:** July/August 2026, when `product_cogs_monthly` has real values (it only has them for Jun–Sep; Apr/May are copied back from June).
- **October file:** `COGS_Product_Cost_Verification_2026-10-16.xlsx` holds product cost only (no packaging, no direct expense), so it is compared with the **product rate**. The current P&L COGS is compared with **COGS**.
- **Bands:** no domestic product costs above ₹10,000 (the dearest is the Ergoluxe Studio Chair at ₹9,400). So the ₹10K–25K and > ₹25K bands only apply to imports, in Phase 2.

| # | Why picked | SKU | Month | Basis | Product rate | Packaging | Band | COGS | Oct product cost | Δ vs Oct | Current P&L COGS | Δ vs current |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | band ₹0–500 | FR-OPC-M1 | 2026-07 | ledger | ₹104 | ₹0 (no BOM) | 8% | ₹112.32 | ₹104 | 0.0% | ₹154.08 | −27.1% |
| 2 | band ₹500–1,000 | FR-ORSP-L1 | 2026-07 | ledger | ₹524.73 | ₹0 (no BOM) | 8% | ₹566.71 | ₹524.73 | 0.0% | ₹672.18 | −15.7% |
| 3 | band ₹1,000–2,000 | FR-ULMT-72X36-WC1 | 2026-07 | ledger | ₹1,404 | ₹0 (no BOM) | 8% | ₹1,516.32 | ₹1,404 | 0.0% | ₹1,799.41 | −15.7% |
| 4 | band ₹2,000–5,000 | FR-ULMT78X72X2 | 2026-07 | ledger | ₹3,978 | ₹0 (no BOM) | 7% | ₹4,256.46 | ₹3,978 | 0.0% | ₹2,518.89 | +69.0% |
| 5 | band ₹5,000–10,000 | FR-3DPPC-T1 | 2026-07 | ledger | ₹6,680 | ₹0 (no BOM) | 6% | ₹7,080.80 | ₹6,680 | 0.0% | ₹7,726.66 | −8.4% |
| 6 | carried forward | FR-ULMT-78X72-WC1 | 2026-07 | carried from 2026-06 | ₹3,042 | ₹0 (no BOM) | 7% | ₹3,254.94 | ₹1,950 | +56.0% | ₹3,179.06 | +2.4% |
| 7 | packaging: master fallback | FR-UCNP-P-BL1 | 2026-08 | ledger | ₹243.22 | ₹37.13 (master) | 8% | ₹302.78 | ₹243.22 | 0.0% | ₹296.20 | +2.2% |
| 8 | packaging: master fallback | FR-UCNP-P-BE1 | 2026-08 | ledger | ₹243.61 | ₹37.13 (master) | 8% | ₹303.20 | ₹243.61 | 0.0% | ₹296.20 | +2.4% |
| 9 | packaging from ledger (BOM) | FR-UCNP-GB1 | 2026-07 | carried from 2026-04 | ₹47 | ₹35.63 (ledger, carried) | 8% | ₹89.24 | — | — | ₹233.61 | −61.8% |
| 10 | no BOM, top seller | FR-OPPC-L1 | 2026-07 | ledger | ₹126.50 | ₹0 (no BOM) | 8% | ₹136.62 | ₹126.51 | −0.0% | ₹170.96 | −20.1% |
| 11 | no BOM, top seller | FR-UCWSC-B1 | 2026-07 | ledger | ₹266.93 | ₹0 (no BOM) | 8% | ₹288.29 | ₹266.64 | +0.1% | ₹356.93 | −19.2% |
| 12 | no BOM, top seller | FR-OPC-L1 | 2026-07 | ledger | ₹110.94 | ₹0 (no BOM) | 8% | ₹119.81 | ₹110.95 | −0.0% | ₹160.95 | −25.6% |
| 13 | no BOM, top seller | FR-UCBU-B1 | 2026-07 | ledger | ₹324.44 | ₹0 (no BOM) | 8% | ₹350.40 | ₹324.44 | 0.0% | ₹393.70 | −11.0% |
| 14 | no BOM, top seller | FR-OPPC-M1 | 2026-07 | ledger | ₹117.70 | ₹0 (no BOM) | 8% | ₹127.12 | ₹117.70 | 0.0% | ₹160.81 | −21.0% |
| 15 | no BOM, top seller | FR-TNP-CB1 | 2026-07 | ledger | ₹215.60 | ₹0 (no BOM) | 8% | ₹232.85 | ₹220.26 | −2.1% | ₹447.54 | −48.0% |

**Every difference over 5%, explained**
- **vs your October file (product rate):** the only one is **#6 FR-ULMT-78X72-WC1 (+56%)**, caused by the date shift.
  - Its only "July" purchase is stored as 31 Jul, which is really **1 Aug** in Tally.
  - October used the stored date, so it counted that purchase (₹1,950) in July.
  - With the corrected date, July has no purchase and carries June's ₹3,042. Without the correction the rate is ₹1,950, exactly October's.
  - **Please also check this SKU's mapping.** FR-ULMT-78X72-WC1 is fed by both "Frido Ultimate Mattress Topper - 78X72 **without cover**" (June, ₹3,042/unit) and "Ultimate Mattress Topper **Cover Only** - 78 X 72" (stored 31 Jul, ₹1,950/unit). These look like two different items mapped to one SKU in the mapping sheet.
  - All other SKUs match October within 0–2.1%.
- **vs the current P&L COGS (`product_cogs_monthly`)**
  - This ledger comes from the finance sheet `SKU_COGS_Monthly.xlsx`: one COGS number per SKU for Jun–Sep, with no breakdown. So its method can't be read from the repo. None of these SKUs is imported, so import cost doesn't explain the gaps.
  - **#1, #12, #14, #10 (posture correctors, −20% to −27%; current = 1.37–1.48× the product rate) and #15 (Travel Neck Pillow, −48%; current = 2.08×)**
    - Most likely the current ledger includes packaging the new calc doesn't have yet. These SKUs have no BOM.
    - Their packaging purchases are large: "Travel Neck Hard Case Pouch" ₹1.1 Cr, "Frido Orthotics PRO Posture Corrector Packaging" ₹44 L.
    - Once their BOMs are entered, the gap should mostly close.
  - **#2, #3, #11, #13 (−11% to −20%; 1.21–1.34×):** same pattern. No BOM yet; packaging and other costs are probably in the current figure.
  - **#5 FR-3DPPC-T1 (−8.4%; 1.16×):** a chair with no BOM. Smaller gap, probably packaging.
  - **#4 FR-ULMT78X72X2 (+69%):** goes the other way. New ₹4,256 (July purchase at ₹3,978 + 7%) vs current ₹2,519. The current ledger itself moves to ₹3,987 in August, so its July figure looks out of date.
  - **#9 FR-UCNP-GB1 (−62%; 4.97×):** the product rate is ₹47, from a single April purchase. **Please check this mapping**: the ₹47 Tally line may be a part (e.g. a cover), not the finished pillow. Its packaging (₹35.63) comes from the BOM and the packaging ledger as designed.
  - **#6, #7, #8:** within 5% of the current ledger.

## Gaps today (Apr–Sep 2026)

| Gap | Count |
|---|---|
| Unmapped Tally names, domestic (left out of COGS; mostly covers) | 142 names, about ₹3.3 Cr over Apr–Sep (5–10% of each month's purchase spend) |
| Unmapped Tally names, packaging | 89 |
| SKUs sold in the last 60 days with no domestic cost (imported, in-house, or never bought) | 1,054 |
| Sold product SKUs with no packaging BOM | 2,330 (BOM exists for 26 codes) |
| Packaging SKUs bought but not in the packaging master | 49 |
| Packaging SKUs with no ledger and no master cost | 68 (mostly stickers, cards, foam) |
| Names mapped to two SKUs | 2 |

Each list downloads to Excel from the page (Gaps, collapsed, admins only).

## Notes
- **Response and timing:** the endpoint returns about 3.3 MB of JSON (Vercel compresses it; the cap is 4.5 MB). The first call takes about 12–15 s (BigQuery mapping + item master + 60-day sales); cached calls take about 0.4 s.
- **Unnecessary P&L request:** `/pnl/product-cost` still triggers the P&L data load the app does for any `/pnl` URL. It isn't used on this page; skipping it would mean a bigger change to `App.jsx`'s data loading, so I left it.
- **Live users:** local test sessions sent presence heartbeats to production through the proxy. The temp users were deleted afterwards, so their presence rows went with them.

## Fixes before Phase 2 (2 Dec 2026)

| # | Fix | Where |
|---|---|---|
| 0 | **The page didn't scroll.** Each page supplies its own scroll container (`.page-scroll` inside a full-height flex column); Channel-wise P&L has one, Product Cost had none, so the content was clipped and only the SKU table's inner box scrolled. It now wraps itself like Channel-wise P&L. The shared layout is unchanged. | `ProductCostPage.jsx` only |
| 1 | **Partial months.** A month whose data stops before month-end is marked "partial (to 15 Sep)" on the tiles, the chart, the month pickers and the table. Its tiles show no ▲/▼ ("Not compared: partial month"); the Δ% column shows "—"; Cost movement says "Not compared". Months after the data are marked "no purchase data". The page opens on the **latest complete month** (Aug 2026). | `_productCostCalc.js` (`coverage`, `latestCompleteMonth`), `product-cost.js` (default end month), page |
| 2 | **Header date picker** is hidden on Product Cost Analysis; the page has its own From / To months. It stays on Channel-wise P&L. | `App.jsx` (one condition in the laptop top bar) |
| 3 | **Open gaps tile** shows the count by type: Unmapped names 231 · Sold, no cost 1,054 · No BOM 2,330 · Packaging, no cost 68 · Two SKUs 2. | page |
| 4 | **Packaging coverage.** Under COGS composition: "Packaging BOM covers 15 of 2,345 SKUs sold (last 60 days)". In Gaps, no-BOM SKUs are grouped by sub-category and ranked by last-60-day revenue, so the top sub-categories come first. The download has one row per SKU with the sub-category's rank. | `_productCostCalc.js` (`bomSold`), page |

The label says "to 15 Sep", not "to 14 Sep". The stored last date is 14 Sep, but that is the one-day-early value; Tally's export runs to 15 Sep.

**Checks after the fixes**
- `npm run build` passes; `npm test` 130 / 130.
  - New: `src/pnl/ProductCostPage.test.js` renders the page in jsdom. It checks that the page sits in its own full-height `.page-scroll` with every section down to Gaps inside it (Gaps is the last section), plus the gaps split, BOM coverage, no-BOM grouping, and partial labels with no ▲/▼.
  - Also 2 new tests for coverage / `bomSold` in `productCost.test.js`.
- No new lint errors (`App.jsx` 352 = main).
- **Browser checks (Playwright, temp admin, deleted after): 36 / 36.**
  - **Laptop 1366, Chromium + WebKit:** Gaps is reached by mouse wheel, by trackpad-size wheel steps (including over the SKU table), by PageDown and by End; Tab + Enter opens Gaps. It opens on Aug 26; the header date picker is hidden here. Picking Sep shows "partial (to 15 Sep)" with no ▲/▼, the chart labels it "(partial)", the BOM coverage line shows, and the gaps tile shows the split.
  - **Channel-wise P&L (D2C)** still scrolls to the bottom by wheel on main and on the branch. On the branch the page is 49 px taller for admins because of the sub-page switch. Its date picker is still there.
  - **Phone 375, Chromium + WebKit:** the container scrolls to the Gaps summary, and it is set up for touch exactly like Channel-wise P&L (`overflow-y: auto`, `touch-action: auto`, no ancestor blocking touch). Headless Chromium's synthetic swipe doesn't move any `.page-scroll`, not even Channel-wise P&L's, so a literal swipe can't be automated here.
- P&L before vs after re-run for Nov 2026: Overall 1,004, D2C 2,662, Amazon 2,198 figures, all identical on main and branch.

## Fresh domestic ledger + stockist buy-backs (2 Dec 2026)
- **Fresh upload.** `purchase_ledger_domestic` was cleared, with a backup in the main folder (`purchase_ledger_domestic_BACKUP_before_clear_2026-12-02.json`, 11,246 rows). It was then re-uploaded from `Purchase ledger -ap-nov26.xls`, covering 1 Apr – 30 Nov 2026: 17,670 lines, 3,729 vouchers, ₹83.70 Cr.
  - Checked voucher by voucher against the file, every Purchase voucher matches. The exceptions are 2 with a ₹200–261 round-off difference.
  - The parser left out 2 Journal vouchers of 30 Nov with no product lines (₹28.13 L).
  - Dates are again stored one day early; the calculation corrects them.
- **Stockist buy-backs are left out of product cost** (approved).
  - **Why:** a full review of all 86 vendors found exactly 2 whose rates run about 1.9× other vendors' for the same SKU: M/s Shriram Agencies_Stockist and Amit Agencies- Superstockist. They are also the only vendors with Frido's own FRP… voucher numbers. Their bills are stock bought back at near-selling prices, and with only 1–16 units in a month they set the whole month's rate (e.g. Travel Neck Pillow ₹800 vs factory ₹275).
  - **Rule:** checked on every calculation, so new uploads are covered. A Purchase voucher is excluded when the vendor name contains "stockist" (so "Superstockist" too) **or** the voucher number starts with "FRP".
  - **Today it excludes:** 3 vouchers, 45 lines, ₹3.16 L (FRP2526/015969, FRP2526/014769, FRP2526/014765).
  - **Where it shows:** they are listed in Gaps ("Stockist buy-backs (excluded…)"), shown as a separate bar in Source mix, and the ledger itself is unchanged.
  - **Effect:** affected SKUs use factory purchases only. E.g. Travel Neck Pillow Nov COGS ₹297 (was ₹864), Cuddle Pillow ₹990 (was ₹1,729), Wedge Plus ₹524 (was ₹1,268).
  - **Limit:** a stockist with neither "stockist" in its name nor FRP numbering would not be excluded. It would still appear in the unusual-rate list below.
- **New Gaps list: purchase lines at an unusual rate.** These are lines priced over 2× or under half the median rate of all the SKU's lines (SKUs with 3+ lines). They are **not excluded**, so real price changes stay in. Today 9 lines:
  - **A likely typing error:** Butterfly Pillow Cover at ₹550 vs ₹175 (voucher 3004, 11 Nov), which is why FR-CBP-G1-COVER still shows ₹594.
  - **Likely mapping issues:** Adjustable Wedge Max covers ₹480 (Silver Panacea) vs ₹120 (Restin); "Bare Foam - Travel Neck Pillow" ₹110 mapped to the finished pillow; "Mattress Topper Cover Only" mapped to a topper SKU; a "Lumbo Sacral Belt Without Case" line.
- `api/product-cost.js` retries a Supabase read once when Supabase briefly answers "Could not query the database for the schema cache".
- `npm test` 133 / 133 (+3 tests: buy-backs excluded and carried forward, excluded spend counted separately, outlier flag).

## Run the preview
From `C:/wt-product-cost`: `bash _pc_tools/start.sh`. It starts the API on port 3201 (`/api/product-cost` from this branch, every other `/api` proxied to production) and the app on **http://127.0.0.1:5201**. Credentials are read from the main project folder as environment variables and not copied. The local tools in `_pc_tools/` are not committed.

Open **P&L → Product Cost Analysis** (laptop), or go straight to http://127.0.0.1:5201/pnl/product-cost. On a phone-sized window use P&L ⋯ → Product Cost Analysis.
