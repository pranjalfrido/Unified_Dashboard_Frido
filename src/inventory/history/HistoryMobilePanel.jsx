// Historical inventory on phones / tablets (< 1024 px): a full-screen view over Inventory Health, opened from the
// collapsed line under the summary card (same pattern as Out-of-stock loss). Same numbers as the laptop view: every
// value comes from historyData.js. Light mobile theme (C.m) and src/responsive pieces only.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { C } from '../../utils.js'
import { fmtNum, fmtInt } from '../theme.jsx'
import MobilePageHeader from '../../responsive/MobilePageHeader.jsx'
import KpiTile from '../../responsive/KpiTile.jsx'
import SegmentToggle from '../../responsive/SegmentToggle.jsx'
import FullScreenTable from '../../responsive/FullScreenTable.jsx'
import BottomSheet from '../../responsive/BottomSheet.jsx'
import Skeleton from '../../responsive/Skeleton.jsx'
import { Card, ShowAllButton } from '../../responsive/CardKit.jsx'
import HistoryChart from './HistoryChart.jsx'
import {
  useHistory, resolveRange, buildView, stuckStock, footnote, ignoredFilters, scopeLabel, downloadExcel,
  fmtDay, fmtIstTime, HISTORY_START, istToday, MAX_DAYS, dayDiff, addDays, dayHeader, dayWiseRows,
} from './historyData.js'

const M = C.m
const MOB_COLORS = { rtd: M.green, raw: M.g3, rawBlocked: M.g4 }
const LIST_STEP = 20
const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '')

function Row({ name, sub, value, valueSub, valueColor, last }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10, alignItems: 'baseline', padding: '10px 0', minHeight: 44, borderBottom: last ? 'none' : `1px solid ${M.line}` }}>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: M.type.listValue, fontWeight: 700, overflowWrap: 'anywhere' }}>{name}</span>
        <span style={{ display: 'block', fontSize: 12, color: M.muted, overflowWrap: 'anywhere' }}>{sub}</span>
      </span>
      <span style={{ textAlign: 'right' }}>
        <b style={{ display: 'block', fontSize: M.type.listValue, color: valueColor || M.ink, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{value}</b>
        {valueSub && <span style={{ display: 'block', fontSize: 12, color: M.muted, whiteSpace: 'nowrap' }}>{valueSub}</span>}
      </span>
    </div>
  )
}

export default function HistoryMobilePanel({ open, onClose, filters, hf, range, setRange }) {
  const today = istToday()
  const r = useMemo(() => resolveRange(range, today), [range, today])
  const body = useMemo(() => ({ ...hf, from: r.from, to: r.to }), [hf, r.from, r.to])
  const detail = useHistory({ kind: 'detail', ...body }, open, { debounce: 150 })
  const view = useMemo(() => (detail.data ? buildView(detail.data, r, today) : null), [detail.data, r, today])
  const [tab, setTab] = useState('day')
  const [mode, setMode] = useState('sub')
  const [allDays, setAllDays] = useState(false)
  const [stuckN, setStuckN] = useState(15)
  // Rows shown in the current list; back to the first page whenever the tab, window or filters change.
  const listKey = `${tab}|${stuckN}|${JSON.stringify(body)}`
  const [shownState, setShownState] = useState({ k: listKey, n: LIST_STEP })
  const shown = shownState.k === listKey ? shownState.n : LIST_STEP
  const setShown = f => setShownState({ k: listKey, n: f(shown) })
  const [fullTable, setFullTable] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [xlsErr, setXlsErr] = useState(null)
  const stuck = useMemo(() => (detail.data ? stuckStock(detail.data, stuckN, r.to, today) : null), [detail.data, stuckN, r.to, today])
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })

  // Opening pushes a history entry, so the Android / browser Back button closes the view (as Out-of-stock loss).
  useEffect(() => {
    if (!open) return
    let poppedByBack = false
    window.history.pushState({ invHistoryView: true }, '')
    const onPop = () => { if (window.history.state?.invHistoryView) return; poppedByBack = true; closeRef.current() }
    window.addEventListener('popstate', onPop)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('popstate', onPop)
      document.body.style.overflow = prev
      if (!poppedByBack && window.history.state?.invHistoryView) window.history.back()
    }
  }, [open])

  if (!open) return null
  const h = view?.head
  const ignored = ignoredFilters(filters)
  const gaps = view ? view.rows.filter(x => !x.hasData) : []
  const flags = view ? view.rows.filter(x => x.hasData && x.closedEarly) : []
  const presetChip = range.preset ? String(range.preset) : 'custom'
  const chips = [{ id: '7', label: '7d' }, { id: '15', label: '15d' }, { id: '30', label: '30d' }, { id: 'custom', label: 'Custom' }]
  const onChip = id => { if (id === 'custom') setCustomOpen(true); else setRange({ preset: Number(id) }) }
  const setCustom = (k, v) => {
    if (!v) return
    const next = { from: r.from, to: r.to, [k]: v }
    if (next.from > next.to) next[k === 'from' ? 'to' : 'from'] = v
    if (dayDiff(next.from, next.to) + 1 > MAX_DAYS) next[k === 'from' ? 'to' : 'from'] = k === 'from' ? addDays(next.from, MAX_DAYS - 1) : addDays(next.to, -(MAX_DAYS - 1))
    setRange(next)
  }
  const excel = async () => {
    setBusy(true); setXlsErr(null)
    try { await downloadExcel(view, body) } catch { setXlsErr('Excel failed, try again') } finally { setBusy(false) }
  }
  const menu = { items: [{ id: 'xlsx', group: 'Export', label: busy ? 'Building Excel…' : `Excel (max ${MAX_DAYS} days)`, onSelect: () => { if (view && !busy) excel() } }] }

  // Day-wise table: the last 7 days by default, the whole range on request; frozen first column, sideways scroll
  // inside the card only.
  const dayIdx = view ? view.rows.map((_, i) => i).slice(allDays ? 0 : Math.max(0, view.rows.length - 7)) : []
  const dwRows = view ? dayWiseRows(view, mode) : []
  const dwCols = view ? dayIdx.map(i => { const d = dayHeader(view.rows[i]); return { label: d.sub ? `${d.label} · ${d.sub}` : d.label, title: d.title } }) : []
  const tableRows = dwRows.map(x => ({ key: x.key, label: x.label, sub: x.sub, strong: x.strong, cells: dayIdx.map(i => ({ text: x.cells[i].text })) }))
  const th = { position: 'sticky', top: 0, background: '#fff', padding: '8px 8px', fontSize: 12, fontWeight: 600, color: M.muted, textAlign: 'right', whiteSpace: 'nowrap', borderBottom: `1px solid ${M.line}` }
  const td = { padding: '8px 8px', fontSize: 12.5, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', borderBottom: `1px solid ${M.line}` }
  const first = { position: 'sticky', left: 0, background: '#fff', textAlign: 'left', minWidth: 120, maxWidth: 140, whiteSpace: 'normal', overflowWrap: 'anywhere', zIndex: 1 }

  const oosList = view ? view.oos : []
  const stuckList = stuck ? stuck.rows : []

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Historical inventory" className="inv-history-mobile"
      style={{ position: 'fixed', inset: 0, zIndex: C.z.modal, background: M.bg, display: 'flex', flexDirection: 'column', paddingTop: 'var(--safe-top)' }}>
      <MobilePageHeader onBack={onClose} backLabel="Inventory" title="Historical inventory" menu={menu} />

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', padding: `10px max(12px, var(--safe-right)) calc(20px + var(--safe-bottom)) max(12px, var(--safe-left))` }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <SegmentToggle full tall label="Range" value={presetChip} onChange={onChip} options={chips} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[`${fmtDay(r.from)} – ${fmtDay(r.to)}`, scopeLabel(hf), ...(filters.category?.length ? [`${filters.category.length} categor${filters.category.length > 1 ? 'ies' : 'y'}`] : []), ...(filters.subCategory?.length ? [`${filters.subCategory.length} sub-categor${filters.subCategory.length > 1 ? 'ies' : 'y'}`] : []), ...(filters.productId?.length ? [`${filters.productId.length} product ID${filters.productId.length > 1 ? 's' : ''}`] : [])].map(t => (
              <span key={t} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 28, padding: '0 10px', borderRadius: M.radius.chip, background: M.card, border: `1px solid ${M.line}`, fontSize: 12, color: M.ink }}>{t}</span>
            ))}
            {ignored.length > 0 && <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 28, padding: '0 10px', borderRadius: M.radius.chip, background: M.soft, border: `1px solid ${M.line}`, fontSize: 12, color: M.muted }}>{ignored.join(', ')}: not applied (today-only)</span>}
          </div>
          {xlsErr && <div style={{ fontSize: 12.5, color: M.down }}>{xlsErr}</div>}

          {detail.error ? <Card><div style={{ fontSize: 13, color: M.down }}>History unavailable</div></Card> : !view ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, pointerEvents: 'none' }} aria-busy="true" aria-label="Loading historical inventory">
              <Skeleton width="100%" height={150} radius={M.radius.card} /><Skeleton width="100%" height={260} radius={M.radius.card} /><Skeleton width="100%" height={300} radius={M.radius.card} />
            </div>
          ) : (<>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
              <KpiTile deltaHidden label={`Opening · ${h ? fmtDay(h.open.date) : '—'}`} value={h ? fmtNum(h.open.total) : '—'} def={`Units at the close of ${h ? fmtDay(h.open.date, true) : 'the first day'}, the first day with data in the range (RTD + RAW + RAW blocked).`} />
              <KpiTile deltaHidden label={`Closing · ${h ? fmtDay(h.close.date) : '—'}`} value={h ? fmtNum(h.close.total) : '—'} def={h?.close.isToday ? `Today, as of the ${fmtIstTime(h.close.cutoff)} snapshot.` : 'Units at the close of the last day with data in the range.'} />
              <KpiTile label="Change" value={h ? `${sign(h.change)}${fmtNum(Math.abs(h.change)) === '—' ? '0' : fmtNum(Math.abs(h.change))}` : '—'} valueColor={h ? (h.change >= 0 ? M.up : M.down) : undefined}
                deltaText={h && h.changePct != null ? `${sign(h.change)}${Math.abs(h.changePct).toFixed(1)}%` : undefined} deltaColor={h ? (h.change >= 0 ? M.up : M.down) : undefined} def="Closing − opening, in units and %." />
              <KpiTile label="SKUs ≥1 OOS day" value={fmtInt(view.oos.length) === '—' ? '0' : fmtInt(view.oos.length)} deltaText={view.oosClose ? `${fmtInt(view.oosClose.count) === '—' ? '0' : fmtInt(view.oosClose.count)} on ${fmtDay(view.oosClose.date)}` : undefined} deltaColor={M.muted} def={`Item-master SKUs at 0 in ${scopeLabel(hf)} on at least one of the ${view.dataDays} days with data (same rule as Health's Out of Stock; ${fmtInt(view.neverStocked)} of them had no stock anywhere since 20 Oct). The small number is the count out of stock on the closing day.`} />
            </div>

            <Card title="Stock per day" sub="RTD + RAW + RAW blocked at day close">
              <HistoryChart rows={view.rows} colors={MOB_COLORS} phone ink={M.ink} muted={M.muted} line={M.line} />
            </Card>

            <SegmentToggle full tall label="History view" value={tab} onChange={setTab}
              options={[{ id: 'day', label: 'Day-wise' }, { id: 'oos', label: 'OOS days' }, { id: 'stuck', label: 'Stuck stock' }]} />

            {tab === 'day' && (
              <Card title="Day-wise" right={<button type="button" onClick={() => setFullTable(true)} style={{ minHeight: 40, padding: '0 12px', borderRadius: 10, border: `1px solid ${M.line}`, background: '#fff', color: M.green, fontSize: 13, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer' }}>Expand</button>}
                sub={`${allDays ? 'Whole range' : 'Last 7 days'} · blank = no data that day`}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  <SegmentToggle tall label="Rows" value={mode} onChange={setMode} options={[{ id: 'sub', label: 'Sub-category' }, { id: 'sku', label: 'Master SKU' }]} />
                  <SegmentToggle tall label="Days" value={allDays ? 'all' : '7'} onChange={v => setAllDays(v === 'all')} options={[{ id: '7', label: 'Last 7 days' }, { id: 'all', label: 'All days' }]} />
                </div>
                <div style={{ overflowX: 'auto', margin: '0 -16px', padding: '0 0 0 16px', WebkitOverflowScrolling: 'touch' }}>
                  <table style={{ borderCollapse: 'separate', borderSpacing: 0, minWidth: '100%' }}>
                    <thead><tr>
                      <th style={{ ...th, ...first, zIndex: 3, paddingLeft: 0 }}>{mode === 'sku' ? 'Product ID' : 'Sub-category'}</th>
                      {dwCols.map((c, i) => <th key={i} title={c.title || undefined} style={th}>{c.label}</th>)}
                    </tr></thead>
                    <tbody>
                      {tableRows.slice(0, shown).map(x => (
                        <tr key={x.key}>
                          <td style={{ ...td, ...first, paddingLeft: 0, fontWeight: x.strong ? 700 : 600, color: M.ink }} title={x.label}>{x.label}{x.sub && <span style={{ display: 'block', fontSize: 12, fontWeight: 400, color: M.muted }}>{x.sub}</span>}</td>
                          {x.cells.map((c, i) => <td key={i} style={{ ...td, fontWeight: x.strong ? 700 : 400, color: M.ink }}>{c.text}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {tableRows.length > shown && <ShowAllButton onClick={() => setShown(s => s + 50)}>Show more ({fmtInt(tableRows.length - shown)} left)</ShowAllButton>}
              </Card>
            )}

            {tab === 'oos' && (
              <Card title="OOS days" sub={`Days at 0 in ${scopeLabel(hf)} · ${view.dataDays} days with data${gaps.length ? ` · ${gaps.length} without data` : ''}`}>
                {!oosList.length && <div style={{ fontSize: 13, color: M.muted }}>No SKU went out of stock in this range.</div>}
                {oosList.slice(0, shown).map((s, i, a) => (
                  <Row key={s.ms} last={i === a.length - 1} name={s.sku} sub={`${s.sub || '—'} · ${s.facs.length ? `stock in range at: ${s.facs.join(', ')}` : s.everLast ? `no stock in range · last stocked ${fmtDay(s.everLast)}` : 'no stock since 20 Oct'}`}
                    value={`${s.oosDays} d`} valueColor={s.oosDays >= 7 ? M.down : M.ink} valueSub={`of ${s.counted} · last in ${s.lastIn ? fmtDay(s.lastIn) : '—'}`} />
                ))}
                {oosList.length > shown && <ShowAllButton onClick={() => setShown(s => s + LIST_STEP)}>Show more ({fmtInt(oosList.length - shown)} left)</ShowAllButton>}
              </Card>
            )}

            {tab === 'stuck' && (
              <Card title="Stuck stock" right={<SegmentToggle tall label="Window" value={String(stuckN)} onChange={v => setStuckN(Number(v))} options={[{ id: '15', label: '15d' }, { id: '30', label: '30d' }]} />}
                sub={`Never lower than the day before, ${fmtDay(stuck.from)} – ${fmtDay(r.to)}${stuck.gapDays ? ` · ${stuck.gapDays} days without data` : ''}`}>
                {!stuckList.length && <div style={{ fontSize: 13, color: M.muted }}>No stuck stock in this window.</div>}
                {stuckList.slice(0, shown).map((s, i, a) => (
                  <Row key={s.ms} last={i === a.length - 1} name={s.sku} sub={`${s.sub || '—'} · stock at: ${s.facs.join(', ') || '—'}`}
                    value={fmtNum(s.now)} valueSub={`${stuckN} days · ${s.change ? `+${fmtNum(s.change)}` : 'no change'}`} />
                ))}
                {stuckList.length > shown && <ShowAllButton onClick={() => setShown(s => s + LIST_STEP)}>Show more ({fmtInt(stuckList.length - shown)} left)</ShowAllButton>}
              </Card>
            )}

            <div style={{ fontSize: 12, color: M.muted, lineHeight: 1.5 }}>
              {gaps.length > 0 && <div>No data: {gaps.map(g => fmtDay(g.date) + (g.isToday ? ' (today, not written yet)' : '')).join(', ')}{gaps.some(g => !g.isToday) ? ' (sync down)' : ''}.</div>}
              {flags.length > 0 && <div>Closed before 23:00: {flags.map(f => `${fmtDay(f.date)} (${fmtIstTime(f.cutoff)})`).join(', ')}.</div>}
              <div>{footnote(detail.data?.days)}</div>
            </div>
          </>)}
        </div>
      </div>

      <FullScreenTable firstWidth={150} open={fullTable} onClose={() => setFullTable(false)} title="Day-wise inventory" note={`${fmtDay(r.from)} – ${fmtDay(r.to)} · ${scopeLabel(hf)} · blank = no data`}
        head={mode === 'sku' ? 'Product ID' : 'Sub-category'}
        cols={view ? view.rows.map(x => { const d = dayHeader(x); return { label: d.label, title: d.title } }) : []}
        rows={dwRows.slice(0, 500).map(x => ({ key: x.key, label: x.label, sub: x.sub, strong: x.strong, cells: x.cells.map(c => ({ text: c.text })) }))} />

      <BottomSheet open={customOpen} onClose={() => setCustomOpen(false)} title="Custom range" subtitle={`${fmtDay(HISTORY_START)} onwards · up to ${MAX_DAYS} days`}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
          {[['from', 'From'], ['to', 'To']].map(([k, label]) => (
            <label key={k} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: M.muted, minWidth: 0 }}>{label}
              <input type="date" value={r[k]} min={HISTORY_START} max={today} onChange={e => setCustom(k, e.target.value)}
                style={{ minHeight: 44, borderRadius: 12, border: `1px solid ${M.line}`, padding: '0 10px', fontSize: 14, fontFamily: 'var(--font)', color: M.ink, background: '#fff', minWidth: 0 }} />
            </label>
          ))}
        </div>
        <ShowAllButton onClick={() => setCustomOpen(false)}>Done</ShowAllButton>
      </BottomSheet>
    </div>,
    document.body,
  )
}
