# Ported from navigator_handoff/courier_allocation/discovery/finalize.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""Joins cost onto the recommended priorities, summarises clean wins vs trade-offs, pickup alerts, class changes,
projects contract tiers, builds a worked example, sums bytes. REFINEMENT RUN: speed = AWB created -> delivered."""
import pandas as pd, numpy as np
from engine import monthly_counts, compare, harm, common
from prep import in_window, wilson
from cfg import CACHE, disp
import os
from paths import OUT as O, CFG_DIR, ENRICHED
P = pd.read_csv(O + 'B_recommended_priority.csv'); E = pd.read_csv(O + 'E_landed_cost.csv')
lc = E.set_index(['account_code', 'pay', 'zone', 'band']).landed_cost_per_delivered
g = lambda a, p, z, b: lc.get((a, p, z, b), np.nan)
P['landed_cost_first'] = [g(a, p, z, b) for a, p, z, b in zip(P.priority_1_account_code, P.pay, P.zone, P.band)]
P['landed_cost_today_main'] = [g(a, p, z, b) for a, p, z, b in zip(P.today_main_account_code, P.pay, P.zone, P.band)]
P['expected_cost_change_per_month_rs'] = np.where(P.change_vs_today == 'yes', P.expected_shipments_moved_per_month * (P.landed_cost_first - P.landed_cost_today_main), 0)
P['expected_speed_days_per_month'] = np.where(P.change_vs_today == 'yes', P.expected_shipments_moved_per_month * P.expected_speed_change_days_on_moved, 0)
# ---- PASS 3: volume-tier effect (courier_contracts.json) at the new monthly volume -------------------------------
# Assumption: ledger forward cost is already net of the tier each account is in today (Nov volume).
# Tier effect = new monthly volume x pre-discount forward cost x (current tier % - new tier %); forward freight only.
import json
cont = json.load(open(os.path.join(CFG_DIR, 'courier_contracts.json'), encoding='utf8'))['couriers']
VT = pd.read_csv(O + 'E_volume_tiers_now.csv').set_index('courier')
TIER_GROUPS = {'Shadowfax': (['test', 'Shadofax_NDD_Large'], cont['Shadowfax']['volumeTiers']['discountPct']),
               'Delhivery NDD': (['Delhivery NDD'], cont['Delhivery']['volumeTiers']['discountPct'])}
NOV = {'Shadowfax': VT.loc['Shadowfax', 'shipments_Nov26'], 'Delhivery NDD': VT.loc['Delhivery', 'shipments_Nov26']}
tier_pct = lambda v, tiers: max([p for thr, p in tiers if v >= thr] + [0])
chg = P[P.change_vs_today == 'yes']
tier_rows = []; P['tier_effect_rs_pm'] = 0.0
for name, (accts, tiers) in TIER_GROUPS.items():
    e = E[E.account_code.isin(accts)]
    fwd_net = np.average(e.fwd_avg, weights=e.fwd_n)
    cur = tier_pct(NOV[name], tiers); base = fwd_net / (1 - cur / 100)
    prev_eff = 0.0
    for scen, sel in [('strong', chg.evidence == 'strong'), ('strong + indicative', chg.evidence.isin(['strong', 'indicative']))]:
        x = chg[sel]
        net = x[x.priority_1_account_code.isin(accts)].expected_shipments_moved_per_month.sum() - x[x.today_main_account_code.isin(accts)].expected_shipments_moved_per_month.sum()
        vol = NOV[name] + net; new = tier_pct(vol, tiers)
        eff = -vol * base * (new - cur) / 100
        nxt = [thr for thr, p in tiers if thr > vol]
        tier_rows.append({'tier_account': name, 'scenario': scen, 'Nov_volume': int(NOV[name]), 'net_moved_in_per_month': round(net), 'new_volume': round(vol),
                          'tier_now_pct': cur, 'tier_new_pct': new, 'fwd_cost_net_now_rs': round(fwd_net, 1), 'fwd_cost_pre_discount_rs': round(base, 1),
                          'tier_effect_rs_per_month': round(eff), 'short_of_next_tier': (nxt[0] - round(vol)) if nxt else 0,
                          'value_if_next_tier_reached_rs_pm': round(-max(vol, nxt[0]) * base * (tier_pct(nxt[0], tiers) - cur) / 100) if nxt else 0})
        # allocate the increment of this scenario to the cells that move volume into the account, by moved volume
        inc = eff - prev_eff; prev_eff = eff
        tgt = x[x.priority_1_account_code.isin(accts) & (x.evidence == ('strong' if scen == 'strong' else 'indicative'))]
        if inc and len(tgt):
            P.loc[tgt.index, 'tier_effect_rs_pm'] += inc * tgt.expected_shipments_moved_per_month / tgt.expected_shipments_moved_per_month.sum()
TIERS = pd.DataFrame(tier_rows); TIERS.to_csv(O + 'E_tier_effect.csv', index=False); print(TIERS.to_string())
P['cost_change_incl_tier_rs_pm'] = P.expected_cost_change_per_month_rs.fillna(0) + P.tier_effect_rs_pm
P.to_csv(O + 'B_recommended_priority_with_cost.csv', index=False)
ch = P[P.change_vs_today == 'yes'].copy()
agg = dict(cells=('pay', 'size'), shipments_pm=('shipments_per_month_SepNov', 'sum'), moved_pm=('expected_shipments_moved_per_month', 'sum'),
           rto_change_pm=('expected_rto_change_per_month', 'sum'), speed_days_change_pm=('expected_speed_days_per_month', 'sum'),
           cost_change_pm=('expected_cost_change_per_month_rs', 'sum'), tier_effect_pm=('tier_effect_rs_pm', 'sum'),
           cost_incl_tier_pm=('cost_change_incl_tier_rs_pm', 'sum'), cost_known_moved_pm=('_ck', 'sum'),
           pickup_alerts=('_pa', 'sum'), alert_below_50=('_pb', 'sum'), alert_slower_pickup=('_ps', 'sum'), cross_class=('cross_class', 'sum'))
ch['_ck'] = np.where(ch.landed_cost_first.notna() & ch.landed_cost_today_main.notna(), ch.expected_shipments_moved_per_month, 0)
ch['_pa'] = ch.pickup_alert.fillna('').ne('')
ch['_pb'] = ch.pickup_alert.fillna('').str.contains('BELOW'); ch['_ps'] = ch.pickup_alert.fillna('').str.contains('SLOWER PICKUP')
summary = ch.groupby(['evidence', 'win_type']).agg(**agg)
summary.to_csv(O + 'B_change_summary.csv'); print(summary.round(0).to_string())
bypay = ch.groupby(['evidence', 'win_type', 'pay']).agg(**agg); bypay.to_csv(O + 'B_change_summary_by_pay.csv'); print(bypay.round(0).to_string())
flows = ch.groupby(['evidence', 'win_type', 'today_main', 'priority_1_account_code', 'class_change']).agg(cells=('pay', 'size'),
    moved_pm=('expected_shipments_moved_per_month', 'sum'), rto_pm=('expected_rto_change_per_month', 'sum'),
    speed_days_pm=('expected_speed_days_per_month', 'sum'), cost_pm=('expected_cost_change_per_month_rs', 'sum'), tier_pm=('tier_effect_rs_pm', 'sum')).reset_index()
flows.insert(4, 'to', flows.priority_1_account_code.map(disp))
flows = flows.sort_values('moved_pm', ascending=False); flows.to_csv(O + 'B_change_flows.csv', index=False)
print(flows.round(1).head(20).to_string())
wm = ch.worse_metrics.fillna('').str.split('; ').explode()
wm = wm[wm != ''].str.split(' worse').str[0]
wmc = pd.DataFrame({'metric': wm, 'moved': ch.loc[wm.index, 'expected_shipments_moved_per_month'], 'evidence': ch.loc[wm.index, 'evidence']})
wmc = wmc.groupby(['evidence', 'metric']).agg(cells=('moved', 'size'), moved_pm=('moved', 'sum')); wmc.to_csv(O + 'B_tradeoff_metrics.csv'); print(wmc.round(0))
only_pick = ch[(ch.win_type_pass2_rule == 'trade-off') & (ch.win_type == 'clean win')]
print('relabelled to clean win (only pickup was worse):', len(only_pick), 'cells, moved/mo', round(only_pick.expected_shipments_moved_per_month.sum()))
pd.Series({'tradeoff_only_pickup_cells': len(only_pick), 'tradeoff_only_pickup_moved_pm': only_pick.expected_shipments_moved_per_month.sum()}).to_csv(O + 'B_tradeoff_only_pickup.csv', header=['value'])
ch[ch._pa][['group', 'pay', 'zone', 'band', 'facility', 'today_main', 'priority_1', 'priority_1_account_code', 'first_same_day_pickup_am', 'pickup_worse', 'expected_shipments_moved_per_month', 'evidence', 'win_type', 'pickup_alert']].to_csv(O + 'B_pickup_alerts.csv', index=False)
for acct, thr in [('Delhivery NDD', '15k = 2% off, 30k = 4% off'), ('test', 'Shadowfax total: 10k = 5%, 15k = 10%')]:
    add = ch[(ch.evidence == 'strong') & (ch.priority_1_account_code == acct)].expected_shipments_moved_per_month.sum()
    add_all = ch[ch.priority_1_account_code == acct].expected_shipments_moved_per_month.sum()
    print(disp(acct), 'strong moves add', round(add), '| all moves add', round(add_all), 'shipments/month;', thr)
# (worked example + BigQuery bytes log removed in the app port: report writing only)
