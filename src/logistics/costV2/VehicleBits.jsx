import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LabelList, ResponsiveContainer } from 'recharts'
import Info, { INFO_CSS } from '../../overview/desktop/InfoTip.jsx'
import { BAR_ONE } from '../../shell/seriesPalette.js'
import { fmt, fmtN } from '../../utils.js'
import { VEHICLE_UNMAPPED, VEHICLE_UNMAPPED_INFO } from './vehicleType.js'

const INK = '#18221d', MUTED = '#5d6762', GRID = '#e8ede9'

// Vehicle name for a table cell: the grouped "unmapped" label carries an info icon that says what it is and how to fix it.
export function VehicleName({ name }) {
  if (name !== VEHICLE_UNMAPPED) return name
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><style>{INFO_CSS}</style>{name}<Info text={VEHICLE_UNMAPPED_INFO} label="About unmapped vehicle types" /></span>
}

// Y-axis label of the horizontal bars. The unmapped group is split over two lines and gets a small (i) with a tooltip.
function VehTick({ x, y, payload }) {
  const v = payload.value, un = v === VEHICLE_UNMAPPED
  if (!un) return <text x={x - 8} y={y} dy={4} textAnchor="end" fontSize={11} fill={MUTED}>{v}</text>
  return (
    <g>
      <title>{VEHICLE_UNMAPPED_INFO}</title>
      <text x={x - 24} y={y - 5} dy={4} textAnchor="end" fontSize={11} fill={MUTED}>Vehicle no. entered</text>
      <text x={x - 24} y={y + 7} dy={4} textAnchor="end" fontSize={11} fill={MUTED}>(unmapped)</text>
      <circle cx={x - 13} cy={y} r={6.5} fill="#fff" stroke="#9aa39e" />
      <text x={x - 13} y={y} dy={3.5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="#76807b">i</text>
    </g>
  )
}

// Horizontal bars, one row per vehicle type: bars at least 18 px thick with a clear gap, the value at the end of the bar, long names
// on the left in full (no slanted text). rows: [{ vehicle, trips, cost, avgCost, lanes, transporters, otherNames? }], dataKey 'cost' | 'avgCost'.
export function VehicleBars({ rows, dataKey, color = BAR_ONE }) {
  const BAND = 32, H = rows.length * BAND + 34
  return (
    <ResponsiveContainer width="100%" height={H}>
      <BarChart data={rows} layout="vertical" barCategoryGap={5} margin={{ top: 4, right: 74, left: 0, bottom: 4 }}>
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" tickCount={4} tick={{ fontSize: 11, fill: MUTED }} axisLine={false} tickLine={false} tickFormatter={v => fmt(v)} />
        <YAxis type="category" dataKey="vehicle" width={132} interval={0} tick={<VehTick />} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: 'rgba(11,11,11,0.04)' }} content={({ active, payload }) => {
          if (!active || !payload?.length) return null
          const r = payload[0].payload
          return (
            <div style={{ background: '#fff', border: '1px solid #e3e9e5', borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)', maxWidth: 260 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: INK, marginBottom: 4 }}>{r.vehicle}</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: INK }}>{dataKey === 'avgCost' ? `₹${Math.round(r.avgCost).toLocaleString('en-IN')} per trip` : fmt(r.cost)}</div>
              <div style={{ fontSize: 11, color: MUTED, marginTop: 3 }}>{fmtN(r.trips)} trips · {dataKey === 'avgCost' ? `${fmt(r.cost)} total` : `₹${Math.round(r.avgCost).toLocaleString('en-IN')} per trip`}</div>
              {r.lanes != null && <div style={{ fontSize: 11, color: '#76807b', marginTop: 2 }}>{r.lanes} lanes · {r.transporters} transporter{r.transporters === 1 ? '' : 's'}</div>}
              {r.otherNames && <div style={{ fontSize: 11, color: '#76807b', marginTop: 2 }}>{r.otherNames}</div>}
            </div>
          )
        }} />
        <Bar dataKey={dataKey} fill={color} className="bar-hv" radius={[0, 4, 4, 0]} maxBarSize={22} minPointSize={3} isAnimationActive={false}>
          <LabelList dataKey={dataKey} position="right" formatter={v => (dataKey === 'avgCost' ? '₹' + Math.round(v).toLocaleString('en-IN') : fmt(v))} style={{ fontSize: 11, fill: INK, fontWeight: 600 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
