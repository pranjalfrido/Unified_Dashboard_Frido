import ViewAllModal from './ViewAllModal.jsx'
import { useViewAll } from './useViewAll.js'

// New desktop layout: a list of rows that shows only the first `topN` (no inner scroll, the card grows with the rows) and a
// "Top N of M · View all M" footer that opens the shared ViewAllModal (search, sortable columns, sticky header, Export).
// `items` come already sorted by the main measure. `columns` are ViewAllModal columns ({ key, label, num, value(r), render(r), text(r) }).
export default function TopRows({ items, render, topN = 10, title, sub, noun = 'rows', columns, fileName, rowKey, onRowClick, linkStyle, footStyle, children }) {
  const va = useViewAll()
  const more = items.length > topN
  return (
    <>
      {children ? children(items.slice(0, topN)) : items.slice(0, topN).map(render)}
      {more && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, fontSize: 11.5, color: '#76807b', ...footStyle }}>
          <span>Top {topN} of {items.length.toLocaleString('en-IN')}</span>
          <button type="button" onClick={va.show} style={{ border: 'none', background: 'none', color: '#1f5a3d', fontWeight: 700, fontSize: 12, cursor: 'pointer', fontFamily: 'var(--font)', padding: '2px 0', ...linkStyle }}>View all {items.length.toLocaleString('en-IN')} →</button>
        </div>
      )}
      {va.open && <ViewAllModal title={title} sub={sub} noun={noun} rows={items} columns={columns} fileName={fileName || title} rowKey={rowKey} onRowClick={onRowClick ? r => { va.close(); onRowClick(r) } : undefined} onClose={va.close} />}
    </>
  )
}
