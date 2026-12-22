import { forwardRef, useLayoutEffect, useRef } from 'react'

// Logistics > Performance > "Courier-wise breakdown" (new layout): every pivot (Courier, Tier, COD / Prepaid, Zone, Facility, Month) is drawn
// by the older table code in App.jsx; this wrapper gives all of them the standard detail-table look (shell/detailTableCss.js): regular dark-grey
// numbers, right-aligned, muted uppercase headers, muted group headers (Volume / Outcome % / Avg days), bold Total row, sticky header and
// first column. The ONE colour rule is applied here too: a row whose RTO % is above the table's Total row shows that cell in red.
export const CWT_CSS = `
.xg-cwt{max-height:480px;overflow:auto!important;padding:0!important;scrollbar-width:thin;scrollbar-gutter:stable;background:#fff;position:relative}
.xg-cwt.xg-cwt table{border-collapse:separate!important;border-spacing:0!important;width:100%!important;table-layout:auto!important;font-size:12.5px!important;font-variant-numeric:tabular-nums}
.xg-cwt.xg-cwt col{width:auto!important}
.xg-cwt.xg-cwt th,.xg-cwt.xg-cwt td{text-align:right!important;white-space:nowrap!important;padding:9px 12px!important;border:0!important;border-bottom:1px solid #eef1ef!important;color:#2b3430!important;background:#fff!important;font-size:12.5px!important;font-weight:400!important;box-shadow:none!important;letter-spacing:0!important;text-transform:none!important}
.xg-cwt.xg-cwt thead th{font-size:10.5px!important;font-weight:700!important;letter-spacing:.06em!important;text-transform:uppercase!important;color:#76807b!important;border-bottom:1px solid #d6e3db!important;position:sticky;top:0;z-index:3}
.xg-cwt.xg-cwt thead tr.xg-gh2 th{text-align:center!important;font-size:11px!important;font-weight:600!important;letter-spacing:.02em!important;text-transform:none!important;color:#76807b!important;background:#fff!important;border-bottom:1px solid #eef1ef!important;padding:7px 12px 4px!important;position:static}
.xg-cwt.xg-cwt th:first-child,.xg-cwt.xg-cwt td:first-child{text-align:left!important;position:sticky;left:0;z-index:2;max-width:260px;overflow:hidden;text-overflow:ellipsis;box-shadow:1px 0 0 #eef1ef!important}
.xg-cwt.xg-cwt thead th:first-child{z-index:5}
.xg-cwt.xg-cwt td:first-child{font-weight:600!important;color:#18221d!important}
.xg-cwt.xg-cwt tbody tr[style*="250, 250, 248"] td{background:#fbfcfb!important}
.xg-cwt.xg-cwt tbody tr[style*="250, 250, 248"] td:first-child{padding-left:32px!important;font-weight:500!important;color:#4a5550!important}
.xg-cwt.xg-cwt tbody tr:hover td{background:#f8faf9!important}
.xg-cwt.xg-cwt tfoot td{position:sticky;bottom:0;z-index:3;font-weight:700!important;color:#18221d!important;background:#f3f6f4!important;border-top:1px solid #d6e3db!important;border-bottom:0!important}
.xg-cwt.xg-cwt tfoot td:first-child{z-index:5}
.xg-cwt.xg-cwt td[data-bad]{color:#b5483b!important}
.xg-cwt.xg-cwt td img,.xg-cwt.xg-cwt th img{display:none!important}
.xg-pvh{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.xg-pvh .xg-pvg{display:inline-flex;gap:6px;align-items:center}
.xg-pvh .xg-pvs{width:1px;height:18px;background:#e3e9e5;margin:0 6px}
.xg-pvh .fpill{font-size:12px;padding:4px 11px}
`

// the same rule on every pivot: RTO % cell above the Total row's RTO % -> data-bad (CSS turns it red); nothing else is coloured
function markRto(box) {
  box.querySelectorAll('table').forEach(t => {
    const hr = [...t.querySelectorAll('thead tr')].filter(r => !r.classList.contains('xg-gh2')).pop()
    if (!hr) return
    const idx = [...hr.children].findIndex(th => /^RTO( %)?$/i.test((th.textContent || '').trim()))
    const tot = t.querySelector('tfoot tr')
    if (idx < 0 || !tot) return
    const num = c => { const m = /(-?[\d,]*\.?\d+)\s*%/.exec(c?.textContent || ''); return m ? parseFloat(m[1].replace(/,/g, '')) : null }
    const avg = num(tot.children[idx])
    t.querySelectorAll('tbody tr').forEach(r => {
      const c = r.children[idx]; if (!c || c.colSpan > 1) return
      const v = num(c)
      if (avg != null && v != null && v > avg) c.setAttribute('data-bad', '1'); else c.removeAttribute('data-bad')
    })
  })
}

export const CwtBox = forwardRef(function CwtBox({ on, style, children }, ref) {
  const own = useRef(null)
  const set = el => { own.current = el; if (typeof ref === 'function') ref(el); else if (ref) ref.current = el }
  useLayoutEffect(() => { if (on && own.current) markRto(own.current) })
  return <div ref={set} className={on ? 'xg-cwt' : undefined} style={on ? undefined : style}>{children}</div>
})
