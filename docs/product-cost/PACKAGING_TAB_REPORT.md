# Product Cost Analysis → Packaging tab: report

Branch `feat/pc-packaging-tab` (worktree `C:/wt-pc-pkg`, from `origin/main` `e094e228`). **Not pushed, not merged.**
Plan: [`PACKAGING_TAB_PLAN.md`](PACKAGING_TAB_PLAN.md).

## Data used for every check
- **One read-only pull** from Supabase, which Suraj OK'd on 11 Dec. It was a `SELECT` inside a `READ ONLY`
  transaction. `.env` was loaded only inside the node script and never printed, viewed or copied.
  - Tables: the three purchase ledgers, `packaging_sku_master`, `packaging_bom`, `product_cogs_monthly`,
    `pc_review_adjustments` (0 rows), `user_permissions` and `user_profiles`.
  - Saved to `C:/wt-pc-pkg-data/`, outside the repo, so it can never be committed.
- **BigQuery side:** the fixture `_pc_tools/bq-fixture.json` (3 Dec copy). No BigQuery query was run.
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
| Tests | `src/pnl/packagingTab.test.js` (16), `src/pnl/packagingTabUi.test.js` (8), fixture `packagingFixture.js` |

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
- **⚠ The "Used" numbers are not in this report.** The saved BigQuery fixture only has "last 60 days to 3 Dec", not
  2 Oct – 30 Nov, and live BigQuery is not allowed in local checks. The local screenshots show the "could not be
  loaded" message for that reason. **One BigQuery read (about 38 MB) would fill them in.** Say if you want it.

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
| Response size | Packaging summary **912 KB** (Vercel limit 4.5 MB) |
| Unit tests | **367 / 367** (29 files). Updated for the new tab: `pnlAccess.test.js` and `ProductCostPage.test.js` (source lists 4 → 5, counts 18 → 19). "Every grantable tab" goes 55 → 61; it was already failing on `main` (60) because of keys added by other merged work. |
| Build | pass |
| Lint | branch 575 errors = `main` 575 (none added); new files clean |
| Middleware permissions (`scripts/security/check-permissions.mjs`) | **ALL PASS (52 routes / files)** |
| NavAI (`frido-data-connector/scripts/test-page-access.mjs`) | **All checks passed**, including 5 new Packaging-key checks |
| Phone 360 / 390 / 430 | No page-level sideways scroll, **0 tap targets under 44 px**, **0 text under 12 px**, **0 KPI tile texts cut ("…")**, 0 page errors |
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

## Decided by Suraj in review (11 Dec)
- Bought vs used on one window (above).
- Sign-off **option B** (above).
- Shorter phone KPI wording: Spend / Per unit sold / % of goods / SKUs bought / Master-priced, with subtitles like
  "Apr–Oct" and "46 SKUs · 60 days". Nothing is cut at 360 px.
- Evidence for import packaging (above).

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
- **Real "Used" numbers for Bought vs used (2 Oct – 30 Nov):** need one live BigQuery read, which is not allowed in
  local checks. The code path is tested on the fixture; one read (about 38 MB) would fill the numbers.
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
1. **Allow one BigQuery read** (about 38 MB) to fill the real "Used" numbers for 2 Oct – 30 Nov in this report?
2. **Import BOMs:** for the 20 packaging SKUs never bought in the packaging ledger (registration card, thank-you card,
   Polybag 6x15 and others), are they added by Frido (keep them, find where they are booked) or vendor packing (take
   them off the import BOMs)?
3. **New BigQuery query in production:** "units sold in the window" adds one query of about 38 MB, cached 6 hours per
   window. OK?

## NavAI
No connector code change. `docs/NAVAI_PRODUCT_COST_ACCESS.md` and `test-page-access.mjs` are updated; there is no
new metric in NavAI. **Nothing to redeploy for this key.**
