# Logistics polish, Part B (22 Dec 2026, `fix/logistics-polish`)

## Summary
- **B5 window label.** Courier allocation no longer has a "Last 12 months" button that looks like a date picker.
  - Desktop (`CourierAllocDesktop.jsx`, `caCss.js`): a plain text label "12 months to Nov 2026 · updated 16 Dec" (no border, no calendar icon, no caret) with a small round (i) that opens the same Window explanation as before (same content, Esc / outside click close it).
  - Phone (`CourierAllocMobile.jsx`): the same text sits in the header context line; the window pill is gone. The explanation is the existing sheet, opened from the header menu item "Data window".
  - Text comes from `windowChipText(meta)` in `allocData.js`: window end month from `meta.window.end`, built day from `meta.generated_at`. Nothing else changed.
- **B6 nightly step wired**: see `docs/alloc/NIGHTLY_STEP_WIRED.md` (when each part runs, what is committed, sizes, the four small differences from the snippet).
- **B7** `docs/responsive/RELEASE_CHECKLIST.md` "After release": preset windows (3/6/12 months) line and the first-nightly-run verification line.
- Number format: nothing numeric was added; existing Cr/L/K and whole-rupee formats untouched.

## Dry-run sizes (BigQuery dry run only, 22 Dec)
| Query | Bytes |
|---|---|
| Courier allocation base extract, rolling 13 months (`>= 2025-11`) | 1,391,497,408 = 1.39 GB (under the 2 GB limit; the step caps billing at 20 GB) |

## Visual QA
Before = throwaway worktree of 9b2b5b9a (port 5541, removed). After = this branch (port 5540). Cached API 3020, clock 12 Dec 2026 10:00 IST, admin login. Shots: `docs/responsive/logistics_polish_shotsB/` (compact JPEG, 2.4 MB; `before_*` / `after_*`; names `d1366`, `d1280` (1280x720 at DPR 1.5), `m390`, `m360`, `m768`, `_0` Overview, `_1` Rules, `_2` Pincodes, `_3` Standards, `_loading`, `_pop`, `_menu`).
| Screen | Result |
|---|---|
| Desktop 1366, 4 tabs | Looked at Overview, popover, other tabs by pixel diff: only the label area in the tab bar changed; body pixel-identical (diff outside the header strip: none above threshold) |
| Desktop 1280x720 DPR 1.5, 4 tabs | Same: only the tab-bar label changed; label + (i) fit beside Forward/Reverse and Filters |
| Desktop popover | First pass showed the explanation on one line (nowrap inherited from the label); fixed with `white-space:normal`, rechecked: wraps inside the 330 px card |
| Phone 390 / 360 / 768, 4 tabs, loaded | Header context line shows the new text on one line; pill gone; rest pixel-identical (diff only in header rows) |
| Phone loading state | Unchanged text "B2C · ClickPost · 12 months" until data arrives (window not yet known); skeleton unchanged |
| Phone header menu | "Data window" item still opens the explanation sheet |
No horizontal scroll at any width.

Checks: `npx vitest run` 107 files, 985 passed, 9 skipped (one earlier run had `allocHistory.test.js` time-based timing failures while two dev servers and other agents were running; it passes alone and on a clean rerun); `npm run build` ok; eslint on changed files clean; workflow YAML parsed with PyYAML (44 steps).

## NavAI
Courier allocation is not NavAI-served: `ENDPOINT_MAP.md` has no entry for it (only `repo-scope.json` lists the old `api/courier-allocation.js`, which was not touched), and `public/alloc/*.json` is a static page file. No NavAI update and no canary redeploy needed for this round.

## Waiting for OK
- Nothing reverted. Items to confirm: the four differences from the nightly snippet (gate on UTC hour because the workflow has no `schedule:`, `gcloud auth activate-service-account` before `bq`, `continue-on-error` on the alloc steps, month-filter check). The first real nightly run is the real test; nothing was triggered.
- The phone account sub-page header still reads "Account · Forward · 12 months" (not the label), as the window label belongs to the main header.
