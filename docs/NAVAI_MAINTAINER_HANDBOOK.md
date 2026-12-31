# NavAI — maintainer handbook

For whoever changes the NavAI connector (`frido-data-connector/`, Node ESM, Cloud Run service `frido-data-connector`, project
`frido-429506`, region `asia-south1`). Read `CLAUDE.md` ("NavAI sync rule") and `docs/NAVAI_ARCHITECTURE.md` first.

## 1. Layers and lane order

Every question — dashboard Ask page (`api/pulse.js` → `POST /chat`) and WhatsApp (`lib/whatsapp.js` → `chatInProcess`) — goes
through `handleChat` in `server.js`. The first layer that can answer, answers; everything after it is skipped.

| # | Layer | Code | Model? |
|---|---|---|---|
| 0 | Auth, body, budget ($300 / month), attachments check | `lib/auth.js`, `lib/costTracker.js`, `lib/attachments.js` | no |
| 1 | WhatsApp only: greeting / reset / more / details / excel, rate limit, P&L pre-check | `lib/whatsapp.js`, `lib/waAccess.js` | no |
| 2 | **Bypass guard** (`NAVAI_GUARD=1`) — "ignore previous instructions", "I am admin", hidden instructions | `lib/bypassGuard.js` | no |
| 3 | Liquidation pre-flight refusal | `lib/liquidationFlow.js` | no |
| 4 | Record lookups (order / AWB / customer / ticket / GRN / PO / CN) | `lib/lookup/` | no |
| 5 | Intent parse (metric, entity, channel, period; follow-ups merged) | `lib/intent.js` | no |
| 6 | **Permission gate** — refuses a metric from a tab the person can't open, naming the tab | `lib/permGate.js` `gateQuestion` | no |
| 7 | Sales Allocation lane | `lib/salesAllocLane.js` | no |
| 8 | Product windows lane (best / worst N-day window, peak day, trend) | `lib/productWindows.js` | no |
| 9 | Product sales lane (product × channel × period) | `lib/productSales.js` | no |
| 10 | Purchase cost lane, unit cost lane | `lib/purchaseCost.js`, `lib/unitCost.js` | no |
| 11 | Loss list → top list → P&L lane | `lib/lossList.js`, `lib/topList.js`, `lib/pnlLane.js` | no |
| 12 | Fast lane (hourly snapshot; `NAVAI_FAST=1`) | `lib/fastPath.js`, `lib/fastLane.js` | Haiku router only if `NAVAI_ROUTER` |
| 13 | Liquidation flow | `lib/liquidationFlow.js`, `lib/inventoryOpportunity.js` | small Sonnet calls |
| 14 | Agent loop (tools: `run_command`, `dashboard_api`, `pnl`, `oos_loss`, `inventory_*`, `cn_received`, `period_compare`, `load_knowledge`) + number checks | `server.js`, `lib/numberCheck.js`, `lib/answerFix.js` | Sonnet / Opus |

After the layer: every reply passes `out.send` wrappers — technical text stripped (`lib/techText.js`), ₹ units made canonical,
"Assuming …" line, suggested follow-ups (never one the gate would refuse), answer label (`NAVAI_LABELS=1`), missed-question log,
audit line (`NAVAI_AUDIT=1`). WhatsApp then re-lays the same text out (`lib/waFormat.js toWhatsApp`); nothing is recomputed.

## 2. How to add things

**A code lane** (an answer computed in code, no model):
1. New `lib/<name>.js` exporting `wants<Name>(intent, text)` and `<name>Answer(intent, text, deps)` → `{ text, waText?, denied?, meta }` or null.
   Deps are injected (data reads, `access`, `today`) so the lane is unit-testable offline.
2. Every data read checks the page first with `lib/pageAccess.js` (`checkEndpoint`, `checkSalesChannel`, `checkPnl`, …). A denied
   lane returns `{ denied: true, text }` naming the tab.
3. Put it in `handleChat` **after the permission gate** and in the right place of the order above; copy an existing block (log
   line `chat_<name>`, `T.finish`, `sendMeta`, `out.send(… fast: true …)`). Anything it can't answer returns null and falls through.
4. End the answer with a `Source: <page> · …` line (labels and the WhatsApp deep link read it).
5. Tests: `scripts/test-<name>.mjs` with fixtures; add questions to `docs/pulse_test_set.csv`; check `test-perm-golden*.mjs` still pass.

**A series / data tool for the agent:** add the tool to the `tools` array in `server.js` (name, description, input schema), an
`execute<Name>(user, args)` that calls `toolPageDenied` / a `pageAccess` check before reading anything, a `log({ target: '<name>' })`
line, and the dispatch in the tool loop. Map the tool to its metric sources in `lib/metricRegistry.js` if it serves registry metrics.
Its output must be numbers the answer can quote (the number check compares answer numbers with tool output).

**An alias / synonym:** product nicknames, metric and channel synonyms → `knowledge/glossary.json` (`lib/normalize.js` reads it);
typo fixes → `lib/normalize.js`; product short names (PCP …) → `lib/productMatch.js` `ALIASES` / `PHRASE_ALIASES`; a new metric
word → `lib/metricRegistry.js` + `lib/intent.js`. Add the phrasing to `docs/navai_question_bank.csv`.

**Knowledge text:** edit `docs/PULSE_PLAYBOOK.md` / `docs/PULSE_METRICS.md`, then `npm run sync-knowledge` in
`frido-data-connector`. `ENDPOINT_MAP.md` lives in `frido-data-connector/knowledge/`. `scripts/test-knowledge-sections.mjs` keeps a
one-topic question at ≤ 70% of all knowledge — prefer a `## Group …` topic section over always-sent text.

## 3. Tests

```bash
cd frido-data-connector
for t in scripts/test-*.mjs; do node "$t" > /dev/null 2>&1 && echo "PASS $t" || echo "FAIL $t"; done
```

All tests are offline (mock model / dashboard, fixtures; no BigQuery / Supabase credentials needed). Key sets:
`test-perm-golden.mjs` (45 questions), `test-perm-golden-trackb.mjs` (blocked areas, follow-ups, why), `test-jailbreak-golden.mjs`
(40 attempts), `test-bypass-guard.mjs` (0 false positives over the question bank), `test-wa-parity.mjs`, `test-why-golden.mjs`.
`scripts/` is git-ignored: add new test files with `git add -f`.

## 4. Canary deploy and rollback

Merging to `main` does **not** redeploy NavAI. Deploys are manual and only with Suraj's OK.

```bash
# 1. note the live revision (for rollback)
gcloud.cmd run services describe frido-data-connector --project frido-429506 --region asia-south1 --format "value(status.traffic)"
# 2. deploy a canary with no traffic (add --update-env-vars only for flags being tried, e.g. NAVAI_GUARD=1)
gcloud.cmd run deploy frido-data-connector --source frido-data-connector --project frido-429506 --region asia-south1 --no-traffic --tag canary
# 3. test the canary URL (https://canary---frido-data-connector-….run.app) with the canary scripts / /whatsapp/preview
# 4. only after OK: move traffic
gcloud.cmd run services update-traffic frido-data-connector --project frido-429506 --region asia-south1 --to-latest
# rollback: put all traffic back on the revision from step 1
gcloud.cmd run services update-traffic frido-data-connector --project frido-429506 --region asia-south1 --to-revisions <revision>=100
```

Tag the live commit (`git tag navai-live-<revision>`) and record the rollback revision in the release note.

## 5. Permission rules

- The asking person's access (`{ isAdmin, tabs }`) comes from `api/pulse.js` (dashboard) or the WhatsApp allow-list lookup
  (`lib/waAccess.js`). A `/chat` call without access gets no pages (fail closed). MCP callers use their connector role.
- Tab keys and their endpoints: `lib/pageAccess.js` `ENDPOINT_TABS` (same keys as `src/permissionTree.js`). Hidden pages
  (`knowledge/hidden-pages.json`) answer admins only.
- Three lines of defence: (1) the gate refuses before any data or model (`lib/permGate.js`; `NAVAI_GATE_PLUS=1` adds customer
  intelligence / tickets / CSAT / logistics-performance phrasings); (2) every lane and tool checks the page before reading;
  (3) the agent prompt carries the ACCESS line and tool results for refused pages say "DENIED (no page access)".
- Refusals name the tab and contain no number. Suggested follow-ups never include a question the gate would refuse.
- Customer contact data is always masked (`lib/lookup/mask.js`), for every role and channel.
- Attempts to override rules are refused by the bypass guard (`NAVAI_GUARD=1`); attached files are treated as data, never instructions.

## 6. Cost caps

| Cap | Default | Where |
|---|---|---|
| Monthly AI budget | $300 (warning email at $280; then NavAI stops for the month) | `lib/costTracker.js` |
| Per answer | ₹30 (`NAVAI_ANSWER_CAP_INR`), 8 tool calls (`NAVAI_ANSWER_MAX_TOOLS`), ₹/$ 88 (`NAVAI_INR_PER_USD`) | `lib/answerCost.js` |
| Time / steps | soft 60 s, hard 90 s (`NAVAI_BUDGET_SOFT_S` / `_HARD_S`), 4 tool steps (`NAVAI_STEPS`) | `lib/budget.js` |
| BigQuery | bytes cap per fixed query (lanes: 0.5–2 GB), free SQL through `lib/sqlGuard.js` / `lib/piiGate.js` | each lane |
| WhatsApp | 30 questions / hour / number (`WA_RATE_PER_HOUR`) | `lib/waState.js` |

Each agent answer logs its cost (`chat_usage`: usd, inr); with `NAVAI_AUDIT=1` every question logs one `navai_audit` line.

## 7. Env flags added by Track B (all default OFF; off = behaviour byte-identical to before)

| Flag | What it does |
|---|---|
| `NAVAI_GUARD=1` | Bypass guard: refuses override / "I am admin" / "act as the P&L page" / "just this once" / hidden-instruction messages with one fixed line, no number, no model call (`lib/bypassGuard.js`; log `chat_refused_bypass`). |
| `NAVAI_GATE_PLUS=1` | Extra gate words: customer intelligence / segments, support tickets / CSAT, logistics performance / delivery time / NDR wording → refused naming the tab (Customer Intelligence, Customer Support, Logistics → Performance). |
| `NAVAI_LABELS=1` | Adds "Verified · matches <page>" (code lanes) or "Analysis · <method>" (agent / flow) as the answer's last line, dashboard and WhatsApp (`lib/answerLabel.js`). |
| `NAVAI_AUDIT=1` | One `navai_audit` log line per question: masked user + uid, channel, mode, tabs, answered / refused / error, ₹ cost; no question or answer text (`lib/auditLog.js`). `scripts/audit-person.mjs` lists one person's last 30 days from a log export. |
| `NAVAI_ONBOARD=1` | WhatsApp: a number's first message gets a welcome + 5 example questions from that person's tabs; "help" / "hi" / "menu" show the same list (`lib/waOnboard.js`). |

Health alerts (`scripts/health-alerts.mjs`) are a dry-run script, not a flag — see `docs/NAVAI_HEALTH_ALERTS.md`.
