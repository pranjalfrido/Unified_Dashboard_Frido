# Main's real commits since the branch point, and how each looks in the new layout

Merged 21 Dec 2026: origin/main df12bbb0 into revamp/desktop. "Old layout" = flag off (and phone / tablet, which are never the new layout): behaves exactly as main. "New layout" = `.app-shell.nl`, desktop >= 1024 px.

| Commit | What | Old layout | New layout | Verified how |
|---|---|---|---|---|
| 3ff81dd1 (#153) | Agent Activity tab under Customer (`api/agent-activity.js`, `src/AgentActivityPage.jsx`) | Main's page unchanged | Sidebar sub-entry + header switch; scorecard card with skeleton, per-card error + Try again, Show all N, Export, focus ring (`src/customer/agent/AgentActivityV2.jsx`) | Browser at 1366 on the cached server with a synthetic `/api/agent-activity` answer (no live BQ): load skeleton, 25-agent list, Show all modal + Esc returns focus, error then Try again refetches, keyboard ring only |
| 840b6082 (#155) | Global spinning loader wired to the Agent Activity fetch | Unchanged (App `loading` is set by the page) | The overlay is skipped for this page; the card skeleton and the header refresh spinner (`onStatus`) show loading instead | Browser |
| a0e4af7e (#156) | Separate `customer:agent-activity` permission key | Unchanged | Same key gates the sidebar entry, the header switch and the page; a person with only that key still gets the Customer entry | `shell.test.js` (3 tests), `pnlAccess.test.js` count 62 |
| dbc94913 (#157) | Customer Support / Agent Activity default to MTD | Main's behaviour; the 1st-of-month edge now uses the previous full month (Suraj) | Same range for both pages (`mtdDefaultRange`, IST) | `partialDay.test.js`; browser: default 1-11 Dec at the 12 Dec fake clock |
| 052adef9 / 52e5e601 (#158) | Agent name search box in the channel row | Unchanged | Search box in the card header (clears on channel switch, as main) | Browser |
| 98373e57 | DateRangePicker calls `onRefresh` after Apply | Main's behaviour (the old Topnav pickers get the extra call) | The new header pickers pass no `onRefresh`; every page already refetches from the range state | Browser at 1366: Sales, Overview, Customer, Support, Agent Activity each fire the request after "Last 7 Days" |
| 21616597 | Remove accidentally committed `check-size.mjs` | n/a | n/a | n/a |
| 2b3698cb (#160) | Myntra Cancellation % from the resolved engine; clearer Returns % wording | Main's tab, unchanged | One Return % tile (cancel + RTO + return + CIR over resolved gross) equals main's Returns %; Cancel % is part of it, not added again; main's wording kept in the tile help | `myntraReturnTile.test.js`: new-layout value equals the tab formula; cancel <= return |
| f91ba682, 3cdf8e82, c6b2a397 (+ merge 9dcbcc68, #161, #162) | Phone Stock Explorer: product drill-down, SKU / category search, product-level status | Phone only; desktop and tablet do not render it | No effect (phone component under `src/inventory/mobile/`) | Phone pixel diff vs main (390, 360) in the release checks |
| bot commits (cache, weekly review, inventory history) | Data files | Same data | Same data | n/a |

Open point in main (not changed): with the old desktop layout, the Agent Activity page's top-bar date picker is the sales `filters` picker (main's Topnav only swaps in the Support range picker for `customer-support`), so changing it there does not change Agent Activity's range. The phone and the new layout use the right range picker.
