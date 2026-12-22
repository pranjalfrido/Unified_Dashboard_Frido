# P&L desktop, Phase 1 report (frame + D2C + Overall)

Branch `revamp/desktop`, local commits only. New layout stays behind the admin "Use new layout" switch; phone/tablet (< 1024 px) untouched.

## What was built
- **Frame**: P&L header (title, date control, refresh), channel strip (logo + name pills, no numbers, locked pills at 35%), Filters + Export at the right, sub-view row (D2C Overall/MyFrido/Mobility; Amazon; Offline) with Planning tools buttons.
- **Channel body (D2C in P1, all channels in P2)**: headline (gross + change, Room for ads box, KPI row Net / GM% / CM1% / Ad spend / ROAS / CM2% with pt changes, Gross/Net chart with best/lowest day), "Where each rupee goes" bridge (₹ / % of net), margin watchlist table, margin matrix + Biggest fixes, Product P&L (product-wise, Category column, ₹100 strip, quick-filter pills with counts, Columns chooser saved per tab, sticky header and total, `~` on estimated COGS, CSV export).
- **Overall**: Partial note, headline over the ad channels, Channels table (International row, "Not in the margin totals" block), Where the profit comes from, Margin vs size.
- **Audit defect fixed**: BE ROAS and Flags were missing on first load (column order was a mount-time state). The new table holds an explicit visible-column set, so both are there on first render (checked after reload).
- **Speed fixes** (all tabs, old and new layout): previous period requested once per range (a request for the new range's previous period is kept when the range changes instead of aborted and re-asked); superseded requests aborted, latest wins; `cogs-monthly` cached per month, a failed month is not re-asked on every tab change (retried once per range and on Refresh); the new layout renders the page without waiting for slow sections. See SPEED_BASELINE.md "After" section.
- **COGS marker**: `~` before a product's COGS % when more than half of its COGS ₹ is the ASP guess; margin cells dim until `cogs-monthly` settles; banner when it failed ("Cost sheet couldn't be loaded ...", every COGS marked `~`).

## Verification
| Check | Result |
|---|---|
| Parity new vs old layout, D2C Overall / MyFrido / Mobility, 3 ranges (1–11 Dec, 20–30 Nov, 1–30 Nov): headline, KPIs, bridge vs waterfall, watchlist counts and ₹, Total row, product count, every product row | **identical** (no DIFF) |
| Parity Overall: each channel's gross and net in the Channels table vs the old per-channel tabs | identical |
| Overall net badge 1–30 Nov (▼16.9% new, "—" old) | hand check: net ₹43.68 Cr vs 2–31 Oct ₹52.59 Cr = −16.94%, correct. The old layout shows "—" only while the previous period is still loading (5 s), then ▼16.9% from 10 s. Timing, not logic |
| Click-through, every control, D2C and Overall | all pass after the fix below |
| Screenshots 1024/1280/1440/1920 × rail/expanded (`C:\wt-revamp-baseline\desktop\pnl_p1_*`) | scrollWidth = window in all 16; 1024 defects fixed (below) |
| Mobile guard (P&L phone shots) | 23 identical; 12 = accepted Overview/Sales order+AOV changes; Inventory 360×780 = ~335 anti-aliasing pixels; all 6 P&L shots identical |
| vitest | all pass except the known `pnlAccess` count (55 vs 60); +7 new tests (`pnlV2Data`) and smoke tests for the 3 components |
| eslint | no new errors (PnLPage 7 before / 7 after; new files 0) |
| build | passes |
| Console | no errors (only the local 404 for `cogs-monthly`) |

Bugs found by the check and fixed in the same phase: matrix dot click crashed the page (a style constant shadowed the global `CSS`), `<svg height="auto">` console error, 1024 px watchlist/bridge/Biggest fixes clipping, Overall Total row not equal to the headline, a hook called after an early return in `PnLPage`.

## Net vs Sales (D9, as decided)
P&L Overall keeps P&L's own net per channel (margins add up and match the channel tabs). A `†` footnote under the table says, for each channel whose net differs from Sales by more than ₹100, "Differs from Sales by ₹x: reason". Reasons found in the code:
- **D2C**: Sales counts International inside D2C and adds its GST-free amount twice (about ₹9.5 K on 1–11 Dec); the P&L D2C tab leaves International out. (`api/bq.js:1786-1792, 4524-4527` vs `PnLPage.jsx:1027-1040`)
- **Offline**: Sales takes credit notes off at their ex-GST value; P&L takes them off inc. GST at the sales GST rate (credit notes carry more GST), so P&L is lower by ₹38–72 K in every range.
- **Amazon, Flipkart, EBO, Myntra, Firstcry (20–30 Nov only)**: the returns total that scales net comes from the P&L detail file, which was cached a day after the Sales file, so more returns had posted; on a live load both are read together and the gap falls to rounding. Not a calculation difference, but it can show for recent ranges if the two groups are served at different ages (not checked in production).
- **CRED, Blinkit, Instamart, Zepto**: rounding (₹1–12), no footnote.
- International is only on P&L.
No calculation was changed.

## Decisions I made
1. Mockup contradictions followed the spec/code: rules popover lists the real bars of the open tab; no static tab-name pill in the sub-view row; Product P&L lists all products, not a top 10; Columns list identical to today's table (BE ROAS is under ROAS, not a column); margin-% day lines later (D7); Overall ad spend = real ad spend on 6 channels, EBO shown as "Marketing (allocated)", CM2 over all 7.
2. Net per day on the chart = that day's ex-GST revenue scaled so the days add up to the tab's Net revenue.
3. Overall's Total gross/net equal the headline (Sales total); a small "Not in the page total" row shows the gap to the channel rows.
4. While Overall is open, D2C/Amazon/Offline sub-views are reset to Overall (sub-view state used to leak into the channel numbers). Going back to D2C shows its Overall sub-view.
5. Filters button: in P1 disabled with the tooltip; built in P2.
6. Margin vs size: only the three biggest channels carry a printed label, the rest are on hover (so labels cannot overlap).
7. Tab strip uses the Sales pill pattern (§1d); 1024 px: watchlist hides the Bar and Impact-bar columns under 1360 px; bridge scrolls sideways below 720 px.
8. Product table min width: product column 190 px, category 96 px; table scrolls inside its card when narrower.
9. Export menu: Product P&L CSV and Watchlist CSV (three-sheet Full export deferred to P3 per D6).

## NavAI
Metric sheet entries added on the branch (`docs/PULSE_METRICS.md` 14h, `docs/pulse_test_set.csv` rows 133–134): "Expected returns" wording on channel tabs, Overall shows no Returns, "COGS estimated", Room for ads. **NavAI needs a canary redeploy and the connector knowledge mirror updated from a fresh worktree off `origin/main`; nothing in `frido-data-connector/` was touched here.**

## Not verified / parked
- Old layout vs main compared in the final comparison (see P2 report).
- Launch-age filter parked (see P2 report).
