import { useState, useEffect, useMemo } from 'react'
import { authFetch } from './authFetch.js'
import { C } from './utils.js'
import { ago, useLivePresence, presenceOf } from './presence.js'
import { initials } from './profile/profileShared.js'
import { Skeleton, CardError } from './shell/Skeleton.jsx'

const API = import.meta.env.VITE_API_URL || ''

// Deterministic accent per user (so the same person always gets the same ring colour across
// reloads), picked from the chart series palette so it stays legible in every theme.
function colorFor(id) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  const series = C.series
  return series[h % series.length]
}

const TYPE_META = {
  tab:    { label: 'Tab',    color: C.blue.tx,  bg: C.blue.bg },
  click:  { label: 'Click',  color: C.t2,       bg: C.acl },
  filter: { label: 'Filter', color: C.amber.tx, bg: C.amber.bg },
  export: { label: 'Export', color: C.green.tx, bg: C.green.bg },
  action: { label: 'Action', color: C.acd,       bg: C.acl },
  view:   { label: 'View',   color: C.t3,       bg: C.hov },
  change: { label: 'Change', color: C.amber.tx, bg: C.amber.bg },
}
const typeMeta = t => TYPE_META[t] || { label: t || 'Event', color: C.t3, bg: C.hov }

function TypeBadge({ type }) {
  const m = typeMeta(type)
  return (
    <span style={{ display: 'inline-block', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: m.color, background: m.bg, borderRadius: 5, padding: '2px 6px', flexShrink: 0 }}>
      {m.label}
    </span>
  )
}

function Avatar2({ name, uid, size = 32, online }) {
  const bg = colorFor(uid || name || '?')
  return (
    <span style={{ position: 'relative', flexShrink: 0 }}>
      <span style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size, borderRadius: '50%',
        background: `${bg}22`, color: bg, fontSize: Math.max(10, Math.round(size * 0.36)), fontWeight: 700, letterSpacing: '-.02em',
      }}>
        {initials(name)}
      </span>
      {online && (
        <span aria-hidden="true" style={{ position: 'absolute', right: -1, bottom: -1, width: 9, height: 9, borderRadius: '50%', background: C.green.tx, border: `2px solid ${C.card}` }} />
      )}
    </span>
  )
}

// KPI tile row, matching the app's established tile shape (uppercase label, big tabular number).
function Kpi({ label, value, sub }) {
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: '14px 16px', minWidth: 0 }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: C.t3, marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: C.t1, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, color: C.t3, marginTop: 4 }}>{sub}</div>}
    </div>
  )
}

// Horizontal bar breakdown (top tabs / top actions): bar length proportional to count, within
// this one row's own max — not a global scale, since each person's volume differs widely.
function BarList({ items, getLabel, max }) {
  if (!items.length) return <span style={{ fontSize: 12, color: C.t3 }}>None recorded</span>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {items.map((it, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: C.t1, width: 180, flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={getLabel(it)}>{getLabel(it)}</span>
          <span style={{ flex: 1, height: 6, background: C.hov, borderRadius: 4, overflow: 'hidden', minWidth: 40 }}>
            <span style={{ display: 'block', height: '100%', width: `${Math.max(4, (it.count / max) * 100)}%`, background: C.acc, borderRadius: 4 }} />
          </span>
          <span style={{ fontSize: 11.5, color: C.t3, fontVariantNumeric: 'tabular-nums', width: 24, textAlign: 'right', flexShrink: 0 }}>{it.count}</span>
        </div>
      ))}
    </div>
  )
}

function AccountRow({ u, presence }) {
  const [open, setOpen] = useState(false)
  const maxLabel = Math.max(1, ...u.topLabels.map(l => l.count))
  const maxPage = Math.max(1, ...u.topPages.map(p => p.count))
  const p = presenceOf(presence, u.userId)
  return (
    <>
      <tr onClick={() => setOpen(o => !o)} style={{ cursor: 'pointer', borderBottom: `1px solid ${C.border}` }}
        onMouseEnter={e => { e.currentTarget.style.background = C.hov }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
        <td style={{ padding: '10px 12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar2 name={u.name} uid={u.userId} online={!!p?.online} />
            <span style={{ fontWeight: 600, color: C.t1, fontSize: 13 }}>{u.name}</span>
          </div>
        </td>
        <td style={{ padding: '10px 12px', color: p?.online ? C.green.tx : C.t2, fontWeight: p?.online ? 700 : 400 }}>{p?.online ? 'Online now' : `${ago(u.lastEvent)} ago`}</td>
        <td style={{ padding: '10px 12px', color: C.t1, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{u.count}</td>
        <td style={{ padding: '10px 12px', color: C.t3, fontSize: 12, textAlign: 'center' }}>{open ? '▲' : '▼'}</td>
      </tr>
      {open && (
        <tr style={{ borderBottom: `1px solid ${C.border}` }}>
          <td colSpan={4} style={{ padding: '10px 16px 18px 50px', background: C.hov }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: C.t3, marginBottom: 8 }}>Top tabs</div>
                <BarList items={u.topPages} getLabel={p2 => p2.label} max={maxPage} />
              </div>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: C.t3, marginBottom: 8 }}>Top actions</div>
                <BarList items={u.topLabels} getLabel={l => l.label} max={maxLabel} />
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

const SORTS = {
  recent: (a, b) => new Date(b.lastEvent) - new Date(a.lastEvent),
  events: (a, b) => b.count - a.count,
  name: (a, b) => a.name.localeCompare(b.name),
}

function SortHeader({ label, active, onClick, align }) {
  return (
    <th style={{ padding: '8px 12px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.05em', color: active ? C.t1 : C.t3, cursor: 'pointer', userSelect: 'none', textAlign: align || 'left' }} onClick={onClick}>
      {label}{active && ' ▾'}
    </th>
  )
}

// Daily counts from the last-500-event log. Only a few real days exist until the table has been
// live a while, so this degrades to a message rather than a one-bar "chart".
function dailyTrend(recent) {
  const byDay = {}
  for (const e of recent) {
    const d = e.at.slice(0, 10)
    byDay[d] = (byDay[d] || 0) + 1
  }
  const days = Object.keys(byDay).sort()
  return days.map(d => ({ day: d, count: byDay[d] }))
}

function TrendChart({ days }) {
  if (days.length < 3) {
    return <div style={{ fontSize: 12, color: C.t3, padding: '20px 0', textAlign: 'center' }}>Not enough data yet for a trend — check back after a few more days.</div>
  }
  const max = Math.max(...days.map(d => d.count), 1)
  const w = 100 / days.length
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 70, padding: '4px 0' }}>
      {days.map(d => (
        <div key={d.day} title={`${d.day}: ${d.count} event${d.count === 1 ? '' : 's'}`} style={{ flex: `0 0 ${w}%`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
          <div style={{ width: '70%', minWidth: 4, height: `${Math.max(4, (d.count / max) * 100)}%`, background: C.acc, borderRadius: '3px 3px 0 0' }} />
        </div>
      ))}
    </div>
  )
}

export default function UsageAnalyticsPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [retryTick, setRetryTick] = useState(0)
  const [sort, setSort] = useState('recent')
  const retry = () => { setData(null); setLoading(true); setError(null); setRetryTick(t => t + 1) }
  const presence = useLivePresence(true)

  useEffect(() => {
    const ctl = new AbortController()
    authFetch(`${API}/api/track?action=summary`, { signal: ctl.signal })
      .then(async r => {
        const text = await r.text()
        let j = null
        try { j = text ? JSON.parse(text) : null } catch { /* ignore */ }
        if (!r.ok || !j) throw new Error(j?.error || `API returned ${r.status}`)
        return j
      })
      .then(j => setData({ ...j, fetchedAt: Date.now() }))
      .catch(e => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => setLoading(false))
    return () => ctl.abort()
  }, [retryTick])

  const sorted = useMemo(() => data ? [...data.summary].sort(SORTS[sort]) : [], [data, sort])

  const kpis = useMemo(() => {
    if (!data) return null
    const totalEvents = data.summary.reduce((s, u) => s + u.count, 0)
    const activeUsers = data.summary.length
    const dayMs = 24 * 60 * 60 * 1000
    const now = data.fetchedAt
    const eventsToday = data.recent.filter(e => now - new Date(e.at).getTime() < dayMs).length
    const activeToday = new Set(data.summary.filter(u => now - new Date(u.lastEvent).getTime() < dayMs).map(u => u.userId)).size
    const labelTotals = {}
    for (const u of data.summary) for (const l of u.topLabels) labelTotals[l.label] = (labelTotals[l.label] || 0) + l.count
    const top = Object.entries(labelTotals).sort((a, b) => b[1] - a[1])[0]
    return { totalEvents, activeUsers, eventsToday, activeToday, topLabel: top ? top[0] : '—' }
  }, [data])

  const trend = useMemo(() => data ? dailyTrend(data.recent) : [], [data])

  return (
    <div style={{ padding: '32px 40px', maxWidth: 1180 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.t3, letterSpacing: '.06em', textTransform: 'uppercase', marginBottom: 8 }}>Usage Analytics</div>
      <div style={{ fontSize: 13, color: C.t2, marginBottom: 24 }}>Which account used which tab, filter, export or feature — last 30 days.</div>

      {loading && (
        <>
          <Skeleton shape="tiles" tiles={4} />
          <div style={{ height: 24 }} />
          <Skeleton shape="table" rows={5} />
        </>
      )}
      {error && <CardError retry={retry} detail={error} text="Couldn't load usage analytics" />}

      {!loading && !error && data && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12, marginBottom: 24 }}>
            <Kpi label="Events (30d)" value={kpis.totalEvents.toLocaleString()} />
            <Kpi label="Active accounts (30d)" value={kpis.activeUsers} />
            <Kpi label="Events today" value={kpis.eventsToday} sub={`${kpis.activeToday} account${kpis.activeToday === 1 ? '' : 's'} active today`} />
            <Kpi label="Most-used feature" value={<span style={{ fontSize: 16 }}>{kpis.topLabel}</span>} />
          </div>

          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: '14px 16px', marginBottom: 24 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: C.t3, marginBottom: 4 }}>Activity trend</div>
            <TrendChart days={trend} />
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.07em', color: C.t3, marginBottom: 10 }}>By account</div>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', marginBottom: 32 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: C.acl, textAlign: 'left' }}>
                  <SortHeader label="Name" active={sort === 'name'} onClick={() => setSort('name')} />
                  <SortHeader label="Last active" active={sort === 'recent'} onClick={() => setSort('recent')} />
                  <SortHeader label="Events (30d)" active={sort === 'events'} onClick={() => setSort('events')} />
                  <th style={{ padding: '8px 12px', width: 24 }} />
                </tr>
              </thead>
              <tbody>
                {sorted.length
                  ? sorted.map(u => <AccountRow key={u.userId} u={u} presence={presence} />)
                  : <tr><td colSpan={4} style={{ padding: 16, color: C.t3, fontSize: 13 }}>No activity recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.07em', color: C.t3, marginBottom: 10 }}>Recent activity</div>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, maxHeight: 460, overflowY: 'auto' }}>
            {data.recent.length
              ? data.recent.map((e, i) => {
                const prevUser = i > 0 ? data.recent[i - 1].userId : null
                const newGroup = e.userId !== prevUser
                return (
                  <div key={i} style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: newGroup ? '10px 12px 8px' : '4px 12px',
                    borderTop: newGroup && i > 0 ? `1px solid ${C.border}` : 'none', borderLeft: `3px solid ${newGroup ? colorFor(e.userId) : 'transparent'}`, fontSize: 12.5,
                  }}>
                    {newGroup && <Avatar2 name={e.name} uid={e.userId} size={22} />}
                    {!newGroup && <span style={{ width: 22, flexShrink: 0 }} />}
                    <span style={{ color: C.t1, fontWeight: 600, minWidth: 120, flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{newGroup ? e.name : ''}</span>
                    <TypeBadge type={e.type} />
                    <span style={{ color: C.t2, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.label}{e.pageLabel ? ` · ${e.pageLabel}` : ''}</span>
                    <span style={{ color: C.t3, whiteSpace: 'nowrap', fontSize: 11.5 }}>{ago(e.at)} ago</span>
                  </div>
                )
              })
              : <div style={{ padding: 16, color: C.t3, fontSize: 13 }}>No recent activity.</div>}
          </div>
        </>
      )}
    </div>
  )
}
