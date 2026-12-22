# Vercel function bundle size (api/push-admin, 21 Dec 2026)

## Cause
PR #163 failed on Vercel: "api/push-admin is 255.07mb uncompressed, maximum 250mb". `api/push-admin.js` read `alerts-data.json` and `inv-data.json` with a variable path, so the file tracer (`@vercel/nft`) bundled the whole `public/` folder (about 250 MB of cache JSON; main was just under the limit, the revamp branch grew it by about 3.6 MB).

## Fix (merged to main as PR #164, b4c130f)
- `api/push-admin.js` reads its 2 files through the site URL with the cron secret instead of from disk.
- `vercel.json`: `functions["api/*.js"].excludeFiles = "{public/*-data*.json,dist/**}"`, so no function bundles the cache JSON or the build output.
- `scripts/check-function-sizes.mjs` checks every function. `VERCEL_SUPPORT_LARGE_FUNCTIONS` is not used.
This branch carries main's version of all three (the earlier literal-path / includeFiles fix on this branch was dropped as a duplicate).

## How to re-check
`@vercel/nft` is not a project dependency. Install it in a scratch folder outside the repo (`npm i @vercel/nft`), then from the repo root:
`NFT_DIR=<scratch> node scripts/check-function-sizes.mjs --all` (lists every function, exits 1 above 150 MB; `--raw` ignores the exclusions).
Run it before each release.

## What to watch
- Any `fs` read in `api/` with a variable path bundles the whole folder it points to.
- A new static import of `src/...` that drags large data files into a function.
- `public/` grows with every cache file.
