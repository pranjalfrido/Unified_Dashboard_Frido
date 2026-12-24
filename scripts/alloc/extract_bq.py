"""Courier allocation nightly extract: run the base query once and write the result as CSV.

Replaces `bq query --format=csv` (the bq CLI pages the result over REST, one small JSON page at a time, so the ~3M rows took
24-35 minutes on the runner although the query itself runs in about 6 seconds). This reads the result table through the
BigQuery Storage Read API (parallel Arrow streams) and writes the CSV with pyarrow. Same SQL, same bytes scanned.

The CSV has the same columns and values the bq CLI wrote, so scripts/alloc/load.py reads it unchanged:
 - timestamps are written without a zone ("2026-12-01 10:00:00.000000", UTC wall time; load.py strips " UTC" and parses),
 - dates as ISO yyyy-mm-dd, empty field = NULL.
Row order is not defined (the query has no ORDER BY either), exactly as before.

If the Storage API is not allowed for the account (needs bigquery.readsessions.create), the same result is read over REST
with a large page size, still without the bq CLI. If that also fails the exit code is non-zero and the workflow falls back
to the old bq CLI command.

usage: python extract_bq.py --sql FILE --out FILE [--project P] [--max-bytes-scan N] [--no-storage-api]
"""
import argparse
import sys
import time

MAX_SCAN_DEFAULT = 2_000_000_000   # the agreed ceiling: abort before running if the dry run says more than 2 GB
BILLING_CAP = 20_000_000_000       # same --maximum_bytes_billed the old step used


def _log(msg):
    print(msg, flush=True)


def csv_ready(batch):
    """Arrow record batch -> same batch with zone-aware timestamps turned into plain UTC wall-clock timestamps."""
    import pyarrow as pa
    cols, fields = [], []
    for i, f in enumerate(batch.schema):
        col = batch.column(i)
        if pa.types.is_timestamp(f.type) and f.type.tz is not None:
            col = col.cast(pa.timestamp('us'))         # keeps the UTC wall time, drops the zone
            f = pa.field(f.name, col.type)
        cols.append(col)
        fields.append(f)
    return pa.RecordBatch.from_arrays(cols, schema=pa.schema(fields))


def write_csv(batches, out_path):
    """Stream arrow batches into one CSV. Returns (rows, bytes_written)."""
    import os
    import pyarrow.csv as pacsv
    writer, rows = None, 0
    try:
        for b in batches:
            b = csv_ready(b)
            if writer is None:
                writer = pacsv.CSVWriter(out_path, b.schema, write_options=pacsv.WriteOptions(quoting_style='needed'))
            writer.write_batch(b)
            rows += b.num_rows
    finally:
        if writer is not None:
            writer.close()
    return rows, (os.path.getsize(out_path) if rows else 0)


def extract(client, sql, out_path, max_scan=MAX_SCAN_DEFAULT, use_storage_api=True):
    from google.cloud import bigquery
    dry = client.query(sql, job_config=bigquery.QueryJobConfig(dry_run=True, use_query_cache=False))
    _log(f'dry run: {dry.total_bytes_processed} bytes ({dry.total_bytes_processed / 1e9:.2f} GB)')
    if dry.total_bytes_processed > max_scan:
        raise SystemExit(f'dry run says {dry.total_bytes_processed} bytes > limit {max_scan}: not running the query')

    t0 = time.time()
    job = client.query(sql, job_config=bigquery.QueryJobConfig(maximum_bytes_billed=BILLING_CAP))
    it = job.result()
    t_query = time.time() - t0
    _log(f'query done in {t_query:.1f} s, {it.total_rows} rows, billed {job.total_bytes_billed} bytes')

    t1 = time.time()
    batches, how = None, ''
    if use_storage_api:
        try:
            from google.cloud import bigquery_storage
            bqs = bigquery_storage.BigQueryReadClient(credentials=client._credentials)
            batches = it.to_arrow_iterable(bqstorage_client=bqs)
            how = 'storage read api'
            rows, size = write_csv(batches, out_path)
        except Exception as e:  # noqa: BLE001 - any storage-API problem (permission, quota, library) -> REST
            _log(f'WARNING storage read api failed ({type(e).__name__}: {e}); reading over REST')
            batches = None
    if batches is None:
        how = 'rest (page_size 50000)'
        rows, size = write_csv(client.list_rows(job.destination, page_size=50000).to_arrow_iterable(), out_path)
    t_dl = time.time() - t1
    if rows != it.total_rows:
        raise SystemExit(f'row count mismatch: wrote {rows}, query returned {it.total_rows}')
    _log(f'download+write via {how}: {t_dl:.1f} s, {rows} rows, {size / 1e6:.0f} MB csv')
    return {'query_s': round(t_query, 1), 'download_s': round(t_dl, 1), 'rows': rows, 'mb': round(size / 1e6)}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--sql', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--project', default='frido-429506')
    ap.add_argument('--max-bytes-scan', type=int, default=MAX_SCAN_DEFAULT)
    ap.add_argument('--no-storage-api', action='store_true')
    a = ap.parse_args(argv)
    from google.cloud import bigquery
    client = bigquery.Client(project=a.project)       # GOOGLE_APPLICATION_CREDENTIALS (the job's sa_key.json)
    extract(client, open(a.sql, encoding='utf8').read(), a.out, a.max_bytes_scan, not a.no_storage_api)


if __name__ == '__main__':
    sys.exit(main())
