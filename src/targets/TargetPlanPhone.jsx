// Phone Target plan page (< 1024 px). Same props as the laptop page; all numbers come from `plan` (already access-filtered).
import { useState } from 'react'
import { C } from '../utils.js'
import { rsTotal } from '../responsive/phoneMoney.js'
import { Card } from '../responsive/CardKit.jsx'
import BottomSheet from '../responsive/BottomSheet.jsx'
import BurnUpChart from './plan/BurnUpChart.jsx'
import { monthBounds, MONTH_NAMES } from './targetModel.js'
import { topSplit, monthShort, monthLong, leverLines, LEVER_TARGET, num } from './phone/phoneHelpers.js'
import { Stat, GapRows, ChannelList, ProductList, LeverList, StockList, ProfitCard, YearBars } from './phone/PhoneSections.jsx'

const M = C.m
const TAG = { ahead: ['Ahead of target', '#1f8a4c', '#e3f1e8'], ontrack: ['On track', '#c8860a', '#fbf1dc'], behind: ['Behind target', '#c0392b', '#fbeceb'] }
const wrap = { padding: '12px 14px calc(24px + var(--safe-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }

function Calm({ title, text }) {
  return (
    <div className="page-scroll" role="status" style={{ padding: 24, textAlign: 'center', color: M.muted }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: M.ink, marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 13.5 }}>{text}</div>
    </div>
  )
}

export default function TargetPlanPhone({ ym, plan, status, access, targets, setYm, onOpenPage, hasTargets }) {
  const [sheet, setSheet] = useState(null) // { kind: 'months' | 'channels' | 'products' | 'lever', lever? }
  const close = () => setSheet(null)
  if (status === 'error') return <Calm title="Could not load the plan" text="Something went wrong while building this month. Pull to refresh or try again in a moment." />
  if (status !== 'ready' || !plan) {
    if (status === 'loading' || (!plan && hasTargets === false)) return <Calm title="Loading the plan" text="Getting this month's numbers..." />
    return <Calm title={`No target for ${monthLong(ym)}`} text="A net revenue target has not been set for this month. Pick another month once targets are loaded." />
  }
  const p = plan.proj, closed = plan.closed
  const tag = TAG[plan.status]
  const channels = topSplit(plan.channels), products = topSplit(plan.products)
  const months = Object.keys(targets?.months || {}).sort()
  const pick = m => { close(); if (m !== ym) setYm(m) }
  const nextDim = monthBounds(plan.next).dim
  const lever = sheet?.kind === 'lever' ? sheet.lever : null
  const ll = lever ? leverLines(lever, rsTotal) : null
  const goto = LEVER_TARGET[lever?.id]

  return (
    <div className="page-scroll" style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h1 style={{ margin: 0, fontSize: M.type.pageTitle, fontWeight: 700, color: M.ink }}>{closed ? 'Month review' : 'Target plan'} · {monthLong(ym)}</h1>
        <button type="button" onClick={() => setSheet({ kind: 'months' })} aria-haspopup="dialog" aria-label={`Month: ${monthLong(ym)}. Change month`}
          style={{ minHeight: 44, padding: '0 14px', borderRadius: 999, border: `1px solid ${M.line}`, background: '#fff', color: M.green, fontWeight: 700, fontSize: 13.5, fontFamily: 'var(--font)', cursor: 'pointer' }}>{monthShort(ym)} ▾</button>
      </div>

      <Card>
        {tag && <span style={{ display: 'inline-block', fontSize: 12, fontWeight: 700, color: tag[1], background: tag[2], borderRadius: 6, padding: '3px 8px' }}>{closed ? (plan.status === 'ahead' ? 'Beat target' : 'Missed target') : tag[0]}</span>}
        <div style={{ margin: '8px 0 2px', ...num }}>
          <span style={{ fontSize: 30, fontWeight: 800, color: M.ink }}>{rsTotal(p.projected)}</span>
          <span style={{ fontSize: 13.5, color: M.muted }}> of {rsTotal(p.target)}</span>
        </div>
        <div style={{ fontSize: 13.5, color: M.ink, ...num }}>
          {closed
            ? <>{monthLong(ym)} {p.gap > 0 ? 'missed by' : 'beat target by'} <b style={{ color: p.gap > 0 ? M.down : M.up }}>{rsTotal(Math.abs(p.gap))}</b> ({Math.round(p.pct)}% of target).</>
            : p.gap > 0
              ? <>Lands <b style={{ color: M.down }}>{rsTotal(p.gap)} short</b> at today's pace.</>
              : <>On pace to beat target by <b style={{ color: M.up }}>{rsTotal(-p.gap)}</b>.</>}
        </div>
        <div style={{ margin: '8px -4px 0' }}><BurnUpChart plan={plan} compact /></div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
          {closed ? (
            <>
              <Stat label="Net / gross" value={p.netGross == null ? '-' : `${p.netGross.toFixed(1)}%`} />
              <Stat label={`${MONTH_NAMES[Number(plan.next.slice(5)) - 1]} needs / day`} value={plan.nextTarget ? rsTotal(plan.nextTarget / nextDim) : '-'} />
            </>
          ) : (
            <>
              <Stat label="Needed / day" value={p.needPerDay == null ? '-' : rsTotal(p.needPerDay)} sub={`${p.daysLeft} days left`} />
              <Stat label="Doing / day" value={rsTotal(p.runRate)} color={p.needPerDay != null && p.runRate < p.needPerDay ? M.down : M.up} sub={`${p.k} of ${plan.dim} days done`} />
            </>
          )}
        </div>
      </Card>

      {closed ? (
        <Card title="What held it back" sub="Channels and products that fell short">
          {plan.heldBack?.channels?.length ? <ChannelList rows={plan.heldBack.channels.slice(0, 5)} closed /> : <div style={{ fontSize: 13, color: M.muted }}>No channel fell short of its target.</div>}
        </Card>
      ) : (
        <Card title="How we close the gap" sub={`Net ₹ for the rest of ${MONTH_NAMES[Number(ym.slice(5)) - 1]}`}>
          {plan.levers.length + (plan.otherValue > 0 ? 1 : 0) === 0 ? <div style={{ fontSize: 13, color: M.muted }}>No levers to show for your access.</div> : <LeverList plan={plan} onPick={l => setSheet({ kind: 'lever', lever: l })} />}
        </Card>
      )}

      {!closed && (
        <Card title="Where the gap is" sub="Projected as % of channel target">
          <GapRows plan={plan} rows={channels} onAll={() => setSheet({ kind: 'channels' })} />
        </Card>
      )}

      <Card title={closed ? 'Products that fell most' : 'Products pulling us down'} sub="vs last month's daily rate">
        {products.top.length ? <ProductList rows={products.top} /> : <div style={{ fontSize: 13, color: M.muted }}>No product is falling behind last month.</div>}
        {products.more > 0 && (
          <button type="button" onClick={() => setSheet({ kind: 'products' })} style={{ marginTop: 10, width: '100%', minHeight: 44, borderRadius: 12, border: `1px solid ${M.line}`, background: '#fff', color: M.green, fontSize: 13.5, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer' }}>All products ›</button>
        )}
      </Card>

      {!closed && <StockList stock={plan.stock} />}
      {access?.pnl && <ProfitCard profit={plan.profit} />}
      <YearBars plan={plan} onPick={pick} />

      <BottomSheet open={sheet?.kind === 'months'} onClose={close} title="Choose a month" subtitle="Months with a net revenue target">
        {months.map(m => (
          <button key={m} type="button" onClick={() => pick(m)} style={{ display: 'flex', width: '100%', minHeight: 48, alignItems: 'center', justifyContent: 'space-between', background: 'none', border: 'none', borderTop: `1px solid ${M.line}`, fontFamily: 'var(--font)', fontSize: 14.5, fontWeight: m === ym ? 700 : 500, color: m === ym ? M.green : M.ink, cursor: 'pointer', padding: 0, ...num }}>
            <span>{monthLong(m)}</span><span>{rsTotal(targets.months[m])}</span>
          </button>
        ))}
      </BottomSheet>
      <BottomSheet open={sheet?.kind === 'channels'} onClose={close} title="All channels" subtitle={`${monthLong(ym)}, worst first`}>
        <ChannelList rows={channels.all} closed={closed} />
      </BottomSheet>
      <BottomSheet open={sheet?.kind === 'products'} onClose={close} title="All products" subtitle="Falling most vs last month's daily rate">
        <ProductList rows={products.all} />
      </BottomSheet>
      <BottomSheet open={!!lever} onClose={close} title={lever?.label || ''} subtitle={lever ? `${lever.owner} · +${rsTotal(lever.value)} net for the rest of the month` : ''}>
        {lever && (
          <div>
            {goto && onOpenPage && (
              <button type="button" onClick={() => { close(); onOpenPage(...goto.args) }} style={{ width: '100%', minHeight: 48, marginBottom: 6, borderRadius: 12, border: 'none', background: M.green, color: '#fff', fontSize: 14.5, fontWeight: 700, fontFamily: 'var(--font)', cursor: 'pointer' }}>{goto.label}</button>
            )}
            {ll.lines.length === 0 && <div style={{ fontSize: 13.5, color: M.muted }}>No specific lines right now.</div>}
            {ll.lines.map((t, i) => <div key={i} style={{ fontSize: 13.5, padding: '8px 0', borderTop: `1px solid ${M.line}`, overflowWrap: 'anywhere', ...num }}>{t}</div>)}
            {ll.more > 0 && <div style={{ fontSize: 12, color: M.muted, padding: '6px 0' }}>and {ll.more} more</div>}
            <div style={{ fontSize: 12.5, color: M.muted, background: M.soft, borderRadius: 10, padding: '10px 12px', margin: '10px 0' }}>{lever.method}</div>
          </div>
        )}
      </BottomSheet>
    </div>
  )
}
