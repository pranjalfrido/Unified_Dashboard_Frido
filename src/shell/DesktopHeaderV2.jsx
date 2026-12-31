import { useState } from 'react'
import { fmtUpdated, fmtDateRangeHuman } from '../responsive/format.js'
import { headerStatusText, headerStatusIsWarn } from './estimates.js'

// The standard desktop page header (DESKTOP_DESIGN_SYSTEM.md §1c): title (and, only when there is one, a warning such as "4 days estimated") on the left; the split date
// control, Refresh (icon) and Alerts on the right. Nothing else. The date picker and bell are the app's own components (slots).
// `--gut` is defined once in index.css (.app-shell.nl) and used by the header, the tab strip and the page body.
const CSS = `
.dh2{display:flex;align-items:center;gap:12px;height:52px;padding:0 var(--gut);background:#fff;border-bottom:1px solid #e6ebe8;flex:none;font-variant-numeric:tabular-nums;position:relative;z-index:30}
.dh2 .tt{display:flex;align-items:baseline;gap:12px;min-width:0;white-space:nowrap}
.dh2 h1{margin:0;font-size:19px;font-weight:700;letter-spacing:-.02em;color:#18221d}
.dh2 .lv{font-size:12px;color:#76807b;display:inline-block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dh2 .lv i{width:7px;height:7px;border-radius:50%;background:#1f8a4c;display:inline-block;margin-right:6px;vertical-align:1px}.dh2 .lv.old i{background:#d99a1c}
.dh2 .sp{flex:1;min-width:8px}
.dh2 .crumb{font-size:14px;font-weight:500;color:#76807b}.dh2 .crumb::after{content:' ›'}
.dh2 .tt.hb{align-items:center;gap:12px}
.dh2 .tt.hb .ct{display:inline-flex;align-items:baseline;gap:8px}.dh2 .tt.hb .ct>h1+*{margin-left:4px}
.dh2 .tt.hb .crumb{font-size:13px;line-height:20px}.dh2 .tt.hb .crumb::after{content:' ›';margin-left:2px}
.dh2 .tt.hb h1{line-height:24px}
.dh2 .bk{width:32px;height:32px;border:1px solid #d6e3db;border-radius:10px;background:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;color:#1f5a3d;padding:0;margin-left:calc(12px - var(--gut,24px));flex:none}
.dh2 .bk:hover{background:#e6f0ea}.dh2 .bk:focus-visible{outline:2px solid #1f8a4c;outline-offset:2px}
.dh2 .dctl{display:flex;align-items:stretch;height:40px;border:1px solid #d6e3db;border-radius:12px;background:#fff;overflow:visible}
.dh2 .dctl .l{background:#e6f0ea;border-radius:11px 0 0 11px;display:flex;align-items:center}
.dh2 .dctl .l>div{gap:0!important}
.dh2 .dctl .drp-trigger{border:0!important;background:transparent!important;height:38px;padding:0 14px!important;font-size:13px!important;font-weight:600;color:#18221d!important;border-radius:11px 0 0 11px!important}
.dh2 .dctl .mrp-pill{border:0!important;background:transparent!important;box-shadow:none!important;height:38px;padding:0 14px!important;gap:8px!important;font-size:13px!important;font-weight:600!important;color:#18221d!important;border-radius:11px 0 0 11px!important}
.dh2 .dctl .mrp-pill svg{width:13px;height:13px;stroke:#5d6762}.dh2 .dctl .mrp-pill>span[aria-hidden]{display:none}
.dh2 .dctl .r{display:flex;align-items:center;padding:0 14px;font-size:13px;color:#76807b;white-space:nowrap}.dh2 .dctl .r b{color:#18221d;font-weight:600;margin-left:5px}
.dh2 .sq{width:40px;height:40px;border:1px solid #d6e3db;border-radius:12px;background:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;color:#1f5a3d;padding:0}
.dh2 .sq:hover{background:#e6f0ea}.dh2 .sq:disabled{opacity:.55;cursor:default}.dh2 .sq.spin svg{animation:dh2spin .9s linear infinite}
@keyframes dh2spin{to{transform:rotate(360deg)}}
.dh2 .bell-emoji{display:none}.dh2 .bell-svg{display:block!important;color:#1f5a3d}
.dh2 .alerts-bell-btn{width:40px!important;height:40px!important;border-radius:12px!important;border-color:#d6e3db!important;background:#fff!important}
.dh2 .alerts-badge{background:#c0392b!important}
`
const STALE_MS = 7 * 60 * 60 * 1000

// estimates (optional): { dataTill: '16 Dec', estimatedDays, comingIn, note } turns the warning into 'Data till 16 Dec · 4 days estimated' with an amber dot (replaces the old full-width notice strips).
// Optional slots (Product Cost): onBack (+ backLabel) puts a ‹ back button first, crumb before the title, badge after it, status text (shown only with statusWarn), right in place of the "vs" box.
export default function DesktopHeaderV2({ title, asOf, prev, onRefresh, loading, datePicker, bell, crumb = null, badge = null, status = null, right = null, noDate = false, estimates = null, statusWarn = false, onBack = null, backLabel = 'Back' }) {
  const [now] = useState(() => Date.now())
  const old = asOf ? now - new Date(asOf).getTime() > STALE_MS : false
  // Only a real warning is written next to the title (no "Live · updated ..." line any more): a page's own warning (statusWarn),
  // estimated / still-coming-in days, or data that has not been rebuilt for more than 7 hours.
  const warn = status && statusWarn ? { text: status } : estimates && headerStatusIsWarn(estimates) ? { text: headerStatusText(estimates), title: estimates.note || 'Some days on this page are estimated' } : old ? { text: `Data last updated ${fmtUpdated(asOf)}`, title: 'The data on this page has not been rebuilt for more than 7 hours' } : null
  return (
    <header className="dh2">
      <style>{CSS}</style>
      <div className={`tt${onBack ? ' hb' : ''}`}>
        {onBack && <button type="button" className="bk" onClick={onBack} aria-label={`Back to ${backLabel}`} title={`Back to ${backLabel}`}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>}
        {onBack ? <span className="ct">{crumb && <span className="crumb">{crumb}</span>}<h1>{title}</h1>{badge}</span> : <>{crumb && <span className="crumb">{crumb}</span>}<h1>{title}</h1>{badge}</>}{warn && <span className="lv old" title={warn.title}><i />{warn.text}</span>}</div>
      <span className="sp" />
      {!noDate && <div className="dctl">
        <div className="l">{datePicker}</div>
        {right || (prev && <div className="r" title="The comparison period every change arrow on this page uses">vs <b>{fmtDateRangeHuman(prev.start, prev.end, { withYear: false })}</b></div>)}
      </div>}
      {onRefresh && <button type="button" className={`sq${loading ? ' spin' : ''}`} onClick={onRefresh} disabled={loading} aria-label="Refresh data" title="Refresh">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>}
      {bell}
    </header>
  )
}
