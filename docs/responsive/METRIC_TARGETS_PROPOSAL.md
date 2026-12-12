# Proposed status targets for `src/config/metricTargets.js`

Read-only proposal. Nothing was changed in the repo. **You approve, then Claude Code applies.**

## Where the numbers come from
- **Source:** the live dashboard's Overview, logged in, read on 11 Dec 2026 for three calendar months: **Sep, Oct and Nov 2026**.
- **Logistics** uses **Sep and Oct only**. For November the dashboard itself shows a different window (27 Oct – 26 Nov, "last mature 30 days"), and recent shipments are still settling. So November is shown for reference but left out of the baseline.
- **Inventory:** the dashboard has no history for inventory tiles (they are always today's snapshot), so no 3-month baseline exists. Where a threshold already exists in `ALERT_RULES`, it is reused.

| Metric | Sep | Oct | Nov* | Baseline used |
|---|---|---|---|---|
| Return % (company) | 17.6% | 16.8% | 19.2% | 17.9% (3 months) |
| Delivered % | 90.0% | 90.8% | 84.2% | 90.4% (Sep–Oct) |
| RTO % | 7.2% | 7.3% | 9.0% | 7.25% |
| SLA breach % | 8.5% | 12.4% | 13.1% | 10.45% |
| Zero-attempt RTO % | 0.7% | 0.7% | 0.7% | 0.70% |
| First-attempt delivery (FASR) | 84.4% | 85.2% | 81.4% | 84.8% |
| Reattempt success (RASR) | 8.3% | 8.0% | 8.9% | — |
| NDR % | 12.3% | 12.0% | 14.5% | 12.15% |
| NDR resolved % | 67.3% | 66.0% | 61.1% | 66.65% |
| Repeat rate (D2C) | 31.4% | 32.1% | 30.6% | 31.4% (3 months) |

*Nov logistics = window 27 Oct – 26 Nov, as the dashboard shows it.

## The rule (same for every metric, so it can be checked)
- **Amber** = 10% worse than the baseline. **Red** = 25% worse.
- "Worse" is measured on the **failure share** for metrics near 100% (Delivered, FASR, NDR resolved).
  - Example: Delivered 90.4% means a 9.6% failure share. 10% worse is 10.6%, so amber below 89.4%.
- For the other metrics, it's measured on the value itself.
- **Where a threshold you already approved exists** (`ALERT_RULES`, approved 31 Oct), it wins so the bell and the tile colours agree:
  - Delivered red < 89%
  - RTO red > 9.5%
  - Stockout-risk SKUs red > 250
- Values are rounded to 0.5 points.

| Key | Direction | Computed amber / red | **Proposed amber / red** | Note |
|---|---|---|---|---|
| `returnPct` (company tile) | lower | 19.65 / 22.33 | **19.5 / 22** | Today's 8 / 15 makes every month red |
| `delPct` | higher | 89.44 / 88.00 | **90 / 89** | Red from ALERT_RULES.deliveryPctMin |
| `rtoPct` | lower | 7.98 / 9.06 | **8 / 9.5** | Red from ALERT_RULES.rtoPctMax |
| `slaBreachPct` | lower | 11.50 / 13.06 | **11.5 / 13** | |
| `zRtoPct` | lower | 0.77 / 0.88 | **0.8 / 0.9** | Very stable; tight by design |
| `fasr` | higher | 83.28 / 81.00 | **83.5 / 81** | |
| `rasr` | — | — | **null** | No clear "good" direction: a high value can mean more failed first attempts |
| `ndrPct` | lower | 13.37 / 15.19 | **13.5 / 15** | |
| `ndrResolvedPct` | higher | 63.32 / 58.31 | **63.5 / 58.5** | |
| `repeatRate` | higher | 28.23 / 23.52 | **28 / 23.5** | |
| `stockoutRiskSkus` | lower | — | **amber 200 / red 250** | Red from ALERT_RULES.fleetStockoutSkus. Amber (80% of red) is a judgment call; no history exists |
| `deadStockUnits` | lower | — | **null** | No history and no approved rule. Set after the Historical inventory page ships |

## Channel Return % (scorecard cards and channel tabs)
One company-wide Return % target can't work for channels: D2C runs ~21% and EBO ~6%.
- **Proposal:** reuse your own approved returns bars from `PNL_RULE_BARS` (27 Oct) as **red**, with **amber 2 points below**.
- D2C 25 · Amazon 20 · Flipkart / Myntra 15 · Blinkit / Instamart / Zepto 5 · CRED / Firstcry 10 · EBO / Offline 10.
- New key: `returnPctByChannel`. It is read only where a channel is known.

## What the proposal would show on recent periods
| Metric | Sep | Oct | Nov* |
|---|---|---|---|
| Return % | green | green | green (19.2 < 19.5) |
| Delivered | green | green | **red** (84.2) |
| RTO | green | green | **amber** (9.0) |
| SLA breach | green | **amber** (12.4) | **red** (13.1) |
| FASR | green | green | **amber** (81.4) |
| NDR | green | green | **amber** (14.5) |
| NDR resolved | green | green | **amber** (61.1) |
| Repeat rate | green | green | green |

That is the intended behaviour: calm in normal months, flags in November's weaker logistics window.

## Arithmetic check
Re-run the baselines and bands with a script, and every computed value in the table matched. Inputs were read off the dashboard by hand from these windows:
- 1–30 Sep 2026
- 1–31 Oct 2026
- 1–30 Nov 2026 (logistics block: 27 Oct – 26 Nov)
