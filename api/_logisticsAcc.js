// Account-level twins of the courier lists on Logistics > Performance (additive; the original lists are untouched).
// Each original CTE is copied with the ClickPost account added as a grouping column, so a brand row (Bluedart) can be
// split into its accounts (Bluedart B2C / Bluedart Air) in every grouped list, not only in the Courier-wise breakdown.
// Same `base` table, no new scan; the payload grows by the number of accounts per courier group (about 1.2 rows per group).
// name: original CTE; out: JSON key; fix: how to add the account column and widen the GROUP BY.
export const ACCOUNT_TWINS = [
  { name: 'by_courier_day', twin: 'by_courier_day_acc', json: 'by_courier_day_acc', order: 'courier_group, account, period_dt', groupBy: ['GROUP BY 1,2,3', 'GROUP BY 1,2,3,4'], head: 'courier_group,' },
  { name: 'by_courier_week', twin: 'by_courier_week_acc', json: 'by_courier_week_acc', order: 'courier_group, account, period_dt', groupBy: ['GROUP BY 1,2,3', 'GROUP BY 1,2,3,4'], head: 'courier_group,' },
  { name: 'by_courier_month', twin: 'by_courier_month_acc', json: 'by_courier_month_acc', order: 'courier_group, account, month_dt', groupBy: ['GROUP BY 1,2,3', 'GROUP BY 1,2,3,4'], head: 'courier_group,' },
  { name: 'rto_ageing', twin: 'rto_ageing_acc', json: 'rto_ageing_acc', order: 'total_rto DESC', groupBy: ['FROM base GROUP BY 1', 'FROM base GROUP BY 1,2'], head: 'courier_group,' },
  { name: 'tat_by_courier', twin: 'tat_by_courier_acc', json: 'tat_by_courier_acc', order: 'total DESC', groupBy: ["WHERE unified_status='Delivered' GROUP BY 1", "WHERE unified_status='Delivered' GROUP BY 1,2"], head: 'courier_group,' },
  { name: 'ndr_by_courier', twin: 'ndr_by_courier_acc', json: 'ndr_by_courier_acc', order: 'ndr_count DESC', groupBy: ['FROM base\n  GROUP BY 1, 2', 'FROM base\n  GROUP BY 1, 2, 3'], head: 'courier_group AS courier,' },
]

const body = (sql, name) => {
  const m = sql.match(new RegExp(`\\n${name} AS \\(\\n([\\s\\S]*?)\\n\\),\\n`))
  return m ? { text: m[0], inner: m[1] } : null
}

// sql = the full logistics query. Returns it with the twin CTEs added after their originals and one JSON output column each
// (appended before the final filter_opts column). Throws if a CTE or its GROUP BY is not found, so a drifted query fails loudly in tests.
export function withAccountTwins(sql) {
  let out = sql
  for (const t of ACCOUNT_TWINS) {
    const b = body(out, t.name)
    if (!b) throw new Error(`account twin: CTE ${t.name} not found`)
    const [from, to] = t.groupBy
    if (!b.inner.includes(from) || !b.inner.includes(t.head)) throw new Error(`account twin: ${t.name} changed shape`)
    const inner = b.inner.replace(t.head, `${t.head}\n    account,`).replace(from, to)
    out = out.replace(b.text, `${b.text}${t.twin} AS (\n${inner}\n),\n`)
  }
  const marker = '  TO_JSON_STRING((SELECT AS STRUCT * FROM filter_opts)) AS filter_opts'
  if (!out.includes(marker)) throw new Error('account twin: final select not found')
  const cols = ACCOUNT_TWINS.map(t => `  TO_JSON_STRING(ARRAY(SELECT AS STRUCT * FROM ${t.twin} ORDER BY ${t.order})) AS ${t.json},\n`).join('')
  return out.replace(marker, cols + marker)
}
