# NavAI answer format

19 Dec 2026, branch `navai/speed`. Two parts:

1. The **fast-lane format**, built and tested in `frido-data-connector/lib/fastLane.js` `formatAnswer()`.
2. The **proposed format rule for agent answers**. Not built yet: it is a knowledge change for Phase A of `NAVAI_SPEED_PLAN.md`.

## 1. Fast-lane answer (built)

```
**<value>** · <metric label> · <scope> · <range>
<one-line note, only when the number needs it (definition, count behind a %, "provisional")>

| <breakdown column> | <metric> [| Shipments] |      ← at most 8 rows, only when the entry has one
| --- | --- |
| … | … |

Source: <dashboard page> · dashboard file <file>, data as of <d Mon HH:MM IST>.
```

Example, from the 15 Dec files:

```
**₹9.01 Cr** · Total ad spend (all platforms + CRED marketing) · all channels · Nov 2026 (1–30)

| Platform | Spend |
| --- | --- |
| Meta | ₹7.26 Cr |
| Amazon | ₹1.30 Cr |
…
Source: Ads > Overall · dashboard file pnl-data-lastmonth, data as of 15 Dec 12:57 IST.
```

### Rules

- **The number comes first and is bolded.** Labels contain digits (S2D, O2D, D2C, "12-month LTV"). If the label came first, a reader, the grader or the number check would see those digits before the value. This happened in testing: with the label first, 10 graded rows read "2" as the headline.
- **Units:**
  - ₹ in Indian style: Cr at or above 1 crore, L at or above 1 lakh, otherwise grouped as 1,23,456.
  - % with 2 decimals.
  - Ratios with 2 decimals and an "x".
  - Days with 2 decimals; whole days (DOI) have no decimals.
  - Counts grouped as 1,23,456.
- **Scope** is always stated: "all channels", "D2C", "Amazon", "forward shipments, all couriers", "Bluedart, forward shipments", or "company-wide, 7-day avg sale".
- **Range** is always written as dates: "Nov 2026 (1–30)", "1–14 Dec 2026" or "14 Dec 2026". Phrases like "this month" never appear in an answer.
- **Source line:**
  - names the page the user can open to check the number, and the as-of time of the file it came from;
  - adds "(kept from the month-end file)" for a carried entry (the fast lane does not serve those today).
- **Breakdown:** shown only when the entry carries one: by channel, by courier, by platform, the S2D bands, or the return components.
- **Length:** no preamble, no follow-up offer, no "let me know". 1 to 12 lines in all.
- **When the fast lane is not sure, it does not answer.** The question goes to the agent unchanged, and the agent's answer follows section 2.

## 2. Agent answers (proposed rule for `knowledge/PULSE_PLAYBOOK.md`)

The goal is shorter output. Median output was **676 tokens per answer** in the last 30 days, and every 100 output tokens is about 1–1.5 s of generation on Sonnet 4.6.

Proposed wording, to replace the current answer-style lines in the playbook:

> **Answer shape.**
> 1. The first line is the answer: **bold headline number** · what it is · scope · date range in dates.
> 2. At most 2 short sentences of context, only if they change how the number is read: a definition, a provisional or month-end note, or a scope difference.
> 3. A table only for a breakdown the user asked for, or one that explains the headline: at most 8 rows plus a TOTAL row from the tool.
> 4. One "Source:" line with the page and its filters.
>
> No preamble ("Here is…", "Great question"), no restating the question, no "let me know if…", no list of next steps unless asked. "Why" and comparison questions: headline first, then at most 3 bullets of drivers, each with its number.

Expected effect: output falls from 676 to about 250–350 tokens per answer, saving about 4–7 s per agent answer. This **needs a live run**: canary A/B with `time-questions.mjs`, and `grade-test-set.mjs` to check that nothing graded gets worse.

Risks:
- Some people like the longer explanations. Mitigation: "explain" or "in detail" in the question lifts the limit (one line in the rule).
- The number check reads the bolded headline. Unchanged, since the rule keeps it.

## 3. Answer quality rules (20 Dec 2026, built)

From Suraj's review of the 10 complex answers on live 00101-bel (`docs/NAVAI_ANSWER_QUALITY_REVIEW.md`). Wording the model sees: `lib/answerRules.js` (in the cached system prompt). Enforcement in code: `lib/answerGuard.js` (`sanitizeAnswer` runs on every agent answer in `server.js`, after the number check; `auditAnswer` + `lengthLimit` are used by `scripts/time-questions.mjs` and `scripts/review-answers.mjs`). Tests: `scripts/test-answer-guard.mjs`.

| # | Rule | Enforced by |
|---|---|---|
| 1 | Never mention a product match unless the person named a product. Question-shape words (full, total, last, top, why, compare, change, plan ...) are stop words in `lib/productMatch.js`; a "<name>, N SKUs —" opener is stripped when no product block was sent. | matcher + sanitizer |
| 2 | Money is only ₹ Cr / L / K from one formatter (`formatRupees`: Cr, L, K from 1,000, whole ₹ below). "(raw N)" values and plain rupee digits are removed in text and tables. The tool text still carries the raw value for the number check; the answer never does. | sanitizer |
| 3 | No internal names: field paths, camelCase / snake_case names, file and endpoint names, "tool", "connector result", PAGE METRICS, SQL / BigQuery / Supabase / dbt. Page terms only. Parentheticals and sentences that contain them are removed; source lines keep the page and range. | sanitizer |
| 4 | Product CM2 = the page's own value (`src/pnl/financialRows.js`: CM1 - the product's allocated marketing). The vendored P&L bundle now reports `spend` and `cm2` per product; the `pnl` tool (`breakdown: true`) returns `marketing_spend`, `cm2` and a list of negative-CM2 products. When CM2 is missing the tool says "NOT AVAILABLE" and the model must say so; CM1 is never shown as CM2. | tool + prompt |
| 5 | Weekday names come from code: the Dates block prints them (`weekdayName`), and the sanitizer replaces any weekday written next to a date with the calendar's. Causes (Cyber Monday, sale event, post-sale ...) are dropped unless the data or the question names them. "Possible reason" only when the data shows it (a spike day). | dates + sanitizer + prompt |
| 6 | Length: about 900 characters for simple / comparison questions, about 1,800 for why / P&L / planning, no limit when the person asks for detail. Number first, small table, 2-4 short bullets, one Source line. No "Great question", no "Here is ..." lead-in line, no `---`, one heading level (all headings become `###`). | sanitizer (format) + prompt (length); length is checked in the harness only |
| 7 | No "Unverified, please cross-check" prefix when the figures come from a page tool or file. The `pnl` and `dashboard_api` tools no longer ask for it; the sanitizer removes it when a page tool was used. SQL-only figures keep it. | tools + sanitizer |
| 8 | One figure per metric: the page's. Two-figure explanations ("both figures ...", "per the sub-channel map") and the all-channel blended AOV are dropped; the model is told to use the headline figure only. | prompt + sanitizer (known phrases) |

Fast lane: its Source line no longer prints the dashboard file name ("Source: page · data as of ...").

Length is not truncated in code (cutting an answer would cut numbers). `time-questions.mjs` now records `quality.rulesBroken` and the character count per answer so a canary run shows regressions.
