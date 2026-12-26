# Net revenue targets

## What it is
A monthly net revenue target for Dec 2026 (₹54.17 Cr, added 26 Dec 2026) and 2027 (Jan to Dec), shown in two places:
- **Overview, Sales section**: the "Net revenue target" card (pace, projected month, gap). Without a target for the period, or without access, the card falls back to today's gross pace card unchanged.
- **Target plan page**: company total, gap, burn-up chart, verdict, channel rows, products pulling us down, stock needed, profit at this pace, 2027 plan bars.

Code: `src/targets/` (model, access, card, page). Data: `api/data/targets/net_revenue_2027.json`. Served only by `api/targets.js`.

## Definition of "net"
Net revenue as the dashboard already computes it (`netRevenueCalc`: gross minus GST, cancellations, RTO, customer-initiated returns and offline credit notes; the Net revenue KPI of Overview / Sales, `chMap` netRev summed over channels). The file's `notes` field repeats this. Months without a target (for example Dec 2026) show no target card.

## Data file
`api/data/targets/net_revenue_2027.json`: `{ unit, fy, notes, months: { "2027-01": rupees, ... }, channelTargets: {} }`.
It lives under `api/` on purpose. It must never be copied into `public/` (a test fails if it is).

## Access: who sees what
New permission key `overview:targets` ("Targets (NEW)" under Overview in Team members). Admins always have it.

| Person | Card | Target plan page | Numbers in actions / bell / push / NavAI |
|---|---|---|---|
| No `overview:targets` | today's gross pace card | link hidden, direct URL shows "no access" | none |
| `overview:targets`, no `overview:sales` | no card (as today) | no access | none |
| `overview:targets` + `overview:sales` | net target card | company total, gap, chart, verdict | only with both keys |
| Channel rows / biggest gap / products | only channel groups where the user holds every member's `sales:<channel>` key (or `sales:all`) | same | same |
| Levers | stock / transfer need inventory access; push / ads need ads access; returns need that channel's sales access; profit lines need P&L access | | |

Levers a user cannot see are merged into one grey bar "Other teams' levers" so the bridge still adds up (no SKUs, no buttons). Logic: `src/targets/targetAccess.js` (one source for app and API). `/api/targets`: no session 401, no key 403, `Cache-Control: no-store`. The permission map ties the route to `overview:targets`.

## Changing targets
- Edit the `months` values in `api/data/targets/net_revenue_2027.json` (rupees).
- Real channel targets: add `channelTargets["2027-01"] = { amazon: rupees, d2c: ..., offline: ..., marketplace: ..., quick: ..., ebo: ... }` (group ids from `TARGET_GROUPS` in `targetAccess.js`). When present they replace the default split (month target x each group's last-90-day share of net revenue).
- Run `npx vitest run src/targets src/targetsApi.test.js`.

## Non-pushable stock (business rule)
Spare covers, spare parts and raw materials are never pushed for sale. List: `NON_PUSHABLE_CATEGORIES` and `isNonPushable({category, subCategory})` at the bottom of `src/config/metricTargets.js` (edit there; match is case-insensitive on exact category or sub-category, plus any name containing "raw material").
Currently matched in the data: category `Sparepart (Chair & Mobility)` (sub-category `Sparepart`); sub-categories `Deep Sleep Pillow Cover`, `Wedge Plus Cushion Cover`, `Wedge Cover`, `Latex Pillow Cover - Cooling Cover`, `Latex Pillow Cover - Organic Cotton Cover`. `Spare covers` and `Raw materials` are listed but have no rows in the current files. Sellable products with "Cover" in the name (Mattress Protector, Ultimate Mattress Topper covers, pillows with covers, Cast Covers) are NOT matched.
Left out of push / scale / excess / offer cards: Inventory "Excess stock" and "Dead stock" cards (`inv-overstock`, `inv-dead`), website "Switch these to Live" (`website-stockout-with-stock`), Ads "scale products" (`ads-scale-products-*`), Sales "check the listing" (`sales-<ch>-sku-listing`), and the Target plan push / scale levers. Kept (supply side): reorder, lead time, raw stock not ready, live-with-no-stock, transfer.

## Tests
- `src/targets/targets.test.js`: card states A to D, proration, channel split, levers, access cases.
- `src/targetsApi.test.js`: `/api/targets` 401 / 403 / 200, permission map.
- `src/targets/targetLeak.test.js`: month figures appear nowhere outside `api/data/targets`; `public/` has no net revenue file; only `api/targets.js` reads the file; actions, bell, push and the summary script never import the targets feature.
- `src/actions/nonPushable.test.js`: spare covers / parts / raw materials never in push / scale / excess / offer cards, still in supply cards.

## NavAI sync note (CLAUDE.md rule)
Nothing in `frido-data-connector/` is changed by this feature. NavAI must NOT expose target figures to anyone without `overview:targets` (plus the Overview Sales section). If targets are ever added to NavAI, update:
- `frido-data-connector/knowledge/ENDPOINT_MAP.md` (`/api/targets`, key `overview:targets`)
- `frido-data-connector/knowledge/PULSE_PLAYBOOK.md` and `PULSE_METRICS.md` wording (definition of net target; mirrored in `docs/`)
- connector logic in `frido-data-connector/lib/` (P&L tool, OOS SQL, CN tool) if it reads the file or applies the non-pushable rule to "excess / push" answers
- `frido-data-connector/knowledge/repo-scope.json`
- test questions in `docs/pulse_test_set.csv` (include a "no access, no number" case)
NavAI needs a canary redeploy only if the connector is changed; it is not changed here. The non-pushable rule is not applied inside the connector: NavAI "excess stock / what to push" answers can still list spare covers until it is.


## Dec 2026
`months["2026-12"]` (₹54.17 Cr) in the same file, same net definition (netRevenueCalc), served only by `/api/targets`. Cards: A for 1 Dec to any day of December (while it runs), B for the whole of December once over. The plan bars show the calendar year; for Dec 2026 (only one month in its year) they show the next 12 months instead (title "The next 12 months"). NavAI: connector untouched, no canary needed.
