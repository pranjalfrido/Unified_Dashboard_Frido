// Inventory history card of the new Health layout (admin only). One card, three views: Trend, Product history, Stock on a date.
// Every number comes from src/inventory/history (model.js + api.js: GET /api/inventory?mode=history, inventory_daily_page); this file
// only lays it out. Phone, tablet and the old layout keep HistoryDesktop / HistoryMobile.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Card, Seg, Spark, ExportMenu, G } from '../shared/ivKit.jsx'
import { ensureSegCss } from '../../../shell/segCss.js'
import { HISTORY_CSS } from './historyCss.js'
import HistChart from './HistChart.jsx'
import DateField from '../../history/DateField.jsx'
import { useHistory, useHistoryFetch, downloadTrend, downloadProduct, productParams, dateParams } from '../../history/api.js'
import {
  movers, trendCards, productHistory, subSkus, resolveDate, footnotes, scopeLabel, HISTORY_FROM, MAX_DAYS, addDays, dayDiff,
} from '../../history/model.js'
import { HISTORY_RULES as R, makeDedupe } from '../../inventoryInsightRules.js'
import {
  splitMovers, summaryLines, productAgg, noRtdDays, stockAddedDates, searchGroups, dateRows, daySheetFull, changeTone,
  big, signed, num, pct, fmtDay, fmtTime,
} from './historyV2Model.js'

const RANGES = [[7, '7 days'], [15, '15 days'], [30, '30 days'], ['custom', 'Custom']]
const VIEWS = [['trend', 'Trend'], ['product', 'Product history'], ['date', 'Stock on a date']]
const DATE_BTN = { height: 34, border: '1px solid #dfe7e2', borderRadius: 10, background: '#fff', padding: '0 10px', font: '600 12.5px/1 inherit', color: '#3f4944', minWidth: 110 }

async function writeXlsx(sheets, name) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const [title, rows] of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), title.slice(0, 31))
  XLSX.writeFile(wb, name)
}

const Msg = ({ children }) => <div className="iv-h-msg">{children}</div>
const cls = v => { const t = changeTone(v); return t ? `iv-h-${t}` : '' }
const pctCls = p => (p == null || p.v == null || p.v === 0 ? '' : p.v > 0 ? 'iv-h-pos' : 'iv-h-neg')
const sparkVals = a => (a || []).filter(v => v != null)

function Tile({ label, value, sub, tone, tip }) {
  return <div className="iv-h-k"><span title={label}>{label}</span><b className={tone || ''}>{value}</b><em title={tip || sub}>{sub}</em></div>
}
function Summary({ lines }) {
  if (!lines.length) return null
  return (
    <div className="iv-h-sum">
      {lines.map(l => (
        <span key={l.id}><i className={l.tone} />{l.text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((s, i) => (s.startsWith('**') ? <b key={i}>{s.slice(2, -2)}</b> : <React.Fragment key={i}>{s}</React.Fragment>))}</span>
      ))}
    </div>
  )
}

// ── Trend ─────────────────────────────────────────────────────────────────────
function MoverRow({ m, level, onOpen }) {
  const rise = m.change > 0
  return (
    <button type="button" className="iv-h-m" title="Open its daily history" onClick={() => onOpen(level === 'sku' ? { ms: m.ms } : { cat: m.cat, sub: m.name })}>
      <span className="iv-h-mn"><b title={m.name}>{m.name}</b><em>{m.sub} · {num(m.open)} → {num(m.close)}</em></span>
      <span className="iv-h-msp"><Spark vals={sparkVals(m.spark)} color={rise ? G.g : G.watch} /></span>
      <span className="iv-h-mv"><b className={rise ? 'iv-h-pos' : 'iv-h-neg'}>{signed(m.change)}</b><em>{m.pct.text}</em></span>
    </button>
  )
}

function AllMovers({ h, level, setLevel, onOpen, onBack, c }) {
  const { model, r } = h
  const rows0 = useMemo(() => movers(model, r, level), [model, r, level])
  const [q, setQ] = useState('')
  const [sort, setSort] = useState({ key: 'abs', dir: 'desc' })
  const [cap, setCap] = useState(25)
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    const list = s ? rows0.filter(x => `${x.name} ${x.sub}`.toLowerCase().includes(s)) : rows0
    const sg = sort.dir === 'asc' ? 1 : -1
    const key = x => (sort.key === 'pct' ? x.pct.v : sort.key === 'abs' ? Math.abs(x.change) : x[sort.key])
    return [...list].sort((a, b) => { const av = key(a), bv = key(b); return typeof av === 'string' ? sg * av.localeCompare(bv) : sg * ((av ?? -Infinity) - (bv ?? -Infinity)) })
  }, [rows0, q, sort])
  const onSort = k => setSort(p => (p.key === k ? { key: k, dir: p.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: k === 'name' ? 'asc' : 'desc' }))
  const th = (k, label, right) => <th className={`s${right ? ' r' : ''}`} onClick={() => onSort(k)} title={`Sort by ${label}`}>{label}{sort.key === k ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>
  return (
    <div>
      <div className="iv-h-rh" style={{ marginBottom: 10 }}>
        <button type="button" className="iv-h-back" onClick={onBack}>‹ Trend</button>
        <b>Biggest movers · all {num(rows0.length)} {level === 'sku' ? 'SKUs' : 'sub-categories'}</b><span className="m">{fmtDay(r.from)} – {fmtDay(r.to)} · click a row for its history</span>
        <Seg label="Level" value={level} onChange={v => { setLevel(v); setCap(25) }} options={[['sub', 'Sub-category'], ['sku', 'SKU']]} />
        <input className="iv-input" placeholder={level === 'sku' ? 'Search SKU / sub-category…' : 'Search sub-category…'} value={q} onChange={e => setQ(e.target.value)} style={{ minWidth: 220 }} aria-label="Search movers" />
      </div>
      <table className="iv-h-t">
        <thead><tr>{th('name', level === 'sku' ? 'SKU' : 'Sub-category')}{th('open', `Opening · ${fmtDay(c.open.date)}`, true)}{th('close', `Closing · ${fmtDay(c.close.date)}`, true)}{th('abs', 'Change', true)}{th('pct', 'Change %', true)}<th className="r">Trend</th>{level === 'sku' ? th('oosDays', 'OOS days', true) : th('wentOos', 'SKUs went OOS', true)}</tr></thead>
        <tbody>
          {rows.slice(0, cap).map(m => {
            const v = level === 'sku' ? m.oosDays : m.wentOos
            return (
              <tr key={m.key} className="clk" onClick={() => onOpen(level === 'sku' ? { ms: m.ms } : { cat: m.cat, sub: m.name })}>
                <td className="n" title={`${m.name} (${m.sub})`}><b>{m.name}</b><span className="sub">{m.sub}</span></td>
                <td className="r">{num(m.open)}</td><td className="r"><b>{num(m.close)}</b></td>
                <td className={`r ${cls(m.change)}`}>{m.change > 0 ? '+' : ''}{num(m.change)}</td><td className={`r ${cls(m.change)}`}><b>{m.pct.text}</b></td>
                <td className="r"><span className="iv-h-msp" style={{ display: 'inline-block' }}><Spark vals={sparkVals(m.spark)} color={m.change >= 0 ? G.g : G.watch} /></span></td>
                <td className={`r ${v ? 'iv-h-neg' : ''}`}>{num(v)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {!rows.length && <Msg>No rows match.</Msg>}
      {rows.length > cap && <div className="iv-h-more2"><button type="button" onClick={() => setCap(x => x + 100)}>Show {Math.min(100, rows.length - cap)} more</button> · <button type="button" onClick={() => setCap(rows.length)}>Show all {num(rows.length)}</button></div>}
    </div>
  )
}

function TrendView({ h, onOpen }) {
  const { model, r } = h
  const [metric, setMetric] = useState('total')
  const [level, setLevel] = useState('sub')
  const [all, setAll] = useState(false)
  const c = useMemo(() => trendCards(model, r), [model, r])
  const subM = useMemo(() => movers(model, r, 'sub'), [model, r])
  const rows = useMemo(() => movers(model, r, level), [model, r, level])
  const { up, down } = useMemo(() => splitMovers(rows), [rows])
  const lines = useMemo(() => (c ? makeDedupe()(summaryLines(c, subM, dayDiff(c.open.date, c.close.date) + 1)) : []), [c, subM])
  if (!c) return <Msg>No data in this range.</Msg>
  if (all) return <AllMovers h={h} level={level} setLevel={setLevel} onOpen={onOpen} onBack={() => setAll(false)} c={c} />
  const days = dayDiff(c.open.date, c.close.date) + 1
  return (
    <div className="iv-h-grid">
      <div className="iv-h-l">
        <div className="iv-h-ks">
          <Tile label={`Opening · ${fmtDay(c.open.date)}`} value={big(c.open.total)} sub={c.open.date !== r.from ? `nearest day with data to ${fmtDay(r.from)}` : 'RTD + RAW + blocked'} />
          <Tile label={`Closing · ${fmtDay(c.close.date)}`} value={big(c.close.total)} sub={c.close.isToday ? `today, as of ${fmtTime(c.close.cutoff)}` : 'at day close'} />
          <Tile label="Change" value={c.changePct.text} tone={cls(c.change)} sub={`${signed(c.change)} units in ${days} days`} />
          <Tile label="Went out of stock" value={`${num(c.wentOos)} SKUs`} tone={c.wentOos ? 'iv-h-neg' : ''} sub="during the range" />
        </div>
        <Summary lines={lines} />
        <div className="iv-h-ch"><b>Daily stock</b><span className="m">units at day end</span><Seg label="Measure" value={metric} onChange={setMetric} options={[['total', 'Total'], ['rtd', 'RTD'], ['raw', 'RAW']]} /></div>
        <div className="iv-h-svgw"><HistChart days={r.days} metric={metric} mode="line" label={`Daily stock, ${metric}`} /></div>
      </div>
      <div className="iv-h-r">
        <div className="iv-h-rh"><b>Biggest movers</b><span className="m">opening → closing</span><Seg label="Level" value={level} onChange={setLevel} options={[['sub', 'Sub-category'], ['sku', 'SKU']]} /></div>
        {up.length > 0 && <div className="iv-h-g">Rising</div>}
        {up.map(m => <MoverRow key={m.key} m={m} level={level} onOpen={onOpen} />)}
        {down.length > 0 && <div className="iv-h-g">Falling</div>}
        {down.map(m => <MoverRow key={m.key} m={m} level={level} onOpen={onOpen} />)}
        {!up.length && !down.length && <Msg>No movement in this range.</Msg>}
        <button type="button" className="iv-h-all" onClick={() => setAll(true)}>Show all {num(rows.length)} {level === 'sku' ? 'SKUs' : 'sub-categories'} ›</button>
      </div>
    </div>
  )
}

// ── Find box + picker ─────────────────────────────────────────────────────────
function Finder({ h, sel, onPick, focusKey }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [cur, setCur] = useState(0)
  const ref = useRef(null)
  const groups = useMemo(() => searchGroups(h.index, h.model, q), [h.index, h.model, q])
  const flat = groups.flatMap(g => g.items)
  // editing: the search input is shown (instead of the chip of the chosen item). Reset when the chosen item or the Find click changes.
  const [edit, setEdit] = useState({ sel: null, focusKey: 0, on: false })
  const editing = !sel || (edit.sel === sel && edit.focusKey === focusKey ? edit.on : edit.focusKey !== focusKey)
  const setEditing = on => setEdit({ sel, focusKey, on })
  useEffect(() => { if (focusKey) { const t = setTimeout(() => { ref.current?.focus(); setOpen(true) }, 0); return () => clearTimeout(t) } }, [focusKey])
  const pick = x => { onPick(x.type === 'sku' ? { ms: x.ms } : { cat: x.cat, sub: x.sub }); setQ(''); setOpen(false) }
  const key = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCur(i => Math.min(flat.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCur(i => Math.max(0, i - 1)) }
    else if (e.key === 'Enter' && flat[cur]) { e.preventDefault(); pick(flat[cur]) }
    else if (e.key === 'Escape') { setOpen(false); if (sel) setEditing(false) }
  }
  const showChip = sel && !editing
  return (
    <span className="iv-h-pw">
      <span className="iv-h-ps" onClick={() => { if (!showChip) return; setEditing(true); setOpen(true); setTimeout(() => ref.current?.focus(), 0) }}>
        <span aria-hidden="true">⌕</span>
        {showChip
          ? <><b>{sel.ms || sel.sub}</b><em>{sel.ms ? (h.index.byMs.get(sel.ms)?.sub || '') : `sub-category · ${sel.cat}`}</em><button type="button" className="iv-h-x" aria-label="Clear" onClick={e => { e.stopPropagation(); onPick(null); setEditing(true); setOpen(true); setTimeout(() => ref.current?.focus(), 0) }}>✕</button></>
          : <><input ref={ref} value={q} placeholder="Search a sub-category or SKU…" aria-label="Search a sub-category or SKU" role="combobox" aria-expanded={open && flat.length > 0}
              onChange={e => { setQ(e.target.value); setOpen(true); setCur(0) }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => { setOpen(false); if (sel) setEditing(false) }, 150)} onKeyDown={key} />
            {q && <button type="button" className="iv-h-x" aria-label="Clear search" onMouseDown={e => e.preventDefault()} onClick={() => { setQ(''); ref.current?.focus() }}>✕</button>}</>}
      </span>
      {open && editing && q.trim().length >= R.searchMin && (
        <div className="iv-h-dd" role="listbox">
          <div className="iv-h-dq">⌕ <b>{q}</b><span className="m">type 2+ letters · sub-category or SKU code</span></div>
          {groups.map(g => (
            <React.Fragment key={g.title}>
              <div className="iv-h-dg">{g.title}</div>
              {g.items.map(x => {
                const idx = flat.indexOf(x)
                return (
                  <button key={x.type + (x.ms || x.cat + x.sub)} type="button" role="option" aria-selected={idx === cur} className={`it${idx === cur ? ' on' : ''}`} onMouseDown={e => { e.preventDefault(); pick(x) }}>
                    <b>{x.type === 'sub' ? x.sub : x.ms}</b>
                    <em>{x.type === 'sub' ? `${x.cat} · ${x.n} SKUs${x.units != null ? ` · ${num(x.units)} units` : ''}` : `${x.sub} · ${x.cat}${x.units != null ? ` · ${num(x.units)} units` : ''}`}</em>
                  </button>
                )
              })}
            </React.Fragment>
          ))}
          {!flat.length && <div className="iv-h-df" style={{ borderTop: 0 }}>Nothing matches “{q}”.</div>}
          <div className="iv-h-df">↑↓ to move · Enter to open · shows any item in Health's item master</div>
        </div>
      )}
    </span>
  )
}

// ── Product history ───────────────────────────────────────────────────────────
function WarehouseSwitch({ names, value, onChange }) {
  ensureSegCss()
  const [more, setMore] = useState(false)
  const head = names.slice(0, R.topWarehouses), rest = names.slice(R.topWarehouses)
  const restOn = value != null && !head.includes(names[value])
  return (
    <span className="iv-h-seggrp" style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6, alignItems: 'center', position: 'relative' }}>
      <span className="nseg iv-seg" role="group" aria-label="Warehouse">
        <button type="button" aria-pressed={value == null} onClick={() => onChange(null)}>All warehouses</button>
        {head.map((n, i) => <button key={n} type="button" aria-pressed={value === i} onClick={() => onChange(i)}>{n}</button>)}
        {restOn && <button type="button" aria-pressed="true">{names[value]}</button>}
        {rest.length > 0 && <button type="button" onClick={() => setMore(v => !v)} aria-expanded={more}>More ▾</button>}
      </span>
      {more && <span className="iv-h-more"><span className="iv-h-morem">{rest.map(n => <button key={n} type="button" onClick={() => { onChange(names.indexOf(n)); setMore(false) }}>{n}</button>)}</span></span>}
    </span>
  )
}

function ProductView({ h, sel, setSel, level, setLevel, focusKey, setExtra }) {
  const { r, model } = h
  const selKey = sel ? (sel.ms || `${sel.cat}|${sel.sub}`) : ''
  const [whS, setWhS] = useState({ k: '', v: null })
  const [allS, setAllS] = useState({ k: '', v: false })
  const wh = whS.k === selKey ? whS.v : null
  const allSkus = allS.k === selKey ? allS.v : false
  const setWh = v => setWhS({ k: selKey, v })
  const setAllSkus = f => setAllS({ k: selKey, v: typeof f === 'function' ? f(allSkus) : f })
  const res = useHistoryFetch(productParams(h, sel))
  const hist = useMemo(() => (sel ? productHistory(res.data, r, { allFacilities: false, allList: model.facilities, meta: sel.ms ? h.index.byMs.get(sel.ms) : null }) : null), [res.data, r, model, h.index, sel])
  const agg = useMemo(() => productAgg(hist, wh), [hist, wh])
  const whAgg = useMemo(() => (hist ? hist.facilities.map((f, i) => ({ f, a: productAgg(hist, i) })) : []), [hist])
  const nr = useMemo(() => (hist ? noRtdDays(hist) : null), [hist])
  const added = useMemo(() => (hist ? stockAddedDates(productAgg(hist).days) : []), [hist])
  const skus = useMemo(() => (sel && !sel.ms ? subSkus(model, sel, r, h.index.subCount.get(`${sel.cat}|${sel.sub}`)) : null), [model, sel, r, h.index])
  useEffect(() => {
    if (hist && !hist.empty) setExtra({ label: `Excel: ${hist.title} history`, run: () => downloadProduct(hist, res.data, r) })
    return () => setExtra(null)
  }, [hist, res.data, r, setExtra])
  const onLevel = v => {
    setLevel(v)
    if (!sel) return
    if (v === 'sku' && !sel.ms) {
      const top = (skus?.rows || [])[0]
      if (top) setSel({ ms: top.ms })
    } else if (v === 'sub' && sel.ms) {
      const meta = h.index.byMs.get(sel.ms)
      if (meta) setSel({ cat: meta.cat, sub: meta.sub })
    }
  }
  const picker = (
    <div className="iv-h-pick">
      <Finder h={h} sel={sel} onPick={setSel} focusKey={focusKey} />
      <Seg label="Item level" value={sel ? (sel.ms ? 'sku' : 'sub') : level} onChange={onLevel} options={[['sub', 'Sub-category'], ['sku', 'SKU']]} />
      <span className="iv-note">Pick from the list, search, or click any mover in Trend</span>
    </div>
  )
  if (!sel) return <>{picker}<Msg>Find a sub-category or SKU above, or click a row in Biggest movers.</Msg></>
  if (res.error) return <>{picker}<Msg>History unavailable for {sel.ms || sel.sub}. Try again in a minute.</Msg></>
  if (!hist) return <>{picker}<Msg>Loading {sel.ms || sel.sub}…</Msg></>
  if (hist.empty || !agg.open) return <>{picker}<Msg>No history for {hist.title} in {fmtDay(r.from)} – {fmtDay(r.to)}{h.filtered ? ' with these filters' : ''}.</Msg></>
  const o = agg.open, cl = agg.close
  const nrWarehouses = nr.perFac.filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3)
  const split = x => `RTD ${big(x.rtd)} · RAW ${big(x.raw)}`
  const splitTip = x => `RTD ${num(x.rtd)} · RAW ${num(x.raw)}${x.rb ? ` · RAW blocked ${num(x.rb)}` : ''}`
  const oosDays = agg.days.filter(d => d.hasData && d.total === 0).length
  return (
    <>
      {picker}
      <div className="iv-h-grid">
        <div className="iv-h-l">
          <div className="iv-h-ks">
            <Tile label={`Opening · ${fmtDay(o.date)}`} value={num(o.total)} sub={split(o)} tip={splitTip(o)} />
            <Tile label={`Closing · ${fmtDay(cl.date)}`} value={num(cl.total)} sub={split(cl)} tip={splitTip(cl)} />
            <Tile label="Change" value={agg.pct.text} tone={pctCls(agg.pct)} sub={`${signed(agg.change)}${added.length ? ` · added ${added.map(x => fmtDay(x.date)).join(', ')}` : ''}`} tip={added.length ? `Stock rose clearly on ${added.map(x => `${fmtDay(x.date)} (+${num(x.up)})`).join(', ')}. History holds stock, not receipts, so these are the days it rose.` : ''} />
            <Tile label="Days with no ready stock" value={num(nr.company)} tone={nr.company ? 'iv-h-neg' : ''} sub={`company-wide${nrWarehouses.length ? ` · ${nrWarehouses.map(x => `${x.f} ${x.n}`).join(', ')}` : ''}`} />
          </div>
          <div className="iv-h-ch" style={{ marginTop: 10 }}><b>Daily stock</b><span className="m">units · RTD and RAW stacked</span><WarehouseSwitch names={hist.facilities} value={wh} onChange={setWh} /></div>
          <div className="iv-h-svgw"><HistChart days={agg.days} mode="stack" label={`Daily stock of ${hist.title}`} /></div>
          <div className="iv-h-leg"><span><i style={{ background: G.g }} />RTD</span><span><i style={{ background: G.g4 }} />RAW</span><span><i style={{ background: G.g5 }} />RAW blocked</span></div>
        </div>
        <div className="iv-h-r">
          <div className="iv-h-rh"><b>By warehouse</b><span className="m">{fmtDay(r.from)} → {fmtDay(r.to)}</span></div>
          <div className="iv-h-w iv-h-wh"><span>Warehouse</span><span className="r">Opening</span><span className="r">Closing</span><span className="r">Change</span><span className="r">Days no RTD</span></div>
          {whAgg.map(({ f, a }, i) => (
            <button key={f} type="button" className="iv-h-w" title={`Show ${f} only`} onClick={() => setWh(i)}>
              <span><b>{f}</b></span><span className="r">{num(a.open?.total)}</span><span className="r"><b>{num(a.close?.total)}</b></span>
              <span className={`r ${pctCls(a.pct)}`}>{a.pct?.text}</span><span className={`r ${nr.perFac[i].n ? 'iv-h-red' : 'iv-mu'}`}>{nr.perFac[i].n || '—'}</span>
            </button>
          ))}
          {skus && skus.rows.length > 0 && (
            <>
              <div className="iv-h-g" style={{ marginTop: 12 }}>SKUs in this sub-category</div>
              <div className="iv-h-w iv-h-wh"><span>SKU</span><span className="r">Opening</span><span className="r">Closing</span><span className="r">Change</span><span className="r">OOS days</span></div>
              {(allSkus ? skus.rows : skus.rows.slice(0, 3)).map(x => {
                const p = pct(x.open, x.close)
                return (
                  <button key={x.ms} type="button" className="iv-h-w" title="Open this SKU's history" onClick={() => setSel({ ms: x.ms })}>
                    <span>{x.ms}</span><span className="r">{num(x.open)}</span><span className="r"><b>{num(x.close)}</b></span><span className={`r ${pctCls(p)}`}>{p.text}</span><span className={`r ${x.oosDays ? 'iv-h-red' : 'iv-mu'}`}>{x.oosDays || '—'}</span>
                  </button>
                )
              })}
              {skus.rows.length > 3 && <button type="button" className="iv-h-all" onClick={() => setAllSkus(v => !v)}>{allSkus ? 'Show fewer' : `All ${skus.rows.length} SKUs ›`}</button>}
            </>
          )}
          {!skus && <div className="iv-h-bot iv-note" style={{ marginTop: 'auto' }}>{oosDays} out-of-stock {oosDays === 1 ? 'day' : 'days'}{wh == null ? ' (all warehouses)' : ` (${hist.facilities[wh]})`}.</div>}
        </div>
      </div>
    </>
  )
}

// ── Stock on a date ───────────────────────────────────────────────────────────
function DateView({ h, date, setDate, setExtra }) {
  const { model } = h
  const [level, setLevel] = useState('sub')
  const [allS, setAllS] = useState({ k: '', v: false })
  const a = resolveDate(model, date || h.r.from)
  const b = resolveDate(model, model.today)
  const res = useHistoryFetch(dateParams(h, a, b))
  const ready = !!res.data && res.data.dates[0] === a.shown
  const rows = useMemo(() => (ready ? dateRows(res.data, a.shown, b.shown, level) : []), [ready, res.data, a.shown, b.shown, level])
  const tot = useMemo(() => rows.reduce((s, x) => ({ on: s.on + x.on, today: s.today + x.today }), { on: 0, today: 0 }), [rows])
  const skuCount = ready ? res.data.skus.length : 0
  const allKey = `${level}|${a.shown}`
  const all = allS.k === allKey ? allS.v : false
  const setAll = f => setAllS({ k: allKey, v: typeof f === 'function' ? f(all) : f })
  useEffect(() => {
    if (ready) setExtra({ label: `Excel: stock on ${fmtDay(a.shown)} (by SKU × warehouse)`, run: () => writeXlsx([[a.shown, daySheetFull(res.data, a.shown, b.shown)]], `inventory_on_${a.shown}.xlsx`) })
    return () => setExtra(null)
  }, [ready, res.data, a.shown, b.shown, setExtra])
  const first = level === 'wh' ? 'Warehouse' : level === 'sku' ? 'SKU' : 'Sub-category'
  const unit = level === 'wh' ? 'warehouses' : level === 'sku' ? 'SKUs' : 'sub-categories'
  const shown = all ? rows : rows.slice(0, R.dateTop)
  const totP = pct(tot.on, tot.today)
  const sameDay = a.shown === b.shown
  return (
    <>
      <div className="iv-h-pick">
        <span className="iv-h-dates"><span className="iv-note">Stock at close on</span><DateField label="As of close on" min={HISTORY_FROM} max={model.today} value={a.asked} onChange={setDate} style={DATE_BTN} /></span>
        <Seg label="Group by" value={level} onChange={setLevel} options={[['sub', 'Sub-category'], ['sku', 'SKU'], ['wh', 'Warehouse']]} />
        <span className="iv-note">Any day since 20 Oct · "Today" is {fmtDay(b.shown)}{res.loading ? ' · loading…' : ''}</span>
      </div>
      {a.fellBack && <div className="iv-note" style={{ marginBottom: 8 }}><b>{fmtDay(a.asked)}</b> has no data (sync down). Showing <b>{fmtDay(a.shown)}</b>, the nearest earlier day{a.closedEarly ? ` (closed early, ${a.closedAt})` : ''}.</div>}
      {res.error ? <Msg>History unavailable for this date. Try again in a minute.</Msg> : !ready ? <Msg>Loading {fmtDay(a.shown)}…</Msg> : (
        <>
          <table className="iv-h-t">
            <colgroup><col style={{ width: '46%' }} /><col style={{ width: '14%' }} /><col style={{ width: '14%' }} /><col style={{ width: '14%' }} /><col style={{ width: '12%' }} /></colgroup>
            <thead><tr><th>{first}</th><th className="r">On {fmtDay(a.shown)}</th><th className="r">Today</th><th className="r">Change</th><th className="r">%</th></tr></thead>
            <tbody>
              {shown.map(x => (
                <tr key={x.key}>
                  <td className="n" title={x.name}><b>{x.name}</b>{x.note && <span className="sub">{x.note}</span>}</td>
                  <td className="r">{num(x.on)}</td><td className="r">{num(x.today)}</td>
                  <td className={`r ${cls(x.change)}`}><b>{sameDay ? '0' : signed(x.change)}</b></td>
                  <td className={`r ${pctCls(x.pct)}`}>{sameDay ? '0%' : x.pct.text}</td>
                </tr>
              ))}
              <tr className="ttl">
                <td><b>All {num(rows.length)} {unit}</b>{level !== 'sku' && <span className="sub">{num(skuCount)} SKUs</span>}</td>
                <td className="r"><b>{num(tot.on)}</b></td><td className="r"><b>{num(tot.today)}</b></td>
                <td className={`r ${cls(tot.today - tot.on)}`}><b>{sameDay ? '0' : signed(tot.today - tot.on)}</b></td><td className={`r ${pctCls(totP)}`}>{sameDay ? '0%' : totP.text}</td>
              </tr>
            </tbody>
          </table>
          <div className="iv-h-more2">Top {Math.min(R.dateTop, rows.length)} by stock on that date · {rows.length > R.dateTop && <><button type="button" onClick={() => setAll(v => !v)}>{all ? `Show top ${R.dateTop}` : `Show all ${num(rows.length)}`}</button> · </>}Export gives the full day, by SKU × warehouse</div>
        </>
      )}
    </>
  )
}

// ── Card ──────────────────────────────────────────────────────────────────────
export default function HistoryCardV2({ filters, search, skus }) {
  const h = useHistory({ filters, search, skus })
  const [view, setView] = useState('trend')
  const [sel, setSel] = useState(null)
  const [level, setLevel] = useState('sub')
  const [date, setDate] = useState(null)
  const [focusKey, setFocusKey] = useState(0)
  const [extra, setExtra] = useState(null)
  const { model, r, preset, custom } = h
  const cards = useMemo(() => (model && r ? trendCards(model, r) : null), [model, r])
  const info = useMemo(() => {
    const base = `Closing stock of every SKU at each warehouse, saved once a day since 20 Oct. Health filters apply (${scopeLabel(filters)}; category, location, facility); the stock-status filter does not.`
    return model ? [base, ...footnotes(model, r)].join(' ') : base
  }, [model, r, filters])
  const openProduct = s => { setSel(s); setLevel(s?.ms ? 'sku' : 'sub'); setView('product') }
  const setFrom = v => h.setCustom(p => ({ from: v, to: dayDiff(v, p.to) + 1 > MAX_DAYS ? addDays(v, MAX_DAYS - 1) : p.to }))
  const setTo = v => h.setCustom(p => ({ to: v, from: dayDiff(p.from, v) + 1 > MAX_DAYS ? addDays(v, -(MAX_DAYS - 1)) : p.from }))
  const items = [{ label: 'Excel: full range, 3 sheets (daily, by SKU, by location)', onClick: () => model && downloadTrend(model, r, h.params) }]
  if (extra && view !== 'trend') items.push({ label: extra.label, onClick: () => extra.run() })
  const shell = body => (
    <>
      <style>{HISTORY_CSS}</style>
      <Card className="iv-h-card" title="Inventory history" info={info} sub="daily stock since 20 Oct · admin only" ctl={model ? <ExportMenu title="Export" items={items} /> : null}>
        {body}
      </Card>
    </>
  )
  if (!model || !r) return shell(h.error ? <Msg>History unavailable. Inventory Health above is not affected; try again in a few minutes.</Msg> : <Msg>Loading history…</Msg>)
  return shell(
    <>
      <div className="iv-h-tools">
        <Seg label="Range" value={preset} onChange={h.setPreset} options={RANGES} />
        {preset === 'custom' && custom && (
          <span className="iv-h-dates">
            <DateField label="From" min={HISTORY_FROM} max={custom.to} value={custom.from} onChange={setFrom} style={{ ...DATE_BTN, minWidth: 104 }} />
            <span className="iv-note">→</span>
            <DateField label="To" min={custom.from} max={model.today} value={custom.to} onChange={setTo} style={{ ...DATE_BTN, minWidth: 104 }} />
          </span>
        )}
        <span className="iv-h-rg">{fmtDay(r.from)} – {fmtDay(r.to)}{cards ? ` · ${cards.dataDays} days with data${cards.gapDays ? ` · ${cards.gapDays} without` : ''}` : ''}{h.loading ? ' · updating…' : ''}</span>
        <span className="iv-h-sp" />
        <button type="button" className="iv-h-find" onClick={() => { setView('product'); setFocusKey(k => k + 1) }}>⌕ Find a product or SKU…</button>
        <Seg label="History view" value={view} onChange={setView} options={VIEWS} />
      </div>
      {view === 'trend' && <TrendView h={h} onOpen={openProduct} />}
      {view === 'product' && <ProductView h={h} sel={sel} setSel={s => { setSel(s); if (s) setLevel(s.ms ? 'sku' : 'sub') }} level={level} setLevel={setLevel} focusKey={focusKey} setExtra={setExtra} />}
      {view === 'date' && <DateView h={h} date={date} setDate={setDate} setExtra={setExtra} />}
    </>
  )
}
