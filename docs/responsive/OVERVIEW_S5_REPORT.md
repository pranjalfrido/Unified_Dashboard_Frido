# Overview S5 — alignment pass (Phase C, 13 Dec 2026)

Branch `revamp/desktop`, local commit `be668d0f`. New layout only, 1024 px and wider. Look only: no number, definition, filter or date logic changed.

## What changed (DESKTOP_DESIGN_SYSTEM.md §10)
- **Header** is now the Sales header (`DesktopHeaderV2`): title + "● Live · updated …", split date control, icon Refresh, Alerts. The "Updated" pill, the "N live" pill and the text Refresh button are gone.
- **Date wording**: header "1 – 11 Dec 2026" / "vs 20 – 30 Nov"; the trend legend now reads "Previous period (20 – 30 Nov)" (was "20 Nov – 30 Nov"). Other date text on the page already used the human format.
- **Sales trend KPI row**: boxed tiles → separators-only row like Sales (pressed = green label + short underline). At content width < 740 px the 7 tiles wrap to 4 + 3 so no value is cut.
- **Section headings**: "WHERE REVENUE CAME FROM" (uppercase + rule) → plain heading "Where did the revenue come from?". The four other labels use the same component, so they follow: "What sold, and where?", "Marketing & customers", "Logistics & ops", "State of the business".
- **Cards / toggles / scrollbars (§1d)**: card border `#e3e9e5`, radius 18, the soft Sales shadow on Sales trend, right-column and Channels cards; Gross/Net, Daily/Weekly/Monthly toggles same size and colours as Sales; thin 4 px scrollbars.
- **Products pills** use the approved 19.5 / 22 (were 8 / 15); test updated.
- **Sidebar** background: full height in every screenshot (it is a full-height column of the page shell); nothing needed.

## Gate C
1. **Numbers parity before / after** (page text dump, 1 – 11 Dec 2026 vs 20 – 30 Nov, at 1440 expanded and 1280 rail): **identical** — the only differences are the six heading/legend strings above. Every KPI, channel row, product, state, marketing, customer, logistics and inventory number is the same. The Products return % *values* are unchanged; only the pill colour thresholds moved (approved).
2. **Click-through** (`.revamp-ovclick.mjs`): 21 / 21 pass — header content, no old pills, date wording, Refresh, Alerts, date control, all six trend tiles, Daily/Weekly/Monthly, Gross/Net, Needs-attention link, headings, legend, Open Sales. 0 page errors. (The earlier full Sales Overall click-through, 53+ steps, also passes.)
3. **Screenshots** 1024 / 1280 / 1440 / 1920, rail and expanded → `C:\wt-revamp-baseline\desktop\overview_*_C.png`: 8/8 `scrollWidth == window`, no clipped tile text, 0 page errors.
4. **Mockup**: the Overview mockup had no changes for this pass; matched against §10 and the Sales header instead.
5. **§8 checklist**: ticked for the items touched.
6. **Mobile**: 36/36 identical (the one differing capture, customer 375×812, is the same one-off noise seen before: two fresh captures of the new code equal the control byte for byte).
7. vitest 457 pass + 1 known failure (`pnlAccess` 55 vs 60); build OK; ESLint clean on `src/overview/desktop` and `src/sales/desktop`.
8. 0 page errors.
9. **NavAI**: nothing to update — no metric, endpoint or logic changed (colour thresholds for the Products pills are display only and are not in the NavAI sheets).

## Decisions I made
- Applied the plain-heading style to all five section labels (one shared component), question form for the two that read naturally as questions.
- Left the boxed tiles in the Marketing, Customers, Logistics and Inventory cards as they are: §10 names only the Sales trend row.
- Dropped the admin "N live" pill from the Overview header as the spec says; it is still on the phone header.
- Narrow Sales-trend breakpoint moved 760 → 740 px and value font 19 → 18 px so the row never lands on a rounding boundary.
