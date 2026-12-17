import { useEffect, useMemo, useRef, useState } from 'react'
import ScrollTabs from '../../sales/desktop/ScrollTabs.jsx'
import InfoStrip from '../../responsive/InfoStrip.jsx'
import { PNL_V2_CSS } from '../../pnl/desktop/PnLFrameV2.jsx'
import { PC_V2_CSS } from '../../pnl/pcV2/pcV2Css.js'
import { PERF_CSS } from '../../logistics/perfV2/perfCss.js'
import { PCT_DEFAULT, periodLabel, SUPPORT_LOAD_NOTE } from '../supportModel.js'
import { makeDedupe } from '../supportInsightRules.js'
import { SUPPORT_V2_CSS } from './supportV2Css.js'
import { Seg } from './SupportBits.jsx'
import { usePopover } from './supportUi.js'
import { SupportHeadV2, StandsCard, WatchCard, GrainSeg } from './SupportHeadV2.jsx'
import { VolumeSection, SpeedSection, CallsSection, DemandSection, PendingSection, SecHead } from './SupportSectionsV2.jsx'
import { supportStands, driversCallouts, frtCallout, slaCallout, hoursCallout, heatCallout, ordersCallout, pendingCallout, dmShort } from './supportInsights.js'

// Customer Support, new desktop layout (admin "Use new layout", >= 1024 px). The page (CustomerSupportPage.jsx) keeps all data loading,
// the model and the exports; this component only lays them out. The page header (title, Intelligence | Support switch, date range,
// Refresh) belongs to the Customer frame; this component renders the sticky section bar below it and the scrolling body.
const SECTIONS = [['cs-top', 'Overview'], ['cs-vol', 'Volume'], ['cs-speed', 'Speed & SLA'], ['cs-calls', 'Calls'], ['cs-demand', 'Demand'], ['cs-pending', 'Pending'], ['cs-kpis', 'Detailed KPIs']]
const PERIODS = [{ id: 'day', label: 'Last 7 days', title: 'Last 7 days (DoD)' }, { id: 'week', label: 'Last 4 weeks', title: 'Last 4 weeks (WoW)' }, { id: 'month', label: 'Last 3 months', title: 'Last 3 months (MoM)' }]

function ExportMenu({ items, busy, onRun, view }) {
  const { open, setOpen, ref } = usePopover()
  const disabled = busy || !items.length
  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <button type="button" className="pv2-btn" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(o => !o)} title={disabled ? 'Exports are ready once the detailed tables have loaded' : 'Export CSV'}>Export ▾</button>
      {open && !disabled && (
        <div className="pv2-menu" role="menu" style={{ minWidth: 300 }}>
          <div style={{ padding: '6px 10px 8px', fontSize: 11, fontWeight: 700, color: '#76807b', textTransform: 'uppercase', letterSpacing: '.06em' }}>Export · Customer support · {view}</div>
          {items.map(it => <button key={it.id} type="button" role="menuitem" onClick={() => { setOpen(false); onRun(it.id) }}>↓ {it.title}</button>)}
        </div>
      )}
    </div>
  )
}

function DetailedCard({ p, Tables }) {
  const { secs, dModel, dData, dGrain, setDGrain, dHidden, dBack, gd, dLoading, dError } = p
  const items = useMemo(() => [
    ...secs.map(s => ({ id: s.id, title: s.title, note: s.note, hasPct: s.rows.some(r => r.pct), sec: s })),
    { id: 'ttr', title: 'TTR · time to resolve', note: 'Parent and child tickets, then each resolver group (top 12), period by period: tickets created, resolved / closed, still pending (as of now) and TTR = average hours from Created to Resolved / Closed. Green = better than the previous period, red = worse.' },
    { id: 'drivers', title: 'Volume drivers · top 15', hasPct: true, note: "ranked on the latest period; each row is Sub category 2 · its disposition (hover for the full path); % = share of that period's interactions" },
  ], [secs])
  const [open, setOpen] = useState(() => new Set(['channel']))
  const [modes, setModes] = useState({})
  const eff = it => modes[it.id] ?? (it.id === 'drivers' ? 'count' : PCT_DEFAULT[it.id] || 'count')
  const pctItems = items.filter(i => i.hasPct)
  const all = new Set(pctItems.map(eff))
  const cardMode = all.size === 1 ? [...all][0] : null
  const setAll = m => setModes(Object.fromEntries(pctItems.map(i => [i.id, m])))
  const toggle = id => setOpen(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  return (
    <section className="xu-card xu-det" aria-label="Detailed KPIs">
      <div className="xu-ct">
        <h3>Detailed KPIs<span className="xu-s">one column per period + vs previous · {dGrain === 'day' ? 'last 7 days' : dGrain === 'week' ? 'weekly, the latest week may be partial' : 'monthly, the latest month may be partial'}</span></h3>
        <div className="xu-ctl">
          <span className="xu-seg" role="group" aria-label="Detailed KPI period">
            {PERIODS.map(x => <button key={x.id} type="button" title={x.title} className={dGrain === x.id ? 'on' : ''} aria-pressed={dGrain === x.id} onClick={() => setDGrain(x.id)}>{x.label}</button>)}
          </span>
          <Seg label="Show tables as" options={[{ id: 'pct', label: '%' }, { id: 'count', label: 'Count' }]} value={cardMode} onChange={setAll} />
        </div>
      </div>
      {dError && <div className="xu-err">Couldn't load the detailed tables: {dError}</div>}
      {!dData && dLoading && <div className="xu-sk" />}
      {dData && (
        <div className={`xu-acc${dLoading ? ' xu-load' : ''}`}>
          {items.map(it => {
            const isOpen = open.has(it.id)
            return (
              <div key={it.id}>
                <button type="button" className="xu-ai" aria-expanded={isOpen} onClick={() => toggle(it.id)}><span>{isOpen ? '▾' : '▸'} {it.title}</span><em>{isOpen ? 'open' : ''}</em></button>
                {isOpen && (
                  <div className="xu-aib">
                    <div className="xu-ctl" style={{ justifyContent: 'space-between', margin: '0 0 4px' }}>
                      {it.note ? <div className="xu-an" style={{ fontSize: 12, fontStyle: 'italic', color: '#5d6762', lineHeight: 1.45, flex: 1 }}>{it.note}</div> : <span />}
                      {it.hasPct && <Seg label={`${it.title} view`} options={[{ id: 'pct', label: '%' }, { id: 'count', label: 'Count' }]} value={eff(it)} onChange={m => setModes(s => ({ ...s, [it.id]: m }))} />}
                    </div>
                    {it.sec && <Tables.Matrix compact rows={it.sec.rows} model={dModel} grain={dGrain} deltaLabel={gd.delta} mode={eff(it)} hidden={dHidden} back={dBack} />}
                    {it.id === 'ttr' && <Tables.TtrTable compact data={dData} model={dModel} grain={dGrain} hidden={dHidden} />}
                    {it.id === 'drivers' && <Tables.Drivers compact data={dData} model={dModel} grain={dGrain} deltaLabel={gd.delta} mode={eff(it)} hidden={dHidden} back={dBack} />}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

export default function SupportDesktopV2(p) {
  const { data, model, latest, prev, back, grain, setGrain, trendModel, dayLoading, watch, orders7, onNavigate, loading, error, Tables, exportItems, runExport, dLoading, onRetry } = p
  const [active, setActive] = useState('cs-top')
  const bodyRef = useRef(null)

  // Section pills follow the scroll: the last section whose top has passed the top of the body.
  useEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const on = () => {
      const top = el.getBoundingClientRect().top + 90
      let cur = SECTIONS[0][0]
      for (const [id] of SECTIONS) { const n = document.getElementById(id); if (n && n.getBoundingClientRect().top <= top) cur = id }
      setActive(cur)
    }
    el.addEventListener('scroll', on, { passive: true })
    return () => el.removeEventListener('scroll', on)
  }, [data])
  const go = id => { const n = document.getElementById(id); if (n) n.scrollIntoView({ behavior: 'smooth', block: 'start' }); setActive(id) }
  const goRule = id => { const t = watch?.rules.find(r => r.id === id)?.target; if (t) go(`cs-${t}`) }

  // All callout lines, computed once per render in card order, one dedupe over the whole tab.
  const lines = useMemo(() => {
    if (!data || !latest) return null
    const dd = makeDedupe()
    const stands = dd(supportStands({ data, model, back, grain, dayLoading }))
    const drivers = dd(driversCallouts(data, orders7))
    const frt = Object.fromEntries(['Chat', 'Email', 'Social media', 'Escalation'].map(ch => [ch, dd(frtCallout(ch, latest))]))
    const sla = dd(slaCallout(latest, prev))
    const hours = dd(hoursCallout(data.callsHourly))
    const heat = dd(heatCallout(data.heat))
    const orders = dd(ordersCallout(model, grain, back))
    const pend = { Parent: dd(pendingCallout(data, 'Parent')), Child: dd(pendingCallout(data, 'Child')) }
    return { stands, drivers, frt, sla, hours, heat, orders, pend }
  }, [data, latest, prev, model, back, grain, dayLoading, orders7])

  const win = data ? `${dmShort(data.start)} → ${dmShort(data.end)}` : ''
  const standsSub = latest && prev ? `${periodLabel(grain, latest.key)} vs ${periodLabel(grain, prev.key)}` : latest ? periodLabel(grain, latest.key) : ''
  const right = (
    <div className="pv2-ctl">
      <GrainSeg grain={grain} setGrain={setGrain} />
      <ExportMenu items={exportItems} busy={dLoading} onRun={runExport} view={grain === 'day' ? 'Daily' : grain === 'week' ? 'Weekly' : 'Monthly'} />
    </div>
  )
  return (
    <div className="xc-root xu-root" style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', position: 'relative' }}>
      <style>{PNL_V2_CSS}{PC_V2_CSS}{PERF_CSS}{SUPPORT_V2_CSS}</style>
      <ScrollTabs activeKey={active} right={right}>
        {SECTIONS.map(([id, l]) => <button key={id} type="button" role="tab" aria-selected={active === id} className={`stab${active === id ? ' active' : ''}`} onClick={() => go(id)}>{l}</button>)}
      </ScrollTabs>
      <div className="xc-body xu-body" ref={bodyRef}>
        {error && <div className="xu-err" role="alert">Couldn't load support data: {error}{onRetry && <button type="button" className="pv2-btn" onClick={onRetry}>Try again</button>}</div>}
        {!data && loading && <div className="xu-sk" aria-busy="true" style={{ height: 320 }} />}
        {data && latest && (
          <div className={loading ? 'xu-load' : ''} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {dayLoading && <InfoStrip icon="◔" text={SUPPORT_LOAD_NOTE} detail="The support table rebuilds at 11:00 IST; until then yesterday's numbers are partial, so their changes are shown in grey." />}
            <div id="cs-top" style={{ scrollMarginTop: 8 }}><SupportHeadV2 model={model} latest={latest} prev={prev} back={back} grain={grain} setGrain={setGrain} trendModel={trendModel} dayLoading={dayLoading} /></div>
            <StandsCard lines={lines.stands} sub={standsSub} />
            <WatchCard watch={watch} onRule={goRule} />
            <VolumeSection data={data} latest={latest} trendModel={trendModel} grain={grain} orders7={orders7} onNavigate={onNavigate} co={lines.drivers} />
            <SpeedSection latest={latest} prev={prev} trendModel={trendModel} grain={grain} frtCo={lines.frt} slaCo={lines.sla} />
            <CallsSection data={data} latest={latest} grain={grain} win={win} co={lines.hours} />
            <DemandSection data={data} trendModel={trendModel} grain={grain} win={win} heatCo={lines.heat} ordersCo={lines.orders} />
            <PendingSection data={data} co={lines.pend} />
            <SecHead id="cs-kpis" title="Detailed KPIs" note="every KPI from the CC sheet" />
            <DetailedCard p={p} Tables={Tables} />
            <div className="xu-status">
              <span><b>Tickets</b> Freshdesk, rebuilt daily 11:00 IST · <b>Calls</b> Ozonetel from 1 Oct 2026 · <b>Orders</b> Shopify D2C</span>
              <span>Periods {win}{grain !== 'day' ? '; the latest period may be partial' : ''}. Data as of {new Date(data.asOf).toLocaleString('en-IN')}. Daily compares with the same weekday last week · volumes change in %, rates in points · not shown yet: CSAT (no survey data in BigQuery) and revenue / order / item plans (no plan source).</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
