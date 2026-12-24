import { useMemo, useState } from 'react'
import ViewAllModal from '../../../shell/ViewAllModal.jsx'
import { useViewAll } from '../../../shell/useViewAll.js'

// Framed, sortable table for Inward (new desktop layout): fixed column widths (never sideways), one-line normal-case headers with the full
// name in the hover title, a Total row, "Top N of M · Show all": Show all opens the shared ViewAllModal (the card keeps its height). `scrollAll` is kept for old callers and ignored.
//   columns: [{ key, label, title?, num?, w (percent), render?(r), text?(r), sort?(r), cls?(r) }]; rowClass?(r) adds a class to a row (e.g. 'sel').
export default function IwTable({ columns, rows, total, defaultSort, top = 10, search, q = '', onRowClick, empty = 'No rows for these filters', label, rowClass }) {
  const [sort, setSort] = useState(defaultSort || null)
  const va = useViewAll()
  const filtered = useMemo(() => (search && q.trim() ? rows.filter(r => search(r, q.trim().toLowerCase())) : rows), [rows, q, search])
  const sorted = useMemo(() => {
    if (!sort) return filtered
    const col = columns.find(c => c.key === sort.key)
    const get = col?.sort || (r => r[sort.key])
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      const x = get(a), y = get(b)
      if (x == null && y == null) return 0
      if (x == null) return 1
      if (y == null) return -1
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir
    })
  }, [filtered, sort, columns])
  const shown = sorted.slice(0, top)
  const onSort = c => setSort(s => (s?.key === c.key ? { key: c.key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key: c.key, dir: c.num ? 'desc' : 'asc' }))
  const tot = typeof total === 'function' ? total(filtered, !!q.trim()) : total
  const cell = (c, r) => (c.render ? c.render(r) : c.text ? c.text(r) : r[c.key] == null ? '' : String(r[c.key]))
  const table = (
    <table className="iv-tbl iv-in-t" aria-label={label}>
      <colgroup>{columns.map(c => <col key={c.key} style={{ width: `${c.w}%` }} />)}</colgroup>
      <thead>
        <tr>
          {columns.map(c => (
            <th key={c.key} className={c.num ? 'r' : ''} title={c.title || c.label} aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
              <button type="button" onClick={() => onSort(c)} className={sort?.key === c.key ? 'on' : ''}>{c.label}{sort?.key === c.key ? (sort.dir === 'asc' ? ' ▴' : ' ▾') : ''}</button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {shown.map(r => (
          <tr key={r._key} className={`${onRowClick ? 'clk' : ''}${rowClass?.(r) ? ` ${rowClass(r)}` : ''}`.trim() || undefined} onClick={onRowClick ? () => onRowClick(r) : undefined}
            onKeyDown={onRowClick ? e => { if (e.key === 'Enter') onRowClick(r) } : undefined} tabIndex={onRowClick ? 0 : undefined}>
            {columns.map(c => {
              const txt = c.text ? c.text(r) : r[c.key]
              return <td key={c.key} className={`${c.num ? 'r' : ''} ${c.cls ? c.cls(r) : ''}`} title={typeof txt === 'string' && txt.length > 14 ? txt : undefined}>{cell(c, r)}</td>
            })}
          </tr>
        ))}
        {!shown.length && <tr><td colSpan={columns.length} className="iv-in-empty">{empty}</td></tr>}
        {tot && shown.length > 0 && (
          <tr className="tot">
            {columns.map(c => <td key={c.key} className={c.num ? 'r' : ''}>{tot[c.key] != null && tot[c.key] !== '' ? (c.totalRender ? c.totalRender(tot) : cell(c, tot)) : ''}</td>)}
          </tr>
        )}
      </tbody>
    </table>
  )
  return (
    <>
      <div className="iv-in-tw">{table}</div>
      {sorted.length > top && (
        <div className="iv-in-more">
          Top {top} of {sorted.length.toLocaleString('en-IN')} · <button type="button" className="iv-link" onClick={va.show}>Show all</button>
        </div>
      )}
      {va.open && <ViewAllModal title={label || 'All rows'} noun="rows" rows={filtered}
        columns={columns.map(c => ({ key: c.key, label: c.label, num: c.num, value: c.sort || (r => r[c.key]), text: c.text, render: c.render }))}
        defaultSort={sort ? { key: sort.key, dir: sort.dir === 'asc' ? 1 : -1 } : null} fileName={label || 'inward'} rowKey={r => r._key} onRowClick={onRowClick ? r => { va.close(); onRowClick(r) } : undefined} onClose={va.close} />}
    </>
  )
}
