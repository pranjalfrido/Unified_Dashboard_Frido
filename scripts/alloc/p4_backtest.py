# Ported from navigator_handoff/courier_allocation/discovery/pass4/p4_backtest.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""PASS 4 / R2 + warehouse map check.
1. Warehouse by pickup pincode vs the pickup-city map: differences, and pincode 122001 usage.
2. Back-test of the visible live rules (#2? KOL, #3, #4, #5, #8): for forward AWBs, which account ClickPost used vs the rule's P1.
   Drop lists are cut off on the screenshots, so membership is computed two ways:
     visible  = only the drop pincodes readable on screen (exact, small)
     extended = same visible conditions, drop pincodes sharing the visible 3-digit prefixes (assumption; labelled)
   Periods: Sep-Nov 2026 (asked) and since each rule's last update (to 15 Dec).
"""
import numpy as np, pandas as pd
from p4_common import CACHE, OUT, CURRENT_RULES, wh_by_pin, cp_name, disp, ACTIVE_PINS, DISC, SLIM
import os

d = pd.read_pickle(SLIM)
f = d[d.fwd].copy()
f['wh'] = [wh_by_pin(p, c) for p, c in zip(f.ppin, f.facility)]
last_ship = d.groupby('account_code').created_ts.max()
ACTIVE = set(last_ship[last_ship >= pd.Timestamp('2026-11-16')].index)

# ------------------------------------------------------------------ 1. warehouse map differences (12 months)
W = f[(f.created_ts >= '2025-12-01') & (f.created_ts < '2026-12-01')]
x = W.groupby(['facility', 'wh']).agg(awbs=('awb', 'size'), first=('created_ts', 'min'), last=('created_ts', 'max'),
                                      pickup_pincodes=('ppin', lambda s: ','.join(s.value_counts().index[:8]))).reset_index()
x['differs'] = x.facility != x.wh
x.rename(columns={'facility': 'warehouse_by_pickup_city (old)', 'wh': 'warehouse_by_pickup_pincode (new)'}).to_csv(OUT + 'R2_warehouse_map_differences.csv', index=False)
p122 = f[f.ppin == '122001']
pin122 = {'awbs_12m': int((W.ppin == '122001').sum()), 'awbs_SepNov': int(p122[p122.month.isin(['2026-09', '2026-10', '2026-11'])].shape[0]),
          'last_awb': str(p122.created_ts.max()), 'awbs_after_2026-09-03': int((p122.created_ts > '2026-09-04').sum()),
          'first_awb_122503': str(f[f.ppin == '122503'].created_ts.min())}
inactive_pins = f[~f.ppin.isin(ACTIVE_PINS)].groupby('ppin').agg(awbs=('awb', 'size'), last=('created_ts', 'max'), wh=('wh', 'first')).sort_values('awbs', ascending=False)
inactive_pins.head(15).to_csv(OUT + 'R2_pickup_pincodes_not_on_active_list.csv')

# ------------------------------------------------------------------ 2. back-test
R = {str(r['order']): r for r in CURRENT_RULES['rules']}
STORE = f.wh.eq('Store (hyperlocal)')
def members(rule, basis, x):
    o = str(rule['order'])
    pick = x.ppin.isin(rule['pickup_pincodes']) if rule.get('pickup_pincodes') else pd.Series(True, index=x.index)
    if o == '8':
        pick = x.ppin.isin(rule['pickup_pincodes']) if basis == 'visible' else STORE.reindex(x.index, fill_value=False)
        return pick
    m = pick.copy()
    if rule.get('weight_max_g'): m &= x.weight_g.le(rule['weight_max_g'])
    for ch in rule.get('channel_exclusions') or []: m &= x.channel_name.ne(ch)
    vis = rule.get('drop_pincodes_visible') or []
    if basis == 'visible':
        if not vis: return pd.Series(False, index=x.index)
        return m & x.pin.isin(vis)
    pref = sorted({p[:3] for p in vis}) if vis else ([rule['drop_prefix_visible'][:3]] if rule.get('drop_prefix_visible', '')[:3].isdigit() and len(rule.get('drop_prefix_visible', '')) >= 3 else [])
    if not pref: return pd.Series(False, index=x.index)
    return m & x.pin.str[:3].isin(pref)

ORDER = ['2?', '3', '4', '5', '8']
periods = {'Sep-Nov 2026': (pd.Timestamp('2026-09-01'), pd.Timestamp('2026-12-01'))}
rows, summ = [], []
for basis in ['visible', 'extended']:
    for pname, (a, b) in list(periods.items()) + [('since last update', (None, None))]:
        for o in ORDER:
            rule = R[o]
            if pname == 'since last update':
                a, b = pd.Timestamp(rule['updated'][:10]), pd.Timestamp('2026-12-16')
            x = f[(f.created_ts >= a) & (f.created_ts < b)]
            m = members(rule, basis, x)
            # first match wins: drop AWBs that an EARLIER visible rule (same basis) already takes (#3 has no readable list -> SKYE Air AWBs)
            for o2 in ORDER[:ORDER.index(o)]:
                m &= ~members(R[o2], basis, x)
            if o != '3': m &= x.account_code.ne('SKYE Air') | (o == '3')
            y = x[m]
            if o == '3': y = x[x.ppin.isin(rule['pickup_pincodes']) & x.account_code.eq('SKYE Air')]
            n = len(y)
            vc = y.account_code.value_counts()
            pl = rule['carriers']
            p1 = vc.get(pl[0], 0)
            p2p = sum(vc.get(c, 0) for c in pl[1:])
            other = n - p1 - p2p
            summ.append({'rule': f"#{o} {rule['name']}", 'membership': basis, 'period': pname, 'from': a.date(), 'to': (b - pd.Timedelta(days=1)).date(),
                         'awbs': n, 'P1_account': cp_name(pl[0]), 'P1_active': pl[0] in ACTIVE,
                         'served_by_P1_pct': p1 / n if n else np.nan, 'served_by_visible_P2plus_pct': p2p / n if n else np.nan,
                         'served_by_account_not_visible_pct': other / n if n else np.nan,
                         'alert_P1_below_85pct': bool(n >= 100 and p1 / n < 0.85),
                         'note': ('drop list not readable: rows are the AWBs that went to Skye Air from GGN (rule #3 is the only Skye Air rule seen)' if o == '3' else
                                  'P5/P6 visible; hidden slots none' if o == '5' else f"{rule.get('carriers_hidden', 0)} carriers hidden on screen ('+n More'): 'not visible' may be a hidden P-slot")})
            for acct, k in vc.items():
                role = f"P{pl.index(acct) + 1}" if acct in pl else 'not visible (hidden slot or outside rule)'
                rows.append({'rule': f"#{o} {rule['name']}", 'membership': basis, 'period': pname, 'account': cp_name(acct), 'account_code': acct,
                             'display': disp(acct), 'role_in_rule': role, 'account_active': acct in ACTIVE, 'awbs': int(k), 'share': k / n})
S = pd.DataFrame(summ); D = pd.DataFrame(rows)
# outside any visible rule (Sep-Nov)
x = f[(f.created_ts >= '2026-09-01') & (f.created_ts < '2026-12-01')]
anym = pd.Series(False, index=x.index)
for o in ORDER: anym |= members(R[o], 'extended', x)
anym |= x.ppin.isin(R['3']['pickup_pincodes']) & x.account_code.eq('SKYE Air')
outside = {'forward_awbs_SepNov': len(x), 'in_a_visible_rule_extended': int(anym.sum()), 'outside_visible_rules': int((~anym).sum()),
           'outside_share': float((~anym).mean()),
           'outside_by_warehouse': x[~anym].assign(wh=lambda t: [wh_by_pin(p, c) for p, c in zip(t.ppin, t.facility)]).wh.value_counts().to_dict()}
# monthly P1 share for #4 and #5 (extended) to see the trend
mon = []
for o in ['4', '5', '2?']:
    rule = R[o]
    for mth in ['2026-09', '2026-10', '2026-11', '2026-12']:
        x = f[f.month.eq(mth)]
        m = members(rule, 'extended', x)
        for o2 in ORDER[:ORDER.index(o)]: m &= ~members(R[o2], 'extended', x)
        y = x[m & x.account_code.ne('SKYE Air')]
        if len(y): mon.append({'rule': f"#{o} {rule['name']}", 'month': mth, 'awbs': len(y), 'P1_share': (y.account_code == rule['carriers'][0]).mean(),
                               'top_fallback': disp(y[y.account_code != rule['carriers'][0]].account_code.value_counts().index[0]) if (y.account_code != rule['carriers'][0]).any() else ''})
M = pd.DataFrame(mon)
with open(os.path.join(DISC, 'routing_backtest.csv'), 'w', encoding='utf8', newline='') as fh:
    S.to_csv(fh, index=False)
D.to_csv(OUT + 'R2_routing_backtest_accounts.csv', index=False)
M.to_csv(OUT + 'R2_routing_backtest_monthly.csv', index=False)
import json
json.dump({'pincode_122001': pin122, 'outside_visible_rules': outside}, open(OUT + 'R2_facts.json', 'w'), indent=1, default=str)
pd.set_option('display.width', 250); pd.set_option('display.max_colwidth', 60)
print(x.shape if False else '')
print(pd.read_csv(OUT + 'R2_warehouse_map_differences.csv').query('differs').to_string())
print(inactive_pins.head(12).to_string())
print(json.dumps(pin122, default=str)); print(json.dumps(outside, default=str))
print(S.drop(columns=['note']).round(3).to_string())
print(M.round(3).to_string())
print(D[(D.period == 'Sep-Nov 2026') & (D.membership == 'extended')].round(3).to_string())
