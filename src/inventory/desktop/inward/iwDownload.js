import { toCsv } from '../../inwardUtils.js'

// Browser-side CSV download (same BOM + quoting as today's table CSV).
export function downloadCsv(filename, columns, rows) {
  const url = URL.createObjectURL(new Blob(['﻿' + toCsv(columns, rows)], { type: 'text/csv;charset=utf-8;' }))
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
}
