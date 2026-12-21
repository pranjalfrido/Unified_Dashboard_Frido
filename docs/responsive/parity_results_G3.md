# Parity results G3: Logistics (Performance + Cost), phone / tablet

Built on `fix/mobile-parity` (cached API :3020, fake clock 12 Dec 2026 10:00 IST, admin). Phone / tablet only; desktop code untouched. Screenshots: `.parity/g3/before|after` (not committed).

## Built
| Item | Result |
|---|---|
| M24 FASR / RASR change = change of the rate | fixed (`rateDelta`, perfMobileData.js). Forward ▲6.1% / ▲4.7% = desktop |
| M25 Reverse: "Failed pickup %" tile (cancelled / reverse shipments, rise red), reverse wording in tile text and in the scorecard rows; empty RTO card hidden in Reverse | fixed. 22.6% = desktop; FASR ▲4.0%, RASR ▼66.7% = desktop |
| M26 Total attempted tile (count, change of the count, "x% of total") | fixed |
| N10 all-dash scorecard columns hidden (sort sheet + detail sheet); tile sub-lines as desktop ("x of y shipments", "x% of total"); RTO red rule already equal to desktop; Z-RTO tile dropped (owner decision) | fixed |
| M27 Cost Overview "% of value": same expression as desktop (`logisticsPct`, else B2C basis) | fixed: 9.28% = desktop |
| M28 Cost changes = selected month vs month before (Overview total, B2C, FTL/PTL, 3PL), hidden for several months / part-invoiced month / unpriced lines / unmatched sites; B2C subtitle "Oct vs Sep" | fixed. B2C ▼7.4% = desktop (was ▼30.1% Nov vs Oct). In `LogisticsCostPage.jsx` only the phone branch: `mom` uses the full-month rule when `costMobile` |
| M29 Part-invoiced months | partly: named in a note above the chart ("Nov 2026 is part-invoiced ... left out of every vs-previous change"), tagged "part-invoiced" in the B2C and FTL/PTL month lists, excluded from every change. NOT hatched: the phone trend is the shared `MasterTrendCard` line (G4 kit); hatching needs a new kit prop. -> waiting for OK |
| M30 Unpriced invoices note (B2C and FTL/PTL, desktop wording) and "sites billed but not matched" note (3PL) | fixed; change hidden while present |
| NICE chart colours | fixed: `SERIES` ramp for split bars (Overview, 3PL, FTL type mix, RTO ageing legend), `BAR_ONE` for single share bars; no grey in data |
| M31 Courier allocation phone page | NOT built (L, needs scope OK) -> waiting for OK (plan below) |

New files: `src/logistics/mobile/PartialNote.jsx`, tests `perfMobileData.test.js`, `costMobileData.test.js` (11 tests: rate changes, Reverse, all-dash columns, headline changes, part-invoiced rules; Overview checked against desktop `ovChange`).

## Baseline rows, before -> after (G3)
| # | Metric | Desktop | Phone before | Phone after |
|---|---|---|---|---|
| 48 | Performance RTO % | 6.3% | 6.3% | 6.3% match |
| 49 | FASR % change | ▲ 6.1% | ▲13.0% | ▲6.1% match |
| 50 | RASR % change | ▲ 4.7% | ▲11.5% | ▲4.7% match |
| 51 | Reverse Failed pickup % | 22.6% | not shown | 22.6% match |
| 52 | Bluedart RTO % | 7.0% | 6.96 | 6.96 match |
| 53 | Cost total | ₹4.10 Cr | ₹4.10 Cr | match |
| 54 | Logistics % of value | 9.28% | 6.01% | 9.28% match |
| 55 | B2C cost change | ▼ 7.4% | ▼30.1% | ▼7.4% match |
| 56 | Bluedart cost | ₹1.51 Cr | ₹1.51 Cr | match |
| 68 | Reverse: tile | Failed pickup % 22.6% | RTO 0.0% | Failed pickup % 22.6% match |
| 69 | Reverse FASR change | ▲ 4.0% | ▲53.7% | ▲4.0% match |
| 70 | Reverse RASR change | ▼ 66.7% | ▼50.8% | ▼66.7% match |

(`node .parity/check.mjs --only L`: 9 of 9 match; rows 68-70 read with `.parity/probe3.mjs`.) Extra checked after: Total attempted tile 95.0K ▲6.4% (Forward), Cost Overview total ▼3.3% vs Sep 2026, FTL/PTL ▲6.6% vs previous month, 3PL ▲3.5% vs Sep (red, cost up).

## Coverage checklist (G3 rows)
| Page / tab | Drill-down | Matches desktop now | Result |
|---|---|---|---|
| Logistics Performance Forward | courier sheet, RTO ageing / delivery ageing / reasons, NDR sheet, weight, geography | yes | fixed (M24, M26, N10) |
| Logistics Performance Reverse (Filters > Courier direction) | same | yes (tile, FASR, RASR) | fixed (M25); separate Reverse tab on phone -> waiting for OK (owner: reachable via Filters, no new tab) |
| Logistics Cost Overview | partner sheet, month list | yes | fixed (M27, M28); hatching waiting for OK (M29) |
| Logistics Cost B2C | courier sheet, monthly list | yes | fixed (M28, M30); hatching waiting |
| Logistics Cost FTL/PTL | lane / transporter sheets | yes by code and unit test (change ▲6.6%, not comparable with a desktop figure in the baseline) | fixed (M28, M30); hatching waiting |
| Logistics Cost 3PL | warehouse sheet | yes by code (cost vs previous month, notes) | fixed (M28, M30); hatching waiting |
| Courier allocation (Overview, Rule proposals, Pincodes, Standards & cost) | rule / pincode / account | no | waiting for OK (M31) |
| CN received | list | not changed | skip (no revamp number change; not baselined) |

## Visual QA (screenshot of every changed screen, loaded + loading)
| Screen | 390 | 360 | 768 | 1366 | Result |
|---|---|---|---|---|---|
| Performance Forward | ok | ok | ok | same as base | OK (new Total attempted tile, 10 tiles even grid) |
| Performance Reverse | ok | ok | ok | same pixels except sub-pixel noise | OK; fixed: empty RTO card hidden, scorecard rows read "failed pickup" |
| Cost Overview | ok | ok | ok | same as base | OK; fixed: note wording ("figures are incomplete") |
| Cost B2C | ok | ok | ok | same as base | OK |
| Cost FTL/PTL | ok | ok | ok | same as base | OK |
| Cost 3PL | ok | ok | ok | 1px-level noise in the strip, crops identical | OK |
No horizontal scroll on any phone / tablet screen; loading states identical to base (skeleton unchanged). Pixel diff vs `fix/mobile-skeletons` 46cc7f45 (shared tree, so also contains G4 kit colour work): phone loaded screens differ only in the intended areas (tiles, notes, scorecard rows, split-bar colours); desktop 1366 loaded: 3 of 6 identical, the others differ only by anti-aliasing noise (crops compared); loading shots differ only by shimmer animation.

## Waiting for OK
1. **M31 Courier allocation on phone** (L). Draft plan: new `src/allocation/CourierAllocMobile.jsx` reading `public/alloc/*.json` through `allocData.js`; cut 1 = Overview + Rule proposals as ranked lists and sheets; cut 2 = Pincodes and Standards & cost; route `CourierAllocationPage` to it below 1024 px. Needs scope OK (admin ops tool).
2. **M29 hatched part-invoiced bars**: needs a `partialKeys` prop on `MasterTrendCard` (G4 kit) to draw the month hatched; today only a note and list tags.
3. **Reverse as its own tab on phone**: stays under Filters (owner), listed as requested.
4. Desktop quirk, not changed: Cost Overview tile "Logistics % of value" prints the all-cost figure (9.28%) under the sub-line "B2C basis · freight value pending"; the phone matches the desktop exactly.

## NavAI note
Phone presentation only; no endpoint, metric or definition changes. `docs/PULSE_METRICS.md` item 60 ("phone still shows the count-based change") is now stale: reword it. No canary redeploy needed.
