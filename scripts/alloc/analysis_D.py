# Ported from navigator_handoff/courier_allocation/discovery/analysis_D.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""D. Reverse pickups: separate rule set. Cell = zone x weight band x return facility (drop city of the reverse AWB).
Repo definitions (api/logistics.js RVP block): RVP done = pickup_date present; pickup <= 2 days of creation;
delivery to warehouse <= 5 days of pickup.
REFINEMENT RUN (16 Dec): speed = AWB created -> delivered to warehouse ranks (pickup->delivered kept as transit_mean);
trade-off flag (any metric really worse); display names next to raw account_code.
"""
import numpy as np, pandas as pd, os
from prep import in_window, BAND_ORDER
from engine import compare, harm, common, tradeoffs, gains, MIN_STRONG, MIN_IND
from cfg import CACHE, disp, ACTIVE_SINCE

from paths import ENRICHED
d = pd.read_pickle(ENRICHED)
last_ship = d.groupby('account_code').created_ts.max()
ACTIVE = set(last_ship[last_ship >= pd.Timestamp(ACTIVE_SINCE)].index)
R = in_window(d[~d.fwd & d.scope_b2c & (d.account_code != 'Self Reverse')])
R = R.assign(zone=R.zone.fillna('unzoned'), band=R.band.fillna('unknown'))
from paths import OUT

REV_METRICS = {
    'pickup':  ('picked', 'shipments', -1, 0.03, 'prop'),
    'pick2d':  ('pick2', 'picked', -1, 0.05, 'prop'),
    'speed':   ('sp_sum', 'sp_n', +1, 0.5, 'mean'),      # AWB created -> delivered to warehouse
    'del5d':   ('del5', 'dl_after_pick', -1, 0.05, 'prop'),
    'lost':    ('lost_damaged', 'resolved', +1, 0.002, 'prop'),
}
REV_W = {'pickup': .45, 'pick2d': .25, 'speed': .15, 'del5d': .10, 'lost': .05}

def counts(x, keys):
    y = x.assign(picked=x.pickup_ts.notna(), pick2=x.pickup_ts.notna() & x.pick_days.le(2),
                 dl_after_pick=x.pickup_ts.notna() & x.delivery_ts.notna(),
                 del5=x.pickup_ts.notna() & x.delivery_ts.notna() & x.transit_cal.le(5),
                 tr_n=x.transit.notna(), tr_sum=x.transit.fillna(0), tr_sq=x.transit.fillna(0) ** 2,
                 sp_n=x.speed.notna(), sp_sum=x.speed.fillna(0), sp_sq=x.speed.fillna(0) ** 2,
                 canc=x.st.eq('Cancelled'))
    s = y.groupby(keys, dropna=False).agg(shipments=('awb', 'size'), picked=('picked', 'sum'), pick2=('pick2', 'sum'),
        dl_after_pick=('dl_after_pick', 'sum'), del5=('del5', 'sum'), tr_n=('tr_n', 'sum'), tr_sum=('tr_sum', 'sum'),
        tr_sq=('tr_sq', 'sum'), sp_n=('sp_n', 'sum'), sp_sum=('sp_sum', 'sum'), sp_sq=('sp_sq', 'sum'),
        speed_p50=('speed', 'median'), resolved=('resolved', 'sum'), delivered=('delivered', 'sum'), lost_damaged=('lost', 'sum'),
        cancelled=('canc', 'sum'), pick_days_p50=('pick_days', 'median'), transit_p50=('transit', 'median')).reset_index()
    s['pickup_success_pct'] = s.picked / s.shipments
    s['pickup_within_2d_pct'] = s.pick2 / s.picked.where(s.picked > 0)
    s['delivered_within_5d_of_pickup_pct'] = s.del5 / s.dl_after_pick.where(s.dl_after_pick > 0)
    s['cancelled_pct'] = s.cancelled / s.shipments
    s['lost_pct'] = s.lost_damaged / s.resolved.where(s.resolved > 0)
    s['transit_mean'] = s.tr_sum / s.tr_n.where(s.tr_n > 0)
    s['speed_mean'] = s.sp_sum / s.sp_n.where(s.sp_n > 0)
    return s

print(R.st.value_counts().to_dict())
# A-style account health (reverse)
acc = counts(R, ['account_code'])
acc['active'] = acc.account_code.isin(ACTIVE); acc.insert(0, 'display', acc.account_code.map(disp))
mix = R.groupby('account_code').agg(zone_mix=('zone', lambda s: '; '.join(f'{k} {v:.0%}' for k, v in s.value_counts(normalize=True).head(5).items())),
                                     facility_mix=('facility', lambda s: '; '.join(f'{k} {v:.0%}' for k, v in s.value_counts(normalize=True).head(4).items())),
                                     band_mix=('band', lambda s: '; '.join(f'{k} {v:.0%}' for k, v in s.value_counts(normalize=True).head(3).items())),
                                     pincodes=('pin', 'nunique'))
acc = acc.merge(mix, left_on='account_code', right_index=True).sort_values('shipments', ascending=False)
mon = d[~d.fwd].groupby(['account_code', 'month']).size().unstack('month').fillna(0).astype(int)
acc = acc.merge(mon, left_on='account_code', right_index=True, how='left')

# C-style standards (reverse) from account x zone x band x facility units with >= 100 shipments
CELL = ['zone', 'band', 'facility']
units = counts(R, CELL + ['account_code'])
U = units[units.shipments >= MIN_STRONG]
def wq(v, w, q):
    m = ~(np.isnan(v) | np.isnan(w)); v, w = v[m], w[m]
    if not len(v): return np.nan
    o = np.argsort(v); v, w = v[o], w[o]; c = np.cumsum(w) / w.sum(); return float(np.interp(q, c, v))
std = []
for zone in sorted(R.zone.unique()):
    u = U[U.zone == zone] if (U.zone == zone).sum() >= 5 else U
    w = u.shipments.values.astype(float)
    r = {'zone': zone, 'units_used': len(u)}
    for m in ['pickup_success_pct', 'pickup_within_2d_pct', 'delivered_within_5d_of_pickup_pct']:
        r[f'{m}_good_min'] = wq(u[m].values.astype(float), w, .75); r[f'{m}_median'] = wq(u[m].values.astype(float), w, .5)
        r[f'{m}_replace_below'] = wq(u[m].values.astype(float), w, .25)
    for m in ['speed_mean', 'transit_mean', 'lost_pct']:
        r[f'{m}_good_max'] = wq(u[m].values.astype(float), w, .25); r[f'{m}_median'] = wq(u[m].values.astype(float), w, .5)
        r[f'{m}_replace_above'] = wq(u[m].values.astype(float), w, .75)
    std.append(r)
STD = pd.DataFrame(std)

# B-style scorecard + priority
from asof import REC  # last 3 full months
rv = R[R.month.isin(REC)].groupby(CELL + ['account_code']).size().rename('shipments_SepNov').reset_index()
sc = units.merge(rv, on=CELL + ['account_code'], how='left').fillna({'shipments_SepNov': 0})
sc['share_SepNov'] = sc.shipments_SepNov / sc.groupby(CELL).shipments_SepNov.transform('sum')
sc['active'] = sc.account_code.isin(ACTIVE); sc.insert(3, 'display', sc.account_code.map(disp))
MC = counts(R, CELL + ['account_code', 'month'])
MCr = counts(R, ['zone', 'band', 'account_code', 'month'])
unit_i = units.set_index(CELL + ['account_code']); roll = counts(R, ['zone', 'band', 'account_code']).set_index(['zone', 'band', 'account_code'])

out = []
for key, g in sc.groupby(CELL):
    zone, band, fac = key
    vol = g.shipments_SepNov.sum()
    act = g[g.account_code.isin(ACTIVE)].sort_values('shipments_SepNov', ascending=False)
    if vol == 0 or act.empty or act.shipments_SepNov.iloc[0] == 0: continue
    inc = act.account_code.iloc[0]
    level = 'cell'
    for attempt in (0, 1):
        mc = MC[(MC.zone == zone) & (MC.band == band) & (MC.facility == fac)] if attempt == 0 else MCr[(MCr.zone == zone) & (MCr.band == band)]
        mc = mc.drop(columns=[c for c in ('zone', 'band', 'facility') if c in mc.columns])
        tot = mc.groupby('account_code').shipments.sum()
        cands = [a for a in tot.index if a in ACTIVE and tot[a] >= MIN_IND and a != inc]
        ranked = []
        for c in cands:
            A_, B_, cm = common(mc, c, inc)
            if len(cm) == 0 or A_['shipments'] < MIN_IND or B_['shipments'] < MIN_IND: continue
            cp = compare(A_, B_, 'Prepaid', REV_METRICS); h = harm(cp, 'Prepaid', REV_METRICS, REV_W)
            ranked.append((h, c, cp, len(cm), A_['shipments'], B_['shipments']))
        if ranked or attempt == 1: break
        level = 'roll-up (all facilities)'
    ranked.sort()
    change = False; why = 'keep'; worse = []
    if ranked and ranked[0][0] <= -0.5:
        h, c, cp, ncm, na, nb = ranked[0]
        if any(cp[m][2] and cp[m][0] < 0 for m in ('pickup', 'pick2d')) and not (cp['pickup'][2] and cp['pickup'][0] > 0):
            change = True; worse = tradeoffs(cp, 'Prepaid', REV_METRICS)
            why = f"move 1st to {disp(c)}: " + ', '.join(gains(cp, REV_METRICS)) + (f"; WORSE: {', '.join(worse)}" if worse else '') + f" ({ncm} common months)"
    order = ([r[1] for r in ranked[:1]] + [inc] + [r[1] for r in ranked[1:]]) if change else [inc] + [r[1] for r in ranked]
    def lab(a):
        try:
            u = unit_i.loc[(zone, band, fac, a)] if level == 'cell' else roll.loc[(zone, band, a)]
            return f"{disp(a)} [pickup {u.pickup_success_pct:.0%}, <=2d {u.pickup_within_2d_pct:.0%}, speed {u.speed_mean:.1f}d, n {int(u.shipments)}]"
        except KeyError: return disp(a)
    o = order[:3] + [None] * (3 - len(order[:3]))
    strong = change and ranked[0][4] >= MIN_STRONG and ranked[0][5] >= MIN_STRONG and ranked[0][3] >= 4
    out.append({'zone': zone, 'band': band, 'return_facility': fac, 'decided_at': level, 'shipments_per_month_SepNov': round(vol / 3, 1),
                'today_main_account': disp(inc), 'today_main_account_code': inc,
                'today_mix_SepNov': '; '.join(f"{disp(a)} {s / vol:.0%}" for a, s in zip(act.account_code, act.shipments_SepNov) if s > 0),
                'priority_1': lab(o[0]) if o[0] else '', 'priority_2': lab(o[1]) if o[1] else '', 'priority_3': lab(o[2]) if o[2] else '',
                'priority_1_account_code': o[0] or '', 'priority_2_account_code': o[1] or '', 'priority_3_account_code': o[2] or '',
                'win_type': ('trade-off' if worse else 'clean win') if change else '', 'worse_metrics': '; '.join(worse),
                'change_vs_today': 'yes' if change else 'no', 'evidence': ('strong' if strong else 'indicative') if change else 'keep', 'reason': why})
P = pd.DataFrame(out)

# pincode depth for reverse (key part): pickup failure by pincode
pp = counts(R, ['pin']).merge(R.groupby('pin').agg(city=('drop_city', 'first')), left_on='pin', right_index=True)
pk = R.groupby('pin').agg(pickup_city=('pickup_city', lambda s: s.mode().iat[0]), state=('pickup_state', lambda s: s.mode().iat[0]),
                          accounts=('account_code', lambda s: '; '.join(f'{k} {v:.0%}' for k, v in s.value_counts(normalize=True).head(3).items())))
pp = counts(R.assign(pin_cust=R.ppin), ['pin_cust']).rename(columns={'pin_cust': 'customer_pincode'})
pm = R.groupby('ppin').agg(customer_city=('pickup_city', lambda s: s.mode().iat[0]),
                           accounts=('display', lambda s: '; '.join(f'{k} {v:.0%}' for k, v in s.value_counts(normalize=True).head(3).items())))
pp = pp.merge(pm, left_on='customer_pincode', right_index=True)
overall = R.pickup_ts.notna().mean()
pp['expected_failed'] = pp.shipments * (1 - overall)
pp['excess_failed_pickups'] = (pp.shipments - pp.picked) - pp.expected_failed
pp = pp[pp.shipments >= MIN_IND].sort_values('excess_failed_pickups', ascending=False)

# (report workbook removed in the app port; CSVs above are the outputs)
P.to_csv(OUT + 'D_reverse_priority.csv', index=False); acc.to_csv(OUT + 'D_reverse_account_health.csv', index=False)
STD.to_csv(OUT + 'D_reverse_standards.csv', index=False); pp.to_csv(OUT + 'D_reverse_customer_pincodes.csv', index=False)
pd.set_option('display.width', 250)
print(acc[['display', 'active', 'shipments', 'pickup_success_pct', 'pickup_within_2d_pct', 'speed_mean', 'transit_mean', 'delivered_within_5d_of_pickup_pct', 'cancelled_pct', 'lost_pct']].head(12).to_string())
print(P.groupby(['change_vs_today', 'evidence', 'win_type']).shipments_per_month_SepNov.agg(['size', 'sum']))
print(P[P.change_vs_today == 'yes'].sort_values('shipments_per_month_SepNov', ascending=False).head(8)[['zone', 'band', 'return_facility', 'shipments_per_month_SepNov', 'today_main_account', 'priority_1', 'reason']].to_string())
