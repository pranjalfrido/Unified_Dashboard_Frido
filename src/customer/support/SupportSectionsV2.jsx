import { useMemo, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, LabelList, ReferenceLine } from 'recharts'
import { avg, div, dur, hrs, int, pctF, ratio, per100, reasonLink, trimPunct, periodLabel, pendencyRows, AGE_BUCKETS, chLabel, DOW, MAIN } from '../supportModel.js'
import { SUPPORT_INSIGHT_RULES as R } from '../supportInsightRules.js'
import { Callouts, Seg, Leg } from './SupportBits.jsx'
import { SERIES, kGap, BAR_UNDER, LINE_ONE } from '../../shell/seriesPalette.js'
import { chipOf, yAxisOf, axisLabel, CH_COL, CH_ORDER, CH_SHORT, GREENS, BAD, WATCH, kfmt, partialAxisName } from './supportUi.js'
import { channelNote, SLA_LIST, dmShort } from './supportInsights.js'
import { niceTicks } from '../../logistics/costV2/costTicks.js'
import { partialRef } from '../../shell/PartialBits.jsx'
import SectionHeading from '../../shell/SectionHeading.jsx'
import ViewAllModal from '../../shell/ViewAllModal.jsx'

// Customer Support, new desktop layout: Volume, Speed and SLA, Calls, Demand and Pending. Same data, formulas and counting rules as
// today's page (CustomerSupportPage.jsx); only the layout, colours and the callout lines are new.
const tick = { fontSize: 11, fill: '#76807b' }
const tip = { borderRadius: 10, border: '1px solid #e3e9e5', fontSize: 12 }

export const SecHead = ({ id, title, note }) => <SectionHeading id={id} title={title} note={note} />
const Card = ({ title, sub, ctl, children, style }) => (
  <section className="xu-card" style={style}>
    <div className="xu-ct"><h3>{title}{sub && <span className="xu-s">{sub}</span>}</h3>{ctl && <div className="xu-ctl">{ctl}</div>}</div>
    {children}
  </section>
)

// ── Volume ──
const DRIVERS_SHOWN = 8
function Drivers({ data, orders7, onNavigate, co }) {
  const [more, setMore] = useState(false)
  const all = useMemo(() => (data.dispo7 || []).filter(r => r.dispo !== '(blank)').map(r => ({ name: trimPunct(r.dispo), cur: Number(r.cur) || 0, prev: Number(r.prev) || 0 })).sort((a, b) => b.cur - a.cur).slice(0, 12), [data])
  const rows = all.slice(0, DRIVERS_SHOWN)   // `more` = the modal is open: the card keeps its height
  const max = Math.max(...all.map(r => r.cur), 1)
  return (
    <Card title="Top volume drivers" sub={`dispositions · last 7 days to ${dmShort(data.end)} vs the 7 before`}>
      <Callouts lines={co} />
      <div className="xu-dr">
        {rows.map(r => {
          const c = chipOf(r.cur, r.prev, 'down', false, false)
          const lk = reasonLink(r.name)
          return (
            <div key={r.name} className="xu-drr">
              <span className="xu-drn"><span title={r.name}>{r.name}</span>
                <em>{orders7 > 0 ? `${per100(r.cur, orders7)} per 100 orders` : ''}{lk && onNavigate && <>{orders7 > 0 ? ' · ' : ''}<button type="button" className="xu-lk" onClick={() => onNavigate(lk.dest)}>{lk.label} ›</button></>}</em>
              </span>
              <span className="xu-hbar"><i style={{ width: `${(r.cur / max) * 100}%` }} /></span>
              <b>{int(r.cur)}</b>
              {c ? <span className={`xu-dl ${c.tone}`}>{c.text}</span> : <span className="xu-dl nu">—</span>}
            </div>
          )
        })}
      </div>
      {all.length > DRIVERS_SHOWN && <div className="xu-more">{`+ ${all.length - DRIVERS_SHOWN} more drivers · `}<button type="button" onClick={() => setMore(true)}>{`Show all ${all.length}`}</button></div>}
      {more && <ViewAllModal title="Top volume drivers" sub={`Dispositions · last 7 days to ${dmShort(data.end)} vs the 7 before`} noun="drivers" rows={all} rowKey={r => r.name}
        columns={[{ key: 'name', label: 'Disposition' }, { key: 'cur', label: 'Last 7 days', num: true }, { key: 'prev', label: 'Previous 7 days', num: true },
          { key: 'chg', label: 'Change', num: true, value: r => r.cur - r.prev }, { key: 'per100', label: 'Per 100 orders', num: true, value: r => (orders7 > 0 ? (r.cur / orders7) * 100 : null), render: r => (orders7 > 0 ? per100(r.cur, orders7) : '—'), text: r => (orders7 > 0 ? String(per100(r.cur, orders7)) : '') }]}
        defaultSort={{ key: 'cur', dir: -1 }} fileName="support_volume_drivers" onClose={() => setMore(false)} />}
      <span className="xu-note">Last 7 days vs the 7 days before. Rising drivers (red) are where extra volume is coming from.{orders7 > 0 ? ` Per 100 orders = contacts ÷ ${int(orders7)} Shopify D2C orders in the same 7 days.` : ' Per 100 orders shows in the Daily view (orders for the same 7 days).'}</span>
    </Card>
  )
}

function ChannelMix({ latest, trendModel, grain }) {
  const rows = MAIN.map(ch => ({ ch, v: latest.t(ch)?.interactions || 0 })).filter(x => x.v > 0).sort((a, b) => b.v - a.v)
  const tot = rows.reduce((s, x) => s + x.v, 0)
  const max = Math.max(...rows.map(x => x.v), 1)
  const note = channelNote(latest)
  const data = trendModel.map(p => { const r = { name: axisLabel(grain, p.key) }; for (const ch of MAIN) r[ch] = p.t(ch)?.interactions || 0; return r })
  return (
    <Card title="Channel mix" sub={`${periodLabel(grain, latest.key)} · ${int(tot)} in the 4 channels`}>
      <div className="xu-hb" style={{ flex: 'none' }}>
        {rows.map(x => (
          <div key={x.ch} className="xu-hr" style={{ gridTemplateColumns: '130px minmax(0,1fr) 60px 48px' }}>
            <span className="xu-hn" title={chLabel(x.ch)}>{chLabel(x.ch)}</span>
            <span className="xu-hbar"><i style={{ width: `${(x.v / max) * 100}%` }} /></span><b>{int(x.v)}</b><em>{pctF(x.v / tot)}</em>
          </div>
        ))}
      </div>
      {note && <span className="xu-note">{note}</span>}
      <div className="xu-sub">Interactions by channel · last {data.length} {grain === 'day' ? 'days' : grain === 'week' ? 'weeks' : 'months'}</div>
      <Leg items={CH_ORDER.map(ch => ({ name: CH_SHORT[ch], color: CH_COL[ch] }))} />
      <div style={{ flex: 1, minHeight: 190 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 6, right: 4, left: 0, bottom: 0 }} barCategoryGap={kGap(data.length)}>
            <CartesianGrid stroke="#eef2f0" vertical={false} />
            <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={false} interval={0} />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={40} tickFormatter={kfmt} {...yAxisOf(Math.max(1, ...data.map(d => MAIN.reduce((s, ch) => s + d[ch], 0))))} />
            <Tooltip contentStyle={tip} formatter={(v, n) => [int(v), n]} />
            {CH_ORDER.map((ch, i) => <Bar key={ch} dataKey={ch} name={CH_SHORT[ch]} stackId="a" fill={CH_COL[ch]} radius={i === CH_ORDER.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={34} isAnimationActive={false} />)}
            {partialRef(partialAxisName(trendModel, grain))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

// Callout lines are computed once per page render, in card order, by SupportDesktopV2 (one dedupe over the whole tab) and passed down.
export function VolumeSection({ data, latest, trendModel, grain, orders7, onNavigate, co }) {
  return (
    <>
      <SecHead id="cs-vol" title="Volume" note="what came in, on which channel" />
      <div className="xu-g2 xu-61">
        <Drivers data={data} orders7={orders7} onNavigate={onNavigate} co={co} />
        <ChannelMix latest={latest} trendModel={trendModel} grain={grain} />
      </div>
    </>
  )
}

// ── Speed and SLA ──
function FrtCard({ trendModel, grain, co }) {
  const [ch, setCh] = useState('Chat')
  const chans = [['Chat', 'Chat'], ['Email', 'Email'], ['Social media', 'Social'], ['Escalation', 'Escalation']]
  const data = trendModel.map(p => ({ name: axisLabel(grain, p.key), v: avg(p.t(ch), 'afrt_sum', 'afrt_n') }))
  const target = R.frt.targetSec[ch]
  const top = Math.max(1, ...data.map(d => d.v || 0), target || 0)
  const hrsU = top >= 3 * 3600
  const div_ = hrsU ? 3600 : 60
  const ticks = niceTicks(top / div_).map(t => t * div_)
  return (
    <Card title="Agent first response" sub="business hours" ctl={<Seg label="Channel" options={chans.map(([id, label]) => ({ id, label }))} value={ch} onChange={setCh} />}>
      <Callouts lines={co[ch]} />
      <div style={{ flex: 1, minHeight: 260 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 24, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#eef2f0" vertical={false} />
            <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={false} interval={0} />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={44} ticks={ticks} domain={[0, ticks.at(-1)]} tickFormatter={v => (hrsU ? `${+(v / 3600).toFixed(1)}h` : `${+(v / 60).toFixed(1)}m`)} />
            <Tooltip contentStyle={tip} formatter={v => [dur(v), `${ch} agent FRT`]} />
            {target && <ReferenceLine y={target} stroke={BAD} strokeDasharray="5 4" label={{ value: `target ${dur(target)}`, position: 'insideTopRight', fontSize: 11, fill: BAD }} />}
            <Line type="monotone" dataKey="v" stroke={GREENS[0]} strokeWidth={2.4} dot={{ r: 3.5, fill: GREENS[0] }} connectNulls isAnimationActive={false} />
            {partialRef(partialAxisName(trendModel, grain))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

function SlaCard({ latest, prev, grain, co }) {
  const val = (p, ch, k) => (p ? div(p.t(ch)?.[k], p.t(ch)?.afrt_n) : null)
  return (
    <Card title="SLA attainment" sub={`bar = ${periodLabel(grain, latest.key)}${prev ? ` · tick = ${periodLabel(grain, prev.key)}` : ''}`}>
      <Callouts lines={co} />
      <span className="xu-mu" style={{ marginTop: -4 }}>Share of tickets whose first agent reply met the target (of tickets that got an agent reply).</span>
      <div className="xu-sla">
        {SLA_LIST.map(([ch, k, lbl]) => {
          const v = val(latest, ch, k), pv = val(prev, ch, k)
          const c = chipOf(v, pv, 'up', true, false)
          return (
            <div key={ch + k} className="xu-slr">
              <span><b style={{ fontWeight: 600 }}>{CH_SHORT[ch] || ch}</b> · {lbl.replace('within', 'under')}</span>
              <span className="xu-slb"><i style={{ width: `${Math.min((v || 0) * 100, 100)}%` }} />{pv != null && <u title={`previous ${pctF(pv)}`} style={{ left: `${Math.min(pv * 100, 100)}%` }} />}</span>
              <b>{pctF(v)}</b>{c ? <span className={`xu-dl ${c.tone}`}>{c.text}</span> : <span className="xu-dl nu">—</span>}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

export function SpeedSection({ latest, prev, trendModel, grain, frtCo, slaCo }) {
  return (
    <>
      <SecHead id="cs-speed" title="Speed and SLA" note="how fast we respond" />
      <div className="xu-g2 xu-32">
        <FrtCard trendModel={trendModel} grain={grain} co={frtCo} />
        <SlaCard latest={latest} prev={prev} grain={grain} co={slaCo} />
      </div>
    </>
  )
}

// ── Calls ──
function Funnel({ calls, grain, latest }) {
  if (!calls) return <Card title="Inbound call funnel" sub={periodLabel(grain, latest.key)}><div className="xu-mu" style={{ padding: 20 }}>No inbound calls in this period (Ozonetel data starts 1 Oct 2026; the inbound line is closed on Sundays and holidays).</div></Card>
  const steps = [['Total calls', calls.total_calls], ['Answered', calls.answered_calls], ['Unique callers', calls.unique_calls], ['Unique answered', calls.unique_answered], ['Unique missed', calls.unique_missed, true]]
  const max = Math.max(...steps.map(s => s[1] || 0), 1)
  const stats = [['Answer rate', pctF(div(calls.answered_calls, calls.total_calls))], ['Avg handle time', dur(avg(calls, 'aht_sum', 'ans_n'))], ['After-call work', dur(avg(calls, 'acw_sum', 'ans_n'))]]
  return (
    <Card title="Inbound call funnel" sub={periodLabel(grain, latest.key)}>
      <div className="xu-hb">
        {steps.map(([l, v, hot]) => (
          <div key={l} className={`xu-hr${hot ? ' xu-hot' : ''}`} style={{ gridTemplateColumns: '120px minmax(0,1fr) 64px' }}>
            <span className="xu-hn">{l}</span><span className="xu-hbar"><i style={{ width: `${((v || 0) / max) * 100}%` }} /></span><b>{int(v)}</b>
          </div>
        ))}
      </div>
      <div className="xu-tl">{stats.map(([l, v]) => <div key={l}><span className="xu-mu">{l}</span><b>{v}</b></div>)}</div>
    </Card>
  )
}

function HoursCard({ data, win, co }) {
  const rows = [...(data.callsHourly || [])].sort((a, b) => a.hr - b.hr).map(r => ({ name: `${String(r.hr).padStart(2, '0')}:00`, Answered: r.answered, Missed: r.total - r.answered, rate: r.total ? r.answered / r.total : null }))
  return (
    <Card title="Answered vs missed by hour" sub={win}>
      <Callouts lines={co} />
      {!rows.length ? <div className="xu-mu" style={{ padding: 20 }}>No inbound calls in this window.</div> : (<>
        <Leg items={[{ name: 'Answered', color: SERIES[0] }, { name: 'Missed', color: WATCH }, { name: 'Answer rate', color: SERIES[2], kind: 'l' }]} />
        <div style={{ flex: 1, minHeight: 250 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={kGap(rows.length)}>
              <CartesianGrid stroke="#eef2f0" vertical={false} />
              <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={false} />
              <YAxis yAxisId="l" tick={tick} tickLine={false} axisLine={false} width={40} tickFormatter={kfmt} {...yAxisOf(Math.max(1, ...rows.map(r => r.Answered + r.Missed)))} />
              <YAxis yAxisId="r" orientation="right" tick={tick} tickLine={false} axisLine={false} width={40} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={v => `${Math.round(v * 100)}%`} />
              <Tooltip contentStyle={tip} formatter={(v, n) => [n === 'Answer rate' ? pctF(v) : int(v), n]} />
              <Bar yAxisId="l" dataKey="Answered" stackId="c" fill={BAR_UNDER} maxBarSize={34} isAnimationActive={false} />
              <Bar yAxisId="l" dataKey="Missed" stackId="c" fill={WATCH} radius={[4, 4, 0, 0]} maxBarSize={34} isAnimationActive={false} />
              <Line connectNulls yAxisId="r" type="monotone" dataKey="rate" name="Answer rate" stroke={LINE_ONE} strokeWidth={2.2} dot={{ r: 2.5, fill: LINE_ONE }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div></>
      )}
    </Card>
  )
}

export function CallsSection({ data, latest, grain, win, co }) {
  return (
    <>
      <SecHead id="cs-calls" title="Calls" note="Ozonetel inbound line · 10:00–19:00 IST" />
      <div className="xu-g2 xu-46">
        <Funnel calls={latest.calls} grain={grain} latest={latest} />
        <HoursCard data={data} win={win} co={co} />
      </div>
    </>
  )
}

// ── Demand ──
function Heat({ data, co }) {
  const grid = {}
  let max = 0
  for (const r of data.heat || []) { grid[`${r.dow}-${r.hr}`] = r.n; max = Math.max(max, r.n) }
  const days = [2, 3, 4, 5, 6, 7, 1]
  const hours = Array.from({ length: 24 }, (_, h) => h)
  const col = n => (!n ? 'rgba(31,90,61,0.04)' : `rgba(31,90,61,${(0.1 + 0.88 * (n / max)).toFixed(2)})`)
  return (
    <Card title="Contact heatmap" sub={`weekday × hour (IST) · ${dmShort(data.trendStart || data.start)} – ${dmShort(data.end)}`}>
      <Callouts lines={co} />
      <div className="xu-cal">
        <span />{hours.map(h => <span key={h} className="xu-ch">{h % 3 === 0 ? h : ''}</span>)}
        {days.map(d => [
          <span key={`l${d}`} className="xu-cd">{DOW[d - 1]}</span>,
          ...hours.map(h => { const n = grid[`${d}-${h}`] || 0; return <i key={`${d}-${h}`} title={`${DOW[d - 1]} ${String(h).padStart(2, '0')}:00 — ${int(n)} interactions`} style={{ background: col(n) }} /> }),
        ])}
      </div>
      <div className="xu-calf">less {[0.15, 0.35, 0.55, 0.75, 1].map(a => <i key={a} style={{ background: `rgba(31,90,61,${a})` }} />)} more<span style={{ marginLeft: 'auto' }}>Busiest hour-slot: {int(max)} interactions</span></div>
    </Card>
  )
}

function OrdersCard({ trendModel, grain, co }) {
  const data = trendModel.map(p => ({ name: axisLabel(grain, p.key), Orders: p.orders?.orders || 0, ITO: div(p.t('All')?.interactions, p.orders?.orders) }))
  return (
    <Card title="Orders vs interactions" sub={`Shopify D2C orders · last ${data.length} ${grain === 'day' ? 'days' : grain === 'week' ? 'weeks' : 'months'}`}>
      <Callouts lines={co} />
      <Leg items={[{ name: 'Orders (K)', color: SERIES[0] }, { name: 'Interactions per order', color: SERIES[2], kind: 'l' }]} />
      <div style={{ flex: 1, minHeight: 240 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 18, right: 4, left: 0, bottom: 0 }} barCategoryGap={kGap(data.length)}>
            <CartesianGrid stroke="#eef2f0" vertical={false} />
            <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={false} interval={0} />
            <YAxis yAxisId="l" tick={tick} tickLine={false} axisLine={false} width={40} tickFormatter={kfmt} {...yAxisOf(Math.max(1, ...data.map(d => d.Orders)))} />
            <YAxis yAxisId="r" orientation="right" tick={tick} tickLine={false} axisLine={false} width={34} tickFormatter={v => v.toFixed(1)} domain={[0, 'auto']} />
            <Tooltip contentStyle={tip} formatter={(v, n) => [n === 'Interactions per order' ? ratio(v) : int(v), n]} />
            <Bar yAxisId="l" dataKey="Orders" fill={BAR_UNDER} radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false}><LabelList dataKey="Orders" position="top" formatter={kfmt} style={{ fontSize: 11, fill: '#3f4944' }} /></Bar>
            <Line connectNulls yAxisId="r" type="monotone" dataKey="ITO" name="Interactions per order" stroke={LINE_ONE} strokeWidth={2.4} dot={{ r: 3.5, fill: LINE_ONE }} isAnimationActive={false} />
            {partialRef(partialAxisName(trendModel, grain), { yAxisId: 'l' })}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

function AgentCard({ data, win }) {
  const [grp, setGrp] = useState('text')
  const all = (data.agentBoard || []).filter(r => r.agent && r.agent !== 'Unassigned')
  const un = (data.agentBoard || []).find(r => r.agent === 'Unassigned')
  const voice = grp === 'voice'
  const list = all.filter(r => (r.main_channel === 'Inbound') === voice).slice(0, 12)
  const max = Math.max(...list.map(r => r.interactions), 1)
  return (
    <Card title="Agent leaderboard" sub={`assigned interactions · ${win}`}
      ctl={<Seg label="Agent group" options={[{ id: 'text', label: 'Chat / email / social' }, { id: 'voice', label: 'Voice' }]} value={grp} onChange={setGrp} />}>
      <div className="xu-tscr">
        <table className="xu-tbl xu-ag">
          <colgroup><col style={{ width: voice ? '40%' : '28%' }} /><col style={{ width: voice ? '30%' : '20%' }} /><col style={{ width: voice ? '30%' : '24%' }} />{!voice && <><col style={{ width: '14%' }} /><col style={{ width: '14%' }} /></>}</colgroup>
          <thead><tr><th>Agent</th><th style={{ textAlign: 'left' }}>Main channel</th><th>Interactions</th>{!voice && <><th title="Agent first response time">Agent FRT</th><th title="Average resolution time">ART</th></>}</tr></thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={r.agent}>
                <td title={r.agent}><span style={{ display: 'inline-block', width: 22, color: '#9aa39e' }}>{i + 1}</span><b style={{ fontWeight: 600 }}>{r.agent}</b></td>
                <td style={{ textAlign: 'left' }}><span className="xu-chtag"><i style={{ background: CH_COL[r.main_channel] || GREENS[2] }} />{chLabel(r.main_channel)}</span></td>
                <td><span className="xu-agbar"><span><i style={{ width: `${(r.interactions / max) * 100}%` }} /></span>{int(r.interactions)}</span></td>
                {!voice && <><td>{dur(avg(r, 'afrt_sum', 'afrt_n'))}</td><td>{hrs(avg(r, 'res_sum', 'resolved'))}</td></>}
              </tr>
            ))}
            {!list.length && <tr><td colSpan={voice ? 3 : 5} style={{ textAlign: 'center', color: '#76807b' }}>No {voice ? 'voice' : 'chat / email / social'} agents in this window.</td></tr>}
          </tbody>
        </table>
      </div>
      {voice && <span className="xu-note">Voice agents show interactions only: phone tickets have no agent reply in Freshdesk, so Agent FRT and ART do not apply.</span>}
      {un && <span className="xu-note">{int(un.interactions)} interactions in this window have no assigned agent (mostly bot-closed chats) and are left out of the ranking.</span>}
    </Card>
  )
}

export function DemandSection({ data, trendModel, grain, win, heatCo, ordersCo }) {
  return (
    <>
      <SecHead id="cs-demand" title="Demand" note="when customers contact us" />
      <div className="xu-g2 xu-32">
        <Heat data={data} co={heatCo} />
        <OrdersCard trendModel={trendModel} grain={grain} co={ordersCo} />
      </div>
      <AgentCard data={data} win={win} />
    </>
  )
}

// ── Pending ──
const AGE_SHORT = { 1: '1d', 2: '2d', 3: '3d', '4-5': '4–5d', '6-8': '6–8d', '9-10': '9–10d', '11-15': '11–15d', '15+': '15d+' }
const OLD_B = ['9-10', '11-15', '15+']
function PendingTable({ data, kind, note, co }) {
  const [all, setAll] = useState(false)
  const { rows, all: tot, total } = useMemo(() => pendencyRows(data, kind), [data, kind])
  if (!total) return <Card title={`${kind} tickets`}><div className="xu-mu" style={{ padding: 20 }}>No pending {kind.toLowerCase()} tickets.</div></Card>
  const max = Math.max(...rows.flatMap(r => Object.values(r.v)), 1)
  const over = v => OLD_B.reduce((s, b) => s + (v[b] || 0), 0)
  const shown = rows.slice(0, 6)   // `all` = the modal is open: the card keeps its height
  const cls = (o, t) => (t && o / t > R.pending.overShare ? 'xu-red' : '')
  const W = ['24%', ...AGE_BUCKETS.map(() => '7%'), '9%', '9%']
  return (
    <Card title={`${kind} tickets`} sub={`${int(total)} pending · ${kind === 'Parent' ? 'created in the last 45 days' : 'by the group they were raised to'}`}>
      <Callouts lines={co} />
      <div className="xu-tscr">
        <table className="xu-tbl">
          <colgroup>{W.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
          <thead><tr><th>Resolver group</th>{AGE_BUCKETS.map(([k, l]) => <th key={k} title={l}>{AGE_SHORT[k]}</th>)}<th title="9 days or more">Over 8d</th><th>Total</th></tr></thead>
          <tbody>
            <tr style={{ background: '#f4f7f5' }}>
              <td><b>All resolver groups</b></td>
              {AGE_BUCKETS.map(([k]) => <td key={k}><b>{tot[k] ? int(tot[k]) : '—'}</b></td>)}
              <td><span className={cls(over(tot), total)}>{int(over(tot))}</span></td><td><b>{int(total)}</b></td>
            </tr>
            {shown.map(r => (
              <tr key={r.grp}>
                <td title={r.grp}>{r.grp}</td>
                {AGE_BUCKETS.map(([k]) => <td key={k}>{r.v[k] ? <span className="xu-pc" style={{ '--a': (0.08 + 0.5 * (r.v[k] / max)).toFixed(2) }}>{int(r.v[k])}</span> : <span style={{ color: '#c0c7c3' }}>—</span>}</td>)}
                <td><span className={cls(over(r.v), r.total)}>{int(over(r.v))}</span></td><td><b>{int(r.total)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 6 && <div className="xu-more">{`+ ${rows.length - 6} more groups · `}<button type="button" onClick={() => setAll(true)}>{`Show all ${rows.length}`}</button></div>}
      {all && <ViewAllModal title={`${kind} tickets by resolver group`} sub={`${int(total)} pending`} noun="groups" rows={rows} rowKey={r => r.grp}
        columns={[{ key: 'grp', label: 'Resolver group' }, ...AGE_BUCKETS.map(([k]) => ({ key: `a${k}`, label: `${AGE_SHORT[k]}`, num: true, value: r => r.v[k] || 0, render: r => (r.v[k] ? int(r.v[k]) : '—'), text: r => String(r.v[k] || 0) })),
          { key: 'over', label: 'Over 8d', num: true, value: r => over(r.v), render: r => <span className={cls(over(r.v), r.total)}>{int(over(r.v))}</span>, text: r => String(over(r.v)) }, { key: 'total', label: 'Total', num: true }]}
        defaultSort={{ key: 'total', dir: -1 }} fileName={`support_pending_${kind.toLowerCase()}`} onClose={() => setAll(false)} />}
      <span className="xu-note">{note} “Over 8d” = the 9–10, 11–15 and 15+ day columns; red when it is more than {Math.round(R.pending.overShare * 100)}% of the row.</span>
    </Card>
  )
}

export function PendingSection({ data, co }) {
  return (
    <>
      <SecHead id="cs-pending" title="Pending tickets by age" note="as of now, whatever dates are chosen" />
      <PendingTable data={data} kind="Parent" co={co.Parent} note="Association type Parent or none. Created in the last 45 days and not Resolved / Closed (Junk, i.e. discarded spam, is left out). Age = today − created date; tickets created today count under 1 day." />
      <PendingTable data={data} kind="Child" co={co.Child} note="Association type Child, by the resolver group they were raised to. Same rules: created in the last 45 days, not Resolved / Closed, age = today − created date." />
    </>
  )
}
