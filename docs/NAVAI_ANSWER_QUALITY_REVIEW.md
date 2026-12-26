# NavAI answer-quality review: 10 complex answers on live 00101-bel

20 Dec 2026. Source: `C:\temp\navai-timing-complex.json` (saved answer texts, no live calls). Reproduce: `node frido-data-connector/scripts/review-answers.mjs C:/temp/navai-timing-complex.json`.

Rules (Suraj, 20 Dec): 1 product-match noise, 2 raw / non-Cr-L-K rupees, 3 internal names, 4 product CM2, 5 weekdays and invented causes, 6 length and format, 7 "Unverified" prefix on page data, 8 one figure per metric.

## Rules each answer breaks today (before the fix)

| # | Question | Chars (limit) | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | MyFrido revenue vs previous period | 855 (900) | | | X | | | | | X |
| 2 | Delhivery vs Bluedart delivery rate | 1,117 (900) | | | | | | X | | |
| 3 | D2C vs Amazon CM1 % and CM2 % | 1,203 (900) | | | | | | X | | |
| 4 | Full D2C P&L last month | 3,291 (1,800) | X | X | | | | X | | |
| 5 | D2C products with negative CM2 | 2,501 (900) | | X | X | X | | X | | |
| 6 | Why did RTO % change | 2,108 (1,800) | | | | | | X | X | |
| 7 | Why did D2C revenue drop last week | 2,561 (1,800) | | X | X | | X | X | | |
| 8 | Avg in-transit TAT, EDD breach, worst courier | 1,292 (900) | | | | | | X | | |
| 9 | Why Avg Sale differs from D2C DRR | 3,414 (1,800) | | | X | | | X | | |
| 10 | FR-OPC-M1 to BLR for 40 days | 2,999 (1,800) | | | X | | X | X | | |

What each cell is:

- 1 (row 4): "Full Finger With Touch Screen Finger Sport Gloves, 4 SKUs" opener and a "did not appear in the top 10" note.
- 2 (rows 4, 5): "(raw 21365735)" values and plain rupee digits (-₹37,553). Row 7: ₹1,517.81.
- 3: row 1 `shopify.prevNetCalc.netRev` and "connector result"; row 5 "the P&L tool ... not returned by the tool"; row 7 `dailyArr`; row 9 table and file names, dbt, BigQuery; row 10 `inv_snapshot`, "query returned", SQL.
- 4 (row 5): said CM2 is "browser-computed, not returned by the tool" and listed negative-CM1 products as negative-CM2.
- 5: row 7 wrote "30 Nov (Sun)", "7 Dec (Sun)" and every other weekday one day off (30 Nov 2026 is a Monday), and blamed a "sale event / Cyber Monday" that no data shows. Row 10 called the spike days "all sale/event days" and "post-sale" without data.
- 6: length over the limit in 9 of 10 answers; `---` separators in rows 4, 6, 7, 9, 10; "Great question." plus three heading levels in row 9; "Here's the full head-to-head:" lead-ins in rows 2 and 3 (counted in the length and format check only when they are the opener).
- 7 (row 6): "Unverified, please cross-check Logistics → Performance:" on page data.
- 8 (row 1): net ₹12.49 Cr and ₹13.22 Cr both shown with an explanation.

## What code now fixes, and what needs the prompt or the model

Result of running `sanitizeAnswer` over the saved texts, then the audit again:

| Rule | After the sanitizer | How it is fixed |
|---|---|---|
| 1 product noise | gone (row 4) | matcher stop words (so no product block is sent) + opener stripped |
| 2 raw / plain rupees | gone (rows 4, 5, 7) | sanitizer; also one formatter (K tier) |
| 3 internal names | gone (rows 1, 5, 7, 9, 10) | sanitizer drops the parenthetical or sentence |
| 4 product CM2 | **still wrong in the saved text**: the answer says "browser-computed" | needs the fixed tool (CM2 is now returned) and the model using it; the guard cannot invent the numbers. The audit flags the phrase for the harness. |
| 5 weekdays | corrected by code; invented causes dropped | sanitizer + weekdays in the Dates block |
| 6 format | separators, filler, lead-ins, heading levels gone | sanitizer |
| 6 length | **still over the limit in all 9** (e.g. row 4: 3,291 to 2,780 characters) | prompt only (rule 6 in `answerRules.js`); the harness now reports characters and the limit |
| 7 Unverified prefix | gone (row 6) | tools stop asking for it + sanitizer |
| 8 one figure | gone for the row 1 pattern | phrase-based sanitizer; which figure is "the page's" is a prompt rule |

Caught by code: 1, 2, 3, 5, 6 (format), 7, 8 (known phrases). Needs prompt or model behaviour: 4 (partly fixed by the tool), 6 (length), 8 (the general case) and "possible reason" wording in 5.

## Other findings (outside the 8 rules)

- Row 10 (FR-OPC-M1 to BLR) took 210 s and did not give the quantity: it wrote "which I cannot compute here" instead of 22.27 x 50. That is a transfer-plan problem for Phase 2 of the speed plan, not an answer-format one.
- Row 7 took 80 s.
- Rows 2, 3 and 8 are correct in content; they only break the length rule.
