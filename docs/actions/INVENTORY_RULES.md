# Inventory action rules

Code: `src/inventory/inventoryActionRules.js`. Thresholds: `ACTION_INVENTORY` in `src/config/metricTargets.js`. Tests: `src/inventory/inventoryActionRules.test.js`.
₹ rule: a ₹ figure is sales value lost in a week (avg sale x ASP x 7, or the OOS file's daily loss x 7). Stock value (₹ tied up) needs the cost sheet, which these pages do not load, so overstock cards quote units. On cached data inventory cost is synthetic, so treat all ₹ here as illustrative.
"Plan" = ACTIONABLE_INSIGHTS_PLAN / AUDIT_B; "proposed" = conservative default, to confirm.

| Rule id | Page | Trigger | Action text | Owner | Threshold keys | Source | Fires on cached data |
|---|---|---|---|---|---|---|---|
| inv-reorder | Health | Top 50 SKUs by avg sale with status Out of Stock / Critical / Low and short >= min units | Reorder N units, largest first (or transfer from X when an Excess warehouse holds >= 500); PO draft CSV | Supply | topSellers, reorderStatuses, targetDays, reorderMinUnits, transferMinExcess | plan (min units proposed) | Yes: 10 SKUs, 18,024 units (FR-UCNP-B1 4,303, FR-WS-GR-LXL1 2,635, FR-ASPI-L1 1,749) |
| inv-transfer | Health | A warehouse Low/Critical/OOS (>= 5/day) while another has Excess >= 500 and can spare units; SKUs H1 names are skipped | Transfer before buying: SKU from to qty; CSV | Supply | transferLocMinSale, transferMinExcess, transferKeepDays, transferMinQty | plan / audit (qty proposed) | Yes: 36 SKUs (FR-OPPC-M1 PNQ to GGN 2,315) |
| inv-overstock | Health | Excess SKUs >= 1,000 units (dead-stock SKUs excluded) | Offer or ads push, stop reordering; carries the warehouse-in-Excess fact (replaces `excess` line) | Category | overstockMinUnits, overstockSkusNamed | plan | Yes: 88 SKUs, 2.81 L units |
| inv-dead | Health | Dead sub-categories >= 100 units (page's own list) | Liquidation offer or ads push, stop reordering (replaces `dead` line) | Category | HEALTH_RULES.deadTopN, INV_COMMON.minUnits | plan | Yes: 85,365 units in top 3 |
| inv-alloc | Health | Warehouse allocation < 70% or > 120% with avg sale >= 500/day (replaces `alloc` line) | Move stock toward regions served from far; export table | Supply | HEALTH_RULES.allocLow/High, allocMinAvgSale | plan / audit | Yes: PNQ 121%, GGN 168% (CHN 1% left out as noise) |
| inv-raw | Health | Raw >= 500 and ready-to-ship < 7 days of sale | Pack or release raw stock for SKUs | Ops | rawMinUnits, rawCoverDays | audit extra | Yes: 44 SKUs; FR-IMP-EHP1 raw 10,350, ready 0 |
| inv-leadtime | Health | Critical/OOS SKU selling >= 5/day, lead time > days of stock (not already in H1) | Place the PO today | Supply | leadMinSale, leadStatuses | plan / audit | Yes: 11 SKUs (60-day lead, 0-1 days stock) |
| inv-oos-reorder | Health + OOS tab | OOS rows; top 10 by daily loss; week of loss >= min impact (replaces `oos` sentence on Health, `perday` on OOS) | Reorder these first, in this order; CSV | Supply | oosTopN, ACTION_RULES.minImpactInr | plan | Yes: 107 SKUs, ₹99.9 L so far, ₹5.2 L a day; top FR-AMEC-B1 |
| inv-oos-long | OOS tab | >= 5 SKUs out > 30 days (replaces `long` line) | Decide reorder or discontinue | Category | OOS_RULES.longDays, oosLongMinSkus | plan (min proposed) | Yes: 26 SKUs, ₹37.4 L |
| inv-oos-has-stock | Health | OOS-listed SKU with >= 20 units in the stock feed and >= ₹1,000/day loss | Release/transfer, or correct the feed | Ops | oosStockMinUnits, oosStockMinDailyLoss | audit extra (proposed floors) | Yes: 14 SKUs, 2,773 units, ₹2.4 L a day (FR-AMEC-B1 97 units at PNQ) |
| inv-oos-data | OOS tab | OOS rows with no name and Uncategorized | Data check | Data | none | audit | Yes: 3 SKUs (FR-ACSL-W-MR-5/7/8) |
| inv-vendor-reject | Inward | Non-internal vendor, >= 500 units received+rejected, rejection >= 3% (red at 10%); `rejection` sentence replaced | Raise with vendor, hold next PO; CSV | Supply | rejectMinPct, rejectBadPct, rejectMinUnits, internalVendor | plan (red 10% proposed) | 1-12 Dec: no. 30-day shape: Kiyoshi Chemicals 20.6% (tested with fixture) |
| inv-over-inward | Inward | SKU in >= 2,000 units, sold < 25% | Hold further POs (names main vendor) | Supply | overInwardMinUnits, overInwardSalesShare | audit extra | Yes: 12 SKUs, FR-OPPC-XL1 13,080 in / 2,399 sold |
| inv-unmapped-vendor | Inward | Unmapped source units >= 100 and >= 1% (replaces `unmapped` line) | Data check: add to vendor mapping | Data | unmappedMinUnits, INWARD_INSIGHT_RULES.unmapped | plan | Yes: 7 vendors, 18,957 units |
| inv-late-pos | Incoming | Open lines past expected date (arriving/stale), pending >= 200 per vendor | Follow up with vendors; PO list CSV | Supply | lateMinPending, lateVendorsNamed | plan (min proposed) | Not on cache (lines not served); tested with fixtures |
| inv-route | Sales & allocation | Fill rate < 90% and >= 500 avoidable far-shipped units (replaces `fill` line) | Fix allocation rule for SKUs; CSV | Ops | SALES_INSIGHT_RULES.fill.target, routeMinUnits | plan (min proposed) | Yes: 17,203 units (14%), FR-CCASS-07-OG1 708 |
| inv-place | Sales & allocation | >= 500 units far because nearest had none (replaces `gap` and `swap` lines and chips) | Place stock where it sells; rebalance swap pair; CSV | Supply | placeMinUnits | plan (min proposed) | Yes: 37,565 units; PNQ/GGN swap |
| inv-surge | Sales & allocation | SKU last-day sale >= 100 and at least doubled, ready cover < 3 days | Release raw and reorder | Supply | surgeMinUnits, surgeMinGrowthPct, surgeCoverDays | audit extra (proposed) | Yes: FR-IMP-EHP1 49 to 1,883/day, ready 0 |

## Not possible with the data the page loads
- Inward delayed past ETA: the Inward tab has no expected dates; built on the Incoming tab, which does (cached API does not serve lines).
- Inbound units in the Health reorder number: open POs are not loaded on Health, so the card says "check open POs".
- ₹ tied up in overstock and the "Missing COGS" data check: need cogs-monthly (503 on cache).
- Website vs warehouse sentences (web-crit / web-out) are left to the Sales agent.
- ₹ for transfer / routing / surge cards: no freight or cost data, so units and revenue moved are quoted instead.

## Round 2 (review 24 Dec): names, ₹, inbound, one list
- **SKU names**: every SKU in a card (problem, why, action, and a `Product` column in each export) is `skuLabel(code, name)`, e.g. "Heel Protector · FR-TNP-SB1". Name = the OOS row's `name`; else the stock feed's `subCategory`; else the code alone. The 3 SKUs on `inv-oos-data` have no name by definition, so code only.
- **ASP for "₹ of sales a week at risk" (avg sale x ASP x 7)**, in this order: (1) the SKU's own ASP from the OOS rows (when the OOS file has loaded); (2) the median ASP of the SKU's sub-category in those OOS rows; (3) none: the card shows no ₹. The Health page does not load the Sales SKU rows, so Sales rev/units is not used there. The Overview stock card uses (own ASP = SKU rev / units in the selected range).
- **New ₹**: `inv-transfer` (short warehouses' avg sale x ASP x 7), `inv-raw` (SKUs with nothing ready to ship), `website-live-no-stock`, `website-stockout-with-stock` (previously null); `inv-reorder` and `inv-leadtime` now price SKUs through the sub-category fallback too. Overview `ov-stock`.
- **Inbound**: the feed's `inventoryShort` = 30 x avg sale - total stock, so it does NOT subtract open POs. `inv-reorder`, `inv-surge`, `website-live-no-stock`, `sales-*-sku-stock`, `ov-stock` and the export columns now say "(before open POs / inbound)". `inv-oos-reorder` suggested qty column too.
- **No ₹ because**: `inv-overstock`, `inv-dead` (stock value needs cost), `inv-alloc`, `inv-route`, `inv-place`, `inv-surge` (no per-SKU ASP on those views), Inward / Incoming cards (no price), data checks.
- **One list**: the Website vs warehouse cards no longer render as a second list; they join the inventory cards in one `ActionList` on Health (desktop and phone), ranked together, 6 shown then "Show all N". The two lists are still published separately to the Overview.

## Round 3: ₹ basis (kind / period of every ₹)
| Card | impactKind | impactPer |
|---|---|---|
| inv-reorder, inv-transfer, inv-raw, inv-leadtime, website-live-no-stock, website-stockout-with-stock | atRisk | week (avg sale x ASP x 7) |
| inv-oos-reorder, inv-oos-long, inv-oos-has-stock | loss | week (OOS file daily loss x 7: it keeps being lost) |
| ov-stock (Overview) | atRisk | week |
| ov-drop-*, ov-returns (Overview) | loss | week (range total / days x 7; `once` if the range length is unknown) |
| ov-grow-* | none: growth has no ₹ at stake (was the gain, which is not money at stake) |
| other inventory cards | no ₹ (see Round 2 list) |
