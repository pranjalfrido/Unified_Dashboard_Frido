"""Parity gate: compare the app job's work folder with the discovery outputs (same cache date).

  python scripts/alloc/parity.py --work .alloc_work --disc <navigator_handoff/courier_allocation/discovery> --json public/alloc

Every CSV the job writes is compared cell by cell with the discovery file of the same name (numbers: rounding-only
tolerance, |a-b| <= 1e-6 * max(1, |b|)); then the page JSON is checked against the CSVs it was built from.
Writes a markdown table to stdout (pasted into scripts/alloc/PARITY.md)."""
import argparse, glob, json, os, sys
import numpy as np, pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument('--work', required=True); ap.add_argument('--disc', required=True); ap.add_argument('--json', required=True)
a = ap.parse_args()


def cmp_csv(p1, p2):
    x = pd.read_csv(p1, low_memory=False, dtype=str, keep_default_na=False)
    y = pd.read_csv(p2, low_memory=False, dtype=str, keep_default_na=False)
    if list(x.columns) != list(y.columns): return f'columns differ ({len(x.columns)} vs {len(y.columns)})', 0
    if len(x) != len(y): return f'rows differ ({len(x)} vs {len(y)})', 0
    bad = 0; first = None
    for c in x.columns:
        xs, ys = x[c].values, y[c].values
        neq = xs != ys
        if not neq.any(): continue
        xn = pd.to_numeric(pd.Series(xs[neq]), errors='coerce').values; yn = pd.to_numeric(pd.Series(ys[neq]), errors='coerce').values
        ok = ~np.isnan(xn) & ~np.isnan(yn) & (np.abs(xn - yn) <= 1e-6 * np.maximum(1, np.abs(yn)))
        nb = int((~ok).sum())
        if nb:
            bad += nb
            if first is None:
                i = np.where(neq)[0][np.where(~ok)[0][0]]
                first = f'{c} row {i}: {xs[i][:60]!r} vs {ys[i][:60]!r}'
    return ('identical' if bad == 0 else f'{bad} cells differ; first: {first}'), len(x)


rows = []
work_csvs = sorted(glob.glob(os.path.join(a.work, '*.csv')) + glob.glob(os.path.join(a.work, 'out_analysis', '*.csv')) + glob.glob(os.path.join(a.work, 'pilot_pack', '*.csv')))
for p in work_csvs:
    rel = os.path.relpath(p, a.work).replace('\\', '/')
    q = os.path.join(a.disc, rel)
    if not os.path.exists(q): rows.append((rel, '—', 'not in discovery')); continue
    res, n = cmp_csv(p, q); rows.append((rel, n, res))
# discovery root copies of out_analysis files (account_health_forward.csv etc.)
for root, src in [('account_health_forward.csv', 'out_analysis/A_account_health.csv'), ('far_warehouse_sets.csv', 'out_analysis/F_far_warehouse_sets.csv'),
                  ('pincode_sets_recommended.csv', 'out_analysis/F_pincode_sets_recommended.csv'), ('rate_vs_ledger_by_account (R3)', 'out_analysis/R3_rate_vs_ledger_by_account.csv')]:
    q = os.path.join(a.disc, root) if root.endswith('.csv') else None
    if q and os.path.exists(q):
        res, n = cmp_csv(os.path.join(a.work, src), q); rows.append((f'{root} (discovery root) vs work {src}', n, res))
# pilot-pack notes (markdown)
for p in sorted(glob.glob(os.path.join(a.work, 'pilot_pack', '*.md'))):
    rel = os.path.relpath(p, a.work).replace('\\', '/'); q = os.path.join(a.disc, rel)
    same = os.path.exists(q) and open(p, encoding='utf8').read() == open(q, encoding='utf8').read()
    rows.append((rel, '—', 'identical' if same else 'differs'))

print('| file | rows | result |\n|---|---|---|')
for r in rows: print(f'| `{r[0]}` | {r[1]} | {r[2]} |')
fails = [r for r in rows if r[2] not in ('identical', 'not in discovery')]

# ---- JSON vs CSV
J = lambda n: json.load(open(os.path.join(a.json, n), encoding='utf8'))
ov, rf = J('overview.json'), J('rules_fwd.json')
T = pd.read_csv(os.path.join(a.disc, 'out_analysis', 'R4b_totals_three_ways.csv')).set_index(['scope', 'evidence'])
key = {'week1': ('week 1 pack', 'all'), 'week12': ('week 1+2', 'all'), 'a_sm': ('(a) Phase 1 main', 'strong + mixed'), 'a_all': ('(a) Phase 1 main', 'all'),
       'ac_sm': ('(a)+(c) incl. held', 'strong + mixed'), 'abc_all': ('(a)+(b)+(c) all main-size', 'all')}
print('\n| section-1 row (JSON overview.lead) | rules | moved / mo | RTO / mo | days / mo | base cost ₹ / mo | equals discovery R4b? |\n|---|---|---|---|---|---|---|')
for L in ov['lead']:
    t = T.loc[key[L['key']]]
    ok = (L['rules'] == t.rules and abs(L['moved_pm'] - t.moved) < 0.5 and abs(L['rto_pm'] - t.rto) < 0.5 and abs(L['days_pm'] - t.days) < 0.5 and abs(L['cost_pm'] - t.cost_base) < 0.5)
    if not ok: fails.append(('lead', L['key'], 'mismatch'))
    print(f"| {L['label']} | {L['rules']} | {L['moved_pm']:,.0f} | {L['rto_pm']:+,.0f} | {L['days_pm']:+,.0f} | {L['cost_pm']:+,.0f} | {'yes' if ok else 'NO'} |")
D = pd.concat([pd.read_csv(os.path.join(a.disc, 'rule_proposals.csv')), pd.read_csv(os.path.join(a.disc, 'rule_proposals_pilot.csv'))])
D = D[D.kind != 'guard (keep today)'].set_index('rule_name')
mis = 0
for r in rf['rules']:
    x = D.loc[r['id']]
    for jk, ck in [('moved_pm', 'expected_moved_per_month'), ('rto_pm', 'expected_rto_change_per_month'), ('days_pm', 'expected_customer_days_change_per_month'), ('cost_pm', 'cost_base_rs_pm'),
                   ('per_day', 'extra_per_day_avg'), ('pincode_count', 'pincode_count')]:
        v, w = r[jk], x[ck]
        if (v is None) != pd.isna(w) or (v is not None and abs(v - w) > 1e-6 * max(1, abs(w))): mis += 1
    if r['drop_pincodes'] != str(x.drop_pincodes).split(','): mis += 1
    if r['logic'] != x.logic_summary: mis += 1
gd = pd.concat([pd.read_csv(os.path.join(a.disc, 'rule_proposals.csv')), pd.read_csv(os.path.join(a.disc, 'rule_proposals_pilot.csv'))])
ng = sum(len(r['guards']) for r in rf['rules'])
print(f"\nrules_fwd.json: {len(rf['rules'])} rules + {ng} guards vs discovery {len(D)} rules + {(gd.kind == 'guard (keep today)').sum()} guards; field mismatches: {mis}")
if mis or len(rf['rules']) != len(D) or ng != (gd.kind == 'guard (keep today)').sum(): fails.append(('rules_fwd', '', 'mismatch'))
rv = J('rules_rev.json')['rules']; DR = pd.read_csv(os.path.join(a.disc, 'rule_proposals_reverse.csv'))
okr = len(rv) == len(DR) and all(r['id'] == x and r['pincode_count'] == n for r, x, n in zip(rv, DR.rule_name, DR.pincode_count))
print(f"rules_rev.json: {len(rv)} vs {len(DR)} rows, ids + pincode counts equal: {okr}")
TWD = pd.read_csv(os.path.join(a.disc, 'this_week_actions.csv'))
okt = len(rf['this_week']) == len(TWD) and [r['rule_name'] for r in rf['this_week']] == list(TWD.rule_name)
print(f"this_week (rules_fwd.json): {len(rf['this_week'])} vs {len(TWD)} rows, same rules in order: {okt}")
if not (okr and okt): fails.append(('rev/this_week', '', 'mismatch'))
print('\nRESULT:', 'PASS' if not fails else f'FAIL ({len(fails)})')
sys.exit(1 if fails else 0)
