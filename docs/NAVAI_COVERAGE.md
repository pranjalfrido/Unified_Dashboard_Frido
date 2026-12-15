# NavAI metric coverage — every dashboard page

_Branch `navai/metric-coverage`, 15 Dec 2026._

For every KPI tile, chart and table column NavAI can be asked about, this file asks three things:
1. Are its name and synonyms in the glossary?
2. Is there a locked SQL or an endpoint path to read it?
3. Is there a test question for it?

Glossary = `docs/PULSE_METRICS.md` → "Glossary — every abbreviation and synonym on the dashboard pages", synced to `frido-data-connector/knowledge/`. Paths = `knowledge/ENDPOINT_MAP.md` and the locked SQL in `knowledge/CLAUDE.md`. Tests = `docs/pulse_test_set.csv`.

**How to read the appendix.** The per-page tables in the appendix were written by read-only audits at the start of this branch, before any fix. Their "knowledge?" and "test?" columns show the state before this branch. The summary below shows the state after it.

## Summary after this branch

| Page | Gaps found at start | Filled on this branch | Still open |
|---|---|---|---|
| **Logistics → Performance** | FASR, RASR, Z-RTO, multi-attempt, NDR (2 definitions), cancel %, EDD breach vs SLA-breach card, 5 TAT averages, TAT buckets: none had a glossary entry or locked SQL. ENDPOINT_MAP said `/api/logistics` returns 500. The MTD-only static files were described as if they covered any range. "fasr" did not switch on the logistics knowledge. | Glossary table (Logistics). Locked SQL extended with every KPI and the bucket query, copied from `api/logistics.js`. Contradiction removed: the endpoint works at all hours, checked from the file history. Static files labelled MTD only. Router keywords added. 30 test rows (15 metrics × Nov and MTD). | Zone-wise numbers: there is no live zone column (see ENDPOINT_MAP Group 1). |
| **Overview** | Logistics & Ops strip: RASR, NDR resolved %, 8 SLA thresholds, RTO/RVP TATs, all-direction denominators, Overview "Total inventory", Top-20 DOI | Glossary "Overview" table, which states that the strip includes reverse shipments. Revenue tiles share the Sales rows. | No test rows for the strip's own denominators. |
| **Sales** | Revenue at Risk, Daily Avg Net Rev, GST, Delivered %, Active Products, Units/Order, Credit Notes %, FBA/MFN, EBO store table, Exchange Deep Dive. Conflicts: Flipkart Returns %, CRED/FC components, cancellation basis, Daily Avg Net Rev label. | All of these are now glossary entries. The conflicts were fixed in `knowledge/CLAUDE.md` and PULSE_METRICS #2, #9, #13. 10 test rows (gross, net, AOV, ASP, CIR value × 2 ranges) and 6 Return Analysis rows. | No per-channel Returns % test rows for EBO, Amazon, Flipkart, Myntra, CRED or FC. No geo-table test rows. |
| **P&L** | The tool had no Returns line. The breakdown's CM1 % was not the page's. Overall P&L was refused. No entries for waterfall, store P&L, watchlist or margin matrix. | `pnl` tool now returns `returns_rev` and `returns_pct_of_gross`. Its breakdown header says which CM1 % it is. Overall gross and net revenue are allowed. Glossary P&L table and waterfall entry added. | **Needs a dashboard change:** sub-views (SC/VC, MyFrido/Mobility, Offline subs), store P&L / EBITDA, and per-product COGS % / CM2 % / ROAS in the breakdown. No P&L numeric test rows were added: the expected values need the `pnl` tool run (BigQuery). |
| **Ads** | Total Spend and D2C ROAS denominators did not match the page. CPM, CPO, impressions, additional spend, spend vs revenue share, pacing, breakeven ROAS, SP/SB/SD and the CRED tab were missing. | ENDPOINT_MAP spend and ROAS rows rewritten to match the page. All terms added to the glossary. A note that campaign / SKU / ad-type tables are not on the page. 2 test rows (total ad spend × 2). | No test rows for the per-platform ROAS variants. |
| **Inventory** | Sales & Allocation mostly missing: Fill Rate (3 versions), Momentum meant the wrong thing. There was an "Inward value" tile that does not exist. Avg sale was said to be 30 days (it is 7). `totalInvt` was said to be all facilities. | ENDPOINT_MAP S&A row rewritten (Momentum, Fill Rate with the PNQ≡MUM swap, ASP, Sales Type Mix). Inward value marked as not on the page; test 78 corrected. #29a set to 7 days. `totalInvt` = Regular. Website Status and slow-moving terms added to the glossary. 4 test rows (DOI × 2, critical low, dead stock). | No test rows for S&A tiles or OOS ageing. |
| **Customers / Support** | Only the headline KPIs were covered. Support had only FRT/ART/TTR. | Glossary "Customers / Support" table: repeat revenue %, acquisition rate, payback, M1/M6, inactive 90+, RFM, ITO/ITU, MCR/FCR, agent FRT, AHT/ACW, answer rate, escalation, SLA attainment. 10 test rows (ROAS, CAC, repeat rate, repeat revenue %, LTV:CAC × 2). | No Support test rows with values. Support data is live-only, with no static file. |
| **Product Cost** | No tool, no endpoint access, no knowledge, no tests. | Glossary table with definitions only. NavAI explains a term and says the numbers are only on the page. | **Needs a decision.** `/api/product-cost` is not in the middleware `NAVAI_READ_API` allowlist (`middleware.js:38-41`). It needs a user JWT, and the same route does writes (approve / adjust / sign-off). A read path needs a dashboard change that adds a read-only action guard. |

## Logistics → Performance (written on this branch; the audits did not cover it)

All of these read through `dashboard_api logistics` first. The static file `logistics-data-forward` is used only for its `dateRange` (MTD); the locked SQL "EXACT SQL for Logistics Performance" is the fallback. Test ids: N = last month (Nov), M = MTD (1–14 Dec).

| Tile / chart / column | Synonyms in glossary | Formula (page) | Path | Test N / M |
|---|---|---|---|---|
| Total shipments | shipments, volume | COUNT forward AWBs created in range | endpoint · SQL `total_shipments` | (component) |
| Delivery % | delivered %, delivery rate | delivered ÷ total | endpoint · SQL `delivery_pct` | 131 / 132 |
| RTO % | return to origin | RTO ÷ total | endpoint · SQL `rto_pct` | 129 / 130 |
| FASR | first attempt success rate, 1st-attempt delivery | delivered with ofd_attempts = 1 ÷ shipments with ≥1 OFD attempt | endpoint · SQL `fasr_pct` | 121 / 122 |
| RASR | re-attempt success rate | delivered with ofd_attempts > 1 ÷ shipments with ≥1 OFD attempt | SQL `rasr_pct` | 123 / 124 |
| Z-RTO | zero-attempt RTO | RTO with no OFD attempt; % of RTO (card) and % of shipments | SQL `z_rto_pct_of_rto` | 125 / 126 |
| Multi-attempt delivered % | multi-att | delivered with > 1 attempt ÷ shipments | SQL `multi_att_del_pct_of_shipments` | 147 / 148 |
| 1st-attempt % of delivered | — | delivered_1attempt ÷ delivered | SQL `first_attempt_pct_of_delivered` | — |
| Cancel % | cancellation rate (shipments) | cancelled ÷ total | SQL `cancel_pct` | 133 / 134 |
| EDD breach % | EDD miss, late delivery | delivered after EDD ÷ delivered with an EDD | SQL `edd_breach_pct` | 135 / 136 |
| SLA breach card | — | open + delivered past SLA (the card's own basis) | endpoint | — |
| NDR % (Logistics NDR tab) | non-delivery report | ≥ 2 attempts ÷ all shipments | SQL `ndr_pct`, PAGE METRICS `ndr_pct` | 127 / 128 |
| NDR % (Overview strip) | — | ≥ 2 attempts ÷ ≥ 1 attempt | SQL `ndr_pct_overview`, PAGE METRICS (scope overview) | — |
| NDR → Delivered / → RTO | NDR resolution | outcome of NDR shipments | endpoint | — |
| Avg processing | order → AWB, O2A | 0–10 d window, 1 dp | SQL `avg_processing` | 141 / 142 |
| Avg pickup | AWB → pickup | 0–14400 min | SQL `avg_pickup` | 143 / 144 |
| S2D | in-transit, ship to deliver | 0–28800 min | SQL `avg_intransit` | 137 / 138 |
| O2D | fulfilment, order to deliver | 0–20 d | SQL `avg_fulfilment` | 139 / 140 |
| RTO TAT | RTO mark → RTO delivered | days | SQL `avg_rto_tat` | 145 / 146 |
| S2A | ship to first attempt | days | SQL `avg_s2a` | — |
| TAT buckets (in-transit, pickup, processing, fulfilment) | TAT distribution | 48 h steps etc. | SQL bucket query | 149 |
| By courier table (FASR, RTO, …) | courier-wise | same formulas by `courier_group` | endpoint · SQL + GROUP BY | 150 |
| Stuck: critical, EDD breached open, RTO 10+ | stuck shipments | — | "EXACT SQL for Stuck Shipments" | — |

## Test rows added on this branch

Ids 121–182, 62 rows. Each metric is asked twice:
- once with the abbreviation for last month (for example "last month's FASR");
- once in plain words for this month till yesterday.

Every row carries `grade=<value>±<tolerance>` in its notes. `frido-data-connector/scripts/grade-test-set.mjs` uses it to grade answers by number.

Sources of the expected values:

| Area | Source |
|---|---|
| Logistics, Nov | the `public/logistics-data-forward.json` snapshot of 1 Dec (commit 50e8623b). Statuses may have moved since, so the tolerance is ±1.5 pp. |
| Logistics, MTD | the current file (asOf 15 Dec 12:52 IST) |
| Sales, Ads | `pnl-data-lastmonth.json` / `pnl-data.json` |
| Customers | `customer-data.json` |
| Returns | `return-analysis-data.json` |
| Inventory | `inv-data-7d.json` |

Row 78 was corrected: the Inward page has no inward-value tile.

---

# Appendix — page audits at branch start (before fixes)


## A1. Sales

**Paths**
- App = `C:/wt-navai-cov/src/App.jsx`
- RC = `C:/wt-navai-cov/api/_returnComponents.js`
- RA = `C:/wt-navai-cov/api/return-analysis.js`
- SMD = `C:/wt-navai-cov/src/sales/salesMobileData.js`
- MCC = `C:/wt-navai-cov/src/sales/mobileChannelConfig.js`

**Knowledge docs**
- EM = `frido-data-connector/knowledge/ENDPOINT_MAP.md`
- KC = `frido-data-connector/knowledge/CLAUDE.md`
- PM = `docs/PULSE_METRICS.md`
- PB = `docs/PULSE_PLAYBOOK.md`
- Test ids are from `docs/pulse_test_set.csv`.

**Terms used in the table**
- "resolved": the return engine in RC. Days older than 15 use real component revenue. The latest 15 days use the SKU's rolling 30-day rate × that day's gross. Exchange is never in the total.
- "server" and "browser" say where the value is computed.

**Unreachable code, not counted:**
- QCTab, OpsTab and CXTab are rendered at App:17100-17102, but `qc`, `ops` and `cx` are not in TABS (App:6628).
- The generic ChannelTab body (App:15639-15708) never runs: Revenue per Unit, Revenue at Risk, Units per Order, Order Status, Category Breakdown and Daily Performance.
- ExchangeSpotlightCard (D2CReturnAnalysisTab:504) and ExchangeFlowCard (:617) are defined but never rendered.

#### Main table

| tab(s) | section | on-screen label | synonyms a user might type | source (endpoint → field) | exact formula (where computed, file:line) | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|---|
| All channel tabs (Overall, D2C, EBO, Amazon, Flipkart, Blinkit, Instamart, Zepto, CRED, Firstcry, Myntra, Offline); desktop hero + mobile `gross` | KPI hero | Gross Revenue Inc GST (Amazon: "· SC + VC"; Blinkit: "· MRP") | gross, GMV, sales, revenue, topline | `/api/bq` → `totalRev` (Overall), `shopify.totals.rev` / `chMap.<Ch>.rev`, `<ch>.totals.rev`; Amazon = `amzSC.rev + amzVC orderedRev`; Offline `revSales` | server SUM(SellingPrice_Inc_GST), all statuses, excluding `_EX`, Credit Note, RTV (bq.js ~2748); Amazon sum is browser (App:10654ff) | yes: PM #1, KC "EXACT formula for Gross Revenue", EM G4 | 1, 13, 46, 15, 38 |
| Overall | hero badges | MoM %, YoY % | MoM, growth, vs last month, YoY | `/api/bq` → `momRev`, `yoyRev` | browser (totalRev−momRev)/momRev and (totalRev−yoyRev)/yoyRev (App AllTab ~8416-8520) | partial: EM L200 (paths only), PM #14 (growth vs previous period) | 8 (MyFrido vs prev) |
| All channel tabs | hero badges | vs previous period % | vs prev, growth, WoW | `/api/bq` → `prevRev`, `prevChMap.<ch>.rev`, `<ch>.prevRev` | browser (cur−prev)/prev; Amazon badge only in the "all" view | yes: PM #14, EM L200 | 8 |
| Overall, D2C, EBO, Amazon, Flipkart, CRED, Firstcry, Myntra | hero sub-line | "X orders · Y units" | orders, units, qty | `nOrders`, `aspQty` (`<ch>.totals.orders/aspQty`) | server; the **units shown = aspQty (COUP/DFA SKUs removed)**, not totalQty (App AllTab hero) | partial: PM #3/#4 say SUM(ItemQty) and do not mention aspQty | 4, 1 |
| QC (Blinkit, Instamart, Zepto), CRED, Firstcry, Offline; mobile `orders` | KPI | Orders (sub: units · cities) | order count | `<ch>.totals.orders` | server COUNT DISTINCT OrderId | yes: PM #3 | 4 |
| Overall; mobile `net` | KPI | Net Revenue (sub: "% of gross") | net sales, realised revenue, NR | `/api/bq` → `netRevenueCalc` | server Σ chMap[ch].netRev (bq.js:2173, Overall reconciliation ~4531); the % sub is browser net/totalRev | yes: EM L193 and L208, PM #2; the % sub: no | 3, 14 |
| D2C; mobile `net` | KPI | Net Revenue Ex GST | net, NR, net sales | `shopify.resolvedAgg`, `shopify.totals.excRev`; Mobility filter `subChannelMap.Mobility.netRev` | browser (resolvedGross − resolvedTotalReturnRev[RTO+CIR+Cancel]) × (1−gstRatio), gstRatio = 1−excRev/resolvedGross (App:9435-9437) | yes: EM L205 (browser formula), L192 | 2 |
| EBO, Flipkart, Amazon SC, Myntra, CRED, Firstcry; mobile `net` | KPI | Net Revenue Ex GST | net, NR | `<ch>.resolvedAgg`, `<ch>.netCalc.excRev` / `<ch>.totals.excRev` | browser max(resolvedGross − totalReturnRev, 0) × (1−gstRatio). Components: EBO and SC: RTO+Return+CIR+Cancel; Flipkart and Myntra: the same four; CRED and FC: Return+Cancel (RC; App EBO ~10170, FK ~11330, CRED 14243, FC 14564, Myntra 14872) | partial: EM L193 chMap.*.netRev; PM #2 lists per-channel rules, but **says CRED/FC = Return only** | 3 |
| Amazon (VC and "all" view) | KPI | Net Revenue (VC part) | net VC | `amzVC` resolved | browser max(gross − ret, 0) × (1−gstRatio), VC components = Return only (App AmazonTab ~10700) | partial: EM chMap.Amazon.netRev | 3 |
| Blinkit, Instamart, Zepto; mobile `net` | KPI | Net Revenue | net | `<ch>.totals.excRev` | **= ex-GST gross; no returns deducted** (App 13639-14242) | partial: PM #2 says "no rates" | 14 |
| Offline; mobile `net` | KPI | Net Revenue ("Ex. credit notes") | net offline | `offline.totalsBySub` → `excRevSales`, `cnExcRev` | browser excRevSales − \|cnExcRev\| (App 15212ff) | partial: EM L160 (offline.totalsBySub, path only) | 15 |
| Overall; mobile `atRisk` | KPI | Revenue at Risk (sub "% of gross") | at-risk revenue, RAR | `orderStatusRevMap` (RTO, Return, Cancelled), `cirRev` | browser live RTO+Return+Cancelled + resolved CIR (mixed); the badge prev uses an estimate (prevRtoOrders+prevCirOrders)/prevOrders × prevRev (App AllTab) | no | no |
| Overall; mobile `aov` | KPI | AOV | average order value, basket size | `/api/bq` → `scopedAOV` | server gross ÷ distinct orders over D2C ex-Intl, Amazon SC, Myntra, Flipkart, Firstcry, CRED (bq.js:1929-1934) | yes: PM #5, EM L195 | 5 (D2C) |
| D2C, EBO, Flipkart, CRED, Firstcry, Myntra, QC, Offline; Amazon (SC-only orders) | KPI | AOV | AOV | `<ch>.totals.rev/orders` | browser gross / orders; Amazon = SC gross / SC orders, hidden in the VC view | partial: EM L195 (D2C only) | 5 |
| Overall; mobile `asp` | KPI | ASP | average selling price, price per unit | `scopedASP` | server gross ÷ aspQty over the same 6-channel scope (bq.js:1929-1934) | yes: PM #6, EM L195 | 41 |
| Every channel tab | KPI | ASP | ASP | `<ch>.totals.rev / aspQty` (Amazon SC+VC units) | browser gross / units | partial: EM L195 (D2C) | 41 |
| Overall, D2C, EBO, Flipkart, CRED, Firstcry, QC; mobile `dailyNet` | KPI | Daily Avg Net Rev | daily net, net run rate, per-day revenue | net KPI ÷ days | browser net / nDays. D2C nDays = days with rev>0 (badge prev uses **gross** prevRev/nDays); QC: excRev / t.days | **no** (PM #13 even says "No revenue DRR on the page") | no |
| Amazon, Offline; mobile `dailyNet` | KPI | Daily Avg Net Rev | daily net | Amazon (SC+VC) gross; Offline revSales | **browser GROSS / days (label wrong)**. Amazon App:11087; MCC note says "gross revenue per day (see backlog)" | no | no |
| Overall, D2C, EBO, Amazon, Flipkart, QC, CRED, FC, Myntra, Offline; mobile `gst` | KPI | GST (sub: "% of gross rev" Overall / "% of net sales" D2C+EBO / "Inc GST − Exc GST" FK / "On net sales" Offline) | GST collected, tax | Overall `gstCollected`; D2C `netCalc.gstCompleted`; Myntra `netCalc.gstCollected` | Overall: totalRev−totalExcRev (server). D2C: gstCompleted / netRevIncGst. EBO, CRED, FC: (gross−ret)−net. FK and QC: rev−excRev. Amazon: (scRev−scExc)+(vcRev−vcExc). Offline: (gross−\|cn\|)−net. All browser except Overall | no (GST appears only inside formulas) | no |
| Overall | KPI | Repeat Customer Rate (sub "X of Y customers") | repeat rate, returning customers | `/api/bq` → `repeatCusts`, `nCusts` | server: **D2C (Shopify) customers in range with an order before start** ÷ customers (bq.js:778) | partial: EM `customer.kpis.repeatRate` (Customer page, different endpoint), PM #42 | no |
| Overall; mobile `returnPct` | KPI | Returns % (sub "₹X of ₹Y gross"; red >10) | return rate, return %, RR | `cancellRev`, `rtoRev`, `returnRev`, `cirRev`, `totalRev` | browser (cancel+rto+return+cir)/totalRev, resolved (App:8516-8517). **Prev badge = (prevRto+prevCir)/prevRev only** | yes: EM L206, PM #7 | no (all-channel) |
| D2C; mobile `returnPct` | KPI | Returns % (sub "RTO+CIR+Cancelled rev"; red >5) | return %, total returns | `shopify.resolvedDailySKU` / resolvedAgg | browser resolved (RTO+CIR+Cancel)/gross (App ~9600). Prev badge is order-based: (prevRto+prevCirOrders)/prevOrders | yes: EM L205, PM #7, KC Returns SQL, PB §7 | 9, 43 |
| EBO, Flipkart, Amazon SC ("Returns % (SC)"), Myntra | KPI | Returns % (EBO sub "RTO+Return+CIR+Cancel rev"; FK red >20) | return % | `<ch>.resolvedAgg` | browser resolved (RTO+Return+CIR+Cancel)/gross. FK prev badge = fkPrevReturnRev/fkPrevDeliveredRev (different denominator). Myntra sub "₹ ret · N orders" (totals.returnOrders) | partial: PM #2 rules; **KC L636 says Flipkart = (Return+RTO)/rev only (wrong)** | no |
| Amazon ("all" / VC views) | KPI | Returns % / Returns % (VC) (red >18, N/A if rollOrders=0) | Amazon return %, VC returns | amzSC/amzVC resolved | all: (SC+VC ret)/(SC+VC gross); VC: return/gross (App 10654ff) | partial: PM #2 | no |
| CRED, Firstcry | KPI | Returns % (red >20) | return % | resolvedAgg | browser resolved (Return+**Cancel**)/gross: overlaps the Cancellation % tile | partial: **PM #2 says Return only** | no |
| D2C; mobile `rtoPct` | KPI | RTO % | RTO, return to origin | resolvedAgg.rto | browser resolved RTO rev / gross (App:9617-9622); prev badge order-based | yes: KC L642 "RTO (in returns, as on Sales)", PB §3 | 43 (10 and 73 route to Logistics) |
| EBO; mobile `rtoPct` | KPI | RTO % | RTO | resolvedAgg | browser resolved **(RTO+Return)**/gross | no | no |
| D2C, EBO; mobile `cirPct` | KPI | CIR % | customer initiated return | resolvedAgg.cir | browser resolved CIR/gross (App:9617-9622) | yes: PM #8, KC "EXACT formula for CIR %" | 11, 43 |
| D2C, EBO, CRED, Firstcry; mobile `cancelPct` | KPI | Cancellation % (CRED/FC red >10) | cancel rate | resolvedAgg.cancel | browser resolved cancel rev (full, incl COD)/gross. D2C prev badge = prevCancelledOrders × cancelRevPerOrder | yes: PM #9 | 42, 43 |
| Myntra; mobile `cancelPct` | KPI | Cancellation % | cancel rate | `myntra.netCalc.cancelRev` | browser **live** cancelRev/rev (not resolved) | partial: KC (Myntra uses FulfilmentStatus) | no |
| Flipkart; mobile `cancelPct` | KPI | Cancellation % (sub: count and ₹) | cancel rate | `fk.status` | browser **order-based** cancelOrders/nOrders (App FK ~11330) | **no** (PM #9 says revenue-based) | no |
| Amazon (SC view); mobile amazon:sc `cancelPct` | KPI | Cancellation Rate | cancel rate | amzSC status counts | browser **order-based** cancelled orders / status total (App:10704-10706) | no | no |
| D2C, EBO; mobile `exchangePct` | KPI | Exchange % | exchange rate | resolvedAgg.exchange | browser exchange rev/gross (not in returns) | yes: KC Returns SQL exchange_pct, EM L202 | 42, 43 |
| Flipkart | KPI | Delivered % | delivery rate (marketplace) | `fk.status` | browser Delivered orders / non-cancelled orders | no (only the Logistics delivery rate is documented) | no (23 is Logistics) |
| Flipkart | trend chip | "Returns: N (x% of orders)" | return count | `fk.categories` totalReturns | browser count / orders | no | no |
| Flipkart, Myntra | banner | estimated days ("7-day rolling avg estimate") | estimated, backfill | `<ch>.estimatedDays` | server backfill for missing recent days | yes: PM #3 note | no |
| Myntra; mobile `activeProducts` | KPI | Active Products | live SKUs, SKU count | `myntra.totals.skus` | server distinct SKUs | no | no |
| Offline; mobile `upo` | KPI | Units / Order | UPO, basket units | `offline.totalsBySub` | browser round(qty/orders) | no | no |
| Offline; mobile `creditNotesPct` | KPI | Credit Notes % | CN %, offline returns | `cnRev`, `revSales` | browser \|cnRev\|/grossRev; **badge compares the CN ₹ amount, not the %** | no (KC only says credit notes are excluded) | no |
| Amazon ("all" view); mobile amazon:all `grossSc`/`grossVc` | KPI | Gross Rev · Seller Central / · Vendor Central (sub "% of total") | SC, VC, 1P/3P | `amzSC.rev`, `amzVC` ordered rev | browser value and share of SC+VC | partial: PB §4 (ask back SC vs VC) | 36, 4 |
| Overall | trend card | "<Group> Gross Revenue / Net Revenue / Units by Channel" (area + tooltip per channel) | channel trend, daily by channel | `dailyArr` → `<Ch>`, `<Ch>_net`, `<Ch>_u` | ch_net = gross × chMap.netRev/rev (server, bq.js:2187-2200) | yes: EM L201 | 13 |
| Overall; mobile `channelShare` | table | Channel Share (Gross Rev / Net Rev toggle; value, share %) | channel mix, contribution | `chMap.*.rev/netRev` | browser rev / Σ (App:8368) | yes: EM L208, PM #10 | 3, 14, 15 |
| Overall | table | Revenue by Channel (Net Revenue / Gross Revenue Inc GST / Units; a column per channel + Total, daily rows) | daily channel table | `dailyArr` | server values (App:7025) | yes: EM L201 | 3, 14 |
| Overall, D2C, EBO, Amazon, FK, QC, CRED, FC, Myntra, Offline | card | Category Revenue / Product Revenue / SKU view (rev, % of total) | category mix, top products, top SKUs | `catMap` / `<ch>.categories` / `skuRows` | browser rev / totalRev (components.jsx:146); Zepto denominator t.rev | yes: EM L196-198, PM #11/#12 | 6, 7, 44, 119, 120 |
| Overall, D2C, EBO, Amazon (SC), CRED, FC, Myntra, QC, Offline; Flipkart region only; mobile `regionTier` | card | Geography Breakdown: Region / City Tier (rev, share %) | region, zone, tier | `regionRows`, `tierRows` (`<ch>.regionRows`) | browser share (App:8991). **QC region/tier "orders" = summed units** | partial: EM L199 (paths only) | no |
| Overall + every channel; mobile `geo` | table | Top States / Top Cities: Net Rev (Overall shows share/gross), vs Prev, Orders, Cum % | state-wise, city-wise | `stateMap`, `cityRows` / `<ch>.stateRows` | browser (App:9101, columns 9152-9169). Overall "Net Rev" label shows gross/share | partial: EM L199 (paths only) | no |
| D2C, EBO, FK, CRED, FC, Myntra, Amazon (SC only) | geo table | Return % (per state/city) | state return rate | geo component maps | browser v.returnRev/v.rev with geo component sets (shopify; amazonSCGeo/flipkartGeo/myntraGeo = Return+Cancel; eboGeo = Return+CIR+Cancel) (App:9562-9609) | no | no |
| D2C, EBO, Offline, Amazon | geo table | Net Rev (D2C = gross × netShrink), AOV (on gross), ASP (QC) | state AOV | same | browser. Amazon city share denominator = SC+VC total while rows are SC only | no | no |
| Overall; mobile `categories` | matrix | Category Revenue Matrix · All Channels: Gross Rev / Share, Net Rev, vs Prev, Units, DRR, ASP, Return % | product table, category table, DRR, run rate | `skuRows` / `catMap` + prev | browser SMD matrixRows/makeMapRow: net = (gross−cancel−rto−cir−return)×(1−gstRatio)×netScale; DRR = units/daysInRange shown as max(1, round); ASP = gross/units; vs Prev = (net − prevGross×netShrink)/prevNet | partial: DRR PM #13; Gross/Units EM L197; per-row Net, vs Prev, ASP: no | 44, 101, 103, 117, 118 |
| D2C, EBO; mobile category sorts | matrix | Cancel %, RTO % (EBO = RTO+Return), CIR %, Exchange %, Total Return % (red Cancel >3, RTO >9, CIR >9, Exch >6, Total >20) | product return %, SKU return % | resolvedBySkuOf | browser per-row comp/gross; total = sum of 4 (SMD) | partial: KC "SKU return %" uses a different formula (mature window, prepaid cancel) | 12 |
| Amazon, FK, CRED, FC, Myntra | matrix (simpleReturns) | Return % | product return % | resolvedBySkuOf | browser returnRev/gross; Amazon = rto+cir+cancel+return+vcReturn | partial: KC SKU return % (differs) | no |
| QC, Offline | matrix (noReturns) | Gross, Net (= excRev for QC), vs Prev, Units, DRR, ASP | — | `<ch>.categories` | browser | partial: PM #13 | no |
| All matrices (desktop expand) | drill-down | per-date rows: Gross, Net, Units… | daily by product | `/api/cat-daily` → `subCatDateMap.<Cat>.<Sub>.<date>` | browser net = (gross−cancel−rto−cir)×(excRev/gross) (App:7832; fetched App:7550) | yes: EM L211 (paths) | no |
| D2C | trend | Revenue & Returns Trend: Gross Revenue, Net Revenue, "Return % (RTO+CIR)", Exchange % | daily trend | `shopify.daily` / resolvedDailySKU | net = gross × netRev/totalRev; **"Return % (RTO+CIR)" includes cancel**; cancel series hidden (App:9954-10000) | partial: EM L201 | 13 |
| EBO | trend | Gross, Net, "Return % (RTO+CIR)" (incl cancel), Cancellation % | — | `ebo.daily` | net uses netShrinkFactor; prevNetRev estimated from current shrink (App:10190-10193) | no | no |
| Amazon | trend | Revenue/Orders/Units toggle: Gross Revenue, Net Revenue, SC Rev, VC Rev, "VC Orders" | Amazon daily | `amzSC.daily`, `amzVC.daily` | net daily uses **live** netCalc rates; **"VC Orders" = VC units** (App:11109-11251) | no | no |
| Flipkart | trend | Gross Rev / Orders / Units, Net Revenue, Return % line, Avg reference line | — | `flipkart.daily` | browser | no | no |
| CRED, FC, Myntra | trend | Gross / Orders / Units, "Net Revenue" | — | `<ch>.daily` | **net line = excRev (ex-GST only, not after returns)**, unlike the KPI | no | no |
| QC | trend | Gross Revenue only (TrendAnalysisCard) | — | `<ch>.daily` | components.jsx:522, no netRatio | no | no |
| Offline | trend | Gross Revenue, Net Revenue, Orders, Units | — | `offline.daily` | browser daily net | no | no |
| Amazon; mobile `accounts` | card | Channel · Account Breakdown: SC·FBA, SC·MFN, VC accounts (rev, units) | FBA vs MFN, fulfilment split | `amzSC.byFulfilment`, `amzVC` accounts | server sums | no (FBA appears in KC only for inventory) | no |
| EBO; mobile `stores` | table | Store-wise Sales · EBO: Store, Orders, Units, Gross Rev / Share, Net Rev, Cancel %, CIR %, Total Return %, AOV | store-wise, EBO store | `ebo.storeRows` (api/_store_pnl.js) | Net = server r.netRev; Total Return = (cancel+rto+return+cir)/gross (browser) (App:10548-10620) | partial: EM L160 lists ebo.storeRows under P&L only | no |
| D2C, EBO; mobile `reasons` | table | Return Reasons · D2C: reason count, % of total, % per category, sub-reason % of reason | why returned, return reasons | bq shopify return reasons | browser shares (App:9236); hidden under a sub-channel filter | partial: EM L209 returnReasons (Return Analysis endpoint) | no |
| D2C mobile | card | ReturnEntryCard: Return %, Cancel, RTO, CIR | — | `/api/return-analysis` → `kpis` | server, live (src/sales/ReturnEntryCard.jsx) | yes: EM L209 | 71 |
| All tabs (mobile) | sparkline list | SparkKpiCard per KPI (same labels as tiles) | — | daily series | D2C Returns % sparkline = rto+cir only | no | no |
| Return Analysis (D2C) | KPI tiles + prev | Revenue, Return %, Cancel %, RTO %, CIR %, Exchange % | return analysis, actual returns | `/api/return-analysis` → `kpis.*`, `kpis.prev*` | server live: Return % = (rto+cir+return+PREPAID cancel)/gross (computeNetRevenueMeasures, api/_bq.js:265-311). **kpis.rtoRev = rto+return** | yes: EM L209, PM #7, KC Returns SQL (actual), PB §7 | 71, 12, 43 |
| Return Analysis | chart | Return Metrics Trend: Revenue, Return % (Overall), Cancellation %, RTO %, CIR %, Exchange %; day/week/month | return trend | `dailyTrend` | week/month = **plain average of daily %** (returnAnalysisData.js groupReturnTrend) | partial: EM dailyTrend (path only) | no |
| Return Analysis; mobile | table | Top Products · High Returns: ₹ lost / Units lost, "% of gross rev"; Qty/Rev toggle; payment filter | top returned products | `topProducts` | server lost = RTO+CIR+Return+Cancelled (full cancel); % = lost_rev/gross_rev (RA) | yes: EM L209 | 12 |
| Return Analysis | tables | Category-wise Return Breakdown; Last 12 Months Summary: Revenue/Qty, Cancel %, RTO %, CIR %, Exchange %, Total Return % | category return %, monthly returns | `categoryTable`, `monthlyTable` | server. The qty basis has rtoPctQty incl return qty; totalReturnPctQty = (cir+rto+return+cancel qty)/qty (RA:418-441; components.jsx:718) | partial: EM L209 (no qty basis) | no |
| Return Analysis; mobile | table | Payment Type-wise Return Breakdown (Total/Cancel/RTO/CIR/Exch; Overall column) | COD vs prepaid returns | `paymentTypeTable` | server; Overall weighted by revenue or qty | partial: EM L209 | no |
| Return Analysis | table | Return Reasons · Detail (All/CIR/Exch): Reason, Count, % Share, Revenue Impact | reasons | `returnReasons`, `exchangeReasons` | server | yes: EM L209 | no |
| Return Analysis | chart | Cancellation · Days Since Order (stacked month × bucket) | cancel ageing | `cancelByBucket` | server, one count per order | yes: EM L209 | 71 |
| Return Analysis; mobile | table | Exchange Deep Dive · SKU-wise: Total Qty, Exch Qty, Exch %, Exch Rev, Top Exch Product 1-3 + share | exchange by SKU | `exchangeBySku` | server **qty-based** exch_qty/total_qty | no | no |

#### Same label, different formula

| label | meanings |
|---|---|
| Returns % | <ul><li>Overall: cancel+rto+return+cir resolved; its prev badge uses rto+cir only.</li><li>D2C: RTO+CIR+Cancel.</li><li>EBO, FK, Amazon SC, Myntra: +Return.</li><li>CRED, FC: Return+Cancel.</li><li>Amazon VC: Return only.</li><li>Return Analysis: live, prepaid-only cancel.</li><li>Overview (overviewMetrics.js:7-16): cancel+rto+return+cir.</li><li>Geo tables: per-geo component sets.</li><li>D2C/EBO prev badges are order-count based.</li><li>KC L636 has Flipkart as (Return+RTO)/rev, which does not match the code.</li><li>PM #2 has CRED/FC as "Return only", which does not match the code.</li></ul> |
| RTO % | <ul><li>D2C: RTO rev/gross.</li><li>EBO: (RTO+Return)/gross.</li><li>Return Analysis: rtoRev includes Return.</li><li>Logistics: shipment-based COUNTIF RTO / AWBs (api/logistics.js:481).</li></ul> |
| Cancellation % | <ul><li>Revenue, resolved, full cancel: D2C/EBO/CRED/FC.</li><li>Revenue, live: Myntra.</li><li>Order-based: Flipkart, Amazon SC "Cancellation Rate".</li><li>Revenue, live: Return Analysis.</li><li>Shipment-based: Logistics "Canc %".</li></ul> |
| Net Revenue | <ul><li>Ex-GST after returns: D2C/EBO/marketplaces.</li><li>Ex-GST only, no returns: Blinkit/Instamart/Zepto KPI and CRED/FC/Myntra trend lines.</li><li>After credit notes: Offline.</li><li>KC "EXACT formula for Net Revenue" uses mature-window rates and prepaid cancel, a different method from the tile.</li></ul> |
| Daily Avg Net Rev | <ul><li>Net per day on most tabs.</li><li>**Gross** per day on Amazon and Offline.</li><li>D2C badge prev is gross per day.</li></ul> |
| Exchange % | <ul><li>Revenue/gross on tiles.</li><li>Qty-based in Exchange Deep Dive.</li></ul> |
| Units (hero) | <ul><li>aspQty (COUP/DFA removed) on the hero.</li><li>All units in matrices and PM #4.</li></ul> |
| Repeat Customer Rate | <ul><li>D2C-only on the Overall Sales tile (bq).</li><li>Customer page `kpis.repeatRate` is a different endpoint.</li></ul> |
| "Return % (RTO+CIR)" legend | D2C/EBO trend actually includes cancel. |
| "VC Orders" | Amazon trend: actually units. |
| QC region/tier "orders" | Actually units. |
| Overall geo "Net Rev" | Shows gross/share. |
| Revenue at Risk | Live RTO+Return+Cancel mixed with resolved CIR. |

#### Biggest gaps
1. Several tiles appear in no knowledge doc and no test: Revenue at Risk, Daily Avg Net Rev, GST, Delivered %, Active Products, Units/Order, Credit Notes %, the Amazon FBA/MFN account breakdown, the EBO store-wise table and the qty-based Exchange Deep Dive.
2. The knowledge conflicts with the code in places: KC L636 (Flipkart Returns %), PM #2 (CRED/FC "Return only"), PM #9 (cancellation "revenue-based", but Flipkart and Amazon SC are order-based and Myntra is live) and PM #13 ("no revenue run rate"). The mislabelled Amazon/Offline "Daily Avg Net Rev" (really gross) and Blinkit/Instamart/Zepto "Net Revenue" (really ex-GST gross) are not documented either.
3. The test set is almost all D2C. There are no questions for per-channel Returns/Cancel % (EBO, Amazon, Flipkart, Myntra, CRED, FC), geo tables (state/city/region/tier and their Return %), trends other than D2C, Return Analysis breakdowns (category, payment type, reasons, 12-month) or the Overall all-channel Returns %, AOV and Repeat rate.

## A2. Overview and Customers / Support

This was a read-only audit. I did not open any credentials files.

**File abbreviations used in the table.** All paths are under `C:/wt-navai-cov/`.

| Abbreviation | File |
|---|---|
| A | `src/App.jsx` |
| OM | `src/overview/overviewMetrics.js` |
| ML | `src/overview/metricLabels.js` |
| BSM | `src/overview/BusinessStateMobile.jsx` |
| CSM | `src/overview/ChannelScorecardMobile.jsx` |
| LOM | `src/overview/LogisticsOpsMobile.jsx` |
| TSM | `src/overview/TopStatesMobile.jsx` |
| CMV | `src/customer/CustomerMobileView.jsx` |
| CD | `src/customer/customerDerive.js` |
| CR | `src/customer/customerRules.js` |
| SM | `src/customer/supportModel.js` |
| CSP | `src/CustomerSupportPage.jsx` |
| CSMob | `src/customer/CustomerSupportMobile.jsx` |
| MT | `src/config/metricTargets.js` |
| bq | `api/bq.js` |
| _bq | `api/_bq.js` |
| cust | `api/customer.js` |
| cs | `api/customer-support.js` |
| lg | `api/logistics.js` |
| gic | `scripts/generate-inv-cache.mjs` |

**Knowledge-file abbreviations.**

| Abbreviation | File |
|---|---|
| EM | `frido-data-connector/knowledge/ENDPOINT_MAP.md` |
| KC | `frido-data-connector/knowledge/CLAUDE.md` |
| PM | `docs/PULSE_METRICS.md` |
| PB | `docs/PULSE_PLAYBOOK.md` |
| TS | `docs/pulse_test_set.csv` |

In the knowledge column, "L" means a line number and "#" means a PULSE_METRICS entry number. Note that KC L18 makes every Customers and Support answer start with an "Unverified, please cross-check" prefix.

**Data sources**
- **Overview, sales figures:** `/api/bq` (staged loading).
- **Overview, logistics:** `/logistics-data.json` `current` if its date range matches, otherwise `POST /api/logistics {start,end}`. The range is maturity-adjusted and no `shipmentType` is sent, so forward and reverse shipments are both counted (A:21250-21283, lg:80).
- **Overview, customer figures:** `/api/customer`.
- **Overview, inventory:** `/inv-data-7d.json`.
- **Customers page:** `/api/customer`, or `public/customer-data.json` through `loadView`.
- **Customer Support:** `/api/customer-support` (table `cs_dashboard_unified`).

#### OVERVIEW

| page | section | on-screen label | synonyms | source (endpoint · field) | formula incl. denominator | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|---|
| Overview | Sales Trend (desktop tile; mobile master card tile "Gross rev") | Gross Revenue | gross sales, GMV, topline, revenue | bq · `totalRev` | server: Σ SellingPrice_Inc_GST, all channels, including estimated Flipkart/Myntra days (bq:2748). Mobile ▲ = (totalRev−prevRev)/prevRev, browser (A:5836, A:6087) | yes PM#1; EM L206-208 | 38 |
| Overview | Sales Trend, mobile sub-line | "n orders · n units" | — | bq · `nOrders`, `totalQty` | server (bq:2748) | yes PM#3-4 | no |
| Overview | Sales Trend | Net Revenue / "Net rev" | net sales, NR, realised revenue | bq · `netRevenueCalc` | server: Σ chMap[ch].netRev. Each resolved channel = (Σgross − ΣtotalReturnRev) × excRev/gross (bq:4511-4531). Other channels use the computeNetRevenueMeasures retained share (bq:1767-1780; _bq:265). Ex-GST. Mobile ▲ comes from a second previous-period call (A:6064-6090) | yes EM L193, L208; PM#2 | 3 (total ₹42.31 Cr) |
| Overview | Sales Trend (desktop only) | Prev Period (tile and dashed chart line) | previous period, last period revenue | bq · `prevRev`; `prevDailyArr[i].rev` | server: gross inc GST of the equal-length prior range (bq:2715, 2724). The chart lines up the two periods by index (OM:29) | yes EM L200 | no |
| Overview | Sales Trend | Orders | order count | bq · `nOrders` | server: COUNT DISTINCT OrderId plus estimates. ▲ = vs `prevOrders`, browser (A:5837) | yes PM#3 | no |
| Overview | Sales Trend | Units | qty, units sold | bq · `totalQty` | server: SUM(ItemQty) | yes PM#4 | no |
| Overview | Sales Trend | AOV (Inc. GST) | average order value, basket value | bq · `blendedAOV` | server: adjTotalRev ÷ adjNOrders, **all channels** (bq:2749) | yes EM L207 | no (TS 5 is the D2C AOV) |
| Overview | Sales Trend (desktop only) | ASP (Inc. GST) | average selling price, price per unit | bq · `totalRev`, `aspQty` | browser: totalRev ÷ (aspQty‖totalQty). aspQty leaves out COUP/DFA units (bq:270; OM:9) | yes EM L207 | no (TS 41 is D2C) |
| Overview | Sales Trend | Return % | return rate, returns %, total returns | bq · `cancellRev`, `rtoRevDirect`, `returnRev`, `cirRev`, `totalRev` | browser: (cancel + RTO + Return-status + CIR) ÷ totalRev × 100 (OM:10-15). The parts are server-side from the resolved engine: full cancellation including COD; returnRev includes offline credit notes (bq:4532-4541) | yes EM L206; PM#7 | no (TS 9/43 are D2C) |
| Overview | Sales Trend chart (desktop) | Gross Revenue series (daily / weekly / monthly) | sales trend, daily revenue | bq · `dailyArr` | browser: per day, Σ of the channel keys that are not `_o`, `_u` or `_net` (OM:23-31). Grouped weekly or monthly (OM:38-55) | yes EM L201 | no (TS 13 is D2C) |
| Overview | Sales Trend chart (mobile) | Net rev / Orders / Units / AOV per point | — | bq · `dailyArr` `<Ch>_net`, `_o`, `_u` | browser: Σ `_net`, Σ `_o`, Σ `_u`. AOV point = revenue ÷ orders (OM:26-28; A:6091-6097) | yes EM L201 | no |
| Overview | Channel Scorecard header | "N active channels" | channel count | bq · `chMap` | browser: number of channels with rev > 0 (A:5849) | no | no |
| Overview | Channel Scorecard card (desktop and mobile) | channel revenue (D2C, Amazon, …) | revenue by channel, channel sales | bq · `chMap[ch].rev` | server: gross inc GST. D2C = Shopify including International (bq:1785-1795) | yes EM L187; PM#10 | 15 |
| Overview | Channel Scorecard | ▲/▼ % or "New" | channel growth, MoM | bq · `prevChMap[ch].rev` | browser: (rev − prev) ÷ prev (A:6288-6289) | yes EM L208 | no |
| Overview | Channel Scorecard | "x% of revenue" | channel share, channel mix | bq | browser: chMap.rev ÷ totalRev × 100 (A:6287) | yes EM L208 | 15 (share) |
| Overview | Channel Scorecard | "n orders" | channel orders | bq · `chMap[ch].orders` | server | yes EM L187 | 4 |
| Overview | Channel Scorecard | Net Rev | channel net revenue | bq · `chMap[ch].netRev` | server: same as Net Revenue above | yes EM L193 | 3, 14, 15 |
| Overview | Channel Scorecard | AOV | channel AOV | bq | browser: chMap.rev ÷ chMap.orders (A:6291) | partial (EM L195 covers D2C only) | 5 (D2C only) |
| Overview | Channel Scorecard | Return % (with green/amber/red at 8/15, MT:12) | channel return rate | bq · `<ch>.resolvedDailySKU` or `resolvedAgg` | browser: Σ totalReturnRev ÷ Σ gross. D2C excludes International; Amazon = SC + VC; Flipkart, Myntra, EBO, CRED, Firstcry. Offline = chMap.offline_sales.returnRev ÷ rev (credit notes). Quick commerce and International show "—" (A:5860-5888) | partial (EM L205 has the D2C formula only) | 9 (D2C only) |
| Overview | Product Performance (desktop table; mobile ranked list) | Revenue (Inc. GST) / "Gross rev" | top products, product revenue, sub-category sales | bq · `skuRows` | browser: Σ rev grouped by subCategory; "Others" excluded (A:5996-6041, A:6345) | yes EM L197 | 6, 44, 101, 103, 117, 119 (Sales page) |
| Overview | Product Performance | share % under revenue / mobile "Share" | product share | bq | browser: g.rev ÷ totalRev (A:6403, A:6140) | no | no |
| Overview | Product Performance | Units | units sold | bq · `skuRows.units` | browser: Σ | yes EM L197 | 101, 103 |
| Overview | Product Performance | ASP | product ASP | bq | browser: g.rev ÷ g.units. All units counted, COUP/DFA not removed (A:6409, A:6141) | no | no |
| Overview | Product Performance | Return % | product return rate | bq · `subCatMap["Cat::Sub"]` (resolved cross-channel override, bq:4543-4580) | browser: (cancel + RTO + CIR + Return) ÷ subCatMap.rev × 100 (A:6047-6051) | no | no |
| Overview | Product Performance | Net Revenue / "Net rev" | product net revenue | bq · `subCatMap` | browser: excRev × max(0, 1 − returnSum/rev) (A:6052-6053) | no | no |
| Overview | Top States (map tooltip and list; mobile ranked rows) | state revenue | revenue by state, geography | bq · `stateMap[st].rev` | server (bq:1744) | yes EM L199 | no |
| Overview | Top States (mobile) | state share % / Share | state share | bq | browser: rev ÷ totalRev (TSM:237) | no | no |
| Overview | Top States (mobile sheet) | Orders | state orders | bq · `stateMap.orders` | server | yes EM L199 | no |
| Overview | Top States (map tooltip / mobile "Top cities") | city revenue and % of state | city sales | bq · `cityRows` | browser: top 10 cities, c.rev ÷ state rev (TSM:239, 271) | yes EM L199 | no |
| Overview | Logistics & Ops header / mobile hero | Total Shipments | shipments, volume | lg · `kpis.total_shipments` | server: COUNT DISTINCT awb, **forward and reverse** (lg:195) | yes EM L16 (forward only) | 23 |
| Overview | Ops Performance / mobile ring and "Delivered" tile | Del. % | delivery rate, delivered % | lg · `delivered`, `total_shipments` | browser: delivered ÷ total_shipments (OM:68) | yes EM L17; PM#16 (forward denominator) | 23 |
| Overview | Ops Performance / mobile Delivery health | RTO % | return to origin | lg · `rto` | browser: rto ÷ total_shipments (OM:69) | yes EM L17; PM#15; KC L225 | 10, 73 |
| Overview | Ops Performance / mobile Courier quality | SLA Breach % | EDD breach, late delivery | lg · `sla_breach` (delivery_date > edd, lg:204) | browser: sla_breach ÷ **total_shipments** (OM:71) | partial (EM L32 has the "÷ total" card; EM L20 has the other definition) | 26 (other definition) |
| Overview | Ops Performance / mobile | Z-RTO % / Zero-attempt RTO | zero attempt RTO | lg · `z_rto` (RTO with 0 out-for-delivery attempts, lg:208) | browser: z_rto ÷ total (OM:70) | partial (EM L32 names it only) | no |
| Overview | Ops Performance / mobile | FASR % / First attempt | first attempt success rate | lg · `delivered_1attempt`, `total_ofd_attempts` | browser: delivered on 1 attempt ÷ shipments with ≥1 attempt (OM:72) | yes EM L32 | no |
| Overview | Ops Performance / mobile | RASR % / Reattempt | reattempt success rate | lg · `delivered_multi` | browser: delivered after >1 attempt ÷ total_ofd_attempts (OM:73) | no | no |
| Overview | Ops Performance / mobile | NDR % | non-delivery, failed delivery | lg · `ndr_count` (≥2 attempts), `ndr_denom_attempted` (≥1) (lg:235-236) | browser: ≥2 attempts ÷ ≥1 attempt (OM:92) | yes EM L22; PM#20 | 27 (other definition: 16.8%) |
| Overview | Ops Performance / mobile | NDR Resolved % | NDR resolution | lg · `ndr_resolved_delivered` | browser: delivered after ≥2 attempts ÷ ndr_count (OM:93) | no | 27 (tab-based "52.9% delivered", other definition) |
| Overview | TAT strip / mobile Speed & SLA (Forward) | Order → AWB | processing time | lg · `fwd_avg_processing` (0–10 d, lg:259) | server average. The browser reads the fwd_ field, falling back to the plain one (OM:62, 75) | yes EM L19 | no |
| Overview | TAT / mobile Forward | AWB → Pickup | pickup TAT | lg · `fwd_avg_pickup` | server (OM:76) | yes EM L19 | no |
| Overview | TAT / mobile Forward | Pickup → Delivery | in-transit TAT, S2D, delivery TAT | lg · `fwd_avg_intransit` | server (OM:77) | yes EM L19; PM#17; KC L226 | 26, 47 |
| Overview | TAT / mobile "Order → delivered" | Order → Del. | fulfilment TAT | lg · `fwd_avg_fulfilment` (0–20 d, lg:262) | server (OM:74) | yes EM L19 | 26 |
| Overview | TAT / mobile RTO tab | AWB → RTO Mark | — | lg · `fwd_avg_awb_to_rto_mark` (0–30 d, lg:276) | server (OM:95) | no | no |
| Overview | TAT / mobile RTO tab | RTO Mark → RTO Del | RTO TAT | lg · `fwd_avg_rto_tat` (lg:273) | server (OM:94) | partial (EM L19 names avg_rto_tat) | no |
| Overview | TAT / mobile RTO tab end-to-end | AWB → RTO Del. | — | lg · `fwd_avg_awb_to_rto_delivered` | server (OM:96) | no | no |
| Overview | TAT / mobile Reverse tab | RVP → Pickup / "Created → pickup" | reverse pickup TAT | lg · `avg_rvp_created_to_pickup` | server (OM:109) | no | no |
| Overview | TAT / mobile Reverse tab | RVP Pickup → Del. | — | lg · `avg_rvp_pickup_to_delivery` | server (OM:110) | no | no |
| Overview | TAT / mobile Reverse end-to-end | RVP → Del. / "Return created → delivered" | reverse TAT | lg · `avg_rvp_tat` (0–30 d, lg:255) | server (OM:111) | no | no |
| Overview | SLA Thresholds / mobile "SLA met" | Processed ≤24h ("n of d") | — | lg · `fwd_processed_within_24h`, `fwd_orders_with_order_date` | browser: ÷ forward orders that have an order date (OM:85) | no | no |
| Overview | SLA Thresholds | Picked Up ≤24h | — | lg · `fwd_picked_up_within_24h`, `fwd_orders_picked_up` | browser (OM:86) | no | no |
| Overview | SLA Thresholds | Del. ≤3d of Pickup | — | lg · `fwd_delivered_within_3d_of_pickup`, `fwd_orders_delivered_total` | browser (OM:87) | no (EM L28 TAT buckets are a different cut) | no |
| Overview | SLA Thresholds | Del. ≤5d of Order | — | lg · `fwd_delivered_within_5d_of_order` | browser: ÷ orders delivered (OM:88) | no | no |
| Overview | SLA Thresholds | RTO ≤5d of Mark | — | lg · `fwd_rto_delivered_within_5d_of_mark`, `fwd_rto_completed` | browser (OM:100) | no | no |
| Overview | SLA Thresholds | RTO ≤10d of Mark | — | lg · `…10d_of_mark` | browser (OM:101) | no | no |
| Overview | SLA Thresholds / mobile "Picked up ≤ 2d of created" | RVP ≤2d of Created | reverse pickup SLA | lg · `rvp_done_within_2d_of_created`, `rvp_created` | browser (OM:107) | no | no |
| Overview | SLA Thresholds / mobile "Delivered ≤ 5d of pickup" | RVP Del. ≤5d of Done | — | lg · `rvp_delivered_within_5d_of_done`, `rvp_done` | browser (OM:108) | no | no |
| Overview | State of the Business · Customer (D2C) / mobile split bar | New Customer Revenue / "New customers" | first-time buyer revenue | cust · `kpis.grossSales`, `repeatRevenue` | browser: max(0, grossSales − repeatRevenue), inc GST (OM:128) | no | no |
| Overview | same | Repeat Customer Revenue / "Repeat customers" | returning-customer revenue | cust · `kpis.repeatRevenue` | server: Σ order_rev_inc where first order is before start (cust:134) | no | no |
| Overview | mobile split bar | new vs repeat share % | — | cust | browser: new ÷ (new + repeat) (BSM:74-75) | no | no |
| Overview | same | **LTV (lifetime avg)** (desktop) / LTV "12-month avg" (mobile) | lifetime value | cust · `kpis.ltv12` | server: Σ RFM revenue ÷ Σ RFM customers over the trailing 365 days to end, ex-GST (cust:1000-1002, 275-283) | yes EM L177; PM#43 | no |
| Overview | same | Repeat Rate (+ mobile "n repeat") | repeat customer rate | cust · `kpis.repeatRate`, `returningCustomers` | server: returning ÷ total customers **in the period** (cust:1097) | yes EM L175 | no |
| Overview | same | Total Customers / mobile "Customers" | unique customers | cust · `kpis.totalCustomers` | server: COUNT DISTINCT Shopify CustomerId in range (cust:124) | yes EM L174 | no |
| Overview | same, sub-line | "n new this period" | new customers | cust · `kpis.newCustomers` | server: first order date inside the range (cust:125) | yes EM L174; PM#42 | no |
| Overview | State of the Business · Inventory / mobile "Inventory alerts" | Stockout-Risk SKUs / "Stockout risk" | critical/low SKUs, at-risk SKUs | inv-data-7d · `summary.criticalLowCount` | server: number of SKUs with status Critical or Low, company-wide (gic:486) | partial (EM L97 uses statusBreakdown) | 19, 45 (lists, not this count) |
| Overview | same | Dead Stock (units) + "n SKUs, no sale in 90d" | dead inventory, non-moving | `summary.deadStockUnits`, `deadStockCount` | server: SKUs with stock > 0, no sale in 90 days, not a new launch (gic:207, 494) | yes EM L99; PM#30 | no |
| Overview | same | Total Inventory + "Across n SKUs" | total stock, sellable inventory | `summary.totalInvt`, `skuCount` | server: **all facility types** (gic:483-485) | yes, but EM L92 says the page tile is Regular-only and NOT summary.totalInvt | 16 (Regular basis) |
| Overview | same | Days of Inventory + band (Critical / Low / Sufficient / Excess) | DOI, days of cover | `summary.doi` | server: company-wide compDOI (gic:485). Band in the browser at ≤2/15/45 (A:6611; BSM:113) | yes EM L96; PM#28 | 16 (DOI 63), 86, 110 |
| Overview | same | DOI — Top 20 SKUs ("x of 20 matched") | top-seller DOI | bq `skuRows` + inv `skus` | browser: Σ(doi × totalInvt) ÷ Σ totalInvt across the top 20 SKUs by revenue (A:6014-6028) | no | no |

#### CUSTOMERS: Customer Intelligence

| page | section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|---|
| Customers | Overview hero (desktop A:17892-17901; mobile CMV:59-66) | GROSS SALES / "Gross sales" | D2C revenue, gross | cust · `kpis.grossSales` | server: Σ SellingPrice_Inc_GST, Shopify, `_EX` orders excluded (cust:128) | partial (not listed in the EM L171 table) | no |
| Customers | Overview hero, sub-line | "n orders · AOV ₹x" | AOV, orders | cust · `kpis.totalOrders`, `kpis.aov` | server: AOV = Σ inc-GST revenue ÷ distinct orders, D2C (cust:130) | yes EM L179 | no |
| Customers | Overview hero | TOTAL CUSTOMERS ("n new · n returning") | customers | `kpis.totalCustomers/newCustomers/returningCustomers` | server (cust:124-126) | yes EM L174 | no |
| Customers | Overview hero; Spend tab tile "Total Spend" | TOTAL AD SPEND (Meta / Google / Add.) | ad spend, marketing spend | cust · `kpis.totalSpend`, `metaSpend`, `googleSpend`, `additionalSpend` | server: Meta + Google + pro-rated monthly additional spend (cust:942-991) | yes EM L166; PM#41 | 31 (Ads total, a different figure) |
| Customers | Overview hero; Acquisition tile; Spend "Blended RoAS"; ledger | ROAS / RoAS / Blended RoAS | return on ad spend | `kpis.roas` | server: grossExcGst ÷ totalSpend (cust:1098) | partial (PM#36 defines ROAS as net revenue ÷ spend) | 30 (Amazon, different) |
| Customers | Overview hero; Acquisition; Spend "Blended CAC"; ledger | CAC | customer acquisition cost | `kpis.cac` | server: totalSpend ÷ newCustomers (cust:998) | yes EM L176; PM#41 | 34, 75 |
| Customers | Overview hero; ledger | LTV (12-MO REVENUE) | lifetime value | `kpis.ltv12` | server (as above). The ledger "Prev" is always "n/a" because prevKpis has no ltv12 (cust:1113-1130) | yes EM L177 | no |
| Customers | Overview hero; ledger; Acquisition tile | LTV : CAC (+ "on 35% margin x×", "Healthy/Watch") | LTV to CAC | `kpis.ltvCac` | server: ltv12 ÷ cac (cust:1003). The margin version is browser: ltv12 × 0.35 ÷ cac (CD:53-55) | yes EM L178, L180 | no |
| Customers | Overview hero; ledger | REPEAT REVENUE % / "Repeat Rev %" | repeat revenue share | `kpis.repeatRevenueRate`, `repeatRevenue` | server: repeatRevenue ÷ grossSales (cust:1105) | no | no |
| Customers | Overview hero sparklines | ROAS / CAC / LTV / LTV:CAC sparklines | — | cust `daily`, `dailySpend` | browser: ROAS = daily grossSales **inc GST** ÷ spend; CAC = spend ÷ new; **the LTV sparkline is daily gross sales**; the LTV:CAC sparkline is the ROAS series (A:17874-17891, 17898-17899) | no | no |
| Customers | Overview ledger "Ad Spend & Acquisition" (A:17762-17768; CD:24-43) | Total Spend / New Customers / Returning Customers / RoAS / CAC with Prev / Current / vs Prev | — | `kpis`, `prevKpis` | server; delta in the browser | yes EM L171 (prevKpis) | 34, 75 |
| Customers | Overview ledger "Revenue & Lifetime Value" | Gross Rev (ex GST) | gross ex GST | `kpis.grossExcGst` | server (cust:129) | no | no |
| Customers | same | Net Rev (ex GST) | D2C net revenue | `kpis.netRevenue` | server: orders older than 14 days = rev_exc minus RTO/CIR/Cancelled orders; last 14 days = rev_exc × (1 − rolling 30-day rate) (cust:136-145) | no (EM's D2C net comes from bq, a different formula) | 2 (Sales version) |
| Customers | Overview ledger insight lines | Meta vs Google spend delta; repeat-revenue vs repeat-rate sentence | — | `metaSpend`, `googleSpend` vs prev | browser (A:17778-17802) | no | no |
| Customers | Overview Performance Trend → Revenue & Spend | Gross Sales (ex GST) / Net Revenue / Ad Spend / RoAS | — | cust `daily`, `dailySpend` | browser: daily grossSales × (kpis.grossExcGst ÷ grossSales); net = daily grossSales × (netRevenue ÷ grossSales). Both are **scaled, not actual daily values**. RoAS = scaled ex-GST ÷ spend (A:17921-17954) | no | no |
| Customers | Performance Trend → Customers | New Customers / Repeat Customers / CAC | — | `daily.newCustomers`, `repeatCustomers` | browser: bucket sums of daily distinct counts; CAC = spend ÷ new | no | no |
| Customers | Performance Trend → AOV | **AOV (ex GST)** / RoAS / CAC | — | `daily.grossSales` | browser: Σ grossSales ÷ Σ orders, which is **inc GST despite the label** (A:17942, 17951, 18027) | no | no |
| Customers | Customer health watchlist (CR:44-108) | Acquisition getting expensive | — | kpis vs prevKpis | browser: CAC % change; fires if CAC rises ≥ MT threshold while ROAS falls | no | no |
| Customers | watchlist | LTV:CAC below 3x | — | `kpis.ltvCac` | browser | no | no |
| Customers | watchlist | M1 retention slipping | — | cust `cohort` | browser: M1 % of the latest complete cohort vs the size-weighted M1 of the 12 cohorts before it (CR:22-42) | no | no |
| Customers | watchlist | Repeat revenue share down (pts) | — | `repeatRevenueRate` | browser: point change | no | no |
| Customers | watchlist | Discount dependence (pts) | — | `discountRepeatRateByFirst` | browser: repeat rate of discounted first orders − repeat rate of full-price first orders | no | no |
| Customers | watchlist | Win-back pool | — | `rfm` | browser: Hibernating + Cannot Lose Them customers and their revenue (MT:84) | no | no |
| Customers | Acquisition & Trends tiles (A:18172-18189; CMV:105-110) | New Customers ("n returning") | new buyers | `kpis.newCustomers` | server | yes EM L174 | no |
| Customers | Acquisition tile | Acquisition Rate | new customer share | `kpis` | browser: new ÷ total customers (A:18156; server also sends `acquisitionRate`, cust:1103). **The sparkline uses daily new ÷ (new + repeat)** (A:18167-18170) | no | no |
| Customers | Acquisition tile; Spend tab "Payback Period"; mobile | Payback | payback months, CAC payback | `kpis.cac`, `ltv12` | browser: cac ÷ (ltv12 ÷ 12 × 0.35) (CD:56-58) | no | no |
| Customers | Acquisition Over Time chart | Customers (bars) / Gross Sales (line) | acquisition trend | `daily.newCustomers`, `grossSales` | browser: bucket Σ; sales inc GST (A:17597-17610) | no | no |
| Customers | New vs Repeat chart | New / Repeat × Customers / Orders / Sales | new vs returning | `daily.new*/repeat*` (cust:170-176) | browser: bucket Σ | partial (EM L174 / PM#42 cover totals) | no |
| Customers | CAC vs RoAS Trend | CAC (₹) / RoAS | — | daily | browser: spend ÷ new; RoAS = grossSales **inc GST** ÷ spend (A:18116-18121, 18218) | no | no |
| Customers | Day-of-Week Seasonality | Avg New Customers / Avg Gross Sales (Ex GST) / Avg Orders; tooltip "Share of week" | weekday pattern | daily | browser: average per weekday over the last floor(n/7)×7 days; share = weekday average ÷ Σ weekday averages (A:18222-18255) | no | no |
| Customers | Spend vs Sales vs RoAS | Ad Spend / Gross Sales / RoAS | — | daily | browser: RoAS = Σ grossSales ÷ Σ spend of days with ROAS > 0 (A:18124-18150) | no | no |
| Customers | Spend vs CAC | Ad Spend / CAC | — | daily | browser: Σ spend ÷ Σ new on days with CAC > 0 | no | no |
| Customers | CAC Efficiency Band | CAC / Avg CAC; sub-line "n below avg (efficient) · n above (costly)" | CAC volatility | daily | browser: average of bucket CACs ± 1 standard deviation (A:18471-18487; CD:95-101) | no | no |
| Customers | Retention Cohort tiles (A:18719-18724; CMV:166-170) | Avg M1 Retention / Avg M6 Retention | month-1 / month-6 retention | cust `cohort` (cust:181-210) | browser: Σ cohort[idx].customers ÷ Σ M0 size, weighted. ▲ = vs the first half of cohorts. In "Sales" mode it uses ex-GST revenue (A:18579-18600) | partial (EM L180) | no |
| Customers | Retention tile | Inactive 90+ Days | lapsed / churned customers | cust `inactivity` (cust:355-368) | server: customers whose last order is ≥ 90 days before the end date. **The sparkline shows cohort sizes** (A:18622) | no | no |
| Customers | Retention tile | Avg Orders / Customer | orders per customer | `kpis` | browser: totalOrders ÷ totalCustomers **for the period** (A:18623) | no | no |
| Customers | Blended Retention Curve; mobile "Retention curve" | Avg Retention % M1…Mn | retention curve | `cohort` | browser: weighted per index (A:18634-18646) | partial (EM L180) | no |
| Customers | Cohort Quality Trend | M1 Retention % per cohort | — | `cohort` | browser (A:18660-18667) | no | no |
| Customers | Cohort Size vs Retention | Cohort Size / M1 Retention % | — | `cohort` | browser (A:18680-18688) | no | no |
| Customers | Cohort Heatmap; mobile "Cohorts" (M1/M3/M6) | Size, M0…Mn (% or Count; Customers or Sales) | cohort table | `cohort` | browser: value ÷ M0 | partial (EM L180) | no |
| Customers | Purchase Behavior tiles (A:18978-18983; CMV:204-208) | Repeat Purchase Rate | lifetime repeat rate | cust `purchaseBehaviorKpis` | server: customers with ≥2 orders **ever, up to the end date** ÷ all D2C customers (cust:704-757, 1240-1247) | no | no |
| Customers | Purchase tile; Cross-Category card | Avg Orders / Customer | — | `pbKpis.avgOrdersPerCustomer` | server: **lifetime** average | no | no |
| Customers | Purchase tile; Cross-Category card | Avg Days Between Orders | purchase gap | `pbKpis.avgDaysBetweenOrders` | server: average of each customer's mean gap between consecutive orders (cust:752) | no | no |
| Customers | Purchase tile; Cross-Category card | Multi-Category Customers (%, count) | cross-category customers | `pbKpis.multiCatRate/multiCatCustomers` | server: customers with >1 distinct category ever ÷ total | no | no |
| Customers | Purchase tile; Basket card | Avg Categories / Order, Avg SKUs / Order, Avg Items / Order | basket size | `basketComposition` (cust:670-700) | server: period | no | no |
| Customers | Cross-Sell Affinity Heatmap | Lift / Rate % / Count; "Top 5 Opportunities" | cross-sell, bundle affinity | `crossSellTotals` / `crossSell` | browser: lift = (n[f][s] ÷ rowTotal) ÷ (colTotal ÷ grandTotal), same-category cells excluded; rate = n ÷ rowTotal; top 5 = lift > 1 and n ≥ 10 (A:18899-18934; CD:148-168) | no | no |
| Customers | Repurchase Cycle by Category | Median days to repurchase | replenishment cycle | `repurchaseCycleByCategory` (cust:625-668) | server: APPROX_QUANTILES median | no | no |
| Customers | Repurchase due | Median cycle / Due window / Due now / Of customers % | customers due to reorder | `repurchaseDue` (cust:905-930) | server: last order in the category 1–2× median days before end; % = due ÷ customers (A:19112-19119) | no | no |
| Customers | Days to Second Purchase | Customers / % of Repeaters; "x% within 30 days" | — | `daysToSecondPurchase` | browser: bucket ÷ Σ (A:19131-19140) | no | no |
| Customers | Order Frequency Distribution | Customers / Cumulative %; "% one-time buyers" | — | `orderFreqDist` | browser (A:18957-18966) | no | no |
| Customers | AOV by Order Number | AOV (ex GST) / Customers; growth from 1st to last order | — | `aovByOrderNumber` (cust:595-620) | server; growth in the browser | no | no |
| Customers | Basket Composition | orders, Single-category / Multi-category orders and % of orders | — | `basketComposition` | browser: % = n ÷ totalOrders | no | no |
| Customers | Cross-Category Customers card | % of customers, customers, single = total − multi, Repeat Rate (lifetime) | — | `pbKpis` | as above | no | no |
| Customers | Top Category Pairs | First Purchase → Then Bought, Customers | — | `crossSellTotals.cat` | browser: top 7 | no | no |
| Customers | Segments & RFM banner and tiles (A:19439-19453; CMV:285-289) | Customers Analyzed | RFM base | cust `rfm` (cust:275-319) | browser: Σ customers (orders in the 365 days to end) | no | no |
| Customers | RFM tile | Revenue at Risk | at-risk revenue | `rfm` | browser: Σ revenue of segments whose action is WIN-BACK or URGENT SAVE: About To Sleep, At Risk, Cannot Lose Them, Hibernating, Lost (A:19402-19408) | no | no |
| Customers | RFM tile | Healthy Base Revenue | — | `rfm` | browser: Champions + Loyal | no | no |
| Customers | RFM tile | **Total Lifetime Revenue** | — | `rfm` | browser: Σ totalRevenue, which is **trailing 12-month ex-GST spend** (cust:280-283) | no | no |
| Customers | RFM (mobile only) | Win-back customers | — | `rfm` | browser: customers in WIN-BACK / URGENT SAVE segments (CMV:289) | no | no |
| Customers | RFM Segments list and RFM Grid cells | Customers / Revenue / Rev % / Action | segments | `rfm` | browser: segment revenue ÷ total; R/F/M scores are server-side (cust:288-306) | no | no |
| Customers | Purchase Frequency | customers by order-count bucket | — | `freqDist` (cust:321-335) | server: all orders up to end | no | no |
| Customers | Monetary Distribution | Customers / Revenue by spend tier | — | `monetaryDist` (cust:337-352) | server: all-time, **inc GST** | no | no |
| Customers | Inactivity Distribution | customers by days since last purchase; "n inactive 90+"; Hibernating revenue | — | `inactivity` | server | no | no |
| Customers | Spend & Discounts tile (A:19928-19933; CMV:359-365) | Discounted Order Share | discount penetration | `discountDist` (Listing_Price vs Discount, cust:370-428) | browser: orders in buckets other than 0% / No Price Data ÷ all orders | no | no |
| Customers | Spend tile | Avg Discount / Order (+ avg disc %) | discount per order | `discountDist` | browser: Σ(orders × aovExc × avgDisc%) ÷ discounted orders; % is order-weighted (A:19922-19926) | no | no |
| Customers | Spend vs Sales chart | Total Spend / Gross Sales (ex GST) / Net Revenue / **Discount Given** (+ %) | — | daily × kpi ratios | browser: Discount Given = scaled gross ex GST − scaled net revenue (A:19857-19875; CD:226-238) | no | no |
| Customers | Discount Distribution | Total Orders / AOV (ex GST) / Avg Disc % / Revenue % / **Repeat Customer %** | — | `discountDist` | browser: Revenue % = orders × aovExc ÷ Σ; "Repeat Customer %" = repeatOrders ÷ totalOrders (A:19893-19897, 20020) | no | no |
| Customers | Discounted vs Non-Discounted | orders, % of orders, Avg AOV, % of rev, Repeat Rate ("n came back"); Total Orders Analyzed | — | `discountDist`, `discountRepeatRateByFirst` (cust:775-818) | browser plus server repeat rate | no | no |
| Customers | Category-wise Discount Analysis | % Orders Discounted / Avg Disc % / Repeat Order % / Orders | — | `categoryDiscountAnalysis` (cust:820-870) | server | no | no |

#### CUSTOMERS: Customer Support sub-tab

| page | section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|---|
| Support | KPI cards (CSP:789-818; CSMob:56-63) | Interactions | tickets, contacts, volume | cs `tickets` ch=All · `interactions` | server: COUNTIF(is_interaction) = Parent + blank association tickets (cs:119) | yes EM L182 | no |
| Support | KPI | Unique customers | unique contacts | `unique_int` | server: distinct customer key (cs:121) | no | no |
| Support | KPI; detail "ITU" | Interactions per unit (ITU) | contacts per unit | `interactions`, `orders.units` | browser: ÷ Shopify D2C units (SM:115) | no | no |
| Support | KPI; detail "ITO"; Orders vs interactions chart | Interactions per order (ITO) | contacts per order | `orders.orders` | browser (SM:117) | no | no |
| Support | KPI | Tasks per unit / Tasks per order | — | `tasks` (Child tickets) | browser: ratio | no | no |
| Support | KPI; Contact resolution | MCR (multiple contact) | repeat contact rate | `tasks`, `interactions` | browser: child ÷ (parent + blank) | no | no |
| Support | KPI; Contact resolution | FCR (first contact) | first contact resolution | same | browser: max(0, 1 − tasks/interactions) (SM:81) | no | no |
| Support | KPI | Chat agent FRT | first response time | Chat `afrt_sum/afrt_n` | browser: seconds, business hours (cs:125) | partial (EM L182 gives the FRT formula only) | no |
| Support | KPI | Calls answered (unique) | unique answer rate | `calls.unique_answered/unique_calls` | browser | no | no |
| Support | KPI; Call funnel "Answer rate" | Calls answered (overall) | answer rate | `answered_calls/total_calls` | browser | no | no |
| Support | KPI | Escalation rate | escalation % | `escalations/interactions` | browser (cs:123) | partial (EM L182 has the count) | no |
| Support | Support watchlist (CR:113-176) | Pending > 8 days | old open tickets | `pendency` buckets 9-10, 11-15, 15+ | browser: Parent + Child | yes EM L182; PM#44 | 35 |
| Support | watchlist | Agent FRT above target / Escalation rate up (pts) / Contacts per 100 orders up | — | tickets, orders | browser: interactions ÷ orders × 100 | no | no |
| Support | Interactions by channel; mobile Volume | Chat (WhatsApp) / Inbound (tickets) / Email / Social media | channel volume | `tickets` per channel | server counts | no | no |
| Support | Channel mix | total, % per channel | — | same | browser: ÷ Σ of the 4 main channels, **Escalation excluded** (CSP:358-376) | no | no |
| Support | Agent first response time chart; mobile Speed | Agent FRT per channel (Chat, Email, Social media, Escalation) | — | `afrt_sum/afrt_n` | browser | no | no |
| Support | SLA attainment; detail SLA table | Chat <20s / <40s, Email <10m / <15m, Social <10m / <15m | SLA % | `sla_20s/40s/10m/15m` (cs:127-128) | browser: ÷ afrt_n (tickets that got an agent reply) | no | no |
| Support | Inbound call funnel; mobile Calls | Total calls / Answered / Unique callers / Unique answered / Unique missed; AHT, ACW | — | cs `calls` (cs:233-241) | browser: AHT = aht_sum ÷ ans_n, ACW = acw_sum ÷ ans_n | no | no |
| Support | Answered vs missed by hour | Answered / Missed / Answer rate | — | `callsHourly` | browser | no | no |
| Support | Contact heatmap; mobile Busiest hours | interactions by weekday × hour; "Busiest hour-slot" | — | `heat` | server counts | no | no |
| Support | Orders vs interactions | Orders / Interactions / ITO | — | `orders`, tickets | browser | no | no |
| Support | Top volume drivers | dispositions (last 7 days vs prior 7), "per 100 orders" | contact reasons | `dispo7` | browser: cur ÷ Shopify D2C orders over 7 days × 100 (SM:357-358) | no | no |
| Support | Agent leaderboard | Interactions / Agent FRT / ART | agent productivity | `agentBoard` (cs:209-212) | browser: ART = res_sum ÷ resolved | no | no |
| Support | Pending ageing (Parent / Child) | count by resolver group × age 1…15+ | open tickets ageing | `pendency` | server: tickets created in the last 45 days, not resolved/closed/junk | yes EM L182; PM#44 | 35 |
| Support | Detailed: Channel performance | FRT / Agent FRT / ART (per channel); Inbound: FRT / AHT / ACW | — | tickets, calls | browser: FRT = frt_sum ÷ frt_n (automated replies included); **Inbound "FRT" = Ozonetel tta_sum ÷ answered_calls**; ART = res_sum ÷ res_n hours (SM:85-98) | partial (EM L182) | no |
| Support | Detailed: Orders & interaction conversion | Revenue achieved / Actual orders / Actual items / ITU / Task to unit / ITO / Task to order / UITU / UITO / CITU / CITO | — | `orders` (order_day rows, cs:254-257), tickets | browser: UITU = units ÷ unique_int; CITU = units ÷ cust_int; and so on (SM:108-123) | no | no |
| Support | Detailed: Interactions | per-channel counts and %, Total, Unique interactions (%), Customer-initiated (%), Escalation to interaction | — | tickets | browser (SM:126-138) | partial | no |
| Support | Detailed: Tasks | Tasks (%), Interaction to task, **Tasks to units (shown as %)**, FRT (all), Agent FRT (all) | — | tickets | browser (SM:141-149) | no | no |
| Support | Detailed: Contact resolution | MCR / FCR overall and per channel; Child tickets; Parent + blank | — | tickets | browser (SM:152-163) | no | no |
| Support | Detailed: Escalations & CXO | Interactions (%), Unique customers, FRT, Agent FRT, ART, Resolved rate, Child tickets, MCR, FCR × (All / Escalations / CXO-Escalations) | — | tickets | browser: resolved rate = res_n ÷ interactions (SM:166-184) | no | no |
| Support | Detailed: Calls (Ozonetel) | Total calls, Answered (% of total), Unique calls (% = unique ÷ total), Unique answered (% of unique), Unique missed (% of unique) | — | calls | browser (SM:198-207) | no | no |
| Support | Detailed: Agents | Chat / Email / Social agents; Inbound agents; Inbound available hours; Escalation agents (always —) | staffing | `agents`, `voiceAgents` (cs:226, 249) | server | no | no |
| Support | Detailed: TTR | Created / Resolved / Pending / Avg TTR × Parent, Child, top 12 resolver groups | time to resolve | `ttr`, `ttrType` | browser: pending = created − resolved; TTR = hrs_sum ÷ resolved (SM:236-268) | yes EM L182 (TTR formula) | no |
| Support | Detailed: Volume drivers | top 15 sub-category-2 · disposition, count and % of interactions | — | `dispositions` | browser (SM:306-321) | no | no |

Not shown on screen, so excluded from the table: CPC (Blended), effRows, spend donut and scatter (A:18273-18294); the insight-banner `insightText` (A:17741-17753); Segment Migration (`false &&`, A:19634); the Overview waterfall, ads, fill-rate and cost cards (removed, A:6565-6578).

#### Same label, different formula

| # | Label | The different formulas | Where |
|---|---|---|---|
| F1 | **Return %** | (a) Overview headline: (cancel + RTO + Return + CIR) ÷ all-channel totalRev, with full cancellations. (b) Channel Scorecard: resolved totalReturnRev ÷ gross per channel; D2C excludes International; Offline uses credit notes. (c) Product Performance: subCatMap parts ÷ subCatMap.rev. (d) _bq overallReturnPct uses **prepaid-only** cancellations. (e) Return Analysis uses actual statuses only. | OM:10-15; A:5860-5888; A:6047-6051; _bq:289 |
| F2 | **AOV** | (a) Overview: all-channel `blendedAOV`. (b) Sales page: `scopedAOV`, 6 channels. (c) Channel card: rev ÷ orders. (d) Customers: D2C `kpis.aov` inc GST. (e) Customers Performance Trend "AOV (ex GST)" actually uses inc-GST gross. (f) "AOV (ex GST)" in the discount charts and AOV by Order Number really is ex GST. | bq:2749; PM#5; A:6291; cust:130; A:17942/18027; cust:425/595 |
| F3 | **ASP** | Overview headline divides by aspQty (COUP/DFA units removed); Product Performance divides by all units. | OM:9 vs A:6409 |
| F4 | **Repeat Rate** | (a) Overview and Customers `kpis.repeatRate`: returning ÷ total customers in the **period**. (b) Purchase tab "Repeat Purchase Rate" / "Repeat Rate": **lifetime** customers with ≥2 orders. (c) Discounted vs Non-Discounted "Repeat Rate": first-order cohorts. (d) Discount Distribution "Repeat Customer %": repeat **orders** ÷ orders. | cust:1097 vs cust:1246, 813; A:19896 |
| F5 | **Avg Orders / Customer** | Retention tab: period orders ÷ customers. Purchase tab: lifetime average. | A:18623 vs cust:751 |
| F6 | **LTV / "lifetime"** | Overview desktop says "LTV (lifetime avg)" but the value is the trailing 12-month ex-GST `ltv12` (the mobile Overview says "12-month avg"). RFM "Total Lifetime Revenue" is also a 12-month figure. Monetary Distribution "Revenue" is all-time **inc GST**. | A:6589; cust:283 vs cust:339 |
| F7 | **ROAS / RoAS** | (a) `kpis.roas` = gross ex GST ÷ spend. (b) Hero sparkline, Acquisition daily RoAS, CAC vs RoAS trend, Spend vs Sales vs RoAS and the mobile ROAS points use gross **inc GST** ÷ spend. (c) Performance Trend uses scaled ex-GST. (d) PULSE #36 defines ROAS as net revenue ÷ spend. | cust:1098; A:17879, 18120, 18148; CMV:64, 107; PM#36 |
| F8 | **SLA Breach %** | Overview: sla_breach ÷ **all shipments, forward + reverse**. Logistics page and NavAI EDD breach %: sla_breach ÷ (on_time + sla_breach), forward delivered only. TS 26 expects the second. | OM:71 vs EM L20 |
| F9 | **Del. % / RTO %** | The Overview denominator includes reverse shipments and uses a maturity-adjusted window. Logistics, NavAI and PULSE are forward-only for the picked range. | A:21250; lg:80 vs KC L225; PM#15-16 |
| F10 | **NDR %** | Overview: ≥2 attempts ÷ ≥1 attempt. The NDR tab used by TS 27 (16.8%): ≥1 failed attempt ÷ total. | OM:92 vs EM L22 |
| F11 | **Total Inventory** | Overview uses `summary.totalInvt` (all facility types). Inventory Health and NavAI use Regular only, and EM L92 says not to use totalInvt. | A:6602 |
| F12 | **Net Revenue** | (a) Overview `netRevenueCalc`: all channels, bq resolved engine. (b) Customers "Net Rev (ex GST)": D2C, 14-day rolling rate, no Return status. (c) Customers chart "Net Revenue": daily gross × ratio. Also, `prevKpis.netRevenueRate` divides by gross **inc** GST while the current one divides by **ex** GST; this field is not on screen. | cust:1107 vs 1129 |
| F13 | **Gross Sales (D2C)** | Customers `kpis.grossSales` (Shopify, `_EX` excluded) vs the Overview D2C card `chMap.Shopify.rev`, which includes Shopify International. | cust:128 vs bq:1785-1795 |
| F14 | **Discount Given** | Computed as gross ex GST − net revenue, which is RTO/CIR/cancel deductions, not discounts. | A:19873; CD:238 |
| F15 | **Win-back** | "Revenue at Risk" and the mobile "Win-back customers" cover 5 segments. The watchlist "Win-back pool" covers 2 (Hibernating + Cannot Lose Them). | A:19402 vs MT:84 |
| F16 | **FRT** | The Inbound row is Ozonetel time-to-answer. Other channels use Freshdesk first public reply, automated replies included. "Agent FRT" is a separate metric. | SM:88 vs SM:94 |
| F17 | **Task to unit vs Tasks to units** | Same formula, shown once as a ratio and once as a %. "Interaction to task" is the same number as MCR. | SM:116 vs SM:146; SM:145 vs SM:155 |
| F18 | **Unique calls %** | Desktop: unique ÷ total. Mobile funnel "Unique callers": unique ÷ unique, always 100% (bug). | SM:204 vs CSMob:89, 149 |
| F19 | **Customers (mobile chart)** | Daily point = new + repeat summed from daily distinct counts; the tile is distinct customers for the whole period. | CMV:60 |
| F20 | **RVP 5-day SLA** | Desktop label "RVP Del. ≤5d of Done"; mobile label "Delivered ≤ 5d of pickup". Same formula. | A:6552 vs LOM:106 |
| F21 | **Ops Performance info** | The info text says "% of total shipments", but FASR, RASR and NDR use attempted shipments as the denominator. | A:6504 |
| F22 | **Sparklines** | The LTV sparkline shows gross sales; the Inactive 90+ sparkline shows cohort sizes; the Acquisition Rate sparkline uses a different denominator from the tile. | A:17898; A:18622; A:18167 |

#### Biggest gaps
1. NavAI knowledge has almost nothing for Customer Support beyond the pending tickets and the FRT/ART/TTR formulas in EM L182. ITO, ITU, MCR, FCR, SLA, calls, escalation rate, agents and drivers are missing. The test set has one support question (35).
2. On Customers, only the headline KPIs are covered (EM L171-180: customers, repeat rate, CAC, LTV, LTV:CAC, AOV). Missing: repeat revenue %, gross and net rev ex GST, acquisition rate, payback, cohort M1/M6, inactivity, RFM, purchase behaviour, basket, cross-sell and discount metrics, plus the four conflicting repeat-rate definitions (F4). The only Customers test questions are on CAC (34, 75).
3. For the Overview Logistics & Ops strip, NavAI only knows the forward-only Logistics-page definitions. These are missing from knowledge and tests: RASR, NDR Resolved %, all 8 SLA thresholds, the RTO and RVP TATs, the Overview SLA-breach, Del %, RTO % and NDR denominators (F8-F10), Overview "Total Inventory" on the all-facility basis (F11), and Top-20 DOI.

## A3. P&L and Product Cost

All paths below are relative to `C:/wt-navai-cov/`.

**Abbreviations**
- Knowledge files: **EM** = `frido-data-connector/knowledge/ENDPOINT_MAP.md`, **KC** = `frido-data-connector/knowledge/CLAUDE.md`, **PM** = `docs/PULSE_METRICS.md`, **PB** = `docs/PULSE_PLAYBOOK.md`, **PT** = `frido-data-connector/lib/pnlTool.js` output key. "T#" = id in `docs/pulse_test_set.csv`.
- **covered net**: net revenue of only the SKUs where that cost is known (`netCovered` / `sndNetCovered` / `cm1NetCovered`).
- **netRevenueOf**: `src/pnl/pnlUtils.js:61-81`. net = (gross − (cancel+RTO+CIR+return rev)) × (excRev/gross) × netScale; the Mobility whitelist net overrides it.
- **COGS per unit on the P&L**: `getCogsForRange` (`src/pnl/pnlUtils.js:158-173`). Order of use: the SKU's own `product_cogs_monthly` row for the month → its sub-category's average that month → 40% of ASP (ASP < ₹5,000) or 50% (`src/pnl/pnlUtils.js:91,138-149`). It is multiplied by **net units**.

### A. P&L page (channel-wise P&L)

Sources for every row: `/api/bq` (`api/bq.js`: `shopify`, `amzSC`, `amzVCMatrix`, `flipkart`, `ebo`, `offline`, `blinkit` / `zepto` / `instamart` / `cred` / `firstcry` / `myntra` / `international`, `ads`), `/api/cogs-monthly` (Supabase `product_cogs_monthly`), `public/snd-rates.json` and the VC margin card. Every ratio is browser-computed unless marked "server".

| page/tab | section | on-screen label | synonyms | source | exact formula (denominator) | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|---|
| P&L / each channel (desktop) | Hero card | Gross Revenue Inc GST (+ "N units", "x% of total" on Amazon SC/VC) | gross, GMV, revenue, sales | bq `<ch>.totals.rev` / `data.totalRev` | Server sum of SellingPrice inc GST. "% of total" = SC or VC gross ÷ (SC+VC) gross (`src/pnl/PnLPage.jsx:2321`) | yes: PT `gross_revenue_inc_gst`, EM:160, PB:29 | T57, T60 |
| P&L / each | Hero badge | ▲/▼ % vs previous | vs last period, MoM | bq `prevRev` | (gross − prevGross) ÷ prevGross (`src/pnl/PnLChannelTab.jsx:421-436`) | no | no |
| P&L / Amazon SC, VC, Offline (no-marketing views) | KPI | ASP ("ASP Inc GST") | average selling price | bq | gross ÷ units, all units (`src/pnl/PnLChannelTab.jsx:400,539`) | partial: PM:14 defines a different Sales ASP (COUP/DFA excluded, 6 channels) | no |
| P&L / each | KPI | Net Revenue (sub: "x% of gross"; or "= Gross ex GST (returns not captured)" on Blinkit / Instamart / Zepto; or "incl. ₹ estimated (N days)" on Flipkart / Myntra) | net sales, NR, net rev | bq rows → netRevenueOf summed per channel (`src/pnl/PnLPage.jsx:1610,1689,1697,1718,1720`) | Browser: Σ netRevenueOf; ×netScale ties it to the Sales total. Sub = net ÷ gross (`src/pnl/PnLChannelTab.jsx:540`) | yes: PT `net_revenue`, KC:51/78, PM:10, EM:160/192 | T57, T60, T114 |
| P&L / each | KPI | Returns (sub "x% of Gross"; "Not available" on quick commerce) | return rev, return %, RTO+CIR+cancel | bq `returnRev` | ₹ = cancel+RTO+CIR+return rev; % = returnRev ÷ gross (`src/pnl/PnLChannelTab.jsx:398,543`). **Offline: this is credit notes** | PM:15 (provisional Returns %); **not in PT** (`s.returnRev` is reported but never printed) | T57, T60 (tool cannot answer) |
| P&L / Offline | Waterfall step | Credit notes | CN, credit note | bq offline (`returnRev`) | −returnRev; % = CN ÷ gross (`src/pnl/PnLChannelTab.jsx:145`) | EM (credit-note tool, not P&L) | no |
| P&L / each | KPI | COGS (sub "x% of Net Rev" / "of actual net") | cost of goods, COGS %, COGS ratio | `/api/cogs-monthly` + bq SKU rows | ₹ = Σ SKU getCogsForRange × netUnits; % = COGS ÷ covered net (`src/pnl/PnLPage.jsx:2079-2099,2136`) | yes: PT `cogs`, `cogs_pct_of_net`; KC:428-430; PM:62; EM:160 | T33, T57, T60, T61, T67, T76 |
| P&L / each | KPI | Gross Margin (sub "GM% x%") | GM, gross profit, GM % | derived | GM = covered net − COGS; GM% = GM ÷ covered net (`src/pnl/PnLPage.jsx:2120,2137`) | yes: PT `gross_margin`, `gross_margin_pct`; KC:430 | T57, T59, T60 |
| P&L / each | KPI | SnD Cost (sub "x% of Net Rev") | S&D, selling & distribution, logistics + fees | D2C/EBO: snd-rates.json legs + 1.1% PG + ₹15/unit software (`src/pnl/PnLPage.jsx` shSkuCosts). Amazon SC: settlement report (bq `amzSC`). VC: margin slab. Flipkart: flat % rate card. Offline: ₹8/kg + fulfilment + 1.1% PG on B2B/Stockist (`src/pnl/PnLPage.jsx:754-790`). Myntra / CRED / Firstcry / VC grains: none | ₹ = Σ sndBySku; % = SnD ÷ SnD-covered net (`src/pnl/PnLPage.jsx:2097,2138`) | yes: PT `snd`, `snd_pct`; KC:430; PM:61 (in the CM1 formula only) | T57, T59, T60, T76 |
| P&L / each | KPI | CM1 (sub "CM1% x%") | contribution margin 1, CM1 %, margin before ads | derived | Per product row, only where both COGS and SnD are known: GM − SnD, then summed. CM1% = CM1 ÷ cm1NetCovered (`src/pnl/PnLPage.jsx:2108-2117,2139`) | yes: PT `cm1`, `cm1_pct`; KC:430; PM:61; EM:160 | T32, T57, T60, T61, T62, T76 |
| P&L / D2C, Amazon All, Flipkart, quick commerce (where ads mapped) | KPI | Mktg Spend (sub "x% of Net Rev"; "No ad spend source") | marketing, ad spend, A&P, marketing %, spend % | bq `ads` → adSpendMap per SubCategory | Σ spend over visible SubCategories; % = spend ÷ **full net** (not covered) (`src/pnl/PnLPage.jsx:2050,2140`) | yes: PT `marketing_spend`, `marketing_pct_of_net`; PM:63; KC:430 | T57, T58, T60 |
| P&L / EBO | KPI | Mktg (allocated 1.5% of Net) | marketing allocation | constant | net × 0.015 (`src/pnl/PnLPage.jsx:604`) | no | no |
| P&L / same as Mktg | KPI | ROAS (sub "Gross Rev (Ex GST) / Spend") | return on ad spend, ROAS x | bq | grossExcRev ÷ spend (`src/pnl/PnLPage.jsx:2135`) | PT `roas`; **PM:58 gives a different formula** (net ex GST ÷ spend) | T57, T58, T60 (Ads T30) |
| P&L / same | KPI | CM2 (sub "CM2% x%") | contribution margin 2, after-ads margin | derived | CM1 − spend (only if an ad source exists); CM2% = CM2 ÷ cm1NetCovered (`src/pnl/PnLPage.jsx:2126,2141`) | yes: PT `cm2`, `cm2_pct`; KC:430; EM:160 | T57, T58, T60, T62 |
| P&L / all KPIs | Badges | ▲/▼ on Net, Returns, COGS, GM, SnD, CM1, Mktg, ROAS, CM2 | vs previous period | the same page code run headless on the previous period (`prevSummary`) | (cur − prev) ÷ prev (`src/pnl/PnLChannelTab.jsx:429-445`) | no | no |
| P&L / no-kpiSummary fallback | KPI | Orders (sub "N units") | order count | bq `orders` | server count (`src/pnl/PnLChannelTab.jsx:561`) | PT `orders`, `units` | no |
| P&L / fallback | KPI | AOV / ASP | average order value | bq | AOV = gross ÷ orders; ASP = gross ÷ units (`src/pnl/PnLChannelTab.jsx:399-400,562`) | PM:13-14 (Sales definitions, not the same) | no |
| P&L / Overall, International | Strip | "In progress" | — | PNL_IN_PROGRESS | COGS and below are null (`src/pnl/PnLPage.jsx:64-67,2034`) | KC:435 ("Overall not available") | T68 (refuse) vs **T114 (answer ₹44.11 Cr)**: these conflict |
| P&L / each (desktop) | Revenue Trend chart | Gross Revenue (area) | daily gross | bq `daily[].rev` | per date, summed across sub-rows (`src/pnl/PnLChannelTab.jsx:238-248`) | no | no |
| P&L / each | Trend | **Net Revenue** (area) | net trend | `daily[].excRev` | **= gross ex GST** on D2C / Flipkart / EBO / others; = real net only on Amazon, whose daily excRev is set to `x.net` (`src/pnl/PnLChannelTab.jsx:72`, `src/pnl/PnLPage.jsx:1174`) | no | no |
| P&L / each | Trend | Units | — | daily.units | sum (hidden on Amazon and D2C) | no | no |
| P&L / D2C, Amazon, Flipkart (dailyPnL) | Trend | Returns %, COGS %, GM %, SnD %, CM1 %, CM2 % | daily margin % | `amzDailyPnL` / `shDailyPnL` / `fkDailyPnL` (`src/pnl/PnLPage.jsx:1190-1244,1299,1433`) | Day level: return rev ÷ gross; COGS ÷ netCovered; SnD ÷ sndNetCovered; CM1/CM2 ÷ cm1NetCovered. Weekly/monthly = **simple average of the daily %** (`src/pnl/PnLChannelTab.jsx:257-279`) | no | no |
| P&L / each | Contribution Waterfall | Gross Revenue → (Credit notes) → Net Revenue → Net Revenue, actual (product detail) → Gross Margin → CM1 → CM2 | P&L bridge, margin waterfall | kpiSummary | % of net (or of actualNet). GM / CM1 / CM2 print the KPI %s (`src/pnl/PnLChannelTab.jsx:142-170`) | no | no |
| P&L / each (desktop) | Margin watchlist | Loss after ads; Below healthy ROAS; CM1 < x%; Returns > x%; COGS > x%; GM < x%; ASP down > x%; Returns up > x pts; "Needs action (2+ rules or loss)" + ₹ impact | flags, product health, review list | Financial View rows + PNL_RULE_BARS (`src/config/metricTargets.js:37-43`), materiality ≥2% of gross or ≥100 units (`src/config/metricTargets.js:58`) | Impact: loss = CM2 ₹; thin = −(target − CM2%) × net; cm1 = −(bar − CM1%) × net; cogs = −(COGS% − bar) × net; gm likewise; ret = −return rev; retup = −Δpts × gross; asp = −(prevASP − ASP) × units (`src/responsive/useMarginRules.js:17-26,56-74`) | no | T65 ("product health") only |
| P&L / each | Margin matrix | revenue vs CM1 % | quadrant | fvRows | x = gross, y = row CM1% (`src/pnl/PnLChannelTab.jsx:579-583`) | no | no |
| P&L / each | Biggest fixes | "₹ CM1 below the x% bar" | — | cm1 rule | −(bar − CM1%) × net (`src/responsive/useMarginRules.js:69`) | no | no |
| P&L / each | Financial View (Category × Product × SKU) | Gross | gross revenue inc GST | bq subCat / SKU | row.gross (`src/pnl/PnLFinancialTable.jsx:165`) | PT breakdown has only **gross ex GST** | T63 |
| ″ | ″ | Ex GST | gross ex GST, excRev | bq | row.excRev (`src/pnl/PnLFinancialTable.jsx:169`) | PT breakdown `gross_revenue_ex_gst` | no |
| ″ | ″ | Units | — | bq | sum (`src/pnl/PnLFinancialTable.jsx:173`) | no | no |
| ″ | ″ | ASP | — | bq | gross ÷ units (`src/pnl/financialRows.js:90`) | no | no |
| ″ | ″ | Ret | returns % | bq | totalReturnRev ÷ gross (`src/pnl/financialRows.js:86`) | no | no |
| ″ | ″ | Net | net revenue | netRevenueOf | row.net (`src/pnl/PnLFinancialTable.jsx:185`) | no (per product) | T66 |
| ″ | ″ | COGS (%) | COGS % per product | cogs-monthly | COGS ÷ netCovered; null if ≤ ₹100 (`src/pnl/financialRows.js:91`) | not in PT breakdown | T64, T65, T66 |
| ″ | ″ | GM (%) | GM % | — | GM ÷ netCovered (`src/pnl/financialRows.js:92`) | no | no |
| ″ | ″ | SnD (%) | — | — | SnD ÷ sndNetCovered (`src/pnl/financialRows.js:93`) | no | no |
| ″ | ″ | CM1 (%) | product CM1 % | — | CM1 ÷ sndNetCovered (`src/pnl/financialRows.js:103`); SKU sub-row: CM1 ÷ SKU net (`src/pnl/PnLFinancialTable.jsx:203`) | **PT gives CM1 ÷ gross ex GST** (`frido-data-connector/lib/pnlTool.js:86`), a different number | T63, T64, T65, T66 |
| ″ | ″ | Spend (%) / Mktg (EBO) | spend % | adSpendMap | spend ÷ row net (`src/pnl/financialRows.js:87`) | no | no |
| ″ | ″ | ROAS | product ROAS | — | excRev ÷ spend (`src/pnl/financialRows.js:88`) | no | T66 |
| ″ | ″ | BE ROAS | breakeven ROAS | margin rules | excRev ÷ CM1 when CM1 > 0 (`src/pnl/pnlUtils.js:242`) | EM:218 mentions only the calculator | no |
| ″ | ″ | CM2 (%) | product CM2 | — | (CM1 − spend) ÷ sndNetCovered (`src/pnl/financialRows.js:104`) | not in PT breakdown | T64 |
| ″ | ″ | Flags | watchlist chips | margin | rule ids per row | no | no |
| ″ | Total row | same columns | — | — | COGS% = Σcogs ÷ ΣnetCovered; CM1% = ΣCM1 ÷ cm1NetCovered; totSpend adds unmatched ad keys on the D2C "All" view; CM2 = totCM1 − totSpend (`src/pnl/PnLFinancialTable.jsx:112-146`) | — | — |
| ″ | CSV export only | Net Units, Cancel/RTO/CIR/Exch Rev & %, Total Returns Rev & %, Gross Margin ₹, SnD Cost ₹, CM1 ₹, Marketing Spend ₹, RoAS, **Net RoAS**, CM2 ₹ | — | — | Net RoAS = net ÷ spend (`src/pnl/PnLFinancialTable.jsx:244-279`) | no | no |
| P&L / EBO (desktop and mobile full-screen) | Store-wise P&L · EBO | Gross (Inc GST), Units, Net Rev, COGS, GM %, SnD %, CM1 %, Mktg % (allocated), CM2, CM2 %, Rent (pro-rated), Utilities (pro-rated), Employee Cost, CAM, Software, Volumetric Rent, Fixed Costs, EBITDA (partial), EBITDA % (partial) | store P&L, store EBITDA, rent | bq `ebo.storeRows` + Supabase `store_rent`, `store_utilities`, `store_employee_cost`, `store_cam`, `store_software_cost`, `store_volumental_rent`, `store_all_stores` (`api/_store_pnl.js:93,127-132`) | GM = netRev − COGS; CM1 = GM − SnD; spend = 1.5% × netRev; CM2 = CM1 − spend; EBITDA = CM2 − known fixed costs; rent / utilities × month-day share (`src/pnl/PnLPage.jsx:~745-758`). **Every % ÷ store netRev (full, not covered)** (`src/pnl/StorePnLTable.jsx:22,126-131`) | no (EM:160 names `ebo.storeRows` only) | no |
| P&L / mobile (<1024px) | Master trend tiles | Gross / Net rev / Returns / Units / ASP / COGS / GM / SnD / CM1 / Mktg / ROAS / CM2 (per-tab sets in `src/pnl/PnLMobileView.jsx:46-53`) | — | kpiSummary, daily, dailyPnL | Tile values = desktop KPIs. Chart: Net = dayNet; % lines are **weighted** by dayNet across weeks/months (`src/pnl/PnLMobileView.jsx:169-221`) | as the desktop KPIs | as the desktop KPIs |
| P&L / mobile | KPI sparklines (narrow desktop list) | COGS / GM / SnD / CM1 / Mktg / CM2 / Returns sparks | — | synthetic | daily excRev × (period total ÷ net), **not real daily values** (`src/pnl/PnLChannelTab.jsx:452-458`) | no | no |
| P&L / mobile | Margin ladder | Gross revenue → Net revenue → Gross margin → CM1 → CM2 ("% of net rev") | — | kpiSummary | Net % = net ÷ gross; others = KPI %s (`src/pnl/PnLMobileView.jsx:330-336`) | no | no |
| P&L / mobile | Financial view list (Category / Product) + sort chips | Revenue, Net revenue, Returns %, COGS %, GM %, SnD %, CM1 %, ROAS, CM2 % | — | fvRows, catRows | Category: COGS% ÷ netCovered, CM1% ÷ cm1NetCovered, CM2% = (CM1 − spend) ÷ cm1NetCovered (`src/pnl/PnLMobileView.jsx:266-294`) | no | T63-T66 (product level) |
| P&L / mobile | Product sheet | Units, ASP, Revenue, Net revenue, Returns %, COGS %, GM %, SnD %, CM1 %, ROAS, Breakeven ROAS, CM2 % | — | fvRows + derived | as the Financial View (`src/pnl/PnLMobileView.jsx:60-73`) | no | T66 |
| P&L / mobile EBO | Stores card | gross, "CM1 x% · CM2* x%" | — | storeRows | ÷ netRev (`src/pnl/PnLMobileView.jsx:125-134`) | no | no |
| P&L / D2C | Sub-views | Overall / MyFrido / Mobility | sub-channel | bq subChannelMap; Mobility whitelist net | net override (`src/pnl/pnlUtils.js:72-73`) | **PT is fixed to `all`** (`frido-data-connector/lib/pnlHeadless.js:84`) | no |
| P&L / Amazon | Sub-views | Overall / Seller Central / Vendor Central | SC, VC | amzSC, amzVCMatrix | SC/VC stop at CM1 (no marketing) | PT fixed to `all` | T60-T62 (All only) |
| P&L / Offline | Sub-views | Overall / B2B / Stockist / MT GT / Miscellaneous | — | bq offline | — | PT fixed to `all` | no |
| P&L / Calculators (out of scope, names only) | Breakeven ROAS | inputs: Listing price, Discount on MRP, GST, COGS/unit, Weight, RTO/CIR/Exchange/Cancellation %; outputs: Net revenue, COGS ₹·%, GM ₹·%, S&D ₹·%, CM1 ₹·%, **Breakeven ROAS = Gross ex GST ÷ CM1**, **ROAS for 15% CM2 = excGst ÷ (CM1 − 0.15 × net)** (`src/pnl/pnlUtils.js:242-246`) | BE ROAS | user input + D2C product list | browser | EM:218 ("no access") | no |
| ″ | Price Simulator | Listing Price, Discount, Return Rate, Volume Change, Target ROAS (Gross ex GST ÷ spend) → Gross/Net Revenue, GM, CM1, CM2 ₹·% | — | — | `perUnitWaterfall` (`src/pnl/pnlUtils.js:332`) | EM:218 | no |
| ″ | PO Approval Checker | SP, Qty, COGS/unit, Logistics (Courier/FTL/PTL), Software, Selling Incentive %, Asset cost → Profit, Profit/Unit, Profit %, Decision vs Minimum Acceptable Profit % | — | — | browser | EM:218 | no |
| ″ | B2B Costing Calculator | Listing Price, Discount, GST, COGS, Inbound/Forward logistics, PG/Finance, Employee, Office, Travel, Incentives, EBITDA target → Selling Price ex-GST (solve for price) or EBITDA/Unit, Gross Margin %, Total Cost (CM1 basis) | — | — | browser | EM:218 | no |

### B. P&L → Product Cost Analysis

The data comes only from `POST /api/product-cost` (`api/product-cost.js`). Its inputs:
- Supabase `purchase_ledger_domestic`, `purchase_ledger_import`, `purchase_ledger_packaging`, `packaging_bom`, packaging master, `product_cogs_monthly` (read only, for comparison).
- BigQuery `fact_all_platform_sales_report` for 30- and 60-day ex-GST revenue and qty (`api/product-cost.js:156-169`).
- Item master.

The page calls itself "Preview only: the P&L still uses product_cogs_monthly" (`src/pnl/pcDefs.jsx:6`). The direct-expense band % comes from `src/config/cogsBands.js` (8 / 8 / 8 / 7 / 6 / 3 / 1.5% by goods + packaging ₹ per unit).

None of the metrics in this section is in the knowledge files. EM:158 and `frido-data-connector/lib/pageAccess.js:28-30` say "NavAI has no Product Cost Analysis tool". No test-set question asks for any of these numbers; only access questions T113 and T114 exist. So in_knowledge = **no** and in_test_set = **no** for every row; the table leaves those two columns out.

| page/tab | section | on-screen label | synonyms | source (server field) | exact formula |
|---|---|---|---|---|---|
| PC / Overall, Domestic | KPI tile | Purchase spend · Mon ("Domestic + import landed" / "Domestic, mapped") | purchases, buying spend | rows (`spend`, `landed`) | Browser: Σ valueBought over end-month rows. valueBought = qty × landed (import) or `spend` (domestic ₹ + import landed ₹); Δ% vs previous month (`src/pnl/productCostViews.js:120-143,282`; `src/pnl/pcSummary.js:50`) |
| ″ | KPI | COGS / unit vs Mon ("N SKUs, by sales") | avg COGS change, cost inflation | rows | Browser: weighted average of COGS on SKUs present in both months, weight = qty60; Δ% (`src/pnl/productCostViews.js:128-131,146`) |
| ″ | KPI | **COGS % of price** ("Sales-weighted, 60 days") | COGS %, cost-to-price | rows + skus (`rev30`/`qty30`/`rev60`/`qty60`) | Browser: Σ(COGS/unit × units) ÷ Σ(ASP ex-GST × units). ASP = 30-day rev ÷ qty, or 60-day when 30-day units < 10 (`src/pnl/productCostViews.js:112-117,133-137`) |
| ″ | KPI | SKUs costed ("of N SKUs sold") | coverage | rows, `bomSold` | count of distinct end-month SKUs (`src/pnl/productCostViews.js:144`) |
| ″ | KPI | Value mapped | mapping %, % mapped | `spendByMonth` | domestic ÷ (domestic + unmapped) (`src/pnl/productCostViews.js:126`; server `api/_productCostCalc.js:531`) |
| ″ | KPI | Not in COGS ("N gaps") | at stake, unmapped ₹ | gapCards | Σ value of unmappedDomestic + unmappedPackaging + unmappedImport + unallocated (`src/pnl/pcSummary.js:44,55`) |
| ″ | Where the money goes · Spend by source | Domestic / Import (landed) / Not in COGS (unmapped, buy-backs) | — | `boughtByMonth`, `spendByMonth` | boughtSplit: import = iq × iRate (`src/pnl/productCostViews.js:285-299`; `src/pnl/ProductCostPage.jsx:107-115`) |
| ″ | Where the money goes · Cost build-up | Product / Import duty / Freight + CHA / Packaging / Direct expense (share of COGS) | composition, cost mix | rows | Σ(part × qty60) ÷ Σ(total × qty60) (`src/pnl/productCostViews.js:153-161`) |
| ″ | Needs attention | "N SKUs have COGS above 50% of price"; "Biggest cost increase"; "Vendor savings at best rate"; "N import shipments waiting for duty bills"; "Import charges not linked"; "Top sellers without a packaging BOM"; "Largest gap vs P&L COGS" | alerts | summary + gaps | `src/pnl/pcSummary.js:61-78` (over50: COGS ÷ ASP > 0.5; gap = (COGS − cur) ÷ cur) |
| ″ | SKU table (Sub-category / SKU) | SKU, Source (Dom/Imp/carried), Qty bought, Value bought, Cost split, Landed / unit (Import), **COGS / unit**, ASP (30d/60d), **COGS % price**, P&L COGS, Units sold (60d), Sales 60d, vs Mon (Δ%), Gross profit, Gap vs P&L; hidden: Product/Goods rate, COGS prev, Duty / unit, Freight + CHA, Landed extras, Domestic qty, Import qty, Packaging ₹, Band %, Direct exp ₹, Main vendor | — | rows (`k, m, qty, spend, rate, duty, frt, cha, fc, landed, pack, pb, band, dexp, cogs, prev, cur, vendor, dq, iq`) | **Server COGS/unit = (rate + pack) × (1 + band%) + duty + freight + CHA** (`api/_productCostCalc.js:437-442,489-496`). Rate = month Σvalue ÷ Σqty, carried forward if nothing was bought (`api/_productCostCalc.js:258-273`). Overall rate = (dom ₹ + import goods ₹) ÷ total qty; duty and fc ÷ total qty (`api/_importCostCalc.js:459-477`). Browser: COGS % price = COGS ÷ ASP; Gross profit = rev60 − COGS × qty60 (`src/pnl/productCostViews.js:277`); Gap = (COGS − cur) ÷ cur; vs prev = (COGS − prev) ÷ prev (`src/pnl/pcDefs.jsx:27-28`). Group rows weighted by ASP-window units (`src/pnl/productCostViews.js:300-327`) |
| ″ | Quick chips | All, COGS > 50%, Rising > 10%, Falling > 10%, No BOM, Carried forward, Provisional (import), Big gap vs P&L (> 25%) | filters | rows | `src/pnl/pcDefs.jsx:30-39` |
| ″ | Cost movement (Sub-category / SKU; Increases / Decreases) | prev → now, Δ%, cause (Rate / Vendor / Packaging / Band / Duty) | MoM cost change | rows | dPct = (COGS − prev) ÷ prev; cause = largest of Δrate, Δpack, band effect, Δextras; sub-category weighted by ASP-window units (`src/pnl/productCostViews.js:168-213`) |
| ″ | Vendor savings | Savings at best rate · ₹; rate range lo–hi; best vendor; Vendor spend; Single-vendor SKUs | saving, best price | `multiVendor`, `vendors`, `singleVendor` | Server: saving = Σ(rate − best rate) × qty (`api/_productCostCalc.js:554`; `src/pnl/productCostViews.js:217-231`) |
| ″ | Data health | unmappedDomestic, unmappedPackaging, unmappedImport, soldNoCost, noBom, pkgNoCost, pkgNotInMaster, multiSku, rateOutliers (× usual), stockistExcluded, debitReversals, sampleShipments (charges ÷ goods), unallocated, flagged, partial, zeroDuty, productAsPackaging, packagingAsProduct, pkgOddRate, pkgMixedItems (max ÷ min rate), pkgHighShare (packaging ÷ goods), pkgMasterOnly, pending | gaps, ₹ at stake | `action: 'gaps'` (admins / reviewers) | columns in `src/pnl/pcDefs.jsx:46-80` |
| PC / Import | KPI | Goods spend · Mon ("N shipments") | import goods | `landedByMonth` | Σ goods; Δ% (`src/pnl/pcSummary.js:118`) |
| ″ | KPI | **Landed ÷ goods** | landed multiplier, landed factor, x | ″ | (goods + duty + freight + CHA) ÷ goods (`src/pnl/pcSummary.js:119`; server `api/_importCostCalc.js:297`) |
| ″ | KPI | **Duty %** ("All duties, of goods") | customs duty % | ″ | (customs duty + SWS + CAIDC + cess) ÷ goods; Δ in pts (`src/pnl/pcSummary.js:120`; `src/config/importCost.js:37`) |
| ″ | KPI | Freight + CHA % | freight %, clearing % | ″ | (freight + CHA) ÷ goods; "Incl. forwarder Journals" (`src/pnl/pcSummary.js:121`) |
| ″ | KPI | Shipments pending | provisional | ″ | count of shipments with no duty linked (`src/pnl/pcSummary.js:122`) |
| ″ | KPI | Flagged shipments | — | ″ | count with a linked charge > 60% of goods (`src/config/importCost.js:17`; `src/pnl/pcSummary.js:123`) |
| ″ | Landed cost by month | Goods / Duty / Freight / CHA / Goods not mapped to a SKU | — | `landedByMonth` | stacked ₹ (`src/pnl/ProductCostImport.jsx:49-51`) |
| ″ | Needs attention | pending, flagged, **Exchange rate x vs y** (FX impact), unallocated, zero duty, unmapped import | FX, ROE | `fxMonthly` | impact = USD × (roe − prevRoe) (`api/_importCostCalc.js:325`; `src/pnl/pcSummary.js:128-138`) |
| ″ | Shipments list / drawer | voucher, vendor, date, landed ÷ goods, status (Complete / Charges pending / Flagged); drawer: goods, duty, freight, CHA, landed ÷ goods, lines, linked vouchers (rule L1/L2/L3, days, To this SKU ₹) | — | shipments; `action: 'shipment'` | mult = landed ÷ goods (`api/_importCostCalc.js:300`; `src/pnl/ProductCostDetail.jsx:186-203`) |
| ″ | Duty and charges by sub-category | Duty %, F+CHA %, × (landed ÷ goods), Goods, SKUs | — | `bySub` | `api/_importCostCalc.js:314` |
| ″ | Import vendors | goods ₹, landed ₹, shipments, SKUs | — | `vendors` | `src/pnl/ProductCostImport.jsx:58` |
| ″ | Linking and reconciliation | Uploaded ₹, Linked L1 · L2 · L3, Unallocated, Check; "Reconciled to Tally ✓" | linking quality | `linking` | Σ linked by rule + unallocated = uploaded (`src/pnl/ProductCostImport.jsx:42-46,64-75`) |
| ″ | SKU table (import) | adds Landed / unit, Goods rate, Duty / unit, Freight + CHA; Status Provisional | — | rows | landed = goods rate + duty + frt + cha (`api/_importCostCalc.js:261`) |
| PC / detail drawer (all sources) | COGS build-up | Product (laptop) / Goods (phone), Duty, Freight + CHA, Packaging, Direct exp x%, "= COGS", provisional | build-up | row | `src/pnl/ProductCostDetail.jsx:16-36`; phone `src/pnl/pcPhoneData.js:38-50` |
| ″ | Margin line | "COGS ₹ vs selling price ₹ (ex-GST, last 30/60 days) = x% of price"; "Current P&L COGS ₹ (±%)" | — | row, skus | COGS ÷ ASP; (COGS − cur) ÷ cur (`src/pnl/ProductCostDetail.jsx:166-167`) |
| ″ | Purchase lines / Import shipments / Packaging BOM / 6-month COGS trend / Last 60 days units & revenue | Qty × rate, Value; BOM Qty / unit, Cost / unit, Cost from; trend bars Product, Import extras, Packaging, Direct exp | — | `action: 'detail'` | `src/pnl/ProductCostDetail.jsx:65-180` |
| PC / Packaging | KPI | Packaging spend · Mon | packaging purchases | `kpis.spend` | ledger ex-GST less left-out lines (`src/pnl/packagingViews.js:115`) |
| ″ | KPI | Packaging / unit sold | pack cost per unit | `kpis.perUnit` | Server: Σ(pkg cost × 60-day units) ÷ units with a BOM (`api/_packagingTab.js:282-299`) |
| ″ | KPI | Packaging % of goods | pack ÷ goods | `kpis.ofGoods` | Σ(pack × u) ÷ Σ(goods rate × u), 60-day units (`api/_packagingTab.js:286-300`) |
| ″ | KPI | Packaging SKUs bought | — | `skusBought` | distinct packaging keys bought in the month |
| ″ | KPI | Master-priced | master fallback ₹ | `masterUsage60` | Σ master cost × BOM qty × 60-day units |
| ″ | KPI | Rate moved · Mon | — | `moved` | count of SKUs whose rate changed > 0.05% vs the month before (`api/_packagingTab.js:291-292`) |
| ″ | Where packaging money goes | By type / By vendor | — | `spendByMonth.byType` / `byVendor` | `src/pnl/ProductCostPackaging.jsx:132-134` |
| ″ | Packaging cost explorer | Packaging SKU, Qty bought, Value bought, Rate, vs Mon, Rate source, Used in, Used 60d, Vendors, Last bought, Range total | — | `materials` (`pkgRows`) | chg = rate ÷ prevRate − 1 (`api/_packagingTab.js:165-167`) |
| ″ | Rate movement | ₹ / month impact, % change | — | materials | (rate − prevRate) × useMonth; useMonth = BOM × 60-day units ÷ 2 (`src/pnl/ProductCostPackaging.jsx:276`) |
| ″ | Packaging cost by product | ₹ / unit, % of goods (⚑ > 30%) | — | `products` | share = pack ÷ goods rate (`api/_packagingTab.js:192`) |
| ″ | Bought vs used | used, bought, Difference, Difference % | over-bought | window | over-bought = > 20% above use (`src/pnl/packagingViews.js:178`) |
| ″ | Vendor savings (₹ / month) | saving, "not counted" check list | — | `multiVendor`, `vendorCheck` | Σ(rate − best) × qty ÷ months in range (`api/_packagingTab.js:248-261`) |
| PC / In-house | — | "not available yet" | — | — | — |
| PC / Review bar & drawer | To review / Also flagged / Approved / Adjustment log, sign-off | — | `action: 'review'` | workflow counts, not metrics |
| PC / phone (`src/pnl/pcPhone.jsx`, `src/pnl/pcPhoneSku.jsx`, `src/pnl/pcPhonePkg.jsx`) | Same tiles via pcSummary | sort labels: Sales 60d, COGS % price, COGS / unit, Δ vs prev, Value bought; Packaging: Rate change, Products, ₹ impact / month, % of goods, ₹ / unit, Units sold 60d | — | same | same numbers (`src/pnl/pcPhoneData.js:23-33`) |
| Documents / COGS page (`src/CogsPage.jsx`) | Uploader grid | Month, SKU Code, COGS | P&L COGS ledger | Supabase `product_cogs_monthly` (writes); `/api/cogs-context` | sanity flag: COGS ≥ 60-day ASP **inc GST** (`src/CogsPage.jsx:264-269`). In knowledge: EM:217, KC:40 |

### C. Labels that mean two different formulas

1. **Net Revenue.** The KPI card is net after returns (netRevenueOf). The trend chart's "Net Revenue" line, and the desktop "Net Revenue" sparkline, plot `daily.excRev`. That is gross ex GST on D2C, Flipkart, EBO and the other channels, and real net only on Amazon (`src/pnl/PnLChannelTab.jsx:72,450`; `src/pnl/PnLPage.jsx:1174`).
2. **COGS %.**
   - P&L: COGS ÷ covered net revenue, period total.
   - Product Cost "COGS % of price": COGS/unit ÷ 30- or 60-day ASP ex-GST, weighted by units.
   - COGS page check: COGS vs 60-day ASP inc GST.
3. **CM1 %.**
   - Page: CM1 ÷ covered net.
   - pnlTool `breakdown`: `cm1_pct_of_gross` = CM1 ÷ gross ex GST (`frido-data-connector/lib/pnlTool.js:86`), so T63 and T66 will not match.
   - Store P&L: CM1 ÷ the store's full net.
   - Financial View SKU sub-rows: CM1 ÷ SKU net.
4. **ROAS.**
   - P&L KPI and Financial View: gross ex GST ÷ spend.
   - PM:58: "channel net revenue ex GST ÷ spend".
   - CSV "Net RoAS": net ÷ spend.
5. **Gross margin / Gross profit.** P&L GM = covered net − COGS. Product Cost "Gross profit" = 60-day ex-GST sales (before returns) − COGS/unit × 60-day units.
6. **ASP.**
   - P&L: gross inc GST ÷ all units.
   - Product Cost: ex-GST, 30/60-day window.
   - Sales (PM:14): COUP/DFA units excluded, 6 channels.
7. **COGS.** P&L uses `product_cogs_monthly` × net units, with sub-category and ASP fallbacks. Product Cost uses (rate + pack) × (1 + band) + duty + freight + CHA; it is a preview and is not used in the P&L. Its "P&L COGS" column shows the former.
8. **Returns.** On Offline, the "Returns" card and the waterfall "Credit notes" step are the same credit-note figure.
9. **Mktg / Spend %.** On EBO this is a 1.5%-of-net allocation, not ad spend. Spend % is divided by full net while CM2 % is divided by covered net.
10. **Trend % lines.** Weekly/monthly grouping is a simple average of daily %s on desktop (`src/pnl/PnLChannelTab.jsx:257-279`) but net-weighted on mobile (`src/pnl/PnLMobileView.jsx:175-197`).
11. **SnD stock-movement rate.** `STOCK_MOVEMENT_RATE_PER_KG` is 10 in `api/bq.js:34` but 4 in `src/pnl/pnlUtils.js:250`, while the pnlUtils comment says they are the same. Needs verifying.
12. **Test set vs tool on Overall.** T114 expects Overall net revenue (₹44.11 Cr), but the pnlTool refuses `all` / `overall` (`frido-data-connector/lib/pnlTool.js:62`), and T68 expects a refusal.

### D. Can NavAI read Product Cost today?

**No. NavAI has no read path, tool or endpoint for any Product Cost Analysis number.** Three things block it:
- `/api/product-cost` is not in the middleware allowlist `NAVAI_READ_API` (`middleware.js:38-41`).
- The route accepts only a Supabase user JWT (`checkAccess`, `api/product-cost.js:76-93`).
- The connector refuses an `action` param (`BLOCKED_PARAMS`, `frido-data-connector/lib/dashboardApi.js`), so rows, detail and gaps cannot be called.

The only related figure NavAI can read is the "P&L COGS" column, through `cogs-monthly` (`product_cogs_monthly`).

**If a read path were added, it would be `POST /api/product-cost`:**
- `{source, startMonth, endMonth}` gives the summary: KPIs, `spendByMonth`, `landedByMonth`, `bySub`, `multiVendor`, `vendors`, `fxMonthly`.
- Plus the read actions `rows`, `detail`, `shipment`, `gaps`, `pkgRows`, `pkgDetail`.

The same route also handles writes (`approve`, `adjust`, `unadjust`, `signoff`, `reopen`), which is why `logistics-cost` was left off the allowlist (`middleware.js:35-36`). It would need a server-side guard that lets NavAI make read actions only, not a plain allowlist entry.

### Biggest gaps
1. **Product Cost (every tab):** no tool, no endpoint access, no knowledge entry, no test questions.
2. **pnlTool output is missing:** Returns ₹/%, ASP, AOV, gross ex GST, sub-views (SC/VC, MyFrido/Mobility, Offline sub-tabs), International, Store P&L/EBITDA, watchlist/BE ROAS, trend series. Its product breakdown has CM1 % of gross ex GST (not the page's) and no per-product COGS %, CM2 % or ROAS. So T57 (Returns) and T63-T66 cannot be answered as the page shows them.
3. **Knowledge conflicts or gaps:** PM:58 defines ROAS differently from the P&L, and T114 contradicts the tool and T68 on Overall. Nothing covers GM % details, the trend chart's "Net Revenue" being gross ex GST, store P&L, waterfall, watchlist or margin matrix.

## A4. Ads

Repo: `C:/wt-navai-cov` (branch `navai/metric-coverage`, clean). Nothing was edited, and no credentials files were opened.

**File key:** A = `C:/wt-navai-cov/src/App.jsx` · AD = `src/ads/adsData.js` · AS = `src/ads/AdsSections.jsx` · AM = `src/ads/AdsMobileView.jsx` · B = `api/bq.js` · EM = `frido-data-connector/knowledge/ENDPOINT_MAP.md` · KC = `frido-data-connector/knowledge/CLAUDE.md` · PM = `docs/PULSE_METRICS.md` · PB = `docs/PULSE_PLAYBOOK.md` (the connector's copies of PM and PB are identical to the docs/ versions) · TS = `docs/pulse_test_set.csv`.

**What the page has:**
- **Tabs:** Overall, D2C, Amazon, Blinkit, Zepto, Instamart, Flipkart, Myntra, CRED (A:11805). There are no separate Meta or Google tabs; Meta and Google exist only inside D2C. The code paths for `selPlatform==='Meta'|'Google'` can never run.
- **Tables that are not on screen:** there is no By Campaign, By SKU, `ads.byCategory` or By Ad type table. `filtCampaigns`, `filtAdTypes`, `filtByCategory` and `filtBySku` are computed (A:12028-12031) but never rendered. `byAdType` only feeds the Amazon Spend Type Split. These are listed in section P.

**Where the data comes from:**
- **Live:** `POST /api/bq {start,end}` → `ads.*` (B:4243-4488), loaded in phases (`fast` / `ads_detail` / `pnl_margin`).
- **Cache:** `public/ads-data.json`, a rolling 90 days (`asOf`, `rollingStart`, `rollingEnd`, `ads.{totals,daily,adsDailyByCategory,salesDailyByCategory,channelDailyExcRev,channelDailyOrders,channelSalesOrders,shopifyNewCusts,additionalSpendByProduct,allSpendDetail,spendDetailByPlatform,campaigns,bySku,byAdType}`, `cred.{byCategory,byProduct,daily,dailyByProduct}`). The browser slices it in `injectAdsFromCache` (A:21386-21590). On the cache path, totals `orders=0`, `byAdType=[]`, and Shopify excRev = sum of `salesDailyByCategory` (A:21438).
- **6-month table:** `POST /api/bq {adsMonthly:true,from,to}` (B:154-180).

### A. Desktop KPI hero and grid (all tabs except CRED)

| section | on-screen label | synonyms a user might type | source (endpoint → field) | exact formula (where computed, file:line) | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Hero (all tabs) | **Total Spend** (big number + ▲/▼) | ad spend, marketing spend, total ad spend, spend | bq → `ads.totals[].spend` (SQL `SUM(spend)` from `fact_all_platform_ads_report`, B:1457) + `cred.additionalSpend` (Postgres marketing spend, B:4854-4896) + `ads.additionalSpend` (B:4596-4722) | Browser. **Overall** = Σ totals.spend + CRED additional spend (A:12063). **D2C** = Meta+Google spend + D2C additional spend (A:12421). **Marketplace tab** = that platform's spend. With a category filter: Σ `adsDailyByCategory.spend` (+ the matching slice of additional spend on D2C) (A:12148-12164). ▲/▼ is against `prevSpend` = Σ `ads.prevTotals.*.spend`, which **excludes additional spend and CRED** (A:12076, 12500). **Overall does NOT include D2C additional spend.** | Partly. EM:166 says "Total ad spend = sum ads.totals.*.spend" (no CRED, so it differs from the hero). PM:57 #35 says the headline "includes CRED and D2C additional spend", which is **wrong for D2C additional spend on Overall**. KC:18 requires the Unverified prefix. | 31 (no expected answer filled) |
| Hero sub-line | **Rev ₹X** | revenue, ad revenue, sales, gross revenue ex GST, channel revenue | bq → `chMap.<Channel>.excRev` (D2C: `chMap.Shopify.excRev`) | Browser. **Overall** = Shopify+Amazon+Blinkit+Zepto+Instamart+Myntra+Flipkart+CRED excRev (A:12058-12061). **D2C** = Shopify excRev. **Marketplace** = `chMap[ch].excRev` (A:12045-12065). On the live path Flipkart and Myntra include late-report estimates. With a category filter: Σ `salesDailyByCategory.revenue` (A:12163). This is total channel sales, NOT ad-attributed revenue. | EM:169 (as the ROAS numerator) | no |
| Hero sub-line | **N.NNx total-sales ROAS** (tooltip TOTAL_SALES_ROAS_INFO, AD:124) | ROAS, blended ROAS, total-sales ROAS, MER, return on ad spend | as above | Browser. **Overall** = allNetRev ÷ (Σ spend + CRED spend). **D2C** = Shopify excRev ÷ (Meta+Google+**additional**) (A:12070-12071). **Marketplace** = excRev ÷ platform spend. With a category filter: cat revenue ÷ cat spend (A:12171). Red when below 1x (A:12988). ▲/▼ is against prevRoas = prevRevenue ÷ prevSpend; prev spend has no additional spend and prev revenue has no CRED (A:12099-12102), so **the D2C and Overall deltas are not like-for-like**. | EM:169 gives D2C = Shopify excRev ÷ (Meta+Google) = 3.59×, **which leaves out additional spend; the page includes it.** PM:58 #36. KC:18. | 30 (Amazon, no expected answer) |
| Hero sparkline | (Total Spend daily area) | daily spend | bq → `ads.daily[]` | Daily Σ spend; on D2C, day-wise additional spend is added in (A:12243-12245, 12431) | no | no |
| D2C grid | **Meta Spend** | Facebook spend, FB/IG ads spend | `ads.totals[Meta].spend` | Server SUM (B:1457). ▲/▼ against `prevTotals.Meta.spend` (A:12455) | EM:165 (spend by platform) | no |
| D2C grid | **Google Spend** | Google Ads spend, search spend | `ads.totals[Google].spend` | Same as above (A:12456) | EM:165 | no |
| D2C grid | **Additional Spend** ("D2C additional mktg spend") | additional marketing spend, offline/influencer spend, manual spend | bq → `ads.additionalSpend` (live). On cache, the sliced sum of `additionalSpendByProduct` (A:21554-21584) | Server. Postgres `is_additional_spend='yes'` monthly total × (Shopify inc-GST revenue in range ÷ month's Shopify revenue); equal daily split when the month has no sales (B:4660-4715). No ▲/▼ (A:12457). | Only inside CAC (EM:176, PM:64). **No row of its own.** | no |
| D2C + marketplace grid | **Orders** ("Distinct orders") | orders, order count | Sales-side: D2C `shopify.totals.orders`; Overall `data.nOrders`; Amazon `amzSC.totalOrders`; Flipkart Σ `flipkart.totals[].orders`; Myntra `myntra.totals.orders`; Zepto/Instamart/Blinkit `chMap[ch].orders` | Browser pick (A:12118-12129). **With a category filter it becomes Σ `adsDailyByCategory.orders`, i.e. ad-platform-reported orders (A:12162, 12168). Same label, different meaning.** ▲/▼ against the channel's prevOrders (A:12106-12117). The sparkline is empty on the cache path (A:12437-12439). | no | no |
| D2C + marketplace grid | **Total Clicks** ("Across all platforms") | clicks | `ads.totals[].clicks` | Browser Σ (A:12067). With a category filter: Σ `adsDailyByCategory.clicks`. ▲/▼ against prevTotals clicks (A:12459/12461). | KC:18 (Unverified list names clicks). No path in EM except the `ads.totals` field list (EM:165). | no |
| D2C + marketplace grid | **Impressions** | impr, views, reach (wrong but likely) | `ads.totals[].impressions` | Browser Σ (A:12066, 12462/12466) | Only the EM:165 field list | no |
| D2C + marketplace grid | **CTR** ("Clicks / Impressions") | click-through rate | `ads.totals[]` | Browser: Σclicks ÷ Σimpressions × 100 (A:12072). Server `ads.totals[].ctr` is the same per platform (B:1457) but the tile is not built from it. | EM:169 "CTR = clicks ÷ impressions". KC:18. | no |
| D2C + marketplace grid | **CPC** ("Spend / Clicks") | cost per click | `ads.totals[]` | Browser: totalSpend ÷ Σclicks (A:12073). **On Overall the numerator includes CRED spend but the clicks do not.** Lower is better. | EM:169. KC:18. | no |
| Marketplace grid (not D2C) | **CPM** ("Cost per 1K impressions") | cost per mille, cost per thousand | `ads.totals[]` | Browser: totalSpend ÷ Σimpressions × 1000 (A:12074, 12478) | **no** | no |
| D2C + marketplace grid | **Cost Per Order** ("Spend / Orders") | CPO, cost per order, CPA (often confused) | as Spend and Orders | Browser: totalSpend ÷ currentOrders (A:12132). **D2C numerator excludes additional spend** (unless a category filter is on, A:12175). **Overall divides by `data.nOrders` (all channels).** The sparkline wrongly shows the CPC line (A:12469/12475). | **no** | no |
| D2C grid | **CAC (D2C)** ("Spend / N new custs") | CAC, customer acquisition cost, cost per new customer | bq → `ads.nCusts − ads.repeatCusts` (`shopifyNewCusts` SQL B:1536 → B:4486-4487); falls back to `data.nCusts − data.repeatCusts` | Browser: (Meta + Google + additional spend) ÷ new Shopify customers (first order in range, `_EX` excluded) (A:12136, 12181-12182). Frozen at the unfiltered value when a category filter is on. No previous value (A:12189). Cache path: the fallback comes from 90-day-window counts (A:21543). | EM:176 (Customer page `kpis.cac`, "one CAC definition"). PM:64 #41. KC:18. | 34, 75 |
| (dead) Meta/Google grid | CAC (D2C) on a Meta/Google tab | — | — | Meta (or Google) spend ÷ new customers, no additional spend (A:12183-12184). These tabs no longer exist. | n/a | n/a |

### B. Phone/tablet layout (< 1024 px; A:12315-12379 → AM)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Master trend card | **Total spend / Spend** | spend | as A | `heroSpend` = the same as the desktop hero (A:12319, 12336). Sub-text "Ad rev ₹X · ROAS N.NNx". | as A | 31 |
| Master trend card | **Ad revenue (total sales)** / tile "Ad revenue" | ad revenue, attributed revenue (**misleading label: it is total channel sales**) | as A | totalRevenue (A:12338) | EM:169 | no |
| Master trend card | **Total-sales ROAS** / tile "ROAS" | ROAS | as A | overallRoas. Daily point = day revenue ÷ day spend (A:12339) | EM:169, PM:58 | 30 |
| Master trend card | **Orders** | orders | as A | currentOrders (A:12340) | no | no |
| Master trend card (not D2C) | **Cost per order** / "Cost / order" | CPO | as A | costPerOrder (A:12341) | no | no |
| Master trend card | **CTR** | CTR | as A | Daily point = clicks ÷ impressions × 100, with a dashed previous-period line from `ads.prevDaily` (A:12342) | EM:169 | no |
| Master trend card (not D2C) | **CPC** | CPC | as A | A:12343 | EM:169 | no |
| Master trend card (not D2C) | **CPM** | CPM | as A | A:12344 | no | no |
| Master trend card (D2C) | **Meta spend / Google spend** | — | as A | A:12345-12346 | EM:165 | no |
| Master trend card (D2C) | **CAC (D2C)** | CAC | as A | Same as A, no ▲/▼ (A:12347) | EM:176, PM:64 | 34, 75 |
| Phone launcher | Ads nav stat "ROAS N.NNx" | — | as A | overallRoas, published by `publishNavStat('ads')` (A:12334) | no | no |
| Unused narrow-desktop list | Total Spend / **Gross Revenue Ex GST** / Total-sales ROAS SparkKpiCards | gross revenue | as A | Same values (A:12521-12528). The revenue label differs from the hero's "Rev". | — | — |

### C. Spend, Revenue & ROAS Trend chart (desktop, A:12540-12692)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Trend (Daily / Weekly / Monthly / Quarterly FY) | **Spend** series | daily spend, spend trend | `ads.daily[]` (+ additional spend by day on D2C) | Σ per bucket (A:12199-12245, 12587-12612). With a category filter: `adsDailyByCategory` + additional-spend slice (A:12554-12581). | no | no |
| Trend | **Revenue** series | revenue trend | Shopify `data.shopify.daily[].excRev` (D2C); `ads.channelDailyExcRev[ch]` (B:1512) for marketplaces; Overall = Shopify + all marketplaces (**no CRED**) | A:12206-12229. With a category filter: `salesDailyByCategory.revenue`. After `latestRealDate` Flipkart/Myntra show "pending" (null) (A:12586, 12607-12610). | no | no |
| Trend | **ROAS** series (right axis) | ROAS trend | derived | Bucket revenue ÷ bucket spend, rounded to 2 dp (A:12611) | no | no |

### D. Amazon tab: Spend Type Split (A:12698-12741; phone A:12357)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Spend Type Split | **Total Spend** (card headline) | Amazon ad spend by type | bq → `ads.byAdType[]` (SQL B:1459; on cache, merged from live `data.ads.byAdType`, A:21800) | Σ spend of SP + SB + SD + Other (A:12715) | EM:167 (path `ads.byAdType` only) | no |
| Spend Type Split | **Sponsored Products (SP) / Sponsored Brands (SB) / Sponsored Display (SD) / Other** ₹ | SP spend, SB spend, SD spend, ad type split | `ads.byAdType[].adType,.spend` | Σ spend per ad_type (A:12705-12707) | EM:167 | no |
| Spend Type Split | **% share** per type | ad type share | derived | type spend ÷ totalTypeSpend × 100 (A:12733) | no | no |

### E. Platform Overview table (Overall tab only, A:12744-12891; phone A:12352-12356 → AM:101-105)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Platform Overview | **Platform** rows: D2C (Meta + Google), Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED | channel-wise ad spend | `ads.totals`, `cred.additionalSpend` | D2C row = Meta+Google (A:12757). CRED row = manager-entered spend (A:12771). | EM:165 | 31 |
| Platform Overview | **Spend** (+ "(x.x%)") | spend %, share of spend, spend mix | as above | Row spend; % = row ÷ Σ rows × 100 (A:12800). **The D2C row has no additional spend.** | EM:165 (no share) | no |
| Platform Overview | **Revenue (Ex GST)** ("Revenue" on narrow screens) | channel revenue | `platformNetRev[ch]` (`chMap.*.excRev`) | A:12779, 12803 | EM:169 | no |
| Platform Overview | **ROAS (total sales)** | ROAS by platform | derived | rev ÷ spend, only when both > 0 (A:12782). **D2C row = Shopify excRev ÷ (Meta+Google), so it differs from the D2C tab hero, which includes additional spend.** | EM:169 (matches the D2C row, not the D2C tab) | 30 |
| Platform Overview | **Total** row Spend / Revenue / ROAS | total ROAS | derived | Σspend (incl. CRED), Σrev, Σrev ÷ Σspend (A:12795-12797). Matches the Overall hero. | partly EM:166 (excludes CRED) | 31 |
| Platform Overview (computed, not shown) | orders, ctr, cpc per row | — | `ads.channelSalesOrders` | A:12779-12785. Not rendered. | — | — |
| Phone "Platform overview" | spend · total-sales ROAS bar rows | — | same | `OVERALL_CHANNELS` only, **no CRED row**. Bar = spend ÷ max spend (A:12353-12355). | EM:169 | no |

### F. Ads watchlist (A:12301-12305, AD:66-122; laptop AS:102, phone AM:75)

Thresholds are in `src/config/metricTargets.js:66-74`.

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Watchlist header | "**N of M rules triggered · K products** · S small products not checked" | ads alerts, flagged products | derived | triggered = rules with count > 0; flaggedProducts = distinct flagged products; small = products with 0 < spend < ₹10 K (AD:68-69, 111) | **no** | no |
| Watchlist rule | **Spending at a loss** (chip "Loss") | loss-making ads, below breakeven ROAS | product rows (`spendDetail.subCategoryRows`) + P&L CM1 from the hidden PnLPage probe | Product ROAS < breakeven ROAS. Impact = −(spend − revenue ÷ beROAS) (AD:73-78). Only on D2C / Amazon / Flipkart / Blinkit / Zepto / Instamart (A:11804). | no | no |
| Watchlist rule | **Spend, no sales** ("No sales") | wasted spend, zero-sales spend | product rows | spend > ₹10 K and ROAS < 0.5x. Impact = −spend (AD:79-81). | no | no |
| Watchlist rule | **Unattributed spend** (value = %) | unlinked spend share | `subCategoryRows` with subCategory = 'Unattributed' | Unattributed ÷ totalSpend; hit when > 20% (AD:82-85) | EM:169, PM:59 (concept) | 74 |
| Watchlist rule | **ROAS down ≥ 20%** ("ROAS ↓") | ROAS drop | `prevAdsDailyByCategory` / `prevSalesDailyByCategory` (**cache path only**, A:21578-21579) | Product ROAS < previous ROAS × 0.8, with ≥ ₹50 K spend in both periods. Impact = (ROAS − prevROAS) × spend (AD:86-91). | no | no |
| Watchlist rule | **CPC up ≥ 15%** ("CPC ↑") | CPC increase | totals + prevTotals | (cpc − prevCpc) ÷ prevCpc ≥ 15% (AD:92-97, A:12303) | no | no |
| Watchlist impact line | "−₹X loss · ₹Y spend" etc. | — | derived | Σ impact, Σ spend or revenue of the flagged items (AD:98-104, WatchlistCard.jsx:16) | no | no |

### G. Daily spend by channel (laptop AS:32-60; phone AM:77-85; rows from AD:33-56)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Daily spend by channel | **Spend** toggle (stacked bars per channel; on D2C per Meta / Google) | daily spend by channel | `ads.daily[]` | Σ spend per series per day (AD:37-42). **No additional spend and no CRED.** | no | no |
| Daily spend by channel | **Revenue** toggle | daily channel sales | `ads.channelDailyExcRev` + Shopify `shopify.daily.excRev` | Channel sales ex GST per day. On D2C, Meta/Google split Shopify by that day's spend share (AD:44-53). Pending after Flipkart/Myntra `latestRealDate`. | no | no |
| Daily spend by channel | **ROAS** toggle (laptop only) "Blended total-sales ROAS per day" | daily ROAS | derived | Σrev ÷ Σspend over non-pending channels (AS:36-39) | no | no |
| Daily spend by channel | bar tooltip "Ch: spend · rev · N.Nx" | — | derived | per-channel rev ÷ spend (AS:42) | no | no |
| Spend heat table | per-channel daily spend cells + row **total** | spend heatmap | derived | AS:46 | no | no |
| Pending note | "◌ N days with revenue not loaded yet" | late reports | derived | A:12251-12252 | no | no |
| Phone day sheet | per-channel spend · rev · ROAS | — | derived | AM:154-157 | no | no |

### H. Last 6 months (laptop AS:62-78; phone AM:87-95, 159-161; AD:130-158; hook `useAdsMonthly.js`)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Last 6 months (fixed: 5 full months + current month to yesterday, ignores the date picker) | **Spend** mode, row per channel + **Total** | monthly ad spend, MoM spend | `bq {adsMonthly}` → `spend[].{month,platform,spend}` (B:165-170) | Σ platform spend per month per series. Total = Σ rows (AD:143-155). **Excludes additional spend and CRED** (no CRED row). | EM:162 (endpoint only); PM:57 (says the monthly table excludes CRED/additional spend) | no |
| Last 6 months | **Revenue** mode | monthly revenue | `adsMonthly.sales[].{month,channel,excRev}` (B:166, 171) | Channel sales ex GST, **no late-report estimates**. D2C Meta/Google split Shopify by spend share. Total counts each sales channel once (AD:150-155). | no | no |
| Last 6 months | **ROAS** mode | monthly ROAS | derived | rev ÷ spend per cell and for Total (AS:65) | no | no |
| Last 6 months | ▲/▼ % per cell | MoM change | derived | (month − previous month) ÷ previous month. Not shown for the first or partial month. Spend grey, revenue/ROAS green-up (`MonthChannelTable.jsx`:8-17). | no | no |
| Phone month rows | spend headline + "Rev ₹X · ROAS N.NNx" + channel parts | — | same | AM:89-93 | no | no |
| (returned, not shown) | adsMonthly clicks, impressions | — | B:170 | not rendered | — | — |

### I. Pacing (A:12253-12262; `PacingBar.jsx`; AS:80-87; AM:99)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| {Month} pacing (only when the range is month-start to yesterday) | **₹X spent · d of D days** | MTD spend, month to date | `ads.daily` via adsDayRows | Σ series spend from the 1st of the month (A:12258). **No additional spend and no CRED.** | **no** | no |
| Pacing | **₹Y at month-end** | projected spend, forecast, run-rate projection | derived | spent ÷ daysElapsed × daysInMonth (A:12261) | no | no |
| Pacing | **Run rate ₹Z / day** · "no budget source" | daily run rate, burn rate | derived | spent ÷ daysElapsed (`PacingBar.jsx`:23). No budget. | no | no |

### J. Spend share vs revenue share (Overall only; A:12263-12270; AS:89-97; AM:97, 163-165)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Spend share vs revenue share | **Spend share %** per channel (incl. CRED) | spend %, spend mix | `ads.totals` + `cred.additionalSpend` | channel spend ÷ Σ channel spend × 100 (A:12268-12269). D2C row without additional spend. | **no** | no |
| Same | **Revenue share %** | revenue mix, sales share | `chMap.*.excRev` | channel excRev ÷ Σ × 100 (A:12269) | no | no |

### K. Unattributed spend line (A:12919, 13034-13039; phone AM:113)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Note above the tables | "**₹X (y%) not linked to a product**" | unattributed spend, all-products campaign spend | `spendDetail.subCategoryRows[subCategory='Unattributed']`. Server: `target_type='all'` or no `product_name` (B:2226-2246); cache: A:21447-21458. | X = Σ unattributed spend. y = X ÷ totalSpend × 100 (A:13036). Hidden when a category filter is on. | EM:169, PM:59 | 74 |

### L. By Category table (A:12966-13098; phone A:12358-12364 → AM:116-123)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| By Category | **Category** | — | `ads.allSpendDetail.categoryRows` (Overall) / `spendDetailByPlatform[tab].categoryRows` (B:2208-2380, 4475-4478; cache A:21440-21534) + extra rows "CRED (not in categories)" and "Flipkart / Myntra estimate" (A:12277-12283) | Category from the item master. The Unattributed row is removed (A:12923). | EM:169, PM:59 | no |
| By Category | **Spend** (+ % of total) | category ad spend | `categoryRows[].spend` = attributed spend from `adsCategoryBreakdown` (`_adsSplit.js` split, B:1483) | Server sum. Browser adds D2C additional spend for the category's products (A:12969-12977). % = row ÷ (catTotal.spend + addl) × 100. | EM:169, PM:59 | no |
| By Category | **Revenue (Ex GST)** | category sales | `categoryRows[].revenue` = Σ `salesCategoryOrders.revenue` (`SellingPrice_Exc_GST`, **gross ex GST, not net**) (B:1508, 2267-2268). Cache: `salesDailyByCategory`, reconciled to channel excRev (A:21512-21526). | Server / cache-browser | EM:169 | no |
| By Category | **ROAS (total sales)** | category ROAS | derived | revenue ÷ (spend + additional spend) (A:12988-12993). Server `roas` field = revenue ÷ spend without additional (B:2272). **Unattributed spend excluded.** | EM:169 ("attributed-only") | no |
| By Category | **Total** row | — | derived | spend = Σ rows + unattributed + additional; revenue Σ; ROAS = Σrev ÷ Σspend (**excludes additional**, A:12953-12954) | EM:169 | no |
| (server field, not shown) | netRevenue, orders, returns, cancellations | net revenue by category | B:2268-2269 | not rendered on the Ads page | — | — |

### M. By Product table (A:13000-13205)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| By Product | **Category / Product** (product = item-master sub-category) | product, sub-category, SKU (user will say SKU; there is **no SKU-level table**) | `spendDetail.subCategoryRows` | B:2236-2241 key category‖product. Multi-product campaigns are split by `_adsSplit.js` (`api/_adsSplit.js`:1-24). | EM:169, PM:59 | 111 |
| By Product | **Spend** (+ %) | product ad spend | `subCategoryRows[].spend` (+ D2C additional by product, `additionalSpendByProduct` sliced to the range, A:12016-12024) | A:13003-13011 | EM:169, PM:59 | 111 |
| By Product | **Revenue (Ex GST)** | product sales | `subCategoryRows[].revenue` | Server / cache | EM:169 | no |
| By Product | **ROAS (total sales)** + tooltip "Breakeven ROAS N.NNx (P&L)" | product ROAS, breakeven ROAS, BE ROAS | derived + P&L probe | revenue ÷ (spend + addl) (A:13021-13025). Red below breakeven (A:12962-12963). Breakeven = P&L excRev ÷ CM1 (∞ if CM1 ≤ 0) (A:12296-12300). | ROAS EM:169. **Breakeven ROAS: no** (EM:218 mentions only the calculator). | no |
| By Product | **Total** row | — | derived | as the category total (A:12955-12956) | — | — |
| By Product | "Flag: {rule} ✕" filter chip | — | watchlist | Filters rows to the rule's items (A:12306, 12927) | no | no |
| Narrow-desktop card list | Spend / Rev / ROAS + Total Spend / Total Rev / ROAS | — | same | A:13119-13161 | — | — |

### N. Phone By category · By product list and sheets (AM:55-67, 116-152)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| Phone list | sorts **Spend / ROAS ↑ / Revenue**, secondary "ROAS N.NNx" | — | `adsProductRows` + extra rows | ROAS = revenue ÷ spend **without D2C additional spend** (AM:59, 63). Category rows rebuilt in the browser (A:12358-12364). | EM:169 | no |
| Product bottom sheet | **Spend · Revenue (total sales) · ROAS · Breakeven ROAS** ("CM1 ≤ 0" when infinite) | breakeven | same + P&L | AM:143-148 | Breakeven: no | no |
| Rule full-screen list | **₹ impact** per product, "ROAS x vs breakeven y" | — | watchlist | AM:126-130 | no | no |

### O. CRED tab (AdsCredView, A:13217-13638)

| section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| CRED hero | **Spend** | CRED marketing spend | bq → `cred.additionalSpend` (Postgres, month-prorated, B:4854-4896, 4926) | server | no | no |
| CRED hero / grid | **ROAS** ("Rev (Ex GST) / Spend") | CRED ROAS | `cred.totals.excRev` (or Σ `byCategory.excRev`) | excRev ÷ spend (A:13246). Colour green ≥ 2, amber ≥ 1 (A:13248), **a different colour scale from the other tabs**. | no | no |
| CRED grid | **Gross Revenue Ex GST / Gross Revenue Inc GST** | CRED revenue | `cred.totals.excRev / .rev` | A:13268-13269 | no | no |
| CRED grid | **Orders / Units** | — | `cred.totals.orders/.units` (fallback Σ byCategory/byProduct) | A:13238-13243 | no | no |
| CRED grid | **ASP** | average selling price | derived | rev (inc GST) ÷ units (A:13244) | no | no |
| CRED grid | **AOV** | average order value | derived | rev (inc GST) ÷ orders (A:13245) | no | no |
| CRED grid | **Cost Per Order** | CPO | derived | spend ÷ orders (A:13275) | no | no |
| CRED trend | Spend / **Revenue** / **ROAS** series | — | `cred.daily` | Daily spend = total spend × day rev ÷ Σrev. **Revenue series and ROAS use `rev` = INC GST** (A:13366-13389), while the KPI ROAS is ex GST. | no | no |
| CRED By Category / By Product | **Spend (allocated) · Revenue (Ex GST) · ROAS (allocated)** + Total | — | `cred.byCategory/.byProduct` | spend = CRED spend × row excRev ÷ Σ excRev, so every row's ROAS equals the channel ROAS (A:13289-13315, 13457-13486) | no | no |

### P. Fetched by the API but not on screen (users may still ask)

| section | field | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|
| none (not rendered) | **Platform-reported revenue / ROAS** `ads.totals[].revenue`, `.roas` | platform ROAS, attributed ROAS, in-platform ROAS, ACoS (= 1 ÷ this) | B:1457, 4244 | Server: SUM(revenue) ÷ SUM(spend). Meta revenue is 0 in the data. `adAttributedRevenue` is computed but unused (A:12064). | EM:169 ("platform-reported, different; say which") | no |
| none | **By campaign** `ads.campaigns[]` (spend, revenue, impressions, clicks, orders, ctr, cpc, roas; top 100) | campaign performance | B:1460, 4271 | server SQL | EM:167 (path only) | no |
| none | **By SKU** `ads.bySku[]` (top 200 product_name) | SKU ads | B:1462, 4273 | server, uses withAdsSplit | EM:167 | no |
| none | `ads.byCategory[]` (ad-platform category, revenue = platform-attributed) | — | B:1461, 4272 | server | EM:167 | no |
| none | `ads.byAdType[]` table (ctr, cpc, roas per type; Meta/Google types) | ad type ROAS | B:1459, 4270 | server | EM:167 | no |
| none | `ads.zeroOrder[]` (Google/Flipkart spend with zero orders) | zero-order campaigns | B:1484, 4479 | server | **no** | no |
| none | `ads.categoryBreakdown` (per-platform rows, salesRevenue, orders) | — | B:4274-4462 | server | no | no |
| not tracked | **ACoS / TACoS** | ACoS, TACoS | — | not on the page | PM:60 #37, PB:42, EM:169 ("not tracked") | **no** |

### ROAS (and other labels) that mean different formulas in different places

1. **"ROAS" on the D2C tab hero** = Shopify excRev ÷ (Meta + Google + **additional**) (A:12070). **The D2C row in Platform Overview** = Shopify excRev ÷ (Meta + Google) (A:12782). EM:169 documents only the second (3.59×).
2. **Overall hero ROAS** includes CRED revenue and CRED spend but **not D2C additional spend** (A:12063-12071). PM:57 #35 says the headline includes D2C additional spend; the code does not.
3. **Category/Product ROAS:** gross-ex-GST category sales ÷ attributed spend (unattributed spend left out; D2C additional spend added per product) (A:12993, 13024). Server field `roas` and the phone list use no additional spend (B:2272; AM:59). The table Total row ROAS also excludes additional spend (A:12954).
4. **Watchlist ROAS** uses `r.roas` with no additional spend and fixed thresholds (AD:74-88), so it can disagree with the ROAS cell shown in the same table on D2C.
5. **Monthly-table ROAS** has no late-report estimates and no additional spend or CRED (AS:75). **Daily ROAS** leaves pending channels out (AS:38).
6. **CRED:** KPI ROAS is ex GST (A:13246); the trend ROAS and Revenue series are **inc GST** (A:13389); the colour scale differs.
7. **`ads.totals[].roas`** is the platform-reported ROAS (B:1457), which the page never shows. The P&L-page ROAS (TS 58, 66) is yet another definition.
8. **Breakeven ROAS** = P&L excRev ÷ CM1 (A:12299). It is not documented anywhere in knowledge.
9. **"Orders"** = sales orders unfiltered, but ad-platform orders once a category filter is on (A:12162-12168). **"Cost Per Order"** on D2C leaves out additional spend while CAC includes it. **"Revenue" / "Ad revenue"** labels are total channel sales, not ad-attributed. Previous-period deltas for Spend and ROAS compare spend with additional/CRED against spend without (A:12076, 12099-12102).

**Biggest gaps:**
- Knowledge (EM:166, EM:169, PM:57) gets Total Spend and the D2C ROAS denominator wrong (CRED and D2C additional spend handled differently from the page), and nothing explains the several ROAS variants: D2C-tab vs Platform Overview, category/product, CRED inc-GST trend, breakeven.
- These have no knowledge entry and no test question: CPM, Cost Per Order, Orders, Impressions, Additional Spend, Spend share vs revenue share, Pacing (MTD / projected / run rate), Last-6-months table, Daily spend by channel, Watchlist rules, Breakeven ROAS, Amazon SP/SB/SD split, and the whole CRED tab (ASP, AOV, CPO, allocated ROAS).
- The test set has only 6 Ads-page questions (30, 31, 34, 74, 75, 111), and 30, 31 and 74 have no expected answer. Users asking "by campaign" or "by SKU" need to be told the page has no such table; only the API fields exist (EM:167).

## A5. Inventory

**Biggest gaps:**
1. **Sales & Allocation is mostly uncovered, and some of what is covered is wrong.**
   - Missing from the knowledge files: ASP, Momentum, Sales Type Mix, previous-period deltas, Sales Trend, Channel-Wise Sales, Drastic Sales Change, Product-Wise Sales Matrix.
   - Fill Rate is computed three different ways. The default screen (browser recompute) is not what `sales-alloc-data` `summary.exactFillRate` holds (0.37 in today's file, because it has no PNQ/MUM swap). ENDPOINT_MAP only lists `fillRateByWarehouse`.
   - "Momentum" in ENDPOINT_MAP refers to the server `momentum` object, which the page never shows. The tile is first day vs last day of the range.
   - Only one S&A test row exists (id 49).
2. **Several labels mean different formulas and the knowledge files do not warn about them:** DOI (7+ variants), Avg sale (6), Allocation % (3), Dead stock (3), Out of stock (2), No COGS (2).
   - ENDPOINT_MAP and PULSE_METRICS describe an "Inward value ₹" tile, and test id 78 asks for it, but `useInwardCogsValue` is never rendered. The tile is not on the page.
   - knowledge/CLAUDE.md:795 and PULSE_METRICS 29a say "Inventory Health avg (last 30 days)". The page default is 7 days, and test 50 expects 7.
   - The CLAUDE.md:795 query anchors on MAX(order_date), which is the partial day.
3. **On-screen items with no knowledge and no test:** Website Status, RTD Level, Warehouse Health Allocation %, slow-moving thresholds (45 d / 50 units), location-expand DOI, pivot per-location avg sale, OOS Avg ASP / Avg days OOS / ageing buckets, Inward source-mix avg GRN size, Vendor master and Product master columns.
   - Stale note: ENDPOINT_MAP:92 and :97 say `summary.totalInvt` is "all facility types". Since 10 Dec, `isStockFacility` (api/_inventory_shared.js:232) keeps Live + Regular only, so it now equals the Regular total.

**Abbreviations used in the tables**

| Code | File |
|---|---|
| IHP | src/inventory/InventoryHealthPage.jsx |
| IP | src/InventoryPage.jsx |
| INV | api/inventory.js |
| SH | api/_inventory_shared.js |
| GIC | scripts/generate-inv-cache.mjs |
| ICT | src/inventory/InventoryCostTable.jsx |
| CG | src/inventory/costGroup.js |
| SAP | src/inventory/SalesAllocationPage.jsx |
| SA | api/sales-allocation.js |
| GSC | scripts/generate-sales-alloc-cache.mjs |
| SAM | src/inventory/mobile/SalesAllocMobile.jsx |
| OOSV | src/inventory/OosLossView.jsx |
| OD | src/inventory/oosData.js |
| OOSA | api/inventory-oos.js |
| OSQL | api/data/inventory_oos.sql |
| IWP | src/inventory/InwardPage.jsx |
| IWC | api/_inward_core.js |
| IWU | src/inventory/inwardUtils.js |
| IHM | src/inventory/mobile/InventoryHealthMobile.jsx |
| ICM | src/inventory/mobile/InventoryCostMobile.jsx |
| IMD | src/inventory/mobile/invMobileData.js |
| EM | frido-data-connector/knowledge/ENDPOINT_MAP.md |
| KC | frido-data-connector/knowledge/CLAUDE.md |
| PM | docs/PULSE_METRICS.md |
| PP | docs/PULSE_PLAYBOOK.md |

"Static" means `public/inv-data-{7,15,30}d.json`, built by GIC. It is the default source; the live fallback is POST `/api/inventory` when the file is more than 2 h old (IP:330-371). Sales & Allocation reads `public/sales-alloc-data.json` (GSC) and recomputes from `rawRows` in the browser for the default 7-day range (IP:238-248, SAP:350-518).

#### A. Inventory Health (desktop + mobile)

| tab | section | on-screen label | synonyms a user might type | source (endpoint / file + field) | exact formula (server or browser, file:line) | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|---|
| Health | KPI row (mobile: Summary card) | Total Inventory / "Total inventory" | stock, sellable inventory, on hand, units in warehouse | static `skus[].facilities[]` | Browser: Σ over SKUs of Σ `facilities` where facilityType=Regular (respects Facility/Location slicers) (IHP:1081-1117, tile IHP:1364; IHM:29). Server per row: Live+Regular facilities only, pseudo SKUs dropped, Uncategorized dropped. Raw rows are scaled by pack qty (SH:232-271, GIC:98-124) | yes: EM:92, PM #25, KC:286-324 | 16 |
| Health | KPI row | RTD Inventory / "RTD" | ready to dispatch, RTD stock | same (`rtdInvt`) | Browser Σ Regular facilities. Server: non-raw rows RTD = Inventory (available only). Vadgaon_OPS/Sudhawadi/Vadgaon_Mobility use the precomputed `rtd_invt` (SH:236-270). Tile IHP:1365 | yes: EM:100, KC:295-323 | 16 (RTD in expected) |
| Health | KPI row | RAW Inventory / "RAW" | raw stock, unpacked | same (`rawInvt`) | Raw rows (pack qty>1, RAW/-RW text, Vadgaon_ITEM) = packQty × Inventory (SH:258-264). Tile IHP:1366 | yes: EM:100, KC:322 | 16 |
| Health | KPI row | Blocked RAW / "Blocked RAW" | blocked, on hold, raw blocked | same (`rawBlockedInvt`) | Raw rows: packQty × InventoryBlocked. RTD rows: InventoryBlocked counts here, not in RTD (SH:262-270). Tile IHP:1367 | partial: EM:100 path only, no rule | 16 |
| Health | KPI row | Avg Sale (B2C) (units/day) | avg sale, DRR, daily run rate, avg daily sale, velocity | static `summary.avgSaleB2C` (filtered view: Σ `skus[].avgSale`, IP:661,700) | Server Σ over SKUs of ceil(SKU B2C units in window ÷ windowDays). Window = 7/15/30 d ending on the last complete day (GIC:26-33,138-147). B2C = channel_description 'B2C Order' or unmapped (SH:102-105). Static SKU value counts all B2C orders company-wide (GIC:157-172,315-327). Live fallback sums nearest-WH-region rows over the literal [start,end] (INV:254-299,363) | yes: EM:94, PM #29, KC:58 | 16, 50, 69, 70, 110 |
| Health | KPI row | Total Avg Sale | all-channel avg sale, total DRR, B2B+B2C sale | static `summary.totalAvgSale` | Σ ceil(units ÷ days) over B2C Order + B2B Order + Purchase Order + unmapped; Stock transfer/Ignore/Custom excluded (SH:123-127, GIC:356-357) | partial: EM:94 ("all sales types") | no |
| Health | KPI row | Days of Inventory (accent red ≤15) | DOI, days of cover, cover days, stock days, runway | static `summary.doi` | Server floor(Σ totalInvt ÷ ceil(max(Σ avgSale, Σ orderAllocation))), 0 if denominator is 0 (GIC:358-359, INV:445-446). Filtered: same in browser (IP:664-665). orderAllocation = facility-location units (real-demand channels) ÷ days | yes: EM:96, PM #28, KC:57 | 16, 86, 110 |
| Health | Warehouse Health card | location units ("X units") | stock by warehouse, PNQ/GGN stock | static `locations[].byFacilityType` (Regular) | Browser: Σ byFacilityType Regular (IHP:102-117; IMD:11-22). With a Facility filter: Σ that facility's rows (IHP:1127-1156) | yes: EM:92,100, PM #26 | 17 |
| Health | Warehouse Health card | DOI (per location) | warehouse DOI, WH cover | `locations[].doi` | Server floor(locTotalInvt ÷ ceil(max(locAvgSale, locOrderAllocation))) (GIC:416-421). With a Facility filter (browser): floor(scoped ÷ ceil(loc.avgSale)), no allocation term (IHP:1151-1152). Location filter (IP:685): floor(invt ÷ avgSale), no ceil, no allocation, 0 instead of null | partial: EM:100,104 (calls it "company-wide DOI", which is inaccurate) | 17 |
| Health | Warehouse Health card | RTD / RAW bar + "RTD x / RAW y" | RTD share | `locations[]` rtdInvt/rawInvt | bar = rtdInvt ÷ totalInvt (IHP:492) | partial: EM:100 | no |
| Health | Warehouse Health card | Avg Sale: | warehouse avg sale, regional demand | `locations[].avgSale` | ceil(Σ raw B2C qty of SKU×location rows ÷ windowDays). Rows exist only where the SKU has stock at that location; demand is attributed by state → nearest_wh (GIC:186-201,371-377,416) | partial: EM:100 | no |
| Health | Warehouse Health card (mobile sheet: "Allocation") | Allocation: N% (red <90, grey/Excess >110, green otherwise) | allocation %, fill %, over-allocated, WH share | `locations[].allocationPct` | orderAllocation ÷ **totalAvgSale (all channels)** × 100 (GIC:421, INV:499). Colours IHP:371-376 | **no** | no |
| Health | Warehouse Health card | status chip (location) | location status | `locations[].stockStatus` | stockStatus(doi, avgSale, invt) with no dead flag (GIC:421) | partial | no |
| Health | Stock Status (sidebar tiles, table Status column, chips) | Out of Stock / Critical / Low / Sufficient / Excess / Dead / No Sale / No Demand | critical SKUs, low stock, stockout risk, overstock, excess | `skus[].stockStatus` | invt=0 → OOS. isDead → Dead. avgSale=0 → No Demand. DOI ≤2 Critical, ≤15 Low, ≤45 Sufficient, else Excess (SH:283-294). isDead = stock>0 AND qty_90d=0 AND not launched in last 90 d (GIC:335-338) | yes: EM:97, PM #28, KC:424 | 19, 45 |
| Health | Sidebar filter + table column | Website Status (Live / Stock Out); colour flags mismatch | on Shopify, live on site, listing status | `skus[].websiteStatus` | 'Live' if normSku is in `shopify_inv` (any row; the comment says available>0 but the query has no filter), else 'Stock Out' (GIC:61-62,348). Colour rules IHP:386-392 | **no** | no |
| Health | Inventory Detail slicer | RTD Level (Low/Sufficient) | RTD low, RTD cover | `skus[].rtdLevel` | rtdInvt ÷ avgSale < 2 → Low. avgSale=0 → Sufficient if rtd>0 else Low (SH:274-277) | **no** | no |
| Health | Inventory Detail table | Category / Sub-category / Product ID | product, SKU | `skus[]` | Item master; Bundles and COMBO excluded; Uncategorized dropped (GIC:64-76,350) | yes: KC:8 (product = sub-cat) | 18 |
| Health | Inventory Detail table | RTD Invt / RAW Invt / RAW Blocked / Total Invt | per-SKU stock | `skus[].facilities[]` Regular | Browser Σ Regular facilities, filtered by facility/location (IHP:1081-1107) | yes: EM:93 (`regular:{sku}`) | 18 |
| Health | Inventory Detail table | Avg Sale (B2C) | SKU avg sale, DRR | `skus[].avgSale` | Server ceil(company-wide B2C units ÷ windowDays) (GIC:326) | yes: EM:94, PM #29 | 50, 69, 110 |
| Health | Inventory Detail table | DOI | SKU DOI, days of cover | `skus[].doi` | floor(totalInvt ÷ ceil(max(avgSale, orderAllocation))). Null if stock>0 and denominator 0 (GIC:328-329). Note: DOI uses the all-facility total, not the Regular re-sum (IHP:1063-1069) | yes: EM:96, PM #28 | 86, 110 |
| Health | Inventory Detail table | Status | stock status | `skus[].stockStatus` | see Stock Status row | yes | 19 |
| Health | Inventory Detail footer | Total row: N SKUs, Σ RTD/RAW/Blocked/Total, Σ Avg Sale, DOI | total DOI | browser | DOI = floor(Σ totalInvt ÷ ceil(max(Σ avgSale, Σ orderAllocation))) over visible rows (IHP:1204-1217) | yes: EM:104 | no |
| Health | Inventory Detail, expanded location rows (also CSV export, mobile StockExplorer per-location) | ↳ PNQ … RTD/RAW/Blocked/Total/Avg Sale/DOI/Status | SKU stock by warehouse | `skus[].facilities` + `skus[].locations[].avgSale` | Browser: Regular-only stock. DOI = floor(regInvt ÷ ceil(loc.avgSale)), **no orderAllocation**. Status via regStockStatus (never Dead) (IHP:168-200) | **no** (EM:93 gives stock only) | 18 (stock only) |
| Health | Location-Wise Inventory & Avg Sale (desktop only) | per-location Inventory / Avg Sale; Total "Invt / Sale"; Grand Total | location pivot, warehouse matrix | static `pivot.rows[].byLocation[loc].{totalInvt,avgSale,byFacilityType.Regular}` | Cell stock = byFacilityType.Regular. Cell avg sale = location avgSale (sum of location cells ≠ SKU total). Row "Sale" = SKU company-wide avgSale; category = Σ (IHP:747-831, GIC:461-476) | partial: EM:93 (stock only) | 18 |
| Health | Slow Moving Sub-categories (mobile: Ageing stock › Slow moving) | Sub-category / Total Invt / Avg Sale / DOI (+ SKU rows) | slow moving, slow stock, aged stock, ageing | static `slowMoving[]` | Sub-cats with Σ invt > 50, not "sparepart", and (Σ avgSale ≤ 0 OR floor(Σ invt ÷ Σ avgSale) > 45). With no sales, **DOI = total units** (GIC:424-445). Display drops category 'Spare Parts' (IHP:1231) | partial: EM:99 (path), PM #30; 45/50 thresholds not stated | no |
| Health | Dead Stock Sub-categories (mobile: Ageing › Dead stock) | same columns | dead stock, non-moving, obsolete | static `deadStock[]` | Same sub-cat rows: (no sales AND Σ invt > 200) OR DOI > 200 (GIC:444). Spare Parts hidden (IHP:1232) | yes: EM:99, PM #30 (both dead definitions) | no |
| Health | (Overview tile, not on this tab) | Dead stock count/units | dead SKUs | `summary.deadStockCount/Units` | count/units of SKUs with isDead (GIC:494) | yes: EM:99, PM #30 | no |
| Health | OOS entry row (mobile) | "₹X lost so far · N SKUs out" | OOS loss | `/api/inventory-oos` | see section B | yes | 20 |
| Health | (computed, not rendered on tab) | leadTimeRisk, requiredStock, thirtyDayReq, inventoryShort, criticalLowCount | lead-time risk, reorder | static | leadTimeRisk: non-Inhouse, leadTime>0, DOI ≤ leadTime+10, top 20 (GIC:446-448). requiredStock = avgSale × (30/35/45 buffer by source + leadTime) − stock (SH:296-301) | leadTimeRisk yes: EM:98; others no | no |
| Health | Header | Snapshot / Latest sales | as of, data freshness | `asOf`, `lastSalesDateConsidered` | last complete day = max(order_date) − 1 (GIC:29-33) | yes: EM:94 | no |
| Health | Inventory cost detail (desktop; perm `inventory:cost`) | COGS / unit | unit cost, COGS rate | `/api/cogs-monthly` (last ~7 months) | Browser: the SKU's latest month with cogs>0. Else the simple mean of the sub-category's SKUs' latest COGS. Else null (ICT:26-56,86-96) | yes: EM:137-138, PM #45 | 108 |
| Health | Inventory cost detail | Total Invt / Avg Sale (B2C) / DOI / Status | — | the Inventory Detail rows (`detailSkus`) | Same as the detail table. Note: follows the 7/15/30 toggle (EM:142 says 7-day) | yes: EM:136,142 | 105 |
| Health | Inventory cost detail | Total Inv Value (+ footer total) | inventory value, stock value at cost, inventory worth | browser | unit COGS × Regular totalInvt; Missing → null, counted ₹0 (ICT:94,153-163) | yes: EM:138, PM #45, KC:12 | 105, 106 |
| Health | Inventory cost detail | COGS (Mapped / Sub-cat avg / Missing); footer "x avg · y missing"; ⭳ Unmapped COGS (admin) | no COGS, unmapped COGS | browser | Missing = no own COGS and no sub-cat average (ICT:93,145-151) | yes: EM:148, PM #46 | 107 |
| Health | Inventory cost detail | note "COGS rates: <month>[, carried forward]" | which COGS month | browser | srcMonth = most common upload month among latest rows (ICT:47-52, CG:63-70) | yes: EM:137, PM #47 | 108 |
| Health | Inventory cost (phone) | Inv. value / Units / **No COGS** tiles | — | browser | Over SKUs with stock>0 only (ICM:131). **"No COGS" tile = cogsMap 'Missing' only** (CG:52, ICM:236) | partial: PM #46 says No COGS = sub-cat-avg + not valued, which **conflicts** | 107 |
| Health | Inventory cost (phone, Product view) | Product value / units / avg sale / COGS / DOI / status | product inventory value | browser | Product = sub-category. COGS = value ÷ units. **DOI = floor(units ÷ avgSale), no ceil, no allocation** (CG:22-44) | yes: EM:140, PM #48 | 106 |
| Health | Mobile Stock explorer | category/sub-cat rows: Units, Avg sale, DOI, status mix bar | — | browser | DOI = floor(Σ invt ÷ ceil(Σ avgSale)) (IMD:8,51-63) | **no** | no |

#### B. Out-of-stock loss view ("OOS loss ↗" on Health; phone: OosLossMobile)

Source: POST `/api/inventory-oos` (or `oos-data.json` via loadView). Server = OOSA + OSQL. Tile maths are browser-side in OD.

| tab | section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|---|
| Health › OOS | KPI | Loss of sale opportunity | OOS loss, lost sales, stock-out loss, revenue lost | `skus[].lossToDate` | Browser Σ over listed rows (OD:54). Server per SKU: round(avgDailySale × ASP × daysOos), daysOos capped at 180 (OOSA:29-52) | yes: KC:558-604 (`oos_loss` tool), PM #32 | 20, 21 |
| Health › OOS | KPI | SKUs out of stock (phone "SKUs out") | OOS SKUs, stockouts | `skus[]` minus neverInStock | Stock ≤0 on the latest daily snapshot across **all Live facilities** (not Regular-only), and B2C units 180 d > 0, not a bundle. Rows with no stock all 180 d are dropped (OSQL:212-214, OD:39) | yes: PM #31 | 20 |
| Health › OOS | KPI | Loss per day | daily loss, burn | `dailyLoss` | Σ round(avgDailySale × ASP) (OOSA:34,50; OD:55) | partial (tool output) | no |
| Health › OOS | KPI | Avg ASP | average selling price | `asp` | **Simple** mean of SKU ASPs that are not null (OD:59-60). SKU ASP = Σ SellingPrice_Inc_GST ÷ Σ qty, 180 d, not cancelled. Fallback: Unicommerce B2C rev ÷ qty (OSQL:174-182,202-203) | partial (KC:592 SKU ASP only) | no |
| Health › OOS | KPI | Avg days OOS (+ "longest N d") | days out of stock | `daysOos` | Mean daysOos; max (OD:56-57) | **no** | no |
| Health › OOS | Chart | Loss by category (top 8) | category OOS loss | browser | Σ lossToDate by category (OD:65-69) | partial (tool) | 22 |
| Health › OOS | Chart | Stock-out ageing (1-7, 8-15, 16-30, 31-60, 60+ d): loss + SKU count | OOS ageing | browser | AGE_BUCKETS (OD:42-46,72-81) | **no** | no |
| Health › OOS | Table | No. of days OOS | days OOS | `daysOos` | If D2C stop rule holds: silent days since the last Shopify sale (≥20 sale days in the 30 before, silent ≥ max(3, ceil(90 ÷ saleDays))). Else days since the last Live in-stock snapshot. Cap 180; "180+" if never in stock (OSQL:18-28,193-196) | yes: KC:591, PM #32 | 21 |
| Health › OOS | Table | Avg daily sale | avg sale (OOS), demand rate | `avgDailySale` | B2C units in the **longest in-stock run** ÷ run days. If the run is <14 d, units_180 ÷ 180 (OOSA:30-31) | yes: KC:558-590 | 21 |
| Health › OOS | Table | ASP / Loss of sale opportunity / Loss / day / OOS since (stock vs D2C sales stop) / Sales window / Last sale | — | row fields | as above; windowStart/End/Days/Units (OOSA:39-53) | yes: KC:560 | 21 |
| Health › OOS | (tool/export only) | lossTillRestock | loss till restock | `lossTillRestock` | dailyLoss × lead time (OOSA:52) | yes: KC:560 | no |

#### C. Sales & Allocation

Default view: browser recompute from `sales-alloc-data.json` `rawRows`, 7-day range ending the last complete day (IP:238-248). Live POST `/api/sales-allocation` is used only when the date range falls outside the cache window.

| tab | section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|---|
| S&A | KPI | Revenue (sub "Avg ₹/day") | Uniware revenue, sales value | `summary.totalRevenue` / `avgDailyRevenue` | Σ total_revenue (aggregated_uniware_sales_report) over rows passing filters. Stock transfer/Ignore/Custom excluded. **Browser ₹/day divides by days with sales** (SAP:429,497). Server divides by calendar days (SA:687) | partial: EM:86 endpoint only | 49 |
| S&A | KPI | Units Sold (sub "Avg x/day") | units, qty sold, DRR | `summary.totalUnits` / `avgDailyUnits` | Σ qty. Per-day divisor as above (SAP:495-498, SA:684-688) | partial: EM:86 | 49 |
| S&A | KPI | Avg Selling Price | ASP | `summary.avgSellingPrice` | totalRev ÷ totalUnits (SAP:499, SA:686). Differs from Sales page ASP (PM #6) | **no** | no |
| S&A | KPI | Fill Rate ("nearest-WH-correct units ÷ total units") | fill rate, WH fit %, right-warehouse % | `summary.exactFillRate` | **Browser (default):** qty shipped from the state's nearest_wh (PNQ≡MUM) ÷ **all** filtered units (unmapped included) (SAP:430-436,500). **Live API:** same numerator, denominator only rows with mapped state and facility (SA:468-487). **Static file value:** no PNQ/MUM swap (GSC:382-390; file shows 0.37). Amber <90% | partial/wrong: EM:101 (per-WH `fillRateByWarehouse` only) | no |
| S&A | KPI | Momentum ("first vs last day") | momentum, trend %, growth | `summary.momentumPct` | (last-day units − first-day units) ÷ first-day units × 100 within the range (SAP:486-488, SA:693-695) | **wrong**: EM:86 implies the anchored N-day `momentum` object, which is not shown | no |
| S&A | KPI | Sales Type Mix ("x% B2C", sub "y% B2B · z% PO") | B2C share, channel mix | `channelTypeSales` | Share of B2C/B2B/PO by revenue (by units if revenue is 0), each rounded (SAP:714-720) | **no** | 49 (88% B2C) |
| S&A | KPI strip | Revenue / Units vs previous period ▲▼ | growth, vs last period | `previousPeriod` | Live API only, with comparePrevious (SA:697-709). **On the static path the checkbox never refetches, so it is never shown** (IP:312-314; static `previousPeriod:null`) | **no** | no |
| S&A | Sales Trend chart | Units Sold (area), Revenue (line), tooltip ASP; Daily/Weekly/Monthly | sales trend, daily sales | `daily/weekly/monthly` | Σ by date; ISO week Monday; month; ASP = rev ÷ qty (SAP:520-530) | **no** | no |
| S&A | Location-Wise Sales vs Allocation | per WH "sales / allocation", "% of total" | allocation, regional demand vs shipped | `fillRateByWarehouse[].demandQty`, `facilityAllocation[].qty` | Sales = units from states whose nearest_wh = WH. Allocation = units shipped from the WH's facilities. % column = allocation ÷ Σ allocation (SAP:266-293,557-563) | partial: EM:101 | no |
| S&A | Channel-Wise Sales (Revenue/Units) | channel value + % | channel split, marketplace share | `channelSales2` | Σ by unified_channel2; unmapped → 'Purchase Order'. % = value ÷ Σ shown (SAP:546-550, SA:587-595) | **no** | no |
| S&A | Category Contribution | category value + % | category share | `categorySales` (top 12) | **% = value ÷ Σ of top 12 only** (SAP:532-542) | partial: EM:101 path | no |
| S&A | Top Products (SKU/Sub-cat/Category; channel filter) | value + % of total | top sellers, best sellers | `productSales` / `subCategorySales` / `categorySales` (or rawRows by channel) | % = value ÷ whole-period totalUnits/totalRevenue (SAP:224-256,877-880; saMobileData:5-40) | partial: EM:101 `productSales` | no |
| S&A | Drastic Sales Change (phone: Biggest movers) | Before / Now / Change % (Risers/Fallers; last vs 2nd-last or 7th-last day) | movers, spikes, drops, risers, fallers | `topMovers[level][day2/day7][qty/rev]` | (last − compare) ÷ compare × 100; 100 if compare=0; top 20. **Static: precomputed for the whole cache, anchored on the last complete day; ignores sidebar filters, date range and the Channel slicer** (GSC:261-268). Live: anchored on `end` (SA:330-355) | **no** | no |
| S&A | Product-Wise Sales Matrix (desktop; phone "Daily sales by product") | qty/rev per date/week/month, Total, Grand Total | product wise daily sales | `matrixCellRows` (browser from rawRows) | Σ by path × bucket (SAP:461-484,573-616) | **no** | no |
| S&A | Header | Latest sales | — | `lastSalesDateConsidered` | max(order_date) − 1 (SA:139-145) | yes: EM:86 | no |
| S&A | (not rendered) | fillRate (region), regionComparison, channelMatrix, momentum object, deadStock (no sale in range) | — | API/static | SA:437-458, 251-273, 676-681 | — | — |

#### D. Inward (POST `/api/inward`; all server, IWC unless noted)

| tab | section | on-screen label | synonyms | source | formula | in_knowledge | in_test_set |
|---|---|---|---|---|---|---|---|
| Inward | KPI (desktop + phone) | Inward units (+▲▼; sub "x rejected"; phone "Avg x/day · n GRNs") | inward, GRN qty, receipts, received | `kpis.cur.units` | Σ QuantityReceived × pack qty. Only SKUs that resolve to the master; PKG, Traceability, WRONG invoices and Internal vendors excluded (IWC:52-111,438-443). Δ% = (cur − prev) ÷ \|prev\| (IWU:53-55). Phone avg = units ÷ meta.days (IWP:751) | yes: EM:114, PP:36 | 77, 100, 102, 104 |
| Inward | KPI | GRNs | GRN count | `kpis.cur.grns` | distinct GRNCode (IWC:444) | yes: EM:114 | 79 |
| Inward | KPI | SKUs received (phone sub "n new") | SKU count | `kpis.cur.skus` | distinct SKUs (IWC:444) | yes: EM:114 | 79 |
| Inward | KPI | Active vendors | vendors | `kpis.cur.vendors` | distinct unified vendor names (IWC:444) | yes: EM:114 | 79 |
| Inward | KPI | Inward ÷ sales (amber >1) | inward/sales ratio, coverage, stock building | `kpis.cur.ratio`, `salesUnits` | inward units ÷ sales units (B2C+B2B+PO+unmapped, same period). Null if no sales (IWC:446-449, SALES_SQL 188-194) | yes: EM:116 | 81 |
| Inward | KPI | Rejection % | rejection rate, QC reject % | `kpis.cur.rejectionPct`, `rejected` | rejected ÷ (received + rejected) × 100 (IWC:445) | yes: EM:115 | 82 |
| Inward | KPI | New SKUs | first-time SKUs | `kpis.cur.newSkus` | SKUs in range whose first-ever GRN (since 2025-04-01) falls in [start,end] (IWC:456-463) | yes: EM:117 | 83 |
| Inward | (described in knowledge, **not rendered**) | Inward value ₹ | inward value at COGS | browser `useInwardCogsValue` (useInward.js:80) | Hook exists but is never called on the page | EM:119, PP:36 describe it | 78 (asks for a tile that is not there) |
| Inward | Inward trend chart | Total inward, Total sales, Inward ÷ sales (Auto/Daily/Weekly/Monthly) | inward trend | `daily[]` | Bucket sums; ratio = total ÷ sales per bucket (IWP:814; IWU:26-29) | yes: EM:123 | no |
| Inward | Source mix | Domestic/Import/Inhouse/Unmapped: units, share %, GRNs, avg units/GRN | source split, import vs domestic | `sourceMix[]` | share = units ÷ total. avgGrnSize = units ÷ GRNs (IWC:480-485) | yes: EM:118 | 80 |
| Inward | Vendor performance (phone: Top vendors) | Vendor, Source, GRNs, Units, SKUs, Last GRN | vendor-wise inward | `vendors[]` | per vendor; source = most frequent type (IWC:488-504). `rejectionPct` is computed but not shown | yes: EM:120 | 84 |
| Inward | SKU detail (By SKU) | SKU, Sub-category, Inward units, Current stock, Avg sale /day, DOI, Last inward | — | `skus[]` + static inv-data-7d | Stock = Regular Σ. avgSale / DOI = Inventory Health 7-day SKU values (IWU:62-78) | yes: EM:121,125 | 104, 86 |
| Inward | SKU detail (Sub-cat view) | SKUs, Inward units, Current stock, Avg sale, DOI | — | browser | **DOI = floor(Σ stock ÷ Σ avgSale), no ceil, no allocation** (IWP:791-806) | **no** | 100, 102 |
| Inward | Product master | Current stock, Avg sale, DOI, Last inward, Last inward qty, Last inward vendor(s), Inward qty (range) | last inward | `masterSkus[]` | full-history last GRN date/qty/vendors (IWC:542-567) | yes: EM:121 | no |
| Inward | Vendor master | Last GRN, Units (range), Lifetime GRNs, Lifetime units, SKUs supplied, Products supplied | vendor history | `vendorMaster[]` | since 2025-04-01, Internal excluded (IWC:633-675) | yes: EM:120 | no |
| Inward | Drill-down | last 10 GRN days: Date, Units, GRNs, vendors; SKUs supplied | GRN history | `mode:sku/vendor/subcat` | IWC:604-627,681-693 | yes: EM:108,124 | 84 |
| Inward | Note | "Finished goods only · X units … not shown" | packaging excluded | `meta.excludedPkgUnits` / `dataQuality.unmappedSku.units` | admin sees the DQ figure, others the PKG-only figure (IWP:851) | yes: EM:110 | 85 |
| Inward | Data quality (admin) | SKUs not in master / vendors unmapped / zero qty | — | `dataQuality` | IWC:569-582 | EM:108 (not available to NavAI) | no |

#### E. Labels that mean different formulas in different places

- **Avg sale / Avg daily sale / DRR**
  1. Inventory Health SKU: B2C, 7/15/30 d, ceil, company-wide (GIC:326).
  2. Location / Warehouse card: region-attributed, only SKUs stocked there (GIC:416).
  3. Live fallback: sum of nearest-WH regions over the literal range (INV:363).
  4. OOS: longest in-stock run, or 180-day average (OOSA:30-31).
  5. S&A "Avg /day": all sales types ÷ days with sales in the browser vs calendar days on the server (SAP:497 vs SA:688).
  6. Planning avg: chatbot-only, best 7–30 d window in 90 d (PP:68).
  7. KC:795 and PM 29a quote an "Inventory Health avg (last 30 days)" that the page does not show by default (default is 7).
- **DOI**
  1. floor(invt ÷ ceil(max(avg, alloc))): SKU, location, company, detail footer.
  2. Location-expand rows: floor(regInvt ÷ ceil(avg)) (IHP:194-195).
  3. Location filter: floor(invt ÷ avg), 0 not null (IP:685).
  4. Slow/Dead sub-cat: floor(Σ ÷ Σ), = units when no sale (GIC:435).
  5. Stock explorer group: floor(Σ ÷ ceil(Σ)) (IMD:8).
  6. Cost Product: floor(units ÷ avg) (CG:40).
  7. Inward sub-cat: floor(Σ stock ÷ Σ avg) (IWP:804).
- **Allocation %**
  1. Warehouse card: orderAllocation ÷ total (all-channel) avg sale (GIC:421).
  2. SKU allocationPct: ÷ B2C avg sale (GIC:342; not shown).
  3. S&A facilityAllocation.allocationPct: ÷ region demand on the server (SA:530) vs ÷ nearest-WH demand in the browser (SAP:457); not shown.
- **Fill rate:** three variants (browser default / live API / static file); see the S&A KPI row.
- **Dead stock**
  1. SKU isDead / "Dead / No Sale": no sale in 90 d.
  2. Dead Stock Sub-categories card: DOI > 200 or unsold > 200 units.
  3. S&A deadStock: no sale in the selected range, top 10, not rendered.
- **Out of stock**
  1. Health status: 0 units in Live + Regular now, and includes ~2,059 item-master SKUs never stocked (static statusBreakdown).
  2. OOS loss: 0 across all Live facilities on the latest daily snapshot, with B2C sale in 180 d and not never-in-stock.
- **No COGS:** the phone tile counts 'Missing' only; PM #46 says sub-cat average + missing.
- **Momentum:** the tile is first vs last day of the range. The `momentum` object (last vs Nth-last day, SKU risers) is what EM:86 describes, and it is not on screen.
- **ASP**
  1. S&A: Uniware rev ÷ units, all channels.
  2. OOS: 180-day fact_all_platform Inc GST, not cancelled; "Avg ASP" = simple mean.
  3. Sales page ASP (PM #6).
