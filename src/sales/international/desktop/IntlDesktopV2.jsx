// Sales › International, desktop (≥ 1024 px): docs/desktop/mockups/international.png. Rendered inside the Sales page's .sv2
// shell (ChannelTabV2), so the shared card / table / pill / sub-tab looks apply. Display only: every number and sentence
// comes from ./model.js, which builds it from /api/bq { phase: 'intl_sales' }. The phone view (../IntlMobile.jsx) is separate.
import { useMemo, useRef, useState } from 'react'
import { fmt, fmtN } from '../../../overview/desktop/money.js'
import { todayIST } from '../../../overview/desktop/salesTrendData.js'
import Info, { INFO_CSS } from '../../../overview/desktop/InfoTip.jsx'
import ExportButton from '../../../shell/ExportButton.jsx'
import { Delta, Seg, Modal } from '../../desktop/ui.jsx'
import { useIntlSales, prefetchIntl, storeColour, shareOf } from '../intlModel.js'
import { heroModel, insights, countryPanel, monthlyModel, dailyModel, DAILY_MAX_DAYS, daysBetween, statTiles, storesTable, ratesChip, productsModel, attentionModel, sourcesModel, footerText, dayLabel, rangeText, pct1 } from './model.js'
import { T } from './thresholds.js'
import { IX_CSS } from './css.js'

const TABS = [['', 'Overall'], ['Shopify', 'Shopify'], ['Amazon', 'Amazon']]
const NewOrDelta = ({ isNew, gone, value }) => (isNew ? <span className="dl nu">new</span> : gone ? <span className="dl dn">no sales</span> : <Delta value={value} />)

export default function IntlDesktopV2({ start, end }) {
  const [pf, setPf] = useState('')
  const { data, loading, error, reload } = useIntlSales(start, end, pf)
  const attRef = useRef(null)
  // A tab starts loading when the pointer reaches it (or it takes focus), so a click usually lands on data that is in.
  const warm = k => { if (k !== pf) prefetchIntl(start, end, k) }
  return (
    <div className="ix">
      <style>{IX_CSS}{INFO_CSS}</style>
      <div className="sr" role="tablist" aria-label="Store">
        {TABS.map(([k, l]) => <button key={l} type="button" role="tab" className="tb" aria-pressed={pf === k} aria-selected={pf === k} onPointerEnter={() => warm(k)} onFocus={() => warm(k)} onClick={() => setPf(k)}>{l}</button>)}
        <span className="sp" />
        <span className="ixn">Amounts in ₹ at the month&apos;s average rate · US has no VAT</span>
        <button type="button" className="ob" onClick={() => attRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>Fulfilment →</button>
      </div>
      {error && !data ? (
        <section className="card" role="alert"><b>International sales could not load.</b> <span className="m">{error}</span> <button type="button" className="btn ghost" onClick={reload} style={{ marginLeft: 10 }}>Retry</button></section>
      ) : !data ? <Skeleton /> : <Page data={data} attRef={attRef} stale={loading} />}
    </div>
  )
}

function Skeleton() {
  return <div aria-busy="true" aria-label="Loading international sales" style={{ display: 'grid', gap: 16 }}>{[300, 300, 220].map((h, i) => <div key={i} className="sk" style={{ height: h }} />)}</div>
}

function Page({ data, attRef, stale }) {
  const today = todayIST()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, opacity: stale ? 0.6 : 1, transition: 'opacity .15s' }}>
      <Hero data={data} today={today} />
      <Monthly data={data} today={today} />
      <Stores data={data} />
      <div className="g16">
        <Products data={data} />
        <div className="rcol">
          <Attention data={data} today={today} attRef={attRef} />
          <Sources data={data} />
        </div>
      </div>
      <footer className="ft">{footerText(data).map(t => <p key={t}>{t}</p>)}</footer>
    </div>
  )
}

// ── 1. Hero ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function Hero({ data, today }) {
  const h = useMemo(() => heroModel(data), [data])
  const ins = useMemo(() => insights(data, today), [data, today])
  const cp = useMemo(() => countryPanel(data), [data])
  return (
    <section className="card" aria-label="International revenue">
      <div className="hx">
        <div style={{ minWidth: 0 }}>
          <div className="lab">International · revenue without VAT, in ₹ <Info label="About this number" text="What customers paid, without VAT (UAE 5%, UK 20%, US none), converted to ₹ at each month's average rate. Cancelled orders and ₹0 draft orders are left out." /></div>
          <div className="big"><b>{fmt(h.ex)}</b><Delta value={h.delta} /></div>
          <div className="ctx">{fmt(h.inv)} with VAT · {fmtN(h.orders)} {h.orders === 1 ? 'order' : 'orders'} · {fmt(h.prevEx)} in {h.prevLabel}</div>
          {ins.length > 0 && <ul className="ins">{ins.map(x => <li key={x.key}><i className={`dot ${x.tone}`} aria-hidden="true" />{x.text}</li>)}</ul>}
        </div>
        {cp.rows.length > 0 && (
          <div className="bc">
            <h4>By country</h4>
            <div className="mix" role="img" aria-label={cp.rows.map(r => `${r.name} ${pct1(r.share)}`).join(', ')}>{cp.rows.map(r => <i key={r.country} style={{ width: `${r.share}%`, background: r.colour }} />)}</div>
            {cp.rows.map(r => (
              <div className="row" key={r.country}>
                <span className="n"><i className="k" style={{ background: r.colour }} />{r.name}</span>
                <b className="r">{fmt(r.ex)}</b>
                <span className="r m">{pct1(r.share)}</span>
                <span className="r">{r.prevEx ? <Delta value={r.delta} /> : <span className="dl nu">new</span>}</span>
              </div>
            ))}
            {cp.note && <div className="note">{cp.note}</div>}
          </div>
        )}
      </div>
      <div className="kpis">
        {h.kpis.map(k => (
          <div className="kpi" key={k.key}>
            <div className="l">{k.label}{k.tip && <Info label={`About ${k.label}`} text={k.tip} />}</div>
            <div className="vr"><span className="v">{k.value}</span>{k.chip ? <span className="chip">{k.chip}</span> : k.delta != null && <Delta value={k.delta} />}</div>
            <div className="w" title={k.was}>{k.was}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

// ── 2. Monthly sales by store ────────────────────────────────────────────────────────────────────────────────────────
function Monthly({ data, today }) {
  const [metric, setMetric] = useState('ex')
  // Daily (the selected period, like the other channel tabs) is the default for ranges up to ~3 months, e.g. MTD.
  const rangeKey = `${data.start}|${data.end}`
  const canDaily = daysBetween(data.start, data.end) + 1 <= DAILY_MAX_DAYS
  const [pick, setPick] = useState({ key: rangeKey, v: null })
  const view = pick.key === rangeKey && pick.v && (pick.v !== 'daily' || canDaily) ? pick.v : canDaily ? 'daily' : '18'
  const setView = v => setPick({ key: rangeKey, v })
  const months = view === 'daily' ? 18 : Number(view)
  const [hover, setHover] = useState(null)
  const m = useMemo(() => monthlyModel(data, { metric, months }), [data, metric, months])
  const tiles = useMemo(() => statTiles(data), [data])
  const val = v => (metric === 'orders' ? fmtN(v) : fmt(v))
  const toggles = (
    <div className="tg">
      <Seg label="Measure" value={metric} onChange={setMetric} options={[['ex', 'Revenue'], ['orders', 'Orders']]} />
      <Seg label="View" value={view} onChange={setView} options={[...(canDaily ? [['daily', 'Daily']] : []), ['18', '18 months'], ['12', '12 months']]} />
    </div>
  )
  const tileRow = tiles.length > 0 && (
    <div className="tiles">{tiles.map(t => (
      <div className="tile" key={t.key}><div className={`tv ${t.tone}`}>{t.value}</div><div className="tt" title={t.title}>{t.title}</div><div className="ts" title={t.sub}>{t.sub}</div></div>
    ))}</div>
  )
  if (view === 'daily') return <DailyChart data={data} today={today} metric={metric} val={val} toggles={toggles} tileRow={tileRow} />
  const lastIn = [...m.rows].reverse().find(r => r.inRange)
  const hv = hover && m.rows.find(r => r.mon === hover)
  return (
    <section className="card" aria-label="Monthly sales by store">
      <div className="ct">
        <div><h3>Monthly sales by store</h3><span className="s">without VAT, each month at its own rate · the selected period in full colour</span></div>
        {toggles}
      </div>
      <div className="ch" role="img" aria-label={`Monthly ${metric === 'orders' ? 'orders' : 'revenue'} by store, ${m.rows[0]?.label} to ${m.rows[m.rows.length - 1]?.label}`} onMouseLeave={() => setHover(null)}>
        {m.rows.map((r, idx) => {
          const edge = idx >= m.rows.length - 2 ? { left: 'auto', right: 0, transform: 'none' } : null
          const hPct = r.total / m.max * 100
          const label = r === m.peak || r === lastIn
          const live = m.live[r.mon]
          return (
            <div key={r.mon} className={`c${r.inRange ? '' : ' mu'}`} onMouseEnter={() => setHover(r.mon)}>
              {live && <span className="lv" style={{ bottom: `calc(${hPct}% + ${label ? 24 : 6}px)`, ...edge }}>{live.join(', ')} live</span>}
              {label && r.total > 0 && <span className="vl" style={{ bottom: `calc(${hPct}% + 4px)`, ...edge }}>{val(r.total)}{r.partial ? ' so far' : ''}</span>}
              <div className="st" style={{ height: `${hPct}%` }}>
                {m.stores.map(s => r.by[s] > 0 && <i key={s} style={{ height: `${r.by[s] / (r.total || 1) * 100}%`, background: storeColour(s) }} />)}
              </div>
            </div>
          )
        })}
      </div>
      <div className="xl" aria-hidden="true">{m.rows.map(r => <span key={r.mon} className={r.inRange ? 'on' : ''}>{r.label}</span>)}</div>
      <div className="lg">
        {m.stores.map(s => <span key={s}><i style={{ background: storeColour(s) }} />{s}</span>)}
        <span className="sp" />
        {m.peak && m.peak.total > 0 && <span>Peak {m.peak.label} · {fmt(m.peak.ex)} · {fmtN(m.peak.orders)} orders</span>}
      </div>
      <div className="hov" aria-live="polite">{hv ? <><b>{hv.label}{hv.partial ? ' (so far)' : ''}</b> · {fmt(hv.ex)} · {fmtN(hv.orders)} orders{m.stores.filter(s => hv.by[s] > 0).map(s => ` · ${s} ${val(hv.by[s])}`).join('')}</> : <span className="m">Hover a month for its stores.</span>}</div>
      {tileRow}
    </section>
  )
}

// Daily view: one stacked bar per day of the selected period; the dashed line is the previous period, day by day.
function DailyChart({ data, today, metric, val, toggles, tileRow }) {
  const [hover, setHover] = useState(null)
  const m = useMemo(() => dailyModel(data, { metric, today }), [data, metric, today])
  const n = m.rows.length
  const step = Math.max(1, Math.ceil(n / 16))
  const last = m.rows[n - 1]
  const hv = hover && m.rows.find(r => r.d === hover)
  const prevName = rangeText(data.prevStart, data.prevEnd)
  const pts = m.rows.map((r, i) => (r.prev == null ? null : `${((i + 0.5) / n * 100).toFixed(2)},${(100 - r.prev / m.max * 100).toFixed(2)}`)).filter(Boolean).join(' ')
  return (
    <section className="card" aria-label="Daily sales by store">
      <div className="ct">
        <div><h3>Daily sales by store</h3><span className="s">without VAT, each day at its month&apos;s rate · {rangeText(data.start, data.end)}{m.hasPrev ? ` · dashed line: ${prevName}` : ''}</span></div>
        {toggles}
      </div>
      <div className="ch" role="img" aria-label={`Daily ${metric === 'orders' ? 'orders' : 'revenue'} by store, ${rangeText(data.start, data.end)}, with ${prevName} as a dashed line`} onMouseLeave={() => setHover(null)}>
        {m.rows.map((r, idx) => {
          const edge = idx >= n - 2 ? { left: 'auto', right: 0, transform: 'none' } : idx <= 1 ? { left: 0, transform: 'none' } : null
          const hPct = r.total / m.max * 100
          const label = (r === m.peak || r === last) && r.total > 0
          return (
            <div key={r.d} className={`c${r.partial ? ' mu' : ''}`} onMouseEnter={() => setHover(r.d)}>
              {label && <span className="vl" style={{ bottom: `calc(${hPct}% + 4px)`, ...edge }}>{val(r.total)}{r.partial ? ' so far' : ''}</span>}
              <div className="st" style={{ height: `${hPct}%` }}>
                {m.stores.map(s => r.by[s] > 0 && <i key={s} style={{ height: `${r.by[s] / (r.total || 1) * 100}%`, background: storeColour(s) }} />)}
              </div>
            </div>
          )
        })}
        {m.hasPrev && pts && (
          <svg className="pv" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={pts} fill="none" stroke="#9aa39e" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
        )}
      </div>
      <div className="xl" aria-hidden="true">{m.rows.map((r, i) => <span key={r.d}>{i % step === 0 || i === n - 1 ? (n > 20 ? Number(r.d.slice(8)) : r.label) : ''}</span>)}</div>
      <div className="lg">
        {m.stores.map(s => <span key={s}><i style={{ background: storeColour(s) }} />{s}</span>)}
        {m.hasPrev && <span><i className="pl" />{prevName}</span>}
        <span className="sp" />
        {m.peak && m.peak.total > 0 && <span>Best day {m.peak.label} · {fmt(m.peak.ex)} · {fmtN(m.peak.orders)} orders</span>}
      </div>
      <div className="hov" aria-live="polite">{hv ? <><b>{hv.label}{hv.partial ? ' (so far)' : ''}</b> · {fmt(hv.ex)} · {fmtN(hv.orders)} orders{m.stores.filter(s => hv.by[s] > 0).map(s => ` · ${s} ${val(hv.by[s])}`).join('')}{hv.prev != null && m.hasPrev ? ` · ${dayLabel(hv.prevD)}: ${val(hv.prev)}` : ''}</> : <span className="m">Hover a day for its stores and the same day of {prevName}.</span>}</div>
      {tileRow}
    </section>
  )
}

// ── 3. Stores ────────────────────────────────────────────────────────────────────────────────────────────────────────
function Stores({ data }) {
  const st = useMemo(() => storesTable(data), [data])
  const rc = ratesChip(data)
  const get = () => ({
    headers: ['Store', 'Currency', 'Local', '₹ without VAT', '₹ with VAT', 'Orders', 'AOV ₹', 'Units', 'Share %', 'Change %', 'Cancelled orders', 'Refunded ₹'],
    rows: st.rows.map(r => [r.store, r.ccy, r.local, Math.round(r.ex), Math.round(r.inv), r.orders, Math.round(r.aov), r.units, +r.share.toFixed(1), r.delta == null ? '' : +r.delta.toFixed(1), r.cxl, Math.round(r.refund)]),
  })
  return (
    <section className="card" aria-label="Stores">
      <div className="ct">
        <div><h3>Stores</h3><span className="s">{rangeText(data.start, data.end)} vs {rangeText(data.prevStart, data.prevEnd)}</span></div>
        <div className="tg">{rc && <span className="rc">{rc}</span>}<ExportButton get={get} fileName={`international_stores_${data.start}_${data.end}`} sheet="Stores" /></div>
      </div>
      {st.rows.length === 0 ? <div className="empty">No international orders in this period.</div> : (
        <div className="scr" style={{ maxHeight: 420 }}>
          <table className="stt">
            <colgroup><col style={{ width: '17%' }} /><col style={{ width: '9%' }} /><col style={{ width: '11%' }} /><col style={{ width: '7%' }} /><col style={{ width: '10%' }} /><col style={{ width: '6%' }} /><col style={{ width: '14%' }} /><col style={{ width: '9%' }} /><col style={{ width: '8%' }} /><col style={{ width: '9%' }} /></colgroup>
            <thead><tr><th>Store</th><th className="r">Local</th><th className="r">₹ ex VAT · incl</th><th className="r">Orders</th><th className="r">AOV</th><th className="r">Units</th><th>Share</th><th className="r">Change</th><th className="r">Cancelled</th><th className="r">Refunded</th></tr></thead>
            <tbody>
              {st.rows.map(r => (
                <tr key={r.store}>
                  <td><span className="sn"><i className="k" style={{ background: r.colour }} /><span>{r.store}</span><span className="cc">{r.ccy}</span></span></td>
                  <td className="r">{r.local}</td>
                  <td className="r"><b>{fmt(r.ex)}</b><span className="sub">{fmt(r.inv)} incl</span></td>
                  <td className="r">{fmtN(r.orders)}</td>
                  <td className="r">{r.orders ? fmt(r.aov) : '—'}{r.aovLocal && <span className="sub">{r.aovLocal}</span>}</td>
                  <td className="r">{fmtN(r.units)}</td>
                  <td className="nw"><span className="shb"><i style={{ width: `${Math.min(100, r.share)}%`, background: r.colour }} /></span>{pct1(r.share)}</td>
                  <td className="r"><NewOrDelta isNew={r.isNew} gone={r.gone} value={r.delta} /></td>
                  <td className="r">{r.cxl ? fmtN(r.cxl) : <span className="m">0</span>}</td>
                  <td className="r">{r.refund > 0 ? fmt(r.refund) : <span className="m">₹0</span>}</td>
                </tr>
              ))}
              <tr className="tot">
                <td>Total</td><td className="r m">—</td>
                <td className="r">{fmt(st.total.ex)}<span className="sub">{fmt(st.total.inv)} incl</span></td>
                <td className="r">{fmtN(st.total.orders)}</td><td className="r">{st.total.orders ? fmt(st.total.aov) : '—'}</td><td className="r">{fmtN(st.total.units)}</td>
                <td>100%</td><td className="r"><Delta value={st.total.delta} /></td><td className="r">{fmtN(st.total.cxl)}</td><td className="r">{fmt(st.total.refund)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

// ── 4a. Top products ─────────────────────────────────────────────────────────────────────────────────────────────────
function Products({ data }) {
  const [mode, setMode] = useState('variants')
  const [all, setAll] = useState(false)
  const pm = useMemo(() => productsModel(data), [data])
  const v = mode === 'variants'
  const list = v ? pm.variants : pm.families
  const shown = all ? list : list.slice(0, 10)
  const cnt = pm.counts[mode]
  const max = Math.max(1, ...list.map(r => r.share))
  return (
    <section className="card" aria-label="Top products" data-xauto-skip="1">
      <div className="ct">
        <div><h3>Top products</h3><span className="s">share of product sales · change vs {rangeText(data.prevStart, data.prevEnd)}</span></div>
        <div className="tg">{pm.noSkuNote && <span className="amb">{pm.noSkuNote}</span>}<Seg label="Group" value={mode} onChange={x => { setMode(x); setAll(false) }} options={[['variants', 'Variants'], ['families', 'Products']]} /></div>
      </div>
      {pm.sizes && (
        <div className="sz">
          <div className="h"><b>{pm.sizes.family} by size</b><span className="m">{fmt(pm.sizes.ex)} · {pct1(pm.sizes.share)} of international sales</span></div>
          <div className="bar" role="img" aria-label={pm.sizes.segs.map(s => `${s.size} ${pct1(s.share)}`).join(', ')}>
            {pm.sizes.segs.map((s, i) => <span key={s.size} title={`${s.size}: ${fmt(s.ex)} · ${fmtN(s.units)} units · ${pct1(s.share)}`} style={{ width: `${s.share}%`, background: SIZE_SHADES[i % SIZE_SHADES.length] }}>{s.share >= 7 ? `${s.size} ${Math.round(s.share)}%` : ''}</span>)}
          </div>
          <div className="s">{pm.sizes.sentence}</div>
        </div>
      )}
      {list.length === 0 ? <div className="empty">No products sold in this period.</div> : (
        <div className={all ? 'scr' : undefined} style={all ? { maxHeight: 520 } : undefined}>
          <table className="pt" style={{ tableLayout: 'fixed' }}>
            <colgroup><col style={{ width: 28 }} /><col /><col style={{ width: '14%' }} /><col style={{ width: '7%' }} /><col style={{ width: '8%' }} /><col style={{ width: '10%' }} /><col style={{ width: '14%' }} /><col style={{ width: '11%' }} /></colgroup>
            <thead><tr><th>#</th><th>{v ? 'Product · variant' : 'Product'}</th><th>Store</th><th className="r">Units</th><th className="r">{v ? 'Orders' : 'Variants'}</th><th className="r">₹ ex VAT</th><th>Share</th><th className="r">Change</th></tr></thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={r.key}>
                  <td className="m">{i + 1}</td>
                  <td style={{ minWidth: 0 }}>
                    <div className="pn" title={r.family}>{r.family}</div>
                    <div className="ps">{v && r.variant && <span className="vc">{r.variant}</span>}<span>{[v ? r.sku || 'no SKU' : null, r.category].filter(Boolean).join(' · ') || '—'}</span></div>
                  </td>
                  <td className="m" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.stores}>{r.stores}</td>
                  <td className="r">{fmtN(r.units)}</td>
                  <td className="r">{fmtN(v ? r.orders : r.variants)}</td>
                  <td className="r b">{fmt(r.ex)}</td>
                  <td className="nw"><span className="shb"><i style={{ width: `${r.share / max * 100}%`, background: 'var(--g)' }} /></span>{pct1(r.share)}</td>
                  <td className="r"><NewOrDelta isNew={r.isNew} value={r.delta} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="pf">
        <span>{pm.footLeft}</span>
        <span>{fmtN(cnt.grew)} grew · {fmtN(cnt.isNew)} new · {fmtN(cnt.fell)} fell{list.length > 10 && <> · <button type="button" className="lk" onClick={() => setAll(a => !a)}>{all ? 'Show top 10' : `Show all ${list.length}`}</button></>}</span>
      </div>
    </section>
  )
}
const SIZE_SHADES = ['#1f5a3d', '#2f7a55', '#4c9a6a', '#6fb184', '#93c6a3', '#b6dabf', '#cfe7d5']

// ── 4b. Needs attention ──────────────────────────────────────────────────────────────────────────────────────────────
function Attention({ data, today, attRef }) {
  const a = useMemo(() => attentionModel(data, today), [data, today])
  const [open, setOpen] = useState(false)
  const btn = useRef(null)
  const shopify = data.platform !== 'Amazon'
  return (
    <section className="card" aria-label="Needs attention" ref={attRef} data-xauto-skip="1">
      <div className="ct" style={{ marginBottom: 6 }}><div><h3>Needs attention</h3><span className="s">{shopify ? 'Shopify orders' : 'Amazon fulfils its own orders'}</span></div></div>
      {a.allFulfilled && <div className="ok"><i aria-hidden="true">✓</i>All orders fulfilled</div>}
      {a.rows.map(r => r.kind === 'unf' ? (
        <div className="ar" key={r.key}>
          <span className="t">{fmtN(r.orders)} {r.store} {r.orders === 1 ? 'order' : 'orders'} not fulfilled</span>
          <span className={`pill ${r.tone}`}>{r.age} {r.age === 1 ? 'day' : 'days'}</span>
          <span className="s">{pct1(r.share)} of the store&apos;s orders · oldest {dayLabel(r.oldest)}</span>
        </div>
      ) : (
        <div className="ar" key={r.key}><span className="t">{r.title}</span>{r.tone !== 'nu' ? <span className={`pill ${r.tone}`}>check</span> : <span />}<span className="s">{r.sub}</span></div>
      ))}
      {a.list.length > 0 && <button ref={btn} type="button" className="btn ghost" style={{ marginTop: 10 }} onClick={() => setOpen(true)}>Open unfulfilled orders →</button>}
      {open && (
        <Modal title="Unfulfilled orders" sub={`${fmtN(a.list.length)} orders placed ${rangeText(data.start, data.end)} and not fulfilled yet · age as of ${dayLabel(today)}`} onClose={() => { setOpen(false); btn.current?.focus() }}>
          <table>
            <thead><tr><th>Order</th><th>Store</th><th>Date</th><th className="r">Age</th><th className="r">Units</th><th className="r">₹ ex VAT</th></tr></thead>
            <tbody>{a.list.map(o => {
              const age = Math.round((Date.parse(today) - Date.parse(o.d)) / 86400000)
              return <tr key={`${o.store}${o.order}`}><td className="b">{o.order}</td><td>{o.store}</td><td>{dayLabel(o.d)}</td><td className="r"><span className={`pill ${age > T.ageRed ? 'bad' : age > T.ageAmber ? 'warn' : 'nu'}`}>{age} d</span></td><td className="r">{fmtN(o.units)}</td><td className="r">{fmt(o.ex)}</td></tr>
            })}</tbody>
          </table>
        </Modal>
      )}
    </section>
  )
}

// ── 4c. Traffic sources ──────────────────────────────────────────────────────────────────────────────────────────────
function Sources({ data }) {
  const s = useMemo(() => sourcesModel(data), [data])
  if (data.platform === 'Amazon') return null
  const max = Math.max(1, ...s.rows.map(r => r.share))
  return (
    <section className="card grow" aria-label="Traffic sources" data-xauto-skip="1">
      <div className="ct" style={{ marginBottom: 6 }}><div><h3>Traffic sources</h3><span className="s">Shopify orders</span></div></div>
      {s.rows.length === 0 ? <div className="empty">No Shopify orders in this period.</div> : s.rows.slice(0, 7).map(r => (
        <div className="srw" key={r.src}>
          <span className="n" title={r.src}>{r.src}</span>
          <span className="bb"><i style={{ width: `${r.share / max * 100}%` }} /></span>
          <span className="r m">{fmtN(r.orders)} ord</span>
          <span className="r b">{fmt(r.ex)}</span>
          <span className="r m">{pct1(shareOf(r.ex, s.rows.reduce((a, x) => a + x.ex, 0)))}</span>
        </div>
      ))}
      {s.insight && <div className="si">{s.insight}</div>}
    </section>
  )
}
