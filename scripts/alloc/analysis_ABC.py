# Ported from navigator_handoff/courier_allocation/discovery/analysis_ABC.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""C standards -> A account health -> B forward scorecard -> recommended priority per rule cell.
Window: AWBs created 1 Dec 2025 - 30 Nov 2026. Forward, B2C parcels (national / hyperlocal / heavy groups).
REFINEMENT RUN (16 Dec): speed = AWB created -> delivered; weights by payment; trade-off flag; pickup alert;
service class from -> to; display names (raw account_code kept alongside).
"""
import numpy as np, pandas as pd, os
from prep import agg_fwd, in_window, BAND_ORDER, two_prop_z
from engine import monthly_counts, compare, harm, common, tradeoffs, gains, pickup_worse, MIN_STRONG, MIN_IND
from cfg import CACHE, disp, cls, dc, PICKUP_ALERT, ACTIVE_SINCE

from paths import ENRICHED
d = pd.read_pickle(ENRICHED)
last_ship = d.groupby('account_code').created_ts.max()
ACTIVE = set(last_ship[last_ship >= pd.Timestamp(ACTIVE_SINCE)].index)
F = in_window(d[d.fwd & d.scope_b2c & d.group.isin(['national', 'hyperlocal', 'heavy'])])
F = F[F.zone.notna() & F.band.notna()]
from asof import REC  # last 3 full months
from paths import OUT; os.makedirs(OUT, exist_ok=True)

LOWER = ['rto_pct', 'lost_pct', 'ndr_pct', 'edd_miss_pct', 'speed_p50', 'speed_p90', 'transit_p50', 'transit_p90']
HIGHER = ['fasr', 'same_day_pickup_pct', 'same_day_pickup_am_pct', 'delivered_pct', 'speed_within3d_pct', 'within3d_pct']
STD_METRICS = LOWER + HIGHER

def wq(v, w, q):
    m = ~(np.isnan(v) | np.isnan(w)); v, w = v[m], w[m]
    if len(v) == 0: return np.nan
    o = np.argsort(v); v, w = v[o], w[o]; c = np.cumsum(w) / w.sum()
    return float(np.interp(q, c, v))

# ------------------------------------------------------------------ C. standards (unweighted quartiles of account x facility units)
units = agg_fwd(F, ['pay', 'zone', 'band', 'facility', 'account_code', 'group'])
U = units[units.resolved >= MIN_STRONG].copy()
pooled = agg_fwd(F, ['pay', 'zone', 'band'])
std_rows = []
for (pay, zone, band), _ in pooled.groupby(['pay', 'zone', 'band']):
    for level, sel in [('pay x zone x band', (U.pay == pay) & (U.zone == zone) & (U.band == band)),
                       ('pay x zone', (U.pay == pay) & (U.zone == zone)), ('pay', U.pay == pay)]:
        if sel.sum() >= 5: break
    u = U[sel]; w = np.ones(len(u))
    r = {'pay': pay, 'zone': zone, 'band': band, 'standard_level': level, 'units_used': int(sel.sum())}
    for m in STD_METRICS:
        v = u[m].values.astype(float)
        p25, p50, p75 = (wq(v, w, q) for q in (.25, .5, .75))
        if m in LOWER: r[f'{m}_good_max'], r[f'{m}_median'], r[f'{m}_replace_above'] = p25, p50, p75
        else: r[f'{m}_good_min'], r[f'{m}_median'], r[f'{m}_replace_below'] = p75, p50, p25
    pr = pooled[(pooled.pay == pay) & (pooled.zone == zone) & (pooled.band == band)].iloc[0]
    r['cell_rto_pct_all_accounts'] = pr.rto_pct; r['cell_speed_p50_all_accounts'] = pr.speed_p50; r['cell_resolved'] = int(pr.resolved)
    std_rows.append(r)
STD = pd.DataFrame(std_rows)
STD['band'] = pd.Categorical(STD.band, BAND_ORDER, ordered=True)
STD = STD.sort_values(['pay', 'zone', 'band'])
STD.to_csv(OUT + 'C_standards_by_pay_zone_band.csv', index=False)
STDD = {(r['pay'], r['zone'], r['band']): r for r in STD.to_dict('records')}

def classify(row, m):
    s = STDD.get((row['pay'], row['zone'], row['band']))
    if s is None or pd.isna(row[m]): return 'no data'
    if m in LOWER:
        return 'good' if row[m] <= s[f'{m}_good_max'] else ('acceptable' if row[m] <= s[f'{m}_replace_above'] else 'replace')
    return 'good' if row[m] >= s[f'{m}_good_min'] else ('acceptable' if row[m] >= s[f'{m}_replace_below'] else 'replace')

pooled_i = pooled.set_index(['pay', 'zone', 'band'])
for c, src in [('benchmark_rto', 'rto_pct'), ('benchmark_res', 'resolved'), ('benchmark_rtos', 'rto')]:
    units[c] = [pooled_i.loc[(p, z, b), src] for p, z, b in zip(units.pay, units.zone, units.band)]
for m in ['rto_pct', 'speed_p50', 'transit_p50', 'edd_miss_pct', 'fasr', 'ndr_pct', 'lost_pct', 'same_day_pickup_am_pct']:
    units[f'band_{m}'] = [classify(r, m) if r['resolved'] >= MIN_IND else 'thin' for r in units.to_dict('records')]
z = two_prop_z(units.rto, units.resolved, units.benchmark_rtos - units.rto, units.benchmark_res - units.resolved)
units['rto_z_vs_rest_of_cell'] = z
units.loc[(units.band_rto_pct == 'replace') & ~(z >= 1.96), 'band_rto_pct'] = 'acceptable (above P75, not significant)'
units['display'] = units.account_code.map(disp); units['service_class'] = units.account_code.map(cls)

# rules of thumb
rot = []
for acct, x in F.groupby('account_code'):
    if len(x) < 500: continue
    p = x[x.pickup_ts.notna()]; dl = x[x.delivered]; cd = x[x.zone.isin(['C', 'D'])]
    cdt = cd[cd.transit_cal.notna()]; cds = cd[cd.speed.notna()]
    rot.append({'display': disp(acct), 'account_code': acct, 'service_class': cls(acct), 'group': x.group.iat[0], 'active': acct in ACTIVE,
                'shipments': len(x), 'same_day_pickup_pct': p.pick_days.eq(0).mean(),
                'same_day_pickup_pct_AWB_before_12': p[p.am].pick_days.eq(0).mean(),
                'pickup_within_24h_pct': ((p.pickup_ts - p.created_ts).dt.total_seconds() <= 86400).mean(),
                'SDD_pct (delivered same day as AWB)': dl.c2d_days.eq(0).mean(),
                'NDD_pct (delivered by next day of AWB)': dl.c2d_days.le(1).mean(),
                'speed_p50 (AWB->delivered, d)': dl.speed.median(),
                'zoneCD_within_2d_of_AWB': cds.speed.le(2).mean() if len(cds) else np.nan,
                'zoneCD_within_3d_of_AWB': cds.speed.le(3).mean() if len(cds) else np.nan,
                'zoneCD_within_2d_of_pickup': cdt.transit_cal.le(2).mean() if len(cdt) else np.nan,
                'zoneCD_within_3d_of_pickup': cdt.transit_cal.le(3).mean() if len(cdt) else np.nan,
                'zoneCD_delivered': len(cds)})
ROT = pd.DataFrame(rot).sort_values('shipments', ascending=False)
ROT.to_csv(OUT + 'C_rules_of_thumb_by_account.csv', index=False)

# same-day pickup (AWB before 12:00) by facility x account -> pickup % on every recommendation + alert
pk = F[F.pickup_ts.notna() & F.am]
SDP = pk.groupby(['facility', 'account_code']).agg(picked_am=('awb', 'size'), sdp_am=('pick_days', lambda s: s.eq(0).mean())).reset_index()
SDP.assign(display=SDP.account_code.map(disp)).to_csv(OUT + 'C_same_day_pickup_by_facility_account.csv', index=False)
sdp_fa = SDP[SDP.picked_am >= 100].set_index(['facility', 'account_code']).sdp_am
sdp_a = pk.groupby('account_code').pick_days.apply(lambda s: s.eq(0).mean())
def pickup_pct(fac, acct):
    v = sdp_fa.get((fac, acct), np.nan)
    return (v, 'facility') if not pd.isna(v) else (sdp_a.get(acct, np.nan), 'account (all facilities)')

# ------------------------------------------------------------------ A. account health
acct_rows = []
for acct, x in F.groupby('account_code'):
    r = {'display': disp(acct), 'account_code': acct, 'service_class': cls(acct), 'group': x.group.iloc[0], 'active': acct in ACTIVE,
         'last_shipment': last_ship[acct].date(), 'shipments_12m': len(x), 'COD_share': x.pay.eq('COD').mean(),
         'pincodes_delivered': x[x.delivered].pin.nunique(),
         'zone_mix': '; '.join(f'{k} {v:.0%}' for k, v in x.zone.value_counts(normalize=True).items()),
         'band_mix': '; '.join(f'{k} {v:.0%}' for k, v in x.band.value_counts(normalize=True).head(4).items()),
         'facility_mix': '; '.join(f'{k} {v:.0%}' for k, v in x.facility.value_counts(normalize=True).head(4).items())}
    for pay in ['COD', 'Prepaid']:
        y = x[x.pay == pay]
        if len(y) == 0: continue
        m = agg_fwd(y.assign(k=1), ['k']).iloc[0]
        exp_rto = (y[y.resolved].set_index(['pay', 'zone', 'band']).index.map(pooled_i.rto_pct)).values.sum()
        r[f'{pay}_resolved'] = int(m.resolved)
        for k in ['rto_pct', 'speed_p50', 'speed_p90', 'transit_p50', 'fasr', 'ndr_pct', 'edd_miss_pct', 'lost_pct', 'same_day_pickup_pct', 'same_day_pickup_am_pct']:
            r[f'{pay}_{k}'] = m[k]
        r[f'{pay}_rto_expected_for_its_mix'] = exp_rto / m.resolved if m.resolved else np.nan
        r[f'{pay}_rto_vs_expected_pts'] = r[f'{pay}_rto_pct'] - r[f'{pay}_rto_expected_for_its_mix']
    uu = units[units.account_code == acct]
    for m in ['rto_pct', 'speed_p50', 'transit_p50', 'edd_miss_pct', 'fasr']:
        t = uu.groupby(f'band_{m}').resolved.sum(); t = t / t.sum()
        r[f'{m}: share good/acceptable/replace'] = ' / '.join(f"{t.get(k, 0):.0%}" for k in ['good', 'acceptable', 'replace'])
    acct_rows.append(r)
A = pd.DataFrame(acct_rows).sort_values('shipments_12m', ascending=False)
mon = d[d.fwd & d.scope_b2c].groupby(['account_code', 'month']).size().unstack('month').fillna(0).astype(int)
A = A.merge(mon, left_on='account_code', right_index=True, how='left')
A.to_csv(OUT + 'A_account_health.csv', index=False)

# ------------------------------------------------------------------ B. forward scorecard per rule cell
CELL = ['pay', 'zone', 'band', 'facility', 'group']
rec_vol = F[F.month.isin(REC)].groupby(CELL + ['account_code']).size().rename('shipments_SepNov').reset_index()
sc = units.merge(rec_vol, on=CELL + ['account_code'], how='left').fillna({'shipments_SepNov': 0})
sc['share_SepNov'] = sc.shipments_SepNov / sc.groupby(CELL).shipments_SepNov.transform('sum')
sc['active'] = sc.account_code.isin(ACTIVE)
sc['evidence'] = np.where(sc.resolved >= MIN_STRONG, 'strong', np.where(sc.resolved >= MIN_IND, 'indicative', 'thin (see roll-up)'))
sc['level'] = 'cell'
roll = agg_fwd(F, ['pay', 'zone', 'band', 'group', 'account_code']).assign(facility='All', level='roll-up pay x zone x band')
roll['active'] = roll.account_code.isin(ACTIVE); roll['display'] = roll.account_code.map(disp); roll['service_class'] = roll.account_code.map(cls)
SC = pd.concat([sc, roll], ignore_index=True)
SC['band'] = pd.Categorical(SC.band, BAND_ORDER, ordered=True)
SC = SC.sort_values(['group', 'pay', 'zone', 'band', 'facility', 'shipments'], ascending=[True, True, True, True, True, False])
keep = ['level', 'group', 'pay', 'zone', 'band', 'facility', 'display', 'account_code', 'service_class', 'active', 'shipments',
        'shipments_SepNov', 'share_SepNov', 'resolved', 'evidence', 'rto_pct', 'delivered_pct', 'lost_pct', 'fasr', 'ndr_pct',
        'ndr_recovered_pct', 'edd_miss_pct', 'same_day_pickup_pct', 'same_day_pickup_am_pct', 'speed_p50', 'speed_p90', 'speed_mean',
        'speed_within3d_pct', 'transit_p50', 'transit_p90', 'within3d_pct', 'sdd_pct', 'ndd_pct',
        'band_rto_pct', 'band_speed_p50', 'band_transit_p50', 'band_edd_miss_pct', 'band_fasr', 'band_same_day_pickup_am_pct', 'rto_z_vs_rest_of_cell']
SC[[c for c in keep if c in SC.columns]].to_csv(OUT + 'B_forward_scorecard.csv', index=False)

# ------------------------------------------------------------------ recommended priority per rule cell
roll_rate = roll.set_index(['pay', 'zone', 'band', 'group', 'account_code'])
MC_cell = monthly_counts(F, CELL + ['account_code'])
MC_roll = monthly_counts(F, ['pay', 'zone', 'band', 'group', 'account_code'])
reach = F[F.delivered].groupby('account_code').pin.agg(set)
cell_pins = F.groupby(CELL + ['pin']).size().rename('n').reset_index()
acct_cell_rate = units.set_index(CELL + ['account_code'])

def prioritise(mc, pay, incumbent):
    tot = mc.groupby('account_code').resolved.sum()
    cands = [a for a in tot.index if a in ACTIVE and tot[a] >= MIN_IND]
    if incumbent not in cands and incumbent in tot.index: cands.append(incumbent)
    rows = []
    for c in cands:
        if c == incumbent:
            rows.append({'account': c, 'harm': 0.0, 'common_months': None, 'cmp': {}, 'res_c': tot[c], 'res_i': tot[c], 'stable': None}); continue
        A_, B_, cm = common(mc, c, incumbent)
        if len(cm) == 0 or A_['resolved'] < MIN_IND or B_['resolved'] < MIN_IND: continue
        cp = compare(A_, B_, pay); h = harm(cp, pay)
        st = None
        if len(cm) >= 4:
            half = len(cm) // 2; hs = []
            for ms in (cm[:half], cm[half:]):
                a2, b2, _ = common(mc, c, incumbent, set(ms))
                hs.append(harm(compare(a2, b2, pay), pay) if a2['resolved'] >= 15 and b2['resolved'] >= 15 else np.nan)
            st = (not np.isnan(hs[0])) and (not np.isnan(hs[1])) and np.sign(hs[0]) == np.sign(hs[1]) == np.sign(h)
        rows.append({'account': c, 'harm': h, 'common_months': len(cm), 'cmp': cp, 'res_c': A_['resolved'], 'res_i': B_['resolved'], 'stable': st})
    return sorted(rows, key=lambda r: r['harm'])

out = []
RANKED_DUMP = []   # PASS 4: every candidate's harm per cell (output only; logic unchanged)
for key, g in sc.groupby(CELL):
    pay, zone, band, fac, grp = key
    vol = g.shipments_SepNov.sum()
    act = g[g.account_code.isin(ACTIVE)].sort_values('shipments_SepNov', ascending=False)
    if vol == 0 or act.empty or act.shipments_SepNov.iloc[0] == 0: continue
    incumbent = act.account_code.iloc[0]
    mc = MC_cell[(MC_cell.pay == pay) & (MC_cell.zone == zone) & (MC_cell.band == band) & (MC_cell.facility == fac) & (MC_cell.group == grp)]
    level = 'cell'
    ranked = prioritise(mc, pay, incumbent)
    if not [r for r in ranked if r['account'] != incumbent]:
        mc = MC_roll[(MC_roll.pay == pay) & (MC_roll.zone == zone) & (MC_roll.band == band) & (MC_roll.group == grp)]
        ranked = prioritise(mc, pay, incumbent); level = 'roll-up (all facilities)'
    RANKED_DUMP.append({'key': key, 'level': level, 'incumbent': incumbent, 'ranked': [
        {k: v for k, v in r.items() if k != 'cmp'} | {'tradeoffs': tradeoffs(r['cmp'], pay) if r['cmp'] else [],
         'gains': gains(r['cmp']) if r['cmp'] else [], 'pickup_worse': pickup_worse(r['cmp']) if r['cmp'] else ''} for r in ranked]})
    best = ranked[0] if ranked else None
    change = False; why = "keep: no account is clearly better than today's main account"; worse = []; pk_note = ''; worse_old = []
    if best and best['account'] != incumbent:
        cp = best['cmp']
        real_better = any(cp.get(m, (0, 0, False))[2] and cp[m][0] < 0 for m in ('rto', 'speed'))
        rto_worse = cp.get('rto', (0, 0, False))[2] and cp['rto'][0] > 0
        if best['harm'] <= -0.5 and real_better and not rto_worse:
            change = True; worse = tradeoffs(cp, pay); pk_note = pickup_worse(cp)
            worse_old = worse + ([pk_note] if pk_note else [])   # pass-2 rule, for the re-count
            why = f"move 1st to {dc(best['account'])}: " + ', '.join(gains(cp)) + (f"; WORSE: {', '.join(worse)}" if worse else '') + (f"; pickup: {pk_note}" if pk_note else '') + f" (head-to-head on {best['common_months']} common months)"
    order = ranked if change else [r for r in ranked if r['account'] == incumbent] + [r for r in ranked if r['account'] != incumbent]
    evidence = 'keep'
    if change:
        evidence = 'strong' if (best['res_c'] >= MIN_STRONG and best['res_i'] >= MIN_STRONG and best['stable'] and best['common_months'] >= 4) else 'indicative'
    first = order[0]['account'] if order else incumbent
    pins = cell_pins[(cell_pins.pay == pay) & (cell_pins.zone == zone) & (cell_pins.band == band) & (cell_pins.facility == fac) & (cell_pins.group == grp)]
    cov = pins[pins.pin.isin(reach.get(first, set()))].n.sum() / pins.n.sum() if len(pins) else np.nan
    cur = g[g.shipments_SepNov > 0].sort_values('shipments_SepNov', ascending=False)
    def rate(acct, col):
        try:
            return acct_cell_rate.loc[(pay, zone, band, fac, grp, acct), col] if level == 'cell' else roll_rate.loc[(pay, zone, band, grp, acct), col]
        except KeyError: return np.nan
    wavg = lambda col: np.nansum([rate(a, col) * s for a, s in zip(cur.account_code, cur.shipments_SepNov)]) / cur.shipments_SepNov.sum()
    cur_rto, cur_sp = wavg('rto_pct'), wavg('speed_mean')
    monthly = vol / 3
    moved = monthly * (cov if change else 0) * (1 - cur[cur.account_code == first].shipments_SepNov.sum() / vol)
    def lab(r):
        if r is None: return ''
        a = r['account']; pp, lvl = pickup_pct(fac, a)
        res = rate(a, 'resolved')
        return (f"{dc(a)}{'' if a in ACTIVE else ' [inactive]'} [RTO {rate(a, 'rto_pct'):.1%}, speed P50 {rate(a, 'speed_p50'):.1f}d, "
                f"same-day pickup {pp:.0%}, res {0 if pd.isna(res) else int(res)}]")
    o3 = order[:3] + [None] * (3 - len(order[:3]))
    p1 = pickup_pct(fac, first)[0]
    alert = (change and not pd.isna(p1) and p1 < PICKUP_ALERT)
    out.append({'group': grp, 'pay': pay, 'zone': zone, 'band': band, 'facility': fac, 'decided_at': level,
                'shipments_per_month_SepNov': round(monthly, 1),
                'today_main': disp(incumbent), 'today_main_account_code': incumbent, 'today_main_class': cls(incumbent),
                'today_mix_SepNov': '; '.join(f"{disp(a)} {s / vol:.0%}" for a, s in zip(cur.account_code, cur.shipments_SepNov)),
                'priority_1': lab(o3[0]), 'priority_2': lab(o3[1]), 'priority_3': lab(o3[2]),
                'priority_1_account_code': o3[0]['account'] if o3[0] else '', 'priority_2_account_code': o3[1]['account'] if o3[1] else '',
                'priority_3_account_code': o3[2]['account'] if o3[2] else '',
                'first_class': cls(first), 'class_change': f"{cls(incumbent)} -> {cls(first)}" if change else '',
                'cross_class': bool(change and cls(incumbent) != cls(first)),
                'change_vs_today': 'yes' if change else 'no', 'evidence': evidence,
                'win_type': ('trade-off' if worse else 'clean win') if change else '', 'worse_metrics': '; '.join(worse),
                'win_type_pass2_rule': ('trade-off' if worse_old else 'clean win') if change else '',
                'pickup_worse': pk_note,
                'first_same_day_pickup_am': p1,
                'pickup_alert': '; '.join(x for x in [
                    f"BELOW {PICKUP_ALERT:.0%}: {disp(first)} same-day pickup (AWB before 12:00) {p1:.0%} at {fac}" if alert else '',
                    f"SLOWER PICKUP: {pk_note} (already inside AWB->delivered speed, which still improves)" if (change and pk_note) else ''] if x),
                'reason': why, 'first_reach_coverage_of_cell': cov,
                'expected_shipments_moved_per_month': round(moved, 1),
                'expected_rto_change_per_month': round(moved * (rate(first, 'rto_pct') - cur_rto), 1) if change else 0.0,
                'expected_speed_change_days_on_moved': round(rate(first, 'speed_mean') - cur_sp, 2) if change else 0.0,
                'cell_rto_today_pct': cur_rto, 'cell_speed_mean_today': cur_sp})
P = pd.DataFrame(out)
P['band'] = pd.Categorical(P.band, BAND_ORDER, ordered=True)
P = P.sort_values(['group', 'pay', 'zone', 'band', 'facility'])
P.to_csv(OUT + 'B_recommended_priority.csv', index=False)
import pickle; pickle.dump(RANKED_DUMP, open(OUT + 'B_ranked_all.pkl', 'wb'))
# (report workbook removed in the app port; CSVs above are the outputs)
ch = P[P.change_vs_today == 'yes']
print('cells', len(P), 'changes', len(ch))
print(ch.groupby(['evidence', 'win_type']).agg(n=('pay', 'size'), vol=('shipments_per_month_SepNov', 'sum'), moved=('expected_shipments_moved_per_month', 'sum'),
      rto=('expected_rto_change_per_month', 'sum')).round(0))
print('pickup alerts', (ch.pickup_alert != '').sum(), 'cross-class', ch.cross_class.sum())
print('relabelled trade-off -> clean win', ((ch.win_type_pass2_rule == 'trade-off') & (ch.win_type == 'clean win')).sum())
print(ch.worse_metrics.str.split('; ').explode().str.split(' worse').str[0].value_counts())
