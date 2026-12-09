# Weekly review data file (PR A, no UI)

`public/weekly-review.json`, built by `scripts/generate-weekly-review.mjs`, refreshed daily at 10:00 IST by
`.github/workflows/weekly-review.yml` (own GitHub schedule; not part of the hourly precompute). Admin-only for now
(`api/_permissionMap.js`). Weeks are Mon-Sun IST; review week = last complete week; matured week = latest week whose
Sunday is at least 15 days before today.

| Block | Source (all existing code) |
|---|---|
| `weeks[]` (9) | `/api/bq` per week; CM1 / CM2 from the P&L page's own component, headless (`scripts/alerts-phase2/pnl-headless.mjs`); `/api/customer` per week |
| `lastYear[]` | `/api/bq` phase `fast`, weekday-aligned week 364 days earlier (gross, orders) |
| `matured[]` (4) | WBR modules copied unchanged to `scripts/weekly-review/wbr/` (`ops`, `logistics`, `returns`; only `_q.mjs` differs: it uses `getBQ()`), `fixes=true` |
| `support` | WBR `support.mjs` for the review week |
| `supply` | `inv-data-7d.json`, `/api/cogs-monthly`, `inward-data.json`, `buildOos()`, `/api/sales-allocation` |
| `sources` | freshness stamps, definitions, warnings, and `reasons` (a reason for every null field) |

Percent fields are numbers in percent. A number that cannot be computed is `null` with a reason in `sources.reasons`;
the generator exits non-zero (and the workflow commits nothing) if a null has no reason.

Definitions: CM1 for the 7 P&L channels, CM2 for the 6 with a spend source (Offline Sales: CM1 only); CM2 % = total CM2
/ total P&L net revenue of those 6 (weighted); EBO, CRED, Firstcry, Myntra, International revenue only. ROAS = the
Overview's `overallRoas`. Excess = SKU DOI > 45 days, value of units beyond 45 days of cover. Nothing about the COGS
fallback estimate is flagged (intentional).

Check after a run: `node scripts/weekly-review/cross-check.mjs [--wbr path/to/wbr_..json]`.

## PR A2 additions

- `matured[].byCourier` (picked ≤24 h, delivered in 3 days, EDD breach, first attempt, RTO %) and `matured[].byWarehouse` (processed ≤24 h, OOS-blocked, cancel %) use the same WBR definitions and matured denominators as the overall numbers. Counts add up to the totals (tested). Warehouse = pickup city of the order's first AWB (api/logistics.js mapping); orders with no AWB are grouped as `No AWB`.
- `weeks[].d2cDiscountPct` (renamed from `discountPct`): D2C only, orders-weighted mean of the customer tab's per-order discount % (Σ Discount ÷ Σ Listing_Price), "No Price Data" bucket skipped.
- Cost per order stays null: freight is invoiced monthly.
- Flipkart weekly gross = the P&L page's gross for the same date range (falls back to the sales payload if the P&L step fails).

## P&L inputs and the run summary (fix/weekly-review-cm2)

- The headless P&L (scripts/alerts-phase2/pnl-headless.mjs) reads its two runtime inputs, `/snd-rates.json` and `/api/cogs-monthly`, without Supabase (`src/authFetch.js` is replaced by a plain fetch in the bundle). If either is missing or empty the tab reports an error, so the channel's CM1/CM2 become null with a reason instead of a wrong number.
- Each run appends the review week's per-channel P&L (gross, net, COGS, CM1 and %, marketing spend, CM2 and %) to the Actions run summary. Compare it with the P&L page for the same dates.
- CM2 = CM1 − marketing spend; CM2 % = CM2 ÷ net. The overall % is total CM2 ÷ total net of the channels that have it (6 channels, no Offline).
- A warning is added to `sources.warnings` when D2C or Amazon SnD is under 8% of net (rate card not applied).
