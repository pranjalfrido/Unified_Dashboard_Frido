import * as XLSX from 'xlsx'
import { C } from '../utils.js'

// Product Cost Analysis: formatters, table styles and the Excel download shared by the sub-tabs.
export const pctTxt = (v, d = 1) => (v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(d)}%`)
export const crore = v => (v == null ? '—' : v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : `₹${(v / 1e5).toFixed(1)} L`)
export const fmtQty = v => (v == null ? '—' : Math.round(v).toLocaleString('en-IN'))
export const BASIS_COLORS = { ledger: ['var(--G)', 'var(--Gt)'], carried: ['var(--B)', 'var(--Bt)'], master: ['var(--A)', 'var(--At)'], missing: ['var(--R)', 'var(--Rt)'], noBom: ['var(--hov)', 'var(--t2)'] }
export const sel = { fontSize: 12.5, padding: '6px 8px', border: `1px solid ${C.border}`, borderRadius: 8, background: C.card, color: C.t1, fontFamily: 'var(--font)', minHeight: 32 }
export const th = { textAlign: 'left', fontSize: 12, fontWeight: 700, color: C.t3, padding: '7px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap', position: 'sticky', top: 0, background: C.card, cursor: 'pointer', userSelect: 'none' }
export const td = { fontSize: 12.5, color: C.t1, padding: '6px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }
export const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }
export function download(name, rows) {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ note: 'No rows' }]), 'Data')
  XLSX.writeFile(wb, `${name}.xlsx`)
}

