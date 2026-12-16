# NavAI: Product Cost keys never count as channel P&L access (4 Dec 2026)

Branch `fix/navai-product-cost-access`, from `origin/main` `9b8fd8a1`. Local only: **not pushed, not deployed.**

## Why
The dashboard now has per-source Product Cost keys, `pnl:product-cost:overall | domestic | import | inhouse`
(branch `feat/product-cost-analysis`, `docs/PNL_ACCESS_REPORT.md`). On the dashboard they open only P&L → Product
Cost Analysis: `api/_permissionMap.js` uses `pnl-channel` for the channel P&L data. NavAI's own check
(`frido-data-connector/lib/pageAccess.js`) treated `pnl:*` as "any key starting with `pnl:`". So a person given only
a Product Cost key would have been able to ask NavAI for channel P&L, Sales `bq` data, `pnl-data*` and `cogs-monthly`.

Nobody holds a Product Cost key today (production read 4 Dec), so nothing is exposed now. **This must be deployed
before anyone is granted one.**

## What changed
- `frido-data-connector/lib/pageAccess.js`: `pnl:*` now matches `pnl` and any `pnl:` key **except** `pnl:product-cost`
  and `pnl:product-cost:*` (the dashboard's `pnl-channel` rule). Nothing else changes: `sales:*`, `ads:*`,
  `logistics:cost:*`, exact keys, admins, hidden pages and MCP callers behave as before.
- `frido-data-connector/scripts/test-page-access.mjs`: 11 new checks.
  - A Product Cost key (one, all four, or the old single key) is refused `bq`, `pnl-data`, `pnl-data-lastmonth`,
    `cogs-monthly`, `bq` P&L paths and the `pnl` tool.
  - A channel key, a channel + Product Cost key, the stored group key `pnl`, and admins still pass.
- `frido-data-connector/knowledge/ENDPOINT_MAP.md`: one paragraph, "Who may ask about P&L" (Group 5).
- `docs/pulse_test_set.csv`: questions 113 (Product-Cost-only user asks D2C net revenue → refused) and 114 (`pnl:all`
  + Product Cost key → answered, ₹44.11 Cr Overall net revenue Nov 2026).
- No change needed:
  - `PULSE_PLAYBOOK.md` / `PULSE_METRICS.md`: no metric wording changed.
  - `repo-scope.json`: the Product Cost API is not in NavAI's scope, and NavAI has no Product Cost tool.
  - The P&L tool / OOS SQL / CN tool logic.

## Checks
- `node frido-data-connector/scripts/test-page-access.mjs`: **All checks passed**.
- The same new checks on the old `pageAccess.js`: **6 fail.** That is the leak, now closed. The 7th (the `pnl` tool)
  also passed before, because that check uses exact channel keys.

## Deploy (canary first; per `docs/PULSE_DEPLOY_STEPS.md`)
Merging to `main` does **not** redeploy NavAI; Cloud Run changes only with a manual `gcloud` deploy.
1. Note the revision serving 100% now (the rollback target):
   `gcloud run services describe frido-data-connector --region asia-south1 --project frido-429506 --format="value(status.traffic)"`.
2. Deploy with no traffic:
   `gcloud run deploy frido-data-connector --source frido-data-connector --project frido-429506 --region asia-south1 --no-traffic --tag canary`
   - Keep the service's current secrets and env vars; add the `--update-secrets` / `--update-env-vars` flags from the
     deploy steps only if they differ.
3. Test the canary (`https://canary---frido-data-connector-hjcnlcg4mq-el.a.run.app`):
   - `/health` 200, and `/chat` without a key 401;
   - a keyed Pulse question from a channel-P&L user still answers;
   - test-set question 113 (Product-Cost-only access) is refused.
4. Send traffic:
   `gcloud run services update-traffic frido-data-connector --project frido-429506 --region asia-south1 --to-latest`.
5. **Rollback:** `gcloud run services update-traffic … --to-revisions <revision from step 1>=100`.

## 11 Dec 2026: Packaging tab key `pnl:product-cost:packaging`
Branch `feat/pc-packaging-tab`. NavAI needs **no code change**: `pageAccess.js` already excludes every
`pnl:product-cost:*` key from channel P&L (the rule above), and NavAI has no Product Cost tool. Five checks added to
`frido-data-connector/scripts/test-page-access.mjs` prove it (a Packaging-only key is refused `pnl-data`, `bq`,
`cogs-monthly` and the `pnl` tool; Packaging + a channel key still reads `pnl-data`). All checks pass.
Nothing to redeploy for this key; ENDPOINT_MAP / PULSE wording / repo-scope / test set unchanged (no new metric in NavAI).
