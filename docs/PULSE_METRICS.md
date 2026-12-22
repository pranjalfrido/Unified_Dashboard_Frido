# Pulse metrics rulebook

Built from `docs/PULSE_METRICS.xlsx` and the code check in `docs/PULSE_METRICS_CHECK.md`. Decisions of 2026-10-29: every ⚠️ row follows the dashboard code (each such change is marked **Changed to match code**); #33 / #34 are built in Step 5; #37 ACoS/TACoS answers "not tracked on the dashboard yet"; Pulse uses IST; the mature window is today−43 to today−14.
Defaults (from the playbook): dates = this month to date (IST); channel = all; D2C = Shopify MyFrido + Mobility.
Format per entry: **Name** (also called) · *Answer from* · Definition · Channels / dates / exclusions · Answer shows.

## Glossary — every abbreviation and synonym on the dashboard pages (added 15 Dec 2026)

Match the user's word here first (case and punctuation ignored: "fasr%", "FASR", "first attempt success" are the same). Each term is a dashboard metric: **never say one "cannot be computed"** — use the path given; if that path fails, say which one failed and use the next (endpoint → static file → locked SQL in CLAUDE.md). Formulas are the page's own (file in brackets). "÷ total" = ÷ total forward shipments created in the range.

### Logistics → Performance (`logistics` endpoint / `logistics-data-forward` file = MTD only / locked SQL "EXACT SQL for Logistics Performance")
| Term (also typed as) | Full name | Definition / formula | Field |
|---|---|---|---|
| FASR, FASR %, first attempt success, 1st attempt delivery rate | First Attempt Success Rate | delivered on the 1st out-for-delivery (OFD) attempt ÷ shipments with ≥ 1 OFD attempt. Tile "FASR % (of att.)"; its small line is ÷ total. The "1st Attempt Delivery" card is ÷ delivered (different base). | `delivered_1attempt` ÷ `total_ofd_attempts` |
| RASR, RASR %, re-attempt success | Re-Attempt Success Rate | delivered after more than one OFD attempt ÷ shipments with ≥ 1 attempt | `delivered_multi` ÷ `total_ofd_attempts` |
| Multi-Att Del, multi-attempt delivered | Multi-attempt deliveries | count delivered on attempt 2+; % ÷ total | `delivered_multi` |
| Total Attempted, OFD, attempted shipments | Shipments with an OFD attempt | count with `out_for_delivery_attempts` ≥ 1; % ÷ total | `total_ofd_attempts` |
| Z-RTO, ZRTO, zero-attempt RTO | Zero-attempt RTO | RTO shipments with no OFD attempt. Tile = count, % ÷ total; "Zero Attempt RTO" card % ÷ RTO shipments | `z_rto` |
| RTO, RTO % | Return to Origin (shipment-based) | RTO shipments (8 `RTO-*` statuses, or NoStatusExist with "rto" in the remark) ÷ total. Only answer for "RTO %" — the Sales tiles' RTO is revenue-based and only shown as "RTO (in returns, as on Sales)" | `rto` ÷ `total_shipments` |
| Delivery %, Del %, delivery rate | Delivery rate | delivered ÷ total | `delivered` ÷ `total_shipments` |
| Canc %, cancel % (logistics) | Shipment cancellation % | Clickpost-cancelled ÷ total (shipment-based, not the Sales revenue cancel %) | `cancelled` ÷ `total_shipments` |
| NDR, NDR %, NDR resolved %, non-delivery report | Non-Delivery Report | NDR = shipment whose **first delivery attempt failed** = shipments with ≥ 1 attempt − delivered on the 1st attempt (`total_ofd_attempts` − `delivered_1attempt`). **NDR % = NDR ÷ shipments with ≥ 1 delivery attempt** (`total_ofd_attempts`); Nov 2026: 45,717 ÷ 2,05,807 = 22.2 %, 1–14 Dec: 18,953 ÷ 93,794 = 20.2 %. **NDR resolved %** = NDR shipments later delivered (`delivered_multi`) ÷ NDR. One definition on every page (Logistics and Overview, dashboard branch fix/ndr-definition); quote PAGE METRICS `ndr_pct` / `ndr_resolved_pct`, never another NDR count. "NDRs today" cannot be answered (created-date based) | `kpis.total_ofd_attempts`, `kpis.delivered_1attempt`, `kpis.delivered_multi` |
| EDD breach, EDD miss, SLA breach %, late delivery % | Expected-delivery-date breach | delivered after courier EDD ÷ delivered with an EDD. The "SLA Breach" card = same count ÷ total | `sla_breach` ÷ (`on_time` + `sla_breach`) |
| On-time delivery | On-time % | delivered on/before EDD ÷ delivered | `on_time` ÷ `delivered` |
| EDD breached (open) | Open shipments past EDD | not delivered / RTO-delivered, picked up, today > EDD (count) | `edd_breached` |
| Critical stuck, stuck shipments | Critical Stuck | in transit, EDD more than 5 days ago, no delivery date | `critical_stuck` |
| RTO undelivered 10d+ | RTO pending > 10 days | RTO marked > 10 days ago, not RTO-delivered | `rto_10plus` |
| Pickup pending, pending shipments | Pickup Pending (+ Intransit = pending) | status groups in the locked SQL | `pickup_pending`, `in_transit` |
| TAT, delivery TAT | Turnaround time | default = Avg In-Transit (S2D); say which of the 5 TATs you give | — |
| Avg Processing, processing time | Order → AWB | order date → shipment (AWB) created, 0–10 d kept | `avg_processing` |
| Avg Pickup TAT, pickup time | AWB → pickup | AWB created → courier pickup, 0–10 d | `avg_pickup` |
| S2D, Avg In-Transit, ship to delivery, transit time | Ship-to-Delivery | pickup → delivery, 0–20 d | `avg_intransit` |
| O2D, Avg Fulfilment, order to delivery, fulfilment TAT | Order-to-Delivery | order date → delivery, 0–20 d | `avg_fulfilment` |
| Avg RTO TAT, RTO TAT | RTO turnaround | RTO marked → RTO delivered back, 0–20 d | `avg_rto_tat` |
| S2A, scan to attempt | Ship-to-first-Attempt | pickup → 1st OFD attempt | `avg_s2a` |
| TAT buckets, 0–1 d / 2–3 d / 4–5 d / 5+ d | TAT bucket analysis | In-transit buckets (48 h steps) ÷ delivered, by courier; Pickup (0–12 h, 12–24 h, 24–48 h, 48 h+), Processing and Fulfilment (days) ÷ sum of their 4 buckets, by facility | `tatByCourier`, `tatByFacility` |
| SDD / NDD | Same / next-day delivery couriers | Delhivery NDD (AWB starts 5448), Skye Air, Urbane Bolt, ElasticRun | `sddNdd` filter |
| RVP | Reverse pickup | customer-return shipments (`shipment_type` Reverse); only when asked | `rvp_*` |
| GMV (logistics) | Shipment invoice value | Σ invoice value of shipments | `total_value` |

### Logistics → Cost and CN (`logistics-cost-data` file, `cn_received` tool)
| Term | Full name | Definition | Field |
|---|---|---|---|
| B2C freight, courier cost | Courier invoice cost | ex-GST invoice ledger by billing month | `cube` sum `cost` |
| CPS, cost per shipment | Cost per shipment | cost ÷ shipments (n) | `cost` ÷ `n` |
| Cost per kg | | cost ÷ billed weight | `cost` ÷ `wt` |
| Logistics cost % of GMV | | B2C cost ÷ declared shipment value (not Sales revenue) | `cost` ÷ `value` |
| FTL / PTL | Full / part truck load (B2B) | trips and cost by month | `b2bMonths` |
| 3PL | Third-party warehousing | cost by partner / site | `tplWhMonths` |
| CN, credit note received | Courier credit notes | received ₹, % of invoice | `cn_received` tool |

### Sales / Overview (`bq` endpoint, files `pnl-data` = MTD, `pnl-data-lastmonth` = last month)
| Term | Full name | Definition | Field |
|---|---|---|---|
| Gross, GMV, sales, topline | Gross revenue inc GST | Σ SellingPrice_Inc_GST, all statuses, excl `_EX`, offline Credit Notes, Amazon RTV | `totalRev`, `chMap.<Ch>.rev` |
| Net, NR, net sales, realised revenue | Net revenue ex GST | gross − (provisional) returns, ex GST, per-channel components (D2C: RTO+CIR+Cancel; Amazon SC / Flipkart / Myntra / EBO: RTO+Return+CIR+Cancel; CRED / Firstcry: Return+Cancel; Amazon VC: Return; Blinkit / Zepto / Instamart: none, so net = gross ex GST; Offline: minus credit notes) | `netRevenueCalc`, `chMap.<Ch>.netRev` |
| AOV, basket size | Average order value | **the ONE headline AOV (20 Dec 2026):** (D2C gross + Amazon Seller Central gross) ÷ (D2C orders + SC orders), Inc GST; D2C = Shopify excl. International (`chMap.Shopify`), SC = FBA + MFN (`amzSC.fulfillment`, ₹0 cancelled SC orders not counted; VC has no customer orders). Channel questions use that channel's own AOV | PAGE METRICS `aov_rs` (connector, lib/aov.js); never `blendedAOV` (all channels) as "AOV" |
| ASP, price per unit | Average selling price | gross ÷ units (COUP/DFA units removed; same 6-channel scope on Overall) | `scopedASP` |
| UPO, units per order | Units / order (Offline tab) | qty ÷ orders | `offline.totalsBySub` |
| DRR, run rate | Daily run rate (category / SKU table) | units ÷ calendar days in the range | `skuRows` |
| Daily Avg Net Rev | Net revenue per day (tile) | net ÷ days; on Amazon and Offline the tile actually shows GROSS ÷ days (say so) | browser |
| Returns %, return rate, RR | Returns % (provisional) | (Cancel + RTO + Return + CIR revenue) ÷ gross, latest 15 days at the SKU's rolling rate; components per channel as in Net. D2C tile = RTO+CIR+Cancel; Return Analysis (actual) uses prepaid-only cancel. Show both | see PULSE_METRICS #7 |
| CIR, CIR % | Customer-Initiated Return | CIR revenue ÷ gross (D2C, EBO) | `cirRev` |
| Cancel %, cancellation rate | Cancellation % | revenue-based, full (COD incl.) on D2C / EBO / CRED / Firstcry; live revenue on Myntra; ORDER-based on Flipkart and Amazon SC "Cancellation Rate" | per tab |
| Exchange %, exch % | Exchange % | exchange revenue ÷ gross, not part of returns (Exchange Deep Dive table is qty-based) | `exchangeRev` |
| Revenue at Risk, RAR | Revenue at risk (Overall tile) | live RTO + Return + Cancelled revenue + CIR ÷ gross | `orderStatusRevMap`, `cirRev` |
| GST (tile) | GST collected | gross − gross ex GST (D2C/EBO: on net sales) | `gstCollected` |
| Credit Notes %, CN % | Offline credit notes | \|CN revenue\| ÷ offline gross | `offline.totalsBySub` |
| MoM, YoY, vs prev, growth, WoW | Period comparison | (current − previous) ÷ previous; previous = same number of days just before | `prevRev`, `momRev`, `yoyRev` |
| SC / VC, 1P / 3P | Amazon Seller Central / Vendor Central | two Amazon accounts with different formulas — ask which if unclear | `amzSC`, `amzVC` |
| FBA / MFN | Amazon fulfilment types | SC revenue split | `amzSC.byFulfilment` |
| Repeat Customer Rate (Sales Overall tile) | D2C repeat rate | D2C customers in range with an earlier order ÷ customers | `repeatCusts` ÷ `nCusts` |
| D2C, MyFrido, Mobility, EBO, QC | Channel groups | D2C = Shopify MyFrido + Mobility; EBO = Retail stores; QC = Blinkit, Zepto, Instamart | `subChannel`, `channelGroup` |
| GST, GST collected, tax | GST tile | Overall: gross − gross ex GST (sub-label % of gross); D2C / EBO: GST on net sales; Flipkart: inc GST − ex GST; Offline: on net sales | `gstCollected`, `<ch>.netCalc.gstCompleted` |
| Delivered % (Flipkart tile) | Marketplace delivery rate | Flipkart delivered orders ÷ non-cancelled orders. Not the Logistics delivery % (that is Clickpost shipments) | `fk.status` |
| Active Products (Myntra tile) | Live SKU count | distinct SKUs with a sale in the range | `myntra.totals.skus` |
| Units/Order, UPO | Units per order | units ÷ orders. Not a tile on any live channel tab today; compute from the same fields | `totalQty` ÷ `nOrders` |

### Overview (same endpoints as the pages; its Logistics strip reads `logistics-data` / `logistics` WITHOUT a direction filter)
| Term | Full name | Definition | Field |
|---|---|---|---|
| Overview Del % / RTO % / SLA Breach % / Z-RTO % | Ops Performance strip | same counts as Logistics but forward + reverse shipments (file `logistics-data`, not `-forward`); SLA Breach here = `sla_breach` ÷ total shipments. Say it differs from the Logistics page | `logistics-data` `current.kpis` |
| Order → AWB, AWB → Pickup, Pickup → Delivery, Order → Del. | Forward TAT strip | `fwd_avg_processing`, `fwd_avg_pickup`, `fwd_avg_intransit`, `fwd_avg_fulfilment` | `kpis.fwd_*` |
| AWB → RTO Mark, RTO Mark → RTO Del, AWB → RTO Del | RTO leg TATs | `fwd_avg_awb_to_rto_mark`, `fwd_avg_rto_tat`, `fwd_avg_awb_to_rto_delivered` | `kpis.fwd_*` |
| RVP → Pickup, RVP Pickup → Del, RVP → Del | Reverse pickup TATs | `avg_rvp_created_to_pickup`, `avg_rvp_pickup_to_delivery`, `avg_rvp_tat` | `kpis.avg_rvp_*` |
| Processed ≤ 24h, Picked up ≤ 24h, Del ≤ 3d of pickup, Del ≤ 5d of order, RTO ≤ 5d / ≤ 10d of mark, RVP ≤ 2d of created, RVP del ≤ 5d of done | SLA thresholds | count within the limit ÷ its base: `fwd_processed_within_24h` ÷ `fwd_orders_with_order_date`; `fwd_picked_up_within_24h` ÷ `fwd_orders_picked_up`; `fwd_delivered_within_3d_of_pickup` and `fwd_delivered_within_5d_of_order` ÷ `fwd_orders_delivered_total`; `fwd_rto_delivered_within_5d/10d_of_mark` ÷ `fwd_rto_completed`; `rvp_done_within_2d_of_created` ÷ `rvp_created`; `rvp_delivered_within_5d_of_done` ÷ `rvp_done` | `kpis` |
| Stockout-risk SKUs | Critical + Low SKUs | count of SKUs with status Critical or Low | `inv-data-7d` `summary.criticalLowCount` |
| Total Inventory (Overview) | Stock | `summary.totalInvt` (= Regular + Live total since 10 Dec 2026) | `summary.totalInvt` |
| DOI — Top 20 SKUs | Top-seller DOI | stock-weighted DOI of the 20 highest-revenue SKUs | browser |
| New / Repeat customer revenue | D2C revenue split | repeat = revenue of customers whose first order is before the range; new = gross − repeat | `customer` `kpis.repeatRevenue`, `grossSales` |

### P&L (`pnl` tool = the page's own code; one channel at a time)
| Term | Full name | Definition | Tool line |
|---|---|---|---|
| Contribution waterfall, P&L bridge | Margin waterfall | Gross revenue → (credit notes / returns) → net revenue → gross margin → CM1 → CM2; each step as % of net | `pnl` tool rows |
| COGS, cost of goods | Cost of goods sold | per-unit `product_cogs_monthly` (else sub-category avg, else 40%/50% of ASP) × net units | `cogs` |
| COGS %, COGS ratio | COGS % of net | COGS ÷ net revenue of SKUs with a known COGS (covered net) | `cogs_pct_of_net` |
| GM, GM %, gross margin, gross profit | Gross margin | covered net − COGS; % ÷ covered net | `gross_margin`, `gross_margin_pct` |
| SnD, S&D, selling & distribution | Selling and distribution cost | logistics legs + PG 1.1% + software (D2C/EBO), settlement fees (Amazon SC), rate card (Flipkart) … | `snd`, `snd_pct` |
| CM1, CM1 %, contribution margin 1 | Contribution margin before ads | GM − SnD (rows with both known); % ÷ covered net | `cm1`, `cm1_pct` |
| CM2, CM2 %, contribution margin 2 | Contribution margin after ads | CM1 − marketing spend; % ÷ covered net | `cm2`, `cm2_pct` |
| Mktg, marketing %, A&P, spend % | Marketing spend | ad spend mapped to the channel's products; % ÷ full net. EBO = 1.5% of net (allocation) | `marketing_spend`, `marketing_pct_of_net` |
| ROAS (P&L) | P&L ROAS | gross ex GST ÷ marketing spend | `roas` |
| Returns (P&L card) | Return revenue | cancel + RTO + CIR + return revenue, % ÷ gross (Offline: credit notes) | `returns_rev`, `returns_pct_of_gross` |
| BE ROAS, breakeven ROAS | Breakeven ROAS | gross ex GST ÷ CM1 (Financial View / Ads tooltip). The Breakeven ROAS calculator works on typed numbers NavAI cannot see | — |
| Product / category ROAS, ad spend, CM1, CM2, returns %, ASP (one month / range / MTD) | P&L → channel → Financial View row (product drawer) | the product's row; a category or several products = the page's Total-row formula over those rows. Never the rolling 90-day ads file (only for "last 90 days") and never a channel / company total in a product table | `pnl {channel, product}` |
| EBITDA (store) | Store EBITDA (EBO Store-wise P&L) | CM2 − known store fixed costs (rent, utilities, employee, CAM, software); partial | not in the tool: say so |

### Ads (`bq` block `ads.*`, file `ads-data` = rolling 90 days; 6-month table `bq {adsMonthly:true,from,to}`; one period's ad spend = `bq {start,end}` block `ads.*`, not adsMonthly)
| Term | Full name | Definition | Field |
|---|---|---|---|
| Spend, ad spend, total spend | Ad spend | Overall hero = Σ platform spend + CRED marketing spend (D2C additional spend NOT included); D2C tab = Meta + Google + D2C additional spend; marketplace tab = that platform | `ads.totals.*.spend`, `cred.additionalSpend`, `ads.additionalSpend` |
| Additional spend | D2C additional marketing spend | manually entered monthly spend, pro-rated by D2C revenue | `ads.additionalSpend` |
| ROAS, total-sales ROAS, blended ROAS, MER | Total-sales ROAS (page) | channel gross ex GST ÷ spend. D2C tab = Shopify excRev ÷ (Meta + Google + additional); Platform Overview D2C row = ÷ (Meta + Google) only; Overall = all channels incl CRED ÷ all spend incl CRED | `chMap.<Ch>.excRev` ÷ spend |
| Platform ROAS, attributed ROAS | Platform-reported ROAS | ad platform's own revenue ÷ spend (not shown on the page; say it differs) | `ads.totals.*.roas` |
| CTR | Click-through rate | clicks ÷ impressions | `ads.totals` |
| CPC | Cost per click | spend ÷ clicks | `ads.totals` |
| CPM | Cost per 1,000 impressions | spend ÷ impressions × 1000 | `ads.totals` |
| CPO, cost per order | Cost per order | spend ÷ orders (D2C excludes additional spend) | browser |
| CAC | Customer acquisition cost | (Meta + Google + additional spend) ÷ new D2C customers | `customer.kpis.cac` |
| SP / SB / SD | Amazon Sponsored Products / Brands / Display | Amazon spend by ad type | `ads.byAdType` |
| Unattributed spend | Spend not linked to a product | `target_type = 'all'` or no product name | `ads.allSpendDetail.subCategoryRows` |
| Pacing, projected spend, run rate | Month pacing | spent so far ÷ days elapsed × days in month (no budget) | `ads.daily` |
| Spend share vs revenue share | Channel mix | channel spend ÷ total; channel excRev ÷ total | — |
| ACoS / TACoS | — | not tracked on the dashboard: say so | — |

### Inventory (`inv-data-7d/15d/30d` files, `sales-alloc-data`, `inward`, `oos_loss` / `inventory_cost` tools)
| Term | Full name | Definition | Field |
|---|---|---|---|
| Website Status (Live / Stock Out) | Shopify listing status | 'Live' when the SKU appears in the Shopify inventory feed, else 'Stock Out' | `skus[].websiteStatus` |
| DOI, days of cover, cover days, runway | Days of inventory | floor(stock ÷ ceil(max(avg sale, order allocation))); bands Critical ≤ 2, Low ≤ 15, Sufficient ≤ 45, Excess > 45 | `summary.doi`, `skus.*.doi` |
| Avg sale, DRR, daily sale, velocity | Inventory Health avg sale | B2C units over the file window (7 days default, 15 / 30) ending on the last complete day ÷ days, ceil per SKU | `summary.avgSaleB2C` |
| Total avg sale | All-channel avg sale | B2C + B2B + PO units ÷ days | `summary.totalAvgSale` |
| RTD | Ready to dispatch stock | packed sellable units | `rtdInvt` |
| RAW, blocked RAW | Unpacked / blocked stock | raw rows × pack qty | `rawInvt`, `rawBlockedInvt` |
| RTD level | RTD cover | RTD ÷ avg sale < 2 days → Low | `skus.*.rtdLevel` |
| Allocation % (warehouse card) | Warehouse allocation | units shipped from the warehouse ÷ all-channel avg sale × 100 (< 90 red, > 110 excess) | `locations.*.allocationPct` |
| Fill rate, WH fit % | Nearest-warehouse fill rate (Sales & Allocation) | units shipped from the state's nearest warehouse (PNQ ≡ MUM) ÷ all units | `summary.exactFillRate` (page recomputes) |
| Momentum (S&A tile) | First vs last day | (last-day units − first-day units) ÷ first-day units, within the range | `summary.momentumPct` |
| Sales type mix | B2C / B2B / PO share | share of revenue | `channelTypeSales` |
| OOS, stock-out | Out of stock | Health status: 0 units in Live + Regular now. OOS loss page: 0 across all Live facilities with B2C sale in 180 d | `stockStatus`, `oos_loss` |
| OOS loss, lost sales | Loss of sale opportunity | days out × avg daily sale (longest in-stock run) × ASP | `oos_loss` tool |
| Dead stock | Dead (SKU) / Dead Stock card | SKU: stock > 0 and no sale in 90 days (not a new launch). Card: sub-category DOI > 200 or unsold > 200 units | `isDead`, `deadStock` |
| Slow moving | Slow-moving sub-categories | stock > 50 units and DOI > 45 (or no sales) | `slowMoving` |
| Inward, GRN | Goods received | finished-goods units received (`QuantityReceived` × pack qty) | `kpis.cur.units` |
| Rejection % | GRN rejection | rejected ÷ (received + rejected) | `kpis.cur.rejectionPct` |
| Inward ÷ sales, inward/sales ratio | Coverage ratio | inward units ÷ sales units, same period | `kpis.cur.ratio` |
| Inventory value, stock value at cost | Inventory cost | units × COGS per unit (Regular facilities) | `inventory_cost` tool |
| Website status | Live on Shopify | SKU present in Shopify inventory → Live, else Stock Out | `skus.*.websiteStatus` |

### Customers / Support (`customer` endpoint, file `customer-data` = MTD and last month; `customer-support`)
| Term | Full name | Definition | Field |
|---|---|---|---|
| New / returning / repeat customers | | returning = first order before the range start | `kpis.newCustomers`, `returningCustomers` |
| Repeat rate | Repeat customer rate | returning ÷ total customers | `kpis.repeatRate` |
| LTV, LTV12 | Lifetime value (12 months) | trailing-365-day revenue per customer | `kpis.ltv12` |
| LTV:CAC | | LTV ÷ CAC (revenue based) | `kpis.ltvCac` |
| FRT | First response time | `frt_sum` ÷ `frt_n` (seconds) | `customer-support` |
| ART | Average resolution time | `res_sum` ÷ `res_n` (hours) | `customer-support` |
| TTR | Time to resolve | `hrs_sum` ÷ `resolved` | `customer-support` |
| Repeat revenue %, repeat rev share | Repeat revenue rate | repeat revenue ÷ gross sales | `kpis.repeatRevenueRate` |
| Acquisition rate | New-customer share | new ÷ total customers | `kpis.acquisitionRate` |
| Payback, CAC payback | Payback months | CAC ÷ (LTV12 ÷ 12 × 35% margin) | browser |
| M1 / M6 retention, cohort retention | Cohort retention | customers of a cohort ordering in month N ÷ cohort size, size-weighted | `cohort` |
| Inactive 90+ | Lapsed customers | last order ≥ 90 days before the end date | `inactivity` |
| Repeat Purchase Rate (Purchase tab) | Lifetime repeat rate | customers with ≥ 2 orders ever ÷ all D2C customers (different from the period repeat rate) | `purchaseBehaviorKpis` |
| RFM, Champions, At Risk, Hibernating, Revenue at Risk (RFM) | RFM segments | recency / frequency / monetary scores over the last 365 days; Revenue at Risk = About To Sleep + At Risk + Cannot Lose Them + Hibernating + Lost | `rfm` |
| Discounted order share, avg discount | Discount penetration | orders with a discount ÷ all orders | `discountDist` |
| Cross-sell lift | Category affinity | (pair rate) ÷ (category base rate) | `crossSellTotals` |
| Gross Sales / Net Rev (Customers page) | D2C revenue (Customers) | Shopify gross (excl `_EX`); net = 14-day rolling method, differs from the Sales page net | `kpis.grossSales`, `kpis.netRevenue` |
| ROAS (Customers page) | Blended ROAS | gross ex GST ÷ (Meta + Google + additional spend) | `kpis.roas` |
| Interactions, tickets, contacts | Support interactions | parent + unlinked tickets | `customer-support` `tickets.interactions` |
| ITO / ITU | Interactions per order / per unit | interactions ÷ D2C orders / units | browser |
| MCR / FCR | Multiple / first contact resolution | MCR = child tasks ÷ interactions; FCR = 1 − MCR | browser |
| Agent FRT | Agent first response time | first human reply (automated replies excluded) | `afrt_sum` ÷ `afrt_n` |
| AHT / ACW | Average handle time / after-call work (calls) | `aht_sum` ÷ answered, `acw_sum` ÷ answered | `calls` |
| Answer rate | Calls answered | answered ÷ total calls (unique: unique answered ÷ unique calls) | `calls` |
| Escalation rate | | escalations ÷ interactions | `tickets` |
| SLA attainment (support) | Reply within SLA | Chat < 20 s / 40 s, Email and Social < 10 min / 15 min, ÷ tickets with an agent reply | `sla_*` |

### P&L → Product Cost Analysis (no NavAI read path today: explain the term, then say the numbers are only on the page)
| Term | Full name | Definition |
|---|---|---|
| COGS / unit (Product Cost) | Built-up COGS | (goods rate + packaging) × (1 + direct-expense band %) + duty + freight + CHA; a preview, the P&L still uses `product_cogs_monthly` |
| COGS % of price | COGS ÷ ASP | COGS / unit ÷ ex-GST ASP (30-day, else 60-day), sales-weighted |
| Landed ÷ goods, landed multiplier | Import landed factor | (goods + duty + freight + CHA) ÷ goods |
| Duty % | Import duty share | (customs duty + SWS + CAIDC + cess) ÷ goods |
| Freight + CHA % | Freight and clearing share | (freight + CHA) ÷ goods |
| CHA | Customs House Agent charges | clearing charges on import shipments |
| Direct expense band | Overhead % on goods | 8 / 8 / 8 / 7 / 6 / 3 / 1.5% by price band |
| Packaging / unit, packaging % of goods | Packaging cost | BOM packaging cost per unit sold (60-day units) ÷ goods rate |
| Value mapped | Mapping % | domestic purchase value mapped to SKUs ÷ all domestic value |

## Sales — answer from the Sales page (`api/bq.js`, `api/_bq.js`)

1. **Gross revenue** (sales, revenue, GMV, topline) · *Sales → channel → Overall* · SUM(SellingPrice_Inc_GST), all order statuses · All channels by default; Shopify International is added from its own table, as the page does · Selected range (OrderDate, IST) · Excl `_EX` orders, offline Credit Notes, Amazon RTV · ₹ Cr/L + vs previous period %.
2. **Net revenue** (net sales, realised revenue) · *Sales → Net Rev tile* · **Changed to match code:** the page uses each day's real statuses for days older than 15 days and the SKU's rolling 30-day rate for the last 15 days; it deducts the **full** cancellation (COD included), and the result is ex-GST. Per-channel rules apply, from `api/_returnComponents.js` (checked 15 Dec 2026): Shopify: RTO+CIR+Cancel; Amazon SC/Flipkart/Myntra/Retail (EBO): RTO+Return+CIR+Cancel; CRED/Firstcry: Return+Cancel; Amazon VC: Return only; Blinkit/Zepto/Instamart: none (net = gross ex GST); Offline: minus credit notes · **uses the provisional return rate for the latest 15 days (say so)** · ₹ + vs previous %.
3. **Orders** (order count) · COUNT(DISTINCT OrderId) · Flipkart/Myntra include the page's estimates for missing recent days (say so) · count + vs prev %.
4. **Units** (quantity, qty sold) · SUM(ItemQty), same note as Orders · count + vs prev %.
5. **AOV** (average order value) · *Overview + Sales → AOV tile* · **Decided 20 Dec 2026 (Suraj): one headline AOV** = (D2C gross + Amazon Seller Central gross) ÷ (D2C orders + Amazon SC orders), Inc GST. D2C = Shopify excl. International; Amazon = Seller Central FBA + MFN orders (₹0 cancelled SC orders are not orders; Vendor Central has no customer orders). Myntra, Flipkart, Firstcry, CRED, quick commerce, offline and VC are out. Quote PAGE METRICS `aov_rs`, never the all-channel `blendedAOV`, and give one AOV only. Channel tabs keep their own channel AOV ("Amazon AOV" = SC gross ÷ FBA + MFN orders). Nov 2026 = ₹1,694 · ₹ + vs prev %.
6. **ASP** (average selling price) · *Sales → ASP tile* · **Changed to match code:** gross Inc GST ÷ units with COUP/DFA SKUs removed from the unit count only (revenue still includes them), same six-channel scope as AOV · ₹.
7. **Returns %** (return rate) · *Sales → Returns tile (provisional) and Return Analysis (actual)* · **Two definitions, show both when they differ.** Provisional (Sales / P&L / Overview): actual statuses for days older than 15 days, each SKU's rolling 30-day rate for the latest 15 days; total = RTO + CIR + Return-status + full Cancellations (COD included); Exchange separate. Actual (Return Analysis, D2C): actual statuses only, prepaid-only cancellations. Format: always show both, labelled by page — `**Returns (as on Sales): X%** · Return Analysis: Y%` (for periods that include the latest 15 days the Sales one is called "provisional"), one line explaining the difference, then Cancellation / RTO (in returns) / CIR / Exchange / Total in ₹ and %. **The period is always the period asked** ("last month" = previous calendar month, e.g. 1–30 Sep 2026; "this month"; a date range) — never the mature window. The mature window (today−43 to today−14) is used only for each SKU's rolling rate (latest 15 days of the period) and for SKU-level return % ranking. Test: "Want to know the d2c last month return%" → D2C, 1–30 Sep 2026, provisional = actual (older than 15 days), full cancellations, ₹ formatted by code.
8. **CIR %** (customer initiated return) · CIR revenue ÷ gross Inc GST · Only D2C and Retail carry a CIR status · %.
9. **Cancellation %** (cancel rate) · *Overview and Return Analysis tiles* · Cancelled revenue ÷ gross Inc GST (revenue, not order count; full amount, COD included; the Sales category table shows D2C prepaid-only) · %. **Exceptions on the channel tabs:** Flipkart "Cancellation %" and Amazon SC "Cancellation Rate" are ORDER-based (cancelled orders ÷ orders); Myntra is live (not provisional) revenue. Logistics "Canc %" is shipment-based. Say which one you give.
10. **Revenue by channel** · `byChannel` · Gross grouped by Channel/SubChannel; D2C = Channel 'Shopify', EBO = Channel 'Retail' · table.
11. **Revenue by category** · `catMap`/`shCategory` · Gross grouped by category; any category containing "spare" → Others · top N table with share %.
12. **Top SKUs** (best sellers) · **Changed to match code:** the Sales page has per-channel SKU lists, no single all-channel top-N tile. Answer from the SKU grouping of the asked channel (or all channels, labelled) · top N table: SKU · Sub-category · Category · ₹.
13. **DRR** (daily run rate) · **Changed to match code:** units ÷ calendar days in the range (a column in the category/SKU table). Revenue per day is the **Daily Avg Net Rev** tile (net ÷ days); on the Amazon and Offline tabs that tile actually shows GROSS ÷ days (say so).
14. **Growth vs previous period** (growth, MoM, WoW) · Same-length previous period immediately before the range · % change.

## Logistics — answer from Logistics → Performance (`api/logistics.js`, Clickpost)

15. **RTO %** (return to origin) · *Logistics → Performance only* (decision: never the revenue version) · RTO shipments ÷ forward shipments created in the range; RTO = the 8 `RTO-*` statuses or `NoStatusExist` with "rto" in the remark; one row per AWB · All channels in Clickpost (not D2C only), forward only · Sep 2026 = 8.2% (18,695 / 228,645) · % + RTO shipments / total.
16. **Delivery rate** · Delivered ÷ total forward shipments (includes cancelled / in transit in the denominator) · %.
17. **TAT** (delivery time) · **Confirm pending:** the page shows several TATs. Default "delivery TAT" = Avg In-Transit (pickup → delivery, 0–20 days) by courier; "fulfilment TAT" = order → delivery. State which one.
18. **Stuck shipments** · **Changed to match code:** the page's "Critical Stuck" = in transit, EDD more than 5 days ago, no delivery date, within the selected created-date range. (The old 3-day no-update rule is not on the page.)
19. **Pending shipments** · Pickup Pending (PickupFailed, OutForPickup, PickupPending, OrderPlaced) + Intransit statuses, shipments created in the range.
20. **NDR** · Shipment whose first delivery attempt failed (≥ 1 attempt, not delivered on the 1st). NDR % = NDR ÷ shipments with ≥ 1 attempt; NDR resolved % = later delivered ÷ NDR. Same on every page. Counted over the created-date range, so "NDRs today" cannot be answered.
21. **Courier comparison** (best courier) · per-courier table: total, delivered %, RTO %, avg TAT, EDD breach %. EDD breach % = delivered after EDD ÷ delivered with an EDD. Ask back: by volume, delivery rate, RTO or cost?
22. **Logistics cost** · **Changed to match code:** *Logistics → Cost* uses the courier **invoice ledger** (not Clickpost cost columns), ex-GST, by billing month. Say if the latest month isn't loaded.
23. **Cost per shipment** · Cost ÷ invoice rows per courier (Forward, RTO and Reverse legs unless filtered).
24. **Logistics cost % of revenue** · B2C cost ÷ declared invoice shipment value (not Sales revenue); say so.

## Inventory — Regular + Live facilities only

25. **Total inventory** (stock, sellable inventory) · *Inventory Health (Regular view)* · Live facilities, excl COUP/DFA/Uncategorized, Regular type only · "as of <time>" · units.
26. **Inventory by warehouse** · same data; the page groups by Location (PNQ, GGN, BLR, MUM, KOL, HYD, CHN) with the Facility underneath.
27. **SKU stock** · same, by SKU and warehouse; alias SKUs roll up to the master SKU.
28. **DOI** (days of inventory) · (read `api/_inventory_shared.js` to follow the page exactly) · **Changed to match code:** DOI = floor(stock ÷ ceil(max(avg sale, order allocation))), avg sale rounded up per Location (and per SKU in the files); null when stock > 0 and no demand. Bands: Critical ≤ 2, Low ≤ 15, Sufficient ≤ 45, Excess > 45.
29. **Avg daily sale (Inventory Health)** · **Changed to match code (23 Nov 2026):** follows the page toggle: 7 days by default (15 / 30 available); window ends on the **last complete day** (latest sales date − 1, never the partial current day); units = every B2C-order channel Frido fulfils (Shopify, CRED, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart … — not Shopify only); a SKU's company-wide figure counts **all** its B2C orders whichever warehouse shipped them (the per-Location rows still count that location's own sales). Rounded up per SKU in the pre-computed files until the rounding fix is merged. Can differ slightly from the Sales tab DRR (D2C-only).
30. **Dead / slow stock** · SKU status "Dead" = stock > 0, no sale in 90 days, not a new launch. The page's Dead Stock card (sub-category DOI > 200) is different; say which one.
31. **OOS SKUs** · *Inventory → Out-of-stock loss* · **Changed to match code:** stock ≤ 0 on the latest snapshot across all Live facilities, B2C units in 180 days > 0.
32. **OOS loss** · answered by the **`oos_loss` tool**, which runs the Out-of-stock loss page's own SQL and maths: days out × avg daily sale (longest in-stock run) × ASP; run < 14 days → 180-day average (flagged) · ₹ + top SKUs. Page details: days-out clock can start from the D2C sales stop; ASP falls back to Unicommerce B2C.

## Planning (new tools, Step 5)

29a. **Avg sale of <SKU> (no context)** · one line with both: `Planning avg: X/day (best window <dates>, N days)` then `Inventory Health avg (last 7 days, the page default): Y/day` (from `inv-data-7d`).

33. **Replenishment priority** · see playbook section 6 (planning avg = best window searched in the LAST 90 DAYS only: every window 7–30 days, spike days removed, highest average, longest window within 10% of the best; if it is more than 2× the recent run rate show two quantities; show window dates, length, units, avg/day, 6-month trend; < 7 selling days → 180-day units ÷ in-stock days, flagged).
34. **Plan qty for X days** · see playbook section 6, same planning avg.

## Ads, P&L, Customers

35. **Ad spend** · *Ads → Overall* · **Changed to match code (15 Dec 2026):** the Overall headline = Σ platform spend (`ads.totals.*.spend`) + CRED marketing spend; it does NOT include D2C additional spend. The D2C tab headline = Meta + Google + D2C additional spend. The 6-month table has neither CRED nor additional spend.
36. **ROAS** · **Changed to match code (15 Dec 2026):** total-sales ROAS = channel **gross revenue ex GST** (`chMap.<Ch>.excRev`) ÷ ad spend (not platform-attributed). D2C tab: ÷ (Meta + Google + additional spend); Ads Platform Overview D2C row: ÷ (Meta + Google) only; P&L ROAS: gross ex GST ÷ mapped marketing spend; Customers page ROAS: D2C gross ex GST ÷ (Meta + Google + additional). Platform-reported ROAS (`ads.totals.*.roas`) is different. Name the page.
36a. **Ad spend by product / category** · *Ads → By Category / By Product* · product campaigns go to their product; a campaign listing several products (e.g. Car Combo Pro, footwear Men's + Women's) is split per product (Amazon SP/SD by ASIN, otherwise by that day's sales share on the same channel); category campaigns are split across that category's products by each product's sales that day on the same channel (last 7 days if none that day, then last 30). The two tables always add up to each other; 'all products' spend stays in the one Unattributed row. P&L marketing spend per product uses the same split and also spreads the 'all products' spend by revenue share, so it is higher than the Ads product row; spend on a product with no sales on that channel in the range shows under P&L 'Others'.
37. **ACoS / TACoS** · answer: "ACoS / TACoS are not tracked on the dashboard yet."
38. **CM1 / CM1 %** · *P&L → channel* · CM1 = net revenue − COGS − SnD, before marketing; CM1 % over covered net revenue ex GST. Overall P&L: "not available yet".
39. **COGS** · **Changed to match code:** P&L COGS = per-unit blended rate × net units from `product_cogs_monthly`; months not uploaded are carried forward from the last uploaded month (say it is an estimate). If a month has no data at all: "COGS for <month> isn't loaded yet; latest is <month>."
40. **Marketing %** · spend ÷ net revenue ex GST; channels with no spend source show "Not available".
41. **CAC** · (Meta + Google + D2C additional spend) ÷ new Shopify customers in the range. No fixed ₹700 in the code.
42. **New vs repeat** · returning = first order before the range start, among customers ordering in the range.
43. **LTV / LTV:CAC** · LTV = trailing-365-day revenue per customer (revenue, not margin); a 35%-margin variant exists.
44. **Support tickets** · open tickets created in the last 45 days, age buckets 1, 2, 3, 4–5, 6–8, 9–10, 11–15, 15+; "older than 9 days" = ≥ 9 days.

## Inventory cost (released 26 Nov 2026)

45. **Inventory value (at cost)** · *Inventory Health → Inventory cost detail* · Σ over SKUs with stock of units x COGS per unit; Regular facilities; COGS = the SKU's latest month in `product_cogs_monthly`, else its sub-category's average COGS, else not valued. Units in lakh format on the page (10.22 L). Use the `inventory_cost` tool.
46. **SKUs without COGS** · same card · laptop "No COGS" sheet: SKUs with stock and no COGS of their own = valued at the sub-category average + not valued. **The phone "No COGS" tile counts only the not-valued (Missing) ones.** Counts use SKUs with stock > 0 only.
47. **COGS rates month** · the card's label "COGS rates: Sep 2026, carried forward" = the month the rates were uploaded for while the current month reuses it.
48. **Product (Inventory cost)** · all SKUs with the same sub-category name; DOI = floor(units / avg sale); status Critical <= 2, Low <= 15, Sufficient <= 45, else Excess.
