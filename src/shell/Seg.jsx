// ONE segmented toggle for the whole new (desktop) layout (preview round 2, A4).
// The look is the one the P&L and Sales tabs already used (grey track, white raised selected segment).
// Every page's Seg / toggle delegates here; nothing below 1024 px renders it (phone and tablet keep their own toggles).
//
// options: [value, label, extra?] tuples  or  { id | value, label, disabled?, title?, dot?, count? } objects.
//          extra = { title, dot, count, disabled }.
// className: layout-only extras from the host (margin-left:auto, etc.). The look never comes from there.
import { ensureSegCss } from './segCss.js'

const norm = o => (Array.isArray(o)
  ? { v: o[0], label: o[1], ...(o[2] || {}) }
  : { v: o.id !== undefined ? o.id : o.value, label: o.label, title: o.title, dot: o.dot, count: o.count, disabled: o.disabled })

export function Seg({ value, options, onChange, label, className = '', style, as: As = 'span', wrap = false }) {
  ensureSegCss()
  return (
    <As className={`nseg${wrap ? ' wrap' : ''}${className ? ' ' + className : ''}`} role="group" aria-label={label} style={style}>
      {options.map(o0 => {
        const o = norm(o0)
        const on = value === o.v
        return (
          <button key={String(o.v)} type="button" aria-pressed={on} disabled={o.disabled} title={o.title} onClick={() => onChange(o.v)}>
            {o.dot && <i className="d" style={{ background: o.dot }} />}{o.label}{o.count != null && <em>{o.count}</em>}
          </button>
        )
      })}
    </As>
  )
}

export default Seg
