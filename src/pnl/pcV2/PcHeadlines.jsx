import { monthLabel, addMonths } from '../productCostViews.js'
import { total, pctTxt, signedPct } from '../productCostFmt.js'
import { TK } from '../pcDefs.jsx'
import { PcHeadlineV2, PcLineChart, PcSpendChart } from './PcTopV2.jsx'

// The headline of the new layout for Overall / Domestic (CostHeadline) and Import (ImportHeadline). Every value is one of
// useCostSummary / useImportSummary's: nothing is calculated here except picking and formatting.
const mon3 = m => monthLabel(m).split(' ')[0]
const arrow = txt => (typeof txt === 'string' && /^[+−-]/.test(txt) ? `${txt[0] === '+' ? '▲' : '▼'} ${txt.slice(1)}` : txt)
const bigDelta = (txt, tone) => (txt ? { delta: arrow(txt), tone } : {})

export function CostHeadline({ sm, p, source, spendRows, legend }) {
  const { d, cov } = p
  const { k, tiles, series, endM, prevM, rangeL, endPartial } = sm
  const t = key => tiles.find(x => x.key === key)
  const pct = t('cogsPct'), sp = t('spend'), ac = t('avgCogs'), sk = t('skus'), mp = t('mapped'), nc = t('notInCogs')
  const aprilM = d.startMonth, april = series.find(x => x.m === aprilM)?.cogsPct
  const months = d.range.filter(m => m <= d.endMonth)
  const pointsOf = key => months.map(m => ({ m, label: monthLabel(m).split(' ')[0], v: series.find(x => x.m === m)?.[key] ?? null, partial: cov(m).partial }))
  const endSp = spendRows.find(r => r.key === d.endMonth)
  const wasText = k.spend.prev != null ? `was ${total(k.spend.prev)}` : null
  const h = {
    big: { eyebrow: 'COGS % of price', info: 'Sales-weighted COGS ÷ selling price. COGS = (product rate + packaging) × (1 + direct-expense band). Price = ASP ex GST, last 30 days (60 when under 10 units); units from the last 60 days. Up is worse.', value: pct.value, ...bigDelta(pct.delta, pct.tone) },
    ctx: `${endM} · sales-weighted over ${k.skus.value.toLocaleString('en-IN')} SKUs · ASP from the last 30 days${k.cogsPct.prev != null ? ` · ${prevM} ${pctTxt(k.cogsPct.prev)}` : ''}${april != null && aprilM !== d.endMonth ? ` · ${mon3(aprilM)} ${pctTxt(april)}` : ''}${endPartial ? ' · partial month: no change shown' : ''}`,
    box: { title: `${mon3(d.endMonth)} purchases booked`, info: `Purchases booked in ${endM}: Domestic at purchase value, Import landed (charges linked to each SKU), and the part that is not in COGS (unmapped names, buy-backs).`, parts: (endSp?.parts || []).map(x => [x[0], x[1], x[2]]) },
    tiles: [
      { ...sp, chartKey: 'spend', sub: wasText || sp.sub, info: 'Mapped purchase spend in the costed month (the SKU table’s Value bought). Click to chart spend by source.' },
      { ...ac, chartKey: 'avgCogs', info: 'Weighted COGS / unit on the same SKUs in both months, vs the month before. Click to chart it.' },
      { ...sk, info: 'SKUs with a COGS this month, of the SKUs sold in the last 60 days.' },
      { ...mp, info: 'Share of purchase ₹ that was matched to a SKU.' },
      { ...nc, sub: nc.sub === 'Admins only' ? nc.sub : p.filtered ? nc.sub : 'all uploaded months', info: 'Purchases that could not be costed (unmapped Tally names, unlinked import charges). Not filtered by the page filters. Click for Data health.' },
    ],
    chart: {
      default: 'cogsPct', range: rangeL,
      modes: {
        cogsPct: { caption: 'COGS % of price', render: () => <PcLineChart points={pointsOf('cogsPct')} fmt={v => pctTxt(v)} /> },
        spend: { caption: `purchase spend by source${source === 'overall' ? '' : ' (domestic)'}`, render: () => <PcSpendChart rows={spendRows} legend={legend} /> },
        avgCogs: { caption: 'COGS / unit vs the month before (weighted)', render: () => <PcLineChart points={pointsOf('avgCogs')} fmt={v => signedPct(v)} /> },
      },
    },
  }
  return <PcHeadlineV2 h={h} />
}

export function ImportHeadline({ sm, p, landedRows }) {
  const { d, cov } = p
  const { tiles, lbmList, cur, endM, rangeL, endPartial } = sm
  const t = key => tiles.find(x => x.key === key)
  const mult = t('mult'), goods = t('goods'), duty = t('duty'), fc = t('fc'), pend = t('pending'), flag = t('flagged')
  const months = d.range.filter(m => m <= d.endMonth)
  const lb = new Map(lbmList.map(x => [x.m, x]))
  const multOf = m => { const x = lb.get(m); return x && x.goods ? x.landed / x.goods : null }
  const points = months.map(m => ({ m, label: mon3(m), v: multOf(m), partial: cov(m).partial }))
  const first = points.find(x => x.v != null)
  const prevM = addMonths(d.endMonth, -1), prevV = multOf(prevM)
  const parts = [['Goods', cur.goods || 0, TK.green], ['Duty', cur.duty || 0, TK.green2], ['Freight + CHA', (cur.freight || 0) + (cur.cha || 0), TK.green3]]
  const h = {
    big: { eyebrow: 'Landed ÷ goods', info: 'Landed cost (goods + duty + freight + CHA) divided by the goods value, for shipments dated in the costed month. 1.30× means every ₹100 of goods costs ₹130 on arrival.', value: mult.value, ...bigDelta(mult.delta, mult.tone) },
    ctx: `${endM} · landed cost over goods value${prevV != null ? ` · ${mon3(prevM)} ${prevV.toFixed(3)}×` : ''}${first && first.m !== d.endMonth ? ` · ${first.label} ${first.v.toFixed(3)}×` : ''}${endPartial ? ' · partial month: no change shown' : ''}`,
    box: { title: `${mon3(d.endMonth)} landed cost`, info: 'Goods, duty and freight + CHA of the shipments dated in the costed month.', parts },
    tiles: [{ ...goods, chartKey: 'goods', info: 'Goods value of the month’s shipments. Click to chart landed cost by month.' }, duty, fc, pend, flag],
    chart: {
      default: 'mult', range: rangeL,
      modes: {
        mult: { caption: 'Landed ÷ goods', render: () => <PcLineChart points={points} fmt={v => `${v.toFixed(3)}×`} tickFmt={v => `${v.toFixed(2)}×`} /> },
        goods: { caption: 'landed cost by month', render: () => <PcSpendChart rows={landedRows} legend={[['Goods', TK.green], ['Duty', TK.green2], ['Freight', TK.green3], ['CHA', TK.green4], ['Goods not mapped to a SKU', TK.beige]]} /> },
      },
    },
  }
  return <PcHeadlineV2 h={h} />
}
