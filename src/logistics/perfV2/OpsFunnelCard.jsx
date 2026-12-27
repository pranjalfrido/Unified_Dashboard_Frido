import { useState, useEffect, useRef } from 'react'

const API = import.meta.env.VITE_API_URL || ''

function nf(v) {
  if (v == null || isNaN(v)) return '—'
  v = Number(v)
  if (v >= 1e7) return (v / 1e7).toFixed(1) + 'Cr'
  if (v >= 1e5) return (v / 1e5).toFixed(1) + 'L'
  if (v >= 1000) return (v / 1000).toFixed(1) + 'K'
  return String(Math.round(v))
}
function pct(n, d) {
  if (!d || n == null) return '—'
  return ((n / d) * 100).toFixed(1) + '%'
}
function fmtRange(start, end) {
  if (!start || !end) return ''
  const mo = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const s = new Date(start), e = new Date(end)
  const sd = s.getUTCDate(), sm = s.getUTCMonth()
  const ed = e.getUTCDate(), em = e.getUTCMonth()
  if (sm === em) return `${sd} – ${ed} ${mo[em]}`
  return `${sd} ${mo[sm]} – ${ed} ${mo[em]}`
}

// ── Skeleton ──────────────────────────────────────────────────────────────────
function Skeleton() {
  return (
    <div className="xg-card xg-ofc">
      <div className="xg-of-skrow" style={{ width: 220, height: 20, marginBottom: 18 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,minmax(0,1fr))', gap: 10 }}>
        {Array.from({ length: 6 }).map((_, i) => <div key={i} className="xg-of-skrow" style={{ height: 96, borderRadius: 14 }} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 12, marginTop: 20 }}>
        {Array.from({ length: 3 }).map((_, i) => <div key={i} className="xg-of-skrow" style={{ height: 300, borderRadius: 16 }} />)}
      </div>
    </div>
  )
}

// ── Order box (Row 1) ─────────────────────────────────────────────────────────
function OBox({ label, dot, value, sub, barColor, barW, onClick, open }) {
  const Tag = onClick ? 'button' : 'div'
  const cls = 'xg-of-obox' + (onClick ? ' xg-of-obox--btn' : '')
  return (
    <Tag className={cls} style={onClick ? { borderColor: dot } : {}} onClick={onClick} type={onClick ? 'button' : undefined} aria-expanded={onClick ? open : undefined}>
      <div className="xg-of-eye">
        <i className="xg-of-dot" style={{ background: dot }} />
        <span>{label}</span>
        {onClick && <span className="xg-of-chev">{open ? '▾' : '▸'}</span>}
      </div>
      <div className="xg-of-big">{nf(value)}</div>
      <div className="xg-of-sub">{sub}</div>
      <div className="xg-of-track"><div className="xg-of-fill" style={{ width: barW, background: barColor }} /></div>
    </Tag>
  )
}

// ── Thin metric row (label + value, used inside panels) ───────────────────────
function MRow({ label, value, sub, accent }) {
  return (
    <div className="xg-of-mrow">
      <span className="xg-of-mlabel">{label}</span>
      <span className="xg-of-mval" style={accent ? { color: '#1f5a3d', fontWeight: 800 } : {}}>{value}</span>
      {sub && <span className="xg-of-msub">{sub}</span>}
    </div>
  )
}

// ── Reason bar ────────────────────────────────────────────────────────────────
function RBar({ name, pctVal, barPct, color = '#1f5a3d' }) {
  return (
    <div className="xg-of-rb">
      <div className="xg-of-rbrow">
        <span className="xg-of-rbname" title={name}>{name}</span>
        <b className="xg-of-rbpct">{pctVal}</b>
      </div>
      <div className="xg-of-rbtrack"><div className="xg-of-rbfill" style={{ width: barPct + '%', background: color }} /></div>
    </div>
  )
}

// ── Reason list (top N + view all modal) ──────────────────────────────────────
function ReasonList({ rows, keyField = 'reason', color }) {
  const [showAll, setShowAll] = useState(false)
  const total = rows.reduce((s, r) => s + (r.cnt || 0), 0)
  const top3 = rows.slice(0, 3)
  const barMax = top3[0]?.cnt || 1
  if (!rows.length) return <div className="xg-of-na">No data</div>
  return (
    <div>
      {top3.map((r, i) => (
        <RBar
          key={i}
          name={r[keyField] || r.reason || r.category}
          pctVal={pct(r.cnt, total)}
          barPct={barMax ? Math.round((r.cnt / barMax) * 100) : 0}
          color={color}
        />
      ))}
      {rows.length > 3 && (
        <button className="xg-of-viewall" onClick={() => setShowAll(true)}>
          View all {rows.length}
        </button>
      )}
      {showAll && (
        <div className="xg-of-backdrop" onClick={() => setShowAll(false)}>
          <div className="xg-of-modal" onClick={e => e.stopPropagation()}>
            <div className="xg-of-modh">
              <span>All reasons ({rows.length})</span>
              <button className="xg-of-modclose" onClick={() => setShowAll(false)}>✕</button>
            </div>
            <div className="xg-of-modlist">
              {rows.map((r, i) => (
                <div key={i} className="xg-of-modrow">
                  <span className="xg-of-modname">{r[keyField] || r.reason || r.category}</span>
                  <b>{pct(r.cnt, total)}</b>
                  <span className="xg-of-modn">{nf(r.cnt)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Funnel step pills ─────────────────────────────────────────────────────────
function Steps({ steps }) {
  return (
    <div className="xg-of-steps">
      {steps.map((s, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, flex: '1 1 0', minWidth: 0 }}>
          <div className="xg-of-step" style={s.dark ? { background: '#1f5a3d' } : {}}>
            <div className="xg-of-steplbl" style={s.dark ? { color: '#a8ccb8' } : {}}>{s.label}</div>
            <div className="xg-of-stepval" style={s.dark ? { color: '#fff' } : {}}>{s.value != null ? nf(s.value) : '—'}</div>
            <div className="xg-of-steppct" style={s.dark ? { color: '#a8ccb8' } : {}}>{s.pct}</div>
          </div>
          {i < steps.length - 1 && <span className="xg-of-arr">›</span>}
        </div>
      ))}
    </div>
  )
}

// ── Divider label ─────────────────────────────────────────────────────────────
function DivLabel({ children }) {
  return <div className="xg-of-divlbl">{children}</div>
}

// ── Main ──────────────────────────────────────────────────────────────────────
export function OpsFunnelCard({ start, end }) {
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [itOpen, setItOpen]   = useState(false)
  const abortRef = useRef(null)

  function doFetch(signal, live) {
    fetch(`${API}/api/logistics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start, end, mode: 'ops_funnel' }),
      signal,
    })
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(j => { if (j.error) throw new Error(j.error); if (live.ok) { setData(j); setLoading(false) } })
      .catch(e => { if (e.name !== 'AbortError' && live.ok) { setError(e.message); setLoading(false) } })
  }

  function reload() {
    if (abortRef.current) abortRef.current.abort()
    const ctrl = new AbortController(); abortRef.current = ctrl
    setLoading(true); setError(null)
    doFetch(ctrl.signal, { ok: true })
  }

  useEffect(() => {
    const ctrl = new AbortController(); abortRef.current = ctrl
    const live = { ok: true }
    doFetch(ctrl.signal, live)
    return () => { live.ok = false; ctrl.abort() }
  }, [start, end]) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <Skeleton />
  if (error) return (
    <div className="xg-card xg-ofc">
      <div className="xg-ch"><h3>Ops funnel</h3></div>
      <div className="xg-oferr"><span>Failed to load · {error}</span><button type="button" onClick={reload}>Retry</button></div>
    </div>
  )
  if (!data) return null

  const {
    orderFunnel: of = {},
    intransitBreakdown: itRows = [],
    returnsFunnel: rf = {},
    returnReasons = [],
    exchangeFunnel: ef = {},
    exchangeReplacement: er = {},
    exchangeReasons = [],
    csKpis: cs = {},
    csCategories = [],
  } = data

  const total     = of.total_orders || 0
  const delivered = of.delivered    || 0
  const rto       = of.rto          || 0
  const inTrans   = of.in_transit   || 0
  const cancelled = of.cancelled    || 0
  const other     = of.other        || 0

  const barW = v => total ? Math.min((v / total) * 100, 100).toFixed(1) + '%' : '0%'

  return (
    <div className="xg-card xg-ofc">

      {/* ── Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 className="xg-of-title">
          Ops funnel
          <span className="xg-of-titlesub">{fmtRange(start, end)} · follows the date range only</span>
        </h2>
      </div>

      {/* ── Section 1: Orders (6 boxes) ── */}
      <div>
        <div className="xg-of-sech">Orders <span>where every self-ship order stands</span></div>
        <div className="xg-of-row1">
          <OBox label="Total orders" dot="#1f5a3d" value={total}     sub="forward AWBs" barColor="#1f5a3d" barW="100%" />
          <OBox label="In transit"   dot="#5f8f75" value={inTrans}   sub={pct(inTrans, total)}   barColor="#5f8f75" barW={barW(inTrans)}
            onClick={() => setItOpen(o => !o)} open={itOpen} />
          <OBox label="Delivered"    dot="#2f7a55" value={delivered} sub={pct(delivered, total)} barColor="#2f7a55" barW={barW(delivered)} />
          <OBox label="RTO"          dot="#b5483b" value={rto}       sub={pct(rto, total)}       barColor="#b5483b" barW={barW(rto)} />
          <OBox label="Cancelled"    dot="#9aa39e" value={cancelled} sub={pct(cancelled, total)} barColor="#9aa39e" barW={barW(cancelled)} />
          <OBox label="Other"        dot="#c8b4a0" value={other}     sub={pct(other, total)}     barColor="#c8b4a0" barW={barW(other)} />
        </div>

        {/* In-transit breakdown dropdown */}
        {itOpen && itRows.length > 0 && (
          <div className="xg-of-itbox">
            <div className="xg-of-itlbl">In transit · by raw status</div>
            <div className="xg-of-itgrid">
              {itRows.map(r => (
                <div key={r.raw_status} className="xg-of-mini">
                  <div className="xg-of-minilbl">{r.raw_status}</div>
                  <div className="xg-of-minival">{nf(r.cnt)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* note */}
        <div className="xg-of-wipnote">
          Same forward AWBs as the KPI card · one order = one row · latest status wins · Other = lost / non-serviceable / reshipped
        </div>
      </div>

      {/* ── Section 2: Returns · Exchanges · CS ── */}
      <div>
        <div className="xg-of-sech">After delivery and support</div>
        <div className="xg-of-row2">

          {/* ── Returns ── */}
          <div className="xg-of-panel">
            <h3 className="xg-of-ph">Returns</h3>

            {/* funnel steps */}
            <Steps steps={[
              { label: 'Requested',  value: rf.requested,       pct: '100%',                              dark: false },
              { label: 'Picked up',  value: rf.picked_up,       pct: pct(rf.picked_up, rf.requested),     dark: false },
              { label: 'Refunded',   value: rf.refund_processed, pct: pct(rf.refund_processed, rf.requested), dark: true },
            ]} />

            {/* key metrics */}
            <div className="xg-of-metrics">
              <MRow label="Requested"       value={nf(rf.requested)} />
              <MRow label="Picked up"       value={nf(rf.picked_up)}        sub={pct(rf.picked_up, rf.requested)} />
              <MRow label="Refunded"        value={nf(rf.refund_processed)} sub={pct(rf.refund_processed, rf.requested)} accent />
              {rf.refund_initiated > 0 &&
                <MRow label="Refund pending" value={nf(rf.refund_initiated)} sub="initiated / queued" />}
            </div>

            {/* return reasons */}
            <DivLabel>Return reasons</DivLabel>
            <ReasonList rows={returnReasons} keyField="reason" color="#1f5a3d" />
          </div>

          {/* ── Exchanges ── */}
          <div className="xg-of-panel">
            <h3 className="xg-of-ph">Exchanges</h3>

            {/* funnel steps */}
            <Steps steps={[
              { label: 'Requested',             value: ef.requested,           pct: '100%',                                   dark: false },
              { label: 'Replacement delivered', value: er.replacement_delivered, pct: pct(er.replacement_delivered, ef.requested), dark: true },
            ]} />

            {/* key metrics */}
            <div className="xg-of-metrics">
              <MRow label="Requested"             value={nf(ef.requested)} />
              <MRow label="Linked to replacement" value={nf(er.linked_requests)} sub={pct(er.linked_requests, ef.requested)} />
              <MRow label="Replacement delivered" value={nf(er.replacement_delivered)} sub={pct(er.replacement_delivered, er.linked_requests)} accent />
            </div>

            {/* exchange reasons */}
            <DivLabel>Exchange reasons</DivLabel>
            <ReasonList rows={exchangeReasons} keyField="reason" color="#b8862b" />
          </div>

          {/* ── Customer support ── */}
          <div className="xg-of-panel">
            <h3 className="xg-of-ph">Customer support</h3>

            {/* 3 KPI boxes */}
            <div className="xg-of-cskpis">
              <div className="xg-of-cskv">
                <span className="xg-of-csval">{nf(cs.total_interactions)}</span>
                <span className="xg-of-cslbl">Interactions</span>
                <span className="xg-of-cssub">tickets</span>
              </div>
              <div className="xg-of-cskv">
                <span className="xg-of-csval">{cs.avg_frt_min != null ? Math.round(cs.avg_frt_min) + ' min' : '—'}</span>
                <span className="xg-of-cslbl">Avg response</span>
                <span className="xg-of-cssub">{cs.frt_coverage && cs.total_interactions ? pct(cs.frt_coverage, cs.total_interactions) + ' covered' : ''}</span>
              </div>
              <div className="xg-of-cskv">
                <span className="xg-of-csval">{cs.avg_resolution_hr != null ? cs.avg_resolution_hr + ' h' : '—'}</span>
                <span className="xg-of-cslbl">Resolution</span>
                <span className="xg-of-cssub">average</span>
              </div>
            </div>

            {/* channel breakdown */}
            <div className="xg-of-metrics">
              {cs.n_chat > 0 && <MRow label="Chat tickets"  value={nf(cs.n_chat)}  sub={cs.avg_frt_chat_min != null ? `avg FRT ${Math.round(cs.avg_frt_chat_min)} min` : ''} />}
              {cs.n_email > 0 && <MRow label="Email tickets" value={nf(cs.n_email)} sub={cs.avg_frt_email_min != null ? `avg FRT ${Math.round(cs.avg_frt_email_min)} min` : ''} />}
              {cs.n_inbound > 0 && <MRow label="Inbound calls" value={nf(cs.n_inbound)} sub="no async FRT" />}
            </div>

            {/* categories */}
            <DivLabel>Interactions by category</DivLabel>
            <ReasonList
              rows={csCategories.map(r => ({ reason: r.category, cnt: r.cnt }))}
              keyField="reason"
              color="#5f8f75"
            />
          </div>

        </div>
      </div>

      {/* ── Footnote ── */}
      <div className="xg-of-foot">
        Orders: all channels · OrderDate in range · latest forward AWB used for status.
        First response = business-hours seconds (frt_bh_seconds ÷ 60).
      </div>

    </div>
  )
}
