"""Page JSON for the courier allocation page (public/alloc/*.json), built from the analysis outputs in the work folder.

Counting rule (pass 4c, the only one used here): moved parcels, returns (RTO), customer-days and cost are each rule's own
figures (its pickup + drop pincodes and weight band, both payment modes, Sep-Nov, / 3), with NO tier discount in the base.
Totals for a scope are sums over that scope's rules (R4b_totals_three_ways.csv). The pass-3 cell formula
(expected_shipments_moved_per_month) is analysis only and is never written into these files.

No analysis logic lives here: numbers are copied from the CSVs the ported discovery scripts wrote; this file only
reshapes them, adds plain labels, and computes a few page totals (sums / pooled rates) that are stated in meta.json.
"""
import json, os, re, glob, gzip, math, datetime as dt
import numpy as np, pandas as pd
import paths
from cfg import CFG, disp, WH_CODE, FAC_CLUSTER, ACCOUNTS
import asof

W, O = paths.WORK, paths.OUT
ZONE_NAME = {'A': 'same city', 'B': 'same region', 'C': 'metro cities', 'D': 'rest of India', 'E': 'North-East & J&K'}
LISTS = {'(a) Phase 1 main': 'a', '(b) expansion': 'b', '(c) held for pickup confirmation': 'c', '(d) pilot': 'd', '(e) minor': 'e'}
TODAY_MONTHS = asof.REC  # last 3 full months before the as-of date
PIN_FLOOR = 10   # pincode lookup: a payment type needs at least this many parcels in 12 months
WAREHOUSES = ('Pune', 'Mumbai', 'Delhi', 'Bengaluru', 'Kolkata', 'Hyderabad', 'Chennai')


# ------------------------------------------------------------------ helpers
def clean(v):
    """JSON-safe scalar: NaN -> None, numpy -> python, floats rounded to 6 significant places (rounding only)."""
    if v is None: return None
    if isinstance(v, (np.bool_, bool)): return bool(v)
    if isinstance(v, np.integer): return int(v)
    if isinstance(v, (float, np.floating)):
        f = float(v)
        if not math.isfinite(f): return None
        return int(f) if f.is_integer() and abs(f) < 1e15 else float(f'{f:.6g}')
    if isinstance(v, (pd.Timestamp, dt.date, dt.datetime)): return str(v)[:19]
    return v


def recs(df, cols=None, rename=None):
    if cols is not None: df = df[[c for c in cols if c in df.columns]]
    return [{(rename or {}).get(k, k): clean(v) for k, v in r.items()} for r in df.to_dict('records')]


def csv(name, **kw):
    p = os.path.join(O, name.split('/', 1)[1]) if name.startswith('out_analysis/') else os.path.join(W, name)
    return pd.read_csv(p, low_memory=False, **kw)


def acct_split(s):
    """'Shadowfax - test (65%)' -> ('test', 0.65); 'Shadowfax - test [Shadowfax (forward) (express)]' -> ('test', None)"""
    if not isinstance(s, str) or not s.strip(): return None, None
    m = re.match(r'^(.*?) - (.*?)(?: \((\d+)%\))?(?: \[.*\])?$', s.strip())
    if not m: return s, None
    return m.group(2), (int(m.group(3)) / 100 if m.group(3) else None)


def band_label(lo, hi):
    lo = 0 if lo is None or (isinstance(lo, float) and math.isnan(lo)) else int(lo)
    hi = int(hi or 0)
    k = lambda g: f"{g / 1000:g}"
    return f"up to {k(hi)} kg" if lo <= 0 else f"{k(lo)}–{k(hi)} kg"


def write(out_dir, name, obj, sizes):
    p = os.path.join(out_dir, name)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    s = json.dumps(obj, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    open(p, 'w', encoding='utf8', newline='\n').write(s)
    b = s.encode('utf8')
    sizes[name] = {'bytes': len(b), 'gzip': len(gzip.compress(b, 9))}


# ------------------------------------------------------------------ main
def build(out_dir, publish_date, data_label='', pins=True):
    os.makedirs(out_dir, exist_ok=True)
    for f in (glob.glob(os.path.join(out_dir, 'pin', '*.json')) if pins else []) + glob.glob(os.path.join(out_dir, 'accounts', '*.json')): os.remove(f)
    sizes = {}
    from prep import in_window
    from p4_common import wh_by_pin, CP_COURIER, CURRENT_RULES

    d = pd.read_pickle(paths.SLIM)
    data_time = d.created_ts.max()
    last_ship = d.groupby('account_code').created_ts.max()
    ACTIVE = set(last_ship[last_ship >= pd.Timestamp(asof.ACTIVE_SINCE)].index)
    fw = d[d.fwd & d.scope_b2c]
    fw12 = in_window(fw)
    sn = fw[fw.month.isin(TODAY_MONTHS)]
    pub = pd.Timestamp(publish_date)

    # ---------------- rules (forward): every list, guards attached to their parent
    R = pd.concat([csv('rule_proposals.csv'), csv('rule_proposals_pilot.csv')], ignore_index=True)
    RM = csv('rule_proposals_removed.csv')
    TW = csv('this_week_actions.csv')
    CONF = csv('rule_cod_prepaid_conflicts.csv')
    guards = {}
    for r in R[R.kind == 'guard (keep today)'].to_dict('records'):
        guards.setdefault(r['guard_for'], []).append(r)

    def chips(r):
        return [{'p': i, 'code': r[f'P{i}_account_code'], 'name': disp(r[f'P{i}_account_code']), 'courier': CP_COURIER.get(r[f'P{i}_account_code'], r[f'P{i}_account_code'])}
                for i in range(1, 5) if isinstance(r.get(f'P{i}_account_code'), str) and r[f'P{i}_account_code']]

    def today_chips(r):
        out = []
        for i in range(1, 5):
            code, share = acct_split(r.get(f'today_P{i} (observed share)'))
            if code: out.append({'p': i, 'code': code, 'name': disp(code), 'courier': CP_COURIER.get(code, code), 'share': share})
        return out

    def rule_obj(r):
        today = today_chips(r)
        top = today[0] if today else None
        moved = r['expected_moved_per_month']
        kind = 'set' if str(r['kind']).startswith('pincode set') else ('fallback' if str(r['change']).startswith('fallback') else 'zone')
        m = re.search(r'_(COD|Prepaid)_(RTO|delay)_', r['rule_name'])
        zones = r.get('zones (analysis only)') if isinstance(r.get('zones (analysis only)'), str) else ''
        g = [{'rule_name': x['rule_name'], 'list_order': x['list_order'], 'weight_max_g': clean(x['weight_max_g']), 'pincode_count': clean(x['pincode_count']),
              'drop_pincodes': str(x['drop_pincodes']).split(','), 'pickup_pincodes': str(x['pickup_pincodes']).split(','), 'P': chips(x), 'logic': x['logic_summary']}
             for x in guards.get(r['rule_name'], [])]
        nacc = r.get('new_account') if isinstance(r.get('new_account'), str) else None
        return {
            'id': r['rule_name'], 'list': LISTS.get(r['list'], r['list']), 'list_order': r['list_order'], 'week': clean(r.get('week')), 'week_condition': clean(r.get('week_condition')),
            'kind': kind, 'kind_raw': r['kind'], 'change': r['change'], 'what_changes': clean(r.get('what_changes')),
            'warehouse': r['warehouse'], 'zones': zones, 'zone_names': [ZONE_NAME[z] for z in zones if z in ZONE_NAME],
            'set_pay': m.group(1) if m else None, 'set_problem': ({'RTO': 'returns', 'delay': 'slow delivery'}[m.group(2)] if m else None),
            'weight_min_g': clean(r.get('intended_weight_min_g')), 'weight_max_g': clean(r['weight_max_g']), 'weight_label': band_label(r.get('intended_weight_min_g'), r['weight_max_g']),
            'pickup_pincodes': str(r['pickup_pincodes']).split(','), 'drop_pincodes': [p for p in str(r.get('drop_pincodes') or '').split(',') if p],
            'pincode_count': clean(r['pincode_count']), 'list_chars': clean(r['list_chars']),
            'channel_exclusions': [c for c in str(r.get('channel_exclusions') or '').split(',') if c and c != 'nan'],
            'logic': r['logic_summary'], 'P': chips(r), 'today': today,
            'new_account': nacc, 'new_name': disp(nacc) if nacc else None, 'from_account': top['code'] if top else None, 'from_share': top['share'] if top else None,
            'evidence': r['evidence'], 'sure': {'strong': 'High', 'mixed': 'Medium'}.get(r['evidence'], 'Low'),
            'win_type': r['win_type'], 'worse_metrics': clean(r.get('worse_metrics')), 'class_change': clean(r.get('class_change')), 'cross_class': clean(r.get('cross_class')),
            # impact, pass-4c counting (the rule's own parcels, both payment modes; base cost, no tier)
            'moved_pm': clean(moved), 'per_day': clean(r.get('extra_per_day_avg')), 'per_day_peak': clean(r.get('extra_parcels_per_day_peak')),
            'rto_pm': clean(r['expected_rto_change_per_month']), 'days_pm': clean(r['expected_customer_days_change_per_month']),
            'days_per_parcel': clean(r['expected_customer_days_change_per_month'] / moved) if moved else None,
            'cost_pm': clean(r['cost_base_rs_pm']), 'cost_basis': clean(r.get('cost_basis')), 'cost_per_rto_avoided': clean(r.get('cost_per_rto_avoided_rs')),
            'tier_upside_pm': clean(r.get('tier_upside_rs_pm (not in base)')),
            'new_sdp_am': clean(r.get('new_account_sdp_am_at_wh')), 'new_pickups_per_day': clean(r.get('new_account_pickups_per_day_now')),
            'load_ratio': clean(r.get('load_ratio_after (new/now)')), 'hold': clean(r.get('hold_needs_courier_confirmation')), 'hold_reason': clean(r.get('hold_reason')),
            'peak_flag': clean(r.get('peak_flag')), 'quality_block': clean(r.get('quality_block')), 'not_in_week1_because': clean(r.get('not_in_week1_because')),
            'other_pay_check': clean(r.get('other_pay_check')), 'P2_check': clean(r.get('P2_check_vs_standard')), 'P2_weak': clean(r.get('P2_weak')),
            'before_state': clean(r.get('before_state (rollback)')), 'self_share': clean(r.get('first_match_self_share (own list)')),
            'cod_vs_prepaid': clean(r.get('cod_vs_prepaid')), 'reason': clean(r.get('reason')), 'moved_basis': clean(r.get('moved_basis (4b)')),
            'parcels_in_rule_pm': clean(r['parcels_in_rule_SepNov_non_amazon'] / 3) if pd.notna(r.get('parcels_in_rule_SepNov_non_amazon')) else None,
            'guards': g,
        }

    rules = [rule_obj(r) for r in R[R.kind != 'guard (keep today)'].to_dict('records')]
    worder = {'week 1': 0, 'week 2': 1}
    rules.sort(key=lambda x: (x['list'], worder.get(x['week'], 2), -(x['moved_pm'] or 0)))
    removed = [{'id': r['rule_name'], 'removed_reason': r['removed_reason'], 'warehouse': r['warehouse'], 'moved_pm': clean(r['expected_moved_per_month']),
                'rto_pm': clean(r['expected_rto_change_per_month']), 'cost_pm': clean(r['cost_base_rs_pm'])} for r in RM.to_dict('records')]
    conflicts = recs(CONF)
    edits = recs(csv('rule_edits_vs_current.csv'))
    week_rows = recs(TW)

    # courier readiness notes (pilot pack) with the internal block removed
    notes = []
    for f in sorted(glob.glob(os.path.join(W, 'pilot_pack', 'courier_readiness_*.md'))):
        t = open(f, encoding='utf8').read()
        t = re.split(r'\n#+ *(?:Internal|For us|For Frido)[^\n]*\n', t, maxsplit=1, flags=re.I)[0].rstrip() + '\n'
        pf = f[:-3] + '_pincodes.csv'
        notes.append({'file': os.path.basename(f), 'text': t, 'pincodes_csv': open(pf, encoding='utf8').read() if os.path.exists(pf) else ''})
    before = {}
    for wk in ('week1', 'week2'):
        p = os.path.join(W, 'pilot_pack', f'{wk}_rollback_before_state.csv')
        if os.path.exists(p): before[wk] = recs(pd.read_csv(p))

    # ---------------- totals (R4b) and tiles
    TOT = csv('out_analysis/R4b_totals_three_ways.csv')
    T = TOT.set_index(['scope', 'evidence'])

    def tot(scope, ev):
        x = T.loc[(scope, ev)]
        return {'rules': int(x.rules), 'moved_pm': clean(x.moved), 'rto_pm': clean(x.rto), 'days_pm': clean(x.days), 'cost_pm': clean(x.cost_base),
                'shadowfax_volume': clean(x['Shadowfax_new_volume']), 'delhivery_ndd_volume': clean(x['DelhiveryNDD_new_volume']),
                'tier_shadowfax_pm': clean(x['tier_upside_Shadowfax (not in base)']), 'tier_delhivery_ndd_pm': clean(x['tier_upside_DelhiveryNDD (not in base)'])}
    lead = [dict(label='Week 1 pack', key='week1', **tot('week 1 pack', 'all')), dict(label='Weeks 1 + 2', key='week12', **tot('week 1+2', 'all')),
            dict(label='Phase 1 main (a), strong + mixed', key='a_sm', **tot('(a) Phase 1 main', 'strong + mixed')),
            dict(label='Phase 1 main (a), all', key='a_all', **tot('(a) Phase 1 main', 'all')),
            dict(label='(a) + held (c), strong + mixed', key='ac_sm', **tot('(a)+(c) incl. held', 'strong + mixed')),
            dict(label='(a) + (b) + (c), all', key='abc_all', **tot('(a)+(b)+(c) all main-size', 'all'))]
    totals_all = [dict(scope=s, evidence=e, **tot(s, e)) for s, e in T.index]

    def sum_rules(rs):
        mv = sum(r['moved_pm'] or 0 for r in rs)
        return {'rules': len(rs), 'moved_pm': round(mv, 1), 'per_day': round(sum(r['per_day'] or 0 for r in rs), 1), 'rto_pm': round(sum(r['rto_pm'] or 0 for r in rs), 1),
                'days_pm': round(sum(r['days_pm'] or 0 for r in rs), 1), 'cost_pm': round(sum(r['cost_pm'] or 0 for r in rs), 1)}
    w1 = [r for r in rules if r['week'] == 'week 1']
    tiles = {'week1': sum_rules(w1), 'ready_after': sum_rules([r for r in rules if r['list'] == 'a' and r['week'] != 'week 1']),
             'needs_ok': sum_rules([r for r in rules if r['list'] == 'c']), 'later': sum_rules([r for r in rules if r['list'] == 'b']),
             'pilot': sum_rules([r for r in rules if r['list'] == 'd']), 'minor': sum_rules([r for r in rules if r['list'] == 'e'])}

    # ---------------- reverse
    RV = csv('rule_proposals_reverse.csv')
    rev_rules = []
    for r in RV.to_dict('records'):
        zs = re.search(r'_z([A-E]+)_', r['rule_name'])
        z = zs.group(1) if zs else ''
        today = acct_split(r['today_main'])[0]
        rev_rules.append({'id': r['rule_name'], 'order': clean(r['suggested_order']), 'warehouse': r['warehouse (drop)'], 'zones': z, 'zone_names': [ZONE_NAME[c] for c in z],
                          'weight_label': band_label(r['weight_min_g (exclusive)'], r['weight_max_g']), 'weight_max_g': clean(r['weight_max_g']),
                          'pincode_count': clean(r['pincode_count']), 'drop_pincodes': str(r['drop_pincodes (warehouse)']).split(','),
                          'pickup_pincodes': str(r['pickup_pincodes (customers)']).split(','),
                          'P': [{'p': i, 'code': r[f'P{i}_account_code'], 'name': disp(r[f'P{i}_account_code']), 'courier': CP_COURIER.get(r[f'P{i}_account_code'], r[f'P{i}_account_code'])}
                                for i in (1, 2, 3) if isinstance(r.get(f'P{i}_account_code'), str)],
                          'today': today, 'today_name': disp(today), 'new_account': r['P1_account_code'], 'new_name': disp(r['P1_account_code']),
                          'evidence': r['evidence'], 'sure': {'strong': 'High', 'indicative': 'Medium'}.get(r['evidence'], 'Low'),
                          'win_type': r['win_type'], 'worse_metrics': clean(r.get('worse_metrics')), 'returns_pm': clean(r['returns_per_month_in_key']),
                          'reason': r['reason'], 'P1_active': clean(r.get('P1_active'))})
    RAH = csv('out_analysis/D_reverse_account_health.csv')
    rmon = [c for c in RAH.columns if re.match(r'\d{4}-\d{2}$', c)]
    rev_health = recs(RAH, ['display', 'account_code', 'active', 'shipments', 'pickup_success_pct', 'pickup_within_2d_pct', 'speed_mean', 'speed_p50', 'transit_mean',
                            'delivered_within_5d_of_pickup_pct', 'cancelled_pct', 'lost_pct', 'zone_mix', 'facility_mix', 'pincodes'] + rmon)
    rv = d[~d.fwd]
    n_rev = RAH.shipments.sum()
    rev_kpi = {'reverse_pm': clean(len(rv[rv.month.isin(TODAY_MONTHS)]) / 3), 'pickup_success': clean(RAH.picked.sum() / n_rev), 'pickup_2d': clean(RAH.pick2.sum() / n_rev),
               'speed_mean': clean(RAH.sp_sum.sum() / RAH.sp_n.sum()), 'del5': clean(RAH.del5.sum() / RAH.dl_after_pick.sum()),
               'months': [{'month': m, 'n': int(RAH[m].sum())} for m in rmon]}
    write(out_dir, 'rules_rev.json', {'rules': rev_rules, 'account_health': rev_health, 'kpi': rev_kpi, 'priority': recs(csv('out_analysis/D_reverse_priority.csv')),
                                      'customer_pincodes_top': recs(csv('out_analysis/D_reverse_customer_pincodes.csv').head(40)),
                                      'standards': recs(csv('out_analysis/D_reverse_standards.csv'))}, sizes)

    # ---------------- account health (forward)
    A = csv('out_analysis/A_account_health.csv')
    mons = [c for c in A.columns if re.match(r'\d{4}-\d{2}$', c)]
    std_cols = [k for k in A.columns if k.endswith('share good/acceptable/replace')]

    def band_share(s):
        if not isinstance(s, str): return None
        m = re.findall(r'(good|acceptable|replace)\D*?([\d.]+)\s*%', s)
        if m: return {k: float(v) / 100 for k, v in m}
        m = re.findall(r'([\d.]+)', s)
        return {k: float(v) / 100 for k, v in zip(('good', 'acceptable', 'replace'), m)} if len(m) == 3 else None
    ah = []
    base_cols = ['display', 'account_code', 'service_class', 'group', 'active', 'last_shipment', 'shipments_12m', 'COD_share', 'pincodes_delivered', 'zone_mix', 'band_mix', 'facility_mix']
    pm = [f'{p}_{m}' for p in ('COD', 'Prepaid') for m in ('resolved', 'rto_pct', 'speed_p50', 'speed_p90', 'transit_p50', 'fasr', 'ndr_pct', 'edd_miss_pct', 'lost_pct',
                                                         'same_day_pickup_pct', 'same_day_pickup_am_pct', 'rto_expected_for_its_mix', 'rto_vs_expected_pts')]
    for r in A.to_dict('records'):
        x = {k: clean(r.get(k)) for k in base_cols + pm}
        x['last_month'] = clean(r.get(asof.LAST_M))
        x['months'] = {m: clean(r[m]) for m in mons}
        x['std_raw'] = {k.split(':')[0]: clean(r.get(k)) for k in std_cols}
        x['std'] = {k.split(':')[0]: band_share(r.get(k)) for k in std_cols}
        x['courier'] = CP_COURIER.get(r['account_code'], r['account_code'])
        ah.append(x)
    ah.sort(key=lambda x: -(x['last_month'] or 0))

    # ---------------- overview KPIs (page totals; definitions in meta.json)
    scope = fw12[fw12.account_code.isin(ACTIVE) & fw12.group.isin(['national', 'hyperlocal', 'heavy'])]

    def pooled_rto(p):
        x = scope[(scope.pay == p) & scope.resolved]
        return clean(x.rto.mean()) if len(x) else None
    am = scope[scope.am & scope.pickup_ts.notna()]
    sm = pd.read_csv(os.path.join(paths.CFG_DIR, 'state_nearest_wh.csv'))
    nz = lambda s: s.astype(str).str.upper().str.replace('&', 'AND', regex=False).str.replace(r'[^A-Z ]', '', regex=True).str.split().str.join(' ')
    smap = dict(zip(nz(sm.shipping_address_state), sm.nearest_wh.map(WH_CODE)))
    g0 = sn.copy(); g0['near'] = nz(g0.drop_state).map(smap); g0['loc'] = g0.facility.replace(FAC_CLUSTER)
    g0 = g0[g0.near.notna() & (g0['loc'] != 'Other')]
    monthly = fw12.groupby('month').size()
    mix = sn.groupby('account_code').size().sort_values(ascending=False) / len(sn)
    sn_wh = sn.assign(wh=[wh_by_pin(p, c) for p, c in zip(sn.ppin, sn.facility)])
    headline = {'fwd_pm': clean(len(sn) / 3), 'months': [{'month': m, 'n': int(v)} for m, v in monthly.items()],
                'warehouses': int(sn_wh.wh.isin(WAREHOUSES).groupby(sn_wh.wh).any().sum()),
                'active_accounts': len([a for a in ah if a['active'] and (a['last_month'] or 0) > 0]),
                'mix': [{'code': a, 'name': disp(a), 'share': clean(v)} for a, v in mix.items()]}
    kpi = {'cod_rto': pooled_rto('COD'), 'prepaid_rto': pooled_rto('Prepaid'), 'sdp_am': clean((am.pick_days == 0).mean()) if len(am) else None,
           'local_share': clean((g0['loc'] == g0.near).mean()), 'phase1_rules': sum(1 for r in rules if r['list'] == 'a'), 'week1_rules': len(w1)}
    sdp_rows = recs(csv('out_analysis/C_same_day_pickup_by_facility_account.csv'))

    # ---------------- levers (report section 1a)
    FWS = csv('out_analysis/F_far_warehouse_sets.csv')
    PPN = csv('out_analysis/F_problem_pincodes.csv', dtype={'pin': str})
    NC = csv('out_analysis/F_far_warehouse_network_context.csv', index_col=0)['value']
    pairs = FWS.groupby(['far_shipped_from (main)', 'nearest_warehouse']).agg(pins=('pincodes', 'sum'), ship12=('far_shipments_12m', 'sum'), pm=('far_shipments_per_month_SepNov', 'sum'),
                                                                             rto=('excess_rto_vs_near_12m', 'sum'), days=('extra_days_vs_near_12m', 'sum')).sort_values('days', ascending=False)
    pw = PPN[(PPN.primary_cause == 'pincode-wide') & (PPN.problem == 'RTO')]
    BT = csv('routing_backtest.csv')

    def bt(rule, mem, period):
        x = BT[BT.rule.str.startswith(rule) & (BT.membership == mem) & (BT.period == period)]
        return recs(x)[0] if len(x) else None
    levers = {
        'far': {'pins': int(pairs.pins.sum()), 'ship12': clean(pairs.ship12.sum()), 'pm': clean(pairs.pm.sum()), 'rto_yr': clean(pairs.rto.sum()), 'days_yr': clean(pairs.days.sum()),
                'pairs': [{'from': a, 'nearest': b, 'pins': int(x.pins), 'ship12': clean(x.ship12), 'rto_yr': clean(x.rto), 'days_yr': clean(x.days)} for (a, b), x in pairs.iterrows()],
                'network': {k: clean(v) for k, v in NC.items()}},
        'pincode_wide': {'combos': len(pw), 'cod_combos': int((pw.pay == 'COD').sum()), 'rto_yr': clean(pw.excess_rto.sum()),
                         'cod_share': clean(pw[pw.pay == 'COD'].excess_rto.sum() / pw.excess_rto.sum()) if len(pw) else None,
                         'states': [{'state': k.title(), 'rto_yr': clean(v)} for k, v in pw.groupby('state').excess_rto.sum().sort_values(ascending=False).head(5).items()]},
        'rule_order': {'r5_visible_sepnov': bt('#5', 'visible', asof.REC_LABEL), 'r5_visible_since': bt('#5', 'visible', 'since last update'),
                       'r5_extended_sepnov': bt('#5', 'extended', asof.REC_LABEL), 'kol_extended_sepnov': bt('#2?', 'extended', asof.REC_LABEL),
                       'kol_visible_sepnov': bt('#2?', 'visible', asof.REC_LABEL), 'monthly': recs(csv('out_analysis/R2_routing_backtest_monthly.csv'))},
    }

    # ---------------- cost: rate card vs invoices, tiers, contracts
    RVL = csv('out_analysis/R3_rate_vs_ledger_by_account.csv')
    RVA = csv('rate_vs_ledger.csv')
    cause_by = RVA[RVA.n >= 30].groupby(['account_code', 'likely_cause']).n.sum().reset_index()
    rate_rows = []
    for r in RVL.sort_values('n', ascending=False).to_dict('records'):
        cz = cause_by[cause_by.account_code == r['account_code']].sort_values('n', ascending=False)
        npz = RVA[(RVA.account_code == r['account_code']) & RVA.contract_all_in.isna() & (RVA.n > 0)]
        rate_rows.append({**{k: clean(v) for k, v in r.items()}, 'courier': CP_COURIER.get(r['account_code'], r['account_code']),
                          'causes': [{'cause': c, 'n': int(n)} for c, n in zip(cz.likely_cause, cz.n)],
                          'not_priced_n': int(npz.n.sum()), 'not_priced_zones': sorted(npz.zone.astype(str).unique().tolist())})
    rate_detail = recs(RVA[RVA.n >= 30][['display', 'account_code', 'acct', 'pay', 'zone', 'slab', 'months', 'n', 'ledger_avg_all_in', 'contract_all_in',
                                            'gap_pct (ledger vs contract)', 'tier_pct', 'flag_over_5pct', 'likely_cause']])
    TI = csv('out_analysis/R3_tier_effect_restated.csv')
    cont = json.load(open(os.path.join(paths.CFG_DIR, 'courier_contracts.json'), encoding='utf8'))
    contracts = []
    for c, v in cont['couriers'].items():
        end = v.get('end')
        exact = isinstance(end, str) and bool(re.match(r'\d{4}-\d{2}-\d{2}$', end))
        left = (pd.Timestamp(end) - asof.AS_OF).days if exact else None   # days only when the contract gives an exact end date
        accts = [a for a, e in ACCOUNTS.items() if e.get('contract') == c]
        ls = [last_ship[a] for a in accts if a in last_ship.index]
        last = max(ls) if ls else None
        contracts.append({'courier': c, 'start': v.get('start'), 'end': end, 'end_exact': exact, 'days_left': left,
                          'active': bool(last is not None and last >= pd.Timestamp(asof.ACTIVE_SINCE)), 'last_shipment': clean(last),
                          'accounts': accts, 'terms': {k: v[k] for k in v if k not in ('start', 'end')}})
    nov = fw[fw.month == asof.LAST_M].groupby('account_code').size()
    tiers = {'restated': recs(TI), 'by_scope': totals_all,
             'last_month_volume': {'Delhivery NDD': clean(nov.get('Delhivery NDD', 0)), 'test': clean(nov.get('test', 0)),
                            'Shadowfax total': clean(sum(nov.get(a, 0) for a in ('test', 'Shadofax_NDD_Large')))},
             'contract_tiers': {c: v.get('volumeTiers') for c, v in cont['couriers'].items() if v.get('volumeTiers')}}
    write(out_dir, 'cost.json', {'rate_vs_invoice': rate_rows, 'rate_detail': rate_detail, 'tiers': tiers, 'contracts': contracts,
                                 'landed': recs(csv('out_analysis/E_landed_cost.csv'), ['display', 'account_code', 'pay', 'zone', 'band', 'resolved', 'fwd_avg', 'landed_cost_per_delivered'])}, sizes)
    EM = recs(csv('out_analysis/R5_elasticrun_minimum_by_pickup_pincode.csv'))
    peak_dates = CFG.get('peak_dates') or []

    # ---------------- standards grid: courier x the 6 biggest pay x zone x band groups (3 COD + 3 prepaid)
    SC = csv('out_analysis/B_forward_scorecard.csv')
    RU = SC[SC.level.str.startswith('roll-up') & SC.group.eq('national')]
    CELL = SC[SC.level == 'cell']
    grp = RU.groupby(['pay', 'zone', 'band']).shipments.sum().reset_index()
    top = []
    for p in ('COD', 'Prepaid'):
        top += [tuple(x) for x in grp[grp.pay == p].sort_values('shipments', ascending=False).head(3)[['pay', 'zone', 'band']].values]
    acc_order = [a['account_code'] for a in ah if a['active'] and a['group'] == 'national' and (a['last_month'] or 0) > 0]
    grid = []
    for a in acc_order:
        cells = []
        for (p, z, b) in top:
            x = RU[(RU.account_code == a) & (RU.pay == p) & (RU.zone == z) & (RU.band == b)]
            if not len(x): cells.append(None); continue
            x = x.iloc[0]; met = 'rto_pct' if p == 'COD' else 'speed_p50'
            c = {'value': clean(x[met]), 'shipments': clean(x.shipments), 'resolved': clean(x.resolved), 'band': None}
            # roll-up rows carry no band: the volume-weighted majority band of this account's cells in the group
            y = CELL[(CELL.account_code == a) & (CELL.pay == p) & (CELL.zone == z) & (CELL.band == b) & CELL[f'band_{met}'].isin(['good', 'acceptable', 'replace'])]
            if len(y): c['band'] = y.groupby(f'band_{met}').shipments.sum().idxmax()
            cells.append(c)
        grid.append({'code': a, 'name': disp(a), 'cells': cells})
    write(out_dir, 'standards.json', {'groups': [{'pay': p, 'zone': z, 'zone_name': ZONE_NAME.get(z), 'band': b} for p, z, b in top], 'grid': grid, 'min_parcels': 300,
                                      'thresholds': recs(csv('out_analysis/C_standards_by_pay_zone_band.csv')),
                                      'all_groups': recs(RU[['pay', 'zone', 'band', 'display', 'account_code', 'shipments', 'resolved', 'rto_pct', 'speed_p50', 'fasr', 'lost_pct', 'same_day_pickup_am_pct']]),
                                      'rules_of_thumb': recs(csv('out_analysis/C_rules_of_thumb_by_account.csv'))}, sizes)

    # ---------------- pincodes summary
    causes = PPN.groupby(['problem', 'primary_cause']).agg(pins=('pin', 'size'), excess_rto=('excess_rto', 'sum'), extra_days=('extra_days_total', 'sum')).reset_index()
    reach = csv('rule_reach_test_pincodes.csv', dtype={'pincode': str})
    set_cols = ['problem', 'pay', 'pickup_facility', 'from', 'from_account_code', 'to', 'to_account_code', 'class_change', 'win_type', 'worse_metrics', 'better_metrics',
                'pincode_count', 'from_shipments_per_month_SepNov', 'from_rto_pct', 'to_rto_pct', 'from_speed_mean', 'to_speed_mean', 'expected_rto_change_per_month',
                'expected_speed_change_days', 'stable_both_halves', 'held_in_half', 'evidence', 'pincodes (comma-separated, for ClickPost)']
    set_rule = {(r['warehouse'], r['set_pay'], r['new_account'], r['pincode_count']): {'id': r['id'], 'list': r['list']} for r in rules if r['kind'] == 'set'}
    conf_names = {str(c.get('rule_name')): c for c in conflicts}

    def sets(df):
        out = recs(df, set_cols, rename={'pincodes (comma-separated, for ClickPost)': 'pincodes'})
        for s in out:
            s['pincodes'] = str(s['pincodes']).split(',')
            s['rule'] = set_rule.get((s['pickup_facility'], s['pay'], s['to_account_code'], s['pincode_count']))
            s['conflict'] = next((c for n, c in conf_names.items() if n.startswith('Set_') and f"_{s['pay']}_" in n and n.endswith(f"_{s['pincode_count']}pins")), None)
        return out
    fw_sets = recs(FWS, rename={'far_shipped_from (main)': 'from', 'nearest_warehouse': 'nearest'})
    for s in fw_sets: s['pins'] = str(s['pins']).split(',') if isinstance(s.get('pins'), str) else []
    write(out_dir, 'pincodes_summary.json', {
        'causes': recs(causes), 'problem_total': {'pins': len(PPN), 'by_problem': {k: int(v) for k, v in PPN.groupby('problem').size().items()}},
        'far_sets': fw_sets, 'courier_sets': sets(csv('out_analysis/F_pincode_sets_recommended.csv')), 'courier_sets_pilot': sets(csv('out_analysis/F_pincode_sets_pilot_candidates.csv')),
        'reach_test': {'pins': int(reach.pincode.nunique()), 'rows': len(reach)}, 'levers': levers}, sizes)

    # ---------------- pincode lookup shards (lazy-loaded, one file per 3-digit prefix). Round 2: slim + monthly.
    # Only what the "Check a pincode" card shows; a payment type is kept when it has >= PIN_FLOOR parcels in 12 months;
    # pincodes with parcels but no payment type over the floor are listed in "few" ("Too few parcels to judge").
    # Rebuilt only with pins=True (monthly, with the standards); weekly runs keep last month's files.
    pins_as_of = None
    if pins:
        PS = csv('out_analysis/F_pincode_scorecard.csv', dtype={'pin': str})
        rev = {e['display']: a for a, e in ACCOUNTS.items() if e.get('display')}
        cause = {(r['pin'], r['pay']): r for r in PPN[['pin', 'pay', 'primary_cause', 'near_rto_pct']].to_dict('records')}
        r1 = lambda v: None if v is None or (isinstance(v, float) and math.isnan(v)) else round(float(v), 1)

        def mix(m):
            out = []
            for part in str(m or '').split(';')[:3]:
                mm = re.match(r'^\s*(.*\S) (\d+)%\s*$', part)
                if mm: out.append([rev.get(mm.group(1), mm.group(1)), int(mm.group(2))])
            return out
        shards = {}
        for r in PS[['pin', 'pay', 'city', 'nearest_facility', 'shipments', 'rto_pct', 'o_e', 'far_share', 'speed_mean', 'account_mix']].to_dict('records'):
            pin, pay = str(r['pin']), r['pay']
            e = shards.setdefault(pin[:3], {}).setdefault(pin, {})
            e.setdefault('n_all', 0); e['n_all'] += int(r['shipments'] or 0)
            if (r['shipments'] or 0) < PIN_FLOOR: continue
            e['c'] = str(r['city']).title() if isinstance(r['city'], str) else None
            e['w'] = r['nearest_facility'] if isinstance(r['nearest_facility'], str) else None
            o = {'n': int(r['shipments']), 'r': r1(r['rto_pct'] * 100 if pd.notna(r['rto_pct']) else None), 'oe': r1(r['o_e']),
                 'far': r1(r['far_share'] * 100 if pd.notna(r['far_share']) else None), 'sp': r1(r['speed_mean']), 'mix': mix(r['account_mix'])}
            pc = cause.get((pin, pay))
            if pc:
                o['cause'] = pc['primary_cause'] if isinstance(pc['primary_cause'], str) else None
                if pd.notna(pc['near_rto_pct']): o['nr'] = r1(pc['near_rto_pct'] * 100)
            e[pay[0]] = {k: v for k, v in o.items() if v is not None and v != []}   # 'C' = COD, 'P' = Prepaid
        for pfx, obj in shards.items():
            few = sorted(p for p, e in obj.items() if 'C' not in e and 'P' not in e)
            body = {p: {k: v for k, v in e.items() if k != 'n_all' and v is not None} for p, e in obj.items() if p not in few}
            if few: body['few'] = few
            write(out_dir, f'pin/{pfx}.json', body, sizes)
        pins_as_of = asof.AS_OF_STR
    else:
        for fp in glob.glob(os.path.join(out_dir, 'pin', '*.json')):
            b = open(fp, 'rb').read(); sizes[f'pin/{os.path.basename(fp)}'] = {'bytes': len(b), 'gzip': len(gzip.compress(b))}
        try: pins_as_of = json.load(open(os.path.join(out_dir, 'meta.json'), encoding='utf8')).get('pins_as_of')
        except (OSError, ValueError): pins_as_of = None
    n_shards = len(glob.glob(os.path.join(out_dir, 'pin', '*.json')))

    # ---------------- per-account files (account view + courier review pack)
    by_wh = sn_wh.groupby(['account_code', 'wh']).size()
    acc_files = {}
    for a in ah:
        if not a['active'] or not (a['last_month'] or 0): continue
        code = a['account_code']
        whs = by_wh[code] if code in by_wh.index.get_level_values(0) else pd.Series(dtype=float)
        whs = (whs / whs.sum()).sort_values(ascending=False) if len(whs) else whs
        mine = [r for r in rules if r['new_account'] == code]
        cells = recs(RU[RU.account_code == code][['pay', 'zone', 'band', 'shipments', 'resolved', 'rto_pct', 'speed_p50', 'fasr', 'lost_pct', 'same_day_pickup_am_pct']])
        mp = PPN[PPN.main_account_code == code].sort_values('excess_rto', ascending=False).head(25)
        fname = re.sub(r'[^A-Za-z0-9]+', '_', code).strip('_')
        acc_files[code] = fname
        write(out_dir, f'accounts/{fname}.json', {
            'account': a, 'pickups_by_warehouse': [{'warehouse': k, 'share': clean(v)} for k, v in whs.items()],
            'sdp_by_warehouse': [s for s in sdp_rows if s['account_code'] == code],
            'rules': [{k: r[k] for k in ('id', 'list', 'week', 'kind', 'warehouse', 'zones', 'zone_names', 'weight_label', 'pincode_count', 'new_account', 'new_name', 'from_account',
                                         'from_share', 'per_day', 'moved_pm', 'rto_pm', 'days_pm', 'cost_pm', 'sure', 'hold', 'set_pay', 'set_problem', 'P')} for r in mine],
            'cells': cells, 'worst_pincodes': recs(mp[['pin', 'pay', 'city', 'state', 'problem', 'shipments', 'rto_pct', 'expected_rto_pct', 'excess_rto', 'primary_cause']]),
            'rate': [r for r in rate_rows if r['account_code'] == code], 'rate_detail': [r for r in rate_detail if r['account_code'] == code],
            'tier': [t for t in recs(TI) if str(t.get('tier_account', '')).startswith(disp(code).split(' (')[0])]}, sizes)

    # ---------------- rules_fwd.json, overview.json, meta.json
    write(out_dir, 'rules_fwd.json', {'rules': rules, 'removed': removed, 'conflicts': conflicts, 'edits': edits, 'this_week': week_rows,
                                      'readiness_notes': notes, 'before_state': before, 'live_rules': CURRENT_RULES.get('rules', []), 'backtest': recs(BT)}, sizes)
    ov_keys = ('id', 'list', 'week', 'week_condition', 'kind', 'warehouse', 'zones', 'zone_names', 'weight_label', 'pincode_count', 'new_account', 'new_name', 'from_account',
               'from_share', 'per_day', 'moved_pm', 'rto_pm', 'days_pm', 'days_per_parcel', 'cost_pm', 'worse_metrics', 'peak_flag', 'hold', 'set_pay', 'set_problem', 'sure',
               'quality_block', 'what_changes', 'P', 'today')
    write(out_dir, 'overview.json', {
        'headline': headline, 'kpi': kpi, 'lead': lead, 'tiles': tiles, 'week12': [{k: r[k] for k in ov_keys} for r in rules if r['week'] in ('week 1', 'week 2')],
        'account_health': ah, 'account_files': acc_files,
        'inactive': [{'code': a['account_code'], 'name': a['display'], 'last_shipment': a['last_shipment']} for a in ah if not a['active']],
        'sdp': sdp_rows, 'levers': levers, 'elasticrun_min': EM, 'peak_dates': peak_dates,
        'rate_flags': [{k: r[k] for k in ('display', 'account_code', 'n', 'ledger_avg', 'contract_avg', 'gap_pct', 'causes', 'not_priced_n', 'not_priced_zones')} for r in rate_rows],
        'tier_last_month': tiers['last_month_volume'], 'tier_restated': recs(TI), 'contracts': [{'courier': c['courier'], 'end': c['end'], 'days_left': c['days_left'], 'active': c['active']} for c in contracts],
        'live_rules': CURRENT_RULES.get('rules', []), 'edits': edits, 'last_ship': {a: clean(v) for a, v in last_ship.items()},
        'rev': {'kpi': rev_kpi, 'account_health': rev_health}, 'rule_counts': {l: sum(1 for r in rules if r['list'] == l) for l in 'abcde'},
    }, sizes)
    meta = {'as_of': asof.AS_OF_STR, 'pins_as_of': pins_as_of, 'data_time': clean(data_time), 'data_label': data_label, 'publish_date': str(pub.date()), 'next_publish': str((pub + pd.Timedelta(days=7)).date()),
            'generated_at': dt.datetime.now().isoformat(timespec='seconds'),
            'window': {'start': str(asof.WIN_START.date()), 'end': str(asof.WIN_END.date()), 'today': TODAY_MONTHS, 'last_month': asof.LAST_M, 'active_since': asof.ACTIVE_SINCE}, 'peak_dates': peak_dates,
            'counting_rule': "pass 4c: each rule's own parcels (pickup + drop pincodes + weight band), both payment modes, " + asof.REC_LABEL + " / 3; base cost without tier discount",
            'zone_names': ZONE_NAME,
            'definitions': {'cod_rto': 'RTO / resolved, COD, forward B2C, active accounts, 12 months (pooled)',
                            'sdp_am': 'picked up on the AWB date / picked up, AWBs created before 12:00, active accounts, 12 months',
                            'local_share': asof.REC_LABEL + " forward B2C parcels shipped from the drop state's nearest warehouse (Pune + Mumbai one cluster)"},
            'counts': {'rules_fwd': len(rules), 'rules_rev': len(rev_rules), 'accounts_active': sum(1 for a in ah if a['active']), 'accounts_total': len(ah),
                       'problem_pincodes': len(PPN), 'pin_shards': n_shards, 'pin_floor': PIN_FLOOR, 'lists': {l: sum(1 for r in rules if r['list'] == l) for l in 'abcde'}},
            'display_names': {k: e['display'] for k, e in ACCOUNTS.items() if e.get('display')}, 'couriers': {k: e['courier'] for k, e in ACCOUNTS.items() if e.get('courier')}}
    write(out_dir, 'meta.json', meta, sizes)
    first = ['meta.json', 'overview.json']
    rep = {'files': sizes, 'first_paint': first, 'first_paint_gzip': sum(sizes[f]['gzip'] for f in first),
           'total_bytes': sum(v['bytes'] for v in sizes.values()), 'total_gzip': sum(v['gzip'] for v in sizes.values())}
    json.dump(rep, open(os.path.join(W, 'json_sizes.json'), 'w'), indent=1)
    print('json files', len(sizes), 'first paint gzip', rep['first_paint_gzip'], 'total gzip', rep['total_gzip'])
    return rep
