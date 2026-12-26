# NavAI speed plan

Updated 20 Dec 2026 after decisions D1–D6. Branch `navai/speed` in `C:\wt-navai-speed`, local commits only (nothing pushed, merged or deployed). Read with `NAVAI_ARCHITECTURE.md`, `NAVAI_PERF_BASELINE.md` and `NAVAI_ANSWER_FORMAT.md`. A second session ("Chatbot working") is committing the answer-quality rules (₹ in Cr/L/K everywhere incl. tables, no "Unverified, please cross-check" prefix on PAGE METRICS / snapshot numbers, product CM2, length limits) to the same branch: deploy from the branch HEAD once its commits are in.

## 1. What is on the branch

| Commit | What | Live effect when deployed |
|---|---|---|
| 747229de | Merge of `navai/metric-coverage` (= live 00101-bel) | Same as live |
| 2b87e38c | Per-question timing behind `NAVAI_TIMING=1`; `time-questions.mjs`, `log-baseline.py` | None unless the flag is on |
| 94f67bda | `NAVAI_ARCHITECTURE.md`, `NAVAI_PERF_BASELINE.md` | – |
| fe3f8332 | `lib/dateRange.js` date-range resolver (dashboard conventions) | Fast lane only |
| 8177308b | `lib/snapshot.js`, `lib/fastLane.js`, `build-navai-snapshot.mjs` | Fast lane only |
| 7171cb1a → **b7c4af8d** | Hourly snapshot commit in the dashboard workflow, **reverted (D1)**; kept in history as an alternative | None |
| f8fbf1e1 | `/chat` fast lane behind `NAVAI_FAST=1`; Haiku re-wording behind `NAVAI_ROUTER=haiku` (stays off, D4) | None when flags unset |
| 69dc671c | Answer-format spec, first plan | – |
| 8eac1615 | **Opus price fix** (`costTracker`: Opus 4.7 $5/$25, was $15/$75, so the $300 budget no longer overstates Opus 3×); **1-hour cache** on both knowledge blocks (D3; `NAVAI_CACHE_TTL=5m` reverts); `NAVAI_SONNET_MODEL` override for D5; forced first-step tool choice skipped on models that reject it; liquidation flow pinned to Sonnet 4.6 | Budget counter lower for Opus answers; 1-hour cache writes cost 2× (5-min: 1.25×) but far fewer misses |
| 11bd6c45 | Shorter answer rule, PULSE_PLAYBOOK §5 (D3), docs mirror identical | Shorter answers |
| 18e83dee | **D1: snapshot built inside the connector** (`lib/snapshotLive.js`): on start-up and every hour each instance reads the dashboard's static files through NavAI's existing read path (`fetchStaticFile`, same secret), rebuilds in memory, stamps `asOf` per source. Freshness per file: hourly files serve up to 2.25 h old, the daily last-month logistics file up to 25.25 h; older → the fast lane declines those metrics and the agent answers. Log line `navai_snapshot_built` (entries, build_ms, heap_mb, per-source asOf). `NAVAI_SNAPSHOT_URL` remains an alternative source | Only with `NAVAI_FAST=1` |
| 5abd8adc | D2 connector side: the agent can read `logistics-data-forward-lastmonth` (Logistics tab access; 404 → it calls `logistics` with last month's range) | Agent tool list +1 file |
| 3b4a83b7 | **D5:** `scripts/eval-sonnet55.mjs` (no switch) | None |
| b2ea7a16 | **Closed-month logistics graded live:** rows 121–149 (odd) carry `live=<metric>`; `fetch-live-expected.mjs` writes `C:\temp\logistics-lastmonth-live.json`; Nov re-derived 20 Dec from `api/logistics` (RTO 6.9% → **10.64%**, delivered 68.29% → **85.62%**, FASR 77.78%, NDR 22.22%) | Tests only |
| bb37146a | Phase 2 plan (complex questions), below | – |
| e7e3c341 | Answer-quality rules 1–8 (other session): `lib/answerGuard.js` sanitizer, one ₹ K/L/Cr formatter, no "Unverified" prefix on PAGE METRICS / snapshot numbers, product CM2 in the P&L tool, weekdays from code, product-match stop words; `test-answer-guard.mjs` (38 checks) | Answers change format; model-dependent parts (length, product CM2 use) need the canary |
| 8d496642 | **One headline AOV** = (D2C gross + Amazon SC gross) ÷ (D2C orders + SC orders), `lib/aov.js`, used by snapshot + PAGE METRICS (`aov_rs`) + knowledge wording; test rows 155/156 | AOV answers change: Nov **₹1,694** (was ₹1,973 all-channel / ₹1,621 six-channel) |
| 2a233232, 1ea29f3d, 75bc542d | Items 6–13, 16, 18, 21, 23: breakdowns in the fast lane, code answer fixes (`lib/answerFix.js`), derived-number check, SQL cap 3 + returns guard, quantity backstop | Fewer model calls, fixed answer shape |
| d772feb4, d7223364 | **Item 15:** product / SKU / warehouse stock (`lib/inventoryProducts.js`, `inventory_products` tool, fast lane); deployed as **00107-civ, live 100% on 20 Dec** | Stock answers in < 1 s |
| 49a76f3d | Snapshot keeps the last good copy per source (parallel downloads, 300 s for the P&L files, /tmp copy, 3 h limit, per-source build log); `bq {adsMonthly}` gets from/to | Fast lane survives a failed download |
| 879b434b | Zero-stock SKUs collapsed into one line (still-selling first) | Shorter stock answers |
| f134fa9c, 2e6eb3f0 | **Item 14:** bq results cached 1 h per date range, size-bounded LRU, shared in-flight downloads | Repeat sales questions skip the 5–25 s call |
| fa90366f | **Item 17:** whole Mon–Sun weeks, "this week" vs the same weekdays; the resolved period is put in front of the question | No wrong weeks / weekdays |
| 36088c43 | **Items 19, 20, 22:** one COGS note from the pnl line; "Not comparable yet" for outcome comparisons < 15 days old; % change in the headline | Answer rules enforced in code |

Dashboard branches (local commits, not pushed):

| Branch / worktree | Commit | Files |
|---|---|---|
| `feature/logistics-lastmonth-file` (`C:\wt-logi-lastmonth`) — **D2** | d0eb85ab | `scripts/generate-logistics-lastmonth.mjs` (new: last full month, forward, runs `api/logistics.js` in-process, skips while the file covers last month and is < 20 h old, keeps the old file on failure, exits 0); `.github/workflows/precompute-inventory.yml` (+1 non-fatal step + `git add` if the file exists). One logistics query a day (~7 s, Nov took 7.0 s); the file rides the existing hourly cache commit, no extra deploys. NavAI already may read any `*.json` (middleware `navaiMayRead`) |
| `fix/aov-definition` (`C:\wt-aov`) — **AOV** | ac5d55c3 | `api/bq.js` (`aov_orders`/`aov_rev` in `aspAovTotals` + `prevTotals`; `scopedAOV`/`prevScopedAOV` use them; ASP scope unchanged), `src/App.jsx` (Overview desktop + mobile tile → this AOV; Sales Overall tile wording), `src/overview/overviewMetrics.js`, `src/overview/metricLabels.js`, `scripts/weekly-review/assemble.mjs` (`w.aov = scopedAOV`). Lint: no new problems; build transforms all modules (local `node_modules` lacks `mammoth`, unrelated) |

## 2. Decisions (20 Dec)

- **D1 done** as asked: in-connector build, freshness per source, 7171cb1a reverted. Memory: a full build from today's files took 0.9 s and raised RSS 58 → 315 MB (files are read one at a time and dropped). Watch `heap_mb` in `navai_snapshot_built` on the canary (2 GiB instance, the agent's LRU also holds up to 4 payloads of 60–70 MB).
- **D2 done** (dashboard branch above + connector 5abd8adc). Until that branch merges, "last month's FASR / RTO % / delivery %" go to the agent.
- **D3 done:** 1-hour cache + shorter answer rule committed; **min-instances 1 is only in the deploy command below** (not run).
- **D4:** router stays off (no `NAVAI_ROUTER` in any command).
- **D5:** eval script only. Risks: Sonnet 5.5 runs adaptive thinking by default (slower first token, more output tokens); forced `tool_choice` returns 400 (handled: `auto` on those models, flows pinned to 4.6); the number-check retries replay assistant **text** only, which preserved thinking may treat as an edited history (watch for 400s / dropped thinking in the eval's `errors`).
- **D6 (feedback):** table `public.feedback` — `id, user_id (→ auth.users), type ('bug','wrong_number','suggestion','new_feature'), message (1–1000 chars), context jsonb, screenshot_path, urgent, status ('new','in_progress','done','wont_do'), admin_reply, show_in_whats_new, user_seen_at, alert_sent_at, created_at, updated_at, resolved_at`. NavAI's "Report this answer" button stores `context.ai = {question, answer}` (each cut to 300 chars, `type = 'wrong_number'`). Names: `public.user_profiles (user_id, name, email)`. Run in the Supabase SQL editor, then "Download CSV" on the result:

```sql
select (f.created_at at time zone 'Asia/Kolkata') as created_ist, p.email, p.name, f.type, f.status, f.urgent,
  f.context->>'page' as page, f.context->'ai'->>'question' as navai_question,
  f.context->'ai'->>'answer' as navai_answer_first_300, f.message as user_comment, f.admin_reply
from public.feedback f left join public.user_profiles p on p.user_id = f.user_id
where f.created_at >= now() - interval '30 days'
  and (f.context ? 'ai'
       or f.context->>'page' ilike any (array['%navai%','%pulse%','%ask%'])
       or f.message ilike any (array['%navai%','%pulse%']))
order by f.created_at desc;
```
  Full chat text is not stored server-side (only these 300-char cuts; history lives in each browser).
- **AOV (Suraj, 20 Dec):** D2C = Shopify excl. International; Amazon = Seller Central. **VC confirmed:** VC rows carry PO-style ids (`AVCR092435`, 25,828 in Nov, 2.5 units each), not customer orders. SC also writes **cancelled orders at ₹0** (4,316 in Nov; 5,522 zero-value ids in all): they are not counted, matching the Amazon tab's FBA + MFN orders (59,658 − 5,522 = 54,136). If you prefer to count them, Nov is ₹1,656 instead of ₹1,694.

| AOV | Nov 1–30 | Dec 1–19 |
|---|---|---|
| Overview tile today (all channels, `blendedAOV`) | ₹1,973 | ₹2,006 |
| Sales Overall "Select channels only" today (six channels) | ₹1,621 | ₹1,598 |
| **New (D2C + Amazon SC)** | **₹1,694** = (32.33 Cr + 7.57 Cr) ÷ (1,81,290 + 54,136) | **₹1,643** = (19.06 Cr + 3.78 Cr) ÷ (1,08,966 + 30,089) |
| D2C tab (unchanged) | ₹1,783 | ₹1,749 |
| Amazon tab, SC (unchanged) | ₹1,397 | ₹1,257 |

  Where AOV shows today: Overview tile (desktop + mobile) = `blendedAOV`, all channels; Sales → Overall tile = `scopedAOV`, six channels; Sales channel tabs (D2C, EBO, Amazon SC, Flipkart, Blinkit, CRED, P&L channel tab) = that channel's gross ÷ orders (unchanged); per-channel scorecard rows, state/city/category tables = row gross ÷ orders (unchanged); weekly review = `blendedAOV` → now `scopedAOV`; Customers = Shopify `kpis.aov` (ex GST, its own page, unchanged); the insights card "Q-commerce AOV vs blended" keeps comparing against all-channel blended by name.

## 3. Your baseline (live 00101-bel, 20 Dec 09:57 IST, 10 simple questions)

p50 16.9 s, p90 37 s (the 9 s /health shows a cold start). Re-graded with live logistics values and the AOV decision: FASR, RTO % and delivery % now pass (the answers 77.78 / 10.64 / 85.62 % were right, the expected values were stale), AOV fails by definition (it answered ₹1,621), DOI shows 62 days today vs 75 expected on 15 Dec (inventory is a live number; judge by eye). Note the file name `navai-timing.jsonnode`: two commands were pasted on one line. Run each command below on its own line.

## 4. Commands for you

From `C:\wt-navai-speed\frido-data-connector`, with your own `.env` (`CONNECTOR_API_KEY`; for step 2 also the dashboard URL + NavAI secret the connector uses). Nothing below has been run.

**Combined branch checked 20 Dec:** HEAD includes e7e3c341 (answer quality) on top of 82716820; all 23 offline test scripts + `smoke-chat-local.mjs` pass, `node --check server.js` OK, knowledge mirrors identical. Deploy from that HEAD.

**(1) Canary: fast lane ON, timing, min-instances 1** (new revision, no traffic, tag `canary`; never `services update`):

```
gcloud run deploy frido-data-connector --source . --project frido-429506 --region asia-south1 --no-traffic --tag canary --min-instances 1 --update-env-vars NAVAI_TIMING=1,NAVAI_FAST=1
```

`--min-instances 1` on this deploy keeps the canary revision warm (it costs while the revision exists, about ₹2,000–2,500 a month for 2 vCPU / 2 GiB). It carries over to live only when you later move traffic to this revision. Do not set `NAVAI_ROUTER`, `NAVAI_SONNET_MODEL` or `PULSE_NOW`.

**(2) Refresh the live expected values** (closed-month logistics: reads the D2 file when it is on prod, otherwise one logistics query on the live endpoint). Today's file is valid until 21 Dec 10:10 IST:

```
node --env-file=.env scripts/fetch-live-expected.mjs
```

**(3) Rerun the same 10 simple questions on the canary:**

```
node --env-file=.env scripts/time-questions.mjs https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app C:\temp\navai-timing-canary-simple.json --only simple
```

Expect: gross / net / AOV / ad spend / CAC / return % / DOI from the fast lane (~1–2 s each, `fast:true`, 0 model calls); FASR / RTO % / delivery % from the agent until the D2 branch is merged and its file exists.

**(4) Full grade + logs:**

```
node scripts/test-fast-lane.mjs
node --env-file=.env scripts/grade-test-set.mjs https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app C:\temp\grade-speed.json
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=frido-data-connector AND jsonPayload.target=~\"chat_(timing|fast_lane)|navai_snapshot_built\"" --project frido-429506 --freshness=1d --format=json > C:\temp\navai-canary-logs.json
```

**(5) D5, Sonnet 5.5 evaluation** (later, separate tag, fast lane off so every question reaches the model):

```
gcloud run deploy frido-data-connector --source . --project frido-429506 --region asia-south1 --no-traffic --tag s55 --update-env-vars NAVAI_TIMING=1,NAVAI_SONNET_MODEL=claude-sonnet-5-5 --remove-env-vars NAVAI_FAST
gcloud run deploy frido-data-connector --source . --project frido-429506 --region asia-south1 --no-traffic --tag canary --update-env-vars NAVAI_TIMING=1 --remove-env-vars NAVAI_FAST
node --env-file=.env scripts/eval-sonnet55.mjs https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app https://s55---frido-data-connector-hjcnlcg4mq-el.a.run.app C:\temp\navai-eval-s55.json
```

The eval sends 49 questions to each revision (30 timing + 19 more graded "last month" rows), compares p50/p90 per type, graded passes, model/tool calls, tokens and $ per answer. Then redeploy the canary with the fast lane (command 1).

**Gate before any traffic moves:** `test-fast-lane.mjs` 0 wrong; no "last month" row worse than on 00101; simple p50 under 5 s; `heap_mb` in `navai_snapshot_built` well under 2 GiB. Rollback: traffic never moved; on a revision with traffic, `--remove-env-vars NAVAI_FAST`.

## 5. NavAI sync list (CLAUDE.md rule)

| Item | Status |
|---|---|
| `knowledge/ENDPOINT_MAP.md` | Updated: last-month logistics file (5abd8adc), headline AOV (8d496642) |
| `PULSE_METRICS.md` / `PULSE_PLAYBOOK.md` (+ `docs/` mirrors, identical) | AOV #5 + table (8d496642); answer rule §5 (11bd6c45); the answer-quality session edits the format rules |
| Logic copied into the connector | `lib/aov.js` (headline AOV) must follow `api/bq.js` `aov_orders`/`aov_rev` if the definition changes again; `lib/pageMetrics.js` / `lib/logisticsMetrics.js` copies unchanged |
| `knowledge/repo-scope.json` | Add `public/logistics-data-forward-lastmonth.json` and `scripts/generate-logistics-lastmonth.mjs` when D2 merges |
| `docs/pulse_test_set.csv` | Rows 121–149 (odd): live grading + Nov re-derived; rows 155/156: new AOV |
| Dashboard | Two local branches above; merge each by PR (Suraj) |

**Reminder: NavAI changes only by a manual `gcloud` deploy (command 1).** Merging any of this to main does not redeploy the connector.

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

## P2.13 Longer term: build the snapshot from small summary queries, not 40–55 MB dashboard files

**Why (20 Dec 2026):** every hourly snapshot build from 06:09 UTC (11:39 IST) on live 00103-cuy and canary 00107-civ timed
out on `pnl-data` (38.5 MB) and `pnl-data-lastmonth` (52.7 MB) at the 120 s limit, while the same files downloaded in 63 s at
05:02 UTC. Their sizes did not change in that window (pnl-data grows through the month, 27 → 38.5 MB over 13–20 Dec;
pnl-data-lastmonth stays at about 52.7 MB). The fast lane uses a few hundred numbers from them: two whole-page payloads are the
wrong unit to download every hour.

**Stopgap (navai/speed, 20 Dec):** parallel downloads, 300 s timeout for the two P&L files, last good copy per source kept in
memory and /tmp, served with its own data time for up to 3 h, then the agent answers live. Per-source size/time/status is
logged on every build (`navai_snapshot_built.report`).

**Target:** the snapshot reads summary rows only, a few KB per source:
1. **Sales / Overview / Ads:** one BigQuery query per range (MTD, last month, yesterday) grouped by Channel / SubChannel,
   using the dashboard's own `buildQuery()` CTE (same filters, same Channel grouping, same GST handling) so the numbers equal
   the Sales page. Gross, net, cancellations, returns, orders, units, AOV inputs, ad spend by platform.
2. **Logistics:** the `logistics` handler's KPI block only (forward; MTD and last month), not the full response.
3. **Inventory:** unchanged (inv-data-7d is small enough and already per-SKU).
Two ways to run it: (a) the connector runs the summary SQL itself, under the BQ concurrency ceiling (QUERY_CONCURRENCY=12,
not raised) and the dry-run byte cap; or (b) the dashboard's hourly job writes one `navai-summary.json` (~50 KB) next to the
existing caches, and the connector downloads only that. **Recommended: (b)**: one copy of the logic in the dashboard repo, no
extra BigQuery cost per Cloud Run instance, and the file is small enough to download in under a second.
**Checks before switching:** a parity script comparing every summary number with the current snapshot entries (same keys,
equal values) for MTD and last month, and the test-set grades (62 graded rows) unchanged.

## P2.14 Snapshot build CPU: always-on CPU now, Cloud Scheduler as the fallback (not built)

**Finding (20 Dec 2026, canary 00109-rod, 4ca52a8a):** the first build took 315 s. pnl-data, pnl-data-lastmonth (300 s),
inv-data-7d and return-analysis-data (120 s) timed out, and the files that did arrive came at about 4 KB/s (customer-data
341 KB in 94 s). Those revisions had no `run.googleapis.com/cpu-throttling: false`, so Cloud Run gives the container CPU only
while it is handling a request. The snapshot builds in the background (start-up and hourly), often with no request running.
Hypothesis: the build runs CPU-starved. It is unproven, and it does not explain the 63 s build at 05:02 UTC.
**Test:** canary 00110-bac was deployed with `--no-cpu-throttling` (always-on CPU, billed for the whole time the instance
runs, not just during requests; with min-instances 1 that is every hour of the day).

**Fallback, if always-on CPU is too costly or does not fix it (not built):** run the build inside a request. Cloud Scheduler
calls an authenticated endpoint on the connector (e.g. `POST /internal/snapshot-refresh`, OIDC token from a scheduler
service account, invoker role only) every hour. The handler runs `refreshSnapshot()` and replies when it finishes, so the
build has CPU for the whole time; the request timeout must cover the build (Cloud Run allows up to 60 min). Remove the
in-process hourly timer then; keep the start-up build. Caveats: the refresh reaches only the instance that receives the call
(other instances keep their own copy until their next call or restart), so with more than one instance add a short
"refresh if older than 60 min" check on the chat path, run in the background. One more Scheduler job to own.

## P2.15 Build status (branch navai/phase2, from navai/speed 447c7ff3; local commits only)

**Step 1: streaming status lines + time budget + parallel tool calls (built 21 Dec 2026).**
- Connector: `lib/progress.js` (NDJSON reply when the body has `stream:true` and `NAVAI_STREAM=1`; status start/done lines,
  10 s ping, one `answer` line, `error` line instead of an HTTP error once streaming started); `lib/budget.js` (D9: soft 60 s,
  hard 90 s, 4 steps; `NAVAI_BUDGET_SOFT_S`, `NAVAI_BUDGET_HARD_S`, `NAVAI_STEPS`). Past soft: no new tools, the next call
  writes the answer and says what is missing. Past hard: a "**Partial answer**" with the last computed table, never empty.
  Number-check rewrite only while it can finish before the soft limit, the Opus retry only in the first 40 s. All tool calls of
  one turn run together (results applied in the order asked).
- Dashboard: `api/pulse.js` passes `stream:true` up and pipes the NDJSON back after a "Checking your access" line (auth
  failures keep their real 401/403/503); `src/ask/mockData.js` reads the stream; `ThinkingSteps` shows the steps (desktop and
  phone). Old connector or `NAVAI_STREAM` off → plain JSON, unchanged.
- Tests: `scripts/test-budget.mjs`, `scripts/smoke-stream-budget.mjs` (mock model: NDJSON, flag off, parallel tools, soft and
  hard limits), `src/ask/stream.test.js`.
- Rollout: deploy the connector with `NAVAI_STREAM=1`; the UI asks for the stream only after the dashboard change is merged.
  Either side alone keeps working.

**Step 2: cached + pre-warmed P&L (built 21 Dec 2026).**
- `lib/pnlCache.js`: the page's P&L summary per (channel, start, end), 1 h for live results, max 24 entries. The hourly snapshot
  build hands each parsed `pnl-data` / `pnl-data-lastmonth` payload to `warmFromPayload` (hook in `lib/snapshotLive.js`), which
  runs the same page bundle for `NAVAI_PNL_WARM` (default `shopify,amazon`) and caches the result until the next build (max
  2.5 h); the payload is not kept. The build log shows `pnl_warm {range, tabs, ms}` per file. `NAVAI_PNL_WARM=''` turns it off.
- `pnl` tool: cache hit → no payload fetch, no render; prints `Data as of: <file time>`. The COGS-month note is memoised 1 h.
- Offline check on the committed 19 Dec files (dev machine, COGS endpoint unreachable so CM1 uses the page's fallback): warm of
  D2C + Amazon took 0.8 s for last month and 0.3 s for MTD; a cached tool call 1 ms; heap 187–299 MB while one payload is held.
- `lib/pnlHeadless.js`: DOM teardown waits 30 ms after unmount. Live logs show `uncaughtException ReferenceError: window is
  not defined` after pnl calls (00112 18:41–18:42 UTC, 00114 02:29–02:30 UTC; logged, not fatal); locally the delay removed it.
  To confirm on the canary: no such line after pnl calls and warm runs.
- Tests: `scripts/test-pnl-cache.mjs` (stub page run). `smoke-chat-local` runs with warm off (its mock would count the page's
  fetches as model calls).

**Step 3: `period_compare` (built 21 Dec 2026).**
- `lib/periodCompare.js`: the hourly snapshot's payload hook keeps a compact daily copy of the Sales page's data (D2C SKU × day
  × sub-channel with category / sub-category / gross / units / returns, D2C daily orders, every channel's daily totals, ads by
  platform per day): ~1.5 MB (typed columns, strings copied out of the 40–55 MB JSON text). Covers the 1st of last month to the
  latest synced day; no BigQuery, no `bq` fetch (decision D8's "sales-daily block" without a new query: the files already hold it).
- One call returns headline, units × ASP and orders × AOV effects (add back to Δ exactly), sub-channel / category / top 8
  sub-categories / top 10 SKUs with share of the change, the daily series with calendar weekdays and flagged days, return %
  (provisional < 15 days) and ad spend by platform. A still-syncing last day is dropped and the previous period cut to the same
  days. On the committed 19 Dec files the plan's 80 s question (7–13 Dec vs 30 Nov–6 Dec) computes in ~30 ms and reproduces
  ₹5.67 Cr vs ₹10.17 Cr, 41,162 vs 88,818 units.
- Routing: a plain sales "why / change / vs" question with a resolvable period runs it in code before the first model call
  (first call not forced to a tool), so the agent needs one wording call; also offered to the model as a tool. RTO / returns /
  ads / margin / P&L / stock questions are not routed. Outside the covered dates it declines and the agent works as before.
- Tests: `scripts/test-period-compare.mjs` (41 checks on the committed files + synthetic syncing day + routing),
  `smoke-chat-local` (pre-run in /chat; an RTO question is not routed). Test set rows 195–196.

### Canary 00116-xaw fixes (21 Dec 2026, navai/phase2)

Canary 00116 (d1497810, streaming off): wow 12.8 s (was 52.4), MyFrido 13.7 s (was 45.9), P&L 9.5 s (cache hit 1 ms), no "window is not defined". Fixes:
1. **% of change**: contributor / effect shares only when every part is within the net change, else `pct_of_previous_total`; the answer's "x% of the change" is rewritten by the same rule (`compareShareFix`).
2. **Whole-rupee ASP / AOV after an arrow**: the ₹ guard read "₹1,392 → ₹1,340" as a total and wrote ₹1.34 K; "→" / "->" now count as a continuation of the per-unit word, and a K value after ASP / AOV is restored from the tool's whole-rupee value (`perUnitWholeFix`).
3. **Transfer averages**: both paths already use the same Inventory Health 7-day avg (`transferAnswer` on the same index). The two answers differed because the file's 7-day window moved from 13–19 to 14–20 Dec between the runs (FR-OPC-M1 BLR 20 → 37/day; 12–18 Dec gave 16). The source line now names the window; a test checks both paths give identical text for the same file.
4. **SQL probes**: a query that reads no table is not run (`isProbeSql`).
5. **Category totals in code** (`category_totals` pre-run): from the Sales file's own catMap for last month / MTD, else the daily SKU copy; ~10 ms instead of a 16 s bq read.
Tests: scripts/test-canary6-fixes.mjs (66), smoke-chat-local category pre-run, test set rows 197–198.

### Live 00119-lep fixes (21 Dec 2026, navai/phase2)
Phase 2 went live as 00119-lep with `NAVAI_STREAM=1`. Suraj's phone test "why did D2C revenue change last week" had correct numbers but two wording faults, fixed in code:
1. **Products under the wrong category** ("Orthotics Heel Protector" under Footwear, "Orthopaedic Heating Belt" FR-IMP-EHP1 under Orthotics; the master has Orthotics and Personal Care). `period_compare` now prints "products inside each category" and a category column on the sub-category and SKU tables; `categoryProductFix` moves a product listed under another category's bullet to its own category's bullet (or a new one), name and SKU together, numbers kept.
2. **Weekend vs weekday** ("flat weekend the prior week (Mon 7 Dec …)"). `period_compare` prints a weekends table (Sat + Sun of each period) and a weekend sentence; `weekendFix` replaces a weekend sentence that cites a Monday–Friday day with it. Sentences about weekdays are left alone.
3. **Stream facts in the log:** `chat_timing` now has `stream`, `status_lines` and `first_byte_ms` = when the first status line went out (it used to equal `total_ms`). The proxy and the browser are not logged by the connector.
Tests: `scripts/test-canary7-fixes.mjs` (62 checks); `test-period-compare` size cap 9,000 → 11,000 chars (the two new blocks add about 1,500).

### Live 00121-lar: "Writing the answer" (21 Dec 2026)
Stream check on 00121: first status at 0.2 s, but "Understanding the question" stayed up for 16 s while the model wrote. Streamed
requests now make the tool-loop model call with the SDK's `messages.stream` (`lib/progress.js` `modelCall`); after 80 characters of
answer text, with no tool call yet in that reply, the step switches to "Writing the answer" (counter `status_writing`). A short
"Let me check…" before a tool call does not switch it. The text is still sent once, after the checks. Non-streamed requests keep
`messages.create`. A call that passes the 90 s limit is now aborted (it used to be left running). chat_timing keeps streamed calls
(`streamed: true` on the model record). Test: `scripts/smoke-stream-budget.mjs` (mock answers streamed calls with SSE).
Token-by-token answer text: not built; see the plan in the 21 Dec report (about half of the agent answers had numbers changed by the checks).

### Step 0 of line-checked answer streaming: shadow measurement (21 Dec 2026)
Nothing extra is sent to the client. On a streamed request, the tool-loop call that writes the answer records when each line
of its text arrived (in memory). After the checks, `lib/draftShadow.js` works out what a line-checked stream would have shown:
blocks (paragraphs; a table or list is one block) released in order while every number in them passes the answer's number check
(after the format fix), stopping at the first block that fails. chat_timing gets `draft_shadow` (numbers and short codes only,
never text): `eligible` / `why` (`partial`, `final_not_streamed`, `no_number_check`, `error`), `blocks`, `released`, `stop`
(`none` / `number`), `prefix` (1 = the released draft is exactly the start of the final answer, so the end swap only adds text),
`kept`, `same`, `first_ms` (when the first block would have gone out), `end_ms`, `sent_ms`, `raw_chars`, `draft_chars`,
`final_chars`; counters `draft_shadow_prefix_0|1|null` / `draft_shadow_<why>`. Off with NAVAI_DRAFT_SHADOW=0. Needs NAVAI_TIMING=1.
Decision after ~1 day live: build line-checked streaming if the prefix rate is high and first_ms is well before sent_ms.
Read it (counts only):
`gcloud logging read 'resource.labels.service_name="frido-data-connector" AND jsonPayload.target="chat_timing" AND jsonPayload.draft_shadow.eligible=true' --project frido-429506 --freshness 2d --format=json`
Tests: `scripts/test-draft-shadow.mjs` (14), `scripts/smoke-chat-local.mjs` (7 new, a streamed period_compare answer), `scripts/smoke-stream-budget.mjs` (3 new).

## P2.16 General question rules (22 Dec 2026 live phone issues; branch navai/phase2, local commits only)

Two live phone answers failed: (a) "Posture corrector pro D2C ROAS last month" → 1.09× from the rolling 90-day ads file,
a gross-revenue headline and a company ₹9.01 Cr Total row (the drawer says 2.67×); (b) "Last month and current month D2C P&L
variance" → stopped to ask permission, then full Nov (30 days) vs Dec MTD (22 days), headline "Gross Revenue (nov 2026), top
of 12", phone showed only the METRIC column. Fixed as rules for every metric, level and period:
1. **Parse in code** (`lib/intent.js`): metrics, entity (product / category / SKU / courier / warehouse, "words in order" beat
   a word-set match), channel, period, like-for-like comparison, breakdown; follow-ups and "Do it" merge with the earlier
   question. Given to the model as a block and logged (`chat_timing.intent`, no answer text).
2. **Metric registry** (`lib/metricRegistry.js`): metric × level × period → source, page, formula, path. Enforced on tool
   calls: `ads-data` only for "last 90 days"; a product / category P&L call carries the product; a previous period that is a
   whole month is cut to the same days unless the user asked for the full month or a projection.
3. **P&L lane** (`lib/pnlLane.js`, `lib/pnlProduct.js`): product / category / channel P&L answered in code from the page's own
   Financial View rows (the P&L bundle now also reports `fvRows`), ~1–2 s from the warm cache; family tables for several
   matching products; months tables; a no-row message. The like-for-like previous range is warmed once a day (one extra live
   `/api/bq` read per warm channel per day).
4. **Never ask permission** (`lib/promiseCheck.js` continueReason): a stop that asks to fetch or says data is needed without a
   number sends the model back once with a nudge (max 2 per question).
5. **Like for like** (`lib/dateRange.js`): "this month vs last month", "MoM", "variance", "Nov vs Dec" with Dec partial →
   same days; compare cards carry a Change column (pp for %) and a labelled straight-line projection for P&L / net revenue.
6. **Headline fixer**: no "top of N" / "largest of N" on a metric table; month names capitalised; rebuilt from the answer's own
   table when the first line is about another metric (`headlineGuard`).
7. **Phone**: the connector sends `{key, show:[current, Change]}` for comparison tables; the dashboard (branch
   `fix/pulse-compare-columns`) also treats "—" / "n/a" as empty in number detection and falls back to Metric · current ·
   Change without a hint.

Tests: `scripts/test-intent.mjs` (fixes 1, 4, 5, 6, 7; 85 checks), `scripts/test-pnl-lane.mjs` (both regressions + 8 more cases
on the page bundle run offline on saved files; 48 checks), `scripts/test-metric-registry.mjs` (307 generated questions, prints
the coverage matrix), `smoke-chat-local` (permission nudge through the server). Offline Breakeven ROAS for Posture Corrector
Pro Nov 2026 is 2.18× on the 19 Dec file vs 2.19× on the live drawer (data moved since 19 Dec); every other drawer value
matches at display rounding.

**Canary fixes (22 Dec 2026, canary5 + canary8 on d2214a8b):** list / ranking questions stay off the lane (`LIST_Q`); sub-channels
are parsed (`intent.subChannel`, level `sub_channel` in the registry) and skip the fast lane and the D2C P&L lane, with labels
fixed in code when an answer says "D2C" for MyFrido; a full P&L is the waterfall card with the COGS basis (`fullPnlCard`); no
"n/a" in cards; channel breakeven ROAS from the page's ROAS × spend ÷ CM1; family headline = family total; a product missing
from a tab is matched by the tab's own name (words in order) before "no row", which lists related rows (verified on the
saved Nov file: the Amazon tab has no Orthotics Posture Corrector Pro row and no FR-OPPC SKU in Amazon SKU rows, SC or VC);
the 90-day ad spend headline is the table's ₹ Total. Tests: `scripts/test-canary-regressions.mjs` (all 20 canary chats). Canary 00124 follow-up: the sub-channel label fix now
checks the headline's ₹ figure against the tool texts the answer used (MyFrido-scoped source → MyFrido label; only a D2C source →
D2C label + "MyFrido on its own is not in the data" note; neither → unchanged); test: MyFrido < D2C, MyFrido + Mobility = D2C.
