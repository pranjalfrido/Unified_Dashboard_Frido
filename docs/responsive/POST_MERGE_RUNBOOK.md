# Post-merge runbook: `revamp/desktop` -> `main`

Do these in order after the PR is merged (by Suraj). Everything is read-only checking except the workflow dispatches in step 3 and the NavAI deploy in step 5. Times are IST unless stated. "unknown" = not documented in the repo.

## 1. Production deploy check
- [ ] The Vercel production deploy of the merge commit is "Ready". Watch it until then.
- [ ] The merge message contains no literal skip-CI text (it makes Vercel skip the production deploy; PR #150).
- [ ] If the deploy is "blocked": the repo is private and deploys of merges by an author Vercel does not allow are blocked. Merge as an allowed author, or let the next bot cache commit (hourly) redeploy.
- [ ] Open the app, hard refresh once. The browser data cache version is now `v2`, so saved copies are cleared on first load (one slower first load is expected).
- [ ] Phone view of Overview, Sales, Inventory looks exactly as before.

## 2. Live smoke test per page (read-only)
Use an admin account. Do each page with "Use new layout" OFF, then ON (Profile > Use new layout). Same date range in both.

- [ ] **Overview:** tiles fill, Customers and Inventory-snapshot tiles load (or show "Couldn't load this card" + Try again, never an endless skeleton). Net revenue = Sales Overall net.
- [ ] **Sales (Overall + each channel):** Return % tile on every channel (Blinkit / Instamart / Zepto / International say "Not available"); D2C = MyFrido + Mobility (+ a "Reconciling difference" row only on an old cache); International is its own tab; Offline shows Credit notes tile.
- [ ] **Sales > D2C > Return analysis:** Total return % = Cancel + RTO + CIR.
- [ ] **P&L:** D2C net equals Sales D2C net (about 10.77 Cr on 1-15 Dec once the P&L cache has rerun); Overall = sum of channel tabs; "N products not on Mobility list" pill count (add products to the Mobility list if above 0).
- [ ] **Ads:** Overall + one channel; By product shows Net revenue / Net ROAS in the new layout only (dash with a note until the ads cache reruns).
- [ ] **Inventory:** Health incl. the stock-out card (step 6), Sales & allocation, Inward, History.
- [ ] **Logistics:** Performance (Forward / Reverse), Cost (B2C, FTL/PTL, 3PL), Courier allocation (4 tabs; shows the shipped files until step 4).
- [ ] **Customer:** Intelligence, Support (opens on month to date), **Agent Activity** (needs `customer:agent-activity` permission).
- [ ] **CN received**, **Documents / Inbox / NavAI**, **Profile** (flag off: no switch for non-admins; flag on: new shell).

## 3. Cache job reruns
All jobs run in the GitHub Actions workflow **Precompute Inventory Cache** (`.github/workflows/precompute-inventory.yml`), `workflow_dispatch`, normally fired hourly by cron-job.org. Timeout 45 min; one run at a time. Trigger by hand in the Actions tab ("Run workflow"); tick `refresh_cost` to make it do the nightly-only work.

Order inside one run (the workflow does it in this order): inventory snapshot -> Supabase sync -> `generate-inv-cache.mjs` (inventory 7d/15d/30d) -> sales & allocation -> inward -> logistics -> API views (customer, return analysis, OOS) -> alerts -> AWB dims / cost aggregates -> `generate-logistics-cost-cache.mjs` -> `generate-ads-cache.mjs` -> `generate-pnl-cache.mjs` (writes P&L and sales files) -> `generate-ads-be.mjs` -> commit and push the data files.

- [ ] **Run 1: dispatch with `refresh_cost` = true** (rebuilds everything once, incl. the nightly-only logistics cost cube and the new 12-month D2C query). Expected duration: unknown for the full run (the cap is 45 min); a normal hourly run is shorter.
- [ ] Check the run is green and a "chore: update static data cache" commit lands on main (this also redeploys on Vercel).
- [ ] **Run 2: a normal hourly dispatch** (no input) to confirm the carry-forward of the nightly values works.
- [ ] Files that must change: `public/sales-data*.json` and `public/pnl-data*.json` (D2C net option C, sub-channel `*BySub` fields, International own key), `public/ads-data.json` (net revenue fields), `public/inv-data-*.json` (`d2cUnits365` after the first nightly), `public/ads-be-data.json` (appears after the first run on main).
- [ ] Return analysis (`api/return-analysis.js`, cache v13) and customer views are rebuilt by "API views" in the same run.
- [ ] Other scheduled workflows are unrelated to this release: `Precompute Flipkart SnD Ratecard` (weekly, Mon 03:00 UTC), `Weekly review data` (daily 04:30 UTC).

## 4. Nightly courier allocation step
- [ ] **It is written but NOT wired.** `docs/alloc/NIGHTLY_STEP.md` has the snippet; no workflow file contains it. The Courier allocation page reads static `public/alloc/*.json`, which do not refresh until this is added.
- [ ] To wire it: add the steps to `precompute-inventory.yml` for the 21:00 UTC run (02:30 IST), after `generate-logistics-cost-cache.mjs` (it needs the cost cube; BigQuery extract about 1.4 GB, one query; proposals publish Mondays only; pincode shards monthly). This is a workflow change: separate PR, Suraj's call. Duration: unknown.
- [ ] Until wired, tell the team the Courier allocation numbers are the shipped files.

## 5. NavAI (docs are updated in this PR; the connector is NOT redeployed by the merge)
- [ ] Rebuild the P&L bundle from main: `node frido-data-connector/scripts/build-pnl-bundle.mjs` (writes `vendor/pnl/pnl-bundle.mjs`; `lib/pnlHeadless.js` has no copy of the D2C net formula).
- [ ] Canary deploy (do not move traffic yet), from a worktree of `origin/main`:
  `gcloud run deploy frido-data-connector --source frido-data-connector --project frido-429506 --region asia-south1 --no-traffic --tag canary` (full flags and the keyed test calls: `docs/PULSE_DEPLOY_STEPS.md` sections 3-4; `docs/NAVAI_PRODUCT_COST_ACCESS.md`).
- [ ] Ask the test questions `docs/pulse_test_set.csv` rows 139-142 and 161-173 on the canary (D2C net, Mobility guard, Return %, stock-out count, partial day, Agent Activity). Then move traffic; keep the previous revision name for rollback.
- [ ] Until then NavAI's `pnl` tool shows the old D2C net (about 0.27 Cr higher on 1-15 Dec).

## 6. Stock-out count after the first nightly
- [ ] The first nightly run (21:00 UTC = 02:30 IST) fills `d2cUnits365` in `public/inv-data-7d/15d/30d.json` (hourly runs carry it forward). Look at `d2cUnits365AsOf` in the file: it must be a recent timestamp.
- [ ] Inventory > Health > Website vs warehouse: the count was **105** (all rows, 12 Dec cache); expected now lower (rule: SKUs with 3+ D2C units in 12 months). Final number: not known before the run. The card must no longer say it "starts with the next data refresh".
- [ ] If `d2cUnits365AsOf` is missing after the nightly: check the step log for the `D2C365_NIGHTLY` gate and the dry-run size (about 196-198 MB; stop and ask if far above 250 MB).

## 7. D2C net checks (Overview / Sales / P&L), after the cache rerun
- [ ] **Overall net = D2C + other channels** (sum of the channel net values); the Sales headline, Overview Overall net and P&L Overall net agree.
- [ ] **D2C net = MyFrido net + Mobility net**; Mobility = manager whitelist net. The Sub-channels table total equals the D2C headline; the "Reconciling difference (net basis)" row **disappears** after the rerun.
- [ ] **P&L D2C net = Sales D2C net** for the same range; Product P&L rows add up to the channel net.
- [ ] Expected tie-outs (cached ranges): 1-19 Dec Overall 25.9464 Cr, D2C 12.5974 Cr; P&L 1-15 Dec D2C 10.7717 Cr, Overall 21.6687 Cr; November D2C 22.5694 Cr. Live ranges will differ; check the tie-out, not the number.
- [ ] International is not in D2C; Overall is unchanged by that split.
- [ ] Offline net is net of credit notes; its change vs previous period is on the same basis.

## 8. "After release" list
Copy of the headings in `docs/responsive/RELEASE_CHECKLIST.md`, section "After release (not built; do not start before the release is live)":
- [ ] Five slowest endpoints, with the proposed fix for each (Logistics Cost / Courier allocation first)
- [ ] Item 2 data job (12-month D2C units): check the stock-out count after the first nightly
- [ ] Add `SUPABASE_URL` to the Vercel Preview scope
- [ ] B3 Product x date drill (Sales)
- [ ] C2 Per-product previous-period reasons (Return analysis)
- [ ] C3 Multi-value payment filter (Return analysis)
- [ ] G2 RTO by-side weekly trend (Logistics)
- [ ] P2A-08 Ads vs P&L build times
- [ ] P2B-01 phone-only FASR / RASR rate delta
- [ ] SQL drafts 3 and 4 (return reasons per sub-channel; Amazon Seller / Vendor previous period)
- [ ] Per-sub-channel previous / geo fields: rerun cache jobs
- [ ] P2A-02 option C and P&L D2C net: rerun cache jobs, rebuild the NavAI P&L bundle, canary redeploy
- [ ] Data to-do: EBO store master mapping (dbt)
- [ ] Resolved returns per sub-channel geo
- [ ] Assign or show unassigned D2C orders

## 9. Rollback
- [ ] `git revert -m 1 <merge sha>` on a branch, PR, merge (never force-push main).
- [ ] Rerun the cache workflow (step 3, `refresh_cost` = true) so data files match the old code.
- [ ] If only the layout is a problem: ask users to turn "Use new layout" off (Profile); no deploy needed.
- [ ] NavAI: nothing to roll back until step 5; after it, move traffic back to the previous Cloud Run revision.
