"""Courier allocation: one entry point for the data job (S4).

  python scripts/alloc/run_alloc.py --cache <dir> --out public/alloc --publish-date YYYY-MM-DD --as-of YYYY-MM-DD [--pins]

--as-of is the one date every window comes from (scripts/alloc/asof.py); --pins rebuilds the pincode lookup shards (monthly).

1. enrich the ClickPost base extract (prep.enrich) -> work/enriched.pkl + work/slim_p4.pkl
2. run the analysis exactly as in discovery: A-C, D, E, F, finalize, pass-4 rules, back-test, extras, rate check, pass-4b/4c
3. build the page JSON (build_json.py) into --out

Only pandas + numpy. No BigQuery / Supabase access here: the nightly step extracts the base first (docs/alloc/NIGHTLY_STEP.md).
"""
import argparse, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
STEPS = ['analysis_ABC.py', 'analysis_D.py', 'analysis_E.py', 'analysis_F.py', 'finalize.py',
         'rules_build.py', 'rules_finalize.py', 'p4_backtest.py', 'p4_extras.py', 'rate_vs_ledger.py', 'p4b_tighten.py']
# columns kept for the pass-4 scripts (same list as the discovery slim cache, 16 Dec)
SLIM_COLS = ['awb', 'courier_partner', 'account_code', 'shipment_type', 'pay', 'ppin', 'pickup_city', 'pin', 'drop_city', 'drop_state', 'weight_g', 'st',
             'created_ts', 'pickup_ts', 'delivery_ts', 'ofd_attempts', 'invoice_value', 'zone', 'channel_name', 'month', 'fwd', 'band', 'facility', 'service',
             'group', 'scope_b2c', 'delivered', 'rto', 'lost', 'resolved', 'pick_days', 'transit', 'transit_cal', 'c2d_days', 'speed', 'am', 'ofd', 'edd_known',
             'edd_miss', 'half']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', required=True, help='folder with base.pkl or base_*.csv and the ledger cube json')
    ap.add_argument('--out', default='public/alloc')
    ap.add_argument('--publish-date', required=True, help='date the rule proposals are published (Monday run)')
    ap.add_argument('--work', default=None, help='scratch folder (default <repo>/.alloc_work)')
    ap.add_argument('--ledger', default=None, help='ledger cube json (default: logistics-cost-data*.json in the cache)')
    ap.add_argument('--data-label', default='', help='free text shown with the data time, e.g. "fixture: ClickPost to 16 Dec"')
    ap.add_argument('--as-of', required=True, help='the one as-of date (date of the ClickPost extract); all windows derive from it')
    ap.add_argument('--pins', action='store_true', help='also rebuild the pincode lookup shards (monthly, with the standards)')
    ap.add_argument('--json-only', action='store_true', help='skip steps 1-2 and rebuild the JSON from an existing work folder')
    a = ap.parse_args()

    env = dict(os.environ)
    env['ALLOC_CACHE'] = os.path.abspath(a.cache)
    env['ALLOC_AS_OF'] = a.as_of
    if a.work: env['ALLOC_WORK'] = os.path.abspath(a.work)
    if a.ledger: env['ALLOC_LEDGER'] = os.path.abspath(a.ledger)
    env.setdefault('PYTHONIOENCODING', 'utf-8')
    os.environ.update(env)
    sys.path.insert(0, HERE)
    import paths  # noqa: E402  (reads the env set above)
    os.makedirs(paths.OUT, exist_ok=True)
    log = open(os.path.join(paths.WORK, 'run_log.txt'), 'a', encoding='utf8')

    def run(step, code=None):
        t = time.time()
        cmd = [sys.executable, '-c', code] if code else [sys.executable, os.path.join(HERE, step)]
        r = subprocess.run(cmd, cwd=paths.WORK, env=env, capture_output=True, text=True, encoding='utf8', errors='replace')
        log.write(f'\n===== {step} ({time.time() - t:.0f}s, exit {r.returncode})\n{r.stdout}\n{r.stderr}\n'); log.flush()
        print(f'{step:22s} {time.time() - t:6.0f}s exit {r.returncode}', flush=True)
        if r.returncode: sys.exit(f'{step} failed:\n{r.stderr[-3000:]}')

    if not a.json_only:
        run('enrich', "from prep import enrich; import paths; d = enrich(); d.to_pickle(paths.ENRICHED); "
                      f"d[{SLIM_COLS!r}].to_pickle(paths.SLIM); print(len(d))".replace('from prep', f"import sys; sys.path.insert(0, {HERE!r}); from prep"))
        for s in STEPS: run(s)
    import build_json  # noqa: E402
    build_json.build(out_dir=os.path.abspath(a.out), publish_date=a.publish_date, data_label=a.data_label, pins=a.pins)


if __name__ == '__main__':
    main()
