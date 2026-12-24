# P&L desktop, Phase 3 report (planning tools shell)

## What was built
- Tool shell in the new layout: opening a tool from the sub-row's **Planning tools** buttons shows "‹ Back to <channel>" and switchable tool tabs above the tool; the sub-row's tool buttons hide while a tool is open (no duplicates). Back returns to the same channel and sub-view.
- D2C: Price Simulator, Breakeven ROAS. Offline: B2B Costing Calculator, PO Approval Checker. Switching tools now works on Offline (it did not before). Tools, maths and stores are unchanged (same components).
- Deferred from D6: the three-sheet "Full export" is **not built**; the Export menu has Product P&L CSV and Watchlist CSV.

## Verification
| Check | Result |
|---|---|
| Open each tool, switch tabs, Back, inputs change results (D2C and Offline) | pass |
| Simulate from Biggest fixes / table opens the right tool on the product | pass (D2C → Price simulator, Offline → B2B costing) |
| Screenshots 1024–1920 with a tool open (`pnl_p3_*`) | scrollWidth = window; B2B costing at 1024 viewed: no overflow |
| Console | no errors |
| Tests / lint / build | as P2 |

## Final gates
| Gate | Result |
|---|---|
| Mobile guard on the final code (36 shots vs main `e343f91e`) | 24 identical, including all 6 P&L phone/tablet shots; the other 12 are the accepted Overview and Sales order/AOV differences; no other difference |
| Speed on dev server | SPEED_BASELINE.md "After P1–P3" |
| **Production-build speed gate** (RELEASE_NOTES.md): every page, old vs new layout, cold/warm, `vite build` + `vite preview` | **not run yet; required before any merge** |

## Decisions I made
Tool tabs use the same pill style as the channel strip (§1d); the shell shows only the tools of the open channel.
