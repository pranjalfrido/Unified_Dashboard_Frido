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
