# B1 - International out of D2C: impact analysis (read-only, nothing changed)

Branch `revamp/desktop`. Numbers come from the local cached payloads `public/pnl-data.json` / `public/sales-data.json` (Dec 1-15 2026, as of 16 Dec) and `public/pnl-data-lastmonth.json` / `sales-data-lastmonth.json` (Nov 2026). These caches are the real `/api/bq` payload written by `scripts/generate-pnl-cache.mjs`. No BigQuery was used.

## 1. Summary

- The reported D2C figures are not the same everywhere. The Sales D2C tab, Overview D2C row and Ads D2C revenue include International. P&L D2C already leaves it out.
- International is tiny: Dec 1-15 gross Rs 6,736 on Rs 155.6 M D2C (0.004 %); Nov Rs 3,484 on Rs 323 M. Every D2C number moves by less than 0.01 %.
- Only revenue (gross, ex-GST, net) moves. D2C orders and units already exclude International in the payload. The daily chart and the SKU/category tables add it back on the client.
- The fix is an API post-processing change in `api/bq.js` (no SQL text change) plus client wording and re-grouping. It changes a reported number, so it waits for your OK. A client-only fix is not safe (section 5).
- Overall stays unchanged if International becomes its own `chMap` entry. See the option on net in section 6.

## 2. How D2C is built today

Where International sits in the data:
- `Channel='Shopify'` with `SubChannel` MyFrido / Mobility is D2C India.
- International orders are `Channel='International'`. That includes Shopify International and Amazon International, since the Aug 2026 schema change.
- `SubChannel='Shopify International'` is still an old sub-channel name. `CHANNEL_GROUPS.d2c` in `api/_bq.js:339` still lists it, and the comment there says it is a no-op for the main fact table.
- Shopify International revenue comes from a second, legacy table: `production.fact_shopify_international_orders`. This is the `shopifyIntlTotals` and `prevShopifyIntlTotals` queries at `api/bq.js:314-315`.

How the Sales / Overview / Ads D2C total is assembled (`api/bq.js`):
1. `byChannel` (l.308) filters `SubChannel != 'Shopify International'`. So `chMap.Shopify` starts as India only, and `chMap.International` holds only the non-Shopify-International rows (Amazon International). In Dec there are none, so there is no `chMap.International` key. In Nov it is Rs 218.
2. l.1817-1828: `chMap.Shopify` is set from `shNetCalc` (India: `SubChannel != 'Shopify International'`, not Retail Store). Then **`+ shopifyIntlTotals`** (legacy table) is added to `rev`, `excRev` and `netRev`. Net is added as ex-GST, because the legacy rows have no returns.
3. l.2773-2778: the same add-on for `prevChMap.Shopify`.
4. l.4555-4567: the resolved-engine block takes the add-on out for the GST ratio, then re-adds `intlExcRev` to `chMap.Shopify.netRev`.
5. `chMap.Shopify.orders` and `.qty` are NOT touched. They are India only (89,527 orders / 124,797 units in Dec).
6. `dailyArr` (l.1729) keeps `Shopify` and `International` as separate keys, so the daily rows already separate them.

Client:
- Sales D2C: `src/sales/desktop/channelView.js`.
  - `CHANNELS.shopify.dailyKeys` and `skuCh` are `['Shopify','International']`, so the chart and tables add International back.
  - `channelTotals` reads `chMap.Shopify` (which includes it).
  - `entityRows` (l.263) adds an "International" row to the Sub-channels table from `data.international`. This is the row you saw.
  - Text in `ChannelTabV2.jsx:81,91` says International is part of the D2C total.
- Overview: `channelRows` (`channelsData.js`) builds rows from `chMap` keys. The D2C row is `chMap.Shopify`. `useLastMonth.js:30` and `paceData.js:24` have comments that assume it is included.
- P&L D2C already leaves International out:
  - `api/_pnlAgg.js` `SH_VARIANTS.notIntl`.
  - `PnLPage.jsx:994, 1045, 1244`.
  - `PnLOverallV2.jsx:42` footnote ("Sales counts International inside D2C; the P&L D2C tab leaves International out").
  - P&L has its own International tab: `PnLPage.jsx:91, 1495, 1707`.
- Ads D2C:
  - `App.jsx:12206` `shopifyExcRev = chMap.Shopify.excRev`, split between Meta and Google by spend.
  - `utils.js:500` does the same.
  - `AdsDesktopV2.jsx:338,340` text: "D2C incl. International".
  - `scripts/generate-ads-cache.mjs:49` already uses `Country='India'` for the Shopify channel total. The cached category and SKU rows are already India-only. Only the KPI revenue and ROAS carry International.
- Other `chMap.Shopify` readers:
  - `App.jsx:6002` (overall ROAS on the phone).
  - `MarketingCustomers.jsx` / `marketingData.js`.
  - `scripts/weekly-review/assemble.mjs` (ROAS and `platformRoas`).
  - `scripts/generate-alerts-phase2.mjs:88,103`.
  - `src/alerts/phase1Rules.js`.

## 3. What moves (from the local caches)

| Figure | Dec 1-15 now | after | change | Nov now | after | change |
|---|---|---|---|---|---|---|
| Sales D2C gross (chMap.Shopify.rev) | 155,598,939 | 155,592,203 | -6,736 | 323,266,353 | 323,263,087 | -3,266 |
| D2C ex-GST (excRev) | 138,737,704 | 138,731,975 | -5,729 | 286,548,696 | 286,545,929 | -2,767 |
| D2C net (netRev) | 110,430,950 | 110,425,221 | -5,729 | 226,163,101 | 226,160,334 | -2,767 |
| D2C orders / units | 89,527 / 124,797 | same | 0 | 181,290 / 248,797 | same | 0 |
| D2C AOV (rev/orders) | 1,738.01 | 1,737.94 | -0.08 | 1,783.14 | 1,783.13 | -0.02 |
| Sales D2C daily chart and SKU/category totals | include Intl | exclude | -6,736 | include | exclude | -3,484 |
| Sales D2C Sub-channels table | MyFrido, Mobility, **International** (6,736 / 164 orders / 180 units / net 5,704) | MyFrido, Mobility | row gone | (Intl 3,484 / 72 / 76) | | row gone |
| Overview D2C row | as Sales D2C | -6,736 gross / -5,729 net | | | | |
| Overview Channels table | no International row in Dec (inside D2C). Nov shows a Rs 218 row | new International row: 6,736 gross / 5,729 net (folded under the 1 % "other" row) | +row | | 3,484 | |
| P&L D2C | already excludes (gross 155,592,203 from the resolved rows) | no change | 0 | | | |
| Gap Sales D2C vs P&L D2C | 6,736 gross (the footnote at `PnLOverallV2.jsx:42`) | 0 | closes | | | |
| Ads D2C revenue ex-GST (KPI) | 138,737,704 | 138,731,975 | -5,729 | 286,548,696 | 286,545,929 | -2,767 |
| Ads D2C ROAS (Meta + Google) | 3.93937 (spend 35,218,252) | 3.93921 | -0.00016 | 3.90639 (spend 73,353,817) | 3.90635 | -0.00004 |
| Ads Overall ROAS | 5.27116 (rev 230,219,315 / spend 43,675,304) | 5.27102 | -0.00013 | 5.28518 | 5.28515 | -0.00003 |

- **Overall ROAS.** International is not in the ROAS numerator list (`['Shopify','Amazon','Blinkit',...]`). It leaves the numerator along with D2C. This is consistent with P&L ("no attributable ad spend for International").
- **Sub-channel sums.** MyFrido + Mobility = 155,592,197 against the D2C gross after the fix (155,592,203). This is the same GST-free gross the P&L uses.
- **Previous-period (WoW/MoM) values.** `prevChMap.Shopify` carries the same add-on. Dec's previous period holds about Rs 2,939 of legacy Shopify International (`international.prevRev` 3,048 minus `prevChMap.International` 109). The previous-period D2C value drops by about that much.
- **Not computable locally:**
  - any range other than these two cached months (YTD, FY, custom);
  - the phone-view numbers;
  - the Ads page for a custom range;
  - the exact legacy-table vs fact-table split for older months. In both cached months the legacy Shopify International total (Dec 6,736; Nov 3,266) plus the `chMap.International` key (Nov 218) equals `international.totals.rev` exactly, so the two sources agree.

## 4. Overall invariance

- Overall (`totalRev`, `netRevenueCalc`, `nOrders`) is computed from the unfiltered `totals` query and from `Object.values(chMap)`. International is already inside it today, through `chMap.Shopify`.
- If International becomes its own `chMap` key holding exactly what leaves Shopify (Option A below), the `chMap` sum is identical (Dec 297,978,160 gross; Nov 609,328,806). `netRevenueCalc` is the sum of `chMap` net, so it is identical too.
- One new figure appears: `chMap.International.orders` (164 in Dec). The Overview channel rows' order sum rises by that. Today those orders exist only in the all-channel `nOrders`, not in any channel row. The `nOrders` tile is unchanged.

## 5. Classification

It needs an API post-processing change and a cache regeneration. It does not need a SQL text change. It must NOT be done client-only:
- the cached `chMap.Shopify` is a pre-added sum, and the Nov `chMap.International` is partly Amazon (218), so the client cannot separate them cleanly;
- Ads, Overview (desktop and phone), the weekly review, the alerts job and NavAI all read `chMap.Shopify` server-side or in other clients.

Proposed diff (not applied):

`api/bq.js`
1. l.1817-1828. Stop adding legacy Shopify International to `chMap.Shopify`; add it to `chMap.International` instead.
   ```js
   const shM = computeNetRevenueMeasures(r.shNetCalc?.[0] || {})
   const intlExcRev = parseFloat(r.shopifyIntlTotals?.[0]?.intl_exc_rev) || 0
   const intlRev = parseFloat(r.shopifyIntlTotals?.[0]?.intl_rev) || 0
   if (shM.grossIncGst > 0) {
     const sh = { rev: shM.grossIncGst, excRev: shM.grossExcGst, netRev: shM.netRevenueExcGst }
     if (chMap['Shopify']) Object.assign(chMap['Shopify'], sh)
     else chMap['Shopify'] = { ...sh, orders: 0, qty: 0 }
   }
   // International: what used to be folded into D2C, plus the Channel='International' rows already in chMap
   if (intlRev > 0) {
     const i = chMap['International'] || (chMap['International'] = { rev: 0, excRev: 0, netRev: 0, orders: 0, qty: 0 })
     i.rev += intlRev; i.excRev += intlExcRev; i.netRev += intlExcRev
   }
   ```
   Orders and units for the legacy part would come from `intlTotals` (164 orders / 180 units in Dec). To avoid double-counting the Amazon part, they should be set as `intlTotals.orders - (existing Amazon International orders)`. Alternatively, set `orders` and `qty` from `r.intlTotals` only for the rows not already in `byChannel`. This is a detail to settle at build time (Dec has no Amazon International; Nov has 3 orders).
2. l.2773-2778 (`prevChMap`). Same change with `prevShopifyIntlTotals`.
3. l.4555 `excForRatio`. Drop the `- intl_exc_rev` term, since `chMap.Shopify.excRev` no longer contains it. Delete the l.4564-4567 re-add of `intlExcRev` into `chMap['Shopify'].netRev` and move it to `chMap.International`.
4. l.314-315. The queries can stay (they feed `chMap.International`). The alternative is to drop the legacy-table queries and use `intlTotals` (see the option in section 6).
5. `CHANNEL_GROUPS.d2c.subChannels` (`_bq.js:339`). Remove the dead `'Shopify International'` entry (no effect).

`src/sales/desktop/channelView.js`
- l.12: `dailyKeys: ['Shopify']`, `skuCh: ['Shopify']`.
- l.144 comment: International is no longer included in the D2C `chMap` row.
- l.263: delete the line that pushes the International row into the Sub-channels table.
- l.174 comment about `notIntl`: unchanged (P&L is already India-only).

Wording and comments:
- `ChannelTabV2.jsx:81`: remove "They are part of the D2C total".
- `ChannelTabV2.jsx:91`: remove `sub = 'International is in the total'`.
- `PnLOverallV2.jsx:42`: the `shopify` reason is no longer needed.
- `AdsDesktopV2.jsx:338,340`: "D2C = Shopify India sales, International excluded".
- `useLastMonth.js:30` and `paceData.js:24` comments.
- `src/sales/mobileChannelConfig.js:55`: phone text (placeholder only, no layout change).

Tests to update:
- `src/sales/desktop/channelView.test.js`
- `src/overview/desktop/channelsData.test.js`
- `src/overview/desktop/marketingData.test.js`
- `src/weeklyReview/weeklyReviewData.test.js`

Cache jobs: nothing in the jobs changes, but `public/pnl-data*.json` / `sales-data*.json` must be regenerated (the hourly/nightly job), so the file-based pages pick up the new `chMap`. Without regeneration the new client would show D2C without International while the cached files still carry it.

NavAI (CLAUDE.md rule). Update these:
- `frido-data-connector/knowledge/PULSE_METRICS.md` 14g (the line "D2C tab Gross includes International ... Sub-channels = MyFrido, Mobility, International").
- `frido-data-connector/knowledge/ENDPOINT_MAP.md:187` (the `chMap` keys note).
- `frido-data-connector/knowledge/CLAUDE.md` l.458-474 (D2C definition; the `Shopify International` mention).
- The D2C tool or query wording in `frido-data-connector/lib/`.
- `docs/pulse_test_set.csv`.
- The `docs/` mirrors of those files.

NavAI needs a canary redeploy afterwards.

## 6. Decisions needed from you

1. **International net.** The legacy add-on counts ex-GST as net (no returns known). The Channel='International' rows' own net calc gives Rs 5,704 for Dec, against Rs 5,729 (Rs 25 lower, because of one cancelled order). Which should the International row show?
   - Option A (recommended): keep the legacy figure, so Overall is bit-identical.
   - Option B: use `intlTotals`. This is simpler and has one source, but Overall net moves by about -Rs 25 (Dec) and gross rounds by up to Rs 1 (`intlTotals` is `ROUND(...,0)`).
2. Whether to drop the legacy `fact_shopify_international_orders` queries after the move. This is an optional cleanup. In both cached months the legacy table plus `chMap.International` equals the fact table's International total exactly.
3. OK to change the API: a reported number moves (D2C gross/net down by the International amount, Ads D2C ROAS down by about 0.0002, Overall unchanged).

## 7. Risks

- **Phone / tablet.** The phone Overview and Ads read the same `chMap`. Their numbers shift by the same tiny amounts, and an International row appears in the Overview channel list (folded under 1 %). No layout or CSS change, but a pixel-diff on real data may differ in digits. The fixture-based pixel check is unaffected.
- **Stale caches.** Mixed state until the `pnl-data` / `sales-data` jobs have rerun.
- **Orders/units for International.** Legacy Shopify International and the Channel='International' rows must not be double-counted. Dec has no Amazon International; Nov has Rs 218.
- **Weekly review and alerts.** `scripts/weekly-review/assemble.mjs` and `scripts/generate-alerts-phase2.mjs` read `chMap.Shopify`. Their D2C figures drop by the International amount. The Overall figures do not.
- **International tab content.** The Sales International tab is still a "calculation pending" card (`ChannelTabV2.jsx:80`, `InternationalPlaceholderTab` on desktop, `mobileChannelConfig.js:55` on phone). After the move it will show the International total (gross, orders), but no breakdown. P&L International already works: revenue, returns, units; margins are "-" because the COGS are unreliable. There is no International tab on Ads, and no ad spend is attributable to International.
- **Dead name.** `Shopify International` still appears in `CHANNEL_GROUPS`, the `subChannelMap` filters, `generate-alerts-cache.mjs` and the weekly-review SQL. These are harmless exclusions.
