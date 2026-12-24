// Courier allocation phone view: one courier account (full screen, ‹ back).
import MasterTrendCard from '../../responsive/MasterTrendCard.jsx'
import { serviceLabelOf } from '../../logistics/courierMap.js'
import { pct, pct0, days, monYear, nameOf } from '../allocData.js'
import { accountBars, fmtCount, fmtUnit, accountCost, accountDelta, awayRules } from '../allocMobileModel.js'
import { Card, ShowAllButton } from '../../responsive/CardKit.jsx'
import { Slot, MonthBars, CardCount, Empty } from './Parts.jsx'
import { M, useAlloc } from './ctx.js'
import { RuleRow } from './RulesM.jsx'

export default function AccountView({ acct }) {
  const { d, ov, meta, layout } = useAlloc()
  return (
    <>
      <Slot keys={[`a:${acct}`, 'cost']} shape="hero" label="Loading the account" height={400}>
        <Master acc={d[`a:${acct}`]} cost={d.cost} ov={ov} meta={meta} layout={layout} />
      </Slot>
      <Slot keys={[`a:${acct}`]} shape="list" rows={3} label="Loading the account" height={220}><MoreParcels acc={d[`a:${acct}`]} /></Slot>
      <Slot keys={['rf']} shape="list" rows={3} label="Loading rule proposals" height={220}><MovingAway acct={acct} /></Slot>
    </>
  )
}

function Master({ acc, cost, ov, meta, layout }) {
  const a = acc.account
  const dl = accountDelta(a, meta)
  const first = Object.entries(a.months || {}).find(([, v]) => v > 0)
  const share = (ov.headline?.mix || []).find(m => m.code === a.account_code)?.share
  const c = accountCost(cost, a.account_code)
  const metrics = [
    { key: 'pm', label: 'Parcels a month', value: fmtCount(a.last_month),
      deltaText: dl ? `${dl.delta < 0 ? '▼' : '▲'} ${Math.abs(dl.delta).toFixed(1)}%` : undefined, deltaColor: dl ? (dl.delta < 0 ? M.down : M.up) : undefined, deltaTextSuffix: dl ? ` vs ${monYear(dl.prev).slice(0, 3)}` : undefined,
      sub: `${share != null ? `${pct0(share)} of forward parcels` : `${serviceLabelOf(a.account_code, a.display)}`}${first ? ` · tracked from ${monYear(first[0])}` : ''}`, def: `Forward B2C AWBs in ${monYear(meta.window.last_month)}` },
    { key: 'cod', label: 'COD returns', value: a.COD_resolved > 300 ? pct(a.COD_rto_pct) : '—', def: `Observed vs expected for its own zone × weight mix${a.COD_resolved > 300 ? `: expected ${pct(a.COD_rto_expected_for_its_mix)}` : ''}` },
    { key: 'dt', label: 'Delivery time', value: days(a.Prepaid_speed_p50), def: 'AWB created → delivered, median, prepaid' },
    { key: 'sdp', label: 'Same-day pickup', value: pct0(a.Prepaid_same_day_pickup_am_pct), def: 'Picked up on the AWB date, AWBs created before noon' },
    c != null ? { key: 'cost', label: 'Cost / parcel', value: fmtUnit(c), def: 'Average invoiced cost per parcel, all charges, last 3 invoiced months' }
      : { key: 'fasr', label: 'First attempt', value: a.COD_resolved > 300 ? pct0(a.COD_fasr) : '—', def: 'First-attempt delivery success, COD' },
  ]
  return (
    <MasterTrendCard metrics={metrics} layout={layout}
      summary={<MonthBars bars={accountBars(a.months, meta.data_time).map(b => ({ ...b, on: true }))} label="Parcels a month under this account" />} />
  )
}

function MoreParcels({ acc }) {
  const { rf, openRule, openList } = useAlloc()
  const rules = (acc.rules || []).slice().sort((x, y) => (y.per_day || 0) - (x.per_day || 0))
  return (
    <Card title="Could get more parcels" right={<CardCount>{rules.length} proposal{rules.length === 1 ? '' : 's'}</CardCount>}>
      {rules.slice(0, 3).map((r, i, a) => <RuleRow key={r.id} r={r} last={i === a.length - 1} onClick={() => openRule(rf?.rules?.find(x => x.id === r.id) || r)} />)}
      {!rules.length && <Empty>No proposal moves parcels to this account.</Empty>}
      {rules.length > 3 && <ShowAllButton onClick={() => openList('acctRules', rules)}>Show all {rules.length} →</ShowAllButton>}
    </Card>
  )
}

function MovingAway({ acct }) {
  const { rf, meta, openRule, openList } = useAlloc()
  const rules = awayRules(rf, acct)
  return (
    <Card title="Rules that move parcels away" right={<CardCount>{rules.length}</CardCount>} sub={`from ${nameOf(meta, acct)}, to a courier that does better`}>
      {rules.slice(0, 3).map((r, i, a) => <RuleRow key={r.id} r={r} last={i === a.length - 1} onClick={() => openRule(r)} />)}
      {!rules.length && <Empty>No proposal moves parcels away from this account.</Empty>}
      {rules.length > 3 && <ShowAllButton onClick={() => openList('acctRules', rules)}>Show all {rules.length} →</ShowAllButton>}
    </Card>
  )
}
