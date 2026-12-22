# Unattended run summary (13 Dec 2026)

Branch `revamp/desktop`, worktree `C:\wt-revamp`. Local commits only.

## Commits in order (after S2 polish `48901ff8`)
1. `4c23b103` S3: channel tabs on the Overall template
2. `4aa77dd2` S3: hide the Type column on narrow tables
3. `6c486909` S3: note what is not built on the channel tabs
4. `43c84269` S3 polish: matrix and return-reasons restyle, D2C strip, Amazon total, EBO stores/export, estimate badge and footnotes
5. `afe6703c` S3 polish: Gross/Net on entity tables, two-column Returns card, matrix total row fix
6. docs: S3 polish report
7. `01c316ea` S4: D2C Return analysis page for the new desktop layout
8. docs: S4 Return analysis report
9. `be668d0f` S5: align Overview with the Sales standards
10. docs: S5 report + this summary

(Phase A items 1–3 and 7 were committed together because the App.jsx edits were intertwined; each commit is still revertable.)

## Phases
| Phase | Result | Gate |
|---|---|---|
| A — S3 polish | 10 of 11 items done, item 6 parked | **Passed** (parity, 343/360 click steps — the 17 are International's single card —, 48/48 screenshots, 36/36 mobile, 0 page errors) — `SALES_S3_POLISH_REPORT.md` |
| B — S4 Return analysis | Built | **Passed** (numbers identical to the existing page in every block, 46/46 click steps, 8/8 screenshots, 36/36 mobile) — `SALES_S4_REPORT.md` |
| C — S5 Overview alignment | Done | **Passed** (before/after text identical except 6 heading/legend strings, 21/21 click steps, 8/8 screenshots, 36/36 mobile) — `OVERVIEW_S5_REPORT.md` |

## Parked items
- **Phase A item 6, EBO location from the store master**: the payload's `storeRows` has no state / city; it would need new data from the store master (stop condition b). Not built.
- **EBO store count (21) vs the real store master**: cannot be checked from this machine (Supabase not reachable); the 21 comes from the cached payload.
- S4: no order count in the headline (`kpis` has no such field; no new field allowed) — shows "₹ returned of ₹ gross" only.
- S3 mockup items not built: Sub-channel sparklines / row-click, heat-shaded reasons cells (see S3 report).

## Decisions I made
See the "Decisions I made" section of each phase report. Main ones: "SC only" label on Amazon orders/AOV; grey "incl. N estimated days" badge; Return analysis opens as Overall (existing URL behaviour) with a header toggle for MyFrido / Mobility; amber/red limits as in the spec (differs from the old page's single red line); plain headings on all five Overview sections; boxed tiles outside the Sales trend left alone.

## Questions for you
1. Return analysis: should it open on the D2C sub-tab you came from (MyFrido / Mobility) instead of always Overall? Today's page always opens as Overall.
2. EBO location (item 6): do you want the store master's state/city added to the payload (needs a query change), or leave EBO without location?
3. Overview: want the boxed tiles in Marketing / Customers / Logistics / Inventory moved to the separators style too?
4. A test-only observation: the Return analysis pre-built file (`return-analysis-data.json`) holds only the default range; other sub-channels run the live route (4–6 s each in my test).

## Confirmations
- Nothing on `main`: no merge, rebase, push, force-push or PR. No branch pushed.
- No writes to BigQuery or Supabase. Read-only live calls used only the app's existing queries (`/api/bq`, `/api/cat-daily`, `/api/return-analysis`) through a local shim using `gcloud auth print-access-token`; `sa_key.json`, `.env` and other credential files were never opened.
- Main folder and other worktrees untouched.
- No NavAI connector change or redeploy. **NavAI needs a canary redeploy** to pick up the S3 sheet entries (PULSE_METRICS 14f–14m, ENDPOINT_MAP 3a, test rows 127–132) — not done, per the rules. S4 and S5 need no NavAI change.
- Servers I started (dev server on 5199, read-only data server on 3000): stopped (see last line of the run).
- Untracked scratch files (`.revamp-*`, `.tmp_*`, `.tmp_live/`, `.vite-revamp.config.js`) stay out of commits; delete before the release PR.

---

# Night of 13–14 Dec 2026 — fix round, Phase D (Sales sweep), E and F (audits)

All on `revamp/desktop`, local commits only. Nothing pushed, nothing on main, no writes to BigQuery/Supabase.

## Fix round (FIX_ROUND_1_REPORT.md)
Answers 1–4 and fixes 1–6 done, each its own commit: `df00690a` (Return analysis keeps the D2C sub-tab), `54b813eb` (Marketing/Customers/Logistics/Inventory tiles in separators style), `323fd3c9` (BACKLOG: EBO location, Return-analysis prebuilt file), `1de6ffc1` + `4ddcc257` + `4eaa9f95` (Return % naming: "Expected return %" vs "Return % booked so far", plus "Expected: X%" line; no calculation changed; both formulas and the 1–11 Dec worked example are in the fix report — 20.8% expected vs 11.9% booked, the gap is the 15-day estimate, so neither is wrong), `073fd57b` (maturing deltas grey), `8be88655` (Return analysis layout), `9c02aa43` ("SC only" line), `d0432245` (estimated-days badges), `93ae33b4` (Overview Channels table shows all channels). Parity before/after: every number identical apart from labels; 4 formerly folded channels now shown as rows.

## Phase D — Sales regression sweep (SALES_REGRESSION_REPORT.md)
- **Done**: ranges a (1–11 Dec) and b (6–12 Dec) fully; range c (1–30 Nov) for Overall, D2C, EBO, Amazon, Flipkart, Myntra, Offline and Return analysis; widths at 1024/1366/1920 rail+expanded (30 views, no overflow); other pages with new layout; mobile 36/36.
- **Not done — your attention**: the live BigQuery login (gcloud) on this machine expired part-way through. So range c's Blinkit/CRED/Firstcry/Instamart/Zepto, ranges d and e, and the category filters were not tested. The filter sweep (D2) was run but the filters did not take effect in my harness (identical numbers to unfiltered in both layouts), so it proves nothing and I did not count it. To finish: re-authenticate gcloud, then I re-run.
- **Passed**: gross, net, orders, return % identical to the old layout wherever compared; Return analysis headline values identical on a/b/c; pace box shows on range a and is hidden on b and c; no page overflow; 0 console errors.
- **One bug fixed** (`1621e4af`): "Expected return %" KPI label clipped at 1024 px with sidebar expanded; now wraps.
- **Open (not changed)**: (1) net-revenue ▲/▼ uses a different comparison base in the new tabs (e.g. Overall −23.2% old vs −5.2% new on 1–11 Dec) — needs your decision; (2) Myntra 67.32 L (prebuilt) vs 65.38 L (live) depending on data source; (3) by S3 design the Amazon/Flipkart tabs now show the Overview row (Amazon orders 17,503 → 28,292; Flipkart orders 1,775 → 3,893 incl. 12 estimated days).
- Logistics shows "Maximum update depth exceeded" in the local preview with the new layout on or off (not the new shell; likely no logistics API locally).

## Phase E / F — desktop audits (read-only, no code changes)
Reports: `PNL_DESKTOP_AUDIT.md`, `ADS_DESKTOP_AUDIT.md`, `LOGISTICS_DESKTOP_AUDIT.md`, `INVENTORY_DESKTOP_AUDIT.md`, `CUSTOMER_DESKTOP_AUDIT.md` (screenshots in `C:\wt-revamp-baseline\desktop\`). Parts needing Supabase/Postgres could not load with real data (P&L COGS/Product Cost, Ads CRED spend, Logistics Courier Allocation and CN Received, Inventory cost detail / Inward data quality). Main findings to decide on:
- **P&L**: Financial View columns BE ROAS/Flags missing on first load (`components.jsx` useReorderableColumns); no estimated-COGS indicator; COD cancellation returns definition; Offline tools hide the sub-toggle; Offline Units negative on CN days.
- **Ads**: Category/Sub-category slicers missing; Ads Overall page title reads "Overview"; CRED spend needs Postgres.
- **Logistics**: Forward-only default not visible; hover fly-out sub-pages; hidden blocks; FTL/PTL chart axis bug.
- **Inventory**: Sales & Allocation lacks the Filters control/compare; sub-view switcher is inside a popover; Inward clipping.
- **Customer**: Top Category Pairs clipped; "14" dropdown value; the same three numbers (33.1 / 26.6 / 37.9) repeat; Support ticket definition vs WBR.

## Questions for you
1. Which net-revenue ▲/▼ is right for channel tabs — old per-channel previous-period net or the Overview method? (Phase D, open 1.)
2. Re-authenticate gcloud so I can finish ranges d/e, the five c tabs and the filter tests?
3. Which audit findings should become fix rounds (my suggestion: P&L first-load columns, Ads slicers, Logistics axis bug, Inventory Sales & Allocation filters)?

## Reminders
- **NavAI needs a canary redeploy** for the S3 sheet entries and the F1 renaming (PULSE_METRICS/PLAYBOOK, ENDPOINT_MAP in `docs/` and `frido-data-connector/knowledge/`). Not done.
- Untracked scratch files (`.revamp-*`, `.tmp_*`, `.tmp_sw/`, `.tmp_live/`) must be deleted before a release PR. I could not delete `.tmp_sw/*` (wildcard delete blocked).
- Preview servers (5199 and 3000) and sweep jobs: stopped at the end of this run. Ask and I start them again.

## Morning-prompt results and speed-pass status (14 Dec 2026)

- Net ▲/▼ now uses the Overview's previous-period net; old Sales base was previous gross ex-GST (documented in SALES_REGRESSION_REPORT.md and BACKLOG).
- Order counts explained (Flipkart estimated days; Amazon 28,292 includes Vendor Central dummy line ids: STOP case, unchanged). Amazon AOV (SC) fixed to ₹1,263 (0e6928d7).
- December pace deltas are grey with the same ⓘ on tabs with estimated days (f7228661).
- Phase D finished (ranges a–e on all tabs, filters through the Filters panel). Open items are listed in SALES_REGRESSION_REPORT.md.
- Speed pass STEP 1 (measure only) done: docs/responsive/SPEED_BASELINE.md. STEP 2 (fixes) not started, waiting for review.
