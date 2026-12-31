# NavAI analyst's notebook

Knowledge the agent can consult while it works out an answer: what a metric means and where the dashboard computes it, the
data traps that make a number look wrong, and the product families with the names people use for them. Read by
`lib/notebook.js` (pure accessors). It goes to the model only when the service runs with `NAVAI_NOTEBOOK=1`, and then only
through the `load_knowledge` tool (topic `notebook`, or a topic's own sections with the notebook part added). With the flag
off (the default) nothing here reaches a prompt.

Files

| File | What it holds |
| --- | --- |
| `metrics.json` | one entry per metric id of `lib/metricRegistry.js` `METRICS`: the definition in plain words and the PULSE_METRICS item it follows. The page, source and formula per level come from `REGISTRY` in code, so they are never copied here. |
| `traps.json` | data traps (posting lag, GST basis, cancellations / RTO / returns treatment, channels without a source, MyFrido vs Mobility, carried-forward COGS ...), each tagged with the metrics and channels it applies to. |
| `families.json` | product families: the business name, the short names / nicknames people type, the SKU-code family where one is used in examples, and the category. Business names only. |

Rules for anyone editing these files

1. **Definitions and rules only — no business numbers.** No ₹ amounts, no month totals, no rates read off a page. A number
   that is part of a rule (a 15-day window, DOI bands, a 62-day limit) is fine. `scripts/test-notebook.mjs` fails on a ₹ sign
   or a Cr / lakh amount.
2. **Never contradict** `knowledge/PULSE_METRICS.md`, `knowledge/PULSE_PLAYBOOK.md` or `lib/metricRegistry.js`. When they
   change, change the entry here in the same commit (the NavAI sync rule in CLAUDE.md lists this folder too).
3. The business calendar (sale events, festivals, month-end) lives in `knowledge/business_calendar.json` (owned by the
   calendar work); the notebook refers to it by name and does not copy it.
4. A person's name, phone number or email never goes here.
