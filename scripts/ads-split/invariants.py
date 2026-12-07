"""Spend invariants on a parity.mjs response pair (.parity-old/resp_<start>_<end>.json).
Usage: python -I scripts/ads-split/invariants.py .parity-old/resp_2026-11-01_2026-11-30.json"""
import json, sys, collections
sys.stdout.reconfigure(encoding='utf-8')
d = json.load(open(sys.argv[1], encoding='utf-8')); O, N = d['O'], d['N']
ok = True


def chk(label, a, b, tol=1.0):
    global ok
    keys = sorted(set(a) | set(b), key=str)
    bad = [(k, a.get(k, 0), b.get(k, 0)) for k in keys if abs(a.get(k, 0) - b.get(k, 0)) > tol]
    print(f"{'OK  ' if not bad else 'FAIL'} {label}: {len(keys)} keys, total old {sum(a.values()):,.0f} new {sum(b.values()):,.0f}")
    for k, x, y in bad[:8]: print(f'       {k}: {x:,.0f} -> {y:,.0f}')
    ok = ok and not bad


def grp(rows, kf, f='spend'):
    m = collections.Counter()
    for x in rows or []: m[kf(x)] += float(x.get(f) or 0)
    return m


# 1. untouched sections must be byte-identical
same = [k for k in O if json.dumps(O[k], sort_keys=True) == json.dumps(N.get(k), sort_keys=True)]
diff = [k for k in O if k not in same]
print(f'top-level sections identical: {len(same)}/{len(O)}; differing: {diff}')
ads_diff = [k for k in O['ads'] if json.dumps(O['ads'][k], sort_keys=True) != json.dumps(N['ads'].get(k), sort_keys=True)]
print(f'ads sub-sections differing: {ads_diff}')
ok = ok and set(diff) <= {'ads', 'pnlAdSpendMap'} and set(ads_diff) <= {'adsDailyByCategory', 'byCategory', 'bySku', 'categoryBreakdown', 'allSpendDetail', 'spendDetailByPlatform'}

# 2. spend conserved inside every changed section
A = 'adsDailyByCategory'
# origin/main's adsDailyByCategory rounded every row to whole rupees, so its date x platform totals
# were themselves a few rupees off; exact totals are checked in SQL (sql-check.mjs, attrib-check.mjs)
# and against the fact table below via adsDaily.
for f in ('spend', 'impressions', 'clicks', 'orders'):
    chk(f'{A} {f} by date x platform (old side rounded per row: tol 15)', grp(O['ads'][A], lambda x: (x['date'], x['platform']), f), grp(N['ads'][A], lambda x: (x['date'], x['platform']), f), tol=15)
# new daily rows vs the untouched per-day totals (adsDaily = straight from the fact table)
fact_daily = grp(N['ads'].get('daily') or [], lambda x: (x['date'], x['platform']))
if fact_daily:
    chk(f'{A} spend by date x platform vs ads daily totals (tol 1)', fact_daily, grp(N['ads'][A], lambda x: (x['date'], x['platform'])), tol=1)
chk('byCategory spend by platform', grp(O['ads']['byCategory'], lambda x: x['platform']), grp(N['ads']['byCategory'], lambda x: x['platform']))
# The detail tables must hold every rupee of the ads report (ads.daily is straight from the fact
# table, rounded to the rupee per day x platform -> tol = days x platforms). origin/main dropped
# "all products" spend on a channel with no sales yet in the range (Flipkart/Myntra lag), so old !=
# new is allowed there.
days = max(1, len({x['date'] for x in N['ads'].get('daily') or []}))
fact_plat = grp(N['ads'].get('daily') or [], lambda x: x['platform'])
D2C = {'D2C': ('Meta', 'Google')}
fact_of = lambda plat: sum(fact_plat.get(p, 0) for p in D2C.get(plat, (plat,)))
for part in ('categoryRows', 'subCategoryRows'):
    chk(f'allSpendDetail.{part} total vs ads report', {'t': sum(v for k, v in fact_plat.items() if k != 'CRED')}, {'t': sum(float(x['spend'] or 0) for x in N['ads']['allSpendDetail'][part])}, tol=days * max(1, len(fact_plat)))
for plat, v in N['ads']['spendDetailByPlatform'].items():
    for part, rows in v.items():
        if isinstance(rows, list) and rows and 'spend' in rows[0]:
            chk(f'spendDetailByPlatform.{plat}.{part} total vs ads report', {'t': fact_of(plat)}, {'t': sum(float(x['spend'] or 0) for x in rows)}, tol=days * len(D2C.get(plat, (plat,))))
chk('pnlAdSpendMap total (Meta+Google)', {'t': sum(O['pnlAdSpendMap'].values())}, {'t': sum(N['pnlAdSpendMap'].values())})

# 3. what moved
po, pn = O['pnlAdSpendMap'], N['pnlAdSpendMap']
mv = sorted(((k, po.get(k, 0), pn.get(k, 0)) for k in set(po) | set(pn)), key=lambda t: -abs(t[2] - t[1]))
print('\nP&L D2C ad spend by sub-category - biggest moves (old -> new):')
for k, a, b in mv[:25]: print(f'  {k[:55]:55} {a:>12,.0f} -> {b:>12,.0f}  ({b - a:+,.0f})')
oth = lambda rows: sum(float(x['spend'] or 0) for x in rows if (x.get('category') or 'Others') == 'Others')
print(f"\nadsDailyByCategory 'Others' spend: {oth(O['ads'][A]):,.0f} -> {oth(N['ads'][A]):,.0f}")
cm = lambda rows: sum(float(x['spend'] or 0) for x in rows if ',' in (x.get('subCategory') or '') or ',' in (x.get('category') or ''))
for sec, kf in (('byCategory', lambda x: x.get('category') or ''), ('bySku', lambda x: (x.get('sku') or '') + (x.get('category') or ''))):
    left = sum(float(x['spend'] or 0) for x in N['ads'][sec] if ',' in kf(x))
    print(f"comma-list labels left in {sec}: {sum(float(x['spend'] or 0) for x in O['ads'][sec] if ',' in kf(x)):,.0f} -> {left:,.0f}"); ok = ok and left == 0
print(f"comma-list labels left in adsDailyByCategory: {cm(O['ads'][A]):,.0f} -> {cm(N['ads'][A]):,.0f}")
print('\nRESULT:', 'ALL INVARIANTS HOLD' if ok else 'FAILURES ABOVE')
