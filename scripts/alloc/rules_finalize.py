# Ported from navigator_handoff/courier_allocation/discovery/pass4/rules_finalize.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""PASS 4: finish the rule proposals.
 - channel exclusions (as live rule #4), contract cost beside landed cost, tier effect restated on the gross-ledger finding (R3)
 - overlap check + suggested order (first match wins), edits vs the live rules seen on the screenshots (R1 output 2, R5)
 - P2/P3 check against the standard, daily view per warehouse x account, peak vs normal, pickup hold (R5)
 - reverse rules (same treatment, separate set)
Writes: rule_proposals.csv, rule_proposals_pilot.csv, rule_proposals_reverse.csv, rule_edits_vs_current.csv,
        rule_cod_prepaid_conflicts.csv, rule_reach_test_pincodes.csv, peak_vs_normal_accounts.csv, this_week_actions.csv,
        out_analysis/R5_*.csv
"""
import pickle, json, re, os, sys
import numpy as np, pandas as pd
from p4_common import (CACHE, OUT, DISC, WH_PINS, WH_CODE, CAP_OF_BAND, CAP_LABEL, cp_name, cp_label, disp, cls, dc, wh_by_pin,
                       CURRENT_RULES, ACTIVE_PINS)
from p4_common import SLIM, CFG_DIR
from asof import ACTIVE_SINCE, REC, LAST_M
from rates import contract_cost, tier_discount_pct
from prep import in_window

ST = pickle.load(open(OUT + 'R1_rules_stage.pkl', 'rb'))
R = ST['rules'].copy()
CFGJ = json.load(open(os.path.join(CFG_DIR, 'alloc_config.json'), encoding='utf8'))
PEAK_DATES = CFGJ.get('peak_dates', [])
EXCL = ['AMAZON_API_NEW', 'AMAZON_EASYSHIP_SELFSHIP']
d = pd.read_pickle(SLIM)
last_ship = d.groupby('account_code').created_ts.max()
ACTIVE = set(last_ship[last_ship >= pd.Timestamp(ACTIVE_SINCE)].index)
F = in_window(d[d.fwd & d.scope_b2c & d.group.isin(['national', 'hyperlocal', 'heavy'])])
F = F[F.zone.notna() & F.band.notna()].copy()
F['wh'] = [wh_by_pin(p, c) for p, c in zip(F.ppin, F.facility)]
SN = F[F.month.isin(REC)]

def rule_parcels(r, x=SN):
    pins = set(str(r['drop_pincodes']).split(','))
    m = x.wh.eq(r['warehouse']) & x.pin.isin(pins) & x.weight_g.gt(r['weight_min_g (exclusive)']) & x.weight_g.le(r['weight_max_g'])
    return x[m]

# ------------------------------------------------------------------ 1. channel exclusion share + contract cost
nov = d[d.fwd & d.month.eq(LAST_M)]
vol_now = {'Delhivery NDD': int((nov.account_code == 'Delhivery NDD').sum()),
           'test': int(nov.courier_partner.str.lower().str.contains('shadowfax', na=False).sum()), 'SKYE Air': 0}
net_in = {k: 0.0 for k in vol_now}
main = R.materiality.eq('main') & ~R.kind.str.contains('pilot')
for _, r in R[main].iterrows():
    newacct = r.P1_account_code if r.change.startswith('new P1') else r.P2_account_code
    oldacct = r.today_main.split(' - ')[1].split(' [')[0] if ' - ' in r.today_main else ''
    for k in net_in:
        grp = ['test', 'Shadofax_NDD_Large'] if k == 'test' else [k]
        if newacct in grp: net_in[k] += r.expected_moved_per_month
        if oldacct in grp: net_in[k] -= r.expected_moved_per_month
amz, c_new, c_old, c_n = [], [], [], []
for _, r in R.iterrows():
    x = rule_parcels(r)
    amz.append(x.channel_name.isin(EXCL).mean() if len(x) else 0.0)
    y = x[~x.channel_name.isin(EXCL)]
    y = y.sample(min(len(y), 3000), random_state=1) if len(y) else y
    newacct = r.P1_account_code if r.change.startswith('new P1') or 'set' in r.change else r.P2_account_code
    oldacct = r.today_main.split(' - ', 1)[1].split(' [')[0] if ' - ' in r.today_main else ''
    def avgc(acct):
        if not acct: return np.nan
        v = vol_now.get('test' if acct in ('test',) else acct)
        if v is not None: v = v + net_in.get('test' if acct == 'test' else acct, 0)
        vals = [contract_cost(acct, p, z, w, iv, monthly_volume=v)['forward'] for p, z, w, iv in zip(y.pay, y.zone, y.weight_g, y.invoice_value)]
        vals = [v_ for v_ in vals if v_ is not None]
        return np.mean(vals) if len(vals) >= max(10, 0.5 * len(y)) else np.nan
    c_new.append(avgc(newacct)); c_old.append(avgc(oldacct)); c_n.append(len(y))
R['amazon_selfship_share_excluded'] = np.round(amz, 3)
R['channel_exclusions'] = np.where(R.kind.str.contains('zone|set'), 'AMAZON_API_NEW,AMAZON_EASYSHIP_SELFSHIP', '')
for c in ['expected_moved_per_month', 'expected_rto_change_per_month', 'expected_customer_days_change_per_month',
          'expected_cost_change_rs_pm (landed)', 'tier_effect_rs_pm', 'cost_incl_tier_rs_pm']:
    R[c] = (R[c] * (1 - R.amazon_selfship_share_excluded)).round(1)
R['contract_fwd_per_parcel_new'] = np.round(c_new, 1); R['contract_fwd_per_parcel_today'] = np.round(c_old, 1)
R['contract_cost_change_rs_pm (fwd only, approx zones)'] = (R.expected_moved_per_month * (R.contract_fwd_per_parcel_new - R.contract_fwd_per_parcel_today)).round(0)

# ------------------------------------------------------------------ 2. tier effect restated (R3: invoice lines are BEFORE the volume discount)
E = pd.read_csv(OUT + 'E_landed_cost.csv')
TG = {'Shadowfax': (['test', 'Shadofax_NDD_Large'], [[10000, 5], [15000, 10]], 'test'),
      'Delhivery NDD': (['Delhivery NDD'], [[15000, 2], [30000, 4]], 'Delhivery NDD')}
tier_rows = []; R['tier_effect_rs_pm'] = 0.0
for name, (accts, tiers, key) in TG.items():
    e = E[E.account_code.isin(accts)]; gross = np.average(e.fwd_avg, weights=e.fwd_n)
    cur = tier_discount_pct(tiers, vol_now[key])
    prev = 0.0
    for scen, sel in [('main rules, strong + mixed', R.evidence.isin(['strong', 'mixed'])), ('all main rules', pd.Series(True, index=R.index))]:
        x = R[main & sel]
        into = x[x.apply(lambda r: (r.P1_account_code if r.change.startswith('new P1') or 'set' in r.change else r.P2_account_code) in accts, axis=1)]
        out_ = x[x.today_main.str.contains('|'.join(re.escape(' - ' + a + ' [') for a in accts))]
        net = into.expected_moved_per_month.sum() - out_.expected_moved_per_month.sum()
        vol = vol_now[key] + net; new = tier_discount_pct(tiers, vol)
        eff = -vol * gross * (new - cur) / 100
        nxt = [t for t, p in tiers if t > vol]
        tier_rows.append({'tier_account': name, 'scenario': scen, 'Nov_volume': vol_now[key], 'net_moved_in_pm': round(net), 'new_volume': round(vol),
                          'tier_now_pct': cur, 'tier_new_pct': new, 'fwd_cost_ledger_gross_rs': round(gross, 1),
                          'tier_effect_rs_pm': round(eff), 'pass3_figure_rs_pm': None, 'short_of_next_tier': (nxt[0] - round(vol)) if nxt else 0,
                          'value_if_next_tier_reached_rs_pm': round(-max(vol, nxt[0]) * gross * (tier_discount_pct(tiers, nxt[0]) - cur) / 100) if nxt else 0,
                          'basis': 'ledger lines are BEFORE the volume discount (rate_vs_ledger): effect = new volume x ledger cost x (new% - current%)'})
        inc = eff - prev; prev = eff
        tgt = into[into.index.isin(R[main & (R.evidence.isin(['strong', 'mixed']) if scen.startswith('main rules, strong') else ~R.evidence.isin(['strong', 'mixed']))].index)]
        if inc and len(tgt): R.loc[tgt.index, 'tier_effect_rs_pm'] += inc * tgt.expected_moved_per_month / tgt.expected_moved_per_month.sum()
TIERS = pd.DataFrame(tier_rows)
p3 = pd.read_csv(OUT + 'E_tier_effect.csv')
TIERS['pass3_figure_rs_pm'] = [p3[(p3.tier_account == t)].tier_effect_rs_per_month.iloc[0 if 'strong' in s else 1] for t, s in zip(TIERS.tier_account, TIERS.scenario)]
TIERS.to_csv(OUT + 'R3_tier_effect_restated.csv', index=False)
R['tier_effect_rs_pm'] = R.tier_effect_rs_pm.round(0)
R['cost_incl_tier_rs_pm'] = (R['expected_cost_change_rs_pm (landed)'].fillna(0) + R.tier_effect_rs_pm).round(0)
# best cost: ledger landed where it exists; the contract fills the moved share that has no ledger history (use a)
ks = R.moved_with_cost_known_share.fillna(0).clip(0, 1)
cc = R['contract_cost_change_rs_pm (fwd only, approx zones)']
R['cost_change_best_rs_pm'] = (R['expected_cost_change_rs_pm (landed)'].fillna(0) + np.where(cc.notna(), cc * (1 - ks), 0)).round(0)
R['cost_basis'] = np.where(ks >= 0.999, 'ledger landed', np.where(ks <= 0.001, 'contract (no ledger history)', 'ledger landed + contract for ' + ((1 - ks) * 100).round(0).astype(int).astype(str) + '% of moved'))
R['cost_best_incl_tier_rs_pm'] = (R.cost_change_best_rs_pm + R.tier_effect_rs_pm).round(0)

# ------------------------------------------------------------------ 3. P2 / P3 check against the standard (cells of the rule)
SC = pd.read_csv(OUT + 'B_forward_scorecard.csv'); SC = SC[SC.level == 'cell']
SC['cap'] = SC.band.map(CAP_OF_BAND)
def band_check(fac, zones, caps, acct):
    x = SC[(SC.facility == fac) & SC.zone.isin(list(zones)) & SC.cap.isin(caps) & (SC.account_code == acct) & (SC.resolved >= 30)]
    if x.empty: return 'no data at this warehouse (thin)'
    out = []
    for m, lab in [('band_rto_pct', 'RTO'), ('band_speed_p50', 'speed'), ('band_same_day_pickup_am_pct', 'pickup')]:
        t = x.groupby(x[m].str.split(' ').str[0]).resolved.sum()
        out.append(f"{lab} {t.idxmax()}" if len(t) else f"{lab} n/a")
    return ', '.join(out) + f" (res {int(x.resolved.sum())})"
caps_of = lambda r: [c for c in [2000, 5000, 10000, 30000] if r['weight_min_g (exclusive)'] < c <= r['weight_max_g']]
for i in (1, 2, 3):
    R[f'P{i}_check_vs_standard'] = [band_check(r.warehouse, r['zones (analysis only)'] or 'ABCDE', caps_of(r), r[f'P{i}_account_code'])
                                    if r[f'P{i}_account_code'] else '' for _, r in R.iterrows()]
R['P2_weak'] = R.P2_check_vs_standard.str.contains('RTO replace|speed replace')

# ------------------------------------------------------------------ 4. daily view per warehouse x account (avg and peak day)
daily = SN.groupby([SN.created_ts.dt.date, 'wh']).size().rename('n').reset_index()
peak_factor = daily.groupby('wh').n.apply(lambda s: s.quantile(.9) / s.mean()).to_dict()
acct_day = SN.groupby(['wh', 'account_code', SN.created_ts.dt.date]).size().rename('n').reset_index()
acct_now = acct_day.groupby(['wh', 'account_code']).n.agg(avg='mean', p90=lambda s: s.quantile(.9)).to_dict('index')
def daily_view(r):
    new = r.P1_account_code if r.change.startswith('new P1') or 'set' in r.change else r.P2_account_code
    old = r.today_main.split(' - ', 1)[1].split(' [')[0] if ' - ' in r.today_main else ''
    avg = r.expected_moved_per_month / 30.4; pk = avg * peak_factor.get(r.warehouse, 1.4)
    now = acct_now.get((r.warehouse, new), {'avg': 0, 'p90': 0})
    return pd.Series({'extra_parcels_per_day_avg (to new)': round(avg, 1), 'extra_parcels_per_day_peak': round(pk, 1),
                      'new_account_daily_pickups_now_avg': round(now['avg'], 0), 'new_account_daily_pickups_now_p90': round(now['p90'], 0),
                      'fewer_parcels_per_day_avg (from today main)': round(avg, 1), 'daily_view_account_to': cp_name(new), 'daily_view_account_from': cp_name(old)})
R = pd.concat([R, R.apply(daily_view, axis=1)], axis=1)
no_pick = R['new_account_daily_pickups_now_avg'].fillna(0) < 1
low_pick = R.hold_needs_courier_confirmation.astype(bool)
R['hold_needs_courier_confirmation'] = low_pick | no_pick
R['hold_reason'] = np.select([no_pick, low_pick], ['account does not pick up at this warehouse today (decided on all-warehouse evidence): needs onboarding + courier confirmation',
                                                   'P1 same-day pickup (AWB before 12:00) below 60% at this warehouse: needs courier confirmation'], '')

# ------------------------------------------------------------------ 5. peak vs normal (top 10% volume days + config peak_dates)
dv = F.groupby(F.created_ts.dt.date).size()
peak_days = set(dv[dv >= dv.quantile(.9)].index) | {pd.Timestamp(x).date() for x in PEAK_DATES}
F['peak'] = F.created_ts.dt.date.isin(peak_days)
from prep import agg_fwd
pk = agg_fwd(F, ['account_code', 'pay', 'peak'])
pk = pk[pk.resolved >= 100]
pv = pk.pivot_table(index=['account_code', 'pay'], columns='peak', values=['rto_pct', 'speed_p50', 'same_day_pickup_am_pct', 'fasr', 'lost_pct', 'resolved'])
pv.columns = [f"{m}_{'peak' if p else 'normal'}" for m, p in pv.columns]
pv = pv.reset_index()
STD = pd.read_csv(OUT + 'C_standards_by_pay_zone_band.csv')
cellp = agg_fwd(F, ['account_code', 'pay', 'zone', 'band', 'facility', 'peak'])
cellp = cellp[cellp.resolved >= 30].merge(STD[['pay', 'zone', 'band', 'rto_pct_replace_above', 'speed_p50_replace_above', 'same_day_pickup_am_pct_replace_below']], on=['pay', 'zone', 'band'])
cellp['replace'] = (cellp.rto_pct > cellp.rto_pct_replace_above) | (cellp.speed_p50 > cellp.speed_p50_replace_above) | (cellp.same_day_pickup_am_pct < cellp.same_day_pickup_am_pct_replace_below)
rep = cellp.pivot_table(index=['account_code', 'pay', 'zone', 'band', 'facility'], columns='peak', values=['replace', 'resolved'], aggfunc='first')
rep.columns = [f"{m}_{'peak' if p else 'normal'}" for m, p in rep.columns]; rep = rep.reset_index()
rep['replace_only_at_peak'] = (rep.replace_peak == True) & (rep.replace_normal == False)
share = rep.groupby(['account_code', 'pay']).apply(lambda g: pd.Series({'cells_rated_both': int(g.replace_peak.notna().sum() & g.replace_normal.notna().sum()) if False else int((g.replace_peak.notna() & g.replace_normal.notna()).sum()),
        'cells_replace_only_at_peak': int(g.replace_only_at_peak.sum())})).reset_index()
pv = pv.merge(share, on=['account_code', 'pay'], how='left')
pv.insert(0, 'account', pv.account_code.map(cp_name)); pv.insert(1, 'display', pv.account_code.map(disp))
pv['peak_days_used'] = len(peak_days); pv['peak_rule'] = f"top 10% forward-volume days (>= {int(dv.quantile(.9))} AWBs) + alloc_config peak_dates ({len(PEAK_DATES)})"
pv.to_csv(os.path.join(DISC, 'peak_vs_normal_accounts.csv'), index=False)
def peak_flag(r):
    acct = r.P1_account_code if r.change.startswith('new P1') or 'set' in r.change else r.P2_account_code
    x = rep[(rep.account_code == acct) & (rep.facility == r.warehouse) & rep.band.map(CAP_OF_BAND).isin(caps_of(r)) &
            (rep.zone.isin(list(r['zones (analysis only)'] or 'ABCDE')))]
    if x.empty: return ''
    w = x.resolved_peak.fillna(0)
    if not w.sum(): return ''
    only = (w * x.replace_only_at_peak.astype(float)).sum() / w.sum()
    both = (w * ((x.replace_peak == True) & (x.replace_normal == True)).astype(float)).sum() / w.sum()
    if only >= 0.3: return f"PEAK: {disp(acct)} drops to 'replace' only at peak on {only:.0%} of its peak-day parcels here"
    if both >= 0.5: return f"{disp(acct)} is 'replace' at peak AND normal on {both:.0%} here (RTO, speed or pickup vs standard)"
    return ''


R['peak_flag'] = R.apply(peak_flag, axis=1)

# ------------------------------------------------------------------ 6. overlaps and suggested order (first match wins)
R['_pins'] = R.drop_pincodes.astype(str).str.split(',').map(set)
R['_wpri'] = np.where(R.kind.str.contains('set'), 0, 1)
WH_ORDER = SN.wh.value_counts().index.tolist()
R['_who'] = R.warehouse.map({w: i for i, w in enumerate(WH_ORDER)})
R = R.sort_values(['_who', '_wpri', 'weight_max_g', 'expected_moved_per_month'], ascending=[True, True, True, False]).reset_index(drop=True)
ov = []
for i in range(len(R)):
    for j in range(i + 1, len(R)):
        a, b = R.iloc[i], R.iloc[j]
        if a.warehouse != b.warehouse: continue
        pins = a._pins & b._pins
        if not pins: continue
        w_overlap_gt = a['weight_min_g (exclusive)'] < b.weight_max_g and b['weight_min_g (exclusive)'] < a.weight_max_g
        w_overlap_le = True   # if ClickPost has only "weight <=", every pair with common pincodes overlaps
        ov.append({'rule_above': a.rule_name, 'rule_below': b.rule_name, 'warehouse': a.warehouse, 'common_pincodes': len(pins),
                   'overlap_if_weight_gt_supported': bool(w_overlap_gt), 'overlap_if_only_weight_le': w_overlap_le,
                   'why_this_order': ('pincode set is more specific: sits above the zone rule' if a._wpri < b._wpri else
                                      'lower weight cap sits above the higher cap for the same pincodes')})
OV = pd.DataFrame(ov)
# overlaps with the live rules seen (GGN #3/#4/#5, KOL rule above #3, #8)
live = []
for _, r in R.iterrows():
    for lr in CURRENT_RULES['rules']:
        lp = set(lr.get('pickup_pincodes') or [])
        if not lp or not (lp & set(WH_PINS[r.warehouse])): continue
        vis = set(lr.get('drop_pincodes_visible') or [])
        pref = {p[:3] for p in vis} or ({lr['drop_prefix_visible'][:3]} if str(lr.get('drop_prefix_visible', ''))[:3].isdigit() and len(str(lr.get('drop_prefix_visible', ''))) >= 3 else set())
        exact = r._pins & vis; ext = {p for p in r._pins if p[:3] in pref}
        if exact or ext or str(lr['order']) == '3':
            live.append({'proposed_rule': r.rule_name, 'live_rule': f"#{lr['order']} {lr['name']}", 'common_visible_pincodes': len(exact),
                         'common_by_visible_prefix': len(ext), 'live_rule_weight_max_g': lr.get('weight_max_g'),
                         'note': ('live #3 drop list unreadable (prefix "11"): check in ClickPost' if str(lr['order']) == '3' else
                                  'place the proposed rule ABOVE the live rule, or remove these pincodes from the live rule')})
LIVEOV = pd.DataFrame(live)
pil_ = R.kind.str.contains('pilot')
R['suggested_order'] = ''
R.loc[~pil_, 'suggested_order'] = [str(i) for i in range(1, int((~pil_).sum()) + 1)]
R.loc[pil_, 'suggested_order'] = [f"pilot-{i}" for i in range(1, int(pil_.sum()) + 1)]
R['overlap_note'] = [('; '.join([f"above {b}" for b in OV[OV.rule_above == n].rule_below.head(4)] + [f"below {a}" for a in OV[OV.rule_below == n].rule_above.head(4)])
                      if len(OV) else '') for n in R.rule_name]
R['needs_weight_gt'] = R['weight_min_g (exclusive)'] > 0
R['place_in_clickpost'] = np.where(R.needs_weight_gt,
    'above every existing rule for these pickup pincodes; uses "weight > min" (if ClickPost has no GT: place it below a rule with weight <= min for the same pincodes)',
    'above every existing rule for these pickup pincodes')

# ------------------------------------------------------------------ 7. reason + logic summary text (copy-ready)
def reason(r):
    if 'set' in r.kind: return r.reason
    mv = r.expected_moved_per_month or 1
    tail = f"; WORSE: {r.worse_metrics}" if r.worse_metrics else ''
    cp = f"; COD/Prepaid differ ({r.cod_vs_prepaid})" if r.cod_prepaid_disagree else ''
    who = 'P1' if r.change.startswith('new P1') else 'P2 (fallback when P1 cannot serve)'
    return (f"{who} -> {r['P1' if who == 'P1' else 'P2']}: on moved parcels RTO {100 * r.expected_rto_change_per_month / mv:+.1f} pt, "
            f"speed {r.expected_customer_days_change_per_month / mv:+.2f} d, landed {r['expected_cost_change_rs_pm (landed)'] / mv:+.1f} Rs/parcel "
            f"(COD+Prepaid merged by volume){tail}{cp}")
R['reason'] = R.apply(reason, axis=1)
def logic(r):
    t = f"delivery_type = FORWARD AND pickup_pincode In {r.pickup_pincodes} AND drop_pincode In <{r.pincode_count} pincodes>"
    if r['weight_min_g (exclusive)'] > 0: t += f" AND weight > {r['weight_min_g (exclusive)']}"
    t += f" AND weight <= {r.weight_max_g}"
    for ch in str(r.channel_exclusions).split(','):
        if ch: t += f" AND channel_name != {ch}"
    ps = [r[f'P{i}_account_code'] for i in range(1, 5) if r[f'P{i}_account_code']]
    return t + ' | Carriers: ' + ', '.join(f"P{i + 1} {cp_name(a)}" for i, a in enumerate(ps))
R['logic_summary'] = R.apply(logic, axis=1)

# ------------------------------------------------------------------ 8. write rule files
COLS = ['suggested_order', 'rule_name', 'kind', 'change', 'materiality', 'delivery_type', 'warehouse', 'pickup_pincodes',
        'weight_min_g (exclusive)', 'weight_max_g', 'channel_exclusions', 'drop_pincodes', 'pincode_count', 'list_chars',
        'P1', 'P1_account_code', 'P2', 'P2_account_code', 'P3', 'P3_account_code', 'P4', 'P4_account_code', 'today_main',
        'win_type', 'worse_metrics', 'evidence', 'strong_share_of_moved', 'cross_class', 'class_change',
        'expected_moved_per_month', 'expected_rto_change_per_month', 'expected_customer_days_change_per_month',
        'expected_cost_change_rs_pm (landed)', 'cost_change_best_rs_pm', 'cost_basis', 'tier_effect_rs_pm', 'cost_incl_tier_rs_pm', 'cost_best_incl_tier_rs_pm',
        'contract_fwd_per_parcel_new', 'contract_fwd_per_parcel_today', 'contract_cost_change_rs_pm (fwd only, approx zones)',
        'pickup_alert', 'hold_needs_courier_confirmation', 'hold_reason', 'P1_same_day_pickup_am_at_wh', 'peak_flag',
        'P1_check_vs_standard', 'P2_check_vs_standard', 'P3_check_vs_standard', 'P2_weak',
        'extra_parcels_per_day_avg (to new)', 'extra_parcels_per_day_peak', 'new_account_daily_pickups_now_avg', 'new_account_daily_pickups_now_p90',
        'daily_view_account_to', 'daily_view_account_from',
        'cod_prepaid_disagree', 'cod_vs_prepaid', 'reason', 'overlap_note', 'needs_weight_gt', 'place_in_clickpost', 'logic_summary',
        'zones (analysis only)', 'pincodes_reachable_all', 'pincodes_need_reach_test', 'list_volume_share_of_reachable',
        'amazon_selfship_share_excluded', 'moved_from_pay_cells_that_chose_another_P1', 'moved_with_cost_known_share', 'shipments_per_month_in_key']
pil = R.kind.str.contains('pilot')
R.loc[~pil, COLS].to_csv(os.path.join(DISC, 'rule_proposals.csv'), index=False)
R.loc[pil, COLS].to_csv(os.path.join(DISC, 'rule_proposals_pilot.csv'), index=False)
OV.to_csv(OUT + 'R1_rule_overlaps.csv', index=False); LIVEOV.to_csv(OUT + 'R1_overlaps_with_live_rules.csv', index=False)
ST['reach_test'].to_csv(os.path.join(DISC, 'rule_reach_test_pincodes.csv'), index=False)
C = ST['conflicts'].copy()
if len(C):
    for c in ['P1_proposed', 'today_main', 'cod_pick', 'prepaid_pick']: C[c] = C[c].map(cp_label)
    C['why'] = 'One rule for both payment modes raises RTO overall (COD prefers one account, Prepaid another). Not proposed; possible with a payment-mode condition (Question 5).'
C.to_csv(os.path.join(DISC, 'rule_cod_prepaid_conflicts.csv'), index=False)
pickle.dump({'R': R, 'OV': OV, 'LIVEOV': LIVEOV, 'TIERS': TIERS, 'peak_days': len(peak_days)}, open(OUT + 'R1_rules_final.pkl', 'wb'))

M = R[~pil & R.materiality.eq('main')]
print('main forward rules', len(M), '| minor', int((~pil & R.materiality.ne('main')).sum()), '| pilot', int(pil.sum()))
print('pincodes per main rule: max', M.pincode_count.max(), 'median', M.pincode_count.median(), '| chars max', M.list_chars.max(), '| >5000 chars', int((M.list_chars > 5000).sum()))
print('needs weight >', int(M.needs_weight_gt.sum()), '| overlaps within proposals', len(OV), '| with live rules', len(LIVEOV))
print(TIERS.to_string())
print(M.groupby(['evidence', 'win_type']).agg(n=('rule_name', 'size'), moved=('expected_moved_per_month', 'sum'), rto=('expected_rto_change_per_month', 'sum'),
      days=('expected_customer_days_change_per_month', 'sum'), cost=('expected_cost_change_rs_pm (landed)', 'sum'), best=('cost_change_best_rs_pm', 'sum'), tier=('tier_effect_rs_pm', 'sum'),
      contract=('contract_cost_change_rs_pm (fwd only, approx zones)', 'sum'), hold=('hold_needs_courier_confirmation', 'sum')).round(0).to_string())
pd.set_option('display.width', 250)
print(M[['suggested_order', 'rule_name', 'pincode_count', 'P1_account_code', 'P2_account_code', 'evidence', 'win_type', 'expected_moved_per_month',
         'expected_rto_change_per_month', 'expected_customer_days_change_per_month', 'expected_cost_change_rs_pm (landed)', 'contract_cost_change_rs_pm (fwd only, approx zones)',
         'hold_needs_courier_confirmation', 'P2_weak', 'peak_flag']].to_string())
