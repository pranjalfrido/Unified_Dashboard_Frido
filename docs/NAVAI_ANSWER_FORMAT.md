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
