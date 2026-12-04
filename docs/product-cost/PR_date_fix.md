# Purchase uploaders: save the voucher date as the local calendar date (IST)

Branch `fix/purchase-date-ist` → `main`. One commit, `d5c270d9`, on `origin/main` `9b8fd8a1` (rebased 4 Dec 2026).

## What changed
The three purchase-ledger uploader pages saved each voucher date with `toISOString().slice(0, 10)`. In India
(UTC+5:30) that turns local midnight into the previous day, so **every stored purchase date is one day early**
(1 Sep → 31 Aug). They now build `YYYY-MM-DD` from the local date parts.

| File | Diff |
|---|---|
| `public/purchase-parser-domestic.html` | +4 −1 |
| `public/purchase-parser-import.html` | +5 −2 |
| `public/purchase-parser-packaging.html` | +4 −1 |

No `toISOString().slice(0,10)` is left in the uploaders. Nothing else changes: same tables, same RPCs
(`replace_voucher_lines_*`), same columns.

## How it was checked
- **Tests:** 112 / 112 and the build pass on the rebased branch.
- **The fix itself:** the patch was reviewed against the dates in the Tally exports.
- **Why the old way was wrong:** Excel serial → local `Date` → `toISOString()` gives the day before for any IST date.
- **Product Cost already corrects the old rows:** stored dates +1 day, controlled by `PARSER_DATE_FIX_AT` in
  `api/product-cost.js`, currently `null` = correct every row.

## Deploy steps (do them in one window)
Rows already stored are one day early. `replace_voucher_lines_*` deletes by **date + voucher no**, so re-uploading
an old period after this fix would **add a second copy** of every voucher instead of replacing it. So choose one:

**(a) Clear and re-upload (cleanest)**
1. Back up the three tables (`purchase_ledger_domestic`, `_import`, `_packaging`) as on 2 Dec (JSON export).
2. Merge this PR and deploy. The repo is private: a datateam-authored merge deploys with the next bot cache commit,
   or redeploy manually.
3. Clear the three tables and re-upload every Tally export (domestic, import, packaging) from the uploader pages.
4. Set `PARSER_DATE_FIX_AT` in `api/product-cost.js` (Product Cost PR) to the deploy time in ISO UTC, e.g.
   `'2026-12-05T06:30:00Z'`.
   - Rows inserted from then on are used as stored; anything older keeps the +1 day.
   - Once everything has been re-uploaded, no row is shifted any more.

**(b) Shift the stored dates once (no re-upload)**
1. Back up the three tables.
2. In the same window as the deploy, run once (a write, needs Suraj's OK):
   `UPDATE purchase_ledger_domestic SET date = date + 1;` and the same for `purchase_ledger_import` and
   `purchase_ledger_packaging`.
3. Merge and deploy.
4. Set `PARSER_DATE_FIX_AT` to a time **before the oldest `inserted_at`**, e.g. `'2026-01-01T00:00:00Z'`, so no
   row is shifted twice.

**Check after either option:** upload one known export, e.g. 1–15 Sep domestic.
- A voucher's purchase lines on Product Cost show the Tally date.
- The "Partial (to …)" month label matches the export's last date.
- The row count for that period didn't double.

## How to revert
`git revert <merge commit>` and deploy.
- **If (a) was used:** rows uploaded after the deploy have correct dates. Set `PARSER_DATE_FIX_AT` back to `null`
  only if you also clear and re-upload with the old uploader. Otherwise leave it at the deploy time.
- **If (b) was used:** undo the shift with `SET date = date - 1` on the three tables, then set `PARSER_DATE_FIX_AT`
  back to `null`.

## What to watch after the deploy
- Uploads of a period that is already stored: no duplicate vouchers (row counts by month before and after).
- Product Cost "Partial (to …)" labels and month boundaries, e.g. a 1 Oct voucher in October.
- Channel-wise P&L is not affected: it does not read these tables.
