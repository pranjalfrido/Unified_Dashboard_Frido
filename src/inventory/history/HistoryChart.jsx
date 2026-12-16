// Stacked daily RTD / RAW / RAW blocked chart, laptop and phone (ChartFrame gives both the same tooltip/legend/full-screen
// behaviour as every other chart). Gap days are null, so the areas break there; the tooltip says why.
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { ChartFrame } from '../../responsive/ChartFrame.jsx'
import { IC, fmtNum, fmtInt } from '../theme.jsx'
import { fmtDay, fmtIstTime } from './historyData.js'

function Tip({ active, payload, label, rows, phone, ink, muted, line }) {
  if (!active || !label) return null
  const r = rows.find(x => x.date === label)
  if (!r) return null
  const box = { background: phone ? '#fff' : IC.surfaceHi, border: `1px solid ${line}`, borderRadius: 10, padding: '8px 12px', fontSize: phone ? 12 : 11.5, maxWidth: 220 }
  if (!r.hasData) return <div style={box}><div style={{ fontWeight: 700, color: ink, marginBottom: 2 }}>{fmtDay(r.date, true)}</div><div style={{ color: muted }}>{r.isToday ? 'No data yet (today)' : 'No data (sync down)'}</div></div>
  return (
    <div style={box}>
      <div style={{ fontWeight: 700, color: ink, marginBottom: 4 }}>{fmtDay(r.date, true)}{r.isToday ? ` · as of ${fmtIstTime(r.cutoff)}` : ''}</div>
      {[...(payload || [])].reverse().map(p => (
        <div key={p.dataKey} style={{ display: 'flex', alignItems: 'center', gap: 6, color: muted }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: p.color }} />
          <span>{p.name}</span>
          <span style={{ marginLeft: 'auto', paddingLeft: 10, fontWeight: 700, color: ink, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(p.value)}</span>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 6, color: muted, borderTop: `1px solid ${line}`, marginTop: 4, paddingTop: 4 }}>
        <span>Total</span><span style={{ marginLeft: 'auto', fontWeight: 700, color: ink, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(r.total)}</span>
      </div>
      {r.closedEarly && <div style={{ color: IC.status.Low.c, marginTop: 4 }}>Closed early: last snapshot {fmtIstTime(r.cutoff)}</div>}
    </div>
  )
}

export default function HistoryChart({ rows, colors, phone = false, ink = IC.t1, muted = IC.t2, line = IC.border2, loading = false }) {
  const series = [
    { key: 'rtd', name: 'RTD', color: colors.rtd },
    { key: 'raw', name: 'RAW', color: colors.raw },
    { key: 'rawBlocked', name: 'RAW blocked', color: colors.rawBlocked },
  ]
  const data = (rows || []).map(r => ({ date: r.date, rtd: r.rtd, raw: r.raw, rawBlocked: r.rawBlocked }))
  return (
    <ChartFrame title="Historical inventory" height={{ mobile: 220, tablet: 260, desktop: 280 }} series={series} yFormat="count" loading={loading} empty={!loading && !data.length}>
      {f => (
        <ResponsiveContainer width="100%" height="100%"><AreaChart data={data} margin={f.margin}>
          <CartesianGrid {...f.grid} />
          <XAxis dataKey="date" {...f.xAxis} tickFormatter={d => fmtDay(d)} minTickGap={f.isMobile ? 28 : 20} axisLine={{ stroke: IC.border }} tickLine={false} />
          <YAxis {...f.yAxis} tickFormatter={v => fmtNum(v)} axisLine={false} tickLine={false} />
          <Tooltip {...f.tooltip} content={<Tip rows={rows} phone={phone} ink={ink} muted={muted} line={line} />} cursor={{ stroke: IC.border2, strokeDasharray: '3 3' }} />
          {series.map(s => (
            <Area key={s.key} type="linear" dataKey={s.key} name={s.name} stackId="inv" hide={f.hidden.has(s.key)} connectNulls={false}
              stroke={s.color} fill={s.color} fillOpacity={0.55} strokeWidth={1.5} isAnimationActive={false} dot={false} />
          ))}
        </AreaChart></ResponsiveContainer>
      )}
    </ChartFrame>
  )
}
