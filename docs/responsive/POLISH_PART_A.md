# Polish round, part A (items 1, 4, 7, 8)

Branch `fix/post-revamp-polish`. Desktop / new layout unless an item says otherwise. No BigQuery or Supabase writes; defaults are in code.

## Item 1. Overview: section-level access

### Rules (defined in `api/_overviewSections.js`, the one source for server and app)

A person with the Overview page key (`overview`) but no section key sees:

- Sales and Logistics: shown.
- Ad spend: hidden. Needs `overview:ads`.
- Customers: hidden. Needs `overview:customers`.
- Inventory snapshot: shown only with an Inventory page key (`inventory`, `inventory:sales`, `inventory:detail`, `inventory:inward`), or with `overview:inventory`.
- Admins see everything. An explicit grant on the permission screen turns a section on. Without the `overview` key nothing on Overview shows.

`overview:sales` and `overview:logistics` exist as keys and show on the permission screen ("Overview: Sales", "Overview: Logistics"). Because the permission model is additive and these two are on by default, granting them changes nothing today; there is no "deny". If you want Sales or Logistics to be switchable off, that needs a deny rule (decision for you).

Permission screen (`src/permissionTree.js`, `PermissionPanel`): the Overview card is now a group "Overview" with chips: Overview page, Overview: Sales, Overview: Ad spend, Overview: Customers, Overview: Inventory snapshot, Overview: Logistics. The phone "My access" sections pick them up automatically.

### What each layer does

- App (desktop new layout `OverviewDesktopV2`, legacy desktop `OverviewPage`, phone/tablet `OverviewPage` mobile branch): a hidden section is not drawn, leaves no gap (the Marketing/Customers row becomes one full-width card, "Ad spend and customers" heading becomes "Customers" / "Ad spend" / disappears; the "State of the Business" label goes when both Customers and Inventory are hidden). A hidden section is also not fetched (customer-data.json, inv-data-7d.json, sales-alloc-data.json, logistics calls are skipped), and is left out of "Needs attention" and the data-status footer.
- Server, routes and files (`api/_permissionMap.js`, enforced by `middleware.js`): `/api/customer` and `/customer-data.json` need `overview:customers` or the Customer page; `/inv-data-7d.json` and `/sales-alloc-data.json` need `overview:inventory` or an Inventory page; `/ads-data.json` needs `overview:ads` or an Ads page. The bare `overview` key no longer opens any of these. `/api/bq`, `/api/logistics`, `/logistics-data.json`, `/api/return-analysis` stay open to `overview` (Sales, Logistics are default-on). `docs/PERMISSION_MAP.md` regenerated.
- Server, ad-spend inside the sales answer: `/api/bq` returns ad spend (`ads`, `pnlAdSpendMap`, `pnlRawAdSpend`) in the same payload as sales. `api/_overviewGate.js` (called at the top of `api/bq.js`) removes those three fields unless the caller is admin, holds `overview:ads`, an Ads page key or a P&L channel key. `cred` is not removed (it also carries CRED sales). A caller that cannot be identified gets the trimmed answer (fails closed); cron and NavAI-secret callers are not asked.

### Who sees which Overview section (every role / permission combination)

| Role / permissions | Sales | Ad spend | Customers | Inventory snapshot | Logistics |
|---|---|---|---|---|---|
| Admin | shown | shown | shown | shown | shown |
| Overview only | shown | hidden | hidden | hidden | shown |
| Overview + Ads page (ads:all) | shown | hidden | hidden | hidden | shown |
| Overview + Inventory page | shown | hidden | hidden | shown | shown |
| Overview + Customer page | shown | hidden | hidden | hidden | shown |
| Overview + Sales page | shown | hidden | hidden | hidden | shown |
| Overview + P&L page | shown | hidden | hidden | hidden | shown |
| Overview + overview:ads | shown | shown | hidden | hidden | shown |
| Overview + overview:customers | shown | hidden | shown | hidden | shown |
| Overview + overview:inventory (no Inventory page) | shown | hidden | hidden | shown | shown |
| Overview + all five overview:* keys | shown | shown | shown | shown | shown |
| No overview key (Sales page only) | hidden | hidden | hidden | hidden | hidden |

### Server decisions per role (what the middleware allows; 403 = no data returned)

| Role | /api/bq | /api/logistics | /logistics-data.json | /api/customer | /customer-data.json | /inv-data-7d.json | /sales-alloc-data.json | /ads-data.json |
|---|---|---|---|---|---|---|---|---|
| Admin | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 |
| Overview only | 200 | 200 | 200 | 403 | 403 | 403 | 403 | 403 |
| Overview + Ads page (ads:all) | 200 | 200 | 200 | 403 | 403 | 403 | 403 | 200 |
| Overview + Inventory page | 200 | 200 | 200 | 403 | 403 | 200 | 200 | 403 |
| Overview + Customer page | 200 | 200 | 200 | 200 | 200 | 403 | 403 | 403 |
| Overview + Sales page | 200 | 200 | 200 | 403 | 403 | 403 | 403 | 403 |
| Overview + P&L page | 200 | 200 | 200 | 403 | 403 | 403 | 403 | 403 |
| Overview + overview:ads | 200 | 200 | 200 | 403 | 403 | 403 | 403 | 200 |
| Overview + overview:customers | 200 | 200 | 200 | 200 | 200 | 403 | 403 | 403 |
| Overview + overview:inventory (no Inventory page) | 200 | 200 | 200 | 403 | 403 | 200 | 200 | 403 |
| Overview + all five overview:* keys | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 |
| No overview key (Sales page only) | 200 | 403 | 403 | 403 | 403 | 403 | 403 | 403 |

### Proof that hidden-section data is not returned

The run below calls the real gate (`gateAdsPayload`) on the real cached sales answer (`public/sales-data.json`, the same shape `/api/bq` returns) with a stubbed Supabase for each role. This is a handler-level proof, not a capture from a deployed preview: I could not call the live API (no live BigQuery, no credentials). Script: `_proof1.mjs` in the worktree (not committed); the same checks are unit tests in `src/overview/sectionAccess.test.js`.

| Role | `ads` | `pnlAdSpendMap` | `pnlRawAdSpend` | `chMap` (sales) | `cred` | JSON size |
|---|---|---|---|---|---|---|
| Admin | present | present | present | present | present | 15.34 MB |
| Overview only | ABSENT | ABSENT | ABSENT | present | present | 12.10 MB |
| Overview + Ads page (ads:all) | present | present | present | present | present | 15.34 MB |
| Overview + Inventory page | ABSENT | ABSENT | ABSENT | present | present | 12.10 MB |
| Overview + Customer page | ABSENT | ABSENT | ABSENT | present | present | 12.10 MB |
| Overview + Sales page | ABSENT | ABSENT | ABSENT | present | present | 12.10 MB |
| Overview + P&L page | present | present | present | present | present | 15.34 MB |
| Overview + overview:ads | present | present | present | present | present | 15.34 MB |

Browser check on the dev server (cached API, test person `asha` = Overview + Inventory, no `overview:ads` / `overview:customers`): requests made by Overview at 1366, 768 and 390 px contain no `customer-data.json`, `/api/customer` or `ads-data.json`; admin at 1366 requests `customer-data.json`. Asha sees Sales, Logistics, Inventory; no Ad spend or Customers card at any width.

### Known gaps (honest)

1. **Closed (approved 21 Dec 2026).** `/sales-data.json` and `/sales-data-lastmonth.json` hold the ad-spend fields and a file cannot be trimmed per person. The hourly job now also writes `sales-data-noads.json` and `sales-data-lastmonth-noads.json` (`scripts/_salesCut.mjs` `salesCutNoAds`, written by `generate-pnl-cache.mjs` and `derive-sales-cut.mjs`; no `ads`, `pnlAdSpendMap`, `pnlRawAdSpend`, flag `adsWithheld`). The app (`src/salesCutFile.js`) loads the ad-free files unless the person is admin or holds `overview:ads`, an Ads page key or a P&L channel key, the same rule as `/api/bq`; the permission map asks those keys for the full files and `overview` / Sales / Ads / P&L for the ad-free ones. Proof: `src/salesCutFile.test.js` (generated shape has none of the ad keys, file rule per role, every role is sent to a file it may read) and a browser check as test person `asha` with Overview + Inventory only (`?as=asha&tabs=overview,inventory` on dev 5280): the sales files requested were `/sales-data-noads.json` and `/sales-data-lastmonth-noads.json`, both with none of the three ad keys and `adsWithheld: true`; admin loaded the full files with the keys present. Until the workflow has produced the new files, those people fall back to `/api/bq` (slower, already trimmed). The files were never public (the login wall answers 401 to anyone logged out, see `PUBLIC_DATA_FILES.md`); the file rule only refuses people with a token but no ad rights when `PERMISSION_ENFORCE=enforce` is on in Vercel: please confirm. `cred` stays in both (it also carries CRED sales).
2. People who already see the Marketing card today through an Ads page key lose it until `overview:ads` is granted (spec: Ad spend hidden by default). Grant the chip to whoever should keep it.
3. The profile permission test count went from 62 to 67 (five new keys).
4. Alerts that read `data.ads` (bell) simply see no ad data for a person without access.

NavAI: `api/pulse.js` applies the asking person's own page permissions; it does not know the five new keys. Nothing breaks (they only narrow what Overview shows), but if NavAI should answer "ad spend on Overview" only for people with `overview:ads`, `frido-data-connector/lib` (permission map) and `knowledge/ENDPOINT_MAP.md` need the new keys. No connector file edited.

## Item 4. "Live · updated ..." removed from page headers

`src/shell/DesktopHeaderV2.jsx` (the one new-layout header used by every page that has it) no longer writes the green "Live" line or any informational status text (Orders to ..., Rebuilt daily ..., Agent KRA scorecard, Invoices to ..., Data to ..., Product cost calculated ...). The status area now shows only a real warning, in amber:

- estimated days: "Data till 18 Dec · 4 days estimated" (the "Live ·" prefix is dropped; `headerStatusText` in `src/shell/estimates.js`, test updated), and "N days still coming in";
- a page's own warning flag (`statusWarn`): Courier allocation when the publish is overdue, Inventory when its status is a warning;
- data not rebuilt for more than 7 hours: "Data last updated <time>".

Pages whose header changed (new layout, desktop): Overview, Sales (all tabs), P&L (channel), Ads, Logistics Performance, Logistics Cost, CN received, Courier allocation, P&L Product cost, Inventory (Health, Sales & allocation, Inward, OOS), Customer Intelligence, Customer Support, Agent Activity. Pages with no new header (Documents, NavAI, Profile, Feedback) never had the line. Phone/tablet headers are different components and were not touched. Screenshot after: Overview header reads "Overview | 1 - 20 Dec 2026 | vs 11 - 30 Nov" and Sales reads "Sales | Data till 18 Dec . 4 days estimated | ...".

## Item 7. Filter audit (right-hand Filters drawer, `src/shell/FilterDrawer.jsx`)

Method: opened every page as admin at 1366 and listed the visible controls in the page area.

| Page | Filter controls found | Status |
|---|---|---|
| Overview | date range only | no filters on the page, nothing to convert |
| Sales (Overall and each channel) | Filters button | already drawer |
| P&L Channel-wise | Filters button | already drawer |
| P&L Product cost | Filters button | already drawer |
| Ads | Filters button | already drawer |
| Inventory Health / Sales & allocation / Inward / OOS loss | Filters button | already drawer |
| Logistics Performance | Filters button | already drawer (other agent) |
| Logistics Cost | Filters button | already drawer (other agent) |
| Courier allocation | Filters button | already drawer |
| CN received | export only | no filters |
| Customer Intelligence | date range, Overview/Acquisition/... tab strip, Daily/Weekly/Monthly toggle | no filter controls exist; tabs and a date range only. Nothing to convert |
| Customer Support | date range, tab strip, Daily/Weekly/Monthly toggle | no filter controls exist |
| Agent Activity | channel tabs (Voice/Chat/ORM/Email) and a name search box | no filters; a search box and tabs only |
| Feedback inbox (admin) | four inline dropdowns (status, type, page, user) | **converted** (new layout, >= 1024 px): Filters button with count badge, right drawer, Clear all / Apply, Esc / outside click closes, applied chips next to the button. Phone and tablet keep the inline dropdowns unchanged. `src/feedback/FeedbackInbox.jsx` |
| Documents landing, Purchase ledger, Packaging BOM, Logistics CN | none | no filters |
| COGS ledger | "Filter SKUs" text box + one month dropdown in the editor toolbar | **not converted**: one search box and one month selector inside a data-entry grid; a drawer would add clicks. Waiting for OK if you still want it |
| Logistics bill ledger | "Filter invoices" text box + month picker | **not converted**, same reason, waiting for OK |
| NavAI | question search box | not a filter |
| Profile | none | n/a |

## Item 8. vs-previous audit

Method: scanned every table with a change column ("vs prev", "Share change", "Growth", "Change") on Overview, Sales (Overall + all 12 channels, Amazon Seller Central and Vendor Central views), P&L, Ads (Overall, Amazon SC/VC, D2C, Blinkit), Inventory (4 pages), Logistics Performance and Cost, Courier allocation, Customer (3 pages) at 1366 with the cached API: a change column whose rows are all dashes. Tiles: scanned the same pages for tiles whose only secondary text is a dash (none). Before the fix the Amazon Vendor Central Accounts column was all dashes; the scan now finds no column of dashes anywhere.

| # | Where | What was wrong | Reason | Status |
|---|---|---|---|---|
| 1 | Sales > Amazon > Vendor Central > Accounts | "vs prev" all "—" | (b) no per-account previous period in the payload | Query drafted and dry-run: `amzVCAccountsPrev` (previous period, Vendor Central by account), **33.25 MB** scanned, additive. Built in `api/bq.js` + `api/_bqPhases.js` (fast phase only) + `channelView.js`. Until the cached sales file is rebuilt the column is hidden with the info text; fills after the cache rebuild (c). Live `/api/bq` has it now. |
| 2 | Sales > Amazon > Seller Central rows "SC . MFN" | "—" | (a) in payload: SC previous total minus its FBA part | wired in `channelView.js` (FBA already had it) |
| 3 | Every Entity table (Accounts, Sub-channels, Stores, Categories) | column of dashes when no row has a previous figure | design | column hidden; info icon beside the title: "Previous period not available for <accounts / stores / ...> yet" (`EntityTable.jsx`) |
| 4 | Every Entity table, Total row | always "—" | (a) | Total now shows the table's change when every row has a previous figure, else "—" |
| 5 | Accounts table Total row, Return % | empty cell | (a) | revenue-weighted total (sum of return% x revenue / revenue); if only some rows have a return figure (Overall view: Seller Central rows have none) it is weighted over those rows and says "rows with data" |
| 6 | Sales > EBO > Stores | `prev` hard-coded null for every store | (b) needs a per-store previous-period query | drafted: same as `eboStoreMonthly` for the previous range, gross by store. Dry-run **119.54 MB** (> 100 MB), so **not built, waiting for OK**. Column is hidden with the info text meanwhile |
| 7 | Sales > D2C sub-channels, Offline sub-channels | "—" only where the previous period has no row | (a)/(c) | already wired (`prevAll.subRev`, `prevBySub`); the generic hide rule now covers a table where none exist |
| 8 | Tables on Overview, Sales Where/What sold, Ads, P&L, Logistics, Customer, Inventory | none found with a whole column of dashes | - | no change |

Waiting for OK list for this part:

1. EBO per-store previous period (119.54 MB dry-run, over the 100 MB limit): SQL is in the table row above (same as `eboStoreMonthly`, previous range, gross only).
2. ~~Ad-free copy of the sales cut~~ done (Item 1 gap 1), see above.
3. Drawer for the COGS ledger and Logistics bill ledger search/month controls (Item 7), only if wanted.
4. Deny rule if Sales / Logistics should be switchable off per person (Item 1).
Note on the instruction "incl. Amazon SC/VC per-account previous period": the Vendor Central query dry-runs at 33 MB and is additive, so I built it under the "<= 100 MB" rule; it is one self-contained query + one line in each of three files and easy to remove if you wanted it held back. Seller Central needed no new query.

## NavAI sync list

- `frido-data-connector/knowledge/ENDPOINT_MAP.md`: `/api/bq` now omits `ads`, `pnlAdSpendMap`, `pnlRawAdSpend` for callers without ads/P&L/overview:ads rights (not for NavAI-secret calls); `amzVC.accounts[].prevOrderedRev` added (fast phase).
- `frido-data-connector/lib` permission map: the five `overview:*` keys (see Item 1).
- `PULSE_PLAYBOOK.md` / `PULSE_METRICS.md`: nothing changes in metric definitions.
- `docs/pulse_test_set.csv`: optional question "Overview ad spend for someone without overview:ads".
- Reminder: NavAI needs a canary redeploy only if the connector files are changed.
