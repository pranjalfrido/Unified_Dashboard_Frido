// Phone product page: calm "Why order" card (mockup demand_planning_phone_sku_need). Black and grey only; green = the order total; red = "N lost" text.
// No tiles, chips or coloured bar segments. Tap a SKU row for its working.
import { useState } from 'react'
import { Info, n0 } from './kit.jsx'
import { INFO2 } from './infoText2.js'

export const SN_CSS = `
.dp-sn{background:#fff;border-radius:16px;padding:16px 16px 6px;color:#18201c}
.dp-sn .h{display:flex;justify-content:space-between;align-items:baseline}.dp-sn .h b{font-size:15px;font-weight:650}
.dp-sn .rate{font-size:12px;color:#858f8a;margin-top:3px}.dp-sn .rate button{all:unset;cursor:pointer;color:#18201c;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:2px;font-weight:600}
.dp-sn .sum{display:flex;margin-top:14px;border-top:1px solid #e8ecea;border-bottom:1px solid #e8ecea}
.dp-sn .sum>div{flex:1;padding:10px 0;min-width:0}.dp-sn .sum>div+div{border-left:1px solid #e8ecea;padding-left:12px}
.dp-sn .sum em{display:block;font-style:normal;font-size:11px;color:#858f8a}.dp-sn .sum b{font-size:16px;font-weight:650;font-variant-numeric:tabular-nums}.dp-sn .sum .o b{color:#1f5a3d}
.dp-sn .note{font-size:12px;color:#4a544f;margin:12px 0 4px}
.dp-sn .sku{display:block;width:100%;text-align:left;font:inherit;color:inherit;background:none;border:0;border-top:1px solid #e8ecea;padding:13px 0;cursor:pointer}
.dp-sn .sku:first-of-type{border-top:0}
.dp-sn .t{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.dp-sn .t b{font-size:13.5px;font-weight:650;word-break:break-all}.dp-sn .t small{font-size:11.5px;color:#858f8a;margin-left:6px}
.dp-sn .t .q{font-size:16px;font-weight:650;font-variant-numeric:tabular-nums}.dp-sn .t .q.z{color:#858f8a;font-weight:500}
.dp-sn .cov{display:flex;align-items:center;gap:10px;margin:8px 0 5px}.dp-sn .track{flex:1;height:4px;border-radius:2px;background:#eceeed;overflow:hidden}.dp-sn .track i{display:block;height:100%;background:#9aa39f;border-radius:2px}
.dp-sn .cov span{font-size:11px;color:#858f8a;width:74px;text-align:right;font-variant-numeric:tabular-nums}
.dp-sn .l{font-size:12px;color:#4a544f;font-variant-numeric:tabular-nums}.dp-sn .l .r{color:#b23a2e}
.dp-sn .seg{display:flex;border:1px solid #e8ecea;border-radius:9px;margin-top:12px;overflow:hidden}
.dp-sn .seg button{all:unset;box-sizing:border-box;flex:1;text-align:center;font-size:12px;padding:8px 2px;color:#4a544f;cursor:pointer;min-height:18px}.dp-sn .seg button+button{border-left:1px solid #e8ecea}.dp-sn .seg button.on{background:#f1f3f2;font-weight:650;color:#18201c}
.dp-sn .work{margin-top:10px;font-size:12px;color:#4a544f}.dp-sn .work div{display:flex;justify-content:space-between;gap:10px;padding:5px 0;font-variant-numeric:tabular-nums}
.dp-sn .work div.tot{border-top:1px solid #e8ecea;margin-top:4px;padding-top:8px;color:#18201c;font-weight:650}
.dp-sn .foot{font-size:11px;color:#858f8a;padding:10px 0 12px;border-top:1px solid #e8ecea;line-height:1.45}
`

export default function SkuNeedCard({ model, planText, forecastTotal, methods, onPick, onForecast }) {
  const [open, setOpen] = useState(null)
  const { lines } = model
  const expanded = open != null && lines.some(l => l.sku === open)
  return (
    <section className="dp-sn" aria-label="Why order" data-testid="sku-need">
      <style>{SN_CSS}</style>
      <div className="h"><b>Why order {n0(model.total)}</b><Info text={INFO2.dvOrderMaths} label="About order maths" /></div>
      {expanded
        ? <div className="seg" role="group" aria-label="Planning rate" data-testid="sn-seg">{methods.map(m => <button key={m.id} type="button" className={m.on ? 'on' : ''} aria-pressed={m.on} onClick={() => onPick(m.id)}>{m.label} · {n0(m.total)}</button>)}</div>
        : <>
          {planText && <div className="rate" data-testid="sn-rate">Planning at {planText} · <button type="button" onClick={onForecast}>Forecast gives {n0(forecastTotal)}</button></div>}
          <div className="sum" data-testid="sn-sum">
            <div><em>Need</em><b>{n0(model.needTotal)}</b></div>
            <div><em>Stock + PO</em><b>{n0(model.haveTotal)}</b></div>
            <div className="o"><em>Order</em><b>{n0(model.total)}</b></div>
          </div>
          <div className="note" data-testid="sn-note">{model.note}</div>
        </>}
      {lines.map((l, i) => {
        const on = open === l.sku
        return (
          <button key={l.sku} type="button" className="sku" data-testid="sn-row" aria-expanded={on} onClick={() => setOpen(on ? null : l.sku)} style={expanded && i === 0 ? { borderTop: 0 } : undefined}>
            <div className="t"><div><b>{l.code}</b><small>{[l.colour, l.size].filter(Boolean).join(' · ')}{on ? ' ▴' : ''}</small></div><span className={`q${l.order > 0 ? '' : ' z'}`} data-testid="sn-order">{l.orderText}</span></div>
            <div className="cov"><div className="track"><i style={{ width: `${l.pct}%` }} /></div><span>{l.coverText}</span></div>
            {on
              ? <>
                <div className="work" data-testid="sn-work">
                  {l.work.map(w => <div key={w.key}><span>{w.label}</span><span>{n0(w.v)}</span></div>)}
                  <div className="tot"><span>Order now</span><span>{l.orderText}</span></div>
                </div>
                {l.lostNote && <div className="l" style={{ marginTop: 6 }}><span className="r">{l.lostNote.split(' · ')[0]}</span>{l.lostNote.includes(' · ') ? ` · ${l.lostNote.split(' · ').slice(1).join(' · ')}` : ''}</div>}
              </>
              : !expanded && <div className="l">{l.detail.base}{l.detail.red && <> · <span className="r">{l.detail.red}</span></>}{l.detail.tail ? ` · ${l.detail.tail}` : ''}</div>}
          </button>)
      })}
      {!expanded && <div className="foot">{model.foot}</div>}
    </section>
  )
}
