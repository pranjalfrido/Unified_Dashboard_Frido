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
