# Courier allocation nightly step: wired (Part B round, 22 Dec 2026)

Wired into `.github/workflows/precompute-inventory.yml` from `docs/alloc/NIGHTLY_STEP.md`. Nothing was triggered. No Supabase, one BigQuery extract (read only).

## Dry run (22 Dec, `bq query --dry_run`, rolling filter `>= 2025-11`)
**1,391,497,408 bytes = 1.39 GB** (limit for wiring: 2 GB; the step caps billing at 20 GB with `--maximum_bytes_billed`). The ClickPost table is unpartitioned, so the 13-month filter costs the same as one month.

## When each part runs
| Part | When |
|---|---|
| Whole alloc block (Python, install, extract, build) | 21:00 UTC run only (02:30 IST), or a manual dispatch with `refresh_alloc` ticked. Other hourly runs skip all of it (0 bytes, no commit of `public/alloc`) |
| BigQuery extract | every 21:00 UTC run: one query, 13 months rolling, about 1.4 GB, about 2.8M rows to `.alloc_cache/base_<YYYY-MM>_rolling.csv` (not committed) |
| Scorecards, alerts, overview, cost, standards JSON | every 21:00 UTC run |
| Rule proposals (`rules_fwd.json`, `rules_rev.json`) | published on Mondays only: other nights pass the last Monday as `--publish-date`, so the published set does not move |
| Pincode lookup shards `public/alloc/pin/*.json` + `pincodes_summary.json` | monthly: only the run on the first Monday of the month (a Monday, day 1-7) passes `--pins`; other runs leave last month's shard files and `meta.json` `pins_as_of` untouched |
| Commit | the existing "Commit and push static data files" step copies `public/alloc/` from the run and `git add public/alloc` only when the build step succeeded; otherwise origin/main's files stay |

## Differences from the snippet (all needed or protective; say if you want any removed)
1. **Gate**: the snippet tests `github.event.schedule == '0 21 * * *'`, but this workflow has no `schedule:` trigger (cron-job.org dispatches it hourly), so that test would never be true. A new `allocgate` step uses the run's UTC hour (21) or `inputs.refresh_alloc`, the same way the existing cost gate does. Same effect: 21:00 UTC run only.
2. **bq login**: `gcloud auth activate-service-account --key-file=sa_key.json --project=frido-429506` at the start of the extract step (the runner's `bq` is not logged in; the node steps read `sa_key.json` directly).
3. **`continue-on-error` on the four alloc steps** plus a warning step, and the build runs only if the extract succeeded. A failure keeps last night's files and cannot cost the 21:00 run's inventory / P&L / ads commit. Without this a failed alloc step would stop the whole run before the commit.
4. A check that the `sed` month filter actually changed `base_template.sql` (fails loud if the template text changes).

## Expected files (committed by the 21:00 run, sizes of the 16 Dec fixture)
`public/alloc/`: `overview.json` 104 KB, `rules_fwd.json` 458 KB, `rules_rev.json` 101 KB, `cost.json` 310 KB, `standards.json` 224 KB, `pincodes_summary.json` 28 KB, `meta.json` 4 KB, `accounts/*.json` (10 files, 364 KB in all), `pin/*.json` (406 files, 3.3 MB, monthly). Total about 4.9 MB; a normal night changes about 1.3 MB (everything but `pin/`). `meta.json` shows `as_of` = the IST date of the run, `generated_at`, `publish_date` (a Monday) and `pins_as_of`.
Runtime about 8 minutes, peak memory about 3 GB (runner 7 GB); the job's 45-minute limit is unchanged.

## Not changed
All 38 existing steps, both schedules' behaviour (hourly dispatch, nightly full cost build) and the `concurrency` group. YAML parsed with PyYAML: 44 steps (38 + 6 new), inputs `refresh_cost`, `refresh_alloc`.
Page text "fixture: ClickPost to 16 Dec" is replaced after the first run, because `--data-label` is not passed (empty label).

## Owner decision (22 Dec 2026)
All four differences from the snippet are ACCEPTED as wired: (1) UTC-hour gate instead of `github.event.schedule`, (2) the `gcloud auth activate-service-account` step before `bq`, (3) `continue-on-error` on the four alloc steps, (4) the `sed` month filter with its fail-loud check. No change to the workflow.
