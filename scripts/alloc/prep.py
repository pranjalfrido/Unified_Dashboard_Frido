# Ported from navigator_handoff/courier_allocation/discovery/prep.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""Shared enrichment + metric rules for the courier-allocation discovery.
Every rule here is copied from the repo (api/courier-allocation.js, api/logistics.js, src/App.jsx)
unless marked CHANGE. Read-only: works on the local cache built from BigQuery.
"""
import numpy as np, pandas as pd
from load import load
from cfg import CLASS, GROUP as CFG_GROUP, DISPLAY, CACHE

WIN_START, WIN_END = pd.Timestamp('2025-12-01'), pd.Timestamp('2026-11-30 23:59:59')  # 12 full months
H1_END = pd.Timestamp('2026-05-31 23:59:59')  # stability halves: Dec-May vs Jun-Nov

# api/logistics.js by_facility (pickup city -> facility). CHANGE: MAVAL added to Pune is already in repo;
# GURGAON added to Delhi (repo has GURUGRAM/GURGAON). Anything else = 'Other'.
FAC = {
    'DELHI': 'Delhi', 'GURGAON': 'Delhi', 'GURUGRAM': 'Delhi', 'HARYANA': 'Delhi',
    'MUMBAI': 'Mumbai', 'BHIWANDI': 'Mumbai', 'PUNE': 'Pune', 'MAVAL': 'Pune',
    'BANGALORE': 'Bengaluru', 'BENGALURU': 'Bengaluru', 'KOLKATA': 'Kolkata', 'HOWRAH': 'Kolkata',
    'HOOGHLY': 'Kolkata', 'CHENNAI': 'Chennai', 'HYDERABAD': 'Hyderabad',
}

# 6 weight bands (COURIER_ALLOC_PLAN s3), on ClickPost declared shipment_weight (grams)
BANDS = [(0, 500, '0-0.5kg'), (500, 1000, '0.5-1kg'), (1000, 2000, '1-2kg'), (2000, 5000, '2-5kg'),
         (5000, 10000, '5-10kg'), (10000, 1e12, '10kg+')]
BAND_ORDER = [b[2] for b in BANDS]

# B2B / freight accounts: kept in the account list, left out of the B2C parcel allocation analysis.
FREIGHT = {'Safexpress Sudhavadi', 'Safeexpress_mobility', 'Safeexpress_heavy', 'Safeexpress_talawade',
           'Bluedart_b2b_MPS', 'mobility bd', 'Bluedart Heavy RVP'}
B2B_CHANNELS = {'B2B', 'SHOPIFY_B2B'}

# Service-class GUESS per ClickPost account (evidence in accounts_by_month.xlsx). Suraj confirms in the map.
SERVICE = {
    'Bluedart_b2c': 'surface', 'Bludart_Air': 'air', 'Bludart__Air_Etail_COD': 'air', 'Bluedart': 'surface',
    'Delhivery NDD': 'express', 'DELHIVERY SURFACE TIER 2': 'surface', 'Delhivery': 'heavy',
    'DELHIVERY EXPRESS TIER 2': 'express', 'Delhivery_heavy': 'heavy', 'Delhivery_HLD': 'sdd/ndd',
    'Elasticrun_sdd&ndd': 'sdd/ndd', 'Elasticrun': 'sdd/ndd',
    'test': 'express', 'Shadofax_NDD_Large': 'heavy',
    'GoSwift Forward': 'surface', 'Swift_NDD': 'express', 'Swift Mobility': 'heavy',
    'SKYE Air': 'sdd/ndd', 'Urbanbolt': 'sdd/ndd', 'Zippee': 'sdd/ndd',
    'Ekart - b2c': 'surface', 'Ekart_SPS': 'heavy', 'Ekart larg SPS': 'heavy',
    'Shiprocket-Shopify': 'aggregator', 'Wareiq': 'aggregator',
}
for a in FREIGHT: SERVICE[a] = 'b2b freight'
# Comparison group (CHANGE from name-based class): accounts are compared only inside one group.
# Names don't match behaviour (Delhivery "NDD" is national express), so the group follows measured behaviour.
GROUP = {'surface': 'national', 'express': 'national', 'air': 'national', 'aggregator': 'national',
         'sdd/ndd': 'hyperlocal', 'heavy': 'heavy', 'reverse': 'reverse', 'b2b freight': 'b2b'}

def band_of(g):
    out = np.full(len(g), None, dtype=object)
    for lo, hi, name in BANDS:
        out[(g > lo if lo else g >= 0) & (g <= hi)] = name
    return out

def enrich(d=None):
    d = load() if d is None else d
    d = d.copy()
    d['month'] = d.created_ts.dt.strftime('%Y-%m')
    d['fwd'] = d.shipment_type.eq('forward')
    d['band'] = band_of(d.weight_g.fillna(-1).values)
    d['zone'] = d.zone_by_frido.where(d.zone_by_frido.isin(list('ABCDE')))  # CHANGE: unzoned kept as None, not 'D'
    # facility: forward = pickup city; reverse = drop city (the warehouse the return goes to)
    d['facility'] = np.where(d.fwd, d.pickup_city.map(FAC), d.drop_city.map(FAC))
    d['facility'] = d.facility.fillna('Other')
    # REFINEMENT: service class by behaviour from alloc_config.json (express / surface / hyperlocal / heavy)
    d['service'] = d.account_code.map(CLASS).fillna('unknown')
    d.loc[~d.fwd & ~d.account_code.isin(FREIGHT), 'service'] = 'reverse'
    d['group'] = d.service.map(CFG_GROUP).fillna('unknown')
    d['display'] = d.account_code.map(DISPLAY).fillna(d.account_code)
    d['scope_b2c'] = ~d.account_code.isin(FREIGHT) & ~d.channel_name.isin(B2B_CHANNELS)
    # statuses (api/courier-allocation.js; Lost+Damaged split kept as in api/logistics.js)
    d['delivered'] = d.st.eq('Delivered')
    d['rto'] = d.st.eq('RTO')
    d['lost'] = d.st.isin(['Lost', 'Damaged'])
    d['resolved'] = d.delivered | d.rto | d.lost
    # days
    cd = d.created_ts.dt.normalize(); pdt = d.pickup_ts.dt.normalize(); dd = d.delivery_ts.dt.normalize()
    d['pick_days'] = (pdt - cd).dt.days                    # AWB created -> pickup (calendar days, IST)
    tr = (d.delivery_ts - d.pickup_ts).dt.total_seconds() / 86400
    d['transit'] = tr.where((tr >= 0) & (tr <= 20))         # api/logistics.js bounds 0..28800 min
    d['transit_cal'] = (dd - pdt).dt.days.where(d.transit.notna())
    d['c2d_days'] = (dd - cd).dt.days.where(d.delivered)    # AWB created -> delivered (SDD/NDD view)
    # REFINEMENT: speed basis for ranking = AWB created -> delivered (customer-felt), days, kept if 0..30
    sp = (d.delivery_ts - d.created_ts).dt.total_seconds() / 86400
    d['speed'] = sp.where(d.delivered & (sp >= 0) & (sp <= 30))
    d['am'] = d.created_ts.dt.hour < 12
    d['ofd'] = d.ofd_attempts
    d['edd_known'] = d.delivered & d.edd.notna() & d.delivery_ts.notna()
    d['edd_miss'] = d.edd_known & (dd > d.edd)
    d['half'] = np.where(d.created_ts <= H1_END, 'H1', 'H2')
    return d

def in_window(d):
    return d[(d.created_ts >= WIN_START) & (d.created_ts <= WIN_END)]

def fwd_metrics(g):
    """Forward metric set for one group (DataFrame). Repo definitions; see ALLOC_ANALYSIS_PLAN.md."""
    n = len(g); res = int(g.resolved.sum()); dl = int(g.delivered.sum())
    att = g.ofd.ge(1); att_n = int(att.sum())
    picked = g.pickup_ts.notna()
    tr = g.transit.dropna()
    ek = int(g.edd_known.sum())
    return pd.Series({
        'shipments': n, 'resolved': res, 'open_or_cancelled': n - res,
        'delivered': dl, 'rto': int(g.rto.sum()), 'lost_damaged': int(g.lost.sum()),
        'rto_pct': g.rto.sum() / res if res else np.nan,
        'delivered_pct': dl / res if res else np.nan,
        'lost_pct': g.lost.sum() / res if res else np.nan,
        'fasr': (att & g.delivered & g.ofd.eq(1)).sum() / att_n if att_n else np.nan,
        'ndr_pct': g.ofd.ge(2).sum() / att_n if att_n else np.nan,
        'ndr_recovered_pct': (g.ofd.ge(2) & g.delivered).sum() / g.ofd.ge(2).sum() if g.ofd.ge(2).sum() else np.nan,
        'edd_miss_pct': g.edd_miss.sum() / ek if ek else np.nan,
        'same_day_pickup_pct': g.pick_days.eq(0).sum() / picked.sum() if picked.sum() else np.nan,
        'pickup_24h_pct': ((g.pickup_ts - g.created_ts).dt.total_seconds().le(86400) & picked).sum() / picked.sum() if picked.sum() else np.nan,
        'transit_p50': tr.median() if len(tr) else np.nan,
        'transit_p90': tr.quantile(.9) if len(tr) else np.nan,
        'sdd_pct': g.c2d_days.eq(0).sum() / dl if dl else np.nan,
        'ndd_pct': g.c2d_days.le(1).sum() / dl if dl else np.nan,
        'within2d_pct': g.transit_cal.le(2).sum() / g.transit_cal.notna().sum() if g.transit_cal.notna().sum() else np.nan,
        'within3d_pct': g.transit_cal.le(3).sum() / g.transit_cal.notna().sum() if g.transit_cal.notna().sum() else np.nan,
        'invoice_value': g.invoice_value.sum(),
        'lost_value': g.invoice_value.where(g.lost, 0).sum(),
    })

def agg_fwd(d, keys):
    """Vectorised version of fwd_metrics for many groups (fast)."""
    x = d.assign(
        att=d.ofd.ge(1), d1=d.ofd.eq(1) & d.delivered & d.ofd.ge(1), ndr=d.ofd.ge(2),
        ndr_del=d.ofd.ge(2) & d.delivered, picked=d.pickup_ts.notna(), sdp=d.pick_days.eq(0),
        p24=((d.pickup_ts - d.created_ts).dt.total_seconds().le(86400)) & d.pickup_ts.notna(),
        sdd=d.c2d_days.eq(0), ndd=d.c2d_days.le(1), tcal=d.transit_cal.notna(),
        w2=d.transit_cal.le(2), w3=d.transit_cal.le(3), lostv=d.invoice_value.where(d.lost, 0),
        tr_n=d.transit.notna(), tr_sum=d.transit.fillna(0),
        sp_n=d.speed.notna(), sp_sum=d.speed.fillna(0),
        picked_am=d.pickup_ts.notna() & d.am, sdp_am=d.pick_days.eq(0) & d.pickup_ts.notna() & d.am,
        sp3=d.speed.le(3), sp2=d.speed.le(2))
    s = x.groupby(keys, dropna=False).agg(
        shipments=('awb', 'size'), resolved=('resolved', 'sum'), delivered=('delivered', 'sum'),
        rto=('rto', 'sum'), lost_damaged=('lost', 'sum'), att=('att', 'sum'), d1=('d1', 'sum'),
        ndr=('ndr', 'sum'), ndr_del=('ndr_del', 'sum'), edd_known=('edd_known', 'sum'),
        edd_miss=('edd_miss', 'sum'), picked=('picked', 'sum'), sdp=('sdp', 'sum'), p24=('p24', 'sum'),
        sdd=('sdd', 'sum'), ndd=('ndd', 'sum'), tcal=('tcal', 'sum'), w2=('w2', 'sum'), w3=('w3', 'sum'),
        tr_n=('tr_n', 'sum'), tr_sum=('tr_sum', 'sum'), invoice_value=('invoice_value', 'sum'),
        lost_value=('lostv', 'sum'), transit_p50=('transit', 'median'),
        transit_p90=('transit', lambda v: v.quantile(.9)),
        sp_n=('sp_n', 'sum'), sp_sum=('sp_sum', 'sum'), speed_p50=('speed', 'median'),
        speed_p90=('speed', lambda v: v.quantile(.9)), picked_am=('picked_am', 'sum'), sdp_am=('sdp_am', 'sum'),
        sp3=('sp3', 'sum'), sp2=('sp2', 'sum')).reset_index()
    dv = lambda a, b: np.where(s[b] > 0, s[a] / s[b].where(s[b] > 0, 1), np.nan)
    s['rto_pct'] = dv('rto', 'resolved'); s['delivered_pct'] = dv('delivered', 'resolved')
    s['lost_pct'] = dv('lost_damaged', 'resolved'); s['fasr'] = dv('d1', 'att'); s['ndr_pct'] = dv('ndr', 'att')
    s['ndr_recovered_pct'] = dv('ndr_del', 'ndr'); s['edd_miss_pct'] = dv('edd_miss', 'edd_known')
    s['same_day_pickup_pct'] = dv('sdp', 'picked'); s['pickup_24h_pct'] = dv('p24', 'picked')
    s['sdd_pct'] = dv('sdd', 'delivered'); s['ndd_pct'] = dv('ndd', 'delivered')
    s['within2d_pct'] = dv('w2', 'tcal'); s['within3d_pct'] = dv('w3', 'tcal')
    s['transit_mean'] = dv('tr_sum', 'tr_n')
    s['speed_mean'] = dv('sp_sum', 'sp_n'); s['same_day_pickup_am_pct'] = dv('sdp_am', 'picked_am')
    s['speed_within2d_pct'] = dv('sp2', 'sp_n'); s['speed_within3d_pct'] = dv('sp3', 'sp_n')
    return s

def wilson(k, n, z=1.96):
    k = np.asarray(k, float); n = np.asarray(n, float)
    with np.errstate(invalid='ignore', divide='ignore'):
        p = k / n; den = 1 + z * z / n
        c = (p + z * z / (2 * n)) / den
        h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den
    return c - h, c + h

def two_prop_z(k1, n1, k2, n2):
    k1, n1, k2, n2 = [np.asarray(v, float) for v in (k1, n1, k2, n2)]
    with np.errstate(invalid='ignore', divide='ignore'):
        p = (k1 + k2) / (n1 + n2)
        se = np.sqrt(p * (1 - p) * (1 / n1 + 1 / n2))
        return (k1 / n1 - k2 / n2) / se
