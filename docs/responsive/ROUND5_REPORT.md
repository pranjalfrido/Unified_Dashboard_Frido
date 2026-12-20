# ROUND 5 report (unattended run, 21 Dec 2026)

## 1. Preview link
See the message that accompanied the push (Vercel preview of the final commit of this file).

## 2. Summary
- View all / Show all N now opens one shared centred modal (search, sort, sticky header, Export, Esc/outside/x) in 20 places; cards keep their height (ROUND5_part_A.md).
- Stock-out rule (3+ D2C units in 12 months) is built on the page; the data is not yet available (waiting for OK, see below).
- "est." pills removed from all P&L tiles; the card-level cost-sheet note stays.
- One skeleton kit (tile row / chart / 5 table rows, reduced-motion safe, 8 s "Still loading. Large range", per-card "Couldn't load this card" + Try again) on all desktop pages, tabs, drill-downs and reloads (ROUND5_part_B.md).
- Partial current day: marked with S2's estimated-days pattern on every daily chart, excluded from best/lowest/vs-average/What stands out; Support opens on the last complete day (ROUND5_part_C.md).
- Focus ring is keyboard-only (:focus-visible via html[data-kbd]); 71 mouse clicks across 12 pages show no ring.
- Checks on final HEAD: 767 tests pass, build ok; agents' phone/tablet diffs (390/360/768, flag off/on) showed only proven per-run noise; hover tests: no card height change.

## 3. Stock-out count before/after
105 before. After: not computable offline (no 12-month D2C units per SKU in any cached file). Page rule ready: it filters once `d2cUnits365` exists; until then all 105 rows stay visible with a note. Waiting for OK for the data job.

## 4. Env variables (Production vs Preview)
Both failing endpoints (P&L "Cost sheet couldn't be loaded", Inventory "cogs-monthly 500") come from api/cogs-monthly.js, which needs only SUPABASE_URL (Postgres connection string); missing it returns 500 "SUPABASE_URL not configured". Live main loads them if Production keeps SUPABASE_URL (no commit touched the API). Preview scope could not be seen. You must add: SUPABASE_URL (same value as Production) to Vercel Preview, then redeploy the preview. Confirm first via the preview logs. Details: ROUND5_part_A.md.

## 5. Five slowest endpoints (payload, fix) - from sizes + earlier timings, no new queries
1. /api/logistics-cost and /api/courier-allocation: 30-60 s first load; cost file 25 MB (2.6 MB gzip). Build default-filter cube in the nightly job, stream cost scopes separately.
2. /api/bq live uncached filters: 8-25 s; pnl_detail 11.7 MB, adsCampaigns 31 MB, pnl-data.json 32.7 MB. Trim fields, split Ads campaigns by platform, preload last-month P&L after idle.
3. /api/product-cost: 12-15 s, 3.3 MB. Summary tiles first, tree on tab open.
4. /api/sales-allocation: 11.4 s, 4.3 MB (static file 48.9 MB). Split by card, don't preload.
5. /api/customer: 9 s first call. Pre-build more default ranges in the hourly job.

## 6. Loading coverage
Summary: first load 19 yes / 4 no / 2 n/a; reload 14 yes; failure card 14 yes / 8 no (each "no" has a reason: NavAI typing dots, Documents launcher cards, ledger iframes, legacy filter list, COGS/BOM/ledger banners). Full table: ROUND5_part_B.md.

## 7. Waiting for my OK
- Item 2: 12-month D2C units query scans 196 MB per run (> 100 MB). Draft SQL + plan in ROUND5_part_A.md.
- Item 3: add SUPABASE_URL to Vercel Preview (settings change, not done by us).

Known small gaps: Overview Customers/Inventory-snapshot tiles keep their skeleton if their fetch fails (shared fetch swallows the error); Sales/Ads/P&L partial-day views could not be captured (cached API has no ranges ending today) - covered by unit tests.

---

> Resume phrase: "continue Round 5 from ROUND5_REPORT.md". Status below is the source of truth; parts are in docs/responsive/ROUND5_part_*.md and are merged into this file at the end.

## Status
| Item | Owner | Status | Commit |
|---|---|---|---|
| 1 View all modal | agent A | done: 20 places, see ROUND5_part_A.md (phone/tablet diff pending) | 188f9c6d, 28c2ef63, 8c273c63, 5d573bee |
| 2 Stock-out filter | agent A | page rule built; data job waiting for OK (196 MB > 100 MB) | 188f9c6d |
| 3 Cost sheet / COGS env | agent A | done (analysis): Preview needs SUPABASE_URL; see ROUND5_part_A.md | docs only |
| 4 Remove est. pills | agent A | done | ec287fe1 |
| 7 Focus ring keyboard-only | agent A | done (root rule + check script) | 785e9752 |
| 5 Skeletons everywhere + speed | agent B | done, see ROUND5_part_B.md (one pending file: HistoryCardV2, after agent A) | 3b866484 ... see part B |
| 6 Partial current day | agent C | done, see ROUND5_part_C.md (phone/tablet diff result in that file's final section) | see git log: partial-day |
| Final checks + push | lead | done | see git log |

## Waiting for OK
- Item 2 data job: new daily D2C 365-day table + `d2cUnits365` in the cache generator. Dry run 196 MB per run (> 100 MB limit). Draft SQL and patch plan in ROUND5_part_A.md.
- Item 3: add `SUPABASE_URL` to the Vercel Preview scope (settings change, not done by us).
