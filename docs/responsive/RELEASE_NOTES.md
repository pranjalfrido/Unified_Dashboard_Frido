# Desktop revamp — release notes (draft, `revamp/desktop`)

## Live numbers that change with this release

### Order count and AOV (14 Dec 2026) — commit `1f572e50`

**The live order count and the AOV change.** Amazon Vendor Central and the quick-commerce channels (Blinkit, Zepto, Instamart) give units sold, not orders, so for those channels the order count is now the units sold (Suraj's decision). Revenue, net, returns and units do not change.

| | Before | After |
|---|---|---|
| Overall orders, 1–11 Dec | 1,17,363 | 1,32,905 |
| Overall AOV, 1–11 Dec | ₹1,961 | ₹1,731 |
| Amazon orders (Overview row) | 28,292 (incl. ~10,456 Vendor Central line ids) | 41,071 |
| Amazon Vendor Central view | 0 orders (old layout) | 23,568 orders = units |
| Blinkit / Zepto / Instamart orders | 2,923 / 599 / 480 | 5,476 / 795 / 494 |

Order ▲/▼ on the new layout and the phone Overview now compare with the previous period counted the same way; the old layout's order / AOV ▲/▼ are hidden. NavAI has to be updated and redeployed to match (see `ORDER_COUNT_CORRECTION.md`). Full detail and the per-channel evidence: `docs/responsive/ORDER_COUNT_CORRECTION.md`.

### Speed (14 Dec 2026)

Sales page downloads 32.5 MB instead of 42.2 MB on load (7 → 5 calls), no duplicate request, in-flight requests are cancelled when the range or filters change, Region / City tier / State / City filters no longer disappear while loading, Logistics no longer loops when its data is missing. Numbers are identical. See `docs/responsive/SPEED_BASELINE.md`.
