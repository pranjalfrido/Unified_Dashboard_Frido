// ONE quick-filter pill row for the whole new (desktop) layout (preview round 3, A1).
// Look = the P&L Product table pills: rounded chip, count in grey, selected one dark green with white text.
// A status dot (options[i].dot) sits inside the pill. Segmented toggles (Daily/Weekly, Gross/Net) stay shell/Seg.
//
// options: [value, label, extra?] tuples or { id | value, label, count?, dot?, title?, disabled? } objects.
import { ensureSegCss } from './segCss.js'

const norm = o => (Array.isArray(o)
  ? { v: o[0], label: o[1], ...(o[2] || {}) }
  : { v: o.id !== undefined ? o.id : o.value, label: o.label, title: o.title, dot: o.dot, count: o.count, disabled: o.disabled })

export function FilterPills({ value, options, onChange, label, className = '', style, as: As = 'div' }) {
  ensureSegCss()
  return (
    <As className={`fpills${className ? ' ' + className : ''}`} role="group" aria-label={label} style={style}>
      {options.map(o0 => {
        const o = norm(o0)
        const on = value === o.v
        return (
          <button key={String(o.v)} type="button" className={`fpill${on ? ' on' : ''}`} aria-pressed={on} disabled={o.disabled} title={o.title} onClick={() => onChange(o.v)}>
            {o.dot && <i className="d" style={{ background: o.dot }} />}{o.label}{o.count != null && <b>{o.count}</b>}
          </button>
        )
      })}
    </As>
  )
}

export default FilterPills
