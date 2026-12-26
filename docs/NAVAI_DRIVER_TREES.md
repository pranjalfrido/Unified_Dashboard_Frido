# NavAI driver trees — how each Navigator metric is built, and what moves it

*Draft for review · 23 Dec 2026 · navai/why (from navai/phase2 2ca28341) · derived from the dashboard's own code and data files.*
*Every formula cites the file:line it was read from. Anything I could not confirm in code is marked **UNCERTAIN**.*

**How NavAI uses this.** For "why did <metric> change", NavAI walks the metric's tree for both periods, computes how much
each driver moved the metric (₹ or pp, adding up exactly to the change), and writes the answer from the top drivers only.
Nodes marked ✗ have no data: NavAI says "can't tell from the data: <what's missing>" instead of guessing.

**Legend** — ✅ data available for any two periods · ◐ partial (only some periods / some channels / proxy) · ✗ not in data
**Effect types** — *ratio* (numerator vs denominator) · *volume × rate* · *mix* (shares across segments × each segment's rate) · *sum* (parts)

Abbreviations: PP = `src/pnl/PnLPage.jsx` · PU = `src/pnl/pnlUtils.js` · FR = `src/pnl/financialRows.js` · BQ = `api/bq.js` ·
RC = `api/_returnComponents.js` · LG = `api/logistics.js` · LC = `api/logistics-cost.js` · GEN = `scripts/generate-inv-cache.mjs` ·
SH = `api/_inventory_shared.js` · RA = `api/return-analysis.js`

---

## Contents
1. P&L (per channel) — net revenue, COGS, SnD, marketing, GM / CM1 / CM2, ROAS, breakeven ROAS
2. Sales & Overview — gross, net, orders, units, AOV, ASP, mix
3. Ads / Marketing — spend, ROAS, CAC, CPC / CTR / CVR
4. Customers — new vs repeat, CAC, LTV/CAC
5. Returns — Return Analysis (D2C), Logistics returns (RVP)
6. Logistics — Performance (delivery, RTO, NDR, FASR, TAT, EDD)
7. Logistics Cost, Courier Allocation, CN / claims
8. Inventory & supply — stock, DOI, avg sale, status, inward, OOS loss, allocation, transfers
9. Ops pendency (Customer Support, shipment pendency)
10. Known inconsistencies NavAI must respect
11. What the variance engine covers (summary)

---

## 1. P&L (one channel tab at a time)

The P&L builds every channel from **sub-category rows ("products") made of SKUs** (FR `costsForSkus`), plus whole-range KPI cards.
It has no state / city / courier / payment-mode P&L. Day-wise trend exists only for D2C (PP:1299), Amazon (PP:1190), Flipkart (PP:1433).

### 1.1 Tree (shared by all channels)

```
CM2 % = CM2 ÷ net (covered)
└─ CM2 ₹ = CM1 − marketing
   ├─ CM1 ₹ = GM − SnD                         (only rows with both COGS and SnD — coverage-gated, FR:63-105)
   │  ├─ GM ₹ = net(covered) − COGS
   │  │  ├─ net revenue  (N1)
   │  │  └─ COGS ₹ = Σ_sku cost/unit(month) × net units   (C1–C3)
   │  └─ SnD ₹  (per channel, 1.3)
   └─ marketing ₹  (per channel, 1.4)
COGS % = COGS ÷ net(covered) · GM % = GM ÷ net(covered) · SnD % = SnD ÷ net(SnD-covered) · Spend % = spend ÷ net (whole net, PP:2140)
ROAS = gross ex GST ÷ spend (PP:2135) · Breakeven ROAS = gross ex GST ÷ CM1 when CM1 > 0 (PU:242-246) · Returns % = total returns ₹ ÷ gross
```

| node | formula | source | granularity | status |
|---|---|---|---|---|
| **N1 net revenue** | (gross − (cancel + RTO + CIR + return) ₹) × (1 − GST ratio) × netScale; exchange never deducted. D2C Mobility: manager whitelist net per category::sub-category replaces it | PU:61-80; netScale PP:124-133 | SKU / sub-cat / day | ✅ |
| N1a gross ₹ | Σ selling price incl GST | payload `<ch>.skuMap / subCategories` | SKU / day | ✅ |
| N1b returns ₹ (resolved) | mature day (>15 d old): actual component ₹; immature day: SKU rolling rate (today−44 → −14 d) × day gross, capped at gross | RC:201-272, window RC:48-53 | SKU × day × component | ✅ (recent 15 days are *estimates*) |
| N1c netScale | reconciles P&L net to Sales net: target ÷ raw net. Not for Blinkit / Instamart / Zepto / International / Offline | PP:124-133, 1721-1729 | channel | ✅ |
| **C1 cost / unit** | `product_cogs_monthly` (actual or carried forward) → sub-category month average → 40 % of ASP (<₹5k) / 50 % | PU:138-149, PU:91 | SKU × month | ✅ (estimated rows flagged) |
| C2 range COGS | units split across months by days, each priced at that month's rate | PU:158-173 | SKU × month | ✅ |
| **C3 COGS ₹** | Σ cost/unit × net units (net units = units − return units) | FR:42-53, PU:79 | SKU / sub-cat | ✅ |
| COGS drivers for "why" | **volume** (net units) × **unit cost** (C1 change month to month) × **mix** (which SKUs sold) + **estimate share** (rows on the 40/50 % fallback) | — | SKU | ✅ |
| packaging in COGS | not a separate P&L line | — | — | **UNCERTAIN** whether inside product_cogs_monthly |

### 1.2 Net revenue drivers (all channels)
```
net ₹ = gross × (1 − returns %) × (1 − GST ratio) × netScale
  gross = units × ASP                 → volume effect (units) + price/mix effect (ASP, SKU mix)
  returns % = cancel + RTO + CIR + return (₹ ÷ gross)   → each component separately (RC components per channel)
```
Components per channel (RC:67-141): D2C rto, cir, cancel (+ exchange, not a return) · Amazon SC / Flipkart / Myntra rto, return, cir, cancel ·
Amazon VC return · EBO rto, return, cir, cancel · CRED / Firstcry return, cancel · Offline credit notes · quick-commerce none (status always NULL).

### 1.3 SnD per channel — every component exactly as the P&L uses it

**D2C (MyFrido + Mobility)** — per SKU, PP:423-495 (verified PP:452-481)
```
SnD ₹ = logistics + fulfilment + stock movement + payment gateway + software fee
  logistics  = Σ_bucket units×share × [ RTO%·(fwd+rto) + CIR%·(fwd+rev) + Exch%·(2·fwd+rev) + Delivered%·fwd ] ÷ units per order
  fulfilment = Σ_bucket units×share × rate.fulfilment ÷ units per order
  stock movement = (slab kg) × ₹4 × order lines
  payment gateway = gross × 1.1 %      (all orders; no separate COD fee)
  software fee    = units × ₹15
  rates (fwd, rto, rev, fulfilment ₹ per shipment) = public/snd-rates.json by weight slab (500 g steps), e.g. 1 kg: 70.25 / 63.22 / 88.03 / 28.67
  outcome % = resolved RTO / CIR / cancel / exchange units ÷ units (scaled down if > 100 %), delivered = rest (PP:148-153)
  weight slab buckets = shopify.skuCostRows: order-line weight × qty rounded up (BQ:674-703); no bucket → avg slab, else 2 kg
SnD % = SnD ₹ ÷ net revenue (SnD-covered)
```
| driver | how it moves SnD % | status |
|---|---|---|
| shipments per ₹ of net (units per order, ASP) | lower ASP / more single-unit orders → more shipments per ₹ → SnD % up | ✅ |
| RTO % / CIR % / exchange % (outcome mix) | each RTO adds rto leg; each CIR / exchange adds a reverse leg | ✅ (recent 15 days = rolling estimate) |
| weight-slab mix | heavier slab → higher fwd / rto / rev / fulfilment rate | ✅ |
| SKU / sub-category mix | heavy / low-ASP products raise SnD % | ✅ |
| rate-card change | snd-rates.json is one card for all dates (no history in payload) | ◐ (git history of the file) |
| net revenue (denominator) | returns, discounts, Mobility whitelist net | ✅ |
| payment gateway 1.1 % / software ₹15 per unit | fixed rates: move only with gross and units | ✅ |
| courier mix, zone, state, COD share, packaging | **not used by the P&L SnD** (one rate card, no courier / zone / COD fee) | ✗ in P&L — can only be cited from Logistics / Logistics Cost as context, not as a P&L driver |

**EBO** — same D2C bucket formula on `ebo.resolvedDailySKU` / `ebo.skuCostRows`, no stock movement, × 0.85 (`EBO_SND_SCALE`, PP:556-593). Store P&L table uses actual order status per store (PP:604-760); EBITDA = CM2 − store fixed costs (`api/_store_pnl.js`).

**Amazon Seller Central** (BQ:3389-3541)
```
SnD = settlement rate × net  (per day × category × sub-category)  + MFN shipping + stock movement
  settlement cost = −(logistics: FBA pick&pack + weight handling + shipping chargeback
                     + storage + fulfilment_selling: commission + refund commission + fixed closing + technology fee
                     + other: clawback, gift wrap, misadjustment, cancellation charge, promo rebates, shipping commission)
  day's own rate if settled coverage ≥ 30 %, else rolling (−44 → −14 d) sub-category rate, else SC-wide rate (BQ:3399-3436)
  MFN orders: rate card by weight (rounded up): fulfilment + fwd + rto (RTO) / fwd + rev (return, CIR) / fwd (BQ:937-956)
  stock movement: slab kg × ₹4 per order line (BQ:964-970)
```
◐ the four settlement buckets exist in the queries but **only the per-SKU total reaches the page payload** — NavAI can split Amazon SnD into rate × net and SKU mix, not into commission vs storage vs logistics.

**Amazon Vendor Central** (BQ:3602-3668): SnD = (gross − returns) × margin % + slab kg × ₹4. Margin % from `public/vc-margin-rates.json` by ASP band (≤1000: 32/30/28 % · ≤2000: 29/29/27 · ≤3000: 28/27/25 · >3000: 25/23/21 for old / BAU / event); event days from `vc-event-calendar.json`, "old" ≤ 30 Jun 2026.
Drivers: ASP band mix, event-day share, sales value. ✅

**Flipkart** (BQ:3876-3942): SnD = net × all-in expense % per (month, category, sub-category, FBF / non-FBF) from `public/flipkart-snd-ratecard.json` (1,694 cells, Dec 2025 → Dec 2026) = Flipkart settlement expense % + Frido cost % (non-FBF weight-slab fulfilment; FBF Stocko ₹8/kg). Fallback: cell with ≥ 15 orders → earlier month → category blend → uncosted (`api/_sndRates.js`:51-77).
Drivers: rate-card month change per cell, FBF / non-FBF mix, sub-category mix. ◐ fee lines (commission, shipping…) not split in the JSON.

**Blinkit / Zepto / Instamart**: SnD = ex-GST revenue × platform margin (item master `platform_margin` by channel SKU) + slab kg × ₹10 (BQ:24-59). Drivers: SKU mix (margin differs per SKU), weight. ✅

**Offline** (PP:789-821): transport weight kg × ₹8 + fulfilment rate × units + payment gateway 1.1 % of ex-GST revenue (B2B and Stockist only). Drivers: weight, units, sub-tab mix. ✅

**CRED / Firstcry / Myntra / International**: ✗ no SnD source (PP:1747) → CM1 / CM2 blank. International is "in progress": no COGS or margins (PP:64-67).

### 1.4 Marketing (ad spend) per channel
| channel | formula | status |
|---|---|---|
| D2C | Meta + Google spend by sub-category (`pnlAdSpendMap`, campaign → product; unmatched → "Others") + additional spend by product (BQ:2782-2809, 4936-4949). MyFrido / Mobility daily spend = D2C spend × sub-channel gross share (PP:1311-1317) | ✅ (sub-channel split is a share, not actual) |
| Amazon (view "all") | Amazon ads productRows scaled to category totals (PP:866-902); hidden in SC / VC views | ✅ / ✗ per view |
| Flipkart, quick-commerce | platform productRows, rescaled (PP:907-974) | ✅ |
| EBO | **flat 1.5 % of net — an assumption, not data** (PP:1089-1096) | ◐ |
| CRED, Firstcry, Myntra, Offline, International | none on the P&L | ✗ |
UNCERTAIN: D2C "all" KPI card sums spend over visible sub-category keys (PP:2048-2050); the Financial View total also adds unmatched keys — the two totals can differ.

### 1.5 Ratio nodes and how the engine splits them
* **SnD % / COGS % / CM % / Spend %** — *ratio*: Δ = (ΔSnD ₹ ÷ net₁) [numerator effect] + SnD₀ × (1/net₁ − 1/net₀) [denominator effect]; then *mix* across products (each product's own % × its share of net) so "which products drove it" is exact.
* **ROAS** — *ratio*: revenue effect vs spend effect; mix across products.
* **CM2 ₹** — *sum*: Δnet − ΔCOGS − ΔSnD − Δspend (each with its own drivers).

---

## 2. Sales & Overview

Base rows: `production.fact_all_platform_sales_report` via `buildQuery` (`api/_bq.js`:352-629) — drops offline credit notes (unless asked),
Amazon RTV, `%_EX%` exchange re-creations; category / sub-category from the item master; state from pincode → city → raw.
Channel groups `api/_bq.js`:335-350 (D2C = Shopify MyFrido + Mobility; EBO = Retail; marketplace; quick-commerce; offline; international).

```
gross ₹ (incl GST) = Σ channels gross[ch]                       (bq.js:270, 2134 — + Flipkart late-day estimate, bq.js:1977-2072)
  gross[ch] = orders[ch] × AOV[ch] = units[ch] × ASP[ch]
  gross[ch] = Σ category / sub-category / SKU / state rows       → mix
net ₹ (ex GST) = Σ channels net[ch]                              (bq.js:2173, 4531)
  net[ch] = (gross[ch] − returns[ch]) × ex-GST ratio[ch]         (resolved engine, bq.js:4511-4521)
    returns[ch] = RTO + CIR + cancel (incl COD) + return (+ offline credit notes)   — exchange never deducted
  Offline net = ex-GST sales − |credit notes| (bq.js:1843) · quick-commerce ≈ ex-GST revenue (no statuses)
  D2C Mobility = manager whitelist net (bq.js:299, 1912); since 20 Dec on main: D2C net = MyFrido net + Mobility whitelist net
Return % (Overview / Sales All) = (cancel + RTO + return + CIR) ÷ all-channel gross        (src/overview/overviewMetrics.js:10-15)
  NB "Overall Return %" in computeNetRevenueMeasures uses prepaid-only cancel (api/_bq.js:286-289) — a different number
AOV: Overview = all-channel gross ÷ orders (bq.js:2749) · Sales All = scoped (Shopify India, Amazon SC, Myntra, Flipkart, Firstcry, CRED) (bq.js:1929-1934)
ASP = gross ÷ units excluding COUP / DFA SKUs (overviewMetrics.js:9)
```
| node | granularity | per day? | status |
|---|---|---|---|
| gross, orders, units by channel | channel (`chMap`), sub-channel MyFrido / Mobility (`subChannelMap`) | ✅ `dailyArr` (date × channel) | ✅ |
| D2C by SKU × sub-channel × day (gross, units, return ₹) | SKU | ✅ `shopify.resolvedDailySKU` | ✅ (used by `period_compare` today) |
| category / sub-category / SKU mix | `catMap`, `subCatMap`, `skuRows`; day: `/api/cat-daily`, `salesDailyByCategory` (no EBO / CRED / Firstcry / offline) | ◐ | ✅ |
| state / city / region / tier mix | `stateMap`, `cityRows` (gross, orders) | ✗ per day | ◐ period only |
| payment mode, voucher, order-value band | period maps | ✗ | ◐ |
| net revenue per day | `dailyArr._net` is **not a true daily net** (day gross × period net ratio, bq.js:2192-2202) | ✗ | ◐ use resolved SKU × day instead |
| AOV / ASP drivers | orders, units per order, price per unit, SKU / channel mix | ✅ | ✅ |
| Amazon SC vs VC, Flipkart FBF vs non-FBF | only inside channel blocks | ◐ | ◐ |

Pitfall the engine must avoid: `prevChMap` net uses the *raw* formula while the current period uses the *resolved* engine (bq.js:2728-2747) — a
like-for-like "why" re-reads the previous period through the same engine (as Overview mobile does, `usePrevPeriod.js`).

---

## 3. Ads / Marketing (`fact_all_platform_ads_report`; Ads tab in `src/App.jsx` ~12040-12200)

```
ad spend = Σ platforms spend (+ CRED additional spend on All, + manager-entered D2C additional spend prorated by revenue share)  (App.jsx:12070-12077)
  spend[platform] = clicks × CPC = impressions × CTR × CPC
ROAS (Ads page) = channel gross ex GST ÷ spend          ← total-sales ROAS, NOT platform-attributed (App.jsx:12043-12078)
  Meta / Google each get Shopify ex-GST revenue split by their spend share
CTR = clicks ÷ impressions · CPC = spend ÷ clicks · CPM = spend ÷ impressions × 1000 (App.jsx:12079-12081)
cost per order = spend ÷ all channel orders (not ad-attributed) (App.jsx:12139)
CAC (Ads) = (Meta + Google + additional) ÷ new Shopify customers (App.jsx:12188-12193)
spend by category / sub-category = campaign → product split (api/_adsSplit.js; ASIN hit → daily sales share → 7-day → equal; rest "unattributed")
```
| node | per day | status |
|---|---|---|
| spend / impressions / clicks by platform | ✅ `ads.daily` (+ rolling 90-day `ads-data.json`) | ✅ |
| spend by category / sub-category | ✅ `adsDailyByCategory` (static cache: spend only) | ✅ |
| CPC, CTR, CPM | ✅ | ✅ |
| platform-attributed revenue / orders | Meta revenue & orders = 0, Amazon orders = 0 in the data | ✗ unreliable — never used as a driver |
| CVR, ACoS, TACoS | not computed anywhere | ✗ |
| previous-period CAC, previous-period ads orders | `prevCac = null` (App.jsx:12196) | ✗ on the page — engine recomputes CAC for both periods |
ROAS "why" = revenue effect (channel ex-GST sales) vs spend effect, then spend by platform / category and CPC × clicks.

---

## 4. Customers (D2C, `api/customer.js`; Shopify, `_EX` excluded, customer id present)

```
customers = new (first order date inside the range) + returning (first order before the range)   (customer.js:79-145)
CAC = total spend ÷ new customers                    (customer.js:998)   spend = Meta + Google + additional, prorated by DAYS (≠ Ads page: by revenue)
LTV12 = Σ ex-GST revenue in trailing 365 d ÷ customers in that window (RFM, customer.js:275-285)
LTV : CAC = LTV12 ÷ CAC · margin version × 0.35 (src/customer/customerDerive.js:53-58)
repeat rate = returning ÷ total customers · repeat revenue = incl-GST revenue of returning customers
customer net = mature orders (≤ today−14): whole order removed if any line RTO / CIR / cancelled; immature: rolling rate (customer.js:85-142)
cohorts: monthly from Jan 2024, M0–M54, size-weighted M1 / M6 (customerDerive.js:106-144)
```
| node | per day | status |
|---|---|---|
| new / returning customers, orders, sales | ✅ `daily` — but "new" depends on the whole selected range (not additive across periods) | ◐ recompute per period |
| CAC, LTV12, LTV:CAC, repeat rate | period only (static file: MTD + last month views) | ◐ (two periods = two reads of `/api/customer`) |
| cohort retention | monthly | ✅ |
| CAC by platform | spend by platform ✅ ÷ new customers (no per-platform attribution) | ◐ |
| conversion rate (sessions → orders) | no sessions data | ✗ |
Inconsistencies: repeat rate on Sales All uses a different table (`fact_shopify_myfrido_mobility_all_orders`, bq.js:778-780); additional spend prorated by days here vs revenue on Ads; `netRevenueRate` uses ex-GST now but incl-GST for the previous period (customer.js:1107 vs 1129).
CAC "why" = spend effect (by platform) vs new-customer effect (orders, repeat share).

---

## 5. Returns

### 5.1 Return Analysis (D2C; `api/return-analysis.js`)
Scope: Shopify, excluding Retail Store; excluding Shopify International unless a sub-channel is picked (RA:36-41). Dated by order date.
```
total return % = (RTO ₹ + CIR ₹ + Return ₹ + Cancelled ₹) ÷ gross incl GST       (api/_bq.js:265-297)
  each component % = component ₹ ÷ gross; exchange % shown, never counted
  each component = Σ_category share × category rate   (categoryTable, skuVariants)  + payment-type mix (paymentTypeTable)
```
| node | status |
|---|---|
| component % per day (`dailyTrend`, revenue and quantity basis) | ✅ |
| by category / sub-category / SKU variant / payment type | ✅ period aggregates (re-query each period) |
| monthly table (last 12 months) | ✅ |
| reasons (`returnReasons`, `reasonsBySubCategory`) | ◐ order counts + ₹; ignores the category filter; no per-day split |
| courier / state split | ✗ |
| recent 15 days | ◐ actual statuses (not resolved) → understated; P&L uses resolved estimates instead |
Inconsistency: `kpis.rtoPct` = RTO ₹ ÷ gross (excludes Return) but `kpis.rtoRev` = RTO + Return (RA:451). Quantity basis `rtoPctQty` includes Return (RA:436).
"Cancelled" counts all cancellations incl COD (the page never sends `cod_cancel_rev`). **UNCERTAIN** whether intended.

### 5.2 Logistics → Returns block (RVP; `api/returns.js`)
Pickup success % = pickup success ÷ requests · Refund processed % = processed ÷ requests (App.jsx:3176-3178). Per day: requests, returns, exchanges, pickup %.
Period only: reasons, sub-reasons, product (item description), courier, top-10 states, refund method. ✗ returns *rate* (no orders denominator), ✗ reasons by day / product × reason.

---

## 6. Logistics → Performance (`api/logistics.js`, Clickpost tracking)

**Cohort rule:** shipments are counted by **AWB creation date with today's status** (LG:189-191). A recent period is still maturing —
delivered % rises and RTO % keeps growing for ~2–3 weeks. The engine compares a recent period only with the same age of the
previous period, or flags it "still moving".

Status buckets LG:133-147 · courier groups LG:148-163 · zone = `zone_by_frido` A–E (Clickpost `zone` is empty; unknown → D, LG:127).

```
Delivered % = delivered ÷ shipments
RTO %       = RTO (all RTO-* incl. in transit) ÷ shipments
  = Σ_courier share × courier RTO %      (mix + rate; byCourier / byCourierDay)
  = COD share × COD RTO % + prepaid share × prepaid RTO %   (byPaymentDetail / byPaymentDay)
  = Σ_zone share × zone RTO %            (byZoneFrido)
  = zero-attempt RTO % (z_rto: RTO with 0 delivery attempts) + RTO after attempts
  ← NDR % × NDR→RTO %                    (ndrByCourier: period only)
NDR %  = (attempted − delivered on 1st attempt) ÷ attempted     ← connector definition (15 Dec), lib/logisticsMetrics.js:85-86
FASR % = delivered on 1st attempt ÷ attempted  (= 100 − NDR %)
EDD breach % = breached ÷ (on time + breached)  (courier EDD; period only)
O2D ≈ processing + pickup + in-transit (legs filtered independently: won't add exactly — UNCERTAIN)
```
| node | per day | by courier | by zone | by payment | by state / city | status |
|---|---|---|---|---|---|---|
| shipments, delivered %, RTO % | ✅ | ✅ (byCourierDay) | ✅ period | ✅ (byPaymentDay) | ✗ (counts only, no outcome) | ✅ |
| zero-attempt RTO, FASR, NDR | ✅ (byCourierDay d1, ofd_total, z_rto) | ✅ | ✅ period | ✗ | ✗ | ✅ |
| NDR → RTO % | ✗ | ✅ period (× payment) | ✗ | ✅ | ✗ | ◐ |
| EDD breach % | ✗ | ✅ period | ✅ period | ✗ | ✗ | ◐ |
| TATs (processing, pickup, in-transit, O2D, RTO TAT) | ✅ | ✅ | ✅ period | ◐ | ✗ | ✅ |
| weight slab × courier delivered / RTO | ✗ | ✅ period | — | — | — | ◐ |
| RTO reasons / failed-delivery reasons | ✗ | ✅ period | — | — | — | ◐ |
| category / sub-category | ✗ (server filter: one re-query per category) | | | | | ◐ |
| SLA % (committed SLA) | — | — | — | — | — | ✗ `committed_sla` always NULL (LG:82) |

**NDR definition conflict** (needs one decision): live API `ndrByCourier` = attempts ≥ 1 and not (1 attempt and delivered) (LG:1080);
static files = attempts ≥ 2 (`scripts/generate-logistics-cache.mjs`:143); page NDR % column divides by **all shipments**, not attempted (App.jsx:3139);
connector = attempted − delivered 1st attempt ÷ attempted. **NavAI uses the connector definition (decided 15 Dec).**

---

## 7. Logistics Cost, Courier Allocation, CN / claims

### 7.1 Logistics Cost (`api/logistics-cost.js`, courier invoices; **billing-month grain, no days**)
```
freight cost ₹ = shipments × cost per shipment
  cost per shipment = cost per kg × avg charged weight
  = Σ cells (courier × zone × mode × payment × slab × band) share × in-cell rate     ← the `cube` is additive: exact mix / rate split
freight % of GMV = cost ÷ shipment value · surcharge % = surcharge ÷ cost
overbilled % = shipments where slab(charged) > slab(declared) ÷ shipments · weight gap = Σ charged − Σ declared kg
wasted freight on returns = cost of Reverse / RVP / DTO / RTO legs ÷ total cost
claimable ₹ = Σ max(card carrier − our card, 0) + max(invoice − card carrier, 0)  (LC:954, 1517)
```
Inclusion: cost present, zone mapped A–E, charged weight ≤ 500 kg; Delhivery GST-inclusive totals ÷ 1.18 (LC:289-293).
✅ month × courier × zone × mode × payment × slab · ✅ sub-category × zone × leg (`subCube`) · ✗ COD fee line (only freight / surcharge / other; **UNCERTAIN** if COD sits in "other") · ✗ day / state / city.

### 7.2 Courier Allocation — one snapshot (last N days from today), no time series ✗ for "why did it change". RTO % here = RTO ÷ resolved (delivered + RTO + lost), a **different denominator** from Logistics Performance. Landed cost per delivered = cost × (1 + RTO %) ÷ delivered %.

### 7.3 CN received / claims (Supabase `cn_received_summary`)
received ₹ = Σ category × reason × partner × invoice month · received % of invoice = received ÷ invoice. ✅ month grain · ✗ per-CN detail, ageing, open status.

---

## 8. Inventory & supply

**History rule (decides what "why" can do):** the Health page has **no stored daily KPIs**. Past values come from
(a) the hourly git copies of `public/inv-data-{7,15,30}d.json`, `sales-alloc-data.json`, `inward-data.json` (since Jul 2026; `oos-data.json` since 1 Dec), or
(b) BigQuery `production.inventory_daily_page` (stock units per day × facility × SKU since 20 Oct 2026).
Sales-side drivers (avg sale, allocation, inward) can be recomputed for any window.

```
DOI = floor(stock ÷ ceil(max(avg sale, order allocation)))          (GEN:202-203, 328-329)
  stock = Σ Regular, Live facilities: RTD + RAW + RAW blocked        (SH:232-270; page tiles re-sum Regular rows)
  avg sale = ceil(Σ B2C qty in last W days ÷ W), W = 7 / 15 / 30, ending yesterday   (GEN:139-171)
  order allocation = Σ qty shipped from the location's facilities ÷ W                (GEN:173-177)
  company DOI = floor(Σ stock ÷ ceil(max(Σ avg sale, Σ allocation)))                 (GEN:358-359)
ΔDOI split: stock effect (inward − sales + transfers) vs sales-rate effect (avg sale) — ratio split
Stock status: 0 → OOS · dead (stock > 0, no sale in 90 d, not a new launch) · no demand · DOI ≤ 2 Critical · ≤ 15 Low · ≤ 45 Sufficient · else Excess (SH:283-294)
Inventory value ₹ = units × latest-month COGS (else sub-category avg) — no history; uses today's rate
```
| node | formula / source | granularity | history | status |
|---|---|---|---|---|
| stock units (RTD / RAW / blocked) | SH:235-270 | SKU × facility × location | git hourly; daily_page since 20 Oct | ◐ |
| avg sale B2C / total | GEN:139-172 (static files count all states; live API only states mapped to a warehouse — differs) | SKU / location / company | recomputable | ✅ |
| order allocation, warehouse allocation % | GEN:173-177, 342, 421 | SKU × location | recomputable | ✅ |
| DOI, status buckets, critical/low counts | derived | SKU / location / company | git copies | ◐ |
| inward units, GRNs, rejection %, coverage (inward ÷ sales) | `api/_inward_core.js`:438-449 (excludes Internal vendor transfers) | day × GRN × facility × vendor × SKU | any range (BQ) | ✅ |
| inward value | units × SKU-month COGS (src/inventory/useInward.js:97-124) | SKU | ✅ |
| OOS loss to date | avg daily sale × ASP × days OOS (≤180) (`api/inventory-oos.js`:29-53) — **cumulative, not per period**; stock = Live facilities of every type (≠ Health) | SKU / category / age bucket | git copies since 1 Dec | ◐ |
| fill rate / warehouse imbalance | shipped from the state's nearest warehouse ÷ demand (`api/sales-allocation.js`:468-498) | warehouse / day | any range | ✅ |
| transfers between warehouses | not on any page; inward excludes Internal vendor; NavAI suggestion only | — | — | ✗ (legacy inward-data.json has internal-vendor GRNs as a proxy, UNCERTAIN) |
| liquidation / excess | NavAI only: excess = max(0, stock − 60 × avg), DOI = stock ÷ avg (no allocation term) | SKU / sub-cat | current only | ◐ |

DOI "why" checklist inputs: stock change (inward in − sales out), avg-sale change (B2C demand), allocation change (warehouse imbalance), SKU-count effect (avg sale is the sum of per-SKU ceilings: new tiny SKUs inflate it).

---

## 9. Ops pendency

| metric | source | history | status |
|---|---|---|---|
| ticket pendency (open tickets by group × age bucket, last 45 days) | `api/customer-support.js`:176-189 | **none** — always as of today | ◐ now only; "why did it change" needs daily snapshots ✗ |
| ticket metrics (interactions, escalations, FRT, TTR, calls) | `api/customer-support.js`:118-170 | by event date | ✅ |
| shipment pendency = pickup pending + in transit | Logistics `kpis.pickup_pending`, intransit (LG:197-210) | status as of query → a past period's pending shrinks | ◐ |
| order pendency | — | — | ✗ not found |
| "Shipment Pendency" daily email | toggle only (`api/email-controls.js`:13); generator not in repo | — | **UNCERTAIN** |

---

## 10. Known inconsistencies NavAI must respect
1. NDR — three definitions (section 6). NavAI: attempted − 1st-attempt delivered ÷ attempted.
2. RTO % — Logistics Performance (÷ all shipments, count) vs Courier Allocation (÷ resolved) vs Return Analysis (₹ ÷ gross) vs P&L resolved RTO ₹. Never mix them in one comparison.
3. Return Analysis recent 15 days = actual statuses (understated); P&L uses rolling-rate estimates for the same days.
4. Inventory: avg sale differs between static files and live API; page tiles = Regular re-sum (not `summary.*`); OOS stock includes every Live facility; liquidation DOI has no allocation term.
5. Legacy `public/inward-data.json` (includes internal vendors) ≠ Inward page.
6. EBO marketing 1.5 % and SnD × 0.85 are assumptions; D2C sub-channel ad spend is a gross-share split.
7. Older P&L months saved in an older payload shape are refused when page net is > 10 % off Sales net (shipped 23 Dec).

---

## 11. Variance-engine coverage (what "why" can compute in code)
*(kept in sync with `frido-data-connector/lib/why/tree.js`; regenerated by `node scripts/why-coverage.mjs`)*

<!-- COVERAGE -->
| page | metric | status | computed from | checks | missing / limits |
|---|---|---|---|---|---|
| P&L | Net revenue | **covered** | P&L page code, both periods | 5 |  |
| P&L | Gross revenue | **covered** | P&L page code, both periods | — |  |
| P&L | Units | **covered** | P&L page code, both periods | — |  |
| P&L | ASP | **covered** | P&L page code, both periods | — |  |
| P&L | Returns % | **covered** | P&L page code, both periods | 4 |  |
| P&L | COGS | **covered** | P&L page code, both periods | 4 |  |
| P&L | COGS % | **covered** | P&L page code, both periods | 6 |  |
| P&L | Gross margin | **covered** | P&L page code, both periods | 2 |  |
| P&L | GM % | **covered** | P&L page code, both periods | 5 |  |
| P&L | SnD | **covered** | P&L page code, both periods | 7 | courier, zone, COD fee and packaging are not part of the P&L SnD; Amazon SC fee lines (commission / storage / logistics) and Flipkart fee lines are not in the payload; rate-card history is not in the payload |
| P&L | SnD % | **covered** | P&L page code, both periods | 9 | courier, zone, COD fee and packaging are not part of the P&L SnD; Amazon SC fee lines (commission / storage / logistics) and Flipkart fee lines are not in the payload; rate-card history is not in the payload |
| P&L | CM1 | **covered** | P&L page code, both periods | 3 |  |
| P&L | CM1 % | **covered** | P&L page code, both periods | 4 |  |
| P&L | Marketing (ad spend) | **partial** | P&L page code, both periods | 2 | no ad spend on the P&L for CRED, Firstcry, Myntra, Offline, International, Amazon SC / VC views; EBO is a flat 1.5 % |
| P&L | Spend % | **partial** | P&L page code, both periods | 3 |  |
| P&L | CM2 | **covered** | P&L page code, both periods | 4 |  |
| P&L | CM2 % | **covered** | P&L page code, both periods | 5 |  |
| P&L | ROAS | **partial** | P&L page code, both periods | 3 |  |
| P&L | Breakeven ROAS | **covered** | P&L page code, both periods | 2 |  |
| Sales | Gross revenue | **covered** | period_compare (Sales daily data) | volume / price / mix | state / city / payment mix only per period, not per day |
| Sales | Net revenue | **covered** | P&L page code, both periods | — | answered from the P&L channel tab (same net since the 23 Dec re-vendor) |
| Sales | Orders | **covered** | period_compare (Sales daily data) | volume / price / mix |  |
| Sales | Units | **covered** | period_compare (Sales daily data) | volume / price / mix |  |
| Sales | AOV | **covered** | period_compare (Sales daily data) | volume / price / mix |  |
| Sales | ASP | **covered** | period_compare (Sales daily data) | volume / price / mix |  |
| Ads | Ad spend | **covered** | Ads daily file (rolling 90 days) | 3 |  |
| Ads | ROAS (total sales) | **covered** | Ads daily file (rolling 90 days) | 3 | platform-attributed revenue / orders are not usable (Meta revenue = 0 in the data) |
| Ads | CPC | **covered** | Ads daily file (rolling 90 days) | 1 |  |
| Ads | CTR | **covered** | Ads daily file (rolling 90 days) | 1 |  |
| Ads | CVR / ACoS / TACoS | **not covered** | — | — | no sessions / attributed-orders data; CVR, ACoS and TACoS are not on any page |
| Customers | CAC | **covered** | /api/customer, both periods | 3 | no per-platform attribution of new customers |
| Customers | New customers | **covered** | /api/customer, both periods | 2 |  |
| Customers | Repeat rate | **covered** | /api/customer, both periods | 1 |  |
| Customers | LTV : CAC | **covered** | /api/customer, both periods | 2 |  |
| Returns | Return % (D2C) | **covered** | /api/return-analysis, both periods | 5 | courier / state split and per-day reasons not available; recent 15 days are actual statuses (still moving) |
| Returns | RTO % (₹) | **covered** | /api/return-analysis, both periods | 4 |  |
| Returns | CIR % | **covered** | /api/return-analysis, both periods | 4 |  |
| Returns | Cancellation % | **covered** | /api/return-analysis, both periods | 3 |  |
| Logistics | RTO % | **covered** | /api/logistics, both periods | 7 | RTO % by state / city and by product are not in the data |
| Logistics | Delivered % | **covered** | /api/logistics, both periods | 5 |  |
| Logistics | NDR % | **covered** | /api/logistics, both periods | 3 |  |
| Logistics | FASR | **covered** | /api/logistics, both periods | 3 |  |
| Logistics | S2D (in transit days) | **covered** | /api/logistics, both periods | 2 |  |
| Logistics | Shipments | **covered** | /api/logistics, both periods | 2 |  |
| Logistics | EDD breach % | **not covered** | — | — | period totals only; not computed by the why engine yet |
| Logistics Cost | Freight cost | **not covered** | — | — | billing-month grain only; no COD-fee line; not computed by the why engine yet |
| Inventory | DOI | **not covered** | — | — | NavAI has no stored history of stock or DOI (the page is a point-in-time snapshot; daily stock history is admin-only) |
| Inventory | Stock | **not covered** | — | — | no stored stock history in NavAI sources |
| Inventory | Avg sale | **not covered** | — | — | not computed by the why engine yet |
| Inventory | Inward | **not covered** | — | — | not computed by the why engine yet |
| Inventory | OOS loss | **not covered** | — | — | cumulative to date, not per period |
| Ops | Ticket pendency | **not covered** | — | — | no history: pendency is always as of today |
| Ops | Shipment pendency | **not covered** | — | — | a past period's pending count shrinks as shipments move: no snapshot history |

**40 covered · 3 partial · 10 not covered** (of 53 metrics).
<!-- /COVERAGE -->
