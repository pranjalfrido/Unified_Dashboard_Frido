# H2: Support "First response" shows "No data for this range"

## Trace
- UI: `src/customer/support/SupportHeadV2.jsx`, tile "First response" = `avg(Chat row, afrt_sum, afrt_n)` per period (chat agent FRT).
- API: `api/customer-support.js`, `TICKET_AGG`: `SUM(IF(is_int AND afrt_s >= 0, afrt_s, NULL)) AS afrt_sum, COUNTIF(is_int AND afrt_s >= 0) AS afrt_n`, per bucket x channel, from `production.cs_dashboard_unified` (record_type = 'ticket', `event_date BETWEEN start AND end`), column `agent_frt_bh_seconds` (business-hour seconds, created -> first public agent reply; chat window 10:00-19:00).
- Channel filter: client takes the 'Chat' channel row. Units are seconds, shown by `dur()`. SQL and unit handling are correct; no SQL change needed.
- No Support payload is cached locally (the page calls `/api/customer-support` live), so the earlier "42.8m" came from a different range/period, not from a static file.

## Cause (classification a: client guard)
The tile only looked at the NEWEST period (`values.at(-1)`). `avg()` returns null when `afrt_n` is 0 and the guard (added 18 Dec, c2018d59) turned that into "No data for this range". The newest period has no chat agent replies when:
- Daily view and the range ends today (the table holds no rows for today), or ends yesterday before the 11:00 IST rebuild (rows exist but replies not yet computed);
- Weekly/monthly view where the latest bucket is brand new.
Older periods in the same payload do have data (the FRT chart below shows them). So the data exists and the SQL is right; the guard was too strict.

## Fix made (client only)
`lastValueIdx()` in `src/customer/supportModel.js`; the tile now shows the newest period that has agent replies and names it in the sub line ("Thu 17 Dec · latest with replies"), with the change chip computed against the period `back` earlier. It still says "No data for this range" only when no period in the payload has any chat agent reply. Test: `src/customer/supportFrt.test.js`. Tickets per day was not affected (separate expression).

## How Suraj confirms on the live site
1. Support page, Daily view, end date = today: before the fix the tile is empty; after, it shows the previous day's value labelled "latest with replies".
2. Network tab, POST `/api/customer-support`: in `tickets`, find rows with `ch: "Chat"`; check `afrt_n` and `afrt_sum` per `bucket`. The last bucket has no Chat row or `afrt_n = 0`; earlier buckets have `afrt_n > 0`.
3. Read-only SQL: `SELECT event_date, COUNTIF(is_interaction AND agent_frt_bh_seconds >= 0) n, AVG(agent_frt_bh_seconds)/60 avg_min FROM production.cs_dashboard_unified WHERE record_type='ticket' AND channel='Chat' AND event_date >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 7 DAY) GROUP BY 1 ORDER BY 1`.
If a whole 7+ day range is still empty after the fix, check that `cs_dashboard_unified_refresh_schedule` ran (the table rebuilds daily 11:00 IST); that would be a pipeline issue, not code.

## Waiting for OK
Nothing. No SQL change proposed.
