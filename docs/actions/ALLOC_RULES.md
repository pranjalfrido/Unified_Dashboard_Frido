# Courier allocation action cards (src/allocation/allocActionRules.js)

No new triggers: one card per existing alert of `overviewAlerts` (same key, same problem and action sentences), plus the far-warehouse line. Cards replace the old "Alerts" card (desktop and phone) and the "What stands out" lines that became cards. Rule-proposals table and its todo text untouched. Perm: logistics:cost keys (ACTION_ALLOC.perm). Published to Overview as page `courier-allocation`.

| Card id | Trigger (existing) | Why (from page data) | Owner | ₹ impact | Button | Source | Fires today |
|---|---|---|---|---|---|---|---|
| rule5 | rule #5 P1 below 85% | line text "served only 2% since 11 Nov" | Logistics | none | Open rule proposals | plan/existing | yes |
| pickup:<wh> | same-day pickup under 60% and held proposals | N held rules wait; ₹/month of those holds | Logistics | sum of cost_pm of held rules (floor ACTION_ALLOC.minImpactInr, proposed) | Open held rules (Rules tab, held list, warehouse search) | existing | Pune, Delhi |
| acct:<code>:rto | COD returns 3+ pts over mix expectation, 5,000+ parcels | COD share, points above expected | Logistics | gap x COD parcels x ₹180 (proposed) | Open its proposals | existing | Delhivery Surface T2 |
| kol | Kolkata P1 below 85% | first-choice share by month | Logistics | none | Open Kolkata proposals | existing | yes |
| ermin | ElasticRun under 100 NDD/day | shortfall per warehouse | Logistics | none (penalty not in data) | CSV of shortfall | existing | Mumbai, Bengaluru, Kolkata |
| discount | invoices before volume discount | tier now to new, parcels | Finance | Shadowfax tier effect (tier_restated, ~₹85k/month) | CSV invoice vs card | existing | Shadowfax, Delhivery NDD |
| overcard | billed over card by more than 5%, or unpriced zone | text | Finance | (ledger - card) x parcels for accounts over card | CSV invoice audit | existing | Delhivery Heavy, NDD zone D |
| contracts | contract ends in 90 days | renewal terms | Finance | none | Open contracts (Standards tab) | existing | ElasticRun, Urbanbolt |
| far | local share line (far-warehouse lever) | biggest lanes | Supply | rto_yr x ₹180 a year (proposed) | link Inventory sales & allocation | audit A5 | yes |
| deadrules | live rule on silent account | grey Data check | Data | none | none | existing | Rule #8 |
| peak | sale dates empty | grey Data check | Data | none | none | existing | yes |

Proposed thresholds (ACTION_ALLOC in metricTargets.js): minImpactInr 1000, returnCostInr 180.
Not done: audit A1/A2/A3 as separate cards (covered by the pickup and discount cards), A4 pincode COD checks (page has its own cause todo), A6/A7 reverse accounts (not in the alert set).
Link filters are read by the page via takeActionFilters (tab, list, q, acct); on the phone only the tab/account opens.

## Round 2 (review of 24 Dec)

Wording kept. Cap 6 with "Show all N" on desktop and phone (the page-level max of 6 / 3 was removed). No SKU codes appear on these cards. ₹ is shown where the data has it: pickup holds, account RTO, discount not credited, over card, far-warehouse. No ₹ because the data has none: rule5 (parcels not caught), Kolkata first-choice share, ElasticRun minimum, contracts, dead rules, sale-date setting.

Round 3 kinds: pickup holds, account COD RTO, discount-not-credited = loss / month; over-card = loss / once (period of the invoice audit is not on the page); far-warehouse = loss / month (the yearly returns figure is now divided by 12; it was shown as a bare number before). Cards with no ₹ stay null.
