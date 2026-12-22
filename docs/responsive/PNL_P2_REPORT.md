# P&L desktop, Phase 2 report (every other channel tab + Filters)

Branch `revamp/desktop`, local commits only. Behind the admin "Use new layout" switch; phone/tablet untouched.

## What was built
- All channel tabs use the new body: EBO, Amazon (Overall / Seller Central / Vendor Central), Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International, Offline Sales (Overall / B2B / Stockist / MT GT / Miscellaneous). Same components as D2C; the per-tab differences come from the same flags the old page used:
  - Quick commerce: no returns step or column; watchlist notes that returns are not checked.
  - Flipkart / Myntra: banner "Net revenue includes ₹x estimated (n days, no product detail). Margins are on actual net." and a "Net, actual" bridge step (only when there are estimated days).
  - EBO: "Marketing (allocated)", no ROAS; Store-wise P&L table under the product table, unchanged.
  - Offline: "Credit notes" step, credit-note allocation note, sub-view row, B2B costing / PO approval tools.
  - Amazon SC / VC: no ad spend, ROAS, CM2; the Room-for-ads box becomes "CM1 x% vs bar".
  - International: "In progress" note, margins "Not available", no watchlist or matrix.
- **Filters** in the strip: Category and Sub-category (existing server path and the same app-wide filter state the Sales page uses) with ✕ Clear. **Launch age is parked**: it is client-side only and needs KPIs recomputed from filtered rows, which risks changing numbers. Decision for you.

## Verification
| Check | Result |
|---|---|
| Parity old vs new layout, 17 views × 3 ranges (1–11 Dec, 20–30 Nov, 1–30 Nov): headline, KPIs, returns/credit-note step, COGS, GM, S&D, CM1, marketing, ROAS, CM2 with badges, watchlist rules (count, impact, revenue), Product P&L Total row + product count + every row, EBO Store-wise table | about 3,092 PASS, 21 N/A, 11 DIFF, all 11 presentation-only (below) |
| Filters parity vs old layout (state preset), D2C / Amazon / Overall, 1–11 Dec: Category Orthotics, Category + Sub-category, Clear | 410 PASS, 2 flagged and checked by hand = PASS. First filtered D2C load = live BigQuery, 16–21 s, no errors |
| Branch vs main, 1–11 Dec, Overall / D2C / Amazon / Offline | identical except Offline Overall, B2B, Stockist (the intended credit-note correction, see RELEASE_NOTES) |
| Click-through, 12 tabs at 1440 | 149 PASS; 1 real bug found and fixed (Columns choice leaked between tabs: the table now remounts per tab, verified EBO → Flipkart → EBO and after reload) |
| Screenshots 1024/1280/1440/1920 × rail/expanded, 70 runs (`pnl_p2_*`, `pnl_p3_*` in `C:\wt-revamp-baseline\desktop\`) | scrollWidth = window in all 70, no clipped text per audit |
| Console | no page errors, no console errors (404s only for `/api/cogs-monthly`, `/api/alerts`, `/api/feedback` on the local server) |
| vitest / eslint / build | known `pnlAccess` failure only; eslint no new errors; build passes |
| Mobile guard | run after P1 and P3 code, see P3 report |

The 11 DIFF lines: Offline Stockist (net is negative) shows "—" / 0.0% sub-lines in the old layout and no sub-line in the new one (8); the S&D credit shows as +₹28,186 in the bridge vs −₹28.19 K in the old card (same magnitude, sign convention); Offline MT GT (no sales) "0% of Gross" vs "—% of gross" (3). Not number changes.

## Fixed after the check
- Columns choice per tab (real bug). A "Net, actual" bridge step on tabs with no estimated days (Blinkit/Zepto) removed. Credit-note allocation note shown on Offline. Biggest fixes sub-line no longer overlaps the tag and amount. Bridge sub-labels wrap instead of clipping at 1024.

## Known / parked
- Filtered numbers could not be re-checked at the very end: the local data server later returned a BigQuery auth error (500) on a new filter load (environment, not code); the earlier run passed.
- At 1024 px the Product P&L and Overall Channels tables scroll sideways inside their cards (by design); the channel strip scrolls and the first/last pill sits partly under the fade.
- Cost-sheet banner shows locally because `/api/cogs-monthly` is 404 here; with the real endpoint it does not appear.

## Decisions I made
Same as P1 plus: Filters reuse the Sales Filters popover (§1d pattern); "Net, actual" only with estimated days; Offline credit-note note under the bridge; Stockist negative-net sub-lines hidden rather than "—".

## NavAI
No new metric wording beyond P1 (14h). Offline net in the P&L now follows Sales (credit notes at ex-GST): add to the sheet when the connector is next updated; canary redeploy needed.
