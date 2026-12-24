import { fmtUpdated, fmtDateRangeHuman } from '../responsive/format.js'

// Desktop page header (>= 1024 px), used by the revamped pages. It owns the layout only: the live pill,
// date picker and bell are the app's own components, passed in as slots.
const CSS = `
.dhd{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 24px;background:var(--dh-bg,#eef2f0);border-bottom:1px solid #e1e8e4;flex:none;font-variant-numeric:tabular-nums}
.dhd h1{margin:0;font-size:20px;font-weight:700;color:#18221d;letter-spacing:-.015em;line-height:1.2}
.dhd-pill{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;color:#5d6762;background:#fff;border:1px solid #e1e8e4;border-radius:999px;padding:3px 10px;white-space:nowrap}
.dhd-pill i{width:6px;height:6px;border-radius:50%;background:#1f8a4c;display:inline-block}
.dhd-sp{flex:1;min-width:8px}
.dhd-vs{font-size:12px;color:#5d6762;background:#fff;border:1px solid #e1e8e4;border-radius:8px;padding:6px 10px;white-space:nowrap}
.dhd-vs b{color:#18221d;font-weight:600}
.dhd-rf{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:#fff;border:1px solid #cfdcd5;border-radius:8px;cursor:pointer}
.dhd-rf:hover{background:#e6f0ea}.dhd-rf:disabled{opacity:.55;cursor:default}.dhd-rf:focus-visible{outline:2px solid #1f5a3d;outline-offset:1px}
.dhd-rf svg{animation:none}.dhd-rf.spin svg{animation:dhdspin .9s linear infinite}
@keyframes dhdspin{to{transform:rotate(360deg)}}
.dhd-slot{display:flex;align-items:center;gap:8px}
.dhd .bell-emoji{display:none}.dhd .bell-svg{display:block!important;color:#1f5a3d}
.dhd .alerts-bell-btn{width:36px!important;height:36px!important;border-radius:10px!important;border-color:#cfdcd5!important;background:#fff!important}
.dhd .alerts-badge{background:#c0392b!important}
`

export default function DesktopHeader({ title, asOf, prev, onRefresh, loading, datePicker, live, bell }) {
  return (
    <header className="dhd">
      <style>{CSS}</style>
      <h1>{title}</h1>
      <span className="dhd-pill" title="When the data on this page was last built"><i />{asOf ? `Updated ${fmtUpdated(asOf)}` : 'Live data'}</span>
      <span className="dhd-sp" />
      {live}
      <div className="dhd-slot">{datePicker}</div>
      {prev && <span className="dhd-vs" title="The period the change arrows compare with">vs <b>{fmtDateRangeHuman(prev.start, prev.end, { withYear: false })}</b></span>}
      <button type="button" className={`dhd-rf${loading ? ' spin' : ''}`} onClick={onRefresh} disabled={loading} aria-label="Refresh data">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        Refresh
      </button>
      <div className="dhd-slot">{bell}</div>
    </header>
  )
}
