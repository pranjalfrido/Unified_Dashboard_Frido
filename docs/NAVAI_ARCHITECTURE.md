# NavAI architecture: the path of one question

Branch `navai/speed`, from `origin/main` (cfd4fe3b) plus `navai/metric-coverage` (0321d429, merged locally because the live revision `frido-data-connector-00101-bel` runs it and it is not on main yet). Written 19 Dec 2026 from the code and from read-only `gcloud run services describe` / `gcloud logging read`. Line numbers refer to this branch.

```
Browser (src/ask)                       Vercel bom1 (api/pulse.js)                Cloud Run asia-south1 (frido-data-connector/server.js)
 ChatComposer -> sendMessage()  --POST-->  verify Supabase session (4 round trips)  --POST /chat-->  auth -> flow? -> product match -> knowledge
 shows 3 "thinking" dots                   forwards {messages, access}                                -> tool loop (Sonnet/Opus, max 6 or 12 steps)
 renders the whole answer at once  <--JSON--  returns connector JSON as is     <--JSON--             -> name / format / number checks -> fillTotals
                                                                                                       tools: dashboard_api (Vercel /api + static files),
                                                                                                       BigQuery, Supabase, pnl, oos, cn, inventory_*
```

Nothing is streamed at any hop: the user sees three dots until the full answer arrives.

## 1. Browser: the chat UI

| Step | File / function | What happens |
|---|---|---|
| Send | `src/ask/mockData.js` `sendMessage()` | `POST /api/pulse` with `{callerToken, messages:[{role, content, attachments?}]}`: the **whole conversation** (saved chats keep only file names). One `fetch`, waits for JSON. |
| Wait | `src/ask/ChatThread.jsx` `ThinkingDots` | Three animated dots. No status line, no partial text. |
| Show | `ChatThread.jsx`, `markdown.js`, `answerTables.js` | Renders `text` (markdown with tables), `tableKeys` (phone key columns), `files` (Excel). |
| History | `src/ask/AskFridoPage.jsx` | Saved only in the browser's `localStorage` (per user id). Not on any server. |
| Errors | `sendFailureMessage()` | One sentence per HTTP status; 504/408 = "NavAI took too long". |

## 2. Vercel: `api/pulse.js` (region bom1, `maxDuration` 300 s)

1. `admin.auth.getUser(callerToken)`: Supabase round trip 1.
2. `user_profiles` (active, admin): round trip 2.
3. `user_permissions` tab `ask` (skipped for the two owners): round trip 3.
4. `user_permissions` all tabs for page access: round trip 4.
5. `validateMessages()` re-checks attachments (`api/_pulseFiles.js`).
6. `fetch(CONNECTOR_URL/chat)` with `x-api-key`, body `{messages, access}`; waits for the JSON; returns it unchanged.

The four Supabase calls run one after another before the connector is called (needs a live run to time; typically 50–150 ms each from bom1).

## 3. Cloud Run: `frido-data-connector`

Service settings (read 19 Dec): revision `00101-bel` (100 % traffic, tag `canary`), **2 vCPU, 2 GiB**, `containerConcurrency` 80, timeout 300 s, `maxScale` 20, **no `minScale`** (scales to zero), startup CPU boost on, CPU only during requests (default). Node 22 alpine (`Dockerfile`). Env: `LOG_STDOUT`, `DASHBOARD_API_VERIFIED`, `NAVAI_API_SECRET`, `GCP_SA_KEY`, `SUPABASE_DB_URL`, `ANTHROPIC_API_KEY`, … (names only).

### 3.1 `POST /chat` (`server.js` from line 438)

| # | Step | Code | Sends / does | Typical time |
|---|---|---|---|---|
| 1 | Auth | `lib/auth.js` `validateRequest` | `x-api-key` = `CONNECTOR_API_KEY` → user `connector@myfrido.com`; page access comes from the body | ms |
| 2 | Budget | `lib/costTracker.js` `checkBudget` | In-memory monthly $ counter (per instance; resets when an instance starts) | ms |
| 3 | Files | `lib/attachments.js` | Second attachment check | ms |
| 4 | Liquidation flow | `lib/liquidationFlow.js` `detectFlow` | If the chat is a stock-liquidation plan / result / follow-up: small Sonnet calls (classifier, settings reader, explainer) + `inventory_opportunity`, answer built in code, **no agent loop** | 1–6 s |
| 5 | Permission pre-check | `preflightDenial` | Refuses before any model call when the person lacks the page | ms |
| 6 | Model choice | `lib/modelChoice.js` `chooseModel` | **Sonnet 4.6** (`claude-sonnet-4-6`) by default; **Opus 4.7** (`claude-opus-4-7`, adaptive thinking, 16k max tokens) for "plan…" questions and attached PDF/text that needs reasoning; 6 loop steps, 12 for plan / liquidation-type analysis | ms |
| 7 | Product match | `productMatchBlock` → `lib/productMatch.js` `loadCatalog` (BigQuery, cached 1 h per instance), `matchProducts`, `describeMatch`; `lib/productMetric.js` `computeProductMetric` for "<product> inward/sales <period>" | Adds a "Product match" block (and, for inward / sales, the finished numbers) in front of the question. Skipped for acknowledgements and shipment metrics (FASR, NDR…) | ms warm; a BigQuery query on a new instance |
| 8 | Knowledge selection | `buildSystemBlocks` → `lib/knowledgeSections.js` `buildKnowledge` | Regex topics (sales, returns, logistics, inventory, oos, plan, pnl) from the last 4 user messages. System = block A "always" (NavAI name rule + CLAUDE.md sections without a topic + **all of PULSE_PLAYBOOK + PULSE_METRICS** + ENDPOINT_MAP header) **cached**; block B topic sections + "knowledge not loaded" index **cached**; block C dates table (changes every minute) **not cached** | ms |
| 9 | Tool loop | `while (iterations < MAX_STEPS + extraSteps)` | `anthropic.messages.create({model, system, tools(10), tool_choice, messages: withCache(...)})`; first step `tool_choice: any` (must call a tool), then `auto`; `none` after 2 denials. Each `tool_use` block is executed **one after another** (not in parallel), results appended, loop again | 2–25 s per model call |
| 10 | Promise check | `lib/promiseCheck.js` `shouldContinue` | If the final text ends with "Let me fetch…" or sends the user to the page: one extra loop turn with a nudge (once per question) | +1 model call (+ tools) |
| 11 | Out of steps | after the loop | If steps ran out while still asking for tools: one more call with `tool_choice: none` to write the answer | +1 call |
| 12 | Names check | `lib/skuMaster.js` `wrongNames` | Product names must be the SKU master sub-category; one rewrite call | +1 call when it fires |
| 13 | Format check | `lib/format.js` `unformattedNumbers` | ₹ amounts / numbers ≥ 1 lakh must be the connector's formatted values; one rewrite | +1 call when it fires |
| 14 | Number check | `lib/numberCheck.js` `knownNumbers` / `unverified` | Every number in the answer must appear in a tool result; rewrite with the same model, then **once more with Opus**; then replace the table with the computed / last tool table and drop unchecked lines | +1 or +2 calls when it fires |
| 15 | Totals and phone keys | `lib/tableHints.js` `fillTotals`, `keyColumns` | Empty Total rows filled from tool totals; key column per table | ms |
| 16 | Response | `res.end(JSON)` | `{text, sql, model, tableKeys, files?, monthlySpend}` in one piece | |

**Prompt caching.** Four `cache_control` marks per request: block A, block B, and the last message (`withCache`), so each loop step reads the earlier steps from the cache. Default 5-minute TTL. The check rewrites (steps 11–14) send the full conversation **without** the message mark, so their new tokens are uncached. Block C (dates) sits after the cached blocks on purpose. Caches are per model: an Opus retry pays a full Opus cache write.

**Prompt size.** Knowledge files: CLAUDE.md 83k chars, ENDPOINT_MAP 41k, PULSE_PLAYBOOK 15k, PULSE_METRICS 37k. "Always" block ≈ 76k chars (~21k tokens) for every question; topic sections add 9k–43k chars; a question matching no topic (or more than 4) gets everything (~49k tokens). Plus 10 tool schemas. Logged first calls average **39k prompt tokens**.

### 3.2 Tools

| Tool | Code | Source and what it costs in time (30-day logs) |
|---|---|---|
| `dashboard_api` | `lib/dashboardApi.js` `runDashboardApi`, `fetchEndpoint` | Calls the dashboard itself on Vercel: static files (`inv-data-7d`, `logistics-data-*`, `pnl-data*`, `ads-data`, `logistics-cost-data`, …) or live `/api/<endpoint>` (bq, logistics, inventory, inward, customer…). 30-min in-memory cache per instance (max 4 entries; the sales payload is 60–70 MB). Adds "PAGE METRICS" (page percentages computed with the page formulas: `lib/pageMetrics.js`, `lib/logisticsMetrics.js`). p50 ≈ 0 s (cached / static); **`bq` p50 4.9 s, p90 25.8 s**; `logistics` p90 6.8 s |
| `run_command` | `executeTool` → `lib/bigquery.js` / `lib/supabase.js` / `lib/repo.js` | Model-written SQL (guarded read-only, IST dates forced), SKU names added (`enrichSkus`, SKU master cached 1 h), freshness note (`lib/freshness.js`, table-modified metadata cached 5 min). BigQuery p50 0.7 s, p90 1.8 s; Supabase p50 0.7 s |
| `pnl` | `lib/pnlTool.js` (+ `pnlHeadless.js`, a bundled copy of the P&L page) | **p50 18 s, p90 29 s** |
| `oos_loss` | `lib/oosPage.js` | OOS page SQL |
| `cn_received` | `lib/cnTool.js` | p50 0.7 s |
| `inventory_cost` / `inventory_opportunity` | `lib/inventoryCost.js`, `lib/inventoryOpportunity.js` | Inventory file + cogs-monthly (+ BigQuery sales); p90 4–5 s |
| `find_product` | `findProductText` | Catalog match |
| `load_knowledge` | `sectionsForTopics` | Returns knowledge sections that were left out (no data) |

### 3.3 Logs

`lib/logger.js` writes one JSON line per tool call (`target`, command, `duration`, `resultSize`) and one `chat_usage` line per answer (models, tokens per call `per_request`, steps, topics, `why_opus`), plus `answer_numbers_opus_retry` / `answer_numbers_replaced`. No question or answer text is logged. With `LOG_STDOUT=true` they reach Cloud Logging. New on this branch: `chat_timing` (behind `NAVAI_TIMING=1`).

### 3.4 Where questions and answers are stored

| Store | What | Readable here |
|---|---|---|
| Browser `localStorage` | Full chat history | No (each user's browser) |
| Supabase feedback table (`api/feedback.js`, `_feedbackStore.js`) | Thumbs / feedback text on answers | Not read: needs the Supabase key (credentials not opened). Suraj can export it |
| Cloud Logging | Tool lines, usage lines, request latency | Yes (30 days read) |
| `audit.js` (`writeAuditLog`) | Tool outcome per call | Same logs |

## 4. MCP path (`/mcp`)

The Claude.ai connector uses `createMcpServer`: `run_command`, `cn_received`, `oos_loss` and a `frido://instructions` resource (the full knowledge in one prompt). No model call on the server; not part of the dashboard chat and not measured here.

## 5. Timing instrumentation added on this branch (off by default)

`lib/timing.js`, enabled with `NAVAI_TIMING=1` on the service:
- phases: `auth_and_body`, `before_product_match`, `product_match`, `knowledge`, `loop`, `checks` (ms each and since start);
- every model call with its label (`loop`, `loop_after_promise_nudge`, `final_after_max_steps`, `names_fix`, `format_fix`, `number_fix`, `number_fix_opus`, `flow`), model, uncached / cache-read / cache-write input tokens, output tokens, ms, stop reason;
- every tool call: name, short key (endpoint + params, or the first 120 chars of SQL), ms, result size, ok, reused;
- counters: `promise_check_fired`, `names_check_fired`, `format_check_fired`, `number_check_fired`, `number_check_opus`, `numbers_replaced`, `max_steps_reached`; loop turns.

Written as a `chat_timing` log line; returned as `timing` in the response only when the request has `debugTiming: true`. With the flag off the Anthropic client is not wrapped and every call is a no-op (`scripts/test-timing.mjs`, `scripts/smoke-chat-local.mjs` check this). Time to first token = total time today (no streaming).
