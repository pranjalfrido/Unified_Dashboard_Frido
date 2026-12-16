// Line charts for the Trend and Product history tabs (Recharts inside the shared ChartFrame, the
// same wrapper every dashboard chart uses). Gap days: the line breaks, a dashed segment bridges the gap and the band is
// labelled "No data". The y-axis is scaled to the data, not from 0.
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea } from 'recharts'
import { ChartFrame } from '../../responsive/ChartFrame.jsx'
import { C } from '../../utils.js'
import { IC } from '../theme.jsx'
import { fmtDay, fmtTime, gapRuns, big, num } from './model.js'

const M = C.m

function domainOf(values) {
  const v = values.filter(x => x != null)
  if (!v.length) return [0, 1]
  const lo = Math.min(...v), hi = Math.max(...v)
  const pad = Math.max((hi - lo) * 0.12, hi * 0.01, 1)
  return [Math.max(0, Math.floor(lo - pad)), Math.ceil(hi + pad)]
}

function Box({ phone, children }) {
  return <div style={{ background: phone ? '#fff' : IC.surfaceHi, border: `1px solid ${phone ? M.line : IC.border2}`, borderRadius: 10, padding: '8px 12px', fontSize: phone ? 12 : 11.5, maxWidth: 240, color: phone ? M.ink : IC.t1 }}>{children}</div>
}
const muted = phone => (phone ? M.muted : IC.t2)

function TrendTip({ active, label, rows, metric, phone }) {
  if (!active || !label) return null
  const r = rows.find(x => x.date === label)
  if (!r) return null
  if (!r.hasData) return <Box phone={phone}><b>{fmtDay(r.date, true)}</b><div style={{ color: muted(phone) }}>No data (sync down)</div></Box>
  const line = (k, v, bold) => <div key={k} style={{ display: 'flex', gap: 12, color: muted(phone) }}><span>{k}</span><span style={{ marginLeft: 'auto', fontWeight: bold ? 700 : 600, color: phone ? M.ink : IC.t1, fontVariantNumeric: 'tabular-nums' }}>{num(v)}</span></div>
  return (
    <Box phone={phone}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{fmtDay(r.date, true)}</div>
      {line('Total', r.total, metric === 'total')}{line('RTD', r.rtd, metric === 'rtd')}{line('RAW', r.raw, metric === 'raw')}{line('RAW blocked', r.rb)}
      {r.closedEarly && <div style={{ color: IC.status.Low.c, marginTop: 4 }}>Closed early: last snapshot {fmtTime(r.cutoff)}</div>}
    </Box>
  )
}

const METRIC_NAME = { total: 'Total', rtd: 'RTD', raw: 'RAW' }

export function TrendLine({ days, metric, phone = false }) {
  const runs = gapRuns(days)
  const data = days.map((d, i) => {
    const o = { date: d.date, v: d.hasData ? d[metric] : null }
    runs.forEach((g, gi) => { if (i === g.start - 1 || i === g.end + 1) o[`gap${gi}`] = d[metric] })
    return o
  })
  const color = phone ? M.green : IC.acc
  const series = [{ key: 'v', name: METRIC_NAME[metric], color }, ...(runs.length ? [{ key: 'gap', name: 'No data (sync down)', color: phone ? M.muted : IC.t3, dashed: true }] : [])]
  return (
    <ChartFrame title="Daily inventory" height={{ mobile: 180, tablet: 200, desktop: 220 }} series={series} yFormat={v => big(v)}>
      {f => (
        <ResponsiveContainer width="100%" height="100%"><LineChart data={data} margin={f.margin}>
          <CartesianGrid {...f.grid} />
          <XAxis dataKey="date" {...f.xAxis} tickFormatter={d => fmtDay(d)} minTickGap={f.isMobile ? 28 : 18} axisLine={{ stroke: IC.border }} tickLine={false} />
          <YAxis {...f.yAxis} domain={domainOf(data.map(x => x.v))} axisLine={false} tickLine={false} />
          <Tooltip {...f.tooltip} content={<TrendTip rows={days} metric={metric} phone={phone} />} cursor={{ stroke: IC.border2, strokeDasharray: '3 3' }} />
          {runs.map(g => <ReferenceArea key={g.from} x1={g.from} x2={g.to} fill={phone ? M.soft : IC.page} fillOpacity={0.9} ifOverflow="hidden"
            label={{ value: 'No data', position: 'insideTop', fontSize: 10, fill: phone ? M.muted : IC.t3 }} />)}
          <Line type="linear" dataKey="v" name={METRIC_NAME[metric]} hide={f.hidden.has('v')} stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
          {runs.map((g, gi) => <Line key={gi} type="linear" dataKey={`gap${gi}`} name="No data" legendType="none" hide={f.hidden.has('gap')} stroke={phone ? M.muted : IC.t3} strokeWidth={1.5} strokeDasharray="4 4" dot={false} activeDot={false} connectNulls isAnimationActive={false} tooltipType="none" />)}
        </LineChart></ResponsiveContainer>
      )}
    </ChartFrame>
  )
}

function ProductTip({ active, label, hist, phone }) {
  if (!active || !label) return null
  const r = hist.days.find(x => x.date === label)
  if (!r) return null
  if (!r.cells) return <Box phone={phone}><b>{fmtDay(r.date, true)}</b><div style={{ color: muted(phone) }}>No data (sync down)</div></Box>
  return (
    <Box phone={phone}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{fmtDay(r.date, true)}</div>
      {hist.facilities.map((f, i) => (
        <div key={f} style={{ display: 'flex', alignItems: 'center', gap: 6, color: muted(phone) }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: IC.categorical[i % IC.categorical.length] }} />
          <span>{f}</span><span style={{ marginLeft: 'auto', paddingLeft: 10, fontWeight: 700, color: r.cells[i] === 0 ? IC.negative : (phone ? M.ink : IC.t1), fontVariantNumeric: 'tabular-nums' }}>{r.cells[i] === 0 ? '0 · OOS' : num(r.cells[i])}</span>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 6, color: muted(phone), borderTop: `1px solid ${phone ? M.line : IC.border2}`, marginTop: 4, paddingTop: 4 }}><span>Total</span><span style={{ marginLeft: 'auto', fontWeight: 700, color: r.total === 0 ? IC.negative : (phone ? M.ink : IC.t1) }}>{num(r.total)}</span></div>
    </Box>
  )
}

// One line per facility; a red dot wherever a facility sits at 0 on a day with data (OOS there).
export function ProductLines({ hist, phone = false }) {
  const runs = gapRuns(hist.days)
  const data = hist.days.map(d => Object.fromEntries([['date', d.date], ...hist.facilities.map((f, i) => [f, d.cells ? d.cells[i] : null])]))
  const series = hist.facilities.map((f, i) => ({ key: f, name: f, color: IC.categorical[i % IC.categorical.length] }))
  const oosDot = color => p => (p.value === 0 ? <circle key={p.key} cx={p.cx} cy={p.cy} r={3.5} fill={IC.negative} stroke="#fff" strokeWidth={1} /> : <circle key={p.key} cx={p.cx} cy={p.cy} r={0} fill={color} />)
  return (
    <ChartFrame title="Stock per facility" height={{ mobile: 180, tablet: 200, desktop: 220 }} series={series} yFormat="count">
      {f => (
        <ResponsiveContainer width="100%" height="100%"><LineChart data={data} margin={f.margin}>
          <CartesianGrid {...f.grid} />
          <XAxis dataKey="date" {...f.xAxis} tickFormatter={d => fmtDay(d)} minTickGap={f.isMobile ? 28 : 18} axisLine={{ stroke: IC.border }} tickLine={false} />
          <YAxis {...f.yAxis} axisLine={false} tickLine={false} />
          <Tooltip {...f.tooltip} content={<ProductTip hist={hist} phone={phone} />} cursor={{ stroke: IC.border2, strokeDasharray: '3 3' }} />
          {runs.map(g => <ReferenceArea key={g.from} x1={g.from} x2={g.to} fill={phone ? M.soft : IC.page} fillOpacity={0.9} ifOverflow="hidden"
            label={{ value: 'No data', position: 'insideTop', fontSize: 10, fill: phone ? M.muted : IC.t3 }} />)}
          {series.map(s => <Line key={s.key} type="linear" dataKey={s.key} name={s.name} hide={f.hidden.has(s.key)} stroke={s.color} strokeWidth={1.8} dot={oosDot(s.color)} activeDot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />)}
        </LineChart></ResponsiveContainer>
      )}
    </ChartFrame>
  )
}
