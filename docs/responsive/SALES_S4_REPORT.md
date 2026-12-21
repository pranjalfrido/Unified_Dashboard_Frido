# Sales S4 — D2C Return analysis, new desktop layout (Phase B, 13 Dec 2026)

Branch `revamp/desktop`, local commit `01c316ea`. New layout only (admin "Use new layout", 1024 px and wider). The old page and the phone view are unchanged and still used when the new layout is off.

New file `src/sales/desktop/ReturnAnalysisV2.jsx`; wiring in `SalesPage` (`v2Ret`). It calls the same hook (`useReturnAnalysis` → `/api/return-analysis`, or the hourly pre-built file) and the same helpers (`groupReturnTrend`, `reasonsFor`, `reasonProducts`, `exportExchangeCsv`, `sizeSwapPct`, `exchTone`, `immatureSince` / `maturityText`, `rememberSalesSpot`). No API, SQL or metric change.

## What was built (per SALES_INTERACTIONS.md, "D2C · Return analysis")
- Header row: **← D2C** (back to the D2C sub-tab and scroll spot it was opened from), title, Overall / MyFrido / Mobility.
- Maturity banner when the range ends within 14 days.
- Headline: D2C Return % (click = chart), change in points, "₹ returned of ₹ gross", "Against the limit" bar (25 %, headroom), RTO / CIR / Cancel / Exchange / Revenue tiles (click = chart daily/weekly/monthly, limit line on Return %), "Why customers return" (top 6, Show all).
- What drives returns?: By product (search, Revenue/Qty, CSV, expand to SKUs, sortable, weighted total), By payment type, Return reasons (All / CIR / Exchange, product slicer, expand to sub-reasons), Products losing the most (Revenue/Qty, Payment ▾ refetches, Show all), Cancellations · days after order (Sub-categories ▾ multi + search + Apply/Clear, last 6 months).
- Over time: Last 12 months (Chart / Table, Qty/Revenue), Exchanges by SKU (search, CSV, most common swap with "size swap" chip, sortable).
- Data status strip (honoured: date, sub-channel, category, sub-category, launch age; not applied: SKU, payment, voucher).

## Gate B
1. **Numbers parity** — old page vs new page, same range (1 – 11 Dec 2026), same source, scraped from both pages (`.revamp-par.mjs`):

| Block | Old page | New page | Result |
|---|---|---|---|
| Return % / RTO / CIR / Cancel / Exchange | 11.9 / 2.8 / 3.7 / 5.4 / 3.8 % | same | identical |
| Revenue | ₹12.56 Cr | ₹12.56 Cr | identical |
| Payment type (Prepaid, COD, PPCOD, Overall × 5 rates) | 3.7/1.1/4.6/4.5/9.4 · 8.7/7.8/2.0/2.4/18.5 · 11.2/0.2/0.2/0.5/11.6 · 5.4/2.8/3.7/3.8/11.9 | same | identical |
| By product (227 rows, all 5 rates per row) | — | — | identical row by row |
| Top 10 "losing the most" | same list and order (same array) | | identical |
| Return reasons (8 reasons: counts, shares) | 2,517 / 2,462 / 1,114 … 6,690 total | same | identical |
| Last 12 months (13 rows × 5 rates) | — | — | identical |
| Exchanges by SKU (200 rows: qty, %, swaps) | — | — | identical |

Only difference: rupee format. The new page uses the Overview format (₹99,959) where the old page shows ₹99.96 K — same value. Sub-channel switches (MyFrido 13.2 %, Mobility 11.2 %, Overall 11.9 %) come from the API's own answers. No fractional counts, no 0.0 % rows that are not real zeros, totals add up.
2. **Click-through** (`.revamp-raclick.mjs`): 46 / 46 pass — open from the D2C Returns card, three sub-channels (refetch), all six rate tiles + big number, daily/weekly/monthly, Show all reasons, tooltip, product search / Qty / sort / expand SKUs / CSV, payment Qty/Revenue, reasons All/CIR/Exchange + product slicer + expand, Losing Qty / Payment refetch / Show all, Cancellations dropdown (open, search, pick, Apply, Clear, outside-click), Months Chart (4 rates) / Table / Qty, Exchanges search / sort / CSV, Filters, Export, ← D2C (D2C sub-tab and scroll restored). 0 page errors.
3. **Screenshots**: 1024 / 1280 / 1440 / 1920, rail and expanded → `C:\wt-revamp-baseline\desktop\ra_D2C_*_B.png`. 8/8: `scrollWidth == window width`, no clipped text. At 1024 the wide tables scroll inside their card with a sticky first column.
4. **Mockup**: there is no Return analysis page in the HTML mockup; built from the SALES_INTERACTIONS.md section, in the same card / table / toggle style as the Sales tabs (no mint headers, no monospace).
5. **§8 checklist**: ticked (patterns §1d, tables sticky header + scroll inside card ≤ 425 px, toggles, pills, empty states one plain line).
6. **Mobile**: 36/36 identical (see S3 report; the two first-run differences were capture noise).
7. vitest 457 pass + 1 known `pnlAccess` failure; build OK; ESLint clean on the new file.
8. 0 page errors; one React key warning found and fixed.
9. **NavAI**: nothing to change — no page logic, metric or endpoint changed (same API, same numbers). No redeploy needed for S4.

## Decisions I made
- Opening Return analysis keeps today's behaviour: the sub-channel starts as Overall (the existing URL sync clears it). The new header toggle then sets MyFrido / Mobility without leaving the page.
- Limits colouring follows the spec (amber / red): Cancel 3 / 4, RTO 9 / 12, CIR 9 / 12, Exchange 6 / 8, Total 23 / 25. The old page marked red at 3 / 9 / 9 / 6 / 20. (Colour only, no number changes.)
- Headline shows "₹ returned of ₹ gross" only: `kpis` has no order count, and no new field is allowed.
- Cancellation chart stacks by days-after-order bucket (the tooltip's own split) rather than by category; same data, easier to read.
- "Products losing the most" shows the top 10 with Show all (old page scrolled the full list).
- Rupee amounts use the Overview format.

## Not built / notes
- Back link restores the D2C sub-tab and the scroll position the page was opened from (tested from the Returns card). When opened from the tab-strip button at the top of the page the saved position is the top.
- The phone "⋯" menu items for this page (CSV exports) are kept.
