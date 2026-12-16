# Courier allocation: nightly step (snippet only, not in any workflow)

Status: **written, not wired.** It goes live with the revamp release (S8). No `.github/workflows` file was added or edited.

## Where it runs
Inside `precompute-inventory.yml`, in the **21:00 UTC run** (02:30 IST, outside the 09:00–10:25 IST `zone_by_frido` error window), after
`scripts/generate-logistics-cost-cache.mjs` has rebuilt `public/logistics-cost-data.json` (the ledger cube this job reads).
Rule proposals publish on **Mondays only**: other nights refresh scorecards and alerts but keep the published proposals.
**Pincode lookup shards (`public/alloc/pin/*.json`) refresh monthly**, with the standards: only the run on the first Monday of the month
passes `--pins`; every other run keeps last month's shard files untouched (and `meta.json` keeps their `pins_as_of`).

Supabase: **none**. BigQuery: **one** extract of about 1.4 GB (the ClickPost table is unpartitioned, so a 13-month filter scans the same bytes as one month).

## Snippet (add as steps to the existing job; the job already has the GCP auth step used by the other BigQuery reads)

```yaml
      - name: Courier allocation - set up Python
        if: ${{ github.event.schedule == '0 21 * * *' || inputs.refresh_alloc }}
        uses: actions/setup-python@v5
        with:
          python-version: '3.13'

      - name: Courier allocation - install
        if: ${{ github.event.schedule == '0 21 * * *' || inputs.refresh_alloc }}
        run: pip install -r scripts/alloc/requirements.txt

      - name: Courier allocation - BigQuery extract (one query, ~1.4 GB)
        if: ${{ github.event.schedule == '0 21 * * *' || inputs.refresh_alloc }}
        run: |
          mkdir -p .alloc_cache
          # base_template.sql filters one month (WHERE SUBSTR(c.created_at,1,7) = '__MONTH__'); the nightly job reads a rolling 13 months instead.
          FROM=$(date -u -d "$(date -u +%Y-%m-01) -13 months" +%Y-%m)
          sed "s/WHERE SUBSTR(c.created_at, 1, 7) = '__MONTH__'/WHERE SUBSTR(c.created_at, 1, 7) >= '${FROM}'/" scripts/alloc/sql/base_template.sql > /tmp/alloc_base.sql
          bq query --use_legacy_sql=false --dry_run "$(cat /tmp/alloc_base.sql)"                     # logs the bytes
          bq query --use_legacy_sql=false --maximum_bytes_billed=20000000000 --max_rows=5000000 --format=csv \
             "$(cat /tmp/alloc_base.sql)" > .alloc_cache/base_${FROM}_rolling.csv
          # state -> nearest warehouse (37 rows, ~1 KB) only when the lookup changes: api/data/alloc/state_nearest_wh.csv is committed.

      - name: Courier allocation - build page JSON
        if: ${{ github.event.schedule == '0 21 * * *' || inputs.refresh_alloc }}
        run: |
          # Monday = publish day for proposals; other days pass the last Monday so the published set does not move.
          PUB=$(date -u -d "last monday" +%F); [ "$(date -u +%u)" = "1" ] && PUB=$(date -u +%F)
          # one as-of date for every window and card = the extract date (IST); all windows derive from it (scripts/alloc/asof.py)
          ASOF=$(TZ=Asia/Kolkata date +%F)
          # pincode lookup shards: monthly, on the first Monday of the month (day 1-7 and a Monday)
          PINS=""; [ "$(date -u +%u)" = "1" ] && [ "$(date -u +%d)" -le 7 ] && PINS="--pins"
          python scripts/alloc/run_alloc.py --cache .alloc_cache --ledger public/logistics-cost-data.json \
                 --out public/alloc --publish-date "$PUB" --as-of "$ASOF" --work .alloc_work $PINS
          # the commit step that already commits public/*.json must also add public/alloc/
```

`--max_rows` must cover about 2.8M rows (13 months); for larger extracts write to a temp table and `bq extract` to GCS instead.
`load.py` reads every `base_20*.csv` in the cache folder and writes `base.pkl` there on first read.

## Dates: one as-of date (done in round 2, 16 Dec 2026)
`run_alloc.py --as-of YYYY-MM-DD` sets `ALLOC_AS_OF`; `scripts/alloc/asof.py` derives every window from it, and `meta.json` carries
`as_of` (plus `window.start/end/today/last_month/active_since`) for every card:
- 12 months = the last 12 full months before the as-of month (was the literal 2025-12-01 .. 2026-11-30 in `prep.py`); halves = first / last 6;
- recent = the last 3 full months (was `['2026-09','2026-10','2026-11']` in the analysis, rules, pass-4 and build scripts); last month (was `2026-11`);
- active = shipped in the 30 days before the as-of date (was `active_since` 2026-11-16 in `alloc_config.json`, now removed from it);
- contract days left are counted from the as-of date, and only when the contract gives an exact end date.
With `--as-of 2026-12-16` every derived value equals the old literal: the parity check is unchanged (see `scripts/alloc/PARITY.md`).
CSV column headers that name months (`shipments_SepNov`, `shipments_Nov26`, `Nov_volume`) keep their names so the parity check still lines
up; their values follow the as-of date.

## Pincode lookup shards (round 2)
One file per 3-digit prefix with only what the "Check a pincode" card shows: city, nearest warehouse, and per payment type (`C` / `P`)
parcels, return %, × normal, far share %, delivery days, top 3 couriers, problem cause and near-warehouse return %. A payment type is kept
only with >= 10 parcels in 12 months (`PIN_FLOOR` in `build_json.py`); pincodes with parcels but under the floor for both types are listed
in the file's `few` array and the card says "Too few parcels to judge". % to 1 decimal, counts whole. Size: see `docs/responsive/ALLOC_REPORT.md`.

## Account names
`api/data/alloc/account_map.json` is the only name file (display name, ClickPost courier label, contract key per account_code);
`cfg.py`, `p4_common.py` and `meta.json` read it. A new courier account is added there.

## Runtime and memory
Local run (16 Dec, Windows laptop): enrich 27 s, A–C 98 s, D 13 s, E 11 s, F 136 s, pass-4 rules + extras 84 s, 4b 34 s, JSON ~60 s: about 8 minutes.
Peak memory about 3 GB (the enriched frame); the GitHub runner has 7 GB.
