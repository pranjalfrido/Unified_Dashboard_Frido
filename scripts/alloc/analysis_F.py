# Ported from navigator_handoff/courier_allocation/discovery/analysis_F.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""F. Pincode depth (forward; reverse key parts in analysis_D.py).
Benchmark per shipment = pooled rate of its payment x zone x weight band (all accounts, 12 months).
Observed vs expected (O/E) per pincode x payment -> excess RTOs, extra days, excess lost value.
REFINEMENT RUN (16 Dec):
 - speed = AWB created -> delivered (extra days on that basis); pickup->delivered kept as transit_mean.
 - far-warehouse vs courier: nearest warehouse per pincode = facility with the lowest modal zone among
   facilities that shipped >= 10 to it (ties: most volume). Far shipments are compared with near shipments
   to the same pincode (raw rates). "far-warehouse" when far >= 30% of volume, far-vs-near excess
   (RTO or days) >= 50% of the pincode's harm, and near shipments are not themselves a problem.
 - courier comparisons only inside one pickup facility (pin x pay x facility; city fallback inside facility).
 - courier sets only where the courier is the cause from the same facility; far-warehouse pins left out.
 - trade-off flag on sets (any metric really worse), display names, service class from -> to.
"""
import numpy as np, pandas as pd, os
from prep import in_window
from engine import MIN_IND, monthly_counts, compare, harm, common, tradeoffs, gains, pickup_worse
from cfg import CACHE, disp, cls, ACTIVE_SINCE, MIN, WH_CODE, FAC_CLUSTER

from paths import ENRICHED
d = pd.read_pickle(ENRICHED)
last_ship = d.groupby('account_code').created_ts.max()
ACTIVE = set(last_ship[last_ship >= pd.Timestamp(ACTIVE_SINCE)].index)
F = in_window(d[d.fwd & d.scope_b2c & d.group.isin(['national', 'hyperlocal', 'heavy'])])
F = F[F.zone.notna() & F.band.notna() & F.pin.notna()].copy()
from paths import OUT, CFG_DIR; os.makedirs(OUT, exist_ok=True)
MIN_PIN = MIN['pincode']
PRACT = {'COD': 0.03, 'Prepaid': 0.01}   # practical RTO gap for a pincode problem (plus O/E >= 1.25)
DELAY_GAP = 0.5                          # extra days per delivery (AWB -> delivered) for a delay problem
FAR_SHARE, FAR_HARM, NEAR_MIN = 0.30, 0.50, 30
from asof import REC  # last 3 full months

# expected per shipment
R = F[F.resolved]
bench = R.groupby(['pay', 'zone', 'band']).agg(b_rto=('rto', 'mean'), b_lost=('lost', 'mean')).reset_index()
sb_ = F[F.speed.notna()].groupby(['pay', 'zone', 'band']).speed.mean().rename('b_sp').reset_index()
F = F.merge(bench, on=['pay', 'zone', 'band'], how='left').merge(sb_, on=['pay', 'zone', 'band'], how='left')
F['e_rto'] = np.where(F.resolved, F.b_rto, 0.0)
F['e_var'] = np.where(F.resolved, F.b_rto * (1 - F.b_rto), 0.0)
F['x_days'] = (F.speed - F.b_sp).where(F.speed.notna(), 0.0)
F['e_lostv'] = np.where(F.resolved, F.b_lost * F.invoice_value.fillna(0), 0.0)
F['lostv'] = F.invoice_value.where(F.lost, 0).fillna(0)
F['tr_n'] = F.transit.notna(); F['tr_sum'] = F.transit.fillna(0)
F['sp_n'] = F.speed.notna(); F['sp_sum'] = F.speed.fillna(0)
F['att_'] = F.ofd.ge(1); F['ndr_'] = F.ofd.ge(2)
F['picked_am'] = F.pickup_ts.notna() & F.am; F['sdp_am'] = F.picked_am & F.pick_days.eq(0)

# nearest warehouse per pincode
# PASS 3: nearest warehouse = Navigator fill-rate rule (api/sales-allocation.js): drop state -> nearest_wh
# (inventory_sales_allocation.state_region_nearest_wh, out/03_state_nearest_wh.csv); Pune + Mumbai = one West cluster.
_sm = pd.read_csv(os.path.join(CFG_DIR, 'state_nearest_wh.csv'))
_n = lambda s: s.astype(str).str.upper().str.replace('&', 'AND', regex=False).str.replace(r'[^A-Z ]', '', regex=True).str.split().str.join(' ')
STATE_WH = dict(zip(_n(_sm.shipping_address_state), _sm.nearest_wh.map(WH_CODE)))
ABBR = {'MH': 'MAHARASHTRA', 'KA': 'KARNATAKA', 'GJ': 'GUJARAT', 'DL': 'DELHI', 'TL': 'TELANGANA', 'TG': 'TELANGANA', 'TS': 'TELANGANA',
        'UP': 'UTTAR PRADESH', 'HR': 'HARYANA', 'TN': 'TAMIL NADU', 'RJ': 'RAJASTHAN', 'WB': 'WEST BENGAL', 'PB': 'PUNJAB', 'AP': 'ANDHRA PRADESH',
        'MP': 'MADHYA PRADESH', 'KL': 'KERALA', 'BR': 'BIHAR', 'OR': 'ODISHA', 'OD': 'ODISHA', 'AS': 'ASSAM', 'CG': 'CHHATTISGARH', 'CT': 'CHHATTISGARH',
        'UK': 'UTTARAKHAND', 'UT': 'UTTARAKHAND', 'JK': 'JAMMU AND KASHMIR', 'JH': 'JHARKHAND', 'GA': 'GOA', 'HP': 'HIMACHAL PRADESH', 'CH': 'CHANDIGARH',
        'PY': 'PUDUCHERRY', 'ORISSA': 'ODISHA', 'NCT OF DELHI': 'DELHI', 'NEW DELHI': 'DELHI'}
_st = _n(F.drop_state); _st = _st.replace(ABBR)
F['near_fac'] = _st.map(STATE_WH)
F['fac_cluster'] = F.facility.replace(FAC_CLUSTER)
F['ship_from'] = np.select([F.near_fac.isna() | F.facility.eq('Other'), F.fac_cluster == F.near_fac], ['unknown', 'near'], 'far')
WEST_LABEL = 'West (Pune+Mumbai)'
F['near_fac'] = F.near_fac.replace({'West': WEST_LABEL}); F['fac_cluster'] = F.fac_cluster.replace({'West': WEST_LABEL})
F['near_zone'] = None

def summ(g, keys):
    s = g.groupby(keys).agg(shipments=('awb', 'size'), resolved=('resolved', 'sum'), delivered=('delivered', 'sum'),
                            rto=('rto', 'sum'), e_rto=('e_rto', 'sum'), e_var=('e_var', 'sum'), lost=('lost', 'sum'),
                            lostv=('lostv', 'sum'), e_lostv=('e_lostv', 'sum'), x_days=('x_days', 'sum'),
                            tr_n=('tr_n', 'sum'), tr_sum=('tr_sum', 'sum'), sp_n=('sp_n', 'sum'), sp_sum=('sp_sum', 'sum'),
                            att=('att_', 'sum'), ndr=('ndr_', 'sum'), picked_am=('picked_am', 'sum'), sdp_am=('sdp_am', 'sum'),
                            edd_known=('edd_known', 'sum'), edd_miss=('edd_miss', 'sum')).reset_index()
    nz = lambda c: s[c].where(s[c] > 0)
    s['rto_pct'] = s.rto / nz('resolved')
    s['expected_rto_pct'] = s.e_rto / nz('resolved')
    s['o_e'] = s.rto / nz('e_rto')
    s['excess_rto'] = s.rto - s.e_rto
    s['rto_z'] = (s.rto - s.e_rto) / np.sqrt(nz('e_var'))
    s['extra_days_total'] = s.x_days
    s['extra_days_per_delivery'] = s.x_days / nz('sp_n')
    s['excess_lost_value'] = s.lostv - s.e_lostv
    s['speed_mean'] = s.sp_sum / nz('sp_n')
    s['transit_mean'] = s.tr_sum / nz('tr_n')
    s['same_day_pickup_am_pct'] = s.sdp_am / nz('picked_am')
    s['ndr_pct'] = s.ndr / nz('att')
    s['edd_miss_pct'] = s.edd_miss / nz('edd_known')
    return s

# ---------------------------------------------------------------- 1. scorecard with roll-up
pin = summ(F, ['pin', 'pay'])
mode_ = lambda s: s.mode().iat[0] if len(s.mode()) else None
meta = F.groupby(['pin', 'pay']).agg(
    city=('drop_city', mode_), state=('drop_state', mode_),
    zones=('zone', lambda s: ','.join(sorted(s.unique()))),
    facilities=('facility', lambda s: '; '.join(f'{k} {v:.0%}' for k, v in s.value_counts(normalize=True).head(3).items())),
    account_mix=('display', lambda s: '; '.join(f'{k} {v:.0%}' for k, v in s.value_counts(normalize=True).head(4).items())),
    main_facility=('facility', mode_), nearest_facility=('near_fac', 'first'),
    far_share=('ship_from', lambda s: s.eq('far').mean()),
    speed_p50=('speed', 'median'), speed_p90=('speed', lambda v: v.quantile(.9)),
    transit_p50=('transit', 'median')).reset_index()
pin = pin.merge(meta, on=['pin', 'pay'])
ff = F[F.ship_from == 'far'].groupby(['pin', 'pay']).facility.agg(lambda s: s.mode().iat[0]).rename('far_from_facility').reset_index()
pin = pin.merge(ff, on=['pin', 'pay'], how='left')
city = summ(F, ['drop_city', 'drop_state', 'pay']).rename(columns=lambda c: c if c in ('drop_city', 'drop_state', 'pay') else 'city_' + c)
state = summ(F, ['drop_state', 'pay']).rename(columns=lambda c: c if c in ('drop_state', 'pay') else 'state_' + c)
pin = pin.merge(city[['drop_city', 'drop_state', 'pay', 'city_resolved', 'city_rto_pct', 'city_o_e']], left_on=['city', 'state', 'pay'],
                right_on=['drop_city', 'drop_state', 'pay'], how='left').drop(columns=['drop_city', 'drop_state'])
pin = pin.merge(state[['drop_state', 'pay', 'state_resolved', 'state_rto_pct', 'state_o_e']], left_on=['state', 'pay'], right_on=['drop_state', 'pay'], how='left').drop(columns=['drop_state'])
pin['figure_level'] = np.where(pin.resolved >= MIN_PIN, 'pincode', np.where(pin.city_resolved >= MIN_PIN, 'city', 'state'))
pin['rto_pct_used'] = np.select([pin.figure_level == 'pincode', pin.figure_level == 'city'], [pin.rto_pct, pin.city_rto_pct], pin.state_rto_pct)
pin['o_e_used'] = np.select([pin.figure_level == 'pincode', pin.figure_level == 'city'], [pin.o_e, pin.city_o_e], pin.state_o_e)

# ---------------------------------------------------------------- 2. problem pincodes
pin['gap'] = pin.rto_pct - pin.expected_rto_pct
pin['rto_problem'] = (pin.resolved >= MIN_PIN) & (pin.rto_z >= 1.96) & (pin.o_e >= 1.25) & (pin.gap >= pin.pay.map(PRACT))
pin['delay_problem'] = (pin.resolved >= MIN_PIN) & (pin.extra_days_per_delivery >= DELAY_GAP) & (pin.sp_n >= MIN_PIN)
pin['lost_problem'] = (pin.resolved >= MIN_PIN) & (pin.lost >= 3) & (pin.excess_lost_value > 0) & (pin.lost / pin.resolved >= 0.01)
hh = summ(F, ['pin', 'pay', 'half'])
hp = hh.pivot_table(index=['pin', 'pay'], columns='half', values=['resolved', 'o_e', 'extra_days_per_delivery'])
hp.columns = [f'{a}_{b}' for a, b in hp.columns]; hp = hp.reset_index()
pin = pin.merge(hp, on=['pin', 'pay'], how='left')
both = (pin.resolved_H1 >= 15) & (pin.resolved_H2 >= 15)
pin['rto_stable'] = np.where(both, (pin.o_e_H1 > 1.1) & (pin.o_e_H2 > 1.1), np.nan)
pin['delay_stable'] = np.where(both, (pin.extra_days_per_delivery_H1 > 0.25) & (pin.extra_days_per_delivery_H2 > 0.25), np.nan)

# ---------------------------------------------------------------- 3a. near vs far warehouse per pin x pay
nf = summ(F[F.ship_from.isin(['near', 'far'])], ['pin', 'pay', 'ship_from'])
NF = {(r.pin, r.pay, r.ship_from): r for r in nf.itertuples()}

def near_far(p, pay, rto_harm, day_harm):
    n = NF.get((p, pay, 'near')); f = NF.get((p, pay, 'far'))
    out = {'near_resolved': 0, 'far_resolved': 0, 'near_rto_pct': np.nan, 'far_rto_pct': np.nan, 'near_speed_mean': np.nan,
           'far_speed_mean': np.nan, 'far_excess_rto_vs_near': 0.0, 'far_extra_days_vs_near': 0.0, 'near_is_problem': None,
           'far_warehouse': False, 'far_test': 'no far shipments'}
    if f is None: return out
    out.update(far_resolved=int(f.resolved), far_rto_pct=f.rto_pct, far_speed_mean=f.speed_mean)
    if n is None or n.resolved < NEAR_MIN:
        out['far_test'] = 'near warehouse has too few shipments to compare'
        if n is not None: out.update(near_resolved=int(n.resolved), near_rto_pct=n.rto_pct, near_speed_mean=n.speed_mean)
        return out
    out.update(near_resolved=int(n.resolved), near_rto_pct=n.rto_pct, near_speed_mean=n.speed_mean)
    ex_r = f.resolved * (f.rto_pct - n.rto_pct) if f.resolved else 0.0
    ex_d = f.sp_n * (f.speed_mean - n.speed_mean) if f.sp_n else 0.0
    out['far_excess_rto_vs_near'] = ex_r; out['far_extra_days_vs_near'] = ex_d
    near_bad = (n.o_e >= 1.25 and (n.rto_z or 0) >= 1.96 and (n.rto_pct - n.expected_rto_pct) >= PRACT[pay]) if rto_harm > 0 else \
               (n.extra_days_per_delivery or 0) >= DELAY_GAP
    out['near_is_problem'] = bool(near_bad)
    share = f.shipments / (f.shipments + n.shipments)
    big = (rto_harm > 0 and ex_r >= FAR_HARM * rto_harm) or (day_harm > 0 and ex_d >= FAR_HARM * day_harm)
    out['far_warehouse'] = bool(share >= FAR_SHARE and big and not near_bad)
    out['far_test'] = 'far-warehouse' if out['far_warehouse'] else ('near warehouse also a problem' if near_bad else 'far not the main cause')
    return out

# ---------------------------------------------------------------- 3b. courier or pincode? (inside one facility)
pa = summ(F, ['pin', 'pay', 'facility', 'account_code', 'group'])
pa_c = summ(F, ['drop_city', 'drop_state', 'pay', 'facility', 'account_code', 'group'])
pa_h = summ(F, ['pin', 'pay', 'facility', 'account_code', 'half'])
PA = {k: g for k, g in pa.groupby(['pin', 'pay', 'facility'])}
PAC = {k: g for k, g in pa_c.groupby(['drop_city', 'drop_state', 'pay', 'facility'])}
PAH = {k: g for k, g in pa_h.groupby(['pin', 'pay', 'facility'])}

def oe_diff_z(o1, e1, o2, e2):
    r1, r2 = o1 / e1, o2 / e2
    return (r1 - r2) / np.sqrt(max(o1, 1) / e1 ** 2 + max(o2, 1) / e2 ** 2)

prob = pin[pin.rto_problem | pin.delay_problem].copy()
res = []
for r in prob.itertuples():
    kind = 'RTO' if r.rto_problem else 'delay'
    nfx = near_far(r.pin, r.pay, max(r.excess_rto, 0) if kind == 'RTO' else 0, max(r.extra_days_total, 0) if kind == 'delay' else 0)
    fac = r.main_facility
    rows = PA.get((r.pin, r.pay, fac))
    main = rows.sort_values('shipments', ascending=False).iloc[0]
    grp = main.group; level = 'pincode, same facility'
    alts = rows[(rows.group == grp) & (rows.account_code != main.account_code) & (rows.resolved >= MIN_IND)]
    cmp_rows = rows
    if alts.empty:
        cr = PAC.get((r.city, r.state, r.pay, fac))
        if cr is not None:
            cr = cr[cr.group == grp]
            if len(cr[cr.resolved >= MIN_IND]) >= 2 and main.account_code in set(cr.account_code):
                level = 'city, same facility'; cmp_rows = cr
                main = cr[cr.account_code == main.account_code].iloc[0]
                alts = cr[(cr.account_code != main.account_code) & (cr.resolved >= MIN_IND)]
    alts = alts[alts.account_code.isin(ACTIVE)]
    best = None; verdict = None; lever = ''
    if kind == 'RTO':
        main_bad = main.resolved >= MIN_IND and main.e_rto > 0 and main.o_e >= 1.25
        cands = []
        for a in alts.itertuples():
            if a.e_rto <= 0: continue
            z = oe_diff_z(main.rto, main.e_rto, a.rto, a.e_rto)
            if z >= 1.96 and (main.o_e - a.o_e) * main.expected_rto_pct >= PRACT[r.pay] / 2:
                cands.append((a.o_e, a, z))
        if cands and main_bad:
            best = sorted(cands, key=lambda t: t[0])[0]; verdict = 'courier-specific'
        else:
            tested = cmp_rows[(cmp_rows.resolved >= MIN_IND) & (cmp_rows.group == grp)]
            verdict = ('pincode-wide' if len(tested) >= 2 and (tested.o_e >= 1.15).all() else
                       'unclear (alternatives not clearly better)' if len(tested) >= 2 else 'single account - cannot separate')
            lever = ('COD controls (pre-dispatch confirmation / partial prepaid / block repeat-RTO customers), address-quality checks'
                     if r.pay == 'COD' else 'address quality / customer contact; check NDR reasons')
    else:
        main_bad = main.sp_n >= MIN_IND and main.extra_days_per_delivery >= DELAY_GAP
        cands = []
        for a in alts.itertuples():
            if a.sp_n < MIN_IND: continue
            if main.speed_mean - a.speed_mean >= DELAY_GAP and (a.o_e <= max(main.o_e, 1.0) * 1.1 if a.e_rto > 0 and main.e_rto > 0 else True):
                cands.append((a.speed_mean, a, None))
        if cands and main_bad:
            best = sorted(cands, key=lambda t: t[0])[0]; verdict = 'courier-specific'
        else:
            tested = cmp_rows[(cmp_rows.sp_n >= MIN_IND) & (cmp_rows.group == grp)]
            verdict = 'pincode-wide' if len(tested) >= 2 else 'single account - cannot separate'
            lever = 'remote pincode: set customer EDD expectation; check hub/ODA status'
    stable = np.nan
    if best is not None and level.startswith('pincode'):
        h = PAH.get((r.pin, r.pay, fac)); ok = []
        for half in ('H1', 'H2'):
            m_ = h[(h.account_code == main.account_code) & (h.half == half)]
            a_ = h[(h.account_code == best[1].account_code) & (h.half == half)]
            if len(m_) and len(a_) and m_.resolved.iat[0] >= 10 and a_.resolved.iat[0] >= 10:
                ok.append((m_.o_e.iat[0] > a_.o_e.iat[0]) if kind == 'RTO' else (m_.speed_mean.iat[0] > a_.speed_mean.iat[0]))
        stable = all(ok) if len(ok) == 2 else np.nan
    fac_cl = FAC_CLUSTER.get(fac, fac); fac_cl = WEST_LABEL if fac_cl == 'West' else fac_cl
    far_fac = nfx['far_warehouse'] and fac_cl != r.nearest_facility
    primary = ('far-warehouse' if nfx['far_warehouse'] else
               'courier (same facility)' if verdict == 'courier-specific' else verdict)
    b = best[1] if best else None
    res.append({'pin': r.pin, 'pay': r.pay, 'problem': kind, 'primary_cause': primary, 'courier_test': verdict,
                'compared_at': level, 'group': grp, **nfx, 'main_facility_is_far': bool(fac_cl != r.nearest_facility),
                'main_account': disp(main.account_code), 'main_account_code': main.account_code, 'main_class': cls(main.account_code),
                'main_resolved': int(main.resolved), 'main_rto_pct': main.rto_pct, 'main_o_e': main.o_e,
                'main_speed_mean': main.speed_mean, 'main_same_day_pickup_am': main.same_day_pickup_am_pct,
                'better_account': disp(b.account_code) if b is not None else None,
                'better_account_code': b.account_code if b is not None else None,
                'better_class': cls(b.account_code) if b is not None else None,
                'better_resolved': int(b.resolved) if b is not None else None,
                'better_rto_pct': b.rto_pct if b is not None else None, 'better_o_e': b.o_e if b is not None else None,
                'better_speed_mean': b.speed_mean if b is not None else None,
                'better_same_day_pickup_am': b.same_day_pickup_am_pct if b is not None else None,
                'stable_both_halves_pair': stable,
                'likely_lever': ('ship from ' + str(r.nearest_facility) + ' (nearest warehouse) - stock / routing' if nfx['far_warehouse'] else lever),
                '_far_fac': far_fac})
C = pd.DataFrame(res)
PP = prob.merge(C, on=['pin', 'pay'], how='left')
PP['harm_rank_key'] = PP.excess_rto.clip(lower=0) + PP.extra_days_total.clip(lower=0) / 10 + PP.excess_lost_value.clip(lower=0) / 5000
PP = PP.sort_values('harm_rank_key', ascending=False)
cols = ['pin', 'pay', 'city', 'state', 'zones', 'main_facility', 'far_from_facility', 'nearest_facility', 'far_share', 'facilities',
        'account_mix', 'shipments', 'resolved', 'rto_pct', 'expected_rto_pct', 'o_e', 'excess_rto', 'rto_z', 'speed_mean', 'speed_p50',
        'extra_days_per_delivery', 'extra_days_total', 'transit_mean', 'same_day_pickup_am_pct', 'lost', 'excess_lost_value', 'ndr_pct',
        'edd_miss_pct', 'problem', 'rto_stable', 'delay_stable', 'primary_cause', 'far_test', 'near_resolved', 'far_resolved',
        'near_rto_pct', 'far_rto_pct', 'near_speed_mean', 'far_speed_mean', 'far_excess_rto_vs_near', 'far_extra_days_vs_near',
        'near_is_problem', 'main_facility_is_far', 'courier_test', 'compared_at', 'group', 'main_account', 'main_account_code',
        'main_class', 'main_resolved', 'main_rto_pct', 'main_o_e', 'main_speed_mean', 'main_same_day_pickup_am', 'better_account',
        'better_account_code', 'better_class', 'better_resolved', 'better_rto_pct', 'better_o_e', 'better_speed_mean',
        'better_same_day_pickup_am', 'stable_both_halves_pair', 'likely_lever']
PP[cols].to_csv(OUT + 'F_problem_pincodes.csv', index=False)

pin_out = ['pin', 'pay', 'city', 'state', 'zones', 'main_facility', 'nearest_facility', 'far_share', 'facilities',
           'account_mix', 'shipments', 'resolved', 'delivered', 'rto_pct', 'expected_rto_pct', 'o_e', 'excess_rto', 'rto_z', 'ndr_pct',
           'edd_miss_pct', 'speed_mean', 'speed_p50', 'speed_p90', 'extra_days_per_delivery', 'transit_mean', 'transit_p50',
           'same_day_pickup_am_pct', 'lost', 'excess_lost_value', 'figure_level', 'rto_pct_used', 'o_e_used', 'city_resolved',
           'city_rto_pct', 'state_resolved', 'state_rto_pct', 'rto_problem', 'delay_problem', 'lost_problem', 'rto_stable', 'delay_stable']
pin[pin_out].sort_values('shipments', ascending=False).to_csv(OUT + 'F_pincode_scorecard.csv', index=False)

# ---------------------------------------------------------------- 3c. far-warehouse sizing
FW = PP[PP.primary_cause == 'far-warehouse']
mon_fw = F[F.month.isin(REC) & (F.ship_from == 'far')].groupby(['pin', 'pay']).size().rename('far_n3').reset_index()
FW = FW.merge(mon_fw, on=['pin', 'pay'], how='left').fillna({'far_n3': 0})
fw_sets = FW.groupby(['pay', 'far_from_facility', 'nearest_facility', 'problem']).agg(
    pincodes=('pin', 'size'), far_shipments_12m=('far_resolved', 'sum'), far_shipments_per_month_SepNov=('far_n3', lambda s: round(s.sum() / 3, 1)),
    excess_rto_vs_near_12m=('far_excess_rto_vs_near', 'sum'), extra_days_vs_near_12m=('far_extra_days_vs_near', 'sum'),
    pins=('pin', lambda s: ','.join(sorted(s)))).reset_index().rename(columns={'far_from_facility': 'far_shipped_from (main)', 'nearest_facility': 'nearest_warehouse'})
fw_sets = fw_sets.sort_values('excess_rto_vs_near_12m', ascending=False)
fw_sets.to_csv(OUT + 'F_far_warehouse_sets.csv', index=False)
# network context: all pins with near and far shipments (not just problem pins)
ctx = nf.pivot_table(index=['pin', 'pay'], columns='ship_from', values=['resolved', 'rto', 'sp_n', 'sp_sum', 'shipments']).fillna(0)
ctx.columns = [f'{a}_{b}' for a, b in ctx.columns]; ctx = ctx.reset_index()
ok = (ctx.resolved_near >= NEAR_MIN) & (ctx.resolved_far > 0)
c2 = ctx[ok].copy()
c2['ex_rto'] = c2.resolved_far * (c2.rto_far / c2.resolved_far - c2.rto_near / c2.resolved_near)
c2['ex_days'] = np.where(c2.sp_n_far > 0, c2.sp_n_far * (c2.sp_sum_far / c2.sp_n_far.where(c2.sp_n_far > 0, 1) - c2.sp_sum_near / c2.sp_n_near.where(c2.sp_n_near > 0, 1)), 0)
far_all = {'far_shipments_12m_all_pins': int(ctx.shipments_far.sum()), 'far_share_all': ctx.shipments_far.sum() / (ctx.shipments_far.sum() + ctx.shipments_near.sum()),
           'far_shipments_with_near_comparison': int(c2.shipments_far.sum()), 'excess_rto_vs_near_all': c2.ex_rto.sum(), 'extra_days_vs_near_all': c2.ex_days.sum()}
pd.Series(far_all).to_csv(OUT + 'F_far_warehouse_network_context.csv', header=['value'])

# ---------------------------------------------------------------- 4. courier pincode sets (same facility, courier is the cause)
cs = PP[(PP.primary_cause == 'courier (same facility)') & ~(PP.stable_both_halves_pair == False)].copy()
sets = []; no_reach = []
REACH_PIN = F[F.delivered].groupby('account_code').pin.agg(set).to_dict()
mon = F[F.month.isin(REC)].groupby(['pin', 'pay', 'facility', 'account_code']).size().rename('n3').reset_index()
for key, g in cs.groupby(['problem', 'pay', 'group', 'main_facility', 'main_account_code', 'better_account_code']):
    kind, pay, grp, fac, fr, to = key
    reached = REACH_PIN.get(to, set())
    pins = sorted(p for p in g.pin.unique() if p in reached)
    miss = sorted(p for p in g.pin.unique() if p not in reached)
    if miss:
        no_reach.append({'problem': kind, 'pay': pay, 'facility': fac, 'from': disp(fr), 'from_account_code': fr, 'to': disp(to),
                         'to_account_code': to, 'pins_without_observed_reach': ','.join(miss)})
    if not pins: continue
    sub = F[F.pin.isin(pins) & (F.pay == pay) & (F.facility == fac)]
    A = sub[sub.account_code == fr]; B = sub[sub.account_code == to]
    if len(A) == 0 or len(B) == 0: continue
    sa = summ(A.assign(k=1), ['k']).iloc[0]; sbb = summ(B.assign(k=1), ['k']).iloc[0]
    st = []; hres = {}
    for half in ('H1', 'H2'):
        a_ = A[A.half == half]; b_ = B[B.half == half]
        if a_.resolved.sum() >= 30 and b_.resolved.sum() >= 30:
            xa = summ(a_.assign(k=1), ['k']).iloc[0]; xb = summ(b_.assign(k=1), ['k']).iloc[0]
            ok_ = bool(xa.o_e > xb.o_e if kind == 'RTO' else xa.speed_mean > xb.speed_mean)
            st.append(ok_); hres[half] = 'held' if ok_ else 'went the other way'
        else:
            hres[half] = 'too few shipments'
    stable = 'yes' if len(st) == 2 and all(st) else ('one half only' if len(st) == 1 and all(st) else ('no' if st else 'not testable'))
    held = [h_ for h_ in ('H1', 'H2') if hres[h_] == 'held']
    # head-to-head on common months, all metrics -> trade-off flag
    mc = monthly_counts(sub[sub.account_code.isin([fr, to])], ['account_code'])
    xa, xb, cm = common(mc, to, fr)
    cp = compare(xa, xb, pay) if len(cm) else {}
    worse = tradeoffs(cp, pay) if cp else []; better = gains(cp) if cp else []; pk = pickup_worse(cp) if cp else ''
    h = harm(cp, pay) if cp else np.nan
    per_month = mon[mon.pin.isin(pins) & (mon.pay == pay) & (mon.facility == fac) & (mon.account_code == fr)].n3.sum() / 3
    d_rto_pts = (sbb.o_e - sa.o_e) * sa.expected_rto_pct if sa.e_rto > 0 and sbb.e_rto > 0 else np.nan
    evidence = 'strong' if (stable == 'yes' and sa.resolved >= 100 and sbb.resolved >= 100) else 'indicative'
    bands = A.band.value_counts(normalize=True)
    sets.append({'problem': kind, 'pay': pay, 'service_group': grp, 'pickup_facility': fac,
                 'from': disp(fr), 'from_account_code': fr, 'to': disp(to), 'to_account_code': to,
                 'class_change': f"{cls(fr)} -> {cls(to)}", 'cross_class': cls(fr) != cls(to),
                 'win_type': 'trade-off' if worse else 'clean win', 'worse_metrics': '; '.join(worse), 'better_metrics': '; '.join(better),
                 'pickup_alert': (f"SLOWER PICKUP: {pk} (inside AWB->delivered speed)" if pk else ''),
                 'weighted_harm_score (neg = better)': h, 'common_months': len(cm),
                 'weight_bands (from mix)': '; '.join(f'{k} {v:.0%}' for k, v in bands.head(3).items()),
                 'pincode_count': len(pins), 'from_shipments_per_month_SepNov': round(per_month, 1),
                 'from_resolved_12m': int(sa.resolved), 'to_resolved_12m_same_pins': int(sbb.resolved),
                 'from_rto_pct': sa.rto_pct, 'to_rto_pct': sbb.rto_pct, 'from_o_e': sa.o_e, 'to_o_e': sbb.o_e,
                 'expected_rto_change_pts (mix-adjusted)': d_rto_pts,
                 'expected_rto_change_per_month': round(per_month * d_rto_pts, 1) if not np.isnan(d_rto_pts) else np.nan,
                 'from_speed_mean': sa.speed_mean, 'to_speed_mean': sbb.speed_mean, 'expected_speed_change_days': sbb.speed_mean - sa.speed_mean,
                 'expected_speed_change_days_per_month': round(per_month * (sbb.speed_mean - sa.speed_mean), 1),
                 'from_transit_mean (pickup->del)': sa.transit_mean, 'to_transit_mean (pickup->del)': sbb.transit_mean,
                 'from_same_day_pickup_am': sa.same_day_pickup_am_pct, 'to_same_day_pickup_am': sbb.same_day_pickup_am_pct,
                 'from_edd_miss_pct': sa.edd_miss_pct, 'to_edd_miss_pct': sbb.edd_miss_pct,
                 'stable_both_halves': stable, 'H1 (Dec-May)': hres['H1'], 'H2 (Jun-Nov)': hres['H2'],
                 'held_in_half': ','.join(held), 'evidence': evidence, 'from_active': fr in ACTIVE, 'to_active': to in ACTIVE,
                 'pincodes (comma-separated, for ClickPost)': ','.join(pins)})
S = pd.DataFrame(sets)
S['keep'] = (S.stable_both_halves == 'yes') & S.to_active & S.from_active      # recommended set
S['pilot_candidate'] = ~S.keep & (S.held_in_half.str.len() == 2) & S.to_active & S.from_active   # held in exactly one half
S['_rank'] = S['expected_rto_change_per_month'].fillna(0) + S['expected_speed_change_days_per_month'] / 10
S = S.sort_values(['keep', 'win_type', '_rank'], ascending=[False, True, True]).drop(columns='_rank')
S.to_csv(OUT + 'F_pincode_sets_proposed.csv', index=False)
S[S.win_type == 'clean win'].to_csv(OUT + 'F_pincode_sets_clean_wins.csv', index=False)
S[S.win_type == 'trade-off'].to_csv(OUT + 'F_pincode_sets_tradeoffs.csv', index=False)
S[S.keep].to_csv(OUT + 'F_pincode_sets_recommended.csv', index=False)
PIL = S[S.pilot_candidate].copy()
PIL.insert(0, 'pilot_note', [f"held in {r['held_in_half']} ({'Dec-May' if r['held_in_half'] == 'H1' else 'Jun-Nov'}); other half: "
                             f"{r['H2 (Jun-Nov)'] if r['held_in_half'] == 'H1' else r['H1 (Dec-May)']}" for _, r in PIL.iterrows()])
PIL.to_csv(OUT + 'F_pincode_sets_pilot_candidates.csv', index=False)
NR = pd.DataFrame(no_reach); NR.to_csv(OUT + 'F_moves_needing_reach_test.csv', index=False)

# ---------------------------------------------------------------- 5. allocation health per account (inside one facility)
pa2 = pa[pa.resolved >= MIN_IND].copy()
KG = ['pin', 'pay', 'facility', 'group']
pa2['n_accts_tested'] = pa2.groupby(KG).account_code.transform('size')
bm = pa2.loc[pa2.groupby(KG).o_e.idxmin(), KG + ['rto', 'e_rto', 'account_code']].rename(columns={'rto': 'b_rto_', 'e_rto': 'b_e_', 'account_code': 'best_acct'})
pa2 = pa2.merge(bm, on=KG, how='left')
pa2['z_vs_best'] = [oe_diff_z(r.rto, r.e_rto, r.b_rto_, r.b_e_) if (r.e_rto > 0 and r.b_e_ > 0 and r.account_code != r.best_acct) else 0
                    for r in pa2.itertuples()]
pa2['position'] = np.select(
    [pa2.n_accts_tested < 2, pa2.account_code == pa2.best_acct, pa2.z_vs_best < 1.96, pa2.rto_z < 1.96],
    ['only account tested', 'best', 'not clearly worse than best', 'acceptable (not worse than benchmark)'], 'worse option')
small = pa[pa.resolved < MIN_IND].groupby('account_code').shipments.sum()
H = pa2.pivot_table(index='account_code', columns='position', values='shipments', aggfunc='sum').fillna(0)
H['thin pincodes (<30 resolved)'] = small.reindex(H.index).fillna(0)
H = H.div(H.sum(axis=1), axis=0)
H['shipments_12m'] = pa.groupby('account_code').shipments.sum().reindex(H.index)
H['active'] = H.index.isin(ACTIVE)
H.insert(0, 'display', H.index.map(disp)); H.insert(1, 'service_class', H.index.map(cls))
if len(S):
    worst = S[S.keep].groupby('from_account_code').apply(lambda g: '; '.join(
        f"{r.pay} {r.pickup_facility}->{r.to} [{r.win_type}]: {r.pincode_count} pins, {r.expected_rto_change_per_month:+.1f} RTO/mo" for r in g.head(3).itertuples()))
    H['worst_pincode_sets'] = worst.reindex(H.index)
H.sort_values('shipments_12m', ascending=False).to_csv(OUT + 'F_account_allocation_health.csv')

# ---------------------------------------------------------------- Pareto
pos = pin[pin.excess_rto > 0].sort_values('excess_rto', ascending=False).copy()
pos['cum_excess_rto_share'] = pos.excess_rto.cumsum() / pos.excess_rto.sum()
pos['rank'] = np.arange(1, len(pos) + 1); pos['is_problem'] = pos.rto_problem
PCOL = ['rank', 'pin', 'pay', 'city', 'state', 'main_facility', 'nearest_facility', 'resolved', 'rto_pct', 'expected_rto_pct', 'excess_rto', 'cum_excess_rto_share', 'is_problem']
pos[PCOL].to_csv(OUT + 'F_pareto_excess_rto.csv', index=False)
posd = pin[pin.extra_days_total > 0].sort_values('extra_days_total', ascending=False).copy()
posd['cum_extra_days_share'] = posd.extra_days_total.cumsum() / posd.extra_days_total.sum()
posd['rank'] = np.arange(1, len(posd) + 1)
posd[['rank', 'pin', 'pay', 'city', 'state', 'main_facility', 'nearest_facility', 'delivered', 'speed_mean', 'extra_days_per_delivery',
      'extra_days_total', 'cum_extra_days_share', 'delay_problem']].to_csv(OUT + 'F_pareto_extra_days.csv', index=False)

# (report workbook removed in the app port; CSVs above are the outputs)

tot_ex = pin.excess_rto.clip(lower=0).sum()
print('pin x pay units', len(pin), 'with >=30 resolved', (pin.resolved >= MIN_PIN).sum())
print('RTO problems', pin.rto_problem.sum(), 'stable', (pin.rto_problem & (pin.rto_stable == 1)).sum(), 'delay problems', pin.delay_problem.sum())
print('excess RTO in RTO-problem pins', pin[pin.rto_problem].excess_rto.sum().round(0), 'of total positive excess', tot_ex.round(0))
for q in (.5, .8):
    print(f'pins holding {q:.0%} of excess RTO:', int((pos.cum_excess_rto_share <= q).sum() + 1), 'of', len(pos))
print(PP.groupby(['problem', 'primary_cause']).agg(n=('pin', 'size'), excess_rto=('excess_rto', 'sum'), extra_days=('extra_days_total', 'sum'),
      far_ex_rto=('far_excess_rto_vs_near', 'sum'), far_ex_days=('far_extra_days_vs_near', 'sum')).round(0))
print(PP.groupby(['problem', 'far_test']).size())
print('far-warehouse pins', len(FW), 'far shipments 12m', FW.far_resolved.sum(), 'per month', round(FW.far_n3.sum() / 3),
      'excess RTO vs near', round(FW.far_excess_rto_vs_near.sum()), 'extra days vs near', round(FW.far_extra_days_vs_near.sum()))
print('network context', {k: round(v, 3) if isinstance(v, float) else v for k, v in far_all.items()})
print(fw_sets.head(8)[['pay', 'far_shipped_from (main)', 'nearest_warehouse', 'problem', 'pincodes', 'far_shipments_per_month_SepNov', 'excess_rto_vs_near_12m', 'extra_days_vs_near_12m']].to_string())
print('sets', len(S), 'kept', S.keep.sum(), 'pilot', S.pilot_candidate.sum(), S.groupby(['keep', 'pilot_candidate', 'win_type']).size().to_dict())
print(PIL[['pilot_note', 'problem', 'pay', 'pickup_facility', 'from', 'to', 'win_type', 'pincode_count', 'from_shipments_per_month_SepNov', 'expected_rto_change_per_month', 'expected_speed_change_days']].to_string())
print(S[S.keep].head(12)[['problem', 'pay', 'pickup_facility', 'from', 'to', 'class_change', 'win_type', 'worse_metrics', 'pincode_count',
      'from_shipments_per_month_SepNov', 'expected_rto_change_per_month', 'expected_speed_change_days', 'evidence']].to_string())
