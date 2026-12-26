# NavAI performance baseline (Step 1)

19 Dec 2026. Sources: Cloud Run request logs and the connector's own log lines for the last 30 days (21 Nov – 19 Dec 2026), read with `gcloud logging read` (read-only), joined by `frido-data-connector/scripts/log-baseline.py`; the canary grading file `C:\temp\canary.json` (15 Dec, rows 121–128); the code (see `NAVAI_ARCHITECTURE.md`). Numbers marked **needs live run** come from the timing script (`scripts/time-questions.mjs`) on a canary with `NAVAI_TIMING=1`.

## Caveats on the log numbers

- Logs carry **no question text**. Questions are grouped by work done: simple = 1–2 loop steps, breakdown = 3–4, complex = 5+. That is close to, not the same as, the brief's simple / breakdown / complex.
- 285 `POST /chat` requests in 30 days (≈ 10 a day), including the test-set canary runs. 109 of the 252 successful ones come from older revisions (00065–00076, late Nov) that did not write the per-call usage line, so token numbers cover the 143 answers that did.
- Tool time per request is joined by time window; requests that overlapped (grader runs) can share tool lines. Per-tool durations below come straight from the tool lines and are exact.
- "Model time" = request time − tool time (it also holds auth, product match and the checks); the split per model call **needs a live run** with `NAVAI_TIMING=1`.

## C1. Time per question

| Group (30 days) | n | p50 | p90 | Avg loop steps | Avg model calls | Avg tool time | Avg "model" time |
|---|---|---|---|---|---|---|---|
| Simple (1–2 steps) | 123 | **11.0 s** | **28.6 s** | 1.24 | 1.15 | 3.1 s | 12.0 s |
| Breakdown (3–4 steps) | 10 | 37.6 s | 66.2 s | 3.4 | 3.3 | 3.2 s | 32.6 s |
| Complex (5+ steps) | 10 | 65.2 s | 178.1 s | 6.0 | 7.4 | 3.0 s | 70.6 s |
| Older revisions, no usage line | 109 | 13.6 s | 39.0 s | – | – | 5.4 s | – |
| **All successful** | 252 | **13.7 s** | **40.8 s** | | | | |

Canary 00100 (15 Dec), 8 simple logistics questions answered one at a time: 6.2, 6.2, 8.2, 9.0, 14.1, 14.4, 14.9, 20.5 s (p50 ≈ 11.6 s), all correct.

Status codes: 200 × 252, 503 × 22 (all within 3 minutes on 26 Nov 13:55 UTC), 401 × 8, 502 × 1 ("nothing computed"), 500 × 1, 403 × 1.

By type with the brief's definitions (10 simple / 10 breakdown / 10 complex): **needs live run** (`time-questions.mjs`).

## C2. Where the time goes (slowest steps, ranked)

1. **Model calls: 80–95 % of every answer.** Simple answers spend ~12 s outside tools with ~1.2 model calls. The answer is written in one non-streamed call; median output is **676 tokens per answer**, and generating that alone takes several seconds. Every extra loop turn adds a full model call (2–10 s): breakdowns average 3.3 calls, complex 7.4.
2. **Cold starts: 39 of 252 answers (15 %)** started within 20 s of a new instance. Median 24.4 s against 11.8 s warm (+12.6 s). From "Starting new instance" to "listening on port" takes ~8 s; on top, the first question on a new instance reloads the product catalog and SKU master from BigQuery (cached 1 h per instance) and loses the dashboard-file cache (30 min).
3. **Prompt-cache misses: the first model call missed the cache in 27 of 71 logged answers (38 %)** and wrote ~39k tokens to the cache. At ≈ 10 questions a day, the 5-minute cache has usually expired before the next question. Cache writes are also **~40 % of the model bill**.
4. **Sales payload (`dashboard_api` endpoint `bq`): p50 4.9 s, p90 25.8 s** (n = 29): the 60–70 MB Sales / P&L payload from Vercel.
5. **P&L tool: p50 18.2 s, p90 29.3 s** (n = 6): runs a bundled copy of the P&L page.
6. **Checks.** Number check → Opus rewrite fired 6 times in 30 days (each = a full Opus call with an Opus cache write, ~10–20 s). Names / format / promise checks are not logged separately today: **needs live run** (counters in `chat_timing`).
7. Everything else is small: BigQuery SQL p50 0.7 s / p90 1.8 s; Supabase p50 0.7 s; static files and cached endpoints ≈ 0 s; `logistics` p90 6.8 s; `inventory_opportunity` p90 4.7 s; `cn_received` 0.7 s.

| Tool (30 days) | n | p50 | p90 | max | total |
|---|---|---|---|---|---|
| dashboard_api: bq | 29 | 4.9 s | 25.8 s | 32.5 s | 274 s |
| dashboard_api: inward | 111 | 0.0 s | 1.3 s | 9.0 s | 110 s |
| run_command: bigquery | 113 | 0.7 s | 1.8 s | 3.8 s | 103 s |
| pnl | 6 | 18.2 s | 29.3 s | 29.3 s | 81 s |
| inventory_opportunity | 31 | 1.4 s | 4.7 s | 5.3 s | 67 s |
| dashboard_api: logistics | 30 | 0.0 s | 6.8 s | 8.7 s | 54 s |
| inventory_cost | 44 | 0.0 s | 4.4 s | 4.7 s | 36 s |
| run_command: supabase | 32 | 0.7 s | 1.8 s | 2.0 s | 24 s |
| cn_received | 15 | 0.7 s | 0.7 s | 0.8 s | 9 s |
| static files (logistics-cost, logistics-data-forward, inv-data, ads-data) | 83 | 0.0 s | ≤ 0.5 s | 3.1 s | 14 s |

## C3. Tokens, caching, models

- Prompt per model call: first call **~39k tokens** on average (21k "always" knowledge + topic sections + 10 tool schemas + dates + conversation). Simple answers average 17.6k per call across all calls, breakdowns 31k, complex 41k (the conversation grows each turn).
- Cache hit (cache-read ÷ all prompt tokens): 0.80 simple, 0.76 breakdown, 0.82 complex. Check rewrites resend the conversation without the last-message cache mark, so their new tokens are uncached.
- Models: Sonnet 4.6 in all 71 logged answers, Opus 4.7 in 5 (number-check retries or planning).
- Cost: **$0.156 per answer on average (≈ ₹13 at ₹85/$)**, median $0.105, p90 $0.44; $22.45 for the 144 logged answers. ~41 % of that is cache writes.

## C4. Platform

| Item | Value | Effect |
|---|---|---|
| Cloud Run min instances | **0** (no `minScale`) | 15 % of answers hit a cold start (+12.6 s median) |
| CPU | 2 vCPU, allocated only during requests, startup boost on | Fine for request work; background warm-up is not possible without "CPU always on" |
| Memory | 2 GiB | Holds up to 4 cached payloads of 60–70 MB; enough today |
| Concurrency | 80 | Fine at 10 questions a day |
| Timeout | 300 s | Vercel `maxDuration` also 300 s |
| Region | Cloud Run asia-south1; BigQuery datasets `production`, `Frido_BigQuery`, `sharepoint_to_gcp`, `inventory_sales_allocation` all **asia-south1**; Vercel bom1 (Mumbai) | **Aligned**: no cross-region penalty. The only long hop is to the Anthropic API |
| Streaming | None at any hop | Time to first token = total time |

## C5. Live BigQuery vs static files

Of the 143 answers with a usage line: **104 (73 %) touched a live source** (model-written BigQuery SQL, the P&L tool, or a live dashboard `/api` endpoint that queries BigQuery itself), **31 (22 %) used only static files** (inventory, logistics month-to-date, logistics cost, ads), 8 used no data tool (refusals, explanations). Tool calls: 113 BigQuery SQL, 32 Supabase, ~190 `dashboard_api` (≈ 60 live endpoint, the rest static or cached).

## C6. Failures in real questions

The logs hold no question or answer text, and the chat history lives only in each user's browser. The feedback store is in Supabase, which this run did not read (credentials not opened). So the classification below is from what can be seen; a complete one **needs the feedback export** (Suraj: export the feedback table for 21 Nov – 19 Dec as CSV, read-only, and I will classify it).

| Class | Evidence (30 days) | Count seen |
|---|---|---|
| Didn't finish | 502 "nothing computed" × 1; 500 × 1; 503 burst × 22 (26 Nov, 3 min) | 24 requests |
| Wrong number caught by the check | number check → Opus rewrite × 6 (answers then passed or were trimmed) | 6 |
| Wrong number / wrong scope (reached the user) | 19 Dec "Posture corrector pro inventory": total 26,487 from SQL instead of the page's 39,814; then 10,02,608 (company total) because the `regular` filter ignored a sub-category; product table with no numbers | 2 answers in one chat |
| Wrong definition | Canary 15 Dec: NDR ÷ all shipments instead of ÷ attempted (rows 127–128), fixed in 0321d429 | 2 (test set) |
| Didn't finish (promise ending) | Canary 15 Dec rows 121–123 ended "Let me fetch…", fixed by the promise check | 3 (test set) |
| Wrong date range | none seen in the logged canary runs; the model reads ranges from the dates table, so "Diwali week", "Q3", "Nov vs Oct" are not covered | needs feedback export |
| Refused | `chat_refused_no_permission` × 1 (correct refusal) | 1 |
| Too long / unclear | median answer 676 output tokens; the Posture corrector answers asked "which one did you mean" after giving a mixed total | needs feedback export |

## D. Proposal, ranked by impact ÷ effort

Assumptions: ≈ 10 questions a day (300 a month), ₹85/$, Sonnet 4.6 $3/$15 per MTok (cache read 0.1×, 5-min write 1.25×, 1-h write 2×), Haiku 5.5 $0.10/$0.50. Cloud Run prices are list-price estimates for asia-south1, to be checked on the billing page.

| # | Idea | Expected time saved | Risk | Cost (₹/month) | Files | Verdict |
|---|---|---|---|---|---|---|
| 7 | **Cloud Run min-instances 1** (keep CPU only during requests) | Removes cold starts: −12.6 s on 15 % of answers (≈ −1.9 s on average, p90 lower); keeps catalog / SKU master / file caches warm | Very low; config only, rollback in seconds | ≈ ₹2,000–2,500 (one idle 2 vCPU / 2 GiB instance) | `gcloud run services update --min-instances 1` | **Do first** |
| 2+1 | **Fast lane on an hourly snapshot** | Simple metric questions from 11 s p50 → **~1–2 s** (snapshot lookup + one short Haiku call, or < 0.5 s with a template). Offline coverage on the test set in `NAVAI_SPEED_PLAN.md` | Medium: a wrong match answers wrong fast. Kept safe by: strict parser (unknown → full agent), the same page formulas, freshness stamp, test-set gate | Model ≈ ₹0.1 per fast answer (vs ₹13); snapshot built from static files: ₹0 BigQuery; GitHub Actions minutes | `scripts/build-navai-snapshot.mjs`, `lib/fastLane.js`, `lib/dateRange.js`, `server.js` (flag `NAVAI_FAST`) | **Do** (built offline on this branch) |
| 10 | **Fixed short answer format** (bold headline, range, source, ≤ 6-row table, ≤ 2 sentences) | Output 676 → ~250 tokens per answer: **−4 to −7 s** on every agent answer | Low; some users like detail ("explain" still allowed) | Saves ~₹3 per answer | `knowledge/PULSE_PLAYBOOK.md` (format rule), `docs/NAVAI_ANSWER_FORMAT.md` | **Do** |
| C | **1-hour cache on the knowledge blocks + pre-warm** (new, from the measurements) | Removes most of the 38 % first-call cache misses: −1 to −3 s on those answers | Low | Cuts ~40 % of the model bill (writes at 2× but once an hour instead of per question) | `server.js` `buildSystemBlocks` (`cache_control: {type:'ephemeral', ttl:'1h'}`) | **Do** |
| 4 | **Streaming + status lines** ("Reading logistics data…") | Perceived wait from 11–40 s to **~1 s** to the first line; total unchanged | Medium: three hops change (connector SSE, `api/pulse.js` pass-through, UI reader); the number check rewrites after the text is written, so stream status lines, not the draft | ₹0 | `server.js`, `api/pulse.js`, `src/ask/mockData.js`, `ChatThread.jsx` | Do in phase C |
| 3 | **Date-range resolver** used everywhere | Little time; removes the wrong-range class and model guessing for Q3, Diwali week, "Nov vs Oct" | Low | ₹0 | `lib/dateRange.js` (built), `lib/dates.js`, dates block | **Do** (built) |
| 6 | **Fewer loop turns**: run a turn's tool calls in parallel, more locked SQL / computed results, static files first | Breakdowns 3.3 → ~2 calls: **−8 to −15 s**; parallel tools save only where several slow tools run together | Low–medium | Saves model cost | `server.js` loop (`Promise.all`), knowledge templates | Do in phase D |
| 5 | **Model routing**: Haiku for routing only where the parser is unsure; Sonnet answers; Opus only for plans / files. Trim "always" knowledge (PULSE_METRICS + PLAYBOOK → by topic) | Trim: ~21k → ~9k always-tokens, faster prefill on misses (−0.5 to −1.5 s per call); Haiku routing adds ~0.5 s only on unsure questions | Medium (a trimmed section can be missed; `load_knowledge` exists for that) | Haiku ≈ ₹0.02 per routing call | `lib/router.js` (built, flag), `lib/knowledgeSections.js` | Routing: built behind flag; trim in phase D |
| 5b | Newer Sonnet (5.5: $2/$10) | Possibly faster and ~33 % cheaper; **needs an eval** on the test set | Medium: `tool_choice: any` returns 400 on Sonnet 5.5 (first loop step must change to `auto` + an instruction) | Saves ~₹4 per answer | `lib/modelChoice.js`, `server.js` | Your decision; test on a canary |
| 8 | BigQuery pre-aggregates / materialized views | Tools are not the bottleneck except `bq` (payload size) and `pnl`; the snapshot removes most of those calls | Low | Small BQ storage | dbt / scheduled queries | Later, only for what the snapshot cannot cover |
| 9 | Answer cache (same question, same hour) | Only for repeats; ≈ 10 questions a day so few hits | Low (stale within the hour) | ₹0 | `server.js` | Low priority; the snapshot already makes repeats fast |
| 11 | **Quality gate** on every canary: test-set headline grade + timing targets | None directly; stops regressions | None | Model cost of one run ≈ ₹800 (62 rows) | `scripts/grade-test-set.mjs`, `scripts/time-questions.mjs` | **Do** |

### Phases

- **Phase A (config + prompt, ~1 day, no code risk):** min-instances 1; canary with `NAVAI_TIMING=1`; run `time-questions.mjs` for the real per-step baseline; 1-hour cache TTL; short-answer format rule. Expected: simple p50 11 s → ~7–8 s, cold-start tail gone.
- **Phase B (fast lane, built offline on this branch):** date resolver, snapshot generator (hourly, with the static-file job), fast lane behind `NAVAI_FAST=1`, Haiku routing behind the same flag; canary + test-set gate. Expected: simple metric questions **~1–2 s**; the agent reads the snapshot first for the rest.
- **Phase C (streaming):** status lines over SSE through `api/pulse.js` to the UI. Expected: first visible text in ~1 s for every question.
- **Phase D (agent loop):** parallel tool calls, knowledge trim, more computed results for breakdowns, Sonnet 5.5 eval. Expected: breakdowns p50 38 s → ~15–20 s, complex p50 65 s → ~25–35 s.

Targets: simple < 5 s after A + B; complex < 20 s needs D (and C for the perceived wait).
