# Product Cost Analysis — desktop revamp report

Branch `revamp/desktop` (worktree `C:\wt-revamp`), local commits only. Commits: `3877cfc9` (layout), `537d46a2` (fixes). Main is still `d10c324c`; nothing pushed, no PR.
Shown only behind the admin "Use new layout" switch. Phone view (`pcPhone*.jsx`) has no diff against the branch start.

## IMPORTANT — what was and was not tested on real data
`/api/product-cost` reads Supabase ledgers and BigQuery. Under the rules (no credentials, no live writes, no live BigQuery) it cannot run locally with real data. Everything below was built and checked against a **synthetic mock** of the same API (`api/product-cost.js` itself running on fake tables: ~75 SKUs, 8 sub-categories, Apr–Nov 2026, domestic + import + packaging + BOM, review store). The parity below is therefore "old layout vs new layout on the same payload". **Real-data parity (Apr–Nov, Aug–Oct against today's page on prod) is still to be done by Suraj, or by me once a cached real response is available** — see Questions.

## What was built
- **Frame (B1):** new header (title, "Preview" popover, calculated-at, single month control with costed-month box, refresh, bell), pill strip (Overall / Domestic / Import / In-house "soon") with SKU-or-category search, Filters popover (3 multi-selects, Clear all), Export menu (SKU table / All months / Data health lists).
- **Headline card:** big COGS % of price (Landed ÷ goods on Import) with arrow delta and context line, right box "purchases booked" with split bar, 5 KPI tiles (clickable ones switch the chart), trend chart (partial month hollow).
- Review bar, Where the money goes (spend by source / cost build-up) + Needs attention, then today's components restyled: SKU cost explorer, Cost movement, Vendor savings, Data health, status line. SKU drawer, loading / error (Try again) / no-data states.
- **B2:** Domestic, Import (shipments table, duty by sub-category, import vendors, linking & reconciliation card), In-house placeholder.
- **B3 roles:** admin, reviewer, plain viewer (screenshot `pc_role_viewer_1440.png`: review bar and Data health disappear, no gap; "Not in COGS" tile shows "—, Admins only").
- SKU table: in the new layout the lowest-priority default columns step aside until the table fits, so there is **no sideways scroll from 1024** (checked rail+expanded, 1024/1280/1440, Overall/Domestic/Import). User-chosen columns are respected.
- A nested-button HTML warning (tile containing the info button) was fixed: clickable tiles are `role=button` divs with keyboard support.

## Parity table (old layout vs new layout, same mock payload)
Compared per tab: every KPI tile value, Needs-attention items (text + count), SKU table header + total row, 12 SKU rows (COGS, ASP, %, units, sales, gross profit, gap).

| Range | Tab | Tiles | Needs attention | SKU table total | 12 SKU rows |
|---|---|---|---|---|---|
| Apr–Nov (all available) | Overall | values identical (sub-captions reworded) | 4 = 4 identical | identical | identical |
| | Domestic | identical | 3 = 3 identical | identical | identical |
| | Import | identical | 1 = 1 identical | identical | identical |
| Apr–Oct (default) | Overall | identical | 5 = 5 identical | identical | identical |
| | Domestic | identical | 4 = 4 identical | identical | identical |
| | Import | identical | 2 = 2 identical | identical | identical |

The big number (COGS % of price 47.3% / 46.3%; Landed ÷ goods 1.277×) equals the old tile of the same name on every tab. Only the small caption lines under 2 tiles changed wording ("Domestic + import landed" → "was ₹4.64 Cr"; "See Data health below" → "all uploaded months"). Note: my attempt to pick an Aug–Oct range through the picker did not take in the script, so the second range tested is the default Apr–Oct, not Aug–Oct.

## Screenshots (`C:\wt-revamp-baseline\desktop\`)
- `pc_<overall|domestic|import|in-house>_<1024|1280|1440|1920>_<rail|exp>.png` — 32 files.
- `pc_compare_<tab>_vs_mockup.png` (1440; built left, mockup right) for all four tabs; `pc_role_viewer_1440.png`, `pc_role_reviewer_1440.png`.
- Differences vs mockup v5: no Packaging pill (that tab is not on this branch); mockup shows expanded sidebar with nav list, ours the rail; no notification count badge; no "All 7" link on Needs attention; mockup Data health has 6 cards in 4 columns (ours shows the 3 cards the page has today); the mockup status line is pills, ours is one text line; mockup SKU table shows expanded rows with Cost split bars (ours default-collapsed, split column only at ≥1680 px); chart a little taller in ours; mock data (75 SKUs) vs mockup (1,968).
- Page width: document scrollWidth equals window width in all 32 combinations.

## Controls clicked (mock data; pass / fail)
Pass: pills; KPI tiles (chart switch, keyboard Enter); info popovers; Filters open / select / Clear all; search; Export menu (every item downloads: Overall 3, Domestic 3, Import 4); month control (open, ranges); refresh; Where-the-money toggle; Needs-attention items; Start review (opens drawer, nothing signed or approved); SKU group expand / collapse / Expand all / Sub-category↔SKU / quick chips / Columns / Source filter; SKU row drawer; Cost movement and Vendor savings toggles; the three Data health cards; import sections (Shipments, Import vendors, Linking & reconciliation). Not browser-tested: the single-source user (needs a temporary change to the dev test login; code filters the pills by the person's sources, `usePcSources`) — to check on prod.
Console: no page errors; `/api/bq` 404 appears in the mock only (other pages' data endpoint, not served by the mock).

## Checks
vitest 489 pass + 1 fail (`pnlAccess`, same failure as before this work). eslint: all new / edited PC files clean (`App.jsx` unchanged baseline). `vite build` OK. Mobile guard: 24 identical, 12 differ = the already-accepted Overview/Sales ones; nothing on P&L.

## Speed (dev server + mock API, 4 runs each, ms to first number / to SKU table)
Old layout ≈ 1.8 s / 1.8 s (first run 2.6 s cold); new layout ≈ 1.7–1.8 s / 1.7–1.8 s. Same API calls (1–2, 86–120 KB). Not slower. Production-build measurement needs the real API.

## Questions for Suraj
1. Real-data parity: need a cached real `/api/product-cost` response (or a prod check of Apr–Nov and Aug–Oct) to finish the parity table.
2. The branch does not have the PC **Packaging** tab (on main since `c43b6754`), so the mockup's Packaging pill is left out. It needs adding after main is merged in.
3. One month control (header) replaced the separate SKU-table month dropdown in the new layout; the costed month is the last month of the range.
4. Data health "export" reuses the existing `gaps` action (no new query).
5. The shared header component `DesktopHeaderV2` got optional props (crumb, badge, status, right); other pages are unchanged.
6. Single-source user and reviewer-only layouts to be eyeballed on prod.

## NavAI
No metric was renamed or recalculated; no change to `api/*`. Nothing for NavAI to update, no redeploy needed.
