# Ads fix round — report (15 Dec 2026)

Branch `revamp/desktop`, worktree `C:\wt-revamp`. Local commits only: nothing pushed, nothing on `main` (`main` is still `d10c324c`; the branch has no remote copy). Data read-only, no new SQL, no credential file opened, phone view (<1024 px) unchanged, new layout still behind the admin switch. The NavAI connector folder was not touched.

Commits: `3715d3b5` (F0 spec files) · `9605c74e` (F1/F3/F4 groundwork) · `19a77fc1` (F0 rebuild) · F1/F3 fixes · speed gate docs · `a3861555` (CRED export).

## F0 — rebuilt to the approved mockup v15 (done)
- v15 mockup → `docs/responsive/mockups/ads_desktop_mockup.html`, spec → `docs/responsive/ADS_INTERACTIONS.md` (commit "docs: approved Ads mockup v15 and spec").
- **Is the spend working?** The "ROAS vs breakeven" card and the "Share of spend vs share of sales" card are gone. The section is the takeaway line + the Channels / Platforms table.
  - Overall: "D2C takes 82% of ad spend at 3.9x, just above its 3.69x breakeven; Blinkit, Amazon and Instamart sit well above theirs…". D2C and every channel tab: "26 products spend below their breakeven; <biggest> is the biggest".
- **Channels / Platforms table (v14)**: five columns (Channel · Ad spend · Sales · ROAS vs breakeven · Cost / order) plus ⌄. Sub-lines: neutral grey ▼x% · y% of spend; coloured ▲/▼ vs prev; n orders. ROAS bar with the breakeven tick fixed at 40% (green ≥ +15%, amber 0–15%, red below, hatched "no breakeven"; › when capped). Row click opens Clicks · Impressions · CTR · CPC · Breakeven ROAS (+ "Open <channel> ›" on Overall). ₹0 rows are one muted line. No inner scroll. Real channel logos on Overall; letter tiles for Meta / Google / SP / SB / SD.
- **Campaigns**: no platform name or icon under the name; the name wraps to 2 lines (full name on hover). **Watchlist** rule renamed "Not linked to a product" (display only; the shared config text is unchanged). **Products / Campaigns** cards got "Export CSV ↓" in the footer. KPI sub-lines are one row with ellipsis; D2C revenue sub-line "D2C incl. International". Chart legend "1 – 11 Dec / 20 – 30 Nov", "lowest-spend day". Pacing "▲ x% vs <month>" inline text.
- **Last 6 months**: Overall = stacked chart + table (as v15). Every other tab = single monthly column chart with "Aug · ▲ 38%" labels, the latest month solid + hatched projection, the solid part labelled inside, v15 caption. No table.
- **Every channel tab copies D2C**: same sections, order, cards, tables, spacing and wording. A single-row Platforms table now exists on Flipkart, Myntra, Blinkit, Zepto, Instamart and CRED (CRED: ₹0 row as the muted line, reduced layout otherwise as agreed). Amazon: SP / SB / SD rows + Amazon total.
- **Numbers did not change** — parity re-run below.

Remaining differences from v15 (Overall and D2C, 1440):
1. Tab strip: the build keeps the shared underline tab component used by the approved Sales and P&L builds (v15 draws white pills). D2C has no logo in the tab (no logo asset in the app).
2. D2C row logo on Overall is a letter tile (no Shopify logo asset); Meta / Google rows are letter tiles in v15 too.
3. Daily spend by platform on D2C: v15 draws a Spend / Revenue / ROAS toggle on the D2C chart but ADS_INTERACTIONS.md (and v15's own Overall chart) say ₹ stacked / Share %. Built ₹ stacked / Share % — see Questions.
4. Last-6-months table on Overall uses coloured squares, not logos.
5. Wording that depends on data (campaign counts "Top 100 of 501", product names, "6 estimated days" = 12 in this data) differs because v15 uses sample numbers.

## F1 — Overall speed: breakeven fills in after the page (done)
- The hidden P&L pass starts after first paint (`requestIdleCallback`, 1.5 s cap), not on scroll. ROAS values show at once; the tick, the +x% and the colour fill in when the pass ends. Until then the bar has a light shimmer and a shimmer chip in the same place (no layout shift).
- Result cached per date range for the session, in memory and `sessionStorage` (`src/ads/desktop/adsBeCache.js`). A cached range skips the pass. Tab switches and back are instant (checked: back on Overall in 150 ms, ticks present, no shimmer).
- The pass is guarded: a result is only stored when the loaded daily rows span the requested range (the page can still hold the previous range's rows for a moment).
- Not done: reusing the P&L page's own result. P&L's Overall view does not compute the per-product margins this pass needs, so there is nothing to reuse without changing P&L (see Questions). In-flight requests of the pass cannot be aborted from outside the P&L page; a stale answer is ignored through the range key.

## F2 — screenshots (done) — `C:\wt-revamp-baseline\desktop\`
- `ads_<tab>_<1024|1280|1440|1920>_rail.png` for all 9 tabs (36 files); `ads_<tab>_1440_exp.png` for all 9 tabs (expanded nav). Expanded nav at 1024 / 1280 / 1920 was not captured (time).
- `ads_overall_row_expanded_1440.png`, `ads_d2c_filter_active_1440.png`.
- `ads_compare_<tab>_vs_d2c.png` (tab left, D2C right) for Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED; `ads_compare_overall_vs_mockup.png`, `ads_compare_d2c_vs_mockup.png` (built left, v15 right).
- Differences from D2C beyond the per-tab list: the Daily and Last-6-months bars use the channel's own colour (Flipkart sage, Amazon green, …) where D2C is deep green; the first-row logo is the channel logo. Nothing else (same sections, order, spacing, wording). Zepto / Instamart / Myntra / Blinkit were checked in the screenshots' layout, not pixel by pixel.
- `scrollWidth` equals the window width in all 45 shots (0 overflow).

## F3 — 1024–1279 px (done)
- Below 1280 CTR and CPC are hidden by default in Campaigns (back through Columns ▾). Flags is visible at 1024 with no sideways scroll. Measured at 1024, 1100, 1279: Channels, Watchlist, Campaigns, Products and Last 6 months all have `scrollWidth == clientWidth`. Products needed a minimum Flags width and tighter cell padding below 1280; the Channels / Platforms table fit without changes.

## F4 — campaigns above the tab total (done)
- When the campaigns total is higher than the tab's spend (and no category filter is on), one muted line under the table: "Campaign report is newer than the hourly spend file; totals will match when it catches up." No number changes.

## F5 — breakeven, Ads vs P&L (read-only; no fix) — details in `.tmp_f56_findings.md`
Why Flipkart is 12.75x on Ads and 13.64x on the P&L Flipkart tab (1–11 Dec):
- The formula, returns / cancellation treatment, channel mapping, range and "est." cost fallback are the same (`kpiSummaryOf`, `netRevenueOf`).
- The **data object differs**. The Ads passes read the Ads page's data: `sales-data.json` plus a live `/api/bq` `pnl_margin` phase. The P&L page, for 1–11 Dec, reads the static `pnl-data.json` snapshot (12 Dec 05:26 UTC). For Flipkart the two snapshots agree on orders, gross and ex-GST but not on returns (₹3.53 L in the snapshot, ₹2.99 L live, −15%) or S&D (₹3.23 L vs ₹3.48 L). Lower live returns raise CM1, so Ads' CM1 (₹3.29 L on ₹41.9 L) gives 12.75x and P&L's (≈₹3.07 L) 13.64x.
- Ads' own Flipkart tab also says 12.75x (separate pass, same live data). Swapping only the snapshot's SKU matrix, S&D and sub-category fields into the live response gave 10.69x, so those fields are not the whole gap; I could not split it field by field without editing code.
- To make them identical (not implemented): **A** feed the hidden Ads passes the same source as P&L (`pnl-data.json` / last-month file when the range matches the cached window, `pnl_margin` otherwise); **B** make both live (slower, loses the cache); **C** keep Ads live and label it with the snapshot time. Not tested: that `pnl_margin` and `pnl_detail` agree for ranges outside the cache.

| Channel | Ads 1–11 Dec | P&L 1–11 Dec | Ads 1–30 Nov | P&L 1–30 Nov |
|---|---|---|---|---|
| Overall | not shown on Ads | 4.23x | not shown | 4.32x |
| D2C | 3.69 | 3.74 | 3.79 | 3.79 |
| Amazon | 5.07 | 5.19 | 5.54 | 5.54 |
| Flipkart | 12.75 | 13.64 | 4.20 | 4.20 |
| Myntra | no BE | no BE (no CM1) | no BE | no BE |
| Blinkit | 8.84 | 8.84 | 9.00 | 9.00 |
| Zepto | 4.26 | 4.25 | 4.14 | 4.14 |
| Instamart | 4.37 | 4.37 | 4.36 | 4.36 |
| CRED | no BE | no BE | no BE | no BE |

Local run, no cost sheet (Supabase is not available locally), so every figure is an "est." fallback. November is identical everywhere (settled file); the December gaps are snapshot-vs-live drift and will vary with the age of the hourly file in production.

## F6 — export (done: CSVs only)
- The old Ads page has no Excel export (no xlsx anywhere in `AdsTab`; only three CSV buttons: platform overview, by category, by product). So the new Export menu is CSVs only: Channels / Platforms, Campaigns, Products (or Categories), Daily spend. CRED: Channels and its category / product rows (found and fixed during verification: the CRED menu had two items that did nothing).

## F7 — production-build speed gate (done) — table in `RELEASE_NOTES.md`
Minified `vite build` + `vite preview` (local, nothing deployed), 1–11 Dec, 1440×900. ms: first numbers / fully loaded; calls · MB.

| Page | | Old | New | Old calls·MB | New calls·MB |
|---|---|---|---|---|---|
| Overview | cold | 1226 / 3038 | 1087 / 2699 | 9 · 10.2 | 15 · 14.4 |
| | warm | 1197 / 2829 | 1203 / 2848 | 9 · 10.2 | 15 · 14.4 |
| Sales Overall | cold | 1265 / 1265 | 1200 / 1698 | 3 · 1.7 | 5 · 5.7 |
| | warm | 1281 / 1281 | 1276 / 1751 | 3 · 1.7 | 5 · 5.7 |
| P&L Overall | cold | 2101 / 4733 | 1537 / 4090 | 11 · 14.9 | 11 · 14.9 |
| | warm | 1813 / 4559 | 1540 / 4084 | 11 · 14.9 | 11 · 14.9 |
| Ads Overall | cold | 953 / 1186 | 906 / 3247 | 6 · 4.8 | 10 · 4.9 |
| | warm | 990 / 1176 | 908 / 3159 | 6 · 4.8 | 10 · 4.9 |
| Ads D2C | cold | 1218 / 3273 | 889 / 2881 | 9 · 4.8 | 10 · 4.9 |
| | warm | 967 / 3005 | 895 / 2927 | 9 · 4.8 | 10 · 4.9 |

- **First numbers are not slower anywhere, cold or warm.**
- **Flags:** Ads Overall fully loaded is +2.1 s cold and +2.0 s warm (the old page never loaded breakeven; the new one loads it after the page, 4 extra calls). Warm in the harness is a new tab each time, so the per-tab breakeven cache starts empty; repeat visits in the same tab are instant. **Sales Overall** fully loaded is +0.4 s cold and warm (3 → 5 calls, 1.7 → 5.7 MB) — not caused by Ads, but it breaks "warm must not be slower" and needs a decision before release. Overview warm +19 ms (noise).
- The test bundle is the production one with the dev-only test login switched on (a production build cannot be signed in locally otherwise).
- Pre-release list in `RELEASE_NOTES.md` now has the NavAI step (below). Not done now.

## Final verification
- **Controls (all 9 tabs, 1440):** 181 pass / 0 fail — tab open, KPI → chart (Revenue, ROAS, Ad spend), chart period, table row expand / collapse, Open <channel> ›, Rules ▾, "Show … ›" jump, every campaign and product pill, campaign search / Columns ▾ / sort / Platform / Export CSV, Products ⇄ Categories, product search / sort / Export CSV, Daily ₹ stacked ⇄ Share %, Last 6 months Spend / Revenue / ROAS, Filters (category → note → Clear all), every Export menu item downloads. No console errors.
- **Parity on real data** (1–11 Dec and 1–30 Nov, all 8 non-CRED tabs; CRED separately in the A2 report): spend, ▲/▼, revenue, ROAS, orders, CAC / cost per order, CTR and CPC are identical to the A1–A3 verified builds (16 of 16 checks). The only differences from the old layout remain the documented D1 / D2 orders (Overall 1,30,315 ▼3.9%; Amazon 41,071; Flipkart 3,893).
- **Phone check:** 36 shots vs main `e343f91e`: 22 identical; 12 are the accepted Overview / Sales order and AOV diffs; 2 are live-data drift — `inventory/412x915` (a fresh capture of this branch equals the main control) and `logistics/375x812` (no logistics source differs from main; the page also differs between two runs of the same branch).
- **Tests / lint / build:** 489 pass + 1 known `pnlAccess` failure; `eslint src/ads` clean (App.jsx unchanged at 378 pre-existing problems); `vite build` OK.
- **Width:** `scrollWidth` equals the window width at 1024 / 1280 / 1440 / 1920 for every tab (45 shots) and at 1100 / 1279 for Overall.
- **Main:** `main` = `d10c324c`; no remote copy of `revamp/desktop`; nothing pushed.

## Questions for Suraj (decided safely, carry on)
1. **Daily spend chart toggle on channel tabs.** v15's D2C chart shows Spend / Revenue / ROAS; the spec and v15's Overall chart show ₹ stacked / Share %. Built ₹ stacked / Share % on every tab (needs no new numbers). Say if you want Spend / Revenue / ROAS there.
2. **Sales Overall is slower fully loaded than old (+0.4 s, 3 → 5 calls) on a production build.** Outside Ads; decide before release.
3. **Ads Overall fully loaded +2 s (breakeven).** Kept per your F1 decision (page and first numbers are faster). Option if it matters: only run the pass when the Channels table is on screen or after a click — it was on scroll before and you asked for idle start.
4. **Flipkart / Amazon / D2C breakeven gap Ads vs P&L (F5).** Pick A, B or C above. Until then December ranges can differ by ~1–7% on a channel between Ads and P&L.
5. **Reusing the P&L page's breakeven result (F1)** needs P&L's Overall view to compute per-product margins too; skipped to keep P&L untouched.
6. **Logos**: D2C tab / row logo (Shopify) is not in the app's assets — add the asset or keep the letter tile.
7. **Tab strip style:** kept the Sales / P&L underline tabs instead of v15's pills so the three pages match; say if Ads should use pills.
8. **Expanded-nav screenshots** at 1024 / 1280 / 1920 not captured (1440 done for all 9 tabs).

## NavAI — remember
Nothing in `frido-data-connector/` was changed. Before the release: update the connector mirror of `PULSE_METRICS.md` and `ENDPOINT_MAP.md` (Ads campaign rows are top 50 per platform with the new fields; the new light request `POST /api/bq {adsCampaigns:true,start,end}`), then run the **canary redeploy**. Merging to `main` does not redeploy NavAI.
