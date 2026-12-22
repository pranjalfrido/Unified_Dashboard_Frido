# Live feedback 3 (follow-ups to live feedback 1)

Branch `fix/live-feedback-3` from main 4640b6b1.

## Summary

1. **Quick commerce Units tile.** Blinkit, Instamart, Zepto: Units tile swapped out (orders = units there). Finding: Avg net/day was ALREADY on these three (it is the same `dailyNet` tile as Sales Overall), so a plain swap would have shown it twice. To keep the count even I swapped Units for **GST**, a tile the desktop Blinkit / Instamart / Zepto tabs already show (no new metric). Tiles now: Gross rev, Net rev, Orders, GST, Avg net/day, AOV, ASP, Return % (8). **Amazon Vendor Central keeps Units**: its desktop view has no other metric to pair (Avg net/day and GST are already there), so removing Units would leave 7. Your call, see "Waiting for OK".
2. **DOI and RTO colours in `statusFor`** (`src/config/metricTargets.js`), same thresholds as before. New keys: `doiTile` (red at <= 15 days; phone Inventory Health tile and desktop Inventory Health KPI), `doiBand` (<= 2 red, <= 15 amber, else green; Overview/Sales "DOI Top 20" tile), `rtoPctAllShipments` (old Logistics page: red above 15 %, never amber). `statusFor` got an optional `inclusive` flag for the `<=` rules; all other keys still compare exclusively. The old Logistics text alerts (RTO > 15 / > 10 flags) are messages, not colours, left as they are.
3. Phone Logistics & Ops tiles keep their status dots (no change).
4. **"Ship-ready cover"** on the phone Inventory Health tile. Desktop keeps "Ready-to-ship cover" (same tile, same string on desktop: kept as it was).
5. **Admin access failure made visible.** Server: `/api/bq` answers trimmed for a caller who may not read ads now carry `_access: { stripped, reason }` (`profile_missing`, `inactive`, `profile_read_error`, `not_admin_no_key`, `no_session`). `stripped` is `['ads','customers']` when the admin check failed (the Customers route is gated by the same check in middleware.js), `['ads']` otherwise. A `console.warn('[permission] admin check failed reason=... uid=...')` is logged (user id only, no email or token). Who may see what did not change; fail-closed is unchanged. The marker is set per caller after the shared live-range cache, so one person's reason never reaches another. Client: Marketing and Customers cards (phone and desktop) show "Access check failed. Contact admin" in the existing error-card style when the section would be drawn AND the marker says stripped AND (reason is one of the three failures OR the person is admin per their profile). A person who is simply not permitted keeps the old behaviour (card hidden).

Files: `api/_overviewGate.js`, `api/_overviewSections.js`, `api/bq.js`, `src/overview/accessFailure.js` (new), `src/overview/desktop/MarketingCustomers.jsx`, `OverviewDesktopV2.jsx`, `src/shell/Skeleton.jsx` (CardError `text` prop), `src/App.jsx`, `src/config/metricTargets.js`, `src/sales/mobileChannelConfig.js`, `src/inventory/...`, tests `src/liveFeedback3.test.js` (+ one line in liveFeedback1.test.js).

## Before / after

| Item | Before | After |
|---|---|---|
| Blinkit / Instamart / Zepto tiles | gross, net, orders, units, avg net/day, AOV, ASP, return % | units replaced by GST, 8 tiles |
| Inventory DOI tile (phone, desktop) | inline `doi <= 15` | `statusFor('doiTile')`, same colour for every sample value (unit test) |
| Overview "DOI Top 20" | inline 2 / 15 | `statusFor('doiBand')`, same |
| Logistics RTO % (old page) | inline `> 15` | `statusFor('rtoPctAllShipments')`, same |
| Inventory Health phone tile | Ready-to-ship cover (cut at 360) | Ship-ready cover (fits) |
| Admin whose server check failed | empty Marketing / Customers card | "Access check failed. Contact admin" + server log line |

## Visual QA (shots in `docs/responsive/live_feedback_3_shots/`, DPR 1.5 phone)

| Screen | 390 | 360 | 768 | 1366 | Result |
|---|---|---|---|---|---|
| Sales Blinkit / Instamart / Zepto | 8 tiles, GST replaces Units | ok | ok | unchanged | pass |
| Sales Amazon VC | unchanged | ok | ok | unchanged | pass |
| Inventory Health tile | label fits | fits | ok | desktop label unchanged | pass |
| Overview normal | unchanged | ok | ok | unchanged | pass |
| Overview, failure forced via mocked `_access` | both cards show the message | ok | ok | both cards show it | pass |

Pixel diff vs a throwaway worktree of 4640b6b1 (15 pages x 390 / 768 / 1366, same fake clock, cached API): the only differences are the intended ones (Blinkit tile at 390 and 768, Inventory Health tile label at 390 and 768). A few other pages differed in one run (ads, P&L, Logistics, Flipkart, Inventory S&A, Shopify at one width each) but not in the re-run, and a different page differed each time: loading-timing differences between two runs, not code. The Overview and Sales Overall are 0 px at all widths. The 360 shots are only taken for the changed screens.

## Checks

- `npx vitest run`: 107 files, 993 passed, 9 skipped, 0 failed.
- `npm run build`: ok.
- eslint on changed files: no new errors (App.jsx 349/29 before and after; InventoryHealthPage 5/4 before and after; others unchanged).

## Waiting for OK

1. Vendor Central keeps Units (nothing else on desktop to pair). Replace with something, or accept?
2. Blinkit / Instamart / Zepto got GST (Avg net/day was already there). Fine?
3. The server-side admin cause (`user_profiles` row: is_admin + is_active) is still for you to check; the log line now names the reason.

## NavAI note

`_access` is an additive field on the `/api/bq` answer for callers who do not get ad data; NavAI's connector uses its read secret (everything, never trimmed, so no marker) and does not read this field. The status rules are UI colours only; thresholds unchanged. No connector, knowledge, test-set change and no canary redeploy needed.
