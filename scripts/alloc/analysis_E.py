# Ported from navigator_handoff/courier_allocation/discovery/analysis_E.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""E. Cost from the invoice-ledger AGGREGATES committed in public/logistics-cost-data.json (main e3a80ffa), no credentials.
Landed cost per delivered parcel = (forward + RTO% x return leg + lost% x invoice value) / delivered%
 - forward/return legs: ex-GST ledger cost (cache is built by scripts/generate-logistics-cost-cache.mjs)
 - return leg: Bluedart/Urbanbolt bill the return leg alone; the others bundle forward+return in the RTO row, so the
   matching forward cost is subtracted (method of scripts/master-rate-card.mjs)
 - latest 3 invoiced months per (courier, account types)
 - zone = the courier's billing zone in the ledger (not zone_by_frido); band from the courier's charged slab.
"""
import json, numpy as np, pandas as pd, os
from prep import in_window
from cfg import CACHE, disp, cls
from paths import OUT, LEDGER, CFG_DIR
from asof import PREV_M, LAST_M
L = pd.DataFrame(json.load(open(LEDGER, encoding='utf8'))['cube'])
L['mode'] = L['mode'].replace({'FWD': 'Forward'})
L['pay'] = np.where(L.payment.str.upper().str.contains('COD'), 'COD', 'Prepaid')
def band(s):
    s = float(s)
    return '0-0.5kg' if s <= .5 else '0.5-1kg' if s <= 1 else '1-2kg' if s <= 2 else '2-5kg' if s <= 5 else '5-10kg' if s <= 10 else '10kg+'
L['band'] = L.slab.map(band)
MAP = {
    'Bluedart_b2c': ('Bluedart', ['Bluedart_B2C', 'Surface', 'Dart Plus']),
    'Bludart_Air': ('Bluedart', ['Air', 'Air Etail']), 'Bludart__Air_Etail_COD': ('Bluedart', ['Air', 'Air Etail']),
    'Delhivery NDD': ('Delhivery', ['Express', 'EXPRESS']), 'DELHIVERY SURFACE TIER 2': ('Delhivery', ['Surface', 'SURFACETIER2']),
    'Delhivery_heavy': ('Delhivery', ['Heavy', 'HEAVY']),
    'Elasticrun_sdd&ndd': ('ElasticRun', ['SDD', 'NDD', 'R-NDD', 'Regional NDD']),
    'test': ('Shadowfax', ['NDD', 'My Frido - Prime Small(NDD)', 'Prime Small', 'My Frido - Prime Small']),
    'Shadofax_NDD_Large': ('Shadowfax', ['Prime Large', 'My Frido - Prime Large']),
    'GoSwift Forward': ('Swift', ['Surface', 'SURFACE']), 'Swift_NDD': ('Swift', ['NDD']),
    'SKYE Air': ('SkyAir', ['SDD', 'NDD']), 'Urbanbolt': ('Urbanbolt', ['NDD', 'Intracity NDD']),
    'Ekart - b2c': ('Ekart', ['Non Large']), 'Ekart_SPS': ('Ekart', ['Large']),
}
BUNDLED = {'Delhivery', 'ElasticRun', 'Shadowfax', 'SkyAir', 'Swift'}
from paths import ENRICHED
d = pd.read_pickle(ENRICHED)
F = in_window(d[d.fwd & d.scope_b2c & d.zone.notna() & d.band.notna()])
from prep import agg_fwd
perf = agg_fwd(F, ['account_code', 'pay', 'zone', 'band'])
inv = F.groupby(['account_code', 'pay', 'zone', 'band']).invoice_value.mean().rename('avg_invoice').reset_index()
perf = perf.merge(inv, on=['account_code', 'pay', 'zone', 'band'])
rows = []
for acct, (cour, types) in MAP.items():
    x = L[(L.courier_name == cour) & L.acct.isin(types)]
    if x.empty: continue
    months = sorted(x[x['mode'] == 'Forward'].month.unique())[-3:]
    x = x[x.month.isin(months)]
    fw = x[x['mode'] == 'Forward'].groupby(['pay', 'zone', 'band']).agg(fwd_n=('n', 'sum'), fwd_cost=('cost', 'sum')).reset_index()
    rt = x[x['mode'] == 'RTO'].groupby(['pay', 'zone', 'band']).agg(rto_n=('n', 'sum'), rto_cost=('cost', 'sum')).reset_index()
    m = fw.merge(rt, on=['pay', 'zone', 'band'], how='left')
    m['fwd_avg'] = m.fwd_cost / m.fwd_n
    m['rto_row_avg'] = m.rto_cost / m.rto_n
    m['rto_leg'] = np.where(cour in BUNDLED, (m.rto_row_avg - m.fwd_avg).clip(lower=0), m.rto_row_avg)
    m['rto_leg'] = m.rto_leg.fillna(m.fwd_avg)          # no RTO rows priced -> assume return leg = forward (repo default)
    m['account_code'] = acct; m['ledger_months'] = ','.join(months); m['ledger_types'] = '/'.join(types)
    rows.append(m)
C = pd.concat(rows, ignore_index=True)
E = C.merge(perf, on=['account_code', 'pay', 'zone', 'band'], how='inner')
E = E[(E.fwd_n >= 30) & (E.resolved >= 30)]
E['landed_cost_per_delivered'] = (E.fwd_avg + E.rto_pct.fillna(0) * E.rto_leg + E.lost_pct.fillna(0) * E.avg_invoice) / E.delivered_pct
E['repo_formula_landed'] = E.fwd_avg * (1 + E.rto_pct) / E.delivered_pct    # current engine: return leg = forward, no product loss
E['display'] = E.account_code.map(disp); E['service_class'] = E.account_code.map(cls)
E = E[['display', 'account_code', 'service_class', 'ledger_types', 'ledger_months', 'pay', 'zone', 'band', 'fwd_n', 'fwd_avg', 'rto_n', 'rto_leg', 'resolved',
       'rto_pct', 'delivered_pct', 'lost_pct', 'avg_invoice', 'landed_cost_per_delivered', 'repo_formula_landed']]
E.to_csv(OUT + 'E_landed_cost.csv', index=False)

# like-for-like: within pay x zone x band, cheapest vs volume-weighted
ll = E.copy()
ll['rank_in_cell'] = ll.groupby(['pay', 'zone', 'band']).landed_cost_per_delivered.rank()
ll.sort_values(['pay', 'zone', 'band', 'rank_in_cell']).to_csv(OUT + 'E_like_for_like.csv', index=False)

# volume tiers (courier_contracts.json) vs current monthly volume (ClickPost, Oct/Nov)
cont = json.load(open(os.path.join(CFG_DIR, 'courier_contracts.json'), encoding='utf8'))['couriers']
def courier_of(cp):
    c = cp.lower()
    for k, v in [('bluedart', 'Bluedart'), ('delhivery', 'Delhivery'), ('elastic', 'ElasticRun'), ('shadowfax', 'Shadowfax'),
                 ('swift', 'Swift'), ('ekart', 'Ekart'), ('safexpress', 'Safexpress'), ('sky', 'SkyAir'), ('urban', 'Urbanbolt'), ('shiprocket', 'Shiprocket')]:
        if k in c: return v
    return cp
dm = d[d.fwd & d.month.isin([PREV_M, LAST_M])].assign(courier=lambda x: x.courier_partner.map(courier_of))
vol = dm.groupby(['courier', 'month']).size().unstack('month').fillna(0)
ndd = dm[dm.account_code == 'Delhivery NDD'].groupby('month').size()
tiers = []
for c, t in cont.items():
    vt = t.get('volumeTiers') or t.get('fuelSurchargeTiers')
    if not vt: continue
    v_oct = vol.loc[c, PREV_M] if c in vol.index else 0; v_nov = vol.loc[c, LAST_M] if c in vol.index else 0
    if c == 'Delhivery': v_oct, v_nov = ndd.get(PREV_M, 0), ndd.get(LAST_M, 0)
    tiers.append({'courier': c, 'tier_basis': vt.get('account', '') + ' ' + vt['basis'], 'tiers': json.dumps(vt.get('discountPct') or vt.get('basePriceInr') or vt.get('from')),
                  'shipments_Oct26': int(v_oct), 'shipments_Nov26': int(v_nov), 'note': vt.get('note', '')})
T = pd.DataFrame(tiers); T.to_csv(OUT + 'E_volume_tiers_now.csv', index=False)
# (report workbook removed in the app port; CSVs above are the outputs)
pd.set_option('display.width', 250)
print(E.groupby(['display', 'pay']).apply(lambda g: pd.Series({'fwd_avg': np.average(g.fwd_avg, weights=g.resolved),
      'landed': np.average(g.landed_cost_per_delivered, weights=g.resolved), 'repo': np.average(g.repo_formula_landed, weights=g.resolved),
      'cells': len(g), 'months': g.ledger_months.iat[0]})).round(1).to_string())
print(T.to_string())
