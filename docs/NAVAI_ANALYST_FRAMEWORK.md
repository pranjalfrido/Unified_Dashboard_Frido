# NavAI analyst framework — status, coverage, gaps (25 Dec 2026)

Branch `navai/merge-main` (local, not pushed). Commits: D2/D3 `0dd00e570`, D1 `cad87a821`, D4 `db46f2470`, D5 `912d1eb43`.

## What was built

| Item | Where | Test |
|---|---|---|
| D1 Entity cards: attention line first, key numbers, "compared with" + good/bad, likely reason, action, sources; WhatsApp ≤ 900 chars + "details". Courier and channel cards. | `lib/entityCard.js`, fast lane (`lib/fastPath.js`), PULSE_PLAYBOOK 2q | `scripts/test-entity-card.mjs` (37) |
| D2 Question bank: 200 questions × 5 phrasings (en / Hinglish / short / typo / follow-up) = 1,000 rows, with expected route, metric, source, answer type and gap | `docs/navai_question_bank.csv`, generator `scripts/navai-bank/build-bank.mjs` | bank freshness check in test-paraphrase |
| D3 Paraphrase consistency: every phrasing must give the same route + signature (metric, channel, period, entity, breakdown) | `scripts/test-paraphrase.mjs`, `scripts/navai-bank/route.mjs` | 50 checks; gap list may only shrink |
| D4 Nightly scorecard: runs the bank through `/whatsapp/preview` (nothing sent), grades answered / route / speed / headline number vs dashboard files; JSON + one log line | `scripts/navai-scorecard.mjs` | `scripts/test-scorecard.mjs` (25) |
| D5 Feedback: 👍/👎 under each answer (desktop + phone), WhatsApp reactions, logged with question + answer; weekly review grouped by theme | `src/ask/AnswerRating.jsx`, `api/pulse.js` (action `feedback`), `lib/feedback.js`, `scripts/navai-feedback-review.mjs` | `scripts/test-feedback.mjs` (30), `src/ask/feedbackRating.test.js` (10) |

## Coverage (offline, fixtures only)

| Measure | Result |
|---|---|
| Questions routed to the expected path (English phrasing) | 199 / 200 |
| Questions where all 5 phrasings agree | 186 / 200 (93%) — was 50% before the parser fixes |
| Questions marked as a known gap (no lane or no data) | 18 / 200 |
| **Clean: expected route, all phrasings agree, not a gap** | **172 / 200 (86%)** |

"Answered correctly" in number terms is not known yet. That needs the scorecard run against a live or canary preview, which costs model tokens for agent answers. Run it once on the canary (command below) to get the first real pass %.

## Top 20 gaps

| # | Gap | Questions | Kind |
|---|---|---|---|
| 1 | Short "delivered last month" / "bluedart delivered mtd" (no "%") falls to the agent | Q093, Q094, Q095, Q107 | parser |
| 2 | Short "d2c returns last month" (count or %?) falls to the agent | Q028 | parser |
| 3 | ~~Follow-up "and DRR?" answers gross revenue instead of DRR~~ — FIXED 26 Dec (DRR in the registry + clash guard, `scripts/test-followup-metric.mjs`) | Q183 | parser (wrong number risk) |
| 4 | Sub-channel totals (MyFrido, Amazon VC…) have no code lane; the agent reads the Sales page | Q033, Q034, Q038, Q041, Q042 | lane |
| 5 | Meta / Google ad spend: no per-platform metric in the registry | Q186, Q187 | metric |
| 6 | Amazon channel card has sales only, no CM2 or ads | Q199 | card |
| 7 | No campaign card ("how is the PCP Meta campaign doing") | Q185 | card |
| 8 | No warehouse card ("how is BLR doing") | Q188 | card |
| 9 | No vendor card (vendors only inside the purchase-cost answer) | Q191 | card |
| 10 | No stuck-shipment list (the order card flags one order at a time) | Q197 | lane |
| 11 | Typo "Criical" fuzzy-matches Cervical Pillow; Hinglish "kaunse SKUs critical ya low" falls to the agent | Q149 | parser |
| 12 | Transfer follow-up "make it 40 days" loses the SKU and warehouse | Q190 | follow-up |
| 13 | Channel breakeven ROAS has no lane | Q068 | lane |
| 14 | "Biggest problem this week": no ranked-issues engine | Q182 | engine |
| 15 | Ticket totals not in a lane; "tickets yesterday" also matches a product word | Q193 | lane + parser |
| 16 | No ticket theme grouping ("what are customers complaining about") | Q194 | data + lane |
| 17 | Today's sales: files end yesterday; live-only | Q184 | data |
| 18 | QC findings: no QC data since Return Prime stopped (Jan 2025) | Q195 | data |
| 19 | Return reasons for Flipkart / Myntra / CRED / quick commerce: marketplaces don't share them | Q196 | data |
| 20 | Masked numbers (98XXXX0047) can't be looked up | Q200 | by design |

## Plan to close them

1. **Parser fixes (gaps 1–3, 11, 12, 15).** Read a bare "delivered" / "returns" next to a courier or channel as the % metric, which is what the dashboard shows. Make a follow-up metric word replace the earlier metric. Keep the SKU and warehouse on a transfer follow-up. Don't fuzzy-match a product when a status word is close. Small and covered by test-paraphrase; expected result about 97% consistent.
2. **Lanes from data that already exists (gaps 4, 5, 10, 13).** Sub-channel totals and per-platform ad spend are in the sales and ads caches; a stuck list can come from the logistics cache (status not delivered, last scan more than 7 days ago). Breakeven ROAS = 1 ÷ CM1 margin from the P&L cache.
3. **More cards (gaps 6–9).** Add CM2 and ad spend to the channel card. Build campaign, warehouse and vendor cards on `renderCard`.
4. **Engine (gap 14).** A "this week's issues" ranking that reuses the attention lines from every card and sorts them by money at stake.
5. **Data gaps (16–19)** need new sources (helpdesk export, QC feed, marketplace return files). NavAI already says plainly that the data is missing; nothing to build until a source exists.

## Scheduling the nightly scorecard (proposal only — nothing created)

**Recommended: a GitHub Action**, nightly at 02:30 IST, next to the existing cache jobs:

- Secrets: `CONNECTOR_API_KEY` (admin key for `/whatsapp/preview`), `NAVAI_SCORECARD_PHONE` (an admin's number for the preview).
- Step: `node frido-data-connector/scripts/navai-scorecard.mjs <live url> --phone $NAVAI_SCORECARD_PHONE --phrasings en --out logs`, then upload `logs/navai-scorecard-*.json` as an artifact. Fail the job only when `newFailures > 0`.
- Modes (26 Dec): `--mode nightly` = every code-lane turn + 30 sampled agent questions (≈ 810 turns, estimate ≈ ₹350 with default per-turn figures); `--mode weekly` = the full bank (1,000 turns, ≈ ₹2,600). The script prints the ₹ estimate before any call (`--max-inr N` stops it) and the real tokens / ₹ after (from each preview reply's `usage`). Once a run has usage, the next estimate uses its measured averages.

Cloud Scheduler + a Cloud Run job also works. It keeps the key in Secret Manager but needs a new job image, so it's more setup for the same result.

## Feedback review

Weekly: `node frido-data-connector/scripts/navai-feedback-review.mjs` (reads Cloud Logging, read-only) → `C:\temp\NAVAI_REVIEW_<date>.md`. It lists 👎, unanswered and slow (> 20 s on WhatsApp) questions grouped by theme, with repeats counted once and 👍 counted per theme.
