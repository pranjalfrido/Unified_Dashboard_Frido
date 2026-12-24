# Logistics polish, Part A (P&L tiles, Customer Acquisition, Customer phone)

Branch fix/logistics-polish. Baseline for pixel diffs: f4a86545 (the clean merge of origin/main; first sweep used 9b2b5b9a, whose diffs were dominated by main's own changes and were thrown away).
Fake clock 12 Dec 2026 10:00 IST, cached API, admin login. Shots: `docs/responsive/logistics_polish_shotsA/` (before left, after right).

## Summary

| Item | What changed | Files |
|---|---|---|
| A1 | Shared phone/tablet KPI tile: a value that carries a % (a node) never shrinks or gets "...". Next to a delta the % sits on its own line under the amount (every tile alike); alone (P&L Overall) it follows the amount and wraps only if it must. Tiles in a row keep equal heights (grid stretch). P&L tiles show the % again (the old workaround dropped it whenever a tile had a delta). Plain string values: code path unchanged. | `src/responsive/KpiTile.jsx`, `src/pnl/PnLMobileView.jsx` |
| A2 | Customer Acquisition desktop: the group caption ("Efficiency") sat on the tile labels, so CAC looked stacked under it and ROAS 8 px lower (the two labels were in fact on one baseline, 250.4 px both). Gap under every group caption on Intel tabs 2 px -> 10 px. "CAC efficiency" chart: right margin 4 -> 18 px (new `rightPad` prop on `XChart`, used only there), so "11 Dec" is whole. | `src/customer/intel/intelCss.js`, `intelKit.jsx`, `IntelTabsA.jsx` |
| A3 | Customer phone: `CompactRankRow` got a `lines` prop (default 1 = old behaviour); CustomerMobileView rows use `lines={2}` (clamped, never a third line; measured 40.5 px = 2 x 20.25 with a 110-char name at 360). Tile label "Multi-category cust." -> "Multi-cat. cust." (one line at 360/390; the full name stays in the card and definitions). `MobileRankedList` with no items hides its "Top 0 of 0 ..." line and the sort chips (shows only "No data for this period"). | `src/responsive/CompactRankRow.jsx`, `MobileRankedList.jsx`, `src/customer/CustomerMobileView.jsx` |
| A4 | Ads CRED phone view: not touched. Pixel diff of ads_CRED at 390/360/768 = 0. | |

Not found in the data: the Customer phone page has no "courier" or "site" rows and no "Top 0 of 0 categories" with the cached data. The empty "Top 0 of 0 categories" text did exist on Sales > Offline > MT GT (Categories card), which uses the same shared list; that is where the empty-list rule shows. The 2-line clamp is applied to every free-text row name on the Customer phone page (category pairs, repurchase due, cross-sell, segments, discount categories).

## Before / after

| Screen | Before | After |
|---|---|---|
| P&L channel tile "COGS" (360) | amount + delta, % missing | "₹1.87 Cr / 45.9%" amount, % under it, delta right |
| P&L tile row heights | n/a | equal inside every row (Gross/Net rows stay one line) |
| P&L Overall (no deltas) | "₹8.96 Cr 51.9%" | identical (0 px diff) |
| Acquisition "Efficiency" caption | touching the CAC label | 10 px clear, all five labels on one line |
| CAC efficiency last tick | "11 D" cut | "11 Dec" whole |
| Purchase behaviour tile | "MULTI-CATEGORY CUST." on 2 lines (tile taller) | "MULTI-CAT. CUST.", one line, tiles equal |
| Sales > Offline > MT GT Categories (empty) | "Top 0 of 0 categories" + chip | "No data for this period" only |

## Visual QA

Widths: phone 360, 390, tablet 768; desktop 1366 and 1280x720 at DPR 1.5. LOOKED at every changed screen.

| Screen | 1366 | 1280x720 | 390 | 360 | 768 |
|---|---|---|---|---|---|
| P&L D2C / Shopify / Amazon / Flipkart / Blinkit / Instamart / Zepto / EBO / Offline (tiles) | n/a | n/a | OK | OK | OK |
| P&L CRED / Firstcry / Myntra (units tile, % under amount) | n/a | n/a | OK | OK | OK |
| P&L Overall | n/a | n/a | unchanged | unchanged | unchanged |
| P&L International | n/a | n/a | unchanged | unchanged | unchanged |
| Customer Acquisition | OK (fixed) | OK (fixed) | unchanged | unchanged | unchanged |
| Customer Overview / Retention / Purchase behaviour / Spend & discounts (desktop) | OK (+8 px caption gap) | OK (+12 px) | n/a | n/a | n/a |
| Customer Segments & RFM (desktop) | unchanged | unchanged | n/a | n/a | n/a |
| Customer Purchase behaviour (phone) | n/a | n/a | OK (fixed) | OK (fixed) | unchanged except the label |
| Customer other phone tabs | n/a | n/a | unchanged | unchanged | unchanged |
| Sales Offline MT GT (empty categories) | n/a | n/a | OK (fixed) | OK (fixed) | OK (fixed) |
| Ads (all, per channel, CRED), Overview, Sales (all channels), Inventory, Logistics cost, Support, CN, PC phone | n/a | n/a | unchanged | unchanged | unchanged |

Pixel diff method: 3 passes (before f4a86545 vs after). Pages that differed in pass 1 were re-shot on both sides; the differences that vanished were timing noise (Ads watchlist counts, loading skeleton caught mid-shot). Remaining differences besides the intended ones, all outside my files: Courier allocation header band (y 8-42, other agent's chip/nightly work), Logistics Performance (courier map/toggle/grouping, other agent), 14-30 px blips on Product Cost header at 360/390 (re-shot identical).

Reverted: nothing. Desktop pages other than the Customer Intel tabs: no CSS or component of mine reaches them (KpiTile, CompactRankRow, MobileRankedList are phone-only).

## Checks

- `npx vitest run`: 996 passed, 3 failed in `src/allocation/allocHistory.test.js` (another agent's Courier allocation work, passed 5/5 when re-run alone, so load/in-progress edits); no test touches my files.
- `npm run build`: OK.
- eslint on my changed files: 0 errors, 0 warnings.

## Waiting for OK

- P&L tiles now show the % under the amount on every channel tab (was hidden whenever a tile had a delta). Rows therefore get ~18 px taller on the phone; revert is the one-line `tileValue: undefined` in PnLMobileView if you prefer the old look.
- Group caption spacing change applies to all Intel tabs (consistent), not only Acquisition.
- The "8 px lower ROAS" could not be reproduced as a baseline difference (both at the same y); I treated the cramped caption as the cause. If you saw something else, send the viewport.
- No courier/site rows exist on the Customer phone page; clamp is applied to all name rows there.
- NavAI: no metric or endpoint changed, nothing to update.
