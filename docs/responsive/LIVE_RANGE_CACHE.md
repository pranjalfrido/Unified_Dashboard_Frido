# Live-range cache for /api/bq (10 minutes, no SQL change)

Why: the P&L load for Blinkit 1-21 Dec vs 10-30 Nov made 4 live BigQuery calls (`fast`, `pnl_detail`, ...). Opening the same range again, or two people opening it together, repeated all of them. Closed ranges were already kept 30 minutes by the older cache in `api/bq.js`; ranges that end today or later were kept 30 minutes too, which is too long for a day that is still filling.

What changed (`api/_liveRangeCache.js`, wrapper in `api/bq.js`):

- Applies to a sales / P&L / Ads request whose **end date is today (IST) or later**. `adsMonthly` and `adsCampaigns` keep their own cache, closed ranges keep the old 30 minute cache.
- For live ranges the old 30 minute cache is skipped (read and write) so the answer is never older than 10 minutes.
- **TTL: 10 minutes**, per serverless instance.
- **Key** = endpoint + `phase` (fast / sales_detail / pnl_detail / ads_detail / pnl_margin / none) + start + end + every other field of the request body (category, sub-category, SKU, sub-channel, voucher, channel, region, tier, state, city, country, payment type, channel group, and any future field) + the caller's **visibility scope**. `nocache` and `refresh` are not part of the key.
- **Visibility scope** = `ads` or `noads`. The only per-person difference in this endpoint's answer is the ad-spend fields (`api/_overviewGate.js`: people without Ads / P&L / `overview:ads` get an answer without them). The key stores which of the two the caller gets, so an ad-stripped answer is never given to someone who may read ads and the reverse. Page-level permission is checked before the function (`middleware.js`, `api/_permissionMap.js`), so the cache sits behind it. Scheduled callers and NavAI's read secret count as `ads` (they get the full answer today).
- **Only successful answers** (HTTP 200, no `error` field) are kept. Errors are never cached and are not shared between waiters later.
- **Single flight**: identical requests that arrive while one is running wait for that one run (one BigQuery set, not N).
- **Limits**: 20 entries (oldest evicted first), 12 MB per entry (a larger answer is returned but not kept), 80 MB in total.
- **Admin bypass**: `?nocache=1`, header `x-nocache: 1` or body `nocache: true`, honoured only for an admin. Others are ignored (they just get the normal cached answer). A bypassed run is not stored.
- Response header `X-Cache-Live`: `HIT`, `MISS`, `SHARED` (joined a running request) or `BYPASS`.
- The D2C sub-channel pre-warm (MyFrido / Mobility, after a plain Sales request) now also fills this cache for live ranges, using the caller's own scope.

## How it is invalidated

| Event | Effect |
|---|---|
| 10 minutes pass | the entry is dropped on the next read |
| Instance recycled / cold start | cache empty (it lives in memory only) |
| New deploy | every instance is replaced, cache empty |
| Admin `?nocache=1` | that request runs fresh (the older entry stays until it expires) |
| 20 entries / 80 MB exceeded | oldest entries evicted |
| Manual purge | none (not needed with a 10 minute TTL) |

Vercel keeps warm instances separate, so the cache is **per instance**: two people can land on different instances and each get one miss. That only costs one run, never a wrong number.

## What people can see

A live range can be up to 10 minutes behind the source. The nightly static files (`public/*.json`) and the closed-range cache are untouched. The partial-day labels on live ranges are unchanged.

## NavAI

No endpoint, payload, metric or definition change: the response shape is identical. No NavAI update or canary redeploy needed.

## Tests

`src/shell/liveRangeCache.test.js` (mock producer): hit, miss, expiry at 10 minutes, different scope / phase / filter keys not shared, errors not cached, in-flight dedup, entry / size caps, bypass, live-range test.
