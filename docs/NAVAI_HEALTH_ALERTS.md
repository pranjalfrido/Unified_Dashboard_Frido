# NavAI health alerts — proposal (built and dry-run only)

Status (31 Dec 2026, Track B item 27): the checker `frido-data-connector/scripts/health-alerts.mjs` is built and tested
(`scripts/test-health-alerts.mjs`). **Nothing is scheduled and nothing is sent.** The script has no send code at all; `--send`
is refused. This page holds the WhatsApp template to register and the scheduler commands to run **only after Suraj's OK**.

## What it checks

| Alert key | Fires when | Reads |
|---|---|---|
| `error_rate` | more than 5% of questions failed in the last 15 min (at least 5 questions) | `navai_audit` log lines (needs `NAVAI_AUDIT=1` on the connector) |
| `latency_p90` | p90 reply time over 20 s in the last 15 min | `navai_audit.ms`, else `chat_timing.total_ms` (`NAVAI_TIMING=1`) |
| `daily_cost` | today's AI cost (IST day) more than 2× the average of the 7 days before | `navai_audit.inr`, else `chat_usage.inr` |
| `anthropic_balance` | Anthropic balance below $20 (or `low_usd` in the metrics file) | metrics file `anthropic.balance_usd` |
| `anthropic_errors` | any Anthropic auth / billing error in the last 60 min ("credit balance", `billing_error`, `authentication_error`, invalid key, 402) | any log line; audit lines with `error_kind: billing` |
| `stale_file:<name>` | a dashboard file older than its limit | metrics file `files[]`, and the latest `navai_snapshot_built.stale` |
| `snapshot_part:<name>` | a snapshot part missing | latest `navai_snapshot_built.missing`, `navai_snapshot_part` with severity ERROR (last 2 h), metrics `snapshot.missing` |

Cooldown: 2 hours per alert key (one per file / part). State is kept in a JSON file (`--state`, default
`<temp>/navai-health-alerts-state.json`). A dry run records what it would have sent, so repeated dry runs also respect the cooldown.

Output per run: one line `DRY RUN — nothing is sent…`, then for each alert the WhatsApp message it would send to
**+917052727936**, then one JSON log line per alert (`target: navai_health_alert`, `dry_run: true`, number shown as last 4 only).

## Run it by hand

```bash
# 1. export the last 8 days of connector logs (read-only)
gcloud.cmd logging read "resource.type=cloud_run_revision AND resource.labels.service_name=frido-data-connector AND timestamp>=\"$(date -u -d '8 days ago' +%Y-%m-%dT%H:%M:%SZ)\"" --project frido-429506 --format json > C:/temp/navai-logs.json

# 2. optional metrics file (balance from the Anthropic console, file ages from the dashboard's /public files)
#    { "anthropic": { "balance_usd": 42.1 },
#      "files": [ { "name": "inv-data-7d.json", "asOf": "2026-12-31T05:00:00Z", "limitHours": 2 },
#                 { "name": "sales-alloc-data.json", "asOf": "2026-12-31T00:20:00Z", "limitHours": 26 } ] }

# 3. dry run
cd frido-data-connector
node scripts/health-alerts.mjs --logs C:/temp/navai-logs.json --metrics C:/temp/navai-metrics.json
```

## WhatsApp utility template (to register in Meta Business Manager — not yet submitted)

- Name: `navai_health_alert` · Category: **Utility** · Language: English (`en`)
- Body (3 parameters):

```
NavAI alert: {{1}}.
{{2}}.
Time: {{3}} IST.
This alert repeats at most every 2 hours while the problem lasts.
```

- Sample values for review: `{{1}}` = `NavAI error rate high`, `{{2}}` = `3 of 40 questions failed in the last 15 min (7.5%, limit 5%)`,
  `{{3}}` = `2026-12-31 12:00`.
- Recipient: +917052727936 (the owner). A utility template is needed because alerts go out without a user message in the last 24 h.

## Proposed scheduling (do NOT run until approved)

Option A — Cloud Run job + Cloud Scheduler every 15 minutes (the job would need a read-only Logging role and, later, a send step):

```bash
gcloud.cmd run jobs create navai-health-alerts --source frido-data-connector --project frido-429506 --region asia-south1 \
  --command node --args "scripts/health-alerts.mjs,--logs,/tmp/logs.json" --max-retries 0
gcloud.cmd scheduler jobs create http navai-health-alerts-15m --project frido-429506 --location asia-south1 \
  --schedule "*/15 * * * *" --time-zone "Asia/Kolkata" \
  --uri "https://asia-south1-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/frido-429506/jobs/navai-health-alerts:run" \
  --http-method POST --oauth-service-account-email <scheduler-sa>@frido-429506.iam.gserviceaccount.com
```

(The job's entry point would first export logs with the Logging API into `/tmp/logs.json`; that wrapper is not built.)

Option B — Windows Task Scheduler on the data-team machine, every 15 minutes, dry run only:

```bat
schtasks /Create /SC MINUTE /MO 15 /TN "NavAI health alerts (dry run)" /TR "cmd /c cd /d C:\wt-navai-trackB\frido-data-connector && gcloud.cmd logging read \"resource.labels.service_name=frido-data-connector\" --freshness 8d --project frido-429506 --format json > C:\temp\navai-logs.json && node scripts\health-alerts.mjs --logs C:\temp\navai-logs.json >> C:\temp\navai-health-alerts.log"
```

## Before sending for real (not built)

1. Register and get approval for the template above.
2. Add a send step (Meta Cloud API `messages` with `type: template`) behind an explicit `--send` and a separate secret; today `--send` is refused.
3. Turn on `NAVAI_AUDIT=1` on the connector so error rate, latency and cost have their source lines.
