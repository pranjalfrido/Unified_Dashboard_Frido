# Courier allocation: data job + desktop page — report

**Branch:** `revamp/desktop` in `C:\wt-revamp`, committed locally only (nothing pushed, no PR). **main** is still at `d10c324c`.
**Prompt:** `navigator_handoff/courier_allocation/ALLOC_BUILD_PROMPT.md`. **Date:** 16 Dec 2026.

## STEP -1 (sanity check)
- Inventory round 3 had already finished and was committed (`9218d153`) before this run started, so there was nothing to finish.
- The worktree was clean on `revamp/desktop`, main was at `d10c324c`, and no other branch was touched.
- Everything came from `C:\alloc_cache` and `navigator_handoff/courier_allocation/discovery/`. No BigQuery or Supabase reads or writes, and no credential files were opened.

## What was built

### B1: data job (S4), commits `f6dc4df2`, `2456dece`, `f8cc9f90`
- **Scripts:** `scripts/alloc/*` ports the discovery analysis (passes 1–4c) into one job. Entry point is `run_alloc.py --cache … --out public/alloc --publish-date …`.
  - Outputs: the discovery CSVs in a work folder, and the page JSON in `public/alloc/`.
  - Config is in `api/data/alloc/` (contracts, rate cards, peak dates, warehouse map).
- **Fixture:** `public/alloc/` holds 423 files: the ClickPost data to 16 Dec, publish date Mon 14 Dec.
- **Nightly step:** written as a document only, `docs/alloc/NIGHTLY_STEP.md`. There is no workflow change; it goes live with the revamp release (S8).
- **No server changes:** no new serverless function and no new SQL in `api/`. `api/courier-allocation.js` is unchanged.

### B2: desktop page (S5), this commit
- **Route:** `/logistics/courier_allocation`.
  - Desktop (≥ 1024 px) with "Use new layout" on → new page `src/allocation/CourierAllocDesktop.jsx`, lazy-loaded.
  - Phone, tablet, or the switch off → the old `CourierAllocationPage`, same code path as before.
- **Sidebar:** Logistics › Cost now has a **Courier allocation** sub-item. The Cost link still works.
- **Frame:**
  - Header crumb "Logistics" and one status line: "Data to 16 Dec 02:10 · published Mon 14 Dec · next publish Mon 21 Dec".
  - Pills: Overview / Rule proposals / Pincodes / Standards & cost.
  - Account view with a "‹ Overview" back link; Forward | Reverse; window; Filters (warehouse, payment, zone, weight band, account, how sure); Export.
  - Loading, error and stale ("this week's update has not arrived") states.
  - The view survives a remount via sessionStorage.
- **Cards:** every mockup v2 card is built with the v2 wording, on Overview, Overview (reverse), Rules (incl. reverse), Pincodes, Pincodes (reverse), Standards & cost, Standards (reverse) and the account view.
- **Text rules:** all generated sentences come from `src/allocation/allocInsightRules.js`.
  - Thresholds sit in `ALLOC_RULES`, and duplicates are removed (`makeDedupe`).
  - A line hides when its data is missing.
  - "What stands out" always has an even number of lines (`evenLines`). This is unit-tested against the fixture.
- **Data:** the page reads only `public/alloc/*.json`. First paint needs `meta.json` + `overview.json`; the other files load per tab; pincode lookups load one 3-digit shard.
- **ClickPost help:**
  - Copy rule (rule name / condition / courier priority) and Copy N pincodes.
  - A guard-rule box and an undo line on each rule.
  - Exports: ClickPost CSV, all proposals, readiness notes (.md), undo list, review pack per account, and "Page (PDF)" via print.
- **Styling:** page-scoped CSS with the `.ca-root` prefix (`src/allocation/caCss.js`).
- **Late fixes in this run** (from the mockup comparison):
  - "Shipped from the wrong warehouse" now shows the top 8 with a "Show all 25 groups" button (the mockup shows 8). The slow-delivery groups with negative extra returns are kept, because discovery lists them.
  - The account chart shows the current month as a lighter "Dec (to 16)" bar, left out of the scale, so it doesn't read as a drop.

### Files
| | |
|---|---|
| new | `src/allocation/CourierAllocDesktop.jsx`, `allocData.js`, `allocInsightRules.js`, `caCss.js`, `alloc.test.js` |
| changed | `src/App.jsx` (lazy import, status/crumb/noDate for this page, newShell branch), `src/shell/navModel.js` (sub-item) |
| docs | this report; item 51 added to `docs/PULSE_METRICS.md` and `frido-data-connector/knowledge/PULSE_METRICS.md` |

## Parity (data job vs discovery)
Full table in `scripts/alloc/PARITY.md`. Re-run in this round:

| check | result |
|---|---|
| 59 discovery CSVs, value by value | 58 identical; `rate_vs_ledger.csv` differs only in the text column `likely_cause` (103 of 2,721 rows), with no number different — see Q4 |
| Lead rows (week 1, week 2) | equal |
| `rules_fwd.json` vs discovery rules | 48 rules + 28 guards, 0 mismatches |
| `rules_rev.json` | 5 = 5 |
| this-week list | 12 = 12 |

### 10 numbers on screen vs discovery
| # | where on the page | page | discovery | |
|---|---|---|---|---|
| 1 | Rules › "Do this week" tile | 2 changes, ≈45/day, 17 fewer returns, saves ₹6.4k | pilot_pack_week1_rules.csv: 2 rules, 44.7/day, −16.8, −₹6,372 | ✅ |
| 2 | Week 1+2 totals (unit test) | 6 changes, 8,101/mo, −134, −₹1,45,701 | pilot_pack_week1_2_rules.csv | ✅ |
| 3 | Rule Shadowfax_GGN_zD_2kg | 201 pins, 35/day, −14, −₹5.4k | 201, 34.5, −13.5, −₹5,362 | ✅ |
| 4 | Rule DelhiverySurfaceT2_BLR_zE_2kg | 327 pins, 10/day, −3, −₹1.0k | 327, 10.2, −3.3, −₹1,010 | ✅ |
| 5 | Rule DelhiveryNDD_PNQ_zB_2kg | 117 pins, 211/day, −105, −₹1.29 L | 117, 211, −104.7, −₹1,28,819 | ✅ |
| 6 | Account health › Bluedart B2C | COD returns 23.8%, expected 24.5% | A_account_health.csv | ✅ |
| 7 | Account health › Delhivery Surface T2 | 32.0%, expected 27.7% | A_account_health.csv | ✅ |
| 8 | Pincodes › wrong warehouse, top row | 19 pins near Delhi from Pune, COD, 334/mo, 373 extra returns, 3,328 days | F_far_warehouse_sets.csv: 19, 333.7, 372.7, 3,328.1 | ✅ |
| 9 | Standards › Volume discounts, Delhivery NDD | 20,784 in Nov, 9,216 short of 4%, about ₹47.1k a month | by_scope (a)+(c) strong+mixed: 33,064 → 4%, −₹47,072 | ✅ |
| 10 | Standards › rate row Shadowfax (forward) | 36,906 parcels, card ₹96.6, invoice ₹106.2, +9.9% | R3_rate_vs_ledger_by_account.csv: 36,906, 96.61, 106.22, +9.94% | ✅ |

Also checked: the pincode-cause total on the page is 989 pincodes / 12,330 extra returns a year, the same as discovery.

For #10, the line-level `rate_vs_ledger.csv` gives 37,625 parcels and +9.7% for the same account, because it also counts lines with no card price. The page uses the account-level file, as in pass 4c.

## JSON sizes
| file | raw | gzip |
|---|---|---|
| meta.json | 4 KB | 1.4 KB |
| overview.json | 104 KB | 20 KB |
| **first paint (meta + overview)** | | **21.1 KB** |
| rules_fwd.json | 458 KB | 78 KB |
| rules_rev.json | 101 KB | 19 KB |
| cost.json | 309 KB | 25 KB |
| standards.json | 224 KB | 32 KB |
| pincodes_summary.json | 28 KB | 6 KB |
| 406 pincode shards | 19.3 MB | 2.2 MB (largest 218 KB) |
| **all 423 files** | | **2.44 MB** |

Page code chunk: `CourierAllocDesktop` 118.9 kB (34.1 kB gzip), loaded only when the page opens.

## Speed (production build, local preview, 1440 px, 3 runs)
| | runs (ms) |
|---|---|
| Time to first content, cold (new browser profile) | 430 · 419 · 389 |
| Time to first content, warm (reload) | 361 · 252 · 236 |
| Open Rule proposals (loads rules_fwd.json) | 128 · 203 · 192 |

"First content" means the page heading plus at least two cards drawn. These runs are on localhost, so on Vercel add one CDN round trip per JSON file (first paint = 2 files).

## Screenshots (`C:\wt-revamp-baseline\desktop\`)
- `ca_<overview|rules|pincodes|standards|account>_<1024|1280|1440|1920>_<rail|exp>.png`: 40 shots, recaptured after the last edits. Also `ca_rules_expanded_1440.png` (open rule with the ClickPost box) and `ca_pincheck_1440.png`.
- `ca_compare_<tab>_vs_mockup.png` (1440): mockup on the left, build on the right, with the remaining differences listed at the top.
- **Width check:** page `scrollWidth` equals the window width at every size and mode.
- **Sideways table scroll:** none at ≥ 1280. It remains only at 1024 with the sidebar expanded (Overview "What to change this week"; Rules "Needs a courier OK first" and "Return pickups"), which the rule allows.
- **Phone/tablet before/after** (`C:\wt-revamp-baseline\mobile_alloc_before|after\`): 390 and 768 with the switch off and on, plus 1280 with the switch off. Before = this branch with `App.jsx` + `navModel.js` reverted. All **5 pairs are pixel-identical**.

### Remaining differences from mockup v2
- **Overview:**
  - The numbers come from the fixture to 16 Dec, the mockup from an earlier copy (e.g. the COD returns KPI is 24.0% vs 23.8%, Delhivery NDD pickup 51% vs 52%, Delhi change 35 vs 34/day).
  - "What to change this week" has column headers, and its total row is at the bottom.
  - The account mix gets a stacked bar.
  - "COD RTO" now reads "COD returns".
  - The alert wording follows the current data.
- **Rules:**
  - Rows start collapsed.
  - A note says pilot and minor ideas are in the CSV.
  - "Needs a courier OK first" keeps the discovery order.
  - Headers are on two lines.
- **Pincodes:**
  - "Shipped from the wrong warehouse" shows the top 8 plus "Show all".
  - The courier-sets table adds an "in the proposals" line.
  - "Check a pincode" is a real lookup that starts empty.
- **Standards:**
  - Grid rows are ordered by volume.
  - The rate table uses the account-level file (see Q5).
  - The Shadowfax tier note uses pass-4c numbers (Q6).
  - All 10 contracts are listed.
- **Account:**
  - The chart has a partial-month bar.
  - All 8 proposals that touch the account are listed (mockup: 4).

## Click tests: 37 / 37 pass (re-run after the last edits)
- **Navigation:**
  - Pills (4) and the sidebar sub-item; the header status line.
  - Overview: COD/Prepaid switch on Account health; alerts severity filter (All / Critical / Watch / Info).
  - Account link → account view → review-pack export → back link; all 10 accounts open.
- **Rules:**
  - Forward | Reverse on Overview and Rules; rule row expand.
  - ClickPost CSV export; Copy pincodes = the CSV pincodes; Copy rule = the CSV row; guard rule shown.
  - List switch (Ready 8 / Needs courier OK 8 / Later 7); group by courier / warehouse; search by courier (2 hits) and by pincode.
  - Warehouse filter + clear.
- **Exports:** all proposals, readiness notes, undo list, far sets, standards, rate detail.
- **Pincodes and other:** Returns / Slow delivery switch; pincode check (real shard lookup); (i) tooltips; no page errors.

## Tests, lint, build
- **vitest:** `src/allocation` + `src/shell` 15/15 pass. The full suite is 49 files pass, 1 fail: `src/pnl/pnlAccess.test.js` (expects 55, gets 60). That failure was there before this work: it fails the same on the clean tree (checked with stash).
- **eslint:** `src/allocation/*` and `src/shell/navModel.js` are clean. `src/App.jsx` has 379 problems before and after, so no new ones.
- **vite build:** passes.
- **Guards:**
  - `git rev-parse main` = `d10c324c…`.
  - No remote `revamp/desktop`, nothing pushed.
  - No commit in this work touches `.github/`.
  - `api/courier-allocation.js` is unchanged.

## NavAI
Item **51** was added to both `PULSE_METRICS.md` files (labels and plain definitions only, and that these numbers have no live tool). There is no connector code change.
- `ENDPOINT_MAP.md` / `repo-scope.json` aren't touched, because the page has no API endpoint.
- If you want NavAI to answer these numbers later, it would need a reader for `public/alloc/*.json`. That is a separate piece of work.
- NavAI needs a canary redeploy to pick up the wording.

## Questions for Suraj
**Already open (not blocking):**
1. Sale dates: the "pause on sale days" lines and the alert stay on until peak dates are entered.
2. Pune pickup commitments from Delhivery and Shadowfax (list c).
3. ClickPost rule export: the field-length limit for the pincode list in one rule.
4. Rate-sheet questions: Bluedart 7 kg vs 8–10 kg, Delhivery NDD zone D, Ekart and Shiprocket rates.
5. Reverse-rule label wording.

**New from this build:**

6. **`rate_vs_ledger.csv` label:** 103 rows carry the newer "matches the card before the volume discount" label, not the label in the discovery copy. No number changes. I kept the newer one; say if you want the old text.
7. **Rate table source:** the page shows one row per account from the account-level file. The mockup's figures came from the line-level file, e.g. Shadowfax 37,625 / +9.7% and Delhivery Heavy 5,649 / +7.2%, against 36,906 / +9.9% and 2,684 / +11.4% on the page. OK to keep the account-level file?
8. **Shadowfax volume note:** this uses the pass-4c count. The proposals add about 1.4k a month, and all of them together reach 14,742, short of the 15,000 step for 10%. The older pass-3 "restated" figure would claim 10%. I used pass 4c, as the prompt says.
9. **Pincode shards in git:** the fixture commits 406 shards (19 MB raw, 2.2 MB gzip). That's fine for the CDN, but every weekly publish rewrites them. Keep them in git, or publish them elsewhere?
10. **"All data" export:** it downloads several CSVs one after another, not a ZIP (no new dependency added). OK?
11. **Dates in the fixture:** the publish date and as-of date are set when the job runs. Before nightly go-live (S8) the job needs a single as-of date passed in by the workflow (see `docs/alloc/NIGHTLY_STEP.md`).
12. **Account name map:** the friendly account names (e.g. `test` → "Shadowfax (forward)") live in the page code, not in `api/data/alloc/`. Should they move to config?
13. **Urbanbolt contract:** "Jan 2027" has no day, so days left are counted from 1 Jan ("from 18 days").
14. **Account health Speed:** Speed, Pickup and FASR follow the COD / Prepaid switch (the returns columns always show both). Should Speed stay prepaid-only, as the KPI row's "AWB → delivered, prepaid" label suggests?
15. **Kolkata alert:** its wording now follows the current data (ElasticRun SDD/NDD served 61% in Nov, 72% over Sep–Nov, and where the backup goes) and differs from the mockup. Please check that it reads right.
16. **Partial month:** December (to 16 Dec) shows as a lighter bar on the account chart. Hide it instead?
