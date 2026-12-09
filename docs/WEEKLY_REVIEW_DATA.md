# Weekly review data file (PR A, no UI)

`public/weekly-review.json`, built by `scripts/generate-weekly-review.mjs`, refreshed daily at 07:10 IST by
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
