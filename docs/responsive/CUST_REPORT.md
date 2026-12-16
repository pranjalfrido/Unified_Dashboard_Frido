# Customer desktop revamp — report (Intelligence + Support)

Branch `revamp/desktop`, worktree `C:\wt-revamp`, local commits only (last code commit `349f3f8f`). `main` is still `d10c324c`; nothing pushed. No new SQL, queries or API calls; `api/customer*.js`, `public/customer-data.json` and its rules untouched. Phone view (<1024 px) unchanged. New layout only behind the admin "Use new layout" switch. NavAI connector code untouched.

## 1. What was built
- **Intelligence**: new frame (`src/customer/frame/CustomerFrameV2.jsx`, Intelligence | Support switch), six tabs (Overview, Acquisition, Retention, Purchase behaviour, Segments & RFM, Spend & discounts), watchlist, "What stands out" lines from config rules (`customerInsightRules.js`, `intel/intelInsights.js`), all CSS under the `xu-` prefix.
- **Support**: section bar, headline tiles, sections, support rules (`supportInsightRules.js`, `support/supportInsights.js`), `compact` tables for the Detailed KPI matrix, drivers and TTR.
- **Verification-round fixes**: Support body was still old layout in the real app (`v2` prop missing in `App.jsx`); inner scroll in cross-sell, KPI matrix, drivers and TTR tables at 1280+; RFM and purchase-frequency label overlaps; raw "2026-10 cohort" text; and three parity gaps (Google ad spend value, repurchase buyer counts, exact customers-analysed count).
- **Suraj's two decisions**: (1) TTR card has a measure switch (Created · Resolved · Pending · Avg TTR), resolver groups as rows, all periods plus "vs prev" columns, fits at 1280 with no sideways scroll; numbers unchanged; Export still writes the full table. (2) Chat first-reply target stays 15 min (single config source); tile sub-line "target 15 min"; 40 s only as the SLA threshold; insight wording "Chat agent first reply takes X against a 15 min target; only Y% of chats are answered within 40 s." `CUST_INTERACTIONS.md` updated.

## 2. Layout / scroll matrix (1024, 1280, 1440, 1920 × rail / expanded sidebar; all six Intelligence tabs, Support with every accordion open)
- Page scrollWidth equals window width at every width. Console errors: none.
- From 1280 up: no inner scroll on any table or card.
- 1024 only (allowed): pill strips scroll; cross-sell table 942 > 858/690; retention heatmap 835 > 690 (expanded); Support expanded body 875 > 784 and one table 824 > 686.
- Screenshots in `C:\wt-revamp-baseline\desktop\`: 64 `cust_<page>_<tab>_<width>_<rail|exp>.png`, plus 7 `cust_compare_*_vs_mockup.png` at 1440 (Intelligence overview, acquisition, retention, purchasebehaviour, segmentsrfm, spenddiscounts; `support_default`). Built is on the left, mockup on the right.

## 3. Remaining differences from the mockup (from the compare images)
- Data: built shows 1–11 Dec against the mockup's 20–30 Nov sample; Support counts come from the cached response (2,755 / 2,603 depending on cache), so numbers differ from mock text.
- Overview: fewer "What stands out" lines (thresholds); header status shows no build time; chart/legend a little smaller.
- Acquisition: only one "stands out" line on an 11-day range (CAC-step rule and weekday rule need more history, weekday needs ≥14 days). Keeps today's separate "Spend and CAC" card, so the layout is one full-width card plus a pair instead of two pairs. In-card callouts missing on New-vs-returning, Day-of-week, Spend-and-sales.
- Retention: heatmap shows all cohorts (incl. M0 and open rows) at full height; month names instead of "24-02".
- Purchase behaviour: extra "Buyers" column; cross-sell panel sits beside the table at 1440 rail/1536 expanded/1920 and stacks at 1280 and 1440 expanded.
- Segments: RFM list names can wrap; "L" abbreviations in tiles ("14.95 L" vs mock "14.94 L" is data).
- Spend & discounts: chart is its own card (mock puts it inside the headline card); no in-card callout on Discount by category.
- Support: "What stands out" is a single column list (mock: 2-column cards); leaderboard shows an agent table; first Detailed KPI accordion open by default (mock: collapsed).

## 4. Click-through (every control)
- **Intelligence: 61/61 pass.** Two first-run FAILs (Export for Retention heatmap and Daily KPIs) were script artefacts of the menu toggling; both PASS when retested alone. Covers all six sub-tabs, every toggle and tile (cross-sell Lift/Rate %/Count and Category/Sub-category, heatmap Customers/Sales and %/Count, 6/12/24/36 months, new-vs-returning, day of week, spend-and-sales metrics, discount distribution and category metrics, Daily/Weekly/Monthly), watchlist links, Rules popover, 24/24 ⓘ popovers, date control, five Export items (CSVs valid), switch to Support and back.
- **Support: 46/46 pass.** Seven section pills, tiles, Daily/Weekly/Monthly, FRT channel toggle, leaderboard Voice, Detailed KPIs period and %/Count, Pending "Show all", four watchlist links, Rules, 15/15 ⓘ, six Export items (All tables 205 rows, Detailed KPIs 119, TTR 56, Volume drivers 30, Pending parent 23, child 22), switch back. One ⓘ count of 9/10 was a scroll-into-view artefact; all 15 pass individually.

## 5. Parity on real data (old layout vs new, token multiset, cached read-only data)
- **Intelligence, 1–11 Dec and 1–30 Nov, all six tabs.** Missing in new: axis ticks, ISO date fragments, K/L/Cr abbreviations of the same values, heatmap columns beyond M12 (new default 12 months; old showed 14), merged duplicate mentions, and the old day-of-week line "Sun peaks at 5,392/day — 62% above avg" (new rule needs ≥14 days). Genuine omissions found and fixed: Google spend, repurchase buyers, exact customers-analysed count. The "this month" run was last done before the final small edits; "last month" ran after.
- **Support, Daily / Weekly / Monthly.** Only duplicate-mention removals (tile sub-lines, "Previous 1.1h" now "target 15 min"), ISO dates, axis ticks. Limitation: the cached Weekly/Monthly responses hold a single day, so those totals equal the day. "Last 3 months" Detailed KPIs is not cached locally (error card here, works live).

## 6. Insight lines, verbatim (read from the rendered page)
**INTEL this month (1–11 Dec 2026) › Overview › What stands out**
- Gross sales fell 9.6% to ₹12.56 Cr.
- Spend is almost all Meta: ₹2.86 Cr of ₹2.87 Cr. Google fell 75.0%.
- LTV:CAC is 3.72x on revenue but 1.30x on a 35% margin.

**INTEL this › Overview › in-card lines**
- (none)

**INTEL this month (1–11 Dec 2026) › Acquisition › What stands out**
- Payback is 9.2 months at a 35% margin.

**INTEL this › Acquisition › in-card lines**
- Average CAC ₹631; efficient below ₹528, costly above ₹733.

**INTEL this month (1–11 Dec 2026) › Retention › What stands out**
- Retention drops below 2% at M5 (2.0%): most customers are gone within 4 months.
- The latest complete cohort, Oct 2026 (1,13,646 customers), kept 5.1% in month 1, in line with the 12-cohort average of 5.4%.
- Cohorts grew 291.2% (29,051 → 1.14 L customers) while month-1 retention stayed between 3.6% and 7.0%.
- 22.93 L customers have not ordered for 90+ days, 83% of the base.
- The Nov 2026 cohort has not finished its first month, so it is shown faded and left out of the cohort-quality lines.

**INTEL this › Retention › in-card lines**
- (none)

**INTEL this month (1–11 Dec 2026) › Purchase behaviour › What stands out**
- 73.4% of customers have ordered only once; 35% of repeaters come back within 30 days.
- Best bundle pairs: Cushions → Other 2.55x, Orthotics → Footwear 2.12x (18,478 customers), Orthotics → Personal Care 2.03x (3,124 customers).
- 2.98 L customers are due to repurchase now; Orthotics (69,899) and Pillows (58,201) lead.
- AOV grows 30.0% from the 1st to the 6th+ order.

**INTEL this › Purchase behaviour › in-card lines**
- Quick 35% within 30 days
- One-time 73.4% of customers
- Growth +30.0% by the 6th+ order

**INTEL this month (1–11 Dec 2026) › Segments & RFM › What stands out**
- 10.94 L customers (73.2%) are in win-back segments, holding ₹202.26 Cr of 12-month revenue.
- 42,824 customers in Cannot lose them hold ₹31.41 Cr: they used to be your best buyers.
- Champions and Loyal are 3.0% of customers but 9.8% of revenue.
- 3.02 L Recent users (20.2%) are the group to nudge toward a second order.

**INTEL this › Segments & RFM › in-card lines**
- 22.93 L customers have been inactive for 90+ days; Hibernating alone holds ₹161.64 Cr of revenue.

**INTEL this month (1–11 Dec 2026) › Spend & discounts › What stands out**
- 64.3% of orders used a discount, averaging 7.5% off (₹144 an order).
- Discounted orders average ₹1.64 K against ₹1.25 K at full price; repeat rate is higher for discounted first orders (27.9% vs 23.1%).
- Most discounted: Cushions (80.2% of orders), Pillows (79.7% of orders), Mobility (77.8% of orders).
- AOV is highest in the 10–20% discount band (₹2.78 K).

**INTEL this › Spend & discounts › in-card lines**
- (none)

**INTEL last month (1–30 Nov 2026) › Overview › What stands out**
- Gross sales fell 1.6% to ₹32.33 Cr. Daily sales rose from about ₹1.08 Cr to ₹1.48 Cr a day from 24 Nov.
- Ad spend fell faster than sales (▼3.3%), so ROAS rose to 3.91x and CAC fell to ₹641.
- Spend is almost all Meta: ₹7.26 Cr of ₹7.34 Cr. Google fell 1.4%.
- LTV:CAC is 3.57x on revenue but 1.25x on a 35% margin.

**INTEL last › Overview › in-card lines**
- (none)

**INTEL last month (1–30 Nov 2026) › Acquisition › What stands out**
- Payback is 9.6 months at a 35% margin.
- Sunday is the best day to acquire: 4,812 new customers a day, 20% above the weekday average.
- New customers are 69.4% of buyers, up 1.6 pts on the previous period.

**INTEL last › Acquisition › in-card lines**
- Average CAC ₹630; efficient below ₹542, costly above ₹718.

**INTEL last month (1–30 Nov 2026) › Retention › What stands out**
- Retention drops below 2% at M5 (2.0%): most customers are gone within 4 months.
- The latest complete cohort, Sep 2026 (1,06,224 customers), kept 5.4% in month 1, in line with the 12-cohort average of 5.4%.
- Cohorts grew 265.6% (29,051 → 1.06 L customers) while month-1 retention stayed between 3.6% and 7.0%.
- 22.61 L customers have not ordered for 90+ days, 83% of the base.
- The Nov 2026 cohort has not finished its first month, so it is shown faded and left out of the cohort-quality lines.

**INTEL last › Retention › in-card lines**
- (none)

**INTEL last month (1–30 Nov 2026) › Purchase behaviour › What stands out**
- 73.5% of customers have ordered only once; 35% of repeaters come back within 30 days.
- Best bundle pairs: Cushions → Other 2.55x, Orthotics → Footwear 2.12x (18,478 customers), Orthotics → Personal Care 2.03x (3,124 customers).
- 2.99 L customers are due to repurchase now; Orthotics (73,850) and Insoles (53,928) lead.
- AOV grows 30.0% from the 1st to the 6th+ order.

**INTEL last › Purchase behaviour › in-card lines**
- Quick 35% within 30 days
- One-time 73.5% of customers
- Growth +30.0% by the 6th+ order

**INTEL last month (1–30 Nov 2026) › Segments & RFM › What stands out**
- 10.83 L customers (73.5%) are in win-back segments, holding ₹199.72 Cr of 12-month revenue.
- 41,932 customers in Cannot lose them hold ₹30.65 Cr: they used to be your best buyers.
- Champions and Loyal are 3.0% of customers but 9.8% of revenue.
- 2.89 L Recent users (19.6%) are the group to nudge toward a second order.

**INTEL last › Segments & RFM › in-card lines**
- 22.61 L customers have been inactive for 90+ days; Hibernating alone holds ₹159.89 Cr of revenue.

**INTEL last month (1–30 Nov 2026) › Spend & discounts › What stands out**
- 63.2% of orders used a discount, averaging 7.2% off (₹148 an order).
- Discounted orders average ₹1.75 K against ₹1.29 K at full price; repeat rate is higher for discounted first orders (27.8% vs 23%).
- Most discounted: Pillows (82.8% of orders), Cushions (82.2% of orders), Covers (81.2% of orders).
- AOV is highest in the 10–20% discount band (₹2.98 K).

**INTEL last › Spend & discounts › in-card lines**
- (none)

**SUPPORT Daily (clock 12:00 IST) › What stands out**
- Contacts per order rose 62% to 0.57, but contacts fell 8.4%: the jump is fewer orders (4,838 vs 8,572 on Fri 4 Dec).
- Chat agent first reply takes 42.8m against a 15 min target; only 1.3% of chats are answered within 40 s.
- Social media first replies within 10 min fell 27.3 pts to 55.5% (within 15 min 56.3%).
- 1,239 tickets are pending over 8 days (900 parent, 339 child), most in CS Voice - Inbound / Blended.

**SUPPORT Daily (clock 12:00 IST) › in-card callouts**
- Top volume driversdispositions · last 7  ▸ RisingDelay Delivery ▲116% · BIC ▲52% · Feedback ▲33% BiggestOrder Status Query 11.4 per 100 orders
- Agent first responsebusiness hours ▸ Target15 min for chat · now 42.8m
- SLA attainmentbar = Fri 11 Dec · tick =  ▸ WorstChat 0.6% within 20 s · Social ▼27.3 pts
- Answered vs missed by hour11 Dec → 11 De ▸ Most missed13:00 (20) · 10:00 (19) · 12:00 (17)
- Contact heatmapweekday × hour (IST) · 4  ▸ BusiestMon 11:00–12:00, 533 interactions
- Orders vs interactionsShopify D2C orders ▸ Why ITO jumpedorders fell from 8.9K (Sun 6 Dec) to 4.8K
- Parent tickets4,754 pending · created in ▸ Oldest loadCS Voice - Inbound / Blended 293 over 8 days · Frido X-Squad 65 at 15d+
- Child tickets2,449 pending · by the grou ▸ Oldest loadWarehouse - Reverse Pickup 171 over 8 days · Backend - Refund/UTR 44 at 15d+

**SUPPORT Daily (clock 10:00 IST, before the 11:00 rebuild) › What stands out**
- Yesterday's support data is partial until the 11:00 IST rebuild; its changes are shown in grey and may move.
- Contacts per order rose 62% to 0.57, but contacts fell 8.4%: the jump is fewer orders (4,838 vs 8,572 on Fri 4 Dec) (partial day).
- Chat agent first reply takes 42.8m against a 15 min target; only 1.3% of chats are answered within 40 s (partial day).
- Social media first replies within 10 min fell 27.3 pts to 55.5% (within 15 min 56.3%) (partial day).

**SUPPORT Daily (clock 10:00 IST, before the 11:00 rebuild) › in-card callouts**
- Top volume driversdispositions · last 7  ▸ RisingDelay Delivery ▲116% · BIC ▲52% · Feedback ▲33% BiggestOrder Status Query 11.4 per 100 orders
- Agent first responsebusiness hours ▸ Target15 min for chat · now 42.8m
- SLA attainmentbar = Fri 11 Dec · tick =  ▸ WorstChat 0.6% within 20 s · Social ▼27.3 pts
- Answered vs missed by hour11 Dec → 11 De ▸ Most missed13:00 (20) · 10:00 (19) · 12:00 (17)
- Contact heatmapweekday × hour (IST) · 4  ▸ BusiestMon 11:00–12:00, 533 interactions
- Orders vs interactionsShopify D2C orders ▸ Why ITO jumpedorders fell from 8.9K (Sun 6 Dec) to 4.8K
- Parent tickets4,754 pending · created in ▸ Oldest loadCS Voice - Inbound / Blended 293 over 8 days · Frido X-Squad 65 at 15d+
- Child tickets2,449 pending · by the grou ▸ Oldest loadWarehouse - Reverse Pickup 171 over 8 days · Backend - Refund/UTR 44 at 15d+

**SUPPORT Weekly (clock 12:00 IST) › What stands out**
- Chat agent first reply takes 42.8m against a 15 min target; only 1.3% of chats are answered within 40 s.
- 1,239 tickets are pending over 8 days (900 parent, 339 child), most in CS Voice - Inbound / Blended.

**SUPPORT Weekly (clock 12:00 IST) › in-card callouts**
- Top volume driversdispositions · last 7  ▸ RisingDelay Delivery ▲116% · BIC ▲52% · Feedback ▲33%
- Agent first responsebusiness hours ▸ Target15 min for chat · now 42.8m
- SLA attainmentbar = Wk 7 Dec ▸ WorstChat 0.6% within 20 s
- Answered vs missed by hour11 Dec → 11 De ▸ Most missed13:00 (20) · 10:00 (19) · 12:00 (17)
- Contact heatmapweekday × hour (IST) · 11 ▸ BusiestFri 16:00–17:00, 339 interactions
- Parent tickets4,754 pending · created in ▸ Oldest loadCS Voice - Inbound / Blended 293 over 8 days · Frido X-Squad 65 at 15d+
- Child tickets2,449 pending · by the grou ▸ Oldest loadWarehouse - Reverse Pickup 171 over 8 days · Backend - Refund/UTR 44 at 15d+

**SUPPORT Monthly (clock 12:00 IST) › What stands out**
- Chat agent first reply takes 42.8m against a 15 min target; only 1.3% of chats are answered within 40 s.
- 1,239 tickets are pending over 8 days (900 parent, 339 child), most in CS Voice - Inbound / Blended.

**SUPPORT Monthly (clock 12:00 IST) › in-card callouts**
- Top volume driversdispositions · last 7  ▸ RisingDelay Delivery ▲116% · BIC ▲52% · Feedback ▲33%
- Agent first responsebusiness hours ▸ Target15 min for chat · now 42.8m
- SLA attainmentbar = Dec 2026 ▸ WorstChat 0.6% within 20 s
- Answered vs missed by hour11 Dec → 11 De ▸ Most missed13:00 (20) · 10:00 (19) · 12:00 (17)
- Contact heatmapweekday × hour (IST) · 11 ▸ BusiestFri 16:00–17:00, 339 interactions
- Parent tickets4,754 pending · created in ▸ Oldest loadCS Voice - Inbound / Blended 293 over 8 days · Frido X-Squad 65 at 15d+
- Child tickets2,449 pending · by the grou ▸ Oldest loadWarehouse - Reverse Pickup 171 over 8 days · Backend - Refund/UTR 44 at 15d+

### Guards (real prebuilt data)
- Range ending today (11 Dec): Overview and Spend lines end with "11 Dec is still loading (the day is not over yet) and is left out of these lines."
- Incomplete cohort: Retention line "The Nov 2026 cohort has not finished its first month, so it is shown faded and left out of the cohort-quality lines."
- Support before 11:00 IST: first line "Yesterday's support data is partial until the 11:00 IST rebuild; its changes are shown in grey and may move." and a "(partial day)" suffix on the lines.
- Base below 100: ratio line skipped. Over 300%: "Data check" line instead. Both covered in `src/customer/customerInsights.test.js` (10 tests, pass).

## 7. Mobile guard
Customer phone captures: 6/6 identical to the baseline. Other differences in the guard run were Overview ×6 and Sales ×6 (previously accepted), plus `logistics/844x390` and `pnl/844x390` (anti-aliasing noise seen before). None are Customer. `git status src` clean afterwards.

## 8. Speed (production build, 1440 px, 3 runs each, ms to first meaningful text, cached data via local shim)
| Page | Layout | Cold | Warm | Requests |
|---|---|---|---|---|
| /customer | old | 587 / 559 / 565 | 584 / 572 / 590 | 11–13 |
| /customer | new | 685 / 623 / 634 | 660 / 656 / 610 | 13–15 |
| /customer-support | old | 826 / 868 / 879 | 903 / 859 / 927 | 9–11 |
| /customer-support | new | 783 / 702 / 695 | 699 / 682 / 723 | 15–16 |

Support is about 15–20% faster. **Intelligence new layout is about 60–70 ms (≈11%) slower**, from two extra lazy chunks (13 vs 11 requests). This is not fixed; see Questions.

## 9. Tests, lint, build
- vitest: 509 pass, 1 fail (known `pnlAccess`, not related). `vite build` OK.
- eslint on the customer files: new files clean. Pre-existing and left alone: `supportModel.js:83` unused `model`; `CustomerSupportPage.jsx` Matrix `lastGroup` reassign, two `set-state-in-effect` errors, one exhaustive-deps warning.

## 10. NavAI
Label-only renames (sub-tab names, "Revenue, last 12 months", FCR/MCR/Interactions wording, 15 min chat target, 40 s SLA, 11:00 IST rebuild) added as item 49 in `docs/PULSE_METRICS.md` and `frido-data-connector/knowledge/PULSE_METRICS.md`. No connector code, endpoints or metric logic changed, so no redeploy is needed. Nothing here needs a canary redeploy until it is merged and the wording matters.

## 11. Questions for Suraj (build keeps numbers identical with the option shown)
1. Repeat-revenue change is shown in points; the old page showed a relative %. Kept points.
2. Repurchase median cycle and the due-window median differ slightly (Orthotics 30 vs 28); both kept.
3. Header status has no build time, and the refresh spinner does not spin on Intelligence.
4. Support header "vs" box is hidden.
5. Watchlist rule text still says "lifetime revenue" (shared with phone and NavAI via `customerRules.js`); left alone.
6. Support leaderboard: 12 rows per group instead of the first 12 overall; "Calls answered (overall)" only in the Calls funnel; the card-level %/Count toggle sets every section.
7. Acquisition shows one line on an 11-day range. OK, or loosen the CAC-step and weekday thresholds?
8. Last-month Retention treats the Oct cohort as incomplete ("latest complete cohort Sep 2026"). It is conservative; OK?
9. Intelligence is ~11% slower in the new layout. Want it preloaded, or fine as is?
10. Not testable locally: live Intelligence route, Support "Last 3 months" Detailed KPIs, real Weekly/Monthly Support totals. Please eyeball these on a live run.
11. Support at 1024 px expanded has a small body overflow; the first Detailed KPI accordion opens by default; some Acquisition/Spend cards lack in-card callouts versus the mockup.

---

# Round 2 (16 Dec 2026) — what changed

Code commit `e0810716`. Same rules: local commits only, `main` untouched, no new queries, phone view and NavAI code unchanged.

## 1. Speed (production build, 1440 px, 3 runs each; ms to first meaningful text, cached data via the local shim)
The Intelligence chunk is now requested as soon as the app loads on `/customer` with the new layout on (in parallel with the data request), instead of after the page renders.

| Page | Layout | Cold (3 runs) | Warm (3 runs) | Requests |
|---|---|---|---|---|
| /customer | old | 648 / 587 / 544 | 569 / 563 / 558 | 11–13 |
| /customer | **new** | **577 / 568 / 556** | **564 / 566 / 567** | 13–14 |
| /customer-support | old | 807 / 972 / 969 | 832 / 867 / 910 | 11–12 |
| /customer-support | **new** | **773 / 774 / 739** | **732 / 716 / 783** | 15–16 |

/customer new is now equal to old (was about +65 ms); Support stays faster.

## 2. Cohort completeness (rule: complete when its M1 month has ended on or before the end date)
- `cohortM1Ended()` in `customerRules.js`; used by the cohort model (faded rows, "open"), the Retention side box ("Latest complete cohort"), the "latest complete cohort" / "cohort size" / "incomplete cohort" insight lines and the watchlist tile on the new layout.
- The phone view and NavAI keep the older rule (`latestCohortM1` default), so their numbers are unchanged.
- Range ending 30 Nov: Oct 2026 is now complete and "latest complete" (Oct 2026, 1,13,646 customers, 5.1% M1, average 5.4%). Only Nov is incomplete. Before: it said Sep 2026.
- Range ending 14 Dec: Nov is incomplete (Dec still running), Oct is the latest complete. Range ending 11 Dec: same.
- Tests added in `customerInsights.test.js` (end = 30 Nov, end = 14 Dec, boundary days 29/30 Nov). 11 tests pass.

## 3. Acquisition CAC-step rule
Config `acquisition.stepMinDaysPerHalf: 5` (each half of the range needs 5+ complete days; replaces the old 6 in total). The weekday rule is unchanged (2+ of each weekday). On 1–11 Dec the rule is allowed to run but the CAC change between halves is under the 20% threshold, so it stays silent (still 1 line on this range; it fires when the change is over 20%).

## 4. Repurchase table
"Median cycle" now shows the median the due window uses, so the window is exactly 1–2x the cycle. The other median (category-cycle table) is in each row's ⓘ, e.g. Orthotics: "due window … 1–2x this median (28 days) … category-cycle table gives 30 days". The "Fastest cycle" note uses the same medians. Numbers in the data are unchanged; only which one is shown.

## 5. Header
- Intelligence: "Orders to 11 Dec · 12:00 pm" (time = when this browser last loaded or refreshed the data). Refresh button spins while reloading (tested with a delayed response) and stops after.
- Support: "vs" box shows what the arrows compare with: Daily "vs same weekday · Fri 4 Dec"; Weekly "vs previous week · …"; Monthly "vs previous month · …". With the cached single-day Weekly/Monthly responses there is no earlier period, so no box appears there (it shows with live data). Refresh spinner works on Support too.

## 6. 1024 px, expanded sidebar
Support body scrollWidth now equals its width (784 = 784; was 875). The compact TTR table was tightened and its own wrapper scrolls if needed. The Detailed KPI matrix and, on Intelligence, the cross-sell and retention heatmap tables still scroll inside their own card at 1024 expanded only; page scrollWidth equals window width everywhere.

## 7. Mockup gaps closed
- In-card callouts (new `Chips`): New vs returning ("New share 66.9% of customers · Returning 23,135 ▼6.4%"), Day of week ("Peak Sun 5,392 a day (+62%) · Low Wed 2,083", follows the Customers/Revenue/Orders toggle), Spend and sales ("Spend fell 45% a day from 7 Dec · Sales fell 41% a day from 7 Dec", second half against first half, shown only with 5+ days per half and a change of 20% or more), Discount by category ("Most Cushions 80.2% · Least Orthotics 55.1%", follows the measure toggle).
- Support "What stands out" is two columns from 1200 px wide (one column below).
- Spend & discounts: the Spend and sales chart is now inside the headline card, with its measure and Daily/Weekly/Monthly controls, as in the mockup.

## 8. Kept as is; release note
Repeat revenue change in points, leaderboard 12 per group, "Calls answered (overall)" in Calls funnel, card-level %/Count, first accordion open. `RELEASE_NOTES.md` now has a follow-up: rename "lifetime revenue" in `customerRules.js` (phone + NavAI together), not changed now.

## 9. Re-verification
- **Matrix** (1024/1280/1440/1920 × rail/expanded, all tabs and Support): page scrollWidth equals window everywhere; no inner scroll from 1280; 1024 as in section 6; no console errors. Screenshots and the 7 compare images regenerated in `C:\wt-revamp-baseline\desktop\`.
- **Parity, 1–11 Dec and 1–30 Nov, all six tabs** (the "this month" run skipped last time is done): missing old tokens are only axis ticks, date fragments, K/L/Cr forms and merged duplicates, as before. Google spend (44.83) now present. Last-month Overview no longer carries the old "Sep cohort" numbers (106224, 5.4) because the cohort rule changed on purpose (item 2). Repurchase medians differ by design (item 4).
- **Click-through of touched controls: 28/28 pass** (header status and spin on both pages, Acquisition chips and day-of-week toggle, Retention box, 12 repurchase ⓘ, Spend chart measure and Daily/Weekly/Monthly, Discount-by-category toggles with chips, Support vs box Daily, two-column stands). Two checks failed in my script, not in the page: the Retention text check (CSS upper-cases the title) and the Weekly/Monthly vs box (cached single-day responses). Full re-run of the old click-throughs: Intelligence 59 pass; the 2 Export failures retested individually and all five exports pass; Support 50 pass; 15/15 ⓘ individually.
- **Insight lines re-read**: only change is last-month Retention ("latest complete cohort, Oct 2026 (1,13,646 customers), kept 5.1% … average 5.4%" and "Cohorts grew 291.2% (29,051 → 1.14 L customers) …"). All others identical.
- **Mobile guard**: all 6 Customer phone captures identical. Differences only in Overview ×6 and Sales ×6 (accepted before).
- **vitest** 510 pass, 1 fail (known `pnlAccess`). **eslint** customer files: same 5 pre-existing problems, none new. **vite build** OK.

## 10. Questions for Suraj
1. Support Weekly/Monthly "vs" box could not be seen on real periods here (cache holds one day); please look at it on a live run.
2. The Spend/Sales callout compares the second half of the range with the first, from the half's first day (not a detected change day). Fine, or do you want a stricter rule?
3. The header time is when the browser loaded the data, not when the hourly file was built (the data has no build time). OK?

---

# Round 3 (16 Dec 2026)
- **Header time:** Intelligence now reads "Orders to 11 Dec · refreshed 10:52 am" when the answer comes from `public/customer-data.json` (the file's asOf), and "Orders to 11 Dec · loaded 12:00 pm" when it comes from the live route (load time). `apiViews.js` gained `pickView` / `loadViewMeta` (additive; `loadView` behaves as before). Tested both ways: 3 vitest cases (file hit, other range or file over 3 h old, no time) and in the browser (file blocked → one `/api/customer` call and "loaded"; file used → no call and "refreshed").
- **Release notes:** follow-ups added (one change for phone + desktop + NavAI: cohort rule and "lifetime revenue" rename, with the NavAI canary-redeploy reminder; live checks on the preview deploy).
- **Checks:** vitest, eslint on touched files, build; mobile guard not re-run (no visual change; the only shared file touched is `apiViews.js`, additive).
