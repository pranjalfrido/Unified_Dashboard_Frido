// Courier allocation, phone / tablet (< 1024 px). Built from docs/responsive/courier_alloc_handoff/ (prompt + mockup).
// Read-only, same files and same numbers as CourierAllocDesktop.jsx (public/alloc/*.json, no API calls). The shared phone kit does the
// layout; the views are in ./mobile/. Routed from CourierAllocationPage below 1024 px.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MobilePageHeader from '../responsive/MobilePageHeader.jsx'
import HeaderFilterButton from '../responsive/HeaderFilterButton.jsx'
import FilterSheet from '../responsive/FilterSheet.jsx'
import BottomSheet from '../responsive/BottomSheet.jsx'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import { MSkeletonStack } from '../shell/Skeleton.jsx'
import { C } from '../utils.js'
import { loadAlloc, downloadCSV, dataTimeText, dowDayMon, monYear, dayMonYear, windowChipText, BANDS, nameOf, daysBetween } from './allocData.js'
import { ruleStatus, changeText } from './allocInsightRules.js'
import { NO_FILTERS, winLabel } from './allocMobileModel.js'
import { AllocCtx, M } from './mobile/ctx.js'
import { OverviewFwd, OverviewRev } from './mobile/OverviewM.jsx'
import { RulesFwd, RulesRev, RevRuleSheet } from './mobile/RulesM.jsx'
import { PincodesFwd, PincodesRev } from './mobile/PincodesM.jsx'
import { StandardsFwd, StandardsRev, ContractSheet } from './mobile/StandardsM.jsx'
import AccountView from './mobile/AccountM.jsx'
import RuleSheet from './mobile/RuleSheet.jsx'
import AllocList from './mobile/Lists.jsx'
import { watchAccount, backFromAccount, afterListClosed } from './allocHistory.js'
import { usePublishActions } from '../actions/useActions.js'
import { buildAllocActions } from './allocActionRules.js'
import { usePhoneHeaderExtras } from '../shell/phoneHeaderExtras.js'

const VIEW_KEY = 'ca.mview'
const readView = () => { try { return JSON.parse(sessionStorage.getItem(VIEW_KEY) || '{}') } catch { return {} } }
const TABS = [{ id: 'overview', label: 'Overview' }, { id: 'rules', label: 'Rules' }, { id: 'pincodes', label: 'Pincodes' }, { id: 'standards', label: 'Standards' }]
const CHIPS = [{ id: 'fwd', label: 'Forward' }, { id: 'rev', label: 'Return pickups' }]
const FLABEL = { wh: 'Warehouse', pay: 'Payment', zone: 'Zone', band: 'Weight', acct: 'Account', sure: 'How sure' }

const flatAcct = a => { const o = { ...a }; delete o.months; delete o.std; Object.entries(a.std_raw || {}).forEach(([k, v]) => { o[`std_${k}`] = v }); delete o.std_raw; Object.entries(a.months || {}).forEach(([m, v]) => { o[`m_${m}`] = v }); return o }
async function exportAll(d, meta) {
  const rf = d.rf || await loadAlloc('rules_fwd.json')
  const ps = d.ps || await loadAlloc('pincodes_summary.json')
  const cost = d.cost || await loadAlloc('cost.json')
  downloadCSV(`alloc_account_health_${meta.publish_date}.csv`, (d.ov.account_health || []).map(flatAcct))
  downloadCSV(`courier_proposals_all_${meta.publish_date}.csv`, rf.rules.map(r => ({ list: r.list, status: ruleStatus(r, meta).t, rule_name: r.id, change: changeText(r, meta).replace(/\*\*/g, ''), warehouse: r.warehouse, weight: r.weight_label, pincode_count: r.pincode_count, per_day: r.per_day, moved_pm: r.moved_pm, returns_pm: r.rto_pm, cost_pm: r.cost_pm, how_sure: r.sure })))
  downloadCSV(`alloc_far_warehouse_sets_${meta.publish_date}.csv`, (ps.far_sets || []).map(f => ({ ...f, pins: (f.pins || []).join(',') })))
  downloadCSV(`alloc_rate_vs_invoice_${meta.publish_date}.csv`, cost.rate_detail || [])
}

export default function CourierAllocMobile() {
  const bp = useBreakpoint()
  const layout = bp.width >= 768 && !bp.isPhoneLandscape ? 'tablet' : 'phone'
  const [tab, setTab] = useState(() => readView().tab || 'overview')
  const [acct, setAcct] = useState(() => readView().acct || null)
  const [dir, setDir] = useState(() => readView().dir || 'fwd')
  useEffect(() => { try { sessionStorage.setItem(VIEW_KEY, JSON.stringify({ tab, acct, dir })) } catch { /* private mode */ } }, [tab, acct, dir])
  const [F, setF] = useState(NO_FILTERS)
  const [d, setD] = useState({})
  const [err, setErr] = useState(null)
  const [errs, setErrs] = useState({})
  const [tick, setTick] = useState(0)
  const [filterOpen, setFilterOpen] = useState(false)
  const [winOpen, setWinOpen] = useState(false)
  const [rule, setRule] = useState(null)
  const [revRule, setRevRule] = useState(null)
  const [contract, setContract] = useState(null)
  const [list, setList] = useState(null)
  const scroller = useRef(null)

  const fail = useCallback((key, e) => setErrs(p => ({ ...p, [key]: e.message })), [])
  const retry = useCallback(keys => { setErrs(p => { const n = { ...p }; keys.forEach(k => { delete n[k] }); return n }); setTick(t => t + 1) }, [])
  const get = useCallback((key, file) => {
    if (d[key] || errs[key]) return
    loadAlloc(file).then(v => setD(p => ({ ...p, [key]: v }))).catch(e => fail(key, e))
  }, [d, errs, fail])

  useEffect(() => {
    Promise.all([loadAlloc('meta.json'), loadAlloc('overview.json')]).then(([meta, ov]) => {
      setD(p => ({ ...p, meta, ov }))
      loadAlloc('rules_fwd.json').then(rf => setD(p => ({ ...p, rf }))).catch(e => fail('rf', e))
    }).catch(e => setErr(e.message))
  }, [tick, fail])
  useEffect(() => {
    if (!d.meta) return
    const t = acct ? 'account' : tab
    if (t === 'rules') { get('rf', 'rules_fwd.json'); get('rr', 'rules_rev.json') }
    if (t === 'pincodes') { get('ps', 'pincodes_summary.json'); get('rf', 'rules_fwd.json'); if (dir === 'rev') get('rr', 'rules_rev.json') }
    if (t === 'standards') { get('cost', 'cost.json'); if (dir === 'rev') get('rr', 'rules_rev.json') }
    if (t === 'overview') { get('cost', 'cost.json'); if (dir === 'rev') get('rr', 'rules_rev.json') }
    if (t === 'account') {
      const f = d.ov?.account_files?.[acct]
      if (f && !d[`a:${acct}`] && !errs[`a:${acct}`]) loadAlloc(`accounts/${f}.json`).then(v => setD(p => ({ ...p, [`a:${acct}`]: v }))).catch(e => fail(`a:${acct}`, e))
      get('cost', 'cost.json'); get('rf', 'rules_fwd.json')
    }
  }, [tab, acct, dir, d, get, tick, errs, fail])

  const meta = d.meta, ov = d.ov
  const actions = useMemo(() => buildAllocActions(ov, meta, d.rf?.rules), [ov, meta, d.rf])
  usePublishActions('courier-allocation', actions, meta ? `12 months to ${monYear(meta.window.last_month)}` : '')
  const toTop = () => scroller.current?.scrollTo?.({ top: 0 })
  const goTab = useCallback(t => { setTab(t); setAcct(null); toTop() }, [])
  const openAcct = useCallback(code => afterListClosed(() => { setAcct(code); toTop() }), [])
  const hasAcct = !!acct
  // Back from the Account view returns to the screen it was opened from (history entry pushed on open).
  useEffect(() => { if (!hasAcct) return undefined; return watchAccount(() => { setAcct(null); scroller.current?.scrollTo?.({ top: 0 }) }) }, [hasAcct])
  const extras = usePhoneHeaderExtras()
  const logiTabs = extras?.logisticsTabs?.tabs
  const openList = useCallback((kind, arg) => setList({ kind, arg }), [])

  const warehouses = useMemo(() => (ov ? [...new Set((ov.sdp || []).map(s => s.facility))].filter(w => w && w !== 'Other').sort() : []), [ov])
  const actives = useMemo(() => (ov?.account_health || []).filter(a => a.active), [ov])
  const nFilters = Object.values(F).filter(Boolean).length

  const head = { title: 'Courier allocation', ...(logiTabs?.length > 1 ? { subTabs: logiTabs, activeSub: 'courier-allocation', onSub: extras.logisticsTabs.onSub } : {}) }
  if (err && !meta) {
    return <div className="ca-m" style={rootStyle}><MobilePageHeader {...head} sub="B2C · ClickPost · 12 months" /><div style={{ padding: 12 }}><MSkeletonStack error={err} retry={() => { setErr(null); setTick(t => t + 1) }} /></div></div>
  }
  if (!meta || !ov) {
    return <div className="ca-m" style={rootStyle}><MobilePageHeader {...head} sub="B2C · ClickPost · 12 months" /><div style={{ padding: 12 }}><MSkeletonStack kind="dash" label="Loading courier allocation" /></div></div>
  }

  const fshow = (k, v) => (k === 'zone' ? (meta.zone_names[v] || v) : k === 'band' ? (BANDS.find(b => b[0] === v)?.[1] || v) : k === 'acct' ? (actives.find(a => a.account_code === v)?.display || v) : v)
  const setOne = (k, v) => setF(p => ({ ...p, [k]: v }))
  const pick = (key, label, noun, options, extra = {}) => ({ key, label, noun, multi: false, options, set: !!F[key], summary: F[key] ? fshow(key, F[key]) : 'All', selected: F[key] ? [F[key]] : [], onApply: v => setOne(key, v[0] || ''), ...extra })
  const filterRows = [
    pick('wh', 'Warehouse', 'warehouses', warehouses.map(w => ({ value: w, label: w }))),
    pick('acct', 'Account', 'accounts', actives.map(a => ({ value: a.account_code, label: a.display }))),
    pick('zone', 'Zone', 'zones', Object.entries(meta.zone_names).map(([k, v]) => ({ value: k, label: v }))),
    { key: 'pay', label: 'Payment', toggle: [{ id: '', label: 'Both' }, { id: 'COD', label: 'COD' }, { id: 'Prepaid', label: 'Prepaid' }], value: F.pay, onChange: v => setOne('pay', v) },
    pick('band', 'Weight', 'weights', BANDS.map(b => ({ value: b[0], label: b[1] }))),
    { key: 'sure', label: 'How sure', toggle: [{ id: '', label: 'All' }, { id: 'High', label: 'High' }, { id: 'Medium', label: 'Medium' }, { id: 'Low', label: 'Low' }], value: F.sure, onChange: v => setOne('sure', v) },
  ]
  const strip = nFilters ? { items: Object.keys(FLABEL).filter(k => F[k]).map(k => ({ key: k, label: FLABEL[k], text: fshow(k, F[k]) })), onRemove: k => setOne(k, ''), onClear: () => setF(NO_FILTERS) } : undefined

  const late = daysBetween(meta.next_publish, new Date().toISOString().slice(0, 10)) > 1
  const statusLine = `Data to ${dataTimeText(meta.data_time)} · published ${dowDayMon(meta.publish_date)} · next publish ${dowDayMon(meta.next_publish)}${late ? ' (overdue: showing last week)' : ''}`
  const baseMenu = [
    { id: 'export', group: 'Export', label: 'All data (CSV files)', onSelect: () => exportAll(d, meta) },
    { id: 'window', label: 'Data window', onSelect: () => setWinOpen(true) },
  ]
  const acc = acct ? { row: (ov.account_health || []).find(a => a.account_code === acct) } : null
  const accData = acct ? d[`a:${acct}`] : null
  const ctx = {
    d, errs, retry, ov, meta, F, rf: d.rf, actions, warehouses, layout,
    openRule: r => setRule(r), openRevRule: r => setRevRule(r), openAcct, openContract: c => setContract(c), openList, goTab,
  }

  const header = acct
    ? <MobilePageHeader onBack={() => backFromAccount(() => { setAcct(null); toTop() })} backLabel="Courier allocation" title={acc?.row?.display || nameOf(meta, acct)} sub={`Account · Forward · 12 months`} stacked
        notifications={extras?.notifications} menu={{ title: 'Account', items: [...(extras?.liveItem ? [extras.liveItem] : []), { id: 'cells', group: 'Export', label: 'Account data (CSV)', onSelect: () => accData && downloadCSV(`account_${acct}_cells.csv`, accData.cells || []) }] }} />
    : <MobilePageHeader title="Courier allocation" sub={windowChipText(meta)} stacked
        filter={<HeaderFilterButton count={nFilters} onClick={() => setFilterOpen(true)} label="Filters" />}
        notifications={extras?.notifications} menu={{ title: 'Courier allocation', note: statusLine, items: [...baseMenu, ...(extras?.liveItem ? [extras.liveItem] : [])] }}
        chips={CHIPS} activeChip={dir} onChip={id => { setDir(id); toTop() }}
        {...(logiTabs?.length > 1
          ? { subTabs: logiTabs, activeSub: 'courier-allocation', onSub: extras.logisticsTabs.onSub, subTabs2: TABS, activeSub2: tab, onSub2: goTab }
          : { subTabs: TABS, activeSub: tab, onSub: goTab })} strip={strip} />

  return (
    <AllocCtx.Provider value={ctx}>
      <div className="ca-m" style={rootStyle}>
        
        {header}
        <div ref={scroller} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', padding: '10px max(12px, var(--safe-right)) calc(20px + var(--safe-bottom)) max(12px, var(--safe-left))' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {acct ? <AccountView acct={acct} />
              : tab === 'overview' ? (dir === 'fwd' ? <OverviewFwd /> : <OverviewRev />)
                : tab === 'rules' ? (dir === 'fwd' ? <RulesFwd /> : <RulesRev />)
                  : tab === 'pincodes' ? (dir === 'fwd' ? <PincodesFwd /> : <PincodesRev />)
                    : (dir === 'fwd' ? <StandardsFwd /> : <StandardsRev />)}
          </div>
        </div>
        <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Filters" rows={filterRows} onReset={() => setF(NO_FILTERS)} />
        {winOpen && <BottomSheet open onClose={() => setWinOpen(false)} title="Data window" subtitle={statusLine}>
          <p style={{ fontSize: 13, lineHeight: 1.5, margin: 0 }}>Rates use the last 12 full months ({monYear(meta.window.start.slice(0, 7))} – {monYear(meta.window.end.slice(0, 7))}). "Today" = {winLabel(meta)}. Active = shipped since {dayMonYear(meta.window.active_since)}.</p>
          <p style={{ fontSize: 12, color: M.muted, margin: '8px 0 0' }}>Data: {meta.data_label} · built {dataTimeText(meta.generated_at.replace('T', ' '))} · new rules are published every Monday.</p>
        </BottomSheet>}
        {rule && <RuleSheet r={rule} meta={meta} onClose={() => setRule(null)} />}
        {revRule && <RevRuleSheet r={revRule} meta={meta} onClose={() => setRevRule(null)} />}
        {contract && <ContractSheet c={contract} ov={ov} meta={meta} onClose={() => setContract(null)} />}
        <AllocList list={list} onClose={() => setList(null)} ctx={ctx} />
      </div>
    </AllocCtx.Provider>
  )
}
const rootStyle = { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: C.m.bg, paddingTop: 'var(--safe-top)' }
