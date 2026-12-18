# Laptop polish: capture + measure tooling

Run the SAME commands for the before and the after set.

```
node .laptop/capture.mjs before            # or: after
  [--pages id,id] [--vps 1366x768,...] [--only laptop|small] [--workers 4] [--port 5240] [--mock-port 3001]
node .laptop/measure.mjs before 1366x768   # summary table from the JSON files
```
Output: `C:\wt-revamp-baseline\laptop\<before|after>\`, log in `_capture.log`.

## Needs running (all local, read-only)
- App on `--port` (default 5240): `vite --config .vite-revamp.config.js` of this worktree with `VITE_FEEDBACK_LOCAL=1` (test login `?as=admin`).
- API: `node .tmp_live/server_all.mjs` on :3020 (cached BigQuery answers, `.tmp_live/out_all`; read-only shim).
- Product cost mock: `node .tmp_pc/mock_server.mjs` on :3001 (SYNTHETIC ledgers, in-memory). The real `/api/product-cost` needs Supabase credentials, so capture.mjs answers it from the mock. P&L Product cost numbers are therefore illustrative; compare before vs after only.
- Inventory pages: `/api/cogs-monthly` is also credential-bound; capture.mjs answers it with synthetic per-SKU costs (deterministic hash) for `inventory/*` routes only (P&L keeps its normal answer). Inventory cost numbers are illustrative.
- Test admin, `localStorage nav.newLayout.00000000-0000-4000-8000-0000000000a1 = 1`, sidebar expanded (240 px), fake clock 12 Dec 2026 10:00 IST (frozen at 10:01 before measuring), animations off.

## Files per page
- Laptop sizes (1280x720, 1366x768, 1440x900, 1920x1080): `<page>__<w>x<h>.png` (full page: the viewport is grown to the page body height, max 16000 px; very long pages such as the Inventory detail table are cut at 16000), `.json` (measurements), `.txt` (sorted numeric tokens, then the full visible text, for the before/after numbers check).
- Phone 390x844, 360x780 and tablet 768x1024: `<page>__phone_390x844.png`, `__phone_360x780`, `__tablet_768x1024`, each once with the new-layout flag off and once with it on (`..._flag.png`). Full page, png only. Tabs that do not exist in the phone layout are skipped (logged), so only distinct screens are saved.

## Definitions (measure.mjs)
- Page body = the largest-area vertical scroller wider than 600 px (`.page-scroll`, `.xc-body`, `.xgc-body`, `.ca-scroll`...). Coordinates are viewport pixels at scrollTop 0.
- Sidebar right = `nav.dsb` right edge.
- Card = element inside the page body, at least 240 x 40 px, visible, that either has a shared card class (class contains `card` / ends in `card`: `card`, `iv-card`, `tcard`, `-card`...) OR looks like one (border radius >= 6 px, border or shadow, non-transparent background). Only the outermost card of each nest counts. Cards are sorted top-to-bottom, left-to-right. Side-note boxes with a card look (e.g. P&L `note`) count too.
- `leftGutter` = leftmost card left - sidebar right. `rightGutter` = page-body content right edge (scrollbar excluded) - rightmost card right. `rightGutterViewport` = viewport width - rightmost card right.
- `verticalGaps` = for each card, distance to the next card that sits below it and overlaps it horizontally by more than half. `horizontalGaps` = gap between side-by-side cards in a row (< 80 px).
- `headlineCard` = first card (top-down) at least 55 percent as wide as the page body; `height` is what the plan limits to 560 px.
- `bottomEmpty` (per card) = card inner bottom (bottom - padding - border) - bottom of the lowest painted content inside it (descends into wrappers; text measured with a Range). `maxBottomEmpty` is the largest. Note: a wrapper card containing many nested rows (long tables) can report 0 simply because its last child fills it.
- `overflowElements` = every element with scrollWidth > clientWidth + 1 (selector = up to 4 ancestors with first 3 classes). Flags: `scrollsOnPurpose` (overflow-x auto/scroll), `ellipsis` (text-overflow ellipsis on it or its parent). `measure.mjs` summary counts only the ones that are neither (those are clipped or spilling content).
- Frame facts: `header.height`, `header.titleFontPx`, `strips` (every `[role=tablist]` right of the sidebar with left/right/top/bottom), `firstCardTopFromStrip`.
- `flags`: apiError (page shows an API error text), loading (still shows Loading), textLength.

## Hover test (preview round A1)
```
node .laptop/hover_test.mjs [--extra] [--pages id,id] [--workers 3]      # 1366x768, every chart of every page
```
Finds each chart (svg >= 160x50, recharts wrappers, elements with React mouse handlers), measures the height of every outermost card and the page body before hover, moves the mouse over a 5x2 grid plus the centres of the chart's own interactive children, measures again during hover and after leaving, and records equality (+-0.5 px) and whether a floating (absolute/fixed) element with text appeared and stayed inside the viewport. Output: `C:\wt-revamp-baseline\laptop\hover_test.json` (`hover_test_extra.json` with --extra). `nativeTitle` = number of SVG `<title>` children (a browser tooltip, never in the flow).
`.laptop/_headcmp.py <set-folder>` prints headline card heights (old `after` vs a set) at 1366.
