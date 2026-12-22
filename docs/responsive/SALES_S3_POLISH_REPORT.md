# Sales S3 polish — report (Phase A, unattended run, 13 Dec 2026)

Branch `revamp/desktop`, worktree `C:\wt-revamp`. Local commits only. New layout, 1024 px and wider only; the phone view is untouched.

## Items

| # | Item | Result |
|---|---|---|
| 1 | Matrix restyle on every channel tab (fixed product column with ellipsis + tooltip, no truncated headers — "Exch %" — total row never clipped, horizontal scroll with sticky first column) | Done (`43c84269`, `afe6703c`) |
| 2 | D2C Return reasons table in the same style, scrolls inside the card, sticky first column, header tooltips | Done |
| 3 | Extra "Return analysis" button next to Export in the D2C tab strip | Removed (the Returns card keeps "Open return analysis →") |
| 4 | Amazon Accounts total no longer adds Vendor Central rows into Orders / AOV: Seller Central orders and AOV are shown with a muted "SC only"; the total never disagrees with the headline | Done |
| 5 | EBO Stores: "Unmapped / Other" last, styled like "Not in the page total" | Done. Store count (21) comes from the cached payload; the real store master (Supabase) is not reachable from this machine, so **the count cannot be checked locally** |
| 6 | EBO location from the store master | **Parked** — `storeRows` carries no state / city, so it would need new data from the store master (stop condition b). Nothing built |
| 7 | EBO Export menu (Day-wise & SKU, Top states & cities, Full export) | Done, uses the data on the page (same builders as D2C) |
| 8 | Flipkart / Myntra headline change badge grey with "incl. N estimated days", explained in ⓘ | Done |
| 9 | Myntra footnote "₹X estimate not split by category" | Done |
| 10 | Overall click-through and Overall mobile check re-run | Overall click-through: all steps pass, 0 failures (`.revamp-click.mjs`). Mobile guard: see below |
| 11 | Mockup walk-through (all 12 tabs, 1440) | Done, see "Mockup differences" |

Also done in this round: Gross / Net toggle on entity tables, two-column Returns card (rates + chart left, "Why customers return" right).

## Verification

1. **Numbers parity** (cache + live read-only, 1 – 11 Dec 2026 vs 20 – 30 Nov): channel tab headline = the Overview Channels-table row for the same channel, on every tab. D2C ₹12,55,63,866 gross / ₹8,85,59,442 net / 74,481 orders; EBO ₹1,27,48,999 / ₹1,06,59,377 / 2,470; Amazon ₹5,45,22,501 / ₹3,83,59,902 / 28,292; Offline ₹1,83,00,872 / ₹1,59,63,446 / 377; the other channels identical to their Overview rows. Flipkart category sum ₹21.28 L vs gross ₹46.60 L and Myntra ₹60.5 L vs ₹67.3 L are the estimate days (now said on the page). No fractional orders, no 0.0 % rows, totals add. Cache vs live differ only by newer orders.
2. **Click-through** (`.revamp-chclick.mjs`, 12 tabs): 360 steps, 343 pass. The 17 failures are all on International, which is a single "calculation pending" card with none of the controls the script looks for (not defects). Every other tab: 100 % pass, 0 page errors. The D2C run includes Return analysis open / ← D2C back.
3. **Screenshots** 12 tabs × 1024 expanded, 1280 rail, 1440 expanded, 1920 rail → `C:\wt-revamp-baseline\desktop\ch_*_A.png`: 48/48 `scrollWidth == window width`, no clipped / overlapping text, 0 page errors.
4. **Mockup match** at 1440, see below.
5. **§8 checklist**: patterns per §1d (toggles, badges, pills, tables, scrollbars) ticked; no page-specific variants added.
6. **Mobile 36/36**: first run 34 identical; the two that differed (inventory 768×1024, pnl 844×390) were re-captured twice on the new code and twice on the control commit `e343f91e` — all four byte-identical → one-off capture noise. Effectively 36/36.
7. `vitest`: 457 pass, 1 known failure (`pnlAccess` 55 vs 60). `vite build` OK. ESLint clean on `src/sales/desktop`.
8. Console: 0 page errors (the "Failed to load resource" lines are the routes my test harness aborts on purpose).
9. **NavAI**: no metric or endpoint change in this round (layout only); the S3 sheet entries (PULSE_METRICS 14f–14m, ENDPOINT_MAP 3a, test rows 127–132) stand. **NavAI needs a canary redeploy** to pick up the S3 sheet changes — not done (rule).

## Mockup differences (D2C at 1440 compared; other tabs follow the same template)

- Mockup Sub-channels table has daily sparklines and row-click to switch sub-tab. Not built: there is no per-sub-channel daily series in the payload and no new query is allowed.
- Pace box: mockup shows "Run-rate ₹1.14 Cr / day"; the build shows "vs Nov at this point" (the existing pace logic).
- Return reasons: mockup heat-shades the % cells; build keeps plain restyled cells.
- "Filtered by" strip shows only when filters are set.

## Decisions I made
- Muted "SC only" label on Amazon order / AOV totals instead of blending Vendor Central in.
- Estimate badge: grey, no arrow, text "incl. N estimated days".
- EBO export reuses the D2C export builders on the EBO rows.
- Hid the Type column on tables narrower than 760 px.

## Notes
- Commits for items 1–3, 7 are grouped (the App.jsx edits were intertwined); each is still revertable as a whole round.
