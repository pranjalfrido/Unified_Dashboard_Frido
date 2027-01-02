# Inventory feed outage: what happens and what to re-run

## What changed (fix/inventory-stale-safety, 2 Jan 2027)

- **Staleness is measured against the feed, not the clock.** `scripts/refresh_inventory_snapshot_hourly.mjs` treats a shelf row as sold out when its last sync is more than 36 h older than the **feed's own latest batch** (`MAX(batch_ts)` of the Unicommerce V5 Shelfwise source), not than `CURRENT_TIMESTAMP()`. While the feed is healthy the two differ by under an hour. During an outage the stock stays at the last good batch instead of being zeroed.
- **Freshness gate before the rebuild.** The hourly build reads the feed's latest batch first:
  - source empty or no batch time: the previous `production.shelfwise_inventory_corrected` is kept (no rebuild), with an `::error` in Actions.
  - latest batch more than 3 h old: it rebuilds (same stock as the last good batch), with an `::warning` "Inventory feed stale" in Actions and the step summary.
- **Data-status flag.** `inv-data-7d/15d/30d.json` (and the `/api/inventory` fallback) carry `stockFreshness: { stale, staleSince, thresholdHours }`, computed from `lastSnapshotUpdated` (the stock data's own latest load), never from the file time. `public/data-status.json` copies it to `flags.inventoryStock`. `scripts/generate-inv-cache.mjs` also logs a warning.
- **Page.** Inventory Health and Sales & allocation show "Inventory data is stale since 31 Dec 21:14 IST: ... may be wrong" when the stock data is more than 3 h old.
- **Daily history.** `scripts/inventory-daily-snapshot.mjs` (backfill / repair replay) uses the same rule with each day's own latest landed batch (`day_feed`).

Shared rule: `src/inventory/stockFreshness.js` (threshold `STOCK_STALE_HOURS = 3`). Tests: `src/stockFreshness.test.js`.

## The 31 Dec 2026 outage

- Daton stopped loading **all** Unicommerce tables (V2 and V5) at about 31 Dec 21:14 IST (15:44 UTC). Other Daton feeds kept running.
- The old clock rule zeroed every shelf 36 h later: Health stock went from 1,018,416 to 1,171 at the 2 Jan 10:48 IST build.
- **The root fix is in Daton:** re-authenticate / renew the Unicommerce integrations (V5 and V2) and backfill from 31 Dec 15:44 UTC. This is outside the repo.

## After this PR is merged (before Daton is fixed)

The next hourly run rebuilds the snapshot with the feed rule: stock goes back to the 31 Dec 21:14 IST numbers, and the pages show the "stale since" banner until the feed loads again. Nothing to run by hand.

## After Daton is fixed

1. **Current stock:** nothing to do. The next hourly run builds from the new batches, the banner disappears, and `flags.inventoryStock.stale` becomes `false`.
2. **Daily history for 1 Jan (and 2 Jan if it closed before this PR was live).** The Shelfwise feed is a current-state feed stamped at load time, so the real stock on 1–2 Jan **cannot be recovered**: Daton's backfill rows carry their own (later) batch time. The best these days can show is the last good stock (31 Dec 21:14 IST). The `--repair` step will not touch them (it only rewrites days that are missing or closed before 23:00 IST), so re-run them with the backfill, dry run first:

   ```bash
   # closing stock (production.inventory_daily_snapshot), with the feed rule from this PR
   node scripts/inventory-daily-snapshot.mjs --backfill --from 2027-01-01 --to 2027-01-02 --dry-run
   node scripts/inventory-daily-snapshot.mjs --backfill --from 2027-01-01 --to 2027-01-02

   # Health numbers for those days (production.inventory_daily_page); check the dry run says it will write
   node scripts/inventory-daily-page.mjs --backfill --from 2027-01-01 --to 2027-01-02 --dry-run
   node scripts/inventory-daily-page.mjs --backfill --from 2027-01-01 --to 2027-01-02

   # confirm
   node scripts/inventory-daily-snapshot.mjs --check --from 2026-12-28
   node scripts/inventory-daily-page.mjs --check --from 2026-12-28
   ```

   The next hourly run rewrites `api/data/inv-history-trend.json`. Skip 2 Jan if its partition was written by a build that ran this PR's rule (its stock is already the last good one).
3. **Sales side:** `production.inventory_sales_window` / `aggregated_uniware_sales_report` come from the same Unicommerce feed (scheduled query outside this repo). Once Daton backfills Sale_Orders, the next run picks up 1–2 Jan sales; DOI and "latest sales" catch up by themselves.
