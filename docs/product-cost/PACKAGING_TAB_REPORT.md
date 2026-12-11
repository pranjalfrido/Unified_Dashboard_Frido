# Product Cost Analysis → Packaging tab: report

Branch `feat/pc-packaging-tab` (worktree `C:/wt-pc-pkg`, from `origin/main` `e094e228`). **Not pushed, not merged.**
Plan: [`PACKAGING_TAB_PLAN.md`](PACKAGING_TAB_PLAN.md).

## Data used for every check
- **One read-only pull** from Supabase, which Suraj OK'd on 11 Dec. It was a `SELECT` inside a `READ ONLY`
  transaction. `.env` was loaded only inside the node script and never printed, viewed or copied.
  - Tables: the three purchase ledgers, `packaging_sku_master`, `packaging_bom`, `product_cogs_monthly`,
    `pc_review_adjustments` (0 rows), `user_permissions` and `user_profiles`.
  - Saved to `C:/wt-pc-pkg-data/`, outside the repo, so it can never be committed.
- **BigQuery side:** the fixture `_pc_tools/bq-fixture.json` (3 Dec copy), plus **one read-only BigQuery read that
  Suraj OK'd on 11 Dec**: the production `salesRange` query for 2 Oct – 30 Nov.
  - Run with the `bq` CLI under the signed-in gcloud account, so no key file was opened.
  - A dry run came first (36.1 MB); the read itself was capped at 100 MB.
  - Billed **36.7 MB**, one job. It returned 2,344 SKUs and 7,67,697 units.
  - Saved to `C:/wt-pc-pkg-data/bq/`, outside the repo. The local tools serve that file; any other window still fails.
  - No other BigQuery read was made.
- **Review:** an in-memory mock store only. Nothing was written to the `pc_review_*` tables or any other table, and no
  test users were created. The Packaging-only user in the screenshots is an invented local mock profile.

## What was built
| Part | Where |
|---|---|
| Source `packaging` in the route: summary, `gaps`, `pkgDetail`, `review`, `approve`. Exclusions and overrides use the existing `adjust`/`unadjust` actions. | `api/product-cost.js` (`packagingRun`) |
| Packaging tab calculation: KPIs, materials, rate trends, cost by product, bought vs used, vendors, drill-down | `api/_packagingTab.js` (new) |
| Packaging review queue (`buildPkgQueue`): approvals stored as `PKG:<key>` | `api/_pcReview.js` |
| Access key `pnl:product-cost:packaging` | `src/permissionTree.js`, `api/_permissionMap.js`, `src/pnl/pcAccess.js` |
| Desktop page + review drawer | `src/pnl/ProductCostPackaging.jsx` (new) |
| Shared tables, drill-down, review block | `src/pnl/pkgShared.jsx`, `src/pnl/pkgPage.js`, `src/pnl/packagingViews.js` (new) |
| Phone view | `src/pnl/pcPhone.jsx` (`PackagingPhone`) |
| Tab in the desktop bar, phone chips, phone title switcher | `pcDefs.jsx`, `App.jsx`, `pcPhone.jsx` |
| Tests | `src/pnl/packagingTab.test.js` (18), `src/pnl/packagingTabUi.test.js` (8), `src/pnl/packagingBq.test.js` (4), fixture `packagingFixture.js` |

**Small, opt-in changes to shared parts.** Each has a default that keeps the old behaviour, so the other tabs are untouched:
- `SecondBar` takes an optional `slicers` prop, which Packaging uses for its Packaging type and Vendor filters.
- `packagingContext` also returns its `pkgCost` lookup, so the one existing rate logic is reused.
- `loadShared` passes the sales window start through.
- `SignoffBox` reads `signoffCounts` when it is given one.
- `SegmentToggle` and the phone Preview strip take a `tall` option (44 px), which Packaging uses.

### Sections (desktop 1920 / 1366 and phone 360 / 390 / 430)
**a. KPIs.** Apr–Oct 2026, end month Oct (the latest complete month):

| KPI | Value | Definition |
|---|---|---|
| Packaging spend | **₹21.39 Cr** | Every packaging-ledger Purchase line in the period, minus the lines the rules leave out |
| Packaging / unit sold | **₹51.33** | 60-day units, SKUs with a BOM, Oct rates |
| Packaging % of goods | **13.0%** | Sales-weighted |
| Packaging SKUs bought | **264** | In the period |
| Priced from master only | **₹48.5 L** | 46 packaging SKUs; 60-day usage at the master price |

**b. Materials.** 390 packaging SKUs. Columns: type, name, qty and value bought, Oct rate, Sep rate, % change, vendors,
last bought, rate source (Ledger / Master / Override / Missing) and used in N products. Filters: packaging type,
vendor, search.

**c. Rate movement.** Top increases and decreases, Oct vs Sep (54 SKUs moved). A row opens the monthly rate trend:
the drawer on desktop, a bottom sheet on phone.

**d. Cost by product.** A Sub-category / SKU toggle, showing codes, sub-category and category only, never SKU-master
names. Columns: packaging ₹/unit, % of goods, components, units sold 60D, and a ⚑ flag over 30%.

**e. Bought vs used** (changed in the 11 Dec review): **one window for both sides**, shown once on screen. It is
the 60 days ending at the last packaging-ledger date, today **2 Oct – 30 Nov 2026**.
- **Used:** units sold in that window × BOM qty.
- **Bought:** packaging purchases dated in that window. Today that is 561 lines, ₹5.93 Cr, 160 packaging SKUs.
- **No-BOM sales:** sales with no packaging BOM in the same window, shown in a separate line.
- **How "units sold in the window" is read:** a new BigQuery query, `BQ_SQL.salesRange`. It uses the same table and
  statuses as the existing 60-day query, with an end date added, and is cached 6 hours. The window moves only when a
  new packaging upload changes the last ledger date.
- **If it can't be read:** the section says so and shows no table; nothing else on the page depends on it.
- **Results for 2 Oct – 30 Nov** (from the one approved read, Oct rates; screenshots updated):
  - **Coverage:** 7,67,697 units sold. Of those, 13,949 units (₹3.17 Cr, 3.6% of sales ex-GST) have no packaging BOM,
    so they are not in "Used".
  - **289 packaging SKUs in the table:**
    - 93 both used and bought;
    - 129 used but not bought in the window;
    - 67 bought but not used.
  - **Of the 93 on both sides:** 66 bought more than 25% above use, 9 bought more than 25% below.
  - **Biggest "used, not bought":**

    | Packaging SKU | Used in window | Note |
    |---|---|---|
    | Registration card `FR-PRODUCT-REG-CARD-PKG` | 7,53,748 | never in the packaging ledger (see Import below) |
    | Thank-you card `FR-THANK-YOU-CARD` | 7,53,748 | never in the packaging ledger |
    | Mailer 12x16 `FR-12-16-MAILER-PKG` | 1,33,654 | likely mapping: see below |
    | Measure sticker `FR-MEASURE-STICKER-PKG` | 1,12,347 | not bought in the window |
    | Polybag 18x22 `FR-18-22-POLYBAG-PKG` | 65,139 | not bought in the window |
    | Polybag 6x15 `FR-6-15-POLYBAG-PKG` | 54,526 | never in the packaging ledger |
    | Polybag 5x10 `FR-5-10-POLYBAG-PKG` | 49,559 | likely mapping: see below |

  - **Biggest gaps where both sides exist:**

    | Packaging SKU | Bought | Used | Diff |
    |---|---|---|---|
    | Polybag 8x13.5 | 2,99,100 | 1,15,120 | +160% |
    | Polybag 12x16 | 1,74,600 | 4,148 | +4,109% (the mailer mapping below) |
    | Mailer 16x22 | 56,500 | 1,83,116 | −69% |
    | Mailer 22x30 | 1,38,900 | 23,384 | +494% |
    | Mailer 7x16 | 1,86,200 | 90,042 | +107% |

  - **Two mapping issues found by this check** (data only, nothing changed):
    - **12x16 mailer booked onto the polybag SKU.** Tally name "FR - 12X16 MAILER BAG" (1,74,600 in the window) maps to
      `FR-12-16-POLYBAG-PKG`, not `FR-12-16-MAILER-PKG`. Taken together: bought 1,74,600 vs used 1,37,802 (+27%).
      Fix in the SKU mapping sheet.
    - **"FR-5X10+2 POLY BAG"** (40,800 on 23 Oct) is not mapped to any packaging SKU, so `FR-5-10-POLYBAG-PKG` shows
      bought 0.
  - **How to read it:** 60 days is short for items bought in bulk once a quarter. A big "bought more" can be stock for
    later months; "used, not bought" can be stock bought before 2 Oct.

### The production query (Suraj's conditions, 11 Dec)
```sql
SELECT REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[^A-Z0-9-]', '') AS sku_key,
       SUM(CAST(ItemQty AS FLOAT64)) AS qty, SUM(SellingPrice_Exc_GST) AS revenue
FROM `frido-429506.production.fact_all_platform_sales_report`
WHERE OrderDate BETWEEN @start AND @end
  AND Order_Status NOT IN ('Cancelled', 'RTO', 'Return', 'CIR')
  AND masterskucode IS NOT NULL AND TRIM(masterskucode) != ''
GROUP BY sku_key
```
- **Parameters:** `@end` = the last packaging-ledger date (corrected Purchase dates, qty > 0), today 2026-11-30, and
  `@start` = `@end` − 59 days. Both are typed `DATE`. There is **no `CURRENT_DATE()`**, so the text and parameters
  stay the same until a new packaging upload moves the last date. BigQuery's free result cache, and our 6 h cache keyed
  on the window, serve every repeat.
- **Runs only when the Packaging tab is opened** (summary, drill-down, review). Overall, Domestic, Import, In-house, the
  month sign-off (it counts packaging items without sales) and every other page never call it. Unit test
  `packagingBq.test.js`: 0 calls for the four other tabs plus review and sign-off; exactly 1 call when Packaging opens;
  the drill-down reuses it.
- **Bytes billed logged:** every run prints one line,
  `[bq] {"route":"product-cost","query":"salesRange","start":…,"end":…,"bytesBilled":…,"bytesProcessed":…,"cacheHit":…,"ms":…}`,
  in Vercel's function logs.
  - **Honest note:** the other dashboard routes log timings (`[timing]`), not bytes. Only NavAI's audit table stores
    bytes. So this is the first dashboard query that logs bytes billed. I used the same one-JSON-line style.
  - **Capped:** `maximumBytesBilled` = 1 GB, like the other routes' caps. The real cost is 36.7 MB.
- **Cost:** about 36 MB for each new window. The window changes once per packaging upload, so in practice a few reads
  a month.

**f. Vendor spend.** Value and share for each of 49 vendors. The "Same item, 2+ vendors" view lists 77 items; 36 of
them have rates more than 5% apart.

**g. Data health.** For admins and reviewers. The packaging gap lists are **copied** here; they stay on
Overall/Domestic too. On phone this section starts collapsed.

**Same chrome as the other tabs:** the "Preview · not used in P&L" pill, the Calculated time, the tab count
("390 items"), and the skeleton, error and empty states.

**Excel:** one sheet per section, as currently filtered:
- KPIs
- Materials
- Rate movement
- Cost by sub-category or Cost by SKU
- Bought vs used
- Vendor spend
- Same item 2+ vendors

**Drill-down for any packaging SKU:** purchase lines (the month's, or those of the month the rate is carried from), rate
history, products using it with their packaging ₹/unit, and lines excluded in review.
- **Read-only** for anyone who can open the tab.
- **Reviewers** also get the review actions.

## Review & sign-off on Packaging
- **Bar:** "Review · Oct 26", "86 to review · 91 also flagged", progress, Start review, Sign off. The phone has its
  own Review card, a full-screen list and a bottom sheet.
- **Queue:** at packaging-SKU level for the month. It lists **177 SKUs for Oct**.
  - **To review:**
    - rate moved more than 10% vs the previous month;
    - odd rate, or a bulk unit used 1+ per product;
    - two items on one SKU;
    - bought but not in the master;
    - master cost equals a product price;
    - changed after approval;
    - adjusted.
  - **Also flagged:**
    - no purchase for 3+ months;
    - priced from the master only (≥ ₹40);
    - used by a product with packaging over 30% of goods;
    - a bulk unit used only below 1 per product.
  - Reasons are shown as text, as on the other tabs.
- **Drawer:** purchase lines (Exclude), rate history, products using it, Approve / Approve & next, Override rate (from
  and to month, reason required), Undo approval, and the Adjustment log (Undo).
  - **Permission:** admins + `pnl:product-cost:review`, the same as today.
- **Sign-off: option B, as decided on 11 Dec.** Open packaging "to review" items count in the month's sign-off,
  **only for months not already signed off**.
  - **Signed months:** stay signed. Nothing is re-opened, their saved snapshot and `open_items` are untouched, and
    packaging no longer counts for them.
  - **Unsigned months:** product open + packaging open. A non-admin reviewer can't sign off while any are open (the
    message says how many are packaging). An admin can, with a note. `open_items` saves the total.
  - **What each screen shows:**
    - every tab's sign-off box shows the total, e.g. "… still open (incl. 86 packaging)";
    - the Review bar on Overall, Domestic and Import still shows the product counts;
    - the Packaging bar shows the packaging counts.
  - **Where:** `pkgOpenFor` in `api/product-cost.js` (the `signoff` action and the reviewers' summary).
  - **Tests (mock store):**
    - `packagingTab.test.js` "sign-off (option B)": signed month unchanged and refused again (409); unsigned month
      blocked for a non-admin while packaging items are open (403, mentions packaging); admin without a note gets 400;
      admin with a note signs off and `open_items` = product + packaging.
    - A packaging approval lowers the sign-off count by exactly that one item.
    - `reviewSignoff.test.js` updated: a reviewer must approve packaging items too before signing off. After a
      packaging override, the admin's sign-off saves `open_items` = 2: the product plus its packaging SKU.
- **Effects, proven on the snapshot with the mock store.** I overrode `FR-THANK-YOU-CARD` from ₹2.50 to ₹4 for Oct:
  - **Overall:** 1,892 products use it; every one's packaging changed by exactly BOM qty × ₹1.50.
  - **Domestic:** 1,733 products, same result.
  - **Import:** 160 products, same result.
  - **COGS:** moved by ₹1.62 = ₹1.50 + the 8% direct-expense band on packaging (the existing formula).
  - **Every other product row is identical.**
  - The same check is a unit test: `packagingTab.test.js` → "a packaging rate override…".


## Checks
| Check | Result |
|---|---|
| **Overall / Domestic / Import / In-house before (main) vs after (branch)**, same snapshot: every summary, every month's rows, every Data health list | **Identical**: Overall 8,876 rows / 7 months, Domestic 9,866 / 8, Import 792 / 7, In-house none |
| **Channel-wise P&L** | **No file of it changed** (`api/bq.js`, `_pnlAgg.js`, `_bq.js`, `cogs-monthly.js`, `_store_pnl.js`, `_returnComponents.js`, `_sndRates.js`, `PnLPage`, `PnLChannelTab`, `PnLFinancialTable`, `PnLMobileView`, `financialRows`, `pnlUtils`: 0 lines). The `pnl-channel` rule ignores every `pnl:product-cost…` key. A live browser before/after of the P&L numbers needs BigQuery, so it was **skipped** (no live BigQuery). |
| Spend reconciliation (Apr–Oct) | Ledger total ₹21,40,77,860.93 (2,734 Purchase lines, independently summed) − 2 debit-note re-bookings ₹2,17,490 = tab spend ₹21,38,60,370.93. **OK.** Not counted: Debit Note −₹9,35,000 and Purchase lines with qty ≤ 0 (₹42,000). |
| Packaging ₹/unit per SKU vs the other tabs (Oct) | Overall 1,892, Domestic 1,733, Import 160 SKUs compared: **0 mismatches** |
| Response size | Packaging summary **933 KB** (96 KB gzipped) with the Bought vs used table filled (Vercel limit 4.5 MB) |
| Unit tests | **371 / 371** (30 files), incl. the new `packagingBq.test.js` (4: parameters not dates, never called by other tabs or sign-off, one call on Packaging + bytes log line, bad window refused). Updated for the new tab: `pnlAccess.test.js` and `ProductCostPage.test.js` (source lists 4 → 5, counts 18 → 19). "Every grantable tab" goes 55 → 61; it was already failing on `main` (60) because of keys added by other merged work. |
| Build | pass |
| Lint | branch 575 errors = `main` 575 (none added); new files clean |
| Middleware permissions (`scripts/security/check-permissions.mjs`) | **ALL PASS (52 routes / files)** |
| NavAI (`frido-data-connector/scripts/test-page-access.mjs`) | **All checks passed**, including 5 new Packaging-key checks |
| Phone 360 / 390 / 430 (re-run 11 Dec with the table filled) | No page-level sideways scroll (wide tables scroll inside their card, first column pinned, as on the other Packaging tables), **0 tap targets under 44 px**, **0 text under 12 px**, **0 KPI tile texts cut ("…")**, 0 page errors |
| Desktop 1920 / 1366 | 0 page errors, no sideways scroll |

## Access diff: all 54 users (app rule `productCostSources` + server rule `isAllowed(pcSpecsFor(source))`, main vs branch)
| Who | Before | After |
|---|---|---|
| 3 admins (Pranjal Tripathi, Suraj Singh, Tushar Gupta) | Overall, Domestic, Import, In-house | **+ Packaging** (admin-only until granted, as asked) |
| Bhavika Aswani (Overall, Domestic, Import + review keys) | Overall, Domestic, Import | **unchanged** (no Packaging) |
| 50 other users | no Product Cost | **unchanged** |
| Channel-wise P&L, every user | — | **unchanged** |

The old single key `pnl:product-cost` (held by no one today) keeps standing for the **original four** sources only. It
does not open Packaging, in the app or on the server.

**Packaging-only user (invented local mock, key `pnl:product-cost:packaging` only):**
- **Tabs:** sees only the Packaging tab; `/pnl/product-cost/overall` opens Packaging.
- **No review bar and no Data health.**
- **Requests made:** `POST /api/product-cost` with `packaging:summary` only, plus the app-wide `presence` and
  `feedback` calls every user makes. Nothing else fires.
- **Alerts:** `wantsAlerts` is false, so the alert bell fetch never fires.
- **NavAI:** refuses channel P&L, `bq` and `cogs-monthly` for this key.

## Import products and packaging (item 5: reported, not changed)
- **Today:** import SKUs **do** get packaging in their COGS, through the same BOM.
  - **Coverage:** in Oct, **160 of 162** import SKUs have a packaging cost; 2 have no BOM.
  - **Formula:** COGS = landed (goods + duty + freight + CHA) + packaging + band % × (goods + packaging).
  - **Example:** FR-3DEM-B1: goods ₹242.38, landed ₹323.77, packaging ₹22.31, COGS ₹367.25.
- **Packaging % of goods for import SKUs:** "goods" is the goods-equivalent rate (goods only, no duty or freight), the
  Overall rate. For import SKUs (60-day weighted), packaging is **8.4% of goods** but **6.6% of landed**. The tab uses
  goods for every SKU.
- **Bought vs used:** "Used" includes import SKUs' sales × BOM qty. "Bought" counts only the packaging ledger. If
  imported goods arrive already packed by the vendor (box included in the import price), their BOM lines are counted
  as used but never bought here, and the cost is in COGS twice (import price + packaging).

**Evidence:** [`import-bom-packaging.csv`](import-bom-packaging.csv). One row per import SKU × BOM line (Oct): packaging
SKU, type, name, BOM qty, ₹ rate and source, line ₹/unit, ever bought in the packaging ledger (yes/no), number of
ledger lines, last bought date and vendor, plus the SKU's landed cost and packaging/unit.
- **Coverage:** 162 import SKUs; 160 with a BOM, using **795 BOM lines** across **77 packaging SKUs**.
- **Packaging inside import COGS:** about **₹22.3 L a month**. That is the packaging ₹/unit × units sold in the
  fixture's 60 days (4 Oct – 3 Dec), ÷ 60 × 30.
- **Never bought in the packaging ledger:** **20 packaging SKUs, 424 of the 795 lines**, worth **₹4.27 L a month** of
  that. They are priced from the master.
  - Product registration card ("Sticker") and Thank-you card: on 160 import SKUs each.
  - Polybag 6x15: on 46.
  - Mailer 9x13: on 12.
  - Bath-mat insert card and Compression Gloves box: on 8 each.
- **To confirm with the packaging team:** whether these are really added in-house to imported goods (then they belong
  in COGS, but their purchases are booked somewhere else), or come with the vendor's packing (then they should come
  off those BOMs).

### The 20 never-bought packaging SKUs: follow-up (11 Dec, report only, no logic change)
**Where this comes from:**
- The same snapshot and the fixture's 60-day sales (4 Oct – 3 Dec), Oct rates. ₹/month = BOM qty × rate × units sold
  ÷ 60 × 30.
- I searched for similar items in all three ledgers (packaging, domestic, import; Apr–Nov 2026): every name with
  card / sticker / label / manual / insert / polybag / mailer / print, plus each item's own words (thank, regist, 6x15,
  9x13, 4.5x9, commode, wheelchair, nasal, glove, bunion, footrest, foam, bath mat, hot & cold).
- I also checked the manual COGS BOM (`Packaging BOM (5).xlsx`, sheet "Per unit cost": Tally value ÷ qty, **undated**;
  its only dated Tally extract covers Apr 2025 – Mar 2026 and has no card rows).
- I compared the master copies of 20 Oct (`packaging_sku_master.xlsx`) and 6 Dec (`packaging_sku_master (1).xlsx`).

**The CSV now has four more columns,** filled on the 424 never-bought lines: `domestic_skus_with_this_packaging`,
`domestic_rs_per_month`, `master_rate_source`, `similar_items_bought`.

**Are they on domestic BOMs too?** 7 of the 20 are, worth **₹11.0 L/month on domestic** on top of the **₹4.27 L/month on
import**: about ₹15.3 L/month in total, priced at master rates for items never bought in the packaging ledger.

| Packaging SKU | Master ₹ | Import SKUs · ₹/mo | Domestic SKUs · ₹/mo | Similar items bought (rate, last date) |
|---|---|---|---|---|
| Thank-you card `FR-THANK-YOU-CARD` | 2.50 | 160 · ₹1.55 L | 1,733 · ₹6.29 L | "Marketing Inserts" (packaging ledger, **not mapped to any packaging SKU**): ₹1.45, 4 lines, last 20 May 26 · manual COGS BOM "Thank You Card" ₹2.19 (₹59.4 L for 27.1 L cards, undated) |
| Registration card `FR-PRODUCT-REG-CARD-PKG` (master type/name "Sticker") | 1.50 | 160 · ₹0.93 L | 1,733 · ₹3.78 L | "Marketing Inserts" as above · manual COGS BOM "PR Card" ₹0.88 (undated) |
| Travel wheelchair box `FR-IMP-TW-PKG` | 527.00 | 1 · ₹0.99 L | 0 | "Foldable Travel Wheelchair PLUS Packaging" → `FR-IMP-TW-PL-PKG` ₹360.23, last 25 Nov 26 · "Frido Foldable Travel Wheelchair Plus with Bag - PKG" → same SKU ₹510.00, last 23 Sep 26 · manual COGS BOM "Frido Foldable Travel Wheelchair Box" ₹421.75 |
| Polybag 6x15 `FR-6-15-POLYBAG-PKG` | 3.75 | 46 · ₹0.44 L | 35 · ₹0.55 L | No 6x15 in any ledger. Manual COGS BOM "6X15Polybag" ₹3.73. Nearest size: "FR-5X10+2 POLY BAG" (unmapped) ₹3.75, 23 Oct 26 |
| Black size sticker `FR-BLACK-SIZE-STICKER-PKG` | 2.00 | 5 · ₹2.8 K | 50 · ₹27.0 K | Only generic stickers, unmapped: "Stickers" ₹4.80 (100 units, 1 Jul 26), "Frido Dom Stickers." ₹5.00 (450 units, 24 Nov 26) |
| Mailer 9x13 `FR-9-13-MAILER-PKG` | 2.45 | 12 · ₹17.3 K | 8 · ₹0.7 K | No 9x13 in any ledger. Manual COGS BOM "Mailer 9x13" ₹2.45 |
| Price sticker `FR-ALL-PRICE-STICKER-PKG` | 2.00 | 2 · ₹0.3 K | 64 · ₹10.0 K | Only generic, unmapped: "Stickers" ₹4.80 · "Lables" ₹0.31 (45,000, 1 Jul 26) |
| Compression gloves box `FR-OCG-HF-PKG` | 8.63 | 8 · ₹7.8 K | 0 | "Frido Orthotics Compression Gloves Full - Packaging" → `FR-OCG-FL-PKG` **₹8.63** (same as the master), last 27 Nov 26 |
| Bath-mat insert card `FR-ANTI-SLIP-BATH-MAT-INS-CARD-PKG` | 2.00 | 8 · ₹5.0 K | 0 | No card in any ledger (only bath-mat boxes). Manual COGS BOM "User Manual Bath Mat" ₹3.00 |
| Polybag 4.5x9 `FR-4.5-9-POLYBAG-PKG` | 2.00 | 7 · ₹1.6 K | 2 · ₹0 | No 4.5x9 in any ledger. Manual COGS BOM "4.5X9Polybag" ₹2.00 |
| Knee hot & cold manual `FR-KNEE-HOT-COLD-THP-MANUAL-STICKER-PKG` | 5.00 | 1 · ₹1.3 K | 0 | none found |
| Hot & cold belt insert card / manual sticker (2 SKUs) | 1.50 each | 1 · ₹0.3 K each | 0 | none found |
| Heavy-duty commode box `FR-IMP-HDCC-PKG` | 105.43 | 1 · ₹0.2 K | 0 | "Commode Chair- Wide - Packging" → `FCC100-N-PKG` ₹109.25, 1 Jun 26 · "Frido Regular Commode Chair Box" → `FR-IMP-CC-PKG` ₹102.10, 19 Oct 26 |
| Carbon Fiber wheelchair warranty card `FR-CFEW-WARRANTYCARD-PKG` | 3.00 | 2 · ₹63 | 0 | Manual COGS BOM "Warranty Card 1 / 2" ₹1.80 / ₹1.90 |
| Carbon Fiber wheelchair manual `FR-CFEW-MANUALCARD-PKG` | 5.00 | 1 · ₹55 | 0 | Manual COGS BOM "Manual Carbon Fiber XElectric Wheelchair" **₹25.00**, 5× the master |
| ErgoLift footrest box, Nasal strips box, Bunion corrector box, VGC foam set (4 SKUs) | blank | 1–4 each · ₹0 | 0 | **No rate at all, so ₹0 in COGS today.** Nasal strip packs bought under other SKUs (`FR-NS-P-PACK-2-PKG` ₹3.70, 27 Oct; `FR-NS-PKG-PACK-2` ₹9.12, 22 Jul); nothing for the other three |

**What rate is used today, and where it came from:**
- **The rate:** every one of the 16 priced SKUs uses the **packaging master** `cost_per_unit`. That is the SharePoint
  packaging master sheet, copied to `packaging_sku_master` every hour.
- **Where it came from:** the sheet records **no vendor and no remark** for any of them.
  - **When it was entered:** all were blank in the 20 Oct copy except Mailer 9x13 (then ₹2.50), so the rates were
    typed in between 20 Oct and 6 Dec.
  - **Likely source for three:** the manual COGS BOM's undated per-unit sheet, which matches exactly for Mailer 9x13
    (₹2.45), Polybag 4.5x9 (₹2.00) and Polybag 6x15 (₹3.73 → ₹3.75). I couldn't find a source for the rest.
  - **Not from the Unicommerce item master:** its packaging "Cost Price" is a placeholder (mostly ₹10), as noted on
    5 Dec.

**What this suggests (for your decision, not acted on):**
- **Thank-you and registration cards** (₹12.5 L/month across import + domestic) are the money.
  - They were bought in the past (the manual COGS BOM shows ₹59 L of thank-you cards).
  - In FY 26-27 the only matching line is "Marketing Inserts" (94,700 units, ₹1.45, last May), and it isn't mapped to
    any packaging SKU.
  - So they are probably booked outside the three purchase ledgers (e.g. a marketing / printing expense ledger) or
    bought rarely in bulk. Worth asking accounts where card purchases go.
- **The registration card's master type and name are "Sticker"**, so it reads as a sticker everywhere.
- **The 4 box SKUs with no rate are ₹0 in COGS today.** Nasal strips probably use the pack boxes already bought under
  other SKUs (a BOM mapping question).

## Decided by Suraj in review (11 Dec)
- Bought vs used on one window (above).
- Sign-off **option B** (above).
- Shorter phone KPI wording: Spend / Per unit sold / % of goods / SKUs bought / Master-priced, with subtitles like
  "Apr–Oct" and "46 SKUs · 60 days". Nothing is cut at 360 px.
- Evidence for import packaging (above).
- **Second round (11 Dec):**
  - One BigQuery read for the real "Used" numbers (done: 36.7 MB, saved locally).
  - The production query is OK with conditions, all met above: Packaging tab only, end date as a parameter, bytes
    billed logged, SQL shown.
  - Import BOMs not decided yet; follow-up evidence for the 20 never-bought packaging SKUs (above).

## Decisions made without Suraj (each changes nothing on the existing tabs, Channel-wise P&L or anyone's access)
1. **Old single key → original four sources only.** Packaging is new, and the rule was "no one gains access".
2. **Packaging approvals stored as `PKG:<key>`** in the same approvals table, so they can never collide with a product
   SKU or change the product queue and sign-off counts.
3. **Review levels.** To review / Also flagged as listed above.
   - **Also flagged:** "used by a product > 30%" and "master-only" (unless it equals a product price), so the
     to-review list stays focused (86 vs 177).
4. **Sign-off from Packaging runs the existing sign-off** (option B included), the same as from Overall.
5. **KPI tiles cover all packaging.** Filters apply to the tables and the Excel; the strip says so. This avoids a KPI
   that silently changes meaning.
6. **Bought vs used, when the window's sales can't be loaded:** the section says so and hides its table rather than show
   numbers from a different window. Everything else still loads.
10. **Option B on the Overall / Domestic / Import Review bar:** the bar keeps the product counts; only the sign-off box
    shows the total including packaging, so the bar's progress still means products.
7. **"% of goods" uses the Overall goods-equivalent rate,** the same for domestic and import SKUs.
8. **Shared components get opt-in props** (see "What was built"), never a changed default.
9. **The "every grantable tab" count test set to 61**, the real count. It already failed on `main` (expects 55, gets 60).

## Skipped (would need a rule broken)
- **Live browser before/after of Channel-wise P&L numbers:** needs live BigQuery. Covered instead by 0 changed lines in
  every Channel-wise P&L file.
- **Real `pc_review_*` tables:** mock store only, as instructed.

## Screenshots (`docs/product-cost/packaging-tab/`, local preview on the snapshot)
Desktop 1920: [top](packaging-tab/desk-1920-1-top.png) · [cost by product](packaging-tab/desk-1920-4-pkg-products.png) ·
[bought vs used](packaging-tab/desk-1920-5-pkg-bought-used.png) · [Data health](packaging-tab/desk-1920-6-pc-gaps.png) ·
[packaging SKU drawer](packaging-tab/desk-1920-7-sku-drawer.png) · [review bar](packaging-tab/desk-1920-8-review-bar.png) ·
[review queue](packaging-tab/desk-1920-9-review-queue.png) · [review drawer](packaging-tab/desk-1920-10-review-sku.png) ·
[override form](packaging-tab/desk-1920-11-override-form.png)

Laptop 1366: [top](packaging-tab/desk-1366-1-top.png) · [rate movement + vendors](packaging-tab/desk-1366-3-pkg-movement.png)

Phone 360: [top](packaging-tab/phone-360-1-top.png) · [materials](packaging-tab/phone-360-2-pkg-materials.png)

Phone 390: [top](packaging-tab/phone-390-1-top.png) · [by product](packaging-tab/phone-390-4-pkg-products.png) ·
[rate trend sheet](packaging-tab/phone-390-6-movement-sheet.png) · [review list](packaging-tab/phone-390-7-review-list.png) ·
[review sheet](packaging-tab/phone-390-8-review-sheet.png)

Phone 430: [top](packaging-tab/phone-430-1-top.png) · [bought vs used](packaging-tab/phone-430-5-pkg-bought-used.png)

Packaging-only user (mock): [1366](packaging-tab/member-1366-packaging-only.png)

## Open questions
1. **Import BOMs** (still open): for the 20 packaging SKUs never bought in the packaging ledger, are they added by Frido
   or vendor packing? The follow-up above suggests the cards are bought but booked outside the three ledgers. Accounts
   can say where card purchases go.
2. **Mapping fixes found** (data, for the mapping sheet; nothing changed):
   - "FR - 12X16 MAILER BAG" maps to the 12x16 **polybag**;
   - "FR-5X10+2 POLY BAG" and "Marketing Inserts" are not mapped to any packaging SKU.
3. **Master rates with no source:** 16 packaging SKUs priced only from the master, with no vendor or remark. The
   Carbon Fiber wheelchair manual is ₹5 in the master vs ₹25 in the manual COGS BOM. Also 4 box SKUs have no rate
   (₹0 in COGS).

## NavAI
No connector code change. `docs/NAVAI_PRODUCT_COST_ACCESS.md` and `test-page-access.mjs` are updated; there is no
new metric in NavAI. **Nothing to redeploy for this key.**
