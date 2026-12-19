// Shared table export (Round 4). One helper for every detail / matrix table: CSV always, XLSX through xlsx-js-style.
// The file holds exactly what the table shows: either explicit { headers, rows } built from the same data the table renders,
// or read straight from the rendered <table> (readDomTable), so filters, toggles, granularity and expanded rows are all included.

const pad = n => String(n).padStart(2, '0')
export const todayStamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const slug = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

// "frido_sales_revenue_by_channel_net_daily_2026-11-01_to_2026-11-30.csv"
export function exportFileName(base, parts = [], ext = 'csv') {
  const bits = ['frido', base, ...parts].map(slug).filter(Boolean)
  return `${bits.join('_')}.${ext}`
}

const cellText = v => (v == null ? '' : typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : String(v))
const csvCell = v => { const s = cellText(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }

export function toCsv(headers, rows) {
  return [headers, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n')
}

function save(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadCsv({ headers, rows, fileName }) {
  save(new Blob(['\uFEFF' + toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' }), fileName)
}

export async function downloadXlsx({ headers, rows, fileName, sheet = 'Export' }) {
  const X = await import('xlsx-js-style')
  const ws = X.utils.aoa_to_sheet([headers, ...rows.map(r => r.map(v => (v == null ? '' : v)))])
  headers.forEach((_, c) => { const ref = X.utils.encode_cell({ r: 0, c }); if (ws[ref]) ws[ref].s = { font: { bold: true } } })
  ws['!cols'] = headers.map((h, c) => ({ wch: Math.min(40, Math.max(String(h).length, ...rows.slice(0, 200).map(r => cellText(r[c]).length)) + 2) }))
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, String(sheet).slice(0, 31))
  const out = X.write(wb, { bookType: 'xlsx', type: 'array' })
  save(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName.replace(/\.csv$/, '.xlsx'))
}

// Reads a rendered table. A cell may carry data-x="123.4" (the raw number) when the shown text is rounded / formatted; otherwise
// the shown text is exported. Rows that are hidden are skipped. Expanded drill-down rows are in the DOM, so they are included.
const visible = el => !el.hidden && el.getAttribute('aria-hidden') !== 'true' && !(el.style && el.style.display === 'none')
const txt = el => {
  if (el.dataset && el.dataset.x != null) { const n = Number(el.dataset.x); return el.dataset.x !== '' && Number.isFinite(n) ? n : el.dataset.x }
  return (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').replace(/^[▸▾▶]\s*/, '').replace(/\s*[▼▲↑↓]$/, '').replace(/(\S)\(/g, '$1 (').trim()
}
// One label per column. A head with several rows (a group label spanning columns above the column names) is merged:
// each column gets its group label and its own label, e.g. "PNQ Stock Sale". colSpan and rowSpan are followed.
function headerOf(table, cells) {
  const rowsH = [...table.querySelectorAll('thead tr')]
  if (!rowsH.length) return []
  if (rowsH.length === 1) return cells(rowsH[0])
  const grid = rowsH.map(() => [])
  rowsH.forEach((tr, ri) => {
    let ci = 0
    ;[...tr.children].forEach(c => {
      while (grid[ri][ci] !== undefined) ci++
      const t = txt(c), cs = c.colSpan || 1, rs = Math.min(c.rowSpan || 1, rowsH.length - ri)
      for (let r = 0; r < rs; r++) for (let k = 0; k < cs; k++) grid[ri + r][ci + k] = r === 0 ? t : ''
      ci += cs
    })
  })
  const n = Math.max(...grid.map(g => g.length))
  return Array.from({ length: n }, (_, i) => grid.map(g => g[i] || '').filter((v, j, arr) => v && arr.indexOf(v) === j).join(' '))
}

export function readDomTable(table) {
  if (!table) return { headers: [], rows: [] }
  const cells = tr => [...tr.children].flatMap(c => [txt(c), ...Array(Math.max(0, (c.colSpan || 1) - 1)).fill('')])
  const headers = headerOf(table, cells)
  const body = [...table.querySelectorAll('tbody tr, tfoot tr')].filter(visible)
  const rows = []
  body.forEach(tr => {
    const inner = tr.querySelector('td > div > table, td > table')
    if (inner) { [...inner.querySelectorAll('tr')].forEach(ir => rows.push(cells(ir))); return }   // drill-down rows (a table inside a colspan cell)
    const r = cells(tr)
    if (r.some(v => v !== '')) rows.push(r)
  })
  return { headers, rows }
}
