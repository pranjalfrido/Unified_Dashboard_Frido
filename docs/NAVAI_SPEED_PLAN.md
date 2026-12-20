# NavAI speed plan

19 Dec 2026. Branch `navai/speed` in `C:\wt-navai-speed`, local commits only (nothing pushed, merged or deployed). Read with `NAVAI_ARCHITECTURE.md` (how a question flows), `NAVAI_PERF_BASELINE.md` (30-day numbers and the ranked proposal) and `NAVAI_ANSWER_FORMAT.md`.

## 1. What is on the branch

| Commit | What | Live effect if deployed with no flags |
|---|---|---|
| 747229de | Merge of `navai/metric-coverage` (0321d429) into this branch | Same as the live revision 00101-bel, which runs metric-coverage. Without it, a canary built from main alone would drop live fixes. |
| 2b87e38c | Per-question timing behind `NAVAI_TIMING=1`; `scripts/time-questions.mjs`, `scripts/log-baseline.py` | None (timing is a no-op unless the flag is on) |
| 94f67bda | `docs/NAVAI_ARCHITECTURE.md`, `docs/NAVAI_PERF_BASELINE.md` | – |
| fe3f8332 | `lib/dateRange.js`: one date-range resolver with the dashboard picker's conventions (MTD = 1st → yesterday, FY quarters, YTD from 1 Apr) | None (used only by the fast lane) |
| 8177308b | `lib/snapshot.js` + `scripts/build-navai-snapshot.mjs` (metric snapshot from the static files) and `lib/fastLane.js` (parser + answer format) | None |
| 7171cb1a | **Dashboard workflow** `precompute-inventory.yml`: build `public/navai-snapshot.json` hourly (non-fatal step, no secrets, no BigQuery) | Only after a merge to main: one new ~450 KB file in the hourly cache commit |
| f8fbf1e1 | `/chat` calls the fast lane when `NAVAI_FAST=1`; optional Haiku re-wording when `NAVAI_ROUTER=haiku`; Haiku 5.5 price in `costTracker` | **None when the flags are unset** (the smoke test checks for the same answer and the same model calls) |
| (this commit) | `docs/NAVAI_ANSWER_FORMAT.md`, this plan | – |

## 2. Test results (all offline: no model, no BigQuery, no credentials)

| Test | Result |
|---|---|
| `scripts/test-date-range.mjs` | **229/229**: every one of the 182 test-set questions (140 name a range), plus 41 other phrasings (last 7/15/30 days, last week, MTD, QTD, YTD, Q1–Q4, last FY, named months, "Nov vs Oct", "Dec vs Nov" = same days, custom ranges, year roll-over, the 1st of the month, IST midnight, "may" as a verb, "31 Nov") |
| `scripts/test-fast-lane.mjs` | Snapshot rebuilt from the dashboard files as of **15 Dec 12:58 IST** (git ed8304e6), with November logistics from the **1 Dec 17:36 IST** month-end file (50e8623b), the exact files the graded rows were written from. **62 graded rows: 47 answered by the fast lane, 47 correct, 0 wrong, 15 declined.** The 15 are all last-month logistics; see decision D2. Of the 120 ungraded rows it answers 4 (31, 34, 46, 75, all correct shape) and declines 116. Parser: 21 must-decline questions (product, why, vs, by courier, Amazon ROAS, MyFrido, COD, CM1, Q3, cancel count + %…) all declined. Router mapping checks pass. Page access is respected: a user without Ads access is not answered. A snapshot older than 6 h is not served for MTD. Lookup takes about 0.02 ms per question. |
| `scripts/smoke-chat-local.mjs` | **17/17.** Uses a mock Anthropic API and a real `server.js` child process. Flags off: same answer and same 2 model calls as before. `NAVAI_FAST=1`: "last month's total ad spend" is answered with **0 model calls**; a breakdown question still goes to the agent with an identical answer. `NAVAI_ROUTER=haiku`: a re-worded question costs one Haiku call (thinking disabled), then the fast lane answers; a product question still goes to the agent. |
| Existing tests | test-model-choice, test-knowledge-sections, test-number-check, test-logistics-metrics, test-grader, test-product-match, test-page-access, test-tool-input, test-timing: all pass. `node --check server.js` passes. |
| Coverage on the 30 timing questions (today's files) | simple **7/10** fast-laned (the 3 misses are last-month logistics: D2), breakdown 0/10, complex 0/10 (by design) |

Caveats:
- Some fast-lane synonyms were written with the test-set wording in view: "first attempt success rate", "average order to AWB processing time". So 47/47 is not a held-out score. The parser is strict: a new wording it doesn't know is declined, not guessed. Ten paraphrases I tried that aren't in the test set were answered correctly. "how much did we sell yesterday" and "how many critical skus" were declined; the Haiku router covers those.
- **Found while testing:** logistics numbers for a closed month keep moving for weeks after month end, as shipment statuses update. November NDR was 21.55% in the 1 Dec file and 22.2% on the live page later. The fast lane therefore never serves a month-end copy (`carried` entries); those questions go to the live endpoint.
- Sales "net revenue" for a range that includes the latest 15 days is provisional, as on the page. The answer says so.

## 3. Estimated time per question type

The baseline is the last 30 days of live logs (`NAVAI_PERF_BASELINE.md` C1). "After" values are estimates until the live runs in section 5.

| Type | Now: p50 / p90 | After phase A (config + prompt) | After phase B (fast lane) | After C + D |
|---|---|---|---|---|
| Simple metric that the snapshot holds (about 7 in 10 simple questions on the timing set; real share **needs live run**: count `chat_fast_lane` vs `chat_fast_lane_declined` lines) | 11.0 s / 28.6 s | ~7–8 s / ~15 s | **~1–2.5 s**: connector under 0.1 s once the snapshot is cached (first fetch of the 450 KB file about 0.3–1 s), plus the Vercel proxy and its 4 Supabase round trips (**needs live run**) | same |
| Other simple questions | 11.0 s / 28.6 s | ~7–8 s / ~15 s | unchanged; +~0.5 s when the Haiku router is on and declines | first visible text in ~1 s (streaming) |
| Breakdown | 37.6 s / 66.2 s | ~30 s | unchanged | ~15–20 s |
| Complex | 65.2 s / 178 s | ~55 s | unchanged | ~25–35 s |

Where phase A comes from:
- min-instances 1 removes the +12.6 s cold start that hit 15% of answers;
- a 1-hour prompt cache removes most of the 38% first-call cache misses (−1 to −3 s on those);
- the shorter answer format saves −4 to −7 s of generation.

Cost: each fast-laned answer saves about $0.10 (₹9) in model spend. A Haiku re-wording costs about ₹0.01. The snapshot costs ₹0 in BigQuery and about 1 s in the hourly GitHub job.

## 4. Decisions for you

- **D1. Publish the snapshot.** The fast lane reads `public/navai-snapshot.json`. That needs commit **7171cb1a**, the workflow step, on main. Until then `NAVAI_FAST=1` safely does nothing: the snapshot fetch returns 404 and every question goes to the agent. Options:
  - cherry-pick 7171cb1a to main in a small PR (it touches only the workflow);
  - or merge the whole branch later.
  
  Since the repo went private, merges authored by datateam-frido don't deploy on Vercel, but the bot's hourly cache commit redeploys, so the file appears within the hour.
- **D2. A last-month logistics file.** This turns 47/62 into 62/62 and covers "last month's FASR / RTO % / delivery %", the most-asked logistics questions. It needs `scripts/generate-logistics-cache.mjs` to also write `logistics-data-forward-lastmonth.json`, which is one more logistics query per run. Run it daily (not hourly) to keep BigQuery cost small. Not built: it changes the dashboard's data job and BigQuery cost. Say if you want it.
- **D3. Phase A items** (each is config or knowledge, so it's quick to try on a canary):
  - min-instances 1: about ₹2,000–2,500 a month for one idle 2 vCPU / 2 GiB instance; check against your billing page;
  - 1-hour cache TTL on the two knowledge blocks;
  - the answer-format rule in `NAVAI_ANSWER_FORMAT.md` §2.
- **D4. Haiku router on or off.** `NAVAI_ROUTER=haiku` adds about 0.5 s to questions the parser declines for wording only, and lets re-worded simple questions use the fast lane. Turn it on only after `NAVAI_FAST=1` alone passes the gate. **Needs live run**: model access to `claude-haiku-5-5` on this API key (override with `NAVAI_ROUTER_MODEL`).
- **D5. Sonnet 5.5 evaluation** ($2/$10 against $3/$15 for Sonnet 4.6). It might be faster and cheaper, but forced `tool_choice: any` (used on the first loop step) returns a 400 on Sonnet 5.5. The first step must move to `auto` plus an instruction. This is a separate canary; not built.
- **D6. Failure classification.** No question or answer text is stored server-side, and chat history lives in each browser. To classify the last 30 days' failures, export the Supabase feedback table (21 Nov – 19 Dec, read-only CSV) and send it to me.
- **Finding, not changed:** `lib/costTracker.js` prices Opus 4.7 at $15/$75 per MTok; the current price is $5/$25. The $300 monthly budget counter overstates Opus spend about 3×. It was left as is because a fix changes when the budget alarm fires. Say if you want it fixed.

## 5. Commands for you

Run these from `C:\wt-navai-speed\frido-data-connector`, with your own `.env` holding `CONNECTOR_API_KEY`. Nothing below has been run.

**(1) Time the current canary.** The `canary` tag is the live revision 00101-bel at 100% traffic, so this measures live behaviour: wall-clock only, because 00101 has no timing.

```
node --env-file=.env scripts/time-questions.mjs https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app C:\temp\navai-timing.json
```

**(2a) Canary with timing only.** Same behaviour as live, plus the per-step breakdown. Deploy with no traffic:

```
gcloud run deploy frido-data-connector --source . --project frido-429506 --region asia-south1 --no-traffic --tag canary --update-env-vars NAVAI_TIMING=1
node --env-file=.env scripts/time-questions.mjs https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app C:\temp\navai-timing-canary.json
```

**(2b) Canary with the fast lane** (after D1, once `https://frido-navigator.vercel.app/navai-snapshot.json` exists). Always use the `deploy … --no-traffic --tag canary` form, never `services update`, so the live revision is not touched:

```
gcloud run deploy frido-data-connector --source . --project frido-429506 --region asia-south1 --no-traffic --tag canary --update-env-vars NAVAI_TIMING=1,NAVAI_FAST=1
node scripts/test-fast-lane.mjs
node --env-file=.env scripts/grade-test-set.mjs https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app C:\temp\grade-speed.json
node --env-file=.env scripts/time-questions.mjs https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app C:\temp\navai-timing-fast.json
```

Notes:
- Do **not** set PULSE_NOW on this canary. The fast lane serves only the current snapshot, so the "this month till yesterday" rows (written for 1–14 Dec) differ from the expected values by design. Judge the "last month" rows: they stay November until 31 Dec.
- `time-questions.mjs` grades only the "last month" rows by default.

**(2c) Add the router** (D4):

```
gcloud run deploy frido-data-connector --source . --project frido-429506 --region asia-south1 --no-traffic --tag canary --update-env-vars NAVAI_TIMING=1,NAVAI_FAST=1,NAVAI_ROUTER=haiku
```

**Gate before any traffic moves:**
- `test-fast-lane.mjs`: 0 wrong;
- `grade-test-set.mjs`: no "last month" row worse than on 00101;
- simple questions p50 under 5 s in `time-questions.mjs`.

Rollback: traffic never moved. To undo env flags on a revision that does carry traffic: `--remove-env-vars NAVAI_FAST,NAVAI_ROUTER`.

**Read the canary's logs afterwards** (read-only): `chat_timing`, `chat_fast_lane` and `chat_fast_lane_declined` lines.

```
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=frido-data-connector AND jsonPayload.target=~\"chat_(timing|fast_lane)\"" --project frido-429506 --freshness=1d --format=json > C:\temp\navai-canary-logs.json
```

## 6. NavAI sync list (CLAUDE.md rule)

| Item | Change needed |
|---|---|
| `frido-data-connector/knowledge/ENDPOINT_MAP.md`, `PULSE_PLAYBOOK.md`, `PULSE_METRICS.md` (and the `docs/` mirrors) | None yet. The answer-format rule (§2 of `NAVAI_ANSWER_FORMAT.md`) goes into the playbook in phase A. |
| Logic copied into the connector | The snapshot re-uses the existing copies in `lib/pageMetrics.js` and `lib/logisticsMetrics.js`. If the Overview, Logistics, Customers or Return Analysis formulas change, `lib/snapshot.js` follows automatically through those copies; `test-logistics-metrics.mjs` still checks the copies. |
| `knowledge/repo-scope.json` | Add `public/navai-snapshot.json` once D1 is merged. |
| `docs/pulse_test_set.csv` | No change. `test-fast-lane.mjs` reads it, and fails if a new row has no date-range expectation in `test-date-range.mjs`. |
| Dashboard | The workflow step (7171cb1a). No page or `api/*.js` change. |

**Reminder: NavAI changes only by a manual `gcloud` deploy.** Merging this branch, or the workflow commit, to main does not redeploy the connector.

---

# Phase 2: the complex questions (plan only, nothing built)

20 Dec 2026. Written from `C:\temp\navai-timing-complex.json` (live revision 00101-bel, 10 complex questions, p50 **34.4 s**, p90 **210.3 s**, wall-clock only) and from reading `server.js`, `lib/modelChoice.js`, `lib/numberCheck.js`, `lib/pnlTool.js`, the knowledge files, `api/pulse.js` and `src/ask/`. No BigQuery, no model call, no deploy was used to write this.

**Build rule (CLAUDE.md, NavAI sync rule).** Phase 2 work starts from `origin/main` in a **new worktree** (no long-lived connector branch); Phase 1 (`navai/speed`) is rebased or cherry-picked into it only after Phase 1 is accepted. Cloud Run changes only by a manual `gcloud run deploy … --no-traffic --tag canary`, graded on the canary first, then traffic is moved by Suraj. Merging to main never redeploys NavAI.

## P2.0 What the baseline can and cannot tell us

The 00101 revision has no per-step timing: the file has `seconds` and the answer text only (`timing: null`). Turn counts and tool trails below are therefore **inferred** from (a) the answer text, (b) the code path, and (c) the Phase 1 baseline of live logs (`NAVAI_PERF_BASELINE.md`: model call 2–25 s, `pnl` p50 18 s / p90 29 s, `bq` endpoint p50 4.9 s / p90 25.8 s, BigQuery SQL p50 0.7 s / p90 1.8 s, first call about 39k prompt tokens). **Confirm step before building:** run the three worst questions once each on a timing canary (command 2a in section 5, `debugTiming: true`) and paste the `chat_timing` line; it takes about 6 minutes of wall-clock and one canary deploy.

How the loop spends time today (`server.js`):
- Every model turn re-sends about 39k prompt tokens (cached after the first call) and writes its output serially; each turn is **2–25 s**.
- The first step is a forced tool call (`tool_choice: any`), so even a pure explanation question pays one tool round trip.
- Tool calls inside a turn run **one after another** (`for (const block of response.content)` with `await`), not in parallel.
- Up to 6 steps (12 for "plan" or analysis words), then one more "write the answer now" call if steps ran out.
- After the answer: names check, format check, number check. A number check failure costs **one more Sonnet call and then one Opus call with a full uncached prefix** (about 20–60 s) before unverified lines are dropped.
- Nothing is streamed: the browser shows three dots until the whole JSON arrives, through `api/pulse.js` (4 Supabase round trips first).

## P2.1 FR-OPC-M1 to BLR for 40 days: 210.3 s, and the answer has no quantity

**What the answer shows.** It ran the locked "planning avg daily sale" SQL and got a result it judged "inflated by multi-line order rows" (so it queried again), then pulled BLR daily sales (30 days), BLR and Pune stock from `inv_snapshot`, and a 6-month trend. It then stopped with: "the transfer quantity … I cannot compute here". Final text is the "Custom calculation, not from the dashboard" label.

**Where the time went (inferred, to be confirmed by the canary trace):**

| Part | Estimate | Why |
|---|---|---|
| Model turns | ~6 loop turns + 1 "steps used up" turn, about 12–20 s each = **80–120 s** | The question has no "plan" word, so Sonnet with 6 steps; the model wrote and re-wrote SQL (planning SQL, then daily rows, then snapshot, then trend), one sequential tool per turn. The "all tool steps used" closing text is visible in the answer. |
| Tools | **15–35 s** | 4–6 BigQuery runs (the planning SQL scans 90 days of `aggregated_uniware_sales_report` with window searches, a few seconds each, plus retries) and the inventory snapshot. All sequential. |
| Check rewrites | **40–90 s (likely)** | The answer holds figures the model derived itself (22.27, 579 over 26 days, 29.5, "4 spike days removed"). `numberCheck` rejects numbers that are not in a tool result, so it asks Sonnet to rewrite and then **Opus** (16k tokens, uncached prefix). This is the most likely reason the run reached 210 s. |

**Root causes.**
1. The question is deterministic arithmetic (`avg × (cover + lead + safety) − stock − on the way`, never below 0) but the model has to assemble it from 4–6 pieces.
2. `numberCheck` forbids derived numbers, so the model **could not** multiply 22.27 × 50; it gave up and the user got no quantity. Speed and correctness have the same fix: the tool must return the final quantity.
3. No "per-facility" planning avg exists as one call: the model improvised a BLR query, and used a 30-day spike-removed median where the playbook says "best window in the last 90 days, every window 7–30 days, longest within 10% of the best" and "if best > 2× recent run rate, show two quantities". The answer **does not follow the page/playbook definition**.
4. Steps exhausted, then forced-final, then rewrites.

**Fix: one locked tool `transfer_plan`** (section P2.5).

## P2.2 "Why did D2C revenue drop last week vs the week before": 80.5 s

**Where the time went (inferred):**

| Part | Estimate | Why |
|---|---|---|
| Model turns | ~5–6 turns, **45–55 s** | Question needs: two weekly totals, orders/units, daily series, category by week, return rate, so the model asks for them one by one (the answer quotes `dailyArr`, a category table for both weeks, return % per week: at least four distinct reads). Writing the long answer (~900 tokens, 4 tables) is ~12–15 s alone. |
| Tools | **20–30 s** | `dashboard_api` `bq` endpoint (the sales payload is 60–70 MB, p50 4.9 s, p90 25.8 s) likely once per week (two date ranges) because the connector's cache keeps max 4 entries and the ranges differ; run one after the other. |
| Checks | 0–10 s | |

**Quality problems visible in the answer (the reason a deterministic tool also matters):**
- Weekday labels are off by one: 30 Nov 2026 is a **Monday**, 7 Dec a Monday, but the table says "30 Nov (Sun)" and "7 Dec (Sun)".
- "ASP ₹1,517.81 vs ₹1,240.82" does not equal the answer's own revenue ÷ units (₹5.67 Cr ÷ 41,162 = ₹1,377; ₹10.17 Cr ÷ 88,818 = ₹1,145). The conclusion "price not a driver" is therefore unproven.
- "End of November sale / Cyber Monday" is stated as fact with no data row behind it (no promo calendar tool).
- No ad-spend or traffic delta, although D2C revenue is mostly spend-driven.

**Fix: one locked tool `period_compare`** (section P2.6).

## P2.3 Full D2C P&L for last month: 43.5 s

| Part | Estimate | Why |
|---|---|---|
| `pnl` tool | **18–29 s** | p50 18 s / p90 29 s in the live logs: it loads the P&L cache files and runs the bundled page logic (`pnlHeadless.js`) on every call, with no result cache. |
| Model turns | ~2–3 turns, **15–22 s** | The forced first call, then writing ~2,400 tokens (a 12-row summary table plus **two 10-row product tables with "raw" figures**). |
| Checks | 0–4 s | |

**Quality problems in the answer:**
- It starts with "**Full Finger With Touch Screen Finger Sport Gloves, 4 SKUs**": the product matcher read the word "Full" as a product name and put a "Product match" block in front of a channel question. That block costs tokens and misleads the answer. (Stop-list for "full/overall/total" when the question is a P&L/channel question.)
- "(raw 21365735)" strings clutter every product row.

**Fix:** result cache plus a P&L slice in the snapshot plus a connector-rendered table (section P2.7).

## P2.4 The other seven (same run)

| Question (id) | s | Turns / tools (inferred) | Root cause | Proposed fix | After (p50 / worst) |
|---|---|---|---|---|---|
| MyFrido revenue vs previous period this month (8) | 35.8 | 3–4 turns; `bq` endpoint twice or once with `prevNetCalc` (~5–15 s), 5 tables of figures | Period comparison done by the model; answer mixes two net figures (12.49 vs 13.22) and says so | `period_compare` with sub-channel scope; one number per metric | 14 / 25 s |
| Delhivery vs Bluedart delivery rate, last month (25) | 26.1 | 2–3 turns; `logistics-data-forward` file + page metrics; 600-token table answer | Last-month logistics has no snapshot copy (decision D2); model writes a big table | Last-month logistics file (D2) plus fast-lane table for "courier A vs B" | 4 / 12 s |
| D2C vs Amazon CM1 and CM2, last month (62) | 27.4 | 2–3 turns; `pnl` (18 s) once or twice | `pnl` has no cache; model wording | P&L cache and slice in snapshot (P2.7) | 6 / 14 s |
| Which D2C products have negative CM2, last month (64) | 28.5 | 2–3 turns; `pnl` | The tool returns CM1 per product only; the model says CM2 is "browser-computed" and answers a different question (negative CM1) | Add per-product CM2 (the page's revenue-share marketing allocation) to the `pnl` tool output | 8 / 16 s |
| Why did RTO % change this month vs last (RTO, no id) | 34.4 | 3–4 turns; `logistics` for Nov and Dec, per-courier tables | Same as P2.2, logistics flavour | `period_compare` logistics scope: courier mix vs rate effect computed in code | 12 / 22 s |
| Avg in-transit TAT and EDD breach, last month, worst courier (26) | 20.8 | 2 turns; logistics file | Last-month file (D2) and a long answer | Fast lane / last-month file | 3 / 10 s |
| Why is Avg Sale of a SKU different from D2C DRR (70) | 27.5 | 2 turns: a forced tool call that is not needed, then 1,300 tokens of explanation | Concept question: forced first tool call plus a long, repeated answer | Concept route: no forced tool, one turn from knowledge, 5-line answer format (Phase A rule) | 7 / 12 s |

## P2.5 Locked path 1: `transfer_plan` (allocation and transfer planning)

**One deterministic tool, called once, returns the finished table.** Inputs: SKU or sub-category (resolved by `find_product`/`productMatch`), destination facility (default: all 3PL warehouses), cover days (default 40), optional lead/safety days, source facility (default Vadgaon_OPS, with Frido_Sudhawadi as second).

What the tool does (all with the playbook section 6 definitions, in `lib/transferPlan.js`):
1. **Stock** per facility, Regular + Live, from `public/inv-data-7d.json` (the Inventory Health file, same snapshot the page uses; freshness rule below). Facility named means the whole facility (existing rule).
2. **Planning avg daily sale**, per destination facility, from **one** SQL: the existing locked planning SQL moved out of the markdown into `lib/planningAvg.js` and parameterised by facility. B2C only, aliases resolved, best window searched in the last 90 days (every 7–30-day window, spike days above 3× median removed, longest window within 10% of the best), at least 7 selling days else the 180-day fallback flagged. Also returns the recent run rate and `show_two_quantities`. Cached per instance for 1 hour keyed on (facility set, latest sales date), so repeated questions are free. Dry-run first; expected bytes equal to the current locked SQL (90-day, one table, one extra filter), **to be proven by a dry-run before build**.
3. **Plan quantity** = `avg × (cover + lead + safety) − stock − on the way`, never below 0, rounded up to pack size when the SKU master has one; two quantities when the 2× rule fires; Pune availability and "Pune short by X → PO needed". Lead time 7 + safety 3 until measured, said in the answer; "stock on the way not included" kept (no data source exists).
4. Multi-SKU mode: "top 10 to replenish per warehouse" (cover days = stock ÷ avg; needs refill if cover < lead + safety; rank by ₹ at risk), same code path.
5. Result is one TSV table plus a one-line settings header. Every number the answer will quote (avg, window dates, units, quantity, stock, Pune stock) is already in the tool result, so `numberCheck` passes and the model never does arithmetic.

**Routing.** A cheap parser in `lib/fastLane.js` style detects "how much / how many … send / transfer / replenish / plan … for N days" plus a SKU or sub-category, and runs the tool **in code with no first model turn**; then one Sonnet call, `tool_choice: none`, to word the answer from the table. Where the parser is unsure, the model still gets `transfer_plan` as an 11th tool and the system prompt says "use this for any transfer, replenishment or how-much-to-send question; do not write your own SQL for it".

**Estimated time (FR-OPC-M1 → BLR, 40 days):**
- Tool: snapshot read 0.1 s + planning SQL (cold) 2–4 s, 0 s when cached = **0.1–4 s**.
- Model: one wording call, ~350 output tokens, cached 39k prefix = **5–7 s**. (If left as 2 model turns, add one turn: 9–13 s.)
- First status line at ~1 s (section P2.9).
- **p50 about 8 s (cold 11 s), worst about 20 s** (down from 210 s); the answer now contains the quantity.

## P2.6 Locked path 2: `period_compare` (week-over-week "why", month vs month)

**One tool, one call, returns a ranked driver table.** Inputs: scope (D2C / MyFrido / Mobility / Amazon / all channels / logistics), period A and period B. Periods come from the existing `lib/dateRange.js` resolver ("last week vs the week before", "this month vs last month = same days", "Dec vs Nov").

Output blocks, each computed in code with the page formulas (`pageMetrics.js`, `logisticsMetrics.js`, the Sales processing in `utils.js`):
1. Headline: revenue A, B, Δ ₹, Δ %, with the **gross/net basis stated** (it must say which, and net for the latest 15 days is flagged provisional, as on the Sales page).
2. **Decomposition:** orders Δ × AOV effect and units Δ × ASP effect (volume effect, price/mix effect, shown as ₹ and share of the change), so "volume or price?" is computed, not guessed.
3. **Ranked contributors:** channel / sub-channel, category, then top sub-categories and top 10 SKUs by ₹ Δ, with each one's share of the total change.
4. **Daily series** for both periods with weekday computed in code, and a flag for days above 1.5× the period median ("event day candidates"). The tool never says "sale" or "Cyber Monday"; it says "day above 1.5× median". The model may add context only if a tool row supports it.
5. Return, cancel, RTO %, exchange (page definitions) A vs B.
6. Ad spend and ROAS A vs B (`ads-data.json`), spend share of the change.
7. Logistics scope: RTO / delivery / FASR / NDR per courier, split into **mix effect** (shipment share shift) and **rate effect** (rate change within courier), so the RTO question is answered in one table.

**Data sources, snapshot first:** ads from `ads-data.json`, logistics from the logistics files (current and last-month), P&L slice from the snapshot. Daily D2C by category and weekly sales: the Sales endpoint is a 60–70 MB payload (p90 25.8 s), so the tool should **not** use it. Options (decision D8): (a) the hourly snapshot job gets a compact `sales-daily` block (daily × channel × category, last 120 days, one BigQuery query in the existing job, dry-run bytes first); (b) the tool runs one grouped BigQuery query (est. 1.5–4 s, cached 1 h per range). Recommended: (a) for the last 120 days, (b) as the fallback for older periods.

**Answer form.** One short template filled by the model from the tool table: a headline sentence, the decomposition (volume vs price), top 3 contributors, returns and ad spend one line each, "what the data cannot say" one line. Target ~450 tokens, not 900.

**Estimated time (D2C last week vs week before):**
- Tool (snapshot path) 0.2 s; (cold grouped query) 2–4 s.
- Model: one wording call, ~450 output tokens = **7–9 s**.
- **p50 about 10 s (cold 14 s), worst about 25 s** (down from 80.5 s).

## P2.7 Full P&L: cache, snapshot slice and connector-rendered answer

1. **Result cache for `pnl`** in `lib/pnlTool.js`: in-memory, key = (range, channels, COGS file version, caller's channel access), 1 h TTL, max 8 entries. A repeat or "D2C vs Amazon" after "D2C" is then instant. Safe: the inputs are the committed cache files.
2. **Pre-warm** at instance start (and min-instances 1 from Phase A keeps it warm): last month and MTD for D2C, Amazon, Overall. Cost: one cold 18 s computation at startup, off the user path.
3. **Snapshot slice:** `scripts/build-navai-snapshot.mjs` adds P&L summary rows (gross, returns, net, COGS, GM, SnD, CM1, marketing, CM2, ROAS, orders, units) per channel for last month and MTD, computed with the same headless P&L code the `pnl` tool uses; the fast lane then answers "full D2C P&L last month" and "D2C vs Amazon CM1/CM2" with **0 model calls** (the answer is rendered by code, as the existing fast lane does).
4. **Product tables:** rendered by code from the tool result (top 10 / bottom 10 by CM1, plus per-product **CM2** using the page's allocation, fixing question 64), without the "(raw …)" strings, and **not written by the model**. The model sees only a short stub and is skipped when the question is a plain P&L request.
5. **Product-match guard:** do not run the product matcher on words like "full", "overall", "total" when the question contains a channel/P&L term (fixes the "Full Finger…" header).

**Estimated time (full D2C P&L, last month):** snapshot hit **1–3 s** (0 model calls); cache hit with model wording 6–9 s; fully cold (new instance, not pre-warmed) 22–30 s. **p50 about 3 s, worst about 25 s** (down from 43.5 s).

## P2.8 Cross-cutting engine changes (apply to every question)

| Change | What | Saves | Risk and rule |
|---|---|---|---|
| **Parallel tool calls** | In the loop, run all `tool_use` blocks of one turn with `Promise.all`; keep result order; apply shared state (`reuse`, `toolTexts`, `seenSkus`, `denials`) after all finish, in block order. Tell the model in the system prompt: "when you need several independent reads, request them in the same turn". | 1–3 turns on multi-read questions (about 10–25 s); tool time becomes max, not sum | Concurrency ceiling `QUERY_CONCURRENCY=12` stays (do not raise). Denial cap counted after the batch. |
| **Turn cap and time budget** | Normal 4 loop steps (was 6), analysis/plan 8 (was 12); **soft budget 60 s, hard 90 s of wall-clock per question**. At the soft budget no new tools: go to the final turn (`tool_choice: none`) with "write from what you have, say what is missing". At the hard budget return the best partial: the last tool table (existing `lastTsv` path) plus a one-line "answer is partial: <what is missing>". | Removes the 210 s tail: worst case about 90 s plus one answer call | A partial answer must say so. Both numbers are env-configurable (`NAVAI_STEPS`, `NAVAI_BUDGET_S`) and tuned on the canary. |
| **Opus retry only inside the budget** | The check rewrite with Opus runs only if less than 40 s of budget has been used, otherwise unverified lines are dropped (existing path) and the answer is labelled "some figures could not be verified". | 20–60 s on the worst answers | Fewer retries means more dropped lines until locked tools cover the common questions; track `answer_numbers_replaced`. |
| **No forced tool for concept questions** | If the question matches "why is X different from Y", "what does … mean", "how is … calculated" and no data terms, first step is `tool_choice: auto`, knowledge only. | 5–15 s on those | The existing topic regex decides; wrong guess costs one extra turn. |
| **Snapshot first, freshness rule** | A tool or fast lane reads `navai-snapshot.json`/the static files first. Serve only if: `builtAt` within 6 h for MTD or "this week" periods; closed periods whose end is at least 1 day before `builtAt` for sales/P&L; **logistics closed months are never served from a month-end copy** (they keep moving for weeks; Phase 1 finding) except from the daily last-month file (D2). Otherwise go live. Every answer states the snapshot time. | Replaces most 5–25 s live reads | Wrong-staleness risk is covered by the rule plus the existing "snapshot older than 6 h is not served for MTD" test. |
| **Shorter answers** | The Phase A answer-format rule (`NAVAI_ANSWER_FORMAT.md` §2): one headline, at most one table, no repeated tables. | 4–10 s per answer | – |
| **Prompt trim for locked paths** | When a locked tool is routed to, send only its knowledge section (not all topic sections). | 1–3 s first-call latency | Keep "load_knowledge" for fall-back. |

## P2.9 Streaming and status lines (progress in under 3 s)

**Goal:** the user sees a first status line within about 1 s (3 s at the outside) and a live step list; the answer text can still arrive whole at the end, because the check steps may rewrite or drop lines after the model has written them. Token-by-token streaming of the draft is deliberately not done: it would show numbers that the number check might later remove.

**Wire format:** NDJSON (one JSON object per line), content type `application/x-ndjson`, over the same `POST`. Chosen over SSE because it needs no `EventSource` (which cannot POST) and parses with a plain `fetch` reader.

| Event | Fields | When |
|---|---|---|
| `status` | `{type:"status", id, text, state:"start"|"done", ms?}` | `Checking your access` (Vercel side), `Understanding the question`, one per tool start/finish with a plain label (`Reading Inventory Health snapshot`, `Running the planning-average query`, `Computing the P&L for 1–30 Nov`), `Checking the numbers`, `Writing the answer` |
| `heartbeat` | `{type:"ping"}` | every 10 s, so proxies and the phone do not drop the connection |
| `answer` | the existing JSON (`text`, `tableKeys`, `files`, `model`, `sql`, `monthlySpend`) | once, last |
| `error` | `{type:"error", status, error}` | the same text the UI uses now per HTTP status |

**Changes by layer:**
- **Connector** `server.js` `/chat`: when the request has `stream:true` (and `NAVAI_STREAM=1`), `res.writeHead(200, {'Content-Type':'application/x-ndjson','Cache-Control':'no-store','X-Accel-Buffering':'no'})`, write the first status before the loop, and call `emit(...)` from the loop at tool start/finish (the timing helper `T.tool(...)` already knows name, key and ms, so labels hang off the same call site). The non-stream path stays byte-for-byte as today. Cloud Run supports chunked responses and the 300 s timeout stays.
- **Vercel** `api/pulse.js`: auth and permissions stay first (they must still return real HTTP 401/403). Then pass `stream:true` upstream and pipe `upstream.body` to `res` (set the same headers, `res.write` per chunk, flush); write `status: Checking your access` once auth is done (about 0.3–0.6 s after the click). If the upstream is not NDJSON (old connector), fall back to `res.json(data)`.
- **Browser** `src/ask/mockData.js` `sendMessage(messages, token, onStatus)`: `fetch` then `res.body.getReader()`, split on `\n`, call `onStatus` for `status` events, resolve with the `answer` event; keeps the existing JSON path if `Content-Type` is `application/json`. `src/ask/ChatThread.jsx`: `ThinkingDots` becomes `ThinkingSteps` (the current step in strong text with a spinner, finished steps with a tick and seconds). The same component serves phone (`PulseMobile.jsx`). The user can also see "still working, 40 s" via the heartbeat timer.
- **Fast lane:** emits `status` then `answer` immediately (0 model calls), so those answers also feel instant.

**First-status latency budget:** click, Vercel cold or warm 0.1–0.4 s, four Supabase checks 0.2–0.6 s, first status written, so **about 0.5–1 s** (worst about 2 s on a cold Vercel function). The connector's first status follows within 0.1 s of being called (cold Cloud Run start 12 s is hidden behind the "Checking access" and "Starting up" lines; min-instances 1 from Phase A removes it).

**Rollout:** flag `NAVAI_STREAM` (connector) and `stream:true` sent only by a UI build that knows the format; old UI and old connector keep working together in either order.

## P2.10 Estimated time per question after Phase 2

Estimates are tool budget plus model turns, not measurements. Model turn = 5–9 s for a short wording call (cached 39k prefix, 300–500 output tokens), 12–15 s for a long one.

| Question | Now | After (p50 / worst) | Reasoning |
|---|---|---|---|
| FR-OPC-M1 to BLR, 40 days | 210 s | **8 s / 20 s** | tool 0.1–4 s, one wording call 5–7 s, no check rewrites (numbers come from the tool); worst = cold SQL + cold instance |
| D2C last week vs week before, "why" | 80.5 s | **10 s / 25 s** | tool 0.2 s from snapshot (2–4 s cold query), one wording call 7–9 s |
| Full D2C P&L, last month | 43.5 s | **3 s / 25 s** | snapshot hit, code-rendered, 0 model calls; worst = cold instance, no pre-warm |
| MyFrido vs previous period | 35.8 s | 14 s / 25 s | `period_compare` + wording |
| RTO % change this month vs last | 34.4 s | 12 s / 22 s | `period_compare` logistics scope, mix vs rate effect in code |
| D2C vs Amazon CM1 / CM2 | 27.4 s | 6 s / 14 s | P&L slice from snapshot, short wording |
| Negative CM2 products | 28.5 s | 8 s / 16 s | per-product CM2 in the tool, table in code |
| Delhivery vs Bluedart | 26.1 s | 4 s / 12 s | last-month logistics file + fast lane |
| In-transit TAT / worst courier | 20.8 s | 3 s / 10 s | same |
| Avg Sale vs D2C DRR (concept) | 27.5 s | 7 s / 12 s | no forced tool, one short turn |
| **Complex set** | **p50 34.4 s, p90 210.3 s** | **p50 about 9 s, p90 about 25 s** (target, to be measured) | |

Perceived time is better than these numbers: with status lines the user sees progress at about 1 s on every question.

## P2.11 Risks and how to keep locked paths in sync with the pages

| Risk | Control |
|---|---|
| Locked tool drifts from the page or playbook definition (planning avg, return %, P&L allocation) | The tool imports the **same copies** the connector already keeps (`pageMetrics.js`, `logisticsMetrics.js`, `pnlHeadless.js`) and the planning SQL moves to `lib/planningAvg.js` with the markdown section **generated or checked against it** (`scripts/test-knowledge-sync.mjs` fails if the SQL in `knowledge/CLAUDE.md` differs from the lib). |
| Numbers differ from what the model produced before | **Parity tests offline:** `test-transfer-plan.mjs` (20 hand-checked SKU × facility cases, including a spike-day SKU, a <7-selling-days SKU and a `show_two_quantities` SKU), `test-period-compare.mjs` (decomposition adds back to the headline Δ exactly; weekday labels; the two weeks of the 80 s question reproduced from the snapshot), `test-pnl-render.mjs` (rendered table equals the `pnl` tool and the P&L page's cache numbers). All offline, no BigQuery. |
| Routing parser sends a question to the wrong tool | Strict parser, declines when unsure (as in Phase 1: unknown wording goes to the agent, never guessed); the 11th/12th tool stays available to the model as the fallback. Add 30 rows to `docs/pulse_test_set.csv` for transfer and "why" questions and grade on the canary. |
| Shorter turn cap hurts a hard question | Tune on the canary with `chat_timing`; `max_steps_reached` and "partial answer" counters are logged; the caps are env settings, so rollback is a config change. |
| Snapshot staleness | Freshness rule in P2.8, snapshot time shown in each answer. |
| Streaming breaks a client | Flag on both sides; JSON fallback; heartbeat; the phone view tested at DPR 1.5 / 1280×720 like other pages. |
| Cost | Fewer model turns and no Opus retry lower the spend; the planning SQL stays one query per hour per facility set. New BigQuery work: the planning SQL per facility (dry-run first), and optionally the `sales-daily` block in the hourly job (dry-run first, decision D8). |

## P2.12 Build order, decisions and what happens next

Order (each step canary-graded alone; none changes live until Suraj moves traffic):
1. **Confirm with one traced canary run** of the three worst questions (section P2.0).
2. Parallel tool calls + turn cap + time budget + concept route (engine only, no new tools).
3. Streaming status lines (connector, `api/pulse.js`, `src/ask`), behind flags.
4. `pnl` cache + pre-warm + product-match guard + per-product CM2, then the snapshot P&L slice and code-rendered P&L.
5. `transfer_plan`.
6. `period_compare` (sales and logistics scopes).

Decisions for Suraj:
- **D7.** Approve the build order above, and that Phase 2 goes in a new worktree from `origin/main` after Phase 1 is accepted.
- **D8.** `sales-daily` block in the hourly snapshot job (adds one BigQuery query per hour; dry-run bytes first) or the live grouped query only.
- **D9.** Time budget: soft 60 s, hard 90 s, and 4 normal steps. Say if you prefer a different cap.
- **D10.** Planning avg per **destination facility** (what the page-level logic implies) rather than company-wide: confirm, since the answer's company-wide 6-month trend line would then be shown only as context.
- **D11.** "Stock on the way": still not included (no data source). If an in-transit feed exists (transfer orders), the tool can subtract it.

**NavAI sync list for Phase 2** (CLAUDE.md rule): `ENDPOINT_MAP.md` (new tools and the snapshot P&L/sales blocks), `PULSE_PLAYBOOK.md` section 6 wording (tool replaces the SQL walk-through, same definitions) and `PULSE_METRICS.md` rows 33–34, mirrors in `docs/`, `lib/` copies (new `transferPlan.js`, `planningAvg.js`, `periodCompare.js`), `repo-scope.json`, `docs/pulse_test_set.csv` (new rows). **Reminder: NavAI needs a canary redeploy by manual `gcloud run deploy … --no-traffic --tag canary`; merging to main changes nothing on Cloud Run.**
