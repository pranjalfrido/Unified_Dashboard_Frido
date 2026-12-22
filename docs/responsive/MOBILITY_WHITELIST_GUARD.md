# Mobility whitelist guard (desktop + API helper, no SQL change)

Suraj's request (20 Dec 2026): a Mobility product that sold but is not on the Mobility whitelist must not disappear or fail silently. It shows with its gross, labelled, and the page says how many there are.

## What "the whitelist" is
`shopify.mobilityNetBySubCat` (api/bq.js `mobilityNetCalc`): net revenue per product (SubCategory) for the manager-defined order and payment statuses. The Mobility net is the sum of that list. A product with Mobility gross but no entry has no Mobility net. Before this change that product's row had a net of 0 on D2C Overall and a formula net on the Mobility sub-tabs.

## One helper (api/_d2cNet.js, pure, no BQ)
`mobilityNotListed(shopify)` returns `{ items: [{ key: 'Category::SubCategory', category, subCategory, gross }], count, gross, reliable }`, sorted by gross. Gross = sum of the per-SKU `subChannelRows.mobility.rev`. `reliable = false` (nothing flagged) when the whitelist map or the SKU detail is not in the payload. Also exported: `mobilityNotListedMap`, `mobilityNotListedPill(n)` ("1 product not on Mobility list" / "N products not on Mobility list"), the label "Not on Mobility list" and the tooltip "Net is 0 until the product is added to the Mobility list". Sales and the P&L use the same function.

## What shows where (desktop new layout only; phone and tablet code paths untouched)
| Page | Pill (amber) | Flagged rows |
|---|---|---|
| Sales > D2C > Mobility (sub-row, right side) | N products not on Mobility list, only when count > 0 | In the Category revenue matrix: muted row, "Not on Mobility list ⓘ" under the product name, gross shown, net 0, tooltip with the Mobility gross |
| P&L > D2C > Mobility | in the Product P&L pill bar | same: muted row + label + ⓘ popover, net 0 |
| P&L > D2C > Overall | same pill | same label and ⓘ; the row is muted only when the whole row is Mobility gross (a product sold on both MyFrido and Mobility keeps normal ink, label only) |

Rows are never hidden. Search, sort and the Total row include them as before. Exports: the P&L Product CSV and the Sales matrix CSV get a `Note` column = "Not on Mobility list" on those rows (the Sales matrix Excel export reads the table, so the label text is in the cell).

## Numbers
- D2C Overall: no change (these rows already carried 0 Mobility net). Product P&L sum still equals the channel net (test).
- Mobility sub-tab, Sales matrix and P&L: the two products now show net 0 (a 0 override through the same mechanism as the whitelist net), where they showed a formula net before (Sales: 13,156 and 14,419; P&L: 19,119 and about 14,400 in the 1-15 Dec cache). The matrix / table net now adds up to the sub-tab headline net: Sales Mobility matrix total equals `subChannelMap.Mobility.netRev` (test), P&L Mobility Total net equals the Sales one (44.85 L in the browser run). Margin lines on those two P&L rows show a dash (no net). Phone and tablet keep the old behaviour (the override is applied only in the desktop frame).

## Products found (cached files)
`public/pnl-data.json` and `public/sales-data.json` (both are 1 to 15 Dec 2026; the 1 to 19 Dec Sales range is not in a cache file), Mobility gross incl. GST:
| Product (SubCategory) | Category | Mobility gross |
|---|---|---|
| Travel and Shower Commode Wheelchair | Mobility | Rs 34,000 |
| Heavy Duty Foldable Wheelchair - Wide | Mobility | Rs 21,999 |
Total Rs 55,999, count 2. Last month file (`pnl-data-lastmonth.json`, 1 to 30 Nov): Carbon Fiber Electric Wheelchair Rs 2,38,000 and Prime FPS005 | Self Propelled Shower Commode Wheelchair Rs 25,000.

## Checks run
- `npm test` all pass (new: `src/pnl/mobilityNotListed.test.js`, helper + cached products + P&L tie-out + Sales matrix tie to headline; 4 cases added to `PnLProductTableV2.test.js`: pill count singular / plural, muted row, no change without the guard, Total row identical).
- `npm run build` ok. ESLint: api/bq.js 8, App.jsx 354, PnLPage.jsx 7 (unchanged); new and touched small files 0.
- Hover test (DPR 1.5) on Sales Mobility and P&L D2C: no card height change; the one "no tooltip" chart on P&L D2C is identical on the base build.
- Phone 390 / 360 and tablet 768, flag off and on, Sales Mobility, P&L D2C, P&L Overall: pixel identical to a clean worktree of a7b596fc. One 151-pixel difference (3-pixel band at y 755-757) appears between two base captures too (per-run noise); a re-capture of the changed build is identical to the base.
- Desktop 1366 crops (this folder): `mobility-guard-sales-pill.png`, `mobility-guard-sales-table.png`, `mobility-guard-pnl-d2c.png`, `mobility-guard-pnl-mobility.png`.

## Caveats
- The label sits under the product name (second line) so long names are not cut by it. The muted rows are low-gross products, so they sit near the bottom of the gross-sorted table (scroll, or search the product).
- The whitelist can also miss a product whose orders all fail the status filter; it shows as "not on list" the same way (net 0 is right then too).
- Live data: `mobilityNotListed` reads `skuMap` rows. In the P&L live detail phase the pill appears when those rows have loaded; until then nothing is flagged.
- Owner action: keep the Mobility list current (RELEASE_CHECKLIST item 8).

## NavAI (CLAUDE.md sync rule)
Net logic is unchanged for NavAI's P&L bundle (D2C Overall unchanged, the Mobility sub-tab per-product net is a page view). Updated wording only: `frido-data-connector/knowledge/PULSE_METRICS.md` and `docs/PULSE_METRICS.md` item 64 (one sentence on the Mobility list). No change to `ENDPOINT_MAP.md`, `PULSE_PLAYBOOK.md`, `repo-scope.json`, `lib/` or the test set. Merging to main does not redeploy the connector; the wording reaches NavAI with the next manual canary redeploy.
