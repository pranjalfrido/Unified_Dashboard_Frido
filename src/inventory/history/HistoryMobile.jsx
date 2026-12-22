// Inventory history (phone, light mobile theme): card at the end of Inventory Health, after Ageing stock. Admin only;
// loaded only when it scrolls into view. Built from the phone kit Health already uses: CardKit Card / RowText /
// ShowAllButton, SegmentToggle, the responsive KpiTile, BottomSheet, Sparkline and ChartFrame. Rows are cards.
import { useMemo, useState } from 'react'
import { C } from '../../utils.js'
import { Card, RowText, ShowAllButton } from '../../responsive/CardKit.jsx'
import SegmentToggle from '../../responsive/SegmentToggle.jsx'
import KpiTile from '../../responsive/KpiTile.jsx'
import BottomSheet from '../../responsive/BottomSheet.jsx'
import Sparkline from '../../responsive/Sparkline.jsx'
import { TrendLine, ProductLines } from './Charts.jsx'
import DateField from './DateField.jsx'
import { CardState } from '../../shell/Skeleton.jsx'
import { useHistory, useHistoryFetch, downloadTrend, downloadProduct, downloadDay, productParams, dateParams, defaultProduct } from './api.js'
import {
  num, big, signed, fmtDay, fmtTime, trendCards, movers, productHistory, subSkus, searchAll, resolveDate, compareRows,
  footnotes, scopeLabel, HISTORY_FROM, MAX_DAYS, addDays, dayDiff,
} from './model.js'

const M = C.m
const TOP = 10
const TABS = [{ id: 'trend', label: 'Trend' }, { id: 'product', label: 'Product' }, { id: 'date', label: 'On a date' }]
const RANGES = [{ id: '7', label: '7d' }, { id: '15', label: '15d' }, { id: '30', label: '30d' }, { id: 'custom', label: 'Custom' }]
const search = { width: '100%', boxSizing: 'border-box', minHeight: 44, fontSize: 16, padding: '10px 12px', borderRadius: 12, border: `1px solid ${M.line}`, background: M.soft, color: M.ink, outline: 'none', fontFamily: 'var(--font)' }
const dateInput = { width: '100%', display: 'flex', boxSizing: 'border-box', minHeight: 44, borderRadius: 12, border: `1px solid ${M.line}`, padding: '0 10px', fontSize: 14, fontFamily: 'var(--font)', color: M.ink, background: '#fff', minWidth: 0 }
const label = { display: 'block', fontSize: 12, color: M.muted, marginBottom: 4 }
const rowBtn = { display: 'block', width: '100%', minHeight: 48, padding: '8px 0', border: 'none', borderTop: `1px solid ${M.line}`, background: 'transparent', textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: 'pointer' }
const changeColor = v => (v == null || v === 0 ? M.muted : v > 0 ? M.up : M.down)
const H3 = ({ children, right }) => <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '16px 0 8px' }}><h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{children}</h3>{right}</div>
const Msg = ({ children }) => <div style={{ fontSize: 13, color: M.muted, padding: '16px 0' }}>{children}</div>

function Download({ text, run }) {
  const [state, setState] = useState(null)
  const go = async () => {
    if (state === 'busy') return
    setState('busy')
    try { await run(); setState(null) } catch (e) { console.error('[history] download', e); setState('error') }
  }
  return <ShowAllButton onClick={go}>{state === 'busy' ? 'Preparing…' : state === 'error' ? 'Download failed, tap to retry' : `⭳ ${text}`}</ShowAllButton>
}

function TrendTab({ h, onOpenProduct }) {
  const { model, r, preset, custom } = h
  const [sheet, setSheet] = useState(false)
  const [metric, setMetric] = useState('total')
  const [level, setLevel] = useState('sub')
  const [sort, setSort] = useState('abs')
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const c = trendCards(model, r)
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    const m = movers(model, r, level).filter(x => !s || `${x.name} ${x.sub}`.toLowerCase().includes(s))
    const key = { abs: x => Math.abs(x.change), pct: x => Math.abs(x.pct.v === Infinity ? 1e9 : x.pct.v ?? 0), oos: x => (level === 'sku' ? x.oosDays : x.wentOos) }[sort]
    return m.sort((a, b) => key(b) - key(a))
  }, [model, r, level, sort, q])
  const setDay = (k, v) => h.setCustom(p => {
    const n = { ...p, [k]: v }
    if (n.from > n.to) { if (k === 'from') n.to = n.from; else n.from = n.to }
    if (dayDiff(n.from, n.to) + 1 > MAX_DAYS) { if (k === 'from') n.to = addDays(n.from, MAX_DAYS - 1); else n.from = addDays(n.to, -(MAX_DAYS - 1)) }
    return n
  })
  return (
    <>
      <SegmentToggle full tall label="Range" options={RANGES} value={String(preset)} onChange={v => { h.setPreset(v === 'custom' ? 'custom' : Number(v)); if (v === 'custom') setSheet(true) }} />
      <div style={{ fontSize: 12, color: M.muted, margin: '8px 0 10px' }}>{fmtDay(r.from)} – {fmtDay(r.to)}{c ? ` · ${c.dataDays} days with data${c.gapDays ? ` · ${c.gapDays} without` : ''}` : ''}{h.loading ? ' · updating…' : ''}</div>
      {!c ? <Msg>No data in this range.</Msg> : <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
          <KpiTile deltaHidden label={`Opening · ${fmtDay(c.open.date)}`} value={big(c.open.total)} def="Units at the close of the first day with data in the range (RTD + RAW + RAW blocked)." />
          <KpiTile deltaHidden label={`Closing · ${fmtDay(c.close.date)}`} value={big(c.close.total)} def={c.close.isToday ? `Today, as of ${fmtTime(c.close.cutoff)} (the latest snapshot).` : 'Units at the close of the last day with data.'} />
          <KpiTile label="Change" value={c.changePct.text} valueColor={changeColor(c.change)} deltaText={`${signed(c.change)}`} deltaColor={changeColor(c.change)} def="Closing − opening, % and units." />
          <KpiTile deltaHidden label="Went OOS" value={num(c.wentOos)} def="SKUs that had stock in the range and hit 0 on at least one day with data. With the two numbers below, every SKU that was out of stock is counted once." />
        </div>
        <div style={{ fontSize: 12, color: M.muted, marginTop: 6 }}>{num(c.outAll)} out of stock all period · {num(c.neverStocked)} never stocked since 20 Oct</div>

        <H3 right={<SegmentToggle label="Measure" options={[{ id: 'total', label: 'Total' }, { id: 'rtd', label: 'RTD' }, { id: 'raw', label: 'RAW' }]} value={metric} onChange={setMetric} tall />}>Daily inventory</H3>
        <TrendLine days={r.days} metric={metric} phone />

        <H3 right={<SegmentToggle label="Level" options={[{ id: 'sub', label: 'Sub-cat' }, { id: 'sku', label: 'SKU' }]} value={level} onChange={v => { setLevel(v); setAll(false) }} tall />}>Biggest movers</H3>
        <input type="search" aria-label="Search movers" placeholder={level === 'sku' ? 'Search SKU or sub-category…' : 'Search sub-category…'} value={q} onChange={e => setQ(e.target.value)} style={search} />
        <div style={{ margin: '8px 0 4px' }}><SegmentToggle full tall label="Sort by" options={[{ id: 'abs', label: 'Change' }, { id: 'pct', label: 'Change %' }, { id: 'oos', label: level === 'sku' ? 'OOS days' : 'Went OOS' }]} value={sort} onChange={setSort} /></div>
        {(all ? rows : rows.slice(0, TOP)).map(m => (
          <button key={m.key} type="button" onClick={() => onOpenProduct(level === 'sku' ? { ms: m.ms } : { cat: m.cat, sub: m.name })} style={rowBtn}>
            <span style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 56px auto', columnGap: 10, alignItems: 'center' }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: M.type.listValue, fontWeight: 600, lineHeight: '17px', overflowWrap: 'anywhere' }}>{m.name}</span>
                <span style={{ display: 'block', fontSize: 12, lineHeight: '16px', color: M.muted, marginTop: 1 }}>{num(m.open)} → {num(m.close)}{level === 'sku' ? (m.oosDays ? <span style={{ color: M.down }}> · {m.oosDays} OOS d</span> : '') : (m.wentOos ? <span style={{ color: M.down }}> · {m.wentOos} {m.wentOos === 1 ? "SKU" : "SKUs"} went OOS</span> : '')}</span>
              </span>
              <Sparkline values={m.spark} width={56} height={20} color={M.green} label={`${m.name} trend`} />
              <span style={{ textAlign: 'right' }}>
                <span style={{ display: 'block', fontSize: M.type.listValue, fontWeight: 700, color: changeColor(m.change), whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{m.pct.text}</span>
                <span style={{ display: 'block', fontSize: 12, color: M.muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{m.change > 0 ? '+' : ''}{num(m.change)}</span>
              </span>
            </span>
          </button>
        ))}
        {!rows.length && <Msg>No rows match.</Msg>}
        {rows.length > TOP && <ShowAllButton onClick={() => setAll(v => !v)}>{all ? `Show top ${TOP}` : `Show all ${num(rows.length)} →`}</ShowAllButton>}
      </>}
      <Download text="Excel · full range (3 sheets)" run={() => downloadTrend(model, r, h.params)} />

      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="Custom range" subtitle="Any days from 20 Oct, up to 90 days">
        {custom && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10, paddingBottom: 12 }}>
          {['from', 'to'].map(k => <div key={k}><span style={label}>{k === 'from' ? 'From' : 'To'}</span><DateField label={k === 'from' ? 'From' : 'To'} min={HISTORY_FROM} max={model.today} value={custom[k]} onChange={v => setDay(k, v)} style={dateInput} /></div>)}
        </div>}
      </BottomSheet>
    </>
  )
}

function ProductTab({ h, sel, setSel }) {
  const r = h.r
  const [q, setQ] = useState('')
  const [allDays, setAllDays] = useState(false)
  const [allFacs, setAllFacs] = useState(false)
  const hits = searchAll(h.index, q, 6)
  const res = useHistoryFetch(productParams(h, sel))
  const hist = useMemo(() => productHistory(res.data, r, { allFacilities: allFacs, allList: h.model.facilities, meta: sel?.ms ? h.index.byMs.get(sel.ms) : null }), [res.data, r, allFacs, h.model, h.index, sel])
  const name = sel ? sel.ms || sel.sub : ''
  return (
    <>
      <input type="search" role="combobox" aria-expanded={hits.length > 0} aria-label="Search SKU" placeholder="Search SKU code or sub-category…" value={q} onChange={e => setQ(e.target.value)} style={search} />
      {hits.length > 0 && <div role="listbox" style={{ border: `1px solid ${M.line}`, borderRadius: 12, marginTop: 6, overflow: 'hidden' }}>
        {hits.map(x => <button key={x.type + (x.ms || x.cat + x.sub)} type="button" role="option" aria-selected={x.type === 'sku' ? x.ms === sel?.ms : x.sub === sel?.sub && !sel?.ms} onClick={() => { setSel(x.type === 'sku' ? { ms: x.ms } : { cat: x.cat, sub: x.sub }); setQ('') }} style={{ ...rowBtn, padding: '8px 12px', borderTop: 'none', borderBottom: `1px solid ${M.line}` }}><RowText name={x.type === 'sku' ? x.ms : x.sub} sub={x.type === 'sku' ? `${x.sub} · ${x.cat}` : `Sub-category · ${x.cat} · ${x.n} SKUs`} /></button>)}
      </div>}
      <div style={{ fontSize: 12, color: M.muted, marginTop: 6 }}>{fmtDay(r.from)} – {fmtDay(r.to)} (the Trend range){res.loading ? ' · loading…' : ''}</div>
      {!sel ? <Msg>Search a SKU or sub-category, or tap a row in Biggest movers.</Msg>
        : res.error ? <CardState m error={res.error} retry={res.retry} shape="list" rows={3} />
        : !hist ? <CardState m loading shape="list" rows={4} label={`Loading ${name}`} />
        : hist.empty ? <Msg>No history for {name} in this range{h.filtered ? ' with these filters' : ''}.</Msg> : <>
        <div style={{ margin: '12px 0 6px' }}>
          <div style={{ fontSize: 15.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{hist.title}</div>
          <div style={{ fontSize: 12, color: M.muted }}>{hist.isSub ? `Sub-category · ${hist.cat} · ${hist.skuCount} SKUs summed per facility` : [hist.sub, hist.cat].filter(Boolean).join(' · ')}</div>
          <div style={{ fontSize: 12, color: M.muted }}><span style={{ color: hist.oosDays ? M.down : M.muted, fontWeight: 600 }}>{hist.oosDays} OOS days (all facilities)</span></div>
        </div>
        <ProductLines hist={hist} phone />
        <div style={{ fontSize: 12, color: M.muted, margin: '4px 0 8px' }}>Red = out of stock at that facility that day.</div>
        <SegmentToggle full tall label="Facilities" options={[{ id: 'stock', label: `With stock (${hist.stockedCount})` }, { id: 'all', label: `All (${hist.allCount})` }]} value={allFacs ? 'all' : 'stock'} onChange={v => setAllFacs(v === 'all')} />
        {hist.isSub && (() => { const { rows: sk, noStock } = subSkus(h.model, sel, r, h.index.subCount.get(`${sel.cat}|${sel.sub}`)); return (
          <div style={{ marginTop: 10 }}>
            <H3>SKUs in this sub-category</H3>
            {sk.map(x => (
              <button key={x.ms} type="button" onClick={() => setSel({ ms: x.ms })} style={rowBtn}>
                <span style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 56px auto', columnGap: 10, alignItems: 'center' }}>
                  <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontSize: M.type.listValue, fontWeight: 600, overflowWrap: 'anywhere' }}>{x.ms}</span>
                    <span style={{ display: 'block', fontSize: 12, color: M.muted }}>{num(x.open)} → {num(x.close)}{x.oosDays ? <span style={{ color: M.down }}> · {x.oosDays} OOS d</span> : ''}</span></span>
                  <Sparkline values={x.spark} width={56} height={20} color={M.green} label={`${x.ms} trend`} />
                  <span aria-hidden="true" style={{ fontWeight: 700, color: M.green, fontSize: 18 }}>›</span>
                </span>
              </button>
            ))}
            {noStock > 0 && <div style={{ fontSize: 12, color: M.muted, paddingTop: 6 }}>{noStock} more with no stock in range</div>}
            <H3>Day by day</H3>
          </div>) })()}
        {[...hist.days].reverse().slice(0, allDays ? undefined : 14).map(d => (
          <div key={d.date} style={{ borderTop: `1px solid ${M.line}`, padding: '10px 0', minHeight: 44 }}>
            {!d.cells ? <RowText name={fmtDay(d.date)} sub="No data (sync down)" /> : <>
              <RowText name={`${fmtDay(d.date)}${d.closedEarly ? ` · closed ${fmtTime(d.cutoff)}` : ''}${d.isToday ? ` · as of ${fmtTime(d.cutoff)}` : ''}`} value={d.total === 0 ? '0 · OOS' : num(d.total)} valueColor={d.total === 0 ? M.down : M.ink} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', marginTop: 4, fontSize: 12, color: M.muted }}>
                {hist.facilities.map((f, i) => <span key={f} style={{ whiteSpace: 'nowrap', ...(d.cells[i] === 0 ? { color: M.down, fontWeight: 600 } : {}) }}>{f} {num(d.cells[i])}</span>)}
              </div>
            </>}
          </div>
        ))}
        {hist.days.length > 14 && <ShowAllButton onClick={() => setAllDays(v => !v)}>{allDays ? 'Show last 14 days' : `Show all ${hist.days.length} days →`}</ShowAllButton>}
        <Download text={`Download ${name} history`} run={() => downloadProduct(hist, res.data, r)} />
      </>}
    </>
  )
}

function DateTab({ h, date, setDate, cmp, setCmp }) {
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const a = resolveDate(h.model, date), b = cmp ? resolveDate(h.model, cmp) : null
  const res = useHistoryFetch(dateParams(h, a, b))
  const ready = res.data && res.data.dates[0] === a.shown
  const rows = useMemo(() => {
    if (!ready) return []
    let out = compareRows(res.data, a.shown, b && b.shown !== a.shown ? b.shown : null)
    if (b && b.shown === a.shown) out = out.map(x => ({ ...x, change: 0 }))
    const s = q.trim().toLowerCase()
    return out.filter(x => !s || `${x.ms} ${x.sub} ${x.cat}`.toLowerCase().includes(s)).sort((p, n) => n.total - p.total)
  }, [ready, res.data, a.shown, b?.shown, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const total = rows.reduce((s, x) => s + x.total, 0), oos = rows.filter(x => x.total === 0 && !x.notInMaster).length
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
        <div style={{ minWidth: 0 }}><span style={label}>As of close on</span><DateField label="As of close on" min={HISTORY_FROM} max={h.model.today} value={date} onChange={setDate} style={dateInput} /></div>
        <div style={{ minWidth: 0 }}><span style={label}>Compare with</span><DateField label="Compare with" min={HISTORY_FROM} max={h.model.today} value={cmp} onChange={setCmp} style={dateInput} /></div>
      </div>
      {cmp && <button type="button" onClick={() => setCmp('')} style={{ minHeight: 44, border: 'none', background: 'none', color: M.green, fontWeight: 600, fontSize: 13, padding: 0, fontFamily: 'var(--font)', cursor: 'pointer' }}>✕ No compare</button>}
      {(a.fellBack || b?.fellBack) && (
        <div style={{ fontSize: 12.5, color: M.ink, background: M.soft, borderRadius: 12, padding: '10px 12px', margin: '6px 0' }}>
          {a.fellBack && <div><b>{fmtDay(a.asked)}</b> has no data (sync down). Showing <b>{fmtDay(a.shown)}</b>, the nearest earlier day{a.closedEarly ? ` (closed early, ${a.closedAt})` : ''}.</div>}
          {b?.fellBack && <div><b>{fmtDay(b.asked)}</b> has no data. Comparing with <b>{fmtDay(b.shown)}</b>.</div>}
        </div>
      )}
      {res.error ? <CardState m error={res.error} retry={res.retry} shape="list" rows={4} /> : !ready ? <CardState m loading shape="list" rows={5} label={`Loading ${fmtDay(a.shown)}`} /> : <>
        <div style={{ fontSize: 12, color: M.muted, margin: '8px 0' }}>{num(rows.length)} SKUs · {big(total)} units · <span style={{ color: M.down }}>{num(oos)} out of stock</span>{b ? ` · change to ${fmtDay(b.shown)}` : ''}</div>
        <input type="search" aria-label="Search SKUs" placeholder="Search SKU or sub-category…" value={q} onChange={e => setQ(e.target.value)} style={search} />
        <div style={{ marginTop: 6 }} />
        {(all ? rows : rows.slice(0, 20)).map(s => (
          <div key={s.ms} style={{ borderTop: `1px solid ${M.line}`, padding: '10px 0', minHeight: 44 }}>
            <RowText name={s.ms} sub={s.sub} value={s.total === 0 ? '0' : num(s.total)} valueColor={s.total === 0 ? M.down : M.ink}
              valueSub={s.total === 0 && !s.notInMaster ? 'Out of stock' : b ? <span style={{ color: changeColor(s.change) }}>{s.change > 0 ? '+' : ''}{num(s.change)}</span> : null} />
            {s.total > 0 && <div style={{ fontSize: 12, color: M.muted, marginTop: 2 }}>RTD {num(s.rtd)} · RAW {num(s.raw)} · Blocked {num(s.rb)}</div>}
          </div>
        ))}
        {rows.length > 20 && <ShowAllButton onClick={() => setAll(v => !v)}>{all ? 'Show top 20' : `Show all ${num(rows.length)} →`}</ShowAllButton>}
        <Download text="Download this day" run={() => downloadDay(rows, a.shown, b?.shown)} />
      </>}
      <div style={{ fontSize: 12, color: M.muted, marginTop: 8 }}>Avg sale, DOI and website status aren't stored per day.</div>
    </>
  )
}

export default function HistoryMobile({ filters, search: q, skus }) {
  const h = useHistory({ filters, search: q, skus })
  const [tab, setTab] = useState('trend')
  const [sel, setSel] = useState(null)
  const [date, setDate] = useState(null)
  const [cmp, setCmp] = useState('')
  const sub = `${scopeLabel(filters)} · Health filters apply; stock status doesn't`
  if (!h.model) return <Card title="Inventory history · data from 20 Oct" sub={sub}>{h.error ? <CardState m error={h.error} retry={h.retry} shape="list" rows={3} /> : <CardState m loading shape="list" rows={4} label="Loading history" />}</Card>
  return (
    <Card title="Inventory history · data from 20 Oct" sub={sub}>
      <div style={{ marginBottom: 12 }}><SegmentToggle full tall label="History view" options={TABS} value={tab} onChange={v => { if (v === 'product' && !sel) setSel(defaultProduct(h)); setTab(v) }} /></div>
      {tab === 'trend' && <TrendTab h={h} onOpenProduct={s => { setSel(s); setTab('product') }} />}
      {tab === 'product' && <ProductTab h={h} sel={sel} setSel={setSel} />}
      {tab === 'date' && <DateTab h={h} date={date || h.model.today} setDate={setDate} cmp={cmp} setCmp={setCmp} />}
      <div style={{ fontSize: 12, color: M.muted, lineHeight: 1.55, marginTop: 14, borderTop: `1px solid ${M.line}`, paddingTop: 10 }}>{footnotes(h.model).map(t => <div key={t}>{t}</div>)}</div>
    </Card>
  )
}
