// Courier allocation phone view: small shared pieces (context, card states, rows, pills, bars).
// Built on the shared phone kit (CardKit Card / ShowAllButton, CardState); only look-alikes the kit lacks live here.
import { M, useAlloc } from './ctx.js'
import { CardState } from '../../shell/Skeleton.jsx'


// Per card: skeleton while its files load, then "Couldn't load this card" + Try again (only that card).
export function Slot({ keys, shape = 'list', rows = 4, label, height, children }) {
  const { d, errs, retry } = useAlloc()
  const bad = keys.find(k => errs[k])
  const wait = keys.some(k => !d[k])
  if (bad) return <CardState m error={errs[bad]} retry={() => retry(keys)} shape={shape} rows={rows} height={height} label={label} />
  if (wait) return <CardState m loading shape={shape} rows={rows} height={height} label={label || 'Loading'} />
  return children
}

const PILL = {
  good: ['#e3f1e8', '#1f6b3e'], watch: ['#fff3d6', '#7a5a0c'], bad: ['#fbe9e7', '#a8321f'], neutral: ['#eef3f0', '#45594d'],
}
export function Pill({ tone = 'neutral', children }) {
  const [bg, fg] = PILL[tone] || PILL.neutral
  return <span style={{ display: 'inline-block', fontSize: 12, fontWeight: 700, lineHeight: '16px', padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap', background: bg, color: fg }}>{children}</span>
}

export const Rich = ({ text }) => String(text).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((s, i) => (s.startsWith('**') ? <b key={i}>{s.slice(2, -2)}</b> : <span key={i}>{s}</span>))

const clamp = n => ({ display: '-webkit-box', WebkitLineClamp: n, WebkitBoxOrient: 'vertical', overflow: 'hidden' })

// One list row: title (2 lines max) + sub (1 line) on the left, value + small line on the right, optional thin bar. Fixed minimum height.
export function Row({ title, sub, value, valueColor, small, smallColor, right, onClick, last = false, bar, pill, minH = 58, titleLines = 2 }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10, rowGap: 3, alignItems: 'start', width: '100%', minHeight: minH, padding: '8px 0', border: 'none', borderBottom: last ? 'none' : `1px solid ${M.line}`, background: 'transparent',
        textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: onClick ? 'pointer' : 'default', boxSizing: 'border-box' }}>
      <span style={{ minWidth: 0 }}>
        <span style={{ ...clamp(titleLines), fontSize: M.type.listValue, fontWeight: 600, lineHeight: '17px' }}>{title}</span>
        {sub && <span style={{ ...clamp(2), fontSize: 12, lineHeight: '16px', color: M.muted, marginTop: 1 }}>{sub}</span>}
      </span>
      <span style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
        {right ?? <>
          <span style={{ fontSize: M.type.listValue, fontWeight: 700, lineHeight: '17px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: valueColor || M.ink }}>{value}</span>
          {pill}
          {small && <span style={{ fontSize: 12, lineHeight: '16px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: smallColor || M.muted }}>{small}</span>}
        </>}
      </span>
      {bar != null && <span aria-hidden="true" style={{ gridColumn: '1 / -1', height: 3, background: M.line, borderRadius: 2, overflow: 'hidden' }}>
        <i style={{ display: 'block', height: '100%', width: `${Math.max(1, Math.min(100, bar))}%`, background: M.green, borderRadius: 2 }} />
      </span>}
    </Tag>
  )
}

// good / acceptable / replace share bar (green / mid-green / red, red only for "replace")
export function StdBar({ s }) {
  if (!s) return <div style={{ height: 8, borderRadius: 4, background: M.line, marginTop: 5 }} />
  const w = k => `${(s[k] * 100).toFixed(1)}%`
  return (
    <div role="img" aria-label={`good ${Math.round(s.good * 100)}%, acceptable ${Math.round(s.acceptable * 100)}%, replace ${Math.round(s.replace * 100)}%`} style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: M.line, marginTop: 5 }}>
      <i style={{ width: w('good'), background: M.green }} /><i style={{ width: w('acceptable'), background: M.g3 }} /><i style={{ width: w('replace'), background: M.down }} />
    </div>
  )
}
export function StdLegend() {
  const it = (c, t) => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><i style={{ width: 9, height: 9, borderRadius: 2, background: c, display: 'inline-block' }} />{t}</span>
  return <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, color: M.muted, marginTop: 8 }}>{it(M.green, 'Good')}{it(M.g3, 'Acceptable')}{it(M.down, 'Replace')}</div>
}

// Plain note under a card's rows (grey block, fixed text)
export const Note = ({ children, style }) => <div style={{ fontSize: 12, lineHeight: '16px', color: M.muted, background: M.soft, borderRadius: 10, padding: '8px 10px', marginTop: 10, ...style }}>{children}</div>
export const CardCount = ({ children }) => <span style={{ fontSize: 12, color: M.muted, whiteSpace: 'nowrap' }}>{children}</span>

// Chip row inside a card (scrolls sideways when needed, like CardKit Chips but with counts)
export function ChipsRow({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', gap: 6, overflowX: 'auto', margin: '0 -16px 8px', padding: '1px 16px', scrollbarWidth: 'none' }}>
      {options.map(o => {
        const on = o.id === value
        return (
          <button key={o.id} type="button" aria-pressed={on} onClick={() => onChange(o.id)}
            style={{ flex: '0 0 auto', minHeight: 32, padding: '0 11px', borderRadius: 999, border: `1px solid ${on ? M.green : M.line}`, background: on ? M.green : M.soft, color: on ? '#fff' : M.ink, fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: 'var(--font)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {o.label}{o.n != null ? ` ${o.n}` : ''}
          </button>
        )
      })}
    </div>
  )
}

export function Empty({ children }) { return <div style={{ fontSize: 13, color: M.muted, padding: '10px 0' }}>{children}</div> }

// 12 monthly bars, window months dark, others light; partial month hatched-light. Fixed height.
export function MonthBars({ bars, h = 64, label, ticks = true }) {
  const full = bars.filter(b => !b.partial)
  const max = Math.max(1, ...(full.length ? full : bars).map(b => b.n))
  const n = bars.length
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const mn = m => MON[+m.slice(5, 7) - 1]
  const tk = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : bars.map((_, i) => i)
  return (
    <div style={{ marginTop: 4 }}>
      <div role="img" aria-label={label} style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: h }}>
        {bars.map(b => (
          <i key={b.month} title={`${mn(b.month)}: ${b.n}`} style={{ flex: '1 1 0', minWidth: 0, height: `${Math.min(100, Math.max(4, (b.n / max) * 100))}%`, borderRadius: '3px 3px 0 0', background: b.partial ? 'repeating-linear-gradient(135deg,#9cc4ad 0 3px,#d5e6dc 3px 6px)' : b.on || b.on == null ? M.green : M.g3 }} />
        ))}
      </div>
      {ticks && <div aria-hidden="true" style={{ position: 'relative', height: 16, marginTop: 4, fontSize: 12, color: M.muted }}>
        {tk.map(i => <span key={i} style={{ position: 'absolute', top: 0, whiteSpace: 'nowrap', ...(i === 0 ? { left: 0 } : i === n - 1 ? { right: 0 } : { left: `${((i + 0.5) / n) * 100}%`, transform: 'translateX(-50%)' }) }}>{mn(bars[i].month)}</span>)}
      </div>}
    </div>
  )
}

// Split bar + legend (account mix)
export function SplitBar({ segs, total }) {
  return (
    <div>
      <div role="img" aria-label="Account mix" style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', margin: '6px 0 6px', background: M.line }}>
        {segs.map(s => <i key={s.name} title={s.name} style={{ width: `${(s.share * 100).toFixed(2)}%`, background: s.c }} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '2px 10px', fontSize: 12, color: M.muted, minHeight: 4 * 0 + 54, alignContent: 'start' }}>
        {segs.map(s => (
          <span key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, whiteSpace: 'nowrap' }}>
            <i style={{ width: 9, height: 9, borderRadius: 2, background: s.c, flex: '0 0 auto' }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{s.name}</span>
            <span style={{ flex: '0 0 auto' }}>{Math.round(s.share * 100)}%</span>
          </span>
        ))}
      </div>
      {total != null && null}
    </div>
  )
}
