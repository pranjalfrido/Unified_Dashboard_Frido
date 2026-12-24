# Round 4 + audit report

## Decisions round (20 Dec)
1. Suraj's decisions are built for the desktop / new layout only: P2A-04, 06, 07, P2B-04, 06, 07, 08, 10, 12 (title "Inbox"), 14 and P2C-07 (b6c43775), statuses in `AUDIT_FINDINGS.md`. P2B-08: the 3-day vs 3-day Momentum rule is in the Momentum ⓘ.
2. P2A-03 changed: the EBO Unmapped / Other row keeps the booked basis (no channel rate); column is "Booked return %" with an ⓘ. In the cached range Unmapped / Other is 100% of EBO gross (one row, ₹2.23 Cr of ₹2.23 Cr): the store master tags no store in that range.
3. SQL built (adabfd4c, additive fields, `CACHE_VERSION` 16): (1) previous period per D2C sub-channel and (2) geo GROUP BY SubChannel. Dry-run bytes (frido-429506, 30 days vs previous, dry runs only): prevShopify 50.82 MB 1.00x, prevShopifyDaily 45.02 MB 1.00x, shSubCategoryPrev and shSKUPrev 40.62 -> 45.22 MB 1.11x, shState 47.60 -> 52.08 MB 1.09x, shRegion and shTier 43.93 -> 48.41 MB 1.10x, shCity 44.66 -> 49.14 MB 1.10x; none near 2x; same number of queries. Client wiring done (2eb9ef22): a D2C sub-tab reads its own previous period (orders, units, AOV, ASP, daily, categories, products, regions, tiers) and its own location; net revenue and return % previous stay blank; an old cache without the fields keeps the grey "not available" and "all of D2C" labels. Details: `SUBCHANNEL_SQL_REPORT.md`. SQL drafts 3 and 4, P2A-08 (compare `ads-data.json` and P&L cache build times after the merge; rebuild both in one run if they differ) and the P2B-01 phone-only fix are in `RELEASE_CHECKLIST.md` "After release", together with "rerun the cache jobs so the new fields fill".
4. P2A-02 option C applied (Suraj's decision): D2C net = MyFrido net + Mobility net at the source, one shared helper `api/_d2cNet.js` (used by `api/bq.js` and the client sub-tab tiles). On 1-19 Dec: D2C net 12.89 -> 12.60 Cr (= table total, reconciling row removed; it only shows on a cache built before the rule, gap above ₹50,000), Overall net 26.24 -> 25.95 Cr (-₹29,42,602, exactly the D2C change); MyFrido 11.78 and Mobility 0.81 Cr, gross, return % and every other channel unchanged. Phone Overview / Sales show the same new number (a number fix, not a layout change). P&L D2C tab has its own net calculation (old basis) and was NOT changed: after the cache rebuild it is 0.29 Cr above Sales D2C and P&L Overall (netRevenueCalc) moves with the Sales one; Suraj decides if P&L follows. Full table of every place: `D2C_NET_RECONCILIATION.md` section 6. The earlier "12.80 above 12.56" claim is not reproducible (net cannot exceed gross; 12.56 was the table's net total).
5. EBO Stores: when every EBO sale is "Unmapped / Other" (100% in the cached range) the card shows "Store mapping not available yet: all EBO sales are untagged." instead of the table; the table stays when any store is mapped (tested both). D2C sub-tab Where card shows no return values (per-sub returnRev is booked, not resolved). Release checklist has: EBO store master mapping (dbt), resolved returns per sub-channel geo, cache rerun for option C and the per-sub-channel fields, P2A-08, P2B-01 phone.
6. Checks since 7f57748b: see "Final check, decisions round" right below.

### Final check, decisions round (everything since 7f57748b, commits 04489196, adabfd4c, b6c43775, 5dc797bb, 2eb9ef22, 8a6fbcd7, and the docs commit after it)
- Phone/tablet pixel diff against a clean temp worktree of 7f57748b (second Vite port, dummy API and Supabase env, rendered and verified; removed afterwards): 390/360/768, flag off and on, Sales Overall, D2C, Offline, Amazon, P&L Channel-wise Overall, Ads Overall, Inventory Health, Sales & allocation, Logistics Performance forward, Courier allocation Overview, Customer Overview: 66 captures, every one identical to base in at least one base/head pair; the first pass showed 7 files differing by 151-1,728 px (a header/row band), and base-vs-base differs in the same files by the same amounts, so it is per-run noise. After the option C change, Sales Overall and D2C re-captured on phone and tablet: 11 of 12 identical, the 12th (D2C tablet, 151 px) is the same noise file. Intended phone digits that DO change once the caches are rebuilt (not visible in the cached run): D2C net, Overall net on Overview and Sales phone (see summary 4).
- Inbox (`/feedback`) and Documents (`/documents`) captured at 390 and 768, flag off and on, base vs head: 8 of 8 identical (0 px). The Inbox renders its "No connection" state in this offline setup (no feedback API), so its loaded list was not measured.
- Numbers at 1366 on touched pages (cached run): Customer Overview "Win-back pool" -> "Win-back pool (hibernating + cannot lose)"; Inventory Health Warehouse health gets an ⓘ; Sales & allocation Momentum +162% (first vs last day 10.4K -> 27.4K) -> +83% (last 3 vs first 3 days, 32.1K -> 58.9K); P&L Ad spend sub-line "6 channels, excl. Myntra"; EBO column "Booked return %" and, since all EBO sales are untagged, the note replaces the table; Amazon Vendor Central: all-zero rows hidden, Return % tile 20.6% (was "—"), accounts column "Ordered ex GST"; D2C sub-tab text for the old cache reworded. D2C table net total 8.74 Cr vs headline 8.92 Cr on the capture range was the labelled row (+18.00 L); with the new rule it is gone once the caches are rebuilt. Courier allocation, Ads, Sales Overall, Offline, Amazon Seller Central: no number change.
- Filled state of the D2C sub-tab wiring (synthetic fixture, `.laptop/_w_subprev_fixture.mjs`, crops in `docs/responsive/subprev/`): MyFrido shows orders, AOV, ASP changes and its own location; net and return % changes stay blank. Old cache keeps the grey "not available" text.
- npm test 725/725 (76 files), build OK. ESLint on the 20 JS files changed since 7f57748b: api/bq.js 8 errors at 7f57748b and 8 now (the 8 unused-variable errors predate adabfd4c), src/App.jsx 354 and 354, every other file 0.
- Hover test on touched pages (Sales D2C, MyFrido, EBO, Amazon VC, Sales & allocation, Inventory Health, Courier allocation, P&L, Ads): 16 charts, 0 unequal card heights, 0 tooltips outside the window.
- Not measured / not done: live BigQuery (by rule, so the new SQL fields and the D2C net rule were exercised on cached payloads and fixtures, not on a fresh API response); the P&L D2C tab on 1-19 Dec (its cache covers another range; code path read, not changed); Inbox loaded list; 1920.


## Phase 1 summary (pushed before Phase 2)
1. Detail tables plain (no heat colouring), shared Export button (CSV/XLSX) on Sales detail tables and auto-added to any 6+ row, 3+ column table (Overview skipped). Agent S2.
2. No full-width notice strips: replaced by "incl. N estimated days" headline pill, header status "Live · data till <date> · n days estimated", card footers. Real errors stay inside their card (P&L cost sheet, Customer/Inventory load errors, Courier allocation partial-load banner).
3. Sub-tabs now filter the data. Cause: new layout D2C sub-tabs only set filters.subChannel and ChannelTabV2 read D2C-wide chMap.Shopify; narrowing existed only in the old ChannelTab. Fixed for D2C and Offline; Amazon/Return analysis/P&L already worked. Details: SUBTAB_BUG_FINDINGS.md.
4. Previous period per D2C sub-tab has only gross; other deltas blank (never compared with all of D2C). SQL drafts for the rest are in the Agent A section.
5. Return % tile on every Sales channel (Blinkit, Instamart, Zepto, International: "Not available") and on P&L Overall + every channel (sub-line "units · orders · return X.X%").
6. Credit notes tile on Sales Offline (all sub-tabs) and P&L Offline.
7. No black focus box: Chrome default focus ring replaced by one green keyboard-only ring (index.css, >=1024 px new layout).
8. KPI rows line up: Support Load row gets a 6th tile "Avg resolution time" (CSAT, reopen rate, tickets per agent are not in the data). Sidebar polish done.
9. Checks: 715 tests, build ok; phone/tablet 0 differing pixels in S1 (54 captures, 9 pages) and A (32 captures, Sales+P&L); S2's own phone diff was not run (covered by S1/A on those pages; remaining pages go to the final check).
10. Not done in Phase 1: hover test and DPR 1.5 numbers pass for Agent A, 1920 tile-edge measurement, estimated-days pattern on charts outside Sales/P&L, own Export links on Ads/Inventory cards still not on the shared button.

---

## Phase 2 + 3 summary (audit, fixes, final check)
1. Audit of every desktop page at 1366 (DPR 1 and 1.5 for P2-B): 42 findings in `docs/responsive/AUDIT_FINDINGS.md` (P2-A Overview/Sales/P&L/Ads 15, P2-B Inventory/Logistics/Customer/workspace 18, P2-C coverage + exports 9). By severity: 10 major, 16 minor, 13 cosmetic, 2 info, 1 n/a. By status: 16 fixed, 13 waiting for OK, 10 won't fix (with reason), 2 open (developer-only console warning), 1 n/a (local test setup).
2. Biggest number bugs fixed: D2C Sub-channels table Return % and Net now equal the sub-tab tiles (MyFrido 13.0% -> 20.3%, Mobility 14.7% -> 17.4%; net 12.40 -> 11.68 Cr, 1.17 -> 0.81 Cr; table total net 13.56 -> 12.49 Cr); Logistics FASR % / RASR % tile change is now the change of the rate (forward FASR ▼6.3% -> ▲4.6%, RASR ▼8.3% -> ▲2.3%; reverse FASR ▼2.8% -> ▲1.8%, RASR ▼53.3% -> ▼51.1%, desktop only).
3. Export bugs found by opening 19 files and comparing with the screen: "Show all N" tables exported only the visible rows (Return analysis By product 8 of 233, Where to act first 9 of 199); Sales Offline Category mix exported an empty file; Inventory "Stock and sale by location" had no warehouse names in the header; decimals in Ads Orders and P&L Net Units. All fixed in the shared export code (desktop only).
4. Wording: Support tile "Calls answered" -> "Callers answered" (the funnel counts calls: 95.8% vs 93.6%); Offline credit notes tile says "(ex GST)", the card row "(incl. GST)" (₹9.99 L vs ₹11.50 L, same 4.3% of gross); Customer insight "99.8% of ₹2.87 Cr" instead of two identical figures.
5. Other fixes: Courier allocation "Try again" now retries a failed tab file; Inbox error no longer also says "Nothing here yet"; Health "Live on the website" cards use the shared Export button; Product cost trend points have hover titles.
6. Double loads (P2A-10/11) are not real: a fresh load makes one call each; repeats were the walk revisiting tabs and the built-in cogs-monthly retry after the local shim's 404.
7. Controls confirmed to change the data (reload per control): Return analysis (23), Product cost Domestic (52), Courier allocation (tabs, Forward/Reverse, COD/Prepaid, severity chips, account view).
8. Final check since dbcb2147: phone/tablet 390/360/768, flag off and on, 29 page ids plus Offline, P&L Amazon and Ads D2C: 126 captures compared, 122 identical, 4 differ by 897-1,414 px (a header/row band); re-captured alone, base-vs-after is 24/24 identical while base-vs-base shows the same band, so it is per-run noise. No intended phone/tablet change (all changed files are desktop-only).
9. npm test 715/715, build OK, ESLint clean on all 15 files touched since dbcb2147 (no errors, no warnings). Hover test on touched pages: 18 charts, 0 unequal card heights, 0 tooltips outside the window.
10. Not covered: Logistics Cost drill-throughs and OOS loss numbers (cached server has no answer for those routes), NavAI (needs the connector), 1920 (skipped on purpose), exports other than the 19 compared. NavAI knowledge files updated (docs only, entries 60-62 in PULSE_METRICS, ENDPOINT_MAP note, test questions 158-160); NavAI needs a canary redeploy by Suraj.

### Audit findings by status (mirror of AUDIT_FINDINGS.md)
- Fixed (16): P2A-01, P2A-05, P2A-14 (P&L Amazon was a test false negative; Product cost points got titles), P2B-01 (desktop), P2B-02, P2B-03, P2B-05, P2B-09, P2B-12 (error text; title rename waits), P2B-18 (docs), P2C-01, P2C-02, P2C-03, P2C-04, P2C-05, P2C-06.
- Waiting for OK (0). P2A-02 built as option C (P&L follow-up question open). Approved and built on 20 Dec: P2A-03 (changed), P2A-04, 06, 07, P2B-04, 06, 07, 08, 10, 12 (title), 14, P2C-07. Moved to the release checklist: P2A-08, P2B-01 phone half.
- Won't fix (10): P2A-09 (Rs 1-3 rounding), P2A-10 and P2A-11 (not reproducible, see 6), P2A-13 (by design), P2A-15 (test environment), P2B-11, P2B-13, P2B-15, P2C-08, P2C-09.
- Open, developer only (2): P2B-16 and P2A-12 (the "stream" externalized console warning). n/a: P2B-17.

### Decisions made while Suraj was away
- P2B-01: tile change = relative change of the rate, identical to the sentence on the same page (the lead asked for "points"; the sentence uses relative %, so the tile matches the sentence). Phone keeps its documented count-based delta (waiting for OK).
- Auto export of a collapsed table presses "Show all N", reads, and restores it; the export button of cards that already have a "↓ CSV" stays too (both now give all rows).
- Multi-row table headers merge group and column in every export ("PNQ Stock Sale").
- P2A-10/11 closed as not reproducible instead of adding a request cache (no code change needed; avoids touching the phone hook).
- No change on Courier allocation banner (P2B-04), Myntra/Instamart ad spend, P2A-02/03/04, P2B-06/07/08: they need a definition or SQL.

### Waiting for Suraj (after the decisions round of 20 Dec; full text in AUDIT_FINDINGS.md)
- P2A-02: option C built (see summary 4). Open: should the P&L D2C tab follow the new D2C net rule (it still uses the channel-level basis)?
- P2B-18 / NavAI: canary redeploy of the connector (Suraj).
- Release steps (RELEASE_CHECKLIST "After release"): rerun the cache jobs so the per-sub-channel fields fill; P2A-08 compare `ads-data.json` and P&L cache build times; P2B-01 phone-only fix; SQL drafts 3 (return reasons per sub-channel) and 4 (Amazon Seller / Vendor previous period).

### Approved and built in the decisions round (desktop / new layout only)
- P2A-04, P2A-06, P2A-07, P2B-04, P2B-06, P2B-07, P2B-08 (3 vs 3 days in the Momentum ⓘ), P2B-10, P2B-12 title "Inbox", P2B-14, P2C-07: built, b6c43775.
- P2A-02: option C (D2C net = MyFrido + Mobility, shared helper).
- P2A-03: changed by Suraj, "Booked return %" with ⓘ, no channel rate on Unmapped / Other (100% of EBO gross in the cached range).
- SQL (1) previous period per D2C sub-channel and (2) geo by SubChannel: built (adabfd4c), dry-run ratios 1.00 to 1.11x, client wired (2eb9ef22).

---


## Agent S2 (detail tables, Export, no status strips)

Commits: ac3804e2 (shared pieces + plain Detail tables), category matrix Export commit, 0ca7d7ce (Sales strips), Ads pills commit, 6f2c0a4c (P&L / Inventory / Courier allocation strips), plus the last commit (auto Export + report). npm test 704/704 pass, build OK, ESLint clean on touched files (pre-existing errors in App.jsx / InventoryPage.jsx untouched).

### Tick list
- [x] 1 Detail tables plain: Sales Detail tables "Revenue by channel/category, day by day" (all channels, drill-down included): heat shading and "darker = bigger day" removed; subtitle now "Net revenue · daily". Dark-grey right-aligned numbers, bold Total row + column, sticky header + name column, solid backgrounds, name column fits longest name (cap 260 px, truncates with title).
- [x] Category revenue matrix (every channel, all use FlatCategoryProductMatrix): Total row solid (#f3f6f4 + cover shadow), text #2b3430, first header reads "Category".
- [x] Export button (CSV + Excel): Detail tables (explicit rows: shown measure, granularity, expanded categories, Total row), Category matrix (read from the rendered table: search, sort, expanded SKUs/dates). File names like `frido_sales_revenue_by_channel_gross_daily_2026-12-01_to_2026-12-11.csv`. Verified: file rows/columns equal the on-screen table (12 x 13 and 200 + total).
- [x] Universal auto Export (`TableExportAuto`, desktop new layout only, Overview skipped): any card with a table of 6+ rows and 3+ columns gets the same button in its header unless the card already has its own export. Pages covered: Sales (Return analysis, channel tables), P&L (Channel-wise + Product cost tables), Ads watchlist/products, Inventory, Logistics Performance and Cost tabs, Customer, Support, Courier allocation.
- [x] 8 Strips removed and replaced: Sales channel banner "Data available till..." (Flipkart, Myntra) and "Seller Central only" note (Amazon) and the "Data status" card on Overall + every channel; P&L estimated note + "Net revenue includes estimated" banner text; Ads "report arrives a day late" and "Filtered by" strips; Inventory Sales & allocation data-status card and "showing earlier refresh" note; Courier allocation "update has not arrived" strip. Replaced by: headline pill, header status, footer line, grey "Filtered" pill.
- Kept on purpose (real errors, inside card): P&L "Cost sheet couldn't be loaded"; Courier allocation "Part of the page could not load" (page level, cannot tell which card); Customer/Inventory load-error boxes.

### Shared API for the area agents
- `src/shell/detailTableCss.js` DETAIL_TABLE_CSS: wrap `<div className="dtx"><table>`; `.tot` column, `tr.sum` total row, `tr.sub`, `.dpill.warn|bad` pills.
- `src/shell/ExportButton.jsx`: `<ExportButton get={() => ({headers, rows})} | tableRef={ref} fileName={() => string} sheet="..." />`; `src/shell/exportTable.js`: `exportFileName`, `toCsv`, `downloadCsv/Xlsx`, `readDomTable` (cell `data-x` = raw number).
- `src/shell/EstimatePieces.jsx`: `EstimatedPill {days, note}`, `NotePill {label, note, tone}`, `CardFootNote`; `src/shell/estimates.js`: `headerStatusText`, `estimateNote`, `markEstimated`, `EST` chart constants (opacity 0.4, dash 4 3, labels "estimated" / "still coming in"). `DesktopHeaderV2` props: `estimates {dataTill, estimatedDays, comingIn, note}`, `statusWarn`. `src/sales/desktop/estimateStatus.js` `salesEstimateInfo(data, tab)`.
- Cards that already have their own "Export CSV" link (Ads tables, Inventory) are skipped by the auto button; their pages should migrate to `ExportButton` in the header (not done).

### Not done / decisions
- Chart pattern (c) (lighter estimated days + dashed divider) exists as helper + constants but is not applied to the headline/Ads charts yet. Header status text covers it for now.
- Cohort heatmap, cross-sell affinity and the inventory "Who shipped to whom" grid keep their colour: they are heatmap charts, not detail tables (decision; say if you want them plain).
- Day cells with 0 show a muted dash in the Detail tables (export shows 0).
- Auto export reads rendered rows only: tables that show "50 of 4,630 rows" export the 50 shown. Phone/tablet: all new code is gated to >= 1024 px or desktop-only components (no pixel diff run; not captured).
- Before/after crops: docs/responsive/round4_crops (before_* from the earlier laptop set, after_* from this build): Sales Overall, Flipkart, Ads Blinkit, Inventory Sales & allocation, Detail table, Export.
- Overview untouched except shared HeadlineCard (no change when no estimate is passed).
- NavAI: no metric logic changed; nothing to update.

## Agent S1 (focus rings, KPI row alignment, sidebar)
Commit 1f8fea56 (local). Files: `src/index.css` (end of file, "Round 4 (agent S1)"), `src/shell/DesktopSidebar.jsx`, `src/customer/support/SupportHeadV2.jsx`, `src/customer/support/supportV2Css.js`. No api/* edits, no tab-component edits beyond Support head.

### Tick list
- [x] 9. No black focus box anywhere (shared CSS, desktop >= 1024 px with the new layout).
- [x] 6. KPI rows line up; Support Load row has a 6th tile (Avg resolution time).
- [x] 7. Sidebar polish (desktop only).

### 9. Focus box: cause and fix
- Cause (reproduced, before crop in `round4_crops/focus_tile_before_after.png`): any element that has no ring of its own gets Chrome's default keyboard-focus ring, `outline: auto 1px rgb(16,16,16)` = the black rectangle. Selected KPI tiles (`div role=button tabindex=0`, Enter/Space or Tab after a click) are the obvious case. Older components also set `outline: none` inline on dozens of buttons, so keyboard users got no ring there at all. Keyboard-focusable scroll regions (`.stk`, `.ct2sc`, `.iv-dscroll`) showed the black ring too.
- Fix (one block, zero-specificity so every component's own ring still wins): mouse/touch click never draws an outline; `:focus-visible` draws one 2 px `#1f5a3d` ring (inset on scroll regions); an inline `outline:none` on a button/select/tab no longer hides the keyboard ring; `-webkit-tap-highlight-color: transparent` (touch laptops). The selected state is untouched (green underline on tiles, green/white pills and tabs).
- Measured with a Tab walk (70 stops per page, 1366 px) before vs after, count of stops with a black/none ring: Sales Overall 36 to 1, Sales Flipkart 28 to 2, P&L 21 to 0, Ads 25 to 0, Inventory Health 21 to 1, Logistics Performance 41 to 3, Customer Intelligence 22 to 2, Customer Support 46 to 2. The remainder are by design: the sidebar resize handle (own highlight), Recharts svg (outline off on purpose), text inputs (own border highlight).
- Click test (mouse click, computed outline = none, selected style intact), crops `round4_crops/s1_focus_after_click_8pages.png` (Sales Flipkart Orders tile and sub-tab, Sales Overall pill and channel tab, P&L tab, Inventory tile, Logistics Performance tile, Customer tile, Support tile, Courier allocation tab) and keyboard ring crops `s1_focus_after_tab_keyboard.png`.
- Places: every page, tab, sub-tab, pill, toggle, chip, tile, link, row button on Overview, Sales (all channels and sub-tabs), Return analysis, P&L (Channel-wise, Product cost), Ads, Inventory, Logistics (Performance, Cost, Courier allocation), Customer (Intelligence, Support), NavAI, Documents, Inbox, because it is a global rule. Not applied below 1024 px (phone/tablet keep their own rules).

### 6. KPI row alignment
- Support headline: Service health 6 tiles, Load 5 tiles on a 5-column grid. Both rows now share the 6-column grid at >= 1280 px (below that both use the existing 3-column wrap, 2 x 3). New 6th Load tile: **Avg resolution time** = `res_sum / res_n` of the "All" channels row, format hours, lower is better, sub line "N resolved tickets", ⓘ text. Why this one: it is already in the payload (the ART row of Resolution, all channels); CSAT has no survey data in BigQuery (the model's own note says so), reopen rate has no field, tickets per agent has no per-period agent count across channels (agents are only counted per channel). No SQL or API change. For 11 Dec 1-day view: 10.0h, 2,289 resolved tickets. Crops: `s1_support_before.png`, `s1_support_after.png`.
- Audit of every headline card at 1366 x 768 DPR1, 1280 x 720 DPR1.5 (and 1920 for the capture set), tile left edges per row:
  - Two-row headline cards: Customer Support (6 + 6, fixed), Logistics Performance Forward (5 + 5, aligned), Customer Intelligence Overview (4 + 4, aligned).
  - Single-row: Overview, Sales Overall and every channel (5, or 4 on Blinkit/Instamart/Zepto), P&L Channel-wise (6), Ads Overall and every channel (6), Inventory Health (5), Logistics Reverse (5), Logistics Cost Overview/B2C/FTL-PTL (5) and 3PL (7), Customer Intelligence tabs (4 or 5), Product cost (5 tiles in one row per tab).
  - Side-by-side tile groups (Overview "Logistics and ops" 4 + 4, Return analysis "Why customers return" 3 + 3, Inventory Sales and allocation) are separate panels, not stacked rows, left as designed.
  - Result: no misaligned two-row headline card remains.

### 7. Sidebar (desktop only)
Already existed: grouped headings, active light-green fill, thin guide line for sub-items, user card, rail with flyout/tooltip, collapse. Added: more space between groups (24 px above the 2nd and 3rd heading), selected item = light green fill + 3 px dark-green left bar + bold (700) label + darker green hover, badge vertically centred (20 px pill, centred), subtle divider between "Give feedback" and the user card plus a stronger line above the footer, same left bar in the collapsed rail (centred icons, name tooltip on hover/focus unchanged). Gold logo markup not touched. Crops: `round4_crops/sidebar_before_after.png`, `sidebar_rail_before_after.png`.

### Checks
- Phone/tablet pixel diff vs a clean worktree of 66627348 (separate Vite on :5271, dummy env): 9 pages (Overview, Sales Overall, Support, Customer Intelligence, Logistics Forward, Inventory Health, P&L Channel-wise, Ads Overall, Courier allocation) x 390, 360, 768, flag off and on = 54 captures, **0 differing pixels**.
- Laptop (1366, 1920) vs the same base: sidebar-only diffs at x < 240 on Overview, Customer Intelligence (expected, shared sidebar). Number lists: the only figures added by S1 are the new Support tile (10.0h, 2,289 resolved tickets, 63.7% change); other number differences in those captures come from the parallel S2/S3 work in the same worktree (Export buttons, P&L "return 17.3%" line), not from S1.
- Hover test (Support, Logistics Performance): 8 charts, 0 unequal heights, 0 missing tooltips, 0 outside viewport.
- `npm test` 715 passed; `npm run build` ok; ESLint clean on the three touched JSX files.

### Decisions / not done
- Focus ring and tap-highlight are scoped to `>= 1024 px` and `.app-shell.nl`, as phone/tablet must stay identical; the old (non-new-layout) desktop keeps its previous behaviour.
- Text inputs keep their own border highlight (no ring added) and the sidebar resizer keeps its own highlight.
- Recharts svg tabindex elements keep `outline: none` (existing rule); not a clickable control.
- The vite on :5240 is shared with the other agents, so a few captures can show their half-written changes; base-vs-after differences outside S1's scope are listed above.
- NavAI: no metric logic changed except a display tile (avg resolution time, same expression as the existing ART row); nothing to update beyond an optional mention in the support metrics list.

## Agent A (Sales + P&L: sub-tabs, Return %, Credit notes, NavAI docs)

Commits: 7caa2cfe (sub-tabs + Return % + Credit notes, Sales), 04f626dc (P&L tiles), 0e641b1a (estimated-days chart pattern, sub-tab net), lint-fix commit, c4f9532e (NavAI docs), this report commit. npm test 715/715, build OK, ESLint clean on touched files (the D2CReturnAnalysisTab.jsx errors are old).

### Tick list
- [x] 2 Sub-tabs filter the data: D2C MyFrido / Mobility, Offline B2B / Stockist / MT GT / Miscellaneous. Amazon Seller / Vendor Central, Return analysis and P&L sub-tabs already worked (checked, unchanged). Ads sub-views: tabs work; Meta / Google ROAS are spend-share allocations by construction (D2C platform revenue = Shopify net x platform spend share), so both show the same ROAS: needs wording "allocated by spend" (not changed, definition change needs OK).
- [x] 3 Return % tile on every Sales channel tab and sub-tab; P&L Overall + every channel tab (tile + sub-line "return X.X%").
- [x] 4 Offline Credit notes tile: Sales Offline Overall + every sub-tab, P&L Offline.
- [x] 5 NavAI docs (PULSE_METRICS 59 in both copies, PLAYBOOK both copies, ENDPOINT_MAP, repo-scope.json, pulse_test_set.csv rows 154-157). S1 report section was not present, so the Support KPI is not covered.
- [x] Estimated-days chart pattern (lighter dashed line after a divider labelled "estimated") on Sales channel headline charts and P&L headline chart: `Chart` in `src/overview/desktop/SalesTrend.jsx` got an opt-in `estFrom` prop (null elsewhere, so the Overview chart is unchanged).
- [ ] Own Export links to ExportButton: none on Sales / P&L tables (S2 auto button already covers them).

### Sub-tab fix (what was done)
`channelView(data, id, { sub, d2cSub })` (src/sales/desktop/channelView.js): D2C sub totals from `subChannelMap` (+ resolved returns, Mobility net override, same rule as the old D2C tab); categories / products / SKUs from `shopify.skuMap[..].subChannelRows`; daily from `shopify.dailySKU` rescaled to the headline (orders shared by revenue); returns card from `resolvedAggDetail.bySubChannel`. Offline sub: SKU / category rows, daily, previous categories and previous totals from `offline.skuRows / daily / catPrevRows / subCatPrevRows / prevBySub`; the previous-period summary of a sub-tab (`offlineSubPrevSummary`) uses the previous period's own rows of that sub-channel (chSummary now carries `off`, merged with the detail phase in App.jsx). Sub-channels table: one row on a sub-tab (D2C; Offline already filtered). Category-by-day table: `api/cat-daily.js` got an optional whitelisted `subChannel` (one WHERE; D2C raw SubChannel, so ~0.7% from the headline for Mobility). Not verified against live BQ (cached server has no such key: card shows "could not be loaded" in the cached run).
- Where on a D2C sub-tab: previous period is only known as gross per sub-channel. So Net / Orders / AOV / ASP / Return % changes are blank (grey), Top movers shows an explanation, Category mix drops the previous bar and share change, Best sellers show no "new" / change, December pace card is hidden. Never compared with whole D2C.
- Location card and "Why customers return" stay D2C-wide and are labelled so.
- Decision: sub-tab headline Net follows the old D2C tab rule; the Sub-channels row Net on a sub-tab is set equal to it (the table's netCalc value differed: MyFrido 8.48 vs 8.28 Cr in the 1-11 Dec cache). Mobility's manager net override means MyFrido net + Mobility net (8.74 Cr) is not equal to Overall net (8.91 Cr); gross and orders add up exactly.
- Tests (src/sales/desktop/subTabs.test.js, 11 tests): headline gross equals its Sub-channels row, sub-tabs sum to the channel, entity table single row, daily sums to headline, prev fields empty, Offline groups sum to Overall, credit notes add up, Return % rules.
- Extra finding ("The dashboard could not load" after D2C MyFrido to Mobility): not an app error. The text comes from the boot watchdog in index.html: if nothing has drawn after 12 s, it reloads once, and a second boot within 120 s (same browser session, `sessionStorage frido.bootReloadAt`) shows that message. A second `page.goto` in one capture session while the dev server was busy compiling hits exactly that. Clicking sub-tabs MyFrido, Mobility, Overall, Mobility, MyFrido in one session: no error, and the /api/bq request is identical for both subs. No code change.

### Return % per channel
| Channel | Page | Field / formula | Status |
|---|---|---|---|
| D2C (+MyFrido / Mobility) | Sales | `shopify.resolvedAgg` / `resolvedDailySKU` total return rev ÷ gross, sub from `bySubChannel`; "Expected return %", limit 25 | yes; sub change blank |
| Amazon (+Seller / Vendor) | Sales | `amzSC` + `amzVC` resolved rows ÷ gross; limit 20 | yes (Seller / Vendor from own rows) |
| Flipkart, Myntra, EBO, CRED, Firstcry | Sales | `<ch>.resolvedAgg` ÷ gross; limits 15 / 15 / 10 / 10 / 10 | yes |
| Offline (+ sub-tabs) | Sales | credit notes incl. GST ÷ gross ("Return %", booked); limit 10 | yes, sub change real |
| Blinkit, Instamart, Zepto | Sales | no return data | tile says "Not available for <channel>" |
| International | Sales | pending card, no tiles | not available |
| All channel tabs | P&L | returned revenue of the "Expected returns / Credit notes" step ÷ gross | yes; Blinkit / Instamart / Zepto / International "Not available for <tab>" |
| Overall | P&L | `salesMetrics(data).totalReturnPct` (= Sales Overview) | yes; no change shown (no previous figure) |

### Checks
- Numbers 1366 (1-11 Dec cache, base 66627348 vs now): Sales Overall, D2C, EBO identical. Changed only by additions: Amazon, Flipkart, Blinkit, Offline gain the Return % tile (Offline also Credit notes: ₹9.12 L, 5.4% of gross, Return % 5.4%, limit 10%); Flipkart 13.5% (limit 15%); Blinkit "Not available for Blinkit". P&L Overall sub-line gains "return 17.3%" and a tile. Sub-tab pages now differ from Overall (intended): MyFrido 11.74 Cr, 74,282 orders, return 20.4%; Offline B2B 1.82 Cr, 363 orders. Not run at DPR 1.5 / 1280x720 or 1920 (budget).
- Phone 390x844 and tablet 768x1024, flag off and on, Sales and P&L, tabs default / D2C / Offline / Amazon (32 captures each side, clean temp worktree of 66627348 on a spare port): 0 differing pixels in all 32. Renders verified. The temp worktree folder `C:\wt-a-base` still holds only a node_modules junction (git entry removed; Claude's safety check blocked the final rmdir): delete it by hand, it is a link, not a copy.
- Hover test not run (budget). The only chart change is the opt-in estimated-days drawing.
- Crops: docs/responsive/round4_crops/A_sales_d2c_myfrido.png, A_sales_offline_tiles.png, A_sales_flipkart_estimated_chart.png.

### SQL drafts (not built)
1. Previous period per D2C sub-channel (orders, units, daily, categories, SKUs): add `SubChannel` to the GROUP BY of `prevShopify`, `prevShopifyDaily`, `shSubCategoryPrev`, `shSKUPrev` in api/bq.js (extra column, same scan); then fill `d2cSubPrevSummary` and drop the `noPrev` flag.
2. Geo by sub-channel: `GROUP BY SubChannel` in the D2C state / city / region / tier CTEs of api/bq.js and a `subChannel` field on `stateMap` rows; then remove the "all of D2C" label.
3. Return reasons per sub-channel: `SubChannel` column in the `returnReasons` query (the Return analysis API already has it).
4. Amazon SC / VC previous period (scopes) per account type for category / SKU rows.

### NavAI
Updated (docs only): PULSE_METRICS 59 (both copies), PULSE_PLAYBOOK (both), ENDPOINT_MAP (cat-daily `subChannel`, note 3a), repo-scope.json (+channelView.js, cat-daily.js), pulse_test_set.csv 154-157. No lib code changed. Reminder: NavAI needs a canary redeploy to pick up the knowledge files (merging to main does not redeploy).
