# Courier allocation, round 2: report

**Where:** `revamp/desktop` in `C:\wt-revamp`, local commit only. main is still `d10c324c`, nothing is pushed, and no workflow file changed.
**Data:** only `C:\alloc_cache` + the discovery folder. There were no BigQuery or Supabase reads and no credential files opened.

## Answers applied
| # | What | Done |
|---|---|---|
| 1 | Rate table keeps the account-level file | Shadowfax (forward) still 36,906 / +9.9%. The note under the table now reads "Per account, last 3 invoiced months; zone × weight detail in Export". It replaces the old pointer to the report's rate-sheet questions. |
| 2 | Slim pincode lookup shards, monthly | One file per 3-digit prefix, only what the "Check a pincode" card shows: city, nearest warehouse, and per payment type the parcels, return % (1 dp), × normal (1 dp), far share % (1 dp), delivery days (1 dp), top 3 couriers (as account codes; names from meta) and problem cause + near-warehouse return %. A payment type is kept with **≥ 10 parcels in 12 months**. Pincodes with parcels but under the floor for both types go in the file's `few` list, and the lookup says **"Too few parcels to judge"**. When only the chosen payment type is under the floor, the card shows the other type and says so. The unused `rules` list was dropped (the card matches rules from `rules_fwd.json`). Rebuilt only with `run_alloc.py --pins` (first Monday of the month in the nightly snippet); weekly runs keep last month's files (`meta.pins_as_of`). `NIGHTLY_STEP.md` and the data spec (notes under 3.4 and 4.2) are updated. |
| 3 | Account health "—" tooltips | Every "—" says why: "No COD parcels on this account" / "No prepaid parcels on this account". If an account has some parcels but fewer than 300, it says "Only N … parcels on this account: too few to judge (needs 300)"; none do today. Speed, Pickup and FASR still follow the COD / Prepaid switch. |
| 4 | One as-of date; one name file | `run_alloc.py --as-of` → `scripts/alloc/asof.py` derives every window: the 12 months, the two halves, the last 3 months, the last month, active = 30 days. That replaced the literal dates in 12 scripts and `active_since` in the config. `meta.json` carries `as_of` + `window.last_month`; the page's "Nov" labels and contract days now come from it, and the JSON field `nov` is renamed `last_month`. Account names live only in `api/data/alloc/account_map.json` (display name, ClickPost courier label, contract key), read by `cfg.py`, `p4_common.py` and meta. The old `display_names` and `CP_COURIER` are gone. |

## Fixes
- **F1 Safexpress:** no "Inactive" to-do any more.
  - Each contract now has an `active` flag from the job: any of its accounts shipped in the 30 days before the as-of date. Safexpress last shipped 15 Dec, so it shows 30 Apr 2028, 501 days, no to-do.
  - "Inactive since <date>: decide renew or close" now comes only from that flag. It shows for Urbanbolt (6 Oct), Swift (14 Nov), SkyAir (8 Oct) and Shiprocket (23 Jun). Swift and the last two are new: they're open-ended, and before, the to-do only appeared with an end date.
- **F2 Urbanbolt:** "Jan 2027 (exact date not in contract)" with no day count. Days are shown only for exact end dates, counted from the as-of date (ElasticRun 42 days, Safexpress 501).
- **F3 invoice audit:** anything more than 5% above the card says "… send to invoice audit".
  - Delhivery Heavy (+11.4%) → "Billed above the card: send to invoice audit".
  - Shadowfax (+9.9%) keeps its cause and adds the audit: "Invoice is at the full rate; the 5% volume discount is not on it: send to invoice audit".
  - Delhivery Surface T2 (+4.6%) stays "Surcharges billed above the card".

## Shard sizes
| | before | after |
|---|---|---|
| files | 406 | 406 |
| raw | 19,257,589 B (19.3 MB) | **2,446,427 B (2.4 MB)**, target < 4 MB |
| gzip | 2,208,959 B | 475,369 B |
| largest file | 217,614 B | 43,784 B |
| pincodes with full data | 18,528 | 9,168 (+ 9,360 listed as "too few") |

All 423 files are now 705 KB gzip in total (was 2.44 MB). First paint is unchanged at 21.2 KB gzip.

Check against the old shards: all 15,464 kept entries have the same parcel count, return % (rounded), × normal and top courier with its share. The only two "differences" are × normal values of 1.85 in the old file, where the true value is 1.8499…, so 1.8 is the correct rounding.

## Verification
- **Parity:** unchanged. A full job re-run with `--as-of 2026-12-16` gives the same result as round 1: every CSV identical except the known 103 `likely_cause` labels; lead rows, rules (48 + 28 guards, 0 mismatches), reverse 5 = 5 and this-week 12 = 12 all equal (`scripts/alloc/PARITY.md`).
- **JSON vs round 1:**
  - `rules_fwd`, `rules_rev`, `standards` and `pincodes_summary` are identical.
  - The rest changed only in the intended fields: the `nov` → `last_month` rename (values equal), the contract `active` / `end_exact` / `last_shipment` fields, and `as_of`.
  - Contract days moved by 2 because they now count from 16 Dec, not the 14 Dec publish date. The counting-rule text now reads "Sep-Nov 2026".
- **Screenshots** (`C:\wt-revamp-baseline\desktop\`):
  - `ca_standards_*` and `ca_pincodes_*` at 1280 and 1440, rail and expanded. scrollWidth equals the window width, and no table scrolls sideways.
  - `ca_r2_pincheck_few_1440.png` (110000, below the floor), `ca_r2_pincheck_ok_1440.png` (110059) and `ca_r2_dash_tooltip_1440.png`.
- **Click tests:** round-2 controls 17/17 pass:
  - month header, "—" tooltips (both switch states), rate note, three rate rows, Safexpress, Urbanbolt, ElasticRun days, rate export;
  - lookup: normal, below the floor, unknown;
  - no page errors.
  - Round-1 suite again: 37/37.
- **Phone/tablet:** 390 and 768 with the switch off and on, plus 1280 with the switch off, are pixel-identical to the original before images.
- **Tests, lint, build:**
  - vitest 536/537. The one failure is the pre-existing `src/pnl/pnlAccess.test.js` (55 vs 60), unchanged.
  - `src/allocation` tests 15/15, including the new invoice-audit cases.
  - eslint on `src/allocation` is clean; App.jsx is untouched this round.
  - The build passes (page chunk 120.1 kB, 34.3 kB gzip).
- **Guards:** `git rev-parse main` = d10c324c; no remote branch; nothing under `.github/` changed.

## Questions for Suraj
1. **Swift, SkyAir, Shiprocket** now get "Inactive since …: decide renew or close" because they have no shipments in 30 days and the to-do comes only from the flag. Keep it for open-ended contracts too, or only for contracts with an end date?
2. **Shadowfax rate row:** it keeps the discount cause and adds "send to invoice audit", since anything over +5% gets the audit wording. OK, or should it say only "Billed above the card: send to invoice audit" like Delhivery Heavy?
3. **Rate note:** the old line pointing to the open rate-sheet questions is gone from the page. Those questions are still open in the round-1 report.
4. **Month-named CSV headers:** `shipments_SepNov`, `shipments_Nov26` and `Nov_volume` keep their names so the parity check still lines up column by column; their values follow the as-of date. Rename them once the discovery comparison is retired?

## Answers (17 Dec 2026)
1. Inactive to-do for every inactive account, open-ended included: end date → "Inactive since …: decide renew or close"; open-ended → "Inactive since …: decide keep or close" (Swift, SkyAir, Shiprocket). Urbanbolt has a month-only end date (Jan 2027), so it gets "renew or close".
2. Shadowfax keeps its own reason plus the audit step: "Invoice is at the full rate; the 5% volume discount is not on it: check for credit notes, else send to invoice audit" (credit-note wording added in 43267930).
3. Month-named CSV headers: renamed at release time, step 6 in `RELEASE_CHECKLIST.md`.
NavAI: item 51 updated in both `PULSE_METRICS.md` copies; no redeploy (canary step in the release checklist). Also fixed: the Volume discounts tooltip said "parcels in Nov"; it now uses the last full month from `meta.json`.
