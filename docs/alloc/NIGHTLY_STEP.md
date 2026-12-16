# Courier allocation: nightly step (snippet only, not in any workflow)

Status: **written, not wired.** It goes live with the revamp release (S8). No `.github/workflows` file was added or edited.

## Where it runs
Inside `precompute-inventory.yml`, in the **21:00 UTC run** (02:30 IST, outside the 09:00–10:25 IST `zone_by_frido` error window), after
`scripts/generate-logistics-cost-cache.mjs` has rebuilt `public/logistics-cost-data.json` (the ledger cube this job reads).
Rule proposals publish on **Mondays only**: other nights refresh scorecards and alerts but keep the published proposals.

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
          python scripts/alloc/run_alloc.py --cache .alloc_cache --ledger public/logistics-cost-data.json \
                 --out public/alloc --publish-date "$PUB" --work .alloc_work
          # the commit step that already commits public/*.json must also add public/alloc/
```

`--max_rows` must cover about 2.8M rows (13 months); for larger extracts write to a temp table and `bq extract` to GCS instead.
`load.py` reads every `base_20*.csv` in the cache folder and writes `base.pkl` there on first read.

## Must change before this goes live (kept as-is now so the numbers equal discovery)
The ported analysis still has the 16 Dec fixture dates written in, as discovery did:
- `prep.py`: `WIN_START` 2025-12-01, `WIN_END` 2026-11-30, `H1_END` 2026-05-31 (12 full months and the two halves);
- the "today" months `['2026-09','2026-10','2026-11']` in `analysis_ABC.py`, `analysis_F.py`, `rules_*`, `p4*`, `build_json.py`;
- `active_since` 2026-11-16 in `api/data/alloc/alloc_config.json` and the same date in `p4b_tighten.py`;
- `2026-10` / `2026-11` tier months in `analysis_E.py` / `finalize.py`.

They need one shared "as of" date (last full month) passed from `run_alloc.py`. That is a logic-touching change, so it was left for
after the parity sign-off (question in `docs/responsive/ALLOC_REPORT.md`).

## Runtime and memory
Local run (16 Dec, Windows laptop): enrich 27 s, A–C 98 s, D 13 s, E 11 s, F 136 s, pass-4 rules + extras 84 s, 4b 34 s, JSON ~60 s: about 8 minutes.
Peak memory about 3 GB (the enriched frame); the GitHub runner has 7 GB.
