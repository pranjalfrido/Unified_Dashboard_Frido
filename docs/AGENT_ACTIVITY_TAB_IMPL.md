# Agent Activity Tab — Full Implementation Spec

> Hand this document to your teammate. Everything needed to implement, raise a PR, and merge is here.
> No prior context needed — the full file contents are included below.

---

## What This Does

Adds a **3rd sub-tab called "Agent Activity"** under the Customer section of the dashboard (alongside "Customer Intelligence" and "Customer Support"). It shows the CS KRA (Key Result Area) scorecard for all agents across Voice, Chat, ORM, and Email channels — MTD by default, respecting the shared date picker at the top.

The logic is a direct port of `cloud_run_cs_kra_report/main.py` (the daily KRA email script) into the dashboard as a live, interactive view.

---

## Files to Create / Modify

| Action | File |
|--------|------|
| **CREATE** | `frido-dashboard-01/api/agent-activity.js` |
| **CREATE** | `frido-dashboard-01/src/AgentActivityPage.jsx` |
| **MODIFY** | `frido-dashboard-01/src/App.jsx` — 7 targeted edits (exact strings given below) |
| **MODIFY** | `frido-dashboard-01/src/CustomerSupportPage.jsx` — 2 targeted edits |

---

## 1. CREATE `frido-dashboard-01/api/agent-activity.js`

Create this file at that exact path. Full contents:

```js
/* global process */
import { getBQ } from './_bq.js'

// Agent Activity KRA — MTD scores for all CS agents across Voice / Chat / ORM / Email.
// Logic mirrors cloud_run_cs_kra_report/main.py exactly.
// POST body: { start, end }  (YYYY-MM-DD strings, defaults to current MTD)

const CHANNEL_SOURCES = { Chat: ['13'], Email: ['1', '2'], ORM: ['6', '17', '18'] }
const FRT_TARGETS     = { Chat: 30, Email: 300, ORM: 300 }
const WEIGHTS = {
  Chat : { qa: 0.35, frt: 0.10, sch: 0.25, aht: 0.30 },
  Email: { qa: 0.35, frt: 0.10, sch: 0.25, aht: 0.30 },
  ORM  : { qa: 0.30, frt: 0.20, sch: 0.25, aht: 0.25 },
}
const SKIP = new Set(['test', 'test agent', 'dummy', 'myfrido service account'])

function hms(s) {
  s = Math.round(s || 0)
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

function rating(kra) {
  if (kra == null) return null
  return kra >= 110 ? 5 : kra >= 100 ? 4 : kra >= 90 ? 3 : kra >= 70 ? 2 : 1
}

function toSec(t) {
  if (!t) return 0
  const p = String(t).split(':')
  return parseInt(p[0]) * 3600 + parseInt(p[1]) * 60 + parseInt(p[2])
}

function avg(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null }

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // Default: 1st of current month → today-1
  const today = new Date()
  today.setDate(today.getDate() - 1)
  const defaultEnd   = today.toISOString().slice(0, 10)
  const defaultStart = defaultEnd.slice(0, 8) + '01'

  const start = req.body?.start || defaultStart
  const end   = req.body?.end   || defaultEnd

  const bq = getBQ()
  const run = sql => bq.query({ query: sql, location: 'asia-south1' }).then(([rows]) => rows)

  const [ticketRows, schedRows, qaRows, ozStateRows, cdrRows, apprRows] = await Promise.all([
    // Freshdesk tickets
    run(`
      SELECT agent_email, agent_name,
             CAST(ticket_source_code AS STRING) AS src,
             frt_seconds, aht_seconds
      FROM \`frido-429506.Frido_BigQuery.Frido_freshdesk_ticket_activity_metrics\`
      WHERE DATE(assigned_at_ist) BETWEEN '${start}' AND '${end}'
        AND CAST(ticket_source_code AS STRING) IN ('1','2','6','13','17','18')
        AND agent_email IS NOT NULL AND agent_email != ''
    `),
    // Schedule adherence (Freshdesk availability)
    run(`
      SELECT em, nm, SUM(avail_capped) AS avail, COUNT(*) AS working_days
      FROM (
        SELECT LOWER(TRIM(agent_email)) AS em, MAX(agent_name) AS nm, start_date,
               LEAST(SUM(CASE WHEN LOWER(status_name) LIKE '%available%'
                         THEN CAST(duration_seconds AS FLOAT64) ELSE 0 END), 28800) AS avail_capped
        FROM \`frido-429506.Frido_BigQuery.Frido_freshdesk_agent_activity\`
        WHERE start_date BETWEEN '${start}' AND '${end}'
          AND agent_email IS NOT NULL AND agent_email != ''
        GROUP BY LOWER(TRIM(agent_email)), start_date
      )
      GROUP BY em, nm
    `),
    // QA scores
    run(`
      SELECT Associate_Mail_Id, Associate_Name, Final_Score
      FROM \`frido-429506.Frido_BigQuery.Frido_CS_Audit_Data\`
      WHERE Associate_Name IS NOT NULL AND Final_Score IS NOT NULL
    `),
    // Ozonetel agent state (Voice schedule)
    run(`
      SELECT agent_name, call_date, mode_type,
             total_login_duration, total_idle_time, total_busy_time,
             total_pause_time, total_wrapup_time
      FROM \`frido-429506.frido_big_query.frido_ozonetel_agent_state_summary\`
      WHERE call_date BETWEEN '${start}' AND '${end}'
        AND agent_name IS NOT NULL AND agent_name != ''
    `),
    // Ozonetel CDR (Voice AHT)
    run(`
      SELECT agent_name, call_date, status, handling_time, talk_time
      FROM \`frido-429506.frido_big_query.frido_ozonetel_cdr_detailed\`
      WHERE call_date BETWEEN '${start}' AND '${end}'
        AND agent_name IS NOT NULL AND agent_name != ''
    `),
    // Approved Non-Available
    run(`
      SELECT Agent_Name, Approved_hours, Date
      FROM \`frido-429506.sharepoint_to_gcp.Sharepoint_To_GCP__Customer_Support_Team__CS_Approved_Non_Available\`
      WHERE Date IS NOT NULL AND Date != ''
        AND (
          CASE
            WHEN REGEXP_CONTAINS(Date, r'^\\d{2}/\\d{2}/\\d{4}$') THEN PARSE_DATE('%d/%m/%Y', Date)
            WHEN REGEXP_CONTAINS(Date, r'^\\d{4}-\\d{2}-\\d{2}$') THEN PARSE_DATE('%Y-%m-%d', Date)
            ELSE NULL
          END
        ) BETWEEN DATE('${start}') AND DATE('${end}')
    `),
  ])

  // ── QA maps ──────────────────────────────────────────────────────────────────
  const qaByEmail = {}
  const qaByName  = {}
  for (const r of qaRows) {
    const em = String(r.Associate_Mail_Id || '').trim().toLowerCase()
    const nm = String(r.Associate_Name || '').trim()
    let sc
    try { sc = parseFloat(String(r.Final_Score).replace('%', '').trim()) } catch { continue }
    if (isNaN(sc)) continue
    if (em && em !== 'nan') {
      if (!qaByEmail[em]) qaByEmail[em] = { name: nm, scores: [] }
      qaByEmail[em].scores.push(sc)
    }
    if (nm && nm !== 'nan') {
      const key = nm.toLowerCase()
      if (!qaByName[key]) qaByName[key] = { name: nm, scores: [] }
      qaByName[key].scores.push(sc)
    }
  }

  // ── Approved non-available ────────────────────────────────────────────────────
  const approved = {}
  for (const r of apprRows) {
    const nm = String(r.Agent_Name || '').trim()
    const h  = r.Approved_hours || '00:00:00'
    const p  = String(h).split(':')
    const sec = parseInt(p[0]) * 3600 + parseInt(p[1]) * 60 + parseInt(p[2])
    approved[nm.toLowerCase()] = (approved[nm.toLowerCase()] || 0) + sec
  }

  // ── Freshdesk agents ─────────────────────────────────────────────────────────
  const agents = {}
  for (const r of ticketRows) {
    const em = String(r.agent_email).trim().toLowerCase()
    if (!agents[em]) agents[em] = {
      name: r.agent_name, counts: { Chat: 0, Email: 0, ORM: 0 },
      frt: { Chat: [], Email: [], ORM: [] }, aht: { Chat: [], Email: [], ORM: [] }, total: 0,
    }
    for (const [ch, srcs] of Object.entries(CHANNEL_SOURCES)) {
      if (srcs.includes(r.src)) {
        agents[em].counts[ch]++
        agents[em].total++
        if (r.frt_seconds != null) agents[em].frt[ch].push(Number(r.frt_seconds))
        if (r.aht_seconds != null) agents[em].aht[ch].push(Number(r.aht_seconds))
        break
      }
    }
  }

  const sched = {}
  for (const r of schedRows) {
    sched[r.em] = { name: r.nm, avail: Number(r.avail || 0), days: Number(r.working_days || 1) }
  }

  // ── Build Freshdesk KRA rows ──────────────────────────────────────────────────
  const fdRows = []
  const allFdKeys = new Set([...Object.keys(agents), ...Object.keys(sched), ...Object.keys(qaByEmail)])
  for (const em of allFdKeys) {
    const ag = agents[em] || {}
    const sc = sched[em]  || {}
    const qd = qaByEmail[em] || {}
    const name = (ag.name || sc.name || qd.name || em || '').trim()
    if (SKIP.has(name.toLowerCase())) continue

    const total = ag.total || 0
    const dom   = ag.counts ? Object.entries(ag.counts).sort((a, b) => b[1] - a[1])[0][0] : 'Email'
    const w     = WEIGHTS[dom]

    const qaScores = qd.scores || []
    const qaAvg    = qaScores.length ? avg(qaScores) : null
    const qaKra    = qaAvg != null ? round2(qaAvg / 95 * 100) : null
    const qaCont   = qaKra != null ? round2(qaKra * w.qa) : null

    const frtAll   = Object.entries(ag.frt || {}).flatMap(([ch, arr]) => arr.map(f => ({ f, ch })))
    const frtMet   = frtAll.filter(({ f, ch }) => f <= FRT_TARGETS[ch]).length
    const frtAdh   = frtAll.length > 0 ? round2(frtMet / frtAll.length * 100) : null
    const frtKra   = frtAdh != null ? round2(frtAdh / 95 * 100) : null
    const frtCont  = frtKra != null ? round2(frtKra * w.frt) : null

    const ahtAll   = Object.values(ag.aht || {}).flat()
    const ahtMet   = ahtAll.filter(x => x <= 300).length
    const ahtAdh   = total > 0 ? round2(ahtMet / total * 100) : null
    const ahtKra   = ahtAdh != null ? round2(ahtAdh / 95 * 100) : null
    const ahtCont  = ahtKra != null ? round2(ahtKra * w.aht) : null

    const availS   = sc.avail || 0
    const daysCount = sc.days || 1
    const apprS    = approved[name.toLowerCase()] || 0
    const prodS    = availS + apprS
    const schedS   = daysCount * 28800
    const schAdh   = schedS > 0 ? round2(prodS / schedS * 100) : null
    const schKra   = schAdh != null ? round2(schAdh / 95 * 100) : null
    const schCont  = schKra != null ? round2(schKra * w.sch) : null

    const kra = calcKra([qaKra && [qaKra, w.qa], frtKra && [frtKra, w.frt], schKra && [schKra, w.sch], ahtKra && [ahtKra, w.aht]])

    fdRows.push({
      name, channel: dom, period: `${start} to ${end}`, totalTickets: total,
      qa: { avg: qaAvg, kra: qaKra, weight: Math.round(w.qa * 100), contribution: qaCont },
      frt: { replied: frtAll.length, met: frtMet, adherence: frtAdh, kra: frtKra, weight: Math.round(w.frt * 100), contribution: frtCont },
      aht: { met: ahtMet, adherence: ahtAdh, kra: ahtKra, weight: Math.round(w.aht * 100), contribution: ahtCont },
      sch: { availSec: Math.round(availS), apprSec: Math.round(apprS), prodSec: Math.round(prodS), adherence: schAdh, kra: schKra, weight: Math.round(w.sch * 100), contribution: schCont },
      kraScore: kra, kraRating: rating(kra),
    })
  }
  fdRows.sort((a, b) => (b.kraScore || 0) - (a.kraScore || 0))

  // ── Ozonetel Voice KRA ───────────────────────────────────────────────────────
  const ozAgg = {}
  for (const r of ozStateRows) {
    const key = String(r.agent_name).trim().toLowerCase()
    if (!ozAgg[key]) ozAgg[key] = { name: String(r.agent_name).trim(), busy: 0, idle: 0, wrapup: 0, login: 0, days: new Set() }
    ozAgg[key].busy   += toSec(r.total_busy_time)
    ozAgg[key].idle   += toSec(r.total_idle_time)
    ozAgg[key].wrapup += toSec(r.total_wrapup_time)
    ozAgg[key].login  += toSec(r.total_login_duration)
    ozAgg[key].days.add(String(r.call_date))
  }

  const ozAht = {}
  for (const r of cdrRows) {
    const key = String(r.agent_name).trim().toLowerCase()
    if (!ozAht[key]) ozAht[key] = { name: String(r.agent_name).trim(), total: 0, answered: 0, ahtSum: 0, ahtCount: 0 }
    ozAht[key].total++
    if (r.status === 'Answered') {
      ozAht[key].answered++
      const h = r.handling_time || '00:00:00'
      ozAht[key].ahtSum   += toSec(h)
      ozAht[key].ahtCount++
    }
  }

  const voiceRows = []
  for (const key of new Set([...Object.keys(ozAgg), ...Object.keys(ozAht)])) {
    const sd  = ozAgg[key] || {}
    const ad  = ozAht[key] || {}
    const qd  = qaByName[key] || {}
    const name = (sd.name || ad.name || key || '').trim()
    if (SKIP.has(name.toLowerCase())) continue

    const qaScores = qd.scores || []
    const qaAvg    = qaScores.length ? avg(qaScores) : null
    const qaKra    = qaAvg != null ? round2(qaAvg / 95 * 100) : null
    const qaCont   = qaKra != null ? round2(qaKra * 0.35) : null

    const b = sd.busy || 0; const i = sd.idle || 0; const w = sd.wrapup || 0; const l = sd.login || 0
    const daysOz = sd.days ? sd.days.size || 1 : 1
    const prodS  = b + i + w
    const schedS = daysOz * 28800
    const schAdh = schedS > 0 ? round2(prodS / schedS * 100) : null
    const schKra = schAdh != null ? round2(schAdh / 95 * 100) : null
    const schCont= schKra != null ? round2(schKra * 0.30) : null

    const answered = ad.answered || 0
    const avgAht   = ad.ahtCount > 0 ? Math.round(ad.ahtSum / ad.ahtCount) : 0
    const ahtKra   = avgAht > 0 ? round2(300 / avgAht * 100) : null
    const ahtCont  = ahtKra != null ? round2(ahtKra * 0.35) : null

    const kra = calcKra([qaKra && [qaKra, 0.35], schKra && [schKra, 0.30], ahtKra && [ahtKra, 0.35]])

    voiceRows.push({
      name, channel: 'Voice', period: `${start} to ${end}`,
      qa: { avg: qaAvg, kra: qaKra, weight: 35, contribution: qaCont },
      sch: { loginSec: Math.round(l), busySec: Math.round(b), idleSec: Math.round(i), wrapupSec: Math.round(w), prodSec: Math.round(prodS), adherence: schAdh, kra: schKra, weight: 30, contribution: schCont },
      aht: { totalCalls: ad.total || 0, answered, avgSec: avgAht, avgHms: hms(avgAht), kra: ahtKra, weight: 35, contribution: ahtCont },
      kraScore: kra, kraRating: rating(kra),
    })
  }
  voiceRows.sort((a, b) => (b.kraScore || 0) - (a.kraScore || 0))

  res.setHeader('Cache-Control', 'no-store')
  return res.status(200).json({
    period: { start, end },
    voice: voiceRows,
    chat:  fdRows.filter(r => r.channel === 'Chat'),
    orm:   fdRows.filter(r => r.channel === 'ORM'),
    email: fdRows.filter(r => r.channel === 'Email'),
  })
}

function round2(n) { return Math.round(n * 100) / 100 }

function calcKra(pairs) {
  const have = (pairs || []).filter(Boolean)
  if (!have.length) return null
  const tw = have.reduce((s, [, w]) => s + w, 0)
  return round2(have.reduce((s, [score, w]) => s + score * (w / tw), 0))
}
```

---

## 2. CREATE `frido-dashboard-01/src/AgentActivityPage.jsx`

Create this file at that exact path. Full contents:

```jsx
import { useState, useEffect, useCallback } from 'react'
import { C } from './utils.js'
import { authFetch } from './authFetch.js'

const API = import.meta.env.VITE_API_URL || ''

// ── formatters ────────────────────────────────────────────────────────────────
const fmtPct  = n => n != null ? `${n.toFixed(1)}%`  : '—'
const fmt2    = n => n != null ? n.toFixed(2)         : '—'
const secToHm = s => { if (!s) return '0h 0m'; const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return `${h}h ${m}m` }

// ── KRA colour (matches the email report exactly) ─────────────────────────────
function kraColor(kra) {
  if (kra == null) return C.t3
  if (kra >= 100) return '#1E6B3C'
  if (kra >= 90)  return '#2E86AB'
  if (kra >= 70)  return '#F4A261'
  return '#D62828'
}

// ── Channel accent colours ────────────────────────────────────────────────────
const CH_COLOR = { Voice: '#1F3864', Chat: '#1E6B3C', ORM: '#7B4F00', Email: '#B8450A' }
const CH_BG    = { Voice: '#E8EDF5', Chat: '#E2EFDA', ORM: '#FFF3CD', Email: '#FCE4D6' }

// ── Small building blocks ─────────────────────────────────────────────────────
function ChannelChip({ ch }) {
  return (
    <span style={{
      background: CH_BG[ch] || C.acl, color: CH_COLOR[ch] || C.acd,
      borderRadius: 4, padding: '2px 8px', fontSize: 11, fontWeight: 700,
    }}>
      {ch}
    </span>
  )
}

function KraBadge({ score }) {
  if (score == null) return <span style={{ color: C.t3, fontSize: 12 }}>—</span>
  return (
    <span style={{
      background: kraColor(score), color: '#fff', borderRadius: 5,
      padding: '3px 9px', fontSize: 12, fontWeight: 700, display: 'inline-block',
    }}>
      {score.toFixed(1)}%
    </span>
  )
}

function RatingStars({ r }) {
  if (r == null) return <span style={{ color: C.t3 }}>—</span>
  return <span style={{ color: '#E8A020', fontSize: 13, letterSpacing: 1 }}>{'★'.repeat(r)}{'☆'.repeat(5 - r)}</span>
}

// ── Expandable detail panel (shown below a row on click) ──────────────────────
function MetricGroup({ label, color, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 6 }}>
        {label}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {children}
      </div>
    </div>
  )
}

function Cell({ label, value }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '7px 10px', background: C.bg, borderRadius: 6, minWidth: 88 }}>
      <span style={{ fontSize: 10, color: C.t3, textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: C.t1 }}>{value}</span>
    </div>
  )
}

function DetailPanel({ row }) {
  const isVoice = row.channel === 'Voice'
  return (
    <div style={{ padding: '12px 14px 14px', background: C.ach, borderTop: `1px solid ${C.border}` }}>
      <MetricGroup label={`QA — Weight ${row.qa.weight}%`} color="#1E6B3C">
        <Cell label="Avg Score"    value={fmtPct(row.qa.avg)} />
        <Cell label="KRA Score"    value={fmtPct(row.qa.kra)} />
        <Cell label="Contribution" value={fmt2(row.qa.contribution)} />
      </MetricGroup>

      <MetricGroup label={`Schedule — Weight ${row.sch.weight}%`} color="#4B1E6B">
        {isVoice ? (
          <>
            <Cell label="Busy"    value={secToHm(row.sch.busySec)} />
            <Cell label="Idle"    value={secToHm(row.sch.idleSec)} />
            <Cell label="Wrapup"  value={secToHm(row.sch.wrapupSec)} />
            <Cell label="Login"   value={secToHm(row.sch.loginSec)} />
          </>
        ) : (
          <>
            <Cell label="Available"   value={secToHm(row.sch.availSec)} />
            <Cell label="Approved N/A" value={secToHm(row.sch.apprSec)} />
          </>
        )}
        <Cell label="Productive"  value={secToHm(row.sch.prodSec)} />
        <Cell label="Adherence"   value={fmtPct(row.sch.adherence)} />
        <Cell label="KRA Score"   value={fmtPct(row.sch.kra)} />
        <Cell label="Contribution" value={fmt2(row.sch.contribution)} />
      </MetricGroup>

      <MetricGroup label={`AHT — Weight ${row.aht.weight}%`} color="#1F4E79">
        {isVoice ? (
          <>
            <Cell label="Total Calls" value={row.aht.totalCalls} />
            <Cell label="Answered"    value={row.aht.answered} />
            <Cell label="Avg AHT"     value={row.aht.avgHms || '—'} />
          </>
        ) : (
          <>
            <Cell label="Tickets"     value={row.totalTickets} />
            <Cell label="Met ≤300s"   value={row.aht.met} />
            <Cell label="Adherence"   value={fmtPct(row.aht.adherence)} />
          </>
        )}
        <Cell label="KRA Score"    value={fmtPct(row.aht.kra)} />
        <Cell label="Contribution" value={fmt2(row.aht.contribution)} />
      </MetricGroup>

      {!isVoice && (
        <MetricGroup label={`FRT — Weight ${row.frt.weight}%`} color="#B8450A">
          <Cell label="Replied"      value={row.frt.replied} />
          <Cell label="Met Target"   value={row.frt.met} />
          <Cell label="Adherence"    value={fmtPct(row.frt.adherence)} />
          <Cell label="KRA Score"    value={fmtPct(row.frt.kra)} />
          <Cell label="Contribution" value={fmt2(row.frt.contribution)} />
        </MetricGroup>
      )}
    </div>
  )
}

// ── Per-channel table ─────────────────────────────────────────────────────────
const TH = { padding: '10px 12px', fontSize: 11, fontWeight: 700, color: C.t1, textTransform: 'uppercase', letterSpacing: '.07em', whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border2}`, position: 'sticky', top: 0, zIndex: 1, background: C.card }
const TD = { padding: '10px 12px', fontSize: 13, borderTop: `1px solid ${C.border}`, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', verticalAlign: 'middle' }

function ChannelTable({ rows, channel }) {
  const [expanded, setExpanded] = useState(null)

  if (!rows.length) return (
    <div style={{ padding: '20px 16px', color: C.t3, fontSize: 13 }}>No data for {channel} in this period.</div>
  )

  const isVoice = channel === 'Voice'

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th style={{ ...TH, textAlign: 'left', minWidth: 160 }}>Agent</th>
            <th style={{ ...TH, textAlign: 'center' }}>Ch</th>
            <th style={{ ...TH, textAlign: 'right' }}>QA %</th>
            <th style={{ ...TH, textAlign: 'right' }}>Sch %</th>
            <th style={{ ...TH, textAlign: 'right' }}>{isVoice ? 'Avg AHT' : 'AHT %'}</th>
            {!isVoice && <th style={{ ...TH, textAlign: 'right' }}>FRT %</th>}
            <th style={{ ...TH, textAlign: 'center' }}>KRA Score</th>
            <th style={{ ...TH, textAlign: 'center' }}>Rating</th>
            <th style={{ ...TH, textAlign: 'center', width: 32 }} />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const open = expanded === i
            const bg = open ? C.acl : i % 2 === 0 ? C.card : C.bg
            return [
              <tr key={i} onClick={() => setExpanded(open ? null : i)}
                style={{ background: bg, cursor: 'pointer' }}>
                <td style={{ ...TD, fontWeight: 600, color: C.t1 }}>
                  <span style={{ display: 'inline-block', width: 20, color: C.t3, fontWeight: 500, fontSize: 11 }}>{i + 1}</span>
                  {row.name}
                </td>
                <td style={{ ...TD, textAlign: 'center' }}><ChannelChip ch={row.channel} /></td>
                <td style={{ ...TD, textAlign: 'right', color: C.t2 }}>{fmtPct(row.qa?.avg)}</td>
                <td style={{ ...TD, textAlign: 'right', color: C.t2 }}>{fmtPct(row.sch?.adherence)}</td>
                <td style={{ ...TD, textAlign: 'right', color: C.t2 }}>
                  {isVoice ? (row.aht?.avgHms || '—') : fmtPct(row.aht?.adherence)}
                </td>
                {!isVoice && <td style={{ ...TD, textAlign: 'right', color: C.t2 }}>{fmtPct(row.frt?.adherence)}</td>}
                <td style={{ ...TD, textAlign: 'center' }}><KraBadge score={row.kraScore} /></td>
                <td style={{ ...TD, textAlign: 'center' }}><RatingStars r={row.kraRating} /></td>
                <td style={{ ...TD, textAlign: 'center', color: C.t3, fontSize: 11 }}>{open ? '▲' : '▼'}</td>
              </tr>,
              open && (
                <tr key={`d${i}`}>
                  <td colSpan={isVoice ? 8 : 9} style={{ padding: 0 }}>
                    <DetailPanel row={row} />
                  </td>
                </tr>
              ),
            ]
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Colour legend ─────────────────────────────────────────────────────────────
function Legend() {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', padding: '10px 2px 2px' }}>
      {[
        { color: '#1E6B3C', label: '≥ 100%  (Rating 4–5)' },
        { color: '#2E86AB', label: '90–99%  (Rating 3)' },
        { color: '#F4A261', label: '70–89%  (Rating 2)' },
        { color: '#D62828', label: '< 70%  (Rating 1)' },
      ].map(({ color, label }) => (
        <span key={color} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: C.t3 }}>
          <span style={{ width: 10, height: 10, background: color, borderRadius: 2, flexShrink: 0 }} />
          {label}
        </span>
      ))}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
const CHANNELS = ['Voice', 'Chat', 'ORM', 'Email']

export default function AgentActivityPage({ dateRange, refreshTick = 0 }) {
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState(null)
  const [activeTab, setActiveTab] = useState('Voice')

  const load = useCallback(() => {
    const ctl = new AbortController()
    setLoading(true); setError(null)
    authFetch(`${API}/api/agent-activity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctl.signal,
      body: JSON.stringify(dateRange?.start ? { start: dateRange.start, end: dateRange.end } : {}),
    })
      .then(async r => {
        const text = await r.text()
        let j = null
        try { j = text ? JSON.parse(text) : null } catch { /* ignore */ }
        if (!r.ok || !j) throw new Error(j?.error || `API returned ${r.status}`)
        return j
      })
      .then(j => setData(j))
      .catch(e => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => setLoading(false))
    return () => ctl.abort()
  }, [dateRange?.start, dateRange?.end])

  useEffect(() => load(), [load, refreshTick])

  const counts = data ? { Voice: data.voice?.length || 0, Chat: data.chat?.length || 0, ORM: data.orm?.length || 0, Email: data.email?.length || 0 } : {}
  const rows   = data ? (data[activeTab.toLowerCase()] || []) : []

  return (
    <div style={{ padding: '16px', maxWidth: 960, margin: '0 auto' }}>

      {/* Period + weights note */}
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: C.r.lg, padding: '10px 16px', marginBottom: 14, boxShadow: C.sh1 }}>
        {data?.period && (
          <div style={{ fontSize: 12, color: C.t3, marginBottom: 4 }}>
            Period: <strong style={{ color: C.t2 }}>{data.period.start}</strong> → <strong style={{ color: C.t2 }}>{data.period.end}</strong>
          </div>
        )}
        <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.75 }}>
          <strong>KRA weights —</strong>{' '}
          Voice: QA 35% · Schedule 30% · AHT 35%{' '}·{' '}
          Chat/Email: QA 35% · FRT 10% · Schedule 25% · AHT 30%{' '}·{' '}
          ORM: QA 30% · FRT 20% · Schedule 25% · AHT 25%
        </div>
      </div>

      {/* Channel switcher */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {CHANNELS.map(ch => {
          const active = ch === activeTab
          return (
            <button key={ch} onClick={() => setActiveTab(ch)}
              style={{
                padding: '6px 14px', borderRadius: 20, cursor: 'pointer',
                border: `1px solid ${active ? CH_COLOR[ch] : C.border2}`,
                background: active ? CH_COLOR[ch] : C.card,
                color: active ? '#fff' : C.t2,
                fontWeight: active ? 700 : 500, fontSize: 13,
                transition: 'background 0.15s, color 0.15s',
              }}>
              {ch}
              {counts[ch] != null && (
                <span style={{ marginLeft: 5, fontSize: 11, opacity: 0.75 }}>({counts[ch]})</span>
              )}
            </button>
          )
        })}
      </div>

      {/* Table card */}
      <div style={{ background: C.card, borderRadius: C.r.lg, boxShadow: C.sh1, overflow: 'hidden', border: `1px solid ${C.border}` }}>
        {/* Card header */}
        <div style={{ background: C.ach, padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: `1px solid ${C.border}` }}>
          <span style={{ width: 4, height: 18, borderRadius: 2, background: C.acd, flexShrink: 0 }} />
          <span style={{ fontSize: 13, fontWeight: 800, color: C.t1, textTransform: 'uppercase', letterSpacing: '.08em' }}>
            {activeTab} Channel — KRA Scorecard
          </span>
          {data && <span style={{ marginLeft: 'auto', fontSize: 11, color: C.t3 }}>Sorted by KRA score</span>}
        </div>

        {loading && (
          <div style={{ padding: 40, textAlign: 'center', color: C.t3, fontSize: 13 }}>Loading KRA data…</div>
        )}
        {error && !loading && (
          <div style={{ padding: 20, color: '#D62828', fontSize: 13, lineHeight: 1.6 }}>
            <strong>Error:</strong> {error}
          </div>
        )}
        {!loading && !error && data && <ChannelTable rows={rows} channel={activeTab} />}
      </div>

      {/* Legend */}
      <Legend />

      {!loading && !error && data && rows.length > 0 && (
        <div style={{ marginTop: 6, fontSize: 11, color: C.t3 }}>
          Click a row to expand the full breakdown: QA · Schedule · AHT{activeTab !== 'Voice' ? ' · FRT' : ''}.
        </div>
      )}
    </div>
  )
}
```

---

## 3. MODIFY `frido-dashboard-01/src/App.jsx` — 6 exact edits

Apply each edit in order using find-and-replace on the **exact** strings shown.

---

### Edit 1 — Add import (after the CustomerSupportPage import line)

**Find:**
```js
import CustomerSupportPage, { ExportMenu as CsExportMenu } from './CustomerSupportPage.jsx'
```

**Replace with:**
```js
import CustomerSupportPage, { ExportMenu as CsExportMenu } from './CustomerSupportPage.jsx'
import AgentActivityPage from './AgentActivityPage.jsx'
```

---

### Edit 2 — Add "Agent Activity" to the sidebar flyout sub-tabs

**Find:**
```js
          const hasIntel = !allowedTabs || allowedTabs.includes('customer')
          const hasSupport = !allowedTabs || allowedTabs.includes('customer:support')
          const cusSubTabs = [
            ...(hasIntel ? [{ id: 'customer', label: 'Customer Intelligence' }] : []),
            ...(hasSupport ? [{ id: 'customer-support', label: 'Customer Support' }] : []),
          ]
          const defaultCusPage = hasIntel ? 'customer' : 'customer-support'
          const cusActive = page === 'customer' || page === 'customer-support'
```

**Replace with:**
```js
          const hasIntel = !allowedTabs || allowedTabs.includes('customer')
          const hasSupport = !allowedTabs || allowedTabs.includes('customer:support')
          const cusSubTabs = [
            ...(hasIntel ? [{ id: 'customer', label: 'Customer Intelligence' }] : []),
            ...(hasSupport ? [{ id: 'customer-support', label: 'Customer Support' }] : []),
            ...(hasSupport ? [{ id: 'agent-activity', label: 'Agent Activity' }] : []),
          ]
          const defaultCusPage = hasIntel ? 'customer' : 'customer-support'
          const cusActive = page === 'customer' || page === 'customer-support' || page === 'agent-activity'
```

---

### Edit 3 — Keep sidebar "Customer" item highlighted when on agent-activity

**Find:**
```js
  const active = page === 'logistics-cost' || page === 'cn-received' ? 'logistics' : page === 'customer-support' ? 'customer' : page
```

**Replace with:**
```js
  const active = page === 'logistics-cost' || page === 'cn-received' ? 'logistics' : page === 'customer-support' || page === 'agent-activity' ? 'customer' : page
```

---

### Edit 4 — Add "Agent Activity" to the header underline sub-tabs

**Find:**
```js
    if (page === 'customer' || page === 'customer-support') {
      // CUSTOMER_MASTER_PLAN.md Part B §B3: Intelligence | Support underline tabs and, on Intelligence,
      // the slim second row of sub-tabs. Date range as a pill; Refresh / Export in "⋯".
      const hasIntel = !allowedTabs || allowedTabs.includes('customer')
      const hasSupport = !allowedTabs || allowedTabs.includes('customer:support')
      const subTabs = [hasIntel && { id: 'customer', label: 'Intelligence' }, hasSupport && { id: 'customer-support', label: 'Support' }].filter(Boolean)
```

**Replace with:**
```js
    if (page === 'customer' || page === 'customer-support' || page === 'agent-activity') {
      // CUSTOMER_MASTER_PLAN.md Part B §B3: Intelligence | Support underline tabs and, on Intelligence,
      // the slim second row of sub-tabs. Date range as a pill; Refresh / Export in "⋯".
      const hasIntel = !allowedTabs || allowedTabs.includes('customer')
      const hasSupport = !allowedTabs || allowedTabs.includes('customer:support')
      const subTabs = [hasIntel && { id: 'customer', label: 'Intelligence' }, hasSupport && { id: 'customer-support', label: 'Support' }, hasSupport && { id: 'agent-activity', label: 'Agent Activity' }].filter(Boolean)
```

---

### Edit 5 — Header title + menu items for agent-activity page

**Find:**
```js
      const intel = page === 'customer'
      const sub2 = [{ id: 'overview', label: 'Overview' }, { id: 'trends', label: 'Acquisition' }, { id: 'cohort', label: 'Retention' }, { id: 'purchase', label: 'Behaviour' }, { id: 'rfm', label: 'Segments' }, { id: 'spend', label: 'Discounts' }]
      const items = intel ? [{ id: 'refresh', label: 'Refresh data', onSelect: onCustRefresh }]
        : [{ id: 'refresh', label: 'Refresh data', onSelect: onCsRefresh },
          ...(csExport && !csExport.busy && csExport.items?.length ? [{ id: 'exp-all', label: 'Export all detailed KPIs (CSV)', onSelect: () => csExport.run('all') }] : [])]
      return H({ title: 'Customers',
        date: intel ? datePill(filters, setFilters, onCustRefresh, loading) : csRange && datePill(csRange, setCsRange, onCsRefresh),
        menu: { items, title: intel ? 'Customers · Intelligence' : 'Customers · Support' },
        subTabs: subTabs.length > 1 ? subTabs : null, activeSub: page, onSub: setPage,
        subTabs2: intel ? sub2 : null, activeSub2: customerTab, onSub2: setCustomerTab, subTabs2Scroll: true })
```

**Replace with:**
```js
      const intel = page === 'customer'
      const agentAct = page === 'agent-activity'
      const sub2 = [{ id: 'overview', label: 'Overview' }, { id: 'trends', label: 'Acquisition' }, { id: 'cohort', label: 'Retention' }, { id: 'purchase', label: 'Behaviour' }, { id: 'rfm', label: 'Segments' }, { id: 'spend', label: 'Discounts' }]
      const items = intel ? [{ id: 'refresh', label: 'Refresh data', onSelect: onCustRefresh }]
        : agentAct ? [{ id: 'refresh', label: 'Refresh data', onSelect: onCsRefresh }]
        : [{ id: 'refresh', label: 'Refresh data', onSelect: onCsRefresh },
          ...(csExport && !csExport.busy && csExport.items?.length ? [{ id: 'exp-all', label: 'Export all detailed KPIs (CSV)', onSelect: () => csExport.run('all') }] : [])]
      const pageTitle = intel ? 'Customers · Intelligence' : agentAct ? 'Customers · Agent Activity' : 'Customers · Support'
      return H({ title: 'Customers',
        date: intel ? datePill(filters, setFilters, onCustRefresh, loading) : csRange && datePill(csRange, setCsRange, onCsRefresh),
        menu: { items, title: pageTitle },
        subTabs: subTabs.length > 1 ? subTabs : null, activeSub: page, onSub: setPage,
        subTabs2: intel ? sub2 : null, activeSub2: customerTab, onSub2: setCustomerTab, subTabs2Scroll: true })
```

---

### Edit 6 — Access check + page render

**Find:**
```js
      page === 'customer-support' ? (!allowedTabs || allowedTabs.includes('customer:support')) :
```

**Replace with:**
```js
      page === 'customer-support' ? (!allowedTabs || allowedTabs.includes('customer:support')) :
      page === 'agent-activity' ? (!allowedTabs || allowedTabs.includes('customer:support')) :
```

Then, separately, **find** the customer-support render block:

```js
          {page === 'customer-support' && (!allowedTabs || allowedTabs.includes('customer:support')) && (
            <div className="page-scroll" style={{ padding: 0 }}>
              <CustomerSupportPage dateRange={csRange} refreshTick={csRefresh} onExportReady={setCsExport} onNavigate={dest => (dest === 'returns' ? goTo('sales', 'shopify', 'return_analysis') : setPage('logistics'))} />
            </div>
          )}
          {page === 'documents' && (
```

**Replace with:**
```js
          {page === 'customer-support' && (!allowedTabs || allowedTabs.includes('customer:support')) && (
            <div className="page-scroll" style={{ padding: 0 }}>
              <CustomerSupportPage dateRange={csRange} refreshTick={csRefresh} onExportReady={setCsExport} onNavigate={dest => (dest === 'returns' ? goTo('sales', 'shopify', 'return_analysis') : setPage('logistics'))} onAgentActivity={() => setPage('agent-activity')} />
            </div>
          )}
          {page === 'agent-activity' && (!allowedTabs || allowedTabs.includes('customer:support')) && (
            <div className="page-scroll">
              <AgentActivityPage dateRange={csRange} refreshTick={csRefresh} />
            </div>
          )}
          {page === 'documents' && (
```

---

## 4. MODIFY `frido-dashboard-01/src/CustomerSupportPage.jsx` — 2 edits

This adds an **"Agent Activity →"** hyperlink button in the Customer Support page header — same `tool-btn` style as the "Return Analysis" button in the Sales tab. Clicking it navigates directly to the Agent Activity tab.

---

### Edit A — Add `onAgentActivity` prop to the component signature

**Find:**
```js
export default function CustomerSupportPage({ dateRange, refreshTick = 0, onExportReady, onNavigate }) {
```

**Replace with:**
```js
export default function CustomerSupportPage({ dateRange, refreshTick = 0, onExportReady, onNavigate, onAgentActivity }) {
```

---

### Edit B — Add the button next to the Daily / Weekly / Monthly switcher

**Find:**
```jsx
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 4, background: C.card, padding: 4, borderRadius: 24, boxShadow: C.sh1 }}>
            {GRAINS.map(x => <button key={x.id} style={{ ...btn(grain === x.id), border: 'none' }} onClick={() => setGrain(x.id)}>{x.label}</button>)}
          </div>
        </div>
```

**Replace with:**
```jsx
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 4, background: C.card, padding: 4, borderRadius: 24, boxShadow: C.sh1 }}>
            {GRAINS.map(x => <button key={x.id} style={{ ...btn(grain === x.id), border: 'none' }} onClick={() => setGrain(x.id)}>{x.label}</button>)}
          </div>
          {onAgentActivity && (
            <button className="tool-btn" onClick={onAgentActivity}>Agent Activity →</button>
          )}
        </div>
```

---

## Verification

After all edits, run:

```bash
npm run build
```

Expected: `✓ built` with no errors (warnings about chunk size are pre-existing, not from this change).

---

## Notes for the implementer

- **Permission**: The "Agent Activity" tab is gated by the same `customer:support` permission key as the existing Support tab. No new permission needed.
- **Date picker**: The page automatically inherits the shared `csRange` date range from the top bar — same as the Support tab. If no date is passed, the API defaults to 1st of current month → yesterday (MTD).
- **BQ tables used** (all in project `frido-429506`):
  - `Frido_BigQuery.Frido_freshdesk_ticket_activity_metrics`
  - `Frido_BigQuery.Frido_freshdesk_agent_activity`
  - `Frido_BigQuery.Frido_CS_Audit_Data`
  - `frido_big_query.frido_ozonetel_agent_state_summary`
  - `frido_big_query.frido_ozonetel_cdr_detailed`
  - `sharepoint_to_gcp.Sharepoint_To_GCP__Customer_Support_Team__CS_Approved_Non_Available`
- **No new env vars, no DB migrations, no new npm packages** required.
- **`api/presence.js`** does not need changes — the `titleCase` fallback already renders `agent-activity` as "Agent Activity" in the live-users tracker.
