import { fmtValue, validChart } from './answerChartUtil.js'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts'

// A small trend line under a NavAI answer whose table is a time series (connector NAVAI_CHARTS=1, lib/answerChart.js):
// chart = { type: 'line', title, x: [labels], series: [{ name, unit: '₹' | '%' | 'x' | '', values }] } (at most 2 series).
// No chart field (switch off, older connector, not a time series) → nothing is drawn.
const COLORS = ['#1f6f50', '#c2410c']
export default function AnswerChart({ chart, className = '' }) {
  if (!validChart(chart)) return null
  const series = chart.series.slice(0, 2)
  const unit = series[0].unit || ''
  const data = chart.x.map((label, i) => Object.fromEntries([['label', label], ...series.map((s, k) => [`s${k}`, s.values[i]])]))
  return (
    <figure className={`nx-chart ${className}`} data-testid="nx-chart" aria-label={`Chart: ${chart.title || series.map(s => s.name).join(', ')}`} style={{ margin: '8px 0 4px', width: '100%', maxWidth: 640 }}>
      {chart.title ? <figcaption style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>{chart.title}</figcaption> : null}
      <div style={{ width: '100%', height: 180 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
            <YAxis tick={{ fontSize: 11 }} width={64} tickFormatter={v => fmtValue(v, unit)} />
            <Tooltip formatter={(v, n) => [fmtValue(v, unit), n]} />
            {series.length > 1 ? <Legend wrapperStyle={{ fontSize: 11 }} /> : null}
            {series.map((s, k) => <Line key={k} type="monotone" dataKey={`s${k}`} name={s.name} stroke={COLORS[k]} strokeWidth={2} dot={chart.x.length <= 31} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  )
}
