// Shared CSS for the one segmented toggle (see Seg.jsx). Injected once into <head> on first use.
export const SEG_CSS = `
.nseg{display:inline-flex;align-items:center;background:#f1f4f2;border-radius:9px;padding:3px;gap:2px;max-width:100%;flex:none;vertical-align:middle}
.nseg.wrap{flex-wrap:wrap}
.nseg button{font:inherit;font-size:12px;font-weight:600;color:#76807b;background:none;border:0;border-radius:7px;padding:5px 11px;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
.nseg button:hover:not([aria-pressed=true]):not(:disabled){color:#18221d}
.nseg button[aria-pressed=true]{background:#fff;color:#18221d;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.nseg button:disabled{opacity:.5;cursor:default}
.nseg button:focus-visible{outline:2px solid #1f5a3d;outline-offset:1px}
.nseg button i.d{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.nseg button em{font-style:normal;font-weight:600;color:#9aa49f;font-size:11.5px}
.nseg button[aria-pressed=true] em{color:#5d6762}
.fpills{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.fpill{font:600 12px var(--font),system-ui,sans-serif;border:1px solid #e6ebe8;background:#fff;color:#18221d;border-radius:999px;padding:4px 11px;cursor:pointer;white-space:nowrap;display:inline-flex;gap:6px;align-items:center}
.fpill b{font-weight:600;color:#76807b}
.fpill:hover:not(.on):not(:disabled){background:#f6f8f7}
.fpill.on{background:#1f5a3d;border-color:#1f5a3d;color:#fff}
.fpill.on b{color:#d6e6dc}
.fpill:disabled{opacity:.5;cursor:not-allowed}
.fpill:focus-visible{outline:2px solid #1f5a3d;outline-offset:1px}
.fpill i.d{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.fpill.on i.d{box-shadow:0 0 0 1.5px #fff}
`

let injected = false
export function ensureSegCss() {
  if (injected || typeof document === 'undefined') return
  injected = true
  const s = document.createElement('style')
  s.setAttribute('data-nseg', '')
  s.textContent = SEG_CSS
  document.head.appendChild(s)
}

