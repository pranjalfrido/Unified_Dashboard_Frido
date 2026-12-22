// Row maths and table shape for the brand-grouped Courier-wise breakdown (BrandRows.jsx draws it).
export function enrichRow(r, totalAll) {
  const t = r.total || 0
  return {
    ...r,
    _volPct: +((t / (totalAll || 1)) * 100).toFixed(2),
    _delPct: t ? +((r.delivered / t) * 100).toFixed(2) : 0,
    _rtoPct: t ? +((r.rto / t) * 100).toFixed(2) : 0,
    _cancPct: t ? +(((r.cancelled || 0) / t) * 100).toFixed(2) : 0,
    _fasrPct: r.ofd_total ? +((r.d1 / r.ofd_total) * 100).toFixed(2) : null,
    _rasrPct: r.ofd_total ? +(((r.rasr_num || 0) / r.ofd_total) * 100).toFixed(2) : null,
    // SDD/NDD: delivered on the order date / the day after, over DELIVERED shipments (page definition: same date fields as Avg O2D)
    _sameDayPct: r.delivered ? +(((r.delivered_same_day || 0) / r.delivered) * 100).toFixed(2) : null,
    _nextDayPct: r.delivered ? +(((r.delivered_next_day || 0) / r.delivered) * 100).toFixed(2) : null,
    _eddBreachPct: (r.on_time || r.sla_breach) ? +(((r.sla_breach || 0) / ((r.on_time || 0) + (r.sla_breach || 0))) * 100).toFixed(2) : null,
  }
}

// { headers, rows } for Export and View all: brand rows, then their accounts, then Total, with a Level column.
// order 'export' = Level, Courier, Service type, ...metrics;  order 'modal' = Courier, Service type, Level, ...metrics (name stays first column).
const BASE_METRICS = [['Vol %', '_volPct'], ['Total', 'total'], ['Del %', '_delPct'], ['RTO %', '_rtoPct'], ['Canc %', '_cancPct'], ['FASR %', '_fasrPct'], ['RASR %', '_rasrPct'], ['EDD Breach %', '_eddBreachPct'],
  ['Avg Processing (d)', 'avg_processing_days'], ['Avg Pickup (d)', 'avg_pickup_days'], ['Avg S2D (d)', 'avg_intransit_days'], ['Avg O2D (d)', 'avg_fulfilment_days'], ['Avg RTO TAT (d)', 'avg_rto_tat_days']]
const SDD_METRICS = [['Same-day %', '_sameDayPct'], ['Next-day %', '_nextDayPct']]
// sdd = true adds the two delivered-same-day / next-day columns after EDD Breach % (SDD/NDD view only)
// drill = { rowsOf(brand) -> rows (each with _label), level } : with a View-by drill the brand opens into its zones / facilities / months, so those rows are exported instead of the accounts
export function groupTable(groups, rowOf, serviceName, order = 'export', sdd = false, drill = null) {
  const METRICS = sdd ? [...BASE_METRICS.slice(0, 8), ...SDD_METRICS, ...BASE_METRICS.slice(8)] : BASE_METRICS
  // export: plain numbers; modal: shown like the table (60,292, 84.8%, 0.8d)
  const val = (x, k) => {
    const v = x[k]; if (v == null || !Number.isFinite(+v)) return order === 'export' ? '' : '\u2014'
    if (order === 'export') return k === 'total' ? +v : +(+v).toFixed(2)
    return k === 'total' ? (+v).toLocaleString('en-IN') : k.startsWith('avg_') ? `${(+v).toFixed(1)}d` : `${(+v).toFixed(1)}%`
  }
  const lead = (level, name, svc) => (order === 'export' ? [level, name, svc] : [name, svc, level])
  const rows = []
  for (const b of groups.brands) {
    const mix = [...new Set(b.accounts.map(a => a._service))]
    rows.push([...lead('Brand', b.brand, mix.length === 1 ? serviceName(mix[0]) : 'Mixed'), ...METRICS.map(([, k]) => val(rowOf(b.row), k))])
    if (drill) for (const z of drill.rowsOf(b)) rows.push([...lead(drill.level, `${b.brand} \u203a ${z._label}`, (mix.length === 1 ? serviceName(mix[0]) : 'Mixed')), ...METRICS.map(([, k]) => val(rowOf(z), k))])
    else for (const a of b.accounts) rows.push([...lead('Account', `${b.brand} \u203a ${a._label}`, serviceName(a._service)), ...METRICS.map(([, k]) => val(rowOf(a), k))])
  }
  rows.push([...lead('Total', 'Total', ''), ...METRICS.map(([, k]) => val(rowOf(groups.total), k))])
  const head = order === 'export' ? ['Level', 'Courier', 'Service type'] : ['Courier', 'Service type', 'Level']
  return { headers: [...head, ...METRICS.map(([l]) => l)], rows }
}
