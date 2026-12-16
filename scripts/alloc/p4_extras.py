# Ported from navigator_handoff/courier_allocation/discovery/pass4/p4_extras.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""PASS 4 extras: reverse rules, edits vs the live rules, this week's actions, cutoff split, ElasticRun minimum per pickup pincode.
Read-only; local cache + pass-4 outputs."""
import pickle, json, os
import numpy as np, pandas as pd
from p4_common import CACHE, OUT, DISC, WH_PINS, WH_CODE, CAP_OF_BAND, CAP_LABEL, cp_name, cp_label, disp, cls, dc, wh_by_pin, CURRENT_RULES
from prep import in_window
from p4_common import SLIM
from asof import ACTIVE_SINCE, REC

FIN = pickle.load(open(OUT + 'R1_rules_final.pkl', 'rb'))
R = FIN['R']; LIVEOV = FIN['LIVEOV']
d = pd.read_pickle(SLIM)
last_ship = d.groupby('account_code').created_ts.max()
ACTIVE = set(last_ship[last_ship >= pd.Timestamp(ACTIVE_SINCE)].index)
SN = d[d.month.isin(REC)]

# ------------------------------------------------------------------ 1. reverse rules (from D_reverse_priority, changes only)
RV = pd.read_csv(OUT + 'D_reverse_priority.csv')
rv = in_window(d[~d.fwd & d.scope_b2c]).copy()
rv['wh'] = [wh_by_pin(p, c) for p, c in zip(rv.pin, rv.facility)]          # reverse: pin = warehouse (drop), ppin = customer
rv['cap'] = rv.band.map(CAP_OF_BAND)
RV['return_wh'] = RV.return_facility.replace({'Other': 'Pune'})           # 'Other' = 410507 by drop city; by pincode it is Pune
RV['cap'] = RV.band.map(CAP_OF_BAND)
# 'Other' = returns to 410507 (by drop city); by pincode that is Pune. They are < 1% of returns and duplicate Pune cells with a
# different P1, so only the Pune cells make rules (the 'Other' rows are listed in the report as a mapping note).
ch = RV[(RV.change_vs_today == 'yes') & (RV.return_facility != 'Other')].copy()
ch['p3'] = list(zip(ch.priority_1_account_code, ch.priority_2_account_code.fillna(''), ch.priority_3_account_code.fillna('')))
rev_rules = []
for (wh, p3), g in ch.groupby(['return_wh', 'p3']):
    for (zone,), gz in g.groupby(['zone']):
        caps = sorted(gz.cap.unique())
        rev_rules.append({'wh': wh, 'p3': p3, 'zone': zone, 'caps': tuple(caps), 'rows': gz})
# combine zones with the same caps + P-list
comb = {}
for r in rev_rules: comb.setdefault((r['wh'], r['p3'], r['caps']), []).append(r)
rev_out = []
for i, ((wh, p3, caps), rr) in enumerate(comb.items(), 1):
    zones = sorted({r['zone'] for r in rr}); rows = pd.concat([r['rows'] for r in rr])
    x = rv[rv.wh.eq(wh) & rv.zone.isin(zones) & rv.cap.isin(caps)]
    pins = x.ppin.value_counts()
    cum = pins.cumsum() / pins.sum()
    keep = pins[(cum <= 0.95) | (cum.shift(1, fill_value=0) < 0.95)]
    lo = min(caps); lows = {2000: 0, 5000: 2000, 10000: 5000, 30000: 10000}
    contiguous = all(b == a for a, b in zip(sorted(caps), [c for c in [2000, 5000, 10000, 30000] if min(caps) <= c <= max(caps)]))
    rev_out.append({'suggested_order': f"R{i}", 'rule_name': f"{disp(p3[0]).split(' (')[0].replace(' ', '')}_RVP_{WH_CODE[wh]}_z{''.join(zones)}_{CAP_LABEL[max(caps)]}",
                    'delivery_type': 'RVP (reverse pickup; ClickPost label to confirm)', 'warehouse (drop)': wh,
                    'drop_pincodes (warehouse)': ','.join(WH_PINS[wh]), 'pickup_pincodes (customers)': ','.join(keep.index), 'pincode_count': len(keep),
                    'list_chars': len(','.join(keep.index)), 'weight_min_g (exclusive)': lows[lo], 'weight_max_g': max(caps),
                    'weight_bands_note': '' if contiguous else 'caps not contiguous: one rule per cap needed',
                    'P1': cp_label(p3[0]), 'P1_account_code': p3[0], 'P2': cp_label(p3[1]), 'P2_account_code': p3[1], 'P3': cp_label(p3[2]), 'P3_account_code': p3[2],
                    'today_main': '; '.join(sorted(set(rows.today_main_account_code.map(cp_label)))),
                    'evidence': 'strong' if (rows.evidence == 'strong').all() else ('mixed' if (rows.evidence == 'strong').any() else 'indicative'),
                    'win_type': 'trade-off' if (rows.win_type == 'trade-off').any() else 'clean win',
                    'worse_metrics': '; '.join(sorted(set(w for s in rows.worse_metrics.dropna() for w in s.split('; ')))),
                    'returns_per_month_in_key': round(rows.shipments_per_month_SepNov.sum(), 1),
                    'reason': ' | '.join(rows.reason.str.replace('move 1st to ', '').head(3)),
                    'P1_active': p3[0] in ACTIVE})
REV = pd.DataFrame(rev_out)
REV.to_csv(os.path.join(DISC, 'rule_proposals_reverse.csv'), index=False)

# ------------------------------------------------------------------ 2. edits vs the live rules seen on the screenshots
bt = pd.read_csv(os.path.join(DISC, 'routing_backtest.csv'))
def bts(rule, basis='extended', period='Sep-Nov 2026'):
    x = bt[(bt.rule.str.startswith(rule)) & (bt.membership == basis) & (bt.period == period)]
    return x.iloc[0] if len(x) else None
M = R[(R.materiality == 'main') & ~R.kind.str.contains('pilot')]
kol = M[M.warehouse == 'Kolkata'].rule_name.tolist() + R[(R.warehouse == 'Kolkata') & ~R.kind.str.contains('pilot')].rule_name.tolist()
ggn = M[M.warehouse == 'Delhi'].rule_name.tolist()
b2, b4, b5 = bts('#2?'), bts('#4'), bts('#5')
edits = [
 {'live_rule': '#2? (name hidden; pickup 712223 KOL, ElasticRun first)', 'action': 'keep P1; reorder fallback + add a weight-split rule above it',
  'before': 'P1 ElasticRun - Elasticrun_sdd&ndd, P2 Shadowfax - test, P3 Bluedart - Bluedart_b2c, +5 hidden',
  'after': 'P1 ElasticRun (keep). P2 Bluedart - Bluedart_b2c (it already takes the fallback), Shadowfax - test lower. '
           f"Above it: {', '.join(sorted(set(kol))) or 'no Kolkata rule'} for the weights/pincodes they cover.",
  'pincodes_to_add': '', 'pincodes_to_remove': '',
  'evidence': f"Back-test (Kolkata 700xxx, Sep-Nov): ElasticRun served {b2.served_by_P1_pct:.0%}, fallback {b2.served_by_visible_P2plus_pct:.0%} - almost all to P3 Bluedart B2C; P2 Shadowfax ~0% (not serviceable or no pickup at 712223?). P1 share fell to 61% in Nov.",
  'reason': 'P1 below 85% (alert). Fallback never reaches P2, so the list does not describe what happens.'},
 {'live_rule': '#3 Skyeir_GGN', 'action': 'switch off, or keep only if Skye Air restarts',
  'before': 'P1 Skye Air - SKYE Air (no shipment since 8 Oct 2026), P2 ElasticRun, P3 Delhivery NDD, +4 hidden; updated 15 Dec',
  'after': 'Off (its parcels then fall to #4 ElasticRun first, which is what happens today). If Skye Air is back: keep, and confirm its pickup at 122503.',
  'pincodes_to_add': '', 'pincodes_to_remove': '',
  'evidence': 'Skye Air last AWB 8 Oct 2026; 1,377 Skye Air AWBs from GGN in Sep-Oct. Drop list unreadable (starts "11").',
  'reason': 'P1 is an inactive account (guardrail: inactive accounts are never recommended). Rule updated yesterday: Question for Suraj.'},
 {'live_rule': '#4 Elasticrun_GGn', 'action': 'keep; fallback order to match reality',
  'before': 'P1 ElasticRun, P2 Shadowfax - test, P3 Bluedart - Bluedart_b2c, P4 Delhivery - DELHIVERY SURFACE TIER 2, +3 hidden; weight <= 30000; not Amazon',
  'after': 'Keep P1 ElasticRun. P2 Shadowfax - test is used for ~0% of the fallback; Bluedart B2C takes it. Either check Shadowfax pickup at 122503 or put Bluedart B2C at P2. '
           'For 5-30 kg parcels in this list the analysis prefers (as fallback) ElasticRun -> Delhivery Surface T2 (5-10 kg) / Bluedart B2C (10-30 kg): minor (<10 parcels/month).',
  'pincodes_to_add': '', 'pincodes_to_remove': '',
  'evidence': f"Back-test (Delhi 110xxx, Sep-Nov): ElasticRun {b4.served_by_P1_pct:.0%} (93-94% since Oct), fallback {b4.served_by_visible_P2plus_pct:.0%} almost all Bluedart B2C.",
  'reason': 'P1 healthy (>= 85%). Only the fallback order is off.'},
 {'live_rule': '#5 Delhivery_NDD_GGN', 'action': 'clean up: shadowed by #4 for its own pincodes; remove inactive Swift accounts',
  'before': 'P1 Delhivery NDD, P2 Shadowfax - test, P3 Bluedart_b2c, P4 Delhivery Surface T2, P5 Swift - Swift_NDD, P6 Swift - GoSwift Forward; weight <= 2000',
  'after': 'Either (a) move #5 above #4 if Delhivery NDD is wanted for these Haryana pincodes, or (b) keep today\'s behaviour (ElasticRun) and remove the overlapping pincodes from #5. '
           'The analysis does not ask for (a): GGN zone A/B up to 2 kg stays ElasticRun-first. Remove P5/P6 Swift (no AWB since 14 Nov).',
  'pincodes_to_add': '', 'pincodes_to_remove': 'the 122xxx / 121xxx / 120xxx pincodes that are also in #4 (needs the export to list exactly)',
  'evidence': f"Back-test (readable #5 pincodes, GGN, <= 2 kg): Delhivery NDD served only {bts('#5', 'visible').served_by_P1_pct:.0%}; {bts('#5', 'visible').served_by_account_not_visible_pct:.0%} went to ElasticRun, which is not in #5 at all -> an earlier rule (#4, <= 30 kg, or #3) takes them first.",
  'reason': 'First match wins: #5 fires only for parcels #3/#4 do not take.'},
 {'live_rule': '#8 Delhivery_HLD', 'action': 'switch off (dormant)',
  'before': 'pickup = Bengaluru store pincodes (560032, 560048, ...), P1 Delhivery HLD - Delhivery_HLD; updated 17 Jul',
  'after': 'Off. Its store pickups (Bengaluru 560xxx, Hyderabad 500xxx, Chennai 600xxx) stopped on 4 Sep 2026; Delhivery_HLD has no AWB since.',
  'pincodes_to_add': '', 'pincodes_to_remove': '', 'evidence': '4,960 HLD AWBs May-Sep 2026; none after 4 Sep.', 'reason': 'Inactive account; no pickups from these pincodes.'},
 {'live_rule': '#9 Safexpress sudhavadi / #10 Safexpress', 'action': 'keep (out of scope)',
  'before': 'sku IN (B2B heavy SKUs); P1 Safexpress Sudhavadi / Safeexpress_heavy, P2 Bluedart_b2b_MPS, P3 Shadofax_NDD_Large, +2 hidden',
  'after': 'No change. SKU is not in the ClickPost extract, so these rules cannot be back-tested; freight accounts are outside the B2C analysis.',
  'pincodes_to_add': '', 'pincodes_to_remove': '', 'evidence': '', 'reason': 'Guardrail: Safexpress only >= 10 kg; rule is SKU-driven.'},
]
for g in ggn:
    r = M[M.rule_name == g].iloc[0]
    lo = LIVEOV[LIVEOV.proposed_rule == g]
    edits.append({'live_rule': 'GGN rules after #5 (#6/#7 not on screen)', 'action': f"add new rule {g} above the GGN catch-all",
                  'before': 'not visible (rules #6/#7 are off-screen)', 'after': r.logic_summary,
                  'pincodes_to_add': f"{r.pincode_count} pincodes (see rule_proposals.csv)", 'pincodes_to_remove': '',
                  'evidence': f"{r.evidence}, {r.win_type}; {r.expected_moved_per_month:.0f} parcels/month",
                  'reason': ('no overlap with the readable #3/#4/#5 lists (zones C/D, not Delhi NCR)' if lo.common_by_visible_prefix.sum() == 0 else
                             f"overlaps live rules: {'; '.join(lo.live_rule + ' (' + lo.common_by_visible_prefix.astype(str) + ' by prefix)')}")})
ED = pd.DataFrame(edits)
ED.to_csv(os.path.join(DISC, 'rule_edits_vs_current.csv'), index=False)

# ------------------------------------------------------------------ 3. this week's actions (top 5-8: strong & clean first, impact per rule edit)
A = pd.concat([M, R[(R.kind.str.contains('recommended'))]]).drop_duplicates('rule_name').copy()
A = A[A.expected_moved_per_month > 0]
def nz(s): return (-s).clip(lower=0) / (-s).clip(lower=0).sum()
A['impact_score'] = nz(A.expected_rto_change_per_month) + nz(A.expected_customer_days_change_per_month) + nz(A.cost_best_incl_tier_rs_pm.fillna(0))
A['edits_needed'] = 1
A['score_per_edit'] = A.impact_score / A.edits_needed
A['tier_order'] = np.select([(A.evidence == 'strong') & (A.win_type == 'clean win'), (A.evidence == 'strong'), (A.evidence == 'mixed') & (A.win_type == 'clean win'),
                             (A.evidence == 'mixed')], [1, 2, 3, 4], 5)
A['status'] = np.where(A.hold_needs_courier_confirmation, 'HOLD: ' + A.hold_reason.fillna(''),
                       np.where(A.cost_best_incl_tier_rs_pm > 0, 'check cost (costs more)', 'ready'))
A = A.sort_values(['tier_order', 'score_per_edit'], ascending=[True, False])
# top 8, at least 5 that are 'ready' or cost-check; holds stay visible but marked
top = A[A.status != 'check cost (costs more)'].head(8)
if (top.status == 'ready').sum() < 5:
    top = pd.concat([A[A.status == 'ready'].head(5), A[A.status != 'ready'].head(3)]).drop_duplicates('rule_name')
cols = ['suggested_order', 'rule_name', 'kind', 'warehouse', 'evidence', 'win_type', 'status', 'P1', 'P2', 'today_main', 'pincode_count',
        'weight_max_g', 'expected_moved_per_month', 'extra_parcels_per_day_avg (to new)', 'extra_parcels_per_day_peak', 'new_account_daily_pickups_now_avg',
        'expected_rto_change_per_month', 'expected_customer_days_change_per_month', 'cost_change_best_rs_pm', 'cost_basis', 'tier_effect_rs_pm', 'cost_best_incl_tier_rs_pm',
        'worse_metrics', 'pickup_alert', 'peak_flag', 'P2_check_vs_standard', 'reason', 'logic_summary', 'impact_score']
top = top.assign(rank=range(1, len(top) + 1))
top[['rank'] + cols].to_csv(os.path.join(DISC, 'this_week_actions.csv'), index=False)

# ------------------------------------------------------------------ 4. cutoff split for SDD/NDD accounts (AWB created before 12:00 / 12-14 / after 14:00)
SDDNDD = ['Elasticrun_sdd&ndd', 'Delhivery NDD', 'test', 'SKYE Air', 'Swift_NDD', 'Urbanbolt', 'Delhivery_HLD']
x = SN[SN.fwd & SN.account_code.isin(SDDNDD)].copy()
x['wh'] = [wh_by_pin(p, c) for p, c in zip(x.ppin, x.facility)]
h = x.created_ts.dt.hour
x['cutoff'] = np.select([h < 12, h < 14], ['AWB before 12:00', 'AWB 12:00-14:00'], 'AWB after 14:00')
g = x.groupby(['account_code', 'wh', 'cutoff'])
CU = g.agg(awbs=('awb', 'size'), picked=('pickup_ts', lambda s: s.notna().sum()),
           same_day_pickup=('pick_days', lambda s: s.eq(0).sum()), delivered=('delivered', 'sum'),
           sdd=('c2d_days', lambda s: s.eq(0).sum()), ndd=('c2d_days', lambda s: s.le(1).sum()), speed_p50=('speed', 'median')).reset_index()
CU = CU[CU.awbs >= 50]
CU['same_day_pickup_pct'] = CU.same_day_pickup / CU.picked
CU['SDD_pct_of_delivered'] = CU.sdd / CU.delivered; CU['NDD_pct_of_delivered (by next day of AWB)'] = CU.ndd / CU.delivered
CU.insert(0, 'account', CU.account_code.map(cp_name))
CU.to_csv(OUT + 'R5_cutoff_split.csv', index=False)

# ------------------------------------------------------------------ 5. ElasticRun minimum per pickup pincode (80 SDD / 100 NDD orders a day)
er = SN[SN.fwd & SN.account_code.eq('Elasticrun_sdd&ndd')].copy()
er['day'] = er.created_ts.dt.date
er['sdd_like'] = er.c2d_days.eq(0)
dd = er.groupby(['ppin', 'day']).agg(orders=('awb', 'size'), sdd=('sdd_like', 'sum')).reset_index()
EM = dd.groupby('ppin').agg(days=('day', 'nunique'), orders_per_day_avg=('orders', 'mean'), orders_per_day_p10=('orders', lambda s: s.quantile(.1)),
                            days_below_100=('orders', lambda s: int((s < 100).sum())), sdd_delivered_per_day_avg=('sdd', 'mean')).reset_index()
EM['warehouse'] = EM.ppin.map(lambda p: wh_by_pin(p))
EM['meets_100_NDD_most_days'] = EM.days_below_100 <= 0.2 * EM.days
EM['proposals_changing_ElasticRun_volume'] = 'none: ElasticRun stays P1 wherever it is P1 today; fallback edits change only P2'
EM.to_csv(OUT + 'R5_elasticrun_minimum_by_pickup_pincode.csv', index=False)

pd.set_option('display.width', 250); pd.set_option('display.max_colwidth', 80)
print(REV.drop(columns=['pickup_pincodes (customers)', 'reason']).to_string())
print(top[['rank', 'rule_name', 'evidence', 'win_type', 'status', 'expected_moved_per_month', 'expected_rto_change_per_month', 'expected_customer_days_change_per_month', 'cost_best_incl_tier_rs_pm']].to_string())
print(EM.to_string())
print(CU[CU.account_code.isin(['Delhivery NDD', 'test', 'Elasticrun_sdd&ndd'])][['account', 'wh', 'cutoff', 'awbs', 'same_day_pickup_pct', 'NDD_pct_of_delivered (by next day of AWB)', 'speed_p50']].round(2).to_string())
