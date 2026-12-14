# Sales regression sweep — new layout vs old layout (Phase D)

Run 13–14 Dec 2026 on `revamp/desktop`, local preview (data server on :3000, read-only, the app's own handlers). Each view loaded fresh (no state carried from a previous tab), 1440 px, rail. Old layout = "Use new layout" off.

## Status (updated 14 Dec, after gcloud sign-in was renewed)

All of D1, D2, D3, D4, D5 now run. Everything below was run with real data, read-only, through the app's own handlers. Two harness mistakes of mine were found and fixed on the way, so earlier numbers in the first version of this report were partly wrong:
- My local data cache ignored the filters (it keyed on the date range and phase only), so the first "filter sweep" returned unfiltered data. Fixed (scratch file only); the filter results below are all from the fixed server.
- Filters are cleared when you switch channel tabs (both layouts), so each tab is now opened fresh and the filter applied through the Filters panel on that tab.
BigQuery "rate limit exceeded" (my user quota) interrupted some runs; the local data server now retries.

Reading guide: **same** = equal to the old layout. **approved** = differs by a rule you approved. **design** = tab shows the Overview row. **OPEN** = needs your decision (nothing changed).

## Results by range (headline gross / net / orders / AOV / ASP / return %)

Legend: **same** = equal to the old layout. **approved** = differs by a rule you approved. **design** = differs because a channel tab now shows the same row as the Overview channels table (S3). **OPEN** = unexplained, needs your decision.

### a — 1–11 Dec 2026

| Tab | Gross | Net | Orders | AOV | ASP | Return % | Notes |
|---|---|---|---|---|---|---|---|
| Overall | same ₹23.01 Cr | same ₹16.93 Cr | same 1,17,400 | approved ₹1,574 → ₹1,961 | approved ₹1,216 → ₹1,374 | same 17.7% | all-channel AOV/ASP |
| D2C | same ₹12.56 Cr | same ₹8.85 Cr | same | same ₹1,686 | same | same 20.8% | |
| EBO | same | same | same 2,470 | same | same | same 6.9% | |
| Amazon | same ₹5.45 Cr | same ₹3.84 Cr | design 17,503 → 28,292 | design ₹1,263 → ₹1,240 | tile removed (not in new KPI set) | no tile in new (old 21.3%) | old = Seller Central only; new = the Overview row |
| Flipkart | design ₹46.42 L → ₹46.60 L | design | design 1,775 → 3,893 | design ₹2,615 → ₹1,197 | design | no tile in new | new includes 12 estimated days (badge + ⓘ added in fix 5) |
| Blinkit | same ₹73.07 L | same | same 3,220 | same | same | – | (the old "MRP" gross variant is the same figure) |
| CRED, Firstcry, Instamart, Zepto, Offline | same | same | same | same | same | same | |
| Myntra | same ₹67.32 L | same | design 4,037 | same | same | – | see OPEN 2 |
| Return analysis | same ₹12.56 Cr | – | – | – | – | same 11.9% booked | RTO 2.8, CIR 3.7, cancel 5.4, exchange 3.8 all same; ▲/▼ differ by rule (relative % → points) |

Pace box: shows on Overall and D2C ("December pace ₹…", range starts on the 1st and sits in the current month). Correct.

### b — 6–12 Dec 2026

Gross, net and order counts are the same on every tab. Overall AOV ₹1,637 → ₹2,188 and ASP ₹1,294 → ₹1,483 (approved all-channel definition). Return % same (Overall 16.9, D2C 20.5, EBO 8.4). Return analysis: revenue ₹6.18 Cr, RTO 1.4, CIR 1.5, cancel 5.5, exchange 2.2, return % 8.4 — all same. Amazon/Flipkart/Myntra order counts follow the same S3 design differences as in range a. **Pace box hidden** (range does not start on the 1st), as intended; the "Today is partial…" note appears instead.

### c — 1–30 Nov 2026

All 12 tabs compared. Gross, net, orders, AOV, ASP and return % are **same** on every channel tab: Overall ₹60.93 Cr / ₹43.68 Cr / 3,08,903 orders; D2C ₹32.33 Cr / ₹22.64 Cr / 1,81,290; EBO ₹3.61 Cr; Amazon ₹16.56 Cr; Flipkart ₹1.17 Cr / 11,433 orders / AOV ₹1,022 (both layouts); Blinkit ₹1.87 Cr / 8,606; CRED ₹23.17 L / 2,668; Firstcry ₹1.25 L / 97; Instamart ₹20.67 L / 1,439; Zepto ₹24.19 L / 1,714; Myntra ₹1.32 Cr; Offline ₹3.38 Cr. Only Overall AOV/ASP (approved: ₹1,621 → ₹1,973, ₹1,291 → ₹1,319) and Amazon orders (see "Order counts") differ. Return analysis: ₹32.33 Cr, RTO 9.2, CIR 6.2, cancel 5.0, exchange 6.3, return 20.4 — same. Pace box hidden. (The "Flipkart orders 1,616 vs 11,433" in the first version of this report was a mistake in my comparison script; both layouts show 11,433.)

### d — 12 Dec 2026 (single day)

Gross/net/orders same on Overall (₹1.32 Cr / ₹98.83 L / 6,432), D2C, EBO, Amazon, Blinkit, CRED, Firstcry, Instamart, Zepto, Offline; Overall AOV/ASP approved. Return analysis same (₹75.02 L, cancel 4.4%). Pace box hidden; the page says "Today is partial, so the change vs the previous period is hidden" and shows "—" instead of ▲/▼.
- **OPEN — Flipkart (and Myntra) on 12 Dec**: the old Flipkart tab shows ₹1.25 L / 21 orders / net ₹0 (an estimate for the day); the new tab and the Overview show ₹0 / 0 orders, i.e. no Flipkart row. Myntra: both ₹0. Also cosmetic: the new Flipkart tab says "incl. 12 estimated days" and "Data available till 6 Dec; the last 12 days are estimates … (₹0 of ₹0)" on a one-day range. The 12 is the number of estimated days in the data, not in the range.

### e — 25 Nov – 5 Dec 2026

All channel tabs same: Overall ₹27.2 Cr gross / ₹19.73 Cr net / 1,45,515 orders (AOV/ASP approved), D2C ₹16.56 Cr, EBO ₹1.44 Cr, Amazon ₹5.69 Cr, Flipkart ₹47.3 L (orders by design), Blinkit ₹66.77 L, CRED ₹2.85 L, Firstcry ₹73.3 K, Instamart ₹8.07 L, Zepto ₹9.23 L, Myntra ₹58.0 L, Offline ₹1.58 Cr. Return analysis same (₹16.56 Cr, RTO 6.2, CIR 6.4, cancel 5.4, exchange 6.2, return 18.0). Pace box hidden.

## D1 — December pace box

Shown only when the range starts on the 1st and lies in the current month: visible on range a (1–11 Dec); hidden, with no invented projection, on b, c, d, e. Correct.

## Open differences (numbers differ, nothing changed)

1. **Net revenue ▲/▼ — decided: use the Overview method (the new one). What the old base is:** the old Overall and channel tabs compare this period's net (after cancellations, RTO, CIR and returns, ex GST) with the previous period's `prevExcRev` = `SUM(SellingPrice_Exc_GST)` — gross ex GST with **nothing deducted** (no cancellations, RTO, CIR, returns). Check on 1–11 Dec: previous gross ₹24.88 Cr; new base (net) ₹17.85 Cr = 71.7% of previous gross; old base = ₹16.93 Cr ÷ (1 − 23.2%) = ₹22.04 Cr = 88.6% of previous gross (≈ 1/1.12, i.e. just the GST taken out). So the live page compares a net with a gross-ex-GST and always reads too negative (Overall −23.2% old vs −5.2% new; D2C −10.0% vs −8.8%; EBO −6.9% vs −6.3%; Amazon −25.3% vs −5.2%). Added to BACKLOG ("live Sales page overstates the net ▲/▼; fixed by the revamp").
2. **Myntra 67.32 L vs 65.38 L**: data-source timing (prebuilt file has 1 estimated day, a live read has none). Parked; BACKLOG: re-check on a real deployment.
3. **Flipkart on 12 Dec** — see range d.
4. **Amazon net under geography filters** — see Filters.
5. **D2C MyFrido / Mobility sub-tabs** and **Amazon Seller Central / Vendor Central net** — see "Sub-tabs".
6. **Orders** — see "Order counts" (Amazon includes Vendor Central dummy line ids).

## Order counts (read-only, existing data)

**Flipkart.** 1–30 Nov (range c): old tab = new tab = 11,433 orders, ₹1.17 Cr, AOV ₹1,022 — consistent (1.17 Cr ÷ 11,433). The "1,616" I reported earlier was my script reading the wrong number. The real difference is on 1–11 Dec (range a): old tab ₹46.42 L, 1,775 orders, AOV ₹2,615; new tab ₹46.60 L, 3,893 orders, AOV ₹1,197. From the data file: 1,775 = real orders (₹21.28 L reported gross, AOV ₹1,199); the last 12 days are 7-day rolling **estimates**: 2,118 estimated orders and ₹25.32 L estimated gross. Old tab = gross including the estimate ÷ real orders only (₹46.42 L ÷ 1,775 = ₹2,615, an inflated AOV). New tab = real + estimated orders (1,775 + 2,118 = 3,893) over the same gross, so AOV is consistent (₹1,197) and equals the Overview row. Units: 4,070 (real 1,862 + estimated). So the new count is "orders incl. estimated"; the badge now says "incl. N estimated days".

**Amazon.** 1–11 Dec: Overview row and new tab 28,292 vs old tab 17,503 (Seller Central only). Breakdown: SC FBA 16,658 + MFN 845 = 17,503 (the SC total in the payload is 17,836 because it also counts ~333 orders with no fulfilment type and ~₹10 K revenue). The remaining **10,456** (28,292 − 17,836) are Amazon rows that are not Seller Central, i.e. Vendor Central (and any Amazon International rows). The code comment in `api/_bq.js` says Vendor Central rows carry **a dummy OrderId per line (AVC######)**, so these are PO/invoice **lines**, not customer orders: VC reports 23,568 units ordered across 4 accounts (ETrade 9,943, CocoBlue 12,988, AmazonNow 613, RetailEZ 24) for ₹3.24 Cr, so ~2.25 units per "order". **This is the case you asked me to stop on: the Overview row counts something that is not orders** (customer orders are 17,503; the other ~10,456 are Vendor Central lines). Same number on the old Overall page (Overall orders 1,17,363 are the same in both layouts), so Overall orders, Overall AOV (₹1,961 new, which divides all-channel gross incl. VC by those counts) and the Amazon row AOV (₹1,927) all include them. Not changed. BACKLOG entry added; decision needed: show Amazon orders as SC-only, or label VC lines separately.
- **Amazon AOV (SC) vs Accounts total — fixed** (commit `0e6928d7`): the tile divided Seller Central gross by 17,836 (₹1,240) and the Accounts total row by 17,503 (₹1,263). Presentation difference only; the tile now uses FBA+MFN orders like the Accounts total and the old page → ₹1,263 on both (the 333 extra orders carry ~₹10 K revenue, so 17,503 is the right denominator).

**Every channel's order count on the Overview row (1–11 Dec, prebuilt file):** D2C 74,481 (distinct order ids, India sub-channels), EBO 2,470 (POS bills), Amazon 28,292 (see above), Offline 377 (B2B/stockist invoices, AOV ₹48,543), Myntra 4,037 (includes 1 estimated day: 415 orders on 11 Dec), Blinkit 2,923, Flipkart 3,893 (1,775 real + 2,118 estimated), Zepto 599, Instamart 480, Firstcry 39, CRED 68 — all `COUNT(DISTINCT OrderId)` from the sales fact table per channel. Only Amazon (Vendor Central dummy line ids), Flipkart (estimated orders) and Myntra (1 estimated day) are not plain order counts; for Blinkit/Zepto/Instamart/Offline I cannot tell from here what one OrderId represents (units per order 1.9 / 1.3 / 1.0 / 3.1), so I did not judge them. The prebuilt file's Blinkit (₹65.98 L, 2,923) and Zepto (₹8.73 L, 599) rows are older than the live read the channel tabs show (₹73.07 L, 3,220 and ₹9.66 L, 657): same data-source timing as Myntra.

## D2 — Filters through the Filters panel

Each filter applied by clicking the panel (category, sub-category, region, city tier, state, city), on each tab opened fresh, 1–11 Dec. The request did change each time (e.g. `{"phase":"fast","region":"West"}`) and the numbers changed. The old layout's panel has only Category / Sub-category / SKU / Product launch; Region, City tier, State, City exist only in the new panel. For those, the old layout reference is the same filter loaded into the old page's state (the old page applies it the same way). All numbers below are gross; "same" = identical to the old layout.

| Filter | Overall | D2C | EBO | Amazon | Flipkart |
|---|---|---|---|---|---|
| Category = Footwear (both through the panel) | ₹6.18 Cr same | ₹3.33 Cr same | ₹17.16 L same | ₹1.86 Cr same | ₹27.2 L same (orders/AOV by design) |
| + Sub-category = Cloud Comfort Arch Support Slippers | ₹1.62 Cr same | ₹73.0 L (old) vs ₹73.1 L (new) — 0.07% | ₹2.67 L same | ₹71.6 L same | ₹7.08 L vs ₹7.10 L |
| Region = West | ₹5.48 Cr same | ₹4.06 Cr same | ₹25.67 L same | ₹63.0 L same | ₹10.9 L same |
| City tier = Tier I | ₹7.54 Cr same | ₹5.12 Cr same | ₹42.0 L same | ₹1.01 Cr same | ₹11.7 L same |
| State = Maharashtra | ₹5.32 Cr same | ₹2.95 Cr same | ₹22.62 L same | ₹47.88 L same | ₹7.65 L same |
| City = MUMBAI | ₹0 (all tabs, both layouts) — see 2 | ₹0 | ₹0 | ₹0 | ₹0 |
| Footwear + West | ₹1.50 Cr same | ₹1.16 Cr same | ₹2.23 L same | ₹9.26 L same | ₹6.39 L same |
| Pillows + Karnataka + Tier I | ₹30.22 L same | ₹19.04 L (new) vs ₹18.98 L (old) — 0.3% | ₹55.6 K same | ₹1.00 L same | ₹20.6 K same |

Net revenue, orders, AOV, ASP and return % match too except as listed below (Overall AOV/ASP: approved; Flipkart/Amazon orders and AOV: design).
1. **OPEN — Amazon net under geography/sub-category filters differs while gross is the same** (new tab = Overview row): Region West ₹48.47 L old vs ₹42.86 L new; Tier I ₹76.94 L vs ₹69.35 L; State Maharashtra ₹36.83 L vs ₹32.40 L; Footwear + West ₹6.95 L vs ₹6.55 L; Pillows/Karnataka/Tier I ₹69.5 K vs ₹63.2 K. With no filter the two agree (₹3.84 Cr). Likely the Overview-row net handles Vendor Central (which has no geography) differently from the old tab. Not changed.
2. **City filter returns ₹0 everywhere (both layouts)**: the City list shows upper-case names (MUMBAI) but the query matches the exact spelling "Mumbai" (`COALESCE(pm.City_L1, cm.City_L1, u.City) = 'x'`); I checked the same request directly: `city=MUMBAI` → ₹0 / 0 orders, `city=Mumbai` → ₹2.84 Cr / 9,766 orders. The city control exists only in the new layout, so this is a new-layout bug (the fix is either mapping the list to the stored spelling or an UPPER() compare in the query — the second is a SQL change, so I left it).
3. **Overall return % is wrong under any filter (both layouts)**: it divides the unfiltered returns by the filtered gross — Footwear 30.7%, Footwear + West 92.1%, sub-category 75.4%, Pillows + Karnataka + Tier I 381.3%. Same in the old layout, so not a regression, but it is visible now that the new panel makes combined filters easy.
4. Small drifts (D2C sub-category ₹73.0 vs ₹73.1 L, combo 2 ₹18.98 vs ₹19.04 L) appear where the new layout sends extra requests (10–15 instead of 4) and the data was read minutes apart; I did not chase these (≤0.3%).
5. Filters are cleared when you switch channel tab (both layouts).

## Sub-tabs (1–11 Dec, unfiltered)

- **OPEN (new-layout bug) — D2C MyFrido and Mobility sub-tabs show the whole-D2C numbers.** Old: MyFrido ₹11.74 Cr / 74,300 orders, Mobility ₹81.34 L / 199 orders / net ₹34.47 L. New: both show ₹12.56 Cr / 74,481 orders / net ₹8.86 Cr (the D2C total); clicking the sub-tab changes the URL and the filter but not the headline numbers (I clicked through it, waited 25 s each). Return % is only slightly different. Not changed (needs the old per-sub calculation, which is more than a layout fix).
- **OPEN — Amazon Seller Central / Vendor Central net split differs; gross same.** SC: ₹2.21 Cr gross both; net ₹1.67 Cr old vs ₹1.96 Cr new. VC: ₹3.24 Cr gross both; net ₹2.16 Cr old vs ₹1.87 Cr new. The sum is the same (₹3.84 Cr). The new SC net uses the SC net before the estimated returns, and VC is taken as the remainder. Orders: SC 17,503 both; VC 10,456 (new, the dummy line ids above).

## Differences that are by rule (not bugs)

- Overall AOV and ASP use all channels (approved).
- Return % ▲/▼ now in points; old layout used relative % (D2C Return % ▲50.5% old vs ▼0.3 pt new on range a).
- Return % is labelled "Expected return %" (fix round 1); Return analysis says "Return % booked so far".
- International tab: old has a tiny text, new a "calculation pending" card.
- Amazon: new KPI set is SC gross / VC gross / Orders / AOV (SC); the old ASP and Returns % tiles are not shown.

## D3 — widths (range c, new layout, rail and expanded, Overall + D2C + Amazon + Flipkart + EBO)

1024, 1366, 1920 × rail/expanded = 30 views. `scrollWidth == window` on all 30; 0 console errors. Screenshots `sweep_w<width><r|e>_new_<tab>_<width>_<rail|exp>.png` in `C:\wt-revamp-baseline\desktop\`.

**Bug found and fixed** (commit `1621e4af`): at 1024 px with the sidebar expanded, the headline KPI label "EXPECTED RETURN %" was cut off (my fix-round rename made it longer). The label now wraps to two lines (taller by one line under 1500 px). Re-captured: not clipped.

Marketing table ROAS column clip at 1024 expanded (Overview): noted earlier as pre-existing; not re-checked tonight, still parked.

## D4 — other pages with the new layout on (1366 px, `?as=admin`)

P&L, Ads, Inventory, Customer, Documents, NavAI, Inbox, Profile, Overview: opened, no page overflow, 0 console errors, header present (NavAI uses its own full-screen layout, no header, same as before). Date control visible on P&L, Ads, Customer, Inbox, Overview (the others do not have one). The preview only has data for the Sales APIs, so these pages show their empty/loading states; the per-tab audits (PNL/ADS/INVENTORY/LOGISTICS/CUSTOMER_DESKTOP_AUDIT.md) cover them with data.

Logistics: console shows "Maximum update depth exceeded" (many times). **It happens with the new layout off too**, so it is not the new shell; it is most likely the local preview having no logistics API. Not investigated further. Worth a look on a real deployment.

## D5 — mobile

Phone guard (6 pages x 6 sizes) against control commit e343f91e: 36/36 identical. First pass showed 3 differences (logistics, pnl, sales at 390x844); re-captures of the new build were stable, pnl then matched the control, and re-capturing the control itself for logistics and sales matched the new build (the first control capture had drifted). No phone change.
