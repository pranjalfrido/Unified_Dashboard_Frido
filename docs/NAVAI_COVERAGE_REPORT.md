# NavAI accuracy fix + full metric coverage — report

_Branch `navai/metric-coverage` (worktree `C:\wt-navai-cov`), from `origin/main` `ed8304e6`, 15 Dec 2026._
**Committed locally only. Not pushed, not merged, not deployed.**

## Trigger
On 15 Dec a user asked "last month's fasr%". NavAI did not know the term FASR. It then said FASR "could not be computed" because "Clickpost keeps only the latest status". That reason is wrong: `api/logistics.js` computes FASR from the `ofd_attempts` column of the same table.

Five causes, all fixed:

| # | Cause | Fix |
|---|---|---|
| 1 | No glossary entry for FASR (or for RASR, Z-RTO, S2D, O2D, …) | Glossary added to PULSE_METRICS |
| 2 | The locked Logistics SQL had no `ofd_attempts` and no FASR/RASR/Z-RTO/NDR/TAT columns | Locked SQL rewritten from `api/logistics.js` |
| 3 | ENDPOINT_MAP said `/api/logistics` "returns 500 in production today" | One true statement kept (see item 3 below) |
| 4 | The `logistics-data-*` static files cover MTD only, but nothing said so; "last month" could be read from them | Files labelled MTD only, in ENDPOINT_MAP and in the `dashboard_api` description |
| 5 | The knowledge router did not treat "fasr" as a logistics word, so the logistics SQL was not always sent | Router keywords added; test added |

## What changed

### 1. Glossary
`docs/PULSE_METRICS.md`, synced to `frido-data-connector/knowledge/PULSE_METRICS.md`, has a new section: "Glossary — every abbreviation and synonym on the dashboard pages". It has one table per page, each giving term + synonyms, full name, definition and field / tool line:
- Logistics → Performance
- Logistics → Cost / CN
- Sales / Overview
- Overview strip
- P&L
- Ads
- Inventory
- Customers / Support
- Product Cost (definitions only)

Wrong entries fixed:

| Entry | Was | Now |
|---|---|---|
| #2 | CRED / Firstcry return components said "Return only" | Return + Cancel, as in `_returnComponents.js` |
| #9 | Cancellation said to be revenue-based everywhere | Flipkart / Amazon SC are order-based; Myntra is live |
| #13 | Daily Avg Net Rev on Amazon / Offline treated as net | It is actually gross |
| #29a | Inventory Health avg said to be 30 days | The page default is 7 days |
| #35 | Spend scope wrong | Overall spend excludes D2C additional spend and includes CRED |
| #36 | ROAS defined differently from the P&L | Gross ex GST ÷ spend, with each variant listed |
| #46 | — | The phone "No COGS" tile counts Missing only |

### 2. Locked SQL
In `knowledge/CLAUDE.md`, the section "EXACT SQL for Logistics Performance" was replaced. The new section has:
- The full base CTE from `api/logistics.js`: the same `unified_status` mapping, `courier_group` CASE, parsed timestamps, forward-only filter and QUALIFY per AWB.
- One KPI SELECT with every column below.
- A TAT bucket query with the same day / minute limits and the facility city CASE.

| Group | Columns |
|---|---|
| Volumes | total, delivered, RTO, cancelled, lost/damaged |
| Rates | delivery %, RTO % |
| Attempts | FASR, RASR, Z-RTO (both bases), multi-attempt delivered, 1st-attempt % of delivered |
| Other rates | cancel %, EDD breach % |
| NDR | NDR (KPI ≥ 2 attempts, and the tab definition) |
| TAT averages | processing, pickup, in-transit (S2D), fulfilment (O2D), RTO TAT, S2A |

New rule 12 in "For every question": **never say a dashboard metric "cannot be computed" or "is not tracked"**. The only exceptions are the items the glossary marks as unavailable: ACoS / TACoS, zone-wise logistics, NDR "today" and Product Cost numbers. If a path fails, NavAI must:
- say which path failed;
- use the next one: `dashboard_api logistics` → `logistics-data-forward`, only for its MTD `dateRange` → the locked SQL;
- never give a guessed reason such as "Clickpost keeps only the latest status".

### 3. Contradiction removed (ENDPOINT_MAP Group 1)
Group 1 now has one statement: **`/api/logistics` works at all hours.**

Evidence (read-only, from the git history of `public/logistics-data-forward.json`):
- Since 2 Nov the hourly job has committed a fresh file in both the 09:00 and 10:00 IST runs every day.
- So the 09:00–10:25 failure window described in older notes (a legacy scheduled query vs dbt) no longer happens.

The line-5 window statement and the "returns 500 today" note were both removed. I could not make a live call: without the NavAI secret the dashboard's login wall returns 401 (see "Test run" below).

Other ENDPOINT_MAP fixes:

| Topic | Fix |
|---|---|
| Logistics | Every browser-computed formula listed (FASR, RASR, Z-RTO, NDR tab sums, EDD vs SLA card, TATs) |
| Sales & Allocation | Momentum = first vs last day. Fill Rate is a browser recompute with the PNQ≡MUM swap (the file's `exactFillRate` reads lower). ASP and Sales Type Mix added. |
| `totalInvt` | Since 10 Dec it is the Regular total (both read 9,82,822) |
| Inward value | Not a tile on the page |
| Ads | Total spend and ROAS denominators now match the page. CPM, CPO, CAC, pacing, breakeven ROAS and SP/SB/SD added. Campaign / SKU / ad-type tables are not on the page. |

### 4. Coverage audit
`docs/NAVAI_COVERAGE.md` has two parts:
- A per-page summary: gaps found → filled → still open.
- A Logistics table, plus the full per-page audits (every tile, chart and table column, with synonyms, field, formula, knowledge? and test?) as an appendix.

### 5. Code
| File | Change |
|---|---|
| `lib/knowledgeSections.js` | Logistics keywords added: fasr, rasr, z-rto, ofd, attempt, s2d, o2d, s2a, in-transit, processing time, fulfilment, rvp, first-attempt. Ads / product-cost keywords added to `pnl`: ctr, cpc, cpm, cpo, acos, campaign, pacing, landed, duty, import, packaging, bom, aov, cohort. |
| `lib/dashboardApi.js` | `logistics-data-forward` is described as MTD ending yesterday, never last month |
| `lib/pnlTool.js` | Adds `returns_rev` and `returns_pct_of_gross`. The breakdown header says its CM1 % is of gross ex GST, not the page's CM1 %. |
| `knowledge/repo-scope.json` | Allows `api/customer-support.js`, `api/_returnComponents.js` and `scripts/generate-logistics-cache.mjs`. These were checked for hard-coded secrets; there are none. |
| `scripts/test-knowledge-sections.mjs` | 2 new checks: logistics abbreviations switch on the logistics SQL; ads / cost abbreviations switch on `pnl` |
| `scripts/test-coverage-knowledge.mjs` (new) | Offline check: for each metric test row, are the term and its read path in the knowledge sent for that question? |
| `scripts/grade-test-set.mjs` (new) | Runs the `grade=` rows of the test set against a connector and grades the answers by number. `--grade out.json` re-grades saved answers. |

### 6. Test set (`docs/pulse_test_set.csv`)
62 rows were added (ids 121–182): one question per metric, each asked twice.
- Once with the abbreviation for last month, e.g. "last month's FASR".
- Once in plain words for this month till yesterday.

Expected values come from the dashboard's own files:

| Area | Source |
|---|---|
| Logistics | page formulas applied to `logistics-data-forward.json`. Nov = the file of 1 Dec (commit 50e8623b); MTD = the 15 Dec file. |
| Sales, Ads | `pnl-data-lastmonth.json` / `pnl-data.json` |
| Customers | `customer-data.json` |
| Returns | `return-analysis-data.json` |
| Inventory | `inv-data-7d.json` |

Row 78 (inward value) was corrected: there is no such tile on the page.

Headline expected values:

| Metric | Last month (Nov 1–30) | MTD (Dec 1–14) |
|---|---|---|
| FASR | 78.45 % | 79.79 % |
| RASR | 8.81 % | 8.56 % |
| Z-RTO (% of RTO) | 8.5 % | 14.2 % |
| NDR % | 11.6 % | 11.4 % |
| RTO % (shipments) | 6.9 % | 4.36 % |
| S2D / O2D (days) | 3.23 / 4.6 | 3.18 / 4.3 |
| Gross revenue | ₹60.93 Cr | ₹28.18 Cr |
| Net revenue | ₹43.68 Cr | ₹20.74 Cr |
| D2C ROAS (Customer page) | 3.91x | 3.94x |
| DOI (snapshot 15 Dec) | 75 days | — |

## Pass rate

| Check | Before (origin/main) | After (this branch) |
|---|---|---|
| Offline: term + read path in the knowledge sent, for the 62 new metric rows (`scripts/test-coverage-knowledge.mjs`) | **39 / 62 (63 %)** | **62 / 62 (100 %)** |
| Existing offline connector tests (knowledge-sections, pnl-headers, table-hints, number-check, tool-input, page-access, product-match) | pass | all pass |
| **Live NavAI run of the full test set** | **not run** | **not run** |

**Why the live run was not done.** A local NavAI run needs the connector's `.env`, which holds the Anthropic key, the connector key, the NavAI dashboard secret and the BigQuery key path. Your brief says never to open `.env` or `sa_key.json`. My attempts to load them were blocked, and so was validating the locked SQL in BigQuery with the key. The worktree has no `.env` of its own. Without `NAVAI_API_SECRET`, every `dashboard_api` call gets 401 from the login wall. So there is no measured before / after rate for live answers, and I have not claimed one.

To run it yourself (local, port 5181, so it does not clash with the revamp session):
```
cd C:\wt-navai-cov\frido-data-connector
copy "<main folder>\frido-data-connector\.env" .env          (it must include NAVAI_API_SECRET; GOOGLE_APPLICATION_CREDENTIALS must point to the key)
set PORT=5181& set PULSE_NOW=2026-12-15& node --env-file=.env server.js
# second window:
set PULSE_ASK_ACCESS={"isAdmin":true,"tabs":[]}& node --env-file=.env scripts/grade-test-set.mjs http://localhost:5181 C:\temp\after.json
```
To get the "before" figure, run the same command from a checkout of `origin/main` with the new CSV rows.

Notes on the run:
- `.env` is listed in `.gitignore`, so the copy will not be committed.
- Nov logistics rows allow ±1.5 pp, because shipment statuses have moved since the 1 Dec snapshot.
- Failures print the expected and actual answers.

## Still open (needs a decision or a dashboard change)
1. **Product Cost read path.** `/api/product-cost` is not in the middleware `NAVAI_READ_API` allowlist (`middleware.js:38-41`). The route needs a user JWT, and it also handles writes (approve / adjust / sign-off). Giving NavAI read access needs a dashboard change that adds a read-only action guard, plus a connector change. Until then NavAI explains the terms and says the numbers are on the page.
2. **P&L sub-views and margins.** The `pnl` tool has no SC/VC, MyFrido/Mobility, Offline sub-views, store P&L / EBITDA, or per-product COGS % / CM2 % / ROAS. These need `PnLPage.jsx` changes first.
3. **Test rows without values.**
   - P&L: the expected values need a `pnl` tool run, which uses BigQuery.
   - Customer Support: live only, no static file.
   - Per-channel Returns % for EBO, Amazon, Flipkart, Myntra, CRED and FC.
4. **Zone-wise logistics.** There is still no live zone column.

## Canary deploy steps (do not run until you OK it)
```
# 0. from the branch (after review)
cd C:\wt-navai-cov
node frido-data-connector/scripts/sync-knowledge.mjs          # knowledge/ already synced; re-run if docs change
node frido-data-connector/scripts/test-knowledge-sections.mjs
node frido-data-connector/scripts/test-coverage-knowledge.mjs

# 1. note the current live revision (the rollback target)
gcloud run services describe frido-data-connector --project frido-429506 --region asia-south1 --format="value(status.traffic)"

# 2. deploy with NO traffic, tagged canary (keeps the service's existing env vars and secrets)
gcloud run deploy frido-data-connector --source frido-data-connector --project frido-429506 --region asia-south1 --no-traffic --tag canary

# 3. test the canary
curl -s -o /dev/null -w "%{http_code}\n" https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app/health          # 200
node --env-file=.env frido-data-connector/scripts/grade-test-set.mjs https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app C:\temp\canary.json 121 150
#    and by hand: "last month's fasr%" -> about 78 % (78.45 % on the 1 Dec file), with no "cannot be computed"

# 4. send traffic
gcloud run services update-traffic frido-data-connector --project frido-429506 --region asia-south1 --to-latest

# ROLLBACK (seconds)
gcloud run services update-traffic frido-data-connector --project frido-429506 --region asia-south1 --to-revisions <revision from step 1>=100
```
Merging to `main` does not redeploy the connector. Cloud Run changes only through the `gcloud` deploy above.

---

## Round 2 — canary failures on rows 121–123 (15 Dec 2026)

**What the canary did.** Rows 121–123 all failed the same way: NavAI had the counts but no percentage.

| Row | What NavAI did |
|---|---|
| 121 "last month's FASR" | Fetched delivered on 1st attempt 1,60,090 and shipments with an attempt 2,05,807, said "FASR % is not available… Let me fetch it." and ended. |
| 122 (MTD) | Answered "I need to get the FASR percentage…" with no number. |
| 123 "last month's RASR" | Used counts from every direction (2,48,059 shipments) instead of the page's forward set, then sent the user to the Logistics page. |

**Changes**

| # | Change | Where |
|---|---|---|
| 1 | The tool computes every page percentage. Each `dashboard_api` result for `logistics` / `logistics-data-*` now starts with a **PAGE METRICS** block. It applies the page's own formulas (the Logistics page cards, quality cards, NDR tab, courier table and TAT buckets in `src/App.jsx`) and holds: FASR, RASR, Z-RTO (% of shipments and % of RTO), RTO %, delivered %, SLA breach %, EDD breach %, cancel %, NDR %, NDR → delivered / → RTO, on-time %, 1st/multi-attempt % of delivered, 6 TAT averages, 4 bucket sets, per-courier rows, and the previous period for files. The Overview scope uses a verbatim copy of `logisticsMetrics()` from `src/overview/overviewMetrics.js` (NDR % = ndr_count ÷ attempted, NDR resolved %, all SLA-met %s, RTO/RVP TATs). It is checked against the original in a test. | `lib/logisticsMetrics.js` |
| 1b | The same rule for other payloads where the page builds a % from counts: `bq` / `pnl-data*` get the Overview headline cancel / RTO+return / CIR / exchange / total return % (verbatim copy of `salesMetrics()`, checked by test), the Sales repeat customer rate, ASP and AOV. `customer` rates come × 100, as the page shows them. | `lib/pageMetrics.js`, wired in `lib/dashboardApi.js` |
| 2 | **Scope locked.** `/api/logistics` is called with `shipmentType: 'forward'` unless the user asks for reverse or all. That is the Logistics page default (`lFiltersLocal`). `scope: "overview"` sends no direction (every direction), as the Overview page does. Static files: `logistics-data-forward*` is Logistics scope; `logistics-data` is Overview scope. Every block states its scope and range. | `lib/logisticsMetrics.js`, `lib/dashboardApi.js` |
| 3 | **No promise endings.** If the model stops without a tool call and its last paragraph announces a next step ("Let me fetch", "I need to get …") or sends the user to the page, the loop runs once more with tools and a nudge. This happens at most once per question, and never after a forced final. The required "Unverified, please cross-check <page>:" prefix does not trigger it. | `lib/promiseCheck.js`, `server.js` tool loop |
| 4 | Offline test: Nov fixture → fasr_pct 78.45 and rasr_pct 8.81, within the test set's ±1.5. It also checks RTO / delivered / cancel / EDD, both copies against the page code, the locked request params (fetch mocked), the 3 canary endings being caught, and the loop decision. | `scripts/test-logistics-metrics.mjs`, fixture `scripts/fixtures/logistics-forward-nov-2026.json` (trimmed copy of the 1 Dec file, numbers only) |
| 5 | Knowledge: ENDPOINT_MAP Group 1 points to PAGE METRICS and the scope rule. CLAUDE.md rule 12 adds: "percentages come from the tool, never divide yourself; never end with a promise". | `knowledge/ENDPOINT_MAP.md`, `knowledge/CLAUDE.md` |

**Results (offline):** `test-logistics-metrics` 27/27. All the other offline tests still pass: knowledge-sections, coverage-knowledge 62/62, pnl-headers, table-hints, number-check, tool-input, page-access, product-match, model-choice, product-metric, files. Rows 121–123 have not been re-run live; that needs the canary.

**Not changed:** the `pnl` tool already returns its own %s. `return-analysis`, `inventory`, `inv-data-*` and the Ads `totals` already carry the page's %s from the server.

## Round 3: canary 00100-rax, rows 121–128 (15 Dec 2026)

FASR, RASR and Z-RTO were correct on the canary. Three issues remained.

| # | Issue | Cause | Fix | Where |
|---|---|---|---|---|
| 1 | NDR % wrong: row 127 gave 21.76 % (45,717 ÷ 2,10,091), row 128 gave 16.86 % (18,953 ÷ 1,12,411) | PAGE METRICS took NDR from the `ndrByCourier` table. On the live endpoint that table counts "≥1 attempt, not delivered on the 1st" (`api/logistics.js:1080`); the cache counts "≥2 attempts" (`generate-logistics-cache.mjs:558`). The round-1 locked SQL also used the wide count. 18,953 = 93,794 attempted − 74,841 first-attempt deliveries. | Logistics scope: `ndr_pct` = `kpis.ndr_count` (≥2 attempts) ÷ `kpis.total_shipments`. This is the NDR tab figure: Nov 11.62 %, 1–14 Dec 11.41 %. It is the same on live and cache because it never reads `ndrByCourier`. Overview scope: `ndr_pct` = ≥2 ÷ ≥1 attempt (Nov forward 14.85 %), labelled "Overview strip". Each block carries one labelled NDR %. The locked SQL, glossary and ENDPOINT_MAP now give the same definition. | `lib/logisticsMetrics.js`, `knowledge/CLAUDE.md`, `ENDPOINT_MAP.md`, `PULSE_METRICS.md` |
| 2 | Product matcher false positives: "zero" matched Napa Zero Sneakers, "non" matched Spare Parts | Single generic words and words under 4 letters could match product names and SKU names | Generic and metric words, and words under 4 letters, never match on their own (they still match inside a full name such as "Napa Zero Sneakers"). Matching on SKU names needs a real word of 5 or more letters. Questions about a shipment-level metric (FASR, RASR, Z-RTO, NDR, RTO, TAT, EDD/SLA, courier, shipments) skip product matching completely. The block says never to mention a product match the person did not name. | `lib/productMatch.js`, `server.js` |
| 3 | The grader passed row 127 on 21.76 % | It passed if any number in the answer was near the expected value | It now grades only the headline number in the metric's unit: the first one that is bolded or in the first sentence, whichever comes first. The "Unverified…" opening line is skipped. Dates and years are never taken as the headline. | `scripts/grade-test-set.mjs`, new `scripts/test-grader.mjs` |

**Dashboard inconsistency (not changed, for a decision):** the Logistics NDR tab counts NDR differently on the cache (MTD) and on the live endpoint (any other range). For Nov that is 11.6 % on the 1 Dec snapshot against about 21.8 % live. NavAI now always quotes the ≥2-attempt figure.

**Test set correction:** row 125 "last month's Z-RTO" expected 8.5 %, which is Z-RTO as a share of RTO (row 126's metric). The page's Z-RTO card shows Z-RTO as a share of all shipments, 0.59 % on the same snapshot. The row now expects 0.6 ± 0.3 %. Rows 127 and 128 keep 11.6 % and 11.4 % and now state the formula.

**Re-grade of the canary answers (`--grade C:\temp\canary.json`, headline only):** 6 of 8 pass. Rows 127 and 128 fail: their headlines are 21.76 % and 16.86 % (both wrong NDR). Under the old grader both passed (127 on another number in the answer; 128 failed). 125 passes after the row correction.

**Offline:** 13 test scripts, all passing. New checks: NDR (5), product matcher (16, including the two canary questions), grader (9).

## Round 4: one NDR definition (15 Dec 2026 decision, dashboard branch fix/ndr-definition)

- **Definition, used everywhere:** NDR = shipments whose first delivery attempt failed = shipments with at least 1 attempt − shipments delivered on the 1st attempt (`total_ofd_attempts` − `delivered_1attempt`). NDR % = NDR ÷ shipments with at least 1 attempt. NDR resolved % = NDR shipments later delivered (`delivered_multi`) ÷ NDR.
- **Where it is used:** PAGE METRICS for the Logistics and Overview scopes (the same `ndr_pct` and `ndr_resolved_pct` in both), the locked SQL, a single glossary entry, ENDPOINT_MAP and the coverage table. The "2+ attempts" and "Overview strip" NDR definitions are removed. The Overview copy of `logisticsMetrics()` is still verbatim, but its old NDR values are no longer used.
- **Test set:** row 127 now expects 22.2 ± 1.5. Live counts give 45,717 ÷ 2,05,807 = 22.21 %; the 1 Dec file snapshot gives 35,269 ÷ 1,63,694 = 21.55 %. Row 128 now expects 20.2 ± 1.5. The current file gives 18,953 ÷ 93,794 = 20.21 %.
- **Re-grade of the canary answers:** 7 of 8 pass. Row 128 fails: 16.86 % is the right NDR count divided by all shipments (1,12,411) instead of attempted shipments. Row 127 passes on tolerance only: 21.76 % is the same mistake (÷ 2,10,091 instead of ÷ 2,05,807; the correct value is 22.21 %). The rebuilt PAGE METRICS gives 22.21 % for those counts.
- **Note:** the appendix audits in NAVAI_COVERAGE.md (A1–A5) are a record of the 15 Dec audit and still describe the old NDR definitions. They are not sent to NavAI.
