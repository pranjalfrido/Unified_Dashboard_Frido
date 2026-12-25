// Courier allocation — desktop page for the new layout (≥ 1024 px, "Use new layout" on).
// Built from docs/responsive/mockups/courier_alloc_desktop_mockup.html (v2) and ALLOC_INTERACTIONS.md.
// Reads only public/alloc/*.json (written by scripts/alloc/run_alloc.py); no API calls.
// Phone / tablet and the old layout keep CourierAllocationPage.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { serviceLabelOf } from '../logistics/courierMap.js'
import { CA_CSS } from './caCss.js'
import { CardState, SkeletonStack } from '../shell/Skeleton.jsx'
import { Seg as SharedSeg } from '../shell/Seg.jsx'
import { FilterPills } from '../shell/FilterPills.jsx'
import FilterDrawer from '../shell/FilterDrawer.jsx'
import { ChipSlotCtx } from '../shell/filterKit.js'
import ViewAllModal from '../shell/ViewAllModal.jsx'
import {
  loadAlloc, loadPinShard, int, pct, pct0, days, short, rs, rsSigned, signedInt, rupee1, dayMonYear, dowDayMon, dataTimeText, monYear, monShort, windowChipText,
  nameOf, accountLabel, shortName, courierOf, zoneText, BANDS, bandOfRule, downloadCSV, download, copyText, daysBetween,
} from './allocData.js'
import {
  ALLOC_RULES, ruleStatus, sureClass, changeText, reverseChangeText, betterParts, watchText, ourTake, ruleCondition, ruleCopyText, clickpostRows,
  rtoRed, pickupRed, replaceRed, rateCause, contractTerms, overviewLines, overviewAlerts, pincodeLines, standardsLines, accountLines, CAUSE, SEV,
} from './allocInsightRules.js'
import { usePublishActions } from '../actions/useActions.js'
import { takeActionFilters, subscribeActionNav } from '../actions/actionNav.js'
import { buildAllocActions, allocFocus } from './allocActionRules.js'

const TABS = [['overview', 'Overview'], ['rules', 'Rule proposals'], ['pincodes', 'Pincodes'], ['standards', 'Standards & cost']]
const MIX_COL = ['#1f5a3d', '#2f7a55', '#5e9a78', '#8fb8a0', '#8fb8a0', '#c4dccd', '#c4dccd']
// Which filters change something on each tab (checked by hand, forward view); the others are greyed in the panel.
const FILTER_USED = { overview: ['wh', 'zone', 'acct', 'sure'], pincodes: ['wh', 'pay'], standards: ['pay', 'zone', 'acct'] }
const VIEW_KEY = 'ca.view'
function readView() { try { return JSON.parse(sessionStorage.getItem(VIEW_KEY) || '{}') } catch { return {} } }
const NO_FILTERS = { wh: '', pay: '', zone: '', band: '', acct: '', sure: '' }

// ── small pieces ─────────────────────────────────────────────────────────────
// A failed file shows its error inside the card that needs it, with its own "Try again" (errs: { fileKey: message }).
const ErrCtx = createContext({ errs: {}, retry: () => {} })
function Wait({ keys, what, plain = false }) {
  const { errs, retry } = useContext(ErrCtx)
  const bad = keys.find(k => errs[k])
  // Shared loading kit: a table-shaped skeleton while the file loads, "Couldn't load this card" + Try again on failure (children = the old "Loading ..." text, now only the label).
  return <CardState loading={!bad} error={bad ? errs[bad] : null} retry={() => retry(keys)} shape="table" height={plain ? 180 : 262} label={`Loading ${what}`} keepHeight={false} />
}
function Rich({ text }) {
  return String(text).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((s, i) => (s.startsWith('**') ? <b key={i}>{s.slice(2, -2)}</b> : <span key={i}>{s}</span>))
}
// ClickPost account cell: display name, raw code in the tooltip; long names are cut with an ellipsis
const AccCode = ({ meta, code }) => <span className="ca-acc" title={code} style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'bottom' }}>{accountLabel(meta, code)}</span>
const Tip = ({ t }) => (t ? <span className="tp" tabIndex={0} role="note" aria-label={t} data-tip={t}>i</span> : null)
// "—" in Account health: says why (no parcels of that payment type, or too few to judge)
const Dash = ({ a, pay }) => {
  const n = a[`${pay}_resolved`] || 0, w = pay === 'COD' ? 'COD' : 'prepaid'
  const t = n ? `Only ${int(n)} ${w} parcels on this account: too few to judge (needs 300)` : `No ${w} parcels on this account`
  return <span className="ca-dash" tabIndex={0} role="note" aria-label={t} data-tip={t}>—</span>
}
function Seg({ value, options, onChange, label, em }) {
  return <span className="xg-sg">{em && <em>{em}</em>}<SharedSeg value={value} options={options} onChange={onChange} label={label} /></span>
}
const ICONS = {
  cal: <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>,
  filter: <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 5h16l-6 8v6l-4-2v-4z" /></svg>,
  down: <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" /></svg>,
}
function Pop({ id, open, setOpen, icon, label, children, cls = 'exm', title }) {
  return (
    <span className={`ch sm pbtn${open === id ? ' open' : ''}`} data-pop={id}>
      <span role="button" tabIndex={0} aria-haspopup="true" aria-expanded={open === id} style={{ display: 'contents' }}
        onClick={() => setOpen(open === id ? null : id)} onKeyDown={e => { if (e.key === 'Enter') setOpen(open === id ? null : id) }}>{ICONS[icon]}{label}</span>
      <div className={`pop ${cls}`} onClick={e => e.stopPropagation()}>{title && <b>{title}</b>}{children}</div>
    </span>
  )
}
function Card({ title, tip, sub, ctl, children, more, moreRight, className = '' }) {
  return (
    <div className={`card ${className}`}>
      <div className="ct"><h3>{title}<Tip t={tip} />{sub && <span className="s">{sub}</span>}</h3>{ctl && <div className="ctl">{ctl}</div>}</div>
      {children}
      {(more || moreRight) && <div className="xu-more" style={moreRight ? { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 } : undefined}>{more ? <span>{more}</span> : <span />}{moreRight}</div>}
    </div>
  )
}
function Stands({ lines, sub, onLink }) {
  if (!lines?.length) return null
  return (
    <Card title="What stands out" sub={sub}>
      <div className="xg-ins"><span className="xg-ih">Highlights</span>
        <ul>{lines.map(l => <li key={l.id} className={l.tone}><i /><span><Rich text={l.text} />{l.link && onLink && <> <a className="iv-ol" role="button" tabIndex={0} onClick={() => onLink(l.link)}>Open rule proposals</a></>}</span></li>)}</ul>
      </div>
    </Card>
  )
}
function Table({ cols, children, cls = '' }) {
  return (
    <div className="tscr ptbl">
      <table className={`ust xg-t ${cls}`}>
        <colgroup>{cols.map((c, i) => <col key={i} style={{ width: c.w }} />)}</colgroup>
        <thead><tr>{cols.map((c, i) => <th key={i} className={c.r ? 'r' : ''} title={c.title}>{c.h}<Tip t={c.tip} /></th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}
const Bars = ({ s }) => (s ? <span className="ca-bd"><i className="g" style={{ width: `${Math.round(s.good * 100)}%` }} /><i className="a" style={{ width: `${Math.round(s.acceptable * 100)}%` }} /><i className="r" style={{ width: `${Math.round(s.replace * 100)}%` }} /></span> : <span className="m">—</span>)
const Legend = () => <><i className="ca-lg g" />good <i className="ca-lg a" />acceptable <i className="ca-lg r" />replace</>
function Spark({ vals }) {
  if (!vals || vals.length < 2) return null
  const W = 300, H = 34, mn = Math.min(...vals), mx = Math.max(...vals), rg = mx - mn || 1
  const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * W},${H - 3 - ((v - mn) / rg) * (H - 8)}`).join(' ')
  return <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="120" height="22" aria-hidden="true"><polyline points={pts} fill="none" stroke="#2f7a55" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
}
function MonthLine({ months }) {
  const [hv, setHv] = useState(null)
  const ms = months || []
  if (ms.length < 2) return <div />
  const W = 600, H = 100, vals = ms.map(m => m.n), mn = Math.min(...vals), mx = Math.max(...vals), lo = Math.max(0, mn - (mx - mn) * 0.6), rg = mx - lo || 1
  const X = i => (i / (ms.length - 1)) * W, Y = v => 6 + (1 - (v - lo) / rg) * (H - 14)
  const pts = vals.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`)
  const last = ms.length - 1
  const move = e => { const r = e.currentTarget.getBoundingClientRect(); setHv(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last)))) }
  const at = hv == null ? null : hv
  return (
    <div className="ch2-m">
      <div className="ch2-mt">Forward parcels a month, {monYear(ms[0].month)} – {monYear(ms[last].month)}</div>
      <div className="ch2-mc" onMouseMove={move} onMouseLeave={() => setHv(null)} role="img" aria-label={`Forward parcels a month, ${monYear(ms[0].month)} to ${monYear(ms[last].month)}`}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <polygon points={`0,${H} ${pts.join(' ')} ${W},${H}`} fill="#2f7a55" opacity=".09" />
          <polyline points={pts.join(' ')} fill="none" stroke="#1f5a3d" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        <i className="ch2-dot" style={{ left: `${(((at ?? last) / last) * 100).toFixed(2)}%`, top: `${((Y(vals[at ?? last]) / H) * 100).toFixed(2)}%` }} />
        {at != null && <div className={`ch2-tip${at > last / 2 ? ' l' : ''}`} style={{ left: `${((at / last) * 100).toFixed(2)}%` }}><b>{monYear(ms[at].month)}</b> {int(vals[at])} parcels</div>}
      </div>
      <div className="ch2-ax"><span>{monShort(ms[0].month)}</span><span>{monShort(ms[Math.round(last / 2)].month)}</span><span>{monShort(ms[last].month)}</span></div>
    </div>
  )
}
function MonthBars({ months, dataTime }) {
  const ent = Object.entries(months || {}).filter(([, v]) => v > 0)
  if (!ent.length) return <div className="ca-state">No parcels under this account name in the last 13 months.</div>
  // the month the data ends in is not complete: lighter bar, "to <day>" label, left out of the scale
  const dt = dataTime ? String(dataTime).slice(0, 10) : null
  const part = m => !!dt && dt.slice(0, 7) === m && +dt.slice(8, 10) < new Date(+dt.slice(0, 4), +dt.slice(5, 7), 0).getDate()
  const full = ent.filter(([m]) => !part(m))
  const mx = Math.max(...(full.length ? full : ent).map(e => e[1]))
  return (
    <div className="ca-mb" role="img" aria-label="Parcels a month">
      {ent.map(([m, v]) => { const p = part(m); return <div key={m} className={`ca-mbc${p ? ' part' : ''}`} title={`${monYear(m)}${p ? ` (to ${+dt.slice(8, 10)} ${monShort(m)})` : ''}: ${int(v)}`}><span>{short(v)}</span><i style={{ height: `${Math.min(100, Math.max(3, (v / mx) * 100))}%` }} /><em>{monShort(m)}{p ? ` (to ${+dt.slice(8, 10)})` : ''}</em></div> })}
    </div>
  )
}

// ── the page ─────────────────────────────────────────────────────────────────
export default function CourierAllocDesktop({ onStatus }) {
  // the view survives a remount (window resize, switching pages and back) for this browser tab
  const [tab, setTab] = useState(() => readView().tab || 'overview')
  const [acct, setAcct] = useState(() => readView().acct || null)
  const [dir, setDir] = useState(() => readView().dir || 'fwd')
  useEffect(() => { try { sessionStorage.setItem(VIEW_KEY, JSON.stringify({ tab, acct, dir })) } catch { /* private mode */ } }, [tab, acct, dir])
  const [open, setOpen] = useState(null)
  const [chipSlot, setChipSlot] = useState(null)   // applied-filter chips (FilterDrawer) render here, under the tabs
  const [filters, setFilters] = useState(NO_FILTERS)
  const [draft, setDraft] = useState(NO_FILTERS)
  const [d, setD] = useState({})
  const [err, setErr] = useState(null)   // first load (meta / overview) only: page-level
  const [errs, setErrs] = useState({})     // one entry per tab file: shown inside the card that needs it
  const [tick, setTick] = useState(0)
  const root = useRef(null)

  const fail = useCallback((key, e) => setErrs(p => ({ ...p, [key]: e.message })), [])
  const retry = useCallback(keys => { setErrs(p => { const n = { ...p }; keys.forEach(k => { delete n[k] }); return n }); setTick(t => t + 1) }, [])
  const get = useCallback((key, file) => {
    if (d[key] || errs[key]) return
    loadAlloc(file).then(v => setD(p => ({ ...p, [key]: v }))).catch(e => fail(key, e))
  }, [d, errs, fail])

  // first paint: meta + overview; the rest loads per tab (rules in the background for alerts)
  useEffect(() => {
    Promise.all([loadAlloc('meta.json'), loadAlloc('overview.json')]).then(([meta, ov]) => {
      setD(p => ({ ...p, meta, ov }))
      loadAlloc('rules_fwd.json').then(rf => setD(p => ({ ...p, rf }))).catch(e => fail('rf', e))   // background: only the alerts and Rule proposals need it
    }).catch(e => setErr(e.message))
  }, [tick, fail])
  useEffect(() => {
    if (!d.meta) return
    if (tab === 'rules') { get('rf', 'rules_fwd.json'); get('rr', 'rules_rev.json') }
    if (tab === 'pincodes') { get('ps', 'pincodes_summary.json'); get('rf', 'rules_fwd.json'); if (dir === 'rev') get('rr', 'rules_rev.json') }
    if (tab === 'standards') { get('st', 'standards.json'); get('cost', 'cost.json'); if (dir === 'rev') get('rr', 'rules_rev.json') }
    if (tab === 'overview') { get('cost', 'cost.json'); if (dir === 'rev') get('rr', 'rules_rev.json') }
    if (tab === 'account' && acct) {
      const f = d.ov?.account_files?.[acct]
      if (f && !d[`a:${acct}`] && !errs[`a:${acct}`]) loadAlloc(`accounts/${f}.json`).then(v => setD(p => ({ ...p, [`a:${acct}`]: v }))).catch(e => fail(`a:${acct}`, e))
      get('cost', 'cost.json')
    }
  }, [tab, acct, dir, d.meta, d.ov, get, d, tick, errs, fail])   // tick: "Try again" re-requests a tab file that failed (it used to re-run only the first load)

  // header status line
  const meta = d.meta
  useEffect(() => {
    if (!onStatus) return
    const late = !!meta && daysBetween(meta.next_publish, new Date().toISOString().slice(0, 10)) > 1
    onStatus(meta ? `Data to ${dataTimeText(meta.data_time)} · published ${dowDayMon(meta.publish_date)} · next publish ${dowDayMon(meta.next_publish)}${late ? ' (overdue: showing last week)' : ''}` : 'Courier allocation', late)
  }, [meta, onStatus])

  // close popovers on outside click / Esc
  useEffect(() => {
    if (!open) return
    const h = e => { if (!e.target.closest?.(`[data-pop="${open}"]`)) setOpen(null) }
    const k = e => { if (e.key === 'Escape') setOpen(null) }
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k) }
  }, [open])

  const ov = useMemo(() => (d.ov && d.cost ? { ...d.ov, _tiers: d.cost.tiers?.contract_tiers } : d.ov), [d.ov, d.cost])
  const goTab = t => { setTab(t); setAcct(null); setOpen(null); root.current?.closest('.ca-scroll')?.scrollTo?.({ top: 0 }) }
  const openAcct = code => { setAcct(code); setTab('account'); setOpen(null); root.current?.closest('.ca-scroll')?.scrollTo?.({ top: 0 }) }
  // Action list: published for the Actions panel only (nothing is drawn on this page)
  const actions = useMemo(() => buildAllocActions(ov, d.meta, d.rf?.rules), [ov, d.meta, d.rf])
  usePublishActions('courier-allocation', actions, d.meta ? `12 months to ${monYear(d.meta.window.last_month)}` : '')
  // a panel button can ask for a tab / rule list / search
  const [focus, setFocus] = useState(null)
  useEffect(() => {
    const take = () => {
      const f = allocFocus(takeActionFilters('courier-allocation'))
      if (!f) return
      if (f.acct) { setAcct(f.acct); setTab('account') } else if (f.tab) { setTab(f.tab); setAcct(null) }
      if (f.tab === 'rules') setFocus({ ...f, at: Date.now() })
    }
    take()
    return subscribeActionNav(take)
  }, [])

  if (err && !d.meta) return <div className="ca-root" ref={root}><style>{CA_CSS}</style><div style={{ padding: '16px var(--gut, 24px)' }}><SkeletonStack error={err} retry={() => { setErr(null); setTick(t => t + 1) }} /></div></div>
  if (!d.meta || !d.ov) return <div className="ca-root" ref={root}><style>{CA_CSS}</style><div style={{ padding: '16px var(--gut, 24px)' }}><SkeletonStack layout="alloc" label="Loading courier allocation" /></div></div>

  const warehouses = [...new Set((ov.sdp || []).map(s => s.facility))].filter(w => w && w !== 'Other').sort()
  const actives = (ov.account_health || []).filter(a => a.active)
  const F = filters
  const nFilters = Object.values(F).filter(Boolean).length

  const ruleOk = r => (!F.wh || r.warehouse === F.wh) && (!F.zone || String(r.zones || '').includes(F.zone)) && (!F.band || bandOfRule(r) === F.band)
    && (!F.acct || r.new_account === F.acct || r.from_account === F.acct) && (!F.sure || r.sure === F.sure) && (!F.pay || !r.set_pay || r.set_pay === F.pay)

  // Plain label (not a picker): the window text, with a small (i) that opens the explanation.
  const windowPop = (
    <span className={`ca-win${open === 'win' ? ' open' : ''}`} data-pop="win">
      <span className="ca-win-t">{windowChipText(meta)}</span>
      <button type="button" className="ca-win-i" aria-label="About the data window" aria-haspopup="true" aria-expanded={open === 'win'} onClick={() => setOpen(open === 'win' ? null : 'win')}>i</button>
      <div className="pop xu-rp" onClick={e => e.stopPropagation()}>
        <b>Window</b>
        <span>Rates use the last 12 full months ({monYear(meta.window.start.slice(0, 7))} – {monYear(meta.window.end.slice(0, 7))}). "Today" = {meta.window.today.map(m => monShort(m)).join('–').replace(/–.*–/, '–')}. Active = shipped since {dayMonYear(meta.window.active_since)}.</span>
        <span className="m">Data: {meta.data_label} · built {dataTimeText(meta.generated_at.replace('T', ' '))} · new rules are published every Monday.</span>
      </div>
    </span>
  )
  const FLABEL = { wh: 'Warehouse', pay: 'Payment', zone: 'Zone', band: 'Weight', acct: 'Account', sure: 'How sure' }
  const fshow = (k, v) => (k === 'zone' ? (meta.zone_names[v] || v) : k === 'band' ? (BANDS.find(b => b[0] === v)?.[1] || v) : k === 'acct' ? (actives.find(a => a.account_code === v)?.display || v) : v)
  const dropF = k => { setDraft(p => ({ ...p, [k]: '' })); setFilters(p => ({ ...p, [k]: '' })) }
  const clearF = () => { setDraft(NO_FILTERS); setFilters(NO_FILTERS) }
  const filterPop = (
    <FilterDrawer count={nFilters} onClear={clearF} onApply={() => setFilters(draft)}
      chips={Object.keys(FLABEL).filter(k => F[k]).map(k => ({ key: k, label: `${FLABEL[k]}: ${fshow(k, F[k])}`, onRemove: () => dropF(k) }))}
      hint={<span className="m" style={{ fontSize: 11.5, color: '#76807b' }}>Filters apply to every card on the page</span>}>
      {[['wh', 'Warehouse', [['', `All ${warehouses.length}`], ...warehouses.map(w => [w, w])]],
        ['pay', 'Payment', [['', 'COD + Prepaid'], ['COD', 'COD'], ['Prepaid', 'Prepaid']]],
        ['zone', 'Zone', [['', 'All'], ...Object.entries(meta.zone_names).map(([k, v]) => [k, v])]],
        ['band', 'Weight', [['', 'All bands'], ...BANDS.map(b => [b[0], b[1]])]],
        ['acct', 'Account', [['', 'All active'], ...actives.map(a => [a.account_code, a.display])]],
        ['sure', 'How sure', [['', 'All'], ['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low']]]].map(([k, l, opts]) => (
        <label key={k} style={FILTER_USED[tab] && !FILTER_USED[tab].includes(k) ? { opacity: 0.5 } : undefined} title={FILTER_USED[tab] && !FILTER_USED[tab].includes(k) ? 'This filter does not change anything on this tab' : undefined}><span>{l}{FILTER_USED[tab] && !FILTER_USED[tab].includes(k) ? ' (not used here)' : ''}</span><select className="fsel" value={draft[k]} onChange={e => setDraft(p => ({ ...p, [k]: e.target.value }))}>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      ))}
    </FilterDrawer>
  )
  const pageExport = (
    <Pop id="pexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export">
      <a role="button" tabIndex={0} onClick={() => { setOpen(null); setTimeout(() => window.print(), 50) }}>↓ Page (PDF)</a>
      <a role="button" tabIndex={0} onClick={() => { setOpen(null); exportAll(d, meta) }}>↓ All data (CSV files)</a>
    </Pop>
  )

  const acctRow = tab === 'account' ? (ov.account_health || []).find(a => a.account_code === acct) : null
  return (
    <div className="ca-root" ref={root}>
      <style>{CA_CSS}</style>
      <ChipSlotCtx.Provider value={chipSlot}>
      <ErrCtx.Provider value={{ errs, retry }}>
      <section className="pg xu" data-tab={`CA-${tab}`}>
        <div className="tabs5">
          {tab === 'account'
            ? <div className="tscroll5 iv-bc"><a className="cp" role="button" tabIndex={0} onClick={() => goTab('overview')}>‹ Overview</a><b>{acctRow?.display || nameOf(meta, acct)}</b></div>
            : <div className="tscroll5" role="tablist">{TABS.map(([k, l]) => <a key={k} role="tab" tabIndex={0} aria-selected={tab === k} className={`cp${tab === k ? ' on' : ''}`} onClick={() => goTab(k)} onKeyDown={e => { if (e.key === 'Enter') goTab(k) }}>{l}</a>)}</div>}
          <div className="tact">
            {tab !== 'account' && <Seg value={dir} onChange={v => { setDir(v); setOpen(null) }} label="Forward or reverse" options={[['fwd', 'Forward'], ['rev', 'Reverse']]} />}
            {windowPop}
            {tab !== 'account' && filterPop}
            {tab === 'account' ? <AccountExport d={d} acct={acct} meta={meta} open={open} setOpen={setOpen} /> : pageExport}
          </div>
        </div>
        <div className="fd-chips" ref={setChipSlot} />
        <div className="wrap">
          {tab === 'overview' && (dir === 'fwd' ? <Overview ov={ov} meta={meta} rf={d.rf} F={F} open={open} setOpen={setOpen} openAcct={openAcct} goTab={goTab} /> : <OverviewRev rr={d.rr} meta={meta} ov={ov} />)}
          {tab === 'rules' && <Rules key={focus?.at || 0} focus={focus} rf={d.rf} rr={d.rr} ov={ov} meta={meta} dir={dir} ruleOk={ruleOk} open={open} setOpen={setOpen} />}
          {tab === 'pincodes' && (dir === 'fwd' ? <Pincodes ps={d.ps} rf={d.rf} meta={meta} F={F} open={open} setOpen={setOpen} warehouses={warehouses} /> : <PincodesRev rr={d.rr} />)}
          {tab === 'standards' && (dir === 'fwd' ? <Standards st={d.st} cost={d.cost} ov={ov} meta={meta} F={F} open={open} setOpen={setOpen} /> : <StandardsRev rr={d.rr} meta={meta} />)}
          {tab === 'account' && <Account acc={d[`a:${acct}`]} acct={acct} ov={ov} meta={meta} rf={d.rf} />}
        </div>
      </section>
      </ErrCtx.Provider>
      </ChipSlotCtx.Provider>
    </div>
  )
}

// ══ Overview ════════════════════════════════════════════════════════════════
function Overview({ ov, meta, rf, F, open, setOpen, openAcct, goTab }) {
  const { errs: fileErrs, retry: retryFile } = useContext(ErrCtx)
  const [pay, setPay] = useState('COD')
  const [sev, setSev] = useState('all')
  const h = ov.headline, k = ov.kpi
  const mix = h.mix || []
  const top = mix.slice(0, 5), rest = mix.slice(5), other = rest.reduce((t, m) => t + m.share, 0)
  const actSet = new Set((ov.account_health || []).filter(a => a.active).map(a => a.account_code))
  const restActive = rest.filter(m => actSet.has(m.code)).length
  const restN = restActive || Math.max(0, (h.active_accounts || 0) - top.length) || rest.length
  const segs = [...top.map((m, i) => ({ name: m.name, share: m.share, c: MIX_COL[i] })), ...(other > 0 ? [{ name: `Others (${restN})`, share: other, c: MIX_COL[6] }] : [])]
  const win = meta.window.today.map(monShort).join('–').replace(/–.*–/, '–')
  const lines = useMemo(() => overviewLines(ov, meta), [ov, meta])
  const alerts = useMemo(() => overviewAlerts(ov, meta, rf?.rules), [ov, meta, rf])
  const cnt = s => alerts.filter(a => a.sev === s).length
  const shown = alerts.filter(a => sev === 'all' || a.sev === sev)
  const wk = (ov.week12 || []).filter(r => (!F.wh || r.warehouse === F.wh) && (!F.acct || r.new_account === F.acct || r.from_account === F.acct) && (!F.sure || r.sure === F.sure) && (!F.zone || String(r.zones || '').includes(F.zone)) && (!F.band || bandOfRule(r) === F.band))
  const w12 = (ov.lead || []).find(l => l.key === 'week12')
  const filtered = wk.length !== (ov.week12 || []).length
  const tot = filtered ? { n: wk.length, perDay: wk.reduce((t, r) => t + (r.per_day || 0), 0), rto: wk.reduce((t, r) => t + (r.rto_pm || 0), 0), cost: wk.reduce((t, r) => t + (r.cost_pm || 0), 0) }
    : { n: w12?.rules, perDay: wk.reduce((t, r) => t + (r.per_day || 0), 0), rto: w12?.rto_pm, cost: w12?.cost_pm }
  const acc = (ov.account_health || []).filter(a => a.active && (!F.acct || a.account_code === F.acct))
  const P = pay
  return <>
    <div className="card how9 ch2">
      <div className="ch2-top">
        <div className="ch2-l">
          <span className="hl">Forward parcels a month <Tip t="AWBs created, deduplicated, forward B2C only" /></span>
          <div className="bigv">{short(h.fwd_pm)}</div>
          <span className="m">{win} average · B2C forward in ClickPost</span>
          <span className="m">{h.warehouses} warehouses · {h.active_accounts} active courier accounts</span>
        </div>
        <MonthLine months={h.months} />
        <div className="pc9 xu-mb ch2-r">
          <div className="pc6h"><span className="hl">Account mix · {win}</span><b>{h.active_accounts} active</b></div>
          <div className="xc-sbar">{segs.map(s => <i key={s.name} style={{ width: `${(s.share * 100).toFixed(2)}%`, background: s.c }} title={s.name} />)}</div>
          <div className="ch2-lg">{segs.map(s => <div className="xu-mr" key={s.name}><span title={s.name}><i style={{ background: s.c }} />{s.name}</span><b>{pct(s.share)}</b></div>)}</div>
        </div>
      </div>
      <div className="k9row ch2-k">
        <K l="COD returns" tip={meta.definitions?.cod_rto?.replace(/RTO/g, 'returns')} v={pct(k.cod_rto)} f="active accounts, 12 months" />
        <K l="Prepaid returns" tip="Returns ÷ resolved (delivered + returned + lost), prepaid only" v={pct(k.prepaid_rto)} f="active accounts, 12 months" />
        <K l="Same-day pickup" tip="Picked up on the AWB-created date ÷ picked up, AWBs created before noon" v={pct0(k.sdp_am)} f="AWBs created before 12:00" />
        <K l="Local share" tip={meta.definitions?.local_share} v={pct0(k.local_share)} f={`nearest warehouse · ${win}`} />
        <K l="Proposals" tip="Published weekly (Monday). Phase 1 = accounts that already pick up at that warehouse" v={`${k.phase1_rules} rules`} f={`Phase 1 · week 1: ${k.week1_rules} rules`} />
      </div>
    </div>
    <Stands lines={lines} sub={`${meta.window.today.map(monShort).join('–').replace(/–.*–/, '–')} ${meta.window.end.slice(0, 4)} · 12-month rates`} onLink={() => goTab('rules')} />
    <Card title="What to change this week" sub={`the first ${(ov.week12 || []).length} changes · effects are per month`}
      tip="These are the courier changes we recommend making in ClickPost now. Each row says where (warehouse and destination), which parcels (weight) and which courier should come first. Parcels a day = how many parcels a day would move to the new courier. Better = the effect each month, from our 12 months of ClickPost data. Do the rows marked Do this week first; Ask … first means the courier must confirm pickup capacity before the change."
      ctl={<Pop id="wexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export">
        <a role="button" tabIndex={0} onClick={() => { setOpen(null); exportClickPost(rf, meta, r => r.week === 'week 1', 'week1') }}>↓ ClickPost rules, this week (CSV)</a>
        <a role="button" tabIndex={0} onClick={() => { setOpen(null); exportReadiness(rf) }}>↓ Courier readiness notes</a>
      </Pop>}
      more={<>The full list, with the reason for each change and the ClickPost rule to copy, is in <a className="lk" role="button" tabIndex={0} onClick={() => goTab('rules')}>Rule proposals</a></>}>
      <Table cols={[{ h: 'Change', w: '42%' }, { h: 'Parcels a day', w: '9%', r: 1, title: 'Parcels a day that move to the new courier' }, { h: 'What gets better (a month)', w: '22%' }, { h: 'What to watch', w: '15%' }, { h: 'Status', w: '12%' }]}>
        {wk.map(r => { const s = ruleStatus(r, meta); const b = betterParts(r); return (
          <tr key={r.id}><td><Rich text={changeText(r, meta)} /></td><td className="r">{int(r.per_day)}</td><td>{b.length ? <span className="ca-gd">{b.join(' · ')}</span> : <span className="m">about the same</span>}</td><td><span className="m">{watchText(r)}</span></td><td><span className={`ca-b ${s.c}`}>{s.t}</span></td></tr>
        ) })}
        {!wk.length && <tr><td colSpan={5}><span className="m">No change this week matches the filters.</span></td></tr>}
        {wk.length > 0 && <tr className="ttl"><td><b>All {tot.n} changes</b></td><td className="r"><b>{int(tot.perDay)}</b></td><td><b className="ca-gd">{int(-tot.rto)} fewer returns · {rs(tot.cost)} saved</b></td><td /><td /></tr>}
      </Table>
    </Card>
    <Card title="Account health" sub={`${acc.length} active accounts · 12 months · click an account for its view`}
      ctl={<><Seg value={pay} onChange={setPay} label="Payment type" options={[['COD', 'COD'], ['Prepaid', 'Prepaid']]} />
        <Pop id="aexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export">
          <a role="button" tabIndex={0} onClick={() => { setOpen(null); downloadCSV('account_health.csv', (ov.account_health || []).map(flatAcct)) }}>↓ Account health (CSV)</a>
          <a role="button" tabIndex={0} onClick={() => { setOpen(null); downloadCSV('account_health_inactive.csv', (ov.account_health || []).filter(a => !a.active).map(flatAcct)) }}>↓ Inactive accounts (CSV)</a>
        </Pop></>}
      more={<>{(ov.inactive || []).length} inactive accounts (no shipment in 30 days: {(ov.inactive || []).slice(0, 5).map(i => nameOf(meta, i.code)).join(', ')} and others) are shown in Export only and never recommended · bars: <Legend /> · Speed, Pickup and FASR follow the COD / Prepaid switch</>}>
      <Table cols={[{ h: 'Account', w: '18%' }, { h: monShort(meta.window.last_month), w: '7%', r: 1, title: `Parcels in ${monYear(meta.window.last_month)}` }, { h: 'COD', w: '6%', r: 1, title: 'COD share of parcels' }, { h: 'COD returns', w: '9%', r: 1, title: 'Observed vs expected for its own zone × weight mix' }, { h: 'Prepaid returns', w: '9%', r: 1 }, { h: 'Speed', w: '7%', r: 1, title: 'AWB created → delivered, median' }, { h: 'Pickup', w: '7%', r: 1, title: 'Same-day pickup, AWBs created before 12:00' }, { h: 'FASR', w: '6%', r: 1, title: 'First-attempt success' }, { h: 'Returns vs standard', w: '15%', title: 'Share of its volume rated good / acceptable / replace' }, { h: 'Speed vs standard', w: '16%' }]}>
        {acc.map(a => (
          <tr key={a.account_code}>
            <td>{ov.account_files?.[a.account_code] ? <a className="lk" role="button" tabIndex={0} onClick={() => openAcct(a.account_code)}>{a.display}</a> : <b>{a.display}</b>}<span className="iv-sub">{serviceLabelOf(a.account_code, a.display)} · {int(a.pincodes_delivered)} pincodes</span></td>
            <td className="r">{int(a.last_month)}</td>
            <td className="r">{pct0(a.COD_share)}</td>
            <td className="r">{a.COD_resolved > 300 ? <><b className={rtoRed(a) ? 'xg-red' : ''}>{pct(a.COD_rto_pct)}</b><span className="iv-sub">exp. {pct(a.COD_rto_expected_for_its_mix)}</span></> : <Dash a={a} pay="COD" />}</td>
            <td className="r">{a.Prepaid_resolved > 300 ? pct(a.Prepaid_rto_pct) : <Dash a={a} pay="Prepaid" />}</td>
            <td className="r">{a[`${P}_resolved`] > 300 ? days(a[`${P}_speed_p50`]) : <Dash a={a} pay={P} />}</td>
            <td className="r">{a[`${P}_resolved`] > 300 ? <b className={pickupRed(a[`${P}_same_day_pickup_am_pct`]) ? 'xg-red' : ''}>{pct0(a[`${P}_same_day_pickup_am_pct`])}</b> : <Dash a={a} pay={P} />}</td>
            <td className="r">{a[`${P}_resolved`] > 300 ? pct0(a[`${P}_fasr`]) : <Dash a={a} pay={P} />}</td>
            <td><Bars s={a.std?.rto_pct} />{a.std?.rto_pct && <em className={replaceRed(a.std.rto_pct.replace) ? 'xg-red' : 'm'}>{pct0(a.std.rto_pct.replace)}</em>}</td>
            <td><Bars s={a.std?.speed_p50} />{a.std?.speed_p50 && <em className={replaceRed(a.std.speed_p50.replace) ? 'xg-red' : 'm'}>{pct0(a.std.speed_p50.replace)}</em>}</td>
          </tr>
        ))}
      </Table>
    </Card>
    <Card title="Alerts" sub={`${alerts.length} open · most urgent first · each with the next step`}
      ctl={<FilterPills value={sev} onChange={setSev} label="Severity" options={[['all', `All ${alerts.length}`], ['r', `Critical ${cnt('r')}`], ['w', `Watch ${cnt('w')}`], ['n', `Info ${cnt('n')}`]]} />}>
      {fileErrs.rf && !rf && <div className="ca-stale" role="alert" style={{ marginBottom: 10 }}>Alerts based on the rule proposals could not load ({fileErrs.rf}). <a className="lk" role="button" tabIndex={0} onClick={() => retryFile(['rf'])}>Try again</a></div>}
      <div className="ca-als">{shown.map(a => <div className="ca-al" key={a.key}><span className={`ca-b ${a.sev}`}>{SEV[a.sev]}</span><span className="ca-at">{a.text}</span><span className="ca-aa">{a.act}</span></div>)}</div>
    </Card>
  </>
}
const K = ({ l, tip, v, f }) => <div className="k9 nc"><span className="k9l">{l}<Tip t={tip} /></span><span className="k9v"><b>{v}</b></span><span className="k9f"><em>{f}</em></span></div>
const flatAcct = a => { const o = { ...a }; delete o.months; delete o.std; Object.entries(a.std_raw || {}).forEach(([k, v]) => { o[`std_${k}`] = v }); delete o.std_raw; Object.entries(a.months || {}).forEach(([m, v]) => { o[`m_${m}`] = v }); return o }

function OverviewRev({ rr, meta }) {
  if (!rr) return <Wait keys={['rr']} what="Return pickups">Loading return pickups…</Wait>
  const k = rr.kpi
  return <>
    <div className="card how9">
      <div className="h9" style={{ gridTemplateColumns: '1fr' }}>
        <div className="g9 on"><span className="hl">Return pickups a month <Tip t={`Reverse pickups (RVP) created in ClickPost, ${meta.window.today.map(monShort).join('–').replace(/–.*–/, '–')} average`} /></span><div className="bigv">{short(k.reverse_pm)}</div><span className="m">reverse pickups · judged on pickup success and time back to the warehouse</span>
          <div className="xu-hsp"><Spark vals={(k.months || []).map(m => m.n)} /><span>return pickups a month</span></div></div>
      </div>
      <div className="xg-kh">Today</div>
      <div className="k9row">
        <K l="Picked up" tip="Picked up ÷ created (not cancelled)" v={pct0(k.pickup_success)} f="12 months" />
        <K l="Picked up in 2 days" v={pct0(k.pickup_2d)} f="of picked up" />
        <K l="Back at the warehouse" tip="Delivered to the warehouse within 5 days of pickup" v={pct0(k.del5)} f="within 5 days of pickup" />
        <K l="Time back" v={days(k.speed_mean)} f="created → at the warehouse, average" />
      </div>
    </div>
    <Card title="Return pickup accounts" sub="12 months">
      <Table cols={[{ h: 'Account', w: '24%' }, { h: 'Pickups', w: '11%', r: 1 }, { h: 'Picked up', w: '11%', r: 1 }, { h: 'In 2 days', w: '11%', r: 1 }, { h: 'Back in 5 days', w: '12%', r: 1 }, { h: 'Time back', w: '10%', r: 1 }, { h: 'Cancelled', w: '10%', r: 1 }, { h: 'Lost', w: '11%', r: 1 }]}>
        {(rr.account_health || []).filter(a => a.active).map(a => <tr key={a.account_code}><td><b>{a.display}</b><span className="iv-sub">{a.zone_mix}</span></td><td className="r">{int(a.shipments)}</td><td className="r">{pct0(a.pickup_success_pct)}</td><td className="r">{pct0(a.pickup_within_2d_pct)}</td><td className="r">{pct0(a.delivered_within_5d_of_pickup_pct)}</td><td className="r">{days(a.speed_mean)}</td><td className="r">{pct0(a.cancelled_pct)}</td><td className="r">{pct(a.lost_pct, 2)}</td></tr>)}
      </Table>
    </Card>
  </>
}

// ══ Rule proposals ══════════════════════════════════════════════════════════
function Rules({ focus, rf, rr, ov, meta, dir, ruleOk, open, setOpen }) {
  const [list, setList] = useState(focus?.list || 'a')
  const [group, setGroup] = useState('none')
  const [q, setQ] = useState(focus?.q || '')
  const [exp, setExp] = useState(() => new Set())
  if (!rf) return <Wait keys={['rf']} what="Rule proposals">Loading rule proposals…</Wait>
  const toggle = id => setExp(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const t = ov.tiles || {}
  const qq = q.trim().toLowerCase()
  const match = r => !qq || (/^\d{3,6}$/.test(qq) ? (r.drop_pincodes || []).some(p => p.startsWith(qq)) || (r.guards || []).some(g => (g.drop_pincodes || []).some(p => p.startsWith(qq)))
    : [r.new_name, nameOf(meta, r.from_account), r.new_account, r.warehouse, courierOf(meta, r.new_account)].some(x => String(x || '').toLowerCase().includes(qq)))
  const counts = { a: 0, c: 0, b: 0 }
  rf.rules.forEach(r => { if (counts[r.list] != null && ruleOk(r) && match(r)) counts[r.list]++ })
  const rows = rf.rules.filter(r => r.list === list && ruleOk(r) && match(r))
  const held = rf.rules.filter(r => r.list === 'c' && ruleOk(r) && match(r))
  const rev = rr?.rules || []

  const reverseCard = (
    <Card title="Return pickups (reverse)" sub={`${rev.length} proposals · a separate rule set in ClickPost · judged on pickup success and time back to the warehouse`}
      more={rev.some(r => r.worse_metrics) ? 'A rule marked "but …" picks up more returns but brings them back more slowly: pilot it only if pickup failures are the bigger problem.' : null}>
      {!rr ? <Wait keys={['rr']} what="Return pickups" plain>Loading…</Wait> : (
        <Table cols={[{ h: 'Change', w: '34%' }, { h: 'Weight', w: '9%' }, { h: 'Pincodes', w: '10%', r: 1 }, { h: 'ClickPost account', w: '13%' }, { h: 'What improves', w: '26%' }, { h: 'How sure', w: '8%' }]}>
          {rev.map(r => { const better = revBetter(r.reason); const worse = revWorse(r.worse_metrics); return (
            <tr key={r.id}><td><Rich text={reverseChangeText(r, meta)} /></td><td>{r.weight_label}</td><td className="r">{int(r.pincode_count)}</td><td><AccCode meta={meta} code={r.new_account} /></td>
              <td><span className="ca-gd">{better}</span>{worse && <span className="iv-sub xg-red">but {worse}</span>}</td><td><span className={`ca-b ${sureClass(r.sure)}`}>{r.sure}</span></td></tr>
          ) })}
        </Table>
      )}
    </Card>
  )
  if (dir === 'rev') return reverseCard

  const ruleTable = (rs_, key) => {
    const groups = group === 'none' ? [[null, rs_]] : Object.entries(rs_.reduce((g, r) => { const k = group === 'courier' ? courierOf(meta, r.new_account) : r.warehouse; (g[k] = g[k] || []).push(r); return g }, {})).sort((a, b) => a[0].localeCompare(b[0]))
    return (
      <Table cls="ca-pt" cols={RULE_COLS}>
        {groups.map(([g, list_]) => [
          g && <tr key={`g-${key}-${g}`} className="ca-grp"><td colSpan={11}>{g} · {list_.length}</td></tr>,
          ...list_.map(r => <RuleRow key={`${key}-${r.id}`} r={r} meta={meta} open={exp.has(`${key}-${r.id}`)} onToggle={() => toggle(`${key}-${r.id}`)} />),
        ])}
        {!rs_.length && <tr><td colSpan={11}><span className="m">No rule matches{qq ? ` "${q}"` : ''} with these filters.</span></td></tr>}
      </Table>
    )
  }
  return <>
    <Card title="Recommended courier changes" sub="per month unless stated · from 12 months of ClickPost data and courier invoices · updated every Monday"
      ctl={<Pop id="rexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export">
        <a role="button" tabIndex={0} onClick={() => { setOpen(null); exportClickPost(rf, meta, r => r.week === 'week 1', 'week1') }}>↓ ClickPost rules, this week (CSV)</a>
        <a role="button" tabIndex={0} onClick={() => { setOpen(null); exportProposals(rf, meta) }}>↓ All proposals (CSV)</a>
        <a role="button" tabIndex={0} onClick={() => { setOpen(null); exportReadiness(rf) }}>↓ Courier readiness notes</a>
        <a role="button" tabIndex={0} onClick={() => { setOpen(null); exportUndo(rf) }}>↓ Undo list (today's rules)</a>
      </Pop>}
      more={<>How to use: open a row to see why, then use <b>Copy rule</b> and <b>Copy pincodes</b> to create it in ClickPost. Make the "Do this week" changes first and check the results here next Monday.</>}>
      <div className="ca-sts">
        <Tile c="p" l="Do this week" tip="Low-risk changes that passed every check: better results, the courier already picks up at that warehouse with spare capacity, and nothing important gets worse." n={`${t.week1?.rules} changes`} x={t.week1} />
        <Tile c="g" l="Ready after that" tip="Also pass the checks, with smaller or less certain gains. Do them a week later, once week 1 looks fine." n={`${t.ready_after?.rules} more changes`} x={t.ready_after} />
        <Tile c="w" l="Needs a courier OK first" tip="Good results, but the new courier picks up too few orders the same day at that warehouse, or the volume would more than double. Send the courier the readiness note and wait for a pickup commitment." n={`${t.needs_ok?.rules} changes`} x={t.needs_ok} />
        <div className="ca-st n"><span>Later<Tip t="These need a new pickup set up at a warehouse. Listed so they are not lost." /></span><b>{t.later?.rules} ideas</b><em>The courier does not pick up at that warehouse yet. Worth discussing with the courier; not for now.</em></div>
      </div>
    </Card>
    <Card title="Proposed rules" sub="click a row for the explanation and the ClickPost rule · returns and cost are per month"
      ctl={<label className="iv-srch">⌕ <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search pincode, courier…" aria-label="Search pincode or courier" /></label>}>
      <div className="iv-tools">
        <FilterPills value={list} onChange={setList} label="Which list" options={[['a', 'Ready', { count: counts.a }], ['c', 'Needs courier OK', { count: counts.c }], ['b', 'Later', { count: counts.b }]]} />
        <span className="iv-sp" />
        <Seg value={group} onChange={setGroup} label="Group by" em="Group" options={[['none', 'None'], ['courier', 'Courier'], ['warehouse', 'Warehouse']]} />
      </div>
      {ruleTable(rows, 'p')}
      <div className="xu-more">{meta.counts?.lists?.d || 0} pilot ideas and {meta.counts?.lists?.e || 0} minor ones are in "All proposals (CSV)".</div>
    </Card>
    <Card title="Needs a courier OK first" sub="good results, but the courier must commit to pickups at that warehouse"
      ctl={<Pop id="hexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export"><a role="button" tabIndex={0} onClick={() => { setOpen(null); exportReadiness(rf) }}>↓ Courier readiness notes</a></Pop>}>
      {ruleTable(held, 'h')}
    </Card>
    {reverseCard}
  </>
}
const RULE_COLS = [
  { h: 'Change', w: '25%', tip: 'Where, what weight, and which courier should come first' }, { h: 'Warehouse', w: '8%' }, { h: 'Weight', w: '7%' }, { h: 'Pincodes', w: '6%', r: 1 },
  { h: 'ClickPost account', w: '12%', tip: 'Account code exactly as in the ClickPost shipment data' }, { h: 'Per day', w: '6%', r: 1, tip: 'Parcels a day that move to the new courier' },
  { h: 'Returns', w: '6%', r: 1, tip: 'Change in returned parcels a month; minus = fewer returns' }, { h: 'Faster', w: '6%', r: 1, tip: 'Average days sooner per moved parcel, from AWB to delivery' },
  { h: 'Cost', w: '7%', r: 1, tip: 'Change in courier cost a month (from invoices); minus = saving' }, { h: 'How sure', w: '7%', tip: 'High = held all year · Medium = partly · Low = few parcels, pilot first' }, { h: 'Status', w: '10%' },
]
const Tile = ({ c, l, tip, n, x }) => <div className={`ca-st ${c}`}><span>{l}<Tip t={tip} /></span><b>{n}</b><em>≈{int(x?.per_day)} parcels a day move · <b>{int(-(x?.rto_pm || 0))} fewer returns</b> a month · saves <b>{rs(x?.cost_pm)}</b> a month</em></div>

function RuleRow({ r, meta, open, onToggle }) {
  const s = ruleStatus(r, meta)
  const take = ourTake(r, meta)
  const dpp = r.days_per_parcel
  return <>
    <tr className={`ca-tr2${open ? ' open' : ''}`} onClick={onToggle} tabIndex={0} aria-expanded={open} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle() } }}>
      <td><i className="ca-chev" /><Rich text={changeText(r, meta)} /></td><td>{r.warehouse}</td><td>{r.weight_label}</td><td className="r">{int(r.pincode_count)}</td>
      <td><AccCode meta={meta} code={r.new_account} /></td><td className="r">{int(r.per_day)}</td>
      <td className="r">{r.rto_pm < 0 ? <b className="ca-gd">{signedInt(r.rto_pm)}</b> : signedInt(r.rto_pm)}</td>
      <td className="r">{dpp == null || Math.abs(dpp) < ALLOC_RULES.fasterMin ? '—' : dpp < 0 ? days(-dpp) : <span className="xg-red">+{days(dpp)}</span>}</td>
      <td className="r">{rsSigned(r.cost_pm)}</td><td><span className={`ca-b ${sureClass(r.sure)}`}>{r.sure}</span></td><td><span className={`ca-b ${s.c}`}>{s.t}</span></td>
    </tr>
    {open && <tr className="ca-x"><td colSpan={11}>
      <div className="ca-xb">
        <div className="ca-xt"><b>Our take</b><p><Rich text={take.text} /></p>{take.today && <p className="m">{take.today}</p>}</div>
        <div className="ca-xr">
          {(r.guards || []).map(g => <RuleBox key={g.rule_name} r={{ ...g, channel_exclusions: r.channel_exclusions }} name={g.rule_name} guard={`Add this rule first, above the new one: it keeps parcels up to ${short(g.weight_max_g / 1000)} kg on today's couriers, so only the heavier parcels move.`} meta={meta} />)}
          <RuleBox r={r} name={r.id} meta={meta} />
          <div className="ca-xn m">Undo: delete {(r.guards || []).length ? 'this rule and its guard rule' : 'this rule'}; today's rules take over again.</div>
        </div>
      </div>
    </td></tr>}
  </>
}
function RuleBox({ r, name, guard, meta }) {
  const [done, setDone] = useState(null)
  const copy = async (what, text) => { const ok = await copyText(text); setDone(ok ? what : 'fail'); setTimeout(() => setDone(null), 1800) }
  const n = (r.drop_pincodes || []).length
  const cond = ruleCondition(r).replace(/drop_pincode In [^ ]*/, 'drop_pincode In §')
  return (
    <div className="ca-rb">
      <div className="ca-xh"><b>{guard ? 'Guard rule' : 'In ClickPost'}</b><span className="ca-rn">{name}</span><span className="sp" />
        {done && <span className="ca-copied" role="status">{done === 'fail' ? 'Copy failed' : 'Copied'}</span>}
        <a className="ch sm" role="button" tabIndex={0} onClick={e => { e.stopPropagation(); copy('rule', ruleCopyText(r, name)) }}>Copy rule</a>
        <a className="ch sm" role="button" tabIndex={0} onClick={e => { e.stopPropagation(); copy('pins', (r.drop_pincodes || []).join(',')) }}>Copy {int(n)} pincodes</a></div>
      {guard && <div className="ca-xn m">{guard}</div>}
      <div className="ca-lt">{cond.split(' AND ').map((p, i) => <span key={i}>{i > 0 && <span className="ca-and"> AND </span>}{p.includes('§') ? <>drop_pincode In <span className="ca-pl">{int(n)} pincodes</span></> : p.replace('<=', '≤')}</span>)}</div>
      <div className="ca-pcs">{(r.P || []).map(p => <span key={p.p} className="ca-pc"><em>P{p.p}</em>{p.name || nameOf(meta, p.code)} <i>{p.code}</i></span>)}</div>
    </div>
  )
}
const revBetter = reason => {
  const m = String(reason || '').split(';')[0].split(':').slice(1).join(':').split(',')[0].trim()
  return m.replace(/pickup <=2d/, 'picked up within 2 days').replace(/pickup success/, 'successful pickups').replace(/ pt\b/, ' points').replace(/delivered <=5d of pickup/, 'back at the warehouse within 5 days').replace(/speed \(AWB->delivered\)/, 'time to reach the warehouse')
}
const revWorse = w => (w ? String(w).split(';').map(s => s.trim().replace(/ by up to /, ' by ').replace(/delivered <=5d of pickup/, 'back at the warehouse within 5 days').replace(/speed \(AWB->delivered\)/, 'time to reach the warehouse').replace(/pickup <=2d/, 'picked up within 2 days').replace(/ pt\b/, ' points')).join('; ') : null)

// ══ Pincodes ════════════════════════════════════════════════════════════════
function Pincodes({ ps, rf, meta, F, open, setOpen, warehouses }) {
  const [prob, setProb] = useState('RTO')
  const [allFar, setAllFar] = useState(false)
  if (!ps) return <Wait keys={['ps']} what="Pincodes">Loading pincodes…</Wait>
  const causes = (ps.causes || []).filter(c => c.problem === prob)
  const val = c => (prob === 'RTO' ? c.excess_rto : c.extra_days)
  const lines = pincodeLines(ps)
  const far = (ps.far_sets || []).filter(f => (!F.wh || f.from === F.wh || f.nearest === F.wh) && (!F.pay || f.pay === F.pay)).sort((a, b) => b.excess_rto_vs_near_12m - a.excess_rto_vs_near_12m)
  const sets = (ps.courier_sets || []).filter(s => (!F.wh || s.pickup_facility === F.wh) && (!F.pay || s.pay === F.pay) && (!F.acct || s.to_account_code === F.acct || s.from_account_code === F.acct))
  const onHold = (ps.courier_sets || []).filter(s => s.conflict)
  return <>
    <Card title="Why parcels come back on problem pincodes" sub={`${int(ps.problem_total?.by_problem?.[prob])} problem pincodes (counted separately for COD and prepaid) · 12 months`}
      tip="A problem pincode returns clearly more parcels (or is clearly slower) than similar parcels elsewhere: same payment type, zone and weight. Extra = above that normal level, over 12 months."
      ctl={<Seg value={prob} onChange={setProb} label="Problem" options={[['RTO', 'Returns'], ['delay', 'Slow delivery']]} />}
      more="Only the first row is fixed by changing the courier. The rest need other teams, so they are not blamed on a courier.">
      <Table cols={[{ h: 'What is causing it', w: '46%' }, { h: 'What to do', w: '32%' }, { h: 'Pincodes', w: '10%', r: 1 }, { h: prob === 'RTO' ? 'Extra returns a year' : 'Extra customer-days a year', w: '12%', r: 1 }]}>
        {causes.map(c => <tr key={c.primary_cause}><td><b>{CAUSE[c.primary_cause]?.label || c.primary_cause}</b><span className="iv-sub">{CAUSE[c.primary_cause]?.sub}</span></td><td><span className="m">{CAUSE[c.primary_cause]?.todo}</span></td><td className="r">{int(c.pins)}</td><td className="r"><b>{int(val(c))}</b></td></tr>)}
        <tr className="ttl"><td><b>Total</b></td><td /><td className="r"><b>{int(causes.reduce((t, c) => t + c.pins, 0))}</b></td><td className="r"><b>{int(causes.reduce((t, c) => t + val(c), 0))}</b></td></tr>
      </Table>
    </Card>
    <Stands lines={lines} sub="12 months" />
    <Card title="Shipped from the wrong warehouse" sub="same pincodes, far warehouse vs nearest · 12 months"
      tip="Pincodes where most parcels left from a far warehouse. We compare them with parcels to the same pincodes that left from the nearest warehouse. The difference is what far shipping costs us."
      ctl={<Pop id="fexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export"><a role="button" tabIndex={0} onClick={() => { setOpen(null); downloadCSV('far_warehouse_sets.csv', (ps.far_sets || []).map(f => ({ ...f, pins: (f.pins || []).join(',') }))) }}>↓ Pincode lists (CSV)</a></Pop>}
      more="This is a stock problem, not a courier problem · same rule as Inventory › Sales & allocation (Pune + Mumbai one cluster)"
      moreRight={far.length > 8 ? <button type="button" className="ca-lk" onClick={() => setAllFar(true)}>{`Show all ${far.length} groups`}</button> : null}>
      <Table cols={[{ h: 'Pincodes', w: '38%' }, { h: 'Far parcels a month', w: '12%', r: 1 }, { h: 'Extra returns a year', w: '12%', r: 1, title: 'Returns above what the nearest warehouse gets on the same pincodes' }, { h: 'Extra days for customers a year', w: '14%', r: 1 }, { h: 'What to do', w: '24%' }]}>
        {far.slice(0, 8).map((f, i) => <tr key={i}><td>{int(f.pincodes)} pincode{f.pincodes === 1 ? '' : 's'} near <b>{f.nearest}</b>, shipped from <b>{f.from}</b><span className="iv-sub">{f.pay} · problem: {f.problem === 'RTO' ? 'more returns' : 'slower delivery'}</span></td><td className="r">{int(f.far_shipments_per_month_SepNov)}</td><td className="r"><b>{int(f.excess_rto_vs_near_12m)}</b></td><td className="r">{int(f.extra_days_vs_near_12m)}</td><td><span className="m">Keep stock at {f.nearest.replace(/ \(.*\)/, '')} for these pincodes</span></td></tr>)}
        {!far.length && <tr><td colSpan={5}><span className="m">Nothing matches the filters.</span></td></tr>}
      </Table>
      {allFar && <ViewAllModal title="Shipped from the wrong warehouse" sub="Same pincodes, far warehouse vs nearest · 12 months" noun="groups" rows={far} rowKey={(f, i) => i}
        columns={[{ key: 'what', label: 'Pincodes', value: f => `${f.pincodes} near ${f.nearest}, from ${f.from} (${f.pay}, ${f.problem === 'RTO' ? 'more returns' : 'slower delivery'})`, render: f => <span>{int(f.pincodes)} pincode{f.pincodes === 1 ? '' : 's'} near <b>{f.nearest}</b>, shipped from <b>{f.from}</b><span className="iv-sub">{f.pay} · problem: {f.problem === 'RTO' ? 'more returns' : 'slower delivery'}</span></span> },
          { key: 'far_shipments_per_month_SepNov', label: 'Far parcels a month', num: true }, { key: 'excess_rto_vs_near_12m', label: 'Extra returns a year', num: true }, { key: 'extra_days_vs_near_12m', label: 'Extra days for customers a year', num: true },
          { key: 'todo', label: 'What to do', value: f => `Keep stock at ${f.nearest.replace(/ \(.*\)/, '')} for these pincodes` }]}
        defaultSort={{ key: 'excess_rto_vs_near_12m', dir: -1 }} fileName="courier_allocation_far_warehouse" onClose={() => setAllFar(false)} />}
    </Card>
    <Card title="Pincodes that do better with another courier" sub={`${(ps.courier_sets || []).length} groups that held all year · same warehouse, so the courier is the difference`}
      ctl={<Pop id="sexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export"><a role="button" tabIndex={0} onClick={() => { setOpen(null); downloadCSV('pincode_sets_recommended.csv', [...(ps.courier_sets || []), ...(ps.courier_sets_pilot || [])].map(s => ({ ...s, pincodes: (s.pincodes || []).join(','), rule: s.rule?.id || '', conflict: s.conflict?.why || '' }))) }}>↓ Pincode lists (CSV)</a></Pop>}
      more={onHold.length ? onHold.map(s => `The ${s.to} ${s.pay.toLowerCase()} group is on hold: on the other payment type to the same pincodes it is ${/speed ([\d.]+) d vs ([\d.]+) d/.test(s.conflict.why) ? `${(+RegExp.$1 - +RegExp.$2).toFixed(1)} days slower` : 'worse'}${/lost ([\d.]+)% vs ([\d.]+)%/.test(s.conflict.why) ? ' and loses more parcels' : ''}.`).join(' ') : null}>
      <Table cols={[{ h: 'Group', w: '28%' }, { h: 'Suggestion', w: '34%' }, { h: 'Return rate', w: '14%', r: 1 }, { h: 'Delivery time', w: '14%', r: 1 }, { h: 'How sure', w: '10%' }]}>
        {sets.map((s, i) => { const sure = s.evidence === 'strong' ? 'High' : s.evidence === 'mixed' ? 'Medium' : 'Low'; return (
          <tr key={i}><td><b>{int(s.pincode_count)} pincodes</b> from {s.pickup_facility} · {s.pay} · {s.problem === 'RTO' ? 'returns' : 'slow delivery'}</td><td>Move from {s.from} to <b>{s.to}</b>{s.rule?.id && <span className="iv-sub">in the proposals ({s.rule.list === 'c' ? 'needs a courier OK' : 'ready'})</span>}</td>
            <td className="r">{pct(s.from_rto_pct)} → <b className={s.to_rto_pct < s.from_rto_pct ? 'ca-gd' : 'xg-red'}>{pct(s.to_rto_pct)}</b></td><td className="r">{s.from_speed_mean.toFixed(1)} → <b className={s.to_speed_mean < s.from_speed_mean ? 'ca-gd' : 'xg-red'}>{days(s.to_speed_mean)}</b></td><td><span className={`ca-b ${sureClass(sure)}`}>{sure}</span></td></tr>
        ) })}
      </Table>
    </Card>
    <PinCheck rf={rf} meta={meta} warehouses={warehouses} />
  </>
}

function PinCheck({ rf, meta, warehouses }) {
  const [pin, setPin] = useState('')
  const [wh, setWh] = useState(warehouses.includes('Pune') ? 'Pune' : warehouses[0])
  const [kg, setKg] = useState('0.8')
  const [pay, setPay] = useState('COD')
  const [res, setRes] = useState(null)
  const check = async () => {
    const p = pin.trim()
    if (!/^\d{6}$/.test(p)) { setRes({ err: 'Enter a 6-digit pincode.' }); return }
    setRes({ busy: true })
    let shard
    try { shard = await loadPinShard(p) } catch { shard = null }
    // slim shard (round 2): { pin: { c: city, w: nearest warehouse, C|P: { n, r %, oe, far %, sp, mix: [[code, %]], cause, nr % } }, few: [pins] }
    const e = shard?.[p]
    const other = pay === 'COD' ? 'Prepaid' : 'COD'
    if (!e) { setRes({ err: (shard?.few || []).includes(p) ? `Too few parcels to judge: ${p} had fewer than ${meta.counts?.pin_floor || 10} parcels of either payment type in 12 months.` : `No forward parcels to ${p} in the last 12 months.` }); return }
    const usedPay = e[pay[0]] ? pay : other
    const x = { ...e[usedPay[0]], city: e.c, nearest: e.w }
    const g = Math.round(parseFloat(kg || '0') * 1000)
    const rule = (rf?.rules || []).find(r => r.warehouse === wh && (r.drop_pincodes || []).includes(p) && g > (r.weight_min_g || 0) && g <= (r.weight_max_g || 1e9) && (!r.set_pay || r.set_pay === pay) && ['a', 'c', 'b'].includes(r.list))
    setRes({ p, x, usedPay, few: usedPay !== pay, rule })
  }
  const r = res
  const top = r?.x?.mix?.[0]
  return (
    <Card title="Check a pincode" sub="which courier it goes with, what we suggest and why">
      <div className="ca-lk">
        <form className="ca-lki" onSubmit={e => { e.preventDefault(); check() }}>
          <label><span>Pincode</span><input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="e.g. 110059" aria-label="Pincode" /></label>
          <label><span>Warehouse</span><select value={wh} onChange={e => setWh(e.target.value)}>{warehouses.map(w => <option key={w}>{w}</option>)}</select></label>
          <label><span>Weight (kg)</span><input value={kg} onChange={e => setKg(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" aria-label="Weight in kg" /></label>
          <label><span>Payment</span><select value={pay} onChange={e => setPay(e.target.value)}><option>COD</option><option>Prepaid</option></select></label>
          <button type="submit" className="btn">Check</button>
        </form>
        {r?.err && <div className="m" role="status">{r.err}</div>}
        {r?.busy && <div className="m" aria-busy="true">Looking up…</div>}
        {r?.x && <div className="ca-lkr" role="status">
          <div><span>Goes with today</span><b>{top ? nameOf(meta, top[0]) : '—'}</b><em>{top ? `${top[1]}% of ${r.usedPay} parcels here, all warehouses` : ''}{r.few ? ` · too few ${pay} parcels to judge, showing ${r.usedPay}` : ''}</em></div>
          <div><span>Our suggestion</span>{r.rule ? <><b>{shortName(r.rule.new_name)}</b><em>{ruleStatus(r.rule, meta).t} · rule {r.rule.id}</em></>
            : r.x.cause === 'far-warehouse' ? <><b>No courier change</b><em>ship from {r.x.nearest} instead (nearest)</em></>
              : <><b>No courier change</b><em>{r.x.cause ? (CAUSE[r.x.cause]?.todo || 'keep watching') : 'no proposal covers it from this warehouse'}</em></>}</div>
          <div><span>This pincode</span><b>{r.x.r != null ? `${r.x.r.toFixed(1)}%` : '—'} returns</b><em>{r.x.oe != null ? `${r.x.oe.toFixed(1)}× normal · ` : ''}{int(r.x.n)} parcels · {r.x.far != null ? `${Math.round(r.x.far)}%` : '—'} from far</em></div>
          {r.x.nr != null
            ? <div><span>From {r.x.nearest}</span><b>{r.x.nr.toFixed(1)}% returns</b><em>same pincode, nearest warehouse</em></div>
            : <div><span>Delivery time</span><b>{r.x.sp != null ? days(r.x.sp) : '—'}</b><em>average, AWB → delivered · {r.x.city?.toLowerCase()}</em></div>}
        </div>}
      </div>
    </Card>
  )
}

function PincodesRev({ rr }) {
  if (!rr) return <Wait keys={['rr']} what="Return pickups">Loading…</Wait>
  return (
    <Card title="Return pickups that fail most" sub="customer pincodes with the most failed pickups above normal · 12 months">
      <Table cols={[{ h: 'Pincode', w: '18%' }, { h: 'Pickups', w: '10%', r: 1 }, { h: 'Picked up', w: '10%', r: 1 }, { h: 'Cancelled', w: '10%', r: 1 }, { h: 'Extra failed pickups', w: '14%', r: 1 }, { h: 'Accounts', w: '38%' }]}>
        {(rr.customer_pincodes_top || []).map(p => <tr key={p.customer_pincode}><td><b>{p.customer_pincode}</b><span className="iv-sub">{String(p.customer_city || '').toLowerCase()}</span></td><td className="r">{int(p.shipments)}</td><td className="r">{pct0(p.pickup_success_pct)}</td><td className="r">{pct0(p.cancelled_pct)}</td><td className="r"><b>{int(p.excess_failed_pickups)}</b></td><td><span className="m">{p.accounts}</span></td></tr>)}
      </Table>
    </Card>
  )
}

// ══ Standards & cost ════════════════════════════════════════════════════════
function Standards({ st, cost, ov, meta, F, open, setOpen }) {
  if (!st || !cost) return <Wait keys={['st', 'cost']} what="Standards and cost">Loading standards and cost…</Wait>
  const gi = (st.groups || []).map((g, i) => ({ g, i })).filter(({ g }) => (!F.pay || g.pay === F.pay) && (!F.zone || g.zone === F.zone))
  const grid = (st.grid || []).filter(r => !F.acct || r.code === F.acct)
  const lines = standardsLines(st, ov)
  const sc = b => (b === 'good' ? 'g' : b === 'replace' ? 'r' : 'a')
  const red = grid.flatMap(r => gi.filter(({ i }) => r.cells[i]?.band === 'replace').map(({ g, i }) => ({ r, g, c: r.cells[i] })))[0]
  // rate card vs invoices: one row per account (weighted over its contract lines)
  const tiers = cost.tiers?.contract_tiers || {}
  const byAcc = new Map()
  for (const x of cost.rate_vs_invoice || []) {
    const o = byAcc.get(x.account_code) || { ...x, n: 0, _l: 0, _c: 0, causes: [] }
    o.n += x.n; o._l += x.ledger_avg * x.n; o._c += x.contract_avg * x.n
    for (const c of x.causes || []) { const e = o.causes.find(y => y.cause === c.cause); if (e) e.n = Math.max(e.n, c.n); else o.causes.push({ ...c }) }
    byAcc.set(x.account_code, o)
  }
  const rate = [...byAcc.values()].map(o => ({ ...o, ledger_avg: o._l / o.n, contract_avg: o._c / o.n, gap_pct: o._l / o._c - 1, last_month: (ov.account_health || []).find(a => a.account_code === o.account_code)?.last_month }))
    .filter(o => !F.acct || o.account_code === F.acct).sort((a, b) => b.n - a.n)
  // volume discounts (pass-4c per-rule counting: Ready + Needs a courier OK, strong + mixed)
  const scope = (cost.tiers?.by_scope || []).find(s => s.scope === '(a)+(c) incl. held' && s.evidence === 'strong + mixed')
  const maxScope = (cost.tiers?.by_scope || []).filter(s => s.evidence === 'all').sort((a, b) => b.shadowfax_volume - a.shadowfax_volume)[0]
  const tierRows = [
    { name: 'Delhivery NDD', t: tiers.Delhivery?.discountPct, now: (cost.tiers.restated || []).find(r => r.tier_account === 'Delhivery NDD')?.Nov_volume, next: scope?.delhivery_ndd_volume, eff: scope?.tier_delhivery_ndd_pm, who: 'Delhivery' },
    { name: 'Shadowfax', t: tiers.Shadowfax?.discountPct, now: (cost.tiers.restated || []).find(r => r.tier_account === 'Shadowfax')?.Nov_volume, next: scope?.shadowfax_volume, eff: scope?.tier_shadowfax_pm, max: maxScope?.shadowfax_volume, who: 'Shadowfax' },
  ].filter(x => x.t && x.now != null)
  const endKey = c => c.days_left ?? (c.end ? daysBetween(meta.as_of, /^\d{4}-\d{2}$/.test(c.end) ? `${c.end}-01` : c.end) : 1e6)   // sort only; no day count shown without an exact date
  const contracts = (cost.contracts || []).slice().sort((a, b) => endKey(a) - endKey(b))
  const ermiss = (ov.elasticrun_min || []).filter(e => !e.meets_100_NDD_most_days).map(e => e.warehouse)
  const todo = c => {
    if (c.courier === 'ElasticRun' && c.days_left != null && c.days_left <= ALLOC_RULES.contractWarnDays) return `Renew${ermiss.length ? `; minimum already missed at ${ermiss.join(', ')}` : ''}`
    // inactive only from the job's flag (no shipment on any of its accounts in the 30 days before the as-of date), never by default
    if (c.active === false) return `Inactive${c.last_shipment ? ` since ${dayMonYear(c.last_shipment)}` : ''}: ${c.end ? 'decide renew or close' : 'decide keep or close'}`
    if (c.terms?.openIssue) return c.terms.openIssue.replace(/^confirm/, 'Confirm')
    return ''
  }
  return <>
    <Card title="How each courier measures up" sub={`the ${(st.groups || []).length} biggest parcel groups · COD on returns, prepaid on delivery time · 12 months`}
      tip="COD parcels are judged on return rate, prepaid parcels on delivery time (AWB to delivered, median). Green = good, grey = acceptable, red = replace, against the standard for that exact payment type, zone and weight. The standard comes from our own couriers: the best quarter is good, the worst quarter is replace."
      ctl={<Pop id="stexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export">
        <a role="button" tabIndex={0} onClick={() => { setOpen(null); downloadCSV('standards_all_groups.csv', st.all_groups || []) }}>↓ All {int((st.all_groups || []).length)} groups (CSV)</a>
        <a role="button" tabIndex={0} onClick={() => { setOpen(null); downloadCSV('standards_table.csv', st.thresholds || []) }}>↓ Standards table (CSV)</a>
      </Pop>}
      more={<><Legend /> · — = fewer than {st.min_parcels} parcels{red ? ` · e.g. ${shortName(red.r.name)} is red on ${red.g.pay} to ${red.g.zone_name}: ${red.g.pay === 'COD' ? `${pct(red.c.value)} of those parcels come back` : `${days(red.c.value)} to deliver`}.` : ''}</>}>
      <Table cols={[{ h: 'Courier account', w: '22%' }, ...gi.map(({ g }) => ({ w: `${78 / Math.max(1, gi.length)}%`, r: 1, h: <>{g.pay} · {g.zone_name}<span className="iv-sub">{g.band.replace('kg', ' kg')}</span></> }))]}>
        {grid.map(r => <tr key={r.code}><td><b>{r.name}</b></td>{gi.map(({ g, i }) => { const c = r.cells[i]; return <td key={i} className="r">{c ? <span className={`ca-sc ${sc(c.band)}`}>{g.pay === 'COD' ? pct(c.value) : days(c.value)}</span> : <span className="m">—</span>}</td> })}</tr>)}
      </Table>
    </Card>
    <Stands lines={lines} sub={`${meta.window.today.map(monShort).join('–').replace(/–.*–/, '–')} volume, 12-month rates`} />
    <Card title="Rate card vs courier invoices" sub="average cost per parcel · last 3 invoiced months"
      tip="Per parcel, all charges, last 3 invoiced months. Invoice = what the courier actually billed, from the courier invoice ledger. Rate card = what the signed rate sheet says for the same parcels (zone and weight)."
      ctl={<Pop id="rcexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export"><a role="button" tabIndex={0} onClick={() => { setOpen(null); downloadCSV('rate_vs_invoice_by_zone_weight.csv', cost.rate_detail || []) }}>↓ By zone and weight (CSV)</a></Pop>}
      more="Per account, last 3 invoiced months; zone × weight detail in Export">
      <Table cols={[{ h: 'Courier account', w: '20%' }, { h: 'Parcels invoiced', w: '11%', r: 1 }, { h: 'Rate card says', w: '11%', r: 1 }, { h: 'Invoice says', w: '11%', r: 1 }, { h: 'Difference', w: '10%', r: 1 }, { h: 'What it likely means', w: '37%' }]}>
        {rate.map(o => <tr key={o.account_code}><td><b>{o.display}</b></td><td className="r">{int(o.n)}</td><td className="r">{rupee1(o.contract_avg)}</td><td className="r">{rupee1(o.ledger_avg)}</td>
          <td className="r"><b className={o.gap_pct > ALLOC_RULES.rateGapFlag ? 'xg-red' : o.gap_pct < -0.02 ? 'ca-gd' : ''}>{o.gap_pct >= 0 ? '+' : ''}{(o.gap_pct * 100).toFixed(1)}%</b></td><td><span className="m">{rateCause(o, tiers)}</span></td></tr>)}
      </Table>
    </Card>
    <Card title="Volume discounts" sub="where we stand on each courier's discount steps" tip={`Some contracts give a discount once monthly parcels pass a threshold. Dark green = parcels in ${monYear(meta.window.last_month)}; light green = what the proposals (ready + needs a courier OK) would add.`}>
      <div className="ca-tis">
        {tierRows.map(x => {
          const top = x.t[x.t.length - 1][0] / 0.87
          const cur = x.t.filter(([v]) => x.now >= v).pop()
          const nxt = x.t.find(([v]) => x.now < v)
          const after = x.t.filter(([v]) => (x.next || 0) >= v).pop()
          return (
            <div className="ca-ti" key={x.name}>
              <div className="ca-th"><b>{x.name}</b>{cur ? <span className="ca-b g">Earning {cur[1]}%</span> : <span className="ca-b n">No discount yet</span>}<span className="sp" /><em>{int(x.now)} parcels in Nov{nxt ? ` · ${int(nxt[0] - x.now)} short of ${nxt[1]}%` : ''}</em></div>
              <div className="ca-tb"><i className="now" style={{ width: `${Math.min(100, (x.now / top) * 100).toFixed(1)}%` }} />{x.next > x.now && <i className="new" style={{ left: `${Math.min(100, (x.now / top) * 100).toFixed(1)}%`, width: `${Math.min(100 - (x.now / top) * 100, ((x.next - x.now) / top) * 100).toFixed(1)}%` }} />}
                {x.t.map(([v, p]) => <u key={v} style={{ left: `${((v / top) * 100).toFixed(1)}%` }}><em>{p}% from {int(v)}</em></u>)}</div>
              <div className="ca-tnote">{after && cur && after[1] > cur[1]
                ? <>If the ready changes and the ones that need {x.who}'s pickup OK go live, volume would pass {int(after[0])} and the discount would go from {cur[1]}% to {after[1]}%: about <b>{rs(x.eff)} a month</b> more saving.</>
                : <>The proposals add about {short(Math.max(0, (x.next || x.now) - x.now))} a month{nxt ? `, not enough for ${nxt[1]}%` : ''}{x.max && nxt && x.max < nxt[0] ? ` (all of them together: ${int(x.max)})` : ''}.{(ov.rate_flags || []).some(r => r.account_code === (x.who === 'Shadowfax' ? 'test' : 'Delhivery NDD') && (r.causes || []).some(c => /BEFORE the volume discount/.test(c.cause))) ? ` Check that the ${cur?.[1]}% is actually credited: invoices show the full rate.` : ''}</>}</div>
            </div>
          )
        })}
        {tiers.SkyAir && <div className="ca-tnote m" style={{ marginTop: 4 }}>Skye Air and Swift also have volume steps, but both are inactive (no parcels since {monShort(((ov.inactive || []).find(i => i.code === 'SKYE Air')?.last_shipment || '').slice(0, 7))} and {monShort(((ov.inactive || []).find(i => i.code === 'GoSwift Forward')?.last_shipment || '').slice(0, 7))}).</div>}
      </div>
    </Card>
    <Card title="Contracts" sub="from the signed agreements">
      <Table cols={[{ h: 'Courier', w: '12%' }, { h: 'Valid till', w: '12%' }, { h: 'Days left', w: '9%', r: 1 }, { h: 'Key terms', w: '40%' }, { h: 'To do', w: '27%' }]}>
        {contracts.map(c => { const td = todo(c); const monthOnly = c.end && !c.end_exact; return (
          <tr key={c.courier}><td><b>{c.courier}</b></td><td>{c.end ? (monthOnly ? <>{/^\d{4}-\d{2}$/.test(c.end) ? monYear(c.end) : c.end} <span className="m">(exact date not in contract)</span></> : dayMonYear(c.end)) : 'open-ended'}</td>
            <td className="r">{c.days_left != null ? <b className={c.days_left <= ALLOC_RULES.contractWarnDays ? 'xg-red' : ''}>{int(c.days_left)} days</b> : <span className="m">—</span>}</td>
            <td><span className="m">{contractTerms(c.terms)}</span></td><td>{td && <span className="ca-hold">{td}</span>}</td></tr>
        ) })}
      </Table>
    </Card>
  </>
}

function StandardsRev({ rr }) {
  if (!rr) return <Wait keys={['rr']} what="Return pickups">Loading…</Wait>
  return (
    <Card title="Return pickup standards" sub="by zone · good / replace lines from our own reverse couriers · 12 months">
      <Table cols={[{ h: 'Zone', w: '16%' }, { h: 'Picked up: good from', w: '14%', r: 1 }, { h: 'replace below', w: '14%', r: 1 }, { h: 'In 2 days: good from', w: '14%', r: 1 }, { h: 'Back in 5 days: good from', w: '14%', r: 1 }, { h: 'Time back: good up to', w: '14%', r: 1 }, { h: 'replace above', w: '14%', r: 1 }]}>
        {(rr.standards || []).map(s => <tr key={s.zone}><td><b>{s.zone}</b></td><td className="r">{pct0(s.pickup_success_pct_good_min)}</td><td className="r">{pct0(s.pickup_success_pct_replace_below)}</td><td className="r">{pct0(s.pickup_within_2d_pct_good_min)}</td><td className="r">{pct0(s.delivered_within_5d_of_pickup_pct_good_min)}</td><td className="r">{days(s.speed_mean_good_max)}</td><td className="r">{days(s.speed_mean_replace_above)}</td></tr>)}
      </Table>
    </Card>
  )
}

// ══ Account view ════════════════════════════════════════════════════════════
function Account({ acc, acct, ov, meta, rf }) {
  if (!acc) return <Wait keys={[`a:${acct}`]} what="The account">Loading the account…</Wait>
  const a = acc.account
  const lines = accountLines(acc, ov, rf?.rules || acc.rules)
  const pw = (acc.pickups_by_warehouse || []).filter(p => p.share > 0.001)
  const sdpW = (acc.sdp_by_warehouse || []).filter(s => s.picked_am > 1000).sort((x, y) => x.sdp_am - y.sdp_am)[0]
  const rules = (acc.rules || []).slice().sort((x, y) => (y.per_day || 0) - (x.per_day || 0))
  return <>
    <div className="card how9">
      <div className="h9">
        <div className="g9 on"><span className="hl">Parcels a month <Tip t={`Forward B2C AWBs in ${monYear(meta.window.last_month)}`} /></span><div className="bigv">{int(a.last_month)}</div>
          <span className="m">{monShort(meta.window.last_month)} · {serviceLabelOf(a.account_code, a.display)} · {int(a.pincodes_delivered)} pincodes delivered · picks up at {pw.filter(p => p.share >= 0.01).map(p => p.warehouse).join(', ')}</span></div>
        <div className="pc9 xu-mb">
          <div className="pc6h"><span className="hl">Pickups by warehouse · {meta.window.today.map(monShort).join('–').replace(/–.*–/, '–')}</span><b>{pw.length}</b></div>
          <div className="xc-sbar">{pw.map((p, i) => <i key={p.warehouse} style={{ width: `${(p.share * 100).toFixed(2)}%`, background: MIX_COL[i] }} title={p.warehouse} />)}</div>
          {pw.map((p, i) => <div className="xu-mr" key={p.warehouse}><span><i style={{ background: MIX_COL[i] }} />{p.warehouse}</span><b>{pct(p.share)}</b></div>)}
        </div>
      </div>
      <div className="xg-kh">Against the standard</div>
      <div className="k9row">
        <K l="COD returns" tip="Observed vs expected for its own zone × weight mix" v={a.COD_resolved > 300 ? pct(a.COD_rto_pct) : '—'} f={a.COD_resolved > 300 ? `expected ${pct(a.COD_rto_expected_for_its_mix)}` : 'too few COD parcels'} />
        <K l="Speed" tip="AWB created → delivered, median, prepaid" v={days(a.Prepaid_speed_p50)} f="AWB → delivered, prepaid" />
        <K l="Same-day pickup" tip="Picked up on the AWB date, AWBs created before noon" v={pct0(a.Prepaid_same_day_pickup_am_pct)} f={`before 12:00${sdpW ? ` · ${sdpW.facility} ${pct0(sdpW.sdp_am)}` : ''}`} />
        <K l="FASR" tip="First-attempt delivery success, COD" v={a.COD_resolved > 300 ? pct0(a.COD_fasr) : '—'} f="COD first attempt" />
        <K l="Lost / damaged" tip="Lost or damaged ÷ resolved, prepaid" v={pct(a.Prepaid_lost_pct, 2)} f="prepaid" />
      </div>
    </div>
    <Card title="Parcels a month" sub={`under this account name in ClickPost${Object.entries(a.months || {}).find(([, v]) => v > 0) ? ` · tracked from ${monYear(Object.entries(a.months).find(([, v]) => v > 0)[0])}` : ''}`}><MonthBars months={a.months} dataTime={meta?.data_time} /></Card>
    <Stands lines={lines} sub="12 months" />
    <Card title="Changes that would give it more parcels" sub={`${rules.length} proposal${rules.length === 1 ? '' : 's'} · effects per month`}>
      <Table cols={[{ h: 'Change', w: '52%' }, { h: 'Parcels a day', w: '11%', r: 1 }, { h: 'Returns / mo', w: '11%', r: 1 }, { h: 'How sure', w: '10%' }, { h: 'Status', w: '16%' }]}>
        {rules.map(r => { const s = ruleStatus(r, meta); return <tr key={r.id}><td><Rich text={changeText(r, meta)} /></td><td className="r">+{int(r.per_day)}</td><td className="r">{r.rto_pm < 0 ? <b className="ca-gd">{signedInt(r.rto_pm)}</b> : signedInt(r.rto_pm)}</td><td><span className={`ca-b ${sureClass(r.sure)}`}>{r.sure}</span></td><td><span className={`ca-b ${s.c}`}>{s.t}</span></td></tr> })}
        {!rules.length && <tr><td colSpan={5}><span className="m">No proposal moves parcels to this account.</span></td></tr>}
      </Table>
    </Card>
  </>
}
function AccountExport({ d, acct, meta, open, setOpen }) {
  const acc = d[`a:${acct}`]
  return (
    <Pop id="acexp" open={open} setOpen={setOpen} icon="down" label="Export" title="Export">
      <a role="button" tabIndex={0} onClick={() => { setOpen(null); if (acc) exportReviewPack(acc, meta) }}>↓ Courier review pack (CSV)</a>
      <a role="button" tabIndex={0} onClick={() => { setOpen(null); if (acc) downloadCSV(`account_${acct}_cells.csv`, acc.cells || []) }}>↓ Account data (CSV)</a>
    </Pop>
  )
}

// ── exports ──────────────────────────────────────────────────────────────────
function exportClickPost(rf, meta, pick, tag) {
  if (!rf) return
  const rows = clickpostRows(rf.rules.filter(pick))
  downloadCSV(`clickpost_rules_${tag}_${meta.publish_date}.csv`, rows, ['order', 'rule_name', 'warehouse', 'delivery_type', 'pickup_pincodes', 'weight_max_g', 'channel_exclusions', 'P1', 'P2', 'P3', 'P4', 'pincode_count', 'drop_pincodes'])
}
function exportProposals(rf, meta) {
  const rows = rf.rules.map(r => ({
    list: r.list, list_order: r.list_order, week: r.week || '', status: ruleStatus(r, meta).t, rule_name: r.id, change: changeText(r, meta).replace(/\*\*/g, ''),
    warehouse: r.warehouse, zones: zoneText(meta, r.zones), weight: r.weight_label, pincode_count: r.pincode_count, account: r.new_account, from_account: r.from_account,
    per_day: r.per_day, moved_pm: r.moved_pm, returns_pm: r.rto_pm, days_per_parcel: r.days_per_parcel, cost_pm: r.cost_pm, how_sure: r.sure, watch: watchText(r),
    hold_reason: r.hold_reason || '', guards: (r.guards || []).map(g => g.rule_name).join(' | '), condition: ruleCondition(r), P: (r.P || []).map(p => `P${p.p} ${p.code}`).join('; '),
  }))
  downloadCSV(`courier_proposals_all_${meta.publish_date}.csv`, rows)
}
function exportReadiness(rf) {
  if (!rf?.readiness_notes?.length) return
  const text = rf.readiness_notes.map(n => n.text).join('\n\n---\n\n')
  download('courier_readiness_notes.md', text, 'text/markdown;charset=utf-8')
}
function exportUndo(rf) {
  const rows = [...(rf.before_state?.week1 || []), ...(rf.before_state?.week2 || [])]
  downloadCSV('undo_list_todays_rules.csv', rows)
}
function exportReviewPack(acc, meta) {
  const a = acc.account
  const rows = [
    ...Object.entries(a).filter(([, v]) => typeof v !== 'object').map(([k, v]) => ({ section: 'summary', item: k, value: v })),
    ...Object.entries(a.std_raw || {}).map(([k, v]) => ({ section: 'vs standard (good / acceptable / replace)', item: k, value: v })),
    ...(acc.sdp_by_warehouse || []).map(s => ({ section: 'same-day pickup by warehouse', item: s.facility, value: pct0(s.sdp_am) })),
    ...(acc.cells || []).map(c => ({ section: 'by payment × zone × weight', item: `${c.pay} ${meta.zone_names[c.zone] || c.zone} ${c.band}`, value: `returns ${pct(c.rto_pct)} · speed ${days(c.speed_p50)} · FASR ${pct0(c.fasr)} · parcels ${c.shipments}` })),
    ...(acc.worst_pincodes || []).map(p => ({ section: 'worst pincodes', item: `${p.pin} ${p.city}`, value: `${p.pay} ${p.problem}: ${pct(p.rto_pct)} vs ${pct(p.expected_rto_pct)} expected · ${p.shipments} parcels` })),
    ...(acc.rules || []).map(r => ({ section: 'proposals giving it parcels', item: changeText(r, meta).replace(/\*\*/g, ''), value: `${r.per_day}/day · returns ${r.rto_pm}/mo · ${r.sure}` })),
    ...(acc.rate || []).map(r => ({ section: 'rate card vs invoice', item: r.acct, value: `card ₹${r.contract_avg?.toFixed(1)} · invoice ₹${r.ledger_avg?.toFixed(1)} · ${(r.gap_pct * 100).toFixed(1)}%` })),
  ]
  downloadCSV(`courier_review_pack_${a.account_code.replace(/[^A-Za-z0-9]+/g, '_')}_${meta.publish_date}.csv`, rows, ['section', 'item', 'value'])
}
async function exportAll(d, meta) {
  const ov = d.ov
  const rf = d.rf || await loadAlloc('rules_fwd.json')
  const ps = d.ps || await loadAlloc('pincodes_summary.json')
  const cost = d.cost || await loadAlloc('cost.json')
  downloadCSV(`alloc_account_health_${meta.publish_date}.csv`, (ov.account_health || []).map(flatAcct))
  exportProposals(rf, meta)
  downloadCSV(`alloc_far_warehouse_sets_${meta.publish_date}.csv`, (ps.far_sets || []).map(f => ({ ...f, pins: (f.pins || []).join(',') })))
  downloadCSV(`alloc_rate_vs_invoice_${meta.publish_date}.csv`, cost.rate_detail || [])
}
