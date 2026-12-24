import { useNewLayout, writeNewLayout } from './layoutPrefs.js'
import { useDisplaySize, writeDisplaySize } from './displayScale.js'

// Admin-only switch on the (desktop) Profile page. Off by default; the choice is remembered for this person on this browser.
export default function LayoutSwitch({ userId }) {
  const on = useNewLayout(userId, true)
  return (
    <div style={{ background: '#fff', border: '1px solid #E1E8E4', borderRadius: 14, padding: '16px 20px', margin: '16px 0', display: 'flex', alignItems: 'center', gap: 16, fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#18221D' }}>Use new layout <span style={{ fontSize: 11, fontWeight: 600, color: '#1F5A3D', background: '#E3F3EA', borderRadius: 999, padding: '2px 8px', marginLeft: 6 }}>Preview</span></div>
        <div style={{ fontSize: 12.5, color: '#76807B', marginTop: 3 }}>The redesigned sidebar, header and Overview on screens 1024 px and wider. Only admins see this switch. Everyone else keeps the current layout.</div>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label="Use new layout" onClick={() => writeNewLayout(userId, !on)}
        style={{ width: 46, height: 26, borderRadius: 13, border: 0, cursor: 'pointer', background: on ? '#1F5A3D' : '#C9D1CC', position: 'relative', flex: 'none', transition: 'background .15s' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left .15s', boxShadow: '0 1px 3px rgba(0,0,0,.25)' }} />
      </button>
    </div>
  )
}

// "Display size" next to the layout switch: Compact (default, the 75% look on high-DPI laptops) or Larger (100% everywhere). Remembered per user.
export function DisplaySizeSwitch({ userId }) {
  const size = useDisplaySize(userId)
  const opt = (v, label) => (
    <button key={v} type="button" role="radio" aria-checked={size === v} onClick={() => writeDisplaySize(userId, v)}
      style={{ height: 32, padding: '0 16px', border: 0, borderRadius: 999, cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', background: size === v ? '#1F5A3D' : 'transparent', color: size === v ? '#fff' : '#18221D' }}>{label}</button>
  )
  return (
    <div style={{ background: '#fff', border: '1px solid #E1E8E4', borderRadius: 14, padding: '16px 20px', margin: '16px 0', display: 'flex', alignItems: 'center', gap: 16, fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#18221D' }}>Display size</div>
        <div style={{ fontSize: 12.5, color: '#76807B', marginTop: 3 }}>Compact fits more on screen (like browser zoom 75% on a high-resolution laptop). Larger shows everything at 100%. Applies to the new layout on screens 1024 px and wider.</div>
      </div>
      <div role="radiogroup" aria-label="Display size" style={{ display: 'inline-flex', gap: 2, padding: 3, borderRadius: 999, background: '#EEF2EF', flex: 'none' }}>
        {opt('compact', 'Compact')}{opt('larger', 'Larger')}
      </div>
    </div>
  )
}
