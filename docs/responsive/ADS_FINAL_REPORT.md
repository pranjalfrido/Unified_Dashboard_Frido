# Ads final round (Part 1) — 15 Dec 2026

Branch `revamp/desktop`, local commits only (nothing pushed, `main` untouched at d10c324c). Commits: `fix(ads): breakeven reads the P&L snapshot…`, `fix(sales): last month's file…`, `fix(sales): previous-period request…`, `fix(ads): live ranges read the P&L detail group…`, `fix(ads): the P&L snapshot is requested when the browser is idle…`.

## Decisions applied
1. **Daily spend chart:** ₹ stacked / Share % on every tab, as built. `ADS_INTERACTIONS.md` already said so (line 20); no change.
2. **Breakeven speed:** still loads after the page; the Overall result is now also kept in localStorage per date range + filter for 6 hours (lookup: memory → sessionStorage → localStorage). Test (two visits, same range, same browser): first visit breakeven shown after 5.3 s with 4 extra requests; repeat visit 1.9 s with **0 extra requests**. An all-empty result is never kept.
3. **Sales Overall +0.4 s:** bisected from the Sales sign-off commit (3f7d6ede) through dd89dc8e and 040f93a3: the same +0.45 s is already there at 3f7d6ede, so it was not caused by P&L or Ads work. Cause, from the request timeline: the new Sales layout's month-pace card asks for last month's file (4 MB on the wire) only after the page's own data, and the previous-period request also waited for the page's data. Fix: both now start with the page's own data and share one request each (`prefetchLastMonth`, `loadSalesPeriod`; new layout only). Production build, old vs new: cold 1283 → 1268 ms, warm 1293 → 1262 ms. **Sales is no slower than old.**
4. **Breakeven gap, option A:** Ads reads the same P&L source as the P&L page. For a pre-computed window (1–11 Dec, 1–30 Nov) that is the same `pnl-data*.json` snapshot (loaded when idle, after the page's numbers); for any other range it is the same live `pnl_detail` group. Table below.
5. **Tab strip:** already the shared Sales / P&L strip; now also Overall in bold like Sales, and D2C uses the Shopify logo (new layout only; the old Ads layout and phone view are unchanged).

## F5 table again — breakeven ROAS, Ads vs P&L (local est. cost fallback, both sides alike)

| Channel | 1–11 Dec Ads | P&L | 1–30 Nov Ads | P&L | 5–18 Nov (live range) Ads | P&L |
|---|---|---|---|---|---|---|
| D2C | 3.74 | 3.74 | 3.79 | 3.79 | 3.73 | – |
| Amazon | 5.19 | 5.19 | 5.54 | 5.54 | 5.69 | 5.69 |
| Flipkart | 13.64 | 13.64 | 4.20 | 4.20 | 3.99 | 3.99 |
| Blinkit | 8.84 | 8.84 | 9.00 | 9.00 | 9.08 | – |
| Zepto | 4.25 | 4.25 | 4.14 | 4.14 | 4.10 | – |
| Instamart | 4.37 | 4.37 | 4.36 | 4.36 | 4.36 | – |
| Myntra, CRED | no breakeven | no breakeven | — | — | — | — |

Every channel matches. Before: Flipkart 12.75 vs 13.64, D2C 3.69 vs 3.74, Amazon 5.07 vs 5.19, Zepto 4.26 vs 4.25 (1–11 Dec). The live range was checked on the channels I could read on both pages in one run (Amazon, Flipkart). Overall as a whole: P&L 4.23x / 4.32x; Ads shows per channel, not one Overall figure (unchanged).

## Checks
- **Parity (1–11 Dec, 1–30 Nov, 8 non-CRED tabs):** KPI values, ▲▼ and spend identical to the previously verified build on all 16; Nov text identical (1 line differs on Overall); Dec differs only on breakeven-derived lines (D2C BE 3.69 → 3.74, Amazon 5.07 → 5.19, "19 → 18 products spend below breakeven", the Overall takeaway line) — the intended change.
- **Control click-through (new layout, 9 tabs, 1440):** 181 pass / 0 fail, no console errors.
- **Tests:** vitest 489 pass + 1 known pre-existing `pnlAccess` failure. **Lint:** `eslint src/ads` clean; `App.jsx` 378 problems (unchanged from before). **Build:** `vite build` OK.
- **Mobile guard (36 shots vs main e343f91e):** 23 identical; 13 differ = the 12 accepted Overview/Sales shots + `pnl/360x780`, which is visually identical side by side (sub-pixel difference only; P&L phone code untouched).
- **Speed gate (production bundle):** `RELEASE_NOTES.md` table updated. Summary (first / full ms, old → new): Sales Overall cold 1283/1283 → 1268/1268, warm 1293/1293 → 1262/1262. Ads Overall cold 922/1147 → 966/3876, warm 921/1105 → 913/1696. Ads D2C cold 928/2991 → 908/3557.

## Flags / Questions for Suraj
1. **Ads fully-loaded time is higher than old** (Overall +2.7 s cold, +0.6 s warm; D2C +0.6 s) because exact parity with P&L means reading the P&L snapshot (4.5 MB wire, 47 MB parsed). First numbers are not slower. If this is too much, the cheaper alternative is to keep the small live group and accept the small gaps again — your call; I kept parity as decided.
2. Channel tabs (D2C, Amazon…) do not yet keep their per-product breakeven in the 6-hour local copy; only Overall does. Say if you want the same for channel tabs.
3. Overview full-load and P&L warm showed ±0.4–0.6 s on this machine between runs of the same bundle (machine noise); not changed by this round.

## NavAI (CLAUDE.md sync rule)
No endpoint, no metric logic changed in this round (breakeven formula unchanged; only which snapshot feeds it). Still to do on the NavAI side for the Ads redesign as a whole: `frido-data-connector/knowledge/ENDPOINT_MAP.md`, `PULSE_PLAYBOOK.md` / `PULSE_METRICS.md` wording (mirrored in `docs/`), `repo-scope.json`, `docs/pulse_test_set.csv`. **Reminder: NavAI needs a manual canary redeploy; merging to main does not redeploy the connector.**
