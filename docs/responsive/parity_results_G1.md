# G1 parity results: Sales + Overview (phone/tablet)

Branch fix/mobile-parity. Fake clock 12 Dec 2026 10:00 IST, range 1-11 Dec vs 20-30 Nov, cached API. Desktop at 1366 unchanged (pixel diff vs 46cc7f45 is identical except animation-timing noise on the pace bar and shimmer on loading frames).

## Built
M1 Return % / Expected return % tile on every channel (points change, "limit N%" sub, Blinkit/Instamart/Zepto "Not available"); M2 Orders tile + deltas on every channel incl. Amazon, CRED, Firstcry, Myntra; M3 gross/net/orders/AOV/ASP deltas from the desktop headline model (partial current day excluded); M4 D2C sub-tab own previous period; M5 Offline credit notes tile + Return % (credit notes as % of gross); M6 geo rows on gross (D2C states were net-scaled); M7 Overview logistics on the matured window, tiles not coloured while immature; M9 Overview headline from the same model; M10 Overview Marketing card (gated by `overview:ads`); M11 "Where gross revenue goes" card (Overview, Offline); M12 Return analysis rates in points, label "Total return % · booked so far"; M13 International shows rupees and orders; M14 Avg net/day (change = net change, W14); M15 month pace card; M16 EBO stores sort "Booked return %"; N3 previous-range label; N15 Mobility "not on Mobility list" note; N16 "x% of gross has no location" note. Flipkart Delivered % tile, Myntra Active products.

## Skipped / waiting for OK
| Item | Status | Reason / draft |
|---|---|---|
| M11 on Sales > Overall | skip | desktop Sales Overall has no such card (only Overview and Offline) |
| N4 Top movers | waiting for OK | per owner; draft: top 3 up / top 3 down categories vs previous period, same rows as the desktop card |
| N5 Needs attention | waiting for OK | per owner; draft: list of channels over the return limit or with falling net, tap to open the channel |
| M16 "Reconciling difference (net basis)" row on D2C Sub-channels | waiting for OK | row only appears with an old data file; not reproducible in cached data |
| Marketing card "open Ads" link | waiting for OK | OverviewPage has no navigation prop; card is read-only |

## Phone vs desktop numbers (spot check, same page, range and filters)
| Screen | Number | Phone | Desktop |
|---|---|---|---|
| Overview | Gross / delta | Rs 23.56 Cr, down 5.3% | same |
| Overview | Net rev delta | down 1.9% | same |
| Overview | Orders delta | down 2.1% | same |
| Overview | Return % | 17.3%, down 2.1 pts | same |
| Overview | December pace | Rs 66.40 Cr, up 6.9% vs Nov at this point | same |
| Sales/Overall | Exp. return | 17.3%, down 2.1 pts | same |
| Sales/Overall | ASP | Rs 1,367, up 11.2% | same |
| Sales/D2C (sub-tab Overall) | Net delta | down 7.6% | same |
| Sales/D2C | Exp. return | 20.2%, down 1.3 pts | same |
| Sales/D2C > Mobility (sub-tab) | Gross delta | up 50.2% | same |
| Sales/D2C > Mobility | Exp. return | 18.4% | same |
| Sales/Amazon SC | Net | Rs 1.90 Cr | same |
| Sales/Amazon SC | Gross | Rs 2.21 Cr | same |
| Sales/Amazon VC | Return % | 20.6% | same |
| Sales/Amazon VC | Net | Rs 2.17 Cr | same |
| Sales/Flipkart | Net delta | up 67.2% | same |
| Sales/Flipkart | Delivered % | 94.5%, up 1.0 pts | same |
| Sales/Offline | Credit notes | Rs 9.12 L | same |
| Sales/Offline | Return % | 5.4%, down 12.9 pts | same |
| Sales/Myntra | Active products | 73 | same |
| Drill-down: D2C state sheet (Maharashtra) | share of gross | gross basis, same rows as desktop states | same |

Unit test `src/sales/salesParityMobile.test.js` ties the phone tiles to the desktop `headlineModel`, W14, points change and gross geo.

## Coverage (G1 rows)
All Sales channels and sub-channels: Overall, D2C (Overall / MyFrido / Mobility), EBO, Amazon (Overall / SC / VC), Flipkart, Blinkit, Instamart, Zepto, CRED, Firstcry, Myntra, Offline (Overall / B2B / Stockist / MT GT / Misc), International, Return analysis: fixed (tiles, deltas, wording as above). Drill-downs (category, product, state/city, store) use the same rows; geo fixed. Sheets: unchanged. Overview: fixed.

## Visual QA (screenshots at 390 / 360 / 768 / 1366, loaded and loading; no horizontal scroll on phone)
| Screen | 390 | 360 | 768 | 1366 |
|---|---|---|---|---|
| Overview | OK | OK | OK | OK (unchanged) |
| Sales all, D2C, Mobility, Amazon SC/VC, Flipkart, Blinkit, Offline (+Stockist), EBO, Myntra | OK | OK | OK | OK (unchanged) |
| Return analysis | OK | OK | OK | OK |
Fixed during QA: duplicate "no location" note on D2C sub-tabs. Known cosmetic: Offline hero sub-line wraps to a second line at 360 (not clipped).

## Checks
vitest: only the 3 known failures. Build OK. eslint: no new errors (App.jsx and D2CReturnAnalysisTab have the same pre-existing ones). Not done: the automated `check.mjs` before/after run, and pixel-diff lists were checked by size/region only.

NavAI: phone-only presentation, no endpoint change; `docs/PULSE_METRICS.md` wording may need a refresh, no canary redeploy.
