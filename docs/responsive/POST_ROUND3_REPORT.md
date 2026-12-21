# Post round 3 report (19 Dec 2026)

Branch `revamp/desktop`, local commits only (nothing pushed, nothing on main). No live BigQuery: every check used the cached server on :3020 and the fake clock (12 Dec 2026 10:00 IST).

## Summary
1. Logo: gold Frido Navigator logo everywhere (sidebar, loader, favicon, app icons). See [LOGO_REPORT.md](LOGO_REPORT.md).
2. B1 applied: International is its own channel; D2C = Shopify India only; Overall is bit-identical. Table below.
3. Cancellation timing: the Return analysis page reads `Cancelled_At` when the fact table has it and falls back to "not available yet" otherwise. The column exists in the table; how many rows are filled is unknown until after deploy (check queries 2 and 4 in `DBT_CANCELLED_AT.md`).
4. E2 Net revenue / Net ROAS: approved, stopped at the dry run (+19 MB per run, +22.7 % on `salesDailyByCategory`). Not built. Waits for Suraj's go.
5. Offline credit notes: investigation done (`OFFLINE_CN_REPORT.md`), nothing applied, waits for Suraj's OK.
6. Cleanup: all untracked scratch deleted, git status shows only the intended changes (details below).
7. NavAI knowledge files updated (docs only, no `lib/` code changed, no redeploy; canary redeploy still needed after release).
8. Checks: 680 tests pass, build ok, ESLint no file worse than at 4e863e02, numbers check only shows B1 text/footnote changes, phone/tablet pixel diff clean once per-run noise is separated.
9. "After release" items (B3, C2, C3, G2) and status notes are in `RELEASE_CHECKLIST.md`.
10. Preview needs the lead's push of this branch (not done here).

## B1 before / after (copied from `B1_APPLIED_REPORT.md`)
| Figure | Dec 1-15 before | after | Nov before | after |
|---|---|---|---|---|
| D2C gross | 155,598,939 | 155,592,203 | 323,266,353 | 323,263,087 |
| D2C ex-GST | 138,737,704 | 138,731,975 | 286,548,696 | 286,545,929 |
| D2C net | 110,430,950 | 110,425,221 | 226,163,101 | 226,160,334 |
| D2C orders / units | 89,527 / 124,797 | same | 181,290 / 248,797 | same |
| International gross / ex-GST / net | 0 (not a row) | 6,736 / 5,729 / 5,729 | 218 (Amazon part) | 3,484 / 2,952 / 2,952 |
| International orders / units | none | 164 / 180 | 3 / 2 | 72 / 76 |
| D2C ROAS (Meta+Google) | 3.93937 | 3.93921 | 3.90639 | 3.90635 |
| Overall ROAS (Overview tile formula, incl. CRED) | 5.27250 | 5.27237 | 5.30788 | 5.30785 |
| Overall: sum of chMap gross / ex-GST / net | 297,978,160.48 / 266,122,121.42 / 219,400,943.90 | identical | 609,328,806.29 / 540,087,489.23 / 436,369,056.10 | identical |
| `totalRev`, `netRevenueCalc`, `nOrders` | 297,407,703 / 219,400,944 / 149,409 | identical | 609,328,807 / 436,369,056 / 308,887 | identical |
| Previous period D2C gross (`prevChMap`) | 176,134,723 | 176,131,783 | 328,672,738 | 328,668,177 |

Regenerate `public/pnl-data*.json` and `public/sales-data*.json` after the merge (RELEASE_CHECKLIST section 2 step 4); until then the app moves International out of D2C when it loads an old file.

## Logo
Summary and crops: [LOGO_REPORT.md](LOGO_REPORT.md). The real login page is pixel-identical before and after (the new logo is not on it); the sidebar text "Navigator / Frido - Business OS" is now part of the logo artwork, so it no longer appears in the page text.

## Cancellation timing status
`Cancelled_At` (DATE) already exists in `production.fact_all_platform_sales_report` (metadata check only). `api/return-analysis.js` (cache v13) returns `cancelTimingAvailable` and the DATE_DIFF buckets; the page shows them when available, else "Cancellation timing isn't available yet". Row coverage is unknown until deploy: run queries 2 and 4 of `DBT_CANCELLED_AT.md`.

## E2 status
Net revenue and Net ROAS on Ads are NOT built. Dry run: +19 MB per run, +22.7 % on the `salesDailyByCategory` query (the estimate was about 0 extra), so work stopped as instructed. Draft: `E2_NET_ROAS_SQL_DRAFT.md`. NavAI files say Net ROAS is not available.

## Cleanup result
- Deleted (untracked, created by the revamp work in `C:\wt-revamp`): 299 entries: `.audit_*` (scripts, dumps, pid and log files), `.tmp_*` scripts / dumps / dist folders / logs, `.revamp-*`, `.edit.py`, `.laptop/_*` untracked probes (`_cmp.py`, `_dbg.mjs`, `_g_q.js`, `_lintcmp.mjs`, `_numcheck_t4.py`, `_probe_t4.mjs`, `_run_fin.sh`, `_t2_*`, `_t4*`), `.laptop/scale_popovers2.mjs`, `__pycache__`, `.tmp_live_b`, `.tmp_live_c`, plus ignored `.tmp_*.log` / `.audit_*.log`. Also the temporary worktree `C:\wt-base-4e86` and the four temporary Vite servers (ports 5261-5264).
- Reverted an uncommitted edit of the tracked `.laptop/_numcheck_t2.py` (it only pointed at other capture sets).
- Kept on purpose: `.tmp_live/` and `.tmp_pc/` (the running cached API server on :3020 and the Product cost mock on :3001 read from them) and `.vite-revamp.config.js` (the dev server config used by `.laptop/README.md`). All are untracked and none is committed. Delete them when the servers are stopped.
- Nothing at the repo root that was untracked before (xlsx, csv, pptx, md, `Claude outputs/`, `Logistics_Redesign_Pack/`) belongs to this worktree; none was touched.
- Tracked scratch-like files (not deleted, 83 files under `.laptop/`: `_numcheck_*`, `_t2*`, `_y_*`, `_logo_cap.mjs`, `_icons.mjs` ...): none imports BigQuery or reads `sa_key.json` (grep checked), and they only read the cached server. One tracked root file, `_local-api-server.mjs` (from the P&L tab commit 0c853141, older than this work), loads the `api/*` handlers, so it could reach live BigQuery if a key is present. Not changed; the lead should decide whether to remove it.

## NavAI files changed (docs only; `frido-data-connector/lib/` untouched)
- `frido-data-connector/knowledge/PULSE_METRICS.md` and `docs/PULSE_METRICS.md`: item 1 and 14g (D2C without International), new items 52-57 (D2C definition and numbers, Return analysis fields and cancellation timing, Support First response, Ads columns with Net ROAS not built, S&D pill, Product cost group rows).
- `frido-data-connector/knowledge/ENDPOINT_MAP.md`: `chMap` keys (Shopify India only, International own key) and Return analysis cache v13 / `cancelTimingAvailable`.
- `frido-data-connector/knowledge/CLAUDE.md` l.458 and l.469 (D2C and International).
- `frido-data-connector/knowledge/PULSE_PLAYBOOK.md` and `docs/PULSE_PLAYBOOK.md`: D2C default wording and the cancellation timing sentence.
- `frido-data-connector/knowledge/repo-scope.json`: added `api/_cancelTiming.js`, `api/_intlSplit.js`, `src/intlSplit.js`, `src/pnl/desktop/sndPill.js`.
- `docs/pulse_test_set.csv`: row 142 reworded, new rows 143-150.
- Only LISTED, not edited: wording of D2C that lives in `frido-data-connector/lib/*.js` strings or SQL (the D2C / P&L tool may add the legacy International table to D2C: check `lib/pnlTool.js`, `lib/pnlHeadless.js`, `lib/salesCategorySql.js`). NavAI also reads `pnl-data.json` directly, so it sees the old D2C until the cache is regenerated.
- NavAI needs a manual canary redeploy after the release is merged (merging does not redeploy it).

## Checks
- `npm test`: 67 files, 680 tests pass. `npm run build`: ok.
- ESLint on the 25 files changed since 4e863e02 (js / jsx / mjs): no file above its count at 4e863e02 (`api/bq.js` 8 = 8, `api/_bq.js` 2 = 2, `LoginPage.jsx` 3 = 3, all others 0).
- Numbers check at 1366x768 (cached set; base = clean worktree of 4e863e02 on its own Vite port, dummy `VITE_API_URL=http://127.0.0.1:3020` and dummy Supabase env, both ran the same cached server and fake clock): default 60 pages plus 12 extra pages (Sales returns, Offline, International, EBO, Amazon, MyFrido, Mobility, P&L D2C / Offline / International, Ads D2C / Amazon). Only difference in numbers: P&L Overall loses the footnote marker "2" (the B1 `shopify` footnote reason is gone). Text-only changes: D2C Sub-channels sub-line no longer says "International is in the total"; sidebar logo text. The cached 12 Dec data has no International sales on D2C, so no D2C digit moves here (the B1 shifts above come from the Dec 1-15 and Nov payloads, covered by `src/intlSplit.test.js`). Return analysis new fields: the cached answer carries none of them, so the page shows no change; the timing card keeps its "not available yet" state.
- Phone (390, 360) and tablet (768), flag off and on: first run 114 screenshots, 102 identical; the 12 that differed are the known per-run noise (same header / row bands, 600-2300 px). Proof: base-vs-base re-capture shows 8 of the same files differing by exactly the same pixel counts, after-vs-after shows 7 differing, and base2-vs-after2 is 59 of 60 identical; the last one (Logistics Cost B2C phone 390) is identical when re-captured alone (base3 vs after3: identical, flag and non-flag). Extra pages (Sales D2C/Offline/International/EBO/Amazon returns, P&L D2C / Offline / International, Ads D2C / Amazon) at 390 and 768: 40 of 40 identical. No digit changed on Overview, Sales or Ads phone. Real login page (desktop 1366 and phone 390): 0 px different. Favicon / icon PNGs are the only intended differences (not screenshotted; they are files).
