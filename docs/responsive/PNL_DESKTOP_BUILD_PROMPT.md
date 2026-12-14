# P&L desktop revamp — build prompt

The P&L mockup is approved. Build the Channel-wise P&L for desktop (≥1024 px) to match it. Product Cost Analysis is NOT in this round.

## Hard rules (unchanged)
- Only the worktree `C:\wt-revamp`, branch `revamp/desktop`. Commit locally only.
- Nothing on main: never merge, rebase onto, push to or open a PR against main. No force-push. Don't push any branch.
- Read-only data: no writes to BigQuery or Supabase. Never open `sa_key.json`, `.env` or any credential file.
- No new SQL / new BigQuery queries without my OK (list them and wait).
- Numbers stay identical to today's P&L page: every definition in PNL_DESKTOP_AUDIT.md §A5 (Net, netUnits, COGS blending, SnD model, CM1, CM2, ROAS, EBO 1.5% allocation, Offline credit-note allocation, badge directions, rule bars). Layout and styling only.
- Phone view (<1024 px) must not change: mobile check 36/36 apart from already-accepted differences.
- New layout stays behind the admin "Use new layout" switch.

## Step 0 — hand-off files
Copy from `C:\Users\SurajSingh\OneDrive - Arcatron Mobility Pvt Ltd\Desktop\mis02\navigator_handoff\pnl\` into the worktree:
- `pnl_desktop_mockup_v10_all_tabs.html` → `docs/responsive/mockups/pnl_desktop_mockup.html`
- `PNL_INTERACTIONS.md` → `docs/responsive/PNL_INTERACTIONS.md`
Commit as "docs: approved P&L desktop mockup and control spec".

Sources of truth, in order: the mockup (look) → `PNL_INTERACTIONS.md` (every control, per-tab differences, data behind it) → `DESKTOP_DESIGN_SYSTEM.md` §1c, §1d, §3, §8 → `PNL_DESKTOP_AUDIT.md` §A5 (definitions). If they disagree, ask me.

## Before coding — plan, then stop
1. Click through every tab, sub-view, pill, toggle, popover and tool in the mockup at 1440.
2. For every control in PNL_INTERACTIONS.md: where its data comes from today (`buildFinancialRows`, `kpiSummary`, `useMarginRules`, `/api/cogs-monthly`, payload fields) or "needs new query".
3. Answer these, read-only:
   a) **Returns definition**: P&L Overall shows Returns 6.0% vs Sales "Expected return %" 17.7% for 1–11 Dec; D2C agrees (20.8%). Explain each channel's P&L Returns (COD cancellations excluded on D2C, `PP:2053`?). If it differs from Sales, propose a distinct name (like we did for Expected / booked).
   b) **COGS estimate marker**: how to know per product that COGS is the ASP fallback, and when `/api/cogs-monthly` failed for the whole page (banner).
   c) **Overall channel comparison**: confirm each channel's GM/CM1/CM2 can come from that tab's own `kpiSummary` without new queries, and that gross/net equal the Sales Channels table.
   d) **Bridge "Where each rupee goes"**: the GST step = gross − returns − net; confirm it matches today's Net definition.
   e) **"Room for ads" box**: breakeven ROAS = gross ex GST ÷ CM1 (same as the table's BE ROAS).
4. Speed: apply the same lessons as Sales: one previous-period request, abort on range/filter change, load below-the-fold sections when needed, `cogs-monthly` cached per month. Measure P&L before/after like SPEED_BASELINE.md.
5. Write `docs/responsive/PNL_DESKTOP_PLAN.md` and stop for my review.

## Build order (stop and report after each phase)
- **P1 — frame + D2C + Overall**: header/date control, pills (no numbers), sub-view row with Planning tools buttons, headline (Room for ads box, KPI row incl. CM2), bridge, watchlist (table form), matrix + Biggest fixes (all below bar, scroll, Simulate), Product P&L (product-wise, Category column, ₹100 strip under the name, all cost columns, quick-filter pills, Columns chooser, framed header, sticky lifted total, `~` for estimated COGS), data status. Overall channel comparison. Fix the audit defect (BE ROAS / Flags missing on first load).
- **P2 — every other channel tab** per the table in PNL_INTERACTIONS.md (Amazon SC/VC, Flipkart estimate banner, quick commerce no returns, EBO allocated marketing + Store-wise P&L, Offline credit notes + sub-views, Myntra/CRED/Firstcry to GM, International in-progress card).
- **P3 — tools**: Price simulator, Breakeven ROAS, B2B costing, PO approval in the new tool shell (switchable tool tabs, back link). Same maths and stores as today.

## Verification for every phase (in the report)
- §8 checklist; screenshots at 1024 / 1280 / 1440 / 1920 (rail and expanded) in `C:\wt-revamp-baseline\desktop\` with the phase in the name; scrollWidth = window; no clipped text.
- Every control clicked (pass/fail), incl. every pill and the watchlist → pill link.
- Parity table on real data (read-only, existing queries, 1–11 Dec vs 20–30 Nov, and 1–30 Nov): every KPI, bridge step, watchlist count, table total and ▲/▼, new layout vs old layout, per tab. Must be identical.
- Mobile check, tests/lint/build, no console errors.
- NavAI sync: any renamed or new P&L metric goes into the metric sheet on the branch (no redeploy).
- Speed before/after for the tabs built.
