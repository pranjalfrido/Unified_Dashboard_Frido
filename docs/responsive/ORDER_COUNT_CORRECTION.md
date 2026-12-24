# Order count correction — units where no order data (14 Dec 2026)

Decision (Suraj): Vendor Central (VC) sales are Amazon's daily sell-through from the VC portal API (real customer sales), so VC revenue stays in gross, net, AOV and ASP. Where a channel gives no order data, only sold quantity, **order count = units sold**.

Commit `1f572e50` "orders: units where no order data" (local, `revamp/desktop`). Code-side only: no query, no new BigQuery call, no write.

## 1. What each channel's order count counts today

Every order count in the app is `COUNT(DISTINCT OrderId)` over the `OrderId` column of `production.fact_all_platform_sales_report` (`api/bq.js`: `byChannel` → `chMap[ch].orders`, `blTotals`, `amzSCTotals`, …). What matters is what an `OrderId` is per channel. Evidence: the real `OrderId` values and quantities in the app's own cached responses (`topOrders`, 1–11 Dec and neighbouring ranges), plus units per order on 1–11 Dec (prebuilt file):

| Channel | Field | What one OrderId is | Evidence | Units / "order" | Decision |
|---|---|---|---|---|---|
| Amazon Vendor Central | `OrderId` = `AVC######` (returns `AVCR######`) | **A number the pipeline makes up per line** (code comment in `api/_bq.js`: "dummy OrderId per line") | e.g. `AVC068191`: one id, 205 units, ₹6.15 L, no customer, no state | 28,292 − 17,836 = 10,456 ids for 23,568 units (2.25) | **units** |
| Blinkit | `OrderId` = `BLI######` | **Made-up per line**: sequential counter like AVC, one SKU per id, 8–11 units on one id, city = warehouse (Bengaluru) | `BLI091632`: 1 SKU, 11 units; `BLI093448`: 1 SKU, 9 units | 5,476 units / 2,923 ids (1.9) | **units** |
| Zepto | `OrderId` = `ZEP######` | **Made-up per line**: same pattern, one SKU per id, 3–8 units, Bengaluru | `ZEP034617`: 1 SKU, 8 units; `ZEP035036`: 1 SKU, 3 units | 795 / 599 (1.3) | **units** |
| Instamart | `OrderId` | **Cannot be seen** in the cached data (no Instamart id among the stored top-order rows). 480 ids for 494 units (1.03) fits a per-line id | none | 494 / 480 (1.03) | **units, as the same daily sell-through feed family as Blinkit/Zepto; please confirm.** One-line revert: remove `['Instamart','instamart']` in `src/unitsAsOrders.js` (effect: 480 → 494 orders, AOV ₹1,411 → ₹1,371) |
| Offline (B2B / stockist) | `OrderId` = invoice number | **Real** (`FR2627/004489`) | invoice-level | 3.1 | unchanged |
| Myntra | `OrderId` = UUID | **Real** order id; one id carries several SKUs (2 units, 2 SKUs) | `2c5e19aa-…`: SKUs `FR-CCASS-04-OG1-N, FR-CCASS-09-SP1-N` | 1.07 | unchanged |
| CRED | `OrderId` | not visible in the cached data; small consumer baskets (72 units / 68 ids) | none | 1.06 | unchanged (kept; I could not prove the ids are real without a query) |
| Firstcry | `OrderId` | not visible; 45 units / 39 ids | none | 1.15 | unchanged (same note) |
| D2C / EBO / Amazon Seller Central / Flipkart | Shopify `#MF…`, POS `#FM…`, Amazon order ids, platform ids | Real order ids | seen | — | unchanged |

## 2–3. Where the rule is applied (same count everywhere)

One function, `unitsAsOrders()` in `src/unitsAsOrders.js` (+ 5 unit tests), applied once where a `/api/bq` payload or a static sales file becomes the page's data (`data` in `App.jsx`) and in the previous-period loader (so ▲/▼ compare like with like):

- `chMap[Blinkit|Zepto|Instamart].orders` = their units; every `orders` next to a units figure inside the three channel objects (totals, daily, states, cities, categories, SKUs) = units; their `prevOrders` = `prevUnits`.
- Amazon: orders = Seller Central orders (FBA + MFN) + Vendor Central units (the same SC orders figure the Amazon tab already used); `amzVC.accounts[].orders` and `amzVC.daily[].orders` = units; daily Amazon orders = SC day orders + VC day units.
- `nOrders` adjusted by the difference; **all-channel AOV = gross inc. GST ÷ the new `nOrders`** (same formula as the server, `blendedAOV`). ASP is gross ÷ units and does not change.
- Readers that needed an explicit change: new Amazon Vendor Central scope (`channelView.js`: VC orders = VC units; Accounts table VC rows show orders = units instead of "—"), old Amazon tab (VC orders = VC units, "0 orders" gone), old-layout order ▲/▼ (see below).
- Orders ⓘ (exact text): "Orders · Vendor Central and quick commerce report units sold, not orders, so units are counted as orders there." — on the Sales Overall, Amazon, Blinkit, Zepto and Instamart Orders tiles, the Overview Orders tile and the Overview channel table's Orders column header.

## 4. Before / after (new layout, 1440 px, from the rendered pages)

Everything else was compared page by page (15 pages × 2 ranges, text of the whole page): **gross, net, returns, units, every other channel and Return analysis are identical**; P&L (Overall, Amazon, Blinkit, Zepto, Instamart, Myntra) identical.

### 1–11 Dec 2026

| Page | Orders | AOV | ASP |
|---|---|---|---|
| Overall (all channels) | 1,17,363 → **1,32,905** | ₹1,961 → **₹1,731** | ₹1,374 (same) |
| Overview row — Amazon | 28,292 → **41,071** | ₹1,927 → **₹1,328** | same |
| Overview row — Blinkit | 2,923 → **5,476** | ₹2,257 → **₹1,205** | same |
| Overview row — Zepto | 599 → **795** | ₹1,457 → **₹1,098** | same |
| Overview row — Instamart | 480 → **494** | ₹1,411 → **₹1,371** | same |
| Amazon tab (Overall view) | 28,292 → **41,071** | AOV (SC) ₹1,263 (same; SC only) | ₹1,294 (same) |
| Amazon · Vendor Central view | **10,456 → 23,568** (old layout "0 → 23,568") | — | ₹1,375 (same) |
| Amazon · Seller Central view | 17,503 (same) | ₹1,263 (same) | ₹1,190 (same) |
| Blinkit tab (live read) | 3,220 → **6,060** | ₹2,269 → **₹1,206** | ₹1,206 (same; = AOV now) |
| Zepto tab (live read) | 657 → **879** | ₹1,470 → **₹1,099** | ₹1,099 (same) |
| Instamart tab | 480 → **494** | ₹1,411 → **₹1,371** | ₹1,371 (same) |
| D2C, EBO, Flipkart, CRED, Firstcry, Myntra, Offline, International | unchanged | unchanged | unchanged |

### 1–30 Nov 2026

| Page | Orders | AOV | ASP |
|---|---|---|---|
| Overall | 3,08,903 → **3,49,974** | ₹1,973 → **₹1,741** | ₹1,319 (same) |
| Overview row — Amazon | 85,486 → **1,19,858** | ₹1,937 → **₹1,382** | same |
| Overview row — Blinkit | 8,606 → **14,782** | ₹2,174 → **₹1,266** | same |
| Overview row — Zepto | 1,714 → **2,197** | ₹1,411 → **₹1,101** | same |
| Overview row — Instamart | 1,439 → **1,479** | ₹1,436 → **₹1,397** | same |
| Amazon tab | 85,486 → **1,19,858** | AOV (SC) ₹1,398 (same) | same |
| Others | unchanged | unchanged | unchanged |

(Blinkit/Zepto tab values differ from their Overview rows on 1–11 Dec because the Overview row comes from the prebuilt file and the tab from the live read — the same source-timing gap as before the change.)

## 5. Consequences to know about

1. **Order ▲/▼ move because the previous period is counted the same new way** (new layout and mobile Overview request it through the same loader). Examples 1–11 Dec: Overall orders ▼ 6.7 % → ▼ 4.1 %; Amazon ▼ 6.6 % → ▲ 0.8 %; Blinkit ▲ 9.0 % → ▲ 17.1 %. Overall AOV ▼ 0.9 % → ▼ 3.5 %.
2. **Old layout and the old Sales "All" view** compare orders and AOV with the server's previous-period order total (`prevOrders`), which was counted the old way and has no per-channel split to redo. Those comparisons are now hidden (shown as "—") instead of showing a false change; the previous-period RTO/CIR ratios that also read `prevOrders` are untouched.
3. **Orders in cross-channel slices are still counted the old way**: the Overall page's per-state, per-city, per-region, per-tier, per-category and per-voucher `orders` come from queries that mix all channels in one count and carry no units per slice (`stateMap`, `cityRows`, `regionRows`, `tierRows`, `catMap`, `voucherMap`…), so VC/QC lines are still counted as lines there. Fixing that needs a query change, which I did not make (stop-and-ask rule).
4. Amazon sub-view ▲/▼ (Seller / Vendor Central tabs of the new layout) compares the sub-view with the whole Amazon previous period (existing behaviour, now more visible: VC orders ▼ 42 %, SC ▼ 57 %). Not changed; needs its own fix.
5. Mobile: the phone Overview and Sales read the same data, so their order counts and AOV change with this by design; the layout does not (see the report for the guard result).
6. P&L, Ads (`ads.channelSalesOrders` for CAC), Customer, Return analysis: not touched.

## NavAI — what must be updated (not done; needs a canary redeploy)

- `docs/PULSE_METRICS.md` — **updated in this commit** (Orders rule, AOV wording, quick-commerce tab note). Its mirror `frido-data-connector/knowledge/PULSE_METRICS.md` must get the same three edits in a connector worktree from `origin/main` (per the NavAI sync rule; not touched here). Item 14i already said "Orders (SC orders + VC units, as the Overview)" — it is now true.
- `frido-data-connector/lib/salesCategorySql.js` (category order counts) and any orders SQL the connector writes from the knowledge: count units for Amazon Vendor Central (`SubChannel` = Vendor Central) and Blinkit / Zepto / Instamart. A query change, so not made here.
- `docs/pulse_test_set.csv` rows that ask for Amazon / quick-commerce orders or AOV (e.g. row 5) — expected values change.
- Remind: NavAI needs a canary redeploy (together with the S3 sheet entries and the "Expected return %" naming edits); merging to `main` does not redeploy the connector.

## Follow-up (decisions of the review)
- Phones keep the new order count (same number on every device). Mobile guard p3: Overview and Sales differ only in the order / AOV figures; the other differing screenshots are anti-aliasing noise (differences spread over the whole page, headers look identical, and my own captures of those pages are byte-identical from run to run).
- Amazon Seller Central / Vendor Central tiles now compare with their own part of the previous period (SC vs SC, VC vs VC), from the previous-period payload's own split; no new query. If a payload has no split, the change is grey with "compared with all of Amazon" in the ⓘ.
- Instamart, CRED, Firstcry: order-id basis still to be confirmed by the owner (state unchanged: Instamart counts units as orders; CRED and Firstcry unchanged). Flipkart and International: unchanged; real ids could not be confirmed from cached data (the app's top-orders list holds only the 20 biggest orders, almost all Vendor Central).

## Confirmed by Suraj (14 Dec 2026)
| Channel | Order count means |
|---|---|
| Amazon Vendor Central | units sold (no real order ids) |
| Blinkit, Zepto | units sold (no real order ids) |
| Instamart | units sold, confirmed by Suraj |
| CRED | real order ids, confirmed |
| Firstcry | real order ids, confirmed |
| Flipkart, International | real order ids, confirmed |
| D2C, EBO, Offline, Myntra, Amazon Seller Central | real order ids |

No further order-count change. The December pace card on the Amazon Seller Central / Vendor Central sub-views compares with SC's / VC's own November (last month's file already has the split, no new query); without the split it would be grey with "compared with all of Amazon" in the ⓘ.
