# Sales regression sweep — new layout vs old layout (Phase D)

Run 13–14 Dec 2026 on `revamp/desktop`, local preview (data server on :3000, read-only, the app's own handlers). Each view loaded fresh (no state carried from a previous tab), 1440 px, rail. Old layout = "Use new layout" off.

## What could and could not be tested — read first

| Item | Status | Why |
|---|---|---|
| D1 range a — 1–11 Dec (default) | **Done** | |
| D1 range b — 6–12 Dec | **Done** (Overall + 11 channel tabs + Return analysis) | |
| D1 range c — 1–30 Nov | **Partly**: Overall, D2C, EBO, Amazon, Flipkart, Myntra, Offline, Return analysis done. **Blinkit, CRED, Firstcry, Instamart, Zepto: not compared** | Live BigQuery login (the gcloud sign-in the preview uses) expired during the run; those tabs returned "API error 500 … invalid authentication credentials" in both layouts |
| D1 range d — 12 Dec single day | **Not run** | same login expiry |
| D1 range e — 25 Nov–5 Dec | **Not run** | same login expiry |
| D2 filters | **Not verified** | The filter sweep ran, but every filter gave exactly the unfiltered numbers in both layouts, so the filters did not take effect in my test harness (the injected filter state was ignored). A result that proves nothing; I am not counting it as a pass. Category/sub-category filters would also need live BigQuery. |
| D3 widths | **Done** | |
| D4 other pages | **Done** | |
| D5 mobile | see bottom | |

To finish d, e, the c tabs and D2: re-authenticate gcloud on this machine (I cannot do that unattended), then re-run. Scripts are in the worktree (`.revamp-sweep.mjs`, `.tmp_sw_ranges.sh`, `.tmp_sw_filters.sh`, untracked scratch).

I do **not** claim the new layout passes ranges d/e or the filters.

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

Overall ₹60.93 Cr gross / ₹43.68 Cr net / 3,08,903 orders — same; AOV ₹1,621 → ₹1,973, ASP ₹1,291 → ₹1,319 (approved). D2C ₹32.33 Cr / ₹22.64 Cr / 1,81,290 — same. EBO ₹3.61 Cr same. Amazon ₹16.56 Cr gross same, orders by S3 design. Flipkart ₹1.17 Cr same, orders 1,616 → 11,433 (design), AOV same. Myntra ₹1.32 Cr same. Offline same. Return analysis: ₹32.33 Cr, RTO 9.2, CIR 6.2, cancel 5.0, exchange 6.3, return 20.4 — all same. Pace box hidden. **Blinkit, CRED, Firstcry, Instamart, Zepto not compared (login expired).**

## Open differences (numbers differ, I did not change anything)

1. **Net revenue ▲/▼ comparison differs between layouts.** Same net revenue, different comparison base. Range a: Overall old −23.2% vs new −5.2%; D2C −10.0% vs −8.8%; EBO −6.9% vs −6.3%; Amazon −25.3% vs −5.2%; Firstcry +3.0% vs +0.4%. Range b D2C net ▼45.9% vs ▼44.6%; EBO ▼10.0% vs ▼11.1%. The new tab uses the Overview's previous-period net; the old per-channel tabs use their own previous-period net. Both are "vs previous period" but they are different calculations. **Need your call which is right; this is a stop-condition difference so I did not change it.** (My comparator is also noisy on the old layout, whose first delta after gross is month-on-month, so the b/c gross-delta differences are not counted here.)
2. **Myntra: 67.32 L (prebuilt file) vs 65.38 L (live read).** On range a, the new Myntra tab and Overall row sometimes show ₹65.38 L / 3,898 orders instead of ₹67.32 L / 4,037 after other tabs were visited in the same session; the old layout kept 67.32 L. Cause is a data-source timing difference (prebuilt `sales-data.json` of 12 Dec has 1 estimated day, a live read has none), not layout code, but I could not fully pin down why the layouts diverge within a session. Parked.
3. **Flipkart / Amazon / Blinkit tab = Overview row** (design S3, listed above). Reported so you know the old tab numbers (Flipkart reported days only; Amazon Seller Central only) no longer appear as the headline.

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
