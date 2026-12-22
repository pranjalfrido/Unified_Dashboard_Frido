# Ads desktop revamp — Phase A3 report (Category / Sub-category filters) + closing summary

Commit `f04d4752` on `revamp/desktop` (local only; nothing pushed, nothing on main). Behind the admin switch, ≥ 1024 px. Phone view unchanged (it keeps its own category dropdown).

## What was built
- **Filters ▾** in the strip (next to Export): Category and Sub-category selects, Clear all, Done; the button shows "Filters · n" when active. The selection is the page's existing `selCat / selSubCat` state, so the numbers come from the same feeds the old layout used.
- Under a filter: headline spend / revenue / ROAS, the chart (daily series rebuilt from the category feeds, D2C including the additional spend of the matching sub-categories), the products table and the campaigns table follow it. Campaigns: only campaigns linked to a matching product are listed; all-products campaigns are left out (note in the table).
- **D4**: clicks, impressions, orders, cost / order, CTR, CPC and CPM show "—" with the line "not by category" and ⓘ "Not available by category". CAC stays at its unfiltered value ("46,808 new customers (unfiltered)"). The BE chip on ROAS is hidden (the breakeven is the unfiltered channel's).
- A line at the top says what is and is not filtered. Pacing, the channel / platform tables, daily-spend-by-channel and Last 6 months stay unfiltered (said in the popover and in that line).
- Previous-period ▲/▼ under a filter use the category previous-period feeds (same ones the products table uses); where they are not loaded (live path) the change is left out instead of comparing a filtered number with an unfiltered one.
- The filter resets when the tab changes.

## Parity with the old layout
Same data and range (1–11 Dec, vs 20–30 Nov), new layout filtered vs the old layout's category / product tables:
| Filter | New headline (spend · revenue · ROAS) | Old table row |
|---|---|---|
| D2C · Footwear | ₹47.36 L · ₹3.10 Cr · 6.55x | ₹47.36 L · ₹3.10 Cr · 6.55x |
| Overall · Pillows | ₹26.36 L · ₹3.02 Cr · 11.45x | ₹26.36 L · ₹3.02 Cr · 11.45x |
| Amazon · Orthotics Heel Protector | ₹2.65 L · ₹26.25 L · 9.91x | ₹2.65 L · ₹26.25 L · 9.91x |
Identical. Differences vs the old layout, listed: (1) orders / cost per order / clicks / CTR / CPC / CPM are "—" under a filter (D4; the old page showed category orders); (2) the old layout's previous-period ▲/▼ compared with the unfiltered previous period, the new one uses the filtered previous period or shows none; (3) campaigns are filtered by linked product (new table); (4) BE chip hidden under a filter.

## Gate
- Controls: Filters open / Category / Sub-category / Clear all / Done / reset on tab change clicked (Overall, D2C, Amazon). No console errors beyond known local 404s.
- Screenshots 1024 / 1440 / 1920 with the popover open and a filter active: no horizontal overflow (`scrollWidth == window width`). The popover first rendered unstyled (its CSS scope missed the popover itself) — fixed before commit.
- Tests 489 pass + the 1 known `pnlAccess` failure; lint clean for `src/ads`; build OK.
- Mobile guard (36 shots vs main `e343f91e`): 24 identical; the only 12 differences are the accepted Overview / Sales order and AOV shots. (The earlier A1/A2 runs also showed 3 unrelated live-data flickers on customer / logistics / inventory; none this time.)
- Speed: filters add no request (all category feeds are already in the page data); no change vs A2.

## Closing summary (A1–A3)
- Built: the new Ads desktop layout for all 9 tabs, plus the category filters, behind the admin switch. 4 commits of work (`96e8f721` query, `040f93a3` A1, `32bf2298` A2, `f04d4752` A3) plus docs commits. Old layout and phone view untouched.
- **Needs your decision**
  1. **Speed**: Overall's quiet time is +1.8 s (2.6 → 4.4 s locally) because of the breakeven pass (D5); first numbers are faster (2.3 → 1.9 s) and all other tabs are unchanged. Options: accept, or load breakeven only when asked. To be re-measured on the production build (release gate not yet run).
  2. **New request**: `POST /api/bq {adsCampaigns:true,…}` — same approved D3 SELECT, needed because the cached Ads path makes no live call.
  3. Excel "Full export" was left out (CSV exports per table are there); say if you want the workbook.
- Data notes: Flipkart breakeven is the same on Overall and its tab (12.75x locally, cost sheet missing → "est."); P&L's own Flipkart tab shows 13.64x (P&L-side, pre-existing). Late-reporting channels (Blinkit) can show campaigns summing above the tab total until the hourly file catches up.
- **NavAI**: the metric sheet (`docs/PULSE_METRICS.md` 36b, `docs/pulse_test_set.csv` 136–138) is updated on the branch. Still to do by hand (connector folder not touched): the mirror in `frido-data-connector/knowledge/PULSE_METRICS.md`, `ENDPOINT_MAP.md` (ads `campaigns` rows now top 50 per platform with `prevSpend / nPlatform / products / categories`), `repo-scope.json` is unaffected. **NavAI needs a canary redeploy** (merging does not redeploy it).
- Not done / reminders: production-build speed gate (RELEASE_NOTES.md); `C:\tmp_main_e343` for you to delete; `.tmp_*` scratch scripts are untracked in the worktree.
