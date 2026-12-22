# Sales page, desktop (>= 1024 px) — plan

Branch `revamp/desktop`, worktree `C:\wt-revamp`. Same method as the Overview: new components in `src/overview/desktop/`-style folder (`src/sales/desktop/`), opt-in props on the existing tab components, behind the admin "Use new layout" switch. Old Sales page stays the default and is untouched on phone and tablet. Local commits only.

**Data map:** `docs/responsive/SALES_DESKTOP_AUDIT.md` (every tab, sub-tab, filter, table, chart and metric, with line numbers and data sources). Read it first; this file only holds the decisions.

## 1. What the page is today (short)
13 tabs (Overall, D2C, EBO, Amazon, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International placeholder, Offline), each gated by `sales:<id>`. Three in-page sub-views (D2C sub-channel, Amazon SC/VC, Offline B2B/Stockist/MTGT/Misc) and one separate page (D2C Return Analysis, 8 cards). Every tab repeats the same skeleton: hero (Gross) + KPI grid, a trend card, Category Revenue card, Geography donut, Category Revenue Matrix, Top States/Top Cities (+ channel extras: Overall has Channel trend/share/Daily-by-channel; D2C/EBO have returns tiles, EBO a Store table, D2C/EBO Return Reasons; Amazon account breakdown). Numbers come from the one `/api/bq` payload (`data`), cut client-side per tab.

## 2. Layout per tab (only approved Overview components)
One template, used by every channel tab; the tab adds or removes sections from the table in section 3.

| Order | Section | Built from (approved on the Overview) |
|---|---|---|
| 0 | Tab bar + sub-view toggle + Filters + Export (kept as is, restyled with the desktop shell tokens) | desktop shell header/sidebar; existing handlers |
| 1 | Filter strip: "Filtered by …" chips (only when a filter is on) | Overview-style chips |
| 2 | KPI tiles with ▲/▼ (hero Gross + Net + the tab's tiles) | Overview Sales-trend tile style + `Delta` (`desktop/delta.js`); ⓘ for definitions |
| 3 | Trend card (Gross/Net, metric and group dropdowns kept) | `SalesTrend.jsx` card style; chart stays Recharts |
| 4 | Channel / Category / Product table with share bars and vs-prev | Channels-style table (`ChannelsTable.jsx` CT2 styles) and the Products table |
| 5 | Geography: Region/Tier donut + Top States / Top Cities | Products+States card pair, states list with map; city table in the same card style |
| 6 | Category Revenue Matrix (existing component, wrapped in a CT2 card; columns, search, expand, date drill unchanged) | CT2 card shell |
| 7 | Channel extras (Store table, Return Reasons, Account breakdown, Return Analysis link) | CT2 card shell |
| 8 | Data status strip | `DataStatus.jsx` |

Needs-attention-style insight cards: one row on Overall only (channels whose gross fell, channels over their Return % limit), reusing `buildAttention` inputs. Not added on channel tabs (no new rules).

## 3. Where every existing metric goes (nothing dropped)
Overall tab: Hero Gross (MoM/YoY chips kept) + Net, Revenue at Risk, AOV, Daily Avg Net Rev, ASP, GST, Repeat Customer Rate, Returns % → tiles (8, same labels, same ▲/▼). Channel trend card (Gross/Net/Units, groups) → section 3. Channel share → section 4 (Channels table, already built for the Overview, with Gross/Net toggle). Category Revenue card → section 4 (Category / Product / SKU toggle kept). Region/Tier donut → section 5. Revenue by Channel (daily table with Net/Gross/Units, groups, sortable, reorderable) → section 6 beside the matrix. Matrix → section 6. Top States / Cities → section 5.
D2C: hero + 10 tiles (Net, GST, Daily Avg Net, AOV, ASP, Returns %, RTO %, CIR %, Cancellation %, Exchange %), Revenue & Returns Trend (Gross, Net, Return %, Exchange %), Category card, Geo donut, matrix with Cancel/RTO/CIR/Exchange/Total Return %, Top States/Cities, Return Reasons, "Filtered by" banner, sub-channel toggle, Return Analysis page (kept, restyled last).
EBO: same as D2C + Store-wise Sales table (add the missing Export, see questions). Amazon: view toggle, tiles by view, trend with metric toggle, Category card, Account breakdown / Geo donut, matrix, Top States/Cities (VC placeholders kept). Flipkart, Myntra: estimate caveat banner moves into the Data status strip and stays on the trend card. Blinkit/Instamart/Zepto, CRED, Firstcry, Offline: the tiles, trend, category, geo, matrix, states/cities listed in the audit; Offline keeps its sub-tabs. International: placeholder card unchanged.
Kept as is on every tab: Filters popover (Category, Sub-category, SKU, Payment, Voucher, Launch age, Clear), per-tab Export menus, date picker, Refresh, permission gating, URL routes `/sales/<tab>/<sub>`.

## 4. Targets (existing approved only)
- Return % (company, Overall tile): `DESKTOP_METRIC_TARGETS.returnPct` 19.5 / 22.
- Channel Return % in the Channels table: `returnPctByChannel` (already approved).
- Return % chips in Top States/Cities and the matrix: today's fixed colours (green < 15, amber 15–25, red ≥ 25; matrix red > 20). These are not approved targets. Kept as they are, not extended. See question 3.
- No new targets are proposed.

## 5. Questions for Suraj (not decided here)
1. **Daily Avg Net Rev** compares net per day with the previous period's **gross** per day on most tabs, and the Offline value is gross per day. Keep as is, or fix to net vs net? (definition choice)
2. **Delivered %** (Flipkart tile, red < 50) and Cancellation % (red > 10 / > 5), Returns % red limits on each channel tile: are these approved targets, or should they come from the metric targets file?
3. The geo Return % chips and matrix Total Return % thresholds (15/25 and 20): keep?
4. EBO has no Export menu; add the same three exports as the other tabs?
5. D2C/EBO trend draws no Cancellation % line although it is computed. Add it?
6. Blinkit/Instamart/Zepto/Offline trend cards are titled "Revenue & Returns Trend" but plot Gross (and Net) only. Rename to "Revenue trend"?
7. Between 769 and 1023 px the tab content shows the phone view while the desktop tab bar still shows (existing behaviour, out of scope; flag only).
8. Region, tier, state, city, country filters carry over from Overview into Sales but have no UI there. Add chips for them in the filter strip so they are visible?

## 6. Build order (one local commit per section)
S1 Overall: header/filter strip, 8 KPI tiles, channel trend. S2 Overall: Channels table + Category card + Geo + Daily-by-channel + Matrix + Top States/Cities. S3 D2C. S4 EBO. S5 Amazon. S6 Flipkart + Myntra. S7 Blinkit/Instamart/Zepto. S8 CRED/Firstcry. S9 Offline. S10 Return Analysis and International placeholder.
After each section: totals reconcile to the Overview tiles (1–11 Dec: Gross ₹23,01,19,265, Net ₹16,93,14,486; Myntra estimate handled as on the Overview), tests, layout check (1280/1366/1440/1920 rail and expanded), mobile guard, screenshots `sales_<w>[_rail|_expanded]_s<N>_<section>.png`.

## Decisions made while Suraj was away
(logged as they are made below)
- S1 (Overall top): Returns % tile colour now comes from the approved desktop target (`returnPct` 19.5 / 22) instead of the old fixed "red above 10". Reason: same rule as the Overview.
- S1: Repeat customer rate change is shown in percentage points (▲ 2.2 pt), the others in percent. Reason: a percent change of a percentage is misleading.
- S1: Daily Avg Net Revenue keeps the old comparison (this period's net per day against last period's GROSS per day); disclosed in its ⓘ and listed as question 1. Not changed because that is a definition choice.
- S1: Hero card shows Gross with MoM and YoY chips and a sparkline; the other eight tiles use the Overview tile look with ▲/▼ pills. Change pills are hidden when the previous value is under 1 or the change is over 999%.
- S1: Tile labels are sentence case; the Repeat customer sub-line drops the word "customers" so it does not clip at 1440 px.
- S1 fixes (12 Dec): Sales uses the Overview's DesktopHeader (title "Sales"); old Topnav look, duplicate "Overall" pill removed (desktop new layout only). Channel tab bar scrolls sideways with fade edges, active tab kept in view. "Filtered by" chips use the same removable strip as the phone/tablet view.
- S1 fixes: AOV, ASP, Returns %, Repeat rate and the Gross/Net/AOV/ASP/Returns change arrows now come from the Overview's own functions and previous period (useSalesPrev, salesMetrics, customer payload). The six-channel AOV/ASP stay visible as "6 channels: ₹…" in the sub-line and ⓘ. Repeat rate = D2C customers (Overview), the all-channel 37.8% is the sub-line. Sales now loads the customer payload on this page (new layout only).
- S1 fixes: tile label "Daily avg net" (was "Daily avg net revenue", clipped at 1280 expanded); GST and Returns sub-lines shortened for the same reason.
- Answers from Suraj (12 Dec) to the 8 questions are applied as the sections are built: 1 net vs net (done in S1); 2 only approved targets, Delivered % delPct 90/89 only if same definition else neutral, Cancellation % neutral; 3 Return % in geo tables, matrix, products 19.5/22, per-channel rows returnPctByChannel, and the Overview Products pills move from 8/15 to 19.5/22; 4 add the three exports to EBO; 5 draw the Cancellation % line; 6 rename to "Gross & net revenue trend"; 7 left, logged in BACKLOG; 8 chips strip (done in S1).
- Paused (12 Dec, Suraj): S2 onwards waits for an approved Sales mockup.
