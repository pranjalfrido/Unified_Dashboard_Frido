# Ported from navigator_handoff/courier_allocation/discovery/pass4/rate_vs_ledger.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""PASS 4 / R3: contract cost vs the ledger's actual forward cost per account x billing zone x slab (latest 3 invoiced months).
Ledger = public/logistics-cost-data.json cube (main e3a80ffa, cached in C:/alloc_cache). cost = all-in ex-GST (freight + fuel + COD + add-ons).
Flags gaps over 5% (n >= 30)."""
import json, sys, numpy as np, pandas as pd
import os
from paths import OUT, WORK, LEDGER, SLIM
from rates import contract_cost, cards
from cfg import CACHE, disp
L = pd.DataFrame(json.load(open(LEDGER, encoding='utf8'))['cube'])
L['mode'] = L['mode'].replace({'FWD': 'Forward'})
L['pay'] = np.where(L.payment.str.upper().str.contains('COD'), 'COD', 'Prepaid')
MAP = {  # (ledger courier, ledger acct) -> (account_code, ElasticRun service / Shadowfax column)
    ('Bluedart', 'Dart Plus'): ('Bluedart_b2c', None), ('Bluedart', 'Surface'): ('Bluedart_b2c', None), ('Bluedart', 'Bluedart_B2C'): ('Bluedart_b2c', None),
    ('Bluedart', 'Air'): ('Bludart_Air', None), ('Bluedart', 'Air Etail'): ('Bludart__Air_Etail_COD', None),
    ('Delhivery', 'Express'): ('Delhivery NDD', None), ('Delhivery', 'EXPRESS'): ('Delhivery NDD', None),
    ('Delhivery', 'Surface'): ('DELHIVERY SURFACE TIER 2', None), ('Delhivery', 'SURFACETIER2'): ('DELHIVERY SURFACE TIER 2', None),
    ('Delhivery', 'Heavy'): ('Delhivery_heavy', None), ('Delhivery', 'HEAVY'): ('Delhivery_heavy', None),
    ('ElasticRun', 'SDD'): ('Elasticrun_sdd&ndd', 'SDD'), ('ElasticRun', 'NDD'): ('Elasticrun_sdd&ndd', 'NDD'),
    ('ElasticRun', 'R-NDD'): ('Elasticrun_sdd&ndd', 'RNDD'), ('ElasticRun', 'Regional NDD'): ('Elasticrun_sdd&ndd', 'RNDD'),
    ('Shadowfax', 'My Frido - Prime Small'): ('test', None), ('Shadowfax', 'My Frido - Prime Small(NDD)'): ('test', None),
    ('Shadowfax', 'Prime Small'): ('test', None), ('Shadowfax', 'NDD'): ('test', None),
    ('Shadowfax', 'My Frido - Prime Large'): ('Shadofax_NDD_Large', None), ('Shadowfax', 'Prime Large'): ('Shadofax_NDD_Large', None),
    ('Swift', 'Surface'): ('GoSwift Forward', None), ('Swift', 'SURFACE'): ('GoSwift Forward', None), ('Swift', 'NDD'): ('Swift_NDD', None),
    ('SkyAir', 'SDD'): ('SKYE Air', None), ('SkyAir', 'NDD'): ('SKYE Air', None),
    ('Urbanbolt', 'NDD'): ('Urbanbolt', None), ('Urbanbolt', 'Intracity NDD'): ('Urbanbolt', None),
}
F = L[L['mode'] == 'Forward'].copy()
F['key'] = list(zip(F.courier_name, F.acct))
F = F[F.key.isin(MAP)]
F['account_code'] = F.key.map(lambda k: MAP[k][0]); F['svc'] = F.key.map(lambda k: MAP[k][1])
# latest 3 invoiced months per account_code
last3 = F.groupby('account_code').month.apply(lambda s: sorted(s.unique())[-3:])
F = F[[m in last3[a] for a, m in zip(F.account_code, F.month)]]
# monthly volumes for tiers (ClickPost forward)
d = pd.read_pickle(SLIM)
f = d[d.fwd]
mv = {}
mv['Delhivery NDD'] = f[f.account_code == 'Delhivery NDD'].groupby('month').size()
mv['test'] = f[f.courier_partner.str.lower().str.contains('shadowfax', na=False)].groupby('month').size()
mv['SKYE Air'] = f[f.account_code == 'SKYE Air'].groupby('month').size()
g = F.groupby(['account_code', 'svc', 'courier_name', 'acct', 'pay', 'zone', 'slab', 'month'], dropna=False).agg(
    n=('n', 'sum'), cost=('cost', 'sum'), value=('value', 'sum'), freight=('inv_freight', 'sum'), surcharge=('surcharge', 'sum'),
    rc_allin=('rc_entitled_allin', 'sum'), rc_priced=('rc_priced', 'sum')).reset_index()
rows = []
for r in g.itertuples():
    vol = mv.get(r.account_code, pd.Series(dtype=float)).get(r.month, None)
    kw = dict(monthly_volume=vol, service=r.svc if isinstance(r.svc, str) else None)
    c = contract_cost(r.account_code, r.pay, r.zone, r.slab * 1000, r.value / r.n if r.n else 0, **kw)
    c_notier = contract_cost(r.account_code, r.pay, r.zone, r.slab * 1000, r.value / r.n if r.n else 0, apply_tier=False, **kw)
    alt = None
    if r.account_code == 'test' and r.zone in ('B', 'C') and r.slab <= 2:
        alt = contract_cost('test', r.pay, r.zone, r.slab * 1000, r.value / r.n, monthly_volume=vol, light_column={'B': 'B_NDD', 'C': 'C_NDD_air'}[r.zone])
    rows.append({**r._asdict(), 'tier_pct': c['tier_pct'], 'contract_all_in_x_n': (c['forward'] or np.nan) * r.n,
                 'contract_no_tier_x_n': (c_notier['forward'] or np.nan) * r.n, 'contract_base_x_n': (c['freight_base'] or np.nan) * r.n,
                 'contract_alt_x_n': (alt['forward'] * r.n) if alt and alt['ok'] else np.nan, 'why': c['why']})
R = pd.DataFrame(rows)
k = ['account_code', 'svc', 'courier_name', 'acct', 'pay', 'zone', 'slab']
A = R.groupby(k, dropna=False).agg(months=('month', lambda s: ','.join(sorted(s.unique()))), n=('n', 'sum'), cost=('cost', 'sum'),
        freight=('freight', 'sum'), rc_allin=('rc_allin', 'sum'), rc_priced=('rc_priced', 'sum'), value=('value', 'sum'),
        c=('contract_all_in_x_n', 'sum'), c0=('contract_no_tier_x_n', 'sum'), cb=('contract_base_x_n', 'sum'), ca=('contract_alt_x_n', 'sum'),
        tier_pct=('tier_pct', 'max'), why=('why', 'first')).reset_index()
A['ledger_avg_all_in'] = A.cost / A.n
A['contract_all_in'] = np.where(A.c > 0, A.c / A.n, np.nan)
A['contract_all_in_no_tier'] = np.where(A.c0 > 0, A.c0 / A.n, np.nan)
A['gap_pct (ledger vs contract)'] = A.ledger_avg_all_in / A.contract_all_in - 1
A['ledger_avg_freight'] = np.where(A.freight > 0, A.freight / A.n, np.nan)
A['contract_freight_base'] = np.where(A.cb > 0, A.cb / A.n, np.nan)
A['freight_gap_pct'] = A.ledger_avg_freight / A.contract_freight_base - 1
A['contract_alt_column'] = np.where(A.ca > 0, A.ca / A.n, np.nan)
A['repo_rate_card_all_in'] = np.where(A.rc_priced > 0, A.rc_allin / A.rc_priced, np.nan)
A['avg_invoice'] = A.value / A.n
A['display'] = A.account_code.map(disp)
def cause(r):
    if pd.isna(r['contract_all_in']): return f"not priced on card ({r['why']})"
    g, fg = r['gap_pct (ledger vs contract)'], r['freight_gap_pct']
    if abs(g) <= 0.05: return 'ok (within 5%)'
    if r['tier_pct'] and abs(r['ledger_avg_all_in'] / r['contract_all_in_no_tier'] - 1) <= 0.05: return 'matches the card BEFORE the volume discount (discount not in the invoice line)'
    if not pd.isna(fg) and abs(fg) <= 0.05: return 'freight matches; surcharge / COD / add-on differs'
    if not pd.isna(r['contract_alt_column']) and abs(r['ledger_avg_all_in'] / r['contract_alt_column'] - 1) <= 0.05: return 'matches the NDD column (not Regular)'
    return 'ledger above card: wrong zone/slab mapping, expired rate, surcharge or billing error' if g > 0 else 'ledger below card: discount / newer rate / slab mapping'
A['likely_cause'] = A.apply(cause, axis=1)
A['flag_over_5pct'] = (A.n >= 30) & (A['gap_pct (ledger vs contract)'].abs() > 0.05)
cols = ['display', 'account_code', 'courier_name', 'acct', 'svc', 'pay', 'zone', 'slab', 'months', 'n', 'avg_invoice', 'ledger_avg_all_in', 'contract_all_in',
        'gap_pct (ledger vs contract)', 'tier_pct', 'contract_all_in_no_tier', 'ledger_avg_freight', 'contract_freight_base', 'freight_gap_pct',
        'contract_alt_column', 'repo_rate_card_all_in', 'flag_over_5pct', 'likely_cause']
A = A.sort_values(['account_code', 'acct', 'pay', 'zone', 'slab'])[cols]
A.to_csv(os.path.join(WORK, 'rate_vs_ledger.csv'), index=False)
# account-level summary (volume weighted, n >= 30 cells)
B = A[A.n >= 30].copy()
B['w_l'] = B.ledger_avg_all_in * B.n; B['w_c'] = B.contract_all_in * B.n; B['w_f'] = B.ledger_avg_freight * B.n; B['w_cb'] = B.contract_freight_base * B.n
S = B[B.contract_all_in.notna()].groupby(['display', 'account_code', 'acct']).agg(cells=('n', 'size'), n=('n', 'sum'), l=('w_l', 'sum'), c=('w_c', 'sum'),
        f=('w_f', 'sum'), cb=('w_cb', 'sum'), flagged=('flag_over_5pct', 'sum'),
        flagged_n=('n', lambda s: s[B.loc[s.index, 'flag_over_5pct']].sum())).reset_index()
S['ledger_avg'] = S.l / S.n; S['contract_avg'] = S.c / S.n; S['gap_pct'] = S.l / S.c - 1
S['freight_gap_pct'] = np.where(S.cb > 0, S.f / S.cb - 1, np.nan); S['share_of_volume_flagged'] = S.flagged_n / S.n
S = S.drop(columns=['l', 'c', 'f', 'cb'])
S.to_csv(OUT + 'R3_rate_vs_ledger_by_account.csv', index=False)
pd.set_option('display.width', 250)
print(S.round(3).to_string())
print('cells', len(A), 'n>=30', (A.n >= 30).sum(), 'flagged', A.flag_over_5pct.sum())
print(A[A.n >= 30].groupby('likely_cause').n.agg(['size', 'sum']))
