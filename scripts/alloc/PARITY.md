# Courier allocation data job: parity with discovery (S4 gate)

**Run:** 16 Dec 2026, `python scripts/alloc/run_alloc.py --cache C:/alloc_cache --out public/alloc --publish-date 2026-12-14 --work .alloc_work`
(cache = the discovery cache `C:/alloc_cache`, base extract of 16 Dec; ledger cube `logistics-cost-data_main_e3a80ffa.json`).
**Compared with:** `navigator_handoff/courier_allocation/discovery/` (pass 4c outputs).
**Check:** `python scripts/alloc/parity.py --work .alloc_work --disc <discovery> --json public/alloc`. Numbers must match to rounding (|a − b| ≤ 1e-6 × max(1, |b|)).

**Round 2 re-run (16 Dec 2026):** full job again with `--as-of 2026-12-16 --pins` after the one-as-of-date change (`asof.py`),
the account-name move (`account_map.json`) and the slim shards: **same result**: every CSV identical except the same 103 `likely_cause`
labels; lead rows, rules_fwd (48 + 28 guards, 0 mismatches), rules_rev 5 = 5, this_week 12 = 12 all equal. Run log: `.alloc_work/parity_r2.md`.

**Result: PASS on every number.** One CSV column differs in text only (see "The one difference" below).

## The one difference
`rate_vs_ledger.csv`, column `likely_cause`, 103 of 2,721 rows (98 Shadowfax `test`, 5 Delhivery NDD): the job says
"matches the card BEFORE the volume discount (discount not in the invoice line)" where the discovery file says
"freight matches; surcharge / COD / add-on differs" (102) or "matches the NDD column" (1).
- **Cause:** the discovery CSV was written at 16:32:26 and `discovery/pass4/rate_vs_ledger.py` was edited at 16:33:23 (it moved the
  "before the discount" test ahead of the freight test) without a re-run. The ported script is the edited one, so its label is the newer one.
- **Numbers:** every cost, gap and flag in the file is identical, and so is the per-account summary `R3_rate_vs_ledger_by_account.csv`.
  The report's own finding (Shadowfax and Delhivery NDD invoices are at the card **before** the volume discount) matches the new label.
- **Kept as is:** changing the ported script back would reintroduce the stale label; no number moves either way.

## CSV by CSV (job work folder vs discovery)
| file | rows | result |
|---|---|---|
| `out_analysis/A_account_health.csv` | 25 | identical |
| `out_analysis/B_change_flows.csv` | 34 | identical |
| `out_analysis/B_change_summary.csv` | 4 | identical |
| `out_analysis/B_change_summary_by_pay.csv` | 8 | identical |
| `out_analysis/B_forward_scorecard.csv` | 3509 | identical |
| `out_analysis/B_pickup_alerts.csv` | 70 | identical |
| `out_analysis/B_recommended_priority.csv` | 655 | identical |
| `out_analysis/B_recommended_priority_with_cost.csv` | 655 | identical |
| `out_analysis/B_tradeoff_metrics.csv` | 6 | identical |
| `out_analysis/B_tradeoff_only_pickup.csv` | 2 | identical |
| `out_analysis/C_rules_of_thumb_by_account.csv` | 21 | identical |
| `out_analysis/C_same_day_pickup_by_facility_account.csv` | 89 | identical |
| `out_analysis/C_standards_by_pay_zone_band.csv` | 60 | identical |
| `out_analysis/D_reverse_account_health.csv` | 11 | identical |
| `out_analysis/D_reverse_customer_pincodes.csv` | 1783 | identical |
| `out_analysis/D_reverse_priority.csv` | 48 | identical |
| `out_analysis/D_reverse_standards.csv` | 6 | identical |
| `out_analysis/E_landed_cost.csv` | 311 | identical |
| `out_analysis/E_like_for_like.csv` | 311 | identical |
| `out_analysis/E_tier_effect.csv` | 4 | identical |
| `out_analysis/E_volume_tiers_now.csv` | 4 | identical |
| `out_analysis/F_account_allocation_health.csv` | 15 | identical |
| `out_analysis/F_far_warehouse_network_context.csv` | 5 | identical |
| `out_analysis/F_far_warehouse_sets.csv` | 25 | identical |
| `out_analysis/F_moves_needing_reach_test.csv` | 30 | identical |
| `out_analysis/F_pareto_excess_rto.csv` | 14158 | identical |
| `out_analysis/F_pareto_extra_days.csv` | 20959 | identical |
| `out_analysis/F_pincode_scorecard.csv` | 34067 | identical |
| `out_analysis/F_pincode_sets_clean_wins.csv` | 22 | identical |
| `out_analysis/F_pincode_sets_pilot_candidates.csv` | 8 | identical |
| `out_analysis/F_pincode_sets_proposed.csv` | 27 | identical |
| `out_analysis/F_pincode_sets_recommended.csv` | 4 | identical |
| `out_analysis/F_pincode_sets_tradeoffs.csv` | 5 | identical |
| `out_analysis/F_problem_pincodes.csv` | 2501 | identical |
| `out_analysis/R1_overlaps_with_live_rules.csv` | 16 | identical |
| `out_analysis/R1_rule_overlaps.csv` | 34 | identical |
| `out_analysis/R2_pickup_pincodes_not_on_active_list.csv` | 15 | identical |
| `out_analysis/R2_routing_backtest_accounts.csv` | 57 | identical |
| `out_analysis/R2_routing_backtest_monthly.csv` | 12 | identical |
| `out_analysis/R2_warehouse_map_differences.csv` | 11 | identical |
| `out_analysis/R3_rate_vs_ledger_by_account.csv` | 22 | identical |
| `out_analysis/R3_tier_effect_restated.csv` | 4 | identical |
| `out_analysis/R4b_first_match_simulation.csv` | 85 | identical |
| `out_analysis/R4b_totals_three_ways.csv` | 15 | identical |
| `out_analysis/R5_cutoff_split.csv` | 41 | identical |
| `out_analysis/R5_elasticrun_minimum_by_pickup_pincode.csv` | 5 | identical |
| `peak_vs_normal_accounts.csv` | 36 | identical |
| `pilot_pack/courier_readiness_Delhivery_pincodes.csv` | 327 | identical |
| `pilot_pack/courier_readiness_Delhivery_week2_pincodes.csv` | 117 | identical |
| `pilot_pack/courier_readiness_Shadowfax_pincodes.csv` | 201 | identical |
| `pilot_pack/courier_readiness_Shadowfax_week2_pincodes.csv` | 54 | identical |
| `pilot_pack/pilot_pack_week1_2_rules.csv` | 7 | identical |
| `pilot_pack/pilot_pack_week1_rules.csv` | 2 | identical |
| `pilot_pack/week1_rollback_before_state.csv` | 2 | identical |
| `pilot_pack/week2_rollback_before_state.csv` | 5 | identical |
| `rate_vs_ledger.csv` | 2721 | 103 cells differ; first: likely_cause row 913: 'matches the card BEFORE the volume discount (discount not in' vs 'freight matches; surcharge / COD / add-on differs' |
| `routing_backtest.csv` | 20 | identical |
| `rule_cod_prepaid_conflicts.csv` | 7 | identical |
| `rule_edits_vs_current.csv` | 9 | identical |
| `rule_proposals.csv` | 68 | identical |
| `rule_proposals_pilot.csv` | 8 | identical |
| `rule_proposals_removed.csv` | 4 | identical |
| `rule_proposals_reverse.csv` | 5 | identical |
| `rule_reach_test_pincodes.csv` | 29294 | identical |
| `this_week_actions.csv` | 12 | identical |
| `account_health_forward.csv (discovery root) vs work out_analysis/A_account_health.csv` | 25 | identical |
| `far_warehouse_sets.csv (discovery root) vs work out_analysis/F_far_warehouse_sets.csv` | 25 | identical |
| `pincode_sets_recommended.csv (discovery root) vs work out_analysis/F_pincode_sets_recommended.csv` | 4 | identical |
| `pilot_pack/courier_readiness_Delhivery.md` | — | identical |
| `pilot_pack/courier_readiness_Delhivery_week2.md` | — | identical |
| `pilot_pack/courier_readiness_Shadowfax.md` | — | identical |
| `pilot_pack/courier_readiness_Shadowfax_week2.md` | — | identical |

| section-1 row (JSON overview.lead) | rules | moved / mo | RTO / mo | days / mo | base cost ₹ / mo | equals discovery R4b? |
|---|---|---|---|---|---|---|
| Week 1 pack | 2 | 1,358 | -17 | -1,480 | -6,372 | yes |
| Weeks 1 + 2 | 6 | 8,101 | -134 | -3,062 | -145,701 | yes |
| Phase 1 main (a), strong + mixed | 3 | 2,227 | -35 | -912 | -20,894 | yes |
| Phase 1 main (a), all | 8 | 3,815 | -49 | -1,309 | -36,790 | yes |
| (a) + held (c), strong + mixed | 9 | 14,835 | -216 | -7,875 | -166,688 | yes |
| (a) + (b) + (c), all | 23 | 18,456 | -279 | -9,962 | -257,059 | yes |

rules_fwd.json: 48 rules + 28 guards vs discovery 48 rules + 28 guards; field mismatches: 0
rules_rev.json: 5 vs 5 rows, ids + pincode counts equal: True
this_week (rules_fwd.json): 12 vs 12 rows, same rules in order: True

RESULT: FAIL (1)

The overall `RESULT: FAIL (1)` line above is the label-only difference; the gate treats any differing cell as a failure on purpose.

## What the page JSON is checked against
- `overview.json → lead`: the six section-1 rows equal `out_analysis/R4b_totals_three_ways.csv` (table above).
- `rules_fwd.json → rules`: every forward rule (lists a–e, 48) with its 28 guards; moved, returns, customer-days, base cost, parcels a day,
  pincode count, the drop pincode list and the ClickPost logic text equal `rule_proposals.csv` + `rule_proposals_pilot.csv` (0 mismatches).
- `rules_fwd.json → this_week`: the 12 rows of `this_week_actions.csv`, same rules, same order.
- `rules_rev.json → rules`: the 5 rows of `rule_proposals_reverse.csv`.
- `overview.json → account_health`, `pincodes_summary.json → far_sets / courier_sets`, `cost.json → rate_vs_invoice` are copied field for field
  from `A_account_health.csv` (= discovery `account_health_forward.csv`), `F_far_warehouse_sets.csv` (= `far_warehouse_sets.csv`),
  `F_pincode_sets_recommended.csv` (= `pincode_sets_recommended.csv`) and `R3_rate_vs_ledger_by_account.csv`, all identical above.

## Counting rule used by the job
Pass 4c only: moved parcels, returns, customer-days and cost are each rule's own parcels (pickup + drop pincodes + weight band, both payment
modes, Sep–Nov ÷ 3), base cost with no tier discount. The pass-3 cell formula (`expected_shipments_moved_per_month` in
`B_recommended_priority*.csv`) is still computed by `analysis_ABC.py` (the rule builder ranks candidates with it) but is not written to any page file.
