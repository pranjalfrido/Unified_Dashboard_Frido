// Sales > D2C > Hourly (/sales/shopify/hourly[?d=YYYY-MM-DD&store=MyFrido|Mobility]).
// Loads /api/bq { phase: 'd2c_hourly' } (raw Shopify orders, synced every ~30-40 min, refreshed here every 5 min while
// the day is today), publishes the sync status for the app header's Live pill, and renders the desktop (≥ 1024 px)
// or phone layout. Same D2C rule as the D2C tab: #MF/#FM orders, POS excluded, cancelled included.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useBreakpoint } from '../../../responsive/useBreakpoint.js'
import { navigateAction } from '../../../actions/actionNav.js'
import { useD2CHourly, useHourlyParams, publishHourlyStatus, registerHourlyActions, hourRows } from './hourlyModel.js'
import { askQuestion } from './insights.js'
import HourlyDesktop from './desktop/HourlyDesktop.jsx'
import { hourlyCsv } from './desktop/desktopModel.js'
import HourlyMobile from './mobile/HourlyMobile.jsx'
import ProductDrawer from './ProductDrawer.jsx'

export default function D2CHourlyPage({ canAsk = false }) {
  const { date, store, today, isToday, setDate, setStore } = useHourlyParams()
  const { data, loading, error, at, reload } = useD2CHourly(date, store)
  const bp = useBreakpoint()
  const fresh = data && data.date === date && data.sub === store ? data : null
  // Keep showing the last numbers while the next store / day loads (no jump to a skeleton).
  const shown = fresh || data
  const rows = useMemo(() => hourRows(shown), [shown])
  const [product, setProduct] = useState(null)
  const [prodKey, setProdKey] = useState(`${date}|${store}`)
  if (prodKey !== `${date}|${store}`) { setProdKey(`${date}|${store}`); setProduct(null) }

  useEffect(() => { publishHourlyStatus({ cutoff: fresh?.cutoff || null, error, isToday, date, at, loading }) }, [fresh, error, isToday, date, at, loading])
  useEffect(() => () => publishHourlyStatus({ cutoff: null, error: null }), [])
  // Header Refresh + strip Export (desktop shell): always act on the latest data.
  useEffect(() => registerHourlyActions({
    reload,
    exportCsv: () => {
      if (!shown) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob(['﻿' + hourlyCsv(shown, rows)], { type: 'text/csv' }))
      a.download = `d2c_hourly_full_${shown.date}${shown.sub ? `_${shown.sub}` : ''}.csv`
      a.click(); URL.revokeObjectURL(a.href)
    },
    ask: canAsk && shown ? () => navigateAction({ page: 'ask' }, { q: askQuestion(shown) }) : null,
  }), [reload, shown, rows, canAsk])

  const onAsk = useCallback(d => navigateAction({ page: 'ask' }, { q: askQuestion(d) }), [])
  const onOpenInventory = useCallback(() => { setProduct(null); navigateAction({ page: 'inventory', sub: 'health' }) }, [])
  const props = { data: shown, rows, date, today, isToday, setDate, store, setStore, loading, error, reload, at, canAsk, onAsk, onOpenProduct: setProduct }

  return (
    <>
      {bp.isDesktop ? <HourlyDesktop {...props} /> : <HourlyMobile {...props} />}
      {product && shown && <ProductDrawer product={product} data={shown} onClose={() => setProduct(null)} onOpenInventory={onOpenInventory} />}
    </>
  )
}
