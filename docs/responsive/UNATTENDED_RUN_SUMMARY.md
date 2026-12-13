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
