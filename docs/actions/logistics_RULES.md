# Action rules: Logistics Performance and Logistics Cost

Code: `src/logistics/perfV2/perfActionRules.js`, `src/logistics/costV2/costActionRules.js`. Thresholds: `ACTION_LOGISTICS` and `ACTION_LOGISTICS_COST` in `src/config/metricTargets.js` (plus `PERF_RULES` / `COST_RULES` where the page already had the bar). "Plan" = in ACTIONABLE_INSIGHTS_PLAN / audit C; "proposed" = conservative default, marked `// proposed` in metricTargets.js. ₹ = per month in view for Cost, over the date range shown for Performance (₹180 per extra RTO, proposed).

## Performance (forward and reverse; desktop below "What stands out", phone below the KPI master card)

| Rule id | Trigger | Action text | Owner | Threshold | Source | Fires on today's cache |
|---|---|---|---|---|---|---|
| logi-rto-mix | courier RTO% minus zone-mix expected RTO% >= 0.3 pts, >= 100 excess RTOs, courier >= 3% of volume (forward) | Move <courier>'s zone <z> lanes to a courier with lower RTO there. Button: Courier allocation. ₹ = excess RTOs x 180 | Logistics | PERF_RULES.rtoGapPts, rtoMix.minExcess/minShare, roundTripInr | plan (floor 100 from audit; ₹180 proposed) | Delhivery 9.0% vs 7.5% expected (+186 RTOs), zone D; ₹0.3 L |
| logi-stuck | shipments in transit > 5 days past EDD (`critical_stuck`) >= 100 in total; names couriers with 100+ or 20%+ | Escalate to <couriers> for status; export per courier | Logistics | stuck.minCount/minShare/maxNames | plan (floor proposed) | 3,184: Bluedart 2,421, Delhivery NDD 366, Delhivery 339 |
| logi-edd-zone | courier x zone with 300+ EDD-measured parcels and EDD miss >= blended + 3 pts (forward) | Raise the late lanes with <courier> (zones) ; export courier x zone | Logistics | PERF_RULES.eddGapPts, edd.minVolume | plan | Bluedart zone C 29.4% (5,873 late), zone B 35.1%; Delhivery zone C 26.2%; blended 19.9% |
| logi-cod-rto | COD RTO% >= 3x prepaid and COD >= 60% of RTOs (forward) | Tighten COD: OTP/call before dispatch, prepaid discount; ₹ = (COD RTO% - 12%) x COD parcels x 180; export payment split | Ops | cod.rtoMult/minCodShareOfRto/targetRtoPct | plan (12% target from the audit) | COD 17.3% vs prepaid 1.8%, 79.8% of RTOs; ~2,666 RTOs, ₹4.8 L |
| logi-reverse-cancelled | reverse: cancelled pickups >= 5% overall and per courier (courier >= 3% of volume) | Ask <couriers> why pickups are cancelled; Courier allocation (reverse rules) | Logistics | reverse.cancelledPct/minShare | plan (extends the existing "Failed pickups" line) | Reverse: 22.7% (7,476): Delhivery 26.8%, Shadowfax 15.6% |
| logi-reverse-slow | reverse: courier with >= 40% of delivered return parcels at 5+ days in transit | Move return volume from <couriers> to a faster courier; Courier allocation | Logistics | reverse.slowShare5d | proposed (40%) | Delhivery 47.7%, Shadowfax 82.9% |
| logi-ndr-open | courier x payment with >= 100 open NDRs (NDR - delivered - RTO) and NDR% above blended (forward) | Ask <courier payment> to re-attempt or close the open NDRs first; export NDR by courier | Logistics | ndr.minOpen/minShare | plan (rule from audit P6) | Bluedart COD 1,173 open, Delhivery COD 199 open |
| logi-reason-coverage (grey) | RTO reasons recorded for < 80% of RTOs | Data check card | Data | dataCheck.reasonCoveragePct | proposed | no (coverage 87.6%) |
| RTO "What to act on" lines (existing block, extended) | reason share of RTO above min: rejected by customer 5%, customer unreachable 4%, mismatch 3%, delivery delayed 3%, out of delivery area 2% (original 4 unchanged) | one line per reason, now up to 4 lines (was 3) | page lines | ACTION_LOGISTICS.reasons | plan, mins proposed | OTP cancellation, Customer unavailable, Order already cancelled, Address issue (the 4th was cut before) |

Bug fix (displayed share): `reasonSplit` now merges rows of the same reason (case-insensitive). The page's App.jsx already merges by reason before it reaches this function, so on today's data the displayed shares are identical; the fix protects the raw per-courier shape (the audit read it as understated). `reasonActions` no longer cuts to 3 lines (now 4).

## Cost (desktop above the tab content; phone above the cards; Overview shows every card)

| Rule id | Tab | Trigger | Action text | Owner | Threshold | Source | Fires on today's cache (11 months) |
|---|---|---|---|---|---|---|---|
| cost-same-lane | B2C | forward cell (zone, slab) with 2+ couriers of 50+ parcels, dearest >= 10% above cheapest; ₹ = (dear - cheap) x dear parcels / months | Move <dear>'s zone/slab volume towards <cheap> if EDD and RTO allow; Courier allocation | Logistics | lfl.minN/gapPct (COST_RULES.lfl.gapPct) | plan (audit C6) | Bluedart 64.9 vs Urbanbolt 38.8 (zone A, 1 kg, 38,646 parcels); Bluedart 119.6 vs Swift 97.4; 97 cells, ₹6.5 L / month |
| cost-over-weight | B2C | courier >= 3% of parcels with over-weight > 30% or 5+ pts above blended; ₹ = kg over x its cost per kg / months, floor ₹1 L | Check <courier>'s billed weight on a sample (Export raw invoice rows) and fix master weights; export courier table. Wording "check", not "dispute" | Logistics | overWeight.* | plan (audit C1); ₹ floor proposed | Delhivery 26.2%, Shadowfax 34.1% vs 12.9% blended; ₹4.8 L / month |
| cost-per-kg-drift | B2C | cost per kg up >= 15% since the courier's first month with 100+ parcels AND cost per parcel up >= 5%; part-invoiced months excluded; > 300% move = grey data check | Compare rate card with latest invoices, check slab and zone mix; ₹ = (cost per parcel now - first) x latest parcels | Logistics | drift.* | plan; 15% / 5% proposed (page line watches 5%) | Safexpress +30.8% per kg, +46.2% per parcel (Bluedart +34% per kg is lighter parcels, cost per parcel fell, so no card) |
| cost-lane-above-card | FTL/PTL | lane with 8+ trips and >= ₹1 L above rate card on priced trips | Check the lane bills against the rate card before payment; export lane table | Finance | lane.minTrips/minVarianceInr | plan (audit C9); ₹ floor proposed | Pune to Pune +₹12.3 L, Pune to Hyderabad +₹3.5 L, Delhi NCR local +₹3.2 L; ₹1.9 L / month |
| cost-vendor-concentration | FTL/PTL | one transporter >= 60% of spend (COST_RULES.freight.topShareWatch) | Quote from the cheaper same-vehicle transporter as benchmark (never "switch"); export transporter table; indicative ₹ from the same-vehicle gap | Logistics | vendor.* | plan (audit C10) | Jopadevi 69.5% (₹3.99 Cr); 20FT avg ₹27,198 vs ₹11,461 for VS Transport |
| cost-tpl-dear-partner | 3PL | partner with 5,000+ units at >= 1.25x blended per unit; ₹ = (rate - blended) x units / months, floor ₹1 L | Ask partner to justify the rate (pack sizes) or move volume to the cheapest | Ops | tpl.* | plan (audit C11); floor proposed | WareIQ ₹117.7/unit vs ₹26.9 blended (4.4x), 21,608 units; ₹2.5 L / month |
| cost-unpriced-b2c, cost-bad-zone, cost-unpriced-b2b (grey) | B2C / FTL | unpriced lines worth >= 2% of spend; 1,000+ rows with a bad zone | Data check cards (owner Data) | Data | data.* | plan (audit C12); % proposed | 4,82,372 lines (₹5.38 Cr, 17.8% of B2C spend); 50,677 bad-zone rows |
| cost-partial-months (grey) | all | every month in view is part-invoiced (costPartial.js) | holds all Cost cards back | Data | COST billing cutoff | plan (suppress partial data) | no (10 Dec rule would hold Nov alone) |

## Not possible with the data the page loads
- NDR "call these customers", AWB lists, phone numbers: the page holds counts per courier only; the cards name couriers and export the courier table instead.
- AWB-level stuck / over-weight lists: only the existing "Raw invoice rows" API export has AWB rows.
- Per-SKU or per-product weight actions: the Cost page only has product-name rows (cost per product); no card names a product.
- Pickup delay by courier x facility (audit P10) and weight slab RTO (P11): already shown as lines or on Courier allocation (same-day pickup); not repeated as cards.
- Invoice at full rate / volume discount: lives on Courier allocation (`rate_flags`).

## Needs Suraj's decision
- The Recoverable section is switched off (`RECOVERABLE_VISIBLE=false`). No claimable-rupee card was built. Candidate if re-enabled: rate card vs invoice (Swift billed ₹59.0 L above card, Bluedart ₹6.5 L, ElasticRun ₹4.5 L), worded "check rate card mapping", not "claim".

## Round 2 (review of 24 Dec): wording and ₹

Problem lines now start with the courier / lane / vendor and the count or ₹, then the existing detail. Cap: 6 cards per page, "Show all N" for the rest (the builders no longer cut the list; the card component does).

| Rule | New lead of the problem line | ₹ now |
|---|---|---|
| logi-stuck | "Bluedart: 2,421 stuck. Escalate." then the total and the courier split; the action quotes each courier with its count | stuck parcels x average order value (kpis.total_value / total_shipments, the page's own GMV); null on the reverse tab or when GMV is not loaded |
| logi-rto-mix | "<courier>: N extra RTOs." | unchanged (excess x ₹180) |
| logi-edd-zone | "<courier>: N late parcels." | late parcels in the named lanes x average order value (value on late parcels, not a loss) |
| logi-ndr-open | "<courier>: N NDRs open." | open NDRs x average order value |
| logi-reverse-cancelled / logi-reverse-slow | "<courier>: N pickups cancelled." / "N slow returns." | none: no order value for return pickups on the page |
| cost-same-lane / over-weight / per-kg-drift / tpl | "<courier or partner>: ₹X a month ..." | unchanged |
| cost-lane-above-card | "<lane>: ₹X over card." | unchanged |
| cost-vendor-concentration | "<transporter>: N% of FTL/PTL spend, ₹X a month above <alt>'s rate" | only when a same-vehicle benchmark exists, else null (no ₹ because no like-for-like rate) |

No SKU codes appear on these cards, so `skuLabel` does not apply. No "short by N units" numbers here.

## Round 3: ₹ kind and period (24 Dec)

| Rule | impactKind / impactPer | Basis |
|---|---|---|
| logi-stuck | held / once | sum over named couriers of stuck parcels x AOV (GMV / shipments) x that courier's RTO % (byCourier rto / total; page overall RTO % if absent). Label "likely returns". Why line shows parcels x AOV x RTO % |
| logi-edd-zone | held / once | late parcels x AOV x each lane's own RTO % (courier x zone rto / total) |
| logi-ndr-open | held / once | open NDRs x AOV x the courier's RTO % |
| logi-rto-mix, logi-cod-rto | loss / month | existing range total (excess RTOs x ₹180) / days in range x 30; stays 'once' if no range is passed |
| logi-reverse-* | none | no order value for return pickups |
| cost-same-lane, over-weight, per-kg-drift, lane-above-card, vendor-concentration, tpl | loss / month | existing "saved a month if fixed" figures |
