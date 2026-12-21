# P&L fix round report (14 Dec 2026)

Branch `revamp/desktop`, local commits only, nothing pushed, nothing on main, no data written, no new SQL. New layout stays behind the admin switch; mobile untouched. Compared with the mockup at 1440.

## Fixes (one commit each)
| # | Fix | Result |
|---|---|---|
| 1 | D2C **Biggest fixes** | Button is now a short **Simulate** (full name "Price simulator: <product>" on hover); tag, ₹ amount and button sit in their own columns, names and the CM1 / S&D / COGS line are ellipsised with the full text on hover. Checked at 1024, 1280, 1440, 1920: nothing overlaps (the line fits in full at 1440). |
| 2 | **Product P&L table** | Category narrowed to 66 px, product column ≥ 250 px (about 340 px at 1440: names like "Cloud Comfort Arch Support Slippers" read in full), number columns trimmed. **Returns % and Ads % now 1 decimal** (rows, SKU rows, total, CSV). |
| 3 | Overall **Where each rupee goes** | Same card as D2C (title + toggle on top, chart full width, note in the footer). Cause: a second class named `.br` in the Overall file (the profit bars) clashed with the bridge card. Renamed. |
| 4 | Overall **Channels table** | All 13 channels accounted for, see list below. Myntra, CRED and Firstcry now sit in the main table with their GM; International is the only row under "Not in the margin totals", with its reason beside it. The 520 px scroll cap that hid the last rows is gone. |
| 5 | **Margin vs size** | Kept (it reads now): Y axis 0–50 %, X axis in ₹ (square-root spacing, said on the chart), three biggest channels named with their CM1 %, every dot has a hover title. |
| 6 | **Estimated days** (Flipkart, Myntra) | Gross, Net, ROAS and the bridge's revenue steps go grey (no ▲/▼ colour) with "incl. N estimated days" and an ⓘ, as on Sales. Margin changes stay coloured (they use actual net only). |
| 7 | **Full P&L export** | Export menu → "Full P&L (Excel, 3 sheets)": Product P&L (same rows as the CSV: 226 on D2C), Watchlist (105), Channel summary (bridge lines + KPIs with change vs previous). Built from what is on the page, nothing re-fetched. Overall has no export (nothing per product); say if you want a Channel summary there. |
| 8 | **Date-change speed** | See below: not heavier. |
| 9 | Filtered numbers | See below: 410 PASS, 2 flagged and explained. |
| 10 | NavAI sheet | `docs/PULSE_METRICS.md` (14h entry) + test row 135 in `docs/pulse_test_set.csv`: P&L Offline net follows Sales (credit notes ex GST). |
| – | Backlog | Launch-age filter parked in `docs/BACKLOG.md`. |

### Channels on Overall and why each sits where it does
In the table with GM (and CM1 / ad spend / CM2 where they exist): **D2C, EBO, Amazon, Flipkart, Blinkit, Instamart, Zepto, Offline Sales** (full costs); **CRED, Firstcry, Myntra** (GM only: no shipping-and-fulfilment rates yet, so no CM1; Myntra's cell now says so on hover). Under "Not in the margin totals": **International** (COGS for International products is not reliable yet, so margins are blank by design). Totals add the channels that have each figure (GM 11 channels, CM1 8; the footer says so). Table order = tab order.

## Speed (item 8): raw MB 123.8 → 133.8 was not a regression
Same harness, two quick date changes then 6 tab clicks, this time run on **main's code (e343f91e, a plain export) and on the branch**:
| | Main | Branch (old layout) | Branch (new layout) |
|---|---|---|---|
| Raw MB / gzip MB | 133.8 / 8.5 | 133.8 / 8.5 | 133.8 / 8.5 |
| Calls | 28 | 24 | 24 |
| Duplicate `/api/bq` | 0 in this run (4 in the first baseline run) | 0 | 0 |
With a 50 Mbit/s throttle: **main 133.8 MB (nothing cut off), branch 128.2 MB**: the superseded Dec 6–12 `pnl_detail` download is aborted mid-way on the branch (`FAILED` in the log) and is not on main. So the +10 MB was run-to-run timing (the first baseline had partly aborted transfers on main); like for like the branch is never heavier and lighter on a slow connection. The 4 extra calls on main are `cogs-monthly` 404 retries (local server has no such endpoint). Still open, not part of this round: `pnl-data-lastmonth.json` (53.9 MB) and `sales-data.json` (10.8 MB) load on /pnl.

## Verification
- **Parity, new vs old layout** (helper, live code, both layouts; Overall, D2C Overall/MyFrido/Mobility, EBO, Amazon SC/VC, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International, Offline + subs): **no unexplained numeric difference**.
  | Range | Channel tabs PASS / DIFF / N-A | Overall + D2C PASS / DIFF / N-A |
  |---|---|---|
  | 1–11 Dec | 1003 / 17 / 7 | 240 / 0 / 26 |
  | 20–30 Nov | 1013 / 7 / 7 | 243 / 0 / 26 |
  | 1–30 Nov | 1025 / 7 / 7 | 243 / 0 / 26 |
  All DIFFs are presentation: estimated-days label on Flipkart/Myntra, Returns card or COGS step absent where the old card said "Not available" (Blinkit, Instamart, Zepto, International, Offline MT GT), 8 Offline Stockist sub-lines on a negative-net period, S&D sign convention. **The two documented corrections do not show here** because both layouts run the branch's code; they were measured against main in the earlier rounds (RELEASE_NOTES.md). (36 "Sales gross undefined" lines are a harness artefact: Sales capture files were not in that folder.)
- **Filtered numbers, live, read-only (item 9)**, 1–11 Dec, D2C / Amazon / Overall, Category = Orthotics, then + largest sub-category (Orthotics Posture Corrector Pro), then Clear: **410 PASS, 2 flagged, 0 N/A** (same as the earlier round). Flag 1: harness read tooltip text for D2C CM2 %; by hand both layouts show −3.3 %. Flag 2: Amazon has no sales for that sub-category (₹0 against ₹0, "0 units · SC + VC" vs "—"): not a numeric test; Amazon with Category only is a real one and passes. Clear returns the unfiltered numbers on all three tabs. Every `/api/bq` call returned 200.
- Screenshots 1024 / 1280 / 1440 / 1920 (Overall, D2C, Flipkart; touched cards re-shot): page width = window width everywhere, no clipping.
- Controls clicked: Simulate, Columns, Export → Full P&L (file opened and its three sheets read back), Overall channel links, rupee-bridge ₹ / % toggle, the estimated-days ⓘ, Margin vs size hover. No console errors (only the known local 404s).
- vitest 481 pass, 1 known failure (`pnlAccess`, 55 vs 60). eslint: `src/pnl/desktop` 0 errors 0 warnings; `PnLPage.jsx` unchanged at its 7 old errors (one comment-only edit). `vite build` passes.
- Mobile guard: `.revamp-guard.sh p7` (36 shots vs main e343f91e): **24 identical, including all 6 P&L shots**; the 12 that differ are the accepted Overview and Sales order/AOV differences (unchanged from before). `src/` verified back at HEAD afterwards.

## Left for you
- Production-build speed gate (every page, old vs new, cold/warm) is still **not run**: required before any merge.
- A plain copy of main's source used for the speed comparison is left at `C:\tmp_main_e343` (no git, node_modules link removed, server stopped). I may not delete it; please delete the folder.
- NavAI: entry and test row added; **no redeploy done: NavAI needs a canary redeploy** after release.
