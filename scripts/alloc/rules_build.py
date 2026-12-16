# Ported from navigator_handoff/courier_allocation/discovery/pass4/rules_build.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""PASS 4 / R1 (+R4, R5 pieces): re-express the cell recommendations as ClickPost rules. The analysis is unchanged:
the inputs are the pass-3 cell results (B_recommended_priority_with_cost.csv) and every candidate's harm per cell
(B_ranked_all.pkl, dumped by analysis_ABC.py with no logic change).

Rule key = delivery_type x warehouse (pickup pincodes) x drop pincode list x weight cap (+ channel exclusions).
 - zone -> drop pincodes: the pincodes the warehouse shipped to in that zone over 12 months (each pincode in its usual zone).
 - band -> weight cap: 0-2 kg -> 2000, 2-5 kg -> 5000, 5-10 kg -> 10000, 10 kg+ -> 30000 (grams).
 - COD + Prepaid merged: per candidate, volume-weighted harm over the cells (harm vs each cell's current main account).
   If COD and Prepaid pick different P1s both are kept, and the merged winner is labelled.
 - groups (national / hyperlocal / heavy) are accounts' service groups, not parcel types: one ClickPost rule carries all of
   them. The group with most volume in the key sets P1; another group's own winner can only enter as a fallback (P2+).
 - cells sharing warehouse + P1..P3 are combined into one rule (adjacent weight caps first, then zones).
"""
import pickle, json, math
import numpy as np, pandas as pd
from p4_common import (CACHE, OUT, DISC, WH_PINS, WH_CODE, CAP_OF_BAND, CAPS, CAP_LABEL, cp_name, cp_label, disp, cls, dc,
                       wh_by_pin, CURRENT_RULES)
import os, sys
from p4_common import SLIM
from prep import in_window
from cfg import PICKUP_ALERT
from asof import ACTIVE_SINCE

P = pd.read_csv(OUT + 'B_recommended_priority_with_cost.csv')
RK = {tuple(r['key']): r for r in pickle.load(open(OUT + 'B_ranked_all.pkl', 'rb'))}
SC = pd.read_csv(OUT + 'B_forward_scorecard.csv')
E = pd.read_csv(OUT + 'E_landed_cost.csv')
SDP = pd.read_csv(OUT + 'C_same_day_pickup_by_facility_account.csv')
STD = pd.read_csv(OUT + 'C_standards_by_pay_zone_band.csv')
d = pd.read_pickle(SLIM)
last_ship = d.groupby('account_code').created_ts.max()
ACTIVE = set(last_ship[last_ship >= pd.Timestamp(ACTIVE_SINCE)].index)
F = in_window(d[d.fwd & d.scope_b2c & d.group.isin(['national', 'hyperlocal', 'heavy'])])
F = F[F.zone.notna() & F.band.notna()].copy()
F['wh'] = [wh_by_pin(p, c) for p, c in zip(F.ppin, F.facility)]
F['cap'] = F.band.map(CAP_OF_BAND)
from asof import REC  # last 3 full months

# ------------------------------------------------------------------ pincode universe per warehouse x zone (12 months)
pz = F.groupby(['facility', 'pin', 'zone']).size().rename('n').reset_index()
pz = pz.sort_values('n', ascending=False).drop_duplicates(['facility', 'pin'])            # each pincode in its usual zone
pin_zone = {(r.facility, r.pin): r.zone for r in pz.itertuples()}
pv = F.groupby(['facility', 'cap', 'pin']).size().rename('n12').reset_index()
pv['zone'] = [pin_zone.get((f, p)) for f, p in zip(pv.facility, pv.pin)]
reach = F[F.delivered].groupby('account_code').pin.agg(set).to_dict()

sc_cell = SC[SC.level == 'cell'].set_index(['group', 'pay', 'zone', 'band', 'facility', 'account_code'])
sc_roll = SC[SC.level != 'cell'].set_index(['group', 'pay', 'zone', 'band', 'account_code'])
lc = E.set_index(['account_code', 'pay', 'zone', 'band']).landed_cost_per_delivered
sdp_fa = SDP[SDP.picked_am >= 100].set_index(['facility', 'account_code']).sdp_am

def rate(g, pay, zone, band, fac, acct, col):
    for idx, key in [(sc_cell, (g, pay, zone, band, fac, acct)), (sc_roll, (g, pay, zone, band, acct))]:
        try:
            v = idx.loc[key, col]
            v = v.iloc[0] if isinstance(v, pd.Series) else v
            if not pd.isna(v): return float(v)
        except KeyError: pass
    return np.nan

def harm_in_cell(cell_key, acct):
    r = RK.get(cell_key)
    if r is None: return np.nan, None
    if acct == r['incumbent']: return 0.0, None
    for c in r['ranked']:
        if c['account'] == acct: return float(c['harm']), c
    return np.nan, None

P['cap'] = P.band.map(CAP_OF_BAND)
P['cell_key'] = list(zip(P.pay, P.zone, P.band, P.facility, P.group))
P['vol'] = P.shipments_per_month_SepNov
cur_vol = SC[SC.level == 'cell'].groupby(['facility', 'zone', 'band', 'group', 'account_code']).shipments_SepNov.sum()

# ------------------------------------------------------------------ 1. decide each key-group (facility x zone x cap x group)
kg_rows = []
for (fac, zone, cap, grp), g in P.groupby(['facility', 'zone', 'cap', 'group']):
    if g.vol.sum() <= 0: continue
    cv = cur_vol.loc[fac, zone].reset_index() if (fac, zone) in cur_vol.index.droplevel([2, 3, 4]) else None
    cv = cv[(cv.band.map(CAP_OF_BAND) == cap) & (cv.group == grp)].groupby('account_code').shipments_SepNov.sum() if cv is not None else pd.Series(dtype=float)
    cv = cv[cv > 0]
    if cv.empty: continue
    act = cv[cv.index.isin(ACTIVE)]
    incumbent = (act if len(act) else cv).sort_values(ascending=False).index[0]
    # candidates: incumbent + accounts some cell recommends (change) + every ranked active candidate (for P2..P4)
    backed = set(g[g.change_vs_today == 'yes'].priority_1_account_code.dropna())
    cands = {incumbent} | backed
    for ck in g.cell_key: cands |= {c['account'] for c in RK.get(ck, {'ranked': []})['ranked'] if c['account'] in ACTIVE}
    def merged(acct, rows):
        num = den = unr = 0.0
        for r in rows.itertuples():
            h, _ = harm_in_cell(r.cell_key, acct)
            if np.isnan(h): unr += r.vol; h = 0.0
            num += r.vol * h; den += r.vol
        return (num / den if den else np.nan), (unr / den if den else np.nan)
    score = {a: merged(a, g) for a in cands}
    rated = {a: s for a, s in score.items() if s[1] < 0.5 or a == incumbent}      # rated on at least half the key's volume
    p1_pool = {a: s for a, s in rated.items() if a == incumbent or a in backed}
    winner = min(p1_pool, key=lambda a: p1_pool[a][0])
    change = winner != incumbent and p1_pool[winner][0] < min(0.0, p1_pool[incumbent][0])
    if not change: winner = incumbent
    pay_pick = {}
    for pay in ['COD', 'Prepaid']:
        gp = g[g.pay == pay]
        if gp.vol.sum() <= 0: continue
        sp = {a: merged(a, gp)[0] for a in p1_pool}
        pay_pick[pay] = min(sp, key=sp.get) if sp else None
    rest = sorted([a for a in rated if a != winner and a in ACTIVE], key=lambda a: rated[a][0])
    kg_rows.append({'facility': fac, 'zone': zone, 'cap': cap, 'group': grp, 'vol_pm': g.vol.sum(), 'incumbent': incumbent,
                    'winner': winner, 'change': change, 'merged_harm_winner': score[winner][0], 'merged_harm_incumbent': score[incumbent][0],
                    'unrated_vol_share_winner': score[winner][1], 'rank_rest': rest, 'pay_pick': pay_pick,
                    'cells': list(g.cell_key)})
KG = pd.DataFrame(kg_rows)

# ------------------------------------------------------------------ 2. effects per key-group (reuse cell numbers where the cell chose the same P1)
def cell_effect(r, first):
    """Expected monthly effect of moving cell r's volume to account `first` (same formula as analysis_ABC / finalize)."""
    if r.change_vs_today == 'yes' and r.priority_1_account_code == first:
        return dict(moved=r.expected_shipments_moved_per_month, rto=r.expected_rto_change_per_month, days=r.expected_speed_days_per_month,
                    cost=r.expected_cost_change_per_month_rs if not pd.isna(r.expected_cost_change_per_month_rs) else 0.0,
                    tier=r.tier_effect_rs_pm, derived=False, worse=r.worse_metrics if isinstance(r.worse_metrics, str) else '',
                    alert=r.pickup_alert if isinstance(r.pickup_alert, str) else '', evidence=r.evidence, cost_known=not pd.isna(r.expected_cost_change_per_month_rs))
    pay, zone, band, fac, grp = r.cell_key
    vol = r.vol
    cur = cur_vol.get((fac, zone, band, grp)) if (fac, zone, band, grp) in cur_vol.index.droplevel(4) else None
    if cur is None or vol <= 0: return None
    cur = cur[cur > 0]
    if first in cur.index and cur.get(first, 0) / cur.sum() > 0.999: return None
    pins = F[(F.facility == fac) & (F.zone == zone) & (F.band == band) & (F.group == grp)].pin
    cov = pins.isin(reach.get(first, set())).mean() if len(pins) else 0
    moved = vol * cov * (1 - cur.get(first, 0) / cur.sum())
    wav = lambda col: np.nansum([rate(grp, pay, zone, band, fac, a, col) * s for a, s in cur.items()]) / cur.sum()
    rf, sf = rate(grp, pay, zone, band, fac, first, 'rto_pct'), rate(grp, pay, zone, band, fac, first, 'speed_mean')
    lf, lt = lc.get((first, pay, zone, band), np.nan), lc.get((r.today_main_account_code, pay, zone, band), np.nan)
    _, cand = harm_in_cell(r.cell_key, first)
    return dict(moved=moved, rto=moved * (rf - wav('rto_pct')) if not np.isnan(rf) else 0.0,
                days=moved * (sf - wav('speed_mean')) if not np.isnan(sf) else 0.0,
                cost=moved * (lf - lt) if not (np.isnan(lf) or np.isnan(lt)) else 0.0, tier=0.0, derived=True,
                worse='; '.join(cand['tradeoffs']) if cand else '', alert=cand['pickup_worse'] if cand else '',
                evidence='indicative', cost_known=not (np.isnan(lf) or np.isnan(lt)))

# ------------------------------------------------------------------ 3. one P-list per (facility, zone, cap): dominant group sets P1
rule_keys = []; CONFLICTS = []
for (fac, zone, cap), g in KG.groupby(['facility', 'zone', 'cap']):
    g = g.sort_values('vol_pm', ascending=False)
    dom = g.iloc[0]
    plist = [dom.winner] + [a for a in ([dom.incumbent] if dom.change else []) + dom.rank_rest if a != dom.winner]
    others = g.iloc[1:]
    fallback_change = [o for o in others.itertuples() if o.change and o.winner != plist[0]]
    # another group's own winner (where that group changes) enters right after P1; the largest such group ends up P2
    for o in sorted(fallback_change, key=lambda o: o.vol_pm):
        plist = [plist[0], o.winner] + [a for a in plist[1:] if a != o.winner]
    plist = [a for i, a in enumerate(plist) if a and a not in plist[:i] and a in ACTIVE][:4]
    today_plist = [dom.incumbent] + [o.incumbent for o in others.itertuples() if o.incumbent != dom.incumbent]
    change_p1 = bool(dom.change)
    change_p2 = bool(fallback_change)
    if not (change_p1 or change_p2): continue
    eff = {'moved': 0.0, 'rto': 0.0, 'days': 0.0, 'cost': 0.0, 'tier': 0.0, 'cost_known_moved': 0.0}
    worse, alerts, evid, derived = set(), set(), [], 0.0
    parts = []
    if change_p1: parts.append((dom, dom.winner))
    for o in fallback_change: parts.append((o, o.winner))
    for kgr, first in parts:
        for ck in kgr.cells:
            r = P[P.cell_key == ck].iloc[0]
            e = cell_effect(r, first)
            if not e or e['moved'] <= 0: continue
            for k in ['moved', 'rto', 'days', 'cost', 'tier']: eff[k] += e[k] if not pd.isna(e[k]) else 0
            if e['cost_known']: eff['cost_known_moved'] += e['moved']
            if e['worse']: worse |= set(x for x in e['worse'].split('; ') if x)
            if e['alert']: alerts |= set(x for x in e['alert'].split('; ') if x)
            evid.append((e['evidence'], e['moved']))
            if e['derived']: derived += e['moved']
    if eff['moved'] <= 0.5: continue
    if eff['rto'] > 0.5:   # merged COD+Prepaid rule raises RTO overall: not a win on both -> conflict, not a proposal
        CONFLICTS.append({'facility': fac, 'zone': zone, 'cap': cap, 'P1_proposed': plist[0], 'today_main': today_plist[0],
                          'cod_pick': dom.pay_pick.get('COD'), 'prepaid_pick': dom.pay_pick.get('Prepaid'), 'moved_pm': eff['moved'],
                          'rto_change_pm': eff['rto'], 'days_change_pm': eff['days'], 'cost_change_pm': eff['cost']})
        continue
    strong_share = sum(m for ev, m in evid if ev == 'strong') / sum(m for _, m in evid)
    pay_pick = dom.pay_pick
    disagree = len(set(v for v in pay_pick.values() if v)) > 1
    rule_keys.append({'facility': fac, 'zone': zone, 'cap': cap, 'dominant_group': dom.group, 'P': tuple(plist), 'today_P': tuple(today_plist),
                      'change_type': 'P1' if change_p1 else 'fallback order (P2)', 'vol_pm': g.vol_pm.sum(), **eff,
                      'derived_moved': derived, 'strong_share': strong_share, 'worse': '; '.join(sorted(worse)),
                      'alerts': '; '.join(sorted(alerts)),
                      'cod_pick': pay_pick.get('COD'), 'prepaid_pick': pay_pick.get('Prepaid'), 'cod_prepaid_disagree': disagree,
                      'merged_harm': dom.merged_harm_winner if change_p1 else np.nan,
                      'cross_class': cls(plist[0]) != cls(today_plist[0]) if change_p1 else (cls(plist[1]) != cls(today_plist[0]) if len(plist) > 1 else False)})
RKEYS = pd.DataFrame(rule_keys)
print('rule keys with a change', len(RKEYS), 'moved', RKEYS.moved.sum().round(0))

# ------------------------------------------------------------------ 4. combine: adjacent caps (same facility, zone, P1..P3), then zones
RKEYS['p3'] = RKEYS.P.map(lambda t: t[:3])
runs = []
for (fac, zone, p3, ct, cc), g in RKEYS.groupby(['facility', 'zone', 'p3', 'change_type', 'cross_class']):
    caps = sorted(g.cap)
    cur = [caps[0]]
    for c in caps[1:]:
        if CAPS.index(c) == CAPS.index(cur[-1]) + 1: cur.append(c)
        else: runs.append((fac, zone, p3, ct, cc, tuple(cur))); cur = [c]
    runs.append((fac, zone, p3, ct, cc, tuple(cur)))
RUN = []
for fac, zone, p3, ct, cc, caps in runs:
    g = RKEYS[(RKEYS.facility == fac) & (RKEYS.zone == zone) & (RKEYS.p3 == p3) & (RKEYS.cap.isin(caps)) & (RKEYS.change_type == ct)]
    RUN.append({'facility': fac, 'zone': zone, 'p3': p3, 'change_type': ct, 'cross_class': cc, 'caps': caps, 'rows': g})
rules = {}
for r in RUN:
    k = (r['facility'], r['p3'], r['change_type'], r['cross_class'], r['caps'])
    rules.setdefault(k, []).append(r)
print('rules after combining', len(rules))

# ------------------------------------------------------------------ 5. drop pincode lists (reach-filtered, trimmed to 95% of volume)
TRIM = 0.95
def pins_for(fac, zones, caps, p1):
    x = pv[(pv.facility == fac) & pv.zone.isin(zones) & pv.cap.isin(caps)].groupby('pin').n12.sum().sort_values(ascending=False)
    rch = reach.get(p1, set())
    ok = x[x.index.isin(rch)]; nr = x[~x.index.isin(rch)]
    cum = ok.cumsum() / ok.sum() if ok.sum() else ok
    keep = ok[(cum <= TRIM) | (cum.shift(1, fill_value=0) < TRIM)]
    return keep, ok, nr, x

LOW = {2000: 0, 5000: 2000, 10000: 5000, 30000: 10000}
import re
def summarise_worse(items):
    best = {}
    for w in items:
        m = re.match(r'(.+?) worse by ([\d.]+) (d|pt)', w)
        if not m: continue
        k = (m.group(1), m.group(3)); best[k] = max(best.get(k, 0), float(m.group(2)))
    return '; '.join(f"{k[0]} worse by up to {v:.1f} {k[1]}" for k, v in sorted(best.items()))
out, reach_test = [], []
for (fac, p3, ct, cc, caps), rr in rules.items():
    zones = sorted({r['zone'] for r in rr})
    rows = pd.concat([r['rows'] for r in rr])
    P_ = rows.P.iloc[rows.vol_pm.values.argmax()]
    keep, ok, nr, allp = pins_for(fac, zones, caps, P_[0])
    trim_factor = keep.sum() / ok.sum() if ok.sum() else 0
    tot = {k: rows[k].sum() * trim_factor for k in ['moved', 'rto', 'days', 'cost', 'tier', 'cost_known_moved', 'derived_moved']}
    strong_share = np.average(rows.strong_share, weights=rows.moved)
    evidence = 'strong' if strong_share >= 0.8 else ('mixed' if strong_share >= 0.3 else 'indicative')
    worse = summarise_worse([w for s_ in rows.worse for w in s_.split('; ') if w])
    alerts = '; '.join(sorted({w for s in rows.alerts for w in s.split('; ') if w}))
    p1 = P_[0]
    sdp = sdp_fa.get((fac, p1), np.nan)
    hold = (not np.isnan(sdp)) and sdp < 0.60
    below = (not np.isnan(sdp)) and sdp < PICKUP_ALERT
    alert_txt = '; '.join(x for x in [f"BELOW 50%: {disp(p1)} same-day pickup (AWB before 12:00) {sdp:.0%} at {fac}" if below else '',
                                      'SLOWER PICKUP (inside AWB->delivered speed)' if 'same-day pickup' in alerts else ''] if x)
    name = f"{disp(p1).split(' (')[0].replace(' ', '')}_{WH_CODE[fac]}_z{''.join(zones)}_{CAP_LABEL[caps[-1]]}" + ('' if ct == 'P1' else '_fallback')
    disagree = rows.cod_prepaid_disagree.any()
    cpd = '; '.join(sorted({f"{r.zone}/{CAP_LABEL[r.cap]}: COD -> {disp(r.cod_pick)}, Prepaid -> {disp(r.prepaid_pick)}" for r in rows.itertuples() if r.cod_prepaid_disagree}))
    for p in nr.index: reach_test.append({'rule_name': name, 'facility': fac, 'pincode': p, 'shipments_12m': int(nr[p]), 'P1': cp_name(p1)})
    out.append({
        'rule_name': name, 'kind': 'zone rule (new)', 'change': 'new P1' if ct == 'P1' else 'fallback order (P2)',
        'delivery_type': 'FORWARD', 'warehouse': fac, 'pickup_pincodes': ','.join(WH_PINS[fac]),
        'weight_min_g (exclusive)': LOW[caps[0]], 'weight_max_g': caps[-1], 'channel_exclusions': '',
        'zones (analysis only)': ''.join(zones), 'drop_pincodes': ','.join(keep.index), 'pincode_count': len(keep),
        'pincodes_reachable_all': len(ok), 'pincodes_need_reach_test': len(nr), 'list_volume_share_of_reachable': round(trim_factor, 3),
        'list_chars': len(','.join(keep.index)),
        **{f'P{i + 1}': cp_label(P_[i]) if i < len(P_) else '' for i in range(4)},
        **{f'P{i + 1}_account_code': P_[i] if i < len(P_) else '' for i in range(4)},
        'today_main': cp_label(rows.today_P.iloc[0][0]),
        'cross_class': bool(cc), 'class_change': f"{cls(rows.today_P.iloc[0][0])} -> {cls(p1)}" if ct == 'P1' else '',
        'evidence': evidence, 'strong_share_of_moved': round(strong_share, 2),
        'win_type': 'trade-off' if worse else 'clean win', 'worse_metrics': worse,
        'cod_prepaid_disagree': bool(disagree), 'cod_vs_prepaid': cpd,
        'shipments_per_month_in_key': round(rows.vol_pm.sum(), 1),
        'expected_moved_per_month': round(tot['moved'], 1), 'expected_rto_change_per_month': round(tot['rto'], 1),
        'expected_customer_days_change_per_month': round(tot['days'], 0), 'expected_cost_change_rs_pm (landed)': round(tot['cost'], 0),
        'tier_effect_rs_pm': round(tot['tier'], 0), 'cost_incl_tier_rs_pm': round(tot['cost'] + tot['tier'], 0),
        'moved_with_cost_known_share': round(tot['cost_known_moved'] / tot['moved'], 2) if tot['moved'] else np.nan,
        'moved_from_pay_cells_that_chose_another_P1': round(tot['derived_moved'], 1),
        'P1_same_day_pickup_am_at_wh': sdp, 'pickup_alert': alert_txt, 'hold_needs_courier_confirmation': bool(hold),
        'reason': ''})
R = pd.DataFrame(out)

# ------------------------------------------------------------------ 6. pincode-set rules (4 recommended + 8 pilot), above the zone rules
sets = []
for f_, lab in [('F_pincode_sets_recommended.csv', 'pincode set (recommended)'), ('F_pincode_sets_pilot_candidates.csv', 'pincode set (pilot candidate)')]:
    s = pd.read_csv(OUT + f_)
    for r in s.itertuples():
        fac = r.pickup_facility; p1, p2 = r.to_account_code, r.from_account_code
        pins = str(getattr(r, '_45') if False else s.loc[r.Index, 'pincodes (comma-separated, for ClickPost)'])
        e_from = E[(E.account_code == p2) & (E.pay == r.pay)]; e_to = E[(E.account_code == p1) & (E.pay == r.pay)]
        lf = np.average(e_to.landed_cost_per_delivered, weights=e_to.resolved) if len(e_to) else np.nan
        lt = np.average(e_from.landed_cost_per_delivered, weights=e_from.resolved) if len(e_from) else np.nan
        moved = r.from_shipments_per_month_SepNov
        sdp = sdp_fa.get((fac, p1), np.nan)
        sets.append({'rule_name': f"Set_{disp(p1).split(' (')[0].replace(' ', '')}_{WH_CODE[fac]}_{r.pay}_{r.problem}_{len(pins.split(','))}pins",
                     'kind': lab, 'change': 'new P1 for a pincode set', 'delivery_type': 'FORWARD', 'warehouse': fac,
                     'pickup_pincodes': ','.join(WH_PINS[fac]), 'weight_min_g (exclusive)': 0, 'weight_max_g': 10000, 'channel_exclusions': '',
                     'zones (analysis only)': '', 'drop_pincodes': pins, 'pincode_count': len(pins.split(',')), 'pincodes_reachable_all': len(pins.split(',')),
                     'pincodes_need_reach_test': 0, 'list_volume_share_of_reachable': 1.0, 'list_chars': len(pins),
                     'P1': cp_label(p1), 'P2': cp_label(p2), 'P3': '', 'P4': '', 'P1_account_code': p1, 'P2_account_code': p2, 'P3_account_code': '', 'P4_account_code': '',
                     'today_main': cp_label(p2), 'cross_class': bool(r.cross_class), 'class_change': r.class_change,
                     'evidence': ('pilot (held in ' + str(r.held_in_half) + ')') if 'pilot' in lab else r.evidence, 'strong_share_of_moved': np.nan,
                     'win_type': r.win_type, 'worse_metrics': r.worse_metrics if isinstance(r.worse_metrics, str) else '',
                     'cod_prepaid_disagree': False, 'cod_vs_prepaid': f"set found on {r.pay} parcels only; rule applies to both (no payment field)",
                     'shipments_per_month_in_key': moved, 'expected_moved_per_month': moved,
                     'expected_rto_change_per_month': r.expected_rto_change_per_month, 'expected_customer_days_change_per_month': round(r.expected_speed_change_days_per_month, 0),
                     'expected_cost_change_rs_pm (landed)': round(moved * (lf - lt), 0) if not (np.isnan(lf) or np.isnan(lt)) else np.nan,
                     'tier_effect_rs_pm': 0.0, 'cost_incl_tier_rs_pm': round(moved * (lf - lt), 0) if not (np.isnan(lf) or np.isnan(lt)) else np.nan,
                     'moved_with_cost_known_share': 1.0 if not (np.isnan(lf) or np.isnan(lt)) else 0.0, 'moved_from_pay_cells_that_chose_another_P1': 0.0,
                     'P1_same_day_pickup_am_at_wh': sdp, 'pickup_alert': r.pickup_alert if isinstance(r.pickup_alert, str) else '',
                     'hold_needs_courier_confirmation': bool((not np.isnan(sdp)) and sdp < 0.60),
                     'reason': f"{r.problem} pincodes: {dc(p2)} -> {dc(p1)}; {r.better_metrics}" + (f"; WORSE: {r.worse_metrics}" if isinstance(r.worse_metrics, str) and r.worse_metrics else '')})
S = pd.DataFrame(sets)
R['materiality'] = np.where(R.expected_moved_per_month >= 30, 'main', 'minor (<30 parcels/month)')
S['materiality'] = 'main'
ALL = pd.concat([S, R], ignore_index=True)
pickle.dump({'rules': ALL, 'rkeys': RKEYS, 'kg': KG, 'reach_test': pd.DataFrame(reach_test), 'conflicts': pd.DataFrame(CONFLICTS)}, open(OUT + 'R1_rules_stage.pkl', 'wb'))
print('conflicts', len(CONFLICTS)); print(pd.DataFrame(CONFLICTS).round(1).to_string())
print(ALL.groupby(['kind', 'materiality', 'evidence', 'win_type']).agg(n=('rule_name', 'size'), moved=('expected_moved_per_month', 'sum'),
      rto=('expected_rto_change_per_month', 'sum'), days=('expected_customer_days_change_per_month', 'sum'),
      cost=('expected_cost_change_rs_pm (landed)', 'sum'), tier=('tier_effect_rs_pm', 'sum')).round(0).to_string())
print('pincodes per rule: max', ALL.pincode_count.max(), 'median', ALL.pincode_count.median(), 'chars>5000', (ALL.list_chars > 5000).sum())
