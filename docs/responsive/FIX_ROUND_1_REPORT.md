# Fix round 1 report (13 Dec 2026)

Branch `revamp/desktop`, worktree `C:\wt-revamp`. Local commits only, nothing pushed, nothing on main. Read-only data (existing queries only), no credential files opened. Phone view unchanged.

## Commits (each fix separate)

| Item | Commit | What |
|---|---|---|
| F1 | `1de6ffc1`, `4ddcc257`, (tile label) | Two Return % numbers named apart everywhere. No calculation changed. |
| F2 | `073fd57b` (+ `8be88655`) | Return analysis: grey ▲/▼ while the range is maturing. |
| F3 | `8be88655` | Return analysis: Exchanges table fits; Cancellations card matches Products losing the most. |
| F4 | `9c02aa43` | Amazon Accounts total row: "SC only" on its own line. |
| F5 | `d0432245` | Estimated-days ⓘ on the Net, Orders, AOV, ASP change badges. |
| F6 | `93ae33b4` | Overview Channels table shows all channels. |
| A1 | `df00690a` | Return analysis opens on the D2C sub-tab you came from. |
| A3 | `54b813eb` | Overview Marketing, Customers, Logistics, Inventory tiles use the separators style. |
| A2, A4 | `323fd3c9` | BACKLOG: EBO location (needs store state/city in the EBO payload, query change); Return-analysis pre-built file covers only the default requests. |

F2's tile ⓘ icons were first placed inside the tile buttons (button inside button, a React warning); they were moved out in the F3 commit, so F2 and F3 share one commit for that file.

## Fix 1 — why the two Return % numbers differ (no calculation changed)

Same components, same gross, same order-date basis, same scope (D2C without International). They differ in one thing: **which days are estimated**.

| | **Expected return %** (D2C tab, Sales Overall, other channel tabs, Overview, P&L) | **Return % booked so far** (Return analysis page) |
|---|---|---|
| Formula | Σ over SKU × day of (cancel + RTO + customer-return CIR revenue) ÷ Σ gross revenue incl. GST. Exchange is not included. | (RTO + CIR + Return-status + prepaid cancellation revenue) ÷ gross revenue incl. GST. Exchange not included. |
| Days older than 15 days | what actually happened that day | what actually happened that day |
| Last 15 days | that SKU's own 30-day rate (window today−44 … today−14) × that day's gross, capped at the day's gross | only what is already recorded; no estimate |
| Why | returns take about 2 weeks to post, so the last days would read far too low | shows the raw record, so it rises for about 2 weeks after the range ends |
| Code | `api/_returnComponents.js` `resolveDailySkuComponents`, sums in `api/bq.js` (`shopify.resolvedDailySKU` / `resolvedAgg`) | `api/_bq.js` `computeNetRevenueMeasures` (`overallReturnPct`), called from `api/return-analysis.js` |

For a range that ends more than 15 days ago the two numbers are the same data, so they agree; the difference only shows on a range that touches the last 15 days.

**Worked example, 1 – 11 Dec 2026, D2C (all of it inside the 15-day window).** Gross incl. GST ₹12.56 Cr in both.

| Part | Expected (page, `public/sales-data.json`, built 12 Dec 05:26 UTC) | Booked so far (pre-built file, built 12 Dec 05:22 UTC) |
|---|---|---|
| RTO | **₹1.19 Cr** (9.5 %) — estimate from the 30-day rate | **₹0.35 Cr** (2.8 %) — posted so far |
| CIR | ₹0.78 Cr (6.2 %) | ₹0.46 Cr (3.7 %) |
| Cancellations | ₹0.65 Cr (5.2 %) | ₹0.68 Cr (5.4 %) |
| Total | **₹2.61 Cr = 20.8 %** | **₹1.49 Cr = 11.9 %** |

The gap is almost all RTO (₹0.84 Cr of the ₹1.12 Cr) and CIR (₹0.31 Cr): these have not been posted yet for orders placed in the last two weeks. Cancellations are close because they post within a day or two. A fresh read on 13 Dec shows booked = 13.0 % for the same range (RTO ₹0.41 Cr, CIR ₹0.53 Cr, cancel ₹0.70 Cr): the booked number keeps rising as returns post; the expected number does not move for old days. Neither number is wrong. When all days are older than 15 days they converge.

(The pre-built RA file is regenerated hourly, so booked values change with each build. Both pre-built files above are the 12 Dec snapshots shown in the before/after captures.)

**New names** (same in the page, ⓘ, `SALES_INTERACTIONS.md`, Overview tile, NavAI sheet):
- **Expected return %** — ⓘ "Cancellations + RTO + customer returns as % of gross. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post." Used on the Sales headline tile (every tab with it, incl. Sales Overall 17.7 %), the Returns card, the Overview tile. Table columns called "Return %" (Channels table, products, movers) are the expected method and keep their header (a column header is too narrow for the long name).
- **Return % booked so far** — ⓘ "Only returns already recorded. Rises for ~2 weeks after the range ends." Return analysis headline. A muted line under it reads "Expected: X%" (the D2C tab's Expected return % for the same range and sub-channel; for MyFrido / Mobility it needs the daily rows and shows once they have loaded).
- On a maturing range the Return analysis ▲/▼ and ⓘ say "Still maturing" (F2).

NavAI (no redeploy): `docs/PULSE_METRICS.md` + `frido-data-connector/knowledge/PULSE_METRICS.md` items 7 and 14e, both `PULSE_PLAYBOOK.md` (row "Returns" and the answer format), `ENDPOINT_MAP.md` (tile names) updated to the new names. **NavAI needs a canary redeploy** to pick up these edits and the earlier S3 sheet entries; not done.

## Other fixes
- **F2** `RA` tiles Return %, RTO %, CIR %, Exchange % show their ▲/▼ in grey with a "still maturing" ⓘ while the maturity banner shows; Cancel % stays coloured.
- **F3** Exchanges: SKU and product share one cell (product on a muted second line), the three swap columns all fit at 1440 expanded, smaller paddings; Products losing the most shows 6 + "Show all 183"; the Cancellations chart is taller so both cards end at the same height (checked at 1440).
- **F4** Amazon Accounts total row: "SC only" on its own muted line under the number (Orders and AOV).
- **F5** Flipkart (and Myntra, the other tab with estimates): Net, Orders, AOV, ASP badges were already grey; each now carries the ⓘ "Incl. N estimated days …". The headline "incl. N estimated days" tooltip was empty (its text was never defined); it now has text. Not changed: the December-pace deltas (they include estimated days too) — left as is, tell me if you want them grey.
- **F6** Overview Channels table: all 11 channels as rows, no fold; scrolls inside the card with sticky header; "Not in the page total" row stays at the bottom. Folded rows' numbers equal the old fold total (Zepto 8.73 + Instamart 6.77 + Firstcry 0.62 + CRED 0.60 = ₹16.72 L).
- **A3** The Overview "Expected return %" tile label wraps to two lines instead of clipping; the Sales-trend row is 12 px taller.

## Verification

Servers: dev server 5199 and read-only data server 3000 (same as S2–S5 checks), real data, 1 – 11 Dec 2026 (clock 12 Dec 10:00 IST).

**Before/after parity** (text of the whole page before the round vs after; before = `.tmp_dump_*_before.txt` at 1440, after = `*_after.txt`). Data did not change between the two (saved disk cache), so no number differs because of returns posting.

| Page | Result |
|---|---|
| D2C tab | identical; only the label "Returns %" → "Expected return %" (2 places) |
| EBO | identical; only the same label change |
| Amazon | identical; "SC only" moved to its own line (4 lines) |
| Flipkart | identical; 4 added ⓘ |
| Return analysis | every number identical (token comparison: 3,544 before / 3,531 after; the only differences are the 4 "Products losing" rows 7–10 now behind "Show all", and tab/newline whitespace); labels renamed; "Expected: 20.8%" added |
| Overview (1280, 1440, 1920) | identical; "Return %" tile label, section subtitle, and the 4 smaller channels now shown as rows with the same numbers |

**Click-through:** Return analysis 46-step script passes (CSV downloads, sub-channel toggle, back restores the sub-tab and scroll); Overview 21-step script passes. Opening Return analysis from MyFrido now stays on MyFrido.

**Screenshots** (suffix `_F1`, `C:\wt-revamp-baseline\desktop\`): Overview, D2C, Amazon, Flipkart, EBO and Return analysis at 1024, 1280, 1440, 1920 × rail and expanded (56 captures): `scrollWidth == window` on all, no pages errors. Text-clip check: the Overview "Expected return %" tile label was clipped in the first run; fixed (above), 0 clipped after. The Overview Marketing table at 1024 expanded reports its ROAS column cut off inside the card (card clip check); this is the existing table in the narrow card, not caused by this round; parked for the Phase D sweep.
- Console: 0 page errors, 0 React warnings. The two "Failed to load resource" lines per page are the test harness aborting the Supabase and non-data API calls.

**Tests / lint / build:** vitest 457 pass + 1 known failure (`pnlAccess` 55 vs 60, unrelated); ESLint clean on the files touched; build and mobile guard: see below.

**Build:** `vite build` OK.

**Mobile guard:** 36 captures (6 pages × 6 sizes) new code vs control commit `e343f91e`: 35 identical on the first run; `customer/844x390` differed once, and a re-capture of the new code is byte-identical to the control (same capture noise seen in earlier rounds), so 36/36.

