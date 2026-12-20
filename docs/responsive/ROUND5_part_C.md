# Round 5, item 6: partial current day (agent C)

## Definition (one helper)
`src/shell/partialDay.js`: the partial day = today in IST (app clock, fake clock 12 Dec 2026 in tests) when the selected range ends today or later and the series has a row for today. Fully past ranges are never affected. Helpers: `istTodayStr`, `istYesterdayStr`, `rangeIncludesToday`, `partialIndex`, `withoutPartial`, `dayMonLabel`. Recharts overlay: `src/shell/PartialBits.jsx` (`partialRef(name)`).

## S2's estimated-days pattern (what was reused)
Defined in `src/shell/estimates.js` (`EST`): estimated stretch drawn at `fillOpacity 0.4`, dashed `4 3`, a dashed divider and a small grey label ("estimated"). Used first by `SalesTrend.jsx` `Chart` (`estFrom`). For the partial day:
- SVG line charts (Overview / Sales / P&L / Returns, via `Chart`): last segment at 0.4 opacity, dashed 4 3, dashed divider, label "today, partial" (the old pill is kept).
- Own SVG bar charts (Ads): bar at 0.4 opacity with a dashed outline and "partial" label.
- Recharts charts (Support, Logistics): `partialRef`, a white 60 % overlay over the bar (same visual 0.4) with the dashed outline and the "partial" label, above the bars (zIndex).
- ivKit/IwBits bar charts (Inventory): existing `partial` flag, faded (Inward adds the dashed outline).
Totals and KPI numbers are untouched (the partial day still counts in them).

## Support default
`App.jsx` `csRange` default now uses `istYesterdayStr()` (last complete day in IST) instead of the browser's local date minus 1. For an IST browser the result is identical (it already opened on yesterday); for other time zones it no longer drifts. The page opened on 11 Dec at the fake clock 12 Dec (crop `C_support_default_11dec.png`). If a user picks a range ending today in the Day view, the latest day is flagged partial (`latestIsToday`): changes are shown in grey, the "What stands out" first line says "Today is a partial day..." and no claims are made on it; the trend charts mark it.

## Charts and callouts
| Page / chart | Partial day marked | Callouts excluded | Note |
|---|---|---|---|
| Overview sales trend (HeadlineCard Chart) | yes (existing pill + S2 dash/opacity/divider now) | yes (existing: best / lowest / average on `completeDays`) | |
| Sales overall + every channel tab and sub-tab (HeadlineCard) | yes | yes (existing) | same component |
| Sales returns card (daily return %) | yes | n/a (no best/low callouts) | |
| P&L headline (all channel tabs, D2C sub-tabs) | yes | yes (best / lowest / avg now leave out today) | was `partialLast={false}` |
| Ads metric chart (spend / revenue / ROAS) | yes | yes (`chartSeries` highest / lowest) | legend line added when present |
| Ads daily stacked bars | yes | n/a | |
| Support: head chart, Channel mix trend, Agent first response, Orders vs interactions | yes (Day grain) | yes: changes greyed and no claims when the latest day is today | |
| Logistics performance trend (Daily) | yes | n/a (callouts are by courier, not by day) | label match "12 Dec" |
| Logistics cost | no | n/a | monthly / by courier / by slab, no daily series |
| Inventory sales (daily bars) | yes (faded) | yes: momentum tile and peak-day line leave out today | |
| Inventory inward (daily) | yes | n/a | |
| Inventory health / OOS | no | n/a | snapshot, no date axis |
| Inventory history (daily snapshots) | no | n/a | each point is a stock snapshot, not a part-day total |
| Customer Intelligence daily charts | already (existing `dayStatus`, `completeDaily`) | already | unchanged |
| Courier allocation | no | n/a | no daily date axis |
| Return analysis (monthly) | no | n/a | monthly buckets |
| Documents, Inbox, NavAI, Profile | no | n/a | no charts |
Phone and tablet layouts: not touched (all edits are in desktop-only components or behind desktop-only props).

## Tests
`src/shell/partialDay.test.js` (today in range, past range, IST boundary, label), `src/shell/partialDayCallouts.test.js` (Support default day + `latestIsToday`, momentum excludes today), `src/ads/desktop/adsV2Data.test.js` (partial in highest / lowest).

## Caveats
- The cached API server has no answers for ranges that end today, so Sales / Ads / P&L could not be captured with a partial day. Support was captured by rewriting its cached 11 Dec answer into a 12 Dec period in the browser only (`.laptop/c_partial.mjs --fakesupport`); the other charts are covered by unit tests and the same shared code.
- Hover test on 10 pages (32 charts): 0 height changes.

## Phone / tablet pixel diff (390, 360, 768; flag off and on)
7 touched pages x 6 variants = 42 shots, base = clean worktree of e794fc8e, spare ports 5251 (base) / 5252 (head), dummy VITE_API_URL / VITE_SUPABASE_*.
- base vs base re-capture: 8 of 42 differ, 1.0k to 3.6k px each (header-band noise, different files each run).
- base vs head: 5 of 42 differ, 1.2k to 3.6k px each. Same size class as the base-vs-base noise (ads 360/768 flag and support 390 show identical counts in both comparisons, so they are noise in the base itself). No phone/tablet change attributable to this item.
