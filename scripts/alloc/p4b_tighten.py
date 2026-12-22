# Ported from navigator_handoff/courier_allocation/discovery/pass4/p4b_tighten.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""PASS 4b: tighten the rule proposals before the manager walk-through. Post-processes pass-4 R1_rules_final.pkl;
the analysis (cells, harm, effects) is unchanged. Read-only; local cache only.

B1 evidence: strong >= 80% of moved from strong cells, mixed 50-80%, else indicative; totals three ways.
B2 cost: cost per RTO avoided / per customer-day saved; out of the main list if > Rs 2,000 per RTO avoided (or costs more with
   no RTO gain) unless strong AND clean win. Base cost = ledger landed + contract for no-history parcels; NO tier discount.
B3 one-pay pincode sets: other payment mode checked on the same pincodes (RTO, speed, FASR, lost); really worse -> conflicts.
B4 no "weight >": first-match order (lighter cap above heavier) + "keep today" guard rules; simulated on Sep-Nov parcels.
B5 today's (observed) P1-P4 beside the proposed P1-P4; no account twice.
B6 list: (a) Phase 1 main, (b) expansion, (c) held for pickup confirmation, (d) pilot, (e) minor; plus removed / conflict.
B7 week-1 pilot pack + week-2 list.  B8 courier readiness notes + rollback before-state.
"""
import pickle, json, re, os, sys, math
import numpy as np, pandas as pd
from p4_common import (CACHE, OUT, DISC, WH_PINS, WH_CODE, CAP_OF_BAND, cp_name, cp_label, disp, cls, dc, wh_by_pin,
                       CURRENT_RULES, CP_COURIER)
from prep import in_window
from rates import tier_discount_pct
from p4_common import SLIM, CFG_DIR
from asof import ACTIVE_SINCE, REC, LAST_M

FIN = pickle.load(open(OUT + 'R1_rules_final.pkl', 'rb'))
R = FIN['R'].copy().reset_index(drop=True)
LIVEOV = FIN['LIVEOV']
CFGJ = json.load(open(os.path.join(CFG_DIR, 'alloc_config.json'), encoding='utf8'))
GAP = CFGJ['real_difference_gaps']
EXCL = ['AMAZON_API_NEW', 'AMAZON_EASYSHIP_SELFSHIP']
PACK_DIR = os.path.join(DISC, 'pilot_pack'); os.makedirs(PACK_DIR, exist_ok=True)

d = pd.read_pickle(SLIM)
last_ship = d.groupby('account_code').created_ts.max()
ACTIVE = set(last_ship[last_ship >= pd.Timestamp(ACTIVE_SINCE)].index)
FW = d[d.fwd & d.scope_b2c].copy()
FW['wh'] = [wh_by_pin(p, c) for p, c in zip(FW.ppin, FW.facility)]
F12 = in_window(FW)
SN = FW[FW.month.isin(REC)]
SNX = SN[~SN.channel_name.isin(EXCL)].copy()                       # what the rules would see (Amazon self-ship excluded)
WH_DAYS = SN.groupby('wh').created_ts.apply(lambda s: s.dt.date.nunique())
WH_FWD_PM = (SN.groupby('wh').size() / 3).to_dict()
ACCT_PD = {(w, a): n / WH_DAYS[w] for (w, a), n in SN.groupby(['wh', 'account_code']).size().items()}   # per warehouse shipping day
SDP = pd.read_csv(OUT + 'C_same_day_pickup_by_facility_account.csv')
SDP_FA = SDP.set_index(['facility', 'account_code'])[['sdp_am', 'picked_am']].to_dict('index')

is_set = R.kind.str.contains('set')
R['new_account'] = np.where(R.change.str.startswith('new P1') | is_set, R.P1_account_code, R.P2_account_code)
R['analysis_plist'] = [[r[f'P{i}_account_code'] for i in range(1, 5) if isinstance(r[f'P{i}_account_code'], str) and r[f'P{i}_account_code']] for _, r in R.iterrows()]
R['intended_weight_min_g'] = R['weight_min_g (exclusive)'].astype(int)
R['_pins'] = R.drop_pincodes.astype(str).str.split(',').map(set)
R['pass4_rule_name'] = R.rule_name

# ------------------------------------------------------------------ B1 evidence
R['evidence_pass4'] = R.evidence
R['evidence'] = [r.evidence if 'set' in r.kind else ('strong' if r.strong_share_of_moved >= 0.8 else 'mixed' if r.strong_share_of_moved >= 0.5 else 'indicative')
                 for _, r in R.iterrows()]

# ------------------------------------------------------------------ B3 one-pay pincode sets: check the other payment mode
def acct_stats(x):
    res = x[x.resolved]
    att = x[x.ofd.ge(1)]
    sp = x[x.delivered & x.speed.notna()].speed
    return dict(n=len(res), rto=res.rto.mean() if len(res) else np.nan, lost=res.lost.mean() if len(res) else np.nan,
                fasr=(att.ofd.eq(1) & att.delivered).mean() if len(att) else np.nan, n_att=len(att),
                sp=sp.mean() if len(sp) else np.nan, sp_sd=sp.std() if len(sp) > 1 else np.nan, n_sp=len(sp))
def zprop(p1, n1, p2, n2):
    if min(n1, n2) == 0 or np.isnan(p1) or np.isnan(p2): return 0.0
    p = (p1 * n1 + p2 * n2) / (n1 + n2); se = math.sqrt(max(p * (1 - p) * (1 / n1 + 1 / n2), 1e-12))
    return (p1 - p2) / se
def other_pay_check(r):
    m = re.search(r'_(COD|Prepaid)_', r.rule_name)
    if not m: return '', False
    pay = m.group(1); other = 'Prepaid' if pay == 'COD' else 'COD'
    x = F12[(F12.wh == r.warehouse) & F12.pin.isin(r._pins) & F12.weight_g.le(r.weight_max_g) & (F12.pay == other)]
    a, b = acct_stats(x[x.account_code == r.P1_account_code]), acct_stats(x[x.account_code == r.P2_account_code])
    p1_other_wh = int(((F12.wh == r.warehouse) & (F12.account_code == r.P1_account_code) & (F12.pay == other)).sum())
    if p1_other_wh < 30:
        return (f"{other}: {disp(r.P1_account_code)} does not take {other} parcels at {r.warehouse} ({p1_other_wh} in 12 months), "
                f"so {other} parcels skip P1 and keep today's routing: no effect on {other} -> pass"), False
    if min(a['n'], b['n']) < 30:
        return f"{other} on these pincodes: not testable (resolved {disp(r.P1_account_code)} {a['n']}, {disp(r.P2_account_code)} {b['n']}; need 30 each)", False
    worse = []
    rg = GAP['rto_' + other]
    if a['rto'] - b['rto'] >= rg and (a['rto'] - b['rto']) >= GAP['rto_relative'] * max(b['rto'], 1e-9) and zprop(a['rto'], a['n'], b['rto'], b['n']) >= 1.96:
        worse.append(f"RTO {a['rto']:.1%} vs {b['rto']:.1%}")
    if not np.isnan(a['sp']) and not np.isnan(b['sp']) and a['sp'] - b['sp'] >= GAP['speed_days']:
        se = math.sqrt((a['sp_sd'] ** 2) / max(a['n_sp'], 1) + (b['sp_sd'] ** 2) / max(b['n_sp'], 1))
        if se > 0 and (a['sp'] - b['sp']) / se >= 1.96: worse.append(f"speed {a['sp']:.1f} d vs {b['sp']:.1f} d")
    if b['fasr'] - a['fasr'] >= GAP['fasr'] and zprop(b['fasr'], b['n_att'], a['fasr'], a['n_att']) >= 1.96:
        worse.append(f"FASR {a['fasr']:.0%} vs {b['fasr']:.0%}")
    if a['lost'] - b['lost'] >= GAP['lost'] and zprop(a['lost'], a['n'], b['lost'], b['n']) >= 1.96:
        worse.append(f"lost {a['lost']:.1%} vs {b['lost']:.1%}")
    base = (f"{other} on these pincodes ({disp(r.P1_account_code)} n={a['n']} vs {disp(r.P2_account_code)} n={b['n']}): "
            f"RTO {a['rto']:.1%} vs {b['rto']:.1%}, speed {a['sp']:.1f} vs {b['sp']:.1f} d, FASR {a['fasr']:.0%} vs {b['fasr']:.0%}, lost {a['lost']:.1%} vs {b['lost']:.1%}")
    return (base + (' -> REALLY WORSE: ' + '; '.join(worse) if worse else ' -> not really worse')), bool(worse)
chk = [other_pay_check(r) if 'set' in r.kind else ('', False) for _, r in R.iterrows()]
R['other_pay_check'] = [c[0] for c in chk]; R['other_pay_worse'] = [c[1] for c in chk]

# ------------------------------------------------------------------ B5 today's observed P-list and proposed P-list
def in_rule(x, wh, pins, lo, hi):
    return x[(x.wh == wh) & x.pin.isin(pins) & x.weight_g.gt(lo) & x.weight_g.le(hi)]
def observed(wh, pins, lo, hi):
    x = in_rule(SNX, wh, pins, lo, hi)
    if not len(x): return [], {}
    s = x.account_code.value_counts(normalize=True)
    return list(s.index), s.to_dict()
TODAY_ROWS = []
for i, r in R.iterrows():
    obs, sh = observed(r.warehouse, r._pins, r.intended_weight_min_g, r.weight_max_g)
    for k in range(4):
        a = obs[k] if k < len(obs) else ''
        R.loc[i, f'today_P{k + 1} (observed share)'] = (f"{cp_name(a)} ({sh[a]:.0%}{'' if a in ACTIVE else ', inactive'})" if a else '')
    prop = []
    for a in list(r.analysis_plist) + [a for a in obs if a in ACTIVE]:
        if a and a in ACTIVE and a not in prop: prop.append(a)
    prop = prop[:4]
    assert len(prop) == len(set(prop)) and len({cp_name(a) for a in prop}) == len(prop)
    for k in range(4):
        a = prop[k] if k < len(prop) else ''
        R.loc[i, f'P{k + 1}'] = cp_label(a); R.loc[i, f'P{k + 1}_account_code'] = a
    R.loc[i, 'today_main_observed_share'] = sh.get(obs[0], np.nan) if obs else np.nan
    R.loc[i, 'parcels_in_rule_SepNov_non_amazon'] = len(in_rule(SNX, r.warehouse, r._pins, r.intended_weight_min_g, r.weight_max_g))
R['what_changes'] = np.where(R.change.str.startswith('fallback'), 'P2 only (P1 unchanged): ' + R.new_account.map(cp_name) + ' becomes P2',
                             'P1: ' + R.new_account.map(cp_name) + ' becomes P1')
R['rule_name'] = [('Fallback_' + disp(r.new_account).split(' (')[0].replace(' ', '') + '_' + WH_CODE[r.warehouse] + '_z' + str(r['zones (analysis only)']) + '_' + r.rule_name.split('_')[-2])
                  if r.change.startswith('fallback') else r.rule_name for _, r in R.iterrows()]

# ------------------------------------------------------------------ moved recomputed on the rule's own parcels (4b correction)
# Pass-3 cells: moved = volume x reach x (1 - new courier's ZONE-WIDE share). The new courier's parcels sit on the pincodes it
# reaches, which are exactly the rule's pincodes, so that over-counts where it is concentrated; and a ClickPost rule sends BOTH
# payment modes (one-pay sets, merged keys), which the cells under-count. Here: movable = the rule's own Sep-Nov parcels
# (non-Amazon, intended band) not on the new courier today. Per-parcel effects stay the analysis's; for one-pay sets the other
# mode uses its own measured RTO / speed delta on the same pincodes (12 months), or 0 if P1 does not take that mode.
EFF = ['expected_rto_change_per_month', 'expected_customer_days_change_per_month', 'cost_change_best_rs_pm', 'expected_cost_change_rs_pm (landed)',
       'contract_cost_change_rs_pm (fwd only, approx zones)', 'tier_effect_rs_pm']
R['pass4_moved_per_month'] = R.expected_moved_per_month
for c in EFF: R['pass4_' + c] = R[c]
basis = []
for i, r in R.iterrows():
    x = in_rule(SNX, r.warehouse, r._pins, r.intended_weight_min_g, r.weight_max_g)
    claimed = r.expected_moved_per_month or 0
    if not len(x) or claimed <= 0: basis.append('no parcels on the rule pincodes in Sep-Nov'); continue
    per = {c: (r[c] / claimed if claimed and not pd.isna(r[c]) else 0.0) for c in EFF}
    movable = lambda y: len(y) / 3 * (1 - (y.account_code == r.new_account).mean()) if len(y) else 0.0
    if r.change.startswith('fallback'):
        mv = min(claimed, movable(x)); f = mv / claimed
        R.loc[i, 'expected_moved_per_month'] = round(mv, 1)
        for c in EFF: R.loc[i, c] = round(per[c] * mv, 1)
        basis.append('fallback: pass-4 moved, capped at the rule parcels not on P2 today' + (' (capped)' if f < 0.999 else '')); continue
    m = re.search(r'_(COD|Prepaid)_', r.rule_name) if 'set' in r.kind else None
    if not m:
        mv = movable(x)
        R.loc[i, 'expected_moved_per_month'] = round(mv, 1)
        for c in EFF: R.loc[i, c] = round(per[c] * mv, 1)
        basis.append(f"rule parcels {len(x) / 3:,.0f}/month x (1 - {disp(r.new_account)} share on these pincodes today {(x.account_code == r.new_account).mean():.0%})"); continue
    pay = m.group(1); other = 'Prepaid' if pay == 'COD' else 'COD'
    own, oth = x[x.pay == pay], x[x.pay == other]
    mo, mt = movable(own), movable(oth)
    p1_other = int(((F12.wh == r.warehouse) & (F12.account_code == r.new_account) & (F12.pay == other)).sum())
    if p1_other < 30: mt = 0.0; note = f"{other}: P1 does not take {other}, 0 moved"
    y = F12[(F12.wh == r.warehouse) & F12.pin.isin(r._pins) & F12.weight_g.le(r.weight_max_g) & (F12.pay == other)]
    sa, sb = acct_stats(y[y.account_code == r.P1_account_code]), acct_stats(y[y.account_code == r.P2_account_code])
    if mt and min(sa['n'], sb['n']) >= 30:
        d_rto, d_sp = sa['rto'] - sb['rto'], (sa['sp'] - sb['sp']) if not (np.isnan(sa['sp']) or np.isnan(sb['sp'])) else 0.0
        note = f"{other}: {mt:,.0f}/month moved, own measured delta (RTO {d_rto * 100:+.1f} pt, speed {d_sp:+.1f} d)"
    elif mt:
        d_rto = d_sp = 0.0; note = f"{other}: {mt:,.0f}/month moved, effect unknown (thin), counted as 0"
    else:
        d_rto = d_sp = 0.0
    R.loc[i, 'expected_moved_per_month'] = round(mo + mt, 1)
    R.loc[i, 'expected_rto_change_per_month'] = round(per['expected_rto_change_per_month'] * mo + mt * d_rto, 1)
    R.loc[i, 'expected_customer_days_change_per_month'] = round(per['expected_customer_days_change_per_month'] * mo + mt * d_sp, 0)
    for c in EFF[2:]: R.loc[i, c] = round(per[c] * (mo + mt), 1)
    basis.append(f"set: {pay} {mo:,.0f}/month moved (per-parcel effect from the set); " + note)
R['moved_basis (4b)'] = basis
R['materiality_pass4'] = R.materiality
R['materiality'] = np.where(R.kind.str.contains('pilot'), R.materiality,
                            np.where(R.expected_moved_per_month >= 30, 'main', 'minor (<30 parcels/month)'))   # re-applied on the corrected moved
R['extra_parcels_per_day_peak'] = np.where(R['extra_parcels_per_day_avg (to new)'] > 0,
    (R.expected_moved_per_month / 30.4 * R.extra_parcels_per_day_peak / R['extra_parcels_per_day_avg (to new)'].where(R['extra_parcels_per_day_avg (to new)'] > 0, 1)).round(1), 0)

# ------------------------------------------------------------------ B2 cost efficiency (base case: no tier discount)
R['cost_base_rs_pm'] = R.cost_change_best_rs_pm.fillna(0)
R['tier_upside_rs_pm (not in base)'] = R.tier_effect_rs_pm.fillna(0).round(0)
rto_av = -R.expected_rto_change_per_month; days_sv = -R.expected_customer_days_change_per_month
R['cost_per_rto_avoided_rs'] = np.where(rto_av > 0.05, R.cost_base_rs_pm / rto_av.where(rto_av > 0.05, 1), np.nan).round(0)
R['cost_per_customer_day_saved_rs'] = np.where(days_sv > 0.5, R.cost_base_rs_pm / days_sv.where(days_sv > 0.5, 1), np.nan).round(1)
strong_clean = (R.evidence == 'strong') & (R.win_type == 'clean win')
costly = (R.cost_base_rs_pm > 0) & ((rto_av <= 0.05) | (R.cost_base_rs_pm / rto_av.where(rto_av > 0.05, 1) > 2000))
R['removed_reason'] = np.where(costly & ~strong_clean,
    'cost: +Rs ' + R.cost_base_rs_pm.round(0).astype(int).map('{:,}'.format) + '/month for ' + rto_av.round(1).astype(str) + ' RTO avoided/month'
    + np.where(rto_av > 0.05, ' = Rs ' + (R.cost_base_rs_pm / rto_av.where(rto_av > 0.05, 1)).round(0).astype(int).map('{:,}'.format) + ' per RTO avoided (> Rs 2,000)', ' (no RTO gain)')
    + '; ' + R.evidence + ', ' + R.win_type + '; cost basis: ' + R.cost_basis.astype(str), '')

# ------------------------------------------------------------------ B6 lists (+ holds recomputed on the NEW account)
R['new_account_sdp_am_at_wh'] = [SDP_FA.get((r.warehouse, r.new_account), {}).get('sdp_am', np.nan) for _, r in R.iterrows()]
R['new_account_picked_am_n'] = [SDP_FA.get((r.warehouse, r.new_account), {}).get('picked_am', 0) for _, r in R.iterrows()]
R['new_account_pickups_per_day_now'] = [round(ACCT_PD.get((r.warehouse, r.new_account), 0.0), 1) for _, r in R.iterrows()]
R['extra_per_day_avg'] = (R.expected_moved_per_month / 30.4).round(1)
R['load_ratio_after (new/now)'] = np.where(R.new_account_pickups_per_day_now > 0,
    ((R.new_account_pickups_per_day_now + R.extra_per_day_avg) / R.new_account_pickups_per_day_now.where(R.new_account_pickups_per_day_now > 0, 1)).round(2), np.nan)
no_pick = R.new_account_pickups_per_day_now < 1
low_sdp = R.new_account_sdp_am_at_wh.lt(0.60) & ~no_pick
thin_sdp = R.new_account_sdp_am_at_wh.isna() & ~no_pick
doubles = R['load_ratio_after (new/now)'].gt(2.0) & ~no_pick
R['hold_reason'] = [('; '.join(x for x in [
    f"same-day pickup (AWB before 12:00) {r.new_account_sdp_am_at_wh:.0%} at {r.warehouse} (< 60%)" if lo else '',
    f"same-day pickup at {r.warehouse} unknown (< 100 AM pickups)" if th else '',
    f"more than doubles {disp(r.new_account)} pickups at {r.warehouse} ({r.new_account_pickups_per_day_now:.0f} -> {r.new_account_pickups_per_day_now + r.extra_per_day_avg:.0f}/day)" if db else '']
    if x)) for (_, r), lo, th, db in zip(R.iterrows(), low_sdp, thin_sdp, doubles)]
R['hold_needs_courier_confirmation'] = low_sdp | thin_sdp | doubles
LIST_A, LIST_B, LIST_C, LIST_D, LIST_E = '(a) Phase 1 main', '(b) expansion', '(c) held for pickup confirmation', '(d) pilot', '(e) minor'
REMOVED, CONFLICT = 'removed (cost)', 'conflict (COD/Prepaid)'
def pick_list(r, nop):
    if r.removed_reason: return REMOVED
    if r.other_pay_worse: return CONFLICT
    if 'pilot' in r.kind: return LIST_D
    if r.materiality != 'main': return LIST_E
    if nop: return LIST_B
    if r.hold_needs_courier_confirmation: return LIST_C
    return LIST_A
R['list'] = [pick_list(r, n) for (_, r), n in zip(R.iterrows(), no_pick)]
R.loc[no_pick, 'hold_reason'] = R.loc[no_pick].apply(lambda r: f"{disp(r.new_account)} does not pick up at {r.warehouse} today: not Phase 1 (expansion)", axis=1)

# ------------------------------------------------------------------ B4 first-match order with "keep today" guards (no weight >)
WH_ORDER = SN.wh.value_counts().index.tolist()
def order_rules(df):
    df = df.copy()
    df['_wpri'] = np.where(df.kind.str.contains('set'), 0, 1)
    df['_who'] = df.warehouse.map({w: i for i, w in enumerate(WH_ORDER)})
    return df.sort_values(['_who', '_wpri', 'weight_max_g', 'expected_moved_per_month'], ascending=[True, True, True, False])
def build_deploy(df, tag):
    """Ordered rules + guards. A rule whose band starts above 0 g gets a 'keep today' guard (weight <= its floor) for the
    pincodes no earlier rule already catches at that weight, so lighter parcels keep today's routing."""
    out = []
    for wh, g in order_rules(df).groupby('_who', sort=True):
        placed = []
        for _, r in g.iterrows():
            lo = int(r.intended_weight_min_g)
            if lo > 0:
                covered = set().union(*[p['_pins'] for p in placed if p['weight_max_g'] >= lo]) if placed else set()
                gp = r._pins - covered
                if gp:
                    obs, sh = observed(r.warehouse, gp, 0, lo)
                    keep = [a for a in obs if a in ACTIVE][:4]
                    grd = {k: '' for k in r.index}
                    grd.update({'rule_name': f"Keep_{r.rule_name}_le{lo // 1000}kg", 'kind': 'guard (keep today)', 'change': 'none: keeps today\'s routing for lighter parcels',
                                'warehouse': r.warehouse, 'pickup_pincodes': r.pickup_pincodes, 'drop_pincodes': ','.join(sorted(gp)), '_pins': gp,
                                'pincode_count': len(gp), 'list_chars': len(','.join(sorted(gp))), 'weight_max_g': lo, 'intended_weight_min_g': 0,
                                'channel_exclusions': r.channel_exclusions, 'delivery_type': 'FORWARD', 'list': r['list'], 'guard_for': r.rule_name,
                                'materiality': r.materiality, 'expected_moved_per_month': 0.0,
                                'reason': f"No 'weight >' in ClickPost: without this, {r.rule_name} (<= {r.weight_max_g} g) would also catch parcels <= {lo} g on these pincodes. "
                                          f"P-list = today's observed routing for these pincodes and weights; copy it from the live rule these parcels hit today."})
                    for k in range(4):
                        a = keep[k] if k < len(keep) else ''
                        grd[f'P{k + 1}'] = cp_label(a); grd[f'P{k + 1}_account_code'] = a
                        grd[f'today_P{k + 1} (observed share)'] = f"{cp_name(a)} ({sh[a]:.0%})" if a else ''
                    placed.append(pd.Series(grd))
            placed.append(r)
        out += placed
    o = pd.DataFrame(out).reset_index(drop=True)
    o['weight_min_g (exclusive)'] = 0                                   # nothing uses "weight >"
    o['order_in_' + tag] = [f"{tag}-{i}" for i in range(1, len(o) + 1)]
    return o
def simulate(o, tag):
    """First-match on Sep-Nov non-Amazon parcels with 'weight <=' only. For each proposed rule: share of its intended
    parcels it catches itself, who takes the rest, and parcels it catches outside its intended band (leak)."""
    rows = []
    for wh, g in o.groupby('warehouse', sort=False):
        x = SNX[(SNX.wh == wh) & SNX.weight_g.notna()][['pin', 'weight_g']].copy()
        x['hit'] = ''
        for _, r in g.iterrows():
            m = x.hit.eq('') & x.pin.isin(r._pins) & x.weight_g.le(r.weight_max_g)
            x.loc[m, 'hit'] = r.rule_name
        for _, r in g.iterrows():
            intended = x.pin.isin(r._pins) & x.weight_g.gt(r.intended_weight_min_g) & x.weight_g.le(r.weight_max_g)
            mine = x.hit.eq(r.rule_name)
            n_int = int(intended.sum())
            others = x[intended & ~mine].hit.value_counts()
            rows.append({'scope': tag, 'rule_name': r.rule_name, 'kind': r.kind, 'warehouse': wh, 'intended_parcels_3m': n_int,
                         'caught_by_itself_share': round((intended & mine).sum() / n_int, 3) if n_int else np.nan,
                         'taken_by_earlier_rule': '; '.join(f"{k} ({v})" for k, v in others.head(3).items()),
                         'parcels_caught_outside_intended_band (leak)': int((mine & ~intended).sum()) if 'guard' not in r.kind else 0,
                         'parcels_caught_by_guard': int(mine.sum()) if 'guard' in r.kind else 0})
    return pd.DataFrame(rows)

# ------------------------------------------------------------------ B7 week-1 pilot pack + week-2 list
def worst(ws):
    out = {}
    for m in re.finditer(r'(FASR|lost/damaged|RTO|speed \(AWB->delivered\)) worse by (?:up to )?([\d.]+) (pt|d)', ws or ''):
        out[m.group(1)] = max(out.get(m.group(1), 0), float(m.group(2)))
    return out
A = R[R.list == LIST_A].copy()
def quality_block(r):
    w = worst(r.worse_metrics)
    why = []
    if r.evidence not in ('strong', 'mixed'): why.append(f"evidence {r.evidence}")
    if w.get('FASR', 0) > 2: why.append(f"FASR worse by {w['FASR']:.1f} pt")
    if w.get('lost/damaged', 0) > 2: why.append(f"lost worse by {w['lost/damaged']:.1f} pt")
    if w.get('speed (AWB->delivered)', 0) > 0.5: why.append(f"speed worse by {w['speed (AWB->delivered)']:.1f} d")
    if w.get('RTO', 0) > 0: why.append(f"RTO worse in some cells by {w['RTO']:.1f} pt")
    if str(r.peak_flag).startswith('PEAK') or 'at peak AND normal' in str(r.peak_flag): why.append('weak at peak')
    if r.cost_base_rs_pm > 0: why.append('costs more')
    if 'not testable' in str(r.other_pay_check): why.append('other payment mode not testable')
    return '; '.join(why)
A['quality_block'] = A.apply(quality_block, axis=1)
DA = build_deploy(A, 'a')
A['guards_needed'] = A.rule_name.map(DA[DA.kind.eq('guard (keep today)')].guard_for.value_counts()).fillna(0).astype(int)
A['edits_needed'] = 1 + A.guards_needed
nz = lambda s: (-s).clip(lower=0) / max((-s).clip(lower=0).sum(), 1e-9)
A['impact_score'] = nz(A.expected_rto_change_per_month) + nz(A.expected_customer_days_change_per_month) + nz(A.cost_base_rs_pm)
A['impact_per_edit'] = A.impact_score / A.edits_needed
A = A.sort_values('impact_per_edit', ascending=False)
def greedy(cands, load_wh, load_acct, week):
    picked, blocked = [], {}
    for _, r in cands.iterrows():
        wh, na = r.warehouse, r.new_account
        cap_wh = 0.15 * WH_FWD_PM.get(wh, 0)
        now = r.new_account_pickups_per_day_now
        if load_wh.get(wh, 0) + r.expected_moved_per_month > cap_wh:
            blocked[r.rule_name] = f"{week}: warehouse cap (moved {load_wh.get(wh, 0) + r.expected_moved_per_month:,.0f} > 15% of {WH_FWD_PM.get(wh, 0):,.0f}/month)"; continue
        if load_acct.get((wh, na), 0) + r.extra_per_day_avg > now:
            blocked[r.rule_name] = f"{week}: courier cap ({disp(na)} at {wh}: {now:.0f}/day now, +{load_acct.get((wh, na), 0) + r.extra_per_day_avg:.0f}/day > 2x)"; continue
        load_wh[wh] = load_wh.get(wh, 0) + r.expected_moved_per_month
        load_acct[(wh, na)] = load_acct.get((wh, na), 0) + r.extra_per_day_avg
        picked.append(r.rule_name)
    return picked, blocked
# Suraj default (pass 4c): these join week 1 although their only blocker is 'weak at peak', with a peak-day pause.
FORCE_W1 = {'Shadowfax_GGN_zD_2kg': 'pause on peak days (Suraj default, 4c); alloc_config peak_dates is still EMPTY: fill it before go-live'}
op_ok = lambda r: all(b == 'weak at peak' for b in r.quality_block.split('; ') if b)
ok = A[(A.quality_block == '') | (A.rule_name.isin(FORCE_W1) & A.apply(op_ok, axis=1))]
lw, la = {}, {}
w1, b1 = greedy(ok, lw, la, 'week 1')
# week 2 = strong/mixed rules from (a) or (c) whose ONLY blockers are operational and can be cleared by the manager:
#   'weak at peak' -> run with a pause on peak days (peak_dates);  held -> after the courier confirms pickup capacity.
#   Metric blockers (FASR / lost / speed / RTO worse), indicative evidence, cost and expansion are never cleared here.
CC = R[R.list == LIST_C].copy()
CC['quality_block'] = CC.apply(quality_block, axis=1)
for df_ in (A, CC):
    for c in ['guards_needed', 'edits_needed', 'impact_score', 'impact_per_edit']:
        if c not in df_.columns: df_[c] = np.nan
CC['edits_needed'] = 1; CC['impact_score'] = nz(CC.expected_rto_change_per_month) + nz(CC.expected_customer_days_change_per_month) + nz(CC.cost_base_rs_pm)
CC['impact_per_edit'] = CC.impact_score
def op_only(r):
    blocks = [b for b in r.quality_block.split('; ') if b]
    return all(b == 'weak at peak' for b in blocks)
cand2 = pd.concat([A[~A.rule_name.isin(w1)], CC[~CC.rule_name.isin(w1)]])
cand2 = cand2[cand2.apply(op_only, axis=1)].sort_values('impact_per_edit', ascending=False)
la2 = {k: v for k, v in la.items()}
w2, b2 = greedy(cand2, lw, la2, 'week 2')   # caps cumulative: week 1 assumed live
COND = {}
for _, r in cand2[cand2.rule_name.isin(w2)].iterrows():
    c = []
    if 'weak at peak' in r.quality_block: c.append('pause on peak days (fill alloc_config peak_dates)')
    if r.list == LIST_C: c.append('courier confirms: ' + r.hold_reason)
    COND[r.rule_name] = '; '.join(c)
A = pd.concat([A, CC[CC.rule_name.isin(w2)]])
A['week'] = np.select([A.rule_name.isin(w1), A.rule_name.isin(w2)], ['week 1', 'week 2'], 'later')
COND.update({k: v for k, v in FORCE_W1.items() if k in w1})
A['week_condition'] = A.rule_name.map(COND).fillna('')
A['not_in_week1_because'] = [r.quality_block or b1.get(r.rule_name, '') or b2.get(r.rule_name, '') for _, r in A.iterrows()]
A.loc[A.week == 'week 1', 'not_in_week1_because'] = ''
A.loc[A.week == 'week 2', 'not_in_week1_because'] = [b1.get(n, '') for n in A[A.week == 'week 2'].rule_name]
CCrest = CC[~CC.rule_name.isin(A.rule_name)].copy(); CCrest['week'] = ''; CCrest['week_condition'] = ''; CCrest['not_in_week1_because'] = 'held: ' + CCrest.hold_reason
A = pd.concat([A, CCrest])
R = R.merge(A[['rule_name', 'quality_block', 'guards_needed', 'impact_score', 'impact_per_edit', 'week', 'week_condition', 'not_in_week1_because']], on='rule_name', how='left')

# ------------------------------------------------------------------ deploy files per list (each self-contained, guards included) + simulation
DEP, SIM = [], []
for tag, lst in [('a', LIST_A), ('b', LIST_B), ('c', LIST_C), ('d', LIST_D), ('e', LIST_E)]:
    x = R[R.list == lst]
    if not len(x): continue
    o = build_deploy(x, tag); o['list_order'] = o['order_in_' + tag]
    DEP.append(o); SIM.append(simulate(o, tag))
W1 = build_deploy(R[R.week == 'week 1'], 'w1'); SIM.append(simulate(W1, 'week 1'))
W12 = build_deploy(R[R.week.isin(['week 1', 'week 2'])], 'w12'); SIM.append(simulate(W12, 'week 1+2'))
DEP = pd.concat(DEP, ignore_index=True); SIM = pd.concat(SIM, ignore_index=True)
SIM.to_csv(OUT + 'R4b_first_match_simulation.csv', index=False)
SIMP = SIM[~SIM.kind.str.contains('guard')]
leak = SIMP[SIMP['parcels_caught_outside_intended_band (leak)'] > 0]
shadow = SIMP[(SIMP.caught_by_itself_share < 0.95) & SIMP.intended_parcels_3m.gt(0)]
R['first_match_self_share (own list)'] = R.rule_name.map(SIMP[SIMP.scope.isin(list('abcde'))].set_index('rule_name').caught_by_itself_share)

# ------------------------------------------------------------------ before-state (rollback) per rule
live_by_rule = LIVEOV.groupby('proposed_rule').live_rule.apply(lambda s: '; '.join(sorted(set(s)))).to_dict() if len(LIVEOV) else {}
def before_state(r):
    live = live_by_rule.get(r.pass4_rule_name, '')
    today = ', '.join(x for x in [r[f'today_P{k} (observed share)'] for k in range(1, 5)] if x)
    return (f"Today (Sep-Nov observed on these pincodes/weights): {today}. "
            + (f"Live rules seen that cover some of these pincodes: {live}. " if live else
               f"The live rule these parcels hit at {r.warehouse} is not on the screenshots: screenshot/export it before the change. ")
            + "Rollback = delete this rule (and its Keep_ guard, if any); nothing else moves.")
R['before_state (rollback)'] = R.apply(before_state, axis=1)

# ------------------------------------------------------------------ tier upside per scope (not in the base case)
E = pd.read_csv(OUT + 'E_landed_cost.csv')
nov = d[d.fwd & d.month.eq(LAST_M)]
TG = {'Shadowfax': (['test', 'Shadofax_NDD_Large'], [[10000, 5], [15000, 10]], int(nov.courier_partner.str.lower().str.contains('shadowfax', na=False).sum())),
      'Delhivery NDD': (['Delhivery NDD'], [[15000, 2], [30000, 4]], int((nov.account_code == 'Delhivery NDD').sum()))}
def tier_upside(x):
    out = {}
    for name, (accts, tiers, vnow) in TG.items():
        e = E[E.account_code.isin(accts)]; gross = np.average(e.fwd_avg, weights=e.fwd_n)
        into = x[x.new_account.isin(accts)].expected_moved_per_month.sum()
        out_ = x[x.today_main.fillna('').str.contains('|'.join(re.escape(' - ' + a + ' [') for a in accts))].expected_moved_per_month.sum()
        vol = vnow + into - out_
        out[name] = dict(new_volume=round(vol), tier_now=tier_discount_pct(tiers, vnow), tier_new=tier_discount_pct(tiers, vol),
                         effect=round(-vol * gross * (tier_discount_pct(tiers, vol) - tier_discount_pct(tiers, vnow)) / 100),
                         next_gap=min([t - vol for t, p in tiers if t > vol], default=0))
    return out

# ------------------------------------------------------------------ three-way totals
def totals(x):
    return dict(rules=len(x), moved=x.expected_moved_per_month.sum(), rto=x.expected_rto_change_per_month.sum(),
                days=x.expected_customer_days_change_per_month.sum(), cost_base=x.cost_base_rs_pm.sum())
TOT = []
scopes = [('(a) Phase 1 main', R.list == LIST_A), ('(a)+(c) incl. held', R.list.isin([LIST_A, LIST_C])),
          ('(a)+(b)+(c) all main-size', R.list.isin([LIST_A, LIST_B, LIST_C])), ('week 1 pack', R.week == 'week 1'), ('week 1+2', R.week.isin(['week 1', 'week 2']))]
for lab, sel in scopes:
    for ev, evs in [('strong only', ['strong']), ('strong + mixed', ['strong', 'mixed']), ('all', None)]:
        x = R[sel & (R.evidence.isin(evs) if evs else True)]
        t = totals(x); tu = tier_upside(x)
        TOT.append({'scope': lab, 'evidence': ev, **{k: round(v, 0) for k, v in t.items()},
                    'tier_upside_Shadowfax (not in base)': tu['Shadowfax']['effect'], 'Shadowfax_new_volume': tu['Shadowfax']['new_volume'],
                    'tier_upside_DelhiveryNDD (not in base)': tu['Delhivery NDD']['effect'], 'DelhiveryNDD_new_volume': tu['Delhivery NDD']['new_volume']})
TOT = pd.DataFrame(TOT); TOT.to_csv(OUT + 'R4b_totals_three_ways.csv', index=False)

# ------------------------------------------------------------------ write files
COLS = ['list', 'list_order', 'week', 'rule_name', 'kind', 'change', 'what_changes', 'guard_for', 'materiality', 'delivery_type', 'warehouse', 'pickup_pincodes',
        'weight_max_g', 'intended_weight_min_g', 'channel_exclusions', 'drop_pincodes', 'pincode_count', 'list_chars',
        'today_P1 (observed share)', 'today_P2 (observed share)', 'today_P3 (observed share)', 'today_P4 (observed share)',
        'P1', 'P2', 'P3', 'P4', 'P1_account_code', 'P2_account_code', 'P3_account_code', 'P4_account_code', 'new_account',
        'evidence', 'evidence_pass4', 'strong_share_of_moved', 'win_type', 'worse_metrics', 'cross_class', 'class_change',
        'expected_moved_per_month', 'expected_rto_change_per_month', 'expected_customer_days_change_per_month',
        'cost_base_rs_pm', 'cost_basis', 'cost_per_rto_avoided_rs', 'cost_per_customer_day_saved_rs', 'tier_upside_rs_pm (not in base)',
        'expected_cost_change_rs_pm (landed)', 'contract_fwd_per_parcel_new', 'contract_fwd_per_parcel_today', 'contract_cost_change_rs_pm (fwd only, approx zones)',
        'hold_needs_courier_confirmation', 'hold_reason', 'week_condition', 'new_account_sdp_am_at_wh', 'new_account_pickups_per_day_now', 'extra_per_day_avg',
        'extra_parcels_per_day_peak', 'load_ratio_after (new/now)', 'peak_flag', 'P2_check_vs_standard', 'P3_check_vs_standard', 'P2_weak',
        'other_pay_check', 'quality_block', 'impact_score', 'guards_needed', 'impact_per_edit', 'not_in_week1_because',
        'first_match_self_share (own list)', 'before_state (rollback)', 'cod_prepaid_disagree', 'cod_vs_prepaid', 'reason',
        'zones (analysis only)', 'parcels_in_rule_SepNov_non_amazon', 'amazon_selfship_share_excluded', 'pass4_rule_name', 'moved_basis (4b)', 'materiality_pass4', 'pass4_moved_per_month', 'pass4_expected_rto_change_per_month', 'pass4_cost_change_best_rs_pm']
for c in COLS:
    if c not in DEP.columns: DEP[c] = ''
DEP = DEP.merge(R[['rule_name', 'week', 'week_condition', 'before_state (rollback)', 'first_match_self_share (own list)', 'quality_block', 'impact_score', 'guards_needed',
                   'impact_per_edit', 'not_in_week1_because']].rename(columns=lambda c: c if c == 'rule_name' else c + '_r'), on='rule_name', how='left')
for c in ['week', 'week_condition', 'before_state (rollback)', 'first_match_self_share (own list)', 'quality_block', 'impact_score', 'guards_needed', 'impact_per_edit', 'not_in_week1_because']:
    DEP[c] = DEP[c + '_r']
def logic(r):
    t = f"delivery_type = FORWARD AND pickup_pincode In {r.pickup_pincodes} AND drop_pincode In <{r.pincode_count} pincodes> AND weight <= {int(r.weight_max_g)}"
    for ch in str(r.channel_exclusions).split(','):
        if ch: t += f" AND channel_name != {ch}"
    ps = [r[f'P{i}_account_code'] for i in range(1, 5) if isinstance(r[f'P{i}_account_code'], str) and r[f'P{i}_account_code']]
    return t + ' | Carriers: ' + ', '.join(f"P{i + 1} {cp_name(a)}" for i, a in enumerate(ps))
DEP['logic_summary'] = DEP.apply(logic, axis=1)
COLS2 = COLS + ['logic_summary']
LIVE_LISTS = [LIST_A, LIST_B, LIST_C, LIST_E]
DEP[DEP.list.isin(LIVE_LISTS)][COLS2].to_csv(os.path.join(DISC, 'rule_proposals.csv'), index=False)
DEP[DEP.list == LIST_D][COLS2].to_csv(os.path.join(DISC, 'rule_proposals_pilot.csv'), index=False)
RM = R[R.list == REMOVED].copy(); RM['list_order'] = ''; RM['guard_for'] = ''
for c in COLS2:
    if c not in RM.columns: RM[c] = ''
RM['logic_summary'] = RM.apply(logic, axis=1)
RM[['removed_reason'] + COLS2].to_csv(os.path.join(DISC, 'rule_proposals_removed.csv'), index=False)
# conflicts: pass-4 keys + B3 sets
C = pd.read_csv(os.path.join(DISC, 'rule_cod_prepaid_conflicts.csv'))
if 'source' in C.columns: C = C[~C.source.astype(str).str.startswith('pass 4b')]
C['source'] = 'pass 4: merged COD+Prepaid key raises RTO'
CS = R[R.list == CONFLICT]
if len(CS):
    C = pd.concat([C, pd.DataFrame({'facility': CS.warehouse, 'zone': 'set', 'cap': CS.weight_max_g, 'P1_proposed': CS.P1, 'today_main': CS.today_main,
                                    'moved_pm': CS.expected_moved_per_month, 'rto_change_pm': CS.expected_rto_change_per_month,
                                    'days_change_pm': CS.expected_customer_days_change_per_month, 'cost_change_pm': CS.cost_base_rs_pm,
                                    'why': CS.other_pay_check, 'source': 'pass 4b (B3): pincode set found on one payment mode; other mode really worse',
                                    'rule_name': CS.rule_name, 'drop_pincodes': CS.drop_pincodes})], ignore_index=True)
C.to_csv(os.path.join(DISC, 'rule_cod_prepaid_conflicts.csv'), index=False)
# this week's actions = week 1 + week 2 + the rest of (a) with the reason
TW = R[(R.list == LIST_A) | R.week.isin(['week 1', 'week 2'])].copy()
TW['week_rank'] = TW.groupby('week').impact_per_edit.rank(ascending=False, method='first').astype(int)
TW['_w'] = TW.week.map({'week 1': 0, 'week 2': 1, 'later': 2})
TW = TW.sort_values(['_w', 'week_rank'])
TWC = ['week', 'week_rank', 'week_condition', 'list', 'rule_name', 'warehouse', 'what_changes', 'evidence', 'win_type', 'worse_metrics', 'pincode_count', 'weight_max_g', 'guards_needed',
       'expected_moved_per_month', 'extra_per_day_avg', 'extra_parcels_per_day_peak', 'new_account_pickups_per_day_now', 'load_ratio_after (new/now)',
       'new_account_sdp_am_at_wh', 'expected_rto_change_per_month', 'expected_customer_days_change_per_month', 'cost_base_rs_pm', 'cost_per_rto_avoided_rs',
       'tier_upside_rs_pm (not in base)', 'peak_flag', 'impact_per_edit', 'not_in_week1_because',
       'today_P1 (observed share)', 'today_P2 (observed share)', 'P1', 'P2', 'P3', 'P4', 'before_state (rollback)']
TW[TWC].to_csv(os.path.join(DISC, 'this_week_actions.csv'), index=False)
for c in COLS2:
    if c not in W1.columns: W1[c] = ''
W1['list_order'] = W1['order_in_w1']; W1['logic_summary'] = W1.apply(logic, axis=1)
W1 = W1.merge(R[['rule_name', 'before_state (rollback)']].rename(columns={'before_state (rollback)': 'bs'}), on='rule_name', how='left')
W1['before_state (rollback)'] = W1.bs.fillna('Guard rule: delete it together with its parent rule.')
W1[COLS2].to_csv(os.path.join(PACK_DIR, 'pilot_pack_week1_rules.csv'), index=False)

# ------------------------------------------------------------------ edits vs live rules: Suraj defaults + list labels
ED = pd.read_csv(os.path.join(DISC, 'rule_edits_vs_current.csv'))
ED = ED[~ED.live_rule.str.startswith('GGN rules after')].copy()
ED.loc[ED.live_rule.str.startswith('#3'), 'action'] = 'RECOMMEND SWITCH OFF (manager decides)'
ED.loc[ED.live_rule.str.startswith('#8'), 'action'] = 'RECOMMEND SWITCH OFF (manager decides)'
kolA = R[(R.warehouse == 'Kolkata') & R.list.isin([LIST_A, LIST_B, LIST_C])]
ED.loc[ED.live_rule.str.startswith('#2?'), 'after'] = ('P1 ElasticRun (keep). P2 Bluedart - Bluedart_b2c (it already takes the fallback), Shadowfax - test lower. '
    + ('Kolkata rules to sit above it: ' + ', '.join(f"{n} [{l}]" for n, l in zip(kolA.rule_name, kolA.list)) if len(kolA) else 'No Kolkata rule in lists (a)-(c).'))
add = []
for _, r in R[(R.warehouse == 'Delhi') & R.list.isin([LIST_A, LIST_B, LIST_C])].iterrows():
    lo = LIVEOV[LIVEOV.proposed_rule == r.pass4_rule_name]
    add.append({'live_rule': 'GGN rules after #5 (#6/#7 not on screen)', 'action': f"add {r.rule_name} [{r.list}] above the GGN catch-all",
                'before': 'not visible (rules #6/#7 are off-screen)', 'after': f"{r.pincode_count} pincodes, weight <= {r.weight_max_g}; " + r.what_changes,
                'pincodes_to_add': f"{r.pincode_count} pincodes (rule_proposals.csv)", 'pincodes_to_remove': '',
                'evidence': f"{r.evidence}, {r.win_type}; {r.expected_moved_per_month:.0f} parcels/month",
                'reason': ('no overlap with the readable #3/#4/#5 lists' if lo.common_by_visible_prefix.sum() == 0 else
                           'overlaps live rules: ' + '; '.join(lo.live_rule + ' (' + lo.common_by_visible_prefix.astype(str) + ' by prefix)'))})
ED = pd.concat([ED, pd.DataFrame(add)], ignore_index=True)
ED.to_csv(os.path.join(DISC, 'rule_edits_vs_current.csv'), index=False)

# ------------------------------------------------------------------ B8 courier readiness notes + rollback before-state (week-1 pack)
for WEEK, SUF in [('week 1', ''), ('week 2', '_week2')]:
    WK = R[R.week == WEEK].copy()
    WK['courier'] = WK.new_account.map(lambda a: CP_COURIER.get(a, a))
    for courier, g in WK.groupby('courier'):
        safe = re.sub(r'[^A-Za-z0-9]+', '_', courier).strip('_')
        pins_rows = []
        L = [f"# Readiness note: {courier}", '', 'Frido, forward B2C parcels. Pilot start date: **[DD MMM 2026]** (to be confirmed with you). Duration: 4 weeks, then review.' + ('' if WEEK == 'week 1' else ' (Second wave: starts only after you confirm the points below.)'), '',
             'We plan to send you more parcels from the pickup points below. Please confirm, for each line:',
             '1. You can pick up the extra parcels every day, including peak days.',
             '2. You service every pincode in the attached list (flag any you do not, or any that are ODA).',
             '3. Your pickup slot covers parcels manifested before 12:00, and the same-day pickup cut-off at that warehouse.', '',
             '| Warehouse | Pickup pincode(s) | Your account | Weight | Drop pincodes | Extra parcels / day (avg) | Extra on a peak day | Your pickups / day there today |',
             '|---|---|---|---|---|---|---|---|']
        for _, r in g.iterrows():
            L.append(f"| {r.warehouse} | {r.pickup_pincodes} | {cp_name(r.new_account)} | up to {r.weight_max_g / 1000:g} kg | {r.pincode_count} | "
                     f"{r.extra_per_day_avg:.0f} | {r.extra_parcels_per_day_peak:.0f} | {r.new_account_pickups_per_day_now:.0f} |")
            pins_rows += [{'warehouse': r.warehouse, 'pickup_pincodes': r.pickup_pincodes, 'account': cp_name(r.new_account), 'weight_max_g': r.weight_max_g, 'drop_pincode': p}
                          for p in sorted(r._pins)]
        L += ['', f"Total extra: about {g.extra_per_day_avg.sum():.0f} parcels a day on average, about {g.extra_parcels_per_day_peak.sum():.0f} on a peak day.", '',
              f"Pincode list: `courier_readiness_{safe}{SUF}_pincodes.csv` ({len(pins_rows):,} rows).", '',
              'Contact: Frido logistics team. [name / phone to fill]', '',
              '---', 'Internal (remove before sending):', '']
        for _, r in g.iterrows():
            L.append(f"- `{r.rule_name}`: {r.what_changes}; same-day pickup today {r.new_account_sdp_am_at_wh:.0%}; before-state: {r['before_state (rollback)']}")
        open(os.path.join(PACK_DIR, f'courier_readiness_{safe}{SUF}.md'), 'w', encoding='utf8').write('\n'.join(L) + '\n')
        pd.DataFrame(pins_rows).to_csv(os.path.join(PACK_DIR, f'courier_readiness_{safe}{SUF}_pincodes.csv'), index=False)
BS = W1[['list_order', 'rule_name', 'kind', 'guard_for', 'warehouse', 'weight_max_g', 'pincode_count', 'P1', 'P2', 'P3', 'P4',
         'today_P1 (observed share)', 'today_P2 (observed share)', 'today_P3 (observed share)', 'today_P4 (observed share)', 'before_state (rollback)']]
BS.to_csv(os.path.join(PACK_DIR, 'week1_rollback_before_state.csv'), index=False)
for c in COLS2:
    if c not in W12.columns: W12[c] = ''
W12 = W12.merge(R[['rule_name', 'before_state (rollback)', 'week']].rename(columns={'before_state (rollback)': 'bs', 'week': 'wk'}), on='rule_name', how='left')
W12['before_state (rollback)'] = W12.bs.fillna('Guard rule: delete it together with its parent rule.')
W12['list_order'] = W12['order_in_w12']; W12['week'] = W12.wk.fillna('guard'); W12['logic_summary'] = W12.apply(logic, axis=1)
W12[COLS2].to_csv(os.path.join(PACK_DIR, 'pilot_pack_week1_2_rules.csv'), index=False)
W12[W12.week.ne('week 1')][BS.columns].to_csv(os.path.join(PACK_DIR, 'week2_rollback_before_state.csv'), index=False)

pickle.dump({'R': R, 'DEP': DEP, 'SIM': SIM, 'TOT': TOT, 'W1': W1, 'leak': leak, 'shadow': shadow, 'tier': {lab: tier_upside(R[sel]) for lab, sel in scopes}},
            open(OUT + 'R4b_final.pkl', 'wb'))

pd.set_option('display.width', 260); pd.set_option('display.max_colwidth', 90)
print(R.list.value_counts())
print(TOT.to_string())
print('removed:'); print(R[R.list == REMOVED][['rule_name', 'removed_reason']].to_string())
print('conflict sets:'); print(R[R.list == CONFLICT][['rule_name', 'other_pay_check']].to_string())
print('set checks:'); print(R[R.kind.str.contains('set')][['rule_name', 'list', 'other_pay_check']].to_string())
print(R[R.list.isin([LIST_A, LIST_C, LIST_B])][['list', 'rule_name', 'evidence', 'win_type', 'expected_moved_per_month', 'extra_per_day_avg', 'new_account_pickups_per_day_now',
      'load_ratio_after (new/now)', 'new_account_sdp_am_at_wh', 'cost_base_rs_pm', 'cost_per_rto_avoided_rs', 'week', 'not_in_week1_because', 'hold_reason']].to_string())
print('guards per list', DEP[DEP.kind.eq('guard (keep today)')].list.value_counts().to_dict())
print('leaks', len(leak)); print(leak.to_string())
print('shadowed <95%'); print(shadow[['scope', 'rule_name', 'intended_parcels_3m', 'caught_by_itself_share', 'taken_by_earlier_rule']].to_string())
print('W1 deploy rows', len(W1))
print(R[R.week.isin(['week 1','week 2'])][['week','list','rule_name','evidence','expected_moved_per_month','expected_rto_change_per_month','expected_customer_days_change_per_month','cost_base_rs_pm','week_condition']].to_string())
print(R[R.list.isin([LIST_A, LIST_C])][['rule_name','quality_block']].to_string())
