// Shared bits for the brand-grouped lists on Logistics > Performance (desktop cards): chevron + name cell, Expand all / Collapse all pill.
// Pattern everywhere: bold brand row (brand total) that opens into indented, regular-weight accounts; Total row stays last.
export function BrandName({ name, many, open, onToggle, count, title }) {
  return (
    <span className="xg-bn" title={title || name}>
      {many
        ? <button type="button" className={`xg-chev${open ? ' open' : ''}`} aria-expanded={!!open} aria-label={`${open ? 'Collapse' : 'Expand'} ${name} accounts`} onClick={onToggle}>▶</button>
        : <span className="xg-sp" />}
      <span className="xg-bt">{name}</span>
      {many && count > 1 && <small>{count}</small>}
    </span>
  )
}
export function ExpandAll({ brands, open, setOpen }) {
  const multi = brands.filter(b => b.many)
  if (!multi.length) return null
  const all = multi.every(b => open[b.brand])
  return <button type="button" className="fpill xg-exall" onClick={() => setOpen(all ? {} : Object.fromEntries(multi.map(b => [b.brand, true])))}>{all ? 'Collapse all' : 'Expand all'}</button>
}
export const BRAND_CSS = `
.xg-bn{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%}
.xg-bn .xg-chev{border:0;background:none;padding:0;width:14px;font-size:9px;color:#76807b;cursor:pointer;flex-shrink:0;transition:transform .15s}
.xg-bn .xg-chev.open{transform:rotate(90deg)}
.xg-bn .xg-sp{width:14px;flex-shrink:0}
.xg-bn .xg-bt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xg-bn small{color:#9aa39e;font-size:10.5px;font-weight:500}
.xg-tr.xg-bnd .xg-nm,.xg-tbl tr.xg-bnd td.l{font-weight:700}
.xg-tr.xg-acc .xg-nm{font-weight:400;color:#4a5550;padding-left:20px}
.xg-tr.xg-acc{background:#fbfcfb}
.xg-tbl tr.xg-acc td{background:#fbfcfb;color:#4a5550}.xg-tbl tr.xg-acc td.l{font-weight:400;padding-left:30px}
.xg-exall{margin-left:8px;font-size:11.5px;padding:3px 10px}
.xg-ch .xg-seg~.xg-exall,.xg-ch .xg-exall~.xg-seg{margin-left:8px}
.xg-chr{display:flex;align-items:center;gap:8px;flex-shrink:0}.xg-chr .xg-exall{margin:0}
`
