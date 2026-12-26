# Proposal: keep NavAI answer ratings in BigQuery

**Status:** proposal only. Nothing has been created. Every command below is for Suraj to run after approval.
**Date:** 26 Dec 2026

## Why

The 👍/👎 ratings from the Ask page and WhatsApp (`lib/feedback.js`) are written only as Cloud Run log lines (`jsonPayload.target = "navai_feedback"`).

- **They expire.** The project's `_Default` log bucket keeps logs for **30 days**, so after a month the ratings are gone.
- **They're hard to count.** Totals by week, path or channel mean exporting logs by hand. `scripts/navai-feedback-review.mjs` reads at most the last few days.

Checked 26 Dec, read-only:
- Live revision 00173-giw has `LOG_STDOUT=true`, so `log()` lines reach Cloud Logging as `jsonPayload`.
- There are no `navai_feedback` lines in the last 3 days. The Ask-page rating button goes live with the Vercel deploy from PR #199; WhatsApp reactions are already live.
- The project has no log sinks other than `_Required` and `_Default`.

## Recommendation: a Log Router sink straight into BigQuery

A sink copies matching log lines into BigQuery as they arrive.

**Why this rather than a daily copy job:**
- No code to run or schedule.
- No connector change.
- No BigQuery query cost to load.
- Nothing is lost if a nightly job fails.

It still meets "copy daily": the table is complete at any moment.

| Item | Value |
|---|---|
| Sink name | `navai-feedback-to-bq` |
| Filter | `resource.type="cloud_run_revision" AND resource.labels.service_name="frido-data-connector" AND jsonPayload.target="navai_feedback"` |
| Destination | new dataset `frido-429506.navai_logs` (location `asia-south1`, same as the service) |
| Tables | partitioned tables (`--use-partitioned-tables`): one table `run_googleapis_com_stderr`, partitioned by day. Without the flag BigQuery creates one table per day. |
| Retention | dataset default: none (kept), or a partition expiry of e.g. 730 days if preferred |
| Access | the sink's writer service account gets **BigQuery Data Editor on this dataset only** (not the project) |
| Cost | about 1 KB per rating; at 100 ratings a day ≈ 36 MB a year. Storage is effectively free; log routing to BigQuery has no Cloud Logging charge. |

### Privacy
- Lines already have personal data scrubbed in `feedbackEntry()`: emails, phone numbers and order/AWB IDs are masked, and there's no user email and no phone digits.
- Questions are capped at 300 characters and answers at 1,200.
- The filter takes only `navai_feedback` lines. Other targets carry the user's email (`chat_usage`, `whatsapp`) and are **not** copied.

### Commands (do not run until approved)

```bash
# 1. dataset
bq --location=asia-south1 mk --dataset --description "NavAI answer ratings (Log Router sink)" frido-429506:navai_logs

# 2. sink (prints the writer identity to grant in step 3)
gcloud logging sinks create navai-feedback-to-bq \
  bigquery.googleapis.com/projects/frido-429506/datasets/navai_logs \
  --project frido-429506 --use-partitioned-tables \
  --log-filter='resource.type="cloud_run_revision" AND resource.labels.service_name="frido-data-connector" AND jsonPayload.target="navai_feedback"'

# 3. let the sink write to this dataset only: BigQuery console → navai_logs → Sharing → Permissions →
#    add the writer identity from step 2 as "BigQuery Data Editor".
```

### A flat view for reading (optional; create after the first rows arrive, because the table name is fixed by the sink)

```sql
CREATE OR REPLACE VIEW `frido-429506.navai_logs.feedback` AS
SELECT
  timestamp                                   AS ts,
  DATE(timestamp, 'Asia/Kolkata')             AS day_ist,
  jsonPayload.rating                          AS rating,      -- up | down
  jsonPayload.channel                         AS channel,     -- dashboard | whatsapp
  jsonPayload.role                            AS role,
  jsonPayload.path                            AS path,        -- lane / agent path that answered
  SAFE_CAST(jsonPayload.ms AS INT64)          AS ms,
  jsonPayload.q                               AS question,    -- scrubbed, ≤ 300 chars
  jsonPayload.answer                          AS answer,      -- scrubbed, ≤ 1,200 chars
  jsonPayload.note                            AS note,
  resource.labels.revision_name               AS revision
FROM `frido-429506.navai_logs.run_googleapis_com_stderr`
WHERE jsonPayload.target = 'navai_feedback';
```

## What it does not do
- **Past ratings:** a sink copies only from the moment it's created. Lines already in the 30-day bucket can be backfilled once with `gcloud logging read … --format=json`, loaded with `bq load` (optional).
- **Connector and dashboard:** no change to either.
- **Weekly review:** `scripts/navai-feedback-review.mjs` keeps reading Cloud Logging. Switching it to the view is a later, separate change.

## Alternative considered
A daily Cloud Scheduler job (or the existing GitHub Actions cron) that runs `gcloud logging read` and `bq load`.
- **For:** works without a sink.
- **Against:** it needs its own credentials and schedule, it can miss a day when it fails, and it adds code to maintain.
- **Use only if** a Log Router sink isn't allowed in this project.
