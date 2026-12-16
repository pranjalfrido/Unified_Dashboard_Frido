// Historical inventory section on Inventory Health (admin only; InventoryHealthPage / InventoryHealthMobile load this
// file with React.lazy, so Health's own bundle and first render do not wait for it). Collapsed by default: one line with
// the range's opening → closing and a sparkline, from the small summary request sent once Health has rendered. The
// expanded view (cards, chart, tabs, Excel) is a second lazy chunk and its detail request is sent only on Expand.
import { lazy, Suspense, useMemo, useState } from 'react'
import { C } from '../../utils.js'
import { IC, GlassCard, fmtNum } from '../theme.jsx'
import Sparkline from '../../responsive/Sparkline.jsx'
import Skeleton from '../../responsive/Skeleton.jsx'
import { useHistory, historyFilters, resolveRange, dayRows, headline, fmtDay } from './historyData.js'

const HistoryDetail = lazy(() => import('./HistoryDetail.jsx'))
const HistoryMobilePanel = lazy(() => import('./HistoryMobilePanel.jsx'))
const M = C.m
const LS_KEY = 'inv-history-expanded'

const readOpen = () => { try { return localStorage.getItem(LS_KEY) === '1' } catch { return false } }
const saveOpen = v => { try { localStorage.setItem(LS_KEY, v ? '1' : '0') } catch { /* private mode: keep it in memory only */ } }

function summaryText(head) {
  if (!head) return null
  const pct = head.changePct == null ? '' : ` (${head.changePct >= 0 ? '+' : ''}${head.changePct.toFixed(1)}%)`
  return { open: fmtNum(head.open.total), close: fmtNum(head.close.total), pct, up: head.change >= 0 }
}

export default function HistorySection({ filters, search = '', phone = false }) {
  const [open, setOpen] = useState(() => (phone ? false : readOpen()))
  const [range, setRange] = useState({ preset: 30 })
  const r = resolveRange(range)
  const hf = useMemo(() => historyFilters(filters, phone ? '' : search), [filters, search, phone])
  const body = useMemo(() => ({ ...hf, from: r.from, to: r.to }), [hf, r.from, r.to])
  const summary = useHistory({ kind: 'summary', ...body }, true, { defer: true })
  const rows = summary.data ? dayRows(summary.data.days, r.from, r.to) : null
  const head = rows ? headline(rows) : null
  const st = summaryText(head)
  const spark = rows ? rows.map(x => x.total) : []
  const rangeText = `${fmtDay(r.from)} – ${fmtDay(r.to)}`
  const toggle = () => { const v = !open; setOpen(v); if (!phone) saveOpen(v) }

  const line = summary.error ? <span>History unavailable</span>
    : !st ? (summary.data ? <span>No history in this range</span> : <Skeleton width={180} height={12} />)
    : <span>{st.open} → {st.close}<b style={{ color: phone ? (st.up ? M.up : M.down) : (st.up ? IC.positive : IC.negative), fontWeight: 600 }}>{st.pct}</b></span>

  if (phone) {
    return (
      <>
        <button type="button" onClick={toggle} aria-label="Open historical inventory"
          style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 52, padding: '10px 14px', borderRadius: 14, border: `1px solid ${M.line}`, background: M.card, boxShadow: M.cardShadow, textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: 'pointer' }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ display: 'block', fontSize: 13.5 }}>Historical inventory</b>
            <span style={{ display: 'block', fontSize: 12, color: M.muted, marginTop: 1 }}>{rangeText}</span>
            <span style={{ display: 'block', fontSize: 12, color: M.muted }}>{line}</span>
          </span>
          {spark.filter(v => v != null).length > 1 && <Sparkline values={spark} width={56} height={20} color={M.green} label="Total inventory per day" />}
          <span aria-hidden="true" style={{ fontWeight: 700, color: M.green, fontSize: 18 }}>›</span>
        </button>
        {open && (
          <Suspense fallback={null}>
            <HistoryMobilePanel open onClose={() => setOpen(false)} filters={filters} hf={hf} range={range} setRange={setRange} />
          </Suspense>
        )}
      </>
    )
  }

  return (
    <div className="inv-history"><GlassCard
      title={`Historical inventory · ${rangeText}`}
      note={line}
      action={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {spark.filter(v => v != null).length > 1 && <Sparkline values={spark} width={96} height={22} color={IC.acc} label="Total inventory per day" />}
          <button type="button" onClick={toggle} aria-expanded={open}
            style={{ fontSize: 11, fontWeight: 600, color: IC.acc, background: IC.accDim, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '5px 10px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {open ? 'Collapse ▴' : 'Expand ▾'}
          </button>
        </div>
      }
      style={open ? undefined : { paddingBottom: 4 }}>
      {open && (
        <Suspense fallback={<Skeleton height={320} />}>
          <HistoryDetail filters={filters} hf={hf} range={range} setRange={setRange} />
        </Suspense>
      )}
    </GlassCard></div>
  )
}
