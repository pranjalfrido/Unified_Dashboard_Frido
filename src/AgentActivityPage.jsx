import { useState, useEffect, useCallback, createContext, useContext } from 'react'
import { C } from './utils.js'
import { authFetch } from './authFetch.js'
import { useIsMobile } from './responsive/useBreakpoint.js'
import SegmentToggle from './responsive/SegmentToggle.jsx'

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

// ── Mobile context (2-col grid for DetailPanel cells) ────────────────────────
const MobileCtx = createContext(false)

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
  const mobile = useContext(MobileCtx)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '7px 10px', background: C.bg, borderRadius: 6, minWidth: mobile ? 0 : 88, flex: mobile ? '1 1 calc(50% - 3px)' : undefined }}>
      <span style={{ fontSize: 10, color: C.t3, textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: C.t1 }}>{value}</span>
    </div>
  )
}

function DetailPanel({ row }) {
  const mobile = useContext(MobileCtx)
  const isVoice = row.channel === 'Voice'
  return (
    <MobileCtx.Provider value={mobile}>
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
    </MobileCtx.Provider>
  )
}

// ── Per-channel table (desktop) ───────────────────────────────────────────────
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
const LEGEND_ITEMS = [
  { color: '#1E6B3C', label: '≥ 100%  (Rating 4–5)' },
  { color: '#2E86AB', label: '90–99%  (Rating 3)' },
  { color: '#F4A261', label: '70–89%  (Rating 2)' },
  { color: '#D62828', label: '< 70%  (Rating 1)' },
]

function Legend({ mobile = false }) {
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: mobile ? '1fr 1fr' : 'repeat(4, auto)',
      gap: mobile ? '6px 8px' : '6px 16px',
      padding: '10px 2px 2px',
    }}>
      {LEGEND_ITEMS.map(({ color, label }) => (
        <span key={color} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: C.t3 }}>
          <span style={{ width: 10, height: 10, background: color, borderRadius: 2, flexShrink: 0 }} />
          {label}
        </span>
      ))}
    </div>
  )
}

// ── Mobile agent card list ────────────────────────────────────────────────────
const PAGE_SIZE = 20

function MobileAgentList({ rows, channel }) {
  const [expanded, setExpanded] = useState(null)
  const [page, setPage] = useState(1)
  const isVoice = channel === 'Voice'
  const visible = rows.slice(0, page * PAGE_SIZE)

  if (!rows.length) return (
    <div style={{ padding: '20px 16px', color: C.t3, fontSize: 13 }}>No data for {channel} in this period.</div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 0' }}>
      {visible.map((row, i) => {
        const open = expanded === i
        return (
          <div key={i} style={{ background: C.card, borderRadius: 10, border: `1px solid ${open ? C.acd : C.border}`, overflow: 'hidden', boxShadow: open ? C.sh1 : 'none' }}>
            {/* Card header row */}
            <div onClick={() => setExpanded(open ? null : i)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', cursor: 'pointer' }}>
              {/* Rank badge */}
              <span style={{ width: 26, height: 26, borderRadius: '50%', background: C.ach, color: C.t3, fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                {i + 1}
              </span>
              {/* Name + stars + KRA badge */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: C.t1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.name}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                  <RatingStars r={row.kraRating} />
                  <ChannelChip ch={row.channel} />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                <KraBadge score={row.kraScore} />
                <span style={{ fontSize: 11, color: C.t3 }}>{open ? '▲' : '▼'}</span>
              </div>
            </div>

            {/* Summary metric tiles */}
            <div style={{ display: 'grid', gridTemplateColumns: isVoice ? 'repeat(3, 1fr)' : 'repeat(4, 1fr)', gap: 1, borderTop: `1px solid ${C.border}`, background: C.border }}>
              {[
                { label: 'QA', value: fmtPct(row.qa?.avg) },
                { label: 'Sch', value: fmtPct(row.sch?.adherence) },
                { label: isVoice ? 'AHT' : 'AHT %', value: isVoice ? (row.aht?.avgHms || '—') : fmtPct(row.aht?.adherence) },
                ...(!isVoice ? [{ label: 'FRT', value: fmtPct(row.frt?.adherence) }] : []),
              ].map(({ label, value }) => (
                <div key={label} style={{ background: C.bg, padding: '7px 6px', textAlign: 'center' }}>
                  <div style={{ fontSize: 9.5, color: C.t3, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 2 }}>{label}</div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: C.t2 }}>{value}</div>
                </div>
              ))}
            </div>

            {/* Expanded detail */}
            {open && (
              <MobileCtx.Provider value={true}>
                <DetailPanel row={row} />
              </MobileCtx.Provider>
            )}
          </div>
        )
      })}

      {visible.length < rows.length && (
        <button onClick={() => setPage(p => p + 1)}
          style={{ margin: '4px auto 0', padding: '10px 24px', borderRadius: 20, border: `1px solid ${C.border2}`, background: C.card, color: C.t2, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
          Show more ({rows.length - visible.length} remaining)
        </button>
      )}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
const CHANNELS = ['Voice', 'Chat', 'ORM', 'Email']

export default function AgentActivityPage({ dateRange, refreshTick = 0, onLoadingChange }) {
  const isMobile = useIsMobile()
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState(null)
  const [activeTab, setActiveTab] = useState('Voice')

  const setLoadingState = useCallback(v => { setLoading(v); onLoadingChange?.(v) }, [onLoadingChange])

  const load = useCallback(() => {
    const ctl = new AbortController()
    setLoadingState(true); setError(null)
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
      .finally(() => setLoadingState(false))
    return () => ctl.abort()
  }, [dateRange?.start, dateRange?.end])

  useEffect(() => load(), [load, refreshTick])

  const [search, setSearch] = useState('')

  const counts = data ? { Voice: data.voice?.length || 0, Chat: data.chat?.length || 0, ORM: data.orm?.length || 0, Email: data.email?.length || 0 } : {}
  const allRows = data ? (data[activeTab.toLowerCase()] || []) : []
  const rows    = search.trim() ? allRows.filter(r => r.name.toLowerCase().includes(search.trim().toLowerCase())) : allRows

  // ── Mobile layout ──────────────────────────────────────────────────────────
  if (isMobile) {
    return (
      <div style={{ padding: '12px', maxWidth: 960, margin: '0 auto' }}>

        {/* Period + KRA weights note */}
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: C.r.lg, padding: '10px 14px', marginBottom: 12, boxShadow: C.sh1 }}>
          {data?.period && (
            <div style={{ fontSize: 12, color: C.t3, marginBottom: 6 }}>
              Period: <strong style={{ color: C.t2 }}>{data.period.start}</strong> → <strong style={{ color: C.t2 }}>{data.period.end}</strong>
            </div>
          )}
          {/* KRA weights as a 3-row mini table */}
          <div style={{ fontSize: 11, color: C.t2 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>KRA weights</div>
            <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 11 }}>
              <tbody>
                {[
                  ['Voice', 'QA 35% · Sch 30% · AHT 35%'],
                  ['Chat / Email', 'QA 35% · FRT 10% · Sch 25% · AHT 30%'],
                  ['ORM', 'QA 30% · FRT 20% · Sch 25% · AHT 25%'],
                ].map(([ch, w]) => (
                  <tr key={ch}>
                    <td style={{ paddingRight: 8, paddingBottom: 2, color: C.t3, whiteSpace: 'nowrap', verticalAlign: 'top', fontWeight: 600 }}>{ch}</td>
                    <td style={{ paddingBottom: 2, color: C.t2 }}>{w}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Channel switcher (full-width SegmentToggle) */}
        <SegmentToggle
          options={CHANNELS.map(ch => ({ id: ch, label: counts[ch] != null ? `${ch} (${counts[ch]})` : ch }))}
          value={activeTab}
          onChange={ch => { setActiveTab(ch); setSearch('') }}
          full
          style={{ marginBottom: 10 }}
        />

        {/* Search box */}
        <div style={{ position: 'relative', marginBottom: 12 }}>
          <input
            type="text"
            placeholder="Search agent…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              width: '100%', boxSizing: 'border-box',
              padding: '10px 36px 10px 12px', fontSize: 13, borderRadius: 10,
              border: `1px solid ${C.border2}`, background: C.card, color: C.t1,
              outline: 'none', fontFamily: 'inherit', minHeight: 44,
            }}
          />
          {search && (
            <button onClick={() => setSearch('')}
              style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                background: 'none', border: 'none', cursor: 'pointer', color: C.t3, fontSize: 18, lineHeight: 1, padding: 0 }}>
              ×
            </button>
          )}
        </div>

        {/* Channel heading */}
        <div style={{ background: C.ach, borderRadius: 8, padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, border: `1px solid ${C.border}` }}>
          <span style={{ width: 4, height: 16, borderRadius: 2, background: C.acd, flexShrink: 0 }} />
          <span style={{ fontSize: 12, fontWeight: 800, color: C.t1, textTransform: 'uppercase', letterSpacing: '.07em' }}>
            {activeTab} — KRA Scorecard
          </span>
          {data && <span style={{ marginLeft: 'auto', fontSize: 11, color: C.t3 }}>By KRA score</span>}
        </div>

        {loading && (
          <div style={{ padding: 40, textAlign: 'center', color: C.t3, fontSize: 13 }}>Loading KRA data…</div>
        )}
        {error && !loading && (
          <div style={{ padding: 20, color: '#D62828', fontSize: 13, lineHeight: 1.6 }}>
            <strong>Error:</strong> {error}
          </div>
        )}
        {!loading && !error && data && <MobileAgentList rows={rows} channel={activeTab} />}

        <Legend mobile />
      </div>
    )
  }

  // ── Desktop layout (unchanged) ─────────────────────────────────────────────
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

      {/* Channel switcher + search */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        {CHANNELS.map(ch => {
          const active = ch === activeTab
          return (
            <button key={ch} onClick={() => { setActiveTab(ch); setSearch('') }}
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
        <div style={{ marginLeft: 'auto', position: 'relative' }}>
          <input
            type="text"
            placeholder="Search agent…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              padding: '5px 28px 5px 10px', fontSize: 12, borderRadius: 16,
              border: `1px solid ${C.border2}`, background: C.card, color: C.t1,
              outline: 'none', width: 160, fontFamily: 'inherit',
            }}
          />
          {search && (
            <button onClick={() => setSearch('')}
              style={{ position: 'absolute', right: 7, top: '50%', transform: 'translateY(-50%)',
                background: 'none', border: 'none', cursor: 'pointer', color: C.t3, fontSize: 14, lineHeight: 1, padding: 0 }}>
              ×
            </button>
          )}
        </div>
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
