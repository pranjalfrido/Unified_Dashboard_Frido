import { deltaView } from '../../overview/desktop/delta.js'

// Shared look for the desktop Sales page (DESKTOP_DESIGN_SYSTEM.md §1d). Everything is scoped under `.sv2`.
export const SV2_CSS = `
.sv2{--g:#1f5a3d;--gl:#e6f0ea;--ln:#e6ebe8;--ln2:#f0f3f1;--tx:#18221d;--mu:#76807b;--up:#1f8a4c;--dn:#c0392b;--am:#b7791f;font-variant-numeric:tabular-nums;color:var(--tx);font-size:13px}
.sv2 *{box-sizing:border-box}
.sv2 .card{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--card-pad,20px 22px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0}
.sv2 .ct{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap}
.sv2 .ct h3{margin:0;font-size:15.5px;font-weight:700;letter-spacing:-.01em;display:inline}.sv2 .ct .s{color:var(--mu);font-size:12px;font-weight:500;margin-left:8px}
.sv2 .qh{margin:4px 0 -6px;font-size:20px;font-weight:700;letter-spacing:-.015em;color:var(--tx)}.sv2 .qh .s{font-size:12.5px;font-weight:500;color:var(--mu);margin-left:10px;letter-spacing:0}
.sv2 .stack{display:flex;flex-direction:column;gap:16px}
.sv2 .g2{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:16px;align-items:stretch}
.sv2 .seg{display:inline-flex;background:#f1f4f2;border-radius:9px;padding:3px;gap:2px}
.sv2 .seg button{font:inherit;font-size:12px;font-weight:600;color:var(--mu);background:none;border:0;border-radius:7px;padding:5px 11px;cursor:pointer;white-space:nowrap}
.sv2 .seg button[aria-pressed=true]{background:#fff;color:var(--tx);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.sv2 button:focus-visible,.sv2 a:focus-visible,.sv2 input:focus-visible,.sv2 select:focus-visible{outline:2px solid var(--g);outline-offset:1px}
.sv2 .btn{font:inherit;font-size:12.5px;font-weight:600;background:var(--g);color:#fff;border:0;border-radius:10px;padding:8px 14px;cursor:pointer}
.sv2 .btn.ghost{background:#fff;color:var(--g);border:1px solid #d6e3db}
.sv2 .dl{font-size:11px;font-weight:700;border-radius:6px;padding:2px 6px;white-space:nowrap;display:inline-block}
.sv2 .dl.up{background:#e3f2e9;color:var(--up)}.sv2 .dl.dn{background:#fbe5e2;color:var(--dn)}.sv2 .dl.nu{background:#eef0ef;color:#5d6762}
.sv2 .pill{font-size:11.5px;font-weight:700;border-radius:6px;padding:3px 7px;display:inline-block;white-space:nowrap}
.sv2 .pill.good{background:#e3f2e9;color:var(--up)}.sv2 .pill.warn{background:#fcf0dc;color:var(--am)}.sv2 .pill.bad{background:#fbe5e2;color:var(--dn)}.sv2 .pill.nu{background:#eef0ef;color:#5d6762}
.sv2 table{width:100%;border-collapse:collapse}
.sv2 th{white-space:nowrap;font-size:10.5px;font-weight:700;color:var(--mu);letter-spacing:.4px;text-transform:uppercase;text-align:left;padding:0 10px 10px;border-bottom:1px solid var(--ln);background:#fff}
.sv2 td{padding:10px 9px;border-bottom:1px solid var(--ln2);font-size:13px;vertical-align:middle}
.sv2 tr:last-child td{border-bottom:0}
.sv2 .r{text-align:right;white-space:nowrap}.sv2 .m{color:var(--mu);font-size:12px}.sv2 .b{font-weight:700}.sv2 .nw{white-space:nowrap}
.sv2 .sb{display:inline-block;width:100px;height:6px;background:#eef1ef;border-radius:4px;margin-right:8px;vertical-align:middle;position:relative}.sv2 .sb i{position:absolute;left:0;top:0;bottom:0;background:var(--g);border-radius:4px}
.sv2 .scr{overflow:auto;scrollbar-width:thin}
.sv2 .scr::-webkit-scrollbar,.sv2 .modal ::-webkit-scrollbar{width:4px;height:4px}.sv2 .scr::-webkit-scrollbar-thumb,.sv2 .modal ::-webkit-scrollbar-thumb{background:#cfd8d3;border-radius:4px}
.sv2 .foot{margin:12px 0 0;font-size:12px;color:var(--mu)}
.sv2 .empty{padding:28px 0;text-align:center;color:var(--mu);font-size:13px}
.sv2 .ov{position:fixed;inset:0;background:rgba(15,25,20,.42);z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px}
.sv2 .modal{background:#fff;border-radius:18px;width:min(1080px,100%);max-height:88vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.3)}
.sv2 .modal .mh{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:20px 24px 12px}.sv2 .modal .mh h3{margin:0;font-size:17px}.sv2 .modal .mh p{margin:4px 0 0;color:var(--mu);font-size:12.5px}
.sv2 .modal .mb{padding:0 24px 20px;overflow:auto;min-height:0;flex:1}
.sv2 .modal .x{font:inherit;font-size:16px;border:0;background:#f1f4f2;border-radius:10px;width:34px;height:34px;cursor:pointer;color:var(--tx)}
.sv2 .tools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:6px 0 12px}
.sv2 .inp{font:inherit;font-size:12.5px;border:1px solid #d6e3db;border-radius:10px;padding:7px 11px;min-width:190px;background:#fff}
.sv2 select.inp{min-width:0}
.sv2 .th-s{cursor:pointer;user-select:none}.sv2 .th-s:hover{color:var(--tx)}
@media (max-width:1180px){.sv2 .g2{grid-template-columns:minmax(0,1fr)}}
`

export function Delta({ value, lowerIsBetter, unit, neutral }) {
  const v = deltaView(value, { lowerIsBetter, unit })
  if (!v) return <span className="dl nu">—</span>
  return <span className={`dl ${v.zero || neutral ? 'nu' : v.good ? 'up' : 'dn'}`}>{v.arrow && `${v.arrow} `}{v.text}</span>
}

export const Seg = ({ value, onChange, options, label }) => (
  <div className="seg" role="group" aria-label={label}>
    {options.map(([id, l]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{l}</button>)}
  </div>
)

// Closes on Esc, ✕ and a click on the backdrop; focus returns to the opener (caller keeps the ref).
export function Modal({ title, sub, onClose, children }) {
  return (
    <div className="ov" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }} onKeyDown={e => { if (e.key === 'Escape') onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="mh"><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div><button type="button" className="x" aria-label="Close" autoFocus onClick={onClose}>✕</button></div>
        <div className="mb">{children}</div>
      </div>
    </div>
  )
}

