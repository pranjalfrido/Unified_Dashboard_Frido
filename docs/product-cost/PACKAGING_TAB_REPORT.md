# Product Cost Analysis → Packaging tab: report

Branch `feat/pc-packaging-tab` (worktree `C:/wt-pc-pkg`, from `origin/main` `e094e228`). **Not pushed, not merged.**
Plan: [`PACKAGING_TAB_PLAN.md`](PACKAGING_TAB_PLAN.md).

## Period rules + restyle to match Domestic (12 Dec 2026, branch `feat/pc-packaging-period`)

Worktree `C:/wt-pc-pkg3`, from `main` `2761d1ff`. **Not pushed, not merged.** Both prompts are on this one branch,
the restyle on top of the period rules (Suraj's note). All checks below ran on the 11 Dec snapshot + BigQuery fixture:
no live BigQuery, no writes, mock review store.

### Why Packaging showed Oct, not Nov
Packaging used Overall's end month, and Overall stops at the latest month every source has complete (Oct, because
import data ends 1 Nov). The packaging ledger runs to 30 Nov. Packaging now takes **exactly the picker range**: with
no month picked, the end is the month before today (IST), so Apr–Nov on 12 Dec. There is no cap. A month with no
packaging purchase lines says "no packaging purchases" on the card and in the month picker; a month whose last
ledger date is before month-end says "partial · to <date>". Overall / Domestic / Import keep their own rule.

### Window of every Packaging number, next to Domestic

| Packaging | Window | Domestic equivalent (same window) |
|---|---|---|
| Tile **Packaging spend · Nov** | Nov ledger (Purchase lines, ex-GST, less left-out), ▲/▼ vs Oct, or "May be incomplete" (follow-up 1); sub = **Apr–Nov range total**; sparkline = each month of the range | Purchase spend · Nov (vs prev, sparkline over range) |
| Tile **Packaging / unit sold** | Nov rates × BOM qty, weighted by units sold in the last 60 days; vs Oct rates | COGS / unit vs Oct |
| Tile **Packaging % of goods** | Same basis, ÷ goods rate; vs Oct (pts) | COGS % price (sales-weighted, 60 days) |
| Tile **Packaging SKUs bought** | Nov, vs Oct; sub = **Apr–Nov: N of M** | SKUs costed |
| Tile **Master-priced** | Nov: ₹ at master cost × 60-day use, vs Oct | Value mapped (end month) |
| Tile **Rate moved · Nov** | SKUs whose rate changed Nov vs Oct | — (Domestic shows this in Cost movement) |
| Review bar | Nov (end month), as before | Review · Nov |
| Where packaging money goes | Each month of Apr–Nov; By type / By vendor (top 6 + others) + "Not in any BOM" + "Not mapped" | Where the money goes (each month of the range) |
| Needs attention | Nov (end month); over-bought line uses the 60-day window | Needs attention · Nov |
| Explorer: Qty bought, Value bought, Rate, vs prev, Rate source, Vendors, Last bought | The explorer's month (default Nov; month picker, as Domestic) vs the month before | SKU cost explorer (month picker) |
| Explorer: Used in, Used 60d | BOM today; BOM qty × units sold in the last 60 days | Sales 60d |
| Explorer: **Range total** (on by default) | Apr–Nov value bought | — (kept from the period-rules prompt) |
| Rate movement | Nov vs Oct; ₹ / month = change × units used a month | Cost movement · Nov vs Oct |
| Vendor savings (+ its Vendor spend tab) | Apr–Nov, saving ÷ 8 months; like-for-like items only (follow-up 2) | Vendor savings · Apr–Nov |
| Packaging cost by product | Nov rates, 60-day units (identical ₹ / unit to Overall / Domestic / Import) | — |
| Bought vs used | Its own 60 days ending at the last packaging-ledger date (stated on the card) | — |
| Data health | All uploaded months (unchanged) | Data health |
| Excel | Each sheet's row 1 states its window, row 2 the month cover; data from row 4. Cost explorer sheet also has Apr–Nov qty / value | Excel |

The range total appears only on the Spend and SKUs-bought tiles, the explorer's Range total column, and Vendor
savings, which is where Domestic shows range figures.

### Restyle (Domestic's own components, not copies)
Desktop: `KpiTiles` (6) → `ReviewBar` → `DRow` 2fr/1fr [`StackBars` + `DLegend` + `Seg` | `AttentionCard`] →
explorer in the `SkuTable` pattern (Type / SKU, Expand all, month `Dropdown`, Columns ▾ saved per browser, chips,
sticky header + total row; a row opens the read-only drawer) → `DRow` [Rate movement (`MovementList` style, Type / SKU,
Increases / Decreases) | `VendorSavings`] → `DRow` [Cost by product | Bought vs used + chips] → `DataHealth`.
Clicking an attention line sets an explorer chip and scrolls to it.
The separate Vendor spend table is removed. Its content is now in "By vendor" (money chart) and in Vendor savings →
Vendor spend tab (names that differ only by suffix or case are shown once, with the spellings).
`VendorSavings` got two optional props (`levels`, `groupNoun`) so it can say "Type" and "types". Domestic passes
neither, and its render and numbers are unchanged (parity below).
Phone: the same order as Domestic phone: compact review row → trend card with 6 tiles → Needs attention (View all) →
explorer row cards (chips, range total on each row) → Rate movement → Vendor savings → Cost by product → Bought vs used
→ Data health mini cards.

### Checks (snapshot, `now` = 12 Dec 2026 → Apr–Nov, end Nov)
| Check | Result |
|---|---|
| Nov KPI vs Nov ledger | ledger ₹2,27,58,940 (257 lines), left out ₹0 → tile ₹2,27,58,940 ✔ |
| Oct (the "vs" month) | ledger ₹4,63,16,829.70 → ₹4,63,16,829.70 ✔ (Nov −50.9%) |
| Range total vs ledger | ledger ₹23,68,36,800.93 (2,991 lines) − left out ₹2,17,490 (Jul, 2 lines) = ₹23,66,19,310.93 = tile ✔ (same as main's Apr–Nov spend) |
| Each month Apr–Nov | ledger − left-out = chart bar, all 8 ✔; type / vendor / no-BOM splits add up to each bar (residual 0) |
| Not counted as spend | Debit Note −₹9,36,290; Purchase lines with qty ≤ 0 ₹42,000 (as before) |
| Packaging ₹/unit vs other tabs | Domestic Nov 1,742 SKUs, Domestic Oct 1,733, Import Oct 160, Overall Oct 1,892: **0 mismatches** |
| Overall / Domestic / Import / In-house | summary, rows, gaps **identical** to main (`parity.mjs`) |
| Review queue + sign-off counts Sep / Oct / Nov | **identical** to main (`rq.mjs`) |
| Tests | full suite 387 / 387 (32 files); packaging server 25 (like-for-like rule, aliases, may-be-incomplete), UI 9 (laptop 1366/1920, phone 390/360) |
| Build / lint | build OK; ESLint 74 findings = main, none new |
| Permissions / NavAI | `check-permissions` ALL PASS (52); `test-navai-access` and connector `test-page-access` all pass |

New server action `pkgRows` (explorer month other than the end month) sits behind the same packaging permission and
month check as the other packaging actions; a test covers the whitelist.

### Follow-up changes (Suraj, 12 Dec)
1. **"May be incomplete" month.** A month whose packaging purchase-line count is under 70% of the average of the 3
   months before it (months with lines) is flagged (`packagingCoverage`, `INCOMPLETE_SHARE = 0.7`). This reuses
   Domestic's partial-month field: the amber note on a tile replaces its sub-line, as Domestic does for a partial month.
   - **Tiles:** Spend, SKUs bought and Rate moved count bookings, so they show **"May be incomplete"** instead of a ▲▼ change.
     Per unit, % of goods and Master-priced are rate × 60-day units, so they keep their change.
   - **Cover note:** the line above the tiles gives the counts.
   - **Month picker:** "Nov 26 · may be incomplete".
   - **Bars:** "Nov 26*", with "* Nov 26 may be incomplete" in the card note.
   - **Explorer note:** "(may be incomplete)".
   - **Phone:** the trend card shows "— vs prev · May be incomplete".
   - **On the snapshot only Nov 26 is flagged:** 257 lines vs an average of 438 (Aug–Oct 394 / 438 / 483). Every other
     month Apr–Oct is above 70%.
2. **Vendor savings.** An item counts only when its highest rate is at most 2× its lowest **and** the cheapest vendor
   bought at least 10% of its qty (Apr–Nov).
   - Items with rates **more than 2× apart** go to **"Check: likely a different item or unit"**: a Needs attention line
     that opens a drawer (phone: a sheet) with each vendor's qty, share and rate, plus the Excel sheet "Vendor rate check".
   - Items within 2× whose cheapest vendor bought under 10% are just **left out of the saving**, not listed in Check.
   - Rule: `likeForLike()` in `api/_packagingTab.js`; tests cover the 2× and 10% edges.

   | Apr–Nov, ₹ per month | Saving | Items |
   |---|---|---|
   | Before the rule | **₹13,39,989** (₹13.40 L) | 52 multi-vendor items |
   | **After the rule** (Vendor savings card) | **₹2,20,927** (₹2.21 L) | 31 with a saving (+ 5 at the same rate) |
   | Moved to "Check" (rates > 2× apart) | ₹10,72,002 | 10 |
   | Left out, not in Check (within 2×, cheapest lot < 10%) | ₹47,060 | 6 |

   ₹2,20,927 + ₹10,72,002 + ₹47,060 = ₹13,39,989. Before the alias (item 3) the totals were
   ₹13,40,003 and 53 items: one item's two "vendors" were both Asul, so it no longer has 2+ vendors.

   All 10 items moved to "Check" (saving / month they would have added; Apr–Nov qty @ rate):

   | # | Packaging SKU | Type | High ÷ low | Cheapest share | Saving / mo | Vendors |
   |---|---|---|---|---|---|---|
| 1 | FR-UCWSC-PKG | Corrugation | 2.62× | 1.8% | ₹4,14,870 | Shree Siddhivinayak Packaging Industries 1,950 @ ₹19.59; Best Pack 99,100 @ ₹49.88; Sterling Corraflex India LLP 10,000 @ ₹51.27 |
| 2 | FR-UCBU-PKG | Corrugation | 2.22× | 0.9% | ₹3,02,177 | Shivshambho Packaging 950 @ ₹20.00; Sterling Corraflex India LLP 10,200 @ ₹40.50; Best Pack 90,592 @ ₹44.38 |
| 3 | FR-OLSC-POUCH-PKG | Pouch | 6.32× | 9.2% | ₹2,49,975 | Anvita Enterprises (Mumbai) 2,000 @ ₹19.00; Asul Mg Creative Private Limited 19,800 @ ₹120.00 |
| 4 | FR-ULMT-30-PKG,FR-ULMT-36-PKG | — | 2.13× | 24.8% | ₹52,717 | Best Pack 1,460 @ ₹84.21; Sterling Corraflex India LLP 4,435 @ ₹179.30 |
| 5 | FR-KP-PKG | Corrugation | 2.91× | 19.1% | ₹26,737 | Shree Siddhivinayak Packaging Industries 2,800 @ ₹9.45; Best Pack 11,850 @ ₹27.50 |
| 6 | FR-IMP-HDFW-N-PKG | Corrugation | 4.67× | 66.3% | ₹10,024 | Kedarnath Packaging 393 @ ₹109.25; Superpacks Business Solutions Private Limited 200 @ ₹510.22 |
| 7 | FR-UCWSC-PACK-5-PKG | — | 2.05× | 53.8% | ₹6,313 | Best Pack 1,170 @ ₹47.75; Bhairavnath Packaging Solutions 1,005 @ ₹98.00 |
| 8 | FR-370-750-POLYBAG-PKG | Polybag | 15.69× | 99.8% | ₹3,189 | Yash Enterprises-Cr 96,865 @ ₹10.20; Om Sairam Industries 170.3 @ ₹160.00 |
| 9 | FR-KTNP-PKG | Corrugation | 8.73× | 98.3% | ₹3,188 | Best Pack 14,150 @ ₹13.75; Asul Mg Creative Private Limited 240 @ ₹120.00 |
| 10 | FR-FFNM-PKG | Corrugation | 2.15× | 50.6% | ₹2,812 | SHRIJI PACKAGING SOLUTION PRIVATE LIMITED 1,050 @ ₹19.05; Best Pack 1,025 @ ₹41.00 |

   Left out but not in Check: FR-UCNP-PKG (₹13,179, 1.02×, 9.4%); FR-MB-PKG (₹10,426, 1.13×, 7.7%); FR-PRI-DT-100-150-500-LABLE-PKG (₹8,831, 1.02×, 7.0%); FR-MOB-01-920-440-730-PKG (₹8,437, 1.01×, 2.3%); FR-TNP-PVC-POUCH (₹6,187, 1.03×, 6.5%); FR-HRX-BFSS-BAG-PKG (₹0, 1.00×, 7.7%).
   Largest items still counted: FR-OCVP-PKG ₹59,775 (1.75×, cheapest 37.8%) and FR-HP-PKG ₹59,052 (1.13×, 29.7%).
3. **Vendor aliases.** New editable list `src/config/packagingVendorAliases.js`, following the same pattern as the
   stockist list in `src/config/productCostVendors.js`. It starts with "Asul Mg" → "Asul Mg Creative Private Limited".
   - **Display and grouping only:** Vendor savings, By vendor, Vendor spend and the vendor filter. Ledger lines keep the
     booked name, and no other tab reads the list.
   - **Snapshot:** all 3 spellings ("Asul Mg Creative Private Limited", "Asul Mg", "ASUL MG CREATIVE PVT LTD") now show as
     one vendor at ₹1.85 Cr Apr–Nov. The tab lists 45 vendors (was 46).
4. **Explorer footer.** "₹19.6 L of packaging purchases not mapped to a packaging SKU — see Data health" (₹19,58,622 in
   Nov), for the explorer's month. "See Data health" scrolls to Data health. Users without review access have no Data
   health card, so for them the pointer is left off. The phone explorer card has the same line.

### Other notes
- **Explorer total vs Spend tile:** the explorer counts mapped lines only (₹2.08 Cr in Nov). The tile adds the unmapped
  ₹19.6 L (item 4). Domestic's table works the same way.
- **Phone Vendor savings wording:** its "View all" text still says "sub-categories" in one place. That text belongs to
  Domestic's phone component, so I left it to keep Domestic identical.

### Screenshots (`docs/product-cost/packaging-tab/period-restyle-1212/`, Domestic left, Packaging right)
`side-1920-{1..4}.jpg`, `side-1366-{1..6}.jpg`, `side-390-{1..8}.jpg`, `side-360-{1,2}.jpg`, `side-430-{1,2}.jpg`, `vcheck-{1366,390}-{1-attention,2-list}.jpg` (the Check list).
Full-size PNGs are in `C:/wt-pc-pkg-data/shots-side`.

### NavAI
Nothing to update. NavAI has no Product Cost tool, and the Overall / Domestic / Import numbers are identical.
(`ENDPOINT_MAP.md` line 158 lists the Product Cost keys without `packaging`. That predates this branch: it is only
wording, so add it the next time the connector is redeployed.) No canary redeploy is needed for this branch.

## Fixes + phone redesign after PR #145 (12 Dec 2026)
Branch `fix/pc-packaging-phone` (worktree `C:/wt-pc-pkg2`, from `origin/main` `89d8f13a`). **Not pushed, not merged.**
No BigQuery reads, no Supabase reads or writes, no test users: everything below runs on the 11 Dec snapshot, the 3 Dec
BigQuery fixture and the saved 2 Oct – 30 Nov window read, all in `C:/wt-pc-pkg-data/` (outside the repo).

### A1. Bought vs used showed Used = 0 on production: cause and fix
- **Cause (verified offline against the installed library, `@google-cloud/bigquery` 8.3.1):** the dates went to
  BigQuery as plain strings typed `DATE`. This library drops such a value:
  `BigQuery.valueToQueryParameter_('2026-10-02', 'DATE')` → `{"parameterType":{"type":"DATE"},"parameterValue":{}}`.
  So `@start` / `@end` were NULL, `OrderDate BETWEEN NULL AND NULL` matched 0 rows with no error, and an empty result
  counted as "loaded". That is why every SKU showed Used 0 and the banner said "0 units (₹0, — of sales)".
  - My 11 Dec `bq` CLI read worked because the CLI encodes dates itself. The unit test faked `createQueryJob`, so it
    never ran the library's encoding. That gap is now closed (test below).
  - The Vercel log line has not been pasted yet. With this cause it should show `bytesBilled` at the 10 MB minimum
    and nothing in `rows`. The new log line includes `rows`, so the next one will show the count.
- **Fix (`api/product-cost.js`):**
  - The dates are now passed as `BigQuery.date(start)` / `BigQuery.date(end)`, still typed `DATE`. The library then
    sends `parameterValue: { value: '2026-10-02' }`.
  - A window read that comes back with no SKU rows now throws. It is not cached, and the tab says "could not be
    loaded", never zeros.
  - A tab built without the window's sales is not kept, so the next open tries again.
  - The `[bq]` log line now also logs `rows`.
- **Tests:**
  - `packagingBq.test.js` now runs the real `BigQuery.valueToQueryParameter_` on the parameters sent and checks that
    the date value is present. It fails on the old code.
  - New `packagingBqEmpty.test.js`:
    - 0 rows → `salesLoaded: false` and no Used rows;
    - rows with no SKU key → same;
    - query error → same;
    - the next good read is not blocked by a cached failure.

### B. Desktop / shared fixes
| # | Fix | Where |
|---|-----|-------|
| 2 | Data health "Packaging over 30% of goods" on this tab is now built from the Cost by product list (end month, Overall goods rate, every SKU with a BOM). Card = table: **72 = 72** on the snapshot (production showed 57 vs 70). The card scope says so; the table header adds the month. Overall / Domestic keep their own list. The review queues and sign-off counts don't use this list, so they are unchanged. | `highShareOf` in `api/_packagingTab.js`; `packagingRun` |
| 3 | Components column: "4 items" (count of the shared BOM's lines) instead of "one BOM — open for lines" | `compText` |
| 4 | Vendor names that differ only by a creditor suffix, spacing, case, dots or Pvt/Private, Ltd/Limited are shown as one vendor in Vendor spend, "Same item, 2+ vendors", the Vendor filter and the Materials vendors column. The display name is the spelling with the most purchase value. Hover (desktop) or tap (phone) shows the spellings; the Excel has a "Booked as" column. Display only: ledger lines and the drill-down keep the name as booked. Snapshot: Yash Enterprises-Cr ₹3.74 Cr + Yash Enterprises - Creditor ₹82.6 L → one row of ₹4.56 Cr. **"Same item, 2+ vendors" drops from 36 to 30**, because 6 of those items were one vendor under two spellings. | `vendorKey`, `vendorGroups` |
| 5 | Search placeholder "Search SKU" (the screen-reader label stays "Packaging SKU or name") | `ProductCostPackaging.jsx`, `pcDesk.jsx` |
| 6 | Vendor spend list fills its card to Rate movement's height; 300 px when the row stacks below 1280 px | `PTable fill` |
| — | Review drawer and phone text now match sign-off option B. They used to say "packaging items don't block it". | |

### C. Phone (≤ 600 px) redesign
Built per `MOBILE_DESIGN_SYSTEM.md` and mockups `mobile-1…3`, using the same row-card pattern as the other Product Cost
phone tabs. The new sections are in `src/pnl/pcPhonePkg.jsx`.
- **Order:**
  - Preview strip (one line);
  - KPIs: **6 tiles in 2 × 3**, adding "Rate moved · 54 SKUs · Oct vs Sep";
  - Review: one compact row card, "Review · Oct 26 · 0/86 ▸" with a 4 px progress bar, which opens the review list;
  - the sections, then Data health.
- **Lists:** each shows its top 8 rows plus "View all (N)". That opens the full list with search, sort chips and
  filter chips. I used `FullScreenList`, which the other Product Cost phone tabs use for "Show all", rather than a new
  bottom-sheet list.
  - **Materials:**
    - line 1: SKU, with value bought on the right;
    - line 2: name · type;
    - line 3: "Oct ₹119.00 · ▲17.2% · 8 products · Ledger".
    - Filters: by type.
  - **Rate movement:**
    - line 1: SKU + "₹142.73 → ₹167.26";
    - line 2: name + ▲% pill + **₹ impact / month**. Impact = rate change × units used a month, where units used =
      BOM qty × units sold in the last 60 days ÷ 2 (new `materials.useMonth`).
    - Sorted by impact; Increases / Decreases toggle and filter.
  - **Cost by product:**
    - line 1: sub-category or SKU + ₹/unit;
    - line 2: category · N SKUs + "% of goods" pill (red ⚑ over 30%);
    - thin bar for % of goods; a red "⚑ N of M SKUs over 30%" line where it applies.
    - Tap opens the BOM lines sheet.
  - **Bought vs used:**
    - line 1: SKU + difference % pill;
    - line 2: "Used 1.2 L · Bought 3.0 L" with a two-segment bar.
    - Chips: Over-bought / Under-bought / Not used / Not bought.
  - **Vendor spend:**
    - line 1: vendor + value;
    - share bar with %;
    - line 2: "N packaging SKUs · N lines · 2 spellings".
    - Tap shows the spellings. A chip switches to "Same item, 2+ vendors".
  - **Data health:** the top 4 checks as mini cards (₹ at stake · count · where to fix), plus "View all 11", with the
    same lists as desktop. Gap items are shown as rows, not a table.
- **Header (opt-in props, Product Cost only; other pages unchanged):**
  - The active source chip scrolls clear of the right-hand fade. There is now room after the last chip.
  - On Packaging the title reads "Product Cost ▾ Packaging" in full. To make room, the month pill is compacted at
    375 px and up, and is a calendar icon below 375 px; its screen-reader label still gives the months.
- **Measured at 360 / 390 / 430:**
  - no page sideways scroll and 0 tables in the sections;
  - card radius 16 px, tiles `#f4f3ef`;
  - 0 tap targets under 44 px and 0 text under 12 px;
  - **0 numbers cut with "…"** (the check looks at every truncated element containing a digit or ₹);
  - no empty block at the end.
- Long SKU codes now wrap instead of being cut. The "View all" titles are shortened so the count is never cut.

### D12. FR-MOB-01-920-440-730-PKG "Shipment Box" (report only, no change)
- **Ledger lines, Apr–Oct 26:** 199 lines, 83,004 boxes, **₹1.17 Cr**.
  - Booked under two Tally names, both mapped to this SKU:
    - "Shipment Box": 196 lines, 81,389 boxes, ₹1.15 Cr;
    - "5 PLY CORRUGATED BOX": 3 lines, 1,615 boxes, ₹1.66 L.
  - Vendors:
    - Bhairavnath Packaging Solutions: 170 lines, ₹1.01 Cr;
    - Sterling Corraflex: 13 lines, ₹8.1 L;
    - Shivshambho Packaging: 9 lines, ₹4.3 L;
    - Best Pack: 7 lines, ₹2.9 L.
  - Every line is in "Nos".
- **Per month:**

  | Month | Lines | Boxes | Value | Rate |
  |-------|-------|-------|-------|------|
  | Apr | 26 | 12,812 | ₹15.0 L | ₹117.02 |
  | May | 27 | 11,095 | ₹15.9 L | ₹142.93 |
  | Jun | 33 | 15,265 | ₹21.7 L | ₹142.06 |
  | Jul | 33 | 14,800 | ₹20.9 L | ₹141.21 |
  | Aug | 37 | 12,021 | ₹17.0 L | ₹141.29 |
  | Sep | 17 | 9,004 | ₹12.9 L | ₹142.73 |
  | Oct | 26 | 8,007 | ₹13.4 L | ₹167.26 |

  - **Average ₹16.7 L / month**, about 11,900 boxes a month.
  - Line rates range from ₹51.38 to ₹188.
- **What it is used for: the ledger does not say.** The packaging ledger has no narration or cost-centre column; it
  only has name, vendor, voucher, qty, value and unit. What the data does show:
  - It is not in the packaging master (hence no type). It is in no BOM, so it is in no product's COGS today.
  - At about 11,900 a month it is around 3× the Mobility units sold. The 3 Dec fixture has about 4,000 a month across
    the 94 Mobility SKUs with a BOM, and each of those already has its own box in its BOM.
  - So it is probably an outer or shipping carton (920 × 440 × 730 mm by its code) used across dispatches, not one
    box per product.
  - Ops or accounts should confirm what it is used for and whether it belongs in COGS.

### D13. Ultimate Car Neck Rest Pillow at 558.7% of goods → rollup fixed (Suraj OK'd, 12 Dec)
- **Cause: a calculation error in my sub-category rollup (PR #145), not a data problem.**
  - `bySubcategory` (`src/pnl/packagingViews.js`) averaged packaging ₹ over all units sold (40,868 units, 12 SKUs).
  - It averaged goods only over SKUs with a goods rate (only FR-UCNP-GB1, 6,618 units).
  - Result: ₹42.73 ÷ (₹47 × 6,618 / 40,868) = 561% (558.7% on production).
- **Fix (one line):** packaging and goods are now weighted over the same SKUs (sold, with a goods rate).
  - **Ultimate Car Neck Rest Pillow: 561.4% → 90.9%** (FR-UCNP-GB1: ₹42.73 ÷ ₹47).
  - Packaging ₹/unit is unchanged for every sub-category; it still averages over all units sold.
  - The SKU view, KPI tiles, Data health and product COGS never used this rollup. Parity: all identical.
  - The phone, the desktop table and the Excel "Cost by sub-category" all use the same function.
  - Test: `src/pnl/packagingSubShare.test.js`. It checks Car Neck at 90.9% (the 12 SKUs as on the snapshot), the
    all-rated case equal to the old formula, the mixed case, and the no-rate case giving no % instead of 0 or ∞.
- **Sub-categories corrected on the snapshot: 39 of 305.**
  - Earlier I said 38. That count was at 0.01 pp; the 39th, Barefoot Shoes - Men's, moves 1.224% → 1.219%.
  - None goes up over 30%. **7 cross back under 30%:**

    | Sub-category | Category | Was | Now | Units 60d |
    |---|---|---|---|---|
    | Adjustable Wedge Max Cushion | Cushions | 544.7% | 25.7% | 7,908 |
    | Active Socks | Footwear | 41.0% | 19.3% | 7,072 |
    | Wedge Plus Cushion Cover | Covers | 98.3% | 24.1% | 2,533 |
    | Orthotics Sports Knee Cap Support | Orthotics | 82.4% | 7.8% | 1,321 |
    | Deep Sleep Pillow Cover | Covers | 51.3% | 8.9% | 1,118 |
    | Slim Seat Cushion | Cushions | 31.6% | 23.5% | 499 |
    | Mouse Wrist Support | Combo | 31.7% | 26.8% | 309 |

  - Others that are still over 30% but lower:
    - Barefoot Sock Shoe Pro: 85.4% → 58.1%;
    - Ultimate Back Lumbar Cushion: 90.7% → 53.6%;
    - Ultimate Coccyx Seat Cushion: 53.4% → 45.2%;
    - Ortho Memory Foam Pillow: 32.3% → 31.8%;
    - Lumbo Sacral Belt: 46.9% → 46.8%.
  - The full list of 39 comes from `C:/wt-pc-pkg-data/tools/subfix.mjs`.
- **Goods rate for FR-UCNP-GB1 (report only):** domestic ₹47.00, carried forward from Apr 26. There are 2 purchase
  lines from Pan India Corporation, Tally name "Car Neck Pillow-Grey", and no purchase since:

  | Date | Voucher | Qty × rate | Value |
  |------|---------|------------|-------|
  | 20 Apr 26 | PAN/11/2026-27 | 66 × ₹47 | ₹3,102 |
  | 27 Apr 26 | PAN/13/2026-27 | 197 × ₹47 | ₹9,259 |

  - ₹47 is close to the packaging cost, so check in the mapping sheet that this is the whole product and not a part.
  - The other 11 SKUs in the sub-category have no Overall row, so no goods rate. That includes FR-UCNP-B1, with
    29,613 units in 60 days.
- **BOM lines that make up ₹42.73 (report only).** All 12 FR-UCNP SKUs share this one BOM ("6 items"). Oct 26 rates:

  | Packaging SKU | Name | Qty / unit | Rate | ₹ / unit | Rate from |
  |---|---|---|---|---|---|
  | FR-UCNP-PKG | Corrugation - Car Neck Rest Pillow Box | 1 | ₹25.7799 | ₹25.78 | Tally, Oct 26 |
  | FR-15.5-17-MAILER-PKG | Mailer 15.5x17 | 1 | ₹6.48 | ₹6.48 | Tally, Oct 26 |
  | FR-14-18-POLYBAG-PKG | Polybag 14x18 | 1 | ₹5.65 | ₹5.65 | Tally, Oct 26 |
  | FR-THANK-YOU-CARD | Thankyou Card | 1 | ₹2.50 | ₹2.50 | master |
  | FR-PRODUCT-REG-CARD-PKG | Sticker | 1 | ₹1.50 | ₹1.50 | master |
  | FR-PRI-DT-100-150-500-LABLE-PKG | Label PRI-DT-100-150-500 | 0.002 (per roll) | ₹409.15 | ₹0.82 | Tally, Oct 26 |
  | **Total** | | | | **₹42.73** | |

  - The BOM has a box, a mailer and a polybag all at once: worth checking if all three ship with every unit.

### E. Checks (12 Dec, branch vs `89d8f13a`)
| Check | Result |
|-------|--------|
| Tests (`npx vitest run`) | **382 / 382 pass** (was 371; +11: DATE encoding, empty / failed window ×4, vendor grouping, over-30% match, phone order / chips, sub-category % of goods ×4) |
| Build | pass |
| Lint, whole repo | 575 errors / 68 warnings, **same as main** (all existing; the changed files are clean) |
| `scripts/security/check-permissions.mjs` | ALL PASS (52) |
| NavAI: `scripts/test-navai-access.mjs`, connector `test-page-access.mjs` | pass / pass |
| Parity Overall / Domestic / Import / In-house (`89d8f13a` vs branch, snapshot + fixture; re-run after the rollup fix) | **ALL IDENTICAL**: summary, rows incl. product COGS (8,876 / 9,866 / 792 / 0), gaps |
| Recon (spend = ledger − left out) / packaging override effect | ok (0 mismatches) / ok (1,892 products move by BOM qty × Δ, 0 others) |
| Access diff, 54 users | 0 changed |
| Packaging-only member (mock) | opens only Packaging; only `packaging:summary` is requested; no Review bar, no Data health |
| Channel-wise P&L files | untouched (no `src/pnl/PnL*` / channel files in the diff) |
| Phone 360 / 390 / 430 | see C (all clear) |

### Screenshots (`docs/product-cost/packaging-tab/fixes-1212/`, compact JPEG sheets)
- `phone-{360,390,430}-sections-before-after.jpg`: before is the top + 4 sections; after is the top + all 6 sections.
- `phone-{360,390,430}-viewall-sheets-after.jpg`: every "View all" list, plus the material, product, vendor,
  review-list, gap and months sheets. Before had no "View all" and used sideways tables.
- `phone-header-360-390-430-after.jpg`.
- `desk-{1920,1366}-{1-top,3-pkg-movement,4-pkg-products,6-pc-gaps}-before-after.jpg`.
- The full-size PNGs (111 files) are in `C:/wt-pc-pkg-data/shots-before` and `shots-after`.

### NavAI
Nothing to update. No endpoint, metric or access rule that NavAI reads was changed: the Packaging tab is not in the
connector, and the Overall / Domestic / Import numbers are identical. No canary redeploy is needed for this branch.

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
