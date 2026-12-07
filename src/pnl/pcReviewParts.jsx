import { useEffect, useState } from 'react'
import { monthLabel } from './productCostViews.js'
import { unit, total, fmtDate } from './productCostFmt.js'

// Product Cost → Review & sign-off: the pieces shown inside a SKU's drill-down (laptop drawer and phone sheet) for
// reviewers. Every change asks for a short reason in an inline form (no browser pop-ups), says who / when, and can be
// undone. `phone` makes every button a 44 px tap target.
const G = '#1f5a3d', GBG = '#e3efe8', RED = '#c0392b', RBG = '#fbeae8', AMB = '#7a5a12', ABG = '#fbf3dc', MUT = '#5f6b65', LINE = '#e5e2da'
const btn = (phone, kind = 'ghost') => ({
  minHeight: phone ? 44 : 30, padding: phone ? '0 16px' : '0 12px', borderRadius: phone ? 10 : 8, fontSize: phone ? 14 : 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
  border: kind === 'primary' ? 'none' : kind === 'danger' ? `1px solid ${RED}` : `1px solid ${LINE}`,
  background: kind === 'primary' ? G : '#fff', color: kind === 'primary' ? '#fff' : kind === 'danger' ? RED : '#1c2420',
})
const link = phone => ({ border: 'none', background: 'none', color: G, fontWeight: 600, fontSize: phone ? 13.5 : 12, cursor: 'pointer', padding: phone ? '10px 0' : '2px 0', fontFamily: 'inherit' })
const input = phone => ({ width: '100%', boxSizing: 'border-box', border: `1px solid ${LINE}`, borderRadius: 8, padding: phone ? '10px 12px' : '7px 10px', fontSize: phone ? 15 : 13, fontFamily: 'inherit', background: '#fff', color: '#1c2420' })
const small = { fontSize: 12, color: MUT }
const who = (email, at) => [email ? String(email).split('@')[0] : null, at ? fmtDate(String(at).slice(0, 10)) : null].filter(Boolean).join(' · ')

// Inline form: optional fields (children) + a required reason; shows the server's error if the action is refused.
export function ReasonForm({ title, children, submit = 'Save', onSubmit, onCancel, phone, kind = 'primary', placeholder = 'Reason (required) — e.g. wrong item booked, confirmed with Accounts' }) {
  const [reason, setReason] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (reason.trim().length < 3) { setErr('Please write a short reason (who will read this later?)'); return }
    setBusy(true); setErr(null)
    try { await onSubmit(reason.trim()) } catch (e) { setErr(e.message || String(e)); setBusy(false) }
  }
  return (
    <div style={{ border: `1px solid ${LINE}`, background: '#faf9f6', borderRadius: 10, padding: phone ? 12 : 10, margin: '6px 0', display: 'grid', gap: 8 }}>
      {title && <div style={{ fontSize: phone ? 14 : 13, fontWeight: 700 }}>{title}</div>}
      {children}
      <input autoFocus value={reason} onChange={e => setReason(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') go() }} placeholder={placeholder} aria-label="Reason" style={input(phone)} />
      {err && <div style={{ fontSize: 12.5, color: RED }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" disabled={busy} onClick={go} style={{ ...btn(phone, kind), opacity: busy ? 0.6 : 1 }}>{busy ? 'Saving…' : submit}</button>
        <button type="button" onClick={onCancel} style={btn(phone)}>Cancel</button>
      </div>
    </div>
  )
}

// Rate / from / until fields for an override (product or packaging).
function RateFields({ rate, setRate, from, setFrom, until, setUntil, months, phone }) {
  const row = { display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr 1fr', gap: 8 }
  const lab = { display: 'grid', gap: 3, fontSize: 12, color: MUT }
  return (
    <div style={row}>
      <label style={lab}>New rate ₹ / unit<input type="number" inputMode="decimal" min="0" step="0.01" value={rate} onChange={e => setRate(e.target.value)} style={input(phone)} /></label>
      <label style={lab}>From month<select value={from} onChange={e => setFrom(e.target.value)} style={input(phone)}>{months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
      <label style={lab}>Until<select value={until} onChange={e => setUntil(e.target.value)} style={input(phone)}>
        <option value="">a new purchase is uploaded</option>{months.filter(m => m >= from).map(m => <option key={m} value={m}>end of {monthLabel(m)}</option>)}</select></label>
    </div>
  )
}
function OverrideForm({ rv, skuKind, sku, month, current, months, onDone, phone, title }) {
  const [rate, setRate] = useState(current != null ? String(Math.round(current * 100) / 100) : '')
  const [from, setFrom] = useState(month)
  const [until, setUntil] = useState('')
  return (
    <ReasonForm phone={phone} title={title} submit="Save override" onCancel={onDone}
      onSubmit={async reason => {
        const r = Number(rate)
        if (!(r > 0)) throw new Error('Enter a rate above 0')
        await rv.override({ skuKind, sku, rate: r, fromMonth: from, toMonth: until || null, reason }); onDone()
      }}>
      <RateFields rate={rate} setRate={setRate} from={from} setFrom={setFrom} until={until} setUntil={setUntil} months={months} phone={phone} />
    </ReasonForm>
  )
}

// Top of the drill-down: status, why it is in the review list, Approve / Approve & next, override the product rate.
export function ReviewBlock({ rv, k, month, row, months, onNext, phone }) {
  const [form, setForm] = useState(null) // 'override' | 'undo'
  const [err, setErr] = useState(null)
  useEffect(() => { rv.ensure?.() }, [rv])
  if (!rv?.can) return null
  const it = rv.itemOf(k)
  const approved = it?.status === 'approved'
  const approve = async next => {
    setErr(null)
    try { await rv.approve([k]); if (next && onNext) onNext(rv.nextOpen(k)) } catch (e) { setErr(e.message) }
  }
  const box = { border: `1px solid ${approved ? '#b9d9c6' : LINE}`, background: approved ? GBG : '#fff', borderRadius: 12, padding: phone ? 12 : '10px 12px', display: 'grid', gap: 8 }
  return (
    <div style={box} className="pc-review-block">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <b style={{ fontSize: phone ? 14 : 13 }}>Review · {monthLabel(month)}</b>
        <span style={{ fontSize: 12, fontWeight: 600, borderRadius: 999, padding: '2px 9px', ...(approved ? { color: G, background: '#fff' } : it ? { color: AMB, background: ABG } : { color: MUT, background: '#f1efea' }) }}>
          {approved ? `✓ Approved · ${who(it.approvedBy, it.approvedAt)}${it.carriedFrom ? ` (in ${monthLabel(it.carriedFrom)}, unchanged)` : ''}` : it ? (it.tier === 'info' ? 'Also flagged (optional)' : 'To review') : rv.data ? 'Not in this month’s list' : 'Loading…'}</span>
      </div>
      {it?.reasons?.length > 0 && <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 2, fontSize: phone ? 13.5 : 12.5 }}>{it.reasons.map((r, i) => <li key={i} style={{ color: r.code === 'health' || r.code === 'changed' ? RED : '#1c2420' }}>{r.text}</li>)}</ul>}
      {row?.rb === 'override' && <div style={{ fontSize: 12.5, color: AMB }}>Product rate overridden: {unit(row.rate)}{row.lr != null ? ` (Tally ${unit(row.lr)})` : ''} — see the log below to undo.</div>}
      {err && <div style={{ fontSize: 12.5, color: RED }}>{err}</div>}
      {form === 'override' ? <OverrideForm rv={rv} phone={phone} skuKind="product" sku={k} month={month} current={row?.rate} months={months} onDone={() => setForm(null)} title="Override the product rate" />
        : form === 'undo' ? <ReasonForm phone={phone} title="Undo the approval" submit="Undo approval" kind="danger" onCancel={() => setForm(null)} onSubmit={async () => { await rv.unapprove([k]); setForm(null) }} />
        : <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!approved ? <>
            <button type="button" disabled={rv.busy} onClick={() => approve(false)} style={btn(phone, 'primary')}>✓ Approve</button>
            {onNext && <button type="button" disabled={rv.busy} onClick={() => approve(true)} style={btn(phone)}>Approve &amp; next ›</button>}
          </> : <button type="button" onClick={() => setForm('undo')} style={btn(phone)}>Undo approval</button>}
          <button type="button" onClick={() => setForm('override')} style={btn(phone)}>Override rate…</button>
        </div>}
      {!form && <div style={small}>Wrong purchase line? Use <b>Exclude</b> next to it below. Wrong packaging cost? <b>Override</b> it on its BOM line.</div>}
    </div>
  )
}

// "Exclude" next to a purchase line (product or packaging). In a narrow table cell pass `onOpen` (the table shows
// ExcludeForm as a full-width row under the line); otherwise the form opens in place (phone rows are full width).
export function ExcludeForm({ rv, line, ledger, sku, phone, onClose }) {
  return <ReasonForm phone={phone} kind="danger" submit="Exclude this line" title={`Exclude ${fmtDate(line.date)} · ${line.voucher} · ${line.qty.toLocaleString('en-IN')} × ${unit(line.rate)}`} onCancel={onClose}
    onSubmit={async reason => { await rv.exclude({ ...line, ledger, sku }, reason); onClose() }} />
}
export function ExcludeAction({ rv, line, ledger, sku, phone, onOpen }) {
  const [open, setOpen] = useState(false)
  if (!rv?.can || !line?.lk) return null
  if (onOpen || !open) return <button type="button" onClick={() => (onOpen ? onOpen() : setOpen(true))} style={{ ...link(phone), color: RED }}>Exclude</button>
  return <ExcludeForm rv={rv} line={line} ledger={ledger} sku={sku} phone={phone} onClose={() => setOpen(false)} />
}
// "Override" on a BOM line (packaging SKU cost); same `onOpen` / PkgOverrideForm split as Exclude.
export function PkgOverrideForm({ rv, b, month, months, phone, onClose }) {
  return <OverrideForm rv={rv} phone={phone} skuKind="packaging" sku={b.pkgSku} month={month} current={b.cost} months={months} onDone={onClose} title={`Override ${b.pkgSku} (all products using it)`} />
}
export function PkgOverrideAction({ rv, b, month, months, phone, onOpen }) {
  const [open, setOpen] = useState(false)
  if (!rv?.can) return null
  if (onOpen || !open) return <button type="button" onClick={() => (onOpen ? onOpen() : setOpen(true))} style={link(phone)}>{b.basis === 'override' ? 'Change override' : 'Override'}</button>
  return <PkgOverrideForm rv={rv} b={b} month={month} months={months} phone={phone} onClose={() => setOpen(false)} />
}

// Lines excluded in review (this SKU's and its packaging's), with who / why and Restore.
export function ExcludedLines({ rv, lines, phone }) {
  const [open, setOpen] = useState(null)
  if (!lines?.length) return null
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div style={{ fontSize: phone ? 12 : 13, fontWeight: 700, textTransform: phone ? 'uppercase' : 'none', color: phone ? MUT : '#1c2420' }}>Excluded in review</div>
      {lines.map(l => (
        <div key={l.lk} style={{ border: `1px solid ${RBG}`, background: '#fffafa', borderRadius: 10, padding: '8px 10px', fontSize: phone ? 13 : 12.5 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ minWidth: 0 }}><s>{fmtDate(l.date)} · {l.voucher} · {l.name}</s><div style={small}>{l.vendor} · {l.qty.toLocaleString('en-IN')} × {unit(l.rate)} = {total(l.value)}{l.ledger === 'packaging' ? ' · packaging' : ''}</div></span>
            {rv?.can && open !== l.lk && <button type="button" onClick={() => setOpen(l.lk)} style={link(phone)}>Restore</button>}
          </div>
          <div style={{ ...small, marginTop: 2 }}>“{l.adj?.reason}” · {who(l.adj?.by, l.adj?.at)}</div>
          {open === l.lk && <ReasonForm phone={phone} title="Put this line back into the cost" submit="Restore line" onCancel={() => setOpen(null)} onSubmit={async reason => { await rv.undo(l.adj.id, reason); setOpen(null) }} />}
        </div>
      ))}
    </div>
  )
}

// Packaging purchase lines behind the BOM's rates (so a wrong packaging booking can be excluded).
export function PkgPurchaseLines({ rv, list, phone }) {
  if (!rv?.can || !list?.length) return null
  return (
    <details style={{ fontSize: phone ? 13 : 12.5 }}>
      <summary style={{ cursor: 'pointer', color: G, fontWeight: 600, padding: phone ? '10px 0' : '2px 0' }}>Packaging purchase lines behind these rates ({list.length})</summary>
      {list.map(l => (
        <div key={l.lk} style={{ borderBottom: `1px solid ${LINE}`, padding: '6px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ minWidth: 0 }}><b>{l.pkgSku}</b> · {fmtDate(l.date)} · {l.voucher}<div style={small}>{l.vendor} · {l.name} · {l.qty.toLocaleString('en-IN')}{l.unit ? ` ${l.unit}` : ''} × {unit(l.rate)}</div></span>
          </div>
          <ExcludeAction rv={rv} line={l} ledger="packaging" sku={l.pkgSku} phone={phone} />
        </div>
      ))}
    </details>
  )
}
