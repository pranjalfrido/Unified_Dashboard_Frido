// Courier allocation phone view: the full-screen "Show all" lists (search + sort), one config per list kind.
import FullScreenList from '../../responsive/FullScreenList.jsx'
import { int, pct0, days } from '../allocData.js'
import { ruleTitle, ruleFromTo, ruleSearchText, chipFilter, ruleOk, accountRows, rateRows, fmtCount, fmtRsSigned, revTitle, stdRow, ruleEffect, alertRows, sortedContracts } from '../allocMobileModel.js'
import { RuleRow, RevRuleRow } from './RulesM.jsx'
import { AlertRow, HealthRow, RevAcctRow } from './OverviewM.jsx'
import { SetRow, FarRow, RevPinRow } from './PincodesM.jsx'
import { MeasureRow, RateRow, ContractRow } from './StandardsM.jsx'

const S = (key, label, value, format) => ({ key, label, value, format: format || (it => String(value(it) ?? '—')) })

export default function AllocList({ list, onClose, ctx }) {
  if (!list) return null
  const { d, ov, meta, F, openRule, openRevRule, openAcct, openContract } = ctx
  const k = list.kind, arg = list.arg
  const base = { open: true, onClose, noun: 'items', searchText: x => JSON.stringify(x).slice(0, 600) }
  const row = (fn) => (it, i, sk) => fn(it, i, sk)
  if (k === 'alerts') {
    const items = alertRows(ov, meta, d.rf).map((a, i) => ({ ...a, _i: i })).filter(a => arg === 'all' || !arg || a.sev === arg)
    return <FullScreenList {...base} title="Alerts" noun="alerts" items={items} sorts={[S('u', 'Most urgent', a => -a._i, () => 'urgent')]} name={a => a.key} searchText={a => `${a.text} ${a.act}`}
      renderRow={row(a => <AlertRow a={a} last={false} />)} />
  }
  if (k === 'accounts') {
    const items = accountRows(ov, F)
    return <FullScreenList {...base} title="Account health" noun="accounts" items={items} name={r => r.a.account_code} searchText={r => r.a.display}
      sorts={[S('p', 'Parcels', r => r.a.last_month, r => fmtCount(r.a.last_month)), S('c', 'COD returns', r => r.a.COD_rto_pct, r => (r.a.COD_resolved > 300 ? `${(r.a.COD_rto_pct * 100).toFixed(1)}%` : '—'))]}
      renderRow={row(r => <HealthRow r={r} max={Math.max(...items.map(x => x.share))} last={false} onOpen={ov.account_files?.[r.a.account_code] ? () => { onClose(); openAcct(r.a.account_code) } : undefined} />)} />
  }
  if (k === 'rules') {
    const ok = ruleOk(F)
    const items = chipFilter((d.rf?.rules || []).filter(r => r.list === arg.src && ok(r)), arg.chip)
    return <FullScreenList {...base} title={arg.src === 'c' ? 'Needs a courier OK first' : 'Proposed rules'} noun="rules" items={items} name={r => r.id} searchText={r => ruleSearchText(r, meta)}
      sorts={[S('r', 'Returns', r => -(r.rto_pm || 0), r => ruleEffect(r).text), S('c', 'Cost saved', r => -(r.cost_pm || 0), r => fmtRsSigned(r.cost_pm)), S('p', 'Parcels', r => r.moved_pm, r => fmtCount(r.moved_pm))]}
      renderRow={row(r => <RuleRow r={r} last={false} onClick={() => openRule(r)} />)} />
  }
  if (k === 'acctRules') {
    return <FullScreenList {...base} title="Rules" noun="rules" items={arg} name={r => r.id} searchText={r => `${ruleTitle(r, meta)} ${ruleFromTo(r, meta)}`}
      sorts={[S('p', 'Parcels', r => r.moved_pm, r => fmtCount(r.moved_pm)), S('r', 'Returns', r => -(r.rto_pm || 0), r => ruleEffect(r).text)]}
      renderRow={row(r => <RuleRow r={r} last={false} onClick={() => openRule(d.rf?.rules?.find(x => x.id === r.id) || r)} />)} />
  }
  if (k === 'revRules') {
    const items = d.rr?.rules || []
    return <FullScreenList {...base} title="Return pickups (reverse)" noun="proposals" items={items} name={r => r.id} searchText={r => `${revTitle(r, meta)} ${r.new_name} ${r.today_name}`}
      sorts={[S('p', 'Pincodes', r => r.pincode_count, r => int(r.pincode_count)), S('r', 'Returns', r => r.returns_pm || 0, r => fmtCount(r.returns_pm))]}
      renderRow={row(r => <RevRuleRow r={r} last={false} onClick={() => openRevRule(r)} />)} />
  }
  if (k === 'revAccounts') {
    const items = (d.rr?.account_health || []).filter(a => a.active)
    return <FullScreenList {...base} title="Return pickup accounts" noun="accounts" items={items} name={a => a.account_code} searchText={a => a.display}
      sorts={[S('p', 'Pickups', a => a.shipments, a => fmtCount(a.shipments)), S('u', 'Picked up', a => a.pickup_success_pct, a => pct0(a.pickup_success_pct)), S('t', 'Time back', a => -a.speed_mean, a => days(a.speed_mean))]}
      renderRow={row(a => <RevAcctRow a={a} last={false} />)} />
  }
  if (k === 'revPins') {
    const items = d.rr?.customer_pincodes_top || []
    return <FullScreenList {...base} title="Return pickups that fail most" noun="pincodes" items={items} name={p => String(p.customer_pincode)} searchText={p => `${p.customer_pincode} ${p.customer_city}`}
      sorts={[S('e', 'Extra failed', p => p.excess_failed_pickups, p => fmtCount(p.excess_failed_pickups)), S('s', 'Pickups', p => p.shipments, p => fmtCount(p.shipments))]}
      renderRow={row(p => <RevPinRow p={p} last={false} />)} />
  }
  if (k === 'sets') {
    const items = (d.ps?.courier_sets || []).filter(s => (!F.wh || s.pickup_facility === F.wh) && (!F.pay || s.pay === F.pay) && (!F.acct || s.to_account_code === F.acct || s.from_account_code === F.acct))
    return <FullScreenList {...base} title="Better with another courier" noun="groups" items={items} name={s => `${s.pickup_facility}-${s.to}-${s.pay}-${s.problem}`} searchText={s => `${s.pickup_facility} ${s.from} ${s.to} ${s.pay}`}
      sorts={[S('r', 'Returns', s => -(s.expected_rto_change_per_month || 0), s => `${(s.expected_rto_change_per_month ?? 0).toFixed(1)}`), S('p', 'Pincodes', s => s.pincode_count, s => int(s.pincode_count))]}
      renderRow={row(s => <SetRow s={s} last={false} />)} />
  }
  if (k === 'far') {
    const items = (d.ps?.far_sets || []).filter(f => (!F.wh || f.from === F.wh || f.nearest === F.wh) && (!F.pay || f.pay === F.pay))
    return <FullScreenList {...base} title="Shipped from the wrong warehouse" noun="groups" items={items} name={f => `${f.from}-${f.nearest}-${f.pay}-${f.problem}`} searchText={f => `${f.from} ${f.nearest} ${f.pay}`}
      sorts={[S('e', 'Extra returns', f => f.excess_rto_vs_near_12m, f => fmtCount(f.excess_rto_vs_near_12m)), S('p', 'Parcels', f => f.far_shipments_per_month_SepNov, f => fmtCount(f.far_shipments_per_month_SepNov))]}
      renderRow={row(f => <FarRow f={f} last={false} />)} />
  }
  if (k === 'measure') {
    const items = accountRows(ov, F)
    return <FullScreenList {...base} title="How each courier measures up" noun="accounts" items={items} name={r => r.a.account_code} searchText={r => r.a.display}
      sorts={[S('p', 'Parcels', r => r.a.last_month, r => fmtCount(r.a.last_month)), S('x', 'Share to replace', r => (stdRow(r.a, arg).std?.replace ?? null), r => { const v = stdRow(r.a, arg).std?.replace; return v == null ? '—' : pct0(v) })]}
      renderRow={row(r => <MeasureRow r={r} metric={arg} last={false} />)} />
  }
  if (k === 'rate') {
    const items = rateRows(d.cost, ov, F)
    return <FullScreenList {...base} title="Rate card vs courier invoices" noun="accounts" items={items} name={o => o.account_code} searchText={o => o.display}
      sorts={[S('n', 'Parcels invoiced', o => o.n, o => fmtCount(o.n)), S('g', 'Difference', o => o.gap_pct, o => `${(o.gap_pct * 100).toFixed(1)}%`)]}
      renderRow={row(o => <RateRow o={o} last={false} />)} />
  }
  if (k === 'contracts') {
    const items = sortedContracts(d.cost, meta)
    return <FullScreenList {...base} title="Contracts" noun="couriers" items={items} name={c => c.courier} searchText={c => c.courier}
      sorts={[S('e', 'Ends soonest', c => -(c.days_left ?? 1e6), c => (c.days_left != null ? `${c.days_left} d` : '—'))]}
      renderRow={row(c => <ContractRow c={c} last={false} onClick={() => openContract(c)} />)} />
  }
  return null
}
