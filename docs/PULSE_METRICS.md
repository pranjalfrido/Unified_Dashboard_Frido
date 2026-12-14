# Pulse metrics rulebook

Built from `docs/PULSE_METRICS.xlsx` and the code check in `docs/PULSE_METRICS_CHECK.md`. Decisions of 2026-10-29: every ⚠️ row follows the dashboard code (each such change is marked **Changed to match code**); #33 / #34 are built in Step 5; #37 ACoS/TACoS answers "not tracked on the dashboard yet"; Pulse uses IST; the mature window is today−43 to today−14.
Defaults (from the playbook): dates = this month to date (IST); channel = all; D2C = Shopify MyFrido + Mobility.
Format per entry: **Name** (also called) · *Answer from* · Definition · Channels / dates / exclusions · Answer shows.

## Sales — answer from the Sales page (`api/bq.js`, `api/_bq.js`)

1. **Gross revenue** (sales, revenue, GMV, topline) · *Sales → channel → Overall* · SUM(SellingPrice_Inc_GST), all order statuses · All channels by default; Shopify International is added from its own table, as the page does · Selected range (OrderDate, IST) · Excl `_EX` orders, offline Credit Notes, Amazon RTV · ₹ Cr/L + vs previous period %.
2. **Net revenue** (net sales, realised revenue) · *Sales → Net Rev tile* · **Changed to match code:** the page uses each day's real statuses for days older than 15 days and the SKU's rolling 30-day rate for the last 15 days; it deducts the **full** cancellation (COD included), and the result is ex-GST. Per-channel rules apply (Shopify: RTO+CIR+Cancel; Amazon/Flipkart/Myntra/Retail: +Return; CRED/Firstcry: Return only; Blinkit/Zepto/Instamart: no rates) · **uses the provisional return rate for the latest 15 days (say so)** · ₹ + vs previous %.
3. **Orders** (order count) · COUNT(DISTINCT OrderId), **except Amazon Vendor Central and quick commerce (Blinkit, Zepto, Instamart): those report units sold, not orders (their OrderId is a number made up per line, AVC/BLI/ZEP######), so the order count there = units sold (SUM(ItemQty)). Changed 14 Dec 2026 (Sales desktop revamp); Amazon orders = Seller Central orders (FBA + MFN) + Vendor Central units. Say so when asked about Amazon or quick-commerce orders.** · Flipkart/Myntra include the page's estimates for missing recent days (say so) · count + vs prev %.
4. **Units** (quantity, qty sold) · SUM(ItemQty), same note as Orders · count + vs prev %.
5. **AOV** (average order value) · *Sales → Overall → AOV tile (same number as Overview)* · **Changed 12 Dec 2026 (Sales desktop revamp):** the Sales Overall headline shows **AOV · all channels** = gross Inc GST ÷ orders over every channel, with units counted as orders for Vendor Central and quick commerce (item 3); the 1–11 Dec 2026 figure moved from ₹1,961 to the new value on 14 Dec 2026 and a sub-line "6 channels: ₹1,574" = the older scope (Shopify not Intl, Amazon Seller Central, Myntra, Flipkart, Firstcry, CRED only; Vendor Central, quick commerce and offline out). Always name the scope ("AOV · all channels"); give the 6-channel value only when asked or as the sub-line. A single channel's tab keeps its own AOV · ₹ + vs prev %.
6. **ASP** (average selling price) · *Sales → Overall → ASP tile (same number as Overview)* · **Changed 12 Dec 2026:** headline = **ASP · all channels** = total gross Inc GST ÷ (`aspQty` || units), COUP/DFA SKUs out of the unit count only (1–11 Dec 2026: ₹1,374); sub-line "6 channels: ₹1,216" = the older six-channel scope (same channels as AOV). Name the scope · ₹ + vs prev %.
7. **Expected return %** and **Return % booked so far** (return rate; renamed 13 Dec 2026, no calculation change) · *Sales → Expected return % tile (also the Overview tile) and Return Analysis → Return % booked so far* · **Two definitions, show both when they differ.** **Expected return %** (Sales / P&L / Overview): actual statuses for days older than 15 days, each SKU's rolling 30-day rate for the latest 15 days; total = RTO + CIR + Return-status + full Cancellations (COD included); Exchange separate. **Return % booked so far** (Return Analysis, D2C; the page also shows "Expected: X%" under it for the same range and scope): only returns already recorded (rises for ~2 weeks after the range ends), prepaid-only cancellations. Format: always show both, labelled by page — `**Expected return %: X%** · Return % booked so far: Y%` (for periods that include the latest 15 days these differ because of the rolling-rate estimate), one line explaining the difference, then Cancellation / RTO (in returns) / CIR / Exchange / Total in ₹ and %. **The period is always the period asked** ("last month" = previous calendar month, e.g. 1–30 Sep 2026; "this month"; a date range) — never the mature window. The mature window (today−43 to today−14) is used only for each SKU's rolling rate (latest 15 days of the period) and for SKU-level return % ranking. Test: "Want to know the d2c last month return%" → D2C, 1–30 Sep 2026, provisional = actual (older than 15 days), full cancellations, ₹ formatted by code.
8. **CIR %** (customer initiated return) · CIR revenue ÷ gross Inc GST · Only D2C and Retail carry a CIR status · %.
9. **Cancellation %** (cancel rate) · *Overview and Return Analysis tiles* · Cancelled revenue ÷ gross Inc GST (revenue, not order count; full amount, COD included; the Sales category table shows D2C prepaid-only) · %.
10. **Revenue by channel** · `byChannel` · Gross grouped by Channel/SubChannel; D2C = Channel 'Shopify', EBO = Channel 'Retail' · table.
11. **Revenue by category** · `catMap`/`shCategory` · Gross grouped by category; any category containing "spare" → Others · top N table with share %.
12. **Top SKUs** (best sellers) · **Changed to match code:** the Sales page has per-channel SKU lists, no single all-channel top-N tile. Answer from the SKU grouping of the asked channel (or all channels, labelled) · top N table: SKU · Sub-category · Category · ₹.
13. **DRR** (daily run rate) · **Changed to match code:** units ÷ calendar days in the range (only a column in the category/SKU table). No revenue DRR on the page; a revenue run rate is a custom calculation.
14. **Growth vs previous period** (growth, MoM, WoW) · Same-length previous period immediately before the range · % change.


### Sales Overall page (desktop revamp, 12 Dec 2026) — extra numbers the page now shows

Date wording on the page and in answers: "1 – 11 Dec 2026", comparison "vs 20 – 30 Nov" (the same-length range immediately before).

14a. **Month pace / run-rate** (December pace, projected month) · *Sales → Overall → pace box* · Only when the range runs from the 1st of the current month to yesterday or earlier. Run-rate = gross so far ÷ complete days (today excluded) ; projected = run-rate × days in the month; compared with the previous month's total and with the previous month at the same day. 1–11 Dec 2026: ₹64.85 Cr projected. Custom calculation from `bq` `totalRev` + `dailyArr`; say "projected at the current daily rate".
14b. **Top movers** (growing / falling) · *Sales → Overall → Top movers* · Products (sub-category) / Categories / SKUs ranked by the **₹ change** in gross vs the previous period (not by %); SKUs from `skuRows` this period vs the previous call's `skuRows`; products from `subCatMap` vs `subCatPrevMap`; categories `catMap` vs `catPrevMap`. Items with no previous revenue are "new".
14c. **City tier / region share** · *Sales → Overall → Where* · Share of **known-location** sales (`tierRows`, `regionRows`; sales with no pincode/city — offline, B2B, international — are excluded, shown as "x% of gross has no location"). Change = share points vs the previous period's same rows. Tier labels: Tier I Metro, Tier II Major City, Tier III Town/District.
14d. **Best / lowest day** · *Sales → Overall → trend chart dots* · Highest and lowest day of gross in the range among complete days; shown only when more than 25% away from the daily average.
14e. **Expected return % vs limit** · *Sales → Overall → Expected return % tile* · Same value as 7 (provisional, all channels). "Limit 19.5%" is the amber line, 22% red (`DESKTOP_METRIC_TARGETS.returnPct`); the arrow is the change in **percentage points** vs the previous period, not a % of a %.
14f. **Channel tabs — numbers common to every tab** · *Sales → <channel> tab* · Gross = the channel's row of the Channels table (Overview) for the same dates; Net, Orders, AOV (gross ÷ orders), ASP (gross ÷ units), pace (month so far ÷ complete days × days in month, per channel) are that channel only. ▲/▼ compare with the previous period of the same length ("vs 20 – 30 Nov"). Return % = the channel row's Return % (cancellations + RTO & returns + CIR ÷ gross); limit shown only where the channel has one: **D2C 25%, EBO 10%, CRED / Firstcry 10%**.
14g. **D2C (Shopify) tab** · Gross includes International; sub-view buttons Overall / MyFrido / Mobility; table "Sub-channels" = MyFrido, Mobility, International (no previous-period figure per sub-channel). Returns card: Return %, RTO %, CIR %, Cancel %, Exchange % as a share of gross (Exchange is shown but is not part of Return %); "Why customers return" = count of return orders per reason.
14h. **EBO tab** · table "Stores" = revenue per store from the store master (stores without a mapping are listed as "Unmapped / Other"); same Returns card; no return reasons are recorded for EBO.
14i. **Amazon tab** · Gross = Seller Central + Vendor Central. Headline tiles: Net, **SC gross**, **VC gross** (ordered revenue), Orders (SC orders + VC units, as the Overview), **AOV (SC)** = SC gross ÷ SC orders (Vendor Central has no order count). Table "Accounts" = SC·FBA, SC·MFN, Vendor Central accounts with their Type. Products, categories and locations are **Seller Central only** (Vendor Central has no location and no previous-period product data).
14j. **Flipkart / Myntra** · The last days are 7-day rolling estimates: the gross includes them, the category / product / location tables use reported days only. Flipkart tile **Delivered %** = delivered revenue ÷ gross revenue, change in points; Myntra tile **Active products** = products with a sale in the range.
14k. **Quick commerce (Blinkit, Instamart, Zepto)** · Net, Orders (= units sold, see item 3), AOV, ASP only; no Return %. **CRED / Firstcry** · Net, Orders, AOV, ASP, Return % (limit 10%).
14l. **Offline tab** · Gross = sales invoices (before credit notes); **Net = after credit notes**, ex GST; Units / order = units ÷ orders; sub-view buttons B2B / Stockist / MT GT / Miscellaneous; table "Sub-channels" has "Credit notes %" (credit notes ÷ sales) instead of Return %.
14m. **Revenue by category, day by day** · per channel, each day's gross by category (Net = day gross × the channel's net ÷ gross for the range; Units as sold). International is a single card, "calculation pending".

## Logistics — answer from Logistics → Performance (`api/logistics.js`, Clickpost)

15. **RTO %** (return to origin) · *Logistics → Performance only* (decision: never the revenue version) · RTO shipments ÷ forward shipments created in the range; RTO = the 8 `RTO-*` statuses or `NoStatusExist` with "rto" in the remark; one row per AWB · All channels in Clickpost (not D2C only), forward only · Sep 2026 = 8.2% (18,695 / 228,645) · % + RTO shipments / total.
16. **Delivery rate** · Delivered ÷ total forward shipments (includes cancelled / in transit in the denominator) · %.
17. **TAT** (delivery time) · **Confirm pending:** the page shows several TATs. Default "delivery TAT" = Avg In-Transit (pickup → delivery, 0–20 days) by courier; "fulfilment TAT" = order → delivery. State which one.
18. **Stuck shipments** · **Changed to match code:** the page's "Critical Stuck" = in transit, EDD more than 5 days ago, no delivery date, within the selected created-date range. (The old 3-day no-update rule is not on the page.)
19. **Pending shipments** · Pickup Pending (PickupFailed, OutForPickup, PickupPending, OrderPlaced) + Intransit statuses, shipments created in the range.
20. **NDR** · Shipment with ≥1 out-for-delivery attempt that is not (1 attempt and Delivered) on the NDR tab; the KPI field uses ≥2 attempts. Counted over the created-date range, so "NDRs today" cannot be answered.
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

29a. **Avg sale of <SKU> (no context)** · one line with both: `Planning avg: X/day (best window <dates>, N days)` then `Inventory Health avg (last 30 days): Y/day`.

33. **Replenishment priority** · see playbook section 6 (planning avg = best window searched in the LAST 90 DAYS only: every window 7–30 days, spike days removed, highest average, longest window within 10% of the best; if it is more than 2× the recent run rate show two quantities; show window dates, length, units, avg/day, 6-month trend; < 7 selling days → 180-day units ÷ in-stock days, flagged).
34. **Plan qty for X days** · see playbook section 6, same planning avg.

## Ads, P&L, Customers

35. **Ad spend** · *Ads → Overall* · headline includes CRED and D2C additional spend (the monthly table does not).
36. **ROAS** · total-sales ROAS: channel net revenue ex GST ÷ ad spend (not platform-attributed).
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
46. **SKUs without COGS** · same card · "No COGS" tile and sheet: SKUs with stock and no COGS of their own = valued at the sub-category average + not valued. Counts use SKUs with stock > 0 only.
47. **COGS rates month** · the card's label "COGS rates: Sep 2026, carried forward" = the month the rates were uploaded for while the current month reuses it.
48. **Product (Inventory cost)** · all SKUs with the same sub-category name; DOI = floor(units / avg sale); status Critical <= 2, Low <= 15, Sufficient <= 45, else Excess.
