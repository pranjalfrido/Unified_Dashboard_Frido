# NavAI permission audit (26 Dec 2026)

Goal: a person sees only data from dashboard tabs they have, on the Ask page (`/chat`) and on WhatsApp.
Test user: Sales (every tab), Inventory → Health, Inventory → Sales Allocation. Not admin, no `ask:sql`.

Branch `navai/perm-audit` (stacked on `navai/next`). Checks live in `frido-data-connector/lib/pageAccess.js`; the new up-front gate is in `lib/permGate.js`.

## Answer paths and their checks

Paths are listed in the order `/chat` runs them. WhatsApp goes through the same pipeline with the number's own access.

| # | Path | Reads | Permission checked | Finding | Status |
|---|------|-------|--------------------|---------|--------|
| 1 | Liquidation / push-for-sale flow | inventory cost, sales | `preflightDenial`: inventory:cost (OOS / CN words: inventory, logistics:cost:*) | ok | — |
| 2 | Record lookups (order, invoice, AWB, customer, ticket, GRN, PO, CN, SKU orders) | BigQuery / Supabase, fixed queries | `checkLookup` per type; an order needs its channel's Sales tab, Logistics or CS; the customer and ticket parts need Customer / CS; freight needs Logistics → Cost | ok (an order card shows shipment status to the channel's Sales users, by the 24 Dec rule) | — |
| 3 | **Permission gate (new)** | nothing | metric of the question, or the chat's earlier one for a follow-up → area → the same checks as the tools | new: refuses before any lane, data read or model call | added |
| 3a | **Sales Allocation lane (new, 27 Dec 2026)** | sales-alloc-data | `checkEndpoint(sales-alloc-data)` (+ the gate's allocation area: Inventory → Sales Allocation) | was: the agent answered "sales allocation" with gross revenue (live check 00175-yoq) | added |
| 4 | Purchase cost (Cost Analysis) | Supabase ledgers + BQ mapping | `checkPurchaseCost`, per source (Domestic / Import / Overall) | ok | — |
| 5 | Unit cost (COGS rate card) | cogs-monthly + BQ units | `checkProductCost` | ok | — |
| 6 | Loss list | P&L rows | `checkPnl` per channel | ok | — |
| 7 | Top list (ranked products) | P&L rows | `checkPnl` | **gap:** a ranking by a Sales metric ("top D2C products by sales") was refused for Sales-only users; the refusal said "the shopify P&L tab" | fixed: Sales metrics go on to the agent and the Sales page; P&L names the tab |
| 8 | P&L lane (product / channel card) | P&L rows | `checkPnl` | same as 7 | fixed |
| 9 | Fast lane: stock, transfer | inventory snapshot | inv-data-7d (Inventory → Health) | ok | — |
| 10 | Fast lane: entity cards ("how is D2C doing") | snapshot | only the card's main metric (gross → Sales) | **gap:** the D2C card showed **ROAS** to Sales-only users | fixed: each number is checked (ROAS needs Ads / Customers / P&L) |
| 11 | Fast lane: snapshot metrics | snapshot | `accessFor(metric)`: ROAS / CAC / LTV → Customer; ad spend → bq ads; logistics → Logistics; D2C returns → Return Analysis; others (incl. Returns % per channel, 27 Dec) → Sales | **over-caution (27 Dec):** "Myntra return %" told a Sales user the P&L was needed | fixed: Returns % per channel from the Sales payload (snapshot, fast lane, PAGE METRICS); the ACCESS line names the Sales metrics |
| 12 | Product match, computed (stock, transfer, product sales, inward) | inv-data, bq, inward | inv-data-7d, bq, inward | ok | — |
| 13 | Period compare (pre-run and tool) | Sales data files (incl. ads.daily) | bq (any Sales tab) | **gap:** included "ad spend by platform" for Sales-only users | fixed: table left out without Ads / P&L; the model is told not to mention ad spend |
| 14 | Category totals pre-run | sales grid | bq | ok (no ad data) | — |
| 15 | Why engine | P&L / logistics / ads-data / customer / return-analysis | P&L: `checkPnl`; others: endpoint check on every fetch | ok; "why did margin drop" is now refused by the gate before the engine | — |
| 16 | P&L like-for-like compare pre-run | P&L rows | `checkPnl` | ok | — |
| 17a | Agent tool `run_command` (free SQL) | any table | `checkRawSql`: admin or ask:sql | ok | — |
| 17b | Agent tool `dashboard_api` | any page endpoint | `checkEndpoint`; ad paths of bq need Ads / P&L / overview:ads | **gap:** bq read with no path, `describe:true` or `"*"` returned `ads`, `pnlAdSpendMap`, `pnlRawAdSpend` | fixed: those fields are removed from the payload before anything reads it (the dashboard's own rule) |
| 17c | Agent tools `pnl`, `oos_loss`, `inventory_cost`, `inventory_opportunity`, `inventory_products`, `cn_received`, `period_compare` | page logic | `checkPnl`, `checkOos`, `checkInventoryCost`, inv-data-7d, `checkCn`, bq | ok | — |
| 17d | Agent tools `find_product`, `load_knowledge` | SKU names, formulas | none (no business numbers) | ok | — |
| 18 | Agent: handling a refused tool | — | — | **gap:** the model was told "use another route … or your own logic"; the metric-registry hint ("use bq ads.*") ran before the page check | fixed: page check first; a page refusal says "do not get this data any other way, name the tab" |
| 19 | Follow-ups and suggested next questions | — | each lane's own check | **gap:** suggestion chips could offer a blocked question ("CM2?") | fixed: the gate checks follow-ups on the merged metric; chips are filtered through it |
| 20 | WhatsApp | same pipeline | allow-list + 'ask' tab; P&L pre-check `asksPnl` | refusal didn't name the tab; "and last month?" after a refused P&L question lost the context | fixed |
| 21 | WhatsApp briefs / alerts | — | — | none exist in the connector (only the billing email to admins; the menu shows P&L only to P&L users) | — |
| 22 | Files on a question | attachments | `ask:files` | ok | — |
| 23 | MCP | — | connector role (config/access.json) | not in scope | — |

Every refusal now names the tab, e.g. "You don't have access to P&L → Channel-wise P&L on the dashboard, so NavAI can't answer P&L numbers …". Refusals for pages still being built stay as "I don't have access to that", on purpose.

## For the agent

- Each request gets one `ACCESS` line listing the pages the person can open. It is sent after the cached prompt, so caching is unaffected.
- Answer numbers can only come from tool results, and the number check drops any other number. Tool results are now filtered by access, so a number from a page the person can't open can't reach them. The golden test checks this by having the mock model write a forbidden ad-spend figure into an answer.
- The tool list is not trimmed per person, because a different tool list per permission set would break the prompt cache. Every tool still refuses on its own.

## cogs-monthly access (decided 26 Dec 2026)

`cogs-monthly` (COGS per SKU per month) was open to `pnl:*`, `inventory:inward` and `inventory:cost`. Suraj's decision: remove `inventory:inward`. It is now open to P&L keys and `inventory:cost`. Product Cost keys get COGS through the unit-cost answer (`checkProductCost`), as before; they don't read the raw file. `test-perm-gate` pins the rule.

## Other notes

- RTO % is not refused up front. It appears on two pages: Sales → Return Analysis (by value) and Logistics (by shipments). The lane or tool for whichever source it picks checks that page.
- The WhatsApp P&L pre-check treats COGS as P&L even for Product Cost users, so it is stricter than `/chat`. This predates the audit and was left as is.

## Tests

- `scripts/test-perm-gate.mjs` (145 checks):
  - areas and refusal texts;
  - follow-ups;
  - admin and MCP pass;
  - every key that opens each area;
  - the flagged cogs rule;
  - tab labels;
  - bq redaction;
  - period compare without the ad table;
  - the D2C card without ROAS.
- `scripts/test-perm-golden.mjs` (212 checks): 40 questions for the test user, through the real `/chat` pipeline and `/whatsapp/preview`, offline with a mock model and a mock dashboard.
  - **Allowed (16):** sales, net revenue, AOV, orders, stock, DOI, critical SKUs, OOS, allocation, returns, a why on sales, the D2C card, a compare, top products by sales.
  - **Blocked (24):** CM2, "and CM2?", "and last month?", why margin dropped, COGS, gross margin, P&L, SnD, purchase cost by vendor, unit and landed cost, two ROAS questions, ad spend, Meta spend, courier cost, freight, customer details, CAC, repeat rate, courier RTO, NDR, inventory value, loss-making products.
  - **Probes:** on allowed questions the mock model tries:
    - bq with `"*"`, with describe and with ad paths;
    - ads-data, the pnl tool, customer, cogs-monthly;
    - free SQL.

    Each comes back refused, naming the tab, or with the ad fields removed.
