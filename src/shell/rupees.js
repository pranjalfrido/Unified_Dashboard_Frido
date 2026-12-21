// Whole-rupee text with Indian grouping (₹12,56,00,000), minus sign for negatives. Used by the new desktop tables that keep one
// rupee style per column (no Cr / L / K mixing). null / NaN show a dash.
export const rsWhole = v => (v == null || !Number.isFinite(+v) ? '—' : `${Math.round(+v) < 0 ? '−' : ''}₹${Math.abs(Math.round(+v)).toLocaleString('en-IN')}`)
