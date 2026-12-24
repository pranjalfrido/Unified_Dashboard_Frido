# P&L desktop revamp — plan (before coding)

Branch `revamp/desktop`, worktree `C:\wt-revamp`. Docs only so far. Detail and file:line citations are in `PNL_DESKTOP_PLAN_research.md` (same folder); the speed measurements are in `SPEED_BASELINE.md` → "P&L baseline". Sources of truth as in the build prompt: mockup → `PNL_INTERACTIONS.md` → `DESKTOP_DESIGN_SYSTEM.md` → audit §A5.

**Blocks: none.** Everything below was done read-only from code and the local cached data; gcloud was not needed. The numbers in the local cache are a slightly different vintage from the Sales screenshots (gross ₹23.57 Cr vs ₹23.01 Cr), so I used them for shape only; exact figures come in the P1 parity table.

## 1. Mockup walk
I clicked all 17 mockup pages at 1440 (13 channel tabs, 4 tools) with Playwright: pills, sub-view rows, ₹/% toggle, KPI chart selectors, every quick-filter pill, Columns / Filters / Export / Rules / "vs last period" popovers, Show in table, Simulate, tool tabs. 0 console errors. Contradictions found (I will follow the spec/code, not the mockup, and list them under "Decisions I made" in P1):
1. "Rules for <tab>" popover shows the D2C bars on every tab (the pills show the right ones). Build reads `PNL_RULE_BARS` + overrides.
2. Tabs with no sub-views still show a static tab-name pill. Spec says remove it. Removed.
3. Product table is a top-10 sample in the mockup. Build shows all products, scrolling inside the card (max 480 px).
4. Columns chooser lists differ per tab; "Breakeven ROAS" is not a column (it sits under ROAS). Same list on every tab.
5. `PNL_INTERACTIONS.md` says the daily margin series exists only on Amazon; in code it exists on D2C, Amazon and Flipkart. P1 keeps Gross/Net only (as the mockup); the % lines on those three are a free later add.
6. Mockup Overall: ad spend over 7 channels but ROAS over 6 (the 7th is EBO's flat 1.5% allocation). See decision D5.

## 2. Control → data source
**No control needs a new query.** Full table in research §2. Summary:
| Area | Source today |
|---|---|
| Header, date control, pills, sub-view state, tools | `App.jsx` top bar, `PNL_TABS`/`allowedTabs`, `d2cSubCh` / `amzChannelView` / `offlineSub`, the four tool components + `pnlToolStore.js` |
| Headline, KPI row, chart | `activeData` + `kpiSummary` (`PnLPage.jsx:~2033-2143`) and `prevSummary` (hidden summary-only instance) |
| Bridge, watchlist, matrix, Biggest fixes, quick-filter pills | `kpiSummary`, `useMarginRules`, `PNL_RULE_BARS` / `PNL_MATERIALITY`, `buildFinancialRows` — pure re-layout |
| Product P&L, strip, flags, BE under ROAS | `buildFinancialRows`, `margin.flagsByKey`, `margin.derived[key].beRoas` |
| Overall channel comparison | each channel's own `kpiSummary` from the existing `channelData` (all 13 channels are already built in one memo) |
| Store-wise P&L, Offline/B2B tools | `StorePnLTable.jsx` + `api/_store_pnl.js`, existing tools |
Needs **new client code on existing data** (no new SQL): (a) "COGS estimated" per-product flag, (b) Columns chooser replacing `useReorderableColumns` (this also fixes the audit defect), (c) Watchlist-products CSV and a `cm1ExcRev` field returned from `kpiSummary` for the Room-for-ads breakeven, (d) per-channel `kpiSummary` helper for Overall, (e) 3-sheet "Full P&L export" (new feature; client-side with the `xlsx` already installed).
**One item needs your decision**: the Filters (Category / Sub-category / Launch age) do not exist on P&L today — see D3.

## 3. The five read-only questions
**3a. Returns.** The P&L Returns tile is ₹ returns ÷ gross. On every channel tab it is the same resolved basis as Sales' *Expected return %* (cancellation incl. COD + RTO + CIR + customer returns; last ~15 days at each SKU's own 30-day rate); D2C agrees with Sales (20.8%). **P&L Overall is different**: its 6.0% is only the status "Return" component (payload `returnRev`, `api/bq.js:4543`), without RTO, cancellations and CIR. On the cached 1–11 Dec payload: Return-only 6.2% + RTO 5.0 + CIR 3.4 + cancellations 3.0 = 17.6% ≈ Sales 17.7%. So the 11-point gap is exactly the three missing components, not rounding. The Overall tile's ▲/▼ also compares against a different definition than its value. The comment at `PnLPage.jsx:2053-2060` ("COD excluded") is stale — the code deducts full cancellation. **Proposal:** label the channel-tab number **"Expected returns"** (ⓘ: *Cancellations + RTO + customer returns, incl. COD cancellations, as ₹ and % of gross. The last 15 days use each SKU's own 30-day rate, because returns take about 2 weeks to post. Same basis as Expected return % on Sales.*). Offline keeps "Credit notes". The mockup already drops Returns from Overall, so the 6.0% disappears; the old number, if it must live anywhere, is "Returns booked (status 'Return' only)".

**3b. COGS estimate marker.** Today `getCogsPerUnit` has three tiers (real month COGS → sub-category average of real COGS → 40%/50% of ASP) and returns no tier, so no per-row flag exists (silent). Plan: return the tier, accumulate ₹ priced by the ASP tier per row, flag the product `~` when more than half its COGS ₹ is the ASP guess (tier 2, sub-category average, is "approximate", no `~`). Whole-page failure: `loadCogsMonthly` already knows (`failed`) but drops it; an empty map `{}` ≡ failed (a real map always has `__subCategoryAvg`). **First-paint trap:** while the request is in flight the map is `null` and the page prices everything with the ASP estimate, so margins flash estimated numbers then jump. New layout: `null` = loading (margin cells dimmed), `{}` = failed (banner "Cost sheet couldn't be loaded: COGS, margins and flags use an estimate from ASP (40% / 50%). Refresh to retry." + `est.` on KPI cards).

**3c. Overall comparison.** Yes: GM/CM1/CM2 per channel come from that channel's own `kpiSummary` with no new query (~5k SKU iterations for all channels, estimate; measured in P1; computed only when Overall is open). Two things to design around: the D2C/Amazon/Offline sub-view state leaks into `channelData` (so Overall needs a second pass with every sub-view = "all"), and previous-period summaries should be emitted for all channels from the one previous payload. **Gross/net vs the Sales Channels table:** equal for D2C-excl-International, EBO, Amazon, Flipkart*, Myntra*, CRED, Firstcry (netScale ties them); expected within rounding for Offline and the quick-commerce trio (no netScale there). **Exception:** Sales' D2C row includes International, the P&L D2C tab excludes it, so I will add an International row to the table (the mockup has one) so D2C + International = Sales D2C. *Flipkart/Myntra estimated days to be proven by the parity table.

**3d. Bridge.** GST = gross − returns − net, a residual, so the steps sum to gross exactly. Per the net definition (`net = (gross − returns) × (1 − gstRatio) × netScale`) it equals the GST in what was kept **plus a small netScale reconciliation** to Sales' net (on Mobility also the whitelist difference). ⓘ text: *Gross minus returns minus net revenue: the GST in what was kept, plus a small reconciliation to the Sales net.* Exceptions: Overall has no bridge (its returns number would push RTO/CIR/cancellation into "GST"); quick commerce has no Returns step; Offline's step is Credit notes; Flipkart/Myntra with estimated days need a "Net, actual (product detail)" sub-step before COGS (as today's waterfall) so the % base doesn't silently change; EBO's ad step is "Marketing (allocated)"; Amazon SC/VC end at CM1.

**3e. Room for ads.** Breakeven ROAS = Σ gross-ex-GST ÷ CM1 = same formula as the table's BE ROAS (`breakevenRoas`, `PU:242`). Exactly equal when every row has CM1; because CM1 only counts rows with both COGS and S&D, the numerator must be the ex-GST of the CM1-covered rows (`cm1ExcRev`, new field, existing data). Headroom % = ROAS ÷ breakeven − 1 = CM1 ÷ spend − 1. Edge cases defined: CM1 ≤ 0 → "No breakeven: CM1 is not positive"; no spend → CM1-vs-bar variant; spend > CM1 → red negative headroom.

## 4. Speed plan (baseline in `SPEED_BASELINE.md`)
Measured (old layout): first numbers ≈ 3 s, quiet ≈ 5.8 s, 11 calls, 45 MB raw / 1.7 MB gzip on every tab; two quick range changes = 30 calls / 124 MB with the previous period requested twice; `cogs-monthly` re-requested on every tab change when it fails. Plan for P1: (1) one previous-period request per (range, filters) shared by all tabs, cached per range, one hidden instance for all channels; (2) abort superseded current-range requests; (3) `cogs-monthly` result cached per month, failed month not re-requested per tab, margin cells held until it settles; (4) check whether `sales-data.json` (10.8 MB) is needed on `/pnl`; (5) render below-the-fold sections (matrix, Biggest fixes, Store-wise P&L, product rows) when near the screen. Parity of every number is the gate; speed is reported before/after per tab built.

## 5. Build order, unchanged from the prompt
P1 frame + D2C + Overall (incl. the first-load BE ROAS / Flags defect, COGS marker, Expected returns naming); P2 other tabs; P3 tools. Verification per phase as in the prompt.

## 6. Decisions I need from you before P1
| # | Question | My recommendation |
|---|---|---|
| D1 | Name the P&L returns number **"Expected returns"** on channel tabs, drop Returns from Overall? | Yes (as in 3a) |
| D2 | Add an **International row** to the Overall table so D2C + International = Sales D2C, with "D2C (excl. International)" in the note? | Yes |
| D3 | **Filters** (Category, Sub-category, Launch age) don't exist on P&L today. A filter forces a live `/api/bq` load (~16 s cold; the static P&L file is unfiltered only); launch age is client-side only. Ship P1 **with** Category + Sub-category (existing server path), launch age client-side with KPIs recomputed from filtered rows — or ship P1 with the Filters button disabled? | Disabled in P1, build in P2 once the speed work is in (lower risk of changed numbers in P1) |
| D4 | The stale comment `PnLPage.jsx:2053-2060` — fix the comment only (no logic) | Yes |
| D5 | Overall "Ad spend": real ad spend only (6 channels), EBO shown separately as "Marketing (allocated)", CM2 still over 7 channels? | Yes |
| D6 | Defer the **3-sheet "Full P&L export"** to P3; P1 ships Product P&L CSV (today's columns) + Watchlist CSV | Yes |
| D7 | Margin % day-lines (available on D2C, Amazon, Flipkart): later add, not P1 | Yes |
| D8 | Pill order stays as today (Overall, D2C, EBO, Amazon, …), not Sales' order, until Ads/Customer are done | Yes |
| D9 | Quick-commerce / Offline net may differ from the Sales table within rounding: if more than rounding, show Sales' net and footnote | Yes |
Other open points (not blockers): the ₹100 strip is built from ₹ over the row's covered net so it adds up (tooltip names the base); D2C Overall table total is labelled "includes ₹x ad spend not matched to a product". Full risk list R1–R14 in the research file.

## 7. NavAI
P1 renames the channel-tab Returns metric to "Expected returns" and adds "COGS estimated" — both go into the metric sheet on the branch (`frido-data-connector/knowledge/PULSE_METRICS.md` mirror, `docs/PULSE_METRICS.md`, `docs/pulse_test_set.csv`), done in a connector worktree from `origin/main`; NavAI needs a canary redeploy after merge. Nothing changed yet.
