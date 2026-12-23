"""Offline check of extract_bq.write_csv: a CSV written by the new extractor must load (scripts/alloc/load.py rules) to exactly the same
DataFrame as the CSV the old `bq query --format=csv` step wrote. No BigQuery call.

usage (needs pandas + pyarrow):  python test_extract_bq.py <csv written by bq CLI, e.g. `bq head --format=csv -n 200000 <table>`>
"""
import os
import sys
import tempfile

import pandas as pd
import pyarrow as pa

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extract_bq  # noqa: E402

STR = {'awb': str, 'ppin': str, 'pin': str, 'awb4': str, 'pickup_name': str}
TS = ['created_ts', 'pickup_ts', 'ofd1_ts', 'delivery_ts']
DT = ['rto_mark_date', 'latest_ts_date', 'edd', 'order_date']


def load_like_load_py(path):
    """Same parsing as scripts/alloc/load.py."""
    d = pd.read_csv(path, dtype=STR, low_memory=False)
    for c in TS:
        d[c] = pd.to_datetime(d[c].str.replace(' UTC', ''), errors='coerce')
    for c in DT:
        d[c] = pd.to_datetime(d[c], errors='coerce')
    return d


def as_bigquery_arrow(d):
    """Rebuild what the Storage API returns for the query's column types (STRING, FLOAT64, INT64, TIMESTAMP, DATE)."""
    cols = {}
    for c in d.columns:
        s = d[c]
        if c in TS:
            cols[c] = pa.array(s.dt.tz_localize('UTC'), type=pa.timestamp('us', tz='UTC'), from_pandas=True)
        elif c in DT:
            cols[c] = pa.array(s.dt.date, type=pa.date32(), from_pandas=True)
        elif c in ('ofd_attempts', 'ofp_attempts'):
            cols[c] = pa.array(s, type=pa.int64(), from_pandas=True)
        elif pd.api.types.is_float_dtype(s):
            cols[c] = pa.array(s, type=pa.float64(), from_pandas=True)
        else:
            cols[c] = pa.array(s, type=pa.string(), from_pandas=True)
    return pa.table(cols)


def main(old_csv):
    old = load_like_load_py(old_csv)
    tbl = as_bigquery_arrow(old)
    with tempfile.TemporaryDirectory() as td:
        new_csv = os.path.join(td, 'base_new.csv')
        # three batches, like several Storage API streams
        n = tbl.num_rows
        batches = [b for part in (tbl.slice(0, n // 3), tbl.slice(n // 3, n // 3), tbl.slice(2 * (n // 3))) for b in part.to_batches()]
        rows, size = extract_bq.write_csv(iter(batches), new_csv)
        assert rows == n, (rows, n)
        new = load_like_load_py(new_csv)
    pd.testing.assert_frame_equal(old, new, check_exact=True)
    print(f'OK: {rows} rows, {len(old.columns)} columns identical after load; csv {size / 1e6:.0f} MB')


if __name__ == '__main__':
    main(sys.argv[1])
