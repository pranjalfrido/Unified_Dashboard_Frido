import { C } from '../../utils.js'
import { rsTotal } from '../../responsive/phoneMoney.js'
import { useState } from 'react'
import { Card, ShowAllButton } from '../../responsive/CardKit.jsx'
import { barColor, toneColor, monthShort, num } from './phoneHelpers.js'
import { stockLabel, SHORT_NOTE, SHORT_TIP } from '../plan/format.js'

const M = C.m

const tap = { minHeight: 44, width: '100%', display: 'flex', alignItems: 'center', gap: 10, background: 'none', border: 'none', padding: 0, textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: 'pointer' }

export function Chip({ children, tone }) {
  const col = tone ? toneColor(tone, M) : M.muted
  return <span style={{ display: 'inline-block', fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, color: col, background: tone === 'bad' ? '#fbeceb' : tone === 'warn' ? '#fbf1dc' : M.soft, whiteSpace: 'nowrap' }}>{children}</span>
}
const ownerChip = { fontSize: 12, fontWeight: 700, color: M.green, background: '#e3f1e8', borderRadius: 6, padding: '2px 7px', flex: '0 0 auto' }

export function Stat({ label, value, sub, color }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: M.muted }}>{label}</div>
      <div style={{ fontSize: 17, fontWeight: 700, color: color || M.ink, ...num }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: M.muted }}>{sub}</div>}
    </div>
  )
}

export function GapRows({ plan, rows, onAll }) {
  if (!rows.top.length) return <div style={{ fontSize: 13, color: M.muted }}>No channel targets to show.</div>
  return (
    <>
      <ChannelList rows={rows.top} closed={plan.closed} />
      {rows.more > 0 && <ShowAllButton onClick={onAll}>All channels ›</ShowAllButton>}
    </>
  )
}
export function ChannelList({ rows, closed }) {
  return (
    <div>
      {rows.map(r => {
        const w = Math.min(120, Math.max(0, r.pct ?? 0)) / 120 * 100
        const short = r.gap != null && r.gap > 0
        return (
          <div key={r.id} style={{ padding: '8px 0', borderTop: `1px solid ${M.line}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13.5, ...num }}>
              <span style={{ fontWeight: 600, minWidth: 0 }}>{r.label}</span>
              <span style={{ color: short ? M.down : M.up, fontWeight: 700, whiteSpace: 'nowrap' }}>{r.gap == null ? '' : `${short ? '−' : '+'}${rsTotal(Math.abs(r.gap))}`}</span>
            </div>
            <div style={{ position: 'relative', height: 8, borderRadius: 4, background: M.soft, margin: '6px 0 3px' }}>
              <div style={{ width: `${w}%`, height: '100%', borderRadius: 4, background: barColor(r.pct, M) }} />
              <div style={{ position: 'absolute', left: `${100 / 120 * 100}%`, top: -3, bottom: -3, width: 2, background: M.ink }} />
            </div>
            <div style={{ fontSize: 12, color: M.muted, ...num }}>{r.pct == null ? '' : `${Math.round(r.pct)}% of ${rsTotal(r.target)} ${closed ? 'target' : 'projected'}`}</div>
          </div>
        )
      })}
    </div>
  )
}

export function ProductList({ rows }) {
  return (
    <div>
      {rows.map(p => (
        <div key={`${p.category}::${p.subCategory || p.sku}`} style={{ padding: '9px 0', borderTop: `1px solid ${M.line}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }}>{p.subCategory || p.sku}</div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: M.down, whiteSpace: 'nowrap', ...num }}>−{rsTotal(p.value)}</div>
          </div>
          <div style={{ fontSize: 12, color: M.muted, ...num }}>{p.skus?.length > 1 ? `${p.skus.length} SKUs` : p.sku} · {p.rateNow.toFixed(1)} /day now vs {p.rateThen.toFixed(1)} last month</div>
          {p.skus?.length > 1 && (
            <details style={{ fontSize: 12, color: M.muted, marginTop: 2, ...num }}>
              <summary style={{ cursor: 'pointer', color: M.ink, fontWeight: 600, minHeight: 28 }}>SKUs</summary>
              {p.skus.map(k => <div key={k.sku} style={{ padding: '2px 0' }}>{k.sku} · {k.rateNow.toFixed(1)}/day vs {k.rateThen.toFixed(1)} · −{rsTotal(k.value)}</div>)}
            </details>
          )}
          {p.chips?.length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>{p.chips.map(c => <Chip key={c.id} tone={c.tone}>{c.text}</Chip>)}</div>}
        </div>
      ))}
    </div>
  )
}

export function LeverList({ plan, onPick }) {
  const closedGap = plan.open
  return (
    <div>
      {plan.levers.map(l => (
        <button key={l.id} type="button" onClick={() => onPick(l)} style={{ ...tap, borderTop: `1px solid ${M.line}`, padding: '6px 0' }}>
          <span style={ownerChip}>{l.owner}</span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 500 }}>{l.label}</span>
          <span style={{ fontWeight: 700, color: M.up, ...num }}>+{rsTotal(l.value)}</span>
          <span aria-hidden="true" style={{ color: M.muted }}>›</span>
        </button>
      ))}
      {plan.otherValue > 0 && (
        <div style={{ ...tap, cursor: 'default', borderTop: `1px solid ${M.line}`, padding: '6px 0', color: M.muted }}>
          <span style={{ ...ownerChip, color: M.muted, background: M.soft }}>Others</span>
          <span style={{ flex: 1, fontSize: 13.5 }}>Other teams' levers</span>
          <span style={{ fontWeight: 700, ...num }}>+{rsTotal(plan.otherValue)}</span>
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: closedGap > 0 ? '#fbeceb' : '#e3f1e8', borderRadius: 10, padding: '10px 12px', marginTop: 8, minHeight: 44, fontSize: 13.5, fontWeight: 700, color: closedGap > 0 ? M.down : M.up }}>
        <span>{closedGap > 0 ? 'Still open' : 'Gap fully covered'}</span><span style={num}>{rsTotal(closedGap)}</span>
      </div>
    </div>
  )
}

export function StockList({ stock }) {
  const [open, setOpen] = useState(null) // the category whose note is open (tap the Short figure)
  if (!stock) return null
  const rows = stock.rows.slice(0, 6)
  return (
    <Card title={`Stock for the next ${stock.days} days`} sub={`Units the plan needs vs ready stock. ${SHORT_NOTE}.`}>
      {rows.length === 0 && <div style={{ fontSize: 13, color: M.muted }}>No stock figures yet.</div>}
      {rows.map(r => {
        const cover = r.cover == null ? 0 : Math.min(1.5, r.cover) / 1.5 * 100, sl = stockLabel(r)
        return (
          <div key={r.category} style={{ padding: '8px 0', borderTop: `1px solid ${M.line}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, ...num }}>
              <span style={{ fontWeight: 600 }}>{r.category}</span>
              {sl.tip
                ? <button type="button" onClick={() => setOpen(o => (o === r.category ? null : r.category))} aria-expanded={open === r.category} title={sl.tip} style={{ font: 'inherit', fontWeight: 700, color: M.down, background: 'none', border: 0, padding: 0, textDecoration: 'underline dotted', textUnderlineOffset: 3, cursor: 'pointer' }}>{sl.label}</button>
                : <span style={{ fontWeight: 700, color: M.up }}>{sl.label}</span>}
            </div>
            <div style={{ position: 'relative', height: 8, borderRadius: 4, background: M.soft, marginTop: 6 }}>
              <div style={{ width: `${cover}%`, height: '100%', borderRadius: 4, background: r.short > 0 ? M.down : M.up }} />
              <div style={{ position: 'absolute', left: `${100 / 1.5}%`, top: -3, bottom: -3, width: 2, background: M.ink }} />
            </div>
            {open === r.category && sl.tip && <div role="note" style={{ fontSize: 11.5, color: M.muted, marginTop: 6, lineHeight: 1.4 }}>{sl.tip}</div>}
          </div>
        )
      })}
      {rows.length > 0 && <div title={SHORT_TIP} style={{ fontSize: 12, color: M.muted, marginTop: 8 }}>Shortage = sum of each product's own shortfall.</div>}
      {stock.notForSaleUnits > 0 && <div style={{ fontSize: 12, color: M.muted, marginTop: 8 }}>Not for sale, not counted: spare covers and raw materials ({Math.round(stock.notForSaleUnits).toLocaleString('en-IN')} units). Never suggested for push.</div>}
    </Card>
  )
}

export function ProfitCard({ profit }) {
  if (!profit) return null
  return (
    <Card title="Profit at this pace" sub="CM1 now vs with the levers">
      <div style={{ display: 'flex', gap: 16 }}>
        <Stat label="Today's pace" value={rsTotal(profit.now)} sub={profit.nowPct != null ? `CM1 ${profit.nowPct.toFixed(1)}%` : null} />
        <Stat label="With levers" value={rsTotal(profit.withLevers)} sub={profit.withPct != null ? `CM1 ${profit.withPct.toFixed(1)}%` : null} color={M.up} />
      </div>
    </Card>
  )
}

export function YearBars({ plan, onPick }) {
  const max = Math.max(1, ...plan.year.map(y => y.value))
  const total = plan.year.reduce((s, y) => s + y.value, 0)
  return (
    <Card title={plan.yearLabels?.title || `The ${plan.ym.slice(0, 4)} plan`} sub="Net revenue target by month. Tap a month to open it.">
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 110 }}>
        {plan.year.map(y => {
          const on = y.ym === plan.ym
          return (
            <button key={y.ym} type="button" aria-label={`${y.label} target ${rsTotal(y.value)}`} onClick={() => onPick(y.ym)}
              style={{ flex: 1, minWidth: 0, height: '100%', minHeight: 44, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
              <div style={{ width: '100%', height: `${y.value / max * 100}%`, background: on ? M.green : M.g4, borderRadius: 3 }} />
            </button>
          )
        })}
      </div>
      <div style={{ display: 'flex', gap: 3, marginTop: 4 }}>{plan.year.map(y => <div key={y.ym} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: y.ym === plan.ym ? M.green : M.muted, fontWeight: y.ym === plan.ym ? 700 : 400 }}>{y.label.slice(0, 1)}</div>)}</div>
      <div style={{ fontSize: 12.5, color: M.muted, marginTop: 8, ...num }}>{plan.yearLabels?.total || 'Full year'} {rsTotal(total)} · {monthShort(plan.ym)} {rsTotal(plan.year.find(y => y.ym === plan.ym)?.value)}</div>
    </Card>
  )
}
