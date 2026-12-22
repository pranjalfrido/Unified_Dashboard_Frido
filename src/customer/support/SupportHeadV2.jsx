import { useMemo, useState } from 'react'
import { partialRef } from '../../shell/PartialBits.jsx'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, LabelList } from 'recharts'
import InfoPopover from '../../responsive/InfoPopover.jsx'
import { avg, div, lastValueIdx, dur, hrs, int, pctF, ratio, fcr, periodLabel, MAIN } from '../supportModel.js'
import { SUPPORT_INSIGHT_RULES as R } from '../supportInsightRules.js'
import { Rich, Seg, Leg } from './SupportBits.jsx'
import { SERIES, kGap, BAR_UNDER, LINE_ONE } from '../../shell/seriesPalette.js'
import { chipOf, usePopover, yAxisOf, axisLabel, CH_COL, CH_ORDER, CH_SHORT, GREENS, kfmt, partialAxisName } from './supportUi.js'

// Customer Support, new desktop layout: the headline card (Interactions + channel split + two KPI rows + chart switched by tile),
// "What stands out" and the watchlist. Display only: every number is the same expression today's KPI cards use.
const GRAIN_OPTS = [{ id: 'day', label: 'Daily' }, { id: 'week', label: 'Weekly' }, { id: 'month', label: 'Monthly' }]
export const GrainSeg = ({ grain, setGrain }) => <Seg label="Grain" options={GRAIN_OPTS} value={grain} onChange={setGrain} />

function Tile({ t, sel, onClick }) {
  const key = e => { if (onClick && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onClick() } }
  return (
    <div role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} onKeyDown={key} className={`xc-kpi${sel ? ' sel' : ''}`} onClick={onClick} aria-pressed={onClick ? !!sel : undefined}>
      <div className="xc-eye" title={t.label}>{t.label}{t.info && <InfoPopover text={t.info} label={`About ${t.label}`} />}</div>
      <div className="xc-kv">{t.value}</div>
      <div className="xc-kf">
        {t.chip && <span className={`xc-chip ${t.chip.tone}`} title={t.chipTitle}>{t.chip.text}</span>}
        <span title={t.sub}>{t.sub}</span>
      </div>
    </div>
  )
}

export function SupportHeadV2({ model, latest, prev, back, grain, setGrain, trendModel, dayLoading, pending }) {
  const [chart, setChart] = useState('chan')
  const A = p => p?.t('All')
  const prevLbl = prev ? periodLabel(grain, prev.key) : ''
  const col = f => model.map(f)
  const frtT = R.frt.targetSec.Chat
  // Same expressions as today's KPI cards (CustomerSupportPage.jsx `kpis`).
  const mk = (label, values, f, good, extra = {}) => {
    const cur = values.at(-1), pv = values.length > back ? values.at(-1 - back) : null
    return { label, value: f(cur), chip: chipOf(cur, pv, good, f === pctF, dayLoading), chipTitle: prev ? `vs ${prevLbl}` : '', ...extra }
  }
  const inter = A(latest)?.interactions, tasks = A(latest)?.tasks
  const uniq = col(p => A(p)?.unique_int)
  // Load group: the five tiles from before plus Avg resolution time. "Unique customers" is no longer chart-linked (it carried the green "selected" fill).
  const tilesLoad = [
    mk('Unique customers', uniq, int, null, { sub: prev && uniq.at(-1 - back) != null ? `was ${int(uniq.at(-1 - back))}` : '', info: 'Distinct contact id, else phone, else email, among interactions.' }),
    mk('Interactions / order', col(p => div(A(p)?.interactions, p.orders?.orders)), ratio, 'down', { sub: `${int(latest.orders?.orders)} orders`, chart: 'ito', info: 'Interactions ÷ Shopify D2C orders (ITO). Lower is better.' }),
    mk('Interactions / unit', col(p => div(A(p)?.interactions, p.orders?.units)), ratio, 'down', { sub: `${int(latest.orders?.units)} units`, chart: 'ito', info: 'Interactions ÷ Shopify D2C units sold (ITU). Lower is better.' }),
    mk('Tasks / order', col(p => div(A(p)?.tasks, p.orders?.orders)), ratio, 'down', { sub: `${int(tasks)} tasks`, chart: 'ito', info: 'Tasks (child tickets) ÷ Shopify D2C orders. Lower is better.' }),
    mk('Tasks / unit', col(p => div(A(p)?.tasks, p.orders?.units)), ratio, 'down', { sub: `${int(tasks)} tasks`, chart: 'ito', info: 'Tasks (child tickets) ÷ Shopify D2C units sold. Lower is better.' }),
    // 6th tile so both rows share one 6-column grid. CSAT (no survey data synced), reopen rate (no reopen field) and tickets per agent
    // (agents are only counted per channel) are not in the payload; resolution time is (the ART row of Resolution, all channels).
    mk('Avg resolution time', col(p => avg(A(p), 'res_sum', 'res_n')), hrs, 'down', { sub: `${int(A(latest)?.res_n)} resolved tickets`, info: 'Average time from ticket created to resolved or closed, over the tickets of the period that are resolved (all channels). Lower is better.' }),
  ]
  // Service health: what a CS manager watches. Same expressions as the old Resolution and speed tiles (FRT, FCR, Escalation, Calls);
  // "Pending beyond SLA" is the watchlist's own pending rule (parent + child tickets open more than 8 days, as of now).
  // Tickets per day: interactions in the period ÷ days of the period that have passed (an unfinished week / month counts to yesterday, IST).
  const [istYesterday] = useState(() => new Date(Date.now() + 5.5 * 3600e3 - 86400e3).toISOString().slice(0, 10))
  const daysOf = key => {
    if (grain === 'day') return 1
    const a = new Date(`${grain === 'month' ? key.slice(0, 7) + '-01' : key}T00:00:00Z`)
    const e = grain === 'month' ? new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 0)) : new Date(a.getTime() + 6 * 86400e3)
    const stop = e.toISOString().slice(0, 10) > istYesterday ? new Date(`${istYesterday}T00:00:00Z`) : e
    return Math.max(1, Math.round((stop - a) / 86400e3) + 1)
  }
  const perDay = model.map(p => div(A(p)?.interactions, daysOf(p.key)))
  const frtVals = col(p => avg(p.t('Chat'), 'afrt_sum', 'afrt_n'))
  // Newest period without agent replies (today, or yesterday before the 11:00 rebuild): show the newest period that has them, named in the sub line.
  const frtIdx = lastValueIdx(frtVals), frtNone = frtIdx < 0, frtStale = frtIdx >= 0 && frtIdx < frtVals.length - 1
  const frtShown = frtStale ? frtVals.slice(0, frtIdx + 1) : frtVals
  const frtSub = `chat · target ${frtT < 3600 ? `${+(frtT / 60).toFixed(1)} min` : `${+(frtT / 3600).toFixed(1)} h`}`
  const tilesHealth = [
    mk('Tickets per day', perDay, v => (v == null || !isFinite(v) ? '—' : int(v)), null, { sub: `${int(inter)} interactions · ${daysOf(latest.key)} day${daysOf(latest.key) === 1 ? '' : 's'}`, info: 'Interactions in the period ÷ days of the period so far (an unfinished week or month counts up to yesterday). Same interactions figure as the channel mix.' }),
    mk('First response', frtShown, dur, 'down', { ...(frtNone ? { value: <span className="xu-nodata">No data for this range</span>, chip: null } : {}), sub: frtStale ? `${periodLabel(grain, model[frtIdx].key)} · latest` : frtSub, chart: 'frt', info: 'Chat agent first public reply from a Freshdesk agent, in business hours. Starting target, to confirm with the CS head.' }),
    mk('Resolution rate (FCR)', col(p => fcr(A(p))), pctF, 'up', { sub: `${int(Math.max(0, (inter || 0) - (tasks || 0)))} with no task`, info: 'First contact resolution: 100% − MCR (MCR = child tickets ÷ parent + blank tickets). Higher is better.' }),
    { label: 'Pending beyond SLA', value: pending ? pending.valueText : '—', chip: null, sub: pending ? pending.line.split(' · ')[0] : '', info: 'Parent + child tickets still open after more than 8 days (as of now, whatever dates are chosen). Same figure as the watchlist, which also names the group holding most of them.' },
    mk('Escalation rate', col(p => div(A(p)?.escalations, A(p)?.interactions)), pctF, 'down', { sub: `${int(A(latest)?.escalations)} of ${int(inter)}`, info: 'Tickets in the Escalations or CXO-Escalations groups ÷ interactions. Lower is better.' }),
    mk('Callers answered', col(p => div(p.calls?.unique_answered, p.calls?.unique_calls)), pctF, 'up', { sub: latest.calls ? `of ${int(latest.calls.unique_calls)} callers` : 'no calls', info: 'Unique callers with at least one answered call (Ozonetel inbound line). The call funnel below counts calls, not callers, so its answer rate can differ.' }),
  ]
  // channel split of the four named channels
  const four = MAIN.map(ch => ({ ch, v: latest.t(ch)?.interactions || 0 })).filter(x => x.v > 0)
  const fourTot = four.reduce((s, x) => s + x.v, 0)
  const split = CH_ORDER.map(ch => four.find(x => x.ch === ch)).filter(Boolean).sort((a, b) => b.v - a.v)
  const sel = c => chart === c

  const data = useMemo(() => trendModel.map(p => {
    const row = { name: axisLabel(grain, p.key), Orders: p.orders?.orders || 0, ITO: div(A(p)?.interactions, p.orders?.orders), FRT: avg(p.t('Chat'), 'afrt_sum', 'afrt_n'), total: A(p)?.interactions || 0 }
    for (const ch of MAIN) row[ch] = p.t(ch)?.interactions || 0
    return row
  }), [trendModel, grain])
  const maxFrt = Math.max(0, ...data.map(d => d.FRT || 0))
  const frtH = maxFrt >= 3600
  const frtAxis = (() => { const u = frtH ? 3600 : 60, a = yAxisOf(maxFrt / u); return { ticks: a.ticks.map(t => t * u), domain: [0, a.ticks.at(-1) * u] } })()
  const unitWord = grain === 'day' ? 'day' : grain === 'week' ? 'week' : 'month'
  const caps = { chan: 'Interactions by channel', ito: 'Orders and interactions per order', frt: 'Chat agent first response' }
  const tick = { fontSize: 11, fill: '#76807b' }
  const tip = { borderRadius: 10, border: '1px solid #e3e9e5', fontSize: 12 }
  return (
    <section className="xc-card xu-head" aria-label="Headline">
      <div className="xg-kgrp">
        <div className="xg-kh">Service health<span>{periodLabel(grain, latest.key)}{prev ? ` vs ${prevLbl}` : ''}</span><span onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}><InfoPopover text="Yesterday's support data loads at 11:00 IST: the support table rebuilds then, so until it does yesterday's numbers are partial and their changes are shown in grey. Interactions (Freshdesk tickets with association Parent or blank, spam included) are in the channel mix and the Detailed KPIs table; that count is higher than the WBR “Tickets created”, which applies exclusions." label="About the support headline" /></span></div>
        <div className="xc-kpis">{tilesHealth.map(t => <Tile key={t.label} t={t} sel={t.chart && sel(t.chart)} onClick={t.chart ? () => setChart(t.chart) : undefined} />)}</div>
      </div>
      <div className="xg-kgrp">
        <div className="xg-kh">Load<span>per order and unit · click a tile to chart it</span></div>
        <div className="xc-kpis">{tilesLoad.map(t => <Tile key={t.label} t={t} sel={t.chart && sel(t.chart)} onClick={t.chart ? () => setChart(t.chart) : undefined} />)}</div>
      </div>
      <div className="xu-hcap">
        <div className="xu-mu">Charting <b>{caps[chart]}</b> · {trendModel.length === 1 ? `the ${unitWord}` : `last ${trendModel.length} ${unitWord}s`}, one bar per {unitWord} · click a tile to switch</div>
        <GrainSeg grain={grain} setGrain={setGrain} />
      </div>
      <Leg items={chart === 'chan' ? CH_ORDER.map(ch => ({ name: CH_SHORT[ch], color: CH_COL[ch] })) : chart === 'ito' ? [{ name: 'Orders (K)', color: SERIES[0] }, { name: 'Interactions per order', color: SERIES[2], kind: 'l' }] : [{ name: 'Chat agent FRT', color: GREENS[0], kind: 'l' }]} />
      <div className="xu-hbody">
      <div className="xu-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 18, right: 8, left: 0, bottom: 0 }} barCategoryGap={kGap(data.length)}>
            <CartesianGrid stroke="#eef2f0" vertical={false} />
            <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={false} interval={0} />
            {chart === 'chan' && <YAxis tick={tick} tickLine={false} axisLine={false} width={44} tickFormatter={kfmt} {...yAxisOf(Math.max(...data.map(d => d.total)))} />}
            {chart === 'ito' && <YAxis yAxisId="l" tick={tick} tickLine={false} axisLine={false} width={44} tickFormatter={kfmt} {...yAxisOf(Math.max(...data.map(d => d.Orders)))} />}
            {chart === 'ito' && <YAxis yAxisId="r" orientation="right" tick={tick} tickLine={false} axisLine={false} width={36} tickFormatter={v => v.toFixed(1)} domain={[0, 'auto']} />}
            {chart === 'frt' && <YAxis tick={tick} tickLine={false} axisLine={false} width={44} tickFormatter={v => (frtH ? `${+(v / 3600).toFixed(1)}h` : `${Math.round(v / 60)}m`)} {...frtAxis} />}
            <Tooltip contentStyle={tip} formatter={(v, name) => (name === 'Interactions per order' ? [ratio(v), name] : name === 'Chat agent FRT' ? [dur(v), name] : [int(v), name])} />
            {chart === 'chan' && CH_ORDER.map((ch, i) => <Bar key={ch} dataKey={ch} name={CH_SHORT[ch]} stackId="a" fill={CH_COL[ch]} radius={i === CH_ORDER.length - 1 ? [5, 5, 0, 0] : 0} maxBarSize={34} isAnimationActive={false} />)}
            {chart === 'chan' && <Line connectNulls dataKey="total" name="Total" stroke="none" dot={false} legendType="none" isAnimationActive={false}><LabelList dataKey="total" position="top" formatter={int} style={{ fontSize: 11, fill: '#3f4944', fontWeight: 600 }} /></Line>}
            {chart === 'ito' && <Bar yAxisId="l" dataKey="Orders" name="Orders" fill={BAR_UNDER} radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false}><LabelList dataKey="Orders" position="top" formatter={kfmt} style={{ fontSize: 11, fill: '#3f4944' }} /></Bar>}
            {chart === 'ito' && <Line connectNulls yAxisId="r" type="monotone" dataKey="ITO" name="Interactions per order" stroke={LINE_ONE} strokeWidth={2.4} dot={{ r: 3.5, fill: LINE_ONE }} isAnimationActive={false} />}
            {partialRef(partialAxisName(trendModel, grain), { yAxisId: chart === 'ito' ? 'l' : undefined })}
            {chart === 'frt' && <Line type="monotone" dataKey="FRT" name="Chat agent FRT" stroke={GREENS[0]} strokeWidth={2.4} dot={{ r: 3.5, fill: GREENS[0] }} connectNulls isAnimationActive={false} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
        <div className={`xc-box xu-cmix${sel('chan') ? ' sel' : ''}`} role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => setChart('chan')} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setChart('chan') } }} aria-pressed={sel('chan')} aria-label="Channel mix, click to chart interactions by channel">
          <div className="xc-bt"><div className="xc-eye">Channel mix · {periodLabel(grain, latest.key)}</div><div className="xc-tot" title="Interactions in the four channels">{int(fourTot)}</div></div>
          <div className="xc-sbar" role="img" aria-label={split.map(x => `${x.ch} ${pctF(x.v / fourTot)}`).join(', ')}>{split.map(x => <i key={x.ch} title={x.ch} style={{ flex: `${x.v} 0 0`, background: CH_COL[x.ch] }} />)}</div>
          {split.map(x => (
            <div key={x.ch} className="xu-mr"><span><i style={{ background: CH_COL[x.ch] }} />{x.ch === 'Chat' ? 'Chat (WhatsApp)' : x.ch === 'Inbound' ? 'Inbound (tickets)' : x.ch}</span><b>{pctF(x.v / fourTot)}</b></div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function StandsCard({ lines, sub }) {
  if (!lines || !lines.length) return null
  return (
    <section className="xu-card" aria-label="What stands out">
      <div className="xu-ct"><h3>What stands out<span className="xu-s">{sub}</span></h3></div>
      <ul className="xu-ins">{lines.map((l, i) => <li key={i} className={l.tone}><i /><span><Rich text={l.text} /></span></li>)}</ul>
    </section>
  )
}

export function WatchCard({ watch, onRule }) {
  const { open, setOpen, ref } = usePopover()
  if (!watch) return null
  return (
    <section className="xu-card" aria-label="Support watchlist">
      <div className="xu-ct">
        <h3>Support watchlist<span className="xu-s">{watch.headerText}</span></h3>
        <div className="xu-ctl xu-rules" ref={ref}>
          <button type="button" className="xu-chip" aria-expanded={open} onClick={() => setOpen(o => !o)}>Rules ▾</button>
          {open && <div className="xu-rp" role="dialog" aria-label="Rules for Support"><b>Rules for Support</b>{(watch.rulesLines || []).map((t, i) => <span key={i}>{t}</span>)}</div>}
        </div>
      </div>
      <div className="xu-wl">
        {watch.rules.map(r => (
          <div key={r.id} role="button" tabIndex={0} className={`xu-w ${r.count > 0 ? (r.red ? 'bad' : 'watch') : 'ok'}`} onClick={() => onRule(r.id)} onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onRule(r.id) } }}>
            <span className="xu-wn"><i />{r.name}{r.info && <span onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}><InfoPopover text={r.info} label={`About ${r.name}`} /></span>}</span>
            <b>{r.valueText}</b><em>{r.line}</em><span className="xu-wgo">Go to section ›</span>
          </div>
        ))}
      </div>
    </section>
  )
}
