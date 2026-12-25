# Customer + Support action rules

Code: `src/customer/customerActionRules.js`, `src/customer/supportActionRules.js`. Config: `ACTION_CUSTOMER`, `ACTION_SUPPORT` in `src/config/metricTargets.js` (plus existing `CUSTOMER_RULES`, `SUPPORT_RULES`, `ACTION_RULES`). All use data the pages already load; no new SQL. Ids: `customer:<tab>:<rule>`, `support:<rule>`.

## Customer (perm `customer`, owner as shown)
| Rule | Page / tab | Trigger | Action text | Owner | Threshold key | Source | Fires today? |
|---|---|---|---|---|---|---|---|
| ltvcac (O1) | Overview | LTV:CAC on margin < 3x | Cut CAC or lift AOV/repeat before scaling spend. ₹ = spend x (1 - lm/3), marked estimate (fixed 35% margin) | Marketing | ltvCacMarginMin | plan | Yes: 1.30x, ~₹1.6 Cr |
| stepdown (O2) | Overview | spend and new customers both down >25% (last 7 vs first 7 complete days), needs 14 complete days | Confirm planned, else restore budget | Marketing | stepPct, stepWindow, stepMinDays | plan / audit | No (11 days, 14-day guard) |
| cacup (A1) | Acquisition | CAC up >=10% and ROAS down; ₹ = CAC rise x new customers | Find costlier campaigns on Ads | Marketing | cacUpPct | plan | No (CAC -1.1%) |
| costly (A2) | Acquisition | >=2 days above avg+1 sd CAC, mean >=15% above avg; ₹ = excess spend | Review what changed on the named days; export of days | Marketing | costlyDays, costlyMinCacUpPct (proposed) | audit | Yes: 8, 10, 11 Dec, ₹9.5 L |
| m1 (R1) | Retention | latest COMPLETE cohort (>=1,000) M1 below 12-cohort avg by >=0.5 pts | Retention push to the cohort; ₹ estimate at AOV | Marketing | m1DropPts, m1MinCohort | plan | No (-0.3 pts) |
| due (B1) | Purchase behaviour | categories with >=10,000 due | Reorder reminder to named categories; ₹ = 1% x due x AOV (estimate) | Marketing | dueMinCustomers, dueTopCategories, dueConversionPct (proposed) | audit | Yes: Orthotics, Pillows, Insoles, Footwear, ~₹38 L |
| cannotlose (S1) | Segments & RFM | Cannot Lose Them >=1,000 customers | Personal win-back; ₹ = 12-month revenue at risk | Marketing | cannotLoseMinCustomers | plan | Yes: 42,824, ₹31.41 Cr |
| migration (S3) | Segments & RFM | segment step >=10,000 customers | Second-order nudge inside 30 days | Marketing | migrationMinCustomers (proposed) | audit | Yes: 30,231 and 25,149 |
| others (data) | Segments & RFM | 'Others' bucket >=5% of revenue | grey Data check | Data | othersMinSharePct (proposed) | audit | Yes: 22,629, ₹35.48 Cr |
| gap (D1) | Spend & discounts | discounted-first repeat rate - full-price > 5 pts | Test smaller first-order discount | Marketing | discountGapPts | plan | No (4.8) |
| deep (D2) | Spend & discounts | category >=75% orders discounted at >=10% avg, >=1,000 orders; ₹ = discount given (estimate) | Cap depth on named categories | Category | discountedOrderPct, discountAvgDiscPct, discountMinOrders (proposed) | audit | Yes: Cushions, Pillows, ~₹32.6 L |
| partial (data) | Overview, Acquisition | a day still loading | grey Data check | Data | - | audit | Not on 1-11 Dec at noon |

Not built: B2 cross-sell (a line already shows the pairs), S2 recent users (same fact as the existing "What stands out" line, folded into S3), R2 inactive base (standing fact). Customer ids / phones are not on the page: every export is counts by group. `segMigration` is loaded but not drawn on the new page; the card states the two dates it spans.

## Support (perm `customer:support`)
| Rule | Trigger | Action | Owner | Threshold key | Source | Fires today? |
|---|---|---|---|---|---|---|
| frt:<channel> (K1) | agent first reply above target, >=20 replies; worst 2 | Add cover at the busiest weekday-hour slot | Support | SUPPORT_RULES.frtTargetSec, frtMinReplies, frtMaxCards | plan | Yes: Chat 42.8m vs 15m; Social 34.8m vs 30m |
| driver:<name> (K2) | dispo7 driver >=100 contacts, up >=10% and >=50; top 3 by rise; why = biggest sub-reasons that rose (day grain only) | Fix the cause; link to Logistics / Return Analysis; owner by reason (Logistics, Ops, Finance) | by reason | driverRisePct, driverMinRise, driverCards (proposed; plan 3%) | plan | Yes: Order Status Query, Exchange, Issue With An Order (Fake Delivery Attempt) |
| pending:parent/child (K3) | group >=20 tickets over 8 days and >=15% of its queue | Close these N, groups named; export ageing table | by group (Finance for refund/UTR, Ops for reverse pickup/retail, else Support) | pendingMinOver, pendingOverShare | plan | Yes |
| missed (K4) | hours with >=5 missed, >=50 calls and >=10% missed; top 3 | Add voice cover at those hours | Support | missedHourMinSharePct (proposed), missedHourMinCalls (proposed) | plan | Yes: 10:00, 11:00, 12:00 |
| escalation (K5) | rate up >=0.3 pts and >=50 escalations | Review escalated tickets with the lead | Support | escalationUpPts, escalationMinCount (proposed) | plan / audit | No (36) |
| partial, unassigned, inbound-frt (K6-K8) | partial latest day; Unassigned >=20% of interactions; Inbound ticket first reply > 24 h | grey Data checks | Data | unassignedMinShare (proposed) | audit | Yes |

Partial day: K1 and K5 (latest-period figures) are held and one grey card says so; pending, missed calls and drivers still show. Not possible with the loaded data: ticket ids, caller numbers, the courier behind a ticket, SKU behind a contact driver.

## Round 2 (review 24 Dec, items 4-7)
- Names: no SKU codes on the Customer or Support pages (categories, segments, channels, resolver groups), so nothing to label.
- ₹ impact added: stepdown = first orders lost a month, (new customers a day before - now) x AOV x 30 (estimate, a month). migration = revenue at risk, customers that slid x average 12-month revenue of the segment they left (not a forecast; null if the segment row is missing). Already had ₹: ltvcac, cacup, costly, m1, due, cannotlose, deep.
- No ₹ because: spend gap (discount-led repeat: no revenue base for the customers that repeat), Support cards (first reply, contact drivers, pending tickets, missed calls, escalations: the page holds no cost per contact and no order value tied to a ticket or call; an invented rate would be a made-up number), all data checks.
- "Short by / reorder": the only "reorder" wording is the customer repurchase reminder (due card), not stock, so no inbound note applies.
- Cap: the Customer tabs (desktop, phone) and Support (desktop, phone) no longer pass their own `max` (3 to 5); the framework cap of 6 and "Show all N" apply everywhere.

## Round 3 (₹ basis, 24 Dec)
| Card | Kind | Period | How the number is built |
|---|---|---|---|
| ltvcac | atRisk | month | spend that does not earn its keep on margin, range total x 30 / days in range |
| stepdown | loss | month | (new customers a day before - now) x AOV x 30 |
| cacup | loss | month | (CAC now - before) x new customers, range total scaled to 30 days |
| costly | loss | month | extra spend on costly days, range total scaled to 30 days |
| m1 | atRisk | once | customers not retained x AOV, one-off estimate for that cohort |
| due | atRisk | once | due customers x conversion % x AOV, one-off estimate |
| cannotlose | value | month | 12-month segment revenue / 12 x 20% churn share (`ACTION_RULES.segmentChurnShare`, proposed); the 12-month figure stays in the why line |
| migration | value | month | customers that slid x average 12-month revenue of the segment they left, then / 12 x 20% |
| deep | loss | month | discount given on deep-discount categories, period total scaled to 30 days |
Range totals (ltvcac, cacup, costly, deep) now show per month, so those numbers changed when the range is not 30 days. Support cards: no ₹ (unchanged). Tests assert kind + period for every card with a ₹.
