# Number format on phone and tablet (< 1024 px)

Owner rule (22 Dec 2026): **totals in Cr / L / K** (Rs 12.4 L, Rs 1.86 Cr) and **per-unit values in whole rupees** (AOV, cost per trip, cost per order, ASP, CAC, cost per shipment). One format per column or tile group.

Branch `fix/mobile-parity`, phone and tablet only. Desktop (>= 1024 px) is untouched: no shared formatter was edited (`src/utils.js`, `src/overview/desktop/money.js`, `src/shell/rupees.js`, `src/pnl/pnlUtils.js` are as before), so nothing here can collide with the shared / desktop work on `fix/mobile-skeletons`.

## The two formatters (phone-local)

`src/responsive/phoneMoney.js` (test: `phoneMoney.test.js`)

| Function | Use | Output |
|---|---|---|
| `rsTotal(v)` | totals | `₹1.86 Cr` (2 decimals) · `₹12.4 L` (1) · `₹4.2 K` (1) · `₹840`; negatives `−₹12.4 L`; missing = `₹0` |
| `rsUnit(v)` | per-unit values | `₹1,245` (whole rupees, Indian grouping); missing = `₹0` |
| `rsTotalDash(v)` | inventory totals where 0 means "no value" | like `rsTotal`, but 0 / missing = `—` |

Most files kept their local name (`fmt`) by importing `rsTotal as fmt`, so the call sites did not change; only the per-unit call sites were switched to `rsUnit`.

## Changed places

Before values are from the cached run (1-11 Dec 2026) where seen on screen.

### Overview (phone)
| Element | Before | After | File |
|---|---|---|---|
| Hero, Gross / Net tiles, trend scrub values | `utils.fmt`: `₹23.56 Cr`, L and K with 2 decimals | `₹23.56 Cr`; L and K with 1 decimal (`₹73.1 L`) | `src/App.jsx` (`fmtOv`, Overview phone block) |
| Channel scorecard: value, Net rev | `₹73.10 L`, `₹62.60 L` | `₹73.1 L`, `₹62.6 L` | `src/App.jsx` |
| Channel scorecard AOV | whole rupees | unchanged (already whole rupees) | `src/App.jsx` |
| Product / group lists: Gross, Net, secondary lines, sheet rows | `₹1.62 Cr`, `₹53.30 L` | `₹1.62 Cr`, `₹53.3 L` | `src/App.jsx` |
| Top States / cities rows and sheet | `₹98.80 L` | `₹98.8 L` | `src/overview/TopStatesMobile.jsx` |
| Marketing card: Ad spend, platform rows | desktop money format (no K): `₹95,760` under 1 L | `₹95.8 K` | `src/overview/MarketingMobile.jsx` |
| Marketing card CAC | whole rupees | unchanged value, now via `rsUnit` | `src/overview/MarketingMobile.jsx` |
| Customers card: New / Repeat revenue | `₹7.80 Cr` | same; L/K 1 decimal | `src/overview/BusinessStateMobile.jsx` |
| Customers card LTV (per customer) | `₹2.28 K` | `₹2,281` | `src/overview/BusinessStateMobile.jsx` |
| Pace card, Gross flow card | desktop money format | `rsTotal` | `src/sales/PaceCardMobile.jsx`, `src/sales/GrossFlowMobile.jsx` |

### Sales (phone)
| Element | Before | After | File |
|---|---|---|---|
| Channel / category / state / SKU lists, sheets, tiles | `₹12.40 L`, `₹3.21 K` | `₹12.4 L`, `₹3.2 K` | `src/sales/SalesMobileView.jsx`, `src/sales/mobileChannelConfig.js`, `src/sales/salesParityMobile.js` |
| Sales list sorted by **AOV** (per-unit column) | `₹1.25 K` (Cr/L/K format on a per-unit column) | `₹1,245` | `src/sales/SalesMobileView.jsx` |
| AOV / ASP tiles and "was" lines | whole rupees | unchanged | `src/sales/salesParityMobile.js` |
| Return analysis: all rupee amounts (revenue, returned, lost, reason impact) | `₹12.40 L` | `₹12.4 L` | `src/sales/ReturnAnalysisMobile.jsx` |

### P&L (phone)
| Element | Before | After | File |
|---|---|---|---|
| All tiles, bridge, product rows, sheet rows, watchlist impact in the product lists | `fmtSigned` (utils fmt, L/K 2 decimals) | `rsTotal` (L/K 1 decimal, same minus sign) | `src/pnl/PnLMobileView.jsx` |
| ASP tile and product ASP lines | whole rupees | unchanged | `src/pnl/PnLMobileView.jsx` |

### Ads (phone)
| Element | Before | After | File |
|---|---|---|---|
| Spend, Ad revenue, Meta, Google tiles; lists; month and day rows; sheets | `₹3.48 Cr`, `₹45.40 L` | `₹3.48 Cr`, `₹45.4 L` | `src/App.jsx` (Ads phone block: `const fmt = rsTotal`), `src/ads/AdsMobileView.jsx` receives it |
| CRED **Cost / order** (per order) | `₹2.10 K` | whole rupees (`₹2,104`) | `src/App.jsx` |
| CRED **AOV** | `₹1.25 K` | whole rupees (`₹1,245`) | `src/App.jsx` |
| Cost / order (other channels), CPM, CAC | whole rupees | unchanged | `src/App.jsx` |

### Shared phone cards that switch on the phone shell (desktop text unchanged)
| Element | Before | After | File |
|---|---|---|---|
| Watchlist impact lines (P&L, Ads, Support, Customer cards), Biggest fixes, Margin matrix labels | `fmtSigned` (L / K 2 decimals) | `rsTotal` when `isPhoneShell()` (below 1024 px), otherwise the old formatter | `src/responsive/WatchlistCard.jsx`, `BiggestFixes.jsx`, `MarginMatrix.jsx` |
| Ads watchlist text lines (`−₹13.56 L loss · ₹39.70 L spend`, "not linked to a product") | built once with the desktop formatter | the phone Ads view now builds its own watchlist with the phone formatter (`₹13.6 L`) | `src/App.jsx` (`watchM`) |

### Customer (phone)
| Element | Before | After | File |
|---|---|---|---|
| Gross sales, ad spend, revenue at risk, segment revenue, monetary distribution | `₹7.80 Cr`, `₹12.40 L` | 1 decimal on L / K | `src/customer/CustomerMobileView.jsx` |
| AOV (Gross sales sub-line, AOV by order number, discount bands, Discounted / Full-price boxes) | Cr / L / K format (`₹1.74 K`) | whole rupees (`₹1,735`) | `src/customer/CustomerMobileView.jsx` |
| CAC (Acquisition tile and scrub, Retention tile, Blended CAC, CAC avg ± std) | Cr / L / K format (`₹1.20 K` from Rs 1,000 up, `₹613` below) | whole rupees, one format everywhere | `src/customer/CustomerMobileView.jsx` |
| Avg discount / order | Cr / L / K format (`₹1.23 K` from Rs 1,000 up, whole rupees below) | whole rupees (`₹1,234`) | `src/customer/CustomerMobileView.jsx` |

### Logistics (phone)
| Element | Before | After | File |
|---|---|---|---|
| Cost Overview: tiles, partner rows, sheets (totals) | `₹4.10 Cr`, `₹84.70 L` | `₹4.10 Cr`, `₹84.7 L` | `src/logistics/mobile/CostOverviewMobile.jsx` |
| Cost Overview: `₹/shpmt`, `₹/trip`, `₹/unit` (3PL) | `₹96/shpmt`, `₹12.3` | `₹96/shpmt`, whole rupees | `src/logistics/mobile/CostOverviewMobile.jsx` |
| B2C: Avg cost / shipment (tile, sort, courier sheet, zone / mode / slab / band rows, month rows, courier comparison) | `₹58.23` (2 decimals), slab rows `₹58` | whole rupees everywhere (`₹58`) | `src/logistics/mobile/CostB2CMobile.jsx` |
| B2C: slab sheet Forward / Reverse / RTO averages | `toFixed(0)` without grouping | `rsUnit` (`₹1,245`) | `src/logistics/mobile/CostB2CMobile.jsx` |
| B2C: courier comparison "+₹d" difference | `+₹0.40` | `+₹12`; under ₹0.5 shows `+<₹1` | `src/logistics/mobile/CostB2CMobile.jsx` |
| B2C: Cost / order in the lane list and leaf sheet | Cr / L / K format on a per-unit value (`₹1.23 K` from Rs 1,000 up) | whole rupees | `src/logistics/mobile/CostB2CMobile.jsx` |
| FTL / PTL: Avg cost / trip, dearest vehicle, lane / vehicle / month rows | whole rupees | unchanged (now `rsUnit`) | `src/logistics/mobile/CostFtlMobile.jsx` |
| 3PL: Cost / unit (tile, trend, partner rows, warehouse rows, site trend) | `₹12.3` (1 decimal) | whole rupees (`₹12`) | `src/logistics/mobile/Cost3plMobile.jsx` |
| Performance: GMV in the headline sub-line, slab value | `GMV ₹4.2 L`, `₹12K`, `₹1.0Cr` | `GMV ₹4.2 L`, `₹12.0 K`, `₹1.00 Cr` | `src/logistics/mobile/PerfMobile.jsx`, `perfMobileData.js` |

### Inventory (phone)
| Element | Before | After | File |
|---|---|---|---|
| Inventory cost: row values, Total row, Inv. value tile, "included in" line | `₹10.2 L`, `₹1.2K` (compact) | `₹10.2 L`, `₹1.2 K` | `src/inventory/mobile/InventoryCostMobile.jsx` |
| Inventory cost: sheet "Total value" / "Inventory value" | whole rupees of a total (`₹4,23,000`) | `₹4.2 L` | `src/inventory/mobile/InventoryCostMobile.jsx` |
| COGS / unit | whole rupees | unchanged | `src/inventory/mobile/InventoryCostMobile.jsx` |
| OOS loss: loss so far, loss / day, category and age rows, tiles | whole rupees in sheets, `₹1.2K` in lists | Cr / L / K everywhere | `src/inventory/mobile/OosLossMobile.jsx` |
| OOS loss: ASP | whole rupees | unchanged | `src/inventory/mobile/OosLossMobile.jsx` |
| Health: "₹ lost so far" line | `₹1.20L` | `₹1.2 L` | `src/inventory/mobile/InventoryHealthMobile.jsx` |
| Sales & allocation: Revenue, avg / day, daily bars, rank lists | `₹4.20L` | `₹4.2 L` | `src/inventory/mobile/SalesAllocMobile.jsx`, `SaDailySales.jsx`, `SaRankCards.jsx` |
| Sales & allocation: ASP tile | `₹1.2K` | whole rupees (`₹1,245`) | `src/inventory/mobile/SalesAllocMobile.jsx` |
| Ship-from card revenue | `₹4.2 L` / `₹1.2K` | `₹4.2 L` / `₹1.2 K` | `src/inventory/mobile/ShipFromCard.jsx` |

## Deliberately left

| Place | Why |
|---|---|
| Rupees per kg (B2C Cost per kg, courier / slab / band `₹/kg`, 3PL `₹/kg`, rate drift) | A rate per kg, mostly under Rs 100, where whole rupees would hide real changes (Rs 31.4 vs Rs 31.9). Kept at 1-2 decimals, one format per column. Needs the owner's OK to round. |
| Ads CPC (`₹8.43`) | Same reason (Rs 5-15 per click). Kept at 2 decimals. Needs the owner's OK. |
| "Per month" and "Cost / site / month" (3PL, rental) | An amount for a period, in lakhs; shown as a total (Cr / L / K), not a per-unit value. |
| Counts and weights with L / Cr (`2.34L parcels`, `fmtBig`) | Not rupees. |
| Customer watchlist lines (`₹193.05 Cr lifetime revenue`, `LTV ₹2.28K ÷ CAC ₹613`), P&L rule text, `ChartFrame` axes | Text built inside shared modules (`src/customer/customerRules.js`, the P&L rule builders, `ChartFrame`) with the shared `utils.fmt`. They need the shared formatter change on `fix/mobile-skeletons`; changing them here would change desktop text and NavAI-visible wording. |
| Desktop Overview "no K" format, `utils.fmt`, `shell/rupees.js` | Shared / desktop code, owned by the other branch. |
| Courier allocation, CN received, Product cost, Support (no rupee values on the phone screens or unchanged shared pages), Agent Activity | Not changed on this branch (identical to the base). |
