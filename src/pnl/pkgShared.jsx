import { useEffect, useMemo, useRef, useState } from 'react'
import { authFetch } from '../authFetch.js'
import { monthLabel } from './productCostViews.js'
import { unit, total, fmtQty, fmtDate } from './productCostFmt.js'
import { TK, NUM } from './pcDefs.jsx'
import { ReasonForm, ExcludeAction, PkgOverrideForm, ExcludedLines } from './pcReviewParts.jsx'
import { srcLabel } from './packagingViews.js'
import { MListLoading } from '../shell/Skeleton.jsx'

// Product Cost → Packaging tab: page state shared by the laptop and phone views, the scroll table, and the packaging SKU
// drill-down (read-only for everyone who can open the tab; reviewers also get Approve, Exclude a line, Override the rate).
const API = import.meta.env.VITE_API_URL || ''
const post = body => authFetch(`${API}/api/product-cost`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => r.json().then(j => (r.ok ? j : Promise.reject(new Error(j.error || `HTTP ${r.status}`)))))

// Scroll table: sticky header, optional sticky first column (phone), sort by any column, progressive rows.
// cols: [{ k, label, w, right, v(row) sort value, cell(row) }]
// fill: the table takes the height of its (positioned) parent instead of setting it — e.g. a card next to a taller one.
export function PTable({ cols, rows, onRow, maxHeight = 420, phone = false, initialSort, empty = 'Nothing to show for the current filters.', rowKey = r => r.k, picked, fill = false }) {
  const [sort, setSort] = useState(initialSort || { k: cols[1]?.k || cols[0].k, dir: 'desc' })
  const [shown, setShown] = useState(60)
  const box = useRef(null)
  const col = cols.find(c => c.k === sort.k) || cols[0]
  const list = useMemo(() => { const v = col.v || (r => r[col.k]); return [...rows].sort((a, b) => { const x = v(a), y = v(b); const c = (x ?? -Infinity) < (y ?? -Infinity) ? -1 : (x ?? -Infinity) > (y ?? -Infinity) ? 1 : 0; return sort.dir === 'asc' ? c : -c }) }, [rows, col, sort.dir])
  // A new list or sort starts again from the top (adjusted during render, as FullScreenList does).
  const [seen, setSeen] = useState({ rows, sort })
  if (seen.rows !== rows || seen.sort !== sort) { setSeen({ rows, sort }); setShown(60) }
  useEffect(() => { if (box.current) box.current.scrollTop = 0 }, [rows, sort])
  const fs = phone ? 13 : 12.5
  const th = { position: 'sticky', top: 0, zIndex: 2, background: TK.head, fontSize: 12, fontWeight: 700, color: TK.muted, padding: phone ? '10px 10px' : '8px 10px', borderBottom: `1px solid ${TK.line2}`, whiteSpace: 'nowrap', cursor: 'pointer', textAlign: 'left' }
  const td = { fontSize: fs, padding: phone ? '10px 10px' : '8px 10px', borderBottom: `1px solid ${TK.line}`, whiteSpace: 'nowrap', verticalAlign: 'middle', background: TK.card }
  const stick = i => (phone && i === 0 ? { position: 'sticky', left: 0, zIndex: 1, boxShadow: `1px 0 0 ${TK.line}` } : {})
  return (
    <div ref={box} className="pkg-table" onScroll={e => { const t = e.currentTarget; if (t.scrollTop + t.clientHeight > t.scrollHeight - 200 && shown < list.length) setShown(n => n + 60) }}
      style={{ maxHeight, overflow: 'auto', border: `1px solid ${TK.line}`, borderRadius: 10, marginTop: 10, WebkitOverflowScrolling: 'touch', ...(fill ? { position: 'absolute', inset: 0, maxHeight: 'none', marginTop: 0 } : {}) }}>
      <table style={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%', minWidth: phone ? 'max-content' : undefined }}>
        <thead><tr>{cols.map((c, i) => (
          <th key={c.k} scope="col" onClick={() => setSort(s => ({ k: c.k, dir: s.k === c.k && s.dir === 'desc' ? 'asc' : 'desc' }))} aria-sort={sort.k === c.k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
            style={{ ...th, ...(c.right ? { textAlign: 'right' } : {}), ...(c.w ? { width: c.w } : {}), ...(phone && i === 0 ? { left: 0, zIndex: 3 } : {}) }}>{c.label}{sort.k === c.k ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>))}</tr></thead>
        <tbody>
          {!list.length && <tr><td colSpan={cols.length} style={{ ...td, color: TK.muted, whiteSpace: 'normal' }}>{empty}</td></tr>}
          {list.slice(0, shown).map(r => (
            <tr key={rowKey(r)} onClick={onRow ? () => onRow(r) : undefined} style={{ cursor: onRow ? 'pointer' : 'default' }}>
              {cols.map((c, i) => <td key={c.k} style={{ ...td, ...stick(i), ...(c.right ? { textAlign: 'right', ...NUM } : {}), ...(picked === rowKey(r) ? { background: TK.navBg } : {}), ...(phone && onRow && i === 0 ? { minHeight: 44 } : {}) }}>{c.cell ? c.cell(r) : r[c.k] ?? '—'}</td>)}
            </tr>))}
        </tbody>
      </table>
      {list.length > shown && <div style={{ padding: 8, textAlign: 'center', fontSize: 12, color: TK.muted }}>Scroll for more · {shown} of {list.length.toLocaleString('en-IN')}</div>}
    </div>
  )
}

// Shared column sets (laptop and phone).
const SRC_TONE = { ledger: [TK.green, TK.greenBg], master: [TK.amberInk, TK.amberBg], override: [TK.amberInk, TK.amberBg], missing: [TK.red, TK.redBg] }
export const SrcPill = ({ s }) => { const [c, bg] = SRC_TONE[s] || [TK.ink2, TK.chip]; return <span style={{ fontSize: 12, fontWeight: 600, color: c, background: bg, borderRadius: 6, padding: '2px 7px' }}>{srcLabel(s)}</span> }
// ── Packaging SKU drill-down (laptop drawer body / phone sheet body) ──
export function PkgDetail({ k, month, months, rv, phone = false, onNext, d }) {
  const [st, setSt] = useState({ key: null, data: null, error: null })
  const [tick, setTick] = useState(0)   // phone "Try again"
  const key = `${k}|${month}|${rv?.ver ?? 0}|${d?.loadedAt || ''}|${tick}`
  useEffect(() => {
    let live = true
    post({ source: 'packaging', startMonth: d.startMonth, endMonth: d.endMonth, action: 'pkgDetail', sku: k, month })
      .then(r => live && setSt({ key, data: r, error: null }), e => live && setSt({ key, data: null, error: e.message }))
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- key covers k, month and reloads
  const x = st.key === key ? st.data : null
  const fs = phone ? 13.5 : 12.5
  const h = { fontSize: phone ? 12 : 13, fontWeight: 700, textTransform: phone ? 'uppercase' : 'none', color: phone ? TK.muted : TK.ink, margin: '14px 0 6px' }
  if (st.error && st.key === key) return phone ? <MListLoading rows={3} label={`Loading ${k}`} error={st.error} retry={() => setTick(t => t + 1)} /> : <div style={{ color: TK.red, fontSize: 13 }}>Couldn't load: {st.error}</div>
  if (!x) return phone ? <MListLoading rows={4} label={`Loading ${k}`} /> : <div style={{ color: TK.muted, fontSize: 13 }}>Loading {k}…</div>
  const lines = x.lines.length ? x.lines : x.sourceLines
  const maxR = Math.max(1e-9, ...x.history.map(hh => hh.rate || 0))
  return (
    <div className="pkg-detail" style={{ fontSize: fs, color: TK.ink }}>
      {rv?.can && <PkgReviewBlock rv={rv} k={x.key} x={x} month={month} months={months} phone={phone} onNext={onNext} />}
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'repeat(4, minmax(0, 1fr))', gap: 8, marginTop: 10 }}>
        {[['Rate', unit(x.rate)], ['Source', <SrcPill key="s" s={x.basis === 'carried' ? 'ledger' : x.basis} />], ['Type', x.type || '—'], ['Master cost', x.masterCost != null ? unit(Number(x.masterCost)) : '—']].map(([l, v]) => (
          <div key={l} style={{ background: '#f4f3ef', borderRadius: 10, padding: '8px 10px' }}><div style={{ fontSize: 12, color: TK.muted }}>{l}</div><div style={{ fontWeight: 700 }}>{v}</div></div>))}
      </div>
      {x.basis === 'carried' && <div style={{ fontSize: 12, color: TK.muted, marginTop: 6 }}>No purchase in {monthLabel(month)}: rate carried from {monthLabel(x.from)}.</div>}
      <div style={h}>Rate history</div>
      <div className="pkg-history" style={{ display: 'grid', gap: 4 }}>
        {x.history.map(hh => (
          <div key={hh.m} style={{ display: 'grid', gridTemplateColumns: '58px 1fr 88px', gap: 8, alignItems: 'center' }}>
            <span style={{ color: TK.muted, fontSize: 12.5 }}>{monthLabel(hh.m)}</span>
            <div style={{ height: 8, borderRadius: 4, background: TK.line }}><div style={{ width: `${((hh.rate || 0) / maxR) * 100}%`, height: '100%', borderRadius: 4, background: hh.basis === 'ledger' ? TK.green : hh.basis === 'carried' ? TK.green3 : TK.gold }} /></div>
            <span style={{ textAlign: 'right', ...NUM }}>{unit(hh.rate)}{hh.basis === 'carried' ? <span style={{ fontSize: 11.5, color: TK.muted }}> c</span> : ''}</span>
          </div>))}
        <div style={{ fontSize: 12, color: TK.muted }}>Dark = bought that month · light (c) = carried forward · gold = master / override</div>
      </div>
      <div style={h}>Purchase lines · {x.lines.length ? monthLabel(month) : x.sourceMonth ? `${monthLabel(x.sourceMonth)} (rate carried from)` : monthLabel(month)}</div>
      {!lines.length ? <div style={{ color: TK.muted }}>No purchase lines.</div> : lines.map(l => (
        <div key={l.lk} style={{ borderBottom: `1px solid ${TK.line}`, padding: '6px 0', display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
          <span style={{ minWidth: 0 }}><b>{l.vendor}</b><div style={{ fontSize: 12, color: TK.muted }}>{fmtDate(l.date)} · {l.voucher} · {l.qty.toLocaleString('en-IN')}{l.unit ? ` ${l.unit}` : ''} × {unit(l.rate)}</div></span>
          <span style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><b style={NUM}>{total(l.value)}</b>{rv?.can && <div><ExcludeAction rv={rv} line={l} ledger="packaging" sku={x.sku} phone={phone} /></div>}</span>
        </div>))}
      <ExcludedLines rv={rv} lines={x.excludedLines} phone={phone} />
      <div style={h}>Products using it · {x.products.length.toLocaleString('en-IN')}</div>
      {!x.products.length ? <div style={{ color: TK.muted }}>Not in any packaging BOM.</div> : (
        <PTable phone={phone} maxHeight={phone ? 320 : 280} rows={x.products} initialSort={{ k: 'u60', dir: 'desc' }} cols={[
          { k: 'k', label: 'SKU', cell: r => <div><b>{r.k}</b><div style={{ fontSize: 12, color: TK.muted }}>{[r.sub, r.cat].filter(Boolean).join(' · ')}</div></div> },
          { k: 'qty', label: 'Qty / unit', right: true },
          { k: 'lineCost', label: 'This line ₹', right: true, cell: r => unit(r.lineCost) },
          { k: 'pack', label: 'Packaging / unit', right: true, cell: r => unit(r.pack) },
          { k: 'u60', label: 'Units sold 60D', right: true, cell: r => fmtQty(r.u60) },
        ]} />)}
    </div>
  )
}

// Review block on a packaging SKU (reviewers): status, reasons, Approve / Approve & next, Override rate, Undo approval.
function PkgReviewBlock({ rv, k, x, month, months, phone, onNext }) {
  const [form, setForm] = useState(null)
  const [err, setErr] = useState(null)
  useEffect(() => { rv.ensure?.() }, [rv])
  const it = rv.itemOf(k)
  const approved = it?.status === 'approved'
  const b = (kind = 'ghost') => ({ minHeight: phone ? 44 : 30, padding: '0 14px', borderRadius: phone ? 10 : 8, fontSize: phone ? 14 : 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: kind === 'primary' ? 'none' : `1px solid ${TK.line2}`, background: kind === 'primary' ? TK.green : '#fff', color: kind === 'primary' ? '#fff' : TK.ink })
  const approve = async next => { setErr(null); try { await rv.approve([k]); if (next && onNext) onNext(rv.nextOpen(k)) } catch (e) { setErr(e.message) } }
  return (
    <div className="pc-review-block" style={{ border: `1px solid ${approved ? '#b9d9c6' : TK.line2}`, background: approved ? TK.greenBg : '#fff', borderRadius: 12, padding: phone ? 12 : '10px 12px', display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <b>Review · {monthLabel(month)}</b>
        <span style={{ fontSize: 12, fontWeight: 600, borderRadius: 999, padding: '2px 9px', ...(approved ? { color: TK.green, background: '#fff' } : it ? { color: TK.amberInk, background: TK.amberBg } : { color: TK.muted, background: TK.chip }) }}>
          {approved ? `✓ Approved${it.carriedFrom ? ` (in ${monthLabel(it.carriedFrom)}, unchanged)` : ''}` : it ? (it.tier === 'info' ? 'Also flagged (optional)' : 'To review') : rv.data ? 'Not in this month’s list' : 'Loading…'}</span>
      </div>
      {it?.reasons?.length > 0 && <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 2 }}>{it.reasons.map((r, i) => <li key={i} style={{ color: r.code === 'health' || r.code === 'changed' ? TK.red : TK.ink }}>{r.text}</li>)}</ul>}
      {x.basis === 'override' && <div style={{ fontSize: 12.5, color: TK.amberInk }}>Rate overridden in review: {unit(x.rate)} — undo it in the Adjustment log.</div>}
      {err && <div style={{ fontSize: 12.5, color: TK.red }}>{err}</div>}
      {form === 'override' ? <PkgOverrideForm rv={rv} b={{ pkgSku: x.sku, cost: x.rate, basis: x.basis }} month={month} months={months} phone={phone} onClose={() => setForm(null)} />
        : form === 'undo' ? <ReasonForm phone={phone} title="Undo the approval" submit="Undo approval" kind="danger" onCancel={() => setForm(null)} onSubmit={async () => { await rv.unapprove([k]); setForm(null) }} />
        : <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!approved ? <><button type="button" disabled={rv.busy} onClick={() => approve(false)} style={b('primary')}>✓ Approve</button>{onNext && <button type="button" disabled={rv.busy} onClick={() => approve(true)} style={b()}>Approve &amp; next ›</button>}</>
            : <button type="button" onClick={() => setForm('undo')} style={b()}>Undo approval</button>}
          <button type="button" onClick={() => setForm('override')} style={b()}>{x.basis === 'override' ? 'Change override…' : 'Override rate…'}</button>
        </div>}
      {!form && <div style={{ fontSize: 12, color: TK.muted }}>Wrong purchase line? Use <b>Exclude</b> next to it below. An override or exclusion changes the packaging cost of every product using this SKU (Overall, Domestic, Import).</div>}
    </div>
  )
}

