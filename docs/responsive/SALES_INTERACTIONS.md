# Sales (all tabs) — every control and what it does

Companion to `sales_desktop_mockup_v17.html` (approved layout) and `DESKTOP_DESIGN_SYSTEM.md` (§1b, §1b-2, §1c).
Desktop only (≥ 1024 px), behind the admin "Use new layout" switch. Phone/tablet unchanged.
Rule for every control: **nothing in the mockup is decoration.** If a control is drawn, it works; if it can't work with today's data, it is not drawn (listed at the end as "not built").

Notation: **Data** = where the numbers come from (existing `/api/bq` payload unless stated). **State** = where the choice is remembered.

---

## 0. Page frame (shared by every revamped page)

| Control | What it does | Data / state |
|---|---|---|
| Sidebar item | Opens the page (real `<a href>`, Ctrl/⌘-click opens a new tab, keyboard reachable) | router `goTo` |
| Sidebar chevron (P&L, Inventory, Logistics, Customer) | Expands / collapses the group without navigating. Current page's group is always open | `nav.groups` in localStorage (try/catch) |
| Sidebar sub-page | Opens that sub-page; current one is green with a 2 px marker | router |
| Sidebar edge drag | Width 200–300 px; double-click resets to 240 | `nav.sidebar` {w, mini} |
| Collapse button / Ctrl-⌘ B | Toggles the 72 px rail. Rail is the default at ≤ 1280 px unless the user chose otherwise | `nav.sidebar` |
| Rail hover on a parent | Small panel with the group's sub-pages (only flyout in the app) | — |
| Date control, left half | Range picker: Today, Yesterday, Last 7 / 15 days, Month to date, Last month, Last quarter, Year to date, Last FY, Custom (two-month calendar) | global `filters.start/end` (existing `DateRangePicker`) |
| Date control, right half | Comparison: Previous period (default), Same period last month, Same period last year, Custom. Every "vs" label on the page uses this | new `filters.compare` (default previous period = same length, immediately before) |
| Refresh | Re-fetches with `force` | existing `onRefresh` |
| Alerts bell | Existing AlertsBell (with the `explain` tooltip) | existing |
| "Live · updated …" | Text only: data `asOf`, amber dot if older than 7 h | `data.asOf` |
| Channel chips | Switch tab (`/sales/<tab>`); show each channel's gross for the range; chips without permission are greyed, not hidden | `allowedTabs`, `chMap` |
| Filters | Popover: Category, Sub-category, SKU, (D2C: Payment type, Voucher), Launch age, **Region, City tier, State, City** (new — these already reach BigQuery from Overview but had no control). Clear all / Apply. Count badge = active filters | existing `filters`; refetch per §0.5 of the audit |
| "Filtered by" strip | Shows only when a filter is on; one removable chip per filter, incl. ones carried over from Overview ("Region: West (from Overview)"); "Clear all" | same |
| Export | Overall: Revenue by channel (3 sheets) · Category revenue matrix (CSV) · Top states & cities · Full export (6 sheets). Disabled with tooltip until `sales_detail` loads | existing `handleAllExport` |

## 1. Headline card

| Control | What it does | Data |
|---|---|---|
| Gross revenue (big number) | Clicking it charts gross (default). Label turns green when selected | `totalRev`, compare period total |
| ⓘ next to labels | Hover tooltip with the definition (one sentence, plain words) | static text |
| MoM / YoY | Text, no click | `momRev`, `yoyRev` |
| December pace box | Projection = sales so far ÷ complete days × days in month. Marker = November on the same day. "vs Nov at this point", "vs Nov total". Only when the range is the current month | `totalRev`, `momRev`, month-total (lazy `sales-data-lastmonth.json` until `month-totals.json` ships) |
| KPI row: Net revenue · Orders · AOV · ASP · Expected return % | Click = chart that measure below; selected label green + short underline. Each shows value, change pill (points for Expected return %), "was …" (Returns: "limit 19.5%") | `netRevenueCalc`, `nOrders`, all-channel AOV/ASP (**same definition as Overview**), returns numerator ÷ gross |
| "Charting …" line | Names the measure being charted | — |
| Daily ▾ | Daily / Weekly / Monthly (auto Monthly above 90 days). Applies to the chart only | `dailyArr`, `prevDailyArr` grouped |
| Chart hover | Tooltip per day: this period and comparison value | same |
| Best / lowest day dots | Days > 25% above or below the period's daily average; hover shows the % | computed client-side |
| Partial today | If today is in the range, today is drawn dashed and excluded from ▲/▼ and pace; note under the chart | `isPartialDay` |

## 2. Channels (all channels)

| Control | What it does | Data |
|---|---|---|
| Gross / Net | Swaps the money column, share base and sort. Gross view ends with the "Not in the page total" row (Myntra estimate) so rows = Gross tile. Net view sorted by net, shares of net total, no adjustment row | `chMap[].rev`, `chMap[].netRev`, `prevChMap` |
| Row click | Opens that channel's tab | router |
| Return % pill | Channel's own limit (`returnPctByChannel`); "—" where the channel sends no returns data | `channelReturnPcts` |
| Daily trend | 11-day sparkline per channel, no axis | `dailyArr` per channel |
| Scroll | Body scrolls inside ~425 px, header sticky, thin scrollbar | — |

## 3. Top movers

| Control | What it does | Data |
|---|---|---|
| Products / Categories / SKUs | Same two columns (Growing, Falling), top 5 each, ranked by **₹ change**, not % | `subCatMap` vs `subCatPrevMap`; `catMap` vs `catPrevMap`; `skuRows` vs previous SKU map |
| "new" pill | Item had no sales in the comparison period | prev = 0 |
| View all movers → | Modal: Growing / Falling tabs; Products / Categories / SKUs; search; channel filter; minimum change (≥ ₹1 L default); columns: rank, name, category, this period, comparison, ₹ change, % change, daily trend, Return %; sortable; 25 per page; CSV; Esc / ✕ / backdrop closes | same, plus `skuRows` daily |

## 4. What sold

| Control | What it does | Data |
|---|---|---|
| Category mix: Category / Sub-category | Category: two 100% bars (comparison period vs this period) + table (top product, revenue, share, share change in pt, growth); 3 smallest folded. Sub-category: top 9 with category, revenue, share bar, growth; "N more" row | `catMap`/`catPrevMap`, `subCatMap`/`subCatPrevMap`, top product per category from `skuRows` |
| Hover a bar block | Category, share in both periods | same |
| Best sellers: Products / SKUs | Top 10 list: rank, name (one line, ellipsis), category / variant + SKU code, share bar, revenue, change; scrolls inside the card; footer "Top 10 = x% of gross · n fell · n grew" | `subCatMap` (products), `skuRows` (SKUs) |
| Equal heights | Both cards keep one height whichever view is selected | — |

## 5. Where the sales came from

| Control | What it does | Data |
|---|---|---|
| States | India tile map (darker = more; hover = state, revenue, share, change) + region bar with change + top 8 states | `stateMap`/`statePrevMap`, `regionRows` |
| Map: Share / Change | Change colours the tiles green/red by growth | same |
| Cities | One row of 8 bubbles (size = revenue, colour = growth) + top 6 cities with tier tag | `cityRows`/`cityPrevMap`, tier from `tierRows` mapping |
| City tier | Tier 1 / Tier 2 / Tier 3+ only (unknown excluded; shares are of known-city sales): revenue, share bar, change, orders, AOV, Return %, top 3 cities | `tierRows` (+ prev) |
| Full table | Modal: States / Cities, Share % / Count, search, sortable, drag columns, CSV (the old Top States / Top Cities tables, all columns) | `ShopifyGeoRichTable` data |
| Equal heights | Card height fixed to the tallest view | — |

## 6. The detail

| Control | What it does | Data |
|---|---|---|
| Revenue by channel, day by day: Net / Gross / Units | All channels × days heat table; darker = bigger day for that channel; weekend headers green; total row and column | `dailyArr` (`_net` only where present — see BACKLOG on the net fallback) |
| Daily ▾ | Daily / Weekly / Monthly / Quarterly | same |
| Category revenue matrix | Search; expand category → products → SKUs; sortable; drag-reorder columns + Reset; sticky total; Return % pill (19.5 / 22) | existing `FlatCategoryProductMatrix` (restyled only) |
| Data status strip | Freshness per source; estimate note for Myntra / Flipkart | `asOf`, estimate days |

## 7. Behaviour rules (all controls)

- Every toggle keeps the card height steady (tallest view wins); no layout jump.
- Selected state = green text + short underline or white pill; never colour alone.
- All "vs" labels name the comparison dates.
- Loading: skeleton per card (`DetailGate` for detail sections); error: inline message + Retry in the card.
- Empty: one plain sentence ("No sales for these filters") — no empty charts.
- Keyboard: all controls focusable; Esc closes popovers and modals; focus returns to the opener.
- Scrollbars: 4 px, pale, no arrows (`::-webkit-scrollbar`; Firefox `scrollbar-width: thin` inside `@supports (-moz-appearance:none)` only).
- Numbers: Indian grouping, ₹ L / Cr, no "K"; % to 1 decimal; Return % change in points.
- Tests: Overall tiles equal Overview tiles for the same range; channel rows + adjustment = Gross tile; mover lists sum to the category deltas.

## Not built (needs data we don't have, or a decision)
- Comments on cards (later phase; Supabase, see plan).
- "Why" reasons beyond the numbers (launches, campaigns) — only via comments.
- Comparison vs targets for Orders / AOV / ASP (no approved targets yet).


---

**Channel pills:** logo + name only, no revenue figure on any pill (the numbers live in the headline and channel table).

# Channel tabs (D2C, EBO, Amazon, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, Offline)

Every channel tab uses the Overall template, in the same order. Only the parts below differ.

| Section | All channel tabs | Channel-specific |
|---|---|---|
| Sub-view row | — | **D2C:** Overall / MyFrido / Mobility + "Return analysis" button. **Amazon:** Overall / Seller Central / Vendor Central. **Offline:** Overall / B2B / Stockist / MT GT / Miscellaneous. Underlined tabs; client-side cut, no refetch (D2C sub-channels map to `ShopifyIndia` for the BQ call) |
| Banner | — | **Flipkart, Myntra:** "Data available till …; last N days are 7-day rolling estimates" (from `estimatedDays`, `latestRealDate`) |
| Headline | Gross + change, line (orders · units · previous), December pace for the channel (projection, run-rate, vs comparison), 5 clickable KPIs, chart | KPI sets: **D2C/EBO** Net, Orders, AOV, ASP, Expected return % (limit 25% / 10%). **Amazon** Net, SC gross, VC gross, Orders, AOV (SC). **Flipkart** Net, Orders, AOV, ASP, Delivered % (no colour, no target). **Myntra** Net, Orders, AOV, ASP, Active products. **Quick commerce** Net, Orders, AOV, ASP (no returns data). **CRED/Firstcry** Net, Orders, AOV, ASP, Expected return % (limit 10%). **Offline** Net (after credit notes), Orders, AOV, ASP, Units / order. Daily avg net always compares net with net |
| Channel table | Gross / Net toggle, sorted, share bars, vs prev, orders, AOV, other money column, Return % pill (channel limit), daily trend, sticky header, scroll | **D2C:** Sub-channels (MyFrido, Mobility, International). **Amazon:** Accounts (SC·FBA, SC·MFN, each VC account) + Type. **Offline:** Sub-channels, Return % = credit notes. **EBO:** Stores (14). **Others:** Categories (all) |
| Top movers | Products / Categories / SKUs + View all (modal) | scoped to the channel |
| What sold | Category mix (Category / Sub-category) + Best sellers (Products / SKUs) | scoped to the channel |
| Where | States / Cities / City tier + Full table | **Amazon:** "Seller Central only"; in Vendor Central view the card shows one line: "Vendor Central has no location data". **Flipkart:** region only (no tier) |
| Returns | — | **D2C, EBO:** Returns card: clickable rates (Expected return %, RTO %, CIR %, Cancel %, Exchange %) charting daily with the limit line, plus "Why customers return". D2C has "Open return analysis →" |
| The detail | Revenue by category, day by day (Net / Gross / Units, Daily ▾) + Category revenue matrix (date drill "▸ by date" via `/api/cat-daily` where the channel supports it; not Offline) | **D2C, EBO:** Return reasons table (reason × category, titled with the channel). Matrix return columns: D2C/EBO detailed (Cancel, RTO, CIR, Exchange, Total); Amazon/Flipkart/CRED/Firstcry/Myntra single Return %; quick commerce and Offline none |
| Export | | Per-tab menus from the audit (§15); EBO gets Day-wise & SKU, Top states & cities, Full export (new) |

# D2C · Return analysis (`/sales/shopify/return_analysis`)

| Section | Controls | Data |
|---|---|---|
| Header row | "← D2C" back link (restores D2C sub-tab and scroll, existing `rememberSalesSpot`), Overall / MyFrido / Mobility | `/api/return-analysis` (own fetch) |
| Maturity banner | Shown when the range ends within 14 days | `kpis` dates |
| Headline | Big **Return % booked so far** (click = chart it; ⓘ "Only returns already recorded. Rises for ~2 weeks after the range ends.") with a muted "Expected: X%" line under it (the D2C tab's Expected return % for the same range and sub-channel) + change in points + returned ₹ / orders; "Against the limit" bar (25%, headroom); rates row RTO / CIR / Cancel / Exchange / Revenue (click = chart); "Why customers return" list | `data.kpis`, `data.dailyTrend`, reasons |
| By product | Search, Revenue / Qty, CSV; expand to SKU variants; weighted total row | `categoryTable`, `skuVariants` |
| By payment type | Revenue / Qty; colours vs limits (Cancel 3/4, RTO 9/12, CIR 9/12, Exchange 6/8, Total 23/25) | payment breakdown |
| Return reasons | All / CIR / Exchange, product slicer, expand to sub-reasons | `reasons` |
| Products losing the most | Revenue / Qty, Payment ▾ (refetches with `topProductsPaymentType`), Show all | `topProducts` |
| Cancellations · days after order | Sub-categories ▾ (multi, search, Apply); last 6 months fixed | `cancelByBucket` |
| Last 12 months | Chart / Table toggle; fixed window | `monthlyTable` |
| Exchanges | Search SKU, CSV; most common swap | `exchangeSkuDetail` |
| Filters honoured | date, sub-channel (MyFrido/Mobility), category, sub-category, launch age. Not SKU / payment / voucher (said in the data strip) | |

# International
Single card: "International sales · calculation pending", with the amount currently inside D2C. No controls.

## Not built yet (accepted at S2 review, 13 Dec 2026)

- Expected return % tile on the Overall headline is not clickable: there is no daily Returns % series (same as the Overview).
- City tier shows no Return % and no top cities per tier: `tierRows` carries only revenue, orders and units, and `cityRows` carry no tier tag.
- "View all movers" has no channel filter and no daily-trend column: there are no per-channel previous-period maps (and no new query for it).
- The Full Export fix (`totalRows` / `dayRows` / `catRows` were declared inside an `if` block and read after it, so "Full Export" threw a ReferenceError on main too) goes out with the release.

## Not built yet (found at S3, 13 Dec 2026)
- EBO has no Export menu (the existing page has none either).
- Previous-period change per row is blank for D2C sub-channels, Amazon accounts (except FBA), EBO stores and Vendor Central (the payload has no previous-period split for them). Offline sub-channels and categories do have it.
- Flipkart and Myntra: category, product and location tables use reported days only; the headline gross includes the estimate days, so ▲/▼ on those tabs read higher/lower than like-for-like.
- Amazon: products, categories and locations are Seller Central only (Vendor Central has no location and no previous-period product data). Seller / Vendor Central sub-views change the headline, chart and table only.
- No Return % for Blinkit, Instamart, Zepto, Offline (credit-note % shown instead) — no data / target.
- "Return reasons" table (D2C, EBO) and the old matrix keep their old table style inside the new page.
- Matrix and category-by-day for D2C leave out International (the existing cat-daily query excludes it).
- International: single "calculation pending" card.


## Return % naming (fix round 1)
- **Expected return %** — Sales headline tile (every tab that has it), Overview tile, Returns card. ⓘ: "Cancellations + RTO + customer returns as % of gross. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post."
- **Return % booked so far** — Return analysis headline only. ⓘ: "Only returns already recorded. Rises for ~2 weeks after the range ends."
- Same components and same gross; the difference is the 15-day estimate. No calculation changed. Table columns named "Return %" are the expected method.
