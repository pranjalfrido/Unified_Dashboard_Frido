# Vercel function bundle size (api/push-admin, 21 Dec 2026)

## Cause
PR #163 failed on Vercel: "api/push-admin is 255.07mb uncompressed, maximum 250mb". Reproduced locally with `@vercel/nft` (the tracer Vercel uses): 255.15 MB, 671 files.

`api/push-admin.js` loaded `alerts-data.json` and `inv-data.json` through `loadJson(rel)` with `join(__dirname, '..', 'public', rel)` and `join(process.cwd(), rel)`. Because `rel` is a variable, the tracer cannot know the file and includes the whole `public/` folder: 253.5 MB of cache JSON on this branch (main: 249.9 MB, so it only just fit; the branch grew public/ by about 3.6 MB). Biggest: pnl-data-lastmonth.json 50.2, sales-alloc-data.json 47.7, pnl-data.json 38.5, logistics-cost-data.json 24.4 MB. The npm packages and code are only about 1.5 MB.

## Fix
- `api/push-admin.js`: the candidate paths are now string literals per file (an allowlist of the two files it reads). Same files, same order, same HTTP fallback: no behaviour change. Unknown names return null as before (after the HTTP fallback).
- `vercel.json`: `functions["api/push-admin.js"].includeFiles = "public/{alerts-data,inv-data}.json"` (plus `maxDuration: 300`, same as the `api/*.js` rule), so the two files are still bundled for the local read.
- `VERCEL_SUPPORT_LARGE_FUNCTIONS` is not used.

## 10 largest functions (MB uncompressed, nft trace)
Before: push-admin 255.15. After the fix: nothing near the limit.

| Function | Before | After |
|---|---|---|
| push-admin | 255.15 | 1.5 + the two JSON files (about 4 MB) |
| inventory | 3.81 | 3.81 |
| inward | 3.62 | 3.62 |
| packaging-products | 2.85 | 2.85 |
| product-cost | 2.84 | 2.84 |
| bq | 2.80 | 2.80 |
| sales-allocation | 2.44 | 2.44 |
| email-controls | 2.06 | 2.06 |
| customer | 1.70 | 1.70 |
| courier-allocation | 1.67 | 1.67 |

All other functions are unchanged by this fix (only push-admin touched). Only `api/bq.js` reads one small file from public/ (`flipkart-snd-ratecard.json`, 0.5 MB, literal path).

## How to re-check
`@vercel/nft` is not a project dependency. Install it in a scratch folder and point the script at it:
`cd <scratch> && npm i @vercel/nft`, then from the repo root `NFT_DIR=<scratch> node scripts/check-function-sizes.mjs` (lists the 10 largest, exits 1 above 150 MB).

## What to watch
- Any `readFileSync` / `fs` path in `api/` built from a variable (or `process.cwd()` + variable) bundles the whole folder it points to. Use literal paths.
- A new static import of `src/...` that drags large data files into a function.
- `public/` grows with every cache file; a wildcard read of it will fail again.
