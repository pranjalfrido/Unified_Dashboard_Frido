// Runs daily in GitHub Actions at 01:00 IST (19:30 UTC previous day) — reports BigQuery usage for the
// PRECEDING IST day (00:00-23:59 IST, i.e. roughly 18:30 UTC two days ago to 18:30 UTC yesterday) to a
// Teams channel via an Incoming Webhook-style Power Automate flow (TEAMS_BQ_USAGE_WEBHOOK secret).
//
// Two tables:
//   1. Every account (user_email) in the project: jobs + TB scanned that day, worst offenders first.
//   2. For the automation service account (for-quickcomm-automation@...) specifically: its top tables
//      by GB scanned that day (bytes split evenly across every table a query references, same method
//      used throughout this investigation — see api/_bq.js reference-table caching work).
//
// Reads from region-asia-south1 (NOT region-us / the default region) — the project's datasets live in
// asia-south1; querying region-us silently undercounts usage (discovered the hard way, Dec 2026).

import { BigQuery } from '@google-cloud/bigquery'
import { writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'

function getBQ() {
  if (process.env.GCP_SA_KEY) {
    const keyPath = join(tmpdir(), 'sa_key.json')
    writeFileSync(keyPath, process.env.GCP_SA_KEY)
    return new BigQuery({ keyFilename: keyPath, projectId: 'frido-429506' })
  }
  return new BigQuery({ keyFilename: join(dirname(fileURLToPath(import.meta.url)), '..', 'sa_key.json'), projectId: 'frido-429506' })
}

const AUTOMATION_SA = 'for-quickcomm-automation@frido-429506.iam.gserviceaccount.com'
const TOP_N_TABLES = 8 // "top 5-10 tables" for the automation key's per-table breakdown

// The preceding full IST day. Runs at 01:00 IST, so "yesterday IST" is the most recent full day.
const now = new Date()
const istNow = new Date(now.getTime() + 5.5 * 3600 * 1000)
const istYesterday = new Date(istNow.getTime() - 24 * 3600 * 1000)
const reportDate = istYesterday.toISOString().slice(0, 10) // YYYY-MM-DD, IST calendar date

async function run(bq, sql) {
  const [rows] = await bq.query({ query: sql })
  return rows
}

async function main() {
  const bq = new BigQuery({
    ...(process.env.GCP_SA_KEY
      ? { keyFilename: (() => { const p = join(tmpdir(), 'sa_key.json'); writeFileSync(p, process.env.GCP_SA_KEY); return p })() }
      : { keyFilename: join(dirname(fileURLToPath(import.meta.url)), '..', 'sa_key.json') }),
    projectId: 'frido-429506',
  })

  // Table 1: every account's usage for the IST day, worst first.
  const byAccount = await run(bq, `
    SELECT
      user_email,
      COUNT(*) AS n_jobs,
      ROUND(SUM(total_bytes_processed) / POW(1024, 4), 4) AS tb_scanned
    FROM \`region-asia-south1\`.INFORMATION_SCHEMA.JOBS_BY_PROJECT
    WHERE DATE(creation_time, "Asia/Kolkata") = '${reportDate}'
      AND job_type = 'QUERY'
    GROUP BY user_email
    ORDER BY tb_scanned DESC
  `)

  // Table 2: the automation SA's own usage, broken down by table (bytes split evenly across every
  // table a query references, so a multi-table join doesn't double-count — same method used in the
  // Dec 2026 investigation).
  const byTable = await run(bq, `
    WITH j AS (
      SELECT job_id, total_bytes_processed, referenced_tables
      FROM \`region-asia-south1\`.INFORMATION_SCHEMA.JOBS_BY_PROJECT
      WHERE DATE(creation_time, "Asia/Kolkata") = '${reportDate}'
        AND job_type = 'QUERY'
        AND user_email = '${AUTOMATION_SA}'
    ),
    flat AS (
      SELECT job_id, total_bytes_processed, CONCAT(t.dataset_id, ".", t.table_id) AS tbl,
        ARRAY_LENGTH(referenced_tables) AS n_tables
      FROM j, UNNEST(referenced_tables) AS t
    )
    SELECT tbl, COUNT(DISTINCT job_id) AS n_jobs,
      ROUND(SUM(total_bytes_processed / n_tables) / POW(1024, 3), 2) AS gb_share
    FROM flat
    GROUP BY tbl
    ORDER BY gb_share DESC
    LIMIT ${TOP_N_TABLES}
  `)

  const automationTotal = byAccount.find(r => r.user_email === AUTOMATION_SA)
  const automationTB = automationTotal ? Number(automationTotal.tb_scanned) : 0

  // Plain-text console log (for the GitHub Actions run log / local testing) — the Teams message
  // itself is built as an Adaptive Card Table below.
  const lines = []
  lines.push(`BigQuery usage report — ${reportDate} (IST)`)
  lines.push('')
  lines.push('By account (TB scanned):')
  for (const r of byAccount) {
    lines.push(`- ${r.user_email || '(unknown)'}: ${Number(r.tb_scanned).toFixed(3)} TB, ${r.n_jobs} jobs`)
  }
  lines.push('')
  lines.push(`${AUTOMATION_SA} — top ${TOP_N_TABLES} tables (${automationTB.toFixed(3)} TB total):`)
  for (const r of byTable) {
    lines.push(`- ${r.tbl}: ${r.gb_share} GB, ${r.n_jobs} jobs`)
  }
  console.log(lines.join('\n'))

  const webhookUrl = process.env.TEAMS_BQ_USAGE_WEBHOOK
  if (!webhookUrl) {
    console.log('\n(TEAMS_BQ_USAGE_WEBHOOK not set — report not sent to Teams)')
    return
  }

  // Adaptive Card Table elements (Adaptive Cards 1.5+; Teams desktop/web render these as real
  // tables with borders, not markdown-ish bullet text).
  const headerRow = (cells) => ({
    type: 'TableRow',
    cells: cells.map(text => ({ type: 'TableCell', items: [{ type: 'TextBlock', text: `**${text}**`, wrap: true }] })),
  })
  const dataRow = (cells) => ({
    type: 'TableRow',
    cells: cells.map(text => ({ type: 'TableCell', items: [{ type: 'TextBlock', text: String(text), wrap: true }] })),
  })

  const accountTable = {
    type: 'Table',
    columns: [{ width: 3 }, { width: 1 }, { width: 1 }],
    firstRowAsHeaders: false,
    rows: [
      headerRow(['Account', 'TB scanned', 'Jobs']),
      ...byAccount.map(r => dataRow([r.user_email || '(unknown)', Number(r.tb_scanned).toFixed(3), r.n_jobs])),
    ],
  }

  const tableTable = {
    type: 'Table',
    columns: [{ width: 3 }, { width: 1 }, { width: 1 }],
    firstRowAsHeaders: false,
    rows: [
      headerRow(['Table', 'GB scanned', 'Jobs']),
      ...(byTable.length
        ? byTable.map(r => dataRow([r.tbl, r.gb_share, r.n_jobs]))
        : [dataRow(['(no usage this day)', '', ''])]),
    ],
  }

  const card = {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.5',
          body: [
            { type: 'TextBlock', text: `BigQuery usage report — ${reportDate} (IST)`, weight: 'Bolder', size: 'Medium' },
            { type: 'TextBlock', text: 'By account (TB scanned)', weight: 'Bolder', spacing: 'Medium' },
            accountTable,
            { type: 'TextBlock', text: `${AUTOMATION_SA} — top ${TOP_N_TABLES} tables (${automationTB.toFixed(3)} TB total)`, weight: 'Bolder', wrap: true, spacing: 'Medium' },
            tableTable,
          ],
        },
      },
    ],
  }

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(card),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Teams webhook post failed: ${res.status} ${res.statusText} ${body.slice(0, 500)}`)
  }
  console.log('✓ Posted to Teams')
}

main().catch(err => {
  console.error('✗ BQ usage report failed:', err)
  process.exit(1)
})
