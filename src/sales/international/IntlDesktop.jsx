// Sales > International, desktop (≥1024 px). Rendered inside ChannelTabV2's .sv2 page (its card / table styles).
import { useMemo, useState } from 'react'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { Delta } from '../desktop/ui.jsx'
import Info, { INFO_CSS } from '../../overview/desktop/InfoTip.jsx'
import {
  useIntlSales, headline, countrySplit, storeRows, monthlySeries, productRows, summaryLines, localMoney, rangeLabel, monLabel, storeColour, shareOf, RULES_TEXT,
} from './intlModel.js'

const CSS = `
.intl .hero{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;flex-wrap:wrap}
.intl .lab{font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--g)}
.intl .big{font-size:40px;font-weight:700;letter-spacing:-.02em;line-height:1.1;margin:6px 0 4px;display:flex;align-items:center;gap:10px}
.intl .big .dl{font-size:12px}
.intl .sub{color:var(--mu);font-size:13px}
.intl .sum{margin:10px 0 0;padding:0;list-style:none;font-size:13px;line-height:1.55}
.intl .sum li::before{content:'•';color:var(--g);margin-right:7px}
.intl .cs{flex:0 1 380px;min-width:280px;background:#eef6f1;border-radius:14px;padding:14px 16px}
.intl .cs .bar{display:flex;height:10px;border-radius:6px;overflow:hidden;background:#dde7e1;margin:10px 0 8px}
.intl .cs .bar i{display:block;height:100%}
.intl .cs .row{display:flex;justify-content:space-between;font-size:12.5px;padding:3px 0}
.intl .k{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:6px;vertical-align:0}
.intl .kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));margin-top:16px;border-top:1px solid var(--ln);padding-top:12px}
.intl .kpi{padding:2px 12px;border-left:1px solid var(--ln);min-width:0}.intl .kpi:first-child{border-left:0;padding-left:0}
.intl .kpi .t{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mu)}
.intl .kpi .v{font-size:20px;font-weight:700;margin:4px 0 2px;display:flex;gap:8px;align-items:center;white-space:nowrap}
.intl .kpi .w{font-size:12px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.intl .tr{position:relative}
.intl .tr svg{display:block;width:100%;overflow:visible}
.intl .tr .lg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;color:var(--mu);margin-top:8px}
.intl .tbl td.st{font-weight:700;white-space:nowrap}
.intl .tbl .sh{display:inline-block;width:64px;height:6px;border-radius:4px;background:#eef1ef;vertical-align:middle;margin-right:8px;position:relative;overflow:hidden}
.intl .tbl .sh i{position:absolute;left:0;top:0;bottom:0;border-radius:4px}
.intl .chip{font-size:10.5px;font-weight:700;border-radius:5px;padding:1px 6px;background:#e6f0ea;color:var(--g);margin-left:6px;white-space:nowrap}
.intl .chip.am{background:#fcf0dc;color:var(--am)}
.intl .side{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:start}
@media (max-width:1180px){.intl .side{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.intl .mini td{padding:8px 6px}
.intl .lk{font:inherit;font-size:12.5px;font-weight:600;color:var(--g);background:none;border:0;padding:8px 0 0;cursor:pointer}
.intl .skel{border-radius:18px;background:linear-gradient(90deg,#f2f6f4 25%,#e6ece9 50%,#f2f6f4 75%);background-size:200% 100%;animation:intlsk 1.2s infinite}
@keyframes intlsk{to{background-position:-200% 0}}
@media (max-width:1280px){.intl .kpis{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:12px}.intl .kpi:nth-child(4){border-left:0;padding-left:0}}
`

function Hero({ data }) {
  const h = headline(data)
  const cs = countrySplit(data)
  const lines = summaryLines(data)
  const pr = rangeLabel(data.prevStart, data.prevEnd)
  const kpis = [
    { t: 'Orders', v: fmtN(h.orders), d: h.delta.orders, w: `was ${fmtN(h.prev.orders)}` },
    { t: 'Avg order value', v: fmt(h.aov), d: h.delta.aov, w: `was ${fmt(h.prev.aov)}`, tip: 'Revenue without VAT ÷ orders, in ₹.' },
    { t: 'Units', v: fmtN(h.units), d: h.delta.units, w: `was ${fmtN(h.prev.units)}` },
    { t: 'Customers', v: fmtN(h.custs), d: h.delta.custs, w: `was ${fmtN(h.prev.custs)}` },
    { t: 'Cancelled', v: `${h.cancelPct.toFixed(1)}%`, w: `${fmtN(h.cxlOrders)} order${h.cxlOrders === 1 ? '' : 's'} · not in revenue` },
    { t: 'Refunded', v: fmt(h.refundEx), w: `${h.refundPct.toFixed(1)}% of revenue · by order date`, tip: 'Refunds on orders placed in this period (Shopify only; Amazon UAE returns are not in the data yet). Revenue above is before refunds, as on the D2C tab.' },
  ]
  return (
    <section className="card" aria-label="International sales headline">
      <div className="hero">
        <div style={{ minWidth: 0, flex: '1 1 420px' }}>
          <div className="lab">International · revenue without VAT, in ₹ <Info text={RULES_TEXT} /></div>
          <div className="big">{fmt(h.ex)} <Delta value={h.delta.ex} /></div>
          <div className="sub">{fmt(h.inv)} with VAT · {fmtN(h.orders)} orders · {fmt(h.prev.ex)} in {pr}</div>
          {lines.length > 0 && <ul className="sum">{lines.map(l => <li key={l}>{l}</li>)}</ul>}
        </div>
        {cs.length > 0 && (
          <div className="cs">
            <div className="lab" style={{ color: 'var(--tx)' }}>By country</div>
            <div className="bar" role="img" aria-label={cs.map(c => `${c.name} ${c.share.toFixed(0)}%`).join(', ')}>
              {cs.map((c, i) => <i key={c.country} style={{ width: `${c.share}%`, background: ['#1f5a3d', '#5e9a78', '#8fb8a0', '#c4dccd'][i] || '#c4dccd' }} />)}
            </div>
            {cs.map((c, i) => <div className="row" key={c.country}><span><i className="k" style={{ background: ['#1f5a3d', '#5e9a78', '#8fb8a0', '#c4dccd'][i] || '#c4dccd' }} />{c.name}</span><b>{fmt(c.ex)} · {c.share.toFixed(0)}%</b></div>)}
          </div>
        )}
      </div>
      <div className="kpis">
        {kpis.map(k => (
          <div className="kpi" key={k.t}>
            <div className="t">{k.t}{k.tip && <> <Info text={k.tip} /></>}</div>
            <div className="v">{k.v}{k.d !== undefined && <Delta value={k.d} />}</div>
            <div className="w">{k.w}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

// Stacked monthly bars (revenue without VAT by store); months in the selected range are full colour, the rest faded.
function Trend({ data }) {
  const s = useMemo(() => monthlySeries(data), [data])
  const [hover, setHover] = useState(null)
  const W = 1000, H = 190, PB = 22, PT = 18
  const n = s.rows.length, gap = 10, bw = Math.max(8, (W - gap * (n - 1)) / n)
  const y = v => (v / s.max) * (H - PB - PT)
  const hv = hover != null ? s.rows[hover] : null
  return (
    <section className="card tr" aria-label="Monthly international sales">
      <div className="ct"><div><h3>Monthly sales by store</h3><span className="s">revenue without VAT, last {n} months · the selected period in full colour</span></div>
        {hv && <span className="m"><b style={{ color: 'var(--tx)' }}>{hv.label}{hv.partial ? ' (so far)' : ''}:</b> {fmt(hv.total)} · {fmtN(hv.orders)} orders{s.stores.filter(st => hv.by[st] > 0).map(st => ` · ${st} ${fmt(hv.by[st])}`).join('')}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} height={H} preserveAspectRatio="none" role="img" aria-label={`Monthly international revenue; peak ${s.peak ? `${s.peak.label} ${fmt(s.peak.total)}` : 'none'}`} onMouseLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={H - PB} y2={H - PB} stroke="#e3e9e5" />
        {s.rows.map((r, i) => {
          const x = i * (bw + gap)
          let acc = 0
          return (
            <g key={r.mon} onMouseEnter={() => setHover(i)} opacity={r.inRange || hover === i ? 1 : 0.5}>
              <rect x={x} y={0} width={bw} height={H} fill="transparent" />
              {s.stores.map(st => { const h = y(r.by[st] || 0); acc += h; return h > 0 ? <rect key={st} x={x} y={H - PB - acc} width={bw} height={h} fill={storeColour(st)} /> : null })}
              {r.total > 0 && (r.inRange || hover === i || r === s.peak) && <text x={x + bw / 2} y={H - PB - y(r.total) - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="#18221d">{fmt(r.total)}</text>}
              {(n <= 18 || i % 2 === 0) && <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize="11" fill={r.inRange ? '#18221d' : '#76807b'} fontWeight={r.inRange ? 700 : 400}>{r.label}</text>}
            </g>
          )
        })}
      </svg>
      <div className="lg">{s.stores.map(st => <span key={st}><i className="k" style={{ background: storeColour(st) }} />{st}</span>)}</div>
    </section>
  )
}

function Stores({ data }) {
  const rows = storeRows(data)
  const pr = rangeLabel(data.prevStart, data.prevEnd)
  if (!rows.length) return null
  return (
    <section className="card" aria-label="International stores">
      <div className="ct"><div><h3>Stores</h3><span className="s">each store in its own currency and in ₹ · change vs {pr}</span></div></div>
      <div className="scr">
        <table className="tbl">
          <thead><tr><th>Store</th><th className="r">Sales (local)</th><th className="r">₹ without VAT</th><th className="r">₹ with VAT</th><th className="r">Orders</th><th className="r">AOV</th><th className="r">Units</th><th>Share</th><th className="r">Change</th><th className="r">Cancelled</th><th className="r">Refunded</th></tr></thead>
          <tbody>
            {rows.map(s => (
              <tr key={s.store}>
                <td className="st"><i className="k" style={{ background: s.colour }} />{s.store}{s.isNew && <span className="chip">new</span>}{s.gone && <span className="chip am">no sales now</span>}</td>
                <td className="r">{localMoney(s.localCur, s.ccy)}</td>
                <td className="r b">{fmt(s.cur.ex)}</td>
                <td className="r m">{fmt(s.cur.inv)}</td>
                <td className="r">{fmtN(s.cur.orders)}</td>
                <td className="r">{s.cur.orders ? <>{fmt(s.cur.aov)}<span className="m"> · {localMoney(s.aovLocal, s.ccy)}</span></> : '—'}</td>
                <td className="r">{fmtN(s.cur.units)}</td>
                <td className="nw"><span className="sh"><i style={{ width: `${s.share}%`, background: s.colour }} /></span>{s.share.toFixed(0)}%</td>
                <td className="r">{s.isNew ? <span className="m">was ₹0</span> : <Delta value={s.delta} />}</td>
                <td className="r">{s.cur.cxlOrders ? fmtN(s.cur.cxlOrders) : <span className="m">0</span>}</td>
                <td className="r">{s.cur.refundEx ? fmt(s.cur.refundEx) : <span className="m">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Products({ data }) {
  const rows = productRows(data)
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, 10)
  return (
    <section className="card" aria-label="International top products">
      <div className="ct"><div><h3>Top products</h3><span className="s">revenue without VAT · change vs the period before</span></div></div>
      {rows.length === 0 ? <div className="empty">No products sold in this period.</div> : (
        <div className="scr">
          <table className="tbl">
            <thead><tr><th>Product</th><th>Store</th><th className="r">Units</th><th className="r">Orders</th><th className="r">₹ without VAT</th><th>Share</th><th className="r">Change</th></tr></thead>
            <tbody>
              {shown.map(p => (
                <tr key={p.key}>
                  <td style={{ minWidth: 0 }}><div className="b" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 460 }} title={p.name}>{p.name}</div><div className="m">{p.sku || 'no SKU on the order line'}{p.category ? ` · ${p.category}` : ''}</div></td>
                  <td className="m nw">{p.stores}</td>
                  <td className="r">{fmtN(p.units)}</td>
                  <td className="r">{fmtN(p.orders)}</td>
                  <td className="r b">{fmt(p.ex)}</td>
                  <td className="nw"><span className="sh"><i style={{ width: `${Math.min(100, p.share)}%`, background: 'var(--g)' }} /></span>{p.share.toFixed(1)}%</td>
                  <td className="r">{p.isNew ? <span className="chip">new</span> : <Delta value={p.delta} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 10 && <button type="button" className="lk" onClick={() => setAll(a => !a)}>{all ? 'Show top 10' : `Show all ${rows.length} products`}</button>}
    </section>
  )
}

function Side({ data }) {
  const src = data.sources.filter(s => s.orders > 0)
  const srcTotal = src.reduce((a, s) => a + s.ex, 0)
  const unf = data.unfulfilled.filter(u => u.orders > 0)
  return (
    <div className="side">
      <section className="card" aria-label="Traffic sources">
        <div className="ct"><div><h3>Traffic sources</h3><span className="s">Shopify stores · UTM source or referrer</span></div></div>
        {src.length === 0 ? <div className="empty">No Shopify orders in this period.</div> : (
          <table className="tbl mini"><tbody>
            {src.slice(0, 6).map(s => <tr key={s.src}><td className="b">{s.src}</td><td className="r m">{fmtN(s.orders)} ord</td><td className="r b">{fmt(s.ex)}</td><td className="r m">{shareOf(s.ex, srcTotal).toFixed(0)}%</td></tr>)}
          </tbody></table>
        )}
      </section>
      <section className="card" aria-label="Awaiting dispatch">
        <div className="ct"><div><h3>Not yet fulfilled</h3><span className="s">Shopify orders in this period</span></div></div>
        {unf.length === 0 ? <div className="m">Every Shopify order in this period is fulfilled.</div> : (
          <table className="tbl mini"><tbody>
            {unf.map(u => <tr key={u.store}><td className="b">{u.store}</td><td className="r">{fmtN(u.orders)} order{u.orders === 1 ? '' : 's'}</td><td className="r m">oldest {rangeLabel(u.oldest, u.oldest)}</td></tr>)}
          </tbody></table>
        )}
      </section>
      <section className="card" aria-label="Exchange rates used">
        <div className="ct"><div><h3>Exchange rates used</h3><span className="s">monthly average, ₹ per unit</span></div></div>
        <table className="tbl mini"><thead><tr><th>Month</th><th className="r">USD</th><th className="r">AED</th><th className="r">GBP</th></tr></thead><tbody>
          {data.rates.map(r => <tr key={r.mon}><td>{monLabel(r.mon)}</td><td className="r">{r.usd.toFixed(2)}</td><td className="r">{r.aed.toFixed(2)}</td><td className="r m">{r.gbp.toFixed(2)}</td></tr>)}
        </tbody></table>
      </section>
    </div>
  )
}

export default function IntlDesktop({ start, end }) {
  const { data, loading, error, reload } = useIntlSales(start, end)
  return (
    <div className="intl stack">
      <style>{CSS}{INFO_CSS}</style>
      {error && <section className="card" role="alert"><b>International sales could not load.</b> <span className="m">{error}</span> <button type="button" className="btn ghost" style={{ marginLeft: 10 }} onClick={reload}>Retry</button></section>}
      {!data && loading && <><div className="skel" style={{ height: 250 }} /><div className="skel" style={{ height: 260 }} /><div className="skel" style={{ height: 220 }} /></>}
      {data && (
        <>
          <Hero data={data} />
          <Trend data={data} />
          <Stores data={data} />
          <Products data={data} />
          <Side data={data} />
          <p className="foot">{RULES_TEXT} Sources: production.fact_shopify_international_orders (Shopify) and fact_all_platform_sales_report (Amazon International).</p>
        </>
      )}
    </div>
  )
}
