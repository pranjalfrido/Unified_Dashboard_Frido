// Sales > D2C > Today's hourly sales (/sales/shopify/hourly).
// Reads raw Shopify orders (synced every ~30-40 min) through /api/bq { phase: 'd2c_hourly' }; compares with
// yesterday up to the same time. Same D2C rule as the D2C tab: #MF/#FM orders, POS excluded, cancelled included.
import { useMemo, useState } from 'react'
import { C, fmt, fmtN } from '../../utils.js'
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { navigateAction } from '../../actions/actionNav.js'
import { useD2CHourly, hourRows, tableRows, withShare, pct, todayIST, istClock, hourRange, shortDate } from './hourlyModel.js'

const GOOD = '#0D9E68', BAD = '#B91C1C'

const CSS = `
.d2ch{color:var(--t1,#16211D);font-variant-numeric:tabular-nums;font-size:13px;display:flex;flex-direction:column;gap:16px}
.d2ch *{box-sizing:border-box}
.d2ch .hd{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}
.d2ch .hd h2{margin:0;font-size:20px;font-weight:700;letter-spacing:-.015em}
.d2ch .back{font:inherit;font-size:12.5px;color:var(--t2,#42544E);background:none;border:0;padding:0;cursor:pointer;text-decoration:none}
.d2ch .back:hover{color:var(--acc,#1F6F5C)}
.d2ch .tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-left:auto}
.d2ch .seg{display:inline-flex;background:var(--hov,#F2F6F4);border:1px solid var(--b1,#E2E9E6);border-radius:10px;padding:2px}
.d2ch .seg button{font:inherit;font-size:12.5px;font-weight:600;border:0;background:none;color:var(--t2,#42544E);padding:6px 11px;border-radius:8px;cursor:pointer}
.d2ch .seg button[aria-pressed=true]{background:var(--card,#fff);color:var(--t1,#16211D);box-shadow:var(--sh1)}
.d2ch .inp{font:inherit;font-size:12.5px;border:1px solid var(--b2,#CBD8D3);border-radius:10px;padding:6px 9px;background:var(--card,#fff);color:var(--t1,#16211D)}
.d2ch .btn{font:inherit;font-size:12.5px;font-weight:600;border-radius:10px;padding:7px 12px;cursor:pointer;border:1px solid var(--b2,#CBD8D3);background:var(--card,#fff);color:var(--acc,#1F6F5C)}
.d2ch .btn.on{background:var(--acc,#1F6F5C);color:var(--on-acc,#fff);border-color:var(--acc,#1F6F5C)}
.d2ch .btn:disabled{opacity:.55;cursor:default}
.d2ch .note{font-size:12px;color:var(--t3,#72847E)}
.d2ch .card{background:var(--card,#fff);border:1px solid var(--b1,#E2E9E6);border-radius:16px;padding:18px 20px;box-shadow:var(--sh1);min-width:0}
.d2ch .ct{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px}
.d2ch .ct h3{margin:0;font-size:15px;font-weight:700}
.d2ch .ct .s{font-size:12px;color:var(--t3,#72847E);margin-left:8px;font-weight:500}
.d2ch .kpis{display:grid;grid-template-columns:minmax(0,1.6fr) repeat(4,minmax(0,1fr));gap:12px}
.d2ch .kpi{background:var(--card,#fff);border:1px solid var(--b1,#E2E9E6);border-radius:16px;padding:14px 16px;box-shadow:var(--sh1);min-width:0}
.d2ch .kpi.hero{background:var(--acl,#E6F2EE);border-color:var(--acs,#A8D5C8)}
.d2ch .kpi .l{font-size:12px;color:var(--t2,#42544E);font-weight:600}
.d2ch .kpi .v{font-size:22px;font-weight:700;letter-spacing:-.02em;margin:4px 0 2px;font-variant-numeric:proportional-nums}
.d2ch .kpi.hero .v{font-size:30px}
.d2ch .kpi .c{font-size:12px;color:var(--t3,#72847E)}
.d2ch .dl{font-size:11.5px;font-weight:700;border-radius:6px;padding:2px 6px;white-space:nowrap;display:inline-block;margin-left:6px}
.d2ch .g3{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.4fr);gap:16px}
.d2ch table{width:100%;border-collapse:collapse}
.d2ch th{font-size:10.5px;font-weight:700;color:var(--t3,#72847E);letter-spacing:.4px;text-transform:uppercase;text-align:left;padding:0 8px 8px;border-bottom:1px solid var(--b1,#E2E9E6);white-space:nowrap}
.d2ch td{padding:8px;border-bottom:1px solid var(--b1,#E2E9E6);vertical-align:middle}
.d2ch tr:last-child td{border-bottom:0}
.d2ch .r{text-align:right;white-space:nowrap}
.d2ch .m{color:var(--t3,#72847E);font-size:12px}
.d2ch .b{font-weight:700}
.d2ch tr.prog td{background:var(--acl,#E6F2EE)}
.d2ch tfoot td{font-weight:700;border-top:1px solid var(--b2,#CBD8D3)}
.d2ch .scr{overflow:auto;scrollbar-width:thin}
.d2ch .bar{display:inline-block;width:70px;height:6px;background:var(--hov,#F2F6F4);border-radius:4px;margin-right:8px;vertical-align:middle;position:relative}
.d2ch .bar i{position:absolute;left:0;top:0;bottom:0;background:var(--acc,#1F6F5C);border-radius:4px}
.d2ch .ttl{max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.d2ch .err{padding:14px 16px;border-radius:12px;background:#FDECEA;color:${BAD};font-size:13px}
.d2ch .empty{padding:28px 0;text-align:center;color:var(--t3,#72847E)}
@media (max-width:1180px){.d2ch .kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.d2ch .kpi.hero{grid-column:1/-1}.d2ch .g3{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.d2ch .g3>.wide{grid-column:1/-1}}
@media (max-width:700px){.d2ch .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.d2ch .g3{grid-template-columns:minmax(0,1fr)}.d2ch .tools{margin-left:0}.d2ch .card{padding:14px}.d2ch .hide-sm{display:none}}
`

function Delta({ cur, prev, lowerIsBetter }) {
  const p = pct(cur, prev)
  if (p == null) return <span className="dl" style={{ background: 'var(--hov,#F2F6F4)', color: 'var(--t3,#72847E)' }}>—</span>
  const good = lowerIsBetter ? p < 0 : p > 0
  const zero = Math.abs(p) < 0.05
  const col = zero ? 'var(--t3,#72847E)' : good ? GOOD : BAD
  return <span className="dl" style={{ color: col, background: zero ? 'var(--hov,#F2F6F4)' : good ? '#E3F5EC' : '#FBE5E2' }}>{p > 0 ? '▲' : p < 0 ? '▼' : ''} {Math.abs(p).toFixed(1)}%</span>
}

function Seg({ value, options, onChange, label }) {
  return (
    <span className="seg" role="group" aria-label={label}>
      {options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
    </span>
  )
}

const fmtAov = v => `₹${Math.round(v || 0).toLocaleString('en-IN')}`

function Kpis({ data }) {
  const { cur, cmp, prevFull } = data.totals
  const vs = data.isToday ? `Yesterday by ${istClock(data.cutoff)}` : `On ${shortDate(data.prevDate)}`
  const tiles = [
    { k: 'rev', l: 'Revenue', v: fmt(cur.rev), c: cur.rev, p: cmp.rev, sub: `${vs}: ${fmt(cmp.rev)}${data.isToday ? ` · full day ${fmt(prevFull.rev)}` : ''}`, hero: true },
    { k: 'orders', l: 'Orders', v: fmtN(cur.orders), c: cur.orders, p: cmp.orders, sub: `${vs}: ${fmtN(cmp.orders)}` },
    { k: 'aov', l: 'AOV', v: fmtAov(cur.aov), c: cur.aov, p: cmp.aov, sub: `${vs}: ${fmtAov(cmp.aov)}` },
    { k: 'units', l: 'Units', v: fmtN(cur.units), c: cur.units, p: cmp.units, sub: `${vs}: ${fmtN(cmp.units)}` },
    { k: 'cancel', l: 'Cancelled', v: fmt(cur.cRev), c: cur.cRev, p: cmp.cRev, sub: `${fmtN(cur.cOrders)} orders · ${vs.toLowerCase()}: ${fmt(cmp.cRev)}`, low: true },
  ]
  return (
    <div className="kpis">
      {tiles.map(t => (
        <div key={t.k} className={`kpi${t.hero ? ' hero' : ''}`}>
          <div className="l">{t.l}<Delta cur={t.c} prev={t.p} lowerIsBetter={t.low} /></div>
          <div className="v">{t.v}</div>
          <div className="c">{t.sub}</div>
        </div>
      ))}
    </div>
  )
}

function HourlyChart({ data, rows }) {
  const [mode, setMode] = useState('hourly')
  const cum = mode === 'cum'
  const accent = C.acc
  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null
    const r = payload[0].payload
    return (
      <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 10, padding: '8px 10px', fontSize: 12, boxShadow: C.sh2 }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>{hourRange(r.hour)}{r.inProgress ? ' · in progress' : ''}</div>
        {cum
          ? <><div>{shortDate(data.date)}: <b>{r.cum == null ? '—' : fmt(r.cum)}</b></div><div style={{ color: C.t3 }}>{shortDate(data.prevDate)}: {fmt(r.prevCum)}</div></>
          : <><div>{shortDate(data.date)}: <b>{r.curRev == null ? '—' : `${fmt(r.curRev)} · ${fmtN(r.curOrders)} orders`}</b></div><div style={{ color: C.t3 }}>{shortDate(data.prevDate)}: {fmt(r.prevRev)} · {fmtN(r.prevOrders)} orders</div></>}
      </div>
    )
  }
  return (
    <div className="card">
      <div className="ct">
        <div><h3>Revenue by hour</h3><span className="s">bars {shortDate(data.date)} · line {shortDate(data.prevDate)} (IST)</span></div>
        <Seg label="Chart view" value={mode} onChange={setMode} options={[['hourly', 'Hourly'], ['cum', 'Cumulative']]} />
      </div>
      <div style={{ width: '100%', height: 300 }}>
        <ResponsiveContainer>
          <ComposedChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={C.border} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: C.t3 }} interval="preserveStartEnd" minTickGap={14} tickLine={false} axisLine={{ stroke: C.border2 }} />
            <YAxis tickFormatter={v => fmt(v).replace('₹', '')} tick={{ fontSize: 11, fill: C.t3 }} width={52} tickLine={false} axisLine={false} />
            <Tooltip content={tip} cursor={{ fill: C.hov }} />
            <Bar dataKey={cum ? 'cum' : 'curRev'} name={shortDate(data.date)} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
              {rows.map(r => <Cell key={r.hour} fill={accent} fillOpacity={r.inProgress ? 0.45 : 1} />)}
            </Bar>
            <Line dataKey={cum ? 'prevCum' : 'prevRev'} name={shortDate(data.prevDate)} stroke={C.t3} strokeDasharray="4 3" strokeWidth={1.75} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {data.isToday && <p className="note" style={{ margin: '8px 0 0' }}>The lighter bar is the current hour, still filling up.</p>}
    </div>
  )
}

function HourlyTable({ data, rows }) {
  const list = tableRows(rows)
  const t = data.totals
  return (
    <div className="card">
      <div className="ct"><div><h3>Hour by hour</h3><span className="s">vs the same hour on {shortDate(data.prevDate)}</span></div></div>
      {list.length === 0 ? <div className="empty">No orders yet.</div> : (
        <div className="scr">
          <table>
            <thead><tr>
              <th>Hour (IST)</th><th className="r">Orders</th><th className="r">Revenue</th><th className="r hide-sm">AOV</th>
              <th className="r hide-sm">Cumulative</th><th className="r">{shortDate(data.prevDate)}</th><th className="r">Δ</th>
            </tr></thead>
            <tbody>
              {list.map(r => (
                <tr key={r.hour} className={r.inProgress ? 'prog' : undefined}>
                  <td className="b" style={{ whiteSpace: 'nowrap' }}>{hourRange(r.hour)}{r.inProgress && <span className="m"> · so far</span>}</td>
                  <td className="r">{fmtN(r.orders)}</td>
                  <td className="r b">{fmt(r.rev)}</td>
                  <td className="r hide-sm">{r.orders ? fmtAov(r.aov) : '—'}</td>
                  <td className="r hide-sm">{fmt(r.cum)}</td>
                  <td className="r m">{fmt(r.prevRev)}</td>
                  <td className="r">{r.inProgress ? <span className="m">—</span> : <Delta cur={r.rev} prev={r.prevRev} />}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr>
              <td>Total{data.isToday ? ` to ${istClock(data.cutoff)}` : ''}</td>
              <td className="r">{fmtN(t.cur.orders)}</td><td className="r">{fmt(t.cur.rev)}</td><td className="r hide-sm">{fmtAov(t.cur.aov)}</td>
              <td className="r hide-sm" /><td className="r m">{fmt(t.cmp.rev)}</td><td className="r"><Delta cur={t.cur.rev} prev={t.cmp.rev} /></td>
            </tr></tfoot>
          </table>
        </div>
      )}
    </div>
  )
}

function Split({ title, sub, list, nameOf, wide, extraCols }) {
  const rows = withShare(list)
  return (
    <div className={`card${wide ? ' wide' : ''}`}>
      <div className="ct"><div><h3>{title}</h3>{sub && <span className="s">{sub}</span>}</div></div>
      {rows.length === 0 ? <div className="empty">No orders.</div> : (
        <div className="scr" style={{ maxHeight: 420 }}>
          <table>
            <thead><tr><th>{extraCols?.head || 'Name'}</th><th className="r">Orders</th><th className="r">Revenue</th><th className="r">Δ</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key || r.sku}>
                  <td>{nameOf(r)}</td>
                  <td className="r">{fmtN(r.orders)}{extraCols?.units && <div className="m">{fmtN(r.units)} units</div>}</td>
                  <td className="r"><span className="bar hide-sm"><i style={{ width: `${Math.max(2, r.share)}%` }} /></span><b>{fmt(r.rev ?? r.value)}</b><div className="m">{r.share.toFixed(1)}%</div></td>
                  <td className="r"><Delta cur={r.rev ?? r.value} prev={r.prevRev ?? r.prevValue} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function D2CHourlyPage() {
  const today = todayIST()
  const [date, setDate] = useState(today)
  const [sub, setSub] = useState('')
  const { data, loading, error, reload } = useD2CHourly(date, sub)
  const rows = useMemo(() => hourRows(data), [data])
  const isToday = date === today
  const products = useMemo(() => (data?.products || []).map(p => ({ ...p, rev: p.value, prevRev: p.prevValue })), [data])

  const goD2C = e => { e.preventDefault(); navigateAction({ page: 'sales', sub: 'shopify' }) }
  const stale = data && data.date === date && data.sub === sub
  return (
    <div className="d2ch" style={{ padding: '4px 0 24px' }}>
      <style>{CSS}</style>
      <div className="hd">
        <div>
          <a href="/sales/shopify" className="back" onClick={goD2C}>← D2C</a>
          <h2>{isToday ? "Today's hourly D2C sales" : `Hourly D2C sales · ${shortDate(date)}`}</h2>
        </div>
        <div className="tools">
          <Seg label="Store" value={sub} onChange={setSub} options={[['', 'Overall'], ['MyFrido', 'MyFrido'], ['Mobility', 'Mobility']]} />
          <input className="inp" type="date" aria-label="Date" value={date} max={today} min="2024-01-01" onChange={e => e.target.value && setDate(e.target.value)} />
          <button type="button" className={`btn${isToday ? ' on' : ''}`} onClick={() => setDate(today)}>Today</button>
          <button type="button" className="btn" onClick={reload} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
        </div>
      </div>
      <div className="note">
        {data && stale && (data.isToday
          ? <>Synced up to <b>{istClock(data.cutoff)}</b> IST, compared with yesterday up to the same time. Shopify syncs every 30–40 minutes; this page refreshes every 5 minutes.</>
          : <>Full day {shortDate(data.date)} compared with {shortDate(data.prevDate)}.</>)}
        {' '}D2C = MyFrido + Mobility website/app orders (#MF/#FM), POS excluded, cancelled orders included, same as the D2C tab.
      </div>
      {error && <div className="err">Could not load hourly sales: {error}</div>}
      {!data && loading && <div className="card empty">Loading hourly sales…</div>}
      {data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, opacity: loading && !stale ? 0.55 : 1, transition: 'opacity .15s' }}>
          <Kpis data={data} />
          <HourlyChart data={data} rows={rows} />
          <HourlyTable data={data} rows={rows} />
          <div className="g3">
            <Split title="Payment" sub="COD vs prepaid" list={data.payment} nameOf={r => <b>{r.key}</b>} />
            <Split title="Sources" sub="UTM source, else the Shopify channel" list={data.sources}
              nameOf={r => <span className={r.utm ? 'b' : undefined} title={r.raw || r.key}>{r.label}</span>} extraCols={{ head: 'Source' }} />
            <Split wide title="Top products" sub="top 25 by line value (price × qty − item discount)" list={products}
              nameOf={r => <div className="ttl" title={`${r.title} · ${r.sku}`}><b>{r.title}</b><div className="m">{r.sku}</div></div>} extraCols={{ head: 'Product', units: true }} />
          </div>
        </div>
      )}
    </div>
  )
}
