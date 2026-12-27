import { useState, useEffect } from 'react'
import { authFetch } from './authFetch.js'
import { C } from './utils.js'
import { ago } from './presence.js'

const API = import.meta.env.VITE_API_URL || ''

function Pill({ children }) {
  return (
    <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 600, color: C.t2, background: C.acl, borderRadius: 999, padding: '2px 8px', marginRight: 6, marginBottom: 4 }}>
      {children}
    </span>
  )
}

function AccountRow({ u }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <tr onClick={() => setOpen(o => !o)} style={{ cursor: 'pointer', borderBottom: `1px solid ${C.border}` }}>
        <td style={{ padding: '10px 12px', fontWeight: 600, color: C.t1 }}>{u.name}</td>
        <td style={{ padding: '10px 12px', color: C.t2 }}>{ago(u.lastEvent)} ago</td>
        <td style={{ padding: '10px 12px', color: C.t2 }}>{u.count}</td>
        <td style={{ padding: '10px 12px', color: C.t3, fontSize: 12 }}>{open ? '▲' : '▼'}</td>
      </tr>
      {open && (
        <tr style={{ borderBottom: `1px solid ${C.border}` }}>
          <td colSpan={4} style={{ padding: '6px 12px 14px', background: C.acl }}>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: C.t3, marginBottom: 6 }}>Top tabs</div>
            <div style={{ marginBottom: 10 }}>
              {u.topPages.length ? u.topPages.map(p => <Pill key={p.page}>{p.label} · {p.count}</Pill>) : <span style={{ fontSize: 12, color: C.t3 }}>None recorded</span>}
            </div>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: C.t3, marginBottom: 6 }}>Top actions</div>
            <div>
              {u.topLabels.length ? u.topLabels.map(l => <Pill key={l.label}>{l.label} · {l.count}</Pill>) : <span style={{ fontSize: 12, color: C.t3 }}>None recorded</span>}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

export default function UsageAnalyticsPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [retryTick, setRetryTick] = useState(0)
  const retry = () => { setData(null); setLoading(true); setError(null); setRetryTick(t => t + 1) }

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
      .then(j => setData(j))
      .catch(e => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => setLoading(false))
    return () => ctl.abort()
  }, [retryTick])

  return (
    <div style={{ padding: '32px 40px', maxWidth: 1100 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.t3, letterSpacing: '.06em', textTransform: 'uppercase', marginBottom: 8 }}>Usage Analytics</div>
      <div style={{ fontSize: 13, color: C.t2, marginBottom: 24 }}>Which account used which tab, filter, export or feature — last 30 days.</div>

      {loading && <div style={{ color: C.t3, fontSize: 13 }}>Loading…</div>}
      {error && (
        <div style={{ color: C.red.tx, fontSize: 13, marginBottom: 16 }}>
          {error} <button onClick={retry} style={{ marginLeft: 8, fontSize: 12, fontWeight: 600, color: C.acd, background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}>Retry</button>
        </div>
      )}

      {!loading && !error && data && (
        <>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.07em', color: C.t3, marginBottom: 10 }}>By account</div>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', marginBottom: 32 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: C.acl, textAlign: 'left' }}>
                  <th style={{ padding: '8px 12px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.05em', color: C.t3 }}>Name</th>
                  <th style={{ padding: '8px 12px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.05em', color: C.t3 }}>Last active</th>
                  <th style={{ padding: '8px 12px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.05em', color: C.t3 }}>Events (30d)</th>
                  <th style={{ padding: '8px 12px', width: 24 }} />
                </tr>
              </thead>
              <tbody>
                {data.summary.length
                  ? data.summary.map(u => <AccountRow key={u.userId} u={u} />)
                  : <tr><td colSpan={4} style={{ padding: 16, color: C.t3, fontSize: 13 }}>No activity recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.07em', color: C.t3, marginBottom: 10 }}>Recent activity</div>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, maxHeight: 420, overflowY: 'auto' }}>
            {data.recent.length
              ? data.recent.map((e, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 12px', borderBottom: i < data.recent.length - 1 ? `1px solid ${C.border}` : 'none', fontSize: 12.5 }}>
                  <span style={{ color: C.t1, fontWeight: 600, minWidth: 140 }}>{e.name}</span>
                  <span style={{ color: C.t2, flex: 1 }}>{e.type}: {e.label}{e.pageLabel ? ` on ${e.pageLabel}` : ''}</span>
                  <span style={{ color: C.t3, whiteSpace: 'nowrap' }}>{ago(e.at)} ago</span>
                </div>
              ))
              : <div style={{ padding: 16, color: C.t3, fontSize: 13 }}>No recent activity.</div>}
          </div>
        </>
      )}
    </div>
  )
}
