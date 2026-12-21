import { useMemo } from 'react'
import { C } from '../../utils.js'
import { Card } from '../../responsive/CardKit.jsx'
import MobileRankedList from '../../responsive/MobileRankedList.jsx'
import InfoPopover from '../../responsive/InfoPopover.jsx'
import { fmtInt } from '../desktop/shared/ivFormat.js'
import { liveNoStockRows, websiteStockOut } from './healthParity.js'

// Website vs warehouse (M36): the two lists of the desktop card, as ranked lists (top 5, "Show all" opens the full list).
const M = C.m
const key = s => s.skuKey || s.sku

export default function WebsiteVsWarehouse({ skus }) {
  const live = useMemo(() => liveNoStockRows(skus), [skus])
  const so = useMemo(() => websiteStockOut(skus), [skus])
  const out = so.rows
  const head = (title, info) => <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: M.type.body, fontWeight: 700, color: M.ink }}><span>{title}</span>{info && <InfoPopover title={title} text={info} />}</div>
  const common = { noun: 'SKUs', topN: 5, itemKey: key, name: s => s.sku, sub: s => s.subCategory || '', compact: false, emptyText: 'None.', searchText: s => `${s.sku} ${s.subCategory || ''}` }
  return (
    <Card title="Website vs warehouse" sub="Where the website and the warehouse disagree">
      {head('Live on the website with no or critical stock')}
      <div style={{ fontSize: 12, color: M.muted, margin: '2px 0 4px' }}>{fmtInt(live.length)} SKUs · top 5 by avg sale</div>
      <MobileRankedList {...common} items={live} defaultSort="avg"
        sorts={[{ key: 'avg', label: 'Avg sale', value: s => s.avgSale || 0, format: s => `${fmtInt(s.avgSale)}/day` }, { key: 'total', label: 'Total', value: s => s.totalInvt || 0, format: s => fmtInt(s.totalInvt) }]}
        secondary={s => `${fmtInt(s.totalInvt)} units`} details={[{ label: 'Stock status', value: s => s.stockStatus || '—' }, { label: 'RTD', value: s => fmtInt(s.rtdInvt) }, { label: 'Total', value: s => fmtInt(s.totalInvt) }, { label: 'Avg sale', value: s => `${fmtInt(s.avgSale)}/day` }, { label: 'Website', value: s => s.websiteStatus || '—' }]} />
      <div style={{ height: 14 }} />
      {head('Out of stock on website, in stock at warehouse', so.filtered ? 'SKUs with 3+ D2C units sold in the last 12 months. D2C = MyFrido + Mobility (Shopify India), cancelled orders left out. Website says Stock out but the warehouse has ready or other stock.' : 'Website says Stock out but the warehouse has stock. The filter to SKUs with 3+ D2C units sold in the last 12 months starts with the next data refresh; until then every such SKU is listed.')}
      <div style={{ fontSize: 12, color: M.muted, margin: '2px 0 4px' }}>{fmtInt(out.length)} SKUs · top 5 by ready stock</div>
      <MobileRankedList {...common} items={out} defaultSort="rtd"
        sorts={[{ key: 'rtd', label: 'Ready stock', value: s => s.rtdInvt || 0, format: s => fmtInt(s.rtdInvt) }, { key: 'total', label: 'Total', value: s => s.totalInvt || 0, format: s => fmtInt(s.totalInvt) },
          ...(so.filtered ? [{ key: 'd2c', label: 'D2C units, 12 mo', value: s => s.d2cUnits365 || 0, format: s => fmtInt(s.d2cUnits365) }] : [])]}
        secondary={s => `${fmtInt(s.totalInvt)} total`} details={[{ label: 'Stock status', value: s => s.stockStatus || '—' }, { label: 'RTD', value: s => fmtInt(s.rtdInvt) }, { label: 'Total', value: s => fmtInt(s.totalInvt) }, { label: 'Avg sale', value: s => `${fmtInt(s.avgSale)}/day` }, ...(so.filtered ? [{ label: 'D2C units, 12 mo', value: s => fmtInt(s.d2cUnits365) }] : [])]} />
    </Card>
  )
}
