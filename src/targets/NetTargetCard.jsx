import { barView, TONE } from './cardView.js'
import { C } from '../utils.js'

const TAG = { red: ['#fbe5e2', '#c0392b'], amber: ['#fdf1d6', '#b7791f'], green: ['#e3f3ea', '#1f8a4c'] }
const CSS = `.nt-tag{font-size:11px;font-weight:700;border-radius:999px;padding:1px 7px;line-height:17px;margin-left:6px;vertical-align:middle;white-space:nowrap}
.nt-bar{position:relative;height:10px;border-radius:6px;background:#eef2f0;margin:8px 0 4px}.nt-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px}
.nt-bar u{position:absolute;top:-4px;bottom:-4px;width:2px;background:#18221d;border-radius:2px}
.nt-foot{font-size:11px;color:#76807b;line-height:1.4;margin-top:6px;white-space:normal}.nt-faint{color:#9aa39e;font-weight:500}`

function Bar({ view, h, track, light, dark, markColor, mt }) {
  const b = barView(view)
  return (
    <div className="nt-bar" role="img" aria-label={`${view.tag.text}`} style={h ? { height: h, background: track, margin: mt } : undefined}>
      {b.light > 0 && <i style={{ width: `${b.light}%`, background: light || '#cfe0d6' }} />}
      <i style={{ width: `${b.dark}%`, background: dark || '#1f5a3d' }} />
      <u style={{ left: `calc(${b.mark}% - 1px)`, ...(markColor ? { background: markColor, top: -3, bottom: -3 } : {}) }} />
    </div>
  )
}

// Laptop: drawn with the right column's own classes (.rc-*), so it matches the neighbouring cards.
function Laptop({ view, onOpen }) {
  const [tb, tc] = TAG[view.tag.tone]
  return (
    <div className="rc-c" data-net-target={view.state}>
      <style>{CSS}</style>
      <div className="rc-h"><h3>{view.title}</h3><button type="button" className="lk" onClick={() => onOpen?.(view.ym)}>{view.link}</button></div>
      <div className="rc-big">{view.big}<span className="nt-tag" style={{ background: tb, color: tc, display: 'inline', fontSize: 11, fontWeight: 700, marginTop: 0, letterSpacing: 0 }}>{view.tag.text}</span><span>{view.sub}</span></div>
      <Bar view={view} />
      {view.progress && <div className="rc-pl">{view.progress}</div>}
      {view.rows.map(r => (
        <div className="rc-row" key={r.label} title={r.title}><span>{r.label}</span><b style={r.tone ? { color: TONE[r.tone] } : undefined}>{r.value}{r.faint && <span className="nt-faint">{r.faint}</span>}</b></div>
      ))}
      {view.foot && <div className="nt-foot">{view.foot}</div>}
    </div>
  )
}

// Phone: the phone pace card's look (sales/PaceCardMobile.jsx).
function Phone({ view, onOpen }) {
  const M = C.m
  const [tb, tc] = TAG[view.tag.tone]
  const Row = ({ r }) => (
    <div title={r.title} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: `1px solid ${M.line}`, fontSize: M.type.body, color: M.ink }}>
      <span style={{ color: M.muted, minWidth: 0 }}>{r.label}</span>
      <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', flexShrink: 0, textAlign: 'right', color: r.tone ? TONE[r.tone] : M.ink }}>{r.value}{r.faint && <span style={{ color: M.muted, fontWeight: 500 }}>{r.faint}</span>}</span>
    </div>
  )
  return (
    <section aria-label={view.title} data-net-target={view.state} style={{ background: M.card, borderRadius: M.radius.card, padding: 16, boxShadow: M.cardShadow, minWidth: 0 }}>
      <style>{CSS}</style>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: M.type.cardTitle, fontWeight: 700, color: M.ink }}>{view.title}</h2>
        <button type="button" onClick={() => onOpen?.(view.ym)} style={{ font: 'inherit', fontSize: 12.5, fontWeight: 600, color: M.green, background: 'none', border: 0, padding: '8px 0 8px 8px', minHeight: 32, cursor: 'pointer', whiteSpace: 'nowrap' }}>{view.link}</button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
        <span style={{ fontSize: M.type.hero, fontWeight: 700, color: M.ink, letterSpacing: '-.02em', fontVariantNumeric: 'tabular-nums' }}>{view.big}</span>
        <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 999, padding: '2px 8px', background: tb, color: tc, whiteSpace: 'nowrap' }}>{view.tag.text}</span>
      </div>
      <div style={{ fontSize: 12, color: M.muted }}>{view.sub}</div>
      <Bar view={view} h={8} track={M.line} light="#cfe0d6" dark={M.green} markColor={M.ink} mt="12px 0 6px" />
      {view.progress && <div style={{ fontSize: 12, color: M.muted, marginBottom: 6, fontVariantNumeric: 'tabular-nums' }}>{view.progress}</div>}
      {view.rows.map(r => <Row key={r.label} r={r} />)}
      {view.foot && <div style={{ fontSize: 12, color: M.muted, lineHeight: 1.4, marginTop: 8 }}>{view.foot}</div>}
    </section>
  )
}

export default function NetTargetCard({ view, variant = 'laptop', onOpenTargetPlan }) {
  if (!view) return null
  return variant === 'phone' ? <Phone view={view} onOpen={onOpenTargetPlan} /> : <Laptop view={view} onOpen={onOpenTargetPlan} />
}
