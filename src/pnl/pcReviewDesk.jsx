import { useMemo, useState } from 'react'
import { monthLabel, whereOf } from './productCostViews.js'
import { unit, signedPct, fmtDate, download } from './productCostFmt.js'
import { TK, NUM } from './pcDefs.jsx'
import { Drawer } from './pcParts.jsx'
import { SkuDetail } from './ProductCostDetail.jsx'
import { ReasonForm } from './pcReviewParts.jsx'
import { adjText } from './usePcReview.js'

// Product Cost → Review & sign-off, laptop: the Review bar under the KPI tiles and the review drawer (queue → SKU →
// "Approve & next"). Reviewers only (rv.can). Display + the actions in usePcReview.js; no number is computed here.
const F = (w, s) => ({ fontFamily: TK.text, fontWeight: w, fontSize: s })
const btnD = (kind = 'ghost') => ({ ...F(600, 12.5), minHeight: 32, padding: '0 14px', borderRadius: 8, cursor: 'pointer', whiteSpace: 'nowrap',
  border: kind === 'primary' ? 'none' : `1px solid ${TK.line2}`, background: kind === 'primary' ? TK.green : TK.card, color: kind === 'primary' ? '#fff' : TK.ink })
const who = (email, at) => [email ? String(email).split('@')[0] : null, at ? fmtDate(String(at).slice(0, 10)) : null].filter(Boolean).join(' · ')

function Progress({ done, total }) {
  const pct = total ? Math.round((done / total) * 100) : 100
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 180, flex: '1 1 220px' }}>
      <div style={{ flex: 1, height: 8, borderRadius: 99, background: TK.line, overflow: 'hidden' }}><div style={{ width: `${pct}%`, height: '100%', background: TK.green }} /></div>
      <span style={{ ...NUM, fontSize: 12.5, fontWeight: 700, color: TK.ink, whiteSpace: 'nowrap' }}>{done} of {total} reviewed</span>
    </div>
  )
}

// Sign off (or re-open) a month. Clean queue → one click (note optional); open items → admin + note.
export function SignoffBox({ rv, phone = false, onDone }) {
  // signoffCounts (Packaging tab): the month's own open count, which sign-off goes by; the bar shows packaging's own counts.
  const s = rv.summary || {}, c = s.signoffCounts || s.counts || { open: 0, total: 0 }, m = s.month
  const btn = k => ({ ...btnD(k), ...(phone ? { minHeight: 44, fontSize: 14, borderRadius: 10, padding: '0 16px' } : {}) })
  const [note, setNote] = useState('')
  const [err, setErr] = useState(null)
  const [mode, setMode] = useState(null) // 'sign' | 'reopen'
  if (s.signoff) {
    if (mode !== 'reopen') return rv.isAdmin ? <button type="button" onClick={() => setMode('reopen')} style={btn()}>Re-open {monthLabel(m)}</button> : null
    return <ReasonForm phone={phone} kind="danger" title={`Re-open ${monthLabel(m)}`} submit="Re-open month" onCancel={() => setMode(null)} onSubmit={async r => { await rv.reopen(r); setMode(null); onDone?.() }} />
  }
  const blocked = c.open > 0 && !rv.isAdmin
  if (mode !== 'sign') return <button type="button" disabled={blocked} title={blocked ? `${c.open} item${c.open === 1 ? '' : 's'} still to review — only an admin can sign off with open items` : undefined}
    onClick={() => setMode('sign')} style={{ ...btn(c.open ? 'ghost' : 'primary'), opacity: blocked ? 0.5 : 1, cursor: blocked ? 'not-allowed' : 'pointer' }}>Sign off {monthLabel(m)}…</button>
  const go = async () => {
    if (c.open > 0 && note.trim().length < 3) { setErr(`${c.open} item${c.open === 1 ? ' is' : 's are'} still open: write why you sign off anyway`); return }
    setErr(null)
    try { await rv.signoff(note.trim() || null); setMode(null); onDone?.() } catch (e) { setErr(e.message) }
  }
  return (
    <div style={{ border: `1px solid ${TK.line2}`, borderRadius: 10, padding: 10, display: 'grid', gap: 8, background: '#faf9f6', flex: '1 1 100%' }}>
      <b style={{ fontSize: 13 }}>Sign off {monthLabel(m)}</b>
      <div style={{ fontSize: 12.5, color: TK.muted }}>Saves every SKU's COGS for {monthLabel(m)} (Overall, Domestic, Import). Later changes show as "changed since sign-off".{c.open > 0 ? ` ${c.open} item${c.open === 1 ? ' is' : 's are'} still open${c.pkgOpen ? ` (incl. ${c.pkgOpen} packaging)` : ''}.` : ' All items are reviewed.'}</div>
      <input value={note} onChange={e => setNote(e.target.value)} placeholder={c.open ? 'Note (required: why sign off with open items)' : 'Note (optional)'} style={{ border: `1px solid ${TK.line2}`, borderRadius: 8, padding: '7px 10px', fontSize: 13, fontFamily: TK.text }} />
      {err && <div style={{ fontSize: 12.5, color: TK.red }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button type="button" disabled={rv.busy} onClick={go} style={btn('primary')}>{rv.busy ? 'Signing off…' : 'Sign off'}</button><button type="button" onClick={() => setMode(null)} style={btn()}>Cancel</button></div>
    </div>
  )
}

// The bar under the KPI tiles.
export function ReviewBar({ rv }) {
  const s = rv?.summary
  if (!s?.canReview) return null
  const card = { background: TK.card, borderRadius: 14, border: `1px solid ${TK.border}`, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }
  if (s.error) return <div style={{ ...card, fontSize: 12.5, color: TK.muted }}><b style={{ color: TK.ink }}>Review & sign-off</b> isn't switched on yet (its database tables are not set up).</div>
  const c = s.counts || { total: 0, open: 0, approved: 0, adjusted: 0 }
  return (
    <section id="pc-review" style={card} aria-label="Review and sign-off">
      <div style={{ display: 'grid', gap: 2, minWidth: 150 }}>
        <span style={{ ...F(700, 15), fontFamily: TK.display }}>Review · {monthLabel(s.month)}</span>
        {s.signoff ? <span style={{ fontSize: 12.5, color: TK.good, fontWeight: 600 }}>✓ Signed off · {who(s.signoff.by, s.signoff.at)}{s.signoff.openItems ? ` · ${s.signoff.openItems} left open` : ''}</span>
          : <span style={{ fontSize: 12.5, color: c.open ? TK.amberInk : TK.good }}>{c.open ? `${c.open} to review` : 'All reviewed'}{c.info ? ` · ${c.info} also flagged` : ''}{c.adjusted ? ` · ${c.adjusted} adjusted` : ''}</span>}
      </div>
      <Progress done={c.approved} total={c.approved + c.open} />
      {s.changedCount > 0 && <button type="button" onClick={() => rv.setOpen('changed')} style={{ ...btnD(), color: TK.red, borderColor: '#f0c9c4' }}>⚠ {s.changedCount} changed since sign-off</button>}
      {s.stale > 0 && <button type="button" onClick={() => rv.setOpen('log')} style={{ ...btnD(), color: TK.amberInk }} title="An excluded line no longer exists as it was — probably fixed in Tally. Remove the exclusion.">{s.stale} exclusion{s.stale === 1 ? '' : 's'} fixed in Tally?</button>}
      <span style={{ flex: '1 0 0' }} />
      <button type="button" onClick={() => rv.setOpen('open')} style={btnD(c.open ? 'primary' : 'ghost')}>{c.open ? 'Start review' : 'Open review'}</button>
      <SignoffBox rv={rv} />
    </section>
  )
}

const TABS = [['open', 'To review'], ['info', 'Also flagged'], ['approved', 'Approved'], ['all', 'All'], ['changed', 'Changed since sign-off'], ['log', 'Adjustment log']]
// 'open' = must review before sign-off; 'info' = COGS high vs price / no purchase for months (optional, doesn't block).
const inTab = (x, tab) => tab === 'all' || (tab === 'approved' ? x.status === 'approved' : x.status === 'open' && (tab === 'info' ? x.tier === 'info' : x.tier !== 'info'))

// The review drawer: list → SKU (with every action) → Approve & next.
export function ReviewDrawer({ rv, p, source }) {
  const [sel, setSel] = useState(null) // SKU key being reviewed
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState(() => new Set())
  const [err, setErr] = useState(null)
  const tab = typeof rv.open === 'string' ? rv.open : 'open'
  const setTab = t => { rv.setOpen(t); setSel(null) }
  const close = () => { rv.setOpen(false); setSel(null) }
  const d = p.d, month = rv.month
  const data = rv.data
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (rv.items || []).filter(x => inTab(x, tab)).filter(x => !s || `${x.k} ${x.sub || ''} ${x.cat || ''}`.toLowerCase().includes(s))
  }, [rv.items, tab, q])
  const counts = data?.counts || rv.summary?.counts || {}
  const row = sel ? p.freshRow({ k: sel, m: month }) : null
  const approveSel = async () => {
    setErr(null)
    try { await rv.approve([...picked]); setPicked(new Set()) } catch (e) { setErr(e.message) }
  }
  const toggle = k => setPicked(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const exportLog = () => download(`product_cost_review_log_${month}`, (data?.adjustments || []).map(a => ({ Type: a.kind === 'exclude_line' ? 'Excluded line' : 'Rate override', SKU: a.sku, What: adjText(a), Reason: a.reason, By: a.created_by_email, At: a.created_at, Status: a.removed_at ? `Removed by ${a.removed_by_email} (${a.removed_reason})` : a.stale ? 'Line changed in Tally?' : 'Active' })))
  const th = { textAlign: 'left', fontSize: 12, fontWeight: 700, color: TK.muted, padding: '6px 8px', borderBottom: `1px solid ${TK.line}`, position: 'sticky', top: 0, background: TK.card }
  const td = { fontSize: 12.5, padding: '8px', borderBottom: `1px solid ${TK.line}`, verticalAlign: 'top' }
  const title = sel ? sel : `Review · ${monthLabel(month)}`
  const sub = sel ? (whereOf(p.skus[sel]) || '—') : `${counts.open ?? 0} to review · ${counts.approved ?? 0} approved · ${counts.adjusted ?? 0} adjusted`
  return (
    <Drawer open={!!rv.open} onClose={close} title={title} sub={sub} width="62%">
      {sel ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <button type="button" onClick={() => setSel(null)} style={{ ...btnD(), justifySelf: 'start' }}>‹ Back to the list</button>
          {row ? <SkuDetail source={source} sku={sel} month={month} row={row} skuInfo={p.skus[sel]} rv={rv} months={d.range} onNext={it => setSel(it ? it.k : null)} />
            : <div style={{ fontSize: 12.5, color: TK.muted }}>No cost row for {sel} in {monthLabel(month)}.</div>}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {TABS.map(([id, l]) => {
              const n = id === 'open' ? counts.open : id === 'info' ? counts.info : id === 'approved' ? counts.approved : id === 'all' ? counts.total : id === 'changed' ? data?.changedCount ?? rv.summary?.changedCount : (data?.adjustments || []).filter(a => a.active).length
              return <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                style={{ ...F(tab === id ? 700 : 500, 12.5), minHeight: 30, padding: '0 12px', borderRadius: 999, cursor: 'pointer', border: `1px solid ${tab === id ? TK.green : TK.line2}`, background: tab === id ? TK.green : TK.card, color: tab === id ? '#fff' : TK.ink }}>{l}{n != null ? ` · ${n}` : ''}</button>
            })}
          </div>
          {rv.loading && <div style={{ fontSize: 12.5, color: TK.muted }}>Loading the review list…</div>}
          {rv.error && <div style={{ fontSize: 12.5, color: TK.red }}>Couldn't load the review list: {rv.error}</div>}
          {err && <div style={{ fontSize: 12.5, color: TK.red }}>{err}</div>}
          {data && ['open', 'info', 'approved', 'all'].includes(tab) && <>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search SKU or sub-category" style={{ border: `1px solid ${TK.line2}`, borderRadius: 8, padding: '6px 10px', fontSize: 12.5, width: 240, fontFamily: TK.text }} />
              {tab !== 'approved' && <>
                <button type="button" onClick={() => setPicked(new Set(list.filter(x => x.status === 'open').map(x => x.k)))} style={btnD()}>Select all shown</button>
                <button type="button" disabled={!picked.size || rv.busy} onClick={approveSel} style={{ ...btnD('primary'), opacity: picked.size ? 1 : 0.5 }}>✓ Approve selected{picked.size ? ` (${picked.size})` : ''}</button>
              </>}
              <span style={{ fontSize: 12, color: TK.muted }}>Click a SKU to check it: purchase lines, packaging, trend — exclude or override right there.</span>
            </div>
            {!list.length ? <div style={{ fontSize: 13, color: TK.muted, padding: '12px 0' }}>{tab === 'open' ? '✓ Nothing left to review this month — you can sign it off.' : 'Nothing here.'}</div> : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr><th style={{ ...th, width: 28 }} /><th style={th}>SKU</th><th style={th}>Why it's here</th><th style={{ ...th, textAlign: 'right' }}>COGS</th><th style={th}>Status</th><th style={th} /></tr></thead>
                <tbody>{list.map(x => (
                  <tr key={x.k} style={{ cursor: 'pointer' }} onClick={() => setSel(x.k)}>
                    <td style={td} onClick={e => e.stopPropagation()}>{x.status === 'open' && <input type="checkbox" aria-label={`Select ${x.k}`} checked={picked.has(x.k)} onChange={() => toggle(x.k)} />}</td>
                    <td style={td}><b>{x.k}</b><div style={{ fontSize: 12, color: TK.muted }}>{[x.sub, x.cat].filter(Boolean).join(' · ')}</div></td>
                    <td style={{ ...td, maxWidth: 360 }}>{x.reasons.slice(0, 3).map((r, i) => <div key={i} style={{ color: r.code === 'health' || r.code === 'changed' ? TK.red : TK.ink }}>{r.text}</div>)}{x.reasons.length > 3 && <div style={{ fontSize: 12, color: TK.muted }}>+{x.reasons.length - 3} more</div>}{!x.reasons.length && <span style={{ color: TK.muted }}>Adjusted</span>}</td>
                    <td style={{ ...td, ...NUM, textAlign: 'right', whiteSpace: 'nowrap' }}>{unit(x.cogs)}{x.prev > 0 && <div style={{ fontSize: 12, color: TK.muted }}>{signedPct(x.cogs / x.prev - 1)} vs prev</div>}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{x.status === 'approved' ? <span style={{ color: TK.good, fontWeight: 600 }}>✓ {who(x.approvedBy, x.approvedAt)}</span> : <span style={{ color: x.tier === 'info' ? TK.muted : TK.amberInk, fontWeight: 600 }}>{x.tier === 'info' ? 'Also flagged' : 'To review'}</span>}{x.adjusted && <div style={{ fontSize: 12, color: TK.amberInk }}>✎ adjusted</div>}</td>
                    <td style={td} onClick={e => e.stopPropagation()}>{x.status === 'open' && <button type="button" disabled={rv.busy} onClick={() => rv.approve([x.k]).catch(e => setErr(e.message))} style={btnD()}>✓ Approve</button>}</td>
                  </tr>))}</tbody>
              </table>)}
          </>}
          {data && tab === 'changed' && (!data.changed?.length ? <div style={{ fontSize: 13, color: TK.muted }}>{data.signoff ? 'Nothing changed since sign-off.' : `${monthLabel(month)} is not signed off yet.`}</div> : (
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={th}>SKU</th><th style={{ ...th, textAlign: 'right' }}>At sign-off</th><th style={{ ...th, textAlign: 'right' }}>Now</th><th style={{ ...th, textAlign: 'right' }}>Change</th></tr></thead>
              <tbody>{data.changed.map(x => <tr key={x.k} style={{ cursor: 'pointer' }} onClick={() => setSel(x.k)}>
                <td style={td}><b>{x.k}</b></td><td style={{ ...td, ...NUM, textAlign: 'right' }}>{x.was == null ? '—' : unit(x.was)}</td><td style={{ ...td, ...NUM, textAlign: 'right' }}>{x.now == null ? '—' : unit(x.now)}</td>
                <td style={{ ...td, ...NUM, textAlign: 'right' }}>{x.was > 0 && x.now != null ? signedPct(x.now / x.was - 1) : 'new / gone'}</td></tr>)}</tbody>
            </table>))}
          {data && tab === 'log' && <AdjustmentLog rv={rv} list={data.adjustments || []} onExport={exportLog} />}
          {data && <div style={{ borderTop: `1px solid ${TK.line}`, paddingTop: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {data.signoff ? <span style={{ fontSize: 12.5, color: TK.good, fontWeight: 600 }}>✓ {monthLabel(month)} signed off · {who(data.signoff.signed_by_email, data.signoff.signed_at)}{data.signoff.note ? ` · “${data.signoff.note}”` : ''}</span>
              : <span style={{ fontSize: 12.5, color: TK.muted }}>When the list is done, sign the month off.</span>}
            <SignoffBox rv={rv} />
          </div>}
        </div>
      )}
    </Drawer>
  )
}

// Every exclusion / override (newest first): what, why, who; Undo with a reason; "fixed in Tally?" when its line is gone.
export function AdjustmentLog({ rv, list, onExport, phone = false }) {
  const [undo, setUndo] = useState(null)
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 12.5, color: TK.muted }}>{list.filter(a => a.active).length} active · {list.filter(a => !a.active).length} undone</span>
        {onExport && <button type="button" onClick={onExport} style={btnD()}>Download Excel</button>}
      </div>
      {!list.length && <div style={{ fontSize: 13, color: TK.muted }}>No exclusions or overrides yet.</div>}
      {list.map(a => (
        <div key={a.id} style={{ border: `1px solid ${a.stale ? '#f0d9a8' : TK.line}`, background: a.active ? (a.stale ? TK.amberBg : TK.card) : '#f6f5f2', borderRadius: 10, padding: phone ? 12 : '8px 12px', opacity: a.active ? 1 : 0.75 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ minWidth: 0, fontSize: phone ? 13.5 : 12.5 }}><b>{a.sku || '—'}</b> · {adjText(a)}</span>
            {a.active && undo !== a.id && <button type="button" onClick={() => setUndo(a.id)} style={{ border: 'none', background: 'none', color: TK.green, fontWeight: 600, cursor: 'pointer', fontSize: phone ? 13.5 : 12, minHeight: phone ? 44 : 'auto' }}>Undo</button>}
          </div>
          <div style={{ fontSize: 12, color: TK.muted, marginTop: 2 }}>“{a.reason}” · {who(a.created_by_email, a.created_at)}
            {!a.active && ` · undone by ${who(a.removed_by_email, a.removed_at)}: “${a.removed_reason}”`}
            {a.stale && <b style={{ color: TK.amberInk }}> · this line changed or was removed in Tally — fixed? Undo the exclusion.</b>}</div>
          {undo === a.id && <ReasonForm phone={phone} title="Undo this adjustment" submit="Undo" kind="danger" onCancel={() => setUndo(null)} onSubmit={async r => { await rv.undo(a.id, r); setUndo(null) }} />}
        </div>
      ))}
    </div>
  )
}
