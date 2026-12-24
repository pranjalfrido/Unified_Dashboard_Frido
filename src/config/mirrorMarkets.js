// Marketplaces reported exactly like Firstcry: they come from Unicommerce into the fact table as their own Channel
// (dbt, Dec 2026), have only a 'Return' status for returns, and get the same Sales tab. The API builds their
// queries, phase fields and payload object from Firstcry's own (api/bq.js, api/_bqPhases.js), so the
// three stay identical except for the Channel filter. Read by both api/ and src/.
//   id      payload object / tab id / permission key suffix (sales:<id>)
//   channel Channel value in fact_all_platform_sales_report and the chMap key
//   prefix  query-key prefix used in place of Firstcry's 'fc' (fcTotals -> nykTotals, prevFc -> prevNyk)
export const MIRROR_MARKETS = [
  { id: 'nykaa', name: 'Nykaa', channel: 'Nykaa', prefix: 'nyk', logo: '/logo-nykaa.jpg' },
  { id: 'scapia', name: 'Scapia', channel: 'Scapia', prefix: 'scp', logo: '/logo-scapia.png' },
]

export const MIRROR_IDS = MIRROR_MARKETS.map(m => m.id)
export const MIRROR_CHANNELS = MIRROR_MARKETS.map(m => m.channel)

const cap = s => s.charAt(0).toUpperCase() + s.slice(1)

// Firstcry query key -> the same query's key for market m, or null when the key is not a Firstcry query.
export function mirrorQueryKey(key, m) {
  if (key === 'prevFc') return `prev${cap(m.prefix)}`
  if (/^fc[A-Z]/.test(key)) return m.prefix + key.slice(2)
  return null
}

// 'firstcry.<field>' phase field -> '<id>.<field>', or null.
export function mirrorField(field, m) {
  return field.startsWith('firstcry.') ? `${m.id}.${field.slice('firstcry.'.length)}` : null
}

// Adds every mirror market's copy of each Firstcry query to a queries object (same SQL, own Channel filter).
export function addMirrorQueries(queries) {
  for (const [key, sql] of Object.entries(queries)) {
    for (const m of MIRROR_MARKETS) {
      const k = mirrorQueryKey(key, m)
      if (k) queries[k] = sql.replaceAll("'Firstcry'", `'${m.channel}'`)
    }
  }
  return queries
}

// The query results with market m's rows under Firstcry's keys, so Firstcry's payload code reads them unchanged.
export function asFirstcryRows(r, m) {
  const out = { ...r }
  for (const key of Object.keys(r)) {
    const fcKey = key === `prev${cap(m.prefix)}` ? 'prevFc' : key.startsWith(m.prefix) && /^[A-Z]/.test(key.slice(m.prefix.length)) ? `fc${key.slice(m.prefix.length)}` : null
    if (fcKey) out[fcKey] = r[key]
  }
  for (const key of Object.keys(out)) if ((key === 'prevFc' || /^fc[A-Z]/.test(key)) && !(mirrorQueryKey(key, m) in r)) delete out[key]
  return out
}

// Extends a phase table in place: each mirror market gets Firstcry's queries and fields in the same phases.
export function mirrorPhaseTable(table, reducedOnly) {
  for (const t of Object.values(table)) {
    for (const m of MIRROR_MARKETS) {
      t.queries.push(...t.queries.map(q => mirrorQueryKey(q, m)).filter(Boolean))
      t.fields.push(...t.fields.map(f => mirrorField(f, m)).filter(Boolean))
    }
  }
  for (const m of MIRROR_MARKETS) reducedOnly.push(...reducedOnly.map(f => mirrorField(f, m)).filter(Boolean))
}
