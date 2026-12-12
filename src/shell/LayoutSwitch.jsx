import { useNewLayout, writeNewLayout } from './layoutPrefs.js'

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
